import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/base.css";
import "./styles/relief.css";
import "./styles/survey.css";
import "./styles/module.css";
import "./styles/gazetteer.css";

// The server can't tell reliably whether a visitor came over HTTPS, but the browser can.
// Passwords must never be typed into a page sent over plain HTTP.
if (import.meta.env.PROD && !window.isSecureContext) {
  window.location.replace(window.location.href.replace(/^http:/, "https:"));
} else {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
