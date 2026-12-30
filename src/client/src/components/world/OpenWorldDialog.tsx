import { useEffect } from "react";
import { useAccountStore } from "../../hooks/useAccountStore";
import { useWorldStore, type Place } from "../../hooks/useWorldStore";
import Dialog from "../layout/Dialog";

export default function OpenWorldDialog(props: {
  okToLeave: () => boolean;
  onClose: () => void;
}) {
  const { okToLeave, onClose } = props;
  const signedIn = useAccountStore((s) => s.user !== null);
  const error = useWorldStore((s) => s.error);
  const { refreshList } = useWorldStore.getState();

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  const list = (place: Place) => (
    <SavedWorlds place={place} okToLeave={okToLeave} onClose={onClose} />
  );
  return (
    <Dialog title="Open a world" onClose={onClose}>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {signedIn ? (
        <>
          <section className="saved-place">
            <h3>In your account</h3>
            {list("account")}
          </section>
          <section className="saved-place">
            <h3>In this browser</h3>
            <p className="hint">To copy one to your account, open it and save it.</p>
            {list("browser")}
          </section>
        </>
      ) : (
        list("browser")
      )}
    </Dialog>
  );
}

function SavedWorlds(props: { place: Place; okToLeave: () => boolean; onClose: () => void }) {
  const { place, okToLeave, onClose } = props;
  const { world, stored, savedWorlds, busy } = useWorldStore();
  const { open, remove } = useWorldStore.getState();
  const worlds = savedWorlds.filter((saved) => saved.place === place);
  const where = place === "account" ? "your account" : "this browser";

  if (worlds.length === 0) {
    return <p className="hint">{busy ? "Loading…" : `No worlds are saved in ${where} yet.`}</p>;
  }
  return (
    <ul className="saved-worlds" aria-label={`Worlds saved in ${where}`}>
      {worlds.map((saved) => (
        <li key={saved.id}>
          <button
            type="button"
            className="item"
            disabled={busy}
            aria-current={saved.id === world.id && place === stored}
            onClick={() => {
              if (!okToLeave()) return;
              void open(saved);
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
              window.confirm(`Delete "${saved.name}" from ${where}?`) && void remove(saved)
            }
          >
            Delete
          </button>
        </li>
      ))}
    </ul>
  );
}
