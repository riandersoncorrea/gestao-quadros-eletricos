// node --test src/domain/preventive/
//
// Absorção com custo limitado (E2): compara closeCycleAndAdvance com a
// implementação da E1 (laço ciclo a ciclo, copiada abaixo como REFERÊNCIA)
// em milhares de cenários aleatórios reproduzíveis, nos limites de datas e
// nos casos extremos, e mostra que o custo não depende do número de ciclos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mvpCalendar, originalDate, firstCycleOnOrAfter } from "./calendar.js";
import { toleranceHistory, fixCycleTolerance } from "./tolerance.js";
import { buildCycle } from "./cycle.js";
import { closeCycleAndAdvance } from "./generation.js";
import { addDays, compareDates } from "./operationalDate.js";

// --- Referência: o laço da E1 (commit e024fa7), sem nenhuma mudança de regra ---
function referenceCloseCycleAndAdvance({ calendar, n, dataEvento, dataGeracao, toleranceHistory: history }) {
  if (compareDates(dataEvento, dataGeracao) > 0) throw new RangeError("data do evento posterior à data de registro");
  const absorvidos = [];
  let anterior = originalDate(calendar, n);
  for (let j = n + 1; ; j += 1) {
    const dataOriginal = originalDate(calendar, j);
    if (compareDates(dataOriginal, anterior) <= 0) throw new Error("calendário inconsistente");
    anterior = dataOriginal;
    const cycle = buildCycle(calendar, j, fixCycleTolerance(history, { dataOriginal, dataGeracao }));
    if (compareDates(cycle.vencimento, dataEvento) < 0) absorvidos.push(cycle);
    else return { absorvidos, proxima: cycle };
  }
}

// PRNG com semente (mulberry32): cenários aleatórios, mas sempre os mesmos.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const outcome = (fn) => {
  try { return { ok: fn() }; } catch (e) { return { erro: e.constructor.name }; }
};

