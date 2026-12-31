// The server can't tell reliably whether a visitor came over HTTPS, but the browser can.
// Passwords must never be typed into a page sent over plain HTTP.
if (import.meta.env.PROD && !window.isSecureContext) {
  window.location.replace(window.location.href.replace(/^http:/, "https:"));
} else {
  // Never a normal import: that would run first, and the app crashes on insecure pages
  void import("./start");
}

export {};
