import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { createServerAuth, getSessionCookie } from "@aws-amplifygen3/auth-js/server";
import { cookies } from "next/headers";

import { AUTH_STORAGE_KEY } from "@/lib/session";

import { backendConfig, GUEST_COOKIE } from "./config";
import { HttpError } from "./http";

/** Who a video belongs to: a signed-in user, or a signed-out browser by its guest key's SHA-256. */
export type Owner = { kind: "user"; userId: string } | { kind: "guest"; keyHash: Buffer };

type CookieJar = Awaited<ReturnType<typeof cookies>>;

const GUEST_KEY = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url without padding
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The signed-in user, read the way the Amplify docs give for server code: `createServerAuth` with
 * the request's cookies. Deployed, the browser client keeps its session in a cookie on this site
 * (`sessionStore: 'cookie'`); on the local stack it is the backend's own cookie on localhost.
 */
export async function signedInUserId(jar?: CookieJar): Promise<string | undefined> {
  const backend = backendConfig();
  if (!backend) return undefined;
  const store = jar ?? (await cookies());
  // Most signed-out requests carry no session cookie and never reach the backend.
  if (!getSessionCookie(store, { storageKey: AUTH_STORAGE_KEY })) return undefined;

  const auth = createServerAuth({
    baseUrl: `${backend.url}/auth`,
    publishableKey: backend.publishableKey,
    cookies: store,
    storageKey: AUTH_STORAGE_KEY,
    // The backend may extend or end the session while reading it.
    setCookies: (list) => {
      for (const cookie of list) store.set(cookie.name, cookie.value, cookie.options);
    },
  });
  const { data, error } = await auth.getUser();
  if (data.user) return data.user.id;
  if (error) {
    // Treating this as signed out would show the browser's guest library instead.
    console.error("Reading the session failed", error);
    throw new HttpError(503, "Couldn't check your sign-in. Try again in a moment.");
  }
  return undefined;
}

export async function currentOwner(): Promise<Owner | undefined> {
  const jar = await cookies();
  const userId = await signedInUserId(jar);
  if (userId) return { kind: "user", userId };
  const keyHash = guestKeyHash(jar);
  return keyHash ? { kind: "guest", keyHash } : undefined;
}

/** A signed-out browser without a guest key gets one with its first upload. */
export async function ownerForUpload(request: Request): Promise<Owner> {
  const owner = await currentOwner();
  if (owner) return owner;
  const key = randomBytes(GUEST_COOKIE.keyBytes).toString("base64url");
  (await cookies()).set(GUEST_COOKIE.name, key, guestCookieOptions(request, GUEST_COOKIE.maxAgeSec));
  return { kind: "guest", keyHash: hashGuestKey(key) };
}

export function hasGuestCookie(jar: CookieJar): boolean {
  return jar.has(GUEST_COOKIE.name);
}

export function guestKeyHash(jar: CookieJar): Buffer | undefined {
  const key = jar.get(GUEST_COOKIE.name)?.value;
  return key && GUEST_KEY.test(key) ? hashGuestKey(key) : undefined;
}

export function forgetGuestKey(jar: CookieJar, request: Request): void {
  jar.set(GUEST_COOKIE.name, "", guestCookieOptions(request, 0));
}

function hashGuestKey(key: string): Buffer {
  return createHash("sha256").update(Buffer.from(key, "base64url")).digest();
}

function guestCookieOptions(request: Request, maxAge: number) {
  const url = new URL(request.url);
  // Deployed, request.url may not show the public https origin, so Amplify's own variable decides.
  const deployed = Boolean(process.env.AMPLIFY_ENVIRONMENT_NAME);
  const plainLocalhost = !deployed && url.protocol === "http:" && LOOPBACK.has(url.hostname);
  return { httpOnly: true, secure: !plainLocalhost, sameSite: "lax" as const, path: "/", maxAge };
}
