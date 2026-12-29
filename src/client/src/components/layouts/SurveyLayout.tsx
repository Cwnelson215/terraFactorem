import { useEditorStore } from "../../hooks/useEditorStore";
import TerrainPanel from "../controls/TerrainPanel";
import { LayerSwitch, ViewSwitch } from "../layout/MapControls";
import MapPane from "../layout/MapPane";
import EditTools, { UndoRedo } from "../peoples/EditTools";
import GeneratePeoples from "../peoples/GeneratePeoples";
import PeopleList from "../peoples/PeopleList";
import SelectedEditor from "../peoples/SelectedEditor";
import { SaveStatus, WorldActions, WorldName } from "../world/WorldControls";

/** A framed map sheet, with everything else in its right margin. */
export default function SurveyLayout() {
  const terrain = useEditorStore((s) => s.layer === "terrain");
  return (
    <>
      <main className="sheet">
        <MapPane />
        <div className="legend">
          <ViewSwitch />
          <LayerSwitch />
        </div>
      </main>
      <aside className="margin" aria-label="Controls">
        <header className="title-block">
          <h1>Terrafactorem</h1>
          <WorldName />
          <SaveStatus />
          <WorldActions />
        </header>
        {terrain ? (
          <TerrainPanel />
        ) : (
          <>
            <EditTools />
            <UndoRedo />
            <PeopleList />
            <SelectedEditor />
            <GeneratePeoples />
          </>
        )}
      </aside>
    </>
  );
}
