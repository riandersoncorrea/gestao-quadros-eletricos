// node --test src/domain/preventive/
import { test } from "node:test";
import assert from "node:assert/strict";
import { mvpCalendar } from "./calendar.js";
import { buildCycle, openActivitySituation, classifyCompletion } from "./cycle.js";
import {
  canChangeOperationalForecast, FORECAST_DENIAL, validateForecastChange, FORECAST_ERROR,
  applyForecastChange, OPEN_ACTIVITY_STATUS,
} from "./operationalForecast.js";

const SLZ = "unidade-slz";
const EFC = "unidade-efc";
const OUTRA = "unidade-outra";

const activity = Object.freeze({
  id: "ativ-1",
  status: OPEN_ACTIVITY_STATUS,
  data_original: "2026-06-01",
  tolerancia_dias: 14,
  previsao_operacional: "2026-06-01",
  unidade_operacional_id: SLZ,
});

// Atividade de SLZ, SLZ selecionada, unidade ativa e com escrita liberada.
const ok = { selectedUnitId: SLZ, activityUnitId: SLZ, unitIsActive: true, unitAllowsWrite: true };
const can = (args) => ({ ...canChangeOperationalForecast({ ...ok, ...args }) });

test("R3: Administrador geral opera em qualquer unidade ativa e com escrita liberada", () => {
  const geral = { role: "admin", access: { todas: true, unidadeIds: [] } };
  assert.deepEqual(can(geral), { allowed: true, reason: null });
  assert.deepEqual(can({ ...geral, selectedUnitId: OUTRA, activityUnitId: OUTRA }), { allowed: true, reason: null });
});

test("R3: Administrador local só nas unidades vinculadas", () => {
  const local = { role: "admin", access: { todas: false, unidadeIds: [SLZ] } };
  assert.equal(can(local).allowed, true);
  assert.equal(can({ ...local, selectedUnitId: OUTRA, activityUnitId: OUTRA }).reason, FORECAST_DENIAL.SEM_VINCULO_COM_A_UNIDADE);
});

test("R3 (alternativa B): Editor com uma unidade vinculada opera nela", () => {
  const editor = { role: "editor", access: { todas: false, unidadeIds: [SLZ] } };
  assert.equal(can(editor).allowed, true);
  assert.equal(can({ ...editor, selectedUnitId: OUTRA, activityUnitId: OUTRA }).reason, FORECAST_DENIAL.SEM_VINCULO_COM_A_UNIDADE);
});

test("R3 (alternativa B): Editor com várias unidades vinculadas opera nelas, respeitando a unidade selecionada", () => {
  const editor = { role: "editor", access: { todas: false, unidadeIds: [SLZ, OUTRA] } };
  assert.equal(can(editor).allowed, true);
  assert.equal(can({ ...editor, selectedUnitId: OUTRA, activityUnitId: OUTRA }).allowed, true);
  assert.equal(can({ ...editor, selectedUnitId: SLZ, activityUnitId: OUTRA }).reason, FORECAST_DENIAL.FORA_DA_UNIDADE_SELECIONADA);
});

test("R3 (alternativa B): acesso global, isoladamente, não autoriza o Editor; vale o vínculo explícito", () => {
  assert.equal(can({ role: "editor", access: { todas: true, unidadeIds: [] } }).reason, FORECAST_DENIAL.SEM_VINCULO_COM_A_UNIDADE);
  const globalComVinculo = { role: "editor", access: { todas: true, unidadeIds: [SLZ] } };
  assert.equal(can(globalComVinculo).allowed, true);
  assert.equal(can({ ...globalComVinculo, selectedUnitId: OUTRA, activityUnitId: OUTRA }).reason, FORECAST_DENIAL.SEM_VINCULO_COM_A_UNIDADE);
});

test("R3: Inspetor e Visualizador não alteram", () => {
  for (const role of ["inspetor", "viewer", undefined]) {
    assert.deepEqual(can({ role, access: { todas: true, unidadeIds: [SLZ] } }),
      { allowed: false, reason: FORECAST_DENIAL.PERFIL_SEM_PERMISSAO });
  }
});

