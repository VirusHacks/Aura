/** Sign-in for the app: wires src/lib/auth to secure storage, the API client and the session store. */
import * as SecureStore from "expo-secure-store";
import type { ClientConfig } from "@aura/types/api";
import { type AuthMode, authModeFrom, createAuth } from "@/lib/auth";
import { forgetPush } from "@/lib/push";
import { air, api, auth as apiAuth, kv, settings, trips } from "./app";
import { syncPush } from "./push";
import { session } from "./session";

let modeCache: { apiUrl: string; mode: Promise<AuthMode> } | null = null;

/** The sign-in mode for the current server, from its public client configuration. */
function mode(): Promise<AuthMode> {
  const apiUrl = settings.getState().apiUrl;
  if (modeCache?.apiUrl !== apiUrl) {
    const pending = api.request<ClientConfig>("GET", "/v1/client-config").then((cfg) => authModeFrom(cfg, apiUrl));
    pending.catch(() => {
      if (modeCache?.mode === pending) modeCache = null; // retry next time
    });
    modeCache = { apiUrl, mode: pending };
  }
  return modeCache.mode;
}

export const accounts = createAuth({
  mode,
  secrets: {
    get: (k) => SecureStore.getItemAsync(k),
    set: (k, v) => SecureStore.setItemAsync(k, v),
    remove: (k) => SecureStore.deleteItemAsync(k),
  },
});

apiAuth.getToken = () => accounts.accessToken();
apiAuth.onUnauthorized = async () => {
  const ok = await accounts.refreshAfterUnauthorized();
  if (!ok) session.setState({ status: "signed-out", email: null });
  return ok;
};

export async function restoreSession(): Promise<void> {
  session.setState({ status: "unknown" });
  const s = await accounts.restore().catch(() => null);
  session.setState(s ? { status: "signed-in", email: s.email } : { status: "signed-out", email: null });
  if (s) void syncPush();
}

export async function signIn(email: string, password: string): Promise<void> {
  const s = await accounts.signIn(email, password);
  session.setState({ status: "signed-in", email: s.email });
  void trips.getState().restore();
  void syncPush();
}

export async function signOut(): Promise<void> {
  await accounts.signOut();
  await forgetPush(kv);
  trips.setState({ trip: null, evaluation: null, comparison: null, error: null });
  session.setState({ status: "signed-out", email: null });
  void air.getState().refresh();
}
