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
//  - A classificação do ciclo próprio é feita à parte (cycle.js); a forma de
//    contar os ciclos absorvidos nos indicadores depende de decisões
//    pendentes (D-08, N-02, N-09) e não é feita aqui.
//
// Cancelamento e retirada também usam o limiar, mas estão fora da primeira
// versão (N-02 e N-09 pendentes) e não têm função própria aqui.

import { assertIsoDate, compareDates } from "./operationalDate.js";
import { originalDate } from "./calendar.js";
import { fixCycleTolerance } from "./tolerance.js";
import { buildCycle } from "./cycle.js";

// Término do laço de absorção (limite de PROCESSAMENTO, não regra de
// calendário): as datas originais crescem estritamente e V(DO) ≥ DO, então o
// laço para, no máximo, na primeira data original ≥ E. O trabalho é
// proporcional ao número de ciclos devolvidos como absorvidos — nenhum ciclo
// é descartado e nenhum resultado parcial é devolvido. Duas salvaguardas
// geram erro explícito: (1) uma data original que não avance em relação à
// anterior (calendário inconsistente) e (2) uma data fora da faixa do
// domínio (anos 0000 a 9999), recusada por operationalDate.js.

/** Primeira atividade do item × quadro, gerada em `dataGeracao` (data de calendário). */
export function firstCycle({ calendar, dataGeracao, toleranceHistory }) {
  assertIsoDate(dataGeracao, "dataGeracao");
  const dataOriginal = originalDate(calendar, 1);
  return buildCycle(calendar, 1, fixCycleTolerance(toleranceHistory, { dataOriginal, dataGeracao }));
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
 * dão a mesma data de fixação (a DO) e o cálculo abaixo serve para ambas.
 */
export function closeCycleAndAdvance({ calendar, n, dataEvento, dataGeracao, toleranceHistory }) {
  assertIsoDate(dataEvento, "dataEvento");
  assertIsoDate(dataGeracao, "dataGeracao");
  if (!Number.isInteger(n) || n < 1) throw new TypeError(`n deve ser inteiro ≥ 1 (recebido: ${String(n)})`);
  if (compareDates(dataEvento, dataGeracao) > 0) {
    throw new RangeError(`data do evento (${dataEvento}) posterior à data de registro (${dataGeracao})`);
  }
  const absorvidos = [];
  let dataOriginalAnterior = originalDate(calendar, n);
  for (let j = n + 1; ; j += 1) {
    const dataOriginal = originalDate(calendar, j);
    if (compareDates(dataOriginal, dataOriginalAnterior) <= 0) {
      throw new Error(`calendário inconsistente: P(${j}) = ${dataOriginal} não é posterior a P(${j - 1}) = ${dataOriginalAnterior}`);
    }
    dataOriginalAnterior = dataOriginal;
    const cycle = buildCycle(calendar, j, fixCycleTolerance(toleranceHistory, { dataOriginal, dataGeracao }));
    if (compareDates(cycle.vencimento, dataEvento) < 0) {
      absorvidos.push(cycle);
    } else {
      return Object.freeze({ absorvidos: Object.freeze(absorvidos), proxima: cycle });
    }
  }
}
