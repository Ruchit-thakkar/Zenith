"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
} from "firebase/auth";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { ZenithLogo } from "@/components/ZenithLogo";
import { auth, googleProvider } from "@/lib/firebase";
import { useVisualViewport } from "@/hooks/useVisualViewport";

type AuthMode = "login" | "register";

interface AuthScreenProps {
  initialMode?: AuthMode;
  initialError?: string | null;
}

export function mapFirebaseAuthError(code: string | undefined, fallbackMessage?: string): string {
  switch (code) {
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/unauthorized-domain":
      return "Domain not authorized in Firebase Console. Add this hostname under Authentication -> Settings -> Authorized domains.";
    case "auth/operation-not-allowed":
      return "This sign-in provider is not enabled in Firebase Console.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Redirecting to Google Sign-In...";
    case "auth/popup-closed-by-user":
      return "Sign-in popup was closed before completing.";
    case "auth/cancelled-popup-request":
      return "Previous sign-in popup was cancelled.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method.";
    case "auth/invalid-api-key":
    case "auth/app-deleted":
      return "Invalid Firebase configuration. Check your NEXT_PUBLIC_FIREBASE_* keys.";
    case "auth/network-request-failed":
      return "Network error. Check your internet connection and try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    default:
      if (code) {
        return `Sign-in failed (${code}).`;
      }
      return fallbackMessage || "Sign-in failed. Please try again.";
  }
}

function shouldPreferRedirect(): boolean {
  if (typeof window === "undefined") return false;
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const isCoarsePointer = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  return Boolean(isStandalone || isCoarsePointer);
}

export function AuthScreen({ initialMode = "login", initialError = null }: AuthScreenProps) {
  const router = useRouter();
  const { viewportHeight } = useVisualViewport();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setConfirmPassword("");
    router.replace(nextMode === "login" ? "/login" : "/register");
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (mode === "register" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!auth) {
      setError("Firebase authentication is not configured.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "login") {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      }
      router.replace("/");
    } catch (err) {
      const fbErr = err as { code?: string; message?: string };
      setError(mapFirebaseAuthError(fbErr?.code, fbErr?.message));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    if (!auth || !googleProvider) {
      setError("Firebase authentication is not configured.");
      return;
    }

    setBusy(true);
    try {
      if (shouldPreferRedirect()) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      // Guard against about:blank popup hangs where promise neither resolves nor rejects promptly
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject({ code: "auth/popup-blocked" }), 45_000);
      });

      await Promise.race([signInWithPopup(auth, googleProvider), timeoutPromise]);
      router.replace("/");
    } catch (err) {
      const fbErr = err as { code?: string; message?: string };
      const code = fbErr?.code;
      if (
        code === "auth/popup-blocked" ||
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" ||
        code === "auth/operation-not-supported-in-this-environment"
      ) {
        if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            const rErr = redirectErr as { code?: string; message?: string };
            setError(mapFirebaseAuthError(rErr?.code, rErr?.message));
          }
        } else {
          setError(mapFirebaseAuthError(code, fbErr?.message));
        }
      } else {
        setError(mapFirebaseAuthError(code, fbErr?.message));
      }
    } finally {
      setBusy(false);
    }
  };

  const containerStyle = viewportHeight
    ? { minHeight: `${viewportHeight}px` }
    : undefined;

  return (
    <main
      style={containerStyle}
      className="min-h-dvh w-full flex flex-col items-center justify-center bg-[var(--bg)] px-4 py-8"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <ZenithLogo size={52} />
          <h1 className="mt-3 text-[28px] font-semibold tracking-tight text-[var(--text-primary)]">
            Zenith
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            {mode === "login"
              ? "Sign in to sync your launcher across devices"
              : "Create an account to save your launcher"}
          </p>
        </div>

        {/* Mode Tabs */}
        <div
          className="mt-6 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1"
          role="tablist"
          aria-label="Authentication mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => switchMode("login")}
            className={`rounded-lg py-2 text-[14px] font-semibold transition-colors ${
              mode === "login"
                ? "bg-[var(--surface)] text-[var(--accent-label)] border border-[var(--border)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => switchMode("register")}
            className={`rounded-lg py-2 text-[14px] font-semibold transition-colors ${
              mode === "register"
                ? "bg-[var(--surface)] text-[var(--accent-label)] border border-[var(--border)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleEmailSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="auth-email"
              className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5"
            >
              Email
            </label>
            <div className="relative flex items-center">
              <Mail
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={(e) =>
                  e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" })
                }
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2.5 pl-10 pr-3.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5"
            >
              Password
            </label>
            <div className="relative flex items-center">
              <Lock
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={(e) =>
                  e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" })
                }
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2.5 pl-10 pr-10 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5"
              >
                Confirm password
              </label>
              <div className="relative flex items-center">
                <Lock
                  className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  id="auth-confirm-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onFocus={(e) =>
                    e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" })
                  }
                  placeholder="Repeat your password"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2.5 pl-10 pr-3.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="text-[12px] text-[var(--danger)]" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[var(--accent)] py-2.5 text-[14px] font-semibold text-[var(--accent-text)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy
              ? mode === "login"
                ? "Signing in..."
                : "Creating account..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-[var(--border)]" />
          <span className="text-[12px] text-[var(--text-secondary)]">or</span>
          <div className="h-px flex-1 bg-[var(--border)]" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleSignIn}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2.5 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
          <span>{busy ? "Connecting to Google..." : "Continue with Google"}</span>
        </button>
      </div>
    </main>
  );
}
