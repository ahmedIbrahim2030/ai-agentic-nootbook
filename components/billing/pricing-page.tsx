"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, LoaderCircle, Sparkles } from "lucide-react";

const plans = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    cadence: "forever",
    description: "A calm place to start collecting your ideas.",
    features: ["Up to 2 notebooks", "5 AI feature uses per month", "Connect your own backend"],
    action: "Current plan",
  },
  {
    id: "monthly",
    name: "Monthly",
    price: "$5",
    cadence: "per month",
    description: "More room to think, build, and keep going.",
    features: ["Unlimited notebooks", "20 AI-generated pages per month", "All notebook templates"],
    action: "Choose Monthly",
  },
  {
    id: "yearly",
    name: "Yearly",
    price: "$39.99",
    cadence: "per year",
    description: "The best value for a year of focused thinking.",
    features: ["Unlimited notebooks", "30 AI-generated pages per month", "All notebook templates"],
    action: "Choose Yearly",
    bestValue: true,
  },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function PricingPage() {
  const router = useRouter();
  const [loadingPlan, setLoadingPlan] = useState("");
  const [currentPlan, setCurrentPlan] = useState<"free" | "monthly" | "yearly" | null>(null);
  const [planLoaded, setPlanLoaded] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/account/settings")
      .then(async (response) => {
        if (response.status === 401) {
          if (!cancelled) setPlanLoaded(true);
          return;
        }
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok || !isRecord(result) || !isRecord(result.subscription)) {
          throw new Error(
            isRecord(result) && typeof result.message === "string"
              ? result.message
              : "Your current plan could not be checked.",
          );
        }
        const plan = result.subscription.plan;
        if (plan !== "free" && plan !== "monthly" && plan !== "yearly") {
          throw new Error("The server returned an invalid subscription plan.");
        }
        if (!cancelled) {
          setCurrentPlan(plan);
          setPlanLoaded(true);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Your current plan could not be checked.");
        }
      });
    return () => { cancelled = true; };
  }, []);

  async function openPlanAction(plan: "monthly" | "yearly") {
    if (!planLoaded) {
      setError("We couldn't verify your current subscription yet. Try again in a moment.");
      return;
    }
    setLoadingPlan(plan);
    setError("");
    try {
      const managingSubscription = currentPlan !== null && currentPlan !== "free";
      const response = await fetch(
        managingSubscription ? "/api/billing/portal" : "/api/billing/checkout",
        {
        method: "POST",
        ...(managingSubscription
          ? {}
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ plan }),
            }),
        },
      );
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 401) {
          router.push("/sign-in?next=%2Fpricing");
          return;
        }
        throw new Error(
          isRecord(result) && typeof result.message === "string"
            ? result.message
            : "Checkout could not be started.",
        );
      }
      if (!isRecord(result) || typeof result.url !== "string") {
        throw new Error("Stripe returned an invalid checkout link.");
      }
      window.location.assign(result.url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Checkout could not be started.");
    } finally {
      setLoadingPlan("");
    }
  }

  return (
    <main className="account-shell pricing-shell">
      <header className="account-topbar">
        <Link className="account-back-link" href="/notebooks"><ArrowLeft size={16} /> Back to notebooks</Link>
        <Link className="auth-brand" href="/" aria-label="Folio home">
          <span className="auth-brand-mark"><Sparkles size={17} aria-hidden="true" /></span>
          <span>folio<span className="auth-brand-period">.</span></span>
        </Link>
        <Link className="account-topbar-link" href="/settings">Settings</Link>
      </header>
      <section className="pricing-intro">
        <span className="account-eyebrow">SIMPLE PLANS, MORE ROOM</span>
        <h1>Make space for more.</h1>
        <p>Choose the plan that fits the way you think. Upgrade or manage your plan any time.</p>
      </section>
      {error && <p className="account-feedback is-error" role="alert">{error}</p>}
      <section className="pricing-grid" aria-label="Available plans">
        {plans.map((plan) => (
          <article
            className={`pricing-card${"bestValue" in plan ? " is-featured" : ""}`}
            key={plan.id}
          >
            {"bestValue" in plan && <span className="pricing-best-value">BEST VALUE</span>}
            <div className="pricing-card-heading">
              <h2>{plan.name}</h2>
              <p>{plan.description}</p>
            </div>
            <div className="pricing-price">
              <strong>{plan.price}</strong><span>{plan.cadence}</span>
            </div>
            <ul className="pricing-features">
              {plan.features.map((feature) => (
                <li key={feature}><Check size={15} aria-hidden="true" />{feature}</li>
              ))}
            </ul>
            {plan.id === "free" ? (
              currentPlan === "free" ? (
                <Link className="pricing-plan-button is-secondary" href="/notebooks">Current plan</Link>
              ) : currentPlan ? (
                <button
                  className="pricing-plan-button is-secondary"
                  type="button"
                  onClick={() => void openPlanAction("monthly")}
                  disabled={loadingPlan !== "" || !planLoaded}
                >
                  {loadingPlan ? "Opening billing…" : "Manage billing"}
                </button>
              ) : (
                <Link className="pricing-plan-button is-secondary" href="/sign-up">Get started</Link>
              )
            ) : (
              <button
                className={`pricing-plan-button${"bestValue" in plan ? " is-primary" : " is-secondary"}`}
                type="button"
                onClick={() => void openPlanAction(plan.id)}
                disabled={loadingPlan !== "" || !planLoaded || currentPlan === plan.id}
              >
                {loadingPlan === plan.id && <LoaderCircle className="notebook-spin" size={15} aria-hidden="true" />}
                {currentPlan === plan.id
                  ? "Current plan"
                  : loadingPlan === plan.id
                    ? "Opening billing…"
                    : currentPlan && currentPlan !== "free"
                      ? "Manage billing"
                      : plan.action}
              </button>
            )}
          </article>
        ))}
      </section>
      <p className="pricing-footnote">Payments are securely processed by Stripe. Your plan renews automatically until canceled.</p>
      <section className="connect-promo">
        <span className="settings-section-icon"><Sparkles size={17} aria-hidden="true" /></span>
        <div>
          <h2>Already have an AI backend?</h2>
          <p>CloudHike Connect lets you use your own OpenAI-compatible backend and lifts platform-managed notebook and AI limits.</p>
        </div>
        <Link className="settings-secondary-button" href="/settings#connect">Set up Connect</Link>
      </section>
    </main>
  );
}
