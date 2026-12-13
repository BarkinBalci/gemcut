"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { BrandLink } from "@/components/Logo";
import { KeyIcon } from "@/components/icons";
import { formatLength } from "@/lib/client/format";
import { sendSignInCode, signInWithCode, signInWithPasskey, useAuth, usePasskeysAvailable } from "@/lib/client/session";

// Matches plugins.emailOtp.otpLength in amplify.jsonc.
const CODE_LENGTH = 6;
// The backend sends one address at most five auth emails a minute, and refuses the rest with a 429.
const RESEND_AFTER_SEC = 60;

export function SignInScreen() {
  const auth = useAuth();
  const passkeys = usePasskeysAvailable();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  // Already signed in, as after the back button: nothing to do here. A sign-in in progress navigates itself.
  useEffect(() => {
    if (auth.status === "signed-in" && !busy) router.replace("/");
  }, [auth.status, busy, router]);

  const sendCode = async (event?: FormEvent) => {
    event?.preventDefault();
    const address = email.trim();
    if (!address || busy) return;
    setBusy(true);
    setMessage(null);
    const problem = await sendSignInCode(address);
    setBusy(false);
    if (problem) {
      setMessage(problem);
      return;
    }
    setEmail(address);
    setSentAt(Date.now());
  };

  const passkeySignIn = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const problem = await signInWithPasskey();
    if (problem === null) {
      router.replace("/");
      return;
    }
    setBusy(false);
    if (problem === "cancelled") emailRef.current?.focus();
    else setMessage(problem);
  };

  const verify = async (code: string) => {
    setBusy(true);
    setMessage(null);
    const problem = await signInWithCode(email, code);
    if (problem === null) {
      router.replace("/");
      return;
    }
    setBusy(false);
    setMessage(problem);
    return problem;
  };

  return (
    <div className="si-page">
      <header className="gc-top">
        <BrandLink />
      </header>
      <main className="si-main">
        {auth.status === "unavailable" ? (
          <div className="gc-auth">
            <h1 className="gc-auth-h">Sign in</h1>
            <p className="si-msg">Sign-in isn&apos;t available on this server.</p>
          </div>
        ) : sentAt === null ? (
          <form className="gc-auth" onSubmit={sendCode}>
            <h1 className="gc-auth-h">Sign in</h1>
            {passkeys && (
              <>
                <button className="gc-btn" type="button" disabled={busy} onClick={() => void passkeySignIn()}>
                  <KeyIcon />
                  Sign in with a passkey
                </button>
                <div className="gc-or">
                  <span>or</span>
                </div>
              </>
            )}
            <label className="gc-field">
              <input
                ref={emailRef}
                type="email"
                placeholder="Email"
                aria-label="Email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
              />
            </label>
            <button className="gc-btn gc-btn-primary" type="submit" disabled={busy}>
              Email me a code
            </button>
            {message && (
              <p className="si-msg" role="alert">
                {message}
              </p>
            )}
          </form>
        ) : (
          <CodeStep
            email={email}
            sentAt={sentAt}
            busy={busy}
            message={message}
            onVerify={verify}
            onResend={() => void sendCode()}
            onChange={() => {
              setSentAt(null);
              setMessage(null);
            }}
          />
        )}
      </main>
    </div>
  );
}

function CodeStep({
  email,
  sentAt,
  busy,
  message,
  onVerify,
  onResend,
  onChange,
}: {
  email: string;
  sentAt: number;
  busy: boolean;
  message: string | null;
  onVerify: (code: string) => Promise<string | undefined>;
  onResend: () => void;
  onChange: () => void;
}) {
  const [code, setCode] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const waitSec = useCountdown(sentAt, RESEND_AFTER_SEC);

  const enter = async (value: string) => {
    setCode(value);
    if (value.length < CODE_LENGTH) return;
    // The last digit signs in; there is no button.
    const problem = await onVerify(value);
    if (problem) {
      setCode("");
      inputRef.current?.focus();
    }
  };

  return (
    <div className="gc-auth">
      <h1 className="gc-auth-h">Check your email</h1>
      <p className="gc-auth-sub">
        {email}{" "}
        <button className="gc-link" type="button" onClick={onChange}>
          Change
        </button>
      </p>
      <CodeField value={code} disabled={busy} inputRef={inputRef} onChange={(value) => void enter(value)} />
      {message && (
        <p className="si-msg" role="alert">
          {message}
        </p>
      )}
      <p className="gc-legal">
        <button
          className="gc-link"
          type="button"
          disabled={busy || waitSec > 0}
          onClick={() => {
            setCode("");
            onResend();
          }}
        >
          Resend code
        </button>
        {waitSec > 0 && <span className="gc-time">{formatLength(waitSec)}</span>}
      </p>
    </div>
  );
}

function CodeField({
  value,
  disabled,
  inputRef,
  onChange,
}: {
  value: string;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const next = Math.min(value.length, CODE_LENGTH - 1);

  return (
    <div className="gc-code si-code">
      {/* One real input under the boxes, so typing, pasting and the phone's code suggestion all work. */}
      <input
        ref={inputRef}
        className="si-code-input"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label={`${CODE_LENGTH}-digit code`}
        autoFocus
        disabled={disabled}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => onChange(event.currentTarget.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
      />
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <span key={i} className={`gc-digit${focused && !disabled && i === next ? " is-next" : ""}`} aria-hidden="true">
          {value[i] ?? ""}
        </span>
      ))}
    </div>
  );
}

function useCountdown(from: number, seconds: number): number {
  const [now, setNow] = useState(from);
  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current - from >= seconds * 1000) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [from, seconds]);
  return Math.min(seconds, Math.max(0, Math.ceil(seconds - (now - from) / 1000)));
}
