// Ciclo, vencimento oficial, data efetiva, classificação da conclusão e
// situação da atividade aberta. Funções puras.
//
//  - Vencimento oficial = DO + tolerância fixada do ciclo (N-16 B). A
//    previsão operacional nunca entra neste cálculo.
//  - Vencimento inclusivo: o dia do vencimento é prazo; o atraso começa no dia
//    seguinte (N-20).
//  - Janela: começa em DO − tolerância (Revisão 2, "Início do ciclo e
//    cumprimento antecipado").
//  - Data efetiva: não pode ser futura, nem anterior ao início permitido do
//    ciclo, nem anterior à data efetiva da execução anterior do mesmo
//    item × quadro (essas três valem em qualquer alternativa da N-21). Não há
//    limite superior além de hoje.
//  - MESMA data efetiva da execução anterior: N-21, PENDENTE. Esta função não
//    aceita nem recusa esse caso; devolve-o em `pendencias`. Quem usar a
//    função não pode tratar a pendência como aprovada nem como recusada até a
//    sua decisão sobre a N-21.
//  - Classificação da conclusão: antecipado (do início permitido até a
//    véspera da janela), no prazo (da janela até o vencimento) ou com atraso.
//    Como o antecipado conta nos indicadores é a N-10, pendente: aqui só se
//    classifica, não se apura indicador.

import { addDays, assertIsoDate, compareDates, isIsoDate } from "./operationalDate.js";
import { allowedStart, originalDate } from "./calendar.js";
import { assertToleranceDays } from "./tolerance.js";

/** Vencimento oficial (N-16 B): DO + tolerância fixada. */
export function officialDueDate(dataOriginal, toleranciaDias) {
  assertIsoDate(dataOriginal, "dataOriginal");
  return addDays(dataOriginal, assertToleranceDays(toleranciaDias));
}

/** Início da janela: DO − tolerância fixada. */
export function windowStart(dataOriginal, toleranciaDias) {
  assertIsoDate(dataOriginal, "dataOriginal");
  return addDays(dataOriginal, -assertToleranceDays(toleranciaDias));
}

/** Ciclo n com as datas derivadas da tolerância fixada. */
export function buildCycle(calendar, n, { toleranciaDias, fixadaEm = null }) {
  const dataOriginal = originalDate(calendar, n);
  return Object.freeze({
    n,
    dataOriginal,
    inicioPermitido: allowedStart(calendar, n),
    inicioJanela: windowStart(dataOriginal, toleranciaDias),
    vencimento: officialDueDate(dataOriginal, toleranciaDias),
    toleranciaDias,
    toleranciaFixadaEm: fixadaEm,
  });
}

export const EFFECTIVE_DATE_ERROR = Object.freeze({
  DATA_INVALIDA: "DATA_INVALIDA",
  FUTURA: "FUTURA",
  ANTES_DO_INICIO_PERMITIDO: "ANTES_DO_INICIO_PERMITIDO",
  ANTERIOR_A_EXECUCAO_ANTERIOR: "ANTERIOR_A_EXECUCAO_ANTERIOR",
});

/** Casos que dependem de decisão pendente: não são erro nem aceitação. */
export const EFFECTIVE_DATE_PENDING = Object.freeze({
  /** Mesma data efetiva da execução anterior do mesmo item × quadro (N-21, pendente). */
  MESMA_DATA_DA_EXECUCAO_ANTERIOR_N21: "MESMA_DATA_DA_EXECUCAO_ANTERIOR_N21",
});

/**
 * Valida a data efetiva de uma execução do ciclo. Devolve
 * { erros, pendencias }: `erros` são recusas por regra aprovada;
 * `pendencias` são casos ainda sem decisão (hoje, só a N-21). `hoje` e
 * `dataEfetivaAnterior` são datas de calendário em America/Fortaleza.
 */
