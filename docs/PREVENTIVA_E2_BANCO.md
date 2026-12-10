# Manutenção Preventiva — Etapa E2: estrutura de banco

**Situação: rascunho para revisão. A migration NÃO foi aplicada no Supabase.**
Branch `feat/preventiva-e2-banco`, a partir da `main` em `df6f4b7`.

Base da especificação: Revisão 3 (seções 1, 3, 8, 12 e 13) e o domínio puro da E1 (`src/domain/preventive/`).
Só regras **aprovadas** viraram restrição de banco; nada que dependa de decisão pendente foi ativado.

## 1. Pré-requisito resolvido: custo da absorção (E1)

**Problema.** `closeCycleAndAdvance` (`src/domain/preventive/generation.js`) percorria e montava cada ciclo absorvido.
Com data-base antiga e periodicidade diária, eram até 3,65 milhões de ciclos (cerca de 44 s e 870 MB).

**Solução.** A próxima atividade passa a ser calculada direto, faixa por faixa de tolerância:
- dentro de uma faixa de datas originais, a tolerância é constante (regra P) e o vencimento cresce com a DO;
- o primeiro ciclo com vencimento ≥ data do evento é o primeiro com DO ≥ data do evento − tolerância;
- `calendar.firstCycleOnOrAfter` encontra esse ciclo em tempo constante.

O custo depende só do número de alterações de tolerância. Os absorvidos voltam como intervalo:
- quantidade;
- faixas com tolerância única, que é o formato gravado no banco;
- cada ciclo montado sob demanda, idêntico ao da E1.

**Regras preservadas.** A N-15 não mudou:
- absorve só com vencimento anterior à data do evento;
- o vencimento é inclusivo;
- a conclusão cumpre só o próprio ciclo;
- o calendário é fixo.

**Evidências** (`src/domain/preventive/absorption.test.mjs`):
- **Equivalência:** a implementação da E1, copiada como referência, foi comparada com a nova em 4.000 cenários aleatórios reproduzíveis: 0 divergências em mais de 50 mil ciclos absorvidos.
- **Limites:** vencimento inclusivo, tolerância que cai muito e as datas extremas 0000 e 9999.
- **Detecção de erro:** um erro de um dia introduzido de propósito foi detectado por 9 testes.

| Cenário (diária) | Absorvidos | E1 | E2 |
|---|---:|---:|---:|
| 20 anos | 7.304 | 96 ms / 2 MB | ~1 ms / 0,1 MB |
| desde 1900 | 46.360 | 529 ms / 11 MB | ~1 ms / 0,1 MB |
| desde 0000 | 740.321 | 8,7 s / 176 MB | ~1 ms / 0,1 MB |
| desde 1900, 50 alterações de tolerância | 46.358 | 2,5 s | ~5 ms |
| 0000 → 9999 | 3.652.423 | 44,6 s / 870 MB | ~1 ms / 0,1 MB |

## 2. Modelo de dados (migration `0039_preventiva_estrutura.sql`)

```
unidades_operacionais ──< preventiva_planos ──< preventiva_itens ──< preventiva_item_quadros >── electrical_panels
                                                                          │
                                       preventiva_ciclos_absorvidos >─────┤
                                                                          └──< preventiva_atividades ──< preventiva_previsao_historico
```

| Tabela | Papel | Colunas principais |
|---|---|---|
| `preventiva_planos` | Plano de uma unidade | `unidade_operacional_id` (informada; validada pela RLS); `situacao` só `'rascunho'` (ativação bloqueada, 12.8) |
| `preventiva_itens` | Item do plano | `periodicidade_quantidade` ≥ 1; `periodicidade_unidade` ∈ dia/semana/mes/ano; `tolerancia_dias` ≥ 0 (D-05: só a forma) |
| `preventiva_item_quadros` | Associação explícita item × quadro | `data_base` (D-14 b); único (item, quadro); quadro da mesma unidade do plano |
| `preventiva_atividades` | Uma por ciclo | `ciclo`, `data_original` (DO), `previsao_operacional` (PO), `tolerancia_dias` e `tolerancia_fixada_em` (regra P), `vencimento` = DO + tolerância (coluna gerada, N-16), `situacao` ∈ aberta/concluida, `data_efetiva`, `concluida_por`, `concluida_em`, `gerada_por`, `gerada_em` |
| `preventiva_previsao_historico` | Histórico imutável da PO (N-13 R5) | anterior, nova, justificativa, autor, `registrado_em` |
| `preventiva_ciclos_absorvidos` | Absorvidos como intervalos (N-15) | `ciclo_inicial`..`ciclo_final`, datas originais das pontas, `tolerancia_dias`, `quantidade` (gerada), `data_evento`, `atividade_encerrada_id` |

