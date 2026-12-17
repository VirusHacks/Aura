import { describe, expect, it, vi } from "vitest";
import { memoryKv } from "./cache";
import { registerPush } from "./push";

const deps = (over: Partial<Parameters<typeof registerPush>[0]> = {}) => ({
  configured: true,
  signedIn: true,
  permitted: async () => true,
  deviceToken: async () => "fcm:token-1",
  deviceId: "android-abc",
  kv: memoryKv(),
  register: vi.fn(async () => undefined),
  ...over,
});

describe("push registration", () => {
  it("registers the phone's FCM token with the account", async () => {
    const d = deps();
    expect(await registerPush(d)).toBe("registered");
    expect(d.register).toHaveBeenCalledWith("android-abc", { token: "fcm:token-1", platform: "android", environment: "production" });
  });

  it("registers again only when the token changes", async () => {
    const d = deps();
    await registerPush(d);
    expect(await registerPush(d)).toBe("unchanged");
    expect(await registerPush({ ...d, deviceToken: async () => "fcm:token-2" })).toBe("registered");
    expect(d.register).toHaveBeenCalledTimes(2);
  });

  it("does nothing without Firebase, an account or permission", async () => {
    expect(await registerPush(deps({ configured: false }))).toBe("not-configured");
    expect(await registerPush(deps({ signedIn: false }))).toBe("signed-out");
    expect(await registerPush(deps({ permitted: async () => false }))).toBe("not-permitted");
  });

  it("tries again next time if the server refused", async () => {
    const d = deps({ register: vi.fn(async () => Promise.reject(new Error("503"))) });
    expect(await registerPush(d)).toBe("failed");
    expect(await d.kv.getItem("aura.push.token")).toBeNull();
  });
});
