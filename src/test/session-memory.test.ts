import { describe, expect, it } from "vitest";
import { addMemory, applyViewerEvent, MAX_MEMORY } from "@/kai/session-memory";

describe("session memory", () => {
  it("counts help and sabotage per viewer", () => {
    let v = applyViewerEvent([], { type: "viewer_help", viewer: "Ana", at: 1 });
    v = applyViewerEvent(v, { type: "viewer_sabotage", viewer: "ana", at: 2 });
    expect(v).toEqual([{ name: "Ana", helps: 1, sabotages: 1 }]);
  });
  it("caps memory size", () => {
    let m: string[] = [];
    for (let i = 0; i < 30; i++) m = addMemory(m, `fato ${i}`);
    expect(m).toHaveLength(MAX_MEMORY);
    expect(m.at(-1)).toBe("fato 29");
  });
});
