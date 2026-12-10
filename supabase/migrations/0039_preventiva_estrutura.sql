-- ============================================================================
-- 0039 — Gestão de Manutenção Preventiva: estrutura de banco (etapa E2)
-- ============================================================================
-- Ordem: depois da 0038. RASCUNHO PARA REVISÃO — não aplicar sem autorização
-- expressa (ver "Pendências" abaixo e docs/PREVENTIVA_E2_BANCO.md).
--
-- ESPECIFICAÇÃO: Revisão 3 (seções 1, 3, 8, 12 e 13) e o domínio da E1
-- (src/domain/preventive/). Só regras APROVADAS viram restrição de banco.
--
-- O QUE CRIA (tudo novo, prefixo preventiva_):
--   preventiva_planos            plano preventivo de uma unidade (situação só
--                                'rascunho': a ativação continua bloqueada, 12.8)
--   preventiva_itens             item do plano: periodicidade e tolerância em
--                                dias inteiros (D-05: só a forma está aprovada)
--   preventiva_item_quadros      associação explícita item × quadro, com a
--                                data-base informada pelo Administrador (D-14 b)
--   preventiva_atividades        uma atividade por ciclo (item × quadro × DO):
--                                DO imutável, PO separada, tolerância fixada por
--                                ciclo, vencimento = DO + tolerância (N-16)
--   preventiva_previsao_historico registro imutável de cada alteração da PO
--                                (N-13 R5)
--   preventiva_ciclos_absorvidos ciclos absorvidos gravados como INTERVALOS
--                                (N-15; custo limitado, ver generation.js)
--   funções: preventiva_fuso, preventiva_data_operacional, preventiva_hoje
--   (N-20), preventiva_data_original (calendário, D-04 + 13.1),
--   preventiva_alterar_previsao (N-13 R1–R5, validação no banco) e os
--   triggers de unidade, autoria, imutabilidade e integridade.
--
-- GARANTIAS (Revisão 3, seção 8):
--   1. no máximo uma atividade aberta por item × quadro — índice único parcial
--      (vale também com gerações concorrentes: a segunda espera e é recusada);
--   2. no máximo uma atividade por ciclo — único (item_quadro_id, data_original):
--      a DO, nunca a PO, compõe a chave; gerar de novo não duplica;
--   7. integridade item × quadro × unidade — o quadro precisa ser da unidade do
--      plano; a unidade de todo registro filho vem do pai (não é informada);
--   8. isolamento SLZ/EFC — RLS por unidade; escrita só em unidade com
--      permite_escrita (EFC continua false) e ativa;
--   9. autoria vinda da sessão (auth.uid()) e imutável — também quem conclui;
--   15. vencimento só da DO e da tolerância fixada (coluna gerada).
--
-- COERÊNCIA DOS CICLOS NO BANCO (auditoria da E2, decisão D2 de 09/12/2026 —
-- só regras aprovadas; valem também para o SQL Editor e as funções da E3):
--   a. tolerância de atividade e de faixa absorvida = a do item (D-05; o item
--      não muda depois da 1ª atividade, N-22 fora do escopo);
--   b. tolerância fixada na menor data entre a geração (data de registro em
--      America/Fortaleza) e a DO (N-15, regra P); gerada_em é sempre now();
--   c. conclusão: data efetiva obrigatória e NÃO FUTURA em America/Fortaleza
--      (N-20; decisão D3 parcial), autor = sessão autenticada, instante = now();
--      a regra da execução anterior fica pendente (N-21) e nenhum limite de
--      retroatividade é aplicado;
--   d. ciclos em sequência: a próxima atividade é sempre o ciclo seguinte ao
--      último gerado ou absorvido (N-15: cada data posterior ao ciclo encerrado
--      é absorvida ou vira a próxima atividade; N-14 ii-b: o 1º é o ciclo 1);
--   e. faixa absorvida: atividade encerrada concluída e última do item × quadro,
--      começando no ciclo seguinte a ela, com a data do evento = data efetiva
--      (na conclusão, E é a data efetiva — N-15) e vencimento do último ciclo
--      da faixa ANTERIOR a E (limiar N-15);
--   f. próxima atividade depois de uma conclusão: vencimento ≥ E (senão o
--      ciclo deveria ter sido absorvido — limiar N-15).
--
-- MUDANÇA DE UNIDADE DO QUADRO (decisão D1, opção A, 09/12/2026): quadro com
-- associação preventiva não muda de unidade. Único objeto existente tocado:
-- um gatilho NOVO em electrical_panels (trg_preventiva_quadro_unidade), que só
-- age quando a unidade muda E o quadro tem associação. Funções e gatilhos
-- existentes (cascade_panel_unidade etc.) não são alterados. Consequência
-- aceita: depois da 1ª atividade a associação não pode ser excluída, então o
-- quadro fica preso à unidade até a retirada (N-09) existir.
--
-- O QUE NÃO FAZ (decisões pendentes — nada disso é ativado):
--   - não gera nem conclui atividades: não há função de geração nem de
--     conclusão (etapa E3; a validação da data efetiva no banco, req. 13,
--     entra com ela). A API não tem INSERT/UPDATE/DELETE em atividades,
--     histórico e absorvidos: só funções SECURITY DEFINER gravam;
--   - não cancela, não retira quadro, não suspende (N-02, N-09, D-08): a
--     situação da atividade só aceita 'aberta' e 'concluida';
--   - não ativa plano (situação só 'rascunho'); ativação exige nova migration;
--   - não calcula tolerância (D-05: base, arredondamento e valor pendentes) nem
--     aplica o limite superior (D-05.1); não altera tolerância depois da
--     primeira atividade (N-22); sem histórico de tolerância (A1 pendente);
--   - não limita a data-base em relação à inclusão (D-14.1, antes da E3);
--   - não aplica R6–R10 da N-13; não exige OM (D-10); N-21 fica para a E3;
--   - não cria vínculo com checklist nem evidências (N-11: forma técnica do
--     vínculo depende de aprovação própria; R-15 exige prova de conceito);
--   - não importa histórico da EFC (D-13 e D-16 continuam rejeitadas);
--   - NÃO ALTERA nenhuma tabela, policy, função ou trigger existente (a única
--     adição em objeto existente é o gatilho novo da decisão D1). Usa,
--     sem modificar: auth.uid(), public.current_role(), minhas_unidades(),
--     minhas_unidades_gravaveis(), is_global_admin(), audit_trigger() e
--     set_updated_at(). Referencia electrical_panels e unidades_operacionais
--     por FK (ON DELETE RESTRICT: um quadro com associação preventiva não pode
--     ser excluído — antes de existir qualquer associação, nada muda).
--
-- PERMISSÕES (validadas no banco):
--   leitura   aprovado com acesso à unidade (minhas_unidades);
--   cadastro  (planos, itens, associação) role 'admin' com escrita na unidade
--             (minhas_unidades_gravaveis): admin geral em qualquer unidade
--             gravável, admin local só nas suas; EFC bloqueada;
--   PO        preventiva_alterar_previsao: admin geral; admin local e editor
--             só com vínculo explícito à unidade (13.4, alternativa B);
--             inspetor e visualizador nunca; unidade gravável e ativa.
--
-- Idempotente (pode ser reaplicada). Testes:
--   supabase/tests/0039_preventiva_estrutura.test.sql (BEGIN/ROLLBACK)
--   supabase/tests/0039_preventiva_concorrencia.sh (duas sessões reais)
-- Conferências: supabase/tests/0039_preventiva.check.sql (antes e depois)
-- ROLLBACK: supabase/rollback/0039_preventiva_estrutura.rollback.sql
-- ============================================================================