test("R3: perfil sem dados de acesso não altera", () => {
  for (const access of [null, undefined, "todas"]) {
    assert.equal(can({ role: "admin", access }).reason, FORECAST_DENIAL.SEM_DADOS_DE_ACESSO);
  }
});

test("R3: unidade selecionada, unidade ativa e escrita liberada são verificadas separadamente", () => {
  const geral = { role: "admin", access: { todas: true, unidadeIds: [] } };
  assert.equal(can({ ...geral, selectedUnitId: OUTRA }).reason, FORECAST_DENIAL.FORA_DA_UNIDADE_SELECIONADA);
  assert.equal(can({ ...geral, unitIsActive: false, unitAllowsWrite: true }).reason, FORECAST_DENIAL.UNIDADE_INATIVA);
  assert.equal(can({ ...geral, unitIsActive: undefined }).reason, FORECAST_DENIAL.UNIDADE_INATIVA);
  assert.equal(can({ ...geral, unitIsActive: true, unitAllowsWrite: false }).reason, FORECAST_DENIAL.UNIDADE_SOMENTE_LEITURA);
  assert.equal(can({ ...geral, unitIsActive: true, unitAllowsWrite: undefined }).reason, FORECAST_DENIAL.UNIDADE_SOMENTE_LEITURA);
});

test("R3: EFC bloqueada enquanto permite_escrita=false, para qualquer perfil", () => {
  const efc = { selectedUnitId: EFC, activityUnitId: EFC, unitIsActive: true, unitAllowsWrite: false };
  for (const role of ["admin", "editor"]) {
    assert.equal(can({ ...efc, role, access: { todas: true, unidadeIds: [EFC] } }).reason, FORECAST_DENIAL.UNIDADE_SOMENTE_LEITURA);
  }
});

test("R2 e R4: só em atividade aberta, com data válida e justificativa não vazia", () => {
  assert.deepEqual(validateForecastChange({ activity, novaPrevisao: "2026-08-01", justificativa: "Parada programada" }), []);
  for (const status of ["concluida", "cancelada", undefined]) {
    assert.deepEqual(validateForecastChange({ activity: { ...activity, status }, novaPrevisao: "2026-08-01", justificativa: "x" }),
      [FORECAST_ERROR.ATIVIDADE_NAO_ABERTA]);
  }
  assert.deepEqual(validateForecastChange({ activity, novaPrevisao: "01/08/2026", justificativa: "x" }),
    [FORECAST_ERROR.DATA_INVALIDA]);
  for (const j of ["", "   ", null, undefined]) {
    assert.deepEqual(validateForecastChange({ activity, novaPrevisao: "2026-08-01", justificativa: j }),
      [FORECAST_ERROR.JUSTIFICATIVA_OBRIGATORIA]);
  }
});

test("R6 a R10 pendentes: nenhum limite de antecipação, adiamento ou pós-vencimento é aplicado", () => {
  for (const nova of ["2026-05-02", "2027-12-31", "2026-06-01"]) {
    assert.deepEqual(validateForecastChange({ activity, novaPrevisao: nova, justificativa: "teste" }), []);
  }
});

test("R2 e R5: muda só a previsão e gera registro imutável com anterior, nova, justificativa, autor e registro", () => {
  const { atividade, registro } = applyForecastChange({
    activity, novaPrevisao: "2026-08-01", justificativa: "  Parada programada da linha  ",
    autorId: "user-1", registradoEm: "2026-06-20T14:00:00-03:00",
  });
  assert.deepEqual({ ...atividade }, { ...activity, previsao_operacional: "2026-08-01" });
  assert.deepEqual({ ...registro }, {
    atividade_id: "ativ-1",
    previsao_anterior: "2026-06-01",
    previsao_nova: "2026-08-01",
    justificativa: "Parada programada da linha",
    autor_id: "user-1",
    registrado_em: "2026-06-20T14:00:00-03:00",
  });
  assert.throws(() => { registro.justificativa = "outra"; }, TypeError);
  assert.throws(() => { atividade.data_original = "2026-07-01"; }, TypeError);
  assert.equal(activity.previsao_operacional, "2026-06-01");
});

