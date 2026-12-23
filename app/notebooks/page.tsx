import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ArrowUpRight,
  ChevronDown,
  CreditCard,
  LogOut,
  Plus,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth";

export default async function NotebooksPage() {
  const cookieStore = await cookies();
  const user = await getCurrentUser(cookieStore.get(SESSION_COOKIE)?.value);
  if (!user) {
    redirect("/sign-in");
  }
  const firstName = user.name?.trim().split(/\s+/)[0];
  const initials = (user.name?.trim() || user.email)
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <main className="notebook-home">
      <header className="notebook-home-header">
        <a className="auth-brand" href="/">
          <span className="auth-brand-mark">
            <Sparkles size={18} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span>folio<span className="auth-brand-period">.</span></span>
        </a>
        <div className="notebook-header-actions">
          <label className="notebook-search">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">Search notebooks</span>
            <input type="search" placeholder="Search notebooks..." />
            <kbd aria-hidden="true">⌘ K</kbd>
          </label>
          <button
            className="notebook-create-button"
            type="button"
            aria-label="Create notebook"
          >
            <Plus size={17} strokeWidth={2.2} aria-hidden="true" />
            <span>Create notebook</span>
          </button>
          <details className="notebook-user-menu">
            <summary aria-label="Open account menu">
              <span className="notebook-avatar" aria-hidden="true">{initials}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className="notebook-user-popover">
              <div className="notebook-user-summary">
                <span className="notebook-avatar notebook-avatar-large" aria-hidden="true">
                  {initials}
                </span>
                <span className="notebook-user-details">
                  <strong>{user.name || "Your account"}</strong>
                  <span>{user.email}</span>
                </span>
              </div>
              <div className="notebook-menu-divider" />
              <button className="notebook-menu-item" type="button">
                <Settings size={16} aria-hidden="true" />
                <span>Settings</span>
              </button>
              <button className="notebook-menu-item" type="button">
                <CreditCard size={16} aria-hidden="true" />
                <span>Pricing &amp; Billing</span>
                <ArrowUpRight className="notebook-menu-trailing" size={14} aria-hidden="true" />
              </button>
              <button className="notebook-menu-item" type="button">
                <Sparkles size={16} aria-hidden="true" />
                <span>What&apos;s New</span>
              </button>
              <div className="notebook-menu-divider" />
              <div className="notebook-menu-signout">
                <LogOut size={16} aria-hidden="true" />
                <SignOutButton />
              </div>
            </div>
          </details>
        </div>
      </header>
      <div className="notebook-content">
        <section className="notebook-welcome" aria-labelledby="notebook-greeting">
          <span className="notebook-eyebrow">YOUR SPACE, YOUR PACE</span>
          <h1 id="notebook-greeting">
            Welcome back{firstName ? `, ${firstName}` : ""}
            <span className="notebook-greeting-period">.</span>
          </h1>
          <p>A little space for everything on your mind.</p>
        </section>

        <section className="notebook-shelf" aria-labelledby="notebook-shelf-title">
          <div className="notebook-shelf-heading">
            <div>
              <span className="notebook-eyebrow">MAKE SPACE FOR YOUR NEXT IDEA</span>
              <h2 id="notebook-shelf-title">Your notebooks</h2>
            </div>
            <span className="notebook-count">0 notebooks</span>
          </div>
          <div className="notebook-empty-state">
            <span className="notebook-empty-state-icon">
              <Sparkles size={22} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <div className="notebook-empty-state-content">
              <h3>Your shelf is a fresh page.</h3>
              <p>Create your first notebook and give your ideas a place to grow.</p>
              <button
                className="notebook-empty-create"
                type="button"
                aria-label="Create your first notebook"
              >
                <Plus size={16} aria-hidden="true" />
                Create your first notebook
              </button>
            </div>
          </div>
        </section>
        <footer className="notebook-footer">
          <span><Sparkles size={14} aria-hidden="true" /> A thoughtful place to think.</span>
          <span>Made for your next big idea</span>
        </footer>
      </div>
    </main>
  );
}
