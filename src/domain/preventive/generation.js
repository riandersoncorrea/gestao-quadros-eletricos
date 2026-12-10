// Geração rolante e absorção (N-15, aprovada). Funções puras.
//
//  - Uma atividade aberta por item × quadro; a próxima nasce quando a atual é
//    encerrada (na primeira versão, só pela conclusão explícita, N-03).
//  - Limiar (N-15 a): uma data posterior ao ciclo encerrado só é absorvida se
//    o seu vencimento for ANTERIOR à data do evento E. Se DO ≤ E ≤ V, a data
//    ainda é executável e vira a próxima atividade; se DO > E, é futura e
//    também vira a próxima atividade.
//  - E é a data de calendário do evento em America/Fortaleza; na conclusão, é
//    a data efetiva.
//  - A conclusão cumpre só o próprio ciclo; a classificação dele é feita à
//    parte (cycle.js). A forma de contar os ciclos absorvidos nos indicadores
//    depende de decisões pendentes (D-08, N-02, N-09) e não é feita aqui.
//
// Cancelamento e retirada também usam o limiar, mas estão fora da primeira
// versão (N-02 e N-09 pendentes) e não têm função própria aqui.
//
// CUSTO LIMITADO (E2): a versão da E1 percorria e montava cada ciclo
// absorvido, um por um. Com uma data-base muito antiga e periodicidade
// diária, isso chegava a 3,65 milhões de ciclos (~43 s e ~870 MB). Agora a
// próxima atividade é encontrada por cálculo, faixa por faixa de tolerância:
//   * a tolerância de cada ciclo é constante dentro de uma faixa de datas
//     originais (entre duas vigências de alteração; regra P);
//   * dentro de uma faixa, V = DO + tolerância cresce com a DO, então o
//     primeiro ciclo com V ≥ E é o primeiro com DO ≥ E − tolerância
//     (calendar.firstCycleOnOrAfter, tempo constante).
// O custo depende só do número de alterações de tolerância, não do número de
// ciclos. Os absorvidos são devolvidos como intervalo (quantidade e faixas
// com a tolerância de cada uma), e cada ciclo pode ser montado sob demanda,
// idêntico ao que a E1 montava. A regra de absorção não mudou.

import { addDays, assertIsoDate, compareDates, daysBetween } from "./operationalDate.js";
import { firstCycleOnOrAfter, originalDate } from "./calendar.js";
import { fixCycleTolerance, toleranceInForce } from "./tolerance.js";
import { buildCycle } from "./cycle.js";

const MIN_DATE = "0000-01-01";

/** Primeira atividade do item × quadro, gerada em `dataGeracao` (data de calendário). */
export function firstCycle({ calendar, dataGeracao, toleranceHistory }) {
  assertIsoDate(dataGeracao, "dataGeracao");
  const dataOriginal = originalDate(calendar, 1);
  return buildCycle(calendar, 1, fixCycleTolerance(toleranceHistory, { dataOriginal, dataGeracao }));
}

/**
 * Faixas de DO com tolerância constante, em ordem. Para DO < geração, vale a
 * tolerância vigente na própria DO (fronteiras = vigências das alterações);
 * para DO ≥ geração, a vigente na geração (regra P). `ate` é exclusivo;
 * `desde`/`ate` null = sem limite.
 */
function toleranceSegments(history, dataGeracao) {
  const fronteiras = [...new Set(history.alteracoes.map((a) => a.vigenteDesde))]
    .filter((d) => compareDates(d, dataGeracao) < 0)
    .sort();
  const faixas = [];
  let desde = null;
  for (const b of fronteiras) {
    faixas.push({ desde, ate: b, dias: desde == null ? history.inicialDias : toleranceInForce(history, desde) });
    desde = b;
  }
  faixas.push({ desde, ate: dataGeracao, dias: desde == null ? history.inicialDias : toleranceInForce(history, desde) });
  faixas.push({ desde: dataGeracao, ate: null, dias: toleranceInForce(history, dataGeracao) });
  return faixas.filter((f) => f.desde == null || f.ate == null || compareDates(f.desde, f.ate) < 0);
}

/** E − dias, sem sair da faixa do domínio (abaixo de 0000-01-01 vale 0000-01-01). */
function minusDaysClamped(iso, dias) {
  return daysBetween(MIN_DATE, iso) >= dias ? addDays(iso, -dias) : MIN_DATE;
}

/** Menor j ≥ inicio com V(j) ≥ dataEvento (o ciclo da próxima atividade). */
function firstNonAbsorbedCycle(calendar, inicio, dataEvento, faixas) {
  const pInicio = originalDate(calendar, inicio);
  for (const f of faixas) {
    if (f.ate != null && compareDates(f.ate, pInicio) <= 0) continue; // faixa inteira antes do ciclo inicial
    let alvo = minusDaysClamped(dataEvento, f.dias); // V ≥ E ⇔ DO ≥ E − tolerância
    if (f.desde != null && compareDates(alvo, f.desde) < 0) alvo = f.desde;
    if (f.ate != null && compareDates(alvo, f.ate) >= 0) continue; // todos desta faixa absorvidos
    const j = Math.max(inicio, firstCycleOnOrAfter(calendar, alvo));
    if (f.ate == null || compareDates(originalDate(calendar, j), f.ate) < 0) return j;
  }
  // Inalcançável: a última faixa não tem limite superior.
  throw new Error("absorção: nenhuma faixa de tolerância encontrou a próxima atividade");
}

