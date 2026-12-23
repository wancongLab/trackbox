// =============================================================
// BGMtag — Core Types
// =============================================================

export type Language = "CN" | "EN" | "JP" | "KR" | "INSTRUMENTAL" | "OTHER";

// v0.1.1: StructureTag 改为 string，允许用户在「推荐使用」板块里自定义任意结构标签
// 保留旧字面量是为了 type-hint 友好；运行时已无差别
export type StructureTag = string;

export interface StructureScene {
  key: string;
  label: string;
  color: string;
}

export interface Source {
  type: "netease" | "csv-import" | "manual";
  neteaseSongId?: string;
  shareUrl?: string;
  coverUrl?: string;
  coverLocalPath?: string;
}

export interface LocalFile {
  absolutePath: string;
  boundAt: string;
  sizeBytes?: number;
  format?: string;
}

export type UsagePlatform = "抖音" | "小红书" | "视频号" | "B站" | "其他";

export const USAGE_PLATFORMS: { value: UsagePlatform; label: string }[] = [
  { value: "抖音", label: "抖音" },
  { value: "小红书", label: "小红书" },
  { value: "视频号", label: "视频号" },
  { value: "B站", label: "B 站" },
  { value: "其他", label: "其他" },
];

export interface UsageRecord {
  id: string;
  videoName: string;
  clipRange?: [number, number];
  usedAt: string;
  note?: string;
  /** 发布平台；旧记录没有此字段，仍按原样展示。 */
  platform?: UsagePlatform;
}

export interface Song {
  id: string;
  name: string;
  artist: string;
  artistKey: string;
  album?: string;
  albumKey?: string;
  durationSec: number;
  language: string;  // user-customizable language key
  isInstrumental: boolean;
  isVip?: boolean;   // true if song requires VIP/Cookie (from API 'free' field)

  source: Source;

  localFile: LocalFile | null;

  scenes: string[];
  structureTags: string[];  // StructureTag[] 等价，但运行时允许任意字符串
  customTags: string[];

  climaxTimeSec?: number;
  notes?: string;
  // User-entered lyric lines worth keeping close: the emotional or video-fit
  // core of a song, independent of its full synced lyrics (D-009).
  importantLyrics?: string;

  lyrics: { text: string; source: string; fetchedAt: string } | null;

  usageRecords: UsageRecord[];

  meta: {
    createdAt: string;
    updatedAt: string;
    lastUsedAt: string | null;
  };
}

export interface ScenePreset {
  key: string;          // 归一化键
  name: string;         // 显示名
  color: string;        // 颜色
  createdAt: string;
  usageCount: number;
}

// =============================================================
// Helpers
// =============================================================

export function makeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, "");
}

export function makeSong(partial: Partial<Song> & { name: string; artist: string }): Song {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: partial.name,
    artist: partial.artist,
    artistKey: makeKey(partial.artist),
    album: partial.album ?? "",
    albumKey: makeKey(partial.album ?? ""),
    durationSec: partial.durationSec ?? 0,
    language: partial.language ?? "CN",
    isInstrumental: partial.isInstrumental ?? false,
    isVip: partial.isVip,
    source: partial.source ?? { type: "manual" },
    localFile: partial.localFile ?? null,
    scenes: partial.scenes ?? [],
    structureTags: partial.structureTags ?? [],
    customTags: partial.customTags ?? [],
    climaxTimeSec: partial.climaxTimeSec,
    notes: partial.notes,
    importantLyrics: partial.importantLyrics,
    lyrics: partial.lyrics ?? null,
    usageRecords: partial.usageRecords ?? [],
    meta: {
      createdAt: now,
      updatedAt: now,
      lastUsedAt: null,
    },
  };
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function parseDuration(input: string): number {
  // Accepts multiple natural formats for song duration:
  //   "3:40"     - colon, standard music notation (most common)
  //   "3.40"     - dot, means 3 minutes 40 seconds (colloquial)
  //   "3分40秒"   - Chinese: 3 min 40 sec / "3分" / "3分40"
  //   "220"      - raw seconds
  //   "3min40s"  - mixed English
  const s = input.trim().toLowerCase();
  if (!s) return 0;

  // 1) Chinese: "3分40秒" / "3分40" / "3分"
  const cn = s.match(/^(\d+)\s*分(?:\s*(\d+)\s*秒?)?$/);
  if (cn) return parseInt(cn[1], 10) * 60 + parseInt(cn[2] || "0", 10);

  // 2) English: "3min40s" / "3min" / "3m40s"
  const en = s.match(/^(\d+)\s*m(?:in)?(?:\s*(\d+)\s*s(?:ec)?)?$/);
  if (en) return parseInt(en[1], 10) * 60 + parseInt(en[2] || "0", 10);

  // 3) Colon: "3:40" / "3:40.5" (standard music notation)
  if (s.includes(":")) {
    const parts = s.split(":");
    if (parts.length === 2) {
      const m = parseInt(parts[0], 10) || 0;
      const sec = parseFloat(parts[1]) || 0;
      return m * 60 + Math.floor(sec);
    }
    if (parts.length === 3) {
      const h = parseInt(parts[0], 10) || 0;
      const m = parseInt(parts[1], 10) || 0;
      const sec = parseFloat(parts[2]) || 0;
      return h * 3600 + m * 60 + Math.floor(sec);
    }
  }

  // 4) Dot: "3.40" → treat as 3 minutes 40 seconds (colloquial usage)
  // We only treat as min.sec when the second part has 1-2 digits AND
  // the first part is 1-3 digits (sensible range for minutes)
  if (s.includes(".")) {
    const parts = s.split(".");
    if (parts.length === 2 && /^\d{1,3}$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1])) {
      return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    }
  }

  // 5) Raw seconds: "220" / "220s" / "220 秒"
  const n = parseInt(s.replace(/[^\d]/g, ""), 10);
  return isNaN(n) ? 0 : n;
}
