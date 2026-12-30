import assert from "node:assert/strict";
import { test } from "node:test";

test("a save whose reply is lost doesn't block later saves", async (t) => {
  // The account store reads the address as it loads
  Object.assign(globalThis, { window: { location: { hash: "" } } });
  const { useAccountStore } = await import("./useAccountStore");
  const { useWorldStore } = await import("./useWorldStore");

  let saved: string | null = null;
  let loseReply = false;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    if (init.method !== "PUT") return Response.json([]);
    const { world, replaces } = JSON.parse(init.body as string);
    if (saved !== null && !replaces.includes(saved)) {
      return Response.json({ error: "changed somewhere else" }, { status: 409 });
    }
    saved = world.updatedAt;
    if (loseReply) throw new TypeError("connection lost");
    return Response.json({});
  });
  useAccountStore.setState({
    user: { email: "a@example.com", displayName: "Ana", createdAt: "" },
  });
  const store = useWorldStore.getState;
  const save = async (name: string) => {
    await new Promise((resolve) => setTimeout(resolve, 2)); // a new version each time
    store().rename(name);
    await store().save();
    return store().baseline.name === name;
  };

  loseReply = true; // even for the very first save
  assert.equal(await save("one"), false);
  assert.equal(await save("two"), false);
  loseReply = false;
  assert.equal(await save("three"), true);

  loseReply = true;
  assert.equal(await save("four"), false);
  loseReply = false;
  assert.equal(await save("five"), true);

  saved = "2030-01-01T00:00:00.000Z"; // another device
  assert.equal(await save("six"), false);
  assert.match(store().error!, /somewhere else/);
  assert.equal(await save("seven"), false);
});
