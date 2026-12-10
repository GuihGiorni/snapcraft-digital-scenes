import { useServerFn } from "@tanstack/react-start";
import { useCallback, useRef, useState } from "react";
import { askKai } from "@/lib/kai.functions";
import type { KaiRequest, KaiResult } from "./types";

export const MIN_INTERVAL_MS = 2500;

/** Calls the server brain with a minimum gap between requests. */
export function useKaiBrain() {
  const ask = useServerFn(askKai);
  const last = useRef(0);
  const busy = useRef(false);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(
    async (req: KaiRequest): Promise<KaiResult> => {
      const wait = last.current + MIN_INTERVAL_MS - Date.now();
      if (busy.current || wait > 0) {
        const r: KaiResult = { ok: false, error: `Calma, o KAI ainda está processando. Espere ${Math.max(1, Math.ceil(wait / 1000))}s.` };
        setError(r.error);
        return r;
      }
      busy.current = true;
      last.current = Date.now();
      setThinking(true);
      setError(null);
      try {
        const r = await ask({ data: req });
        if (!r.ok) setError(r.error);
        return r;
      } catch {
        const r: KaiResult = { ok: false, error: "Sem conexão com o cérebro do KAI. Tente novamente." };
        setError(r.error);
        return r;
      } finally {
        busy.current = false;
        setThinking(false);
      }
    },
    [ask],
  );

  return { request, thinking, error };
}
