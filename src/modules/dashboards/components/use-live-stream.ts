"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Subscribes to /api/v1/dashboard/live/stream and calls `onUpdate` (debounced) when someone in the
 * team checks in or out. `connected` is false while the stream is down, so the caller can poll.
 */
export function useLiveStream(node: string | undefined, onUpdate: () => void) {
  const [connected, setConnected] = useState(false);
  const callback = useRef(onUpdate);
  useEffect(() => {
    callback.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const url = `/api/v1/dashboard/live/stream${node ? `?node=${encodeURIComponent(node)}` : ""}`;
    const source = new EventSource(url);
    let timer: ReturnType<typeof setTimeout> | undefined;
    source.onopen = () => setConnected(true);
    // EventSource reconnects by itself; meanwhile the page falls back to polling.
    source.onerror = () => setConnected(false);
    source.addEventListener("update", () => {
      clearTimeout(timer);
      timer = setTimeout(() => callback.current(), 1500);
    });
    return () => {
      clearTimeout(timer);
      source.close();
      setConnected(false);
    };
  }, [node]);

  return connected;
}
