// Calendário de um item × quadro (D-04, D-14 opção b e N-14 opção ii-b,
// aprovadas). Funções puras.
//
// ┌─ CONVENÇÃO DO ÚLTIMO DIA DO MÊS ─────────────────────────────────────────┐
// │ Aprovada por você em 03/12/2026, na revisão da E1 (registro na Revisão 3 │
// │ pendente de autorização). Meses, trimestres, semestres e anos somam      │
// │ meses ao ano e mês da DATA-BASE; se o dia não existe no mês de destino,  │
// │ usa-se o último dia desse mês. Cada ciclo é calculado diretamente a      │
// │ partir da data-base, sem acumular deslocamentos:                         │
// │   31/01 → 28/02 → 31/03 → 30/04                                          │
// │   29/02/2028 → 28/02/2029 → 28/02/2030 → 28/02/2031 → 29/02/2032         │
// └──────────────────────────────────────────────────────────────────────────┘
//
// Primeira versão (seção 12 da Revisão 3):
//  - a data-base é informada pelo Administrador na inclusão do quadro (D-14 b);
//  - a primeira data original é a própria data-base: P(1) = D0 (N-14 ii-b);
//  - P(n) = P(1) + (n − 1) × periodicidade (o calendário não se move com
//    conclusões, D-04);
//  - início permitido do ciclo 1: a própria data-base. A janela de tolerância
//    NÃO autoriza execução anterior à data-base (alternativa A, aprovada por
//    você em 03/12/2026 na revisão da E1);
//  - início permitido do ciclo n ≥ 2: dia seguinte a P(n − 1) (Revisão 2,
//    "Início do ciclo e cumprimento antecipado").
//
// A referência histórica (D-14 opção a, com P(1) = R + T) está fora da
// primeira versão e não é implementada aqui. O limite da data-base em relação
// à inclusão do quadro é a D-14.1, pendente, e não é validado aqui.

import { addDays, addMonthsClamped, assertIsoDate, daysBetween } from "./operationalDate.js";

/** Unidades de periodicidade aceitas. Semana = 7 dias é fato de calendário, não conversão de tolerância. */
export const PERIODICITY_UNITS = Object.freeze(["dia", "semana", "mes", "ano"]);

export function assertPeriodicity(periodicidade) {
  const ok = periodicidade
    && Number.isInteger(periodicidade.quantidade)
    && periodicidade.quantidade >= 1
    && PERIODICITY_UNITS.includes(periodicidade.unidade);
  if (!ok) {
    throw new TypeError(
      `periodicidade inválida: use { quantidade: inteiro ≥ 1, unidade: ${PERIODICITY_UNITS.join(" | ")} } (recebido: ${JSON.stringify(periodicidade)})`,
    );
  }
  return periodicidade;
}

function assertCycleNumber(n) {
  if (!Number.isInteger(n) || n < 1) throw new TypeError(`número do ciclo deve ser inteiro ≥ 1 (recebido: ${String(n)})`);
  return n;
}

/** Meses de um período (mes/ano) ou null para dia/semana. */
function periodMonths(periodicidade) {
  if (periodicidade.unidade === "mes") return periodicidade.quantidade;
  if (periodicidade.unidade === "ano") return 12 * periodicidade.quantidade;
  return null;
}

/** Soma k períodos a uma data (k inteiro ≥ 0), pela convenção do último dia do mês. */
export function addPeriods(iso, periodicidade, k) {
  assertPeriodicity(periodicidade);
  if (!Number.isInteger(k) || k < 0) throw new TypeError(`k deve ser inteiro ≥ 0 (recebido: ${String(k)})`);
  const q = periodicidade.quantidade * k;
  switch (periodicidade.unidade) {
    case "dia": return addDays(iso, q);
    case "semana": return addDays(iso, 7 * q);
    case "mes": return addMonthsClamped(iso, q);
    case "ano": return addMonthsClamped(iso, 12 * q);
    default: throw new TypeError(`unidade desconhecida: ${periodicidade.unidade}`);
  }
}

/** Calendário da primeira versão: P(1) = data-base (N-14 ii-b). */
export function mvpCalendar({ dataBase, periodicidade }) {
  assertIsoDate(dataBase, "dataBase");
  assertPeriodicity(periodicidade);
  return Object.freeze({
    dataBase,
    primeiraDataOriginal: dataBase,
    periodicidade: Object.freeze({ ...periodicidade }),
  });
}

/** Data original P(n) do ciclo n, sempre calculada a partir de P(1). Nunca muda (C-45). */
export function originalDate(calendar, n) {
  assertCycleNumber(n);
  return addPeriods(calendar.primeiraDataOriginal, calendar.periodicidade, n - 1);
}

