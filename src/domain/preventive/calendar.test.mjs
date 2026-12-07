// node --test src/domain/preventive/
//
// CONVENÇÃO DO ÚLTIMO DIA DO MÊS (aprovada por você em 03/12/2026, na revisão
// da E1): cada data original é calculada a partir da data-base; se o dia não
// existe no mês de destino, usa-se o último dia desse mês.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PERIODICITY_UNITS, assertPeriodicity, addPeriods, mvpCalendar, originalDate, allowedStart,
  cycleIntervalDays, minCycleIntervalDays, minIntervalDaysForPeriodicity,
} from "./calendar.js";
import { isIsoDate } from "./operationalDate.js";

const mensal = { quantidade: 1, unidade: "mes" };
const seq = (dataBase, periodicidade, k) => {
  const cal = mvpCalendar({ dataBase, periodicidade });
  return Array.from({ length: k }, (_, i) => originalDate(cal, i + 1));
};

test("unidades de periodicidade aceitas", () => {
  assert.deepEqual([...PERIODICITY_UNITS], ["dia", "semana", "mes", "ano"]);
  assert.throws(() => assertPeriodicity({ quantidade: 0, unidade: "mes" }), /periodicidade inválida/);
  assert.throws(() => assertPeriodicity({ quantidade: 1.5, unidade: "mes" }), /periodicidade inválida/);
  assert.throws(() => assertPeriodicity({ quantidade: 1, unidade: "trimestre" }), /periodicidade inválida/);
  assert.throws(() => assertPeriodicity(null), /periodicidade inválida/);
});

test("addPeriods por dia, semana, mês e ano", () => {
  assert.equal(addPeriods("2026-06-01", { quantidade: 10, unidade: "dia" }, 2), "2026-06-21");
  assert.equal(addPeriods("2026-06-01", { quantidade: 1, unidade: "semana" }, 3), "2026-06-22");
  assert.equal(addPeriods("2026-06-01", { quantidade: 3, unidade: "mes" }, 2), "2026-12-01");
  assert.equal(addPeriods("2026-06-01", { quantidade: 1, unidade: "ano" }, 2), "2028-06-01");
  assert.equal(addPeriods("2026-06-01", mensal, 0), "2026-06-01");
  assert.throws(() => addPeriods("2026-06-01", mensal, -1), /k deve ser/);
});

test("P(1) = data-base na primeira versão (N-14 ii-b)", () => {
  const cal = mvpCalendar({ dataBase: "2026-06-01", periodicidade: mensal });
  assert.equal(cal.primeiraDataOriginal, "2026-06-01");
  assert.equal(originalDate(cal, 1), "2026-06-01");
  assert.equal(originalDate(cal, 2), "2026-07-01");
  assert.equal(originalDate(cal, 13), "2027-06-01");
});