export function validateEffectiveDate({ cycle, dataEfetiva, hoje, dataEfetivaAnterior = null }) {
  assertIsoDate(hoje, "hoje");
  if (!isIsoDate(dataEfetiva)) {
    return Object.freeze({ erros: Object.freeze([EFFECTIVE_DATE_ERROR.DATA_INVALIDA]), pendencias: Object.freeze([]) });
  }
  const erros = [];
  const pendencias = [];
  if (compareDates(dataEfetiva, hoje) > 0) erros.push(EFFECTIVE_DATE_ERROR.FUTURA);
  if (compareDates(dataEfetiva, cycle.inicioPermitido) < 0) erros.push(EFFECTIVE_DATE_ERROR.ANTES_DO_INICIO_PERMITIDO);
  if (dataEfetivaAnterior != null) {
    assertIsoDate(dataEfetivaAnterior, "dataEfetivaAnterior");
    const cmp = compareDates(dataEfetiva, dataEfetivaAnterior);
    if (cmp < 0) erros.push(EFFECTIVE_DATE_ERROR.ANTERIOR_A_EXECUCAO_ANTERIOR);
    if (cmp === 0) pendencias.push(EFFECTIVE_DATE_PENDING.MESMA_DATA_DA_EXECUCAO_ANTERIOR_N21);
  }
  return Object.freeze({ erros: Object.freeze(erros), pendencias: Object.freeze(pendencias) });
}

export const COMPLETION_CLASS = Object.freeze({
  ANTECIPADO: "antecipado",
  NO_PRAZO: "no_prazo",
  COM_ATRASO: "com_atraso",
});

/** Classificação do ciclo próprio na conclusão, pela data efetiva. */
export function classifyCompletion(cycle, dataEfetiva) {
  assertIsoDate(dataEfetiva, "dataEfetiva");
  if (compareDates(dataEfetiva, cycle.inicioPermitido) < 0) {
    throw new RangeError(`data efetiva ${dataEfetiva} anterior ao início permitido do ciclo (${cycle.inicioPermitido})`);
  }
  if (compareDates(dataEfetiva, cycle.vencimento) > 0) return COMPLETION_CLASS.COM_ATRASO;
  if (compareDates(dataEfetiva, cycle.inicioJanela) >= 0) return COMPLETION_CLASS.NO_PRAZO;
  return COMPLETION_CLASS.ANTECIPADO;
}

export const OPEN_SITUATION = Object.freeze({
  AGUARDANDO_INICIO: "aguardando_inicio",
  EM_DIA: "em_dia",
  VENCE_HOJE: "vence_hoje",
  ATRASADA: "atrasada",
});

/**
 * Situação da atividade aberta em `hoje` (N-20: atrasada quando o vencimento
 * é anterior a hoje; "vence hoje" no dia do vencimento). Só usa a DO e a
 * tolerância fixada — a previsão operacional não muda a situação (N-16).
 * Como agrupar estas situações nas listas (por exemplo, o que é "futura") é
 * apresentação, pendente nas regras R9 e R10 da N-13.
 */
export function openActivitySituation(cycle, hoje) {
  assertIsoDate(hoje, "hoje");
  const base = { vencimento: cycle.vencimento, antesDaDataOriginal: compareDates(hoje, cycle.dataOriginal) < 0 };
  if (compareDates(hoje, cycle.vencimento) > 0) {
    return Object.freeze({ ...base, situacao: OPEN_SITUATION.ATRASADA, atrasadaDesde: addDays(cycle.vencimento, 1) });
  }
  if (compareDates(hoje, cycle.vencimento) === 0) {
    return Object.freeze({ ...base, situacao: OPEN_SITUATION.VENCE_HOJE });
  }
  if (compareDates(hoje, cycle.inicioPermitido) < 0) {
    return Object.freeze({ ...base, situacao: OPEN_SITUATION.AGUARDANDO_INICIO, disponivelAPartirDe: cycle.inicioPermitido });
  }
  return Object.freeze({ ...base, situacao: OPEN_SITUATION.EM_DIA });
}
