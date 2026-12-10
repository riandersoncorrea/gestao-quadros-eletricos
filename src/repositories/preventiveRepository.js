import { supabase } from "@/lib/supabaseClient";
import { fetchAllPages } from "@/repositories/pagination";
import { getActiveUnitId } from "@/lib/unitScope";

// Leitura das tabelas da Manutenção Preventiva (migration 0039) — etapa E2,
// sem telas. Toda LISTA é recortada pela unidade ativa (como os demais
// repositórios) e lê todas as páginas: o PostgREST corta em 1000 linhas sem
// erro (repositories/pagination.js), e uma unidade com muitos quadros e itens
// passa disso. Ordenação sempre com desempate por id (páginas estáveis).
// A segurança real está no banco (RLS por unidade); o recorte aqui é o da
// unidade selecionada na tela.
//
// Escrita: só a alteração da previsão operacional existe nesta etapa, pela
// função do banco (validação de perfil, unidade, escrita e justificativa no
// banco — N-13 R1–R5). Geração e conclusão de atividades são da etapa E3.

const UNIT_COLUMN = "unidade_operacional_id";

/** Atividades da unidade ativa (opcionalmente por situação), por vencimento oficial e id. */
export async function listPreventiveActivities({ situacao } = {}) {
  const unitId = getActiveUnitId();
  return fetchAllPages(() => {
    let query = supabase.from("preventiva_atividades").select("*").eq(UNIT_COLUMN, unitId);
    if (situacao) query = query.eq("situacao", situacao);
    return query.order("vencimento", { ascending: true }).order("id", { ascending: true });
  });
}

/** Histórico de alterações da previsão de uma atividade, do mais antigo ao mais recente. */
export async function listForecastHistory(atividadeId) {
  return fetchAllPages(() =>
    supabase.from("preventiva_previsao_historico").select("*").eq("atividade_id", atividadeId)
      .order("registrado_em", { ascending: true }).order("id", { ascending: true }));
}

/** Faixas de ciclos absorvidos de um item × quadro, pela ordem dos ciclos. */
export async function listAbsorbedRanges(itemQuadroId) {
  return fetchAllPages(() =>
    supabase.from("preventiva_ciclos_absorvidos").select("*").eq("item_quadro_id", itemQuadroId)
      .order("ciclo_inicial", { ascending: true }).order("id", { ascending: true }));
}

/**
 * Altera a previsão operacional (N-13). Devolve o id do registro de histórico.
 * O banco recusa perfil sem permissão, unidade sem vínculo ou somente leitura
 * (EFC), atividade não aberta e justificativa vazia.
 */
export async function changeOperationalForecast({ atividadeId, novaPrevisao, justificativa }) {
  const { data, error } = await supabase.rpc("preventiva_alterar_previsao", {
    p_atividade_id: atividadeId,
    p_nova_previsao: novaPrevisao,
    p_justificativa: justificativa,
  });
  if (error) throw error;
  return data;
}
