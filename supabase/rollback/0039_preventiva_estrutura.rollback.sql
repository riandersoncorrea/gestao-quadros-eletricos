-- ============================================================================
-- ROLLBACK da 0039 — remove a estrutura da Manutenção Preventiva
-- ============================================================================
-- Remove só o que a 0039 criou: 6 tabelas preventiva_* (com suas policies,
-- triggers e índices), as funções preventiva_* e o gatilho
-- trg_preventiva_quadro_unidade em electrical_panels (decisão D1). Nenhuma
-- outra tabela, policy, função ou trigger existente é tocado.
--
-- ATENÇÃO: apaga todos os planos, itens, associações, atividades, históricos
-- de previsão e ciclos absorvidos. Por isso o script SE RECUSA a rodar se
-- houver qualquer linha nessas tabelas, a menos que a confirmação abaixo
-- venha ANTES, NA MESMA EXECUÇÃO (no SQL Editor, cole as duas coisas juntas e
-- rode de uma vez — execuções separadas podem usar sessões diferentes):
--     select set_config('preventiva.rollback_confirmado', 'sim', false);
-- As linhas já gravadas em public.audit_log (auditoria) são mantidas.
-- Antes de rodar, retirar do ar qualquer front que use as tabelas novas
-- (nesta etapa não existe nenhum).
-- ============================================================================

begin;

do $$
declare
  t text;
  n bigint := 0;
  parcial bigint;
begin
  foreach t in array array['preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros',
    'preventiva_atividades', 'preventiva_previsao_historico', 'preventiva_ciclos_absorvidos']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into parcial;
      n := n + parcial;
    end if;
  end loop;
  if n > 0 and coalesce(current_setting('preventiva.rollback_confirmado', true), '') <> 'sim' then
    raise exception 'Rollback da 0039 recusado: há % linha(s) em tabelas preventiva_*. Confirme com set_config(''preventiva.rollback_confirmado'', ''sim'', false) se a remoção for intencional.', n;
  end if;
end $$;

-- Gatilho da D1 na tabela existente (antes de remover a função dele).
drop trigger if exists trg_preventiva_quadro_unidade on public.electrical_panels;

-- Ordem inversa das dependências (as FKs são ON DELETE RESTRICT).
drop table if exists public.preventiva_ciclos_absorvidos;
drop table if exists public.preventiva_previsao_historico;
drop table if exists public.preventiva_atividades;
drop table if exists public.preventiva_item_quadros;
drop table if exists public.preventiva_itens;
drop table if exists public.preventiva_planos;

drop function if exists public.preventiva_alterar_previsao(uuid, date, text);
drop function if exists public.preventiva_bloquear_mudanca_unidade_quadro();
drop function if exists public.preventiva_proteger();
drop function if exists public.preventiva_validar_ciclo();
drop function if exists public.preventiva_autoria();
drop function if exists public.preventiva_herdar_unidade();
drop function if exists public.preventiva_data_original(date, integer, text, integer);
drop function if exists public.preventiva_data_efetiva_aceita(date, timestamptz);
drop function if exists public.preventiva_hoje();
drop function if exists public.preventiva_data_operacional(timestamptz);
drop function if exists public.preventiva_fuso();

commit;
