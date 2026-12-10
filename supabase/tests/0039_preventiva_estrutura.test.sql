-- ============================================================================
-- Testes da migration 0039 (estrutura da Manutenção Preventiva — etapa E2)
-- ============================================================================
-- Rodar DEPOIS da 0039, inteiro (banco local descartável ou SQL Editor).
-- Tudo em BEGIN/ROLLBACK: só dados SINTÉTICOS (prefixo T39); nada fica.
-- Cada bloco simula uma chamada direta à API (role authenticated +
-- request.jwt.claims). Sucesso = nenhum "FALHA" e 'OK 0039' no fim.
-- A concorrência real (duas sessões) está em 0039_preventiva_concorrencia.sh.
-- ============================================================================

begin;

-- --- Fixtures (como postgres = SQL Editor) ------------------------------------
insert into auth.users (id, email) values
  ('39000000-0000-4000-a000-000000000001', 't39-admin-geral@example.invalid'),
  ('39000000-0000-4000-a000-000000000002', 't39-admin-local-slz@example.invalid'),
  ('39000000-0000-4000-a000-000000000003', 't39-editor-slz@example.invalid'),
  ('39000000-0000-4000-a000-000000000004', 't39-editor-global-sem-vinculo@example.invalid'),
  ('39000000-0000-4000-a000-000000000005', 't39-inspetor-slz@example.invalid'),
  ('39000000-0000-4000-a000-000000000006', 't39-viewer-slz@example.invalid'),
  ('39000000-0000-4000-a000-000000000007', 't39-admin-local-efc@example.invalid'),
  ('39000000-0000-4000-a000-000000000008', 't39-editor-efc@example.invalid'),
  ('39000000-0000-4000-a000-000000000009', 't39-pendente@example.invalid');
insert into public.profiles (id, email) select id, email from auth.users where email like 't39-%' on conflict (id) do nothing;
update public.profiles set approved = true, role = 'admin', acesso_todas_unidades = true where id = '39000000-0000-4000-a000-000000000001';
update public.profiles set approved = true, role = 'admin' where id in ('39000000-0000-4000-a000-000000000002', '39000000-0000-4000-a000-000000000007');
update public.profiles set approved = true, role = 'editor' where id in ('39000000-0000-4000-a000-000000000003', '39000000-0000-4000-a000-000000000008');
update public.profiles set approved = true, role = 'editor', acesso_todas_unidades = true where id = '39000000-0000-4000-a000-000000000004';
update public.profiles set approved = true, role = 'inspetor' where id = '39000000-0000-4000-a000-000000000005';
update public.profiles set approved = true, role = 'viewer' where id = '39000000-0000-4000-a000-000000000006';
update public.profiles set approved = false, role = 'editor' where id = '39000000-0000-4000-a000-000000000009';
insert into public.profile_unidades (profile_id, unidade_operacional_id)
select v.p::uuid, u.id from (values
  ('39000000-0000-4000-a000-000000000002', 'SLZ'), ('39000000-0000-4000-a000-000000000003', 'SLZ'),
  ('39000000-0000-4000-a000-000000000005', 'SLZ'), ('39000000-0000-4000-a000-000000000006', 'SLZ'),
  ('39000000-0000-4000-a000-000000000007', 'EFC'), ('39000000-0000-4000-a000-000000000008', 'EFC'),
  ('39000000-0000-4000-a000-000000000009', 'SLZ')) v(p, c)
join public.unidades_operacionais u on u.codigo = v.c;

select set_config('t39.efc', (select id::text from public.unidades_operacionais where codigo = 'EFC'), true),
       set_config('t39.slz', (select id::text from public.unidades_operacionais where codigo = 'SLZ'), true);

insert into public.localidades (id, nome, sigla, unidade_operacional_id) values
  ('39100000-0000-4000-a000-000000000001', 'T39 LOCALIDADE SLZ', null, current_setting('t39.slz')::uuid),
  ('39100000-0000-4000-a000-000000000002', 'T39 CIDADE EFC', 'TNVZ', current_setting('t39.efc')::uuid);
insert into public.locais (id, localidade_id, nome) values
  ('39200000-0000-4000-a000-000000000001', '39100000-0000-4000-a000-000000000001', 'T39 PREDIO SLZ'),
  ('39200000-0000-4000-a000-000000000002', '39100000-0000-4000-a000-000000000002', 'T39 PREDIO EFC');
insert into public.sublocais (id, local_id, nome) values
  ('39300000-0000-4000-a000-000000000001', '39200000-0000-4000-a000-000000000001', 'T39 SALA SLZ');
insert into public.electrical_panels (id, tag, name, site, unidade_operacional_id, localidade_id, local_id, sublocal_id) values
  ('39400000-0000-4000-a000-000000000001', 'T39_SLZ_QD_0001', 'T39 quadro SLZ 1', 'oficina', current_setting('t39.slz')::uuid,
   '39100000-0000-4000-a000-000000000001', '39200000-0000-4000-a000-000000000001', '39300000-0000-4000-a000-000000000001'),
  ('39400000-0000-4000-a000-000000000002', 'T39_SLZ_QD_0002', 'T39 quadro SLZ 2', 'oficina', current_setting('t39.slz')::uuid,
   '39100000-0000-4000-a000-000000000001', '39200000-0000-4000-a000-000000000001', '39300000-0000-4000-a000-000000000001'),
  ('39400000-0000-4000-a000-000000000003', 'TNVZ_QD_0001', 'T39 quadro EFC', null, current_setting('t39.efc')::uuid,
   '39100000-0000-4000-a000-000000000002', '39200000-0000-4000-a000-000000000002', null);

-- Preventiva: São Luís (mensal, tolerância 5, data-base 31/01) e EFC.
insert into public.preventiva_planos (id, unidade_operacional_id, nome) values
  ('39500000-0000-4000-a000-000000000001', current_setting('t39.slz')::uuid, 'T39 plano SLZ'),
  ('39500000-0000-4000-a000-000000000002', current_setting('t39.efc')::uuid, 'T39 plano EFC');
insert into public.preventiva_itens (id, plano_id, nome, periodicidade_quantidade, periodicidade_unidade, tolerancia_dias) values
  ('39510000-0000-4000-a000-000000000001', '39500000-0000-4000-a000-000000000001', 'T39 limpeza SLZ', 1, 'mes', 5),
  ('39510000-0000-4000-a000-000000000002', '39500000-0000-4000-a000-000000000002', 'T39 limpeza EFC', 1, 'mes', 5),
  ('39510000-0000-4000-a000-000000000003', '39500000-0000-4000-a000-000000000001', 'T39 item sem atividade', 3, 'mes', 9);
insert into public.preventiva_item_quadros (id, item_id, panel_id, data_base) values
  ('39520000-0000-4000-a000-000000000001', '39510000-0000-4000-a000-000000000001', '39400000-0000-4000-a000-000000000001', '2026-01-31'),
  ('39520000-0000-4000-a000-000000000002', '39510000-0000-4000-a000-000000000001', '39400000-0000-4000-a000-000000000002', '2026-02-10'),
  ('39520000-0000-4000-a000-000000000003', '39510000-0000-4000-a000-000000000002', '39400000-0000-4000-a000-000000000003', '2026-03-01');
