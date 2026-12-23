import { NextResponse } from "next/server";
import {
  AuthServiceError,
  getSessionUser,
  getCloudHikeSession,
  saveUser,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid request body." }, { status: 400 });
  }

  const token =
    body && typeof body === "object" && "token" in body && typeof body.token === "string"
      ? body.token
      : "";
  if (!token) {
    return NextResponse.json({ message: "A session token is required." }, { status: 400 });
  }

  try {
    const session = await getCloudHikeSession(token);
    const user = getSessionUser(session);
    if (!user) {
      return NextResponse.json({ message: "This sign-in link is no longer valid." }, { status: 401 });
    }
    await saveUser(user);

    const response = NextResponse.json({ user });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });
    return response;
  } catch (error) {
    if (error instanceof AuthServiceError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    console.error("Social sign-in session setup failed.", error);
    return NextResponse.json(
      { message: "We couldn't complete Google sign-in. Please try again." },
      { status: 500 },
    );
  }
}
