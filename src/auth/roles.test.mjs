// node --test src/auth/roles.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { roleCanSee, GENERAL_ROLES, homePathForRole } from "./roles.js";

// Espelho dos `roles` de NAV_ITEMS (src/components/layout/AppLayout.jsx),
// na mesma ordem do menu.
const NAV = [
  ["Painel", ["admin", "viewer"]],
  ["Mapa", ["admin", "editor", "viewer"]],
  ["Inventário", ["admin", "editor", "viewer"]],
  ["Checklists", ["admin", "editor", "viewer"]],
  ["Não Conformidades", ["admin", "viewer", "inspetor"]],
  ["Ações", ["admin", "viewer", "inspetor"]],
  ["Análise Inteligente", ["admin", "viewer"]],
  ["Risco de Interdição", ["admin"]],
  ["QR Codes", ["admin"]],
  ["Informações", ["admin", "editor", "viewer"]],
  ["Índice de Saúde", ["admin"]],
  ["Auditoria", ["admin"]],
  ["Usuários", ["admin"]],
];
const menuFor = (role) => NAV.filter(([, roles]) => roleCanSee(roles, role)).map(([label]) => label);

test("menu do Editor não muda", () => {
  assert.deepEqual(menuFor("editor"), ["Mapa", "Inventário", "Checklists", "Informações"]);
});

test("menu do Inspetor = Editor + Não Conformidades + Ações, sem duplicar e na ordem do menu", () => {
  const menu = menuFor("inspetor");
  assert.deepEqual(menu, ["Mapa", "Inventário", "Checklists", "Não Conformidades", "Ações", "Informações"]);
  assert.equal(new Set(menu).size, menu.length);
  for (const item of menuFor("editor")) assert.ok(menu.includes(item), item);
});

test("Administrador e Visualizador não mudam", () => {
  assert.deepEqual(menuFor("admin"), NAV.map(([label]) => label));
  assert.deepEqual(menuFor("viewer"), ["Painel", "Mapa", "Inventário", "Checklists", "Não Conformidades", "Ações", "Análise Inteligente", "Informações"]);
});

test("rotas: Inspetor entra nas páginas gerais, mas não nas de admin/viewer", () => {
  assert.ok(roleCanSee(GENERAL_ROLES, "inspetor"));
  assert.ok(!roleCanSee(["admin", "viewer"], "inspetor")); // Painel, Relatório, Análise
  assert.ok(!roleCanSee(["admin"], "inspetor")); // QR, Usuários, Auditoria...
  assert.ok(!roleCanSee(["admin", "viewer", "inspetor"], "editor")); // Editor segue sem NC/Ações
});

test("destino padrão de cada perfil não muda", () => {
  assert.equal(homePathForRole("inspetor"), "/nao-conformidades");
  assert.equal(homePathForRole("editor"), "/mapa");
});
