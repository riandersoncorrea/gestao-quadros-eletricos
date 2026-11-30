// Classificação automática dos pontos de termografia por ΔT (temperatura
// medida − temperatura ambiente), conforme a tabela de prioridade de
// atendimento definida pelo usuário (sprint 30/11/2026):
//
//   Prioridade | ΔT              | Risco      | Ação recomendada
//   4          | > 0 e ≤ 15 °C   | Baixo      | (a tabela não define ação)
//   3          | > 15 e ≤ 25 °C  | Médio      | Reparo em até 1 ano
//   2          | > 25 e ≤ 40 °C  | Alto       | Reparo em até 3 meses
//   1          | > 40 °C         | Muito Alto | Reparo imediato
//
// ΔT ≤ 0, vazio ou inválido: NÃO classificado (a tabela não cobre).
//
// Esta classificação é NOVA e independente da criticidade A/B/C/D antiga
// (thermography_points.criticidade), que continua só nos registros
// históricos. Não há equivalência entre as duas escalas.
//
// Funções puras — sem React, sem Supabase.

/** Faixas em ordem crescente de ΔT; `ate` é o limite superior inclusivo. */
export const THERMO_PRIORITY_BANDS = Object.freeze([
  Object.freeze({ prioridade: 4, ate: 15, risco: "Baixo", acao: null }),
  Object.freeze({ prioridade: 3, ate: 25, risco: "Médio", acao: "Reparo em até 1 ano" }),
  Object.freeze({ prioridade: 2, ate: 40, risco: "Alto", acao: "Reparo em até 3 meses" }),
  Object.freeze({ prioridade: 1, ate: Infinity, risco: "Muito Alto", acao: "Reparo imediato" }),
]);

/** Texto exibido quando a tabela não define ação (Prioridade 4). */
export const NO_ACTION_LABEL = "Sem ação definida na tabela";

/** Motivos de "não classificado", para a mensagem na tela. */
export const UNCLASSIFIED_REASON = Object.freeze({
  SEM_DADOS: "sem_dados", // falta temperatura medida e/ou ambiente
  INVALIDO: "invalido", // valor não numérico
  FORA_DA_TABELA: "fora_da_tabela", // ΔT ≤ 0
});

const UNCLASSIFIED_MESSAGE = {
  sem_dados: "Informe a temperatura medida e a ambiente para classificar.",
  invalido: "Temperatura inválida — não foi possível classificar.",
  fora_da_tabela: "ΔT igual ou menor que 0 °C — a tabela não classifica.",
};

/**
 * Lê uma temperatura digitada (string do input, número ou null).
 * Devolve { value, decimals } ou null (vazio) ou NaN (inválido).
 * Aceita vírgula decimal. `decimals` serve para subtrair sem o erro de
 * ponto flutuante (ex.: 55.3 − 30.3 = 25.000000000000004 em JS).
 */
function parseTemperature(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(",", ".");
  if (s === "") return null;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
  const value = Number(s);
  if (!Number.isFinite(value)) return NaN;
  const m = s.toLowerCase().match(/\.(\d+)/);
  const exp = s.toLowerCase().match(/e([+-]?\d+)$/);
  const frac = m ? m[1].length : 0;
  const decimals = Math.max(0, frac - (exp ? Number(exp[1]) : 0));
  return { value, decimals };
}

/**
 * ΔT = temperatura medida − temperatura ambiente (a mesma regra que o
 * sistema já usava), calculado em aritmética decimal exata nas casas
 * digitadas — sem arredondar o resultado. Devolve número, null (falta
 * dado) ou NaN (dado inválido).
 */
export function computeDeltaT(temperatura, temperaturaAmbiente) {
  const t = parseTemperature(temperatura);
  const a = parseTemperature(temperaturaAmbiente);
  if (Number.isNaN(t) || Number.isNaN(a)) return NaN;
  if (t === null || a === null) return null;
  const d = Math.min(Math.max(t.decimals, a.decimals), 12);
  const scale = 10 ** d;
  return (Math.round(t.value * scale) - Math.round(a.value * scale)) / scale;
}

