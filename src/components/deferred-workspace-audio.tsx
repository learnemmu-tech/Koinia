"use client";

import { useEffect, useState, type ComponentType, type ReactNode } from "react";

/**
 * Renders page content immediately, then mounts the audio player in a later chunk.
 * Sign-in and first navigation do not parse the audio runtime up front.
 */
export function DeferredWorkspaceAudio({ children }: { children: ReactNode }) {
  const [Shell, setShell] = useState<ComponentType<{ children: ReactNode }> | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    void import("./workspace-audio").then((mod) => {
      if (!cancelled) setShell(() => mod.WorkspaceAudio);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // One wrapper keeps JSON-LD, the page, and the modal slot as a single child.
  const content = <div className="contents">{children}</div>;
  if (!Shell) return content;
  return <Shell>{content}</Shell>;
}
