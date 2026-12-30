import path from "path";
import { createApp } from "./server/app";
import { migrate, openDatabase, type Db } from "./server/db";
import { openEmail } from "./server/email";

const port = parseInt(process.env.PORT || "3000");

/** Retries, so the map maker stays up while the database is down. */
async function prepare(db: Db) {
  try {
    await migrate(db);
    console.log("Accounts are ready");
  } catch (error) {
    console.error("Couldn't prepare the database, trying again soon:", error);
    setTimeout(() => void prepare(db), 10_000);
  }
}

async function start() {
  const db = await openDatabase();
  if (db) void prepare(db);
  else console.log("No database is set up, so accounts are off");

  const server = createApp({
    db,
    sendEmail: openEmail(),
    appUrl: process.env.APP_URL || "http://localhost:5173",
    secure: process.env.NODE_ENV === "production",
    clientDist: path.join(__dirname, "public"),
  }).listen(port, () => {
    console.log(`terrafactorem listening on port ${port}`);
  });
  // Slow requests can't hold connections open for long
  server.requestTimeout = 30_000;
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