### Funções

| Função | Tipo | Uso |
|---|---|---|
| `preventiva_fuso()` | `immutable` | Único ponto com `America/Fortaleza` no banco (N-20, req. 12). |
| `preventiva_data_operacional(timestamptz)` e `preventiva_hoje()` | — | Data de calendário no fuso operacional. |
| `preventiva_data_original(data_base, qtd, unidade, n)` | — | Calendário do banco; idêntico ao da E1 em 6.000 casos aleatórios, com fim de mês e ano bissexto. |
| `preventiva_data_efetiva_aceita(data, instante = agora)` | — | Data efetiva não posterior a "hoje" no fuso operacional, no instante dado (N-20). Não depende do fuso da sessão. |
| `preventiva_alterar_previsao(atividade, nova, justificativa)` | `SECURITY DEFINER` | Única forma de mudar a PO (N-13 R1–R5). |
| `preventiva_herdar_unidade`, `preventiva_autoria`, `preventiva_validar_ciclo`, `preventiva_proteger` | triggers; EXECUTE revogado da API | Unidade herdada do vínculo; autoria da sessão; calendário, sequência, regra P e limiar N-15; conclusão; imutabilidade. |
| `preventiva_bloquear_mudanca_unidade_quadro` | trigger em `electrical_panels`; EXECUTE revogado | Quadro com associação preventiva não muda de unidade (D1, opção A). |

### Índices e restrições
- **Identidade do ciclo:** único `(item_quadro_id, data_original)`, além de único `(item_quadro_id, ciclo)`.
- **Uma atividade aberta:** índice único **parcial** `(item_quadro_id) where situacao = 'aberta'`.
- **Faixas absorvidas:** único `(item_quadro_id, ciclo_inicial)`; trigger contra sobreposição e contra ciclo que já tem atividade.
- **Regra P:** `tolerancia_fixada_em <= data_original`, além de o gatilho exigir a igualdade exata com a regra (ver 2b).
- **Conclusão consistente:** concluída ⇔ data efetiva, autor e instante preenchidos.
- **Listas:** `(unidade, situacao, vencimento, id)`, além dos índices dos vínculos.

### Triggers existentes reaproveitados (sem alteração)
- `audit_trigger` em planos, itens, associações, atividades e absorvidos (o `audit_log` grava quem e quando).
- `set_updated_at` nas tabelas com `updated_at`.

## 2b. Correções da auditoria (09/12/2026; decisões D1, D2 e D3 parcial)

Essas regras valem também para o SQL Editor e para as futuras funções da E3, não só para a API.

| Regra | Origem aprovada | Comportamento no banco | Testes |
|---|---|---|---|
| (a) Tolerância da atividade e da faixa = a do item | D-05; N-22 fora do escopo (o item não muda depois da 1ª atividade; ver a ressalva N-22 na seção 4b) | Preenchida se omitida; diferente → 23514 | 7.1, 7.12, 7.3 |
| (b) Fixação pela regra P | N-15 | `tolerancia_fixada_em` = menor data entre a geração (registro em Fortaleza) e a DO; `gerada_em` sempre `now()` | 7.2, 7.3, 7.4, 2.4 |
| (c) Conclusão | N-03, N-20; req. 9 | Data efetiva obrigatória e **não futura** em Fortaleza; autor = sessão; instante = `now()` | 7.5, 7.6, 7.7, 7.17, 7.18 |
| (d) Sequência de ciclos | N-15 (cada data posterior é absorvida ou vira a próxima); N-14 ii-b (o 1º é o ciclo 1) | Próximo ciclo = último gerado ou absorvido + 1; para trás ou pulando → 23514 | 7.8, 7.9, 2.6, 2.27 |
| (e) Faixa absorvida | N-15 (E = data efetiva na conclusão; limiar) | Atividade encerrada concluída e última do item × quadro; faixa começa no ciclo seguinte; data do evento = data efetiva; último ciclo vence **antes** de E | 7.11, 7.13–7.16, 2.24, 2.26 |
| (f) Próxima atividade depois de conclusão | N-15 (limiar) | Vencimento ≥ E; senão o ciclo deveria estar absorvido → 23514 | 7.10 |
| D1: mudança de unidade do quadro | Decisão D1, opção A | Gatilho novo `trg_preventiva_quadro_unidade` em `electrical_panels`: recusa (23514) quando a unidade muda e o quadro tem associação; quadros sem associação seguem o fluxo atual | 8.1–8.4; compatibilidade 0029/0036 |

