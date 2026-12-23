import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  const cookieStore = await cookies();
  const user = await getCurrentUser(cookieStore.get(SESSION_COOKIE)?.value);
  if (user) {
    redirect("/notebooks");
  }

  return (
    <AuthForm
      mode="sign-in"
      initialNotice={
        notice === "sign-out-warning"
          ? "You were signed out here, but CloudHike could not confirm the remote session ended."
          : undefined
      }
    />
  );
}