/**
 * Ciclos absorvidos de `primeiro` a `ultimo` (inclusive), sem materializar a
 * lista: quantidade, faixas (cada uma com tolerância única, para gravar como
 * intervalo) e acesso sob demanda a cada ciclo, montado exatamente como na E1.
 */
function absorbedCycles(calendar, primeiro, ultimo, history, dataGeracao, faixasTolerancia) {
  const quantidade = Math.max(0, ultimo - primeiro + 1);
  const ciclo = (i) => {
    if (!Number.isInteger(i) || i < 0 || i >= quantidade) {
      throw new RangeError(`índice de ciclo absorvido fora do intervalo (0 a ${quantidade - 1}): ${String(i)}`);
    }
    const j = primeiro + i;
    const dataOriginal = originalDate(calendar, j);
    return buildCycle(calendar, j, fixCycleTolerance(history, { dataOriginal, dataGeracao }));
  };

  const faixas = [];
  if (quantidade > 0) {
    // Absorvidos têm DO < geração: só as faixas anteriores à geração importam.
    for (const f of faixasTolerancia) {
      if (f.desde != null && compareDates(f.desde, dataGeracao) >= 0) break;
      const ini = Math.max(primeiro, f.desde == null ? 1 : firstCycleOnOrAfter(calendar, f.desde));
      const fim = Math.min(ultimo, firstCycleOnOrAfter(calendar, f.ate) - 1);
      if (ini > fim) continue;
      const anterior = faixas[faixas.length - 1];
      if (anterior && anterior.toleranciaDias === f.dias && anterior.cicloFinal === ini - 1) {
        faixas[faixas.length - 1] = { ...anterior, cicloFinal: fim, quantidade: fim - anterior.cicloInicial + 1,
          dataOriginalFinal: originalDate(calendar, fim) };
      } else {
        faixas.push({ cicloInicial: ini, cicloFinal: fim, quantidade: fim - ini + 1, toleranciaDias: f.dias,
          dataOriginalInicial: originalDate(calendar, ini), dataOriginalFinal: originalDate(calendar, fim) });
      }
    }
  }

  return Object.freeze({
    quantidade,
    primeiroCiclo: quantidade > 0 ? primeiro : null,
    ultimoCiclo: quantidade > 0 ? ultimo : null,
    faixas: Object.freeze(faixas.map((f) => Object.freeze(f))),
    ciclo,
    /** Ciclos materializados de `inicio` a `fim` (exclusivo). Quem chama limita o tamanho. */
    slice(inicio = 0, fim = quantidade) {
      const a = Math.max(0, inicio);
      const b = Math.min(quantidade, fim);
      const out = [];
      for (let i = a; i < b; i += 1) out.push(ciclo(i));
      return out;
    },
    *[Symbol.iterator]() {
      for (let i = 0; i < quantidade; i += 1) yield ciclo(i);
    },
  });
}

/**
 * Encerra o ciclo n por um evento na data E e devolve os ciclos absorvidos e
 * o ciclo da próxima atividade.
 *  - dataEvento: E (na conclusão, a data efetiva).
 *  - dataGeracao: data de calendário do registro do evento, em que a próxima
 *    atividade nasce. Não pode ser anterior a E.
 *
 * Tolerância de cada data posterior (regra P): sem atividade, fixada na DO;
 * se virar a próxima atividade, na primeira data entre a geração e a DO.
 * Para uma data absorvida, DO ≤ V < E ≤ dataGeracao, então as duas regras
 * dão a mesma data de fixação (a DO).
 *
 * Devolve { absorvidos, proxima }: `proxima` é o ciclo (como na E1);
 * `absorvidos` é o intervalo descrito em absorbedCycles. Data fora da faixa
 * do domínio (anos 0000 a 9999) gera RangeError, sem resultado parcial.
 */
export function closeCycleAndAdvance({ calendar, n, dataEvento, dataGeracao, toleranceHistory }) {
  assertIsoDate(dataEvento, "dataEvento");
  assertIsoDate(dataGeracao, "dataGeracao");
  if (!Number.isInteger(n) || n < 1) throw new TypeError(`n deve ser inteiro ≥ 1 (recebido: ${String(n)})`);
  if (compareDates(dataEvento, dataGeracao) > 0) {
    throw new RangeError(`data do evento (${dataEvento}) posterior à data de registro (${dataGeracao})`);
  }
  const faixas = toleranceSegments(toleranceHistory, dataGeracao);
  const proximaN = firstNonAbsorbedCycle(calendar, n + 1, dataEvento, faixas);
  const dataOriginal = originalDate(calendar, proximaN);
  if (compareDates(dataOriginal, originalDate(calendar, n)) <= 0) {
    throw new Error(`calendário inconsistente: P(${proximaN}) = ${dataOriginal} não é posterior a P(${n})`);
  }
  const proxima = buildCycle(calendar, proximaN, fixCycleTolerance(toleranceHistory, { dataOriginal, dataGeracao }));
  const absorvidos = absorbedCycles(calendar, n + 1, proximaN - 1, toleranceHistory, dataGeracao, faixas);
  return Object.freeze({ absorvidos, proxima });
}
