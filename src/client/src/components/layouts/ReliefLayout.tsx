import { useEditorStore } from "../../hooks/useEditorStore";
import TerrainPanel from "../controls/TerrainPanel";
import { LayerSwitch, ViewSwitch } from "../layout/MapControls";
import MapPane from "../layout/MapPane";
import EditTools, { UndoRedo } from "../peoples/EditTools";
import GeneratePeoples from "../peoples/GeneratePeoples";
import PeopleList from "../peoples/PeopleList";
import SelectedEditor from "../peoples/SelectedEditor";
import { SaveStatus, WorldActions, WorldName } from "../world/WorldControls";

const INSETS = { top: 36, bottom: 64 };

/** The map fills the window, and controls float over it. */
export default function ReliefLayout() {
  const terrain = useEditorStore((s) => s.layer === "terrain");
  return (
    <>
      <MapPane insets={INSETS} />
      <div className="overlay">
        <header className="top">
          <div className="panel bar">
            <h1>Terrafactorem</h1>
            <WorldName />
            <SaveStatus />
          </div>
          <div className="panel bar">
            <LayerSwitch />
          </div>
          <div className="panel bar">
            <WorldActions />
          </div>
        </header>
        <div className="sides">
          {!terrain && (
            <>
              <aside className="panel side" aria-label="Peoples">
                <PeopleList />
                <GeneratePeoples />
              </aside>
              <SelectedEditor />
            </>
          )}
        </div>
        <footer className="dock">
          {terrain ? (
            <div className="panel">
              <TerrainPanel />
            </div>
          ) : (
            <div className="panel bar">
              <EditTools />
              <UndoRedo />
            </div>
          )}
          <div className="panel bar">
            <ViewSwitch />
          </div>
        </footer>
      </div>
    </>
  );
}
