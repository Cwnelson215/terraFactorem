import assert from "node:assert/strict";
import { test } from "node:test";

test("a session that has ended shows as signed out, and a wrong password doesn't", async (t) => {
  // The store reads the address as it loads
  Object.assign(globalThis, { window: { location: { hash: "" } } });
  const { useAccountStore } = await import("./useAccountStore");
  const store = useAccountStore.getState;
  const user = { email: "a@example.com", displayName: "Ana", createdAt: "" };
  let refusal: number | null = 401;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "/api/session") {
      return Response.json({ accounts: true, passwordReset: false, user });
    }
    return Response.json({ error: "refused" }, { status: refusal ?? 200 });
  });

  await assert.rejects(store().send("POST", "/login", {}), /refused/);
  assert.equal(store().expired, false);

  refusal = null;
  await store().send("POST", "/login", {});
  assert.deepEqual(store().user, user);

  refusal = 403; // such as a wrong current password
  await assert.rejects(store().send("POST", "/profile/email", {}), /refused/);
  assert.deepEqual(store().user, user);

  refusal = 401;
  await assert.rejects(store().send("PATCH", "/profile", {}), /refused/);
  assert.equal(store().user, null);
  assert.equal(store().expired, true);

  refusal = null;
  await store().send("POST", "/login", {});
  assert.deepEqual(store().user, user);
  assert.equal(store().expired, false);
});

test("the login page comes first, and a guest never counts as signed in", async (t) => {
  Object.assign(globalThis, { window: { location: { hash: "" } } });
  const { needsLogin, useAccountStore } = await import("./useAccountStore");
  const store = useAccountStore.getState;
  const user = { email: "a@example.com", displayName: "Ana", createdAt: "" };
  let session: object = { accounts: true, passwordReset: false, user: null };
  t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json(url === "/api/session" ? session : {})
  );
  useAccountStore.setState({ session: "checking", user: null, guest: false, expired: false });

  await store().load();
  assert.equal(needsLogin(store()), true);

  store().continueAsGuest();
  assert.equal(needsLogin(store()), false);

  session = { ...session, user }; // signed in from another tab
  await store().load();
  assert.equal(store().user, null);

  await store().send("POST", "/login", {});
  assert.deepEqual(store().user, user);
  assert.equal(store().guest, false);

  session = { ...session, user: null };
  await store().send("POST", "/logout");
  assert.equal(needsLogin(store()), true);

  session = { ...session, accounts: false };
  await store().load();
  assert.equal(needsLogin(store()), false);
});
