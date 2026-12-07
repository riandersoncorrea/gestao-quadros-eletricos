import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_INVENTORY_STATUS_FILTER, initialInventoryStatusFilter, INVENTORY_MENU_NAV_STATE, isInventoryMenuNavigation,
  inventoryStatusAfterNavigation, reportStatusFromInventory,
} from "./inventoryFilters.js";
import { OPERATIONAL_FILTER, matchesPanelStatusFilter } from "./panelStatus.js";

const panels = [
  { id: 1, status: "ativo" }, { id: 2, status: "manutencao" },
  { id: 3, status: "inativo" }, { id: 4, status: "ativo" },
];
const ids = (filter) => panels.filter((p) => matchesPanelStatusFilter(p, filter)).map((p) => p.id);

test("Inventário abre em Ativo sem ?status=", () => {
  assert.equal(DEFAULT_INVENTORY_STATUS_FILTER, "ativo");
  assert.equal(initialInventoryStatusFilter(null), "ativo");
  assert.equal(initialInventoryStatusFilter(undefined), "ativo");
  assert.equal(initialInventoryStatusFilter(""), "ativo");
});

test("link do card 'Quadros críticos' (?status=operacionais) continua abrindo em ativos + manutenção", () => {
  assert.equal(initialInventoryStatusFilter(OPERATIONAL_FILTER), OPERATIONAL_FILTER);
});

test("outros valores de ?status= não mudam o início (abre em Ativo)", () => {
  for (const v of ["all", "inativo", "manutencao", "xyz"]) assert.equal(initialInventoryStatusFilter(v), "ativo");
});

test("filtro inicial já filtra a lista: só ativos", () => {
  assert.deepEqual(ids(initialInventoryStatusFilter(null)), [1, 4]);
});

test("demais opções continuam filtrando normalmente", () => {
  assert.deepEqual(ids("manutencao"), [2]);
  assert.deepEqual(ids("inativo"), [3]);
  assert.deepEqual(ids(OPERATIONAL_FILTER), [1, 2, 4]);
  assert.deepEqual(ids("all"), [1, 2, 3, 4]);
});

// --- Ajuste 2: clique em "Inventário" no menu estando já na página ---------

test("menu restaura Ativo quando já está na página: a partir de Inativo, Ativos + manutenção e Manutenção", () => {
  for (const atual of ["inativo", OPERATIONAL_FILTER, "manutencao", "all", "ativo"]) {
    assert.equal(inventoryStatusAfterNavigation(atual, INVENTORY_MENU_NAV_STATE), "ativo", atual);
  }
});

test("menu restaura Ativo depois de chegar pelo card 'Quadros críticos' (?status=operacionais)", () => {
  const peloCard = initialInventoryStatusFilter(OPERATIONAL_FILTER);
  assert.equal(peloCard, OPERATIONAL_FILTER);
  assert.equal(inventoryStatusAfterNavigation(peloCard, INVENTORY_MENU_NAV_STATE), "ativo");
});

test("navegações que não são do menu (filtros de saúde/criticidade na URL, voltar) não mexem no status", () => {
  for (const state of [null, undefined, {}, { inventoryMenu: false }, { inventoryMenu: "true" }, "inventoryMenu"]) {
    assert.equal(inventoryStatusAfterNavigation("inativo", state), "inativo", JSON.stringify(state));
  }
});

test("a marca do menu sobrevive ao histórico do navegador (serializável)", () => {
  assert.equal(isInventoryMenuNavigation(structuredClone(INVENTORY_MENU_NAV_STATE)), true);
  assert.equal(isInventoryMenuNavigation(JSON.parse(JSON.stringify(INVENTORY_MENU_NAV_STATE))), true);
  assert.throws(() => { INVENTORY_MENU_NAV_STATE.inventoryMenu = false; }, TypeError);
});

test("entrada a partir de outras telas e troca de unidade (página remonta): começa em Ativo; com a marca do menu, idem", () => {
  // Outras telas → /inventario e troca de unidade (<Outlet key={unidade}>) montam a página do zero.
  const aoMontar = initialInventoryStatusFilter(null);
  assert.equal(aoMontar, "ativo");
  assert.equal(inventoryStatusAfterNavigation(aoMontar, INVENTORY_MENU_NAV_STATE), "ativo");
  assert.equal(inventoryStatusAfterNavigation(aoMontar, null), "ativo");
});

// --- Ajuste 1: relatório "Quadros sem checklist" aberto pelo Inventário ----

test("relatório aberto pelo Inventário com o filtro padrão Ativo: abre em 'Todos Status' (ativo + manutenção)", () => {
  assert.equal(reportStatusFromInventory(DEFAULT_INVENTORY_STATUS_FILTER), "all");
});

test("relatório: os demais valores do Inventário passam sem mudança (como antes)", () => {
  // Manutenção continua herdada; "operacionais", "inativo" e "all" o próprio
  // relatório já converte em "Todos Status" (PanelsWithoutChecklistDialog, sem alteração).
  assert.equal(reportStatusFromInventory("manutencao"), "manutencao");
  assert.equal(reportStatusFromInventory(OPERATIONAL_FILTER), OPERATIONAL_FILTER);
  assert.equal(reportStatusFromInventory("inativo"), "inativo");
  assert.equal(reportStatusFromInventory("all"), "all");
});
