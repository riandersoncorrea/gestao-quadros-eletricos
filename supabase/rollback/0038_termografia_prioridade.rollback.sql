-- ============================================================================
-- ROLLBACK da 0038 — remove a coluna prioridade de thermography_points
-- ============================================================================
-- ATENÇÃO: o DROP apaga as prioridades já gravadas nos pontos criados depois
-- da 0038 (o ΔT continua em delta_t, então dá para recalcular). Antes de
-- rodar, publicar de volta o front anterior — o formulário desta sprint
-- envia `prioridade` no INSERT.
-- ============================================================================

begin;

alter table public.thermography_points
  drop constraint if exists thermography_points_prioridade_check;

alter table public.thermography_points
  drop column if exists prioridade;

comment on column public.thermography_points.criticidade is null;

commit;
