import { requirePermission } from "@/lib/api";
import { subscribeLive, type LiveEvent } from "@/lib/live";
import { PERMS } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { nodeQuerySchema } from "@/modules/dashboards/schema";
import { liveMpoIds } from "@/modules/dashboards/service";

export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 25_000;
/** Who is in the team can change during the day: re-read it now and then. */
const REFRESH_MS = 5 * 60_000;

/**
 * Server-sent events for the live dashboard: an `update` event (ids only) whenever someone in the
 * viewer's scope checks in or out; the page then refetches /dashboard/live. Scope is checked here,
 * per event, so a stream never reveals people outside it.
 */
export const GET = requirePermission(PERMS.report.read, async (req, { user }) => {
  const { node } = nodeQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  let team = await liveMpoIds(user, node);
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      send("retry: 5000\n\n");
      const unsubscribe = subscribeLive(user.tenantId, (event: LiveEvent) => {
        if (!team.has(event.mpoId)) return;
        send(`event: update\ndata: ${JSON.stringify(event)}\n\n`);
      });
      const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      const refresh = setInterval(() => {
        runWithTenant(user.tenantId, () => liveMpoIds(user, node))
          .then((ids) => (team = ids))
          .catch(() => undefined);
      }, REFRESH_MS);
      cleanup = () => {
        clearInterval(heartbeat);
        clearInterval(refresh);
        unsubscribe();
        cleanup = () => {};
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      req.signal.addEventListener("abort", () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
});
