import { useState } from "react";
import { useAccountStore } from "../../hooks/useAccountStore";
import MapPane from "../layout/MapPane";
import SignIn, { TITLES, type Page } from "./SignIn";

/** The first page, over a map that is already being made. */
export default function LoginPage() {
  const { session, resetToken, setOpen, continueAsGuest } = useAccountStore();
  const [page, setPage] = useState<Page>(resetToken ? "reset" : "sign-in");

  return (
    <div className="login">
      <div className="login-map" aria-hidden="true">
        <MapPane />
      </div>
      {/* Nothing while checking, so signed-in users don't see the form flash past */}
      {session !== "checking" && (
        <div className="login-card" role="main">
          <h1>Terrafactorem</h1>
          <h2>{TITLES[page]}</h2>
          {session === "unreachable" && (
            <p role="alert" className="error">
              Can't reach the server, so signing in may not work yet. Trying again.
            </p>
          )}
          <SignIn page={page} setPage={setPage} onDone={() => setOpen(false)} />
          <div className="login-guest">
            <button type="button" className="btn" onClick={continueAsGuest}>
              Continue as guest
            </button>
            <p className="hint">
              Guests can use everything, but their worlds are saved only in this browser, never
              online.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
