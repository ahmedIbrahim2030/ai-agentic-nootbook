"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { z } from "zod";
import {
  ArrowLeft,
  Check,
  CreditCard,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
  PlugZap,
  Sparkles,
  UserRound,
} from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";

type AccountData = {
  profile: { displayName: string; email: string };
  preferences: {
    theme: "system" | "light" | "dark";
    emailProductUpdates: boolean;
    emailTips: boolean;
  };
  subscription: {
    plan: "free" | "monthly" | "yearly";
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    aiUsage: number;
    aiLimit: number | null;
    aiUsageLabel: string;
    hasConnectedBackend: boolean;
    connectBaseUrl: string | null;
    connectModel: string | null;
    billingConfigured: boolean;
  };
};

type Props = { signedInUser: { name: string; email: string } };

const accountDataSchema = z.object({
  profile: z.object({
    displayName: z.string(),
    email: z.string(),
  }),
  preferences: z.object({
    theme: z.enum(["system", "light", "dark"]),
    emailProductUpdates: z.boolean(),
    emailTips: z.boolean(),
  }),
  subscription: z.object({
    plan: z.enum(["free", "monthly", "yearly"]),
    status: z.string(),
    currentPeriodEnd: z.string().nullable(),
    cancelAtPeriodEnd: z.boolean(),
    aiUsage: z.number(),
    aiLimit: z.number().nullable(),
    aiUsageLabel: z.string(),
    hasConnectedBackend: z.boolean(),
    connectBaseUrl: z.string().nullable(),
    connectModel: z.string().nullable(),
    billingConfigured: z.boolean(),
  }),
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function planName(plan: AccountData["subscription"]["plan"]) {
  return plan === "monthly" ? "Monthly" : plan === "yearly" ? "Yearly" : "Free";
}

export function AccountSettings({ signedInUser }: Props) {
  const { setTheme } = useTheme();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [displayName, setDisplayName] = useState(signedInUser.name);
  const [connectBaseUrl, setConnectBaseUrl] = useState("");
  const [connectModel, setConnectModel] = useState("");
  const [connectApiKey, setConnectApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/account/settings")
      .then(async (response) => {
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok || !isRecord(result)) {
          throw new Error(isRecord(result) && typeof result.message === "string"
            ? result.message
            : "Your settings could not be loaded.");
        }
        const parsed = accountDataSchema.safeParse(result);
        if (!parsed.success) {
          throw new Error("The server returned invalid account settings.");
        }
        const data = parsed.data;
        if (!cancelled) {
          setAccount(data);
          setDisplayName(data.profile.displayName);
          setConnectBaseUrl(data.subscription.connectBaseUrl ?? "");
          setConnectModel(data.subscription.connectModel ?? "");
          setTheme(data.preferences.theme);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Your settings could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [setTheme]);

  async function saveSettings(payload: Record<string, unknown>, successMessage: string) {
    setBusy("save");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/account/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(isRecord(result) && typeof result.message === "string"
          ? result.message
          : "Your settings could not be saved.");
      }
      setNotice(successMessage);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your settings could not be saved.");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await saveSettings({ displayName }, "Profile updated.")) {
      setAccount((current) => current
        ? { ...current, profile: { ...current.profile, displayName } }
        : current);
    }
  }

  async function updateTheme(theme: AccountData["preferences"]["theme"]) {
    if (!account) return;
    const saved = await saveSettings({ preferences: { theme } }, "Appearance preference saved.");
    if (saved) {
      setTheme(theme);
      setAccount({ ...account, preferences: { ...account.preferences, theme } });
    }
  }

  async function updateNotification(
    key: "emailProductUpdates" | "emailTips",
    value: boolean,
  ) {
    if (!account) return;
    const saved = await saveSettings({ preferences: { [key]: value } }, "Notification preferences saved.");
    if (saved) {
      setAccount({
        ...account,
        preferences: { ...account.preferences, [key]: value },
      });
    }
  }

  async function saveConnect(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!connectBaseUrl.trim() || !connectModel.trim()) {
      setError("Enter your backend URL and model name.");
      return;
    }
    if (await saveSettings({
      connect: {
        baseUrl: connectBaseUrl.trim(),
        model: connectModel.trim(),
        apiKey: connectApiKey,
      },
    }, "CloudHike Connect is ready. Your backend limits are now in effect.")) {
      setConnectApiKey("");
      setAccount((current) => current
        ? {
            ...current,
            subscription: {
              ...current.subscription,
              hasConnectedBackend: true,
              connectBaseUrl: connectBaseUrl.trim().replace(/\/+$/, ""),
              connectModel: connectModel.trim(),
              aiLimit: null,
            },
          }
        : current);
    }
  }

  async function disconnectBackend() {
    if (await saveSettings({ connect: null }, "CloudHike Connect was disconnected.")) {
      setConnectBaseUrl("");
      setConnectModel("");
      setConnectApiKey("");
      setAccount((current) => current
        ? {
            ...current,
            subscription: {
              ...current.subscription,
              hasConnectedBackend: false,
              connectBaseUrl: null,
              connectModel: null,
              aiLimit: current.subscription.plan === "yearly"
                ? 30
                : current.subscription.plan === "monthly" ? 20 : 5,
            },
          }
        : current);
    }
  }

  async function openBillingPortal() {
    setBusy("billing");
    setError("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok || !isRecord(result) || typeof result.url !== "string") {
        throw new Error(isRecord(result) && typeof result.message === "string"
          ? result.message
          : "Billing management could not be opened.");
      }
      window.location.assign(result.url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Billing management could not be opened.");
      setBusy("");
    }
  }

  const subscription = account?.subscription;
  const usagePercent = subscription?.aiLimit
    ? Math.min(100, (subscription.aiUsage / subscription.aiLimit) * 100)
    : 0;

  return (
    <main className="account-shell">
      <header className="account-topbar">
        <Link className="account-back-link" href="/notebooks"><ArrowLeft size={16} /> Back to notebooks</Link>
        <Link className="auth-brand" href="/" aria-label="Folio home">
          <span className="auth-brand-mark"><Sparkles size={17} aria-hidden="true" /></span>
          <span>folio<span className="auth-brand-period">.</span></span>
        </Link>
        <Link className="account-topbar-link" href="/pricing">Pricing</Link>
      </header>
      <div className="account-content">
        <div className="account-heading">
          <span className="account-eyebrow">YOUR ACCOUNT</span>
          <h1>Settings</h1>
          <p>Make Folio feel like your own.</p>
        </div>
        {(error || notice) && (
          <p className={`account-feedback${error ? " is-error" : " is-success"}`} role={error ? "alert" : "status"}>
            {error || notice}
          </p>
        )}
        {loading ? (
          <div className="account-loading"><LoaderCircle className="notebook-spin" size={18} /> Loading your settings…</div>
        ) : (
          <div className="account-settings-grid">
            <nav className="account-settings-nav" aria-label="Settings sections">
              <a href="#profile"><UserRound size={15} /> Profile</a>
              <a href="#appearance"><Sparkles size={15} /> Appearance</a>
              <a href="#notifications"><Check size={15} /> Notifications</a>
              <a href="#subscription"><CreditCard size={15} /> Subscription</a>
              <a href="#connect"><PlugZap size={15} /> CloudHike Connect</a>
            </nav>

            <div className="account-settings-sections">
              <section className="settings-card" id="profile">
                <div className="settings-card-heading">
                  <span className="settings-section-icon"><UserRound size={17} /></span>
                  <div><h2>Profile &amp; account</h2><p>Update the name shown in your workspace.</p></div>
                </div>
                <form className="settings-form" onSubmit={(event) => void saveProfile(event)}>
                  <label className="settings-field">
                    <span>Display name</span>
                    <input value={displayName} onChange={(event) => setDisplayName(event.currentTarget.value)} maxLength={120} required />
                  </label>
                  <label className="settings-field">
                    <span>Email address</span>
                    <input value={account?.profile.email ?? signedInUser.email} readOnly />
                    <small>Email and password are managed by CloudHike authentication.</small>
                  </label>
                  <div className="settings-form-actions">
                    <button className="settings-primary-button" type="submit" disabled={busy !== ""}>
                      {busy === "save" ? "Saving…" : "Save profile"}
                    </button>
                  </div>
                </form>
              </section>

              <section className="settings-card" id="appearance">
                <div className="settings-card-heading">
                  <span className="settings-section-icon"><Sparkles size={17} /></span>
                  <div><h2>Appearance</h2><p>Choose how Folio looks on this device.</p></div>
                </div>
                <label className="settings-field settings-theme-field">
                  <span>Theme</span>
                  <select
                    value={account?.preferences.theme ?? "system"}
                    disabled={busy !== ""}
                    onChange={(event) => void updateTheme(event.currentTarget.value as AccountData["preferences"]["theme"])}
                  >
                    <option value="system">Use system setting</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </label>
              </section>

              <section className="settings-card" id="notifications">
                <div className="settings-card-heading">
                  <span className="settings-section-icon"><Check size={17} /></span>
                  <div><h2>Notifications</h2><p>Choose which occasional emails you’d like to receive.</p></div>
                </div>
                <div className="settings-notifications">
                  <label className="settings-toggle-row">
                    <span><strong>Product updates</strong><small>New features and important changes.</small></span>
                    <input
                      type="checkbox"
                      checked={account?.preferences.emailProductUpdates ?? true}
                      disabled={busy !== ""}
                      onChange={(event) => void updateNotification("emailProductUpdates", event.currentTarget.checked)}
                    />
                  </label>
                  <label className="settings-toggle-row">
                    <span><strong>Tips &amp; inspiration</strong><small>Ideas for getting more from your notebooks.</small></span>
                    <input
                      type="checkbox"
                      checked={account?.preferences.emailTips ?? false}
                      disabled={busy !== ""}
                      onChange={(event) => void updateNotification("emailTips", event.currentTarget.checked)}
                    />
                  </label>
                </div>
              </section>

              <section className="settings-card" id="subscription">
                <div className="settings-card-heading">
                  <span className="settings-section-icon"><CreditCard size={17} /></span>
                  <div><h2>Subscription &amp; billing</h2><p>Your plan, usage, and payment controls.</p></div>
                </div>
                {subscription && (
                  <>
                    <div className="settings-plan-summary">
                      <div>
                        <span className="settings-plan-label">CURRENT PLAN</span>
                        <strong>{planName(subscription.plan)}</strong>
                      </div>
                      {subscription.cancelAtPeriodEnd && subscription.currentPeriodEnd && (
                        <span className="settings-cancel-note">Ends {new Date(subscription.currentPeriodEnd).toLocaleDateString()}</span>
                      )}
                    </div>
                    <div className="settings-usage">
                      <div className="settings-usage-copy">
                        <span>{subscription.aiUsageLabel} this month</span>
                        <strong>{subscription.aiLimit === null
                          ? `${subscription.aiUsage} used · own backend`
                          : `${subscription.aiUsage} of ${subscription.aiLimit} used`}</strong>
                      </div>
                      {subscription.aiLimit !== null && (
                        <div className="settings-usage-track" role="progressbar" aria-valuenow={subscription.aiUsage} aria-valuemin={0} aria-valuemax={subscription.aiLimit}>
                          <span style={{ width: `${usagePercent}%` }} />
                        </div>
                      )}
                    </div>
                    <div className="settings-form-actions">
                      {subscription.plan === "free" ? (
                        <Link className="settings-primary-button" href="/pricing">Explore plans</Link>
                      ) : (
                        <button className="settings-primary-button" type="button" disabled={busy !== "" || !subscription.billingConfigured} onClick={() => void openBillingPortal()}>
                          {busy === "billing" ? "Opening…" : "Manage billing"}
                          <ExternalLink size={14} />
                        </button>
                      )}
                      <span className="settings-billing-caption">
                        {subscription.plan === "free"
                          ? "No payment method on file."
                          : subscription.currentPeriodEnd
                            ? `Renews ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`
                            : "Billing managed securely by Stripe."}
                      </span>
                    </div>
                  </>
                )}
              </section>

              <section className="settings-card" id="connect">
                <div className="settings-card-heading">
                  <span className="settings-section-icon"><PlugZap size={17} /></span>
                  <div><h2>CloudHike Connect</h2><p>Bring an OpenAI-compatible backend and bypass platform-managed limits.</p></div>
                </div>
                {subscription?.hasConnectedBackend && (
                  <div className="connect-active-status"><span /> Connected · platform limits lifted</div>
                )}
                <form className="settings-form" onSubmit={(event) => void saveConnect(event)}>
                  <label className="settings-field">
                    <span>Backend base URL</span>
                    <input
                      type="url"
                      value={connectBaseUrl}
                      onChange={(event) => setConnectBaseUrl(event.currentTarget.value)}
                      placeholder="https://api.example.com/v1"
                      required
                    />
                  </label>
                  <label className="settings-field">
                    <span>Model name</span>
                    <input
                      value={connectModel}
                      onChange={(event) => setConnectModel(event.currentTarget.value)}
                      placeholder="e.g. gpt-4o-mini"
                      maxLength={128}
                      required
                    />
                  </label>
                  <label className="settings-field">
                    <span>Backend API key</span>
                    <input
                      type="password"
                      value={connectApiKey}
                      onChange={(event) => setConnectApiKey(event.currentTarget.value)}
                      placeholder={subscription?.hasConnectedBackend ? "Saved securely · leave blank to keep" : "Paste your API key"}
                      autoComplete="new-password"
                    />
                    <small><LockKeyhole size={12} /> Encrypted at rest. Your key is never shown again.</small>
                  </label>
                  <p className="connect-security-note">Use a public HTTPS endpoint that accepts OpenAI-compatible chat completions. Folio sends AI requests directly from its server.</p>
                  <div className="settings-form-actions">
                    <button className="settings-primary-button" type="submit" disabled={busy !== ""}>
                      {busy === "save" ? "Saving…" : subscription?.hasConnectedBackend ? "Update connection" : "Connect backend"}
                    </button>
                    {subscription?.hasConnectedBackend && (
                      <button className="settings-secondary-button" type="button" disabled={busy !== ""} onClick={() => void disconnectBackend()}>
                        Disconnect
                      </button>
                    )}
                  </div>
                </form>
              </section>

              <section className="settings-card settings-account-footer">
                <div>
                  <h2>Sign out</h2>
                  <p>End this session on this device.</p>
                </div>
                <SignOutButton />
              </section>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
