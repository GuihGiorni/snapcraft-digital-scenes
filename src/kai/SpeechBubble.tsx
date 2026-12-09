import { cn } from "@/lib/utils";

export function SpeechBubble({ text, speaking, className }: { text: string | null; speaking: boolean; className?: string }) {
  return (
    <div
      className={cn(
        "relative border-2 border-toxic bg-card px-4 py-3 text-card-foreground shadow-glow",
        !text && "opacity-40",
        className,
      )}
      aria-live="polite"
      data-testid="speech-bubble"
    >
      <div className="mb-1 flex items-center gap-2 font-display text-xs text-toxic">
        KAI-0
        <span className={cn("flex items-end gap-0.5", !speaking && "opacity-30")} aria-label={speaking ? "falando" : "em silêncio"}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={cn("w-1 bg-toxic", speaking ? "animate-pulse" : "")}
              style={{ height: 4 + i * 4, animationDelay: `${i * 120}ms` }}
            />
          ))}
        </span>
      </div>
      <p className="leading-snug">{text ?? "..."}</p>
    </div>
  );
}
