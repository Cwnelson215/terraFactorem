import { useEditorStore } from "../../hooks/useEditorStore";
import TerrainPanel from "../controls/TerrainPanel";
import { LayerSwitch, ViewSwitch } from "../layout/MapControls";
import MapPane from "../layout/MapPane";
import EditTools, { UndoRedo } from "../peoples/EditTools";
import GeneratePeoples from "../peoples/GeneratePeoples";
import PeopleList from "../peoples/PeopleList";
import SelectedEditor from "../peoples/SelectedEditor";
import { SaveStatus, WorldActions, WorldName } from "../world/WorldControls";

const TOOL_INSETS = { top: 8, bottom: 60 };

/** A page about the selected place, facing the map. */
export default function GazetteerLayout() {
  const layer = useEditorStore((s) => s.layer);
  const terrain = layer === "terrain";
  return (
    <>
      <article className="page">
        <header className="page-top">
          <WorldName />
          <SaveStatus />
          <WorldActions />
        </header>
        {terrain ? (
          <>
            <Intro title="Shape the land">
              Plates raise the mountains, rivers wear them down, and climate decides what grows.
            </Intro>
            <TerrainPanel />
          </>
        ) : (
          <>
            <SelectedEditor
              empty={
                <Intro title={layer === "cultures" ? "Who lives here" : "Who rules here"}>
                  Pick a {layer === "cultures" ? "culture" : "state"} from the list or the map to
                  read about it and change it.
                </Intro>
              }
            />
            <PeopleList />
            <GeneratePeoples />
          </>
        )}
      </article>
      <main>
        <MapPane insets={terrain ? undefined : TOOL_INSETS} />
        <div className="map-top">
          <LayerSwitch />
          <ViewSwitch />
        </div>
        {!terrain && (
          <div className="map-tools">
            <div className="tool-card">
              <EditTools />
              <UndoRedo />
            </div>
          </div>
        )}
      </main>
    </>
  );
}

function Intro({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="intro">
      <h2>{title}</h2>
      <p>{children}</p>
    </section>
  );
}
