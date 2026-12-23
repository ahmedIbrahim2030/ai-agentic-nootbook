import "server-only";

import { eq } from "drizzle-orm";
import { db, users } from "@/db";

export const SESSION_COOKIE = "cloudhike_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 14;

export type CloudHikeUser = {
  id: string;
  email: string;
  name?: string | null;
};

type CloudHikeSession = {
  user?: CloudHikeUser;
  session?: {
    user?: CloudHikeUser;
  };
};

export class AuthServiceError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AuthServiceError";
  }
}

function authConfig() {
  const url = process.env.AUTH_URL;
  const key = process.env.AUTH_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error("AUTH_URL and AUTH_PUBLISHABLE_KEY must be configured.");
  }

  return { url: url.replace(/\/+$/, ""), key };
}

async function authRequest(path: string, init: RequestInit = {}) {
  const { url, key } = authConfig();
  const response = await fetch(`${url}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      ...init.headers,
    },
  });
  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      result && typeof result === "object" && "message" in result &&
      typeof result.message === "string"
        ? result.message
        : "The authentication service could not complete the request.";
    throw new AuthServiceError(message, response.status);
  }

  return result;
}

function isCloudHikeUser(value: unknown): value is CloudHikeUser {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "email" in value &&
    typeof value.email === "string"
  );
}

export async function signUpWithEmail(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token?: string; user: CloudHikeUser }> {
  const result = await authRequest("/sign-up/email", {
    method: "POST",
    body: JSON.stringify(input),
  });

  if (
    !result ||
    typeof result !== "object" ||
    !("user" in result) ||
    !isCloudHikeUser(result.user)
  ) {
    throw new Error("The authentication service returned an invalid sign-up response.");
  }

  const response = result as { token?: unknown; user: CloudHikeUser };
  return {
    token: typeof response.token === "string" ? response.token : undefined,
    user: response.user,
  };
}

export async function signInWithEmail(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: CloudHikeUser }> {
  const result = await authRequest("/sign-in/email", {
    method: "POST",
    body: JSON.stringify(input),
  });

  if (
    !result ||
    typeof result !== "object" ||
    !("token" in result) ||
    typeof result.token !== "string" ||
    !("user" in result) ||
    !isCloudHikeUser(result.user)
  ) {
    throw new Error("The authentication service returned an invalid sign-in response.");
  }

  return { token: result.token, user: result.user };
}

export async function getCloudHikeSession(
  token: string,
): Promise<CloudHikeSession | null> {
  const { url, key } = authConfig();
  const response = await fetch(`${url}/get-session`, {
    cache: "no-store",
    headers: {
      "x-api-key": key,
      authorization: `Bearer ${token}`,
    },
  });

  if (response.status === 401) {
    return null;
  }

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      result && typeof result === "object" && "message" in result &&
      typeof result.message === "string"
        ? result.message
        : "The authentication service could not validate the session.";
    throw new AuthServiceError(message, response.status);
  }

  if (!result || typeof result !== "object") {
    return null;
  }

  const session = result as CloudHikeSession;
  if (
    (session.user && isCloudHikeUser(session.user)) ||
    (session.session?.user && isCloudHikeUser(session.session.user))
  ) {
    return session;
  }

  return null;
}

export function getSessionUser(session: CloudHikeSession | null) {
  if (!session) {
    return null;
  }

  const user = session.user ?? session.session?.user;
  return isCloudHikeUser(user) ? user : null;
}

export async function saveUser(user: CloudHikeUser) {
  const [existingUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.authId, user.id))
    .limit(1);

  if (existingUser) {
    await db
      .update(users)
      .set({
        email: user.email.toLowerCase(),
        name: user.name ?? null,
      })
      .where(eq(users.id, existingUser.id));
    return;
  }

  await db
    .insert(users)
    .values({
      authId: user.id,
      email: user.email.toLowerCase(),
      name: user.name ?? null,
    })
    .onConflictDoUpdate({
      target: users.email,
      set: {
        authId: user.id,
        name: user.name ?? null,
      },
    });
}

export async function signOutFromCloudHike(token: string) {
  const { url, key } = authConfig();
  const response = await fetch(`${url}/sign-out`, {
    method: "POST",
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const result: unknown = await response.json().catch(() => null);
    const message =
      result && typeof result === "object" && "message" in result &&
      typeof result.message === "string"
        ? result.message
        : "The authentication service could not end the session.";
    throw new AuthServiceError(message, response.status);
  }
}

export function validateCredentials(input: {
  email?: unknown;
  password?: unknown;
  name?: unknown;
}) {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Enter a valid email address." } as const;
  }
  if (password.length < 8 || password.length > 128) {
    return { error: "Your password must be between 8 and 128 characters." } as const;
  }
  if (input.name !== undefined && (name.length < 2 || name.length > 120)) {
    return { error: "Your name must be between 2 and 120 characters." } as const;
  }

  return { email, password, name } as const;
}

export async function getCurrentUser(token: string | undefined) {
  if (!token) {
    return null;
  }

  const session = await getCloudHikeSession(token);
  return getSessionUser(session);
}

