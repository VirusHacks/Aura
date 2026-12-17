import { describe, expect, it } from "vitest";
import { getAqiBand } from "@aura/lib/aqi";
import { CITIES } from "@aura/lib/cities/registry";
import { MUMBAI_ZONES } from "@aura/data/mumbai-zones";

describe("shared website code", () => {
  it("is importable from the app unchanged", () => {
    expect(getAqiBand(250).category).toBe("Poor");
    expect(MUMBAI_ZONES).toHaveLength(51);
    expect(CITIES.mumbai.name).toBe("Mumbai");
  });
});
