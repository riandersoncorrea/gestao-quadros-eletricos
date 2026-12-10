// node --test src/domain/preventive/
import { test } from "node:test";
import assert from "node:assert/strict";
import { mvpCalendar } from "./calendar.js";
import { toleranceHistory } from "./tolerance.js";
import { buildCycle, classifyCompletion, validateEffectiveDate, openActivitySituation, COMPLETION_CLASS, EFFECTIVE_DATE_PENDING, OPEN_SITUATION } from "./cycle.js";
import { firstCycle, closeCycleAndAdvance } from "./generation.js";

// Exemplo da Revisão 2/3 (N-15): mensal, tolerância ilustrativa de 14 dias.
// Atividade aberta no ciclo de 01/06 (V 15/06); próximas datas 01/07 (V 15/07) e 01/08 (V 15/08).
const cal = mvpCalendar({ dataBase: "2026-06-01", periodicidade: { quantidade: 1, unidade: "mes" } });
const tol14 = toleranceHistory({ inicialDias: 14 });

const close = (dataEvento, dataGeracao = dataEvento, history = tol14) =>
  closeCycleAndAdvance({ calendar: cal, n: 1, dataEvento, dataGeracao, toleranceHistory: history });

test("primeira atividade: ciclo 1 com DO = data-base e tolerância fixada na geração ou na DO", () => {
  const c1 = firstCycle({ calendar: cal, dataGeracao: "2026-05-20", toleranceHistory: tol14 });
  assert.equal(c1.n, 1);
  assert.equal(c1.dataOriginal, "2026-06-01");
  assert.equal(c1.vencimento, "2026-06-15");
  assert.equal(c1.toleranciaFixadaEm, "2026-05-20");
});

test("conclusão antes da próxima DO: nada absorvido; próxima é a data futura 01/07", () => {
  const r = close("2026-06-20");
  assert.equal(r.absorvidos.quantidade, 0);
  assert.equal(r.proxima.dataOriginal, "2026-07-01");
});

test("DO ≤ E ≤ V: a data ainda é executável e vira a próxima atividade", () => {
  assert.equal(close("2026-07-10").proxima.dataOriginal, "2026-07-01");
  assert.equal(close("2026-07-10").absorvidos.quantidade, 0);
});

test("E no próprio dia do vencimento da próxima data: não absorve (vencimento inclusivo)", () => {
  const r = close("2026-07-15");
  assert.equal(r.absorvidos.quantidade, 0);
  assert.equal(r.proxima.dataOriginal, "2026-07-01");
});

test("E no dia seguinte ao vencimento: absorve 01/07 e a próxima é 01/08", () => {
  const r = close("2026-07-16");
  assert.deepEqual([...r.absorvidos].map((c) => c.dataOriginal), ["2026-07-01"]);
  assert.equal(r.absorvidos.ciclo(0).vencimento, "2026-07-15");
  assert.equal(r.proxima.dataOriginal, "2026-08-01");
});

test("vários ciclos absorvidos de uma vez", () => {
  const r = close("2026-09-20");
  assert.deepEqual([...r.absorvidos].map((c) => c.dataOriginal), ["2026-07-01", "2026-08-01", "2026-09-01"]);
  assert.equal(r.proxima.dataOriginal, "2026-10-01");
});

test("registro retroativo: E anterior ao registro decide a absorção; a geração usa a data do registro", () => {
  const r = close("2026-07-10", "2026-07-20");
  assert.equal(r.absorvidos.quantidade, 0);
  assert.equal(r.proxima.dataOriginal, "2026-07-01");
  assert.equal(r.proxima.toleranciaFixadaEm, "2026-07-01");
});

test("data do evento posterior à data de registro é recusada", () => {
  assert.throws(() => close("2026-07-21", "2026-07-20"), /posterior à data de registro/);
});

test("regra P na geração: próxima atividade futura fixa a tolerância na geração; absorvida, na DO", () => {
  const h = toleranceHistory({ inicialDias: 14, alteracoes: [{ dias: 3, registradaEm: "2026-06-25T10:00:00-03:00" }] });
  const futura = close("2026-06-20", "2026-06-20", h);
  assert.equal(futura.proxima.toleranciaDias, 14);
  assert.equal(futura.proxima.toleranciaFixadaEm, "2026-06-20");
  const tardia = close("2026-07-20", "2026-07-20", h);
  assert.deepEqual([...tardia.absorvidos].map((c) => [c.dataOriginal, c.toleranciaDias, c.vencimento]), [["2026-07-01", 3, "2026-07-04"]]);
  assert.equal(tardia.proxima.dataOriginal, "2026-08-01");
  assert.equal(tardia.proxima.toleranciaDias, 3);
});

