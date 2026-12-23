// =============================================================
// BGMtag — Zustand store (single source of truth)
// =============================================================

import { create } from "zustand";
import { useMemo } from "react";
import type { Song, ScenePreset, StructureScene } from "../types";

// 内置的 4 个结构场景（v0.1.0 之前硬编码在 LeftPanel 里，v0.1.1 提到 store）
export const DEFAULT_STRUCTURE_SCENES: StructureScene[] = [
  { key: "opening", label: "开头", color: "#FF9500" },
  { key: "middle", label: "中间", color: "#FF9500" },
  { key: "ending", label: "结尾", color: "#FF9500" },
  { key: "climax", label: "高潮段", color: "#FF9500" },
];
import { makeKey } from "../types";
import { loadData, saveData } from "../lib/db";
import { reorderByDrop, type DropPosition } from "../lib/reorder";

interface SongsState {
  songs: Song[];
  scenes: ScenePreset[];

  // User-customizable lists
  languages: { key: string; label: string }[];  // custom language list
  theme: "light" | "dark" | "system";

  selectedId: string | null;     // shown in detail panel + triggers auto-play
  listCursorId: string | null;    // highlighted row in list (J/K navigation; decoupled from selectedId)
  selectedIds: string[];        // multi-select for batch operations
  batchMode: boolean;            // explicit batch mode (show checkboxes, intercept clicks)
  initialized: boolean;

  // Playback preferences (v17)
  volume: number;
  muted: boolean;
  // v18
  recentPlayed: string[];   // 最近播放的 song.id 倒序，最多 10
  compactView: boolean;     // 列表简明模式

  // filters
  filterScenes: string[];
  filterLanguages: string[];
  structureScenes: StructureScene[];  // 推荐使用板块的内容（v0.1.1 提到 store）
  filterStructures: string[];  // structure tags filter
  filterDuration: [number, number]; // [min, max] in seconds
  filterUsage: "all" | "unused" | "used" | "frequent";
  sortBy: "default" | "name" | "artist" | "duration" | "usage" | "climax";
  searchText: string;

  // actions
  initialize: () => Promise<void>;
  addSong: (song: Song) => void;
  updateSong: (id: string, patch: Partial<Song>) => void;
  deleteSong: (id: string) => void;
  selectSong: (id: string | null) => void;
  moveListCursor: (id: string | null) => void;
  moveCursorBy: (delta: number) => void;

  upsertScene: (name: string) => string; // returns key
  removeScene: (key: string) => void;
  renameScene: (oldKey: string, newName: string) => void;
  reorderScene: (sourceKey: string, targetKey: string, position: DropPosition) => void;

  setFilterScenes: (keys: string[]) => void;
  setFilterLanguages: (langs: string[]) => void;
  setFilterStructures: (tags: string[]) => void;
  setFilterDuration: (range: [number, number]) => void;
  setFilterUsage: (u: "all" | "unused" | "used" | "frequent") => void;
  setSortBy: (s: "default" | "name" | "artist" | "duration" | "usage" | "climax") => void;
  setSearchText: (s: string) => void;
  resetFilters: () => void;

  // Multi-select actions
  enterBatchMode: () => void;
  exitBatchMode: () => void;
  toggleSelectSong: (id: string, additive: boolean) => void;
  selectRange: (fromId: string, toId: string) => void;
  selectAll: () => void;
  clearSelection: () => void;
  exitBatch: () => void;
  selectOnly: (id: string) => void;
  batchUpdate: (ids: string[], patch: Partial<Song>) => void;
  updateSongNoPersist: (id: string, patch: Partial<Song>) => void;
  batchUpdateNoPersist: (ids: string[], patchFn: (song: Song) => Partial<Song>) => void;
  batchDelete: (ids: string[]) => void;
  batchAddScene: (ids: string[], scene: string) => void;
  batchRemoveScene: (ids: string[], scene: string) => void;
  batchSetClimax: (ids: string[], climaxSec: number | null) => void;
  batchDownload: (ids: string[], quality: string) => Promise<{ ok: number; fail: number; errors: string[] }>;
  exportBatch: (ids: string[], format: "csv" | "json" | "xlsx") => Promise<string>;

