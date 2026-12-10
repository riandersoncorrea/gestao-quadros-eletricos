// Leitura da Manutenção Preventiva (repositories/preventiveRepository.js)
// acima do limite de 1000 linhas do PostgREST: o banco falso corta com
// `maxRows`, então uma consulta sem paginação devolveria só 1000 linhas e
// estes testes falham. Rodar com:
//   node scripts/unit-scope-tests/run.mjs
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { resetDb, selects, rpcCalls } from "./fakeSupabase.js";
import { configureUnitScope } from "@/lib/unitScope";
import { SUPABASE_MAX_ROWS as MAX } from "@/repositories/pagination";
import {
  listPreventiveActivities, listForecastHistory, listAbsorbedRanges, changeOperationalForecast,
} from "@/repositories/preventiveRepository";

const SLZ = { id: "u-slz", codigo: "SLZ", nome: "São Luís", ativo: true, permite_escrita: true };
const EFC = { id: "u-efc", codigo: "EFC", nome: "EFC", ativo: true, permite_escrita: false };
const units = [SLZ, EFC];
const pad = (n) => String(n).padStart(5, "0");
const reads = (t) => selects.filter((s) => s.table === t);

function atividade(i, unit, situacao = "aberta") {
  const dia = String((i % 28) + 1).padStart(2, "0");
  return {
    id: `a-${unit.codigo}-${pad(i)}`, item_quadro_id: `iq-${unit.codigo}-${pad(i)}`, unidade_operacional_id: unit.id,
    ciclo: 1, data_original: `2026-0${(i % 9) + 1}-${dia}`, vencimento: `2026-0${(i % 9) + 1}-${dia}`, situacao,
  };
}

beforeEach(() => {
  const preventiva_atividades = [
    ...Array.from({ length: 2500 }, (_, i) => atividade(i, SLZ, i % 5 === 0 ? "concluida" : "aberta")),
    ...Array.from({ length: 700 }, (_, i) => atividade(i, EFC)),
  ];
  const preventiva_previsao_historico = Array.from({ length: 1200 }, (_, i) => ({
    id: `h-${pad(i)}`, atividade_id: "a-SLZ-00001", unidade_operacional_id: SLZ.id,
    registrado_em: `2026-06-01T10:${String(i % 60).padStart(2, "0")}:00Z`,
  }));
  const preventiva_ciclos_absorvidos = Array.from({ length: 1001 }, (_, i) => ({
    id: `x-${pad(i)}`, item_quadro_id: "iq-SLZ-00001", unidade_operacional_id: SLZ.id, ciclo_inicial: 2 + i * 2, ciclo_final: 3 + i * 2,
  }));
  resetDb({ preventiva_atividades, preventiva_previsao_historico, preventiva_ciclos_absorvidos }, {
    maxRows: MAX,
    rpc: { preventiva_alterar_previsao: () => "h-novo" },
  });
  configureUnitScope({ units, activeUnit: SLZ, defaultUnit: SLZ });
});

test("atividades: 2.500 da unidade ativa, todas as páginas, sem repetir, ordenadas por vencimento e id", async () => {
  const rows = await listPreventiveActivities();
  assert.equal(rows.length, 2500);
  assert.equal(new Set(rows.map((r) => r.id)).size, 2500);
  assert.ok(rows.every((r) => r.unidade_operacional_id === SLZ.id), "só a unidade ativa");
  for (let i = 1; i < rows.length; i += 1) {
    const a = rows[i - 1]; const b = rows[i];
    assert.ok(a.vencimento < b.vencimento || (a.vencimento === b.vencimento && a.id < b.id), "ordem estável");
  }
  assert.equal(reads("preventiva_atividades").length, 3, "três páginas de até 1000");
  assert.ok(reads("preventiva_atividades").every((s) => s.range), "toda leitura usa .range()");
});

test("atividades: filtro por situação e troca de unidade (EFC só vê as suas)", async () => {
  assert.equal((await listPreventiveActivities({ situacao: "aberta" })).length, 2000);
  configureUnitScope({ units, activeUnit: EFC, defaultUnit: SLZ });
  const efc = await listPreventiveActivities();
  assert.equal(efc.length, 700);
  assert.ok(efc.every((r) => r.unidade_operacional_id === EFC.id));
});

test("histórico da previsão (1.200 registros) e faixas absorvidas (1.001) chegam completos", async () => {
  const h = await listForecastHistory("a-SLZ-00001");
  assert.equal(h.length, 1200);
  assert.equal(new Set(h.map((r) => r.id)).size, 1200);
  const x = await listAbsorbedRanges("iq-SLZ-00001");
  assert.equal(x.length, 1001);
  assert.deepEqual(x.slice(0, 2).map((r) => r.ciclo_inicial), [2, 4]);
});

test("alterar previsão chama a função do banco com os parâmetros da 0039 e devolve o id do histórico", async () => {
  const id = await changeOperationalForecast({ atividadeId: "a-SLZ-00001", novaPrevisao: "2026-08-01", justificativa: "Parada programada" });
  assert.equal(id, "h-novo");
  assert.deepEqual(rpcCalls.at(-1), {
    name: "preventiva_alterar_previsao",
    args: { p_atividade_id: "a-SLZ-00001", p_nova_previsao: "2026-08-01", p_justificativa: "Parada programada" },
  });
});

test("erro do banco (ex.: EFC somente leitura) é repassado, não engolido", async () => {
  resetDb({}, { rpc: {} });
  await assert.rejects(() => changeOperationalForecast({ atividadeId: "a", novaPrevisao: "2026-08-01", justificativa: "x" }),
    (e) => e.code === "PGRST202");
});
