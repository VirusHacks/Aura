/**
 * Aura accounts on Android: Amazon Cognito with email and password, called
 * directly (public app client, no secret), as the website's server does. The
 * refresh token lives in the Android Keystore (expo-secure-store); access
 * tokens stay in memory. Against the local dev server there is no Cognito:
 * a dev token identifies the user.
 */
import { cognitoErrorCode, friendlyCognitoMessage } from "@aura/lib/auth/cognito-errors";
import type { ClientConfig } from "@aura/types/api";

export type AuthMode = { kind: "cognito"; region: string; clientId: string } | { kind: "dev"; apiUrl: string };

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface Session {
  email: string | null;
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly code = "Error",
  ) {
    super(message);
    this.name = "AuthError";
  }
}

const REFRESH_KEY = "aura.refresh";
/** Refresh this long before the access token expires. */
const EARLY_MS = 60_000;

/** Which sign-in to use: the Android client; the iPhone one until the Android client is deployed; the dev server when there is no Cognito. */
export function authModeFrom(config: Pick<ClientConfig, "region" | "cognito">, apiUrl: string): AuthMode {
  const c = config.cognito;
  if (!c?.userPoolId) return { kind: "dev", apiUrl };
  return { kind: "cognito", region: config.region, clientId: c.androidClientId || c.iosClientId };
}

export const normalEmail = (e: string) => e.trim().toLowerCase();

function emailFromIdToken(idToken: string): string | null {
  try {
    const part = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), "="))) as { email?: unknown };
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}

interface CognitoResult {
  AuthenticationResult?: { AccessToken: string; IdToken: string; RefreshToken?: string; ExpiresIn: number };
  ChallengeName?: string;
}

export function createAuth(deps: { mode: () => Promise<AuthMode>; secrets: SecretStore; fetchFn?: typeof fetch; now?: () => number }) {
  const fetchFn = deps.fetchFn ?? fetch;
  const now = deps.now ?? (() => Date.now());
  let access: { token: string; expiresAt: number } | null = null;
  let email: string | null = null;
  let refreshing: Promise<string | null> | null = null;

  async function cognito<T>(target: string, body: Record<string, unknown>): Promise<T> {
    const mode = await deps.mode();
    if (mode.kind !== "cognito") throw new AuthError("Accounts are not available on this server.");
    let res: Response;
    try {
      res = await fetchFn(`https://cognito-idp.${mode.region}.amazonaws.com/`, {
        method: "POST",
        headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": `AWSCognitoIdentityProviderService.${target}` },
        body: JSON.stringify({ ClientId: mode.clientId, ...body }),
      });
    } catch {
      throw new AuthError("Can't reach the sign-in service. Check your connection.", "Network");
    }
    const json = (await res.json().catch(() => ({}))) as T;
    if (!res.ok) {
      const code = cognitoErrorCode(json);
      throw new AuthError(friendlyCognitoMessage(code), code);
    }
    return json;
  }

  async function keep(result: CognitoResult, keepRefresh?: string): Promise<Session> {
    const r = result.AuthenticationResult;
    if (!r) throw new AuthError(`Additional sign-in step required (${result.ChallengeName ?? "unknown"}).`, "Challenge");
    access = { token: r.AccessToken, expiresAt: now() + r.ExpiresIn * 1000 };
    email = emailFromIdToken(r.IdToken) ?? email;
    const refresh = r.RefreshToken ?? keepRefresh;
    if (refresh) await deps.secrets.set(REFRESH_KEY, refresh);
    return { email };
  }

  async function clear() {
    access = null;
    email = null;
    await deps.secrets.remove(REFRESH_KEY);
  }

  /** A new access token from the stored refresh token; null (and signed out) when that fails. */
  function refresh(): Promise<string | null> {
    refreshing ??= (async () => {
      try {
        const stored = await deps.secrets.get(REFRESH_KEY);
        if (!stored) return null;
        const mode = await deps.mode();
        if (mode.kind === "dev") {
          // Dev tokens don't expire; the stored value is the token itself.
          access = { token: stored, expiresAt: Number.MAX_SAFE_INTEGER };
          return stored;
        }
        await keep(await cognito<CognitoResult>("InitiateAuth", { AuthFlow: "REFRESH_TOKEN_AUTH", AuthParameters: { REFRESH_TOKEN: stored } }), stored);
        return access?.token ?? null;
      } catch (err) {
        // Revoked or expired refresh token: sign out. A network failure keeps the session for later.
        if (!(err instanceof AuthError && err.code === "Network")) await clear();
        return null;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  return {
    async signIn(rawEmail: string, password: string): Promise<Session> {
      const e = normalEmail(rawEmail);
      const mode = await deps.mode();
      if (mode.kind === "dev") {
        const res = await fetchFn(`${mode.apiUrl.replace(/\/+$/, "")}/dev/sign-in`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: e }) });
        if (!res.ok) throw new AuthError("The dev server refused the sign-in.");
        const dev = (await res.json()) as { token: string; email?: string };
        access = { token: dev.token, expiresAt: Number.MAX_SAFE_INTEGER };
        email = dev.email ?? e;
        await deps.secrets.set(REFRESH_KEY, dev.token);
        return { email };
      }
      return keep(await cognito<CognitoResult>("InitiateAuth", { AuthFlow: "USER_PASSWORD_AUTH", AuthParameters: { USERNAME: e, PASSWORD: password } }));
    },
    signUp: (rawEmail: string, password: string) =>
      cognito("SignUp", { Username: normalEmail(rawEmail), Password: password, UserAttributes: [{ Name: "email", Value: normalEmail(rawEmail) }] }).then(() => undefined),
    confirm: (rawEmail: string, code: string) => cognito("ConfirmSignUp", { Username: normalEmail(rawEmail), ConfirmationCode: code.trim() }).then(() => undefined),
    resend: (rawEmail: string) => cognito("ResendConfirmationCode", { Username: normalEmail(rawEmail) }).then(() => undefined),
    /** On launch: a session from the stored refresh token, or null. */
    async restore(): Promise<Session | null> {
      return (await refresh()) ? { email } : null;
    },
    /** A valid access token (refreshed when about to expire), or null when signed out. */
    async accessToken(): Promise<string | null> {
      if (access && access.expiresAt - EARLY_MS > now()) return access.token;
      return refresh();
    },
    /** After a 401: force a refresh. True when there is a new token to retry with. */
    async refreshAfterUnauthorized(): Promise<boolean> {
      access = null;
      return (await refresh()) !== null;
    },
    async signOut(): Promise<void> {
      const stored = await deps.secrets.get(REFRESH_KEY);
      const mode = await deps.mode().catch(() => null);
      if (stored && mode?.kind === "cognito") await cognito("RevokeToken", { Token: stored }).catch(() => undefined);
      await clear();
    },
  };
}
