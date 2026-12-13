"use client";

import type { Passkey } from "@aws-amplifygen3/auth-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackIcon, BinIcon, ChevronRightIcon, KeyIcon, PlusIcon, SignOutIcon } from "@/components/icons";
import { formatAdded } from "@/lib/client/format";
import { addPasskey, deletePasskey, lastSignInMethod, listPasskeys, signOut, usePasskeysAvailable } from "@/lib/client/session";

const HOW: Record<string, string> = {
  email: "Signed in with email",
  passkey: "Signed in with a passkey",
};

export function initialOf(email: string): string {
  return (email.trim()[0] ?? "?").toUpperCase();
}

/** Desktop: a popover under the avatar. Tablet and phone: a bottom sheet over the scrim (CSS decides). */
export function AccountMenu({ email, onClose }: { email: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLElement>(null);
  const passkeysAvailable = usePasskeysAvailable();
  const [view, setView] = useState<"menu" | "passkeys">("menu");
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [how] = useState(() => {
    const method = lastSignInMethod();
    return method ? HOW[method] : null;
  });

  const loadPasskeys = useCallback(
    () =>
      listPasskeys().then(setPasskeys, (error: unknown) => {
        console.error("Couldn't list passkeys", error);
      }),
    [],
  );

  useEffect(() => {
    if (passkeysAvailable) void loadPasskeys();
  }, [loadPasskeys, passkeysAvailable]);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (work: () => Promise<string | "cancelled" | null>, after?: () => void) => {
    setBusy(true);
    setMessage(null);
    const problem = await work();
    setBusy(false);
    if (problem && problem !== "cancelled") setMessage(problem);
    else if (!problem) after?.();
  };

  const count = passkeys === null ? "" : passkeys.length === 0 ? "None" : `${passkeys.length} saved`;

  return (
    <>
      <div className="hm-scrim hm-acct-scrim" onClick={onClose} aria-hidden="true" />
      <section
        ref={dialogRef}
        className="gc-sheet hm-sheet hm-acct"
        role="dialog"
        aria-modal="true"
        aria-label={view === "menu" ? "Account" : "Passkeys"}
        tabIndex={-1}
      >
        <span className="gc-grab" aria-hidden="true" />
        {view === "menu" ? (
          <>
            <div className="gc-acct-head">
              <span className="gc-av is-lg" aria-hidden="true">
                {initialOf(email)}
              </span>
              <span className="gc-acct-id">
                <b>{email}</b>
                {how && <em>{how}</em>}
              </span>
            </div>
            <div className="gc-sacts">
              {passkeysAvailable && (
                <button className="gc-sact" type="button" onClick={() => setView("passkeys")}>
                  <KeyIcon />
                  <span>Passkeys</span>
                  <em>{count}</em>
                  <ChevronRightIcon className="gc-chev" />
                </button>
              )}
              <button className="gc-sact" type="button" disabled={busy} onClick={() => void run(signOut, onClose)}>
                <SignOutIcon />
                <span>Sign out</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="hm-acct-bar">
              <button
                className="gc-btn gc-btn-icon gc-btn-bare"
                type="button"
                aria-label="Back"
                onClick={() => {
                  setMessage(null);
                  setView("menu");
                }}
              >
                <BackIcon />
              </button>
              <h2 className="hm-acct-h">Passkeys</h2>
            </div>
            {passkeys && passkeys.length > 0 && (
              <ul className="gc-sacts">
                {passkeys.map((passkey) => {
                  const name = passkey.name || "Passkey";
                  return (
                    <li key={passkey.id} className="gc-sact hm-pk">
                      <KeyIcon />
                      <span className="hm-pk-name">{name}</span>
                      {passkey.createdAt && <em>{formatAdded(passkey.createdAt)}</em>}
                      <button
                        className="gc-btn gc-btn-icon gc-btn-bare"
                        type="button"
                        aria-label={`Remove ${name} passkey`}
                        disabled={busy}
                        onClick={() => void run(() => deletePasskey(passkey.id), () => void loadPasskeys())}
                      >
                        <BinIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <button
              className="gc-btn hm-acct-add"
              type="button"
              disabled={busy}
              onClick={() => void run(addPasskey, () => void loadPasskeys())}
            >
              <PlusIcon />
              Add a passkey
            </button>
          </>
        )}
        {message && (
          <p className="hm-acct-msg" role="alert">
            {message}
          </p>
        )}
      </section>
    </>
  );
}