/** Compara as duas implementações num cenário; devolve a quantidade de absorvidos. */
function compare(args, label) {
  const ref = outcome(() => referenceCloseCycleAndAdvance(args));
  const novo = outcome(() => closeCycleAndAdvance(args));
  if (ref.erro || novo.erro) {
    assert.equal(novo.erro, ref.erro, `${label}: erro diferente (ref ${ref.erro}, novo ${novo.erro})`);
    return 0;
  }
  const r = ref.ok;
  const a = novo.ok.absorvidos;
  assert.deepEqual({ ...novo.ok.proxima }, { ...r.proxima }, `${label}: próxima atividade`);
  assert.equal(a.quantidade, r.absorvidos.length, `${label}: quantidade de absorvidos`);
  assert.deepEqual([...a].map((c) => ({ ...c })), r.absorvidos.map((c) => ({ ...c })), `${label}: ciclos absorvidos`);
  // Faixas: contíguas, cobrindo exatamente os absorvidos, cada uma com tolerância única.
  let esperado = a.primeiroCiclo;
  let soma = 0;
  for (const f of a.faixas) {
    assert.equal(f.cicloInicial, esperado, `${label}: faixa contígua`);
    assert.equal(f.quantidade, f.cicloFinal - f.cicloInicial + 1);
    for (let j = f.cicloInicial; j <= f.cicloFinal; j += 1) {
      assert.equal(r.absorvidos[j - a.primeiroCiclo].toleranciaDias, f.toleranciaDias, `${label}: tolerância da faixa`);
    }
    assert.equal(f.dataOriginalInicial, r.absorvidos[f.cicloInicial - a.primeiroCiclo].dataOriginal);
    assert.equal(f.dataOriginalFinal, r.absorvidos[f.cicloFinal - a.primeiroCiclo].dataOriginal);
    esperado = f.cicloFinal + 1;
    soma += f.quantidade;
  }
  assert.equal(soma, a.quantidade, `${label}: faixas cobrem todos os absorvidos`);
  return a.quantidade;
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
const UNIDADES = ["dia", "semana", "mes", "ano"];

function randomScenario(rand) {
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const unidade = pick(UNIDADES);
  const quantidade = { dia: int(1, 40), semana: int(1, 8), mes: pick([1, 1, 2, 3, 6, 12]), ano: int(1, 3) }[unidade];
  const dia = rand() < 0.4 ? int(28, 31) : int(1, 28);
  const mes = int(1, 12);
  const ano = int(1995, 2035);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const dataBase = `${ano}-${pad(mes)}-${pad(Math.min(dia, ultimo))}`;
  const calendar = mvpCalendar({ dataBase, periodicidade: { quantidade, unidade } });
  const n = int(1, 12);
  const pN = originalDate(calendar, n);
  const alteracoes = Array.from({ length: int(0, 4) }, () => {
    const d = addDays(pN, int(-400, 1500));
    return { dias: int(0, 60), registradaEm: `${d}T${pad(int(0, 23))}:${pad(int(0, 59))}:00-03:00` };
  });
  const history = toleranceHistory({ inicialDias: int(0, 60), alteracoes });
  const stepDias = { dia: quantidade, semana: 7 * quantidade, mes: 30 * quantidade, ano: 365 * quantidade }[unidade];
  const dataEvento = addDays(pN, int(-30, Math.min(stepDias * int(0, 300), 4000)));
  const dataGeracao = addDays(dataEvento, int(0, 60));
  return { calendar, n, dataEvento, dataGeracao, toleranceHistory: history };
}

test("equivalência com a E1 em 4.000 cenários aleatórios (todas as periodicidades, fim de mês, histórico de tolerância)", () => {
  const rand = rng(20261209);
  let total = 0;
  let comAbsorcao = 0;
  for (let i = 0; i < 4000; i += 1) {
    const args = randomScenario(rand);
    const q = compare(args, `cenário ${i} ${JSON.stringify({ ...args.calendar, n: args.n, E: args.dataEvento, G: args.dataGeracao })}`);
    total += q;
    if (q > 0) comAbsorcao += 1;
  }
  assert.ok(comAbsorcao > 1500, `cenários com absorção suficientes (${comAbsorcao})`);
  assert.ok(total > 50000, `ciclos absorvidos conferidos (${total})`);
});

test("vencimento inclusivo: E no dia do vencimento não absorve; no dia seguinte absorve (todas as unidades)", () => {
  for (const periodicidade of [{ quantidade: 1, unidade: "dia" }, { quantidade: 2, unidade: "semana" },
    { quantidade: 1, unidade: "mes" }, { quantidade: 1, unidade: "ano" }]) {
    for (const tol of [0, 1, 6]) {
      const calendar = mvpCalendar({ dataBase: "2026-01-31", periodicidade });
      const history = toleranceHistory({ inicialDias: tol });
      const v2 = addDays(originalDate(calendar, 2), tol);
      const noDia = closeCycleAndAdvance({ calendar, n: 1, dataEvento: v2, dataGeracao: v2, toleranceHistory: history });
      assert.equal(noDia.proxima.n, 2, `${periodicidade.unidade} tol ${tol}: no dia do vencimento`);
      const depois = addDays(v2, 1);
      const r = closeCycleAndAdvance({ calendar, n: 1, dataEvento: depois, dataGeracao: depois, toleranceHistory: history });
      assert.ok(r.absorvidos.quantidade >= 1 && r.absorvidos.primeiroCiclo === 2, `${periodicidade.unidade} tol ${tol}: dia seguinte`);
      compare({ calendar, n: 1, dataEvento: depois, dataGeracao: depois, toleranceHistory: history }, "inclusivo");
    }
  }
});

test("tolerância que cai muito: o vencimento deixa de crescer com a DO e vale o PRIMEIRO ciclo com V ≥ E", () => {
  const calendar = mvpCalendar({ dataBase: "2026-01-01", periodicidade: { quantidade: 1, unidade: "mes" } });
  // 40 dias até 14/03; 0 dia a partir de 15/03 (registro em 14/03).
  const history = toleranceHistory({ inicialDias: 40, alteracoes: [{ dias: 0, registradaEm: "2026-03-14T10:00:00-03:00" }] });
  const a = closeCycleAndAdvance({ calendar, n: 1, dataEvento: "2026-04-05", dataGeracao: "2026-04-05", toleranceHistory: history });
  assert.equal(a.proxima.dataOriginal, "2026-03-01"); // V(01/03) = 10/04 ≥ 05/04, apesar de V(01/04) = 01/04 < 05/04
  assert.equal(a.absorvidos.quantidade, 1);
  const b = closeCycleAndAdvance({ calendar, n: 1, dataEvento: "2026-04-20", dataGeracao: "2026-04-20", toleranceHistory: history });
  assert.equal(b.proxima.dataOriginal, "2026-05-01");
  assert.deepEqual(b.absorvidos.faixas.map((f) => [f.dataOriginalInicial, f.dataOriginalFinal, f.toleranciaDias]),
    [["2026-02-01", "2026-03-01", 40], ["2026-04-01", "2026-04-01", 0]]);
  for (const E of ["2026-03-13", "2026-03-14", "2026-04-10", "2026-04-11", "2026-04-20"]) {
    compare({ calendar, n: 1, dataEvento: E, dataGeracao: E, toleranceHistory: history }, `queda ${E}`);
  }
});

test("limites do domínio: data-base em 0000 (E − tolerância antes de 0000-01-01) e fim em 9999 (RangeError igual à E1)", () => {
  const tol = toleranceHistory({ inicialDias: 30 });
  const inicio = mvpCalendar({ dataBase: "0000-01-01", periodicidade: { quantidade: 1, unidade: "dia" } });
  for (const E of ["0000-01-02", "0000-01-10", "0000-02-15"]) {
    compare({ calendar: inicio, n: 1, dataEvento: E, dataGeracao: E, toleranceHistory: tol }, `início ${E}`);
  }
  const fim = mvpCalendar({ dataBase: "9998-01-01", periodicidade: { quantidade: 1, unidade: "ano" } });
  compare({ calendar: fim, n: 1, dataEvento: "9999-12-31", dataGeracao: "9999-12-31", toleranceHistory: toleranceHistory({ inicialDias: 14 }) }, "fim anual");
  assert.throws(() => closeCycleAndAdvance({ calendar: fim, n: 1, dataEvento: "9999-12-31", dataGeracao: "9999-12-31",
    toleranceHistory: toleranceHistory({ inicialDias: 14 }) }), RangeError);
  const semanal = mvpCalendar({ dataBase: "9999-01-01", periodicidade: { quantidade: 1, unidade: "semana" } });
  compare({ calendar: semanal, n: 1, dataEvento: "9999-12-31", dataGeracao: "9999-12-31", toleranceHistory: toleranceHistory({ inicialDias: 0 }) }, "fim semanal");
});

test("calendário: firstCycleOnOrAfter = menor n com P(n) ≥ data, para dia, semana, mês e ano (inclusive fim de mês)", () => {
  const rand = rng(7);
  for (let i = 0; i < 1500; i += 1) {
    const { calendar } = randomScenario(rand);
    const alvo = addDays(calendar.dataBase, Math.floor(rand() * 3000) - 100);
    const n = firstCycleOnOrAfter(calendar, alvo);
    assert.ok(compareDates(originalDate(calendar, n), alvo) >= 0, "P(n) ≥ data");
    if (n > 1) assert.ok(compareDates(originalDate(calendar, n - 1), alvo) < 0, "P(n − 1) < data");
  }
});

test("custo limitado: 3,65 milhões de ciclos absorvidos (diária, 0000 → 9999) em milissegundos, sem materializar a lista", () => {
  const calendar = mvpCalendar({ dataBase: "0000-01-01", periodicidade: { quantidade: 1, unidade: "dia" } });
  const history = toleranceHistory({ inicialDias: 0 });
  const t0 = performance.now();
  const r = closeCycleAndAdvance({ calendar, n: 1, dataEvento: "9999-12-31", dataGeracao: "9999-12-31", toleranceHistory: history });
  const ms = performance.now() - t0;
  assert.equal(r.absorvidos.quantidade, 3652423); // a E1 levava ~43 s e ~870 MB para devolver o mesmo
  assert.equal(r.proxima.dataOriginal, "9999-12-31");
  assert.equal(r.absorvidos.ciclo(0).dataOriginal, "0000-01-02");
  assert.equal(r.absorvidos.ciclo(r.absorvidos.quantidade - 1).dataOriginal, "9999-12-30");
  assert.deepEqual(r.absorvidos.faixas.map((f) => [f.cicloInicial, f.cicloFinal, f.toleranciaDias]), [[2, 3652424, 0]]);
  assert.ok(ms < 100, `levou ${ms.toFixed(2)} ms`);
});

test("custo não cresce com o número de ciclos: 10², 10⁴ e 10⁶ absorvidos levam o mesmo tempo; depende só das alterações de tolerância", () => {
  const calendar = mvpCalendar({ dataBase: "2000-01-01", periodicidade: { quantidade: 1, unidade: "dia" } });
  const alteracoes = Array.from({ length: 50 }, (_, i) => ({ dias: i % 7, registradaEm: `${2000 + i}-06-01T12:00:00-03:00` }));
  const history = toleranceHistory({ inicialDias: 3, alteracoes });
  const tempo = (ciclos) => {
    const E = addDays("2000-01-01", ciclos + 10);
    const t0 = performance.now();
    let r;
    for (let k = 0; k < 20; k += 1) r = closeCycleAndAdvance({ calendar, n: 1, dataEvento: E, dataGeracao: E, toleranceHistory: history });
    return { ms: (performance.now() - t0) / 20, q: r.absorvidos.quantidade, faixas: r.absorvidos.faixas.length };
  };
  const pequeno = tempo(100);
  const medio = tempo(10_000);
  const grande = tempo(1_000_000);
  assert.ok(pequeno.q >= 90 && medio.q >= 9990 && grande.q >= 999_990);
  assert.ok(grande.faixas <= 51, `faixas limitadas pelas alterações (${grande.faixas})`);
  for (const r of [pequeno, medio, grande]) assert.ok(r.ms < 20, `cada chamada abaixo de 20 ms (${r.ms.toFixed(3)} ms)`);
});

test("acesso sob demanda: ciclo(i) e slice validam o intervalo e devolvem o mesmo que a lista completa", () => {
  const calendar = mvpCalendar({ dataBase: "2026-01-31", periodicidade: { quantidade: 1, unidade: "mes" } });
  const history = toleranceHistory({ inicialDias: 5 });
  const r = closeCycleAndAdvance({ calendar, n: 1, dataEvento: "2027-06-30", dataGeracao: "2027-06-30", toleranceHistory: history });
  assert.deepEqual(r.absorvidos.slice(2, 4), [...r.absorvidos].slice(2, 4));
  assert.throws(() => r.absorvidos.ciclo(-1), RangeError);
  assert.throws(() => r.absorvidos.ciclo(r.absorvidos.quantidade), RangeError);
  assert.throws(() => { r.absorvidos.quantidade = 0; }, TypeError);
  const nada = closeCycleAndAdvance({ calendar, n: 1, dataEvento: "2026-02-01", dataGeracao: "2026-02-01", toleranceHistory: history });
  assert.deepEqual([nada.absorvidos.quantidade, nada.absorvidos.primeiroCiclo, nada.absorvidos.faixas.length, [...nada.absorvidos].length], [0, null, 0, 0]);
});
