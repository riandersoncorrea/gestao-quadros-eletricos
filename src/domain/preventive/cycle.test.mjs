// node --test src/domain/preventive/
import { test } from "node:test";
import assert from "node:assert/strict";
import { mvpCalendar } from "./calendar.js";
import {
  officialDueDate, windowStart, buildCycle, validateEffectiveDate, EFFECTIVE_DATE_ERROR, EFFECTIVE_DATE_PENDING,
  classifyCompletion, COMPLETION_CLASS, openActivitySituation, OPEN_SITUATION,
} from "./cycle.js";

const mensal = mvpCalendar({ dataBase: "2026-05-01", periodicidade: { quantidade: 1, unidade: "mes" } });
// Ciclo 2: DO 01/06; tolerância ilustrativa de 14 dias (D-05 pendente) → V 15/06 (exemplo da Revisão 2).
const c2 = buildCycle(mensal, 2, { toleranciaDias: 14, fixadaEm: "2026-05-20" });
const validate = (args) => {
  const r = validateEffectiveDate({ cycle: c2, hoje: "2026-06-12", ...args });
  return { erros: [...r.erros], pendencias: [...r.pendencias] };
};

test("vencimento oficial = DO + tolerância fixada (N-16 B) e início da janela = DO − tolerância", () => {
  assert.equal(officialDueDate("2026-06-01", 14), "2026-06-15");
  assert.equal(officialDueDate("2026-06-01", 0), "2026-06-01");
  assert.equal(windowStart("2026-06-01", 14), "2026-05-18");
  assert.throws(() => officialDueDate("2026-06-01", 1.5), /inteiro/);
});

test("buildCycle reúne as datas do ciclo", () => {
  assert.deepEqual({ ...c2 }, {
    n: 2,
    dataOriginal: "2026-06-01",
    inicioPermitido: "2026-05-02",
    inicioJanela: "2026-05-18",
    vencimento: "2026-06-15",
    toleranciaDias: 14,
    toleranciaFixadaEm: "2026-05-20",
  });
  assert.throws(() => { c2.vencimento = "2026-08-15"; }, TypeError);
});

test("data efetiva: futura, antes do início permitido e inválida são recusadas", () => {
  assert.deepEqual(validate({ dataEfetiva: "2026-06-10" }), { erros: [], pendencias: [] });
  assert.deepEqual(validate({ dataEfetiva: "2026-06-13" }), { erros: [EFFECTIVE_DATE_ERROR.FUTURA], pendencias: [] });
  assert.deepEqual(validate({ dataEfetiva: "2026-05-01" }), { erros: [EFFECTIVE_DATE_ERROR.ANTES_DO_INICIO_PERMITIDO], pendencias: [] });
  assert.deepEqual(validate({ dataEfetiva: "10/06/2026" }), { erros: [EFFECTIVE_DATE_ERROR.DATA_INVALIDA], pendencias: [] });
});

test("sem limite superior além de hoje: atividade atrasada continua executável", () => {
  assert.deepEqual(validate({ dataEfetiva: "2026-08-01", hoje: "2026-08-01" }), { erros: [], pendencias: [] });
});

test("data efetiva anterior à da execução anterior é recusada (vale em qualquer alternativa da N-21)", () => {
  assert.deepEqual(validate({ dataEfetiva: "2026-06-09", dataEfetivaAnterior: "2026-06-10" }),
    { erros: [EFFECTIVE_DATE_ERROR.ANTERIOR_A_EXECUCAO_ANTERIOR], pendencias: [] });
  assert.deepEqual(validate({ dataEfetiva: "2026-06-11", dataEfetivaAnterior: "2026-06-10" }), { erros: [], pendencias: [] });
});

test("N-21 PENDENTE: mesma data da execução anterior não é aceita nem recusada — volta como pendência", () => {
  const r = validate({ dataEfetiva: "2026-06-10", dataEfetivaAnterior: "2026-06-10" });
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.pendencias, [EFFECTIVE_DATE_PENDING.MESMA_DATA_DA_EXECUCAO_ANTERIOR_N21]);
});

test("classificação: antecipado, no prazo (vencimento inclusivo) e com atraso", () => {
  assert.equal(classifyCompletion(c2, "2026-05-02"), COMPLETION_CLASS.ANTECIPADO);
  assert.equal(classifyCompletion(c2, "2026-05-17"), COMPLETION_CLASS.ANTECIPADO);
  assert.equal(classifyCompletion(c2, "2026-05-18"), COMPLETION_CLASS.NO_PRAZO);
  assert.equal(classifyCompletion(c2, "2026-06-15"), COMPLETION_CLASS.NO_PRAZO);
  assert.equal(classifyCompletion(c2, "2026-06-16"), COMPLETION_CLASS.COM_ATRASO);
  assert.throws(() => classifyCompletion(c2, "2026-05-01"), /início permitido/);
});

test("tolerância zero na classificação: só a própria DO é no prazo", () => {
  const c = buildCycle(mensal, 2, { toleranciaDias: 0 });
  assert.equal(c.inicioJanela, "2026-06-01");
  assert.equal(c.vencimento, "2026-06-01");
  assert.equal(classifyCompletion(c, "2026-05-31"), COMPLETION_CLASS.ANTECIPADO);
  assert.equal(classifyCompletion(c, "2026-06-01"), COMPLETION_CLASS.NO_PRAZO);
  assert.equal(classifyCompletion(c, "2026-06-02"), COMPLETION_CLASS.COM_ATRASO);
});

test("alternativa A: no ciclo 1 a janela não autoriza execução antes da data-base", () => {
  const c1 = buildCycle(mensal, 1, { toleranciaDias: 14 });
  assert.equal(c1.inicioPermitido, "2026-05-01");
  assert.equal(c1.inicioJanela, "2026-04-17");
  for (const d of ["2026-04-17", "2026-04-30"]) {
    assert.deepEqual([...validateEffectiveDate({ cycle: c1, dataEfetiva: d, hoje: "2026-05-20" }).erros],
      [EFFECTIVE_DATE_ERROR.ANTES_DO_INICIO_PERMITIDO]);
  }
  assert.equal(classifyCompletion(c1, "2026-05-01"), COMPLETION_CLASS.NO_PRAZO);
  assert.throws(() => classifyCompletion(c1, "2026-04-30"), /início permitido/);
});

test("situação da atividade aberta: atrasada desde o dia seguinte ao vencimento (N-20)", () => {
  assert.equal(openActivitySituation(c2, "2026-06-10").situacao, OPEN_SITUATION.EM_DIA);
  assert.equal(openActivitySituation(c2, "2026-06-15").situacao, OPEN_SITUATION.VENCE_HOJE);
  const late = openActivitySituation(c2, "2026-06-16");
  assert.equal(late.situacao, OPEN_SITUATION.ATRASADA);
  assert.equal(late.atrasadaDesde, "2026-06-16");
  assert.equal(late.vencimento, "2026-06-15");
});

test("situação: aguardando o início permitido e indicação de antes da DO", () => {
  const s = openActivitySituation(c2, "2026-05-01");
  assert.equal(s.situacao, OPEN_SITUATION.AGUARDANDO_INICIO);
  assert.equal(s.disponivelAPartirDe, "2026-05-02");
  assert.equal(s.antesDaDataOriginal, true);
  assert.equal(openActivitySituation(c2, "2026-06-02").antesDaDataOriginal, false);
});
