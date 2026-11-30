// node --test src/domain/thermographyPriority.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyThermographyDeltaT, classifyThermographyPoint, computeDeltaT,
  thermographyComputedFields, storedThermographyClassification, bandForPriority,
  THERMO_PRIORITY_BANDS, NO_ACTION_LABEL, UNCLASSIFIED_REASON,
} from "./thermographyPriority.js";
import { dimensionScores, analysisFlags } from "./healthIndex.js";

// --- Tabela da sprint (seção 8) ---------------------------------------------
const TABLE = [
  [1, 4, "Baixo"], [15, 4, "Baixo"],
  [15.5, 3, "Médio"], [16, 3, "Médio"], [25, 3, "Médio"],
  [25.5, 2, "Alto"], [26, 2, "Alto"], [40, 2, "Alto"],
  [40.1, 1, "Muito Alto"], [45, 1, "Muito Alto"],
];

for (const [dt, prioridade, risco] of TABLE) {
  test(`ΔT ${dt} °C → Prioridade ${prioridade} — ${risco}`, () => {
    const r = classifyThermographyDeltaT(dt);
    assert.equal(r.classificado, true);
    assert.equal(r.prioridade, prioridade);
    assert.equal(r.risco, risco);
  });
}

test("ação recomendada de cada prioridade (P4 sem ação na tabela)", () => {
  assert.equal(classifyThermographyDeltaT(10).acao, null);
  assert.equal(classifyThermographyDeltaT(10).acaoLabel, NO_ACTION_LABEL);
  assert.equal(classifyThermographyDeltaT(20).acao, "Reparo em até 1 ano");
  assert.equal(classifyThermographyDeltaT(30).acao, "Reparo em até 3 meses");
  assert.equal(classifyThermographyDeltaT(50).acao, "Reparo imediato");
});

for (const [label, dt, motivo] of [
  ["0 °C", 0, UNCLASSIFIED_REASON.FORA_DA_TABELA],
  ["-2 °C", -2, UNCLASSIFIED_REASON.FORA_DA_TABELA],
  ["nulo", null, UNCLASSIFIED_REASON.SEM_DADOS],
  ["indefinido", undefined, UNCLASSIFIED_REASON.SEM_DADOS],
  ["vazio", "", UNCLASSIFIED_REASON.SEM_DADOS],
  ["texto inválido", "abc", UNCLASSIFIED_REASON.INVALIDO],
  ["NaN", NaN, UNCLASSIFIED_REASON.INVALIDO],
  ["Infinity", Infinity, UNCLASSIFIED_REASON.INVALIDO],
]) {
  test(`ΔT ${label} → não classificado (${motivo})`, () => {
    const r = classifyThermographyDeltaT(dt);
    assert.equal(r.classificado, false);
    assert.equal(r.prioridade, null);
    assert.equal(r.risco, null);
    assert.equal(r.acao, null);
    assert.equal(r.motivo, motivo);
    assert.ok(r.mensagem);
  });
}

test("limites: imediatamente abaixo/acima de 0, 15, 25 e 40 (sem lacunas)", () => {
  const p = (dt) => classifyThermographyDeltaT(dt).prioridade;
  assert.equal(p(0.0001), 4);
  assert.equal(p(14.9999), 4); assert.equal(p(15.0001), 3);
  assert.equal(p(24.9999), 3); assert.equal(p(25.0001), 2);
  assert.equal(p(39.9999), 2); assert.equal(p(40.0001), 1);
  assert.equal(p(-0.0001), null);
});

test("as faixas cobrem (0, ∞) em ordem e sem limites extras", () => {
  assert.deepEqual(THERMO_PRIORITY_BANDS.map((b) => [b.prioridade, b.ate]), [[4, 15], [3, 25], [2, 40], [1, Infinity]]);
});

// --- ΔT (regra existente: medida − ambiente) --------------------------------
test("ΔT = medida − ambiente, com decimais exatos (sem erro de ponto flutuante)", () => {
  assert.equal(computeDeltaT("55.3", "30.3"), 25); // em JS puro: 25.000000000000004
  assert.equal(computeDeltaT("70.1", "30"), 40.1);
  assert.equal(computeDeltaT("45,5", "30"), 15.5); // vírgula decimal
  assert.equal(computeDeltaT(65, 25), 40);
  assert.equal(computeDeltaT("28", "30"), -2);
  assert.equal(computeDeltaT("30.004", "15"), 15.004);
});

test("o caso 55,3 − 30,3 fica em Prioridade 3 (não cai em 2 por erro binário)", () => {
  assert.equal(classifyThermographyPoint({ temperatura: "55.3", temperatura_ambiente: "30.3" }).prioridade, 3);
  assert.equal(classifyThermographyPoint({ temperatura: "70.3", temperatura_ambiente: "30.3" }).prioridade, 2);
});

