import { describe, expect, it } from "vitest";
import { computeStatus, parseEnvelope, PEER_TIMEOUT_MS } from "@/events/bus";

const base = { id: "a-1", ts: 1, source: { role: "lab", tab: "a" } };

describe("communication bus", () => {
  it("accepts a valid speech message", () => {
    expect(parseEnvelope({ ...base, type: "KAI_SPEECH", payload: { text: "oi", emotion: "happy" } })?.type).toBe("KAI_SPEECH");
  });
  it("rejects messages with an unknown emotion or missing id", () => {
    expect(parseEnvelope({ ...base, type: "KAI_SPEECH", payload: { text: "oi", emotion: "angry" } })).toBeNull();
    expect(parseEnvelope({ type: "KAI_EMOTION", ts: 1, source: base.source, payload: { emotion: "idle" } })).toBeNull();
  });
  it("reports connected only while a peer was heard recently", () => {
    const peers = new Map([["b", { role: "overlay" as const, seen: 1000 }]]);
    expect(computeStatus(peers, 1000 + PEER_TIMEOUT_MS - 1, false)).toBe("connected");
    expect(computeStatus(peers, 1000 + PEER_TIMEOUT_MS + 1, false)).toBe("waiting");
    expect(computeStatus(peers, 1000, true)).toBe("error");
  });
});
