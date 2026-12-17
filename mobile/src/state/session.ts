/**
 * Who is signed in. Filled in by the sign-in module; the commute features
 * need an account because trips and alerts belong to a person.
 */
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

export interface SessionState {
  status: "unknown" | "signed-out" | "signed-in";
  email: string | null;
}

export const session = createStore<SessionState>()(() => ({ status: "unknown", email: null }));
export const useSession = <T,>(select: (s: SessionState) => T): T => useStore(session, select);
