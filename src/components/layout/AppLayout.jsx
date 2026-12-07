
import React, { useState } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { countPendingUsers } from "@/services/userService";
import {
  LayoutDashboard,
  Map,
  ClipboardList,
  ClipboardCheck,
  QrCode,
  Menu,
  X,
  LogOut,
  ChevronRight,
  BookOpen,
  Users,
  Gauge,
  FileWarning,
  ListChecks,
  ShieldCheck,
  ShieldAlert,
  Sparkles
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import logoSistema from "@/assets/logo-sistema.png";
import logoGerencia from "@/assets/sao-luis-efc-logo.png";
import { ROLE_LABEL, roleCanSee } from "@/auth/roles";
import { UnitScopeProvider, useUnitScope } from "@/hooks/useUnitScope";
import { UnitSelector, ReadOnlyUnitBanner } from "@/components/unit/UnitSelector";
import { INVENTORY_MENU_NAV_STATE } from "@/domain/inventoryFilters";

const NAV_ITEMS = [
  { path: "/", icon: LayoutDashboard, label: "Painel", roles: ["admin", "viewer"] },
  { path: "/mapa", icon: Map, label: "Mapa", roles: ["admin", "editor", "viewer"] },
  { path: "/inventario", icon: ClipboardList, label: "Inventário", roles: ["admin", "editor", "viewer"], state: INVENTORY_MENU_NAV_STATE },
  { path: "/inspecoes", icon: ClipboardCheck, label: "Checklists", roles: ["admin", "editor", "viewer"] },
  { path: "/nao-conformidades", icon: FileWarning, label: "Não Conformidades", roles: ["admin", "viewer", "inspetor"] },
  { path: "/acoes", icon: ListChecks, label: "Ações", roles: ["admin", "viewer", "inspetor"] },
  { path: "/analise-inteligente", icon: Sparkles, label: "Análise Inteligente", roles: ["admin", "viewer"] },
  { path: "/risco-interdicao", icon: ShieldAlert, label: "Risco de Interdição", roles: ["admin"] },
  { path: "/qrcode", icon: QrCode, label: "QR Codes", roles: ["admin"] },
  { path: "/informacoes", icon: BookOpen, label: "Informações", roles: ["admin", "editor", "viewer"] },
  { path: "/config/indice-saude", icon: Gauge, label: "Índice de Saúde", roles: ["admin"] },
  { path: "/auditoria", icon: ShieldCheck, label: "Auditoria", roles: ["admin"] },
  { path: "/usuarios", icon: Users, label: "Usuários", roles: ["admin"] },
];

// A unidade operacional ativa (São Luís por padrão) é definida antes de
// qualquer página renderizar — ver src/hooks/useUnitScope.jsx.
export default function AppLayout() {
  return (
    <UnitScopeProvider>
      <AppLayoutContent />
    </UnitScopeProvider>
  );
}

function AppLayoutContent() {
  const { user, logout } = useAuth();
  const { activeUnit } = useUnitScope();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const userRole = user?.role || "viewer";

  // Uma única lista: o Inspetor herda as abas do Editor (roleCanSee), sem
  // duplicar itens e mantendo a ordem de NAV_ITEMS.
  const filteredNav = NAV_ITEMS.filter((item) => roleCanSee(item.roles, userRole));

  const { data: pendingCount = 0 } = useQuery({
    queryKey: ["pending-users-count"],
    queryFn: countPendingUsers,
    enabled: userRole === "admin",
    refetchInterval: 60000,
  });

  const roleLabel = ROLE_LABEL;

  const roleBadgeColor = {
    admin: "bg-primary/15 text-primary",
    editor: "bg-secondary/15 text-secondary",
    viewer: "bg-accent/15 text-accent-foreground",
    inspetor: "bg-amber-100 text-amber-800",
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background print:block print:h-auto print:overflow-visible">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-sidebar border-r border-sidebar-border print:hidden">
        <div className="p-5 border-b border-sidebar-border">
          <div className="flex items-center gap-3">
            <img src={logoSistema} alt="" className="h-10 w-10 object-contain shrink-0" />
            <div>
              <h1 className="text-xs font-bold text-sidebar-foreground tracking-tight leading-tight">
                Gestão de Quadros Elétricos
              </h1>
              <p className="text-[10px] text-sidebar-foreground/50 leading-tight">Serv. Operacionais · São Luís EFC</p>
            </div>
          </div>
          <UnitSelector className="mt-3 w-full" />
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {filteredNav.map((item) => {
            const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + "/");
            return (
              <Link
                key={item.path}
                to={item.path}
                state={item.state}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200",
                  isActive
                    ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-lg shadow-sidebar-primary/25"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {item.label}
                {item.path === "/usuarios" && pendingCount > 0 && (
                  <span className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-destructive text-destructive-foreground">
                    {pendingCount}
                  </span>
                )}
                {isActive && item.path !== "/usuarios" && <ChevronRight className="h-3 w-3 ml-auto" />}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-sidebar-border">
          <Link
            to="/perfil"
            className="flex items-center gap-3 mb-3 -mx-1 px-1 py-1 rounded-lg cursor-pointer hover:bg-sidebar-accent transition-colors group"
          >
            <Avatar className="h-8 w-8">
              <AvatarImage src={user?.avatar_url || undefined} alt={user?.full_name || user?.email} />
              <AvatarFallback className="bg-sidebar-primary/20 text-xs font-bold text-sidebar-primary">
                {(user?.full_name || user?.email || "U")[0].toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-sidebar-foreground truncate group-hover:underline">
                {user?.full_name || user?.email}
              </p>
              <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-medium", roleBadgeColor[userRole])}>
                {roleLabel[userRole]}
              </span>
            </div>
            <ChevronRight className="h-3.5 w-3.5 text-sidebar-foreground/30 group-hover:text-sidebar-foreground/60 shrink-0" />
          </Link>
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent text-xs"
            onClick={() => logout()}
          >
            <LogOut className="h-3 w-3 mr-2" />
            Sair
          </Button>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="flex flex-col flex-1 overflow-hidden print:flex-none print:overflow-visible">
        <header className="lg:hidden flex items-center justify-between px-4 h-14 bg-card border-b border-border print:hidden">
          <div className="flex items-center gap-2">
            <img src={logoSistema} alt="" className="h-7 w-7 object-contain shrink-0" />
            <span className="text-sm font-bold">Quadros Elétricos</span>
          </div>
          <div className="flex items-center gap-3">
            <img src={logoGerencia} alt="Gerência de Serviços Operacionais — São Luís EFC" className="h-7 w-auto object-contain" />
            <Button variant="ghost" size="icon" onClick={() => setMobileOpen(!mobileOpen)}>
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </header>
        <div className="lg:hidden px-4 py-2 bg-card border-b border-border print:hidden">
          <UnitSelector tone="content" className="w-full" />
        </div>


        {/* Mobile Nav Overlay */}
        {mobileOpen && (
          <div className="lg:hidden absolute inset-0 z-50 bg-background/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)}>
            <div className="absolute left-0 top-0 bottom-0 w-64 bg-sidebar shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="p-5 border-b border-sidebar-border flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <img src={logoSistema} alt="" className="h-7 w-7 object-contain shrink-0" />
                  <span className="text-sm font-bold text-sidebar-foreground">Menu</span>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} className="text-sidebar-foreground">
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <nav className="p-3 space-y-1 overflow-y-auto">
                {filteredNav.map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    state={item.state}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                      location.pathname === item.path
                        ? "bg-sidebar-primary text-sidebar-primary-foreground"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent"
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                    {item.label}
                    {item.path === "/usuarios" && pendingCount > 0 && (
                      <span className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-destructive text-destructive-foreground">
                        {pendingCount}
                      </span>
                    )}
                  </Link>
                ))}
              </nav>
              <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-sidebar-border">
                <Link
                  to="/perfil"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3 mb-3 -mx-1 px-1 py-1 rounded-lg cursor-pointer hover:bg-sidebar-accent transition-colors"
                >
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={user?.avatar_url || undefined} alt={user?.full_name || user?.email} />
                    <AvatarFallback className="bg-sidebar-primary/20 text-xs font-bold text-sidebar-primary">
                      {(user?.full_name || user?.email || "U")[0].toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-sidebar-foreground truncate">
                      {user?.full_name || user?.email}
                    </p>
                    <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-medium", roleBadgeColor[userRole])}>
                      {roleLabel[userRole]}
                    </span>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-sidebar-foreground/30 shrink-0" />
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-sidebar-foreground/50 text-xs"
                  onClick={() => logout()}
                >
                  <LogOut className="h-3 w-3 mr-2" />
                  Sair
                </Button>
              </div>
            </div>
          </div>
        )}
        {/* Desktop: o cabeçalho de cada página (título, subtítulo e ações)
            divide a mesma faixa superior com a marca da Gerência e com a
            logo do topo do sidebar. A marca é um float à direita no início
            do conteúdo: a linha de cabeçalho das páginas (flex, que cria
            seu próprio contexto de formatação) encolhe para não passar por
            baixo dela, e o restante do conteúdo segue com a largura toda.
            O padding superior das páginas é padronizado aqui (20px, o mesmo
            do topo do sidebar), sem ajustes em cada página. */}
        <ReadOnlyUnitBanner />
        <main className="flex-1 overflow-auto print:overflow-visible print:h-auto lg:[&>div]:pt-5">
          <img
            src={logoGerencia}
            alt="Gerência de Serviços Operacionais — São Luís EFC"
            className="hidden lg:block float-right h-10 w-auto object-contain mt-5 mr-6 ml-4 print:hidden"
          />
          {/* key: trocar de unidade remonta a página (filtros e estado local
              não carregam ids da unidade anterior). */}
          <Outlet key={activeUnit.id} />
        </main>
      </div>
    </div>
  );
}