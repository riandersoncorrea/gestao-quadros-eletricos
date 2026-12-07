// N-13 — "Alterar previsão operacional" (regras R1 a R5, aprovadas em
// 03/12/2026). Funções puras.
//
//  - R1: é a única operação sobre datas da atividade; não existe data agendada.
//  - R2: só em atividade aberta; muda somente a previsão operacional. Não cria
//    atividade nem ciclo e não altera DO, vencimento oficial, tolerância,
//    calendário, classificação, absorção nem indicadores.
//  - R3: perfis e unidades (interpretação aprovada por você em 03/12/2026, na
//    revisão da E1 — alternativa B; registro na Revisão 3 pendente):
//      · Administrador geral (role admin + acesso a todas as unidades): pode
//        operar em qualquer unidade;
//      · Administrador local: só nas unidades vinculadas;
//      · Editor: só nas unidades vinculadas explicitamente. O acesso global,
//        isoladamente, NÃO autoriza o Editor;
//      · Inspetor e Visualizador: nunca.
//    Em todos os casos a atividade deve ser da unidade selecionada no sistema,
//    e essa unidade deve estar ativa no cadastro e com escrita liberada (EFC
//    bloqueada enquanto permite_escrita=false). São três condições distintas.
//    Este predicado só espelha a regra; a validação de segurança no banco é
//    obrigatória e será feita em etapa futura e separada.
//  - R4: justificativa obrigatória, texto livre não vazio.
//  - R5: cada alteração gera um registro imutável com previsão anterior, nova
//    previsão, justificativa, autor e data e hora do registro (só auditoria).
//
// R6 a R10 (limites, alteração após o vencimento, alertas, ordenação e
// exibição) continuam pendentes e NÃO são aplicadas aqui.

import { assertInstant, assertIsoDate, isIsoDate } from "./operationalDate.js";

/** Situação de atividade em que a previsão pode ser alterada (R2). */
export const OPEN_ACTIVITY_STATUS = "aberta";

/** Valores de profiles.role que podem alterar a previsão (R3). */
export const FORECAST_EDITOR_ROLES = Object.freeze(["admin", "editor"]);

export const FORECAST_DENIAL = Object.freeze({
  PERFIL_SEM_PERMISSAO: "PERFIL_SEM_PERMISSAO",
  SEM_DADOS_DE_ACESSO: "SEM_DADOS_DE_ACESSO",
  SEM_VINCULO_COM_A_UNIDADE: "SEM_VINCULO_COM_A_UNIDADE",
  FORA_DA_UNIDADE_SELECIONADA: "FORA_DA_UNIDADE_SELECIONADA",
  UNIDADE_INATIVA: "UNIDADE_INATIVA",
  UNIDADE_SOMENTE_LEITURA: "UNIDADE_SOMENTE_LEITURA",
});

export const FORECAST_ERROR = Object.freeze({
  ATIVIDADE_NAO_ABERTA: "ATIVIDADE_NAO_ABERTA",
  ATIVIDADE_SEM_IDENTIFICACAO: "ATIVIDADE_SEM_IDENTIFICACAO",
  DATA_INVALIDA: "DATA_INVALIDA",
  JUSTIFICATIVA_OBRIGATORIA: "JUSTIFICATIVA_OBRIGATORIA",
});

const deny = (reason) => Object.freeze({ allowed: false, reason });

/**
 * O usuário pode alterar a previsão desta atividade? (R3, alternativa B)
 *
 * Parâmetros:
 *  - role: profiles.role.
 *  - access: { todas, unidadeIds } — profiles.acesso_todas_unidades e as
 *    unidades vinculadas em profile_unidades (migration 0029). Sem esses
 *    dados, a resposta é sempre "não".
 *  - selectedUnitId: unidade selecionada no sistema (a "unidade ativa" do
 *    seletor de unidade).
 *  - activityUnitId: unidade da atividade.
 *  - unitIsActive: unidades_operacionais.ativo da unidade da atividade.
 *  - unitAllowsWrite: unidades_operacionais.permite_escrita da mesma unidade.
 */
