// node --test src/domain/preventive/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  OPERATIONAL_TIME_ZONE, MIN_YEAR, MAX_YEAR, isIsoDate, assertIsoDate, compareDates, minDate, maxDate,
  addDays, daysBetween, addMonthsClamped, isIsoInstantWithOffset, assertInstant, isValidInstant,
  toOperationalDate, todayOperational,
} from "./operationalDate.js";

test("fuso operacional único e centralizado (N-20)", () => {
  assert.equal(OPERATIONAL_TIME_ZONE, "America/Fortaleza");
});

test("isIsoDate aceita só datas de calendário existentes", () => {
  assert.equal(isIsoDate("2026-12-03"), true);
  assert.equal(isIsoDate("2028-02-29"), true);
  assert.equal(isIsoDate("2026-02-29"), false);
  assert.equal(isIsoDate("2026-13-01"), false);
  assert.equal(isIsoDate("2026-12-3"), false);
  assert.equal(isIsoDate("03/12/2026"), false);
  assert.equal(isIsoDate("2026-12-03T00:00:00Z"), false);
  assert.equal(isIsoDate(null), false);
  assert.throws(() => assertIsoDate("2026-02-30", "dataOriginal"), /dataOriginal/);
});

test("anos 0000 a 0099: sem deslocamento para 1900 (gregoriano proléptico)", () => {
  assert.equal(MIN_YEAR, 0);
  assert.equal(MAX_YEAR, 9999);
  assert.equal(isIsoDate("0004-02-29"), true);
  assert.equal(isIsoDate("0000-02-29"), true);
  assert.equal(isIsoDate("0100-02-29"), false);
  assert.equal(isIsoDate("0400-02-29"), true);
  assert.equal(addDays("0099-12-31", 1), "0100-01-01");
  assert.equal(addDays("0004-02-28", 1), "0004-02-29");
  assert.equal(addMonthsClamped("0099-11-30", 3), "0100-02-28");
  assert.equal(daysBetween("0099-12-31", "0100-01-01"), 1);
});

test("resultado fora da faixa 0000–9999 é recusado", () => {
  assert.throws(() => addDays("9999-12-31", 1), RangeError);
  assert.throws(() => addDays("0000-01-01", -1), RangeError);
  assert.throws(() => addMonthsClamped("9999-12-31", 1), RangeError);
});

test("compareDates, minDate e maxDate", () => {
  assert.equal(compareDates("2026-06-15", "2026-06-16"), -1);
  assert.equal(compareDates("2026-06-16", "2026-06-16"), 0);
  assert.equal(compareDates("2026-07-01", "2026-06-30"), 1);
  assert.equal(minDate("2026-07-10", "2026-08-01"), "2026-07-10");
  assert.equal(maxDate("2026-07-10", "2026-08-01"), "2026-08-01");
});

test("addDays atravessa meses, anos e fevereiro bissexto", () => {
  assert.equal(addDays("2026-06-01", 14), "2026-06-15");
  assert.equal(addDays("2026-06-15", 1), "2026-06-16");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2026-06-01", 0), "2026-06-01");
  assert.throws(() => addDays("2026-06-01", 1.5), /inteiro/);
});

test("daysBetween conta dias de calendário", () => {
  assert.equal(daysBetween("2026-01-31", "2026-02-28"), 28);
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(daysBetween("2026-06-15", "2026-06-01"), -14);
});

