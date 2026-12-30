import { useEffect, type ComponentType } from "react";
import AccountDialog from "./components/account/AccountDialog";
import LoginPage from "./components/account/LoginPage";
import GazetteerLayout from "./components/layouts/GazetteerLayout";
import ModuleLayout from "./components/layouts/ModuleLayout";
import ReliefLayout from "./components/layouts/ReliefLayout";
import SurveyLayout from "./components/layouts/SurveyLayout";
import SettingsDialog from "./components/settings/SettingsDialog";
import { needsLogin, useAccountStore } from "./hooks/useAccountStore";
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
  const account = useAccountStore();
  const Layout = LAYOUTS[skin];

  useEffect(() => {
    void useAccountStore.getState().load();
  }, []);

  return (
    <div className="app" data-skin={skin}>
      {needsLogin(account) ? <LoginPage /> : <Layout />}
      {open && <SettingsDialog onClose={() => setOpen(false)} />}
      {account.open && account.available && !needsLogin(account) && (
        <AccountDialog onClose={() => account.setOpen(false)} />
      )}
    </div>
  );
}
