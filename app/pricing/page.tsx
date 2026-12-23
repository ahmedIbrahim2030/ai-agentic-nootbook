import { PricingPage } from "@/components/billing/pricing-page";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing | Folio",
  description: "Choose a Folio plan for more notebooks and AI-generated pages.",
};

export default function PricingRoute() {
  return <PricingPage />;
}
