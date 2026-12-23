// =============================================================
// BGMtag — Storage Layer (JSON-file based for MVP)
// =============================================================
//
// In production we'd use SQLite via tauri-plugin-sql. For the
// MVP, we persist the entire dataset to a JSON file in the app's
// data directory. This is simple, easy to inspect, and good enough
// for hundreds of songs.
// =============================================================

import { invoke } from "@tauri-apps/api/core";
import type { Song, ScenePreset } from "../types";

interface DataSnapshot {
  songs: Song[];
  scenes: ScenePreset[];
  languages?: { key: string; label: string }[];
  theme?: "light" | "dark" | "system";
  volume?: number;     // 0..1 (v17)
  muted?: boolean;     // v17
  recentPlayed?: string[]; // v18
  compactView?: boolean;   // v18
  structureScenes?: { key: string; label: string; color: string }[]; // v0.1.1
  version: number;
}

const STORAGE_KEY = "bgmtag:data";
const SCHEMA_VERSION = 1;

// -- Browser fallback (so the web view is usable without Tauri) ---
function browserLoad(): DataSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { songs: [], scenes: [], version: SCHEMA_VERSION };
    return JSON.parse(raw);
  } catch {
    return { songs: [], scenes: [], version: SCHEMA_VERSION };
  }
}

// Empty fallback — used when Tauri backend isn't available
export const EMPTY_DATA: DataSnapshot = {
  songs: [],
  scenes: [],
  version: SCHEMA_VERSION,
};

function browserSave(snap: DataSnapshot): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
}

export async function loadData(): Promise<DataSnapshot> {
  try {
    const data = await invoke<any>("load_data");
    // Tauri backend returns defaults if no file exists
    return {
      songs: data.songs ?? [],
      scenes: data.scenes ?? [],
      languages: data.languages,
      theme: data.theme,
      volume: data.volume,
      muted: data.muted,
      recentPlayed: data.recentPlayed,
      compactView: data.compactView,
      structureScenes: data.structureScenes,
      version: data.version ?? 2,
    };
  } catch (e) {
    console.warn("load_data failed, using browser fallback:", e);
    return browserLoad();
  }
}

export async function saveData(snap: DataSnapshot): Promise<void> {
  // Always try Tauri first
  try {
    await invoke("save_data", { data: snap });
    return;
  } catch (e) {
    console.warn("save_data failed:", e);
  }
  // Browser fallback (only useful during pure dev with `vite`)
  browserSave(snap);
}

export async function getDataLocation(): Promise<string> {
  try {
    return await invoke<string>("data_location");
  } catch {
    return "(browser fallback)";
  }
}
