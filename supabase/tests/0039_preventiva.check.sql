-- ============================================================================
-- Conferência da 0039 — SOMENTE LEITURA (rodar ANTES e DEPOIS da aplicação)
-- ============================================================================
-- Saída: seção | item | valor. Como usar (docs/PREVENTIVA_E2_BANCO.md):
--   * ANTES: guardar a saída inteira. Esperado: requisitos ok, EFC false,
--     nenhum objeto preventiva_*.
--   * DEPOIS: as linhas da seção EXISTENTE devem ser IDÊNTICAS às de antes
--     (políticas, funções e EXECUTE, triggers, colunas, restrições, índices e
--     privilégios do que já existia). O único acréscimo em tabela existente —
--     o gatilho trg_preventiva_quadro_unidade em electrical_panels (decisão
--     D1) — fica FORA da seção EXISTENTE e aparece na seção NOVO.
--     As linhas DADOS também, se ninguém gravou no intervalo (aplicar numa
--     janela sem uso). A seção NOVO mostra o que a 0039 criou.
-- Não grava nada (só SELECT). Pode rodar no SQL Editor.
-- ============================================================================

with
existentes as (
  select c.oid, c.relname from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'p') and c.relname not like 'preventiva\_%'
)
select secao, item, valor from (
  -- REQUISITOS --------------------------------------------------------------
  select 1 o, 'REQUISITO' secao, '0036 aplicada (herdar_unidade SECURITY DEFINER)' item,
         coalesce((select prosecdef::text from pg_proc where proname = 'herdar_unidade' and pronamespace = 'public'::regnamespace), 'ausente') valor
  union all select 2, 'REQUISITO', '0038 aplicada (thermography_points.prioridade)',
         (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'thermography_points'
                   and column_name = 'prioridade'))::text
  union all select 3, 'REQUISITO', 'EFC permite_escrita (esperado false)',
         coalesce((select permite_escrita::text from public.unidades_operacionais where codigo = 'EFC'), 'EFC ausente')
  union all select 4, 'REQUISITO', 'SLZ permite_escrita e ativa (esperado true/true)',
         coalesce((select permite_escrita || '/' || ativo from public.unidades_operacionais where codigo = 'SLZ'), 'SLZ ausente')

  -- EXISTENTE: precisa sair idêntico antes e depois ---------------------------
  union all select 10, 'EXISTENTE', 'policies das tabelas existentes (qtd | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(tablename || ':' || policyname || ':' || cmd || ':' || permissive || ':' ||
            coalesce(qual, '') || ':' || coalesce(with_check, '') || ':' || array_to_string(roles, ','), '|'
            order by tablename, policyname), ''))
            from pg_policies where schemaname = 'public' and tablename not like 'preventiva\_%')
  union all select 11, 'EXISTENTE', 'funções existentes (qtd | md5 do código e atributos)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
            p.prosecdef || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':' || md5(p.prosrc), '|'
            order by p.proname, pg_get_function_identity_arguments(p.oid)), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not like 'preventiva\_%')
  union all select 12, 'EXISTENTE', 'triggers das tabelas existentes, exceto os da 0039 (qtd | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(e.relname || ':' || pg_get_triggerdef(t.oid), '|' order by e.relname, t.tgname), ''))
            from pg_trigger t join existentes e on e.oid = t.tgrelid join pg_proc f on f.oid = t.tgfoid
           where not t.tgisinternal and f.proname not like 'preventiva\_%')
  union all select 13, 'EXISTENTE', 'colunas das tabelas existentes (qtd | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' ||
            coalesce(column_default, ''), '|' order by table_name, ordinal_position), ''))
            from information_schema.columns where table_schema = 'public' and table_name not like 'preventiva\_%')
  union all select 14, 'EXISTENTE', 'privilégios das tabelas existentes (qtd | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(table_name || ':' || grantee || ':' || privilege_type, '|'
            order by table_name, grantee, privilege_type), ''))
            from information_schema.role_table_grants where table_schema = 'public' and table_name not like 'preventiva\_%')
  union all select 15, 'EXISTENTE', 'RLS ligada nas tabelas existentes (qtd com RLS / total)',
         (select count(*) filter (where c.relrowsecurity) || ' / ' || count(*) from pg_class c join existentes e on e.oid = c.oid where c.relkind = 'r')
  union all select 17, 'EXISTENTE', 'índices das tabelas existentes (qtd | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(tablename || ':' || indexname || ':' || indexdef, '|' order by tablename, indexname), ''))
            from pg_indexes where schemaname = 'public' and tablename not like 'preventiva\_%')
  union all select 18, 'EXISTENTE', 'EXECUTE das funções existentes (qtd | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
            coalesce(p.proacl::text, '(padrão)') || ':' || p.proowner::regrole::text, '|'
            order by p.proname, pg_get_function_identity_arguments(p.oid)), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not like 'preventiva\_%')
  union all select 16, 'EXISTENTE', 'restrições das tabelas existentes (qtd | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(e.relname || ':' || k.conname || ':' || pg_get_constraintdef(k.oid), '|'
            order by e.relname, k.conname), ''))
            from pg_constraint k join existentes e on e.oid = k.conrelid)

  -- DADOS: idênticos se ninguém gravou entre as duas execuções ---------------
  union all select 20, 'DADOS', 'electrical_panels (linhas | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from public.electrical_panels x)
  union all select 21, 'DADOS', 'inspections (linhas | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from public.inspections x)
  union all select 22, 'DADOS', 'nonconformities (linhas | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from public.nonconformities x)
  union all select 23, 'DADOS', 'actions (linhas | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from public.actions x)
  union all select 24, 'DADOS', 'profiles + profile_unidades (linhas | md5)',
         (select (select count(*) from public.profiles) + (select count(*) from public.profile_unidades) || ' | ' ||
                 md5((select coalesce(string_agg(x::text, '|' order by x.id), '') from public.profiles x) ||
                     (select coalesce(string_agg(y::text, '|' order by y.profile_id, y.unidade_operacional_id), '') from public.profile_unidades y)))
  union all select 25, 'DADOS', 'unidades_operacionais (linhas | md5)',
         (select count(*) || ' | ' || md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from public.unidades_operacionais x)

  -- NOVO: o que a 0039 cria (antes: tudo zero) --------------------------------
  union all select 30, 'NOVO', 'tabelas preventiva_* (qtd | com RLS)',
         (select count(*) || ' | ' || count(*) filter (where relrowsecurity) from pg_class
           where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'preventiva\_%')
  union all select 31, 'NOVO', 'policies preventiva_* (esperado 15)',
         (select count(*)::text from pg_policies where schemaname = 'public' and tablename like 'preventiva\_%')
  union all select 32, 'NOVO', 'funções preventiva_* (nome:security definer)',
         (select coalesce(string_agg(proname || ':' || prosecdef, ', ' order by proname), '-') from pg_proc
           where pronamespace = 'public'::regnamespace and proname like 'preventiva\_%')
  union all select 33, 'NOVO', 'triggers nas tabelas preventiva_* (qtd)',
         (select count(*)::text from pg_trigger t join pg_class c on c.oid = t.tgrelid
           where not t.tgisinternal and c.relname like 'preventiva\_%')
  union all select 37, 'NOVO', 'gatilhos da 0039 em tabelas existentes (esperado: electrical_panels:trg_preventiva_quadro_unidade)',
         (select coalesce(string_agg(c.relname || ':' || t.tgname, ', ' order by c.relname, t.tgname), '-')
            from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc f on f.oid = t.tgfoid
           where not t.tgisinternal and f.proname like 'preventiva\_%' and c.relname not like 'preventiva\_%')
  union all select 34, 'NOVO', 'API grava direto em atividades/histórico/absorvidos? (esperado false)',
         (select coalesce(bool_or(privilege_type in ('INSERT', 'UPDATE', 'DELETE'))::text, 'false') from information_schema.role_table_grants
           where table_schema = 'public' and grantee in ('anon', 'authenticated')
             and table_name in ('preventiva_atividades', 'preventiva_previsao_historico', 'preventiva_ciclos_absorvidos'))
  union all select 35, 'NOVO', 'anon com algum privilégio em preventiva_*? (esperado false)',
         (select (count(*) > 0)::text from information_schema.role_table_grants
           where table_schema = 'public' and grantee = 'anon' and table_name like 'preventiva\_%')
  union all select 36, 'NOVO', 'linhas em preventiva_* (esperado 0 logo após aplicar)',
         (select coalesce(sum((xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', relname), false, true, '')))[1]::text::bigint), 0)::text
            from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'preventiva\_%')
) s
order by o;
