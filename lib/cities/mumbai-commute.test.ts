import { describe, expect, it } from "vitest";
import { MUMBAI_ZONE_LINKS, MUMBAI_ZONE_WORLD } from "../../data/mumbai-commute";
import { MUMBAI_ZONES } from "../../data/mumbai-zones";

const ids = MUMBAI_ZONES.map((z) => z.id);

describe("Mumbai commute geography", () => {
  it("has a world position and radius for every Mumbai zone", () => {
    expect(new Set(Object.keys(MUMBAI_ZONE_WORLD))).toEqual(new Set(ids));
    expect(ids).toHaveLength(51);
    for (const id of ids) expect(MUMBAI_ZONE_WORLD[id].radius).toBeGreaterThan(0);
  });

  it("links only known zones, once each, never to themselves", () => {
    const seen = new Set<string>();
    for (const [a, b] of MUMBAI_ZONE_LINKS) {
      expect(ids).toContain(a);
      expect(ids).toContain(b);
      expect(a).not.toBe(b);
      const key = [a, b].sort().join("|");
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it("connects every zone", () => {
    const adj = new Map<string, string[]>();
    for (const [a, b] of MUMBAI_ZONE_LINKS) {
      adj.set(a, [...(adj.get(a) ?? []), b]);
      adj.set(b, [...(adj.get(b) ?? []), a]);
    }
    const reached = new Set([ids[0]]);
    const queue = [ids[0]];
    while (queue.length)
      for (const n of adj.get(queue.shift()!) ?? [])
        if (!reached.has(n)) {
          reached.add(n);
          queue.push(n);
        }
    expect(reached.size).toBe(51);
  });
});