/**
 * Classifica um ΔT. Sempre devolve o mesmo formato:
 *   { classificado: true,  prioridade, risco, acao, acaoLabel, deltaT }
 *   { classificado: false, prioridade: null, risco: null, acao: null,
 *     acaoLabel: null, deltaT, motivo, mensagem }
 * Limites inclusivos à direita: 15 → P4, 15,0001 → P3; 40 → P2, 40,1 → P1.
 */
export function classifyThermographyDeltaT(deltaT) {
  const unclassified = (motivo, dt = null) => ({
    classificado: false, prioridade: null, risco: null, acao: null, acaoLabel: null,
    deltaT: dt, motivo, mensagem: UNCLASSIFIED_MESSAGE[motivo],
  });

  if (deltaT === null || deltaT === undefined || deltaT === "") return unclassified(UNCLASSIFIED_REASON.SEM_DADOS);
  const dt = typeof deltaT === "number" ? deltaT : Number(String(deltaT).trim().replace(",", "."));
  if (!Number.isFinite(dt)) return unclassified(UNCLASSIFIED_REASON.INVALIDO);
  if (dt <= 0) return unclassified(UNCLASSIFIED_REASON.FORA_DA_TABELA, dt);

  const band = THERMO_PRIORITY_BANDS.find((b) => dt <= b.ate);
  return {
    classificado: true,
    prioridade: band.prioridade,
    risco: band.risco,
    acao: band.acao,
    acaoLabel: band.acao ?? NO_ACTION_LABEL,
    deltaT: dt,
  };
}

/** Classifica direto pelas duas temperaturas do ponto (formulário). */
export function classifyThermographyPoint({ temperatura, temperatura_ambiente } = {}) {
  const dt = computeDeltaT(temperatura, temperatura_ambiente);
  if (Number.isNaN(dt)) return classifyThermographyDeltaT(NaN);
  return classifyThermographyDeltaT(dt);
}

/**
 * Campos calculados gravados em thermography_points num ponto NOVO:
 * delta_t (valor exato) e prioridade (1–4 ou null). A criticidade A/B/C/D
 * deixa de ser preenchida — fica só nos registros antigos.
 */
export function thermographyComputedFields(point) {
  const dt = computeDeltaT(point?.temperatura, point?.temperatura_ambiente);
  const deltaT = Number.isFinite(dt) ? dt : null;
  const { prioridade } = classifyThermographyDeltaT(deltaT);
  return { delta_t: deltaT, prioridade, criticidade: null };
}

/** Faixa (risco/ação) de uma prioridade 1–4 gravada; null se não houver. */
export function bandForPriority(prioridade) {
  const p = prioridade == null ? NaN : Number(prioridade);
  return THERMO_PRIORITY_BANDS.find((b) => b.prioridade === p) || null;
}

/**
 * O que exibir para um ponto JÁ GRAVADO (detalhe da inspeção). Usa só o
 * que está no banco — nunca recalcula a partir do ΔT, para não reescrever
 * a leitura de registros históricos:
 *   - ponto novo (prioridade 1–4): { tipo: "prioridade", prioridade, risco, acaoLabel }
 *   - ponto antigo (criticidade A–D): { tipo: "criticidade_legada", criticidade }
 *   - sem nenhuma das duas: { tipo: "nenhuma" }
 */
export function storedThermographyClassification(row) {
  const band = bandForPriority(row?.prioridade);
  if (band) {
    return { tipo: "prioridade", prioridade: band.prioridade, risco: band.risco, acaoLabel: band.acao ?? NO_ACTION_LABEL };
  }
  if (row?.criticidade) return { tipo: "criticidade_legada", criticidade: row.criticidade };
  return { tipo: "nenhuma" };
}