test("convenção do último dia do mês (aprovada em 03/12/2026): addMonthsClamped", () => {
  assert.equal(addMonthsClamped("2026-01-15", 1), "2026-02-15");
  assert.equal(addMonthsClamped("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsClamped("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonthsClamped("2026-01-31", 2), "2026-03-31");
  assert.equal(addMonthsClamped("2026-11-30", 3), "2027-02-28");
  assert.equal(addMonthsClamped("2028-02-29", 12), "2029-02-28");
  assert.equal(addMonthsClamped("2026-03-31", -1), "2026-02-28");
});

test("toOperationalDate converte instantes para a data de America/Fortaleza (UTC−3)", () => {
  assert.equal(toOperationalDate("2026-12-03T02:59:59Z"), "2026-12-02");
  assert.equal(toOperationalDate("2026-12-03T03:00:00Z"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-02T23:30:00-03:00"), "2026-12-02");
  assert.equal(toOperationalDate("2026-12-03T01:00:00+01:00"), "2026-12-02");
  assert.equal(toOperationalDate(new Date("2026-12-03T12:00:00Z")), "2026-12-03");
});

test("21:00 a 23:59 em Fortaleza continuam no mesmo dia (00:00Z a 02:59Z do dia seguinte)", () => {
  assert.equal(toOperationalDate("2026-12-03T21:00:00-03:00"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-04T00:00:00Z"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-03T20:59:59-03:00"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-03T23:59:59.999-03:00"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-04T02:59:59.999Z"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-04T03:00:00Z"), "2026-12-04");
});

test("formatos de instante aceitos: Z, ±hh:mm, ±hhmm, sem segundos e frações de segundo", () => {
  assert.equal(toOperationalDate("2026-12-03T02:00:00+0000"), "2026-12-02");
  assert.equal(toOperationalDate("2026-12-03T02:59:59.999Z"), "2026-12-02");
  assert.equal(toOperationalDate("2026-12-03T03:00:00.000Z"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-03T00:00:00.123456-03:00"), "2026-12-03");
  assert.equal(toOperationalDate("2026-12-03T12:00+14:00"), "2026-12-02");
  assert.equal(isIsoInstantWithOffset("2026-12-03T02:00Z"), true);
  assert.equal(isIsoInstantWithOffset("2026-12-03T02:00:00+00:00"), true);
});

test("D1: data inexistente dentro do instante é recusada, nunca convertida para outro dia", () => {
  for (const s of ["2026-02-30T10:00:00Z", "2026-04-31T12:00:00Z", "2026-02-29T12:00:00-03:00", "2026-06-31T00:00:00+0000", "0003-02-29T12:00:00Z"]) {
    assert.equal(isIsoInstantWithOffset(s), false, s);
    assert.throws(() => toOperationalDate(s), /instante inválido/, s);
  }
});

test("D1: datas válidas próximas aos limites são aceitas", () => {
  assert.equal(toOperationalDate("2026-02-28T23:59:59-03:00"), "2026-02-28");
  assert.equal(toOperationalDate("2028-02-29T12:00:00Z"), "2028-02-29");
  assert.equal(toOperationalDate("2026-04-30T12:00:00Z"), "2026-04-30");
  assert.equal(toOperationalDate("2026-12-31T23:59:59.999-03:00"), "2026-12-31");
  assert.equal(toOperationalDate("2027-01-01T02:59:59Z"), "2026-12-31");
});

test("D1: anos 0000 a 0099 em instantes, com ano de quatro dígitos e calendário proléptico", () => {
  assert.equal(toOperationalDate("0050-03-01T12:00:00Z"), "0050-03-01");
  assert.equal(toOperationalDate("0004-02-29T12:00:00Z"), "0004-02-29");
  assert.equal(toOperationalDate("0099-12-31T12:00:00Z"), "0099-12-31");
  assert.equal(toOperationalDate("0000-06-01T12:00:00Z"), "0000-06-01");
  assert.equal(toOperationalDate("1500-03-01T12:00:00Z"), "1500-03-01");
});

test("D1: hora, minuto, segundo e fuso inválidos são recusados", () => {
  for (const s of ["2026-12-03T24:00:00Z", "2026-12-03T23:60:00Z", "2026-12-03T23:59:60Z", "2026-12-03T10:00:00+24:00", "2026-12-03T10:00:00+03:60", "2026-12-03T7:00:00Z"]) {
    assert.equal(isIsoInstantWithOffset(s), false, s);
    assert.throws(() => toOperationalDate(s), /instante inválido/, s);
  }
});

test("D1/D3: recusa data pura, texto sem fuso, número, Date inválido e textos fora do formato", () => {
  assert.throws(() => toOperationalDate("2026-12-03"), /já é uma data de calendário/);
  for (const v of ["2026-12-03T10:00:00", "2026-12-03 02:00:00+00", "2026-12-03T02:00:00+00", "ontem", "", Date.UTC(2026, 11, 3, 2), new Date("x"), null, undefined]) {
    assert.throws(() => toOperationalDate(v), /instante inválido/, String(v));
  }
  assert.equal(isIsoInstantWithOffset("2026-12-03"), false);
  assert.equal(isIsoInstantWithOffset("2026-12-03T10:00:00"), false);
});

test("D3: contrato único de instante — Date válido ou ISO com fuso; devolve Date", () => {
  assert.equal(assertInstant("2026-12-03T10:00:00-03:00").toISOString(), "2026-12-03T13:00:00.000Z");
  const d = new Date("2026-12-03T13:00:00Z");
  assert.equal(assertInstant(d), d);
  assert.equal(isValidInstant("2026-12-03T10:00:00Z"), true);
  for (const v of [1781000000000, "2026-12-03", "2026-12-03T10:00:00", new Date("x"), "2026-02-30T10:00:00Z", {}]) {
    assert.equal(isValidInstant(v), false, String(v));
  }
  assert.throws(() => assertInstant(1781000000000, "registradoEm"), /registradoEm inválido/);
});

test("todayOperational usa o fuso operacional, não o do ambiente", () => {
  assert.equal(todayOperational(new Date("2026-12-04T01:00:00Z")), "2026-12-03");
  assert.equal(todayOperational(new Date("2026-12-04T03:00:00Z")), "2026-12-04");
});
