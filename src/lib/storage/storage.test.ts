import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sniffImageType } from "./index";
import { localStorageDriver } from "./local";

describe("sniffImageType", () => {
  it("detects JPEG, PNG and WebP from magic bytes, not names", () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      "image/png",
    );
    const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
    expect(sniffImageType(webp)).toBe("image/webp");
  });
  it("rejects anything else (HTML, SVG, PDF, empty)", () => {
    for (const text of ["<html>", "<svg xmlns=", "%PDF-1.7", ""]) {
      expect(sniffImageType(new TextEncoder().encode(text))).toBeNull();
    }
  });
});

describe("local storage driver", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "pr-storage-"));
  const store = localStorageDriver(dir);
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("round-trips bytes and content type, and deletes", async () => {
    await store.put("t1/dcr/a.jpg", new Uint8Array([1, 2, 3]), "image/jpeg");
    expect(await store.get("t1/dcr/a.jpg")).toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/jpeg",
    });
    await store.delete("t1/dcr/a.jpg");
    expect(await store.get("t1/dcr/a.jpg")).toBeNull();
  });

  it("refuses keys that could escape the storage folder", async () => {
    for (const key of ["../x.jpg", "t1/../../x.jpg", "/etc/passwd", "a/..", ""]) {
      await expect(store.put(key, new Uint8Array([1]), "image/jpeg")).rejects.toThrow(
        "Invalid storage key",
      );
    }
  });
});
