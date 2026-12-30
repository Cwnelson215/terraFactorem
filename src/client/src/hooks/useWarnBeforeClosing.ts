import { useEffect } from "react";
import { useHasUnsavedChanges, useWorldStore } from "./useWorldStore";

/** Only guards worlds the user chose to keep, not casual play with the sliders. */
export function useWarnBeforeClosing() {
  const stored = useWorldStore((s) => s.stored);
  const guard = useHasUnsavedChanges() && stored !== null;
  useEffect(() => {
    if (!guard) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [guard]);
}
