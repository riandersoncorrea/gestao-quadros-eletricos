import React, { useState, useMemo } from "react";
import { ElectricalPanel, fetchHierarchy } from "@/services/panelService";
import { appUrl } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserRole } from "@/hooks/useUserRole";
import { useUnitScope } from "@/hooks/useUnitScope";
import { ReadOnlyActionButton, panelCreationMessage } from "@/components/unit/UnitScopeNotices";
import { unitFileName } from "@/domain/unitScope";
import { OPERATIONAL_FILTER, matchesPanelStatusFilter } from "@/domain/panelStatus";
import { initialInventoryStatusFilter, inventoryStatusAfterNavigation, reportStatusFromInventory } from "@/domain/inventoryFilters";
import { format, parseISO } from "date-fns";
import {
  Plus, Search, Zap, MapPin, Calendar, Eye, Pencil, Trash2, QrCode, FileSpreadsheet, ClipboardX
} from "lucide-react";
import { toast } from "sonner";
import QRCodeGenerator from "@/components/panels/QRCodeGenerator";
import PanelsWithoutChecklistDialog from "@/components/panels/PanelsWithoutChecklistDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

const YES_NO = (v) => (v ? "Sim" : "Não");

const STATUS_STYLE = {
  ativo: "bg-secondary/15 text-secondary border-secondary/20",
  inativo: "bg-muted text-muted-foreground border-border",
  manutencao: "bg-amber-100 text-amber-800 border-amber-200",
};
const STATUS_LABEL = { ativo: "Ativo", inativo: "Inativo", manutencao: "Manutenção" };

const DIAGRAM_STYLE = {
  atualizado: "bg-secondary/15 text-secondary",
  desatualizado: "bg-amber-100 text-amber-800",
  inexistente: "bg-destructive/10 text-destructive",
};
const DIAGRAM_LABEL = { atualizado: "Unifilar OK", desatualizado: "Desatualizado", inexistente: "Sem Unifilar" };

const TYPE_LABEL = { QDL: "QDL", QDF: "QDF", QDC: "QDC", QGBT: "QGBT", QTA: "QTA", QF: "QF", outro: "Outro" };

const CRITICALITY_STYLE = {
  A: "bg-destructive/10 text-destructive border-destructive/20",
  B: "bg-amber-100 text-amber-800 border-amber-200",
  C: "bg-primary/10 text-primary border-primary/20",
  D: "bg-muted text-muted-foreground border-border",
};

function healthStyle(hi) {
  if (hi == null) return "bg-muted text-muted-foreground border-border";
  if (hi >= 80) return "bg-secondary/15 text-secondary border-secondary/20";
  if (hi >= 50) return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-destructive/10 text-destructive border-destructive/20";
}