**O que ficou de fora, de propósito:**
- data efetiva anterior ou igual à da execução anterior (N-21, pendente);
- data efetiva antes do início permitido do ciclo: é regra aprovada, mas a autorização desta rodada limitou a D3 a "não futura";
- qualquer limite de retroatividade ou prazo máximo de registro.

**Consequência aceita da D1:** depois da primeira atividade, a associação não pode ser excluída. O quadro fica preso à unidade até a retirada (N-09) existir. Antes disso, basta excluir a associação, que é só cadastro.

## 3. Requisitos da seção 8 da Revisão 3

| # | Requisito | Como a 0039 garante | Teste |
|---|---|---|---|
| 1 | Uma aberta por item × quadro | Índice único parcial; inclusive em concorrência: a 2ª sessão espera e recebe 23505 | 2.7; concorrência 1 |
| 2 | Uma por ciclo, chave pela DO | Único (item_quadro, DO); a PO não entra. Gerar de novo é recusado já pela regra de sequência (23514); o único continua como última barreira | 0.8, 2.6; concorrência 2 |
| 3–5 | Vínculo 1:1 com checklist | **Não incluído**: a forma técnica do vínculo depende de aprovação própria (N-11, 12.6) | — |
| 6 | Conclusão idempotente | Faixa absorvida única, contígua, sem sobreposição e serializada por item × quadro; conclusão só uma vez (não reabre). A função de conclusão é da E3 | 2.22, 2.26, 7.13–7.16; concorrência 4 |
| 7 | Integridade atividade/quadro/unidade | Unidade herdada do pai; quadro de outra unidade → 42501 | 2.12, 2.13, 4.2, 4.7 |
| 8 | Isolamento SLZ/EFC | RLS por unidade; escrita só em unidade com `permite_escrita` e ativa | 3.1, 4.1, 4.8–4.10, 6 |
| 9 | Autoria da sessão, imutável | `auth.uid()` sobrescreve o payload, inclusive o autor da conclusão; triggers impedem alterar depois | 4.6, 7.7 |
| 10–11 | Autoria de evidências; correção do executor | **Não incluídos**: dependem da prova de conceito R-15 e do fluxo de conclusão (E3) | — |
| 12 | Fuso único | `preventiva_fuso()`; teste exige uma única ocorrência do identificador | 0.7, 1.2 |
| 13 | Data efetiva validada no banco | **Parcial (D3):** não futura em Fortaleza, independente do fuso da sessão. Execução anterior (N-21) e início permitido: pendentes | 7.5, 7.17, 7.18 |
| 14 | Checklist iniciado pela atividade | Fora da E2 | — |
| 15 | Vencimento independente da PO | Coluna gerada DO + tolerância; a função da PO não toca nela | 2.1, 5.7 |

## 4. Permissões (validadas no banco)

| Perfil | Ler | Cadastrar plano/item/associação | Alterar PO |
|---|---|---|---|
| Administrador geral | todas as unidades | unidades com escrita (não a EFC) | idem |
| Administrador local | suas unidades | só as suas, com escrita | só com vínculo explícito |
| Editor | suas unidades | não | só com vínculo explícito (acesso global sozinho não vale, 13.4 B) |
| Inspetor / Visualizador | suas unidades | não | não |
| Conta pendente / anon | nada | não | não |

**Atividades, histórico e absorvidos não têm INSERT/UPDATE/DELETE pela API:** só funções do banco gravam. A **EFC** fica bloqueada para todos enquanto `permite_escrita = false`. O teste 6 mostra que, com a liberação, as regras passam a valer sem nova migration.

A leitura por inspetor e visualizador foi aprovada como decisão D4 (seção 4b).

## 4b. Decisões aprovadas em 09/12/2026 (D4 a D7)