test("último dia do mês: base 31/01 → 28/02 → 31/03 → 30/04 (ancorado na data-base)", () => {
  assert.deepEqual(seq("2026-01-31", mensal, 4), ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
});

test("último dia do mês: datas-base nos dias 29 e 30 (mensal, ano comum e bissexto)", () => {
  assert.deepEqual(seq("2026-01-29", mensal, 4), ["2026-01-29", "2026-02-28", "2026-03-29", "2026-04-29"]);
  assert.deepEqual(seq("2026-01-30", mensal, 4), ["2026-01-30", "2026-02-28", "2026-03-30", "2026-04-30"]);
  assert.deepEqual(seq("2028-01-29", mensal, 3), ["2028-01-29", "2028-02-29", "2028-03-29"]);
  assert.deepEqual(seq("2028-01-30", mensal, 3), ["2028-01-30", "2028-02-29", "2028-03-30"]);
});

test("data-base no dia 28 nunca sofre ajuste (mensal e anual, ano comum e bissexto)", () => {
  assert.deepEqual(seq("2026-01-28", mensal, 4), ["2026-01-28", "2026-02-28", "2026-03-28", "2026-04-28"]);
  assert.deepEqual(seq("2028-02-28", mensal, 3), ["2028-02-28", "2028-03-28", "2028-04-28"]);
  assert.deepEqual(seq("2027-02-28", { quantidade: 1, unidade: "ano" }, 3), ["2027-02-28", "2028-02-28", "2029-02-28"]);
});

test("último dia do mês: anual a partir de 29/02/2028 volta a 29/02 em 2032", () => {
  assert.deepEqual(seq("2028-02-29", { quantidade: 1, unidade: "ano" }, 5),
    ["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
});

test("último dia do mês: semestral a partir de 31/08 e trimestral a partir de 30/11", () => {
  assert.deepEqual(seq("2026-08-31", { quantidade: 6, unidade: "mes" }, 4),
    ["2026-08-31", "2027-02-28", "2027-08-31", "2028-02-29"]);
  assert.deepEqual(seq("2026-11-30", { quantidade: 3, unidade: "mes" }, 4),
    ["2026-11-30", "2027-02-28", "2027-05-30", "2027-08-30"]);
});

test("início permitido: data-base no ciclo 1 (alternativa A); dia seguinte a P(n−1) nos demais", () => {
  const cal = mvpCalendar({ dataBase: "2026-01-01", periodicidade: { quantidade: 6, unidade: "mes" } });
  assert.equal(allowedStart(cal, 1), "2026-01-01");
  assert.equal(allowedStart(cal, 2), "2026-01-02");
  assert.equal(allowedStart(cal, 3), "2026-07-02");
});

test("início permitido depois de uma data original ajustada pelo último dia do mês", () => {
  const cal = mvpCalendar({ dataBase: "2026-01-31", periodicidade: mensal });
  assert.equal(allowedStart(cal, 2), "2026-02-01");
  assert.equal(allowedStart(cal, 3), "2026-03-01");
  assert.equal(allowedStart(cal, 4), "2026-04-01");
});

test("intervalo real entre datas originais consecutivas", () => {
  const cal = mvpCalendar({ dataBase: "2026-01-31", periodicidade: mensal });
  assert.deepEqual([1, 2, 3, 4].map((n) => cycleIntervalDays(cal, n)), [28, 31, 30, 31]);
});

test("menor intervalo real do calendário, exato e sem conversão de meses em dias", () => {
  const cal = (dataBase, periodicidade = mensal) => mvpCalendar({ dataBase, periodicidade });
  assert.equal(minCycleIntervalDays(cal("2026-01-31")), 28);
  assert.equal(minCycleIntervalDays(cal("2026-01-30")), 29);
  assert.equal(minCycleIntervalDays(cal("2026-01-29")), 29);
  assert.equal(minCycleIntervalDays(cal("2026-06-01")), 28);
  assert.equal(minCycleIntervalDays(cal("2028-02-29", { quantidade: 1, unidade: "ano" })), 365);
  assert.equal(minCycleIntervalDays(cal("2026-06-01", { quantidade: 1, unidade: "semana" })), 7);
  assert.equal(minCycleIntervalDays(cal("2026-06-01", { quantidade: 10, unidade: "dia" })), 10);
});

test("menor intervalo real possível de uma periodicidade, para qualquer data-base", () => {
  assert.equal(minIntervalDaysForPeriodicity(mensal), 28);
  assert.equal(minIntervalDaysForPeriodicity({ quantidade: 3, unidade: "mes" }), 89);
  assert.equal(minIntervalDaysForPeriodicity({ quantidade: 6, unidade: "mes" }), 181);
  assert.equal(minIntervalDaysForPeriodicity({ quantidade: 1, unidade: "ano" }), 365);
  assert.equal(minIntervalDaysForPeriodicity({ quantidade: 1, unidade: "semana" }), 7);
});

// Equivalência dos intervalos mínimos: confere as funções exatas contra a
// enumeração direta dos ciclos (sem nenhuma regra de negócio nova).
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
const monthsOf = (p) => (p.unidade === "ano" ? 12 * p.quantidade : p.quantidade);
function bruteMinCycleInterval(cal) {
  // O padrão gregoriano se repete em 4800 meses; percorre um período completo.
  const cycles = 4800 / gcd(monthsOf(cal.periodicidade), 4800);
  let min = Infinity;
  for (let n = 1; n <= cycles; n += 1) min = Math.min(min, cycleIntervalDays(cal, n));
  return min;
}

test("equivalência: minCycleIntervalDays = menor intervalo entre todos os ciclos do calendário", () => {
  const periodicidades = [mensal, { quantidade: 3, unidade: "mes" }, { quantidade: 6, unidade: "mes" }, { quantidade: 1, unidade: "ano" }];
  for (const periodicidade of periodicidades) {
    for (const dataBase of ["2026-01-28", "2026-01-29", "2026-01-30", "2026-01-31", "2026-08-31", "2028-02-29", "2026-11-30"]) {
      const cal = mvpCalendar({ dataBase, periodicidade });
      assert.equal(minCycleIntervalDays(cal), bruteMinCycleInterval(cal), `${dataBase} ${JSON.stringify(periodicidade)}`);
    }
  }
});

test("equivalência: minIntervalDaysForPeriodicity = menor valor entre datas-base de todos os dias do mês", () => {
  const periodicidades = [mensal, { quantidade: 3, unidade: "mes" }, { quantidade: 6, unidade: "mes" }, { quantidade: 1, unidade: "ano" }];
  for (const periodicidade of periodicidades) {
    let min = Infinity;
    for (const ano of [2000, 2001]) {
      for (let mes = 1; mes <= 12; mes += 1) {
        for (const dia of [1, 15, 28, 29, 30, 31]) {
          const dataBase = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
          if (!isIsoDate(dataBase)) continue;
          min = Math.min(min, minCycleIntervalDays(mvpCalendar({ dataBase, periodicidade })));
        }
      }
    }
    assert.equal(minIntervalDaysForPeriodicity(periodicidade), min, JSON.stringify(periodicidade));
  }
});

test("número do ciclo e data-base inválidos são recusados", () => {
  const cal = mvpCalendar({ dataBase: "2026-06-01", periodicidade: mensal });
  assert.throws(() => originalDate(cal, 0), /ciclo/);
  assert.throws(() => allowedStart(cal, 1.5), /ciclo/);
  assert.throws(() => mvpCalendar({ dataBase: "01/06/2026", periodicidade: mensal }), /dataBase/);
});

test("o calendário é imutável", () => {
  const cal = mvpCalendar({ dataBase: "2026-06-01", periodicidade: mensal });
  assert.throws(() => { cal.dataBase = "2026-07-01"; }, TypeError);
  assert.throws(() => { cal.periodicidade.quantidade = 2; }, TypeError);
});
