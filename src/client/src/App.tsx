import type { ComponentType } from "react";
import GazetteerLayout from "./components/layouts/GazetteerLayout";
import ModuleLayout from "./components/layouts/ModuleLayout";
import ReliefLayout from "./components/layouts/ReliefLayout";
import SurveyLayout from "./components/layouts/SurveyLayout";
import SettingsDialog from "./components/settings/SettingsDialog";
import { useMapGeneration } from "./hooks/useMapGeneration";
import { useSettingsStore } from "./hooks/useSettingsStore";
import { useUndoKeys } from "./hooks/useUndoKeys";
import { useWarnBeforeClosing } from "./hooks/useWarnBeforeClosing";
import type { SkinId } from "./skins";

const LAYOUTS: Record<SkinId, ComponentType> = {
  relief: ReliefLayout,
  survey: SurveyLayout,
  module: ModuleLayout,
  gazetteer: GazetteerLayout,
};

export default function App() {
  useMapGeneration();
  useUndoKeys();
  useWarnBeforeClosing();
  const { skin, open, setOpen } = useSettingsStore();
  const Layout = LAYOUTS[skin];

  return (
    <div className="app" data-skin={skin}>
      <Layout />
      {open && <SettingsDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
