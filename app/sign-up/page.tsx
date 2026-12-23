import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth";

export default async function SignUpPage() {
  const cookieStore = await cookies();
  const user = await getCurrentUser(cookieStore.get(SESSION_COOKIE)?.value);
  if (user) {
    redirect("/notebooks");
  }

  return <AuthForm mode="sign-up" />;
}