/** Início permitido do ciclo n: no ciclo 1, a data-base (alternativa A); depois, dia seguinte a P(n − 1). */
export function allowedStart(calendar, n) {
  assertCycleNumber(n);
  return n === 1 ? calendar.dataBase : addDays(originalDate(calendar, n - 1), 1);
}

/**
 * Menor n ≥ 1 com P(n) ≥ isoDate, em tempo constante (sem percorrer os
 * ciclos). Dia/semana: conta exata. Mês/ano: estimativa pelo número de
 * meses, mais no máximo um ajuste pela convenção do último dia do mês.
 * Pode devolver um n cuja data original fique fora da faixa do domínio; o
 * RangeError só aparece quando alguém calcular essa data.
 */
export function firstCycleOnOrAfter(calendar, isoDate) {
  assertIsoDate(isoDate, "data");
  const { periodicidade } = calendar;
  assertPeriodicity(periodicidade);
  const base = calendar.primeiraDataOriginal;
  if (isoDate <= base) return 1;
  const months = periodMonths(periodicidade);
  if (months == null) {
    const step = periodicidade.unidade === "semana" ? 7 * periodicidade.quantidade : periodicidade.quantidade;
    return Math.ceil(daysBetween(base, isoDate) / step) + 1;
  }
  const [by, bm] = base.split("-").map(Number);
  const [y, m] = isoDate.split("-").map(Number);
  // (n − 1) × meses ≤ diferença de meses: P(n) cai num mês ≤ o mês da data.
  let n = Math.max(1, Math.floor((y * 12 + m - (by * 12 + bm)) / months) + 1);
  while (originalDate(calendar, n) < isoDate) n += 1;
  while (n > 1 && originalDate(calendar, n - 1) >= isoDate) n -= 1;
  return n;
}

/** Intervalo real, em dias, entre a data original do ciclo n e a do ciclo n + 1. */
export function cycleIntervalDays(calendar, n) {
  return daysBetween(originalDate(calendar, n), originalDate(calendar, n + 1));
}

// O padrão de meses e anos bissextos do calendário gregoriano se repete a
// cada 400 anos (4800 meses). Por isso o menor intervalo entre datas
// originais pode ser calculado exatamente percorrendo um ciclo de 400 anos,
// sem nenhuma conversão de meses ou anos em dias.
const GREGORIAN_CYCLE_MONTHS = 4800;
const REFERENCE_YEAR = 2000; // múltiplo de 400: mesmo padrão de qualquer ciclo de 400 anos

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));

function minIntervalForDay(day, startMonthIndex, months) {
  const anchor = `${REFERENCE_YEAR}-01-${String(day).padStart(2, "0")}`;
  const steps = GREGORIAN_CYCLE_MONTHS / gcd(months, GREGORIAN_CYCLE_MONTHS);
  let min = Infinity;
  for (let k = 0; k < steps; k += 1) {
    const idx = (startMonthIndex + k * months) % GREGORIAN_CYCLE_MONTHS;
    const start = addMonthsClamped(anchor, idx);
    const end = addMonthsClamped(anchor, idx + months);
    min = Math.min(min, daysBetween(start, end));
  }
  return min;
}

/** Menor intervalo real entre datas originais consecutivas deste calendário (exato). */
export function minCycleIntervalDays(calendar) {
  const { periodicidade } = calendar;
  assertPeriodicity(periodicidade);
  if (periodicidade.unidade === "dia") return periodicidade.quantidade;
  if (periodicidade.unidade === "semana") return 7 * periodicidade.quantidade;
  const [y, m, d] = calendar.primeiraDataOriginal.split("-").map(Number);
  const startIdx = ((y % 400) * 12 + (m - 1)) % GREGORIAN_CYCLE_MONTHS;
  return minIntervalForDay(d, startIdx, periodMonths(periodicidade));
}

/**
 * Menor intervalo real possível para uma periodicidade, qualquer que seja a
 * data-base (útil quando a data-base ainda não é conhecida, por exemplo na
 * criação do item). Dias 1 a 28 nunca sofrem ajuste de fim de mês e têm os
 * mesmos intervalos; basta comparar os dias 1, 29, 30 e 31 em todos os
 * meses de um ciclo de 400 anos.
 */
export function minIntervalDaysForPeriodicity(periodicidade) {
  assertPeriodicity(periodicidade);
  if (periodicidade.unidade === "dia") return periodicidade.quantidade;
  if (periodicidade.unidade === "semana") return 7 * periodicidade.quantidade;
  const months = periodMonths(periodicidade);
  let min = Infinity;
  for (const day of [1, 29, 30, 31]) {
    for (let start = 0; start < gcd(months, GREGORIAN_CYCLE_MONTHS); start += 1) {
      min = Math.min(min, minIntervalForDay(day, start, months));
    }
  }
  return min;
}
