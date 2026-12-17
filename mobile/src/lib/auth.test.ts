import { describe, expect, it } from "vitest";
import { type SecretStore, authModeFrom, createAuth } from "./auth";

const REGION = "ap-south-1";
const COGNITO = `https://cognito-idp.${REGION}.amazonaws.com/`;

/** A JWT-shaped id token carrying an email claim (signature not checked by the app). */
const idToken = (email: string) => `h.${btoa(JSON.stringify({ email, sub: "u1" })).replace(/=+$/, "")}.s`;

function memorySecrets(): SecretStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, set: async (k, v) => void data.set(k, v), remove: async (k) => void data.delete(k) };
}

function cognitoServer(handle: (target: string, body: Record<string, unknown>) => [number, unknown]) {
  const calls: { url: string; target: string; body: Record<string, unknown> }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const target = String(new Headers(init?.headers).get("x-amz-target")).replace("AWSCognitoIdentityProviderService.", "");
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ url: String(input), target, body });
    const [status, json] = handle(target, body);
    return new Response(JSON.stringify(json), { status });
  }) as typeof fetch;
  return { fn, calls };
}

const tokens = (access: string, refresh?: string) => ({ AuthenticationResult: { AccessToken: access, IdToken: idToken("asha@example.com"), ExpiresIn: 3600, ...(refresh ? { RefreshToken: refresh } : {}) } });
const mode = { kind: "cognito" as const, region: REGION, clientId: "android-client" };

describe("auth mode from client config", () => {
  it("uses the Android client, the iPhone client before the Android one is deployed, and the dev server without Cognito", () => {
    const cfg = (androidClientId: string, userPoolId = "pool") => ({ region: REGION, cognito: { userPoolId, webClientId: "w", iosClientId: "ios", watchClientId: "wt", androidClientId } });
    expect(authModeFrom(cfg("android"), "https://api")).toEqual({ kind: "cognito", region: REGION, clientId: "android" });
    expect(authModeFrom({ ...cfg(""), cognito: { ...cfg("").cognito, androidClientId: undefined as unknown as string } }, "https://api")).toEqual({ kind: "cognito", region: REGION, clientId: "ios" });
    expect(authModeFrom(cfg("", ""), "http://10.0.2.2:8787")).toEqual({ kind: "dev", apiUrl: "http://10.0.2.2:8787" });
  });
});

describe("auth", () => {
  it("signs in with email and password, keeps the refresh token secret and knows the email", async () => {
    const s = cognitoServer(() => [200, tokens("a1", "r1")]);
    const secrets = memorySecrets();
    const auth = createAuth({ mode: async () => mode, fetchFn: s.fn, secrets, now: () => 0 });
    const session = await auth.signIn(" Asha@Example.com ", "Secret-pass-1");
    expect(s.calls[0]).toMatchObject({ url: COGNITO, target: "InitiateAuth", body: { AuthFlow: "USER_PASSWORD_AUTH", ClientId: "android-client", AuthParameters: { USERNAME: "asha@example.com", PASSWORD: "Secret-pass-1" } } });
    expect(session.email).toBe("asha@example.com");
    expect(secrets.data.get("aura.refresh")).toBe("r1");
    expect(await auth.accessToken()).toBe("a1");
  });

  it("says what went wrong in plain words", async () => {
    const s = cognitoServer(() => [400, { __type: "NotAuthorizedException", message: "Incorrect username or password." }]);
    const auth = createAuth({ mode: async () => mode, fetchFn: s.fn, secrets: memorySecrets(), now: () => 0 });
    await expect(auth.signIn("a@b.co", "x")).rejects.toThrow("Incorrect email or password.");
  });

  it("refreshes an expired access token with the stored refresh token", async () => {
    let clock = 0;
    const s = cognitoServer((target, body) => (target === "InitiateAuth" && body.AuthFlow === "REFRESH_TOKEN_AUTH" ? [200, tokens("a2")] : [200, tokens("a1", "r1")]));
    const auth = createAuth({ mode: async () => mode, fetchFn: s.fn, secrets: memorySecrets(), now: () => clock });
    await auth.signIn("a@b.co", "pw");
    clock = 3600_000;
    expect(await auth.accessToken()).toBe("a2");
    expect(s.calls[1].body).toMatchObject({ AuthFlow: "REFRESH_TOKEN_AUTH", AuthParameters: { REFRESH_TOKEN: "r1" } });
  });

  it("restores a session from the stored refresh token, and signs out when it is no longer valid", async () => {
    const secrets = memorySecrets();
    await secrets.set("aura.refresh", "r1");
    const ok = createAuth({ mode: async () => mode, fetchFn: cognitoServer(() => [200, tokens("a3")]).fn, secrets, now: () => 0 });
    expect((await ok.restore())?.email).toBe("asha@example.com");

    const revoked = createAuth({ mode: async () => mode, fetchFn: cognitoServer(() => [400, { __type: "NotAuthorizedException" }]).fn, secrets, now: () => 0 });
    expect(await revoked.restore()).toBeNull();
    expect(secrets.data.has("aura.refresh")).toBe(false);
    expect(await revoked.accessToken()).toBeNull();
  });

  it("creates an account and confirms it with the emailed code", async () => {
    const s = cognitoServer(() => [200, {}]);
    const auth = createAuth({ mode: async () => mode, fetchFn: s.fn, secrets: memorySecrets(), now: () => 0 });
    await auth.signUp("a@b.co", "Secret-pass-1");
    await auth.confirm("a@b.co", " 123456 ");
    await auth.resend("a@b.co");
    expect(s.calls.map((c) => c.target)).toEqual(["SignUp", "ConfirmSignUp", "ResendConfirmationCode"]);
    expect(s.calls[0].body).toMatchObject({ ClientId: "android-client", Username: "a@b.co", UserAttributes: [{ Name: "email", Value: "a@b.co" }] });
    expect(s.calls[1].body).toMatchObject({ ConfirmationCode: "123456" });
  });

  it("signs in against the local dev server without Cognito", async () => {
    const calls: string[] = [];
    const fn = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ token: "dev.asha", userId: "asha", email: "asha@local.dev", expiresIn: 86400 }), { status: 200 });
    }) as typeof fetch;
    const auth = createAuth({ mode: async () => ({ kind: "dev", apiUrl: "http://10.0.2.2:8787" }), fetchFn: fn, secrets: memorySecrets(), now: () => 0 });
    const session = await auth.signIn("asha@local.dev", "anything");
    expect(calls[0]).toBe("http://10.0.2.2:8787/dev/sign-in");
    expect(session.email).toBe("asha@local.dev");
    expect(await auth.accessToken()).toBe("dev.asha");
  });
});
