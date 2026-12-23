export const SUPPORTED_AUDIO_EXTENSIONS = [
  "mp3",
  "m4a",
  "wav",
  "flac",
  "aac",
  "ogg",
] as const;

export type WindowDropZone = "left-panel" | "center-panel" | "right-panel";

export function pickSupportedAudioPath(paths: readonly string[] | undefined | null): string | null {
  return (
    paths?.find((path) => {
      const ext = path.split(".").pop()?.toLowerCase() ?? "";
      return (SUPPORTED_AUDIO_EXTENSIONS as readonly string[]).includes(ext);
    }) ?? null
  );
}

/**
 * Tauri reports drag-drop coordinates in physical pixels; DOM rects use CSS
 * pixels. Resolve the latter before checking the explicit layout regions.
 */
export function dropZoneAtPoint(
  position: { x?: number; y?: number } | undefined | null,
): WindowDropZone | null {
  if (typeof position?.x !== "number" || typeof position?.y !== "number") return null;
  const dpr = window.devicePixelRatio || 1;
  const cssX = position.x / dpr;
  const cssY = position.y / dpr;
  for (const zone of ["left-panel", "center-panel", "right-panel"] as const) {
    const el = document.querySelector<HTMLElement>(`[data-zone="${zone}"]`);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (cssX >= rect.left && cssX <= rect.right && cssY >= rect.top && cssY <= rect.bottom) {
      return zone;
    }
  }
  return null;
}

/**
 * HTML5 chip sorting runs inside the same WKWebView as native file drops.
 * Mark that internal gesture so the Tauri file-drop listeners can ignore it.
 */
export function setChipDragActive(active: boolean): void {
  if (active) document.body.dataset.chipDrag = "true";
  else delete document.body.dataset.chipDrag;
}

export function isChipDragActive(): boolean {
  return document.body.dataset.chipDrag === "true";
}
