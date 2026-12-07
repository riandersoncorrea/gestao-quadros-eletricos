// Datas de negócio da Gestão de Manutenção Preventiva (N-20, aprovada em
// 02/12/2026): toda regra compara DATAS DE CALENDÁRIO (AAAA-MM-DD) no fuso
// operacional único America/Fortaleza. Data e hora servem só para auditoria
// e, antes de qualquer comparação, são convertidas para data de calendário
// nesse fuso. UTC e o fuso do navegador nunca definem uma data de negócio.
//
// Faixa de anos do domínio: 0000 a 9999 (quatro dígitos, calendário
// gregoriano proléptico). A aritmética usa setUTCFullYear, que NÃO desloca os
// anos 0 a 99 para 1900 a 1999 (como Date.UTC faria). Resultado fora da faixa
// é recusado com RangeError.
//
// Funções puras, sem dependências: `node --test src/domain/preventive/`.

/** Fuso operacional oficial do módulo (N-20). Único lugar com este identificador. */
export const OPERATIONAL_TIME_ZONE = "America/Fortaleza";

export const MIN_YEAR = 0;
export const MAX_YEAR = 9999;

const DAY_MS = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
// Instante com data, hora e fuso explícito (Z, ±hh:mm ou ±hhmm). Sem fuso, o
// JavaScript interpretaria no fuso do ambiente — proibido pela N-20.
// Grupos: ano, mês, dia, hora, minuto, segundo?, fração?, Z?, sinal?, hh?, mm?
const ISO_INSTANT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:([zZ])|([+-])(\d{2}):?(\d{2}))$/;

// O era é pedido porque o Intl escreve o ano 0000 como "1 BC" e não completa
// anos com menos de quatro dígitos ("50" para 0050).
const FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: OPERATIONAL_TIME_ZONE,
  era: "short",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const pad2 = (n) => String(n).padStart(2, "0");

function assertYearInRange(y) {
  if (!Number.isInteger(y) || y < MIN_YEAR || y > MAX_YEAR) {
    throw new RangeError(`ano ${y} fora da faixa do domínio (${MIN_YEAR} a ${MAX_YEAR})`);
  }
  return y;
}

const format = (y, m, d) => `${String(assertYearInRange(y)).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`;

/** Milissegundos UTC de y-m-d (m de 1 a 12; d pode extrapolar o mês). Sem o desvio de Date.UTC para anos 0–99. */
function utcMs(y, m, d) {
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  return t.getTime();
}