-- Tolerância e data de fixação omitidas: o banco preenche (a do item; regra P).
insert into public.preventiva_atividades (id, item_quadro_id, ciclo, data_original, previsao_operacional) values
  ('39530000-0000-4000-a000-000000000001', '39520000-0000-4000-a000-000000000001', 1, '2026-01-31', '2026-01-31'),
  ('39530000-0000-4000-a000-000000000003', '39520000-0000-4000-a000-000000000003', 1, '2026-03-01', '2026-03-01');

create or replace function pg_temp.recusa(cmd text) returns text language plpgsql as $$
begin
  execute cmd;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end;
$$;
grant execute on function pg_temp.recusa(text) to authenticated, anon;
create or replace function pg_temp.linhas(cmd text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute cmd;
  get diagnostics n = row_count;
  return n;
end;
$$;
grant execute on function pg_temp.linhas(text) to authenticated, anon;

-- --- 0. Estrutura e privilégios -------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros',
    'preventiva_atividades', 'preventiva_previsao_historico', 'preventiva_ciclos_absorvidos']
  loop
    if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then
      raise exception 'FALHA 0.1: RLS desligada em %', t;
    end if;
    if has_table_privilege('anon', 'public.' || t, 'select') or has_table_privilege('anon', 'public.' || t, 'insert') then
      raise exception 'FALHA 0.2: anon com privilégio em %', t;
    end if;
    if not has_table_privilege('authenticated', 'public.' || t, 'select') then
      raise exception 'FALHA 0.3: authenticated sem leitura em %', t;
    end if;
  end loop;
  foreach t in array array['preventiva_atividades', 'preventiva_previsao_historico', 'preventiva_ciclos_absorvidos']
  loop
    if has_table_privilege('authenticated', 'public.' || t, 'insert') or has_table_privilege('authenticated', 'public.' || t, 'update')
       or has_table_privilege('authenticated', 'public.' || t, 'delete') then
      raise exception 'FALHA 0.4: API pode gravar direto em %', t;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.preventiva_alterar_previsao(uuid, date, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.preventiva_alterar_previsao(uuid, date, text)', 'execute') then
    raise exception 'FALHA 0.5: permissões de execução de preventiva_alterar_previsao';
  end if;
  if has_function_privilege('authenticated', 'public.preventiva_proteger()', 'execute')
     or has_function_privilege('authenticated', 'public.preventiva_herdar_unidade()', 'execute') then
    raise exception 'FALHA 0.6: funções de trigger executáveis pela API';
  end if;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
        and p.prosrc like '%America/Fortaleza%') <> 1 then
    raise exception 'FALHA 0.7: o fuso deveria aparecer numa única função (preventiva_fuso)';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'preventiva_atividades_ciclo_do_key')
     or not exists (select 1 from pg_indexes where indexname = 'preventiva_atividades_uma_aberta' and indexdef like '%WHERE (situacao = ''aberta''%') then
    raise exception 'FALHA 0.8: barreiras estruturais (único por DO e uma aberta) ausentes';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_preventiva_quadro_unidade' and tgrelid = 'public.electrical_panels'::regclass)
     or has_function_privilege('authenticated', 'public.preventiva_bloquear_mudanca_unidade_quadro()', 'execute') then
    raise exception 'FALHA 0.9: gatilho D1 ausente ou função exposta';
  end if;
end $$;

-- --- 1. Calendário e datas de negócio (N-20) -----------------------------------
do $$ begin
  if public.preventiva_data_original('2026-01-31', 1, 'mes', 2) <> '2026-02-28'
     or public.preventiva_data_original('2026-01-31', 1, 'mes', 3) <> '2026-03-31'
     or public.preventiva_data_original('2028-02-29', 1, 'ano', 2) <> '2029-02-28'
     or public.preventiva_data_original('2028-02-29', 1, 'ano', 5) <> '2032-02-29'
     or public.preventiva_data_original('2026-06-01', 2, 'semana', 3) <> '2026-06-29'
     or public.preventiva_data_original('2026-06-01', 10, 'dia', 3) <> '2026-06-21' then
    raise exception 'FALHA 1.1: calendário diferente da convenção aprovada (13.1)';
  end if;
  if public.preventiva_data_operacional('2026-12-04 02:59:59+00') <> '2026-12-03'
     or public.preventiva_data_operacional('2026-12-04 03:00:00+00') <> '2026-12-04'
     or public.preventiva_data_operacional('2026-12-03 21:00:00-03') <> '2026-12-03'
     or public.preventiva_data_operacional('2026-12-03 23:59:59-03') <> '2026-12-03' then
    raise exception 'FALHA 1.2: conversão para America/Fortaleza (21h–23h59 e virada do dia)';
  end if;
  if public.preventiva_hoje() <> public.preventiva_data_operacional(now()) then
    raise exception 'FALHA 1.3: preventiva_hoje';
  end if;
end $$;

