import { useSettingsStore } from "../../hooks/useSettingsStore";
import { SKINS, type SkinId } from "../../skins";
import Dialog from "../layout/Dialog";
import gazetteer from "./previews/gazetteer.webp";
import module from "./previews/module.webp";
import relief from "./previews/relief.webp";
import survey from "./previews/survey.webp";

const PREVIEWS: Record<SkinId, string> = { relief, survey, module, gazetteer };

export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const current = useSettingsStore((s) => s.skin);
  const setSkin = useSettingsStore((s) => s.setSkin);
  return (
    <Dialog title="Settings" onClose={onClose}>
      <fieldset className="skins">
        <legend>Skin</legend>
        <p className="hint">
          Changes how the app and the map look. Your worlds stay the same. The choice is saved in
          this browser.
        </p>
        <div className="skin-list">
          {SKINS.map(({ id, name, description }) => (
            <label key={id} className="skin-option">
              <input
                type="radio"
                name="skin"
                checked={id === current}
                onChange={() => setSkin(id)}
              />
              <img src={PREVIEWS[id]} alt="" width={320} height={200} />
              <strong>{name}</strong>
              <span>{description}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </Dialog>
  );
}
