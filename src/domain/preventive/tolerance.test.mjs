// node --test src/domain/preventive/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertToleranceDays, toleranceHistory, toleranceInForce, toleranceFixingDate, fixCycleTolerance,
  toleranceFitsCycle, toleranceFitsCalendar, toleranceFitsPeriodicity,
} from "./tolerance.js";
import { mvpCalendar } from "./calendar.js";

const mensal = { quantidade: 1, unidade: "mes" };

test("limite superior (aprovado em 03/12/2026): tolerância < intervalo real até a próxima data original", () => {
  const cal = mvpCalendar({ dataBase: "2026-01-31", periodicidade: mensal });
  assert.deepEqual({ ...toleranceFitsCycle(cal, 1, 27) }, { ok: true, intervaloDias: 28 });
  assert.deepEqual({ ...toleranceFitsCycle(cal, 1, 28) }, { ok: false, intervaloDias: 28 });
  assert.deepEqual({ ...toleranceFitsCycle(cal, 2, 30) }, { ok: true, intervaloDias: 31 });
});

test("limite superior em todos os ciclos do calendário (menor intervalo real)", () => {
  const cal = mvpCalendar({ dataBase: "2026-01-30", periodicidade: mensal });
  assert.deepEqual({ ...toleranceFitsCalendar(cal, 28) }, { ok: true, intervaloMinimoDias: 29 });
  assert.deepEqual({ ...toleranceFitsCalendar(cal, 29) }, { ok: false, intervaloMinimoDias: 29 });
  const semanal = mvpCalendar({ dataBase: "2026-06-01", periodicidade: { quantidade: 1, unidade: "semana" } });
  assert.equal(toleranceFitsCalendar(semanal, 6).ok, true);
  assert.equal(toleranceFitsCalendar(semanal, 7).ok, false);
});

test("limite superior para qualquer data-base da periodicidade (item ainda sem quadros)", () => {
  assert.deepEqual({ ...toleranceFitsPeriodicity(mensal, 27) }, { ok: true, intervaloMinimoDias: 28 });
  assert.equal(toleranceFitsPeriodicity(mensal, 28).ok, false);
  assert.equal(toleranceFitsPeriodicity({ quantidade: 1, unidade: "ano" }, 364).ok, true);
  assert.equal(toleranceFitsPeriodicity({ quantidade: 1, unidade: "ano" }, 365).ok, false);
  assert.throws(() => toleranceFitsPeriodicity(mensal, -1), /inteiro/);
});

test("tolerância é parâmetro em dias inteiros ≥ 0 (D-05: base, arredondamento e valor pendentes)", () => {
  assert.equal(assertToleranceDays(0), 0);
  assert.equal(assertToleranceDays(14), 14);
  assert.throws(() => assertToleranceDays(1.5), /inteiro/);
  assert.throws(() => assertToleranceDays(-1), /inteiro/);
  assert.throws(() => assertToleranceDays("14"), /inteiro/);
});

test("sem alterações, vale a tolerância inicial em qualquer data", () => {
  const h = toleranceHistory({ inicialDias: 14 });
  assert.equal(toleranceInForce(h, "2020-01-01"), 14);
  assert.equal(toleranceInForce(h, "2030-01-01"), 14);
});

test("alteração vale a partir do dia seguinte ao registro, em America/Fortaleza (N-15 item 5)", () => {
  const h = toleranceHistory({
    inicialDias: 14,
    alteracoes: [{ dias: 3, registradaEm: "2026-07-10T15:00:00-03:00" }],
  });
  assert.equal(h.alteracoes[0].vigenteDesde, "2026-07-11");
  assert.equal(toleranceInForce(h, "2026-07-10"), 14);
  assert.equal(toleranceInForce(h, "2026-07-11"), 3);
});

test("registro às 23h30 de Fortaleza (02h30 UTC do dia seguinte) conta como o dia de Fortaleza", () => {
  const h = toleranceHistory({
    inicialDias: 14,
    alteracoes: [{ dias: 3, registradaEm: "2026-07-11T02:30:00Z" }],
  });
  assert.equal(h.alteracoes[0].vigenteDesde, "2026-07-11");
});

test("várias alterações no mesmo dia: vale a última registrada, a partir do dia seguinte", () => {
  const h = toleranceHistory({
    inicialDias: 14,
    alteracoes: [
      { dias: 7, registradaEm: "2026-07-10T16:00:00-03:00" },
      { dias: 5, registradaEm: "2026-07-10T09:00:00-03:00" },
    ],
  });
  assert.equal(toleranceInForce(h, "2026-07-10"), 14);
  assert.equal(toleranceInForce(h, "2026-07-11"), 7);
});

test("D3: registradaEm aceita Date válido ou ISO com fuso, com a mesma vigência (dia seguinte em Fortaleza)", () => {
  const porTexto = toleranceHistory({ inicialDias: 14, alteracoes: [{ dias: 3, registradaEm: "2026-07-10T23:30:00-03:00" }] });
  const porDate = toleranceHistory({ inicialDias: 14, alteracoes: [{ dias: 3, registradaEm: new Date("2026-07-11T02:30:00Z") }] });
  assert.equal(porTexto.alteracoes[0].vigenteDesde, "2026-07-11");
  assert.equal(porDate.alteracoes[0].vigenteDesde, "2026-07-11");
});

test("D3: registradaEm recusa número, texto sem fuso, data pura, data inexistente e Date inválido", () => {
  for (const registradaEm of [Date.UTC(2026, 6, 10, 15), "2026-07-10T15:00:00", "2026-07-10", "2026-02-30T10:00:00Z", new Date("x"), undefined]) {
    assert.throws(
      () => toleranceHistory({ inicialDias: 14, alteracoes: [{ dias: 3, registradaEm }] }),
      /alteracoes\[0\]\.registradaEm inválido/,
      String(registradaEm),
    );
  }
});

test("regra P: fixação na primeira data entre a geração e a DO; sem atividade, na DO", () => {
  assert.equal(toleranceFixingDate({ dataOriginal: "2026-08-01", dataGeracao: "2026-07-02" }), "2026-07-02");
  assert.equal(toleranceFixingDate({ dataOriginal: "2026-07-01", dataGeracao: "2026-07-20" }), "2026-07-01");
  assert.equal(toleranceFixingDate({ dataOriginal: "2026-07-01" }), "2026-07-01");
});

test("regra P com alteração: atividade gerada antes da DO mantém a tolerância da geração (N-15 item 6)", () => {
  const h = toleranceHistory({
    inicialDias: 14,
    alteracoes: [{ dias: 3, registradaEm: "2026-07-10T10:00:00-03:00" }],
  });
  assert.deepEqual(fixCycleTolerance(h, { dataOriginal: "2026-08-01", dataGeracao: "2026-07-02" }),
    { toleranciaDias: 14, fixadaEm: "2026-07-02" });
  assert.deepEqual(fixCycleTolerance(h, { dataOriginal: "2026-08-01", dataGeracao: "2026-07-10" }),
    { toleranciaDias: 14, fixadaEm: "2026-07-10" });
  assert.deepEqual(fixCycleTolerance(h, { dataOriginal: "2026-08-01", dataGeracao: "2026-07-11" }),
    { toleranciaDias: 3, fixadaEm: "2026-07-11" });
  assert.deepEqual(fixCycleTolerance(h, { dataOriginal: "2026-07-10" }), { toleranciaDias: 14, fixadaEm: "2026-07-10" });
  assert.deepEqual(fixCycleTolerance(h, { dataOriginal: "2026-07-11" }), { toleranciaDias: 3, fixadaEm: "2026-07-11" });
});