test("ΔT sem dados ou inválido; divisão por zero não se aplica (só subtração)", () => {
  assert.equal(computeDeltaT("", "30"), null);
  assert.equal(computeDeltaT("50", ""), null);
  assert.equal(computeDeltaT(null, undefined), null);
  assert.ok(Number.isNaN(computeDeltaT("5O", "30")));
  assert.equal(classifyThermographyPoint({ temperatura: "50", temperatura_ambiente: "" }).motivo, UNCLASSIFIED_REASON.SEM_DADOS);
  assert.equal(classifyThermographyPoint({ temperatura: "x", temperatura_ambiente: "30" }).motivo, UNCLASSIFIED_REASON.INVALIDO);
  assert.equal(classifyThermographyPoint({}).classificado, false);
});

test("recalcula ao alterar a temperatura medida", () => {
  let point = { temperatura: "40", temperatura_ambiente: "30" };
  assert.equal(classifyThermographyPoint(point).prioridade, 4);
  point = { ...point, temperatura: "50" };
  assert.equal(classifyThermographyPoint(point).prioridade, 3);
  point = { ...point, temperatura: "80" };
  assert.equal(classifyThermographyPoint(point).prioridade, 1);
});

test("recalcula ao alterar a temperatura ambiente", () => {
  let point = { temperatura: "70", temperatura_ambiente: "25" };
  assert.equal(classifyThermographyPoint(point).prioridade, 1);
  point = { ...point, temperatura_ambiente: "35" };
  assert.equal(classifyThermographyPoint(point).prioridade, 2);
  point = { ...point, temperatura_ambiente: "75" };
  assert.equal(classifyThermographyPoint(point).classificado, false);
});

// --- Gravação de ponto novo --------------------------------------------------
test("ponto novo grava delta_t exato + prioridade e não preenche criticidade", () => {
  assert.deepEqual(thermographyComputedFields({ temperatura: "72", temperatura_ambiente: "30" }), { delta_t: 42, prioridade: 1, criticidade: null });
  assert.deepEqual(thermographyComputedFields({ temperatura: "55.3", temperatura_ambiente: "30.3" }), { delta_t: 25, prioridade: 3, criticidade: null });
  assert.deepEqual(thermographyComputedFields({ temperatura: "28", temperatura_ambiente: "30" }), { delta_t: -2, prioridade: null, criticidade: null });
  assert.deepEqual(thermographyComputedFields({ temperatura: "50", temperatura_ambiente: "" }), { delta_t: null, prioridade: null, criticidade: null });
});

test("criticidade de rascunho antigo não é gravada nem altera a prioridade", () => {
  const fromOldDraft = { temperatura: "35", temperatura_ambiente: "30", criticidade: "A" };
  assert.deepEqual(thermographyComputedFields(fromOldDraft), { delta_t: 5, prioridade: 4, criticidade: null });
});

test("salvar e recuperar: a prioridade gravada volta com o mesmo risco/ação", () => {
  const saved = { temperatura: 68.5, temperatura_ambiente: 30, ...thermographyComputedFields({ temperatura: "68.5", temperatura_ambiente: "30" }) };
  assert.deepEqual(storedThermographyClassification(saved), { tipo: "prioridade", prioridade: 2, risco: "Alto", acaoLabel: "Reparo em até 3 meses" });
  // PostgREST pode devolver smallint como número; aceita também string.
  assert.equal(storedThermographyClassification({ prioridade: "1" }).risco, "Muito Alto");
  assert.equal(bandForPriority(5), null);
});

// --- Registros históricos ------------------------------------------------------
test("histórico: A/B/C/D é exibido como gravado, sem recalcular pelo ΔT", () => {
  const legacy = { temperatura: 90, temperatura_ambiente: 30, delta_t: 60, criticidade: "C", prioridade: null };
  assert.deepEqual(storedThermographyClassification(legacy), { tipo: "criticidade_legada", criticidade: "C" });
  // Linha antiga, antes da 0038 (sem a coluna prioridade no select).
  const { prioridade, ...semColuna } = legacy;
  assert.equal(prioridade, null);
  assert.deepEqual(storedThermographyClassification(semColuna), { tipo: "criticidade_legada", criticidade: "C" });
  assert.equal(legacy.criticidade, "C"); // nada foi reescrito
  assert.deepEqual(storedThermographyClassification({ delta_t: 50 }), { tipo: "nenhuma" });
});

test("Índice de Saúde segue igual para registros históricos (A/B/C/D)", () => {
  const thermo = (criticidade) => [{ criticidade, equipamento: "Disj", ponto: "L1", delta_t: 50 }];
  assert.equal(dimensionScores({ thermography: thermo("A") }).termografia, 0);
  assert.equal(dimensionScores({ thermography: thermo("B") }).termografia, 45);
  assert.equal(dimensionScores({ thermography: thermo("C") }).termografia, 75);
  assert.equal(dimensionScores({ thermography: thermo("D") }).termografia, 92);
  assert.equal(dimensionScores({ thermography: [] }).termografia, null);
  assert.deepEqual(analysisFlags({ thermography: thermo("A") }).map((f) => f.tipo), ["termo_critico"]);
  assert.deepEqual(analysisFlags({ thermography: thermo("B") }).map((f) => f.tipo), ["termo_alto"]);
});