  // Theme
  setTheme: (theme: "light" | "dark" | "system") => void;

  // Language management
  addLanguage: (key: string, label: string) => void;
  removeLanguage: (key: string) => void;
  renameLanguage: (key: string, newLabel: string) => void;

  // Playback controls (v17)
  setVolume: (v: number) => void;
  toggleMuted: () => void;
  setMuted: (m: boolean) => void;
  // v18
  recordPlay: (id: string) => void;
  toggleCompactView: () => void;

  // Scene management
  updateScene: (oldKey: string, patch: { name?: string; color?: string }) => void;
  mergeScene: (sourceKey: string, targetKey: string) => void;

  // v0.1.1: Structure scene management（推荐使用板块的 CRUD）
  addStructureScene: (label: string, color?: string) => string;
  updateStructureScene: (key: string, patch: { label?: string; color?: string }) => void;
  removeStructureScene: (key: string) => void;
  reorderStructureScene: (sourceKey: string, targetKey: string, position: DropPosition) => void;
}

async function persist(state: SongsState) {
  await saveData({
    songs: state.songs,
    scenes: state.scenes,
    languages: state.languages,
    theme: state.theme,
    volume: state.volume,
    muted: state.muted,
    recentPlayed: state.recentPlayed,
    compactView: state.compactView,
    structureScenes: state.structureScenes,
    version: 5,
  });
}

