import type { SurvivalStats } from "@/events/bus";

const ROWS: { key: keyof SurvivalStats; label: string; color: string }[] = [
  { key: "health", label: "VIDA", color: "var(--danger)" },
  { key: "hunger", label: "FOME", color: "var(--alert)" },
  { key: "thirst", label: "SEDE", color: "var(--water)" },
  { key: "survival", label: "SOBREVIVÊNCIA", color: "var(--toxic)" },
];

export function StatBars({ stats, demo }: { stats: SurvivalStats; demo: boolean }) {
  return (
    <div className="space-y-3">
      {ROWS.map((r) => (
        <div key={r.key}>
          <div className="flex justify-between font-display text-[22px]">
            <span>{r.label}</span>
            <span>{Math.round(stats[r.key])}</span>
          </div>
          <div className="h-5 border-2 border-border bg-background">
            <div className="h-full" style={{ width: `${Math.max(0, Math.min(100, stats[r.key]))}%`, background: r.color }} />
          </div>
        </div>
      ))}
      {demo && <p className="text-[18px] text-muted-foreground">Valores de demonstração — o motor do jogo ainda não está ligado.</p>}
    </div>
  );
}
