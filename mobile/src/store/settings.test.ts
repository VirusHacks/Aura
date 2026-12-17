import { describe, expect, it } from "vitest";
import { memoryKv } from "@/lib/cache";
import { createSettingsStore } from "./settings";

describe("settings store", () => {
  it("starts with the system appearance and the built-in API", async () => {
    const s = createSettingsStore({ kv: memoryKv(), defaultApiUrl: "https://api.example" });
    await s.getState().load();
    expect(s.getState()).toMatchObject({ appearance: "system", apiUrl: "https://api.example", apiOverride: null });
  });

  it("remembers the appearance and an API override across launches", async () => {
    const kv = memoryKv();
    const a = createSettingsStore({ kv, defaultApiUrl: "https://api.example" });
    await a.getState().setAppearance("dark");
    await a.getState().setApiOverride("http://10.0.2.2:8787/");
    const b = createSettingsStore({ kv, defaultApiUrl: "https://api.example" });
    await b.getState().load();
    expect(b.getState()).toMatchObject({ appearance: "dark", apiUrl: "http://10.0.2.2:8787", apiOverride: "http://10.0.2.2:8787" });
    await b.getState().setApiOverride(null);
    expect(b.getState().apiUrl).toBe("https://api.example");
  });
});
