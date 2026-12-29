import { useEditorStore } from "../../hooks/useEditorStore";
import TerrainPanel from "../controls/TerrainPanel";
import { LayerSwitch, ViewSwitch } from "../layout/MapControls";
import MapPane from "../layout/MapPane";
import EditTools, { UndoRedo } from "../peoples/EditTools";
import GeneratePeoples from "../peoples/GeneratePeoples";
import PeopleList from "../peoples/PeopleList";
import SelectedEditor from "../peoples/SelectedEditor";
import { SaveStatus, WorldActions, WorldName } from "../world/WorldControls";

/** A big title and a tabbed card, with the map running into the page around it. */
export default function ModuleLayout() {
  const terrain = useEditorStore((s) => s.layer === "terrain");
  return (
    <>
      <header className="masthead">
        <h1>Terrafactorem</h1>
        <SaveStatus />
        <WorldActions />
      </header>
      <div className="spread">
        <div className="cover">
          <WorldName lines={2} />
          <div className="card">
            <LayerSwitch />
            <div className="card-body">
              {terrain ? (
                <TerrainPanel />
              ) : (
                <>
                  <PeopleList />
                  <GeneratePeoples />
                </>
              )}
            </div>
          </div>
        </div>
        <main>
          <MapPane />
          <ViewSwitch />
        </main>
      </div>
      {!terrain && (
        <footer className="strip">
          <EditTools />
          <SelectedEditor />
          <UndoRedo />
        </footer>
      )}
    </>
  );
}