export const useSongsStore = create<SongsState>((set, get) => ({
  songs: [],
  scenes: [],
  // Default languages — user can customize in settings
  languages: [
    { key: "CN", label: "中文" },
    { key: "EN", label: "英文" },
  ],
  structureScenes: DEFAULT_STRUCTURE_SCENES,
  theme: "system",

  selectedId: null,
  listCursorId: null,
  selectedIds: [],
  batchMode: false,
  initialized: false,

  volume: 1,
  muted: false,
  recentPlayed: [],
  compactView: false,

  filterScenes: [],
  filterLanguages: [],
  filterStructures: [],
  filterDuration: [0, 600],
  filterUsage: "all",
  sortBy: "default",
  searchText: "",

  initialize: async () => {
    if (get().initialized) return;
    const data = await loadData();
    set({
      songs: data.songs,
      scenes: data.scenes,
      languages: data.languages ?? [
        { key: "CN", label: "中文" },
        { key: "EN", label: "英文" },
      ],
      theme: data.theme ?? "system",
      volume: data.volume ?? 1,
      muted: data.muted ?? false,
      recentPlayed: data.recentPlayed ?? [],
      compactView: data.compactView ?? false,
      // v0.1.1 migration: 老数据没有 structureScenes，用内置 4 个填上
      structureScenes: data.structureScenes && data.structureScenes.length > 0
        ? data.structureScenes
        : DEFAULT_STRUCTURE_SCENES,
      initialized: true,
    });
    applyTheme(get().theme);
    // Sync localStorage API config to backend so the runtime override
    // matches the user's saved choice (Rust reads it as priority #1).
    try {
      const { getEffectiveApiBase } = await import("../lib/apiConfig");
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("set_api_base", { url: getEffectiveApiBase() });
    } catch (e) {
      console.warn("set_api_base on init failed:", e);
    }
  },

  addSong: (song) => {
    set((s) => ({ songs: [song, ...s.songs] }));
    // auto-register any new scenes
    const newScenes = song.scenes.filter(
      (sc) => !get().scenes.find((preset) => preset.key === makeKey(sc))
    );
    if (newScenes.length) {
      const now = new Date().toISOString();
      set((s) => ({
        scenes: [
          ...s.scenes,
          ...newScenes.map((name) => ({
            key: makeKey(name),
            name,
            color: "#5856D6",
            createdAt: now,
            usageCount: 1,
          })),
        ],
      }));
    }
    persist(get());
  },

  updateSong: (id, patch) => {
    set((s) => ({
      songs: s.songs.map((song) =>
        song.id === id
          ? { ...song, ...patch, meta: { ...song.meta, updatedAt: new Date().toISOString() } }
          : song
      ),
    }));
    persist(get());
  },

  updateSongNoPersist: (id, patch) => {
    set((s) => ({
      songs: s.songs.map((song) =>
        song.id === id
          ? { ...song, ...patch, meta: { ...song.meta, updatedAt: new Date().toISOString() } }
          : song
      ),
    }));
    // intentionally no persist() — caller batches
  },

  batchUpdateNoPersist: (ids, patchFn) => {
    if (ids.length === 0) return;
    set((s) => ({
      songs: s.songs.map((song) =>
        ids.includes(song.id)
          ? { ...song, ...patchFn(song), meta: { ...song.meta, updatedAt: new Date().toISOString() } }
          : song
      ),
    }));
    persist(get());
  },

  deleteSong: (id) => {
    set((s) => ({
      songs: s.songs.filter((song) => song.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      selectedIds: s.selectedIds.filter((sid) => sid !== id),
    }));
    persist(get());
  },

  // ============ Multi-select / Batch operations ============
  toggleSelectSong: (id, additive) => {
    set((s) => {
      if (additive) {
        // Cmd+click: toggle this one, ensure batch mode is on
        const newIds = s.selectedIds.includes(id)
          ? s.selectedIds.filter((x) => x !== id)
          : [...s.selectedIds, id];
        return { batchMode: true, selectedIds: newIds };
      }
      // Plain click inside batch mode: toggle this one
      if (s.batchMode) {
        const newIds = s.selectedIds.includes(id)
          ? s.selectedIds.filter((x) => x !== id)
          : [...s.selectedIds, id];
        return { selectedIds: newIds };
      }
      // Plain click outside batch mode: only-this
      return { selectedIds: [id] };
    });
  },

  selectRange: (fromId, toId) => {
    set((s) => {
      const ids = s.songs.map((sg) => sg.id);
      const from = ids.indexOf(fromId);
      const to = ids.indexOf(toId);
      if (from < 0 || to < 0) return {};
      const [lo, hi] = from < to ? [from, to] : [to, from];
      const range = ids.slice(lo, hi + 1);
      // Union with existing selection
      const set = new Set([...s.selectedIds, ...range]);
      return { selectedIds: Array.from(set) };
    });
  },

  selectAll: () => {
    set((s) => ({ selectedIds: s.songs.map((sg) => sg.id) }));
  },

  clearSelection: () => set({ selectedIds: [] }),
  exitBatch: () => set({ batchMode: false, selectedIds: [] }),

  selectOnly: (id) => set({ selectedIds: [id] }),

  enterBatchMode: () => set({ batchMode: true }),
  exitBatchMode: () => set({ batchMode: false, selectedIds: [] }),

  batchUpdate: (ids, patch) => {
    if (ids.length === 0) return;
    set((s) => ({
      songs: s.songs.map((song) =>
        ids.includes(song.id)
          ? { ...song, ...patch, meta: { ...song.meta, updatedAt: new Date().toISOString() } }
          : song
      ),
    }));
    persist(get());
  },

  batchDelete: (ids) => {
    if (ids.length === 0) return;
    set((s) => ({
      songs: s.songs.filter((song) => !ids.includes(song.id)),
      selectedIds: s.selectedIds.filter((sid) => !ids.includes(sid)),
      selectedId: s.selectedId && ids.includes(s.selectedId) ? null : s.selectedId,
    }));
    persist(get());
  },

  batchAddScene: (ids, scene) => {
    if (ids.length === 0 || !scene.trim()) return;
    const sceneName = scene.trim();
    set((s) => ({
      songs: s.songs.map((song) =>
        ids.includes(song.id) && !song.scenes.includes(sceneName)
          ? { ...song, scenes: [...song.scenes, sceneName] }
          : song
      ),
    }));
    // Auto-register scene if new
    const key = makeKey(sceneName);
    if (!get().scenes.find((sc) => sc.key === key)) {
      const now = new Date().toISOString();
      set((s) => ({
        scenes: [...s.scenes, { key, name: sceneName, color: "#5856D6", createdAt: now, usageCount: 0 }],
      }));
    }
    persist(get());
  },

  batchRemoveScene: (ids, scene) => {
    if (ids.length === 0 || !scene) return;
    set((s) => ({
      songs: s.songs.map((song) =>
        ids.includes(song.id)
          ? { ...song, scenes: song.scenes.filter((sc) => sc !== scene) }
          : song
      ),
    }));
    persist(get());
  },

  batchSetClimax: (ids, climaxSec) => {
    if (ids.length === 0) return;
    set((s) => ({
      songs: s.songs.map((song) =>
        ids.includes(song.id)
          ? { ...song, climaxTimeSec: climaxSec ?? undefined }
          : song
      ),
    }));
    persist(get());
  },

  batchDownload: async (ids, quality) => {
    let ok = 0, fail = 0;
    const errors: string[] = [];
    const songs = get().songs.filter((sg) => ids.includes(sg.id) && sg.source.neteaseSongId);
    if (songs.length === 0) {
      return { ok, fail: 0, errors: ["所选歌曲均无可下载源"] };
    }
    // Ask user for target folder ONCE (instead of per song)
    let folderPath: string | null = null;
    try {
      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
      const picked = await openDialog({
        directory: true,
        multiple: false,
        title: `选择保存目录 (${songs.length} 首)`,
      });
      folderPath = typeof picked === "string" ? picked : null;
    } catch (e) {
      // ignore — will fall through to per-song mode below
    }
    if (!folderPath) {
      return { ok: 0, fail: 0, errors: ["未选择目录，已取消"] };
    }
    const ext = quality === "lossless" || quality === "hires" || quality === "sky" || quality === "jymaster" ? "flac" : "mp3";
    const { downloadSong } = await import("../lib/netease");
    for (let idx = 0; idx < songs.length; idx++) {
      const song = songs[idx];
      try {
        const fileName = `${song.name} - ${song.artist}`.replace(/[\\/:*?"<>|]/g, "_") + "." + ext;
        const savePath = folderPath.replace(/\/$/, "") + "/" + fileName;
        await downloadSong(song.source.neteaseSongId!, savePath, quality);
        ok++;
      } catch (e: any) {
        fail++;
        errors.push(`${song.name}: ${String(e?.message ?? e)}`);
      }
    }
    return { ok, fail, errors };
  },

  exportBatch: async (ids, format) => {
    const rows = get().songs.filter((sg) => ids.includes(sg.id));
    if (format === "csv") {
      const headers = ["歌名", "艺人", "专辑", "时长(秒)", "语言", "场景", "结构", "高潮(秒)", "网易云ID", "网易云链接", "封面", "VIP", "备注", "自定义标签", "入心歌词"];
      const lines = rows.map((s) => [
        s.name, s.artist, s.album ?? "",
        s.durationSec, s.language,
        s.scenes.join(";"), s.structureTags.join(";"),
        s.climaxTimeSec ?? "",
        s.source.neteaseSongId ?? "", s.source.shareUrl ?? "", s.source.coverUrl ?? "",
        s.isVip ? "是" : "", s.notes ?? "", s.customTags.join(";"),
        s.importantLyrics ?? "",
      ]);
      return [headers, ...lines].map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
      ).join("\r\n");
    }
    if (format === "json") {
      return JSON.stringify(rows, null, 2);
    }
    // xlsx — return a special marker so frontend calls export_xlsx Rust command
    return JSON.stringify({
      __xlsx: true,
      rows: rows.map((s) => ({
        name: s.name,
        artist: s.artist,
        album: s.album ?? "",
        durationSec: s.durationSec,
        language: s.language,
        scenes: s.scenes,
        structureTags: s.structureTags,
        climaxTimeSec: s.climaxTimeSec,
        neteaseSongId: s.source.neteaseSongId ?? "",
        shareUrl: s.source.shareUrl ?? "",
        coverUrl: s.source.coverUrl ?? "",
        vip: s.isVip ? "是" : "",
        notes: s.notes ?? "",
        customTags: s.customTags,
        importantLyrics: s.importantLyrics ?? "",
      })),
    });
  },

  selectSong: (id) => set({ selectedId: id, listCursorId: id }),
  moveListCursor: (id) => set({ listCursorId: id }),
  moveCursorBy: (delta) => {
    const list = get().songs;
    const cur = get().listCursorId ?? get().selectedId;
    if (!cur) {
      if (list.length > 0) set({ listCursorId: list[0].id });
      return;
    }
    const idx = list.findIndex((s) => s.id === cur);
    if (idx < 0) return;
    let next = idx + delta;
    if (next < 0) next = 0;
    if (next >= list.length) next = list.length - 1;
    set({ listCursorId: list[next].id });
  },

  upsertScene: (name) => {
    const key = makeKey(name);
    if (!get().scenes.find((s) => s.key === key)) {
      const now = new Date().toISOString();
      set((s) => ({
        scenes: [
          ...s.scenes,
          { key, name, color: "#5856D6", createdAt: now, usageCount: 0 },
        ],
      }));
      persist(get());
    }
    return key;
  },

  removeScene: (key) => {
    set((s) => ({
      scenes: s.scenes.filter((sc) => sc.key !== key),
      songs: s.songs.map((song) => ({
        ...song,
        scenes: song.scenes.filter((sc) => makeKey(sc) !== key),
      })),
    }));
    persist(get());
  },

  renameScene: (oldKey, newName) => {
    const newKey = makeKey(newName);
    set((s) => ({
      scenes: s.scenes.map((sc) =>
        sc.key === oldKey ? { ...sc, name: newName, key: newKey } : sc
      ),
      songs: s.songs.map((song) => ({
        ...song,
        scenes: song.scenes.map((sc) => (makeKey(sc) === oldKey ? newName : sc)),
      })),
    }));
    persist(get());
  },

  reorderScene: (sourceKey, targetKey, position) => {
    const current = get().scenes;
    const next = reorderByDrop(current, sourceKey, targetKey, position);
    if (next === current) return;
    set({ scenes: next });
    persist(get());
  },

  setFilterScenes: (keys) => set({ filterScenes: keys }),
  setFilterLanguages: (langs) => set({ filterLanguages: langs }),
  setFilterStructures: (tags: string[]) => set({ filterStructures: tags }),
  setFilterDuration: (range) => set({ filterDuration: range }),
  setFilterUsage: (u) => set({ filterUsage: u }),
  setSortBy: (s) => set({ sortBy: s }),
  setSearchText: (s) => set({ searchText: s }),
  resetFilters: () =>
    set({
      filterScenes: [],
      filterLanguages: [],
      filterStructures: [],
      filterDuration: [0, 600],
  filterUsage: "all",
      searchText: "",
    }),

  // Theme
  setTheme: (theme) => {
    set({ theme });
    applyTheme(theme);
    persist(get());
  },

  // Language management
  addLanguage: (key: string, label: string) => {
    const k = key.trim().toUpperCase();
    if (!k || !label.trim()) return;
    if (get().languages.some((l) => l.key === k)) return;
    set((s) => ({ languages: [...s.languages, { key: k, label: label.trim() }] }));
    persist(get());
  },
  removeLanguage: (key: string) => {
    set((s) => ({ languages: s.languages.filter((l) => l.key !== key) }));
    persist(get());
  },
  renameLanguage: (key: string, newLabel: string) => {
    set((s) => ({
      languages: s.languages.map((l) => (l.key === key ? { ...l, label: newLabel } : l)),
    }));
    persist(get());
  },

  // Scene rename (already have renameScene via setState, add more variants)
  updateScene: (oldKey: string, patch: { name?: string; color?: string }) => {
    const oldName = get().scenes.find((s) => s.key === oldKey)?.name;
    const newName = patch.name?.trim();
    const newKey = newName ? newName.toLowerCase().replace(/\s+/g, "") : oldKey;
    set((s) => ({
      scenes: s.scenes.map((sc) =>
        sc.key === oldKey
          ? { ...sc, ...(newName ? { name: newName, key: newKey } : {}), ...(patch.color ? { color: patch.color } : {}) }
          : sc
      ),
      songs: s.songs.map((song) => ({
        ...song,
        scenes: oldName && patch.name ? song.scenes.map((sc) => (sc === oldName ? patch.name! : sc)) : song.scenes,
      })),
    }));
    persist(get());
  },

  // Merge scene B into scene A (all B-tagged songs become A-tagged)
  mergeScene: (sourceKey: string, targetKey: string) => {
    const sourceName = get().scenes.find((s) => s.key === sourceKey)?.name;
    const targetName = get().scenes.find((s) => s.key === targetKey)?.name;
    if (!sourceName || !targetName || sourceKey === targetKey) return;
    set((s) => ({
      scenes: s.scenes.filter((sc) => sc.key !== sourceKey),
      songs: s.songs.map((song) => ({
        ...song,
        scenes: Array.from(new Set(
          song.scenes.map((sc) => (sc === sourceName ? targetName : sc))
        )),
      })),
    }));
    persist(get());
  },

  // v0.1.1: Structure scene CRUD
  addStructureScene: (label, color) => {
    const key = "struct_" + makeKey(label) + "_" + Math.random().toString(36).slice(2, 6);
    const newScene: StructureScene = { key, label, color: color ?? "#FF9500" };
    set((s) => ({ structureScenes: [...s.structureScenes, newScene] }));
    persist(get());
    return key;
  },
  updateStructureScene: (key, patch) => {
    const oldLabel = get().structureScenes.find((s) => s.key === key)?.label;
    set((s) => ({
      structureScenes: s.structureScenes.map((sc) =>
        sc.key === key ? { ...sc, ...patch } : sc
      ),
      ...(oldLabel && patch.label && patch.label !== oldLabel
        ? {
            songs: s.songs.map((song) => ({
              ...song,
              structureTags: song.structureTags.map((t) => (t === oldLabel ? patch.label! : t)),
            })),
          }
        : {}),
    }));
    persist(get());
  },
  removeStructureScene: (key) => {
    const removed = get().structureScenes.find((s) => s.key === key);
    if (!removed) return;
    set((s) => ({
      structureScenes: s.structureScenes.filter((sc) => sc.key !== key),
      songs: s.songs.map((song) => ({
        ...song,
        structureTags: song.structureTags.filter((t) => t !== removed.label),
      })),
    }));
    persist(get());
  },
  reorderStructureScene: (sourceKey, targetKey, position) => {
    const current = get().structureScenes;
    const next = reorderByDrop(current, sourceKey, targetKey, position);
    if (next === current) return;
    set({ structureScenes: next });
    persist(get());
  },

  // Playback controls (v17)
  setVolume: (v) => {
    const clamped = Math.max(0, Math.min(1, v));
    set({ volume: clamped });
    persist(get());
  },
  toggleMuted: () => {
    set((s) => ({ muted: !s.muted }));
    persist(get());
  },
  setMuted: (m) => {
    set({ muted: m });
    persist(get());
  },

  // v18
  recordPlay: (id) => {
    if (!id) return;
    set((s) => {
      const filtered = s.recentPlayed.filter((x) => x !== id);
      return { recentPlayed: [id, ...filtered].slice(0, 10) };
    });
    persist(get());
  },
  toggleCompactView: () => {
    set((s) => ({ compactView: !s.compactView }));
    persist(get());
  },
}));

function applyTheme(theme: "light" | "dark" | "system") {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }
}

// =============================================================
// Selectors
// =============================================================

export function useFilteredSongs(): Song[] {
  const songs = useSongsStore((s) => s.songs);
  const filterScenes = useSongsStore((s) => s.filterScenes);
  const filterLanguages = useSongsStore((s) => s.filterLanguages);
  const filterStructures = useSongsStore((s) => s.filterStructures);
  const structureScenes = useSongsStore((s) => s.structureScenes);
  const filterDuration = useSongsStore((s) => s.filterDuration);
  const filterUsage = useSongsStore((s) => s.filterUsage);
  const sortBy = useSongsStore((s) => s.sortBy);
  const searchText = useSongsStore((s) => s.searchText);
  
  return useMemo(() => {
    const filtered = songs.filter((song) => {
      // structure filter
      if (filterStructures.length > 0) {
        // 左栏筛选按结构预设的 key（如 opening）记状态，歌曲却按可读 label
        // （如「开头」）保存。先换回 label，再兼容早期可能存成 key 的旧数据。
        const selectedLabels = new Set(
          filterStructures.map((key) => structureScenes.find((sc) => sc.key === key)?.label ?? key)
        );
        const matched = song.structureTags.some(
          (tag) => selectedLabels.has(tag) || filterStructures.includes(makeKey(tag))
        );
        if (!matched) return false;
      }
      if (filterScenes.length > 0) {
        const songSceneKeys = song.scenes.map((sc) => makeKey(sc));
        if (!filterScenes.some((k) => songSceneKeys.includes(k))) return false;
      }
      if (filterLanguages.length > 0) {
        if (!filterLanguages.includes(song.language)) return false;
      }
      if (song.durationSec < filterDuration[0] || song.durationSec > filterDuration[1]) {
        return false;
      }
      // Usage filter
      const usageCount = song.usageRecords.length;
      if (filterUsage === "unused" && usageCount > 0) return false;
      if (filterUsage === "used" && usageCount === 0) return false;
      if (filterUsage === "frequent" && usageCount < 3) return false;
      if (searchText.trim()) {
        const q = searchText.toLowerCase();
        const hay = [
          song.name,
          song.artist,
          song.album ?? "",
          ...song.customTags,
          song.notes ?? "",
          song.importantLyrics ?? "",
          song.lyrics?.text ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // Sort
    const sorted = [...filtered];
    if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name, "zh"));
    } else if (sortBy === "artist") {
      sorted.sort((a, b) => a.artist.localeCompare(b.artist, "zh") || a.name.localeCompare(b.name, "zh"));
    } else if (sortBy === "duration") {
      sorted.sort((a, b) => a.durationSec - b.durationSec);
    } else if (sortBy === "usage") {
      sorted.sort((a, b) => b.usageRecords.length - a.usageRecords.length);
    } else if (sortBy === "climax") {
      sorted.sort((a, b) => (a.climaxTimeSec ?? Infinity) - (b.climaxTimeSec ?? Infinity));
    }
    return sorted;
  }, [songs, filterScenes, filterLanguages, filterStructures, structureScenes, filterDuration, filterUsage, sortBy, searchText]);
}

export function useArtists(): string[] {
  const songs = useSongsStore((s) => s.songs);
  return useMemo(() => {
    const set = new Map<string, string>();
    for (const song of songs) set.set(song.artistKey, song.artist);
    return Array.from(set.values()).sort();
  }, [songs]);
}