begin;

-- --- 0. Pré-requisitos -----------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'herdar_unidade' and prosecdef
                   and pronamespace = 'public'::regnamespace) then
    raise exception 'Aplique a 0036 antes da 0039 (herdar_unidade SECURITY DEFINER ausente)';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                   and table_name = 'thermography_points' and column_name = 'prioridade') then
    raise exception 'Aplique a 0038 antes da 0039';
  end if;
  if (select permite_escrita from public.unidades_operacionais where codigo = 'EFC') is distinct from false then
    raise exception 'A EFC precisa estar com permite_escrita = false (estado esperado nesta etapa)';
  end if;
end $$;

-- --- 1. Datas de negócio (N-20) e calendário (D-04, 13.1) ------------------------
-- Único ponto com o identificador do fuso no banco.
create or replace function public.preventiva_fuso()
returns text language sql immutable set search_path = '' as $$
  select 'America/Fortaleza'::text
$$;

-- Data de calendário de um instante no fuso operacional (conversão de registros).
create or replace function public.preventiva_data_operacional(p_instante timestamptz)
returns date language sql stable set search_path = '' as $$
  select (p_instante at time zone public.preventiva_fuso())::date
$$;

-- "Hoje" do módulo.
create or replace function public.preventiva_hoje()
returns date language sql stable set search_path = '' as $$
  select public.preventiva_data_operacional(now())
$$;

-- Data efetiva aceita (N-20): não pode ser posterior a "hoje" em
-- America/Fortaleza, no instante informado (padrão: agora). Não depende do fuso
-- da sessão nem do navegador: a conversão usa sempre preventiva_fuso().
create or replace function public.preventiva_data_efetiva_aceita(p_data date, p_instante timestamptz default now())
returns boolean language sql stable set search_path = '' as $$
  select p_data is not null and p_data <= public.preventiva_data_operacional(p_instante)
$$;

-- P(n) = data-base + (n − 1) × periodicidade, sempre a partir da data-base. Para
-- meses e anos, o Postgres soma meses e usa o último dia do mês quando o dia não
-- existe — exatamente a convenção aprovada em 13.1 (31/01 → 28/02 → 31/03).
create or replace function public.preventiva_data_original(p_data_base date, p_quantidade integer,
                                                          p_unidade text, p_ciclo integer)
returns date language plpgsql immutable set search_path = '' as $$
begin
  if p_data_base is null or p_quantidade is null or p_quantidade < 1 or p_ciclo is null or p_ciclo < 1 then
    raise exception using errcode = '22023', message = 'preventiva_data_original: parâmetros inválidos';
  end if;
  return case p_unidade
    when 'dia'    then p_data_base + (p_ciclo - 1) * p_quantidade
    when 'semana' then p_data_base + (p_ciclo - 1) * p_quantidade * 7
    when 'mes'    then (p_data_base + make_interval(months => (p_ciclo - 1) * p_quantidade))::date
    when 'ano'    then (p_data_base + make_interval(months => (p_ciclo - 1) * p_quantidade * 12))::date
  end;
