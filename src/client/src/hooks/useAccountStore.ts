import { create } from "zustand";
import { api } from "../account/api";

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
  /** From a reset link, until it's used. */
  resetToken: string | null;
  /** Whether the account dialog is showing. */
  open: boolean;
  setOpen: (open: boolean) => void;
  load: () => Promise<void>;
  /** Send a change to the server, then fetch the account as it now stands. */
  send: (method: string, path: string, body?: unknown) => Promise<void>;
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
    set({ available: accounts, passwordReset, user });
  }

  return {
    available: false,
    passwordReset: false,
    user: null,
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
      await api(method, path, body);
      await fetchSession();
    },
  };
});
