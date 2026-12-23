import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const authUrl = process.env.AUTH_URL;
  if (!authUrl) {
    return NextResponse.json(
      { message: "AUTH_URL must be configured." },
      { status: 500 },
    );
  }

  const callbackUrl = new URL("/auth/callback", request.url);
  const destination = new URL(`${authUrl.replace(/\/+$/, "")}/social/google`);
  destination.searchParams.set("to", callbackUrl.toString());
  return NextResponse.redirect(destination);
}
