import { useState, useMemo, useEffect, useRef } from "react";
import { useSongsStore } from "../../store/songs";
import { findMatches, similarity } from "../../lib/fuzzy";
import { parseDuration, formatDuration, makeKey } from "../../types";
import type { Song, StructureTag } from "../../types";
import { colorFor, fillFor } from "../../lib/color";
import { artistMatches } from "../../lib/netease";
import { useSongArtwork } from "../../lib/useSongArtwork";
import { ConfirmDialog } from "./ConfirmDialog";

interface Props {
  song: Song;
  onClose: () => void;
}



// v0.1.1: 结构标签从 store.structureScenes 读取

export function EditSongModal({ song, onClose }: Props) {
  const scenes = useSongsStore((s) => s.scenes);
  const languages = useSongsStore((s) => s.languages);
  const structureScenes = useSongsStore((s) => s.structureScenes);
  const allSongs = useSongsStore((s) => s.songs);
  const updateSong = useSongsStore((s) => s.updateSong);
  const deleteSong = useSongsStore((s) => s.deleteSong);
  const upsertScene = useSongsStore((s) => s.upsertScene);
  const artwork = useSongArtwork(song);

  const [name, setName] = useState(song.name);
  const [artist, setArtist] = useState(song.artist);
  const [album, setAlbum] = useState(song.album ?? "");
  const [durationInput, setDurationInput] = useState(() => formatDuration(song.durationSec));
  const [selectedScenes, setSelectedScenes] = useState<string[]>([...song.scenes]);
  const [newSceneName, setNewSceneName] = useState("");
  const [language, setLanguage] = useState<string>(song.language);
  const [structureTags, setStructureTags] = useState<string[]>([...song.structureTags]);  // v0.1.1
  const [climaxInput, setClimaxInput] = useState(() =>
    song.climaxTimeSec != null ? formatDuration(song.climaxTimeSec) : ""
  );
  const [customTagsInput, setCustomTagsInput] = useState(song.customTags.join(", "));
  const [notes, setNotes] = useState(song.notes ?? "");
  const [importantLyrics, setImportantLyrics] = useState(song.importantLyrics ?? "");
  const [artistAvatarBrokenUrl, setArtistAvatarBrokenUrl] = useState<string | null>(null);
  const [albumCoverBrokenUrl, setAlbumCoverBrokenUrl] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);

  // Similar song detection
  const similarSongs = useMemo(() => {
    if (name.trim().length < 2) return [];
    return findMatches(
      name,
      allSongs.filter((s) => s.id !== song.id),
      (s) => s.name,
      { topN: 3, threshold: 0.6 }
    );
  }, [name, allSongs, song.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => nameRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 确认框打开时由它自己处理 Esc；否则同一按键会把两层弹窗一起关掉。
      if (e.key === "Escape" && !showDeleteConfirm) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, showDeleteConfirm]);

  const durationSec = durationInput ? parseDuration(durationInput) : 0;
  const climaxSec = climaxInput ? parseDuration(climaxInput) : undefined;

  const missingFields: string[] = [];
  if (!name.trim()) missingFields.push("歌名");
  if (!artist.trim()) missingFields.push("艺人");
  if (!(durationSec > 0)) missingFields.push("有效时长（如 3:40）");
  if (selectedScenes.length === 0) missingFields.push("至少一个场景");
  const canSave = missingFields.length === 0;
  const artistAvatar = artwork.artistAvatar;
  const albumCoverUrl = artwork.albumCoverUrl || song.source.coverUrl || null;
  const showArtistAvatar =
    !!artistAvatar &&
    artistAvatarBrokenUrl !== artistAvatar.avatarUrl &&
    artistMatches(artist, artistAvatar.name);
  const showAlbumCover =
    !!albumCoverUrl &&
    albumCoverBrokenUrl !== albumCoverUrl &&
    album.trim().length > 0;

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
    nameRef.current?.focus();
  };

  const toggleStructure = (label: string) => {
    if (structureTags.includes(label)) {
      setStructureTags(structureTags.filter((x) => x !== label));
    } else {
      setStructureTags([...structureTags, label]);
    }
  };

  const handleSave = () => {
    if (!canSave) return;
    const customTags = customTagsInput
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);

    // Register any new scenes
    for (const sc of selectedScenes) {
      upsertScene(sc);
    }

    updateSong(song.id, {
      name: name.trim(),
      artist: artist.trim(),
      artistKey: makeKey(artist),
      album: album.trim(),
      albumKey: makeKey(album),
      durationSec,
      language,
      isInstrumental: language === "INSTRUMENTAL",
      scenes: selectedScenes,
      structureTags,
      climaxTimeSec: climaxSec,
      customTags,
      notes: notes.trim() || undefined,
      importantLyrics: importantLyrics.trim() || undefined,
    });
    onClose();
  };

  const handleDelete = () => {
    deleteSong(song.id);
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        style={{ background: "rgba(0,0,0,0.4)" }}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-song-title"
          className="modal-pop w-[640px] max-w-[calc(100vw-32px)] max-h-[88vh] flex flex-col overflow-hidden rounded-2xl shadow-2xl"
          style={{ background: "var(--bg-primary)" }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="flex flex-shrink-0 items-center justify-between px-6 py-4 border-b"
            style={{ borderColor: "var(--border)" }}
          >
            <h2 id="edit-song-title" className="text-[18px] font-semibold tracking-tight">编辑歌曲</h2>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center"
              style={{ background: "var(--bg-subtle)" }}
              aria-label="关闭编辑"
              title="关闭 (Esc)"
            >
              ×
            </button>
          </div>

          {/* 只让表单主体滚动，保存按钮永远留在视野内（D-011） */}
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {/* 基本信息 */}
        <SectionTitle>基本信息</SectionTitle>
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div>
            <label className="block text-[12px] text-muted mb-1">
              歌名 <span className="text-accent">*</span>
            </label>
            <div className="flex items-center gap-2">
              {showAlbumCover && albumCoverUrl && (
                <img
                  src={albumCoverUrl}
                  alt={`${name.trim() || song.name} 封面`}
                  title={`歌曲封面 · ${name.trim() || song.name}`}
                  className="w-6 h-6 rounded-md object-cover flex-shrink-0"
                  style={{ boxShadow: "0 0 0 1px var(--border)" }}
                  draggable={false}
                  onError={() => setAlbumCoverBrokenUrl(albumCoverUrl)}
                />
              )}
              <input
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="歌名"
                className="w-full min-w-0 flex-1 h-9 px-3 rounded-lg outline-none text-[13px]"
                style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
              />
            </div>
          </div>
          <div>
            <label className="block text-[12px] text-muted mb-1">
              艺人 <span className="text-accent">*</span>
            </label>
            <div className="flex items-center gap-2">
              {showArtistAvatar && artistAvatar && (
                <img
                  src={artistAvatar.avatarUrl}
                  alt={`${artistAvatar.name} 头像`}
                  title={`歌手头像 · ${artistAvatar.name}`}
                  className="w-6 h-6 rounded-full object-cover flex-shrink-0"
                  style={{ boxShadow: "0 0 0 1px var(--border)" }}
                  draggable={false}
                  onError={() => setArtistAvatarBrokenUrl(artistAvatar.avatarUrl)}
                />
              )}
              <input
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                aria-label="艺人"
                className="w-full min-w-0 flex-1 h-9 px-3 rounded-lg outline-none text-[13px]"
                style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
              />
            </div>
          </div>
          <div>
            <label className="block text-[12px] text-muted mb-1">专辑</label>
            <div className="flex items-center gap-2">
              {showAlbumCover && albumCoverUrl && (
                <img
                  src={albumCoverUrl}
                  alt={`${album.trim()} 专辑封面`}
                  title={`专辑封面 · 《${album.trim()}》`}
                  className="w-6 h-6 rounded-md object-cover flex-shrink-0"
                  style={{ boxShadow: "0 0 0 1px var(--border)" }}
                  draggable={false}
                  onError={() => setAlbumCoverBrokenUrl(albumCoverUrl)}
                />
              )}
              <input
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                aria-label="专辑"
                className="w-full min-w-0 flex-1 h-9 px-3 rounded-lg outline-none text-[13px]"
                style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
              />
            </div>
          </div>
          <div>
            <label className="block text-[12px] text-muted mb-1">
              时长 <span className="text-accent">*</span>
              <span className="text-faint ml-1 text-[11px]">3:40</span>
            </label>
            <input
              value={durationInput}
              onChange={(e) => setDurationInput(e.target.value)}
              placeholder="3:40 / 3.40 / 220"
              className="w-full h-9 px-3 rounded-lg outline-none text-[13px]"
              style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
            />
          </div>
        </div>

        {similarSongs.length > 0 && (
          <div className="text-[12px] mb-3 px-1" style={{ color: "var(--accent-text)" }}>
            ⚠ 与其他歌曲相似：
            {similarSongs.map((m, i) => (
              <span key={m.item.id}>
                {i > 0 && "、"}
                <span className="opacity-80">「{m.item.name}」</span>
              </span>
            ))}
          </div>
        )}

        {/* 场景 */}
        <SectionTitle>场景 <span className="text-accent">*</span></SectionTitle>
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
                {active && <span style={{ marginLeft: 6 }}>✓</span>}
              </span>
            );
          })}
          {scenes.length === 0 && (
            <span className="text-[12px] text-faint">场景库为空</span>
          )}
        </div>
        <div className="flex gap-2 mb-4">
          <input
            value={newSceneName}
            onChange={(e) => setNewSceneName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addNewScene();
              }
            }}
            placeholder="+ 输入新场景名（自动入库）"
            className="flex-1 h-8 px-3 rounded-md outline-none text-[13px]"
            style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
          />
          <button
            onClick={addNewScene}
            className="h-8 px-3 text-[12px] rounded-md"
            style={{ background: "var(--bg-subtle)", color: "inherit" }}
          >
            添加
          </button>
        </div>

        {/* 语言 + 推荐使用 + 高潮 */}
        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <SectionTitle>语言</SectionTitle>
            <div className="flex flex-wrap gap-1.5">
              {languages.map((l) => (
                <button
                  key={l.key}
                  onClick={() => setLanguage(l.key)}
                  className="h-7 px-3 text-[12px] rounded-full transition-colors"
                  style={{
                    background: language === l.key ? "#1C1C1E" : "rgba(120,120,128,0.12)",
                    color: language === l.key ? "white" : "inherit",
                  }}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <SectionTitle>高潮分秒</SectionTitle>
            <input
              value={climaxInput}
              onChange={(e) => setClimaxInput(e.target.value)}
              placeholder="1:42"
              className="w-full h-8 px-3 rounded-md outline-none text-[13px]"
              style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
            />
            <div className="text-[11px] text-faint mt-1">mm:ss · 留空 = 未设置</div>
          </div>
        </div>

        <SectionTitle>推荐使用（ / 中间 / 结尾 / 高潮段）</SectionTitle>
        <div className="flex flex-wrap gap-1.5 mb-4">
          {structureScenes.map((opt) => {
            const active = structureTags.includes(opt.label);
            return (
              <button
                key={opt.key}
                onClick={() => toggleStructure(opt.label)}
                className="h-7 px-3 text-[12px] rounded-full transition-colors"
                style={{
                  background: active ? opt.color : "rgba(120,120,128,0.12)",
                  color: active ? "white" : "inherit",
                }}
              >
                {opt.label}
                {active && <span style={{ marginLeft: 6 }}>✓</span>}
              </button>
            );
          })}
        </div>

        {/* 自定义标签 */}
        <SectionTitle>自定义标签</SectionTitle>
        <input
          value={customTagsInput}
          onChange={(e) => setCustomTagsInput(e.target.value)}
          placeholder="适合卡点, 雨天, 节奏明显"
          className="w-full h-8 px-3 rounded-md outline-none text-[13px] mb-1"
          style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
        />
        <div className="text-[11px] text-faint mb-4">用 , 或 ， 分隔</div>

        {/* 入心歌词：不取整首，只留存真正打动你的那几句 */}
        <div
          className="rounded-xl p-3 mb-5"
          style={{
            background: "linear-gradient(135deg, rgba(255,59,48,0.08), rgba(255,149,0,0.06))",
            border: "1px solid rgba(255,59,48,0.16)",
          }}
        >
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <label
              htmlFor="song-important-lyrics"
              className="text-[12px] font-semibold tracking-wide"
              style={{ color: "var(--accent-text)" }}
            >
              ❝ 入心歌词
            </label>
            <span className="text-[11px] text-faint">选填 · 会显示在歌曲详情与列表</span>
          </div>
          <textarea
            id="song-important-lyrics"
            value={importantLyrics}
            onChange={(e) => setImportantLyrics(e.target.value)}
            placeholder="写下最打动你的那几句歌词，例如：&#10;原来最暖的盼望，是有人等你回家。"
            rows={3}
            className="w-full px-3 py-2 rounded-md outline-none text-[13px] resize-y leading-relaxed"
            style={{
              background: "var(--bg-input)",
              color: "var(--fg-primary)",
              fontFamily: 'ui-serif, "Songti SC", "STSong", Georgia, serif',
            }}
          />
          <div className="text-[11px] text-faint mt-1">
            不一定是副歌；触动你、或契合你想做的视频调性，就可以留下。
          </div>
        </div>

        {/* 备注 */}
        <SectionTitle>备注</SectionTitle>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="任何备注、灵感、剪辑想法..."
          rows={3}
          className="w-full px-3 py-2 rounded-md outline-none text-[13px] resize-none"
          style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
        />
          </div>

          {/* 操作栏不参与滚动；禁用时直接说明缺什么，而不是只把按钮变灰 */}
          <div
            className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 px-6 py-4 border-t"
            style={{ borderColor: "var(--border)", background: "var(--bg-primary)" }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="edit-delete-btn flex h-9 flex-shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium"
                title="从曲库中删除这首歌曲"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 6h18M8 6V3h8v3M19 6l-1 15H6L5 6M10 11v6M14 11v6" />
                </svg>
                删除歌曲
              </button>
              <div
                className="min-w-0 text-[12px] leading-snug"
                style={{ color: canSave ? "var(--fg-tertiary)" : "var(--accent-text)" }}
                role={canSave ? undefined : "status"}
              >
                {canSave ? "信息已完整" : `还需填写：${missingFields.join("、")}`}
              </div>
            </div>
            <div className="flex flex-shrink-0 gap-2">
              <button
                onClick={onClose}
                className="h-9 px-4 text-[13px] rounded-lg"
                style={{ background: "var(--bg-subtle)", color: "inherit" }}
              >
                取消 (Esc)
              </button>
              <button
                onClick={handleSave}
                disabled={!canSave}
                className="btn-primary h-9 px-5 text-[13px] font-medium rounded-lg"
              >
                保存修改
              </button>
            </div>
          </div>
        </div>
      </div>
      {showDeleteConfirm && (
        <ConfirmDialog
          title="删除歌曲？"
          message={`将从曲库移除「${name.trim() || song.name}」，并一并移除它的备注、歌词和所有使用记录。本地音频文件不会被删除。此操作无法撤销。`}
          confirmText="删除歌曲"
          danger
          onConfirm={handleDelete}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[12px] font-semibold uppercase text-muted tracking-wider mb-2 mt-1">
      {children}
    </div>
  );
}