test("conclusão antecipada: próxima nasce na hora, mas só aceita execução a partir do início do seu ciclo", () => {
  const sem = mvpCalendar({ dataBase: "2026-01-01", periodicidade: { quantidade: 6, unidade: "mes" } });
  const h = toleranceHistory({ inicialDias: 18 });
  const c2 = buildCycle(sem, 2, { toleranciaDias: 18 });
  assert.equal(classifyCompletion(c2, "2026-03-15"), COMPLETION_CLASS.ANTECIPADO);
  const r = closeCycleAndAdvance({ calendar: sem, n: 2, dataEvento: "2026-03-15", dataGeracao: "2026-03-15", toleranceHistory: h });
  assert.equal(r.proxima.n, 3);
  assert.equal(r.proxima.dataOriginal, "2027-01-01");
  assert.equal(r.proxima.inicioPermitido, "2026-07-02");
  const s = openActivitySituation(r.proxima, "2026-03-15");
  assert.equal(s.situacao, OPEN_SITUATION.AGUARDANDO_INICIO);
  assert.equal(s.disponivelAPartirDe, "2026-07-02");
});

test("caso-limite C-31: execução própria na mesma data da anterior fica PENDENTE da N-21 (sem decisão)", () => {
  const r = close("2026-07-15");
  const proxima = r.proxima;
  assert.equal(proxima.dataOriginal, "2026-07-01");
  const v = validateEffectiveDate({ cycle: proxima, dataEfetiva: "2026-07-15", hoje: "2026-07-15", dataEfetivaAnterior: "2026-07-15" });
  assert.deepEqual([...v.erros], []);
  assert.deepEqual([...v.pendencias], [EFFECTIVE_DATE_PENDING.MESMA_DATA_DA_EXECUCAO_ANTERIOR_N21]);
  assert.equal(classifyCompletion(proxima, "2026-07-16"), COMPLETION_CLASS.COM_ATRASO);
});

test("tolerância zero na absorção: a data é absorvida a partir do dia seguinte à DO", () => {
  const tol0 = toleranceHistory({ inicialDias: 0 });
  const noDia = close("2026-07-01", "2026-07-01", tol0);
  assert.equal(noDia.absorvidos.quantidade, 0);
  assert.equal(noDia.proxima.dataOriginal, "2026-07-01");
  const diaSeguinte = close("2026-07-02", "2026-07-02", tol0);
  assert.deepEqual([...diaSeguinte.absorvidos].map((c) => c.dataOriginal), ["2026-07-01"]);
  assert.equal(diaSeguinte.proxima.dataOriginal, "2026-08-01");
});

test("D-05.1 pendente: a geração NÃO aplica o limite superior da tolerância", () => {
  const tol40 = toleranceHistory({ inicialDias: 40 }); // maior que qualquer intervalo mensal
  const c1 = firstCycle({ calendar: cal, dataGeracao: "2026-05-20", toleranceHistory: tol40 });
  assert.equal(c1.vencimento, "2026-07-11");
  const r = closeCycleAndAdvance({ calendar: cal, n: 1, dataEvento: "2026-07-20", dataGeracao: "2026-07-20", toleranceHistory: tol40 });
  assert.equal(r.absorvidos.quantidade, 0);
  assert.equal(r.proxima.dataOriginal, "2026-07-01");
});

test("D4: absorção longa não tem limite de contagem — todos os ciclos são devolvidos, sem resultado parcial", () => {
  const diario = mvpCalendar({ dataBase: "2026-01-01", periodicidade: { quantidade: 1, unidade: "dia" } });
  const tol0 = toleranceHistory({ inicialDias: 0 });
  // 20 anos aberta: o limite antigo (5.000 ciclos) falharia por volta de 13,7 anos.
  const r = closeCycleAndAdvance({ calendar: diario, n: 1, dataEvento: "2046-01-01", dataGeracao: "2046-01-01", toleranceHistory: tol0 });
  assert.equal(r.absorvidos.quantidade, 7304);
  assert.equal(r.absorvidos.ciclo(0).dataOriginal, "2026-01-02");
  assert.equal(r.absorvidos.ciclo(r.absorvidos.quantidade - 1).dataOriginal, "2045-12-31");
  assert.equal(r.proxima.dataOriginal, "2046-01-01");
});

test("D4: data fora da faixa do domínio gera erro explícito, sem resultado parcial", () => {
  const anual = mvpCalendar({ dataBase: "9998-01-01", periodicidade: { quantidade: 1, unidade: "ano" } });
  assert.throws(
    () => closeCycleAndAdvance({ calendar: anual, n: 1, dataEvento: "9999-12-31", dataGeracao: "9999-12-31", toleranceHistory: tol14 }),
    RangeError,
  );
});

test("absorção na virada do ano", () => {
  const nov = mvpCalendar({ dataBase: "2026-11-01", periodicidade: { quantidade: 1, unidade: "mes" } });
  const r = closeCycleAndAdvance({ calendar: nov, n: 1, dataEvento: "2027-01-16", dataGeracao: "2027-01-16", toleranceHistory: tol14 });
  assert.deepEqual([...r.absorvidos].map((c) => [c.dataOriginal, c.vencimento]), [["2026-12-01", "2026-12-15"], ["2027-01-01", "2027-01-15"]]);
  assert.equal(r.proxima.dataOriginal, "2027-02-01");
});
