import { create } from "zustand";
import { parseSkin, type SkinId } from "../skins";

/** Personal preferences. Kept in this browser, apart from any world. */
interface SettingsStore {
  skin: SkinId;
  setSkin: (skin: SkinId) => void;
  /** Whether the settings dialog is showing. */
  open: boolean;
  setOpen: (open: boolean) => void;
}

const SKIN_KEY = "terrafactorem.skin";

function storedSkin(): SkinId {
  try {
    return parseSkin(localStorage.getItem(SKIN_KEY));
  } catch {
    return parseSkin(null); // storage can be blocked
  }
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  skin: storedSkin(),
  open: false,
  setOpen: (open) => set({ open }),
  setSkin: (skin) => {
    set({ skin });
    try {
      localStorage.setItem(SKIN_KEY, skin);
    } catch {
      // The choice still lasts until the page closes
    }
  },
}));
