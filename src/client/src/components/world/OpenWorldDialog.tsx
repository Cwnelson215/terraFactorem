import { useEffect } from "react";
import { useWorldStore } from "../../hooks/useWorldStore";
import Dialog from "../layout/Dialog";

export default function OpenWorldDialog(props: {
  okToLeave: () => boolean;
  onClose: () => void;
}) {
  const { okToLeave, onClose } = props;
  const { world, savedWorlds, busy } = useWorldStore();
  const { refreshList, open, remove } = useWorldStore.getState();

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  return (
    <Dialog title="Open a world" onClose={onClose}>
      {savedWorlds.length === 0 && (
        <p className="hint">{busy ? "Loading…" : "No worlds are saved in this browser yet."}</p>
      )}
      <ul className="saved-worlds" aria-label="Saved worlds">
        {savedWorlds.map((saved) => (
          <li key={saved.id}>
            <button
              type="button"
              className="item"
              disabled={busy}
              aria-current={saved.id === world.id}
              onClick={() => {
                if (!okToLeave()) return;
                void open(saved.id);
                onClose();
              }}
            >
              <span className="item-name">{saved.name}</span>
              <span className="hint">{new Date(saved.updatedAt).toLocaleString()}</span>
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              aria-label={`Delete ${saved.name}`}
              onClick={() =>
                window.confirm(`Delete "${saved.name}" from this browser?`) &&
                void remove(saved.id)
              }
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
