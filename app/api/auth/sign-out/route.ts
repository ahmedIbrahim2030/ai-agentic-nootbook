import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AuthServiceError,
  SESSION_COOKIE,
  signOutFromCloudHike,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const response = NextResponse.json({ signedOut: true });
  response.cookies.delete(SESSION_COOKIE);

  if (!token) {
    return response;
  }

  try {
    await signOutFromCloudHike(token);
    return response;
  } catch (error) {
    if (error instanceof AuthServiceError) {
      const failure = NextResponse.json(
        { message: error.message },
        { status: error.status },
      );
      failure.cookies.delete(SESSION_COOKIE);
      return failure;
    }
    console.error("Sign-out failed.", error);
    const failure = NextResponse.json(
      { message: "Your local session ended, but CloudHike could not confirm sign-out." },
      { status: 502 },
    );
    failure.cookies.delete(SESSION_COOKIE);
    return failure;
  }
}
