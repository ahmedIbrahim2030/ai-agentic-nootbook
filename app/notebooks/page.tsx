import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth";

export default async function NotebooksPage() {
  const cookieStore = await cookies();
  const user = await getCurrentUser(cookieStore.get(SESSION_COOKIE)?.value);
  if (!user) {
    redirect("/sign-in");
  }

  return (
    <main className="notebook-home">
      <header className="notebook-home-header">
        <a className="auth-brand" href="/">
          <span className="auth-brand-mark">✳</span>
          <span>folio<span className="auth-brand-period">.</span></span>
        </a>
        <SignOutButton />
      </header>
      <section className="notebook-welcome">
        <span className="auth-eyebrow">YOUR NOTEBOOKS</span>
        <h1>Good to have you here{user.name ? `, ${user.name.split(" ")[0]}` : ""}.</h1>
        <p>Your space is ready for its first idea.</p>
        <div className="notebook-empty-card">
          <span>✳</span>
          <h2>A fresh page.</h2>
          <p>Your notebooks will live here. Start wherever your curiosity takes you.</p>
        </div>
      </section>
    </main>
  );
}