| Decisão | Comportamento aprovado | Onde está garantido | Testes |
|---|---|---|---|
| **D4** | Inspetor e Visualizador **leem todos os dados preventivos da própria unidade** (planos, itens, associações, atividades, histórico da PO e faixas absorvidas), **sem escrita** e sem acesso a outra unidade. A tela deve tratar como recusa as operações bloqueadas pela RLS, inclusive alterações e exclusões que retornem zero linhas. | Política "preventiva: leitura" (`minhas_unidades()`) nas 6 tabelas; escrita só com `current_role() = 'admin'`; atividades, histórico e faixas sem gravação pela API | 3.1, 4.11, 4.12, 5.12, 6b.1–6b.4, 9.1 |
| **D5** | **Somente administrador com escrita na unidade** pode excluir associação, item ou plano, **respeitando as dependências** (associação → item → plano), e **somente antes da existência de atividades**. Depois da primeira atividade, os registros ficam preservados. Não autoriza cancelamento nem retirada (N-02, N-09). | Política "preventiva: exclusão"; chaves estrangeiras `on delete restrict` em cadeia; atividade nunca é excluída (`preventiva_proteger`) | 2.11, 2.20, 9.1–9.13 |
| **D6** | **Quadro com associação preventiva não pode ser excluído**; quadros sem associação mantêm o comportamento atual. Na E3, a tela deve mostrar mensagem clara quando a exclusão for impedida. | Chave estrangeira `preventiva_item_quadros.panel_id → electrical_panels on delete restrict` (23503) | 2.21; testes de exclusão da 0036 (quadros sem associação) |
| **D7** | A migration **aborta por inteiro** se a EFC estiver com `permite_escrita` diferente de `false` **ou se o registro da unidade EFC não existir**. Sem aviso alternativo. | Pré-requisito no início da 0039: `(select permite_escrita … where codigo = 'EFC') is distinct from false` → exceção; como a migration é uma transação, nada é criado | `run.sh`: aborto com EFC liberada e com registro ausente, sem nenhum objeto `preventiva_*` depois |

### Ressalva N-22 (tolerância do item)
Nesta versão, a tolerância **do item** fica bloqueada depois da primeira atividade, conforme o escopo aprovado (12.5 e 12.7). A tolerância **fixada de cada ciclo** é preservada (N-15).

Uma futura autorização para alterar a tolerância depois da ativação exigirá:
- **migration própria**;
- **histórico de vigência** da tolerância, valendo a partir do dia seguinte ao registro em America/Fortaleza (N-15);
- **revisão das regras de absorção:** a tolerância de cada ciclo passa a ser a vigente na data de fixação, e um encerramento pode gerar várias faixas absorvidas, uma por trecho de tolerância.

Nada disso foi antecipado. A N-22 e a A1 continuam pendentes.

## 5. Decisões de desenho (alternativas e justificativa)

| Garantia | Alternativas avaliadas | Escolha e motivo |
|---|---|---|
| Uma atividade aberta | trigger com trava; trava por advisory lock; índice único parcial | **Índice único parcial**: garantido pelo próprio Postgres, sem janela de corrida; testado com duas sessões reais |
| Ciclos absorvidos | uma linha por ciclo; intervalos | **Intervalos com tolerância única**: espaço e tempo limitados pelas alterações de tolerância, não pelo número de ciclos; cada ciclo é reconstruível pelo calendário |
| Mudança da PO | UPDATE direto com trigger; função `SECURITY DEFINER` | **Função**: valida perfil, vínculo, unidade e justificativa, grava o histórico na mesma transação e trava a linha (`for update`), deixando alterações simultâneas em fila |
| Vencimento | calcular na leitura; coluna comum; coluna gerada | **Coluna gerada**: não há como divergir de DO + tolerância |
| Quadro excluído | `cascade`; `set null`; `restrict` | **Restrict**: nada some em silêncio. A retirada (N-09) é pendente |
| Escrita da API | RLS com policies de escrita; sem privilégio | **Sem privilégio** nas tabelas operacionais, além da RLS: duas barreiras |
| Quadro com associação muda de unidade | A: impedir; B: transferir a associação | **A (decisão D1)**: preserva a integridade (a associação pertence ao plano). Não altera funções existentes; um gatilho novo em `electrical_panels` |
| Coerência dos ciclos | só nas funções da E3; gatilho no banco | **Gatilho no banco (decisão D2)**: um erro de aplicação não grava ciclos incoerentes |

## 6. Procedimento manual no Supabase SQL Editor (quando autorizado)

1. **Janela sem uso.** Sem gravações durante a aplicação, para que a conferência de dados possa ser comparada.
2. **Conferência ANTES:**
   - rodar `supabase/tests/0039_preventiva.check.sql` e guardar a saída;
   - esperado: os 4 requisitos ok (0036, 0038, EFC `false`, SLZ `true/true`) e a seção NOVO zerada;
   - se a EFC não estiver com `permite_escrita = false`, ou se o registro dela não existir, **não aplicar**: a 0039 aborta por inteiro (D7).
