"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, LockKeyhole, Mail, Sparkles, UserRound } from "lucide-react";

type AuthFormProps = {
  mode: "sign-in" | "sign-up";
  initialNotice?: string;
};

export function AuthForm({ mode, initialNotice = "" }: AuthFormProps) {
  const isSignUp = mode === "sign-up";
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");
    if (isSignUp && password !== confirmPassword) {
      setError("Your passwords don't match.");
      setSubmitting(false);
      return;
    }

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: isSignUp ? formData.get("name") : undefined,
          email: formData.get("email"),
          password,
        }),
      });
      const result: { message?: string; needsVerification?: boolean } =
        await response.json();

      if (!response.ok) {
        setError(result.message ?? "We couldn't complete your request.");
        return;
      }

      if (isSignUp && result.needsVerification) {
        setNotice("Your account is ready. Check your inbox to verify your email, then sign in.");
        return;
      }

      router.replace("/notebooks");
      router.refresh();
    } catch {
      setError("We couldn't reach the authentication service. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel" aria-labelledby="auth-title">
        <Link className="auth-brand" href="/" aria-label="Agentic Notebook home">
          <span className="auth-brand-mark"><Sparkles size={19} strokeWidth={2.2} /></span>
          <span>folio<span className="auth-brand-period">.</span></span>
        </Link>

        <div className="auth-heading">
          <span className="auth-eyebrow">{isSignUp ? "YOUR SPACE FOR IDEAS" : "WELCOME BACK"}</span>
          <h1 id="auth-title">
            {isSignUp ? "Make room for" : "Pick up where"}
            <br />
            <span>{isSignUp ? "what's next." : "your mind left off."}</span>
          </h1>
          <p>
            {isSignUp
              ? "A calmer place to think, collect, and create with AI."
              : "Your notes, thoughts, and next big idea are waiting."}
          </p>
        </div>

        <button
          className="auth-google-button"
          type="button"
          onClick={() => window.location.assign("/api/auth/google")}
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" width="19" height="19">
            <path fill="#4285F4" d="M19.6 10.23c0-.68-.06-1.36-.18-2H10v3.8h5.39a4.61 4.61 0 0 1-2 3.02v2.47h3.23c1.9-1.75 2.98-4.33 2.98-7.29Z" />
            <path fill="#34A853" d="M10 20c2.7 0 4.97-.9 6.62-2.48l-3.23-2.47c-.9.6-2.05.96-3.39.96-2.6 0-4.8-1.76-5.59-4.13H1.08v2.54A10 10 0 0 0 10 20Z" />
            <path fill="#FBBC05" d="M4.41 11.88a6.01 6.01 0 0 1 0-3.76V5.58H1.08a10 10 0 0 0 0 8.84l3.33-2.54Z" />
            <path fill="#EA4335" d="M10 3.99c1.47 0 2.79.5 3.82 1.52l2.87-2.87C14.96.99 12.7 0 10 0a10 10 0 0 0-8.92 5.58l3.33 2.54C5.2 5.75 7.4 3.99 10 3.99Z" />
          </svg>
          Continue with Google
        </button>

        <div className="auth-divider"><span>or continue with email</span></div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {isSignUp && (
            <label className="auth-field">
              <span>Your name</span>
              <span className="auth-input-wrap">
                <UserRound size={17} aria-hidden="true" />
                <input
                  autoComplete="name"
                  name="name"
                  placeholder="Alex Morgan"
                  minLength={2}
                  maxLength={120}
                  required
                />
              </span>
            </label>
          )}

          <label className="auth-field">
            <span>Email address</span>
            <span className="auth-input-wrap">
              <Mail size={17} aria-hidden="true" />
              <input
                autoComplete="email"
                type="email"
                name="email"
                placeholder="you@example.com"
                maxLength={254}
                required
              />
            </span>
          </label>

          <label className="auth-field">
            <span>Password</span>
            <span className="auth-input-wrap">
              <LockKeyhole size={17} aria-hidden="true" />
              <input
                autoComplete={isSignUp ? "new-password" : "current-password"}
                type={showPassword ? "text" : "password"}
                name="password"
                placeholder="At least 8 characters"
                minLength={8}
                maxLength={128}
                required
              />
              <button
                className="auth-password-toggle"
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>

          {isSignUp && (
            <label className="auth-field">
              <span>Confirm password</span>
              <span className="auth-input-wrap">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  autoComplete="new-password"
                  type={showPassword ? "text" : "password"}
                  name="confirmPassword"
                  placeholder="Re-enter your password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </span>
            </label>
          )}

          {error && <p className="auth-message auth-error" role="alert">{error}</p>}
          {notice && <p className="auth-message auth-notice" role="status">{notice}</p>}

          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting
              ? "Just a moment..."
              : isSignUp
                ? "Create your account"
                : "Sign in to your space"}
            {!submitting && <span aria-hidden="true">↗</span>}
          </button>
        </form>

        <p className="auth-switch">
          {isSignUp ? "Already have an account?" : "New to folio?"}{" "}
          <Link href={isSignUp ? "/sign-in" : "/sign-up"}>
            {isSignUp ? "Sign in" : "Create an account"}
          </Link>
        </p>

        <p className="auth-terms">
          By continuing, you agree to our <a href="/terms">Terms of Service</a> and{" "}
          <a href="/privacy">Privacy Policy</a>.
        </p>
      </section>

      <aside className="auth-aside" aria-label="A preview of your notebook">
        <div className="auth-aside-top">
          <span className="auth-aside-kicker"><span /> A LITTLE MORE CLARITY</span>
          <span className="auth-aside-index">01 — 03</span>
        </div>

        <div className="auth-note-card">
          <div className="auth-note-meta">
            <span className="auth-note-dot" />
            <span>FIELD NOTES</span>
            <span>MONDAY, 9:41 AM</span>
          </div>
          <div className="auth-note-content">
            <p className="auth-note-label">A thought worth keeping</p>
            <h2>Make space for<br /><em>good ideas.</em></h2>
            <p className="auth-note-copy">
              Collect the little things. Connect the dots. Let your next idea find you here.
            </p>
            <div className="auth-note-rule" />
            <div className="auth-note-footer">
              <span><Sparkles size={14} /> AI reflection</span>
              <span>2 min read</span>
            </div>
          </div>
        </div>

        <div className="auth-aside-caption">
          <span>THOUGHTS, WITH ROOM TO GROW.</span>
          <span>✳</span>
        </div>
      </aside>
    </main>
  );
}
