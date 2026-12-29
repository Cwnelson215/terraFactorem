import { useSettingsStore } from "../../hooks/useSettingsStore";

export default function SettingsButton() {
  const setOpen = useSettingsStore((s) => s.setOpen);
  return (
    <button type="button" className="btn" onClick={() => setOpen(true)}>
      Settings
    </button>
  );
}
