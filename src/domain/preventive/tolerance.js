// Tolerância por ciclo (N-15, aprovada; D-05 aprovada só quanto à forma).
// Funções puras.
//
// A tolerância chega aqui sempre como PARÂMETRO em dias inteiros (≥ 0). Este
// módulo NÃO calcula "10% da periodicidade": a base de cálculo (conversão de
// semanas, meses e anos em dias), o arredondamento e o valor definitivo da
// D-05 continuam pendentes.
//
// Regras implementadas (seção 1 da Revisão 3, "Limiar de absorção e
// tolerância dos ciclos"):
//  - regra P: a tolerância do ciclo fica fixada na primeira data entre a
//    geração da atividade do ciclo e a sua DO; sem atividade gerada, na DO;
//    vale a versão vigente nessa data e, depois de fixada, não muda;
//  - vigência: uma alteração vale a partir do dia de calendário seguinte ao do
//    registro, em America/Fortaleza; várias no mesmo dia → vale a última.
//
// Na primeira versão não existe operação para alterar a tolerância depois da
// ativação (depende da N-22); o histórico abaixo só aplica a regra aprovada.
//
// Limite superior (aprovado por você em 03/12/2026, na revisão da E1;
// registro na Revisão 3 pendente de autorização): a tolerância ajustada deve
// ser MENOR que o intervalo real entre a data original do ciclo e a data
// original seguinte. O intervalo vem do próprio calendário (datas reais),
// sem conversão de meses ou anos em dias, então não depende da base de
// cálculo pendente da D-05. Em que momento do fluxo validar (criação do item,
// inclusão de cada quadro) é decisão de aplicação das etapas seguintes.

import { addDays, assertInstant, assertIsoDate, compareDates, minDate, toOperationalDate } from "./operationalDate.js";
import { cycleIntervalDays, minCycleIntervalDays, minIntervalDaysForPeriodicity } from "./calendar.js";

export function assertToleranceDays(value, name = "toleranciaDias") {
  if (!Number.isInteger(value) || value < 0) {
    throw new TypeError(`${name} deve ser um número inteiro de dias ≥ 0 (recebido: ${String(value)})`);
  }
  return value;
}

/**
 * Histórico de tolerância de um item.
 *  - inicialDias: valor definido na criação do item; vale para qualquer data
 *    anterior à primeira alteração.
 *  - alteracoes: [{ dias, registradaEm }], com registradaEm = data e hora do
 *    registro (só auditoria pela N-20), no contrato único de instante:
 *    Date válido ou texto ISO com fuso explícito (ver assertInstant). A ordem
 *    de registro é a do instante; empate mantém a ordem do array.
 */
export function toleranceHistory({ inicialDias, alteracoes = [] }) {
  assertToleranceDays(inicialDias, "inicialDias");
  const ordered = alteracoes
    .map((a, i) => {
      assertToleranceDays(a?.dias, `alteracoes[${i}].dias`);
      const instante = assertInstant(a.registradaEm, `alteracoes[${i}].registradaEm`);
      return {
        dias: a.dias,
        vigenteDesde: addDays(toOperationalDate(instante), 1),
        ms: instante.getTime(),
        i,
      };
    })
    .sort((x, y) => x.ms - y.ms || x.i - y.i)
    .map(({ dias, vigenteDesde }) => Object.freeze({ dias, vigenteDesde }));
  return Object.freeze({ inicialDias, alteracoes: Object.freeze(ordered) });
}

/** Tolerância vigente numa data de calendário. */
export function toleranceInForce(history, isoDate) {
  assertIsoDate(isoDate);
  let dias = history.inicialDias;
  for (const a of history.alteracoes) {
    if (compareDates(a.vigenteDesde, isoDate) <= 0) dias = a.dias;
  }
  return dias;
}

/** Data em que a tolerância do ciclo é fixada (regra P). */
export function toleranceFixingDate({ dataOriginal, dataGeracao = null }) {
  assertIsoDate(dataOriginal, "dataOriginal");
  if (dataGeracao == null) return dataOriginal;
  assertIsoDate(dataGeracao, "dataGeracao");
  return minDate(dataGeracao, dataOriginal);
}

/** A tolerância cabe no ciclo n? (tolerância < intervalo real até a próxima data original) */
export function toleranceFitsCycle(calendar, n, toleranciaDias) {
  assertToleranceDays(toleranciaDias);
  const intervaloDias = cycleIntervalDays(calendar, n);
  return Object.freeze({ ok: toleranciaDias < intervaloDias, intervaloDias });
}

/** A tolerância cabe em todos os ciclos deste calendário? (menor intervalo real, exato) */
export function toleranceFitsCalendar(calendar, toleranciaDias) {
  assertToleranceDays(toleranciaDias);
  const intervaloMinimoDias = minCycleIntervalDays(calendar);
  return Object.freeze({ ok: toleranciaDias < intervaloMinimoDias, intervaloMinimoDias });
}

/** A tolerância cabe em qualquer calendário desta periodicidade, seja qual for a data-base? */
export function toleranceFitsPeriodicity(periodicidade, toleranciaDias) {
  assertToleranceDays(toleranciaDias);
  const intervaloMinimoDias = minIntervalDaysForPeriodicity(periodicidade);
  return Object.freeze({ ok: toleranciaDias < intervaloMinimoDias, intervaloMinimoDias });
}

/** Tolerância fixada do ciclo: { toleranciaDias, fixadaEm }. */
export function fixCycleTolerance(history, { dataOriginal, dataGeracao = null }) {
  const fixadaEm = toleranceFixingDate({ dataOriginal, dataGeracao });
  return Object.freeze({ toleranciaDias: toleranceInForce(history, fixadaEm), fixadaEm });
}
