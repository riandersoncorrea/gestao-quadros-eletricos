# Termografia — Prioridade 1 a 4 automática (entrega 2026-11-30)

**Situação:** publicada em produção em 30/11/2026. **Aguardando validação funcional** com o primeiro
checklist real que tenha termografia (sem prazo — ver [Pendência](#pendência-principal-validação-funcional)).

Documento de acompanhamento para retomar a validação sem depender do histórico da conversa em que a
entrega foi feita. Para retomar, comece por [Como retomar esta atividade](#como-retomar-esta-atividade).

## Funcionalidade

Na aba **Termografia** do formulário de Checklist (`/inspecoes/nova`), cada ponto passa a ter:

- **Medição** — temperatura medida, temperatura ambiente e o **ΔT calculado** (somente leitura).
- **Classificação automática** — **Prioridade** (1 a 4), **Risco** e **Ação recomendada**, calculados pelo
  sistema a partir do ΔT, recalculados a cada alteração das temperaturas e **bloqueados para edição**.
  Sem dados, com valor inválido ou com ΔT ≤ 0 aparece "Não classificado" com o motivo.
- **Diagnóstico técnico** — continua **texto livre** do inspetor; não interfere na classificação.

A antiga escolha manual de **Criticidade A/B/C/D** foi retirada do formulário.

**Origem dos critérios:** a classificação **não** é uma fórmula da ABNT NBR 15866. A norma (2010) não define
fórmula, limites nem classes: o item 8.2 lista os métodos de comparação (MTA, gradiente em relação ao ambiente
contra um valor de referência, elemento similar) e a seção 10 e o Anexo A.1.3 atribuem a cada empresa a
definição da própria matriz/critério. A tabela abaixo é o **critério fornecido pela empresa** (usuário,
30/11/2026). O ΔT usado é o gradiente em relação ao ambiente, sem correções de carga/vento/emissividade.

### Tabela de classificação

| Prioridade | ΔT (medida − ambiente) | Risco | Ação recomendada |
|---|---|---|---|
| 4 | > 0 até 15 °C | Baixo | Sem ação definida na tabela |
| 3 | > 15 até 25 °C | Médio | Reparo em até 1 ano |
| 2 | > 25 até 40 °C | Alto | Reparo em até 3 meses |
| 1 | > 40 °C | Muito Alto | Reparo imediato |

- ΔT **igual ou inferior a zero** (ou temperaturas vazias/inválidas) **não recebe classificação**.
- Limites inclusivos à direita e sem lacunas para decimais: 15 → P4, 15,0001 → P3; 25 → P3, 25,5 → P2;
  40 → P2, 40,1 → P1.
- O ΔT é calculado em **decimal exato** nas casas digitadas (55,3 − 30,3 = 25, e não 25,000000000000004 como
  daria a subtração direta em JavaScript). Nada é arredondado antes de classificar; a tela só formata.

## Onde está no código

| O quê | Arquivo |
|---|---|
| Regra única (ΔT, faixas, campos gravados, leitura do que está salvo) | `src/domain/thermographyPriority.js` — `computeDeltaT`, `classifyThermographyDeltaT`, `classifyThermographyPoint`, `thermographyComputedFields`, `storedThermographyClassification` |
| Bloco "Classificação automática" e exibição no detalhe | `src/components/thermography/ThermographyClassification.jsx` |
| Formulário (só o cartão de Termografia) | `src/pages/InspectionForm.jsx` |
| Detalhe da inspeção (coluna "Classificação") | `src/pages/InspectionDetail.jsx` |
| Gravação (`delta_t`, `prioridade`, `criticidade = null`) | `src/services/inspectionService.js` (`createInspection`) |
| Alertas P1/P2 | `src/domain/healthIndex.js` (`analysisFlags`) |
| Testes (39) | `src/domain/thermographyPriority.test.mjs` (incluído no `npm test`) |
| Banco | `supabase/migrations/0038_termografia_prioridade.sql` / `supabase/rollback/0038_termografia_prioridade.rollback.sql` |

## Histórico e compatibilidade

- **Registros antigos** com criticidade A/B/C/D foram **preservados** e **não foram recalculados**. No detalhe da
  inspeção aparecem como "Criticidade X (antiga)", lidos do banco — mesmo quando o ΔT antigo cairia em outra
  faixa da tabela nova (não existe equivalência entre as escalas).
- **Pontos novos** gravam a coluna **`prioridade`** (1–4, ou `NULL` se não classificado) e **`criticidade = NULL`**.
  Uma criticidade vinda de rascunho antigo no navegador é ignorada na gravação.
- **Migration `0038_termografia_prioridade.sql`** — aplicada em produção em 30/11/2026 pelo SQL Editor do
  Supabase (texto conferido por SHA-256 com o arquivo do commit) e **validada** em seguida, somente leitura:
  - `thermography_points.prioridade smallint`, aceita NULL, sem DEFAULT;
  - `thermography_points_prioridade_check` = `CHECK (prioridade >= 1 AND prioridade <= 4)`, validada;
  - CHECK original de `criticidade` (A/B/C/D) intacto; 6 restrições no total (as 5 anteriores + a nova);
  - RLS habilitado; 7 policies e o trigger `aa_herdar_unidade`, iguais aos de antes; nenhuma policy ou função
    cita `prioridade`;
  - comentários de coluna em `prioridade` e `criticidade`.
- **Rollback:** `supabase/rollback/0038_termografia_prioridade.rollback.sql`. Atenção: apaga as prioridades já
  gravadas nos pontos novos (o ΔT continua em `delta_t`) e exige voltar antes o front anterior, que não envia
  `prioridade`. Os registros históricos não são afetados.

**Retrato do banco na aplicação da 0038** (referência para comparações futuras; o número de linhas muda quando
entrarem checklists novos):

| Item | Valor em 30/11/2026 |
|---|---|
| Linhas em `thermography_points` | 165 |
| Com `criticidade` | 3 (A:1, B:1, C:1 — todos na inspeção `12d7f062-e24b-481a-a6d8-1973ac69cbc2`) |
| Com `prioridade` | 0 |
| Hash dos dados históricos (consulta abaixo) | `8b5571b9203f6cdabffce059cf516771` |

Observação de dados: 106 dos `delta_t` históricos foram gravados com ruído de ponto flutuante
(ex.: `8.699999999999996`) pela regra antiga. **Não foram corrigidos** (dado histórico); só os pontos novos usam o
cálculo exato.

## Integração com o Índice de Saúde (decisão atual)

- **Prioridade 1** gera o alerta **"Ponto quente crítico"** (`termo_critico`, severidade crítica).
- **Prioridade 2** gera o alerta **"Ponto quente relevante"** (`termo_alto`, severidade alta).
- **Prioridades 3 e 4** (e não classificado) **não geram** esses alertas.
- No máximo **um alerta por ponto**; se uma linha tiver criticidade antiga, vale a regra antiga (A → crítico,
  B → relevante), que continua idêntica para os registros históricos.
- A **pontuação numérica** do Índice de Saúde **não mudou**: a dimensão Termografia continua lendo só
  `criticidade` (A 0, B 45, C 75, D 92; pontos sem criticidade = 90). Por isso um ponto novo, mesmo P1, conta
  como 90 na nota — limitação conhecida e aceita.
- **Integração da prioridade à pontuação:** fica para uma **sprint futura, ainda não iniciada**, com critérios
  próprios. Não criar equivalência entre Prioridade 1–4 e Criticidade A–D sem nova decisão.

## Histórico de publicação

| Item | Valor |
|---|---|
| Branch de desenvolvimento | `feat/termografia-prioridade-automatica` |
| Commit de implementação | `5139e0a` (30/11/2026) |
| Commit de merge/publicação | `fc6e956` na `main` (merge `--no-ff`; conteúdo idêntico a `5139e0a`) |
| Branch principal | `main` |
| Deploy | GitHub Pages, workflow `deploy-pages.yml`, run `46480604177` — sucesso |
| Aplicação | https://riandersoncorrea.github.io/gestao-quadros-eletricos/ |
| Testes | `npm test`: 80 + 117 + 6 aprovados, 0 falhas |
| Teste skipped | 1 — "P1 com a base real…" (`scripts/inventory-import/`), depende da planilha `INVENTARIO_XLSX`, externa ao repositório; já era skipped antes |
| Build | aprovado |
| Lint | 9 erros **preexistentes** (imports não usados em `InfoFundamentais.jsx`, `PanelList.jsx`, `QRCodePage.jsx`), fora do escopo; nenhum erro novo |
| Migration 0038 | aplicada antes do deploy; **não reaplicada** na publicação |
| Conferência pós-deploy | o bundle publicado envia `delta_t`, `prioridade`, `criticidade: null`; o detalhe da inspeção histórica mostra "Criticidade A/B/C (antiga)". Nenhum registro de teste foi criado em produção. |

## Pendência principal: validação funcional

A funcionalidade está publicada, mas **ainda não foi validada com um checklist real** com termografia. Não há
prazo: a validação acontece quando a operação registrar o primeiro checklist com pontos de termografia (dias,
semanas ou meses). **Não criar registros de teste em produção** para isso.

### Checklist de validação futura

| # | Verificação | Como conferir | OK? |
|---|---|---|---|
| 1 | Cálculo de ΔT | ΔT exibido no formulário = medida − ambiente, sem ruído decimal; o mesmo valor em `delta_t` | ☐ |
| 2 | Quatro faixas e limites | Conferir a prioridade de cada ponto real contra a tabela (atenção aos limites 15, 25 e 40 °C) | ☐ |
| 3 | Risco e ação recomendada | Coerentes com a prioridade (P4 "Sem ação definida na tabela") | ☐ |
| 4 | Persistência | No banco: `delta_t` preenchido, `prioridade` 1–4 (ou NULL se ΔT ≤ 0/sem dados), `criticidade` NULL — consulta abaixo | ☐ |
| 5 | Detalhe da inspeção | Coluna "Classificação" mostra "Prioridade N · Risco" e a ação | ☐ |
| 6 | Alertas P1 e P2 | P1 → "Ponto quente crítico"; P2 → "Ponto quente relevante" (em `analysis_flags` e nas telas que mostram flags); P3/P4 sem alerta | ☐ |
| 7 | Registros históricos | A inspeção `12d7f062-e24b-481a-a6d8-1973ac69cbc2` continua mostrando "Criticidade A/B/C (antiga)" | ☐ |

**Exemplo de referência** (apenas para conferência — não criar registro em produção):

| Temperatura medida | Temperatura ambiente | ΔT | Resultado esperado |
|---|---|---|---|
| 55,3 °C | 30,3 °C | 25 °C | Prioridade 3 — risco Médio — Reparo em até 1 ano |

### Consultas de conferência (somente leitura)

Pontos gravados depois da 0038 (os mais recentes primeiro):

```sql
select t.created_at, t.inspection_id, t.equipamento, t.ponto,
       t.temperatura, t.temperatura_ambiente, t.delta_t, t.prioridade, t.criticidade
  from public.thermography_points t
 where t.created_at >= '2026-11-30'
 order by t.created_at desc
 limit 50;
```

Alertas de termografia dessas inspeções:

```sql
select f.inspection_id, f.tipo, f.severidade, f.mensagem
  from public.analysis_flags f
 where f.categoria = 'Termografia'
   and f.inspection_id in (select inspection_id from public.thermography_points where created_at >= '2026-11-30')
 order by f.inspection_id, f.tipo;
```

Registros históricos intactos (esperado: 165 linhas, 3 com criticidade A/B/C e hash
`8b5571b9203f6cdabffce059cf516771`):

```sql
select count(*) as linhas,
       count(*) filter (where criticidade is not null) as com_criticidade,
       md5(string_agg(id::text || '|' || coalesce(criticidade, '') || '|' || coalesce(delta_t::text, '') || '|' ||
           coalesce(temperatura::text, '') || '|' || coalesce(temperatura_ambiente::text, '') || '|' ||
           coalesce(diagnostico, ''), ',' order by id)) as hash_dados
  from public.thermography_points
 where created_at < '2026-11-30 15:05-03';
```

> O corte `15:05-03` é o horário do commit de publicação (`fc6e956`); o front novo só entrou no ar depois dele.
> O retrato (165 linhas, mesmo hash) foi conferido imediatamente antes da 0038 e de novo na validação, logo
> antes da publicação. Se a contagem vier diferente de 165, houve gravação pelo front antigo nesse intervalo:
> investigar antes de concluir qualquer coisa.

## Como retomar esta atividade

1. **Ler este documento** primeiro.
2. Verificar o estado da `main` (`git fetch && git log --oneline -5 origin/main`) e confirmar que contém o merge
   `fc6e956` (`git merge-base --is-ancestor fc6e956 origin/main`).
3. Conferir se a implementação continua publicada: abrir a aplicação, ir a um checklist novo, aba Termografia
   (o bloco "Classificação automática" deve existir) e o detalhe da inspeção histórica citada acima.
4. Executar a [checklist de validação](#checklist-de-validação-futura) com o primeiro checklist real, usando só
   as consultas de leitura acima.
5. Registrar o resultado neste documento (marcar os itens e anotar data, inspeção usada e divergências).

Durante a retomada:

- **Não reaplicar** a migration 0038 (nem executar o rollback).
- **Não modificar dados históricos** de `thermography_points` (nem corrigir os `delta_t` antigos com ruído).
- **Não alterar** RLS, policies, triggers ou permissões.
- **Não alterar** configurações de São Luís ou EFC (inclusive `permite_escrita`).
- **Não iniciar** a integração da prioridade com a pontuação do Índice de Saúde sem nova autorização.
- **Não criar** registros de teste em produção; se for preciso testar gravação, usar ambiente que não seja o de
  produção.
- Se a validação encontrar divergência, **parar e apresentar** o problema antes de propor correção.