-- --- 2. Integridade (vale até para o SQL Editor) --------------------------------
do $$
declare m text;
begin
  if (select vencimento from public.preventiva_atividades where id = '39530000-0000-4000-a000-000000000001') <> '2026-02-05' then
    raise exception 'FALHA 2.1: vencimento deveria ser DO + tolerância (N-16)';
  end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional, tolerancia_dias, tolerancia_fixada_em)
       values ('39520000-0000-4000-a000-000000000002', 2, '2026-03-11', '2026-03-11', 5, '2026-03-01')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.2: DO fora do calendário aceita (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional, tolerancia_dias, tolerancia_fixada_em)
       values ('39520000-0000-4000-a000-000000000002', 1, '2026-02-10', '2026-02-20', 5, '2026-02-01')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.3: PO inicial diferente da DO aceita (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional, tolerancia_dias, tolerancia_fixada_em)
       values ('39520000-0000-4000-a000-000000000002', 1, '2026-02-10', '2026-02-10', 5, '2026-02-11')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.4: data de fixação fora da regra P aceita (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional, tolerancia_dias, tolerancia_fixada_em, situacao, data_efetiva, concluida_por, concluida_em)
       values ('39520000-0000-4000-a000-000000000002', 1, '2026-02-10', '2026-02-10', 5, '2026-02-01', 'concluida', '2026-02-10', '39000000-0000-4000-a000-000000000001', now())$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.5: atividade nascida concluída aceita (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
       values ('39520000-0000-4000-a000-000000000001', 1, '2026-01-31', '2026-01-31')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.6: mesmo ciclo gerado duas vezes (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
       values ('39520000-0000-4000-a000-000000000001', 2, '2026-02-28', '2026-02-28')$c$);
  if m is null or m not like '23505%' then raise exception 'FALHA 2.7: duas atividades abertas no mesmo item × quadro (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_atividades set data_original = '2026-02-28' where id = '39530000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.8: DO alterada (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_atividades set tolerancia_dias = 9 where id = '39530000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.9: tolerância fixada alterada (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_atividades set previsao_operacional = '2026-03-10' where id = '39530000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 2.10: PO alterada sem a função (%)', m; end if;
  m := pg_temp.recusa($c$delete from public.preventiva_atividades where id = '39530000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 2.11: atividade excluída (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_item_quadros (item_id, panel_id, data_base)
       values ('39510000-0000-4000-a000-000000000001', '39400000-0000-4000-a000-000000000003', '2026-05-01')$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 2.12: quadro da EFC em item de São Luís (%)', m; end if;
  m := pg_temp.recusa(format($c$insert into public.preventiva_itens (plano_id, unidade_operacional_id, nome, periodicidade_quantidade, periodicidade_unidade, tolerancia_dias)
       values ('39500000-0000-4000-a000-000000000001', %L, 'forja', 1, 'mes', 1)$c$, current_setting('t39.efc')));
  if m is null or m not like '42501%' then raise exception 'FALHA 2.13: unidade divergente do plano aceita (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_item_quadros set data_base = '2026-02-01' where id = '39520000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.14: data-base alterada depois da primeira atividade (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_itens set tolerancia_dias = 6 where id = '39510000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.15: tolerância do item alterada depois da primeira atividade (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_itens set periodicidade_quantidade = 2 where id = '39510000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.16: periodicidade alterada depois da primeira atividade (%)', m; end if;
  -- Antes de qualquer atividade, o cadastro ainda pode ser corrigido.
  update public.preventiva_item_quadros set data_base = '2026-02-11' where id = '39520000-0000-4000-a000-000000000002';
  update public.preventiva_itens set tolerancia_dias = 8 where id = '39510000-0000-4000-a000-000000000003';
  m := pg_temp.recusa($c$update public.preventiva_planos set situacao = 'ativo' where id = '39500000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.17: plano ativado (ativação bloqueada, 12.8) (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_atividades set situacao = 'cancelada' where id = '39530000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.18: situação fora do escopo aprovado aceita (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_atividades set situacao = 'concluida' where id = '39530000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.19: conclusão sem data efetiva e autor (%)', m; end if;
  m := pg_temp.recusa($c$delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23503%' then raise exception 'FALHA 2.20: associação com atividade excluída (%)', m; end if;
  m := pg_temp.recusa($c$delete from public.electrical_panels where id = '39400000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23503%' then raise exception 'FALHA 2.21: quadro com associação preventiva excluído (%)', m; end if;
end $$;

-- Conclusão (como a futura função da E3 fará) e ciclos absorvidos em intervalo.
update public.preventiva_atividades
   set situacao = 'concluida', data_efetiva = '2026-04-20', concluida_por = '39000000-0000-4000-a000-000000000003', concluida_em = now()
 where id = '39530000-0000-4000-a000-000000000001';
do $$
declare m text;
begin
  m := pg_temp.recusa($c$update public.preventiva_atividades set situacao = 'aberta', data_efetiva = null, concluida_por = null, concluida_em = null
       where id = '39530000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.22: atividade concluída reaberta (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, tolerancia_dias, data_evento)
       values ('39520000-0000-4000-a000-000000000001', '39530000-0000-4000-a000-000000000001', 2, 3, '2026-02-27', '2026-03-31', 5, '2026-04-20')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.23: faixa absorvida fora do calendário (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, tolerancia_dias, data_evento)
       values ('39520000-0000-4000-a000-000000000001', '39530000-0000-4000-a000-000000000001', 1, 3, '2026-01-31', '2026-03-31', 5, '2026-04-20')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.24: faixa incluindo o próprio ciclo encerrado (%)', m; end if;
end $$;
insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, tolerancia_dias, data_evento)
values ('39520000-0000-4000-a000-000000000001', '39530000-0000-4000-a000-000000000001', 2, 3, '2026-02-28', '2026-03-31', 5, '2026-04-20');
insert into public.preventiva_atividades (id, item_quadro_id, ciclo, data_original, previsao_operacional)
values ('39530000-0000-4000-a000-000000000002', '39520000-0000-4000-a000-000000000001', 4, '2026-04-30', '2026-04-30');
do $$
declare m text;
begin
  if (select quantidade from public.preventiva_ciclos_absorvidos where item_quadro_id = '39520000-0000-4000-a000-000000000001') <> 2 then
    raise exception 'FALHA 2.25: quantidade da faixa absorvida';
  end if;
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, tolerancia_dias, data_evento)
       values ('39520000-0000-4000-a000-000000000001', '39530000-0000-4000-a000-000000000001', 3, 3, '2026-03-31', '2026-03-31', 5, '2026-04-20')$c$);
  if m is null or m not like '23505%' and m not like '23514%' then raise exception 'FALHA 2.26: faixa absorvida sobreposta (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
       values ('39520000-0000-4000-a000-000000000001', 3, '2026-03-31', '2026-03-31')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 2.27: atividade num ciclo já absorvido (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_ciclos_absorvidos set tolerancia_dias = 0$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 2.28: faixa absorvida alterada (%)', m; end if;
  m := pg_temp.recusa($c$delete from public.preventiva_ciclos_absorvidos$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 2.29: faixa absorvida excluída (%)', m; end if;
end $$;

-- --- 3. Leitura isolada por unidade (RLS) ---------------------------------------
create or replace function pg_temp.visiveis() returns text language sql as $$
  select (select count(*) from public.preventiva_planos where nome like 'T39%') || '/' ||
         (select count(*) from public.preventiva_atividades a join public.preventiva_item_quadros q on q.id = a.item_quadro_id
           join public.preventiva_itens i on i.id = q.item_id where i.nome like 'T39%') || '/' ||
         (select count(*) from public.preventiva_ciclos_absorvidos x join public.preventiva_item_quadros q on q.id = x.item_quadro_id
           join public.preventiva_itens i on i.id = q.item_id where i.nome like 'T39%')
$$;
grant execute on function pg_temp.visiveis() to authenticated;

do $$
declare
  r record;
  m text;
begin
  for r in select * from (values
      ('39000000-0000-4000-a000-000000000001', '2/3/1', 'admin geral'),
      ('39000000-0000-4000-a000-000000000002', '1/2/1', 'admin local SLZ'),
      ('39000000-0000-4000-a000-000000000003', '1/2/1', 'editor SLZ'),
      ('39000000-0000-4000-a000-000000000005', '1/2/1', 'inspetor SLZ'),
      ('39000000-0000-4000-a000-000000000006', '1/2/1', 'viewer SLZ'),
      ('39000000-0000-4000-a000-000000000007', '1/1/0', 'admin local EFC'),
      ('39000000-0000-4000-a000-000000000008', '1/1/0', 'editor EFC'),
      ('39000000-0000-4000-a000-000000000009', '0/0/0', 'conta pendente')) v(uid, esperado, quem)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    m := pg_temp.visiveis();
    reset role;
    if m <> r.esperado then raise exception 'FALHA 3.1: % vê % (esperado %)', r.quem, m, r.esperado; end if;
  end loop;
end $$;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
declare m text;
begin
  m := pg_temp.recusa('select 1 from public.preventiva_atividades');
  if m is null or m not like '42501%' then raise exception 'FALHA 3.2: anon leu atividades (%)', m; end if;
  m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000002', '2026-05-10', 'x')$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 3.3: anon executou a função (%)', m; end if;
end $$;
reset role;

-- --- 4. Cadastro: só Administrador, só em unidade gravável ----------------------
-- Admin local de São Luís: cadastra em SLZ; autoria forjada é ignorada.
select set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
set local role authenticated;
do $$
declare m text;
begin
  insert into public.preventiva_planos (id, unidade_operacional_id, nome, created_by)
  values ('39500000-0000-4000-a000-000000000011', current_setting('t39.slz')::uuid, 'T39 plano do admin local', '39000000-0000-4000-a000-000000000001');
  insert into public.preventiva_itens (id, plano_id, nome, periodicidade_quantidade, periodicidade_unidade, tolerancia_dias)
  values ('39510000-0000-4000-a000-000000000011', '39500000-0000-4000-a000-000000000011', 'T39 inspeção termográfica', 6, 'mes', 18);
  insert into public.preventiva_item_quadros (item_id, panel_id, data_base, incluido_por)
  values ('39510000-0000-4000-a000-000000000011', '39400000-0000-4000-a000-000000000001', '2026-07-01', '39000000-0000-4000-a000-000000000001');
  m := pg_temp.recusa(format($c$insert into public.preventiva_planos (unidade_operacional_id, nome) values (%L, 'T39 forja EFC')$c$, current_setting('t39.efc')));
  if m is null or m not like '42501%' then raise exception 'FALHA 4.1: admin local SLZ cadastrou na EFC (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_item_quadros (item_id, panel_id, data_base)
       values ('39510000-0000-4000-a000-000000000011', '39400000-0000-4000-a000-000000000003', '2026-07-01')$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 4.2: quadro da EFC associado por admin de SLZ (%)', m; end if;
  if pg_temp.linhas($c$update public.preventiva_planos set descricao = 'x' where id = '39500000-0000-4000-a000-000000000002'$c$) <> 0 then
    raise exception 'FALHA 4.3: admin local SLZ alterou plano da EFC';
  end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
       values ('39520000-0000-4000-a000-000000000002', 1, '2026-02-11', '2026-02-11')$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 4.4: atividade gravada direto pela API (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_previsao_historico (atividade_id, previsao_anterior, previsao_nova, justificativa, autor_id)
       values ('39530000-0000-4000-a000-000000000002', '2026-04-30', '2026-05-30', 'forja', '39000000-0000-4000-a000-000000000002')$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 4.5: histórico gravado direto pela API (%)', m; end if;
end $$;
reset role;
do $$ begin
  if (select created_by from public.preventiva_planos where id = '39500000-0000-4000-a000-000000000011') <> '39000000-0000-4000-a000-000000000002'
     or (select incluido_por from public.preventiva_item_quadros where item_id = '39510000-0000-4000-a000-000000000011') <> '39000000-0000-4000-a000-000000000002' then
    raise exception 'FALHA 4.6: autoria não veio da sessão';
  end if;
  if (select unidade_operacional_id from public.preventiva_item_quadros where item_id = '39510000-0000-4000-a000-000000000011') <> current_setting('t39.slz')::uuid then
    raise exception 'FALHA 4.7: unidade não herdada do item';
  end if;
end $$;

-- EFC: ninguém grava (permite_escrita = false), nem o admin geral nem o local.
do $$
declare
  r record;
  m text;
begin
  for r in select * from (values ('39000000-0000-4000-a000-000000000001', 'admin geral'),
                                 ('39000000-0000-4000-a000-000000000007', 'admin local EFC')) v(uid, quem)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    m := pg_temp.recusa(format($c$insert into public.preventiva_planos (unidade_operacional_id, nome) values (%L, 'T39 EFC')$c$, current_setting('t39.efc')));
    if m is null or m not like '42501%' then reset role; raise exception 'FALHA 4.8: % inseriu plano na EFC (%)', r.quem, m; end if;
    if pg_temp.linhas($c$update public.preventiva_itens set descricao = 'x' where id = '39510000-0000-4000-a000-000000000002'$c$) <> 0
       or pg_temp.linhas($c$delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000003'$c$) <> 0
       or pg_temp.linhas($c$update public.preventiva_planos set nome = 'x' where id = '39500000-0000-4000-a000-000000000002'$c$) <> 0 then
      reset role; raise exception 'FALHA 4.9: % alterou/excluiu cadastro da EFC', r.quem;
    end if;
    m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000003', '2026-03-10', 'tentativa EFC')$c$);
    if m is null or m not like '42501%' then reset role; raise exception 'FALHA 4.10: % alterou previsão na EFC (%)', r.quem, m; end if;
    reset role;
  end loop;
end $$;

-- Editor, inspetor e visualizador não cadastram.
do $$
declare
  r record;
  m text;
begin
  for r in select * from (values ('39000000-0000-4000-a000-000000000003', 'editor SLZ'),
                                 ('39000000-0000-4000-a000-000000000005', 'inspetor SLZ'),
                                 ('39000000-0000-4000-a000-000000000006', 'viewer SLZ')) v(uid, quem)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    m := pg_temp.recusa(format($c$insert into public.preventiva_planos (unidade_operacional_id, nome) values (%L, 'T39 x')$c$, current_setting('t39.slz')));
    if m is null or m not like '42501%' then reset role; raise exception 'FALHA 4.11: % cadastrou plano (%)', r.quem, m; end if;
    if pg_temp.linhas($c$update public.preventiva_itens set descricao = 'x' where id = '39510000-0000-4000-a000-000000000001'$c$) <> 0 then
      reset role; raise exception 'FALHA 4.12: % alterou item', r.quem;
    end if;
    reset role;
  end loop;
end $$;

-- --- 5. Alterar previsão operacional (N-13 R1–R5, 13.4) -------------------------
select set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-a000-000000000003","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  m text;
  h uuid;
begin
  m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000002', '2026-05-15', '   ')$c$);
  if m is null or m not like '22023%' then raise exception 'FALHA 5.1: justificativa vazia aceita (%)', m; end if;
  m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000002', null, 'ok')$c$);
  if m is null or m not like '22023%' then raise exception 'FALHA 5.2: nova previsão nula aceita (%)', m; end if;
  m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000001', '2026-05-15', 'concluída')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 5.3: previsão de atividade concluída alterada (%)', m; end if;
  m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000003', '2026-05-15', 'outra unidade')$c$);
  if m is null or m not like 'P0002%' then raise exception 'FALHA 5.4: editor SLZ chegou à atividade da EFC (%)', m; end if;
  h := public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000002', '2026-05-15', '  Parada programada da linha  ');
  if h is null then raise exception 'FALHA 5.5: alteração válida recusada'; end if;
  m := pg_temp.recusa($c$update public.preventiva_previsao_historico set justificativa = 'x'$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 5.6: histórico alterado pela API (%)', m; end if;
end $$;
reset role;
do $$
declare
  a record;
  h record;
begin
  select * into a from public.preventiva_atividades where id = '39530000-0000-4000-a000-000000000002';
  if a.previsao_operacional <> '2026-05-15' or a.data_original <> '2026-04-30' or a.vencimento <> '2026-05-05'
     or a.tolerancia_dias <> 5 or a.situacao <> 'aberta' then
    raise exception 'FALHA 5.7: a alteração da PO mexeu em DO, vencimento, tolerância ou situação (N-16)';
  end if;
  select * into h from public.preventiva_previsao_historico where atividade_id = a.id;
  if h.previsao_anterior <> '2026-04-30' or h.previsao_nova <> '2026-05-15' or h.justificativa <> 'Parada programada da linha'
     or h.autor_id <> '39000000-0000-4000-a000-000000000003' or h.unidade_operacional_id <> current_setting('t39.slz')::uuid then
    raise exception 'FALHA 5.8: registro do histórico incompleto (R5)';
  end if;
  if not exists (select 1 from public.audit_log where tabela = 'preventiva_atividades' and registro_id = a.id and acao = 'update'
                   and campo = 'previsao_operacional' and usuario_id = '39000000-0000-4000-a000-000000000003') then
    raise exception 'FALHA 5.9: alteração da PO sem auditoria';
  end if;
  if not exists (select 1 from public.audit_log where tabela = 'preventiva_planos' and acao = 'insert'
                   and registro_id = '39500000-0000-4000-a000-000000000011' and usuario_id = '39000000-0000-4000-a000-000000000002') then
    raise exception 'FALHA 5.10: cadastro sem auditoria de autoria';
  end if;
  begin
    update public.preventiva_previsao_historico set justificativa = 'x' where id = h.id;
    raise exception 'FALHA 5.11: histórico alterado até pelo SQL Editor';
  exception when sqlstate '42501' then null;
  end;
end $$;

-- Perfis e vínculos (13.4, alternativa B).
do $$
declare
  r record;
  m text;
begin
  for r in select * from (values
      ('39000000-0000-4000-a000-000000000004', '42501', 'editor com acesso global e sem vínculo'),
      ('39000000-0000-4000-a000-000000000005', '42501', 'inspetor'),
      ('39000000-0000-4000-a000-000000000006', '42501', 'visualizador'),
      ('39000000-0000-4000-a000-000000000009', '42501', 'conta pendente'),
      ('39000000-0000-4000-a000-000000000008', 'P0002', 'editor da EFC (atividade de SLZ)')) v(uid, codigo, quem)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000002', '2026-05-20', 'tentativa')$c$);
    reset role;
    if m is null or m not like r.codigo || '%' then raise exception 'FALHA 5.12: % (%)', r.quem, m; end if;
  end loop;
  for r in select * from (values ('39000000-0000-4000-a000-000000000001', 'admin geral'),
                                 ('39000000-0000-4000-a000-000000000002', 'admin local SLZ')) v(uid, quem)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    m := pg_temp.recusa($c$select public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000002', '2026-05-20', 'replanejamento')$c$);
    reset role;
    if m is not null then raise exception 'FALHA 5.13: % não alterou a previsão (%)', r.quem, m; end if;
  end loop;
  if (select count(*) from public.preventiva_previsao_historico where atividade_id = '39530000-0000-4000-a000-000000000002') <> 3 then
    raise exception 'FALHA 5.14: histórico deveria ter 3 registros';
  end if;
end $$;

-- --- 6. Cenário pós-liberação da EFC (só nesta transação) ------------------------
-- A regra é configuração: com permite_escrita = true, o editor da EFC altera a
-- previsão da EFC e o admin local da EFC cadastra nela. (Volta no ROLLBACK.)
update public.unidades_operacionais set permite_escrita = true where codigo = 'EFC';
select set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-a000-000000000008","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.preventiva_alterar_previsao('39530000-0000-4000-a000-000000000003', '2026-03-12', 'Liberação simulada');
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-a000-000000000007","role":"authenticated"}', true);
set local role authenticated;
insert into public.preventiva_planos (unidade_operacional_id, nome) values (current_setting('t39.efc')::uuid, 'T39 plano EFC liberada');
reset role;
update public.unidades_operacionais set permite_escrita = false where codigo = 'EFC';

-- --- 6b. D4 (aprovada em 09/12/2026): leitura de TODOS os dados da própria unidade --
-- Planos, itens, associações, atividades, histórico da PO e faixas absorvidas. O
-- esperado de cada perfil é calculado pelo dono, filtrando pela unidade da linha.
create or replace function pg_temp.visao(u uuid[] default null) returns text language sql as $$
  select concat_ws('/',
    (select count(*) from public.preventiva_planos t where t.nome like 'T39%' and (u is null or t.unidade_operacional_id = any (u))),
    (select count(*) from public.preventiva_itens t where t.nome like 'T39%' and (u is null or t.unidade_operacional_id = any (u))),
    (select count(*) from public.preventiva_item_quadros t join public.preventiva_itens i on i.id = t.item_id
      where i.nome like 'T39%' and (u is null or t.unidade_operacional_id = any (u))),
    (select count(*) from public.preventiva_atividades t join public.preventiva_item_quadros q on q.id = t.item_quadro_id
      join public.preventiva_itens i on i.id = q.item_id where i.nome like 'T39%' and (u is null or t.unidade_operacional_id = any (u))),
    (select count(*) from public.preventiva_previsao_historico t join public.preventiva_atividades a on a.id = t.atividade_id
      join public.preventiva_item_quadros q on q.id = a.item_quadro_id join public.preventiva_itens i on i.id = q.item_id
      where i.nome like 'T39%' and (u is null or t.unidade_operacional_id = any (u))),
    (select count(*) from public.preventiva_ciclos_absorvidos t join public.preventiva_item_quadros q on q.id = t.item_quadro_id
      join public.preventiva_itens i on i.id = q.item_id where i.nome like 'T39%' and (u is null or t.unidade_operacional_id = any (u))))
$$;
grant execute on function pg_temp.visao(uuid[]) to authenticated;

do $$
declare
  slz uuid[] := array[current_setting('t39.slz')::uuid];
  efc uuid[] := array[current_setting('t39.efc')::uuid];
  e_slz text := pg_temp.visao(array[current_setting('t39.slz')::uuid]);
  e_efc text := pg_temp.visao(array[current_setting('t39.efc')::uuid]);
  e_todas text := pg_temp.visao(array[current_setting('t39.slz')::uuid, current_setting('t39.efc')::uuid]);
  r record;
  m text;
begin
  -- O teste só vale se houver linhas em todas as tabelas (SLZ) e histórico na EFC.
  if exists (select 1 from unnest(string_to_array(e_slz, '/')) x where x::int = 0)
     or split_part(e_efc, '/', 5)::int = 0 then
    raise exception 'FALHA 6b.0: dados de teste insuficientes (SLZ %, EFC %)', e_slz, e_efc;
  end if;
  for r in select * from (values
      ('39000000-0000-4000-a000-000000000005', 'inspetor SLZ', e_slz),
      ('39000000-0000-4000-a000-000000000006', 'visualizador SLZ', e_slz),
      ('39000000-0000-4000-a000-000000000003', 'editor SLZ', e_slz),
      ('39000000-0000-4000-a000-000000000008', 'editor EFC', e_efc),
      ('39000000-0000-4000-a000-000000000007', 'admin local EFC', e_efc),
      ('39000000-0000-4000-a000-000000000001', 'admin geral', e_todas),
      ('39000000-0000-4000-a000-000000000009', 'conta pendente', '0/0/0/0/0/0')) v(uid, quem, esperado)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    m := pg_temp.visao();
    reset role;
    if m <> r.esperado then
      raise exception 'FALHA 6b.1: % vê % (planos/itens/associações/atividades/histórico/faixas; esperado %)', r.quem, m, r.esperado;
    end if;
  end loop;

  -- Inspetor e visualizador: nenhuma escrita em nenhuma das tabelas de cadastro.
  for r in select * from (values ('39000000-0000-4000-a000-000000000005', 'inspetor'),
                                 ('39000000-0000-4000-a000-000000000006', 'visualizador')) v(uid, quem)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    m := pg_temp.recusa($c$insert into public.preventiva_itens (plano_id, nome, periodicidade_quantidade, periodicidade_unidade, tolerancia_dias)
           values ('39500000-0000-4000-a000-000000000001', 'T39 x', 1, 'mes', 1)$c$);
    if m is null or m not like '42501%' then reset role; raise exception 'FALHA 6b.2: % inseriu item (%)', r.quem, m; end if;
    m := pg_temp.recusa($c$insert into public.preventiva_item_quadros (item_id, panel_id, data_base)
           values ('39510000-0000-4000-a000-000000000003', '39400000-0000-4000-a000-000000000002', '2026-08-01')$c$);
    if m is null or m not like '42501%' then reset role; raise exception 'FALHA 6b.3: % inseriu associação (%)', r.quem, m; end if;
    if pg_temp.linhas($c$update public.preventiva_planos set descricao = 'x'$c$) <> 0
       or pg_temp.linhas($c$update public.preventiva_item_quadros set data_base = data_base$c$) <> 0
       or pg_temp.linhas($c$delete from public.preventiva_item_quadros$c$) <> 0
       or pg_temp.linhas($c$delete from public.preventiva_itens$c$) <> 0
       or pg_temp.linhas($c$delete from public.preventiva_planos$c$) <> 0 then
      reset role; raise exception 'FALHA 6b.4: % alterou ou excluiu cadastro', r.quem;
    end if;
    reset role;
  end loop;
end $$;

-- --- 7. Coerência dos ciclos (auditoria B1, decisão D2) e data efetiva (D3) -------
-- Gravações como dono (SQL Editor / futuras funções da E3): o banco recusa o
-- que contraria regras aprovadas. iq2: mensal, base 11/02/2026, tolerância 5.
insert into public.electrical_panels (id, tag, name, site, unidade_operacional_id, localidade_id, local_id, sublocal_id)
select v.id::uuid, v.tag, v.nome, 'oficina', current_setting('t39.slz')::uuid,
       '39100000-0000-4000-a000-000000000001', '39200000-0000-4000-a000-000000000001', '39300000-0000-4000-a000-000000000001'
  from (values ('39400000-0000-4000-a000-000000000004', 'T39_SLZ_QD_0004', 'T39 quadro SLZ 4'),
               ('39400000-0000-4000-a000-000000000005', 'T39_SLZ_QD_0005', 'T39 quadro SLZ 5'),
               ('39400000-0000-4000-a000-000000000006', 'T39_SLZ_QD_0006', 'T39 quadro SLZ 6 (sem associação)')) v(id, tag, nome);
insert into public.preventiva_item_quadros (id, item_id, panel_id, data_base) values
  ('39520000-0000-4000-a000-000000000004', '39510000-0000-4000-a000-000000000001', '39400000-0000-4000-a000-000000000004', public.preventiva_hoje() + 40),
  ('39520000-0000-4000-a000-000000000005', '39510000-0000-4000-a000-000000000001', '39400000-0000-4000-a000-000000000005', '2026-05-01');

do $$
declare m text;
begin
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional, tolerancia_dias)
       values ('39520000-0000-4000-a000-000000000002', 1, '2026-02-11', '2026-02-11', 40)$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.1: tolerância diferente da do item aceita (B1.1) (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional, tolerancia_fixada_em)
       values ('39520000-0000-4000-a000-000000000002', 1, '2026-02-11', '2026-02-11', '2001-01-01')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.2: data de fixação arbitrária aceita (B1.2) (%)', m; end if;
end $$;
insert into public.preventiva_atividades (id, item_quadro_id, ciclo, data_original, previsao_operacional, gerada_em) values
  ('39530000-0000-4000-a000-000000000021', '39520000-0000-4000-a000-000000000002', 1, '2026-02-11', '2026-02-11', '2001-01-01 00:00Z'),
  ('39530000-0000-4000-a000-000000000041', '39520000-0000-4000-a000-000000000004', 1, public.preventiva_hoje() + 40, public.preventiva_hoje() + 40, null);
do $$
declare a record;
begin
  select * into a from public.preventiva_atividades where id = '39530000-0000-4000-a000-000000000021';
  if a.tolerancia_dias <> 5 or a.tolerancia_fixada_em <> '2026-02-11' or a.gerada_em <> now() then
    raise exception 'FALHA 7.3: DO passada — tolerância do item, fixação na DO e gerada_em = agora (recebido % / % / %)',
      a.tolerancia_dias, a.tolerancia_fixada_em, a.gerada_em;
  end if;
  select * into a from public.preventiva_atividades where id = '39530000-0000-4000-a000-000000000041';
  if a.tolerancia_fixada_em <> public.preventiva_hoje() then
    raise exception 'FALHA 7.4: DO futura — fixação deveria ser a data de geração (hoje) (regra P)';
  end if;
end $$;

-- B1.3: conclusão com data efetiva futura (N-20) e autor arbitrário.
do $$
declare
  m text;
  a record;
begin
  m := pg_temp.recusa($c$update public.preventiva_atividades set situacao = 'concluida', data_efetiva = public.preventiva_hoje() + 1,
         concluida_por = '39000000-0000-4000-a000-000000000001', concluida_em = now() where id = '39530000-0000-4000-a000-000000000021'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.5: data efetiva de amanhã aceita (N-20) (%)', m; end if;
  m := pg_temp.recusa($c$update public.preventiva_atividades set situacao = 'concluida', data_efetiva = null,
         concluida_por = '39000000-0000-4000-a000-000000000001', concluida_em = now() where id = '39530000-0000-4000-a000-000000000021'$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.6: conclusão sem data efetiva aceita (%)', m; end if;
  -- Com sessão autenticada (como a futura função da E3), o autor é a sessão e o instante é agora.
  perform set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-a000-000000000003","role":"authenticated"}', true);
  update public.preventiva_atividades set situacao = 'concluida', data_efetiva = '2026-03-01',
         concluida_por = '39000000-0000-4000-a000-000000000001', concluida_em = '2001-01-01 00:00Z'
   where id = '39530000-0000-4000-a000-000000000021';
  perform set_config('request.jwt.claims', '', true);
  select * into a from public.preventiva_atividades where id = '39530000-0000-4000-a000-000000000021';
  if a.concluida_por <> '39000000-0000-4000-a000-000000000003' or a.concluida_em <> now() then
    raise exception 'FALHA 7.7: autor/instante da conclusão não vieram da sessão (B1.3) (% / %)', a.concluida_por, a.concluida_em;
  end if;
  -- Data efetiva = hoje é aceita (vencimento inclusivo de "hoje"; sem limite de retroatividade).
  update public.preventiva_atividades set situacao = 'concluida', data_efetiva = public.preventiva_hoje(),
         concluida_por = '39000000-0000-4000-a000-000000000002' where id = '39530000-0000-4000-a000-000000000041';
end $$;

-- B1.4: ciclos fora de sequência (para trás ou pulando).
do $$
declare m text;
begin
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
       values ('39520000-0000-4000-a000-000000000002', 3, '2026-04-11', '2026-04-11')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.8: ciclo pulado aceito (B1.4) (%)', m; end if;
end $$;
insert into public.preventiva_atividades (id, item_quadro_id, ciclo, data_original, previsao_operacional)
values ('39530000-0000-4000-a000-000000000022', '39520000-0000-4000-a000-000000000002', 2, '2026-03-11', '2026-03-11');
update public.preventiva_atividades set situacao = 'concluida', data_efetiva = '2026-06-30',
       concluida_por = '39000000-0000-4000-a000-000000000003' where id = '39530000-0000-4000-a000-000000000022';
do $$
declare m text;
begin
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
       values ('39520000-0000-4000-a000-000000000002', 1, '2026-02-11', '2026-02-11')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.9: ciclo voltando no tempo aceito (B1.4) (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
       values ('39520000-0000-4000-a000-000000000002', 3, '2026-04-11', '2026-04-11')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.10: próxima atividade com vencimento antes da conclusão (deveria ser absorvida) (%)', m; end if;

  -- B1.5: faixa absorvida com a atividade encerrada ainda aberta (ciclo 4 de iq1).
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, data_evento)
       values ('39520000-0000-4000-a000-000000000001', '39530000-0000-4000-a000-000000000002', 5, 5, '2026-05-31', '2026-05-31', '2026-07-01')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.11: faixa com encerrada aberta aceita (B1.5) (%)', m; end if;
  -- B1.6: tolerância da faixa diferente da do item.
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, tolerancia_dias)
       values ('39520000-0000-4000-a000-000000000002', '39530000-0000-4000-a000-000000000022', 3, 5, '2026-04-11', '2026-06-11', 9)$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.12: faixa com tolerância diferente aceita (B1.6) (%)', m; end if;
  -- B1.7: faixa que não começa logo depois do ciclo encerrado.
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final)
       values ('39520000-0000-4000-a000-000000000002', '39530000-0000-4000-a000-000000000022', 4, 5, '2026-05-11', '2026-06-11')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.13: faixa não contígua aceita (B1.7) (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, data_evento)
       values ('39520000-0000-4000-a000-000000000002', '39530000-0000-4000-a000-000000000022', 3, 5, '2026-04-11', '2026-06-11', '2026-06-29')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.14: data do evento diferente da data efetiva aceita (%)', m; end if;
  m := pg_temp.recusa($c$insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final)
       values ('39520000-0000-4000-a000-000000000002', '39530000-0000-4000-a000-000000000022', 3, 6, '2026-04-11', '2026-07-11')$c$);
  if m is null or m not like '23514%' then raise exception 'FALHA 7.15: ciclo que vence depois do evento registrado como absorvido (limiar N-15) (%)', m; end if;
end $$;
-- Encerramento correto: ciclos 3 a 5 absorvidos (vencem antes de 30/06); a próxima é o 6.
insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final)
values ('39520000-0000-4000-a000-000000000002', '39530000-0000-4000-a000-000000000022', 3, 5, '2026-04-11', '2026-06-11');
insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)
values ('39520000-0000-4000-a000-000000000002', 6, '2026-07-11', '2026-07-11');
do $$ begin
  if (select data_evento || '/' || tolerancia_dias || '/' || quantidade from public.preventiva_ciclos_absorvidos
       where item_quadro_id = '39520000-0000-4000-a000-000000000002') <> '2026-06-30/5/3' then
    raise exception 'FALHA 7.16: faixa absorvida correta (data do evento = data efetiva, tolerância do item, 3 ciclos)';
  end if;
end $$;

-- D3: limites de data e virada do dia, independentes do fuso da sessão.
do $$
declare tz text;
begin
  if public.preventiva_data_efetiva_aceita('2026-12-04', '2026-12-04 02:59:59+00')        -- 23:59:59 de 03/12 em Fortaleza
     or not public.preventiva_data_efetiva_aceita('2026-12-03', '2026-12-04 02:59:59+00')
     or not public.preventiva_data_efetiva_aceita('2026-12-04', '2026-12-04 03:00:00+00') -- 00:00 de 04/12 em Fortaleza
     or public.preventiva_data_efetiva_aceita('2026-12-04', '2026-12-03 21:00:00-03')
     or not public.preventiva_data_efetiva_aceita('2026-12-03', '2026-12-03 21:00:00-03')
     or public.preventiva_data_efetiva_aceita(null, now()) then
    raise exception 'FALHA 7.17: limites da data efetiva na virada do dia (21h–23h59 e 00h)';
  end if;
  foreach tz in array array['UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Los_Angeles', 'Asia/Tokyo'] loop
    perform set_config('timezone', tz, true);
    if public.preventiva_hoje() <> (now() at time zone 'America/Fortaleza')::date
       or public.preventiva_data_efetiva_aceita(public.preventiva_hoje() + 1)
       or not public.preventiva_data_efetiva_aceita(public.preventiva_hoje()) then
      raise exception 'FALHA 7.18: "hoje" e a validação mudaram com o fuso da sessão (%)', tz;
    end if;
  end loop;
  perform set_config('timezone', 'UTC', true);
end $$;

-- --- 8. Mudança de unidade do quadro (decisão D1, opção A) -----------------------
do $$
declare m text;
begin
  -- Quadro SEM associação: o fluxo atual continua (vai para a EFC e volta).
  update public.electrical_panels set unidade_operacional_id = current_setting('t39.efc')::uuid, site = null,
         localidade_id = '39100000-0000-4000-a000-000000000002', local_id = '39200000-0000-4000-a000-000000000002', sublocal_id = null
   where id = '39400000-0000-4000-a000-000000000006';
  update public.electrical_panels set unidade_operacional_id = current_setting('t39.slz')::uuid, site = 'oficina',
         localidade_id = '39100000-0000-4000-a000-000000000001', local_id = '39200000-0000-4000-a000-000000000001',
         sublocal_id = '39300000-0000-4000-a000-000000000001'
   where id = '39400000-0000-4000-a000-000000000006';
  if (select unidade_operacional_id from public.electrical_panels where id = '39400000-0000-4000-a000-000000000006') <> current_setting('t39.slz')::uuid then
    raise exception 'FALHA 8.1: quadro sem associação não mudou de unidade';
  end if;
  -- Quadro com associação e atividades: recusado.
  m := pg_temp.recusa(format($c$update public.electrical_panels set unidade_operacional_id = %L, site = null,
         localidade_id = '39100000-0000-4000-a000-000000000002', local_id = '39200000-0000-4000-a000-000000000002', sublocal_id = null
         where id = '39400000-0000-4000-a000-000000000001'$c$, current_setting('t39.efc')));
  if m is null or m not like '23514%plano preventivo%' then raise exception 'FALHA 8.2: quadro com associação mudou de unidade (%)', m; end if;
  -- Associação sem atividade: recusado enquanto existir; excluída a associação, muda.
  m := pg_temp.recusa(format($c$update public.electrical_panels set unidade_operacional_id = %L, site = null,
         localidade_id = '39100000-0000-4000-a000-000000000002', local_id = '39200000-0000-4000-a000-000000000002', sublocal_id = null
         where id = '39400000-0000-4000-a000-000000000005'$c$, current_setting('t39.efc')));
  if m is null or m not like '23514%' then raise exception 'FALHA 8.3: quadro com associação (sem atividade) mudou de unidade (%)', m; end if;
  delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000005';
  update public.electrical_panels set unidade_operacional_id = current_setting('t39.efc')::uuid, site = null,
         localidade_id = '39100000-0000-4000-a000-000000000002', local_id = '39200000-0000-4000-a000-000000000002', sublocal_id = null
   where id = '39400000-0000-4000-a000-000000000005';
  -- Outras alterações do quadro associado continuam livres.
  update public.electrical_panels set name = 'T39 quadro SLZ 1 (renomeado)' where id = '39400000-0000-4000-a000-000000000001';
  if (select unidade_operacional_id from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000001') <> current_setting('t39.slz')::uuid
     or (select unidade_operacional_id from public.electrical_panels where id = '39400000-0000-4000-a000-000000000001') <> current_setting('t39.slz')::uuid then
    raise exception 'FALHA 8.4: quadro e associação deveriam continuar na mesma unidade';
  end if;
end $$;

-- --- 9. D5 (aprovada em 09/12/2026): exclusões administrativas pela API ----------
-- Só administrador com escrita na unidade; só antes de existir atividade; na ordem
-- associação → item → plano (chaves estrangeiras com restrição).
insert into public.preventiva_planos (id, unidade_operacional_id, nome)
values ('39500000-0000-4000-a000-000000000021', current_setting('t39.slz')::uuid, 'T39 alvo D5');
insert into public.preventiva_itens (id, plano_id, nome, periodicidade_quantidade, periodicidade_unidade, tolerancia_dias)
values ('39510000-0000-4000-a000-000000000021', '39500000-0000-4000-a000-000000000021', 'T39 item alvo D5', 1, 'mes', 3);
insert into public.preventiva_item_quadros (id, item_id, panel_id, data_base)
values ('39520000-0000-4000-a000-000000000021', '39510000-0000-4000-a000-000000000021', '39400000-0000-4000-a000-000000000006', '2026-09-01');

-- Editor, inspetor e visualizador de SLZ: 0 linhas (sem erro, a RLS esconde) — a tela trata como recusa (D4).
do $$
declare r record;
begin
  for r in select * from (values ('39000000-0000-4000-a000-000000000003', 'editor SLZ'),
                                 ('39000000-0000-4000-a000-000000000005', 'inspetor SLZ'),
                                 ('39000000-0000-4000-a000-000000000006', 'visualizador SLZ')) v(uid, quem)
  loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', r.uid), true);
    set local role authenticated;
    if pg_temp.linhas($c$delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000021'$c$) <> 0
       or pg_temp.linhas($c$delete from public.preventiva_itens where id = '39510000-0000-4000-a000-000000000021'$c$) <> 0
       or pg_temp.linhas($c$delete from public.preventiva_planos where id = '39500000-0000-4000-a000-000000000021'$c$) <> 0 then
      reset role; raise exception 'FALHA 9.1: % excluiu cadastro', r.quem;
    end if;
    reset role;
  end loop;
end $$;

-- Administrador geral: EFC sem escrita → 0 linhas.
select set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if pg_temp.linhas($c$delete from public.preventiva_planos where nome = 'T39 plano EFC liberada'$c$) <> 0
     or pg_temp.linhas($c$delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000003'$c$) <> 0 then
    raise exception 'FALHA 9.2: admin geral excluiu cadastro da EFC (somente leitura)';
  end if;
end $$;
reset role;

-- Administrador local de SLZ.
select set_config('request.jwt.claims', '{"sub":"39000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
set local role authenticated;
do $$
declare m text;
begin
  -- Com atividade: nada da cadeia sai (associação, item e plano preservados).
  m := pg_temp.recusa($c$delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23503%' then raise exception 'FALHA 9.3: associação com atividade excluída (%)', m; end if;
  m := pg_temp.recusa($c$delete from public.preventiva_itens where id = '39510000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23503%' then raise exception 'FALHA 9.4: item com associações excluído (%)', m; end if;
  m := pg_temp.recusa($c$delete from public.preventiva_planos where id = '39500000-0000-4000-a000-000000000001'$c$);
  if m is null or m not like '23503%' then raise exception 'FALHA 9.5: plano com itens excluído (%)', m; end if;
  -- Sem atividade: fora de ordem é recusado; na ordem associação → item → plano, sai.
  m := pg_temp.recusa($c$delete from public.preventiva_planos where id = '39500000-0000-4000-a000-000000000021'$c$);
  if m is null or m not like '23503%' then raise exception 'FALHA 9.6: plano excluído antes do item (%)', m; end if;
  m := pg_temp.recusa($c$delete from public.preventiva_itens where id = '39510000-0000-4000-a000-000000000021'$c$);
  if m is null or m not like '23503%' then raise exception 'FALHA 9.7: item excluído antes da associação (%)', m; end if;
  if pg_temp.linhas($c$delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000021'$c$) <> 1
     or pg_temp.linhas($c$delete from public.preventiva_itens where id = '39510000-0000-4000-a000-000000000021'$c$) <> 1
     or pg_temp.linhas($c$delete from public.preventiva_planos where id = '39500000-0000-4000-a000-000000000021'$c$) <> 1 then
    raise exception 'FALHA 9.8: exclusão em ordem (associação, item, plano) sem atividade recusada';
  end if;
  -- Item sem associação, de plano com atividades em outros itens: sai.
  if pg_temp.linhas($c$delete from public.preventiva_itens where id = '39510000-0000-4000-a000-000000000003'$c$) <> 1 then
    raise exception 'FALHA 9.9: item sem associação não excluído';
  end if;
  -- Outra unidade: 0 linhas.
  if pg_temp.linhas($c$delete from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000003'$c$) <> 0 then
    raise exception 'FALHA 9.10: admin local de SLZ excluiu associação da EFC';
  end if;
  -- Atividade nunca é excluída (cancelamento e retirada pendentes).
  m := pg_temp.recusa($c$delete from public.preventiva_atividades where id = '39530000-0000-4000-a000-000000000002'$c$);
  if m is null or m not like '42501%' then raise exception 'FALHA 9.11: atividade excluída pela API (%)', m; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.audit_log where acao = 'delete' and usuario_id = '39000000-0000-4000-a000-000000000002'
        and tabela in ('preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros')
        and (valor_anterior::jsonb ->> 'unidade_operacional_id') = current_setting('t39.slz')) <> 4 then
    raise exception 'FALHA 9.12: exclusões sem auditoria completa (autor, registro inteiro e unidade)';
  end if;
  if not exists (select 1 from public.preventiva_item_quadros where id = '39520000-0000-4000-a000-000000000001')
     or (select count(*) from public.preventiva_atividades where item_quadro_id = '39520000-0000-4000-a000-000000000001') <> 2 then
    raise exception 'FALHA 9.13: registros com atividade não foram preservados';
  end if;
end $$;

select 'OK 0039' as resultado;
rollback;