export function canChangeOperationalForecast({
  role, access, selectedUnitId, activityUnitId, unitIsActive, unitAllowsWrite,
}) {
  if (!FORECAST_EDITOR_ROLES.includes(role)) return deny(FORECAST_DENIAL.PERFIL_SEM_PERMISSAO);
  if (!access || typeof access !== "object") return deny(FORECAST_DENIAL.SEM_DADOS_DE_ACESSO);

  const isGlobalAdmin = role === "admin" && access.todas === true;
  const linked = Array.isArray(access.unidadeIds) && activityUnitId != null && access.unidadeIds.includes(activityUnitId);
  if (!activityUnitId || (!isGlobalAdmin && !linked)) return deny(FORECAST_DENIAL.SEM_VINCULO_COM_A_UNIDADE);

  if (activityUnitId !== selectedUnitId) return deny(FORECAST_DENIAL.FORA_DA_UNIDADE_SELECIONADA);
  if (unitIsActive !== true) return deny(FORECAST_DENIAL.UNIDADE_INATIVA);
  if (unitAllowsWrite !== true) return deny(FORECAST_DENIAL.UNIDADE_SOMENTE_LEITURA);
  return Object.freeze({ allowed: true, reason: null });
}

/**
 * Identificação da atividade: texto não vazio. No banco os identificadores
 * são uuid (texto); o formato uuid em si será garantido pelo banco (E2), e
 * aqui não se inventa outro formato.
 */
const hasActivityId = (activity) => typeof activity?.id === "string" && activity.id.trim() !== "";

/** Erros de uma alteração de previsão (lista vazia = válida). Não aplica R6 a R10. */
export function validateForecastChange({ activity, novaPrevisao, justificativa }) {
  const errors = [];
  if (activity?.status !== OPEN_ACTIVITY_STATUS) errors.push(FORECAST_ERROR.ATIVIDADE_NAO_ABERTA);
  if (!hasActivityId(activity)) errors.push(FORECAST_ERROR.ATIVIDADE_SEM_IDENTIFICACAO);
  if (!isIsoDate(novaPrevisao)) errors.push(FORECAST_ERROR.DATA_INVALIDA);
  if (typeof justificativa !== "string" || justificativa.trim() === "") errors.push(FORECAST_ERROR.JUSTIFICATIVA_OBRIGATORIA);
  return errors;
}

/**
 * Aplica a alteração: devolve a atividade com a nova previsão (todos os
 * demais campos idênticos, R2) e o registro imutável do histórico (R5),
 * sempre com o vínculo à atividade. `registradoEm` segue o contrato único de
 * instante (Date válido ou texto ISO com data e hora existentes e fuso
 * explícito); serve só para auditoria e não vira data de negócio.
 */
export function applyForecastChange({ activity, novaPrevisao, justificativa, autorId, registradoEm }) {
  const errors = validateForecastChange({ activity, novaPrevisao, justificativa });
  if (errors.length) {
    const err = new Error(`alteração de previsão inválida: ${errors.join(", ")}`);
    err.codes = errors;
    throw err;
  }
  if (!autorId) throw new TypeError("autorId é obrigatório (obtido do login)");
  assertInstant(registradoEm, "registradoEm");
  if (activity.previsao_operacional != null) assertIsoDate(activity.previsao_operacional, "previsao_operacional");
  const registro = Object.freeze({
    atividade_id: activity.id,
    previsao_anterior: activity.previsao_operacional ?? null,
    previsao_nova: novaPrevisao,
    justificativa: justificativa.trim(),
    autor_id: autorId,
    registrado_em: registradoEm instanceof Date ? registradoEm.toISOString() : registradoEm,
  });
  return Object.freeze({
    atividade: Object.freeze({ ...activity, previsao_operacional: novaPrevisao }),
    registro,
  });
}
