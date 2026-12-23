"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export function UpgradeDialog({
  open,
  onOpenChange,
  reason,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason: "ai" | "pages" | "notebooks";
}) {
  const isAiLimit = reason === "ai";
  const isPageLimit = reason === "pages";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="upgrade-dialog" aria-describedby="upgrade-dialog-description">
        <span className="upgrade-dialog-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <DialogTitle className="upgrade-dialog-title">
          {isAiLimit
            ? "You’ve reached your AI limit"
            : isPageLimit ? "You’ve reached this month’s page limit" : "Your notebook shelf is full"}
        </DialogTitle>
        <DialogDescription id="upgrade-dialog-description" className="upgrade-dialog-description">
          {isAiLimit
            ? "Your free plan includes 5 AI feature uses each month. Upgrade for more, or connect your own backend with CloudHike Connect."
            : isPageLimit
              ? "Your plan’s AI-generated page allowance has been used for this month. Upgrade or connect your own backend with CloudHike Connect."
            : "The free plan includes up to 2 notebooks. Upgrade for unlimited notebooks, or connect your own backend with CloudHike Connect."}
        </DialogDescription>
        <div className="upgrade-dialog-actions">
          <button className="settings-secondary-button" type="button" onClick={() => onOpenChange(false)}>
            Maybe later
          </button>
          <Link className="settings-primary-button" href="/pricing" onClick={() => onOpenChange(false)}>
            Compare plans
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