// --- Alertas (opção B, 30/11/2026) e pontuação ------------------------------
const novoPonto = (temperatura, temperatura_ambiente, extra = {}) => ({
  equipamento: "Disjuntor geral", ponto: "Borne L1", temperatura, temperatura_ambiente,
  ...thermographyComputedFields({ temperatura, temperatura_ambiente }), ...extra,
});

test("alerta: Prioridade 1 → 'Ponto quente crítico' (termo_critico, crítica)", () => {
  const flags = analysisFlags({ thermography: [novoPonto("80", "30")] });
  assert.equal(flags.length, 1);
  assert.equal(flags[0].tipo, "termo_critico");
  assert.equal(flags[0].severidade, "critica");
  assert.equal(flags[0].categoria, "Termografia");
  assert.equal(flags[0].mensagem, "Ponto quente crítico: Disjuntor geral Borne L1 (ΔT 50 °C · Prioridade 1)");
});

test("alerta: Prioridade 2 → 'Ponto quente relevante' (termo_alto, alta)", () => {
  const flags = analysisFlags({ thermography: [novoPonto("60", "30")] });
  assert.deepEqual(flags.map((f) => [f.tipo, f.severidade]), [["termo_alto", "alta"]]);
  assert.equal(flags[0].mensagem, "Ponto quente relevante: Disjuntor geral Borne L1 (Prioridade 2)");
});

test("alerta: Prioridades 3 e 4 e não classificado não geram alerta", () => {
  assert.deepEqual(analysisFlags({ thermography: [novoPonto("50", "30")] }), []); // P3
  assert.deepEqual(analysisFlags({ thermography: [novoPonto("40", "30")] }), []); // P4
  assert.deepEqual(analysisFlags({ thermography: [novoPonto("28", "30")] }), []); // ΔT ≤ 0
  assert.deepEqual(analysisFlags({ thermography: [novoPonto("", "30")] }), []); // sem dados
});

test("alerta: no limite (40 → P2 relevante; 40,1 → P1 crítico)", () => {
  assert.equal(analysisFlags({ thermography: [novoPonto("70", "30")] })[0].tipo, "termo_alto");
  assert.equal(analysisFlags({ thermography: [novoPonto("70.1", "30")] })[0].tipo, "termo_critico");
});

test("alerta: prioridade lida do banco como string também funciona; sem nome não deixa espaços", () => {
  const flags = analysisFlags({ thermography: [{ prioridade: "1", criticidade: null, delta_t: 41 }] });
  assert.equal(flags[0].mensagem, "Ponto quente crítico: (ΔT 41 °C · Prioridade 1)");
});

test("sem duplicidade: no máximo um alerta por ponto; criticidade antiga tem precedência", () => {
  // Linha hipotética com as duas (ex.: editada à mão no banco): vale a regra antiga.
  assert.deepEqual(analysisFlags({ thermography: [{ criticidade: "A", prioridade: 1, delta_t: 50 }] }).map((f) => f.tipo), ["termo_critico"]);
  assert.deepEqual(analysisFlags({ thermography: [{ criticidade: "C", prioridade: 1, delta_t: 50 }] }), []);
  assert.deepEqual(analysisFlags({ thermography: [{ criticidade: "B", prioridade: 1, delta_t: 50 }] }).map((f) => f.tipo), ["termo_alto"]);
  // Inspeção mista (antigo A + novo P1 + novo P3): um alerta para cada ponto quente.
  const mista = [{ criticidade: "A", equipamento: "X", delta_t: 8.7 }, novoPonto("80", "30"), novoPonto("50", "30")];
  assert.deepEqual(analysisFlags({ thermography: mista }).map((f) => f.tipo), ["termo_critico", "termo_critico"]);
});

test("registros antigos: mensagens dos alertas A/B idênticas às de antes", () => {
  const flags = analysisFlags({ thermography: [
    { criticidade: "A", equipamento: "34.6", ponto: "34.4", delta_t: 8.699999999999996 },
    { criticidade: "B", ponto: "33.0" },
    { criticidade: "C", ponto: "33.0" },
  ] });
  assert.deepEqual(flags.map((f) => f.mensagem), [
    "Ponto quente crítico: 34.6 34.4 (ΔT 8.699999999999996 °C)",
    "Ponto quente relevante:  33.0", // espaço duplo: comportamento original, preservado
  ]);
});

test("pontuação: ponto novo NÃO entra no cálculo numérico (sem equivalência com A–D)", () => {
  // Comportamento atual mantido: sem criticidade a dimensão vale 90 —
  // P1 e P4 dão a mesma nota. Integração numérica fica para outra sprint.
  assert.equal(dimensionScores({ thermography: [novoPonto("80", "30")] }).termografia, 90);
  assert.equal(dimensionScores({ thermography: [novoPonto("40", "30")] }).termografia, 90);
  // Inspeção mista: a nota segue só a criticidade antiga.
  assert.equal(dimensionScores({ thermography: [{ criticidade: "C" }, novoPonto("80", "30")] }).termografia, 75);
});
