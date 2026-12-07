// Filtros da aba Inventário (só exibição: não muda a regra de elegibilidade
// de domain/panelStatus.js nem nenhum registro).
import { OPERATIONAL_FILTER } from "./panelStatus.js";

/**
 * Status com que o Inventário abre: "ativo", para todos os usuários e
 * unidades. Não é persistido: a cada entrada na aba (ou troca de unidade,
 * ou recarga da página) o filtro volta a este valor.
 */
export const DEFAULT_INVENTORY_STATUS_FILTER = "ativo";

/**
 * Valor inicial do filtro de status a partir de ?status= da URL. Só o link do
 * card "Quadros críticos" do Dashboard (?status=operacionais) muda o início,
 * para a lista bater com o card; qualquer outro valor (ou nenhum) abre em
 * "ativo".
 */
export function initialInventoryStatusFilter(statusParam) {
  return statusParam === OPERATIONAL_FILTER ? OPERATIONAL_FILTER : DEFAULT_INVENTORY_STATUS_FILTER;
}

/**
 * Marca de navegação enviada SÓ pelo item "Inventário" do menu lateral
 * (components/layout/AppLayout.jsx, campo `state` do NAV_ITEMS). Clicar no
 * menu estando já no Inventário não remonta a página; esta marca é o que
 * avisa a página para voltar o status a "Ativo". Serializável (vai para o
 * histórico do navegador).
 */
export const INVENTORY_MENU_NAV_STATE = Object.freeze({ inventoryMenu: true });

/** A navegação atual veio do item "Inventário" do menu? (`location.state`) */
export function isInventoryMenuNavigation(locationState) {
  return locationState?.inventoryMenu === true;
}

/**
 * Status do filtro depois de uma navegação dentro do Inventário: clique no
 * menu → "Ativo", qualquer que seja o atual (Inativo, Ativos + manutenção,
 * vindo do card "Quadros críticos"...). Outras navegações (ex.: filtros de
 * saúde/criticidade, que ficam na URL) não mexem no status.
 */
export function inventoryStatusAfterNavigation(currentStatus, locationState) {
  return isInventoryMenuNavigation(locationState) ? DEFAULT_INVENTORY_STATUS_FILTER : currentStatus;
}

/** "Todos" nos filtros — o mesmo FILTER_ALL de domain/panelsWithoutChecklistReport.js. */
const FILTER_ALL = "all";

/**
 * Status com que o relatório "Quadros sem checklist" abre a partir do
 * Inventário. O relatório só lista quadros elegíveis (ativo e manutenção;
 * inativo nunca entra — services/checklistCoverageService.js), e o seu
 * "Todos Status" é exatamente ativo + manutenção. O "Ativo" do Inventário é o
 * filtro padrão, não uma escolha do usuário, então abre o relatório em
 * "Todos Status" (ativo + manutenção). Os demais valores seguem como antes:
 * "manutencao" é herdado; "operacionais", "inativo" e "all" já viravam
 * "Todos Status" no próprio relatório. Dentro do relatório o usuário continua
 * podendo trocar o filtro.
 */
export function reportStatusFromInventory(inventoryStatus) {
  return inventoryStatus === DEFAULT_INVENTORY_STATUS_FILTER ? FILTER_ALL : inventoryStatus;
}
