import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AccountSettings } from "@/components/billing/account-settings";
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Settings | Folio",
  description: "Manage your Folio profile, preferences, subscription, and backend connection.",
};

export default async function SettingsPage() {
  const cookieStore = await cookies();
  const user = await getCurrentUser(cookieStore.get(SESSION_COOKIE)?.value);
  if (!user) redirect("/sign-in");

  return (
    <AccountSettings
      signedInUser={{
        name: user.name ?? "",
        email: user.email,
      }}
    />
  );
}
