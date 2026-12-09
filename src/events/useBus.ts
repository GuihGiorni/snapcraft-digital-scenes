import { useCallback, useEffect, useRef, useState } from "react";
import { computeStatus, getHub, type BusEnvelope, type BusRole, type BusStatus, type BusType, type LogEntry, type Payload } from "./bus";

/** Joins the shared channel as `role` and listens for messages for the lifetime of the screen. */
export function useBus(role: BusRole, onMessage?: (m: BusEnvelope) => void) {
  const handler = useRef(onMessage);
  handler.current = onMessage;
  const [status, setStatus] = useState<BusStatus>("waiting");
  const [peers, setPeers] = useState<BusRole[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);

  useEffect(() => {
    const h = getHub();
    if (!h) return;
    h.role = role;
    const refresh = () => {
      const now = Date.now();
      setStatus(h.transportName === "none" ? "error" : computeStatus(h.peers, now, h.failed));
      setPeers([...h.peers.values()].filter((p) => now - p.seen < 6000).map((p) => p.role));
      setLog(h.log);
    };
    const offMsg = h.subscribe((m) => handler.current?.(m));
    const offChange = h.onChange(refresh);
    h.send("HEARTBEAT", {}, true);
    refresh();
    return () => { offMsg(); offChange(); };
  }, [role]);

  const send = useCallback(<T extends BusType>(type: T, payload: Payload<T>) => getHub()?.send(type, payload), []);
  return { send, status, peers, log, overlayOnline: peers.includes("overlay") };
}
