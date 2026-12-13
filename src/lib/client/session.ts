import type { AuthError, Passkey } from "@aws-amplifygen3/auth-js";
import type { SessionState } from "@aws-amplifygen3/auth-js/client";
import { type BackendClient, createClient } from "@aws-amplifygen3/backend-client-js";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AUTH_STORAGE_KEY } from "@/lib/session";
import { claimGuestVideos } from "./api";

let client: BackendClient | null | undefined;

/** The browser's sign-in client, or null when this build has no backend. Call it only in the browser. */
export function backend(): BackendClient | null {
  if (client === undefined) {
    const url = process.env.AMPLIFY_BACKEND_URL;
    const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    // Deployed, the backend has its own host, so the client runs in token mode and would keep the
    // session in localStorage, out of the API routes' sight; a cookie on this site lets them read it.
    // The local stack shares localhost, uses its own cookie and ignores this.
    client = url && key ? createClient(url, key, { auth: { sessionStore: "cookie", storageKey: AUTH_STORAGE_KEY } }) : null;
  }
  return client;
}

export type AuthState =
  | { status: "checking" }
  | { status: "unavailable" }
  | { status: "signed-out" }
  | { status: "signed-in"; userId: string; email: string };

const CHECKING: AuthState = { status: "checking" };
const UNAVAILABLE: AuthState = { status: "unavailable" };
const SIGNED_OUT: AuthState = { status: "signed-out" };

const subscribe = (onChange: () => void) => backend()?.auth.$store.subscribe(onChange) ?? (() => {});
const getSnapshot = (): SessionState | null => backend()?.auth.$store.get() ?? null;
const getServerSnapshot = (): SessionState | null | undefined => undefined;

export function useAuth(): AuthState {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (state === undefined) return CHECKING;
  if (state === null) return UNAVAILABLE;
  if (state.data) {
    return { status: "signed-in", userId: state.data.user.id, email: state.data.user.email ?? "" };
  }
  return state.isPending ? CHECKING : SIGNED_OUT;
}

let passkeyOrigins: Promise<string[]> | undefined;

// A passkey works only on the origins the backend's relying party lists (amplify.jsonc), so a
// deployment URL other than the environment's own offers the emailed code only.
function loadPasskeyOrigins(): Promise<string[]> {
  passkeyOrigins ??= (async () => {
    const auth = backend()?.auth;
    if (!auth) return [];
    const { data } = await auth.getMethods();
    return data?.passkey ? (data.passkeyRelyingParty?.origins ?? []) : [];
  })().catch((error: unknown) => {
    console.error("Couldn't read the sign-in methods", error);
    passkeyOrigins = undefined;
    return [];
  });
  return passkeyOrigins;
}

export function usePasskeysAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    void loadPasskeyOrigins().then((origins) => {
      if (live) setAvailable(origins.includes(window.location.origin));
    });
    return () => {
      live = false;
    };
  }, []);
  return available;
}

export type SignInMethod = "email" | "passkey";
const METHOD_KEY = "gemcut:sign-in-method";

export function lastSignInMethod(): SignInMethod | null {
  try {
    const value = localStorage.getItem(METHOD_KEY);
    return value === "email" || value === "passkey" ? value : null;
  } catch {
    return null;
  }
}

function rememberSignIn(method: SignInMethod) {
  try {
    localStorage.setItem(METHOD_KEY, method);
  } catch {
    // Private browsing: the account menu just won't say how.
  }
}

let claimedFor: string | null = null;

/** Moves this browser's signed-out videos to the user. Resolves to how many moved. */
export async function claimGuestVideosFor(userId: string): Promise<number> {
  if (claimedFor === userId) return 0;
  claimedFor = userId;
  try {
    return (await claimGuestVideos()).claimed;
  } catch (error) {
    claimedFor = null;
    throw error;
  }
}

