/** Errors while rendering pages or running server actions (API routes record their own). */
export async function onRequestError(
  err: unknown,
  request: { path: string; method: string },
): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordError } = await import("@/lib/error-log");
  recordError("page", `${request.method} ${request.path.split("?")[0]}`, err);
}