end;
$$;

-- --- 2. Tabelas --------------------------------------------------------------------
create table if not exists public.preventiva_planos (
  id uuid primary key default gen_random_uuid(),
  unidade_operacional_id uuid not null references public.unidades_operacionais(id) on delete restrict,
  nome text not null check (btrim(nome) <> ''),
  descricao text,
  situacao text not null default 'rascunho' check (situacao in ('rascunho')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.preventiva_itens (
  id uuid primary key default gen_random_uuid(),
  plano_id uuid not null references public.preventiva_planos(id) on delete restrict,
  unidade_operacional_id uuid not null references public.unidades_operacionais(id) on delete restrict,
  nome text not null check (btrim(nome) <> ''),
  descricao text,
  periodicidade_quantidade integer not null check (periodicidade_quantidade >= 1),
  periodicidade_unidade text not null check (periodicidade_unidade in ('dia', 'semana', 'mes', 'ano')),
  tolerancia_dias integer not null check (tolerancia_dias >= 0),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.preventiva_item_quadros (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.preventiva_itens(id) on delete restrict,
  panel_id uuid not null references public.electrical_panels(id) on delete restrict,
  unidade_operacional_id uuid not null references public.unidades_operacionais(id) on delete restrict,
  data_base date not null,
  incluido_por uuid,
  incluido_em timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint preventiva_item_quadros_item_quadro_key unique (item_id, panel_id)
);

create table if not exists public.preventiva_atividades (
  id uuid primary key default gen_random_uuid(),
  item_quadro_id uuid not null references public.preventiva_item_quadros(id) on delete restrict,
  unidade_operacional_id uuid not null references public.unidades_operacionais(id) on delete restrict,
  ciclo integer not null check (ciclo >= 1),
  data_original date not null,
  previsao_operacional date not null,
  tolerancia_dias integer not null check (tolerancia_dias >= 0),
  tolerancia_fixada_em date not null,
  vencimento date generated always as (data_original + tolerancia_dias) stored,
  situacao text not null default 'aberta' check (situacao in ('aberta', 'concluida')),
  data_efetiva date,
  concluida_por uuid,
  concluida_em timestamptz,
  gerada_por uuid,
  gerada_em timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint preventiva_atividades_ciclo_do_key unique (item_quadro_id, data_original),
  constraint preventiva_atividades_ciclo_n_key unique (item_quadro_id, ciclo),
  -- regra P: fixada na primeira data entre a geração e a DO.
  constraint preventiva_atividades_fixacao_check check (tolerancia_fixada_em <= data_original),
  constraint preventiva_atividades_conclusao_check check (
    (situacao = 'concluida') = (data_efetiva is not null and concluida_por is not null and concluida_em is not null)
    and (situacao = 'concluida' or (data_efetiva is null and concluida_por is null and concluida_em is null)))
);

-- Garantia 1: no máximo uma atividade aberta por item × quadro.
create unique index if not exists preventiva_atividades_uma_aberta
  on public.preventiva_atividades (item_quadro_id) where situacao = 'aberta';

create table if not exists public.preventiva_previsao_historico (
  id uuid primary key default gen_random_uuid(),
  atividade_id uuid not null references public.preventiva_atividades(id) on delete restrict,
  unidade_operacional_id uuid not null references public.unidades_operacionais(id) on delete restrict,
  previsao_anterior date not null,
  previsao_nova date not null,
  justificativa text not null check (btrim(justificativa) <> ''),
  autor_id uuid not null,
  registrado_em timestamptz not null default now()
);

create table if not exists public.preventiva_ciclos_absorvidos (
  id uuid primary key default gen_random_uuid(),
  item_quadro_id uuid not null references public.preventiva_item_quadros(id) on delete restrict,
  unidade_operacional_id uuid not null references public.unidades_operacionais(id) on delete restrict,
  atividade_encerrada_id uuid not null references public.preventiva_atividades(id) on delete restrict,
  ciclo_inicial integer not null check (ciclo_inicial >= 1),
  ciclo_final integer not null,
  data_original_inicial date not null,
  data_original_final date not null,
  tolerancia_dias integer not null check (tolerancia_dias >= 0),
  quantidade integer generated always as (ciclo_final - ciclo_inicial + 1) stored,
  data_evento date not null,
  registrado_por uuid,
  registrado_em timestamptz not null default now(),
  constraint preventiva_ciclos_absorvidos_faixa_check check (ciclo_final >= ciclo_inicial
    and data_original_final >= data_original_inicial),
  constraint preventiva_ciclos_absorvidos_inicio_key unique (item_quadro_id, ciclo_inicial)
);

create index if not exists idx_preventiva_planos_unidade on public.preventiva_planos (unidade_operacional_id);
create index if not exists idx_preventiva_itens_plano on public.preventiva_itens (plano_id);
create index if not exists idx_preventiva_itens_unidade on public.preventiva_itens (unidade_operacional_id);
create index if not exists idx_preventiva_item_quadros_panel on public.preventiva_item_quadros (panel_id);
create index if not exists idx_preventiva_item_quadros_unidade on public.preventiva_item_quadros (unidade_operacional_id, item_id);
create index if not exists idx_preventiva_atividades_lista
  on public.preventiva_atividades (unidade_operacional_id, situacao, vencimento, id);
create index if not exists idx_preventiva_previsao_historico_atividade
  on public.preventiva_previsao_historico (atividade_id, registrado_em);
create index if not exists idx_preventiva_ciclos_absorvidos_atividade on public.preventiva_ciclos_absorvidos (atividade_encerrada_id);
create index if not exists idx_preventiva_ciclos_absorvidos_unidade on public.preventiva_ciclos_absorvidos (unidade_operacional_id);

comment on table public.preventiva_planos is 'Plano preventivo de uma unidade operacional. Situação só ''rascunho'' até a ativação ser aprovada (Revisão 3, 12.8).';
comment on table public.preventiva_itens is 'Item de plano: periodicidade e tolerância em dias inteiros (D-05: forma aprovada; base, arredondamento e valor pendentes).';
comment on table public.preventiva_item_quadros is 'Associação explícita item × quadro com a data-base informada pelo Administrador (D-14 b). P(1) = data-base (N-14 ii-b).';
comment on table public.preventiva_atividades is 'Uma atividade por ciclo (item × quadro × DO). DO imutável; PO só muda por preventiva_alterar_previsao; vencimento = DO + tolerância fixada (N-16).';
comment on column public.preventiva_atividades.data_original is 'DO: identifica o ciclo. Nunca muda (Revisão 3, seção 1).';
comment on column public.preventiva_atividades.previsao_operacional is 'PO: começa igual à DO; só muda por preventiva_alterar_previsao (N-13 R1–R5); não altera vencimento nem classificação.';
comment on column public.preventiva_atividades.vencimento is 'Vencimento oficial = DO + tolerância fixada (N-16). Inclusivo: atraso a partir do dia seguinte (N-20).';
comment on column public.preventiva_atividades.tolerancia_fixada_em is 'Data de fixação da tolerância do ciclo: a primeira entre a geração e a DO (N-15, regra P).';
comment on column public.preventiva_atividades.data_efetiva is 'Data de calendário (America/Fortaleza) em que o serviço aconteceu; preenchida só pela conclusão explícita (N-03, etapa E3).';
comment on table public.preventiva_previsao_historico is 'Registro imutável de cada alteração da previsão operacional (N-13 R5). Ninguém edita nem exclui.';
comment on table public.preventiva_ciclos_absorvidos is 'Ciclos absorvidos (N-15) gravados como intervalos com tolerância única; cada ciclo é reconstruível pelo calendário. Contagem em indicadores depende de D-08/N-02/N-10.';

-- --- 3. Unidade herdada do vínculo (sem forja) -----------------------------------
-- SECURITY DEFINER: enxerga o pai mesmo que a RLS esconda (mesmo motivo da 0036).
create or replace function public.preventiva_herdar_unidade()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
  v_quadro uuid;
begin
  if tg_table_name = 'preventiva_planos' then
    return new; -- o plano é a raiz: unidade informada, validada pela policy
  elsif tg_table_name = 'preventiva_itens' then
    select p.unidade_operacional_id into v from public.preventiva_planos p where p.id = new.plano_id;
  elsif tg_table_name = 'preventiva_item_quadros' then
    select i.unidade_operacional_id into v from public.preventiva_itens i where i.id = new.item_id;
    select e.unidade_operacional_id into v_quadro from public.electrical_panels e where e.id = new.panel_id;
    if v is not null and v_quadro is not null and v_quadro <> v then
      raise exception using errcode = '42501',
        message = 'O quadro pertence a outra unidade operacional que a do plano';
    end if;
  elsif tg_table_name in ('preventiva_atividades', 'preventiva_ciclos_absorvidos') then
    select q.unidade_operacional_id into v from public.preventiva_item_quadros q where q.id = new.item_quadro_id;
  elsif tg_table_name = 'preventiva_previsao_historico' then
    select a.unidade_operacional_id into v from public.preventiva_atividades a where a.id = new.atividade_id;
  end if;
  if v is null then
    return new; -- pai inexistente: a FK recusa logo depois
  end if;
  if new.unidade_operacional_id is not null and new.unidade_operacional_id <> v then
    raise exception using errcode = '42501',
      message = format('A unidade de %s é a do seu vínculo; a unidade informada diverge', tg_table_name);
  end if;
  new.unidade_operacional_id := v;
  return new;
end;
$$;

-- --- 4. Autoria vinda da sessão ----------------------------------------------------
-- Com usuário autenticado, a autoria é sempre auth.uid() (o payload não decide).
-- Sem usuário (SQL Editor / service_role), mantém o informado.
create or replace function public.preventiva_autoria()
returns trigger language plpgsql set search_path = '' as $$
declare
  u uuid := auth.uid();
begin
  if u is not null then
    if tg_table_name in ('preventiva_planos', 'preventiva_itens') then new.created_by := u;
    elsif tg_table_name = 'preventiva_item_quadros' then new.incluido_por := u;
    elsif tg_table_name = 'preventiva_atividades' then new.gerada_por := u;
    elsif tg_table_name = 'preventiva_ciclos_absorvidos' then new.registrado_por := u;
    elsif tg_table_name = 'preventiva_previsao_historico' then new.autor_id := u;
    end if;
  end if;
  return new;
end;
$$;

-- --- 5. Integridade dos ciclos (calendário, sequência, regra P, limiar N-15) ----
-- SECURITY DEFINER: lê item, associação, atividades e faixas sem depender da RLS
-- de quem grava. Trava a associação (for update): gravações do mesmo
-- item × quadro (geração, absorção) ficam em fila.
create or replace function public.preventiva_validar_ciclo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c record;          -- associação + item (data-base, periodicidade, tolerância)
  a record;          -- atividade encerrada / última atividade
  v_fixacao date;
  v_esperado integer;
begin
  select q.data_base, i.periodicidade_quantidade as qtd, i.periodicidade_unidade as un, i.tolerancia_dias as tol
    into c
    from public.preventiva_item_quadros q join public.preventiva_itens i on i.id = q.item_id
   where q.id = new.item_quadro_id
     for update of q;
  if not found then
    return new; -- a FK recusa
  end if;

  -- (a) Tolerância do ciclo = a do item (preenchida se omitida).
  if new.tolerancia_dias is null then
    new.tolerancia_dias := c.tol;
  elsif new.tolerancia_dias <> c.tol then
    raise exception using errcode = '23514',
      message = format('Tolerância %s difere da tolerância do item (%s)', new.tolerancia_dias, c.tol);
  end if;

  if tg_table_name = 'preventiva_atividades' then
    if new.data_original <> public.preventiva_data_original(c.data_base, c.qtd, c.un, new.ciclo) then
      raise exception using errcode = '23514',
        message = format('DO %s não é a data original do ciclo %s deste item × quadro', new.data_original, new.ciclo);
    end if;
    if new.previsao_operacional is distinct from new.data_original then
      raise exception using errcode = '23514', message = 'A previsão operacional começa igual à data original';
    end if;
    if new.situacao <> 'aberta' then
      raise exception using errcode = '23514', message = 'Atividade nasce aberta; a conclusão é explícita (N-03)';
    end if;

    -- (b) Regra P: fixada na menor data entre a geração (registro, em Fortaleza) e a DO.
    new.gerada_em := now();
    v_fixacao := least(public.preventiva_data_operacional(new.gerada_em), new.data_original);
    if new.tolerancia_fixada_em is null then
      new.tolerancia_fixada_em := v_fixacao;
    elsif new.tolerancia_fixada_em <> v_fixacao then
      raise exception using errcode = '23514',
        message = format('Tolerância fixada em %s; pela regra P deveria ser %s', new.tolerancia_fixada_em, v_fixacao);
    end if;

    -- (d) Sequência: o próximo ciclo é o seguinte ao último gerado ou absorvido.
    select coalesce(greatest(
             (select max(x.ciclo) from public.preventiva_atividades x where x.item_quadro_id = new.item_quadro_id),
             (select max(x.ciclo_final) from public.preventiva_ciclos_absorvidos x where x.item_quadro_id = new.item_quadro_id)), 0) + 1
      into v_esperado;
    if new.ciclo <> v_esperado then
      raise exception using errcode = '23514',
        message = format('O próximo ciclo deste item × quadro é o %s (recebido: %s)', v_esperado, new.ciclo);
    end if;

    -- (f) Depois de uma conclusão, a próxima atividade precisa ter V ≥ E;
    -- se V < E, o ciclo deveria ter sido registrado como absorvido (N-15).
    select x.situacao, x.data_efetiva into a
      from public.preventiva_atividades x where x.item_quadro_id = new.item_quadro_id
     order by x.ciclo desc limit 1;
    if found and a.situacao = 'concluida' and new.data_original + new.tolerancia_dias < a.data_efetiva then
      raise exception using errcode = '23514',
        message = format('O ciclo %s venceu antes da conclusão anterior (%s): deveria estar absorvido', new.ciclo, a.data_efetiva);
    end if;
  else -- preventiva_ciclos_absorvidos
    if new.data_original_inicial <> public.preventiva_data_original(c.data_base, c.qtd, c.un, new.ciclo_inicial)
       or new.data_original_final <> public.preventiva_data_original(c.data_base, c.qtd, c.un, new.ciclo_final) then
      raise exception using errcode = '23514', message = 'Datas originais da faixa absorvida fora do calendário';
    end if;
    select x.item_quadro_id, x.ciclo, x.situacao, x.data_efetiva into a
      from public.preventiva_atividades x where x.id = new.atividade_encerrada_id;
    if found then
      if a.item_quadro_id <> new.item_quadro_id then
        raise exception using errcode = '23514', message = 'A faixa absorvida precisa ser do mesmo item × quadro da atividade encerrada';
      end if;
      -- (e) Encerrada concluída, última do item × quadro, faixa logo depois dela.
      if a.situacao <> 'concluida' then
        raise exception using errcode = '23514', message = 'Só a conclusão absorve ciclos: a atividade encerrada ainda está aberta';
      end if;
      if exists (select 1 from public.preventiva_atividades x
                  where x.item_quadro_id = new.item_quadro_id and x.ciclo > a.ciclo) then
        raise exception using errcode = '23514', message = 'A atividade encerrada não é a última deste item × quadro';
      end if;
      if new.ciclo_inicial <> a.ciclo + 1 then
        raise exception using errcode = '23514',
          message = format('A faixa absorvida começa no ciclo %s (seguinte ao encerrado)', a.ciclo + 1);
      end if;
      if new.data_evento is null then
        new.data_evento := a.data_efetiva;
      elsif new.data_evento <> a.data_efetiva then
        raise exception using errcode = '23514', message = 'Na conclusão, a data do evento é a data efetiva (N-15)';
      end if;
      -- Limiar N-15: absorvido só se o vencimento for ANTERIOR a E. Com
      -- tolerância única na faixa, basta conferir o último ciclo.
      if new.data_original_final + new.tolerancia_dias >= new.data_evento then
        raise exception using errcode = '23514',
          message = format('O ciclo %s vence em %s, não antes da data do evento %s: não é absorvido',
                           new.ciclo_final, new.data_original_final + new.tolerancia_dias, new.data_evento);
      end if;
    end if;
    if exists (select 1 from public.preventiva_ciclos_absorvidos x
                where x.item_quadro_id = new.item_quadro_id
                  and x.ciclo_inicial <= new.ciclo_final and new.ciclo_inicial <= x.ciclo_final) then
      raise exception using errcode = '23514', message = 'Faixa absorvida sobreposta a outra já registrada';
    end if;
    if exists (select 1 from public.preventiva_atividades x
                where x.item_quadro_id = new.item_quadro_id and x.ciclo between new.ciclo_inicial and new.ciclo_final) then
      raise exception using errcode = '23514', message = 'Faixa absorvida inclui ciclo que tem atividade';
    end if;
  end if;
  return new;
end;
$$;

-- --- 6. Imutabilidade --------------------------------------------------------------
create or replace function public.preventiva_proteger()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  tem_atividade boolean;
begin
  if tg_table_name in ('preventiva_previsao_historico', 'preventiva_ciclos_absorvidos') then
    raise exception using errcode = '42501', message = format('Registros de %s são imutáveis', tg_table_name);
  end if;

  if tg_table_name = 'preventiva_atividades' then
    if tg_op = 'DELETE' then
      raise exception using errcode = '42501',
        message = 'Atividade preventiva não é excluída (cancelamento e retirada pendentes: N-02, N-09)';
    end if;
    if new.item_quadro_id <> old.item_quadro_id or new.unidade_operacional_id <> old.unidade_operacional_id
       or new.ciclo <> old.ciclo or new.data_original <> old.data_original
       or new.tolerancia_dias <> old.tolerancia_dias or new.tolerancia_fixada_em <> old.tolerancia_fixada_em
       or new.gerada_por is distinct from old.gerada_por or new.gerada_em <> old.gerada_em then
      raise exception using errcode = '23514', message = 'Identidade, DO e tolerância fixada da atividade são imutáveis';
    end if;
    if new.previsao_operacional <> old.previsao_operacional
       and coalesce(current_setting('preventiva.operacao', true), '') <> 'alterar_previsao' then
      raise exception using errcode = '42501',
        message = 'A previsão operacional só muda por preventiva_alterar_previsao (com justificativa e histórico)';
    end if;
    if old.situacao = 'concluida' and (new.situacao <> old.situacao or new.data_efetiva is distinct from old.data_efetiva
       or new.concluida_por is distinct from old.concluida_por or new.concluida_em is distinct from old.concluida_em) then
      raise exception using errcode = '23514', message = 'Atividade concluída não é reaberta nem alterada';
    end if;
    if old.situacao = 'concluida' and new.previsao_operacional <> old.previsao_operacional then
      raise exception using errcode = '23514', message = 'Previsão operacional só muda em atividade aberta (N-13 R2)';
    end if;
    -- (c) Conclusão explícita (N-03): data efetiva não futura no fuso operacional
    -- (N-20; independe do fuso da sessão), autor = sessão, instante = agora.
    -- Regra da execução anterior: pendente (N-21). Sem limite de retroatividade.
    if old.situacao = 'aberta' and new.situacao = 'concluida' then
      if new.data_efetiva is null then
        raise exception using errcode = '23514', message = 'A conclusão exige a data efetiva';
      end if;
      if not public.preventiva_data_efetiva_aceita(new.data_efetiva) then
        raise exception using errcode = '23514',
          message = format('Data efetiva %s é futura em relação a hoje no fuso operacional (%s) — N-20',
                           new.data_efetiva, public.preventiva_hoje());
      end if;
      if auth.uid() is not null then
        new.concluida_por := auth.uid();
      end if;
      new.concluida_em := now();
    end if;
    return new;
  end if;

  if tg_table_name = 'preventiva_planos' then
    if tg_op = 'UPDATE' then
      if new.unidade_operacional_id <> old.unidade_operacional_id
         or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
        raise exception using errcode = '23514', message = 'Unidade e autoria do plano são imutáveis';
      end if;
    end if;
  elsif tg_table_name = 'preventiva_itens' then
    if tg_op = 'UPDATE' then
      if new.plano_id <> old.plano_id or new.unidade_operacional_id <> old.unidade_operacional_id
         or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
        raise exception using errcode = '23514', message = 'Plano, unidade e autoria do item são imutáveis';
      end if;
      if (new.periodicidade_quantidade, new.periodicidade_unidade, new.tolerancia_dias)
         is distinct from (old.periodicidade_quantidade, old.periodicidade_unidade, old.tolerancia_dias) then
        select exists (select 1 from public.preventiva_atividades a
                         join public.preventiva_item_quadros q on q.id = a.item_quadro_id
                        where q.item_id = old.id) into tem_atividade;
        if tem_atividade then
          raise exception using errcode = '23514',
            message = 'Periodicidade e tolerância não mudam depois da primeira atividade (alterações estruturais e N-22 fora do escopo)';
        end if;
      end if;
    end if;
  elsif tg_table_name = 'preventiva_item_quadros' then
    if tg_op = 'UPDATE' then
      if new.item_id <> old.item_id or new.panel_id <> old.panel_id
         or new.unidade_operacional_id <> old.unidade_operacional_id
         or new.incluido_por is distinct from old.incluido_por or new.incluido_em <> old.incluido_em then
        raise exception using errcode = '23514', message = 'Item, quadro, unidade e autoria da associação são imutáveis';
      end if;
      if new.data_base <> old.data_base then
        select exists (select 1 from public.preventiva_atividades a where a.item_quadro_id = old.id) into tem_atividade;
        if tem_atividade then
          raise exception using errcode = '23514', message = 'A data-base não muda depois da primeira atividade (D-14)';
        end if;
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- --- 6b. Quadro com associação preventiva não muda de unidade (D1, opção A) ---------
-- A associação pertence ao plano, e o plano é de uma unidade: levar a associação
-- junto quebraria o modelo, e deixá-la para trás deixaria atividade e quadro em
-- unidades diferentes. Só age quando a unidade muda e há associação; quadros
-- sem associação seguem exatamente o fluxo atual (check_panel_unidade_change,
-- cascade_panel_unidade e demais gatilhos não são alterados).
create or replace function public.preventiva_bloquear_mudanca_unidade_quadro()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.preventiva_item_quadros q where q.panel_id = new.id) then
    raise exception using errcode = '23514',
      message = 'Quadro associado a item de plano preventivo não muda de unidade operacional: '
                'exclua a associação antes (possível enquanto não houver atividade; depois, só pela retirada, N-09, pendente)';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_preventiva_quadro_unidade on public.electrical_panels;
create trigger trg_preventiva_quadro_unidade
  before update of unidade_operacional_id on public.electrical_panels
  for each row when (new.unidade_operacional_id is distinct from old.unidade_operacional_id)
  execute function public.preventiva_bloquear_mudanca_unidade_quadro();

revoke all on function public.preventiva_herdar_unidade(), public.preventiva_autoria(),
  public.preventiva_validar_ciclo(), public.preventiva_proteger(),
  public.preventiva_bloquear_mudanca_unidade_quadro() from public, anon, authenticated;

-- --- 7. Triggers -------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros',
    'preventiva_atividades', 'preventiva_previsao_historico', 'preventiva_ciclos_absorvidos']
  loop
    execute format('drop trigger if exists aa_preventiva_herdar_unidade on public.%I', t);
    execute format('drop trigger if exists ab_preventiva_autoria on public.%I', t);
    execute format('drop trigger if exists ac_preventiva_proteger on public.%I', t);
    execute format('create trigger aa_preventiva_herdar_unidade before insert on public.%I '
                   'for each row execute function public.preventiva_herdar_unidade()', t);
    execute format('create trigger ab_preventiva_autoria before insert on public.%I '
                   'for each row execute function public.preventiva_autoria()', t);
    execute format('create trigger ac_preventiva_proteger before update or delete on public.%I '
                   'for each row execute function public.preventiva_proteger()', t);
  end loop;

  foreach t in array array['preventiva_atividades', 'preventiva_ciclos_absorvidos']
  loop
    execute format('drop trigger if exists ad_preventiva_validar_ciclo on public.%I', t);
    execute format('create trigger ad_preventiva_validar_ciclo before insert on public.%I '
                   'for each row execute function public.preventiva_validar_ciclo()', t);
  end loop;

  foreach t in array array['preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros', 'preventiva_atividades']
  loop
    execute format('drop trigger if exists trg_%s_updated on public.%I', t, t);
    execute format('create trigger trg_%s_updated before update on public.%I '
                   'for each row execute function public.set_updated_at()', t, t);
  end loop;

  -- Auditoria (audit_trigger existente, sem alteração). O histórico da PO é o
  -- próprio registro de auditoria da alteração.
  foreach t in array array['preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros',
    'preventiva_atividades', 'preventiva_ciclos_absorvidos']
  loop
    execute format('drop trigger if exists trg_audit on public.%I', t);
    execute format('create trigger trg_audit after insert or update or delete on public.%I '
                   'for each row execute function public.audit_trigger()', t);
  end loop;
end $$;

-- --- 8. Privilégios e RLS ----------------------------------------------------------
-- Supabase concede tudo a anon/authenticated por padrão; aqui só o necessário.
revoke all on public.preventiva_planos, public.preventiva_itens, public.preventiva_item_quadros,
  public.preventiva_atividades, public.preventiva_previsao_historico, public.preventiva_ciclos_absorvidos
  from anon, authenticated;
grant select, insert, update, delete on public.preventiva_planos, public.preventiva_itens,
  public.preventiva_item_quadros to authenticated;
-- Atividades, histórico e absorvidos: só leitura pela API; gravação só por funções.
grant select on public.preventiva_atividades, public.preventiva_previsao_historico,
  public.preventiva_ciclos_absorvidos to authenticated;

do $$
declare
  t text;
  r text := 'unidade_operacional_id = any ((select public.minhas_unidades())::uuid[])';
  w text := '((select public.current_role()) = ''admin'' and '
            'unidade_operacional_id = any ((select public.minhas_unidades_gravaveis())::uuid[]))';
begin
  foreach t in array array['preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros',
    'preventiva_atividades', 'preventiva_previsao_historico', 'preventiva_ciclos_absorvidos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "preventiva: leitura" on public.%I', t);
    execute format('create policy "preventiva: leitura" on public.%I for select to authenticated using (%s)', t, r);
  end loop;

  foreach t in array array['preventiva_planos', 'preventiva_itens', 'preventiva_item_quadros']
  loop
    execute format('drop policy if exists "preventiva: inclusão" on public.%I', t);
    execute format('drop policy if exists "preventiva: alteração" on public.%I', t);
    execute format('drop policy if exists "preventiva: exclusão" on public.%I', t);
    execute format('create policy "preventiva: inclusão" on public.%I for insert to authenticated with check %s', t, w);
    execute format('create policy "preventiva: alteração" on public.%I for update to authenticated using %s with check %s', t, w, w);
    execute format('create policy "preventiva: exclusão" on public.%I for delete to authenticated using %s', t, w);
  end loop;
end $$;

-- --- 9. Alterar previsão operacional (N-13 R1–R5; 13.4 alternativa B) -------------
create or replace function public.preventiva_alterar_previsao(p_atividade_id uuid, p_nova_previsao date,
                                                             p_justificativa text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  p record;
  a record;
  un record;
  v_hist uuid;
begin
  if u is null then
    raise exception using errcode = '42501', message = 'Sessão autenticada obrigatória';
  end if;
  select pr.role, pr.approved, pr.acesso_todas_unidades into p from public.profiles pr where pr.id = u;
  if not found or not p.approved or p.role not in ('admin', 'editor') then
    raise exception using errcode = '42501', message = 'Perfil sem permissão para alterar a previsão operacional';
  end if;
  if p_nova_previsao is null then
    raise exception using errcode = '22023', message = 'Informe a nova previsão operacional';
  end if;
  if p_justificativa is null or btrim(p_justificativa) = '' then
    raise exception using errcode = '22023', message = 'A justificativa é obrigatória (N-13 R4)';
  end if;

  select x.id, x.unidade_operacional_id, x.situacao, x.previsao_operacional into a
    from public.preventiva_atividades x where x.id = p_atividade_id for update;
  -- Atividade de unidade que o usuário não lê: mesma resposta de inexistente.
  if not found or not (a.unidade_operacional_id = any (public.minhas_unidades())) then
    raise exception using errcode = 'P0002', message = 'Atividade preventiva não encontrada';
  end if;
  if a.situacao <> 'aberta' then
    raise exception using errcode = '23514', message = 'Só atividade aberta tem a previsão alterada (N-13 R2)';
  end if;
  select o.permite_escrita, o.ativo into un from public.unidades_operacionais o where o.id = a.unidade_operacional_id;
  if not (un.permite_escrita and un.ativo) then
    raise exception using errcode = '42501', message = 'Unidade operacional somente leitura';
  end if;
  if not (p.role = 'admin' and p.acesso_todas_unidades)
     and not exists (select 1 from public.profile_unidades pu
                      where pu.profile_id = u and pu.unidade_operacional_id = a.unidade_operacional_id) then
    -- Admin local e editor: só com vínculo explícito; acesso global sozinho não vale para o editor.
    raise exception using errcode = '42501', message = 'Sem vínculo com a unidade da atividade';
  end if;

  insert into public.preventiva_previsao_historico (atividade_id, previsao_anterior, previsao_nova, justificativa, autor_id)
  values (a.id, a.previsao_operacional, p_nova_previsao, btrim(p_justificativa), u)
  returning id into v_hist;

  perform set_config('preventiva.operacao', 'alterar_previsao', true);
  update public.preventiva_atividades set previsao_operacional = p_nova_previsao where id = a.id;
  perform set_config('preventiva.operacao', '', true);
  return v_hist;
end;
$$;

revoke all on function public.preventiva_alterar_previsao(uuid, date, text) from public, anon;
grant execute on function public.preventiva_alterar_previsao(uuid, date, text) to authenticated;
revoke all on function public.preventiva_fuso(), public.preventiva_data_operacional(timestamptz),
  public.preventiva_hoje(), public.preventiva_data_original(date, integer, text, integer),
  public.preventiva_data_efetiva_aceita(date, timestamptz) from public, anon;
grant execute on function public.preventiva_fuso(), public.preventiva_data_operacional(timestamptz),
  public.preventiva_hoje(), public.preventiva_data_original(date, integer, text, integer),
  public.preventiva_data_efetiva_aceita(date, timestamptz) to authenticated;

commit;
