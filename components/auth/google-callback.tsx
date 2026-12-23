"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

export function GoogleCallback() {
  const router = useRouter();
  const started = useRef(false);
  const [message, setMessage] = useState("Finishing your secure sign-in...");

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;

    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const token = fragment.get("token");
    const error = fragment.get("error");
    window.history.replaceState(null, "", window.location.pathname);

    if (!token) {
      setMessage(error ? "Google sign-in was cancelled or couldn't be completed." : "No sign-in token was received.");
      return;
    }

    void fetch("/api/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        const result: { message?: string } = await response.json();
        if (!response.ok) {
          throw new Error(result.message ?? "We couldn't complete Google sign-in.");
        }
        router.replace("/notebooks");
        router.refresh();
      })
      .catch((cause: unknown) => {
        setMessage(cause instanceof Error ? cause.message : "We couldn't complete Google sign-in.");
      });
  }, [router]);

  return (
    <main className="auth-callback">
      <span className="auth-brand-mark"><Sparkles size={19} /></span>
      <p>{message}</p>
      {message !== "Finishing your secure sign-in..." && (
        <a href="/sign-in">Back to sign in</a>
      )}
    </main>
  );
}
