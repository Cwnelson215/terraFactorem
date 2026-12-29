import { useEditorStore, type Tool } from "../../hooks/useEditorStore";
import { usePeoples } from "../../hooks/usePeoples";
import { useWorldStore } from "../../hooks/useWorldStore";
import Choice from "../layout/Choice";

export function UndoRedo() {
  const canUndo = useWorldStore((s) => s.past.length > 0);
  const canRedo = useWorldStore((s) => s.future.length > 0);
  const { undo, redo } = useWorldStore.getState();
  return (
    <div className="undo">
      <button type="button" className="btn" disabled={!canUndo} onClick={undo} title="Ctrl+Z">
        Undo
      </button>
      <button
        type="button"
        className="btn"
        disabled={!canRedo}
        onClick={redo}
        title="Ctrl+Shift+Z"
      >
        Redo
      </button>
    </div>
  );
}

/** What clicking the map does, and how to use it. */
export default function EditTools() {
  const { isCultures, selected } = usePeoples();
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);

  const tools: { value: Tool; label: string; disabled?: boolean }[] = [
    { value: "select", label: "Select" },
    { value: "paint", label: "Paint", disabled: !selected },
    { value: "erase", label: "Erase" },
  ];
  if (!isCultures) tools.push({ value: "capital", label: "Capital", disabled: !selected });
  const hints: Record<Tool, string> = {
    select: `Click the map to pick a ${isCultures ? "culture" : "state"}. Drag to move around.`,
    paint: selected
      ? `Drag over land to give it to ${selected.item.name || "this one"}. Shift-drag to move around.`
      : "Pick one from the list to paint with.",
    erase: `Drag over land to leave it ${isCultures ? "uninhabited" : "unclaimed"}. Shift-drag to move around.`,
    capital: selected
      ? "Click the capital's new location."
      : "Pick a state from the list to place its capital.",
  };

  return (
    <div className="tools">
      <Choice label="Tool" options={tools} value={tool} onChange={setTool} />
      <p className="hint">{hints[tool]}</p>
    </div>
  );
}
