import { Button } from "@/components/ui/button";
import type { QueueState } from "./speech-queue";

interface Props {
  state: QueueState;
  onSkip: () => void;
  onClear: () => void;
  onPause: (p: boolean) => void;
}

export function QueueControls({ state, onSkip, onClear, onPause }: Props) {
  return (
    <div className="space-y-2 text-sm">
      <p>
        Estado: <strong className="text-toxic">{state.speaking ? "falando" : state.paused ? "pausado" : "parado"}</strong> · Na fila: {state.pending.length}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onSkip} disabled={!state.speaking}>Interromper fala</Button>
        <Button size="sm" variant="secondary" onClick={onClear} disabled={!state.speaking && state.pending.length === 0}>Limpar fila</Button>
        <Button size="sm" variant="secondary" onClick={() => onPause(!state.paused)}>{state.paused ? "Retomar fila" : "Pausar fila"}</Button>
      </div>
      {state.pending.length > 0 && (
        <ol className="list-decimal pl-5 text-muted-foreground">
          {state.pending.map((p) => <li key={p.id}>{p.text}</li>)}
        </ol>
      )}
    </div>
  );
}