function fromMs(ms) {
  const t = new Date(ms);
  return format(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

const daysInMonth = (y, m) => new Date(utcMs(y, m + 1, 0)).getUTCDate();

function split(iso) {
  const [, y, m, d] = ISO_DATE_RE.exec(iso);
  return [Number(y), Number(m), Number(d)];
}

/** `value` é uma data de calendário AAAA-MM-DD existente? */
export function isIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = split(value);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function assertIsoDate(value, name = "data") {
  if (!isIsoDate(value)) {
    throw new TypeError(`${name} deve ser uma data de calendário AAAA-MM-DD válida (recebido: ${String(value)})`);
  }
  return value;
}

/** -1, 0 ou 1. Datas AAAA-MM-DD válidas comparam corretamente como texto. */
export function compareDates(a, b) {
  assertIsoDate(a, "a");
  assertIsoDate(b, "b");
  return a < b ? -1 : a > b ? 1 : 0;
}

export const minDate = (a, b) => (compareDates(a, b) <= 0 ? a : b);
export const maxDate = (a, b) => (compareDates(a, b) >= 0 ? a : b);

/** Soma (ou subtrai) dias inteiros a uma data de calendário. */
export function addDays(iso, days) {
  assertIsoDate(iso);
  if (!Number.isInteger(days)) throw new TypeError(`dias deve ser inteiro (recebido: ${String(days)})`);
  const [y, m, d] = split(iso);
  return fromMs(utcMs(y, m, d + days));
}

/** Número de dias de `a` até `b` (positivo se b é posterior). */
export function daysBetween(a, b) {
  assertIsoDate(a, "a");
  assertIsoDate(b, "b");
  return Math.round((utcMs(...split(b)) - utcMs(...split(a))) / DAY_MS);
}

/**
 * Soma meses de calendário. CONVENÇÃO DO ÚLTIMO DIA DO MÊS (aprovada por
 * você em 03/12/2026, na revisão da E1; registro na Revisão 3 pendente de
 * autorização): quando o dia não existe no mês de destino, usa-se o último
 * dia desse mês (31/01 + 1 mês = 28/02, ou 29/02 em ano bissexto).
 */
export function addMonthsClamped(iso, months) {
  assertIsoDate(iso);
  if (!Number.isInteger(months)) throw new TypeError(`meses deve ser inteiro (recebido: ${String(months)})`);
  const [y, m, d] = split(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12 + 1;
  assertYearInRange(ny);
  return format(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/**
 * Interpreta um texto ISO de instante SEM usar o parser do JavaScript, que
 * aceita datas inexistentes (30/02 vira 02/03). Valida data (calendário
 * gregoriano proléptico, anos 0000 a 9999), hora (00–23), minuto e segundo
 * (00–59) e fuso (até ±23:59). Devolve Date ou null.
 */
function parseIsoInstant(value) {
  const m = ISO_INSTANT_RE.exec(value);
  if (!m) return null;
  const [, y, mo, d, hh, mi, ss = "00", frac = "", z, sign, oh, om] = m;
  if (!isIsoDate(`${y}-${mo}-${d}`)) return null;
  const [H, M, S] = [Number(hh), Number(mi), Number(ss)];
  if (H > 23 || M > 59 || S > 59) return null;
  let offsetMinutes = 0;
  if (!z) {
    const [OH, OM] = [Number(oh), Number(om)];
    if (OH > 23 || OM > 59) return null;
    offsetMinutes = (sign === "-" ? -1 : 1) * (OH * 60 + OM);
  }
  const millis = Number(`${frac}000`.slice(0, 3));
  return new Date(utcMs(Number(y), Number(mo), Number(d)) + ((H * 60 + M) * 60 + S) * 1000 + millis - offsetMinutes * 60_000);
}

/** Texto ISO de instante com data e hora existentes e fuso explícito (Z, ±hh:mm ou ±hhmm). */
export function isIsoInstantWithOffset(value) {
  return typeof value === "string" && parseIsoInstant(value) !== null;
}

/**
 * Contrato ÚNICO para instantes (data e hora de registro/auditoria e
 * conversão para data de negócio): objeto Date válido ou texto ISO com data e
 * hora existentes e fuso explícito. Recusa número, texto sem fuso, data pura,
 * data ou hora inexistente e Date inválido. Devolve um Date.
 */
export function assertInstant(value, name = "instante") {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string") {
    const parsed = parseIsoInstant(value);
    if (parsed) return parsed;
  }
  throw new TypeError(
    `${name} inválido: use um Date válido ou texto ISO com data e hora existentes e fuso explícito (Z ou ±hh:mm) (recebido: ${String(value)})`,
  );
}

/** `value` atende ao contrato de instante (ver assertInstant)? */
export function isValidInstant(value) {
  try {
    assertInstant(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Converte um instante (ver assertInstant) para a data de calendário em
 * America/Fortaleza (N-20, "conversão de registros"). Recusa uma data de
 * calendário pura, para que nenhuma data de negócio dependa de UTC ou do fuso
 * do ambiente.
 */
export function toOperationalDate(instant) {
  if (typeof instant === "string" && ISO_DATE_RE.test(instant)) {
    throw new TypeError(`"${instant}" já é uma data de calendário; não converta como instante`);
  }
  const date = assertInstant(instant);
  const p = Object.fromEntries(FORMATTER.formatToParts(date).map((x) => [x.type, x.value]));
  const year = p.era === "BC" ? 1 - Number(p.year) : Number(p.year);
  return format(year, Number(p.month), Number(p.day));
}

/** "Hoje" do módulo: data de calendário atual em America/Fortaleza. */
export function todayOperational(now = new Date()) {
  return toOperationalDate(now);
}
