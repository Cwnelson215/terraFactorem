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
