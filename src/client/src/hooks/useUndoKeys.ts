import { useEffect } from "react";
import { useWorldStore } from "./useWorldStore";

/** Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z or Y, except while typing in a field. */
export function useUndoKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.matches("input:not([type=range], [type=checkbox]), textarea")) return;
      const key = e.key.toLowerCase();
      const { undo, redo } = useWorldStore.getState();
      if (key === "z" && !e.shiftKey) undo();
      else if (key === "y" || key === "z") redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
