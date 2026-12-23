import { NextResponse } from "next/server";
import {
  AuthServiceError,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  saveUser,
  signUpWithEmail,
  validateCredentials,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid request body." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ message: "Invalid request body." }, { status: 400 });
  }

  const input = validateCredentials(body as {
    email?: unknown;
    password?: unknown;
    name?: unknown;
  });
  if ("error" in input) {
    return NextResponse.json({ message: input.error }, { status: 400 });
  }

  try {
    const result = await signUpWithEmail({
      name: input.name,
      email: input.email,
      password: input.password,
    });
    await saveUser(result.user);

    const response = NextResponse.json({
      needsVerification: !result.token,
    });
    if (result.token) {
      response.cookies.set(SESSION_COOKIE, result.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_MAX_AGE,
      });
    }
    return response;
  } catch (error) {
    if (error instanceof AuthServiceError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    console.error("Sign-up failed.", error);
    return NextResponse.json(
      { message: "We couldn't complete your sign-up. Please try again." },
      { status: 500 },
    );
  }
}