export default function InventoryList() {
  const role = useUserRole();
  // Unidade somente leitura (EFC nesta etapa): sem cadastrar/editar/excluir.
  const { canWrite, canCreatePanels, activeUnit } = useUnitScope();
  const canEdit = role.canEdit && canWrite;
  // Quadro novo pela tela só em unidade com site; a EFC cadastra por planilha.
  const canCreate = role.canEdit && canCreatePanels;
  const canDelete = role.canDelete && canWrite;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  // Abre sempre em "Ativo" (domain/inventoryFilters.js). Estado só desta
  // página, sem persistência: sair e voltar, trocar de unidade ou recarregar
  // remonta a página e o filtro volta a "Ativo". Exceção:
  // ?status=operacionais (card "Quadros críticos" do Dashboard) abre em
  // ativos + manutenção, para a lista bater com o card.
  const [statusFilter, setStatusFilter] = useState(() => initialInventoryStatusFilter(searchParams.get("status")));
  // Clique em "Inventário" no menu estando já nesta página: a página não
  // remonta, então a marca de navegação do menu volta o status a "Ativo"
  // (os filtros de saúde e criticidade já voltam sozinhos, pois vêm da URL).
  const location = useLocation();
  React.useEffect(() => {
    setStatusFilter((current) => inventoryStatusAfterNavigation(current, location.state));
  }, [location.key, location.state]);
  const [localidadeFilter, setLocalidadeFilter] = useState("all");
  const [qrPanel, setQrPanel] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [noChecklistOpen, setNoChecklistOpen] = useState(false);

  const healthFilter = searchParams.get("health") || "all";  // bom | atencao | critico
  const critFilter = searchParams.get("crit") || "all";       // A | B | C | D
  const setParam = (key, val) => setSearchParams((sp) => {
    if (val === "all") sp.delete(key); else sp.set(key, val);
    return sp;
  }, { replace: true });
  const bandOf = (hi) => hi == null ? "sem" : hi >= 80 ? "bom" : hi >= 50 ? "atencao" : "critico";

  const { data: panels = [], isLoading } = useQuery({
    queryKey: ["panels"],
    queryFn: () => ElectricalPanel.list("-created_date"),
  });

  const { data: hierarchy } = useQuery({
    queryKey: ["hierarchy"],
    queryFn: fetchHierarchy,
  });

  const { locName, locaName, subName, localidades } = useMemo(() => {
    const localidades = hierarchy?.localidades || [];
    return {
      localidades,
      locName: new Map(localidades.map((l) => [l.id, l.nome])),
      locaName: new Map((hierarchy?.locais || []).map((l) => [l.id, l.nome])),
      subName: new Map((hierarchy?.sublocais || []).map((s) => [s.id, s.nome])),
    };
  }, [hierarchy]);

  const deleteMutation = useMutation({
    mutationFn: (id) => ElectricalPanel.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["panels"] });
      toast.success("Quadro removido do inventário");
      setDeleteId(null);
    },
  });

  const filtered = panels.filter(p => {
    const s = search.toLowerCase();
    const hay = [
      p.tag, p.name, p.nomenclatura_oficial, p.installation_location, p.location_room,
      p.sap_functional_location, p.sap_equipment_number,
      locName.get(p.localidade_id), locaName.get(p.local_id), subName.get(p.sublocal_id),
    ].filter(Boolean).join(" ").toLowerCase();
    const matchSearch = !s || hay.includes(s);
    const matchStatus = matchesPanelStatusFilter(p, statusFilter);
    const matchLocalidade = localidadeFilter === "all" || p.localidade_id === localidadeFilter;
    const matchHealth = healthFilter === "all" || bandOf(p.health_index) === healthFilter;
    const matchCrit = critFilter === "all" || p.criticality === critFilter;
    return matchSearch && matchStatus && matchLocalidade && matchHealth && matchCrit;
  });

  const PAGE_SIZE = 40;
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageStart = page * PAGE_SIZE;
  const pageItems = filtered.slice(pageStart, pageStart + PAGE_SIZE);
  React.useEffect(() => { setPage(0); }, [search, statusFilter, localidadeFilter, healthFilter, critFilter]);

  // xlsx é uma biblioteca grande usada só por este botão — carregada sob
  // demanda no clique, em vez de no carregamento da página inteira.
  const exportExcel = async () => {
    const XLSX = await import("xlsx");
    const rows = panels.map(p => ({
      "Tag": p.tag || "",
      "Nome Descritivo": p.name || "",
      "Nomenclatura Oficial": p.nomenclatura_oficial || "",
      "Criticidade": p.criticality || "",
      "Tipo de Quadro": p.panel_type === "outro" ? (p.panel_type_custom || "Outro") : (p.panel_type || ""),
      "Status Operacional": STATUS_LABEL[p.status] || p.status || "",
      "Engenheiro Responsável": p.responsible_engineer || "",
      "Site": p.site || "",
      "Localidade": locName.get(p.localidade_id) || "",
      "Local (Prédio)": locaName.get(p.local_id) || "",
      "Sublocal": subName.get(p.sublocal_id) || "",
      "Andar / Pavimento": p.location_floor || "",
      "Coordenada (referência)": p.coordinate || "",
      "Latitude": p.latitude ?? "",
      "Longitude": p.longitude ?? "",
      "Tensão Nominal": p.voltage_nominal || "",
      "Corrente Nominal": p.current_nominal || "",
      "Frequência": p.frequency_hz || "",
      "Alimentação": p.power_supply || "",
      "Tipo de Disjuntor Geral": p.main_breaker_type || "",
      "Capacidade do Disjuntor": p.main_breaker_capacity || "",
      "Marca / Modelo Disjuntor": p.main_breaker_brand || "",
      "Fases": p.phases || "",
      "Número de Circuitos": p.circuit_count ?? "",
      "Possui DR": YES_NO(p.has_dr),
      "Possui DPS": YES_NO(p.has_dps),
      "Possui Aterramento": YES_NO(p.has_grounding),
      "Local de Instalação SAP": p.sap_functional_location || "",
      "Nº do Equipamento SAP": p.sap_equipment_number || "",
      "Status do Diagrama Unifilar": DIAGRAM_LABEL[p.diagram_status] || p.diagram_status || "",
      "Índice de Saúde": p.health_index ?? "",
      "Observações": p.notes || "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventário");
    XLSX.writeFile(wb, unitFileName("inventario_quadros", activeUnit, format(new Date(), "yyyy-MM-dd"), "xlsx"));
  };

  return (
    <div className="p-4 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Inventário de Quadros</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {panels.length} quadro{panels.length !== 1 ? "s" : ""} cadastrado{panels.length !== 1 ? "s" : ""} — base do processo de gerenciamento
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" className="gap-2" onClick={exportExcel} disabled={!panels.length}>
            <FileSpreadsheet className="h-4 w-4" />Exportar Excel
          </Button>
          <Button size="sm" variant="outline" className="gap-2" onClick={() => setNoChecklistOpen(true)}>
            <ClipboardX className="h-4 w-4" />Quadros sem checklist
          </Button>
          {canCreate && (
            <Link to="/inventario/novo">
              <Button size="sm" className="gap-2">
                <Plus className="h-4 w-4" />Cadastrar Quadro
              </Button>
            </Link>
          )}
          {role.canEdit && !canWrite && <ReadOnlyActionButton icon={Plus}>Cadastrar Quadro</ReadOnlyActionButton>}
          {role.canEdit && canWrite && !canCreatePanels && (
            <ReadOnlyActionButton icon={Plus} message={panelCreationMessage(activeUnit)}>Cadastrar Quadro</ReadOnlyActionButton>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar por tag, nome, setor..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={localidadeFilter} onValueChange={setLocalidadeFilter}>
          <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Localidade" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas Localidades</SelectItem>
            {localidades.map((l) => (
              <SelectItem key={l.id} value={l.id}>{l.nome}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos Status</SelectItem>
            <SelectItem value={OPERATIONAL_FILTER}>Ativos + manutenção</SelectItem>
            <SelectItem value="ativo">Ativo</SelectItem>
            <SelectItem value="manutencao">Manutenção</SelectItem>
            <SelectItem value="inativo">Inativo</SelectItem>
          </SelectContent>
        </Select>
        <Select value={healthFilter} onValueChange={(v) => setParam("health", v)}>
          <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="Índice de Saúde" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todo Índice de Saúde</SelectItem>
            <SelectItem value="bom">Bom (≥ 80)</SelectItem>
            <SelectItem value="atencao">Atenção (50–79)</SelectItem>
            <SelectItem value="critico">Crítico (&lt; 50)</SelectItem>
          </SelectContent>
        </Select>
        <Select value={critFilter} onValueChange={(v) => setParam("crit", v)}>
          <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Criticidade" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toda criticidade</SelectItem>
            {["A", "B", "C", "D"].map((c) => <SelectItem key={c} value={c}>Crit. {c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}</div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-3">
            <Zap className="h-10 w-10 text-muted-foreground/30" />
            <p className="text-muted-foreground text-sm">
              {/* Pelo total carregado, não pelos filtros: com o filtro
                  padrão "Ativo", inventário vazio ainda é "nenhum quadro". */}
              {panels.length > 0 ? "Nenhum resultado encontrado" : "Nenhum quadro no inventário"}
            </p>
            {canCreate && panels.length === 0 && (
              <Link to="/inventario/novo"><Button size="sm" className="gap-2 mt-1"><Plus className="h-4 w-4" />Cadastrar primeiro quadro</Button></Link>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Mostrando {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, filtered.length)} de {filtered.length}
          </p>
          {pageItems.map(panel => (
            <Card key={panel.id} className="hover:shadow-md transition-shadow border-border/60 hover:border-primary/20">
              <CardContent className="p-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <Zap className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="font-mono text-xs font-bold text-primary">{panel.tag}</span>
                        <span className="font-semibold text-sm truncate">{panel.name}</span>
                        <Badge variant="outline" className={`text-xs ${STATUS_STYLE[panel.status]}`}>{STATUS_LABEL[panel.status]}</Badge>
                        {panel.criticality && (
                          <Badge variant="outline" className={`text-xs ${CRITICALITY_STYLE[panel.criticality]}`}>
                            Crit. {panel.criticality}
                          </Badge>
                        )}
                        {panel.health_index != null && (
                          <Badge variant="outline" className={`text-xs ${healthStyle(panel.health_index)}`}>
                            IS {Math.round(panel.health_index)}
                          </Badge>
                        )}
                        {panel.panel_type && <Badge variant="outline" className="text-xs">{TYPE_LABEL[panel.panel_type] || panel.panel_type}</Badge>}
                        {panel.diagram_status && (
                          <Badge variant="outline" className={`text-xs ${DIAGRAM_STYLE[panel.diagram_status]}`}>
                            {DIAGRAM_LABEL[panel.diagram_status]}
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {(() => {
                          const path = [
                            locName.get(panel.localidade_id),
                            locaName.get(panel.local_id),
                            subName.get(panel.sublocal_id),
                          ].filter(Boolean);
                          const parts = path.length
                            ? path
                            : [panel.installation_location, panel.location_room].filter(Boolean);
                          return parts.length ? (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {parts.join(" › ")}
                            </span>
                          ) : null;
                        })()}
                        {panel.voltage_nominal && <span><Zap className="h-3 w-3 inline mr-0.5" />{panel.voltage_nominal}</span>}
                        {panel.current_nominal && <span>{panel.current_nominal}</span>}
                        {panel.next_inspection_date && (
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            Próx. inspeção: {format(parseISO(panel.next_inspection_date), "dd/MM/yyyy")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setQrPanel(panel)} title="QR Code">
                      <QrCode className="h-4 w-4" />
                    </Button>
                    <Link to={`/quadro/${panel.id}`}>
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Ver detalhes">
                        <Eye className="h-4 w-4" />
                      </Button>
                    </Link>
                    {canEdit && (
                      <Link to={`/inventario/editar/${panel.id}`}>
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Editar">
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </Link>
                    )}
                    {canDelete && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:bg-destructive/10" onClick={() => setDeleteId(panel.id)} title="Excluir">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}

          {pageCount > 1 && (
            <div className="flex items-center justify-between pt-2 text-sm">
              <span className="text-muted-foreground">Página {page + 1} de {pageCount}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => { setPage(p => p - 1); window.scrollTo(0, 0); }}>Anterior</Button>
                <Button variant="outline" size="sm" disabled={page >= pageCount - 1} onClick={() => { setPage(p => p + 1); window.scrollTo(0, 0); }}>Próxima</Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* QR Code Dialog */}
      <Dialog open={!!qrPanel} onOpenChange={() => setQrPanel(null)}>
        <DialogContent className="max-w-xs text-center">
          <DialogHeader><DialogTitle>QR Code — {qrPanel?.tag}</DialogTitle></DialogHeader>
          <div className="flex flex-col items-center gap-3 py-2">
            <div className="p-4 bg-white rounded-xl border border-border shadow-sm">
              {qrPanel && <QRCodeGenerator value={`${appUrl}/quadro/${qrPanel.id}`} size={180} />}
            </div>
            <p className="text-xs text-muted-foreground">{qrPanel?.name}</p>
            <Button variant="outline" size="sm" onClick={() => {
              const url = `https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=${encodeURIComponent(`${appUrl}/quadro/${qrPanel?.id}`)}&color=0C2340&bgcolor=FFFFFF`;
              const a = document.createElement("a"); a.href = url; a.download = `QR_${qrPanel?.tag}.png`; a.click();
            }} className="gap-2 w-full">Baixar QR Code</Button>
          </div>
        </DialogContent>
      </Dialog>

      <PanelsWithoutChecklistDialog
        open={noChecklistOpen}
        onOpenChange={setNoChecklistOpen}
        hierarchy={hierarchy}
        initialFilters={{ localidadeId: localidadeFilter, status: reportStatusFromInventory(statusFilter) }}
      />

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Confirmar Exclusão</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Tem certeza que deseja remover este quadro do inventário? Esta ação não pode ser desfeita.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => deleteMutation.mutate(deleteId)} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending ? "Removendo..." : "Remover"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}