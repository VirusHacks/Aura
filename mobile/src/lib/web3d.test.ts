import { describe, expect, it } from "vitest";
import { cityFromPath, isInsideSite, mapUrl, webBase } from "./web3d";

const SITE = "https://aura.example.com";

describe("3D screen helpers", () => {
  it("opens the city's 3D map page on the website", () => {
    expect(mapUrl(SITE, "delhi")).toBe(`${SITE}/map`);
    expect(mapUrl(`${SITE}/`, "mumbai")).toBe(`${SITE}/map/mumbai`);
  });

  it("reads the city back when the page switches city itself", () => {
    expect(cityFromPath("/map")).toBe("delhi");
    expect(cityFromPath("/map/")).toBe("delhi");
    expect(cityFromPath("/map/mumbai")).toBe("mumbai");
    expect(cityFromPath("/")).toBeNull();
    expect(cityFromPath("/map/pune")).toBeNull();
  });

  it("keeps the website's own pages inside the screen and sends other links to the browser", () => {
    expect(isInsideSite(`${SITE}/map/mumbai?x=1`, SITE)).toBe(true);
    expect(isInsideSite("https://www.openstreetmap.org/copyright", SITE)).toBe(false);
    expect(isInsideSite("about:blank", SITE)).toBe(true);
  });

  it("uses the server's website address, reachable from the emulator, else the production site", () => {
    const fallback = "https://prod.example";
    expect(webBase("https://site.example/", fallback)).toBe("https://site.example");
    expect(webBase("http://localhost:3000", fallback)).toBe("http://10.0.2.2:3000");
    expect(webBase(null, fallback)).toBe(fallback);
    expect(webBase("not a url", fallback)).toBe(fallback);
  });
});
