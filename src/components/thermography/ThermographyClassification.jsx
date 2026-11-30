import React from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { storedThermographyClassification } from "@/domain/thermographyPriority";

// Cores por prioridade (1 = mais urgente). Só apresentação: a regra está em
// src/domain/thermographyPriority.js.
const PRIORITY_TONE = {
  1: "bg-red-100 text-red-800 border-red-200",
  2: "bg-orange-100 text-orange-800 border-orange-200",
  3: "bg-amber-100 text-amber-800 border-amber-200",
  4: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

/** ΔT exato (já calculado em decimal pelo domínio), com vírgula. */
export function formatDeltaT(deltaT) {
  if (deltaT == null || !Number.isFinite(deltaT)) return "—";
  return `${deltaT.toLocaleString("pt-BR", { maximumFractionDigits: 6 })} °C`;
}

/**
 * Classificação de um ponto JÁ GRAVADO (detalhe da inspeção), só com o que
 * está no banco: Prioridade 1–4 dos pontos novos, ou a criticidade A/B/C/D
 * original dos registros antigos — nunca recalculada.
 */
export function StoredThermographyClassification({ row }) {
  const c = storedThermographyClassification(row);
  if (c.tipo === "prioridade") {
    return (
      <div className="space-y-0.5">
        <span className={cn("inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", PRIORITY_TONE[c.prioridade])}>
          Prioridade {c.prioridade} · {c.risco}
        </span>
        <p className="text-[11px] text-muted-foreground">{c.acaoLabel}</p>
      </div>
    );
  }
  if (c.tipo === "criticidade_legada") {
    return <span title="Classificação manual antiga (A/B/C/D), registrada antes da prioridade automática">Criticidade {c.criticidade} <span className="text-muted-foreground">(antiga)</span></span>;
  }
  return "—";
}

function ReadOnlyField({ label, children, className }) {
  return (
    <div className={cn("rounded-md border border-border bg-muted/40 px-3 py-2", className)}>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="text-sm font-medium">{children}</div>
    </div>
  );
}

/**
 * Bloco "Classificação automática" de um ponto de termografia: Prioridade,
 * Risco e Ação recomendada, somente leitura. Recebe o resultado de
 * classifyThermographyPoint() — não decide nada sozinho.
 */
export default function ThermographyClassification({ result }) {
  return (
    <section aria-label="Classificação automática" className="space-y-1.5">
      <p className="flex items-center gap-1 text-xs font-semibold text-foreground">
        Classificação automática
        <Lock className="h-3 w-3 text-muted-foreground" aria-label="calculada pelo sistema" />
      </p>
      {result.classificado ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <ReadOnlyField label="Prioridade">
            <span className={cn("inline-block rounded-full border px-2 py-0.5 text-xs font-semibold", PRIORITY_TONE[result.prioridade])}>
              Prioridade {result.prioridade}
            </span>
          </ReadOnlyField>
          <ReadOnlyField label="Risco">{result.risco}</ReadOnlyField>
          <ReadOnlyField label="Ação recomendada">
            <span className={cn(!result.acao && "text-muted-foreground font-normal")}>{result.acaoLabel}</span>
          </ReadOnlyField>
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Não classificado.</span> {result.mensagem}
        </p>
      )}
    </section>
  );
}
