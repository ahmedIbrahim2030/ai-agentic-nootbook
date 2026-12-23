"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SignOutButton() {
  const router = useRouter();
  const [error, setError] = useState("");

  async function signOut() {
    setError("");
    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });
      router.replace(
        response.ok
          ? "/sign-in"
          : "/sign-in?notice=sign-out-warning",
      );
      router.refresh();
    } catch {
      setError("We couldn't reach the authentication service. Please try again.");
    }
  }

  return (
    <div className="notebook-signout">
      <button type="button" onClick={signOut}>Sign out</button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