async function finishSignIn(method: SignInMethod) {
  rememberSignIn(method);
  const userId = backend()?.auth.$store.get().data?.user.id;
  if (!userId) return;
  try {
    await claimGuestVideosFor(userId);
  } catch (error) {
    // Home tries again when it sees the signed-in user.
    console.error("Moving signed-out videos to the account failed", error);
  }
}

const OFFLINE = "Can't reach Gemcut. Check your connection and try again.";

function describe(error: AuthError, fallback: string): string {
  if (error.status === 0) return OFFLINE;
  if (error.status === 429) {
    return error.retryAfter ? `Too many tries. Try again in ${error.retryAfter} seconds.` : "Too many tries. Try again in a minute.";
  }
  switch (error.code) {
    case "INVALID_OTP":
      return "That code isn't right.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many tries. Send a new code.";
    case "INVALID_EMAIL":
      return "Enter a whole email address.";
    case "PASSKEY_USER_VERIFICATION_REQUIRED":
      return error.message;
    default:
      return fallback;
  }
}

// @simplewebauthn's ceremony errors (a cancelled prompt, no passkey on this device) carry ERROR_ codes.
function isCeremonyError(error: AuthError): boolean {
  return typeof error.code === "string" && error.code.startsWith("ERROR_");
}

// The actions below resolve to a sentence to show, or null when they worked.

export async function sendSignInCode(email: string): Promise<string | null> {
  const auth = backend()?.auth;
  if (!auth) return OFFLINE;
  const { error } = await auth.emailOtp.sendVerificationOtp({ email });
  return error ? describe(error, "Couldn't send the code. Try again.") : null;
}

export async function signInWithCode(email: string, code: string): Promise<string | null> {
  const auth = backend()?.auth;
  if (!auth) return OFFLINE;
  const { data, error } = await auth.signIn.emailOtp({ email, otp: code });
  if (error) return describe(error, "Couldn't sign you in. Try again.");
  if (!data.session) return "Couldn't sign you in. Try again.";
  await finishSignIn("email");
  return null;
}

/** "cancelled" when the person closed the prompt or this device has no passkey for Gemcut. */
export async function signInWithPasskey(): Promise<string | "cancelled" | null> {
  const auth = backend()?.auth;
  if (!auth) return OFFLINE;
  const { data, error } = await auth.signIn.passkey();
  if (error) return isCeremonyError(error) ? "cancelled" : describe(error, "Couldn't sign in with that passkey.");
  if (!data.session) return "Couldn't sign in with that passkey.";
  await finishSignIn("passkey");
  return null;
}

export async function signOut(): Promise<string | null> {
  const auth = backend()?.auth;
  if (!auth) return null;
  const { error } = await auth.signOut();
  if (error) return describe(error, "Couldn't sign you out. Try again.");
  claimedFor = null;
  return null;
}

export async function listPasskeys(): Promise<Passkey[]> {
  const auth = backend()?.auth;
  if (!auth) return [];
  const { data, error } = await auth.passkey.listUserPasskeys();
  if (error) throw error;
  return data.passkeys;
}

export async function addPasskey(): Promise<string | "cancelled" | null> {
  const auth = backend()?.auth;
  if (!auth) return OFFLINE;
  const { error } = await auth.passkey.addPasskey({ name: deviceName() });
  if (!error) return null;
  if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "This device already has a passkey for Gemcut.";
  return isCeremonyError(error) ? "cancelled" : describe(error, "Couldn't add the passkey. Try again.");
}

export async function deletePasskey(id: string): Promise<string | null> {
  const auth = backend()?.auth;
  if (!auth) return OFFLINE;
  const { error } = await auth.passkey.deletePasskey({ id });
  return error ? describe(error, "Couldn't remove the passkey. Try again.") : null;
}

// Browsers don't say which authenticator saved a passkey, so the list names it after this device.
function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Mac OS X/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  if (/CrOS/.test(ua)) return "Chromebook";
  if (/Linux/.test(ua)) return "Linux";
  return "Passkey";
}
