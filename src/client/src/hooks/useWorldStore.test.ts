import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

// The account store reads the address as it loads
const confirm = mock.fn((_question: string) => false);
Object.assign(globalThis, {
  window: { location: { hash: "" }, confirm },
  indexedDB: fakeIndexedDB(),
});
const stores = Promise.all([import("./useAccountStore"), import("./useWorldStore")]);

/** The account's worlds, refusing outdated saves as the server does. */
const account = new Map<string, any>();
let connection: "ok" | "loses replies" | "signed out" = "ok";

mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
  if (connection === "signed out") return Response.json({ error: "signed out" }, { status: 401 });
  const id = url.split("/worlds/")[1];
  if (!id) return Response.json([...account.values()]);
  if (init.method === "GET") return Response.json(account.get(id));
  const { world, replaces } = JSON.parse(init.body as string);
  const saved = account.get(id);
  if (saved && !replaces.includes(saved.updatedAt)) {
    return Response.json({ error: "changed somewhere else" }, { status: 409 });
  }
  account.set(id, world);
  if (connection === "loses replies") throw new TypeError("connection lost");
  return Response.json({});
});

async function signIn() {
  connection = "ok";
  const [{ useAccountStore }] = await stores;
  useAccountStore.setState({ user: { email: "a@example.com", displayName: "Ana", createdAt: "" } });
}

async function worldStore() {
  return (await stores)[1].useWorldStore.getState();
}

/** Save the open world under a new name. Returns the error, if any. */
async function save(name: string) {
  await new Promise((resolve) => setTimeout(resolve, 2)); // a new version each time
  (await worldStore()).rename(name);
  await (await worldStore()).save();
  return (await worldStore()).error;
}

async function changeElsewhere() {
  const { id } = (await worldStore()).world;
  account.set(id, { ...account.get(id), updatedAt: "2030-01-01T00:00:00.000Z" });
}

beforeEach(async () => {
  confirm.mock.resetCalls();
  await signIn();
  (await worldStore()).startNew();
});

test("a save whose reply is lost doesn't block later saves", async () => {
  connection = "loses replies"; // even for the very first save
  assert.match((await save("one"))!, /reach the server/);
  assert.match((await save("two"))!, /reach the server/);
  connection = "ok";
  assert.equal(await save("three"), null);

  connection = "loses replies";
  assert.match((await save("four"))!, /reach the server/);
  connection = "ok";
  assert.equal(await save("five"), null);

  await changeElsewhere();
  assert.match((await save("six"))!, /somewhere else/);
  assert.match((await save("seven"))!, /somewhere else/);
});

for (const reopened of [false, true]) {
  const how = reopened ? "reopened from the browser" : "still open";

  /** Save to the account, get signed out, and save to the browser instead. */
  async function saveAfterExpiry() {
    assert.equal(await save("in account"), null);
    connection = "signed out";
    assert.match((await save("refused"))!, /signed out/);
    assert.equal(await save("in browser"), null);
    assert.equal((await worldStore()).stored, "browser");
    const { id, name, updatedAt } = (await worldStore()).world;
    if (reopened) {
      (await worldStore()).startNew(); // forgets the world, as a reload does
      await (await worldStore()).open({ id, name, updatedAt, place: "browser" });
      assert.equal((await worldStore()).world.name, "in browser");
    }
    await signIn();
    return id;
  }

  test(`a world saved to the browser can go back to the account, ${how}`, async () => {
    const id = await saveAfterExpiry();
    assert.equal(await save("back"), null);
    assert.equal(account.get(id).name, "back");
    assert.equal(await save("again"), null);
  });

  test(`but not over a change made elsewhere, ${how}`, async () => {
    await saveAfterExpiry();
    await changeElsewhere();
    assert.match((await save("back"))!, /somewhere else/);
  });
}

test("a browser copy with other edits is only replaced after asking", async () => {
  const browserCopy = async () => {
    const { savedWorlds, world } = await worldStore();
    return savedWorlds.find(({ id, place }) => id === world.id && place === "browser")!;
  };
  const signOut = async () => (await stores)[0].useAccountStore.setState({ user: null });

  assert.equal(await save("copied"), null);
  const { id, name, updatedAt } = (await worldStore()).world;
  await signOut();
  assert.equal(await save("only in browser"), null);
  assert.equal(await save("still only in browser"), null); // its own copy, so no question
  await signIn();
  await (await worldStore()).open({ id, name, updatedAt, place: "account" });

  connection = "signed out";
  assert.match((await save("from account"))!, /signed out/);
  assert.equal(confirm.mock.callCount(), 0);
  assert.match((await save("from account"))!, /keep both/);
  assert.equal(confirm.mock.callCount(), 1);
  assert.equal((await worldStore()).stored, "account");
  await (await worldStore()).refreshList();
  assert.equal((await browserCopy()).name, "still only in browser");

  confirm.mock.mockImplementationOnce(() => true);
  assert.equal(await save("from account"), null);
  assert.equal((await browserCopy()).name, "from account");
  assert.equal(await save("again"), null);
  assert.equal(confirm.mock.callCount(), 2);
});

test("a browser copy the account's version came from is replaced without asking", async () => {
  const { useAccountStore } = (await stores)[0];
  useAccountStore.setState({ user: null });
  assert.equal(await save("in browser"), null);
  await signIn();
  assert.equal(await save("in account"), null);
  useAccountStore.setState({ user: null });
  assert.equal(await save("in browser again"), null);
  assert.equal(confirm.mock.callCount(), 0);
});

test("opened and imported worlds can be saved to the account again", async () => {
  assert.equal(await save("one"), null);
  const { id, name, updatedAt } = (await worldStore()).world;
  const file = new File([JSON.stringify((await worldStore()).world)], "world.json");
  (await worldStore()).startNew();
  await (await worldStore()).open({ id, name, updatedAt, place: "account" });
  assert.equal(await save("two"), null);

  await (await worldStore()).importFile(file);
  assert.notEqual((await worldStore()).world.id, id);
  assert.equal(await save("three"), null);
});

/** Just enough of IndexedDB for storage.ts. */
function fakeIndexedDB() {
  const rows = new Map<string, any>();
  const store = {
    getAll: () => ({ result: [...rows.values()] }),
    get: (id: string) => {
      const request: any = { result: rows.get(id) };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
    put: (row: any) => ({ result: rows.set(row.id, structuredClone(row)) && row.id }),
    delete: (id: string) => ({ result: void rows.delete(id) }),
  };
  const later = (target: any, event: string) => (setTimeout(() => target[event]()), target);
  const db = {
    transaction: () => later({ objectStore: () => store }, "oncomplete"),
    close: () => {},
  };
  return { open: () => later({ result: db }, "onsuccess") };
}

test("a guest's saves and imports never reach the server", async () => {
  const [{ useAccountStore }] = await stores;
  useAccountStore.getState().continueAsGuest();
  account.clear();
  assert.equal(await save("Guest world"), null);
  assert.equal((await worldStore()).stored, "browser");
  const file = new File([JSON.stringify((await worldStore()).world)], "world.json");
  await (await worldStore()).importFile(file);
  assert.equal((await worldStore()).stored, "browser");
  assert.equal(account.size, 0);
});
