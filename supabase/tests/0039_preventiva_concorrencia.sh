#!/usr/bin/env bash
# =============================================================================
# Concorrência REAL da 0039 (duas sessões do Postgres ao mesmo tempo)
# =============================================================================
# Só em Postgres LOCAL e DESCARTÁVEL: cria uma cópia do banco local
# (template), roda os cenários e apaga a cópia. Nunca no Supabase.
#
# Cenários (Revisão 3, seção 8, requisitos 1, 2 e 6):
#   1. duas gerações simultâneas de atividade aberta no mesmo item × quadro
#      (ciclos diferentes): a segunda ESPERA a primeira e é recusada (23505);
#   2. a mesma geração repetida em paralelo (mesmo ciclo): a segunda espera e
#      é recusada — pela regra de sequência (23514), antes do índice único
#      (23505), que continua como última barreira — geração idempotente;
#   3. duas alterações de previsão simultâneas na mesma atividade: ficam em
#      fila; o histórico encadeia (anterior da segunda = nova da primeira);
#   4. dois registros simultâneos de ciclos absorvidos sobrepostos (como duas
#      conclusões iguais): o segundo espera e é recusado — nada é contado duas
#      vezes.
# Uso: PGBIN=... PGHOST=127.0.0.1 PGPORT=... bash supabase/tests/0039_preventiva_concorrencia.sh
# =============================================================================
set -euo pipefail

PGBIN="${PGBIN:-/Library/PostgreSQL/18/bin}"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-55432}" PGUSER="${PGUSER:-postgres}"
ORIGEM="${PGDATABASE_LOCAL:-efc_local}"
DB="${ORIGEM}_conc39"
case "$PGHOST" in
  127.0.0.1|localhost|::1) ;;
  *) echo "Recusado: PGHOST=$PGHOST não é local." >&2; exit 2 ;;
esac

