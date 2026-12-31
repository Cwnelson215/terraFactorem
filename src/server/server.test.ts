import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { DEFAULT_PARAMS } from "../client/src/engine/types";
import { createWorld } from "../client/src/world/createWorld";
import { createApp } from "./app";
import { devDatabase, migrate, type Db } from "./db";
import { limiter } from "./limits";

const PASSWORD = "correct horse battery";
const emails: { to: string; text: string }[] = [];
let db: Db;
let url = "";
let close = () => {};

before(async () => {
  db = await devDatabase();
  await migrate(db);
  await migrate(db); // runs at every start
  const server = createApp({
    db,
    sendEmail: async (to, _subject, text) => void emails.push({ to, text }),
    appUrl: "https://maps.example",
    secure: false,
    clientDist: "/nonexistent",
  }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
  close = () => {
    server.close();
    server.closeAllConnections();
  };
});
after(() => close());

/** One browser: keeps its cookies between requests. */
function browser() {
  const jar = new Map<string, string>();
  const cookies = () => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  return {
    get cookie() {
      return cookies();
    },
    async send(method: string, path: string, body?: unknown, headers = {}) {
      const response = await fetch(`${url}/api${path}`, {
        method,
        headers: { "Content-Type": "application/json", Origin: url, Cookie: cookies(), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const set of response.headers.getSetCookie()) {
        const [name, value] = set.split(";")[0].split("=");
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      return { status: response.status, headers: response.headers, body: await response.json() };
    },
  };
}

async function signUp(email: string) {
  const user = browser();
  const { status } = await user.send("POST", "/signup", {
    email,
    displayName: "Ana",
    password: PASSWORD,
  });
  assert.equal(status, 201);
  return user;
}

const login = (email: string, password: string) =>
  browser().send("POST", "/login", { email, password });

test("signing up, out, and in again", async () => {
  const user = await signUp("Basic@Example.com");
  const session = await user.send("GET", "/session");
  assert.equal(session.body.user.email, "basic@example.com");
  assert.ok(!JSON.stringify(session.body).includes("scrypt"));
  const oldCookie = user.cookie;
  await user.send("POST", "/logout");
  const replay = await browser().send("GET", "/session", undefined, { Cookie: oldCookie });
  assert.equal(replay.body.user, null);
  assert.equal((await user.send("POST", "/login", { email: "basic@example.com", password: PASSWORD })).status, 200);
  assert.equal((await user.send("GET", "/session")).body.user.displayName, "Ana");
});

test("passwords and session tokens aren't stored readably", async () => {
  const user = await signUp("stored@example.com");
  const { rows } = await db.query(
    `SELECT password_hash, token_hash FROM users JOIN sessions ON user_id = id WHERE email = $1`,
    ["stored@example.com"]
  );
  assert.match(rows[0].password_hash, /^scrypt\$32768\$8\$3\$/);
  assert.ok(!user.cookie.includes(rows[0].token_hash));
});

test("the session cookie is hidden from scripts", async () => {
  const { headers } = await browser().send("POST", "/signup", {
    email: "cookie@example.com",
    displayName: "Ana",
    password: PASSWORD,
  });
  assert.match(headers.get("set-cookie")!, /HttpOnly; SameSite=Lax/);
});

test("weak details are refused", async () => {
  const good = { email: "weak@example.com", displayName: "Ana", password: PASSWORD };
  for (const bad of [
    { password: "short" },
    { password: "aaaaaaaaaaaaaaaa" },
    { password: { length: 20 } },
    { email: "nope" },
    { email: ["a@b.co"] },
    { displayName: "  " },
  ]) {
    const { status } = await browser().send("POST", "/signup", { ...good, ...bad });
    assert.equal(status, 400, JSON.stringify(bad));
  }
  await signUp("weak@example.com");
  assert.equal((await browser().send("POST", "/signup", good)).status, 409);
});

test("login doesn't say whether an account exists, and limits guesses", async () => {
  await signUp("guess@example.com");
  const known = await login("guess@example.com", "wrong password 1");
  const unknown = await login("nobody@example.com", "wrong password 1");
  assert.equal(known.status, 401);
  assert.deepEqual(known.body, unknown.body);
  await Promise.all(Array.from({ length: 9 }, () => login("guess@example.com", "wrong")));
  assert.equal((await login("guess@example.com", PASSWORD)).status, 429);
});

test("a stranger's wrong guesses don't lock out the owner", async () => {
  const email = "owner-locked@example.com";
  const owner = await signUp(email);
  const signedOut = browser();
  await signedOut.send("POST", "/login", { email, password: PASSWORD });
  await signedOut.send("POST", "/logout");
  const stranger = await signUp("stranger@example.com"); // a known device, but not for this account
  const guess = (who: ReturnType<typeof browser>, password: string) =>
    who.send("POST", "/login", { email, password });
  await Promise.all(Array.from({ length: 10 }, () => guess(stranger, "wrong")));
  assert.equal((await guess(stranger, PASSWORD)).status, 429);

  const password = "a different passphrase";
  assert.equal((await guess(signedOut, PASSWORD)).status, 200);
  const change = { password: PASSWORD, newPassword: password };
  assert.equal((await owner.send("POST", "/profile/password", change)).status, 200);
  assert.equal((await guess(stranger, password)).status, 429);

  // A known browser gets few guesses too
  await Promise.all(Array.from({ length: 10 }, () => guess(signedOut, "wrong")));
  assert.equal((await guess(signedOut, password)).status, 429);
});

test("changes sent by other sites are refused", async () => {
  const user = await signUp("csrf@example.com");
  for (const headers of [
    { Origin: "https://evil.example" },
    { Origin: "null" },
    { "Sec-Fetch-Site": "same-site" }, // another cwnel.com app
    { "Sec-Fetch-Site": "cross-site" },
  ]) {
    const { status } = await user.send("POST", "/logout", {}, headers);
    assert.equal(status, 403, JSON.stringify(headers));
  }
  assert.ok((await user.send("GET", "/session")).body.user);
});

test("SQL in a field is only text", async () => {
  const user = await signUp("sql@example.com");
  const displayName = "'); DROP TABLE users; --";
  assert.equal((await user.send("PATCH", "/profile", { displayName })).status, 200);
  assert.equal((await user.send("GET", "/session")).body.user.displayName, displayName);
  assert.equal((await login("' OR 1=1 --", PASSWORD)).status, 401);
});

test("worlds can be saved, listed, opened, and deleted", async () => {
  const user = await signUp("worlds@example.com");
  const world = createWorld(DEFAULT_PARAMS, "Aldermoor");
  const path = `/worlds/${world.id}`;
  assert.equal((await user.send("PUT", path, { world, replaces: [] })).status, 200);
  assert.deepEqual((await user.send("GET", path)).body, world);
  assert.deepEqual((await user.send("GET", "/worlds")).body, [
    { id: world.id, name: "Aldermoor", updatedAt: world.updatedAt },
  ]);

  const newer = { ...world, name: "Newer", updatedAt: "2030-01-01T00:00:00.000Z" };
  assert.equal((await user.send("PUT", path, { world: newer, replaces: [] })).status, 409);
  const replaces = [world.updatedAt];
  assert.equal((await user.send("PUT", path, { world: newer, replaces })).status, 200);
  assert.equal((await user.send("PUT", path, { world, replaces })).status, 409);
  assert.equal((await user.send("GET", path)).body.name, "Newer");
  // A browser unsure which of its saves was stored lists them all
  const unsure = [world.updatedAt, newer.updatedAt];
  const newest = { ...newer, updatedAt: "2030-01-02T00:00:00.000Z" };
  assert.equal((await user.send("PUT", path, { world: newest, replaces: unsure })).status, 200);

  await user.send("DELETE", path);
  assert.equal((await user.send("GET", path)).status, 404);
});

test("nobody can reach another account's worlds", async () => {
  const owner = await signUp("owner@example.com");
  const other = await signUp("other@example.com");
  const world = createWorld(DEFAULT_PARAMS, "Private");
  const path = `/worlds/${world.id}`;
  await owner.send("PUT", path, { world, replaces: [] });

  assert.equal((await other.send("GET", path)).status, 404);
  assert.deepEqual((await other.send("GET", "/worlds")).body, []);
  await other.send("DELETE", path);
  const theirs = { ...world, name: "Taken over" };
  await other.send("PUT", path, { world: theirs, replaces: [world.updatedAt] });
  assert.equal((await owner.send("GET", path)).body.name, "Private");

  for (const [method, p] of [["GET", "/worlds"], ["GET", path], ["PUT", path], ["DELETE", path]]) {
    assert.equal((await browser().send(method, p, method === "PUT" ? {} : undefined)).status, 401);
  }
});

test("damaged and oversized worlds are refused", async () => {
  const user = await signUp("damaged@example.com");
  const world = createWorld(DEFAULT_PARAMS);
  const path = `/worlds/${world.id}`;
  const put = (body: unknown, to = path) => user.send("PUT", to, body);
  assert.equal((await put({ world: { ...world, events: "x" } })).status, 400);
  assert.equal((await put({ world }, "/worlds/00000000-0000-4000-8000-000000000000")).status, 400);
  assert.equal((await put({ world }, "/worlds/not-an-id")).status, 404);
  assert.equal((await put({ world, junk: "x".repeat(6_000_000) })).status, 413);
});

test("an account's storage is limited, even with saves at the same time", async () => {
  const user = await signUp("full@example.com");
  const { rows } = await db.query(`SELECT id FROM users WHERE email = 'full@example.com'`);
  await db.query(
    `INSERT INTO worlds SELECT $1, gen_random_uuid(), 'x', 'x', '{}' FROM generate_series(1, 99)`,
    [rows[0].id]
  );
  const results = await Promise.all(
    [1, 2, 3].map(() => {
      const world = createWorld(DEFAULT_PARAMS);
      return user.send("PUT", `/worlds/${world.id}`, { world, replaces: [] });
    })
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 413, 413]);
});

test("one account can't hold many transfers open, and dropped ones free their place", async () => {
  const user = await signUp("transfers@example.com");
  const world = createWorld(DEFAULT_PARAMS);
  const path = `/worlds/${world.id}`;
  await user.send("PUT", path, { world, replaces: [] });

  // Two saves that never finish sending
  const { port } = new URL(url);
  const stalled = [1, 2].map(() => {
    const socket = connect(Number(port), "localhost");
    socket.on("error", () => {});
    socket.write(
      `PUT /api${path} HTTP/1.1\r\nHost: localhost:${port}\r\nOrigin: ${url}\r\n` +
        `Cookie: ${user.cookie}\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{`
    );
    return socket;
  });
  const status = async () => (await user.send("GET", path)).status;
  const until = async (wanted: number) => {
    for (let i = 0; i < 100 && (await status()) !== wanted; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(await status(), wanted);
  };
  await until(429);
  const other = await signUp("transfers-other@example.com");
  assert.equal((await other.send("GET", path)).status, 404); // others aren't held up
  stalled.forEach((socket) => socket.destroy());
  await until(200);
});

test("connections dropped during the sign-in check don't use up places", async () => {
  const user = await signUp("dropped@example.com");
  const world = createWorld(DEFAULT_PARAMS);
  await user.send("PUT", `/worlds/${world.id}`, { world, replaces: [] });

  // Holds each sign-in check until told to go on
  let checking = 0;
  let goOn = () => {};
  let held: Promise<void> | null = new Promise((resolve) => (goOn = resolve));
  const slow = createApp({
    db: {
      ...db,
      async query(sql, params) {
        if (held && sql.includes("FROM sessions")) {
          checking++;
          await held;
        }
        return db.query(sql, params);
      },
    },
    sendEmail: null,
    appUrl: url,
    secure: false,
    clientDist: "/nonexistent",
  });
  let closed = 0;
  const server = createServer((req, res) => {
    res.once("close", () => closed++);
    slow(req, res);
  }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(done());
  };
  try {
    const address = `http://localhost:${(server.address() as AddressInfo).port}/api/worlds/${world.id}`;
    const headers = { Cookie: user.cookie };
    const abort = new AbortController();
    const dropped = [1, 2].map(() =>
      fetch(address, { headers, signal: abort.signal }).catch(() => {})
    );
    await until(() => checking === 2);
    abort.abort();
    await Promise.all(dropped);
    await until(() => closed === 2);
    held = null;
    goOn();
    await new Promise((r) => setTimeout(r, 100)); // let the dropped requests carry on
    assert.equal((await fetch(address, { headers })).status, 200);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("a full site refuses new worlds but still saves ones that don't grow", async () => {
  const full = createApp({
    db,
    sendEmail: null,
    appUrl: url,
    secure: false,
    clientDist: "/nonexistent",
    maxSiteBytes: 1,
  }).listen(0);
  await new Promise((resolve) => full.once("listening", resolve));
  try {
    const user = await signUp("site-full@example.com");
    const world = createWorld(DEFAULT_PARAMS, "Kept");
    await user.send("PUT", `/worlds/${world.id}`, { world, replaces: [] });
    const origin = `http://localhost:${(full.address() as AddressInfo).port}`;
    const put = async (w: typeof world) =>
      (
        await fetch(`${origin}/api/worlds/${w.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Origin: origin, Cookie: user.cookie },
          body: JSON.stringify({ world: w, replaces: [world.updatedAt] }),
        })
      ).status;
    assert.equal(await put(createWorld(DEFAULT_PARAMS)), 507);
    assert.equal(await put({ ...world, name: "Kep2" }), 200);
  } finally {
    full.close();
    full.closeAllConnections();
  }
});

test("changing the password needs the old one and signs out other devices", async () => {
  const here = await signUp("change@example.com");
  const elsewhere = browser();
  await elsewhere.send("POST", "/login", { email: "change@example.com", password: PASSWORD });
  const newPassword = "a different passphrase";
  const change = (password: string) =>
    here.send("POST", "/profile/password", { password, newPassword });
  assert.equal((await change("wrong")).status, 403);
  assert.equal((await change(PASSWORD)).status, 200);
  assert.ok((await here.send("GET", "/session")).body.user);
  assert.equal((await elsewhere.send("GET", "/session")).body.user, null);
  assert.equal((await login("change@example.com", PASSWORD)).status, 401);
  assert.equal((await login("change@example.com", newPassword)).status, 200);
});

test("changing the email needs the password and a free address", async () => {
  const user = await signUp("before@example.com");
  await signUp("taken@example.com");
  const change = (email: string, password: string) =>
    user.send("POST", "/profile/email", { email, password });
  assert.equal((await change("after@example.com", "wrong")).status, 403);
  assert.equal((await change("taken@example.com", PASSWORD)).status, 409);
  assert.equal((await change("after@example.com", PASSWORD)).status, 200);
  assert.equal((await login("after@example.com", PASSWORD)).status, 200);
});

test("a reset link works once and signs out every device", async () => {
  const user = await signUp("reset@example.com");
  const known = await browser().send("POST", "/password-reset", { email: "reset@example.com" }, {
    "X-Forwarded-Host": "evil.example",
  });
  const unknown = await browser().send("POST", "/password-reset", { email: "no@example.com" });
  assert.deepEqual([known.status, known.body], [unknown.status, unknown.body]);
  for (let i = 0; i < 50 && emails.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(emails.map((e) => e.to), ["reset@example.com"]);

  const token = /https:\/\/maps\.example\/#reset=([\w-]+)/.exec(emails[0].text)![1];
  const password = "brand new passphrase";
  const use = (t: string) => browser().send("POST", "/password-reset/confirm", { token: t, password });
  assert.equal((await use("guess")).status, 400);
  assert.deepEqual((await Promise.all([use(token), use(token)])).map((r) => r.status).sort(), [200, 400]);
  assert.equal((await user.send("GET", "/session")).body.user, null);
  assert.equal((await login("reset@example.com", password)).status, 200);
});

test("made-up reset requests and links don't use up everyone's limits", async () => {
  await signUp("bystander@example.com");
  for (let i = 0; i < 31; i++) {
    const email = `made-up-${i}@example.com`;
    assert.equal((await browser().send("POST", "/password-reset", { email })).status, 200);
  }
  await browser().send("POST", "/password-reset", { email: "bystander@example.com" });
  const sent = () => emails.some((e) => e.to === "bystander@example.com");
  for (let i = 0; i < 50 && !sent(); i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(sent());

  for (let i = 0; i < 601; i += 50) {
    await Promise.all(
      Array.from({ length: 50 }, () =>
        browser().send("POST", "/password-reset/confirm", { token: "guess", password: PASSWORD })
      )
    );
  }
  assert.equal((await login("bystander@example.com", PASSWORD)).status, 200);
});

test("deleting an account removes its worlds", async () => {
  const user = await signUp("gone@example.com");
  const world = createWorld(DEFAULT_PARAMS);
  await user.send("PUT", `/worlds/${world.id}`, { world, replaces: [] });
  assert.equal((await user.send("POST", "/profile/delete", { password: "wrong" })).status, 403);
  assert.equal((await user.send("POST", "/profile/delete", { password: PASSWORD })).status, 200);
  const { rows } = await db.query(`SELECT 1 FROM worlds WHERE id = $1`, [world.id]);
  assert.equal(rows.length, 0);
  assert.equal((await login("gone@example.com", PASSWORD)).status, 401);
});

test("an expired session stops working", async () => {
  const user = await signUp("expired@example.com");
  await db.query(
    `UPDATE sessions SET expires_at = now() - interval '1 second'
     WHERE user_id = (SELECT id FROM users WHERE email = 'expired@example.com')`
  );
  assert.equal((await user.send("GET", "/worlds")).status, 401);
});

test("security headers are set and errors give nothing away", async () => {
  const { headers } = await fetch(`${url}/health`);
  assert.match(headers.get("content-security-policy")!, /script-src 'self';.*frame-ancestors 'none'/);
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("x-powered-by"), null);
  const broken = await fetch(`${url}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: "{",
  });
  assert.deepEqual(await broken.json(), { error: "The server couldn't read that request" });
  assert.equal((await fetch(`${url}/api/nothing`)).status, 404);
});

test("limits end after their window", () => {
  let now = 0;
  const limit = limiter(2, 1000, () => now);
  limit.hit("a");
  limit.hit("a");
  assert.throws(() => limit.hit("a"));
  limit.hit("b");
  now = 1000;
  limit.hit("a");
});
