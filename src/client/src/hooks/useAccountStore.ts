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
  /** Whether this server has accounts at all. */
  available: boolean;
  /** Whether it can email password reset links. */
  passwordReset: boolean;
  user: User | null;
  /** Whether the session ended without the user signing out, to say so when they sign in. */
  expired: boolean;
  /** From a reset link, until it's used. */
  resetToken: string | null;
  /** Whether the account dialog is showing. */
  open: boolean;
  setOpen: (open: boolean) => void;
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

export const useAccountStore = create<AccountStore>((set, get) => {
  async function fetchSession() {
    const { accounts, passwordReset, user } = await api<Session>("GET", "/session");
    set({ available: accounts, passwordReset, user, expired: false });
  }

  return {
    available: false,
    passwordReset: false,
    user: null,
    expired: false,
    resetToken,
    open: resetToken !== null,
    setOpen: (open) => set({ open, ...(!open && { resetToken: null }) }),

    load: async () => {
      try {
        await fetchSession();
      } catch {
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
      await fetchSession();
    },

    noticeSignedOut: (error) => {
      // A wrong password when signing in is also a 401, but then there's no user yet
      if (error instanceof ApiError && error.status === 401 && get().user) {
        set({ user: null, expired: true });
      }
    },
  };
});