q() { "$PGBIN/psql" -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
"$PGBIN/psql" -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB template $ORIGEM;"
trap '"$PGBIN/psql" -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true' EXIT

# Fixtures confirmadas (as sessões precisam enxergá-las): dois quadros reais de
# São Luís do banco sintético, um item mensal, duas associações, um editor.
q <<'SQL'
insert into auth.users (id, email) values ('39c00000-0000-4000-a000-000000000001', 't39c-editor@example.invalid');
insert into public.profiles (id, email) values ('39c00000-0000-4000-a000-000000000001', 't39c-editor@example.invalid') on conflict (id) do nothing;
update public.profiles set approved = true, role = 'editor' where id = '39c00000-0000-4000-a000-000000000001';
insert into public.profile_unidades (profile_id, unidade_operacional_id)
  select '39c00000-0000-4000-a000-000000000001', id from public.unidades_operacionais where codigo = 'SLZ';
insert into public.preventiva_planos (id, unidade_operacional_id, nome)
  select '39c50000-0000-4000-a000-000000000001', id, 'T39C plano' from public.unidades_operacionais where codigo = 'SLZ';
insert into public.preventiva_itens (id, plano_id, nome, periodicidade_quantidade, periodicidade_unidade, tolerancia_dias)
  values ('39c51000-0000-4000-a000-000000000001', '39c50000-0000-4000-a000-000000000001', 'T39C item', 1, 'mes', 5);
insert into public.preventiva_item_quadros (id, item_id, panel_id, data_base)
  select ('39c5200' || n || '-0000-4000-a000-000000000001')::uuid, '39c51000-0000-4000-a000-000000000001', p.id, '2026-01-10'
    from (select id, row_number() over (order by id) n from public.electrical_panels p
           where p.unidade_operacional_id = (select id from public.unidades_operacionais where codigo = 'SLZ') limit 3) p;
SQL
IQ1=39c52001-0000-4000-a000-000000000001
IQ2=39c52002-0000-4000-a000-000000000001
IQ3=39c52003-0000-4000-a000-000000000001
ATIV="insert into public.preventiva_atividades (item_quadro_id, ciclo, data_original, previsao_operacional)"

# Sessão B: tenta e informa o resultado (SQLSTATE) e quanto tempo esperou.
sessao_b() {
  q -tA <<SQL
do \$\$
declare t0 timestamptz := clock_timestamp();
begin
  $1;
  raise notice 'RESULTADO aceito espera=%', round(extract(epoch from clock_timestamp() - t0)::numeric, 1);
exception when others then
  raise notice 'RESULTADO % espera=%', sqlstate, round(extract(epoch from clock_timestamp() - t0)::numeric, 1);
end \$\$;
SQL
}
confere() { # $1 = saída da sessão B, $2 = SQLSTATE esperado, $3 = rótulo
  local res; res=$(echo "$1" | grep -oE 'RESULTADO [^ ]+ espera=[0-9.]+' || true)
  local codigo espera; codigo=$(echo "$res" | awk '{print $2}'); espera=$(echo "$res" | sed 's/.*espera=//')
  if [ "$codigo" = "$2" ] && awk "BEGIN{exit !($espera >= 1.0)}"; then
    echo "  ok   $3 (sessão B esperou ${espera}s e terminou com $codigo)"
  else
    echo "  FALHA $3: obtido '$res' (esperado $2 depois de esperar a sessão A)"; exit 1
  fi
}

echo "  cenário 1: duas atividades abertas no mesmo item × quadro"
q -c "begin; $ATIV values ('$IQ1', 1, '2026-01-10', '2026-01-10'); select pg_sleep(2); commit;" > /dev/null &
A=$!; sleep 0.5
OUT=$(sessao_b "$ATIV values ('$IQ1', 2, '2026-02-10', '2026-02-10')" 2>&1); wait $A
confere "$OUT" 23505 "segunda atividade aberta recusada"
[ "$(q -tAc "select count(*) from public.preventiva_atividades where item_quadro_id = '$IQ1' and situacao = 'aberta'")" = "1" ] \
  || { echo "  FALHA cenário 1: mais de uma atividade aberta"; exit 1; }

echo "  cenário 2: o mesmo ciclo gerado em paralelo"
q -c "begin; $ATIV values ('$IQ2', 1, '2026-01-10', '2026-01-10'); select pg_sleep(2); commit;" > /dev/null &
A=$!; sleep 0.5
OUT=$(sessao_b "$ATIV values ('$IQ2', 1, '2026-01-10', '2026-01-10')" 2>&1); wait $A
confere "$OUT" 23514 "geração repetida recusada (idempotente; regra de sequência)"
[ "$(q -tAc "select count(*) from public.preventiva_atividades where item_quadro_id = '$IQ2'")" = "1" ] \
  || { echo "  FALHA cenário 2: ciclo duplicado"; exit 1; }

echo "  cenário 3: duas alterações de previsão ao mesmo tempo"
ID=$(q -tAc "select id from public.preventiva_atividades where item_quadro_id = '$IQ1'")
CLAIMS="select set_config('request.jwt.claims', '{\"sub\":\"39c00000-0000-4000-a000-000000000001\",\"role\":\"authenticated\"}', false); set role authenticated;"
q -c "$CLAIMS begin; select public.preventiva_alterar_previsao('$ID', '2026-01-20', 'sessão A'); select pg_sleep(2); commit;" > /dev/null &
A=$!; sleep 0.5
OUT=$(q -tA -c "$CLAIMS" -c "do \$\$ declare t0 timestamptz := clock_timestamp(); begin perform public.preventiva_alterar_previsao('$ID', '2026-01-25', 'sessão B'); raise notice 'RESULTADO aceito espera=%', round(extract(epoch from clock_timestamp() - t0)::numeric, 1); end \$\$;" 2>&1); wait $A
confere "$OUT" aceito "alterações em fila (a segunda esperou a primeira)"
[ "$(q -tAc "select string_agg(previsao_anterior || '>' || previsao_nova, ' ' order by registrado_em) from public.preventiva_previsao_historico where atividade_id = '$ID'")" = "2026-01-10>2026-01-20 2026-01-20>2026-01-25" ] \
  || { echo "  FALHA cenário 3: histórico não encadeou"; exit 1; }
echo "  ok   histórico encadeado: 2026-01-10 > 2026-01-20 > 2026-01-25"

echo "  cenário 4: ciclos absorvidos registrados duas vezes ao mesmo tempo"
q -c "$ATIV values ('$IQ3', 1, '2026-01-10', '2026-01-10');
      update public.preventiva_atividades set situacao = 'concluida', data_efetiva = '2026-04-20', concluida_por = '39c00000-0000-4000-a000-000000000001', concluida_em = now() where item_quadro_id = '$IQ3';" > /dev/null
ENC=$(q -tAc "select id from public.preventiva_atividades where item_quadro_id = '$IQ3'")
ABS="insert into public.preventiva_ciclos_absorvidos (item_quadro_id, atividade_encerrada_id, ciclo_inicial, ciclo_final, data_original_inicial, data_original_final, tolerancia_dias, data_evento)"
q -c "begin; $ABS values ('$IQ3', '$ENC', 2, 3, '2026-02-10', '2026-03-10', 5, '2026-04-20'); select pg_sleep(2); commit;" > /dev/null &
A=$!; sleep 0.5
OUT=$(sessao_b "$ABS values ('$IQ3', '$ENC', 3, 3, '2026-03-10', '2026-03-10', 5, '2026-04-20')" 2>&1); wait $A
confere "$OUT" 23514 "faixa sobreposta recusada (nenhum ciclo contado duas vezes)"
OUT=$(sessao_b "$ABS values ('$IQ3', '$ENC', 2, 3, '2026-02-10', '2026-03-10', 5, '2026-04-20')" 2>&1)
echo "$OUT" | grep -q 'RESULTADO 23514' || { echo "  FALHA cenário 4: repetição idêntica aceita ($OUT)"; exit 1; }
echo "  ok   repetição idêntica da mesma faixa recusada (23514: sobreposição, antes do índice único)"
echo "  OK concorrência 0039"
