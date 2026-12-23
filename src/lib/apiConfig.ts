// =============================================================
// Trackbox — API source config (localStorage-persisted override)
// =============================================================
//
// Persistence priority for the frontend:
//   1. localStorage("bgmtag:api-base")   ← user choice in Settings modal
//   2. local Netease_url service         ← default API source
//
// The Rust backend reads its API env var at startup independently.
// The local Netease_url setup guide is shown in Help and Import dialogs.
// =============================================================

/** Must match DEFAULT_LOCAL_API in src-tauri/src/netease_local.rs. */
export const DEFAULT_LOCAL_API = "http://127.0.0.1:5001";

const STORAGE_KEY = "bgmtag:api-base";
const CUSTOM_PREFIX = "custom:";
const LOCAL_VALUE = "local";

export type ApiMode = "local" | "custom";

export interface ApiConfig {
  mode: ApiMode;
  baseUrl: string;
  customUrl: string;
}

export function getApiConfig(): ApiConfig {
  const local: ApiConfig = {
    mode: "local",
    baseUrl: DEFAULT_LOCAL_API,
    customUrl: "",
  };
  if (typeof localStorage === "undefined") {
    return local;
  }
  const raw = localStorage.getItem(STORAGE_KEY);
  // Older builds may have saved a legacy default; migrate those to local.
  if (raw?.startsWith(CUSTOM_PREFIX)) {
    const url = raw.slice(CUSTOM_PREFIX.length).trim();
    if (url) return { mode: "custom", baseUrl: url, customUrl: url };
  }
  return local;
}

export function saveApiConfig(cfg: ApiConfig): void {
  if (typeof localStorage === "undefined") return;
  if (cfg.mode === "local") {
    localStorage.setItem(STORAGE_KEY, LOCAL_VALUE);
    return;
  }
  const url = cfg.customUrl.trim().replace(/\/+$/, "");
  if (!url) return;
  localStorage.setItem(STORAGE_KEY, CUSTOM_PREFIX + url);
}

export function getEffectiveApiBase(): string {
  return getApiConfig().baseUrl;
}

export function isLocalApiBase(base: string): boolean {
  try {
    const url = new URL(base);
    return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function buildPingUrl(base: string): string {
  const root = base.replace(/\/+$/, "");
  return `${root}${isLocalApiBase(base) ? "/health" : "/api/ip"}`;
}

export function describeApiType(base: string): string {
  return isLocalApiBase(base) ? "本地服务（兼容地址）" : "自定义地址";
}
