// Ciclo da sessão contra o cliente REAL do Supabase Auth (@supabase/auth-js),
// com servidor de auth falso (fetch) e armazenamento em memória — sem rede e
// sem banco. Reproduz a abertura do app: o cliente é criado (e começa a se
// inicializar) antes de a tela registrar o ouvinte de eventos.
//   node --test src/auth/authSessionController.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { GoTrueClient } from "@supabase/auth-js";
import { startAuthSession } from "./authSessionController.js";

const AUTH_URL = "http://auth.test/auth/v1";
const STORAGE_KEY = "sb-test-auth-token";
const USER = { id: "user-1", email: "admin@example.test", aud: "authenticated", role: "authenticated" };
const TIMEOUT = "TIMEOUT";

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (exp) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: USER.id, exp, role: "authenticated" })}.assinatura`;
const nowS = () => Math.floor(Date.now() / 1000);
const session = (expiresAt, tag) => ({
  access_token: jwt(expiresAt), refresh_token: `refresh-${tag}`, token_type: "bearer",
  expires_in: expiresAt - nowS(), expires_at: expiresAt, user: USER,
});
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
// O prazo mantém o processo vivo de propósito: num deadlock não sobra nenhum
// timer nem E/S pendente, e sem ele o Node encerraria antes de medir.
const within = (promise, ms) => {
  let timer;
  const timeout = new Promise((r) => { timer = setTimeout(() => r(TIMEOUT), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/**
 * Cliente real + servidor falso. `refreshGate` segura a resposta da renovação
 * até a tela registrar o ouvinte (na vida real a renovação leva ~1,4 s).
 */
function setup({ stored = null, refresh = "ok" } = {}) {
  const store = new Map(stored ? [[STORAGE_KEY, JSON.stringify(stored)]] : []);
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, v); },
    removeItem: (k) => { store.delete(k); },
  };
  const calls = { refresh: 0, logout: 0 };
  const refreshGate = deferred();
  const fetch = async (url) => {
    const json = (status, body) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (String(url).includes("/token?grant_type=refresh_token")) {
      calls.refresh += 1;
      await refreshGate.promise;
      if (refresh === "ok") return json(200, session(nowS() + 3600, "renovado"));
      return json(400, { error: "invalid_grant", error_description: "Invalid Refresh Token: Already Used", code: "refresh_token_already_used" });
    }
    if (String(url).includes("/logout")) { calls.logout += 1; return json(204, null); }
    return json(404, { error: "not_found" });
  };
  const client = new GoTrueClient({ url: AUTH_URL, storageKey: STORAGE_KEY, storage, fetch, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false });

  // Como src/auth/authService.js: getSession + perfil. A consulta do perfil
  // (PostgREST) também chama getSession para pegar o token — por isso o
  // perfil falso chama getSession de novo.
  let getSessionCalls = 0;
  const getSession = async () => { getSessionCalls += 1; return (await client.getSession()).data.session; };
  const loadUser = async () => {
    const s = await getSession();
    if (!s) return null;
    const tokenDoPerfil = (await getSession())?.access_token;
    return { id: s.user.id, email: s.user.email, role: "admin", approved: true, token: tokenDoPerfil };
  };
  const subscribe = (cb) => { const { data } = client.onAuthStateChange(cb); return () => data.subscription.unsubscribe(); };
  return { client, store, calls, refreshGate, loadUser, subscribe, getSessionCalls: () => getSessionCalls };
}

/** Liga o controle como o AuthContext faz e expõe o estado da tela. */
function mount(env, overrides = {}) {
  const state = { user: undefined, ready: false, errors: [] };
  const ready = deferred();
  const stop = startAuthSession({
    loadUser: env.loadUser,
    subscribe: env.subscribe,
    onUser: (u) => { state.user = u; },
    onReady: () => { state.ready = true; ready.resolve(); },
    onError: (e) => { state.errors.push(e); },
    ...overrides,
  });
  return { state, ready: ready.promise, stop };
}

test("sessão válida: carrega o usuário sem renovar e sai de 'Carregando'", async () => {
  const env = setup({ stored: session(nowS() + 3600, "valida") });
  const ui = mount(env);
  assert.notEqual(await within(ui.ready, 2000), TIMEOUT);
  assert.equal(ui.state.user.id, USER.id);
  assert.equal(env.calls.refresh, 0);
  ui.stop();
});

test("sem sessão salva: sai de 'Carregando' sem usuário (tela de login)", async () => {
  const env = setup();
  const ui = mount(env);
  assert.notEqual(await within(ui.ready, 2000), TIMEOUT);
  assert.equal(ui.state.user, null);
  ui.stop();
});

test("sessão expirada + renovação bem-sucedida (o caso do travamento): carrega o usuário com o token novo", async () => {
  const env = setup({ stored: session(nowS() - 60, "expirada") });
  const ui = mount(env); // a tela registra o ouvinte enquanto a renovação está em andamento
  await tick();
  assert.equal(env.calls.refresh, 1, "a renovação está em andamento");
  env.refreshGate.resolve();
  assert.notEqual(await within(ui.ready, 2000), TIMEOUT, "não pode ficar em 'Carregando'");
  await tick(50);
  assert.equal(ui.state.user.id, USER.id);
  assert.equal(ui.state.user.token, JSON.parse(env.store.get(STORAGE_KEY)).access_token, "usa o token renovado");
  assert.equal(JSON.parse(env.store.get(STORAGE_KEY)).refresh_token, "refresh-renovado");
  assert.equal(env.calls.refresh, 1, "uma única renovação, sem renovações recursivas");
  assert.deepEqual(ui.state.errors, []);
  ui.stop();
});

test("causa confirmada: o padrão antigo (consultar a sessão dentro do evento) trava nesse mesmo cenário", async () => {
  const env = setup({ stored: session(nowS() - 60, "expirada") });
  let ready = false;
  const refresh = async () => { await env.loadUser(); ready = true; };
  const carga = refresh(); // como o AuthContext antigo: carga inicial…
  env.subscribe(refresh); // …e o mesmo refresh async como ouvinte
  await tick();
  env.refreshGate.resolve();
  assert.equal(await within(carga, 500), TIMEOUT, "a carga inicial nunca termina (deadlock)");
  assert.equal(ready, false);
});

test("renovação recusada pelo servidor: sai de 'Carregando' sem usuário e limpa a sessão", async () => {
  const env = setup({ stored: session(nowS() - 60, "expirada"), refresh: "erro" });
  const ui = mount(env);
  await tick();
  env.refreshGate.resolve();
  assert.notEqual(await within(ui.ready, 2000), TIMEOUT);
  await tick(50);
  assert.equal(ui.state.user, null);
  assert.equal(env.store.has(STORAGE_KEY), false, "sessão inválida removida");
  ui.stop();
});

test("logout: o evento SIGNED_OUT leva o usuário a null", async () => {
  const env = setup({ stored: session(nowS() + 3600, "valida") });
  const ui = mount(env);
  await within(ui.ready, 2000);
  assert.equal(ui.state.user.id, USER.id);
  const r = await within(env.client.signOut(), 2000);
  assert.notEqual(r, TIMEOUT, "o logout não trava");
  await tick(50);
  assert.equal(ui.state.user, null);
  assert.equal(env.calls.logout, 1);
  assert.equal(env.store.has(STORAGE_KEY), false);
  ui.stop();
});

test("o ouvinte não consulta nada dentro do evento: só agenda o recarregamento", async () => {
  let listener;
  let loads = 0;
  const scheduled = [];
  const ui = mount({ loadUser: async () => { loads += 1; return { id: "u" }; }, subscribe: (cb) => { listener = cb; return () => {}; } },
    { defer: (fn) => scheduled.push(fn) });
  await ui.ready;
  assert.equal(loads, 1, "carga inicial");
  const retorno = listener("TOKEN_REFRESHED", {});
  assert.equal(retorno, undefined, "retorna na hora (nada para o Supabase esperar)");
  assert.equal(loads, 1, "nenhuma consulta durante o evento");
  assert.equal(scheduled.length, 1);
  scheduled[0]();
  await tick();
  assert.equal(loads, 2, "a consulta roda depois, fora do evento");
  ui.stop();
});

test("vários eventos seguidos: vale o resultado do recarregamento mais recente", async () => {
  let listener;
  const respostas = [deferred(), deferred(), deferred()];
  let i = 0;
  const ui = mount({ loadUser: () => respostas[i++].promise, subscribe: (cb) => { listener = cb; return () => {}; } },
    { defer: (fn) => fn() });
  listener("TOKEN_REFRESHED");
  listener("SIGNED_OUT");
  respostas[2].resolve(null); // o mais recente (logout) termina primeiro
  respostas[0].resolve({ id: "antigo" });
  respostas[1].resolve({ id: "intermediario" });
  await tick();
  assert.equal(ui.state.user, null, "um resultado antigo não sobrescreve o logout");
  assert.equal(ui.state.ready, true);
  ui.stop();
});

test("falha ao carregar o usuário: não fica em 'Carregando', registra o erro e mantém o usuário atual", async () => {
  let listener;
  let falhar = false;
  const ui = mount({
    loadUser: async () => { if (falhar) throw new Error("rede indisponível"); return { id: "u" }; },
    subscribe: (cb) => { listener = cb; return () => {}; },
  }, { defer: (fn) => fn() });
  await ui.ready;
  falhar = true;
  listener("TOKEN_REFRESHED");
  await tick();
  assert.equal(ui.state.user.id, "u");
  assert.equal(ui.state.errors.length, 1);
  const primeira = mount({ loadUser: async () => { throw new Error("falha"); }, subscribe: () => () => {} });
  assert.notEqual(await within(primeira.ready, 500), TIMEOUT, "erro na primeira carga também sai de 'Carregando'");
  assert.equal(primeira.state.user, undefined, "sem usuário: a tela de login aparece");
  ui.stop(); primeira.stop();
});

test("depois de desmontar, nenhum resultado é aplicado e o ouvinte é removido", async () => {
  let listener;
  let removido = false;
  const resposta = deferred();
  const ui = mount({ loadUser: () => resposta.promise, subscribe: (cb) => { listener = cb; return () => { removido = true; }; } },
    { defer: (fn) => fn() });
  ui.stop();
  resposta.resolve({ id: "tarde" });
  listener("SIGNED_IN");
  await tick();
  assert.equal(removido, true);
  assert.equal(ui.state.user, undefined);
  assert.equal(ui.state.ready, false);
});
