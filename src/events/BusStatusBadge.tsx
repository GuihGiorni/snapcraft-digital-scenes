import { useState } from "react";
import { cn } from "@/lib/utils";
import type { BusStatus, LogEntry } from "./bus";

const LABEL: Record<BusStatus, string> = { connected: "Conectado", waiting: "Aguardando conexão", error: "Falha de comunicação" };
const DOT: Record<BusStatus, string> = { connected: "bg-toxic", waiting: "bg-alert", error: "bg-danger" };

export function BusStatusBadge({ status, peers, log, className }: { status: BusStatus; peers: string[]; log?: LogEntry[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const names = [...new Set(peers)].map((p) => ({ lab: "laboratório", admin: "painel", overlay: "overlay" })[p] ?? p);
  return (
    <div className={cn("text-xs", className)} data-testid="bus-status" data-status={status}>
      <button type="button" className="flex items-center gap-2" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={cn("inline-block h-2 w-2 rounded-full", DOT[status])} />
        <span>{LABEL[status]}{status === "connected" && names.length > 0 ? ` (${names.join(", ")})` : ""}</span>
      </button>
      {open && log && (
        <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto border border-border bg-background p-2 font-mono text-[11px]">
          {log.length === 0 && <li className="text-muted-foreground">Nenhuma mensagem ainda.</li>}
          {[...log].reverse().map((e, i) => (
            <li key={i} className={e.dir === "err" ? "text-danger" : e.dir === "in" ? "text-toxic" : ""}>
              {new Date(e.at).toLocaleTimeString()} {e.dir === "out" ? "→" : e.dir === "in" ? "←" : "!"} {e.type}{e.note ? ` (${e.note})` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
