import type { ExportFile } from "@/modules/exports/service";

/** Attachment response for an export file (never cached: it holds tenant data). */
export function fileResponse(file: ExportFile): Response {
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
