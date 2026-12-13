import { NextRequest } from "next/server";
import type { Session } from "next-auth";
import type { Handler, Method } from "./routes";

/** The session the mocked auth() returns (vi.mock("@/lib/auth") in each test file). */
export const current: { session: { user: Partial<Session["user"]> } | null } = { session: null };

export type Reply = {
  status: number;
  text: string;
  code: string | null;
  message: string | null;
  reason: string | null;
  /** True when the input did not match the schema, so the service was never reached. */
  badInput: boolean;
};

export async function call(
  route: { handler: Handler; method: Method; path: string },
  input: {
    user?: Partial<Session["user"]> | null;
    params?: Record<string, string>;
    query?: Record<string, string>;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<Reply> {
  current.session = input.user ? { user: input.user } : null;
  const params = input.params ?? {};
  const path = route.path.replace(/\[(\w+)\]/g, (_m, name: string) =>
    encodeURIComponent(params[name] ?? "x"),
  );
  const url = new URL(`http://localhost/api/v1/${path}`);
  for (const [k, v] of Object.entries(input.query ?? {})) url.searchParams.set(k, v);
  const body =
    input.body instanceof FormData
      ? input.body
      : input.body === undefined
        ? undefined
        : JSON.stringify(input.body);
  const req = new NextRequest(url, { method: route.method, body, headers: input.headers });
  const res = await route.handler(req, { params: Promise.resolve(params) });
  const text = await res.text();
  const error = parseError(text);
  const details = error?.details;
  return {
    status: res.status,
    text,
    code: error?.code ?? null,
    message: error?.message ?? null,
    reason: (details as { reason?: string } | undefined)?.reason ?? null,
    badInput: Array.isArray(details),
  };
}

function parseError(text: string) {
  try {
    const { error } = JSON.parse(text) as {
      error: { code: string; message: string; details?: unknown } | null;
    };
    return error;
  } catch {
    return null;
  }
}
