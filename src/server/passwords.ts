import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "crypto";
import { HttpError } from "./errors";

/** An OWASP-recommended setting. Each hash takes 32 MB, so few may run at once. */
const N = 2 ** 15;
const R = 8;
const P = 3;
const KEY_LENGTH = 32;
const MAX_RUNNING = 2;
const MAX_WAITING = 40;

let running = 0;
const waiting: (() => void)[] = [];

async function derive(password: string, salt: Buffer, options: ScryptOptions) {
  if (running >= MAX_RUNNING) {
    if (waiting.length >= MAX_WAITING) {
      throw new HttpError(503, "The server is busy. Try again in a minute");
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running++;
  }
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(
        password.normalize("NFKC"),
        salt,
        KEY_LENGTH,
        { ...options, maxmem: 64 * 1024 * 1024 },
        (error, key) => (error ? reject(error) : resolve(key))
      )
    );
  } finally {
    // Hand this place straight to the next in line, if anyone is waiting
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

/** The settings are stored with the hash, so they can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, { N, r: R, p: P });
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

/** Checked when no account matches, so that takes as long as a wrong password. */
const NO_ACCOUNT = `scrypt$${N}$${R}$${P}$${randomBytes(16).toString("base64")}$${randomBytes(
  KEY_LENGTH
).toString("base64")}`;

export async function checkPassword(password: string, stored = NO_ACCOUNT): Promise<boolean> {
  const [, n, r, p, salt, key] = stored.split("$");
  const actual = await derive(password, Buffer.from(salt, "base64"), {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return timingSafeEqual(actual, Buffer.from(key, "base64"));
}