test("R5: registradoEm aceita Date válido ou ISO com fuso; recusa data pura, texto sem fuso, número, data inexistente e Date inválido", () => {
  const base = { activity, novaPrevisao: "2026-08-01", justificativa: "ok", autorId: "u" };
  assert.equal(applyForecastChange({ ...base, registradoEm: new Date("2026-06-20T17:00:00Z") }).registro.registrado_em,
    "2026-06-20T17:00:00.000Z");
  assert.equal(applyForecastChange({ ...base, registradoEm: "2026-06-20T14:00:00.250+0000" }).registro.registrado_em,
    "2026-06-20T14:00:00.250+0000");
  for (const registradoEm of ["2026-06-20", "2026-06-20T10:00:00", new Date("x"), 1781000000000, undefined,
    "2026-02-30T10:00:00Z", "2026-04-31T12:00:00Z", "2026-06-20T24:00:00Z"]) {
    assert.throws(() => applyForecastChange({ ...base, registradoEm }), /registradoEm inválido/, String(registradoEm));
  }
});

test("D2: identificação da atividade é obrigatória antes de gerar o registro", () => {
  const base = { novaPrevisao: "2026-08-01", justificativa: "ok", autorId: "u", registradoEm: "2026-06-20T14:00:00Z" };
  for (const id of [undefined, null, "", "   ", 123, {}]) {
    const semId = { ...activity, id };
    assert.deepEqual(validateForecastChange({ activity: semId, novaPrevisao: "2026-08-01", justificativa: "ok" }),
      [FORECAST_ERROR.ATIVIDADE_SEM_IDENTIFICACAO], String(id));
    assert.throws(() => applyForecastChange({ ...base, activity: semId }),
      (e) => e.codes?.includes(FORECAST_ERROR.ATIVIDADE_SEM_IDENTIFICACAO), String(id));
  }
  const semCampoId = Object.fromEntries(Object.entries(activity).filter(([k]) => k !== "id"));
  assert.throws(() => applyForecastChange({ ...base, activity: semCampoId }),
    (e) => e.codes?.includes(FORECAST_ERROR.ATIVIDADE_SEM_IDENTIFICACAO));
  const uuid = "3f1c2b9e-8d4a-4c1e-9b7a-2e5f6a7b8c9d";
  assert.equal(applyForecastChange({ ...base, activity: { ...activity, id: uuid } }).registro.atividade_id, uuid);
});

test("applyForecastChange recusa alteração inválida ou sem autor", () => {
  assert.throws(
    () => applyForecastChange({ activity, novaPrevisao: "2026-08-01", justificativa: "", autorId: "u", registradoEm: "2026-06-20T14:00:00Z" }),
    (e) => e.codes?.includes(FORECAST_ERROR.JUSTIFICATIVA_OBRIGATORIA),
  );
  assert.throws(
    () => applyForecastChange({ activity: { ...activity, status: "cancelada" }, novaPrevisao: "2026-08-01", justificativa: "ok", autorId: "u", registradoEm: "2026-06-20T14:00:00Z" }),
    (e) => e.codes?.includes(FORECAST_ERROR.ATIVIDADE_NAO_ABERTA),
  );
  assert.throws(() => applyForecastChange({ activity, novaPrevisao: "2026-08-01", justificativa: "ok", registradoEm: "2026-06-20T14:00:00Z" }), /autorId/);
});

test("N-16 B: alterar a previsão não muda vencimento, situação nem classificação (exemplo da Revisão 2)", () => {
  const cal = mvpCalendar({ dataBase: "2026-05-01", periodicidade: { quantidade: 1, unidade: "mes" } });
  const cycle = buildCycle(cal, 2, { toleranciaDias: 14 });
  const { atividade } = applyForecastChange({
    activity, novaPrevisao: "2026-08-01", justificativa: "Quadro inacessível", autorId: "u", registradoEm: "2026-06-20T10:00:00-03:00",
  });
  assert.equal(atividade.previsao_operacional, "2026-08-01");
  assert.equal(cycle.vencimento, "2026-06-15");
  const s = openActivitySituation(cycle, "2026-07-01");
  assert.equal(s.situacao, "atrasada");
  assert.equal(s.atrasadaDesde, "2026-06-16");
  assert.equal(classifyCompletion(cycle, "2026-08-01"), "com_atraso");
});