3. **Texto da migration.** Conferir o SHA-256 do arquivo do commit:
   `3b047db48aa16ce8a9bac64cc200b2769e44cb2316a9c47590210a5a0f1108ba  supabase/migrations/0039_preventiva_estrutura.sql`.
4. **Aplicar.** Colar o arquivo inteiro e clicar em Run. A migration é uma transação (`begin`/`commit`): se algo falhar, nada fica. A primeira verificação dela é o pré-requisito da EFC (D7); se ele falhar, aparece "A EFC precisa estar com permite_escrita = false" e nenhum objeto é criado.
5. **Conferência DEPOIS:**
   - rodar o `.check.sql` de novo;
   - **EXISTENTE** idêntica à de antes: políticas, funções e EXECUTE, gatilhos (exceto o da D1), colunas, restrições, índices e privilégios;
   - **DADOS** idêntica, se ninguém gravou no intervalo;
   - **NOVO** com 6 tabelas e RLS em todas, 15 policies, as funções listadas, "API grava direto" = `false`, "anon" = `false`, 0 linhas, e "gatilhos da 0039 em tabelas existentes" = `electrical_panels:trg_preventiva_quadro_unidade`.
6. **Testes, de preferência no banco local:** `bash scripts/db-local/run.sh`. O `0039_preventiva_estrutura.test.sql` também roda no SQL Editor: usa só dados sintéticos, em `BEGIN/ROLLBACK`.
7. **Rollback, se necessário:**
   - rodar `supabase/rollback/0039_preventiva_estrutura.rollback.sql`;
   - ele recusa rodar se houver dados preventivos, a menos que se confirme antes com `select set_config('preventiva.rollback_confirmado', 'sim', false);`. No SQL Editor, cole a confirmação e o script **juntos, na mesma execução**;
   - remove só os objetos da 0039, inclusive o gatilho da D1 em `electrical_panels`; o `audit_log` é preservado.

## 7. Testes e como rodar

| Teste | Comando | O que cobre |
|---|---|---|
| Domínio E1 + absorção | `node --test src/domain/preventive/` | 98 testes, incluindo equivalência e custo |
| Paginação | `node scripts/unit-scope-tests/run.mjs` | `preventive.integration.test.js`: 2.500 atividades, 1.200 históricos, 1.001 faixas |
| Banco (RLS, integridade, coerência, data efetiva, D1, D4, D5, EFC) | `supabase/tests/0039_preventiva_estrutura.test.sql` | 110 verificações |
| Concorrência | `supabase/tests/0039_preventiva_concorrencia.sh` | duas sessões reais do Postgres |
| Tudo, do zero | `PGBIN=… PGHOST=127.0.0.1 PGPORT=… bash scripts/db-local/run.sh` | schema + 0001–0039; conferência antes/depois; testes de compatibilidade das migrations 0027–0037; rollback e reaplicação; aborto da 0039 pela D7 (EFC liberada e registro ausente) |

## 8. Pendências que impedem aplicar ou ativar

**Antes de aplicar no Supabase:**
1. **Commit da branch**, com a sua autorização: o procedimento confere o SHA-256 do arquivo commitado.
2. **Autorização da aplicação.** Sem tela nem geração de atividades (E3), aplicar agora não tem efeito para o usuário.
3. **Resolvidas:** D1 (opção A, seção 2b), D2 e D3 parcial (seção 2b) e D4 a D7 (seção 4b).

**Antes da E3 (geração e conclusão):**
- D-14.1;
- N-21 (data efetiva igual ou anterior à da execução anterior);
- autorização da validação "data efetiva não anterior ao início permitido" (regra aprovada, fora desta rodada);
- as funções de geração e conclusão, que já encontram no banco as regras (a)–(f);
- a forma técnica do vínculo com o checklist (N-11).

**Antes da ativação (12.8):**
- D-05 (base, arredondamento e valor);
- D-08, D-10, N-02, N-09 e N-13 R6–R10;
- prova de conceito R-15;
- N-10, para indicadores.

**Continuam fora:**
- D-13 e D-16, rejeitadas: sem importação de histórico da EFC e sem invalidar checklists;
- N-22 e A1: não há alteração de tolerância depois da primeira atividade, nem histórico de tolerância.
