-- ============================================================================
-- 0038 — Prioridade automática (1–4) dos pontos de termografia
-- ============================================================================
-- Ordem: depois da 0037.
--
-- CONTEXTO (sprint 30/11/2026): a classificação manual A/B/C/D dos pontos de
-- termografia (thermography_points.criticidade) é substituída, nos pontos
-- NOVOS, por uma Prioridade 1–4 calculada pelo sistema a partir do ΔT
-- (temperatura medida − ambiente), pela tabela de prioridade de atendimento
-- do usuário:
--     4: ΔT > 0 e ≤ 15 °C (Baixo)        3: > 15 e ≤ 25 °C (Médio)
--     2: > 25 e ≤ 40 °C (Alto)           1: > 40 °C (Muito Alto)
--     ΔT ≤ 0 ou sem temperaturas: sem prioridade (null).
-- O cálculo é feito no front (src/domain/thermographyPriority.js) e gravado
-- no INSERT do checklist. Risco e ação recomendada são derivados da
-- prioridade (não são gravados — não há como ficarem incoerentes com ela).
--
-- POR QUE UMA COLUNA NOVA: A/B/C/D e 1–4 são escalas diferentes, sem
-- equivalência definida. Reaproveitar `criticidade` misturaria as duas e
-- mudaria o significado dos registros antigos (e do Índice de Saúde, que lê
-- `criticidade`). Por isso a prioridade ganha coluna própria e `criticidade`
-- fica intacta, com o CHECK atual, só para o histórico.
--
-- O QUE FAZ:
--   1. thermography_points ganha `prioridade smallint` (null permitido),
--      CHECK 1–4.
--
-- O QUE NÃO FAZ:
--   - não altera nenhuma linha existente (sem UPDATE/backfill: os pontos
--     antigos ficam com prioridade null e a criticidade original);
--   - não altera `criticidade`, seu CHECK, nem `delta_t`;
--   - não cria nem altera policies RLS, triggers ou funções (as policies e
--     os triggers de unidade da 0029/0036 valem por linha/por colunas de
--     vínculo e já cobrem a coluna nova);
--   - não muda o Índice de Saúde no banco. (No front, os alertas usam a
--     prioridade dos pontos novos: P1 "Ponto quente crítico", P2 "Ponto
--     quente relevante"; a pontuação continua lendo só `criticidade`.)
--
-- IMPORTANTE (deploy): aplicar ANTES de publicar o front desta sprint — o
-- formulário passa a enviar `prioridade` no INSERT, e sem a coluna o
-- PostgREST recusa a gravação da termografia.
--
-- ROLLBACK: supabase/rollback/0038_termografia_prioridade.rollback.sql
-- ============================================================================

begin;

alter table public.thermography_points
  add column if not exists prioridade smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'thermography_points_prioridade_check'
       and conrelid = 'public.thermography_points'::regclass
  ) then
    alter table public.thermography_points
      add constraint thermography_points_prioridade_check
      check (prioridade between 1 and 4);
  end if;
end $$;

comment on column public.thermography_points.prioridade is
  'Prioridade de atendimento 1–4 calculada pelo ΔT (1 = Muito Alto, reparo imediato; 4 = Baixo). Null = não classificado ou registro anterior à 0038 (esses usam criticidade A/B/C/D).';

comment on column public.thermography_points.criticidade is
  'Classificação manual antiga A/B/C/D — só registros anteriores à 0038; os pontos novos usam prioridade.';

commit;
