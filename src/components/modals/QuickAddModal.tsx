import { useState, useMemo, useEffect, useRef } from "react";
import { useSongsStore } from "../../store/songs";
import { findMatches, prefixMatches, similarity } from "../../lib/fuzzy";
import { makeSong, parseDuration, makeKey, formatDuration } from "../../types";
import type { Song } from "../../types";
import { colorFor, fillFor } from "../../lib/color";

interface Props {
  onClose: () => void;
  /** v19: 拖入音频文件自动录入时的预填数据 */
  prefill?: {
    name?: string;
    artist?: string;
    durationSec?: number;
    album?: string;
    /** v0.1.0: 拖入文件 + API 匹配后的扩展字段 */
    neteaseSongId?: string;
    shareUrl?: string;
    coverUrl?: string;
    isVip?: boolean;
    lyrics?: { text: string; source: string; fetchedAt: string } | null;
    localFile?: { absolutePath: string; boundAt: string; format?: string } | null;
  } | null;
}



export function QuickAddModal({ onClose, prefill }: Props) {
  const songs = useSongsStore((s) => s.songs);
  const scenes = useSongsStore((s) => s.scenes);
  const languages = useSongsStore((s) => s.languages);
  const addSong = useSongsStore((s) => s.addSong);
  const upsertScene = useSongsStore((s) => s.upsertScene);

  const [name, setName] = useState("");
  const [artist, setArtist] = useState("");
  const [durationInput, setDurationInput] = useState("");
  const [selectedScenes, setSelectedScenes] = useState<string[]>([]);
  const [newSceneName, setNewSceneName] = useState("");
  const [language, setLanguage] = useState<string>("CN");
  const [showArtistSuggestions, setShowArtistSuggestions] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const artistContainerRef = useRef<HTMLDivElement>(null);

  // ESC closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showArtistSuggestions) setShowArtistSuggestions(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, showArtistSuggestions]);

  // Click outside artist dropdown
  useEffect(() => {
    if (!showArtistSuggestions) return;
    const handler = (e: MouseEvent) => {
      if (artistContainerRef.current && !artistContainerRef.current.contains(e.target as Node)) {
        setShowArtistSuggestions(false);
      }
    };
    // delay to avoid catching the click that opened it
    setTimeout(() => {
      document.addEventListener("mousedown", handler);
    }, 50);
    return () => document.removeEventListener("mousedown", handler);
  }, [showArtistSuggestions]);

  useEffect(() => {
    setTimeout(() => nameInputRef.current?.focus(), 50);
  }, []);

  // v19: 应用 prefill（仅当 modal 打开时设置的初值）
  useEffect(() => {
    if (!prefill) return;
    if (prefill.name) setName(prefill.name);
    if (prefill.artist) setArtist(prefill.artist);
    if (prefill.durationSec) setDurationInput(formatDuration(prefill.durationSec));
  }, [prefill]);

  // Duplicate detection: similar existing songs
  const similarSongs = useMemo(() => {
    if (name.trim().length < 2) return [];
    return findMatches(
      name,
      songs,
      (s) => s.name,
      { topN: 3, threshold: 0.55 }
    );
  }, [name, songs]);

  // Artist autocomplete
  const artistSuggestions = useMemo(() => {
    if (artist.trim().length < 1) return [];
    const allArtists = Array.from(
      new Map(songs.map((s) => [s.artistKey, s.artist])).values()
    );
    return prefixMatches(artist, allArtists, (a) => a, 8);
  }, [artist, songs]);

  const durationSec = durationInput ? parseDuration(durationInput) : 0;

  const canSave =
    name.trim() &&
    artist.trim() &&
    durationSec > 0 &&
    selectedScenes.length > 0;

  const toggleScene = (s: string) => {
    if (selectedScenes.includes(s)) {
      setSelectedScenes(selectedScenes.filter((x) => x !== s));
    } else {
      setSelectedScenes([...selectedScenes, s]);
    }
  };

  const addNewScene = () => {
    const name = newSceneName.trim();
    if (!name) return;
    // v0.1.1: 新增场景立刻入库到全局场景库（让 chip 立刻出现在场景库里）
    //         并自动选中新场景，让用户清楚「添加 + 选中」两步都成功
    upsertScene(name);
    if (!selectedScenes.includes(name)) {
      setSelectedScenes([...selectedScenes, name]);
    }
    setNewSceneName("");
    // 自动聚焦回输入框，方便连续录入多个新场景
    nameInputRef.current?.focus();
  };

  const handleSave = (andCloseAfter: boolean) => {
    if (!canSave) return;
    const song = makeSong({
      name: name.trim(),
      artist: artist.trim(),
      durationSec,
      language,
      isInstrumental: language === "INSTRUMENTAL",
      scenes: selectedScenes,
      source: prefill?.neteaseSongId
        ? {
            type: "netease",
            neteaseSongId: prefill.neteaseSongId,
            shareUrl: prefill.shareUrl,
            coverUrl: prefill.coverUrl,
          }
        : { type: "manual" },
      localFile: prefill?.localFile ?? null,
      isVip: prefill?.isVip ?? false,
      lyrics: prefill?.lyrics ?? null,
    });
    addSong(song);
    if (andCloseAfter) {
      onClose();
    } else {
      // reset for next entry
      setName("");
      setArtist("");
      setDurationInput("");
      setSelectedScenes([]);
      setLanguage("CN");
      setShowArtistSuggestions(false);
      nameInputRef.current?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={onClose}
    >
      <div
        className="w-[520px] rounded-2xl p-6 shadow-2xl"
        style={{
          background: "var(--bg-primary)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[18px] font-semibold">快速记</h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full opacity-60 hover:opacity-100"
            style={{ background: "var(--bg-subtle)" }}
          >
            ×
          </button>
        </div>

        {/* 歌名 */}
        <label className="block text-[12px] opacity-70 mb-1">
          歌名 <span className="text-[#FF3B30]">*</span>
        </label>
        <input
          ref={nameInputRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="歌曲名"
          className="w-full h-10 px-3 rounded-lg outline-none text-[14px] mb-1"
          style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              const next = (e.currentTarget.parentElement?.parentElement?.querySelectorAll(
                "input"
              )[1] || null) as HTMLInputElement | null;
              next?.focus();
            }
          }}
        />
        {similarSongs.length > 0 && (
          <div className="text-[11px] mb-3 px-1" style={{ color: "#FF9500" }}>
            ⚠ 与已有歌曲相似：
            {similarSongs.map((m, i) => (
              <span key={m.item.id}>
                {i > 0 && "、"}
                <span className="opacity-80">「{m.item.name}」</span>
              </span>
            ))}
          </div>
        )}

        {/* 艺人 */}
        <label className="block text-[12px] opacity-70 mb-1">
          艺人 <span className="text-[#FF3B30]">*</span>
        </label>
        <div className="relative" ref={artistContainerRef}>
          <input
            value={artist}
            onChange={(e) => {
              setArtist(e.target.value);
              setShowArtistSuggestions(true);
            }}
            onFocus={() => {
              if (artist.trim() && artistSuggestions.length > 0) {
                setShowArtistSuggestions(true);
              }
            }}
            onBlur={() => setShowArtistSuggestions(false)}
            placeholder="艺人"
            className="w-full h-10 px-3 rounded-lg outline-none text-[14px]"
            style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
            autoComplete="off"
          />
          {showArtistSuggestions && artistSuggestions.length > 0 && (
            <div
              className="absolute z-10 top-full left-0 right-0 mt-1 rounded-lg shadow-lg overflow-hidden"
              style={{ background: "var(--bg-input)" }}
            >
              {artistSuggestions.map((a) => (
                <button
                  key={a}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setArtist(a);
                    setShowArtistSuggestions(false);
                  }}
                  className="w-full px-3 py-2 text-left text-[13px] hover:opacity-70 border-b last:border-b-0"
                  style={{ borderColor: "rgba(120,120,128,0.1)" }}
                >
                  {a}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 时长 */}
        <label className="block text-[12px] opacity-70 mb-1 mt-3">
          时长 <span className="text-[#FF3B30]">*</span>
          <span className="opacity-50 ml-1 text-[10px]">3:40 / 3.40 / 220</span>
        </label>
        <div className="flex gap-2 items-center">
          <input
            value={durationInput}
            onChange={(e) => setDurationInput(e.target.value)}
            placeholder="3:40 / 3.40 / 220"
            className="w-32 h-10 px-3 rounded-lg outline-none text-[14px]"
            style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
          />
          {durationSec > 0 && (
            <span className="text-[12px] opacity-60">
              = {formatDuration(durationSec)}
            </span>
          )}
        </div>

        {/* 场景 */}
        <label className="block text-[12px] opacity-70 mb-1 mt-3">
          场景 <span className="text-[#FF3B30]">*</span>
          <span className="opacity-50 ml-2">（至少一个，可输入新建）</span>
        </label>
        <div className="flex flex-wrap gap-2 mb-2">
          {scenes.map((sc) => {
            const active = selectedScenes.includes(sc.name);
            return (
              <span
                key={sc.key}
                onClick={() => toggleScene(sc.name)}
                className="scene-chip"
                style={{
                  background: active ? sc.color : fillFor(sc.color),
                  color: active ? "white" : sc.color,
                }}
              >
                {sc.name}
              </span>
            );
          })}
        </div>
        <div className="flex gap-2">
          <input
            value={newSceneName}
            onChange={(e) => setNewSceneName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addNewScene();
              }
            }}
            placeholder="+ 输入新场景名"
            className="flex-1 h-8 px-3 rounded-md outline-none text-[13px]"
            style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
          />
          <button
            onClick={addNewScene}
            className="h-8 px-3 text-[12px] rounded-md"
            style={{
              background: "var(--bg-subtle)",
              color: "inherit",
            }}
          >
            添加
          </button>
        </div>

        {/* 语言 */}
        <label className="block text-[12px] opacity-70 mb-1 mt-3">
          语言
        </label>
        <div className="flex gap-2 flex-wrap">
          {languages.map((l) => (
            <button
              key={l.key}
              onClick={() => setLanguage(l.key)}
              className="h-7 px-3 text-[12px] rounded-full"
              style={{
                background: language === l.key ? "#1C1C1E" : "rgba(120,120,128,0.12)",
                color: language === l.key ? "white" : "inherit",
              }}
            >
              {l.label}
            </button>
          ))}
        </div>

        {/* 操作 */}
        <div className="flex gap-2 justify-end mt-6">
          <button
            onClick={onClose}
            className="h-9 px-4 text-[13px] rounded-md"
            style={{ background: "var(--bg-subtle)", color: "inherit" }}
          >
            取消 (Esc)
          </button>
          <button
            disabled={!canSave}
            onClick={() => handleSave(false)}
            className="h-9 px-4 text-[13px] rounded-md disabled:opacity-40"
            style={{
              background: "var(--bg-subtle)",
              color: "inherit",
            }}
          >
            保存继续 (⌘↵)
          </button>
          <button
            disabled={!canSave}
            onClick={() => handleSave(true)}
            className="h-9 px-4 text-[13px] font-medium rounded-md text-white disabled:opacity-40"
            style={{ background: "#FF3B30" }}
          >
            保存 (↵)
          </button>
        </div>
      </div>
    </div>
  );
}
