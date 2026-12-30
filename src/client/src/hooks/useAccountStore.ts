import { create } from "zustand";
import { api, ApiError } from "../account/api";

export interface User {
  email: string;
  displayName: string;
  createdAt: string;
}

interface Session {
  accounts: boolean;
  passwordReset: boolean;
  user: User | null;
}

interface AccountStore {
  /** Whether the server has said yet if anyone is signed in. */
  session: "checking" | "unreachable" | "known";
  /** Whether this server has accounts at all. */
  available: boolean;
  /** Whether it can email password reset links. */
  passwordReset: boolean;
  /** Always null for a guest, which is what keeps their worlds off the server. */
  user: User | null;
  /** Whether the visitor chose to carry on without an account. Lasts until the tab closes. */
  guest: boolean;
  /** Whether the session ended without the user signing out, to say so when they sign in. */
  expired: boolean;
  /** From a reset link, until it's used. */
  resetToken: string | null;
  /** Whether the account dialog is showing. */
  open: boolean;
  setOpen: (open: boolean) => void;
  continueAsGuest: () => void;
  load: () => Promise<void>;
  /** Send a change to the server, then fetch the account as it now stands. */
  send: (method: string, path: string, body?: unknown) => Promise<void>;
  /** Show the user as signed out if the server refused because their session ended. */
  noticeSignedOut: (error: unknown) => void;
}

/** Take the token out of the address, so it isn't left in history or shared by mistake. */
function takeResetToken(): string | null {
  const token = /^#reset=([\w-]+)$/.exec(window.location.hash)?.[1] ?? null;
  if (token) window.history.replaceState(null, "", window.location.pathname);
  return token;
}

const resetToken = takeResetToken();

const GUEST_KEY = "terrafactorem.guest";

function storedGuest(): boolean {
  try {
    return sessionStorage.getItem(GUEST_KEY) !== null;
  } catch {
    return false; // storage can be blocked
  }
}

function storeGuest(guest: boolean) {
  try {
    if (guest) sessionStorage.setItem(GUEST_KEY, "yes");
    else sessionStorage.removeItem(GUEST_KEY);
  } catch {
    // The choice still lasts until the page closes
  }
}

/**
 * Whether to show the login page instead of the app. Not when a session ends by itself,
 * which would hide unsaved work, nor when the server has no accounts to sign in to.
 */
export function needsLogin(state: AccountStore): boolean {
  if (state.user || state.guest || state.expired) return false;
  return state.session !== "known" || state.available;
}

export const useAccountStore = create<AccountStore>((set, get) => {
  async function fetchSession() {
    const { accounts, passwordReset, user } = await api<Session>("GET", "/session");
    return { session: "known" as const, available: accounts, passwordReset, user, expired: false };
  }

  return {
    session: "checking",
    available: false,
    passwordReset: false,
    user: null,
    guest: storedGuest(),
    expired: false,
    resetToken,
    open: resetToken !== null,
    setOpen: (open) => set({ open, ...(!open && { resetToken: null }) }),

    continueAsGuest: () => {
      storeGuest(true);
      set({ guest: true, user: null, expired: false, open: false, resetToken: null });
    },

    load: async () => {
      try {
        const session = await fetchSession();
        // Another tab may be signed in, but this one stays a guest until they sign in here
        set((state) => ({ ...session, user: state.guest ? null : session.user }));
      } catch {
        if (get().session === "checking") set({ session: "unreachable" });
        setTimeout(() => void get().load(), 15_000);
      }
    },

    send: async (method, path, body) => {
      try {
        await api(method, path, body);
      } catch (error) {
        get().noticeSignedOut(error);
        throw error;
      }
      const session = await fetchSession();
      if (session.user) storeGuest(false);
      set({ ...session, ...(session.user && { guest: false }) });
    },

    noticeSignedOut: (error) => {
      // A wrong password when signing in is also a 401, but then there's no user yet
      if (error instanceof ApiError && error.status === 401 && get().user) {
        set({ user: null, expired: true });
      }
    },
  };
});
