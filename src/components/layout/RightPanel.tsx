import { useState, useEffect, useCallback, useRef } from "react";
import { Lrc } from "react-lrc";
import { ConfirmDialog } from "../modals/ConfirmDialog";
import { EditSongModal } from "../modals/EditSongModal";
import { useSongsStore } from "../../store/songs";
import { colorFor, fillFor } from "../../lib/color";
import { formatDuration, makeKey, USAGE_PLATFORMS } from "../../types";
import type { Song, UsageRecord, UsagePlatform } from "../../types";
import {
  artistMatches,
  cleanLrcText,
  neteaseAlbumUrl,
  neteaseArtistUrl,
} from "../../lib/netease";
import { useSongArtwork } from "../../lib/useSongArtwork";
import { mediaErrorMessage } from "../../lib/playback";
import {
  dropZoneAtPoint,
  isChipDragActive,
  pickSupportedAudioPath,
  SUPPORTED_AUDIO_EXTENSIONS,
} from "../../lib/dropZones";

interface Props {
  onClose: () => void;
}

// v0.1.1: 结构标签的 label/color 现在从 store.structureScenes 查，不再硬编码
// 这里保留 STRUCTURE_LABEL 作为旧数据的 fallback（v0.1.0 之前的歌曲里可能还有这些 key）
const STRUCTURE_LABEL_FALLBACK: Record<string, string> = {
  opening: "开头",
  middle: "中间",
  ending: "结尾",
  climax: "高潮段",
};

const SUPPORTED_EXT: string[] = [...SUPPORTED_AUDIO_EXTENSIONS];

type ToastKind = "info" | "success" | "error";
interface ToastMsg {
  id: number;
  text: string;
  kind: ToastKind;
}

interface PlayerControls {
  playing: boolean;
  play: () => void;
  pause: () => void;
  seek: (delta: number) => void;
}

export function RightPanel({ onClose }: Props) {
  const selectedId = useSongsStore((s) => s.selectedId);
  const song = useSongsStore((s) =>
    s.songs.find((sg) => sg.id === selectedId) || null
  );
  const artwork = useSongArtwork(song);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [fetchingLyrics, setFetchingLyrics] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const scenes = useSongsStore((s) => s.scenes);
  const languages = useSongsStore((s) => s.languages);
  const structureScenes = useSongsStore((s) => s.structureScenes);
  const updateSong = useSongsStore((s) => s.updateSong);
  const volume = useSongsStore((s) => s.volume);
  const muted = useSongsStore((s) => s.muted);
  const deleteSong = useSongsStore((s) => s.deleteSong);
  const selectSong = useSongsStore((s) => s.selectSong);
  const songs = useSongsStore((s) => s.songs);

  const showToast = useCallback((text: string, kind: ToastKind = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2500);
  }, []);

  const openExternalLink = useCallback(async (url: string, label: string) => {
    try {
      const { open: openUrl } = await import("@tauri-apps/plugin-shell");
      await openUrl(url);
    } catch (e: any) {
      showToast(`打开${label}失败: ${truncate(String(e?.message ?? e), 60)}`, "error");
    }
  }, [showToast]);

  // Listen for global ⌘E event from App
  useEffect(() => {
    const onEdit = () => {
      if (selectedId) setShowEditModal(true);
    };
    window.addEventListener("bgmtag:edit-selected", onEdit);
    return () => window.removeEventListener("bgmtag:edit-selected", onEdit);
  }, [selectedId]);

  // v18: 记录最近播放
  useEffect(() => {
    if (selectedId) useSongsStore.getState().recordPlay(selectedId);
  }, [selectedId]);

  // Silent fetch — only toast on failure (used for both manual + auto-on-play)
  const handleFetchLyrics = async (targetSong: Song, opts?: { silent?: boolean }) => {
    if (!targetSong.source.neteaseSongId) return false;
    if (!opts?.silent) showToast("正在拉取歌词…", "info");
    setFetchingLyrics(true);
    try {
      const { getLyric } = await import("../../lib/netease");
      const lyric = await getLyric(targetSong.source.neteaseSongId);
      const cleanLrc = cleanLrcText(lyric.lrc);
      if (!cleanLrc) {
        showToast("网易云返回的歌词为空", "error");
        return false;
      }
      updateSong(targetSong.id, {
        lyrics: { text: cleanLrc, source: "netease", fetchedAt: new Date().toISOString() },
      });
      if (!opts?.silent) showToast(`歌词已加载（${countLrcLines(cleanLrc)} 行）`, "success");
      return true;
    } catch (e: any) {
      showToast(`歌词 API 调用异常，请稍后重试；持续失败可重启 Trackbox 再试`, "error");
      return false;
    } finally {
      setFetchingLyrics(false);
    }
  };

  // v17: global audio control events from keyboard shortcuts.
  // PlayerArea mounts *after* RightPanel, so events fired during the
  // mount window (e.g. Enter → selectSong → toggle-play) may arrive
  // before controls are registered. We buffer them and replay on register.
  useEffect(() => {
    let controls: PlayerControls | null = null;
    let pendingToggle: "play" | "pause" | null = null;
    let pendingSeek: number | null = null;

    const fire = () => {
      if (!controls) return;
      if (pendingSeek != null) {
        controls.seek(pendingSeek);
        pendingSeek = null;
      }
      if (pendingToggle) {
        if (pendingToggle === "pause") controls.pause();
        else controls.play();
        pendingToggle = null;
      }
    };

    const onRegister = (e: any) => {
      controls = e.detail;
      fire();
    };
    const onTogglePlay = () => {
      if (!controls) {
        // No controls yet — assume user wants to play (Enter case).
        pendingToggle = "play";
        return;
      }
      if (controls.playing) controls.pause();
      else controls.play();
    };
    const onSeek = (e: any) => {
      const delta = typeof e.detail?.delta === "number" ? e.detail.delta : 0;
      if (!controls) { pendingSeek = delta; return; }
      controls.seek(delta);
    };
    const onReloadLyrics = () => {
      if (song) handleFetchLyrics(song);
    };
    const onMarkClimax = () => {
      if (!song || !audioRef.current) return;
      const t = audioRef.current.currentTime;
      updateSong(song.id, { climaxTimeSec: Math.floor(t) });
      window.dispatchEvent(new CustomEvent("bgmtag:toast", {
        detail: { text: `高潮标记：${formatDuration(Math.floor(t))}`, kind: "success" }
      }));
    };

    window.addEventListener("bgmtag:audio:register-controls", onRegister);
    window.addEventListener("bgmtag:audio:toggle-play", onTogglePlay);
    window.addEventListener("bgmtag:audio:seek", onSeek);
    window.addEventListener("bgmtag:audio:reload-lyrics", onReloadLyrics);
    window.addEventListener("bgmtag:audio:mark-climax", onMarkClimax);

    return () => {
      window.removeEventListener("bgmtag:audio:register-controls", onRegister);
      window.removeEventListener("bgmtag:audio:toggle-play", onTogglePlay);
      window.removeEventListener("bgmtag:audio:seek", onSeek);
      window.removeEventListener("bgmtag:audio:reload-lyrics", onReloadLyrics);
      window.removeEventListener("bgmtag:audio:mark-climax", onMarkClimax);
    };
  }, [song, handleFetchLyrics]);

  const handleBindLocalFile = async () => {
    if (!song) return;
    const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
    const selected = await openDialog({
      multiple: false,
      title: "选择本地音乐文件",
      filters: [{ name: "音频文件", extensions: SUPPORTED_EXT }],
    });
    if (!selected || typeof selected !== "string") return;
    bindLocalFilePath(selected);
  };

  const bindLocalFilePath = useCallback((filePath: string) => {
    if (!song) return;
    const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
    if (!SUPPORTED_EXT.includes(ext)) {
      showToast(`不支持的格式: .${ext}`, "error");
      return;
    }
    const fileName = filePath.split("/").pop() ?? filePath;
    showToast(`正在绑定 ${fileName}…`, "info");
    updateSong(song.id, {
      localFile: {
        absolutePath: filePath,
        boundAt: new Date().toISOString(),
        format: ext,
      },
    });
    // Small delay so the "正在绑定" toast is visible
    setTimeout(() => showToast(`已绑定 ${fileName}`, "success"), 250);
  }, [song, updateSong, showToast]);

  // ---------- Drag-and-drop via Tauri events ----------
  // Tauri 2 intercepts file drops and emits `tauri://drag-*` events with the
  // absolute OS path — HTML5's e.dataTransfer.files[].path does NOT work here.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    let audioDragActive = false;
    (async () => {
      try {
        const { getCurrentWebview } = await import("@tauri-apps/api/webview");
        const unlistenFn = await getCurrentWebview().onDragDropEvent((event) => {
          if (cancelled) return;
          const p = event.payload;
          if (p.type === "enter") {
            audioDragActive =
              !isChipDragActive() && pickSupportedAudioPath(p.paths) !== null;
            setIsDragging(
              audioDragActive &&
                dropZoneAtPoint((p as any).position) === "right-panel",
            );
          } else if (p.type === "over") {
            setIsDragging(
              audioDragActive &&
                !isChipDragActive() &&
                dropZoneAtPoint((p as any).position) === "right-panel",
            );
          } else if (p.type === "leave") {
            audioDragActive = false;
            setIsDragging(false);
          } else if (p.type === "drop") {
            audioDragActive = false;
            setIsDragging(false);
            if (isChipDragActive()) return;
            if (dropZoneAtPoint((p as any).position) !== "right-panel") return;
            if (!song) {
              showToast("请先在中间列表选择一首歌", "error");
              return;
            }
            const audioFile = pickSupportedAudioPath(p.paths);
            if (!audioFile) {
              showToast(
                `不支持的格式（仅支持 ${SUPPORTED_EXT.join("/")}）`,
                "error"
              );
              return;
            }
            bindLocalFilePath(audioFile);
          }
        });
        if (cancelled) {
          unlistenFn();
        } else {
          unlisten = unlistenFn;
        }
      } catch (e) {
        console.warn("Tauri drag-drop event listener failed:", e);
      }
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, [song, bindLocalFilePath, showToast]);

  // Format quality options for download (mapped to API level param)
  const qualityOptions = [
    { value: "standard", label: "标准 (128k MP3)" },
    { value: "exhigh", label: "极高 (320k MP3)" },
    { value: "lossless", label: "无损 (FLAC)" },
    { value: "hires", label: "Hi-Res" },
    { value: "sky", label: "沉浸环绕" },
    { value: "jymaster", label: "超清母带" },
  ] as const;

  const [showDownloadDialog, setShowDownloadDialog] = useState(false);

  const performDownload = async (quality: string) => {
    if (!song || !song.source.neteaseSongId) return;
    setDownloading(true);
    showToast("准备下载…", "info");
    try {
      const { save: saveDialog } = await import("@tauri-apps/plugin-dialog");
      const ext = quality === "lossless" || quality === "hires" || quality === "sky" || quality === "jymaster" ? "flac" : "mp3";
      const defaultName = `${song.name} - ${song.artist}`
        .replace(/[\\/:*?"<>|]/g, "_") + "." + ext;
      const savePath = await saveDialog({
        title: "保存到",
        defaultPath: `~/Music/${defaultName}`,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
      });
      if (!savePath) {
        setDownloading(false);
        return;
      }
      const { downloadSong } = await import("../../lib/netease");
      const { fileSize } = await downloadSong(song.source.neteaseSongId, savePath, quality);
      updateSong(song.id, {
        localFile: {
          absolutePath: savePath,
          boundAt: new Date().toISOString(),
          format: ext,
          sizeBytes: fileSize,
        },
      });
      showToast(`下载完成 (${(fileSize / 1024 / 1024).toFixed(1)} MB) · 已绑定`, "success");
    } catch (e: any) {
      showToast(`下载 API 调用异常，请稍后重试；持续失败可重启 Trackbox 再试`, "error");
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadAudio = () => {
    if (!song || !song.source.neteaseSongId) return;
    setShowDownloadDialog(true);
  };

  const handleUnbindLocalFile = () => {
    if (!song) return;
    updateSong(song.id, { localFile: null });
    showToast("已解绑本地文件", "info");
  };

  const handleCopySongUrl = () => {
    if (!song?.source?.shareUrl) return;
    // Always show modal — Clipboard API in Tauri webview is unreliable on macOS,
    // and the user gets a guaranteed copy experience with the pre-selected input.
    setCopyUrlModal(song.source.shareUrl);
  };
  const [showAddUsage, setShowAddUsage] = useState(false);
  const [editingUsage, setEditingUsage] = useState<UsageRecord | null>(null);
  const [copyUrlModal, setCopyUrlModal] = useState<string | null>(null);
  const [relatedTab, setRelatedTab] = useState<"artist" | "album">("artist");
  const [brokenArtistAvatarUrl, setBrokenArtistAvatarUrl] = useState<string | null>(null);
  const [brokenAlbumCoverUrl, setBrokenAlbumCoverUrl] = useState<string | null>(null);


  if (!song) {
    return (
      <aside
        className="trackbox-inspector w-80 flex-shrink-0 h-full border-l flex items-center justify-center text-[12px]"
      >
        ← 选一首歌查看详情
      </aside>
    );
  }

  const sameArtist = songs
    .filter((s) => s.artistKey === song.artistKey && s.id !== song.id)
    .slice(0, 5);

  const sameAlbum = song.albumKey
    ? songs
        .filter(
          (s) => s.albumKey === song.albumKey && s.id !== song.id
        )
        .slice(0, 5)
    : [];

  const usageCount = song.usageRecords.length;
  const structureLabels = song.structureTags.map(
    (t) => structureScenes.find((s) => s.label === t)?.label ?? STRUCTURE_LABEL_FALLBACK[t] ?? t
  );
  const artistAvatar = artwork.artistAvatar;
  const albumCoverUrl = artwork.albumCoverUrl || song.source.coverUrl || null;
  const showArtistAvatar =
    !!artistAvatar &&
    brokenArtistAvatarUrl !== artistAvatar.avatarUrl &&
    artistMatches(song.artist, artistAvatar.name);
  const showAlbumThumbnail =
    !!albumCoverUrl &&
    brokenAlbumCoverUrl !== albumCoverUrl &&
    !!song.album?.trim();
  const artistUrl = neteaseArtistUrl(artwork.artistId, song.artist);
  const albumUrl = song.album ? neteaseAlbumUrl(artwork.albumId, song.album) : null;

  return (
    <aside
      className="trackbox-inspector right-panel-enter w-96 flex-shrink-0 h-full overflow-y-auto border-l relative transition-colors"
      style={{
        borderColor: "var(--sidebar-rule)",
        boxShadow: isDragging ? "inset 0 0 0 2px #FF3B30, inset 0 0 20px rgba(255,59,48,0.18)" : "none",
        background: isDragging ? "rgba(255,59,48,0.04)" : undefined,
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      {/* Drag overlay */}
      {isDragging && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none z-10"
          style={{ background: "rgba(255,59,48,0.06)" }}
        >
          <div
            className="px-5 py-3 rounded-xl text-[13px] font-medium"
            style={{ background: "var(--accent-fill)", color: "white", boxShadow: "0 4px 20px rgba(255,59,48,0.28)" }}
          >
            松开以绑定本地音乐
          </div>
        </div>
      )}

      {/* Toast stack — top-center, visible above all content */}
      {toasts.length > 0 && (
        <div className="fixed top-12 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 items-center pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="toast-pop px-4 py-2 rounded-full text-[13px] font-medium text-white shadow-2xl pointer-events-auto"
              style={{
                background:
                  t.kind === "success" ? "#34C759" :
                  t.kind === "error" ? "#FF3B30" :
                  "rgba(28,28,30,0.92)",
                maxWidth: 420,
                boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
              }}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}

      <div className="px-5 pt-3.5 pb-8">
        {/* v0.1.8：右栏与左栏共用暖纸语言；编辑/关闭与档案标题同排，身份、标签、指标收紧，歌词优先进入首屏。 */}
        <div className="inspector-topline">
          <span className="inspector-kicker">曲目档案</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowEditModal(true)}
              className="inspector-edit-btn"
              title="编辑歌曲"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
              <span>编辑</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inspector-close-btn"
              title="关闭 (Esc)"
              aria-label="关闭歌曲详情"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </div>

        <div className="inspector-hero">
          <div
            className="inspector-cover"
            style={{
              background: albumCoverUrl
                ? `url(${albumCoverUrl}) center/cover`
                : "linear-gradient(135deg, var(--sidebar-active-bg), #6b5141)",
            }}
            aria-hidden="true"
          >
            {!albumCoverUrl && "♪"}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="inspector-title truncate" title={song.name}>
              {song.name}
            </h2>
            <div className="inspector-artist-row">
              {showArtistAvatar && artistAvatar && (
                <img
                  src={artistAvatar.avatarUrl}
                  alt={`${artistAvatar.name} 头像`}
                  title={`歌手头像 · ${artistAvatar.name}`}
                  className="inspector-artist-avatar"
                  draggable={false}
                  onError={() => setBrokenArtistAvatarUrl(artistAvatar.avatarUrl)}
                />
              )}
              {artistUrl ? (
                <button
                  type="button"
                  onClick={() => void openExternalLink(artistUrl, "歌手页")}
                  className="inspector-artist inspector-identity-link"
                  title="在网易云音乐打开歌手页"
                >
                  <span className="inspector-link-label">{song.artist}</span>
                </button>
              ) : (
                <span className="inspector-artist">未知艺人</span>
              )}
            </div>
            {song.album && (
              <div className="inspector-album-row">
                {showAlbumThumbnail && albumCoverUrl && (
                  <img
                    src={albumCoverUrl}
                    alt={`${song.album} 专辑封面`}
                    title={`专辑封面 · 《${song.album}》`}
                    className="inspector-album-thumb"
                    draggable={false}
                    onError={() => setBrokenAlbumCoverUrl(albumCoverUrl)}
                  />
                )}
                {albumUrl ? (
                  <button
                    type="button"
                    onClick={() => void openExternalLink(albumUrl, "专辑页")}
                    className="inspector-album inspector-identity-link"
                    title={`在网易云音乐打开专辑页 · 《${song.album}》`}
                  >
                    <span className="inspector-link-label">《{song.album}》</span>
                  </button>
                ) : (
                  <div className="inspector-album" title={`《${song.album}》`}>
                    《{song.album}》
                  </div>
                )}
              </div>
            )}
            {song.source.neteaseSongId && (
              <div className="inspector-id">
                <span className="truncate">ID: {song.source.neteaseSongId}</span>
                {song.isVip && (
                  <span className="inspector-vip" title="VIP / 需要会员或 Cookie">
                    VIP
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="inspector-tag-row">
          <span className="inspector-tag-caption">场景</span>
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {song.scenes.map((sc) => {
              const key = makeKey(sc);
              const preset = scenes.find((p) => p.key === key);
              const color = preset?.color || colorFor(key);
              return (
                <span key={key} className="inspector-scene">
                  <span className="inspector-scene-dot" style={{ background: color }} aria-hidden="true" />
                  {sc}
                </span>
              );
            })}
            {song.scenes.length === 0 && (
              <span className="inspector-tag-empty">未设置场景</span>
            )}
            {song.customTags.map((t) => (
              <span key={t} className="inspector-custom-tag">#{t}</span>
            ))}
          </div>
        </div>

        <div className="inspector-ledger" aria-label="歌曲信息">
          <div className="inspector-fact">
            <span className="inspector-fact-label">时长</span>
            <span className="inspector-fact-value">{formatDuration(song.durationSec)}</span>
          </div>
          <div className="inspector-fact">
            <span className="inspector-fact-label">语言</span>
            <span className="inspector-fact-value truncate">
              {languages.find((l) => l.key === song.language)?.label ?? song.language}
              {song.isInstrumental && " · 器乐"}
            </span>
          </div>
          {song.climaxTimeSec != null && (
            <div className="inspector-fact">
              <span className="inspector-fact-label">高潮</span>
              <span className="inspector-fact-value tabular-nums">{formatDuration(song.climaxTimeSec)}</span>
            </div>
          )}
          <div className="inspector-fact">
            <span className="inspector-fact-label">使用</span>
            <span className="inspector-fact-value tabular-nums">{usageCount} 次</span>
          </div>
        </div>

        {structureLabels.length > 0 && (
          <div className="inspector-structure">
            <span className="inspector-tag-caption">结构</span>
            {structureLabels.map((label) => (
              <span key={label} className="inspector-structure-tag">{label}</span>
            ))}
          </div>
        )}

        {/* Player area */}
        <PlayerArea
          song={song}
          playing={playing}
          setPlaying={setPlaying}
          audioRef={audioRef}
          onAutoFetchLyrics={handleFetchLyrics}
          fetchingLyrics={fetchingLyrics}
          showToast={showToast}
          onReady={(controls) => {
            window.dispatchEvent(
              new CustomEvent("bgmtag:audio:register-controls", { detail: controls })
            );
          }}
          volume={volume}
          muted={muted}
        />

        {/* 入心歌词：用户亲手留存的句子，比完整歌词与使用统计更先被看见 */}
        {song.importantLyrics && (
          <section className="inspector-quote-card" aria-label="入心歌词">
            <span aria-hidden="true" className="inspector-quote-ornament">❝</span>
            <div className="inspector-quote-heading">
              <span aria-hidden="true">❝</span>
              <span>入心歌词</span>
            </div>
            <blockquote className="inspector-quote-text">
              {song.importantLyrics}
            </blockquote>
          </section>
        )}

        {/* 歌词 — synced via react-lrc when playing, plain text otherwise */}
        <div className="inspector-lyrics">
          <div className="inspector-section-head">
            <h3 className="inspector-section-title">歌词</h3>
            {song.lyrics && song.source.neteaseSongId && (
              <button
                type="button"
                onClick={() => handleFetchLyrics(song)}
                disabled={fetchingLyrics}
                className="inspector-link-btn"
                title="重新拉取"
              >
                {fetchingLyrics ? "拉取中…" : "重新拉取"}
              </button>
            )}
          </div>

          {song.lyrics ? (
            <LyricsView
              lrc={song.lyrics.text}
              audioRef={audioRef}
              playing={playing}
            />
          ) : (
            <div className="inspector-lyrics-empty">
              <span>暂无歌词</span>
              {song.source.neteaseSongId && (
                <button
                  type="button"
                  onClick={() => handleFetchLyrics(song)}
                  disabled={fetchingLyrics}
                  className="inspector-link-btn"
                >
                  {fetchingLyrics ? "拉取中…" : "拉取歌词"}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 使用统计放在歌词之后：先读引文与歌词，再管理创作记录。 */}
        <section className="inspector-usage" aria-label="使用统计">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="inspector-section-title">使用统计</h3>
              <div className="inspector-usage-summary">
                <span className="inspector-usage-number">{usageCount}</span>
                <span>次被使用</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAddUsage(true)}
              className="inspector-add-usage"
            >
              ＋ 记录新使用
            </button>
          </div>
          {song.usageRecords.length > 0 && (
            <div className="inspector-usage-list">
              {song.usageRecords.slice(0, 5).map((u) => (
                <UsageItem key={u.id} record={u} onClick={() => setEditingUsage(u)} />
              ))}
            </div>
          )}
        </section>

        {/* 同艺人 / 同专辑 Tab 切换 */}
        {(sameArtist.length > 0 || sameAlbum.length > 0) && (
          <div className="inspector-related">
            <div className="flex gap-1.5 mb-2">
              <RelatedTabButton
                active={relatedTab === "artist"}
                onClick={() => setRelatedTab("artist")}
                count={sameArtist.length}
              >
                同艺人 · {song.artist}
              </RelatedTabButton>
              <RelatedTabButton
                active={relatedTab === "album"}
                onClick={() => setRelatedTab("album")}
                count={sameAlbum.length}
              >
                同专辑{song.album ? ` · 《${song.album}》` : ""}
              </RelatedTabButton>
            </div>
            {relatedTab === "artist" && sameArtist.length > 0 && (
              <RelatedList songs={sameArtist} onJump={(id) => selectSong(id)} />
            )}
            {relatedTab === "album" && sameAlbum.length > 0 && (
              <RelatedList songs={sameAlbum} onJump={(id) => selectSong(id)} />
            )}
          </div>
        )}

        {/* 自定义标签已在曲目档案中随场景展示，这里只保留备注。 */}
        {song.notes && (
          <div className="inspector-notes">
            <h3 className="inspector-section-title">备注</h3>
            <p>{song.notes}</p>
          </div>
        )}

        {/* 操作按钮（已移除「编辑歌曲」，改到头部） */}
        <div className="inspector-actions">
          {song.localFile?.absolutePath ? (
            <>
              <button
                className="inspector-action"
                onClick={async () => {
                  try {
                    const { Command } = await import("@tauri-apps/plugin-shell");
                    await Command.create("open", ["-R", song.localFile!.absolutePath]).execute();
                  } catch (e: any) {
                    showToast(`打开访达失败: ${truncate(String(e?.message ?? e), 60)}`, "error");
                  }
                }}
              >
                在访达中显示文件
              </button>
              <button
                onClick={handleUnbindLocalFile}
                className="inspector-text-link"
              >
                解绑本地文件
              </button>
            </>
          ) : (
            <>
              <button
                onClick={handleBindLocalFile}
                className="inspector-action"
              >
                绑定本地文件（点击选 / 拖入）
              </button>
              {song.source.neteaseSongId && (
                <button
                  onClick={handleDownloadAudio}
                  disabled={downloading}
                  className="inspector-action inspector-action--ink disabled:opacity-40"
                >
                  {downloading ? "下载中…" : "下载到本地（自动绑定）"}
                </button>
              )}
            </>
          )}

          {song.source.shareUrl && (
            <button
              className="inspector-action"
              onClick={async () => {
                const { open: openUrl } = await import("@tauri-apps/plugin-shell");
                if (song.source.neteaseSongId) {
                  try {
                    await openUrl(`orpheus://song?id=${song.source.neteaseSongId}`);
                    return;
                  } catch {
                    // fall through to web
                  }
                }
                try {
                  await openUrl(song.source.shareUrl!);
                } catch (e: any) {
                  showToast(`打开失败: ${truncate(String(e?.message ?? e), 60)}`, "error");
                }
              }}
            >
              在网易云中打开
            </button>
          )}

          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="inspector-action inspector-action--danger"
          >
            删除歌曲
          </button>

          {song.source.shareUrl && (
            <button
              onClick={handleCopySongUrl}
              className="inspector-text-link"
            >
              复制歌曲链接
            </button>
          )}
        </div>
      </div>

      {editingUsage && (
        <EditUsageDialog
          record={editingUsage}
          onClose={() => setEditingUsage(null)}
          onSave={(updated) => {
            updateSong(song.id, {
              usageRecords: song.usageRecords.map((u) => u.id === updated.id ? updated : u),
            });
            setEditingUsage(null);
          }}
          onDelete={() => {
            updateSong(song.id, {
              usageRecords: song.usageRecords.filter((u) => u.id !== editingUsage.id),
            });
            setEditingUsage(null);
          }}
        />
      )}

      {showAddUsage && (
        <AddUsageDialog
          onClose={() => setShowAddUsage(false)}
          onSubmit={(rec) => {
            updateSong(song.id, {
              usageRecords: [...song.usageRecords, rec],
              meta: {
                ...song.meta,
                lastUsedAt: new Date().toISOString(),
              },
            });
            setShowAddUsage(false);
          }}
        />
      )}

      {showDownloadDialog && (
        <DownloadQualityDialog
          onClose={() => setShowDownloadDialog(false)}
          onPick={(q) => {
            setShowDownloadDialog(false);
            performDownload(q);
          }}
          isVip={!!song?.isVip}
          busy={downloading}
        />
      )}

      {copyUrlModal && (
        <CopyUrlModal
          url={copyUrlModal}
          onClose={() => setCopyUrlModal(null)}
          showToast={showToast}
        />
      )}

      {showDeleteConfirm && (
        <ConfirmDialog
          title="删除歌曲？"
          message={`确定要删除「${song.name}」吗？此操作无法撤销。`}
          confirmText="删除"
          danger
          onConfirm={() => {
            deleteSong(song.id);
            setShowDeleteConfirm(false);
          }}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}

      {showEditModal && (
        <EditSongModal song={song} onClose={() => setShowEditModal(false)} />
      )}
    </aside>
  );
}

// =============================================================
// Lyrics — synced via react-lrc when audio is playing
// =============================================================

function LyricsView({
  lrc,
  audioRef,
  playing,
}: {
  lrc: string;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  playing: boolean;
}) {
  const [currentMs, setCurrentMs] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    function tick() {
      const audio = audioRef.current;
      if (audio) {
        setCurrentMs(Math.floor(audio.currentTime * 1000));
      }
      rafRef.current = requestAnimationFrame(tick);
    }
    if (playing) {
      rafRef.current = requestAnimationFrame(tick);
    } else if (audioRef.current) {
      // One-time sync when paused so the active line is still correct
      setCurrentMs(Math.floor(audioRef.current.currentTime * 1000));
    }
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, audioRef]);

  const hasTimestamps = /\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(lrc);

  if (!hasTimestamps) {
    // Fallback: plain text display
    return (
      <pre className="inspector-plain-lyrics">
        {lrc}
      </pre>
    );
  }

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const userScrolledRef = useRef(false);
  const lastActiveIdxRef = useRef<number>(-1);
  const userScrollTimeoutRef = useRef<number | null>(null);

  // Parse LRC into [{timeMs}] once per lrc change
  const parsedLinesRef = useRef<{ timeMs: number }[]>([]);
  useEffect(() => {
    const out: { timeMs: number }[] = [];
    for (const line of lrc.split(/\r?\n/)) {
      const m = line.match(/\[(\d+):(\d+(?:\.\d+)?)\]/);
      if (m) {
        out.push({ timeMs: parseInt(m[1], 10) * 60_000 + parseFloat(m[2]) * 1000 });
      } else {
        out.push({ timeMs: -1 });
      }
    }
    parsedLinesRef.current = out;
    lastActiveIdxRef.current = -1;
  }, [lrc]);

  // Mark user scroll intent — pause auto-scroll briefly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = () => {
      userScrolledRef.current = true;
      if (userScrollTimeoutRef.current) clearTimeout(userScrollTimeoutRef.current);
      userScrollTimeoutRef.current = window.setTimeout(() => {
        userScrolledRef.current = false;
      }, 2500);
    };
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchmove", onWheel, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onWheel);
      if (userScrollTimeoutRef.current) clearTimeout(userScrollTimeoutRef.current);
    };
  }, []);

  // Auto-scroll ONLY when active line index changes (no per-frame scrollTo)
  useEffect(() => {
    if (userScrolledRef.current) return;
    const lines = parsedLinesRef.current;
    if (lines.length === 0) return;
    let activeIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].timeMs;
      if (t < 0) continue;
      if (t <= currentMs) activeIdx = i;
      else break;
    }
    if (activeIdx < 0) return;
    if (activeIdx === lastActiveIdxRef.current) return;
    lastActiveIdxRef.current = activeIdx;
    const el = containerRef.current;
    if (!el) return;
    const lineEl = lineRefs.current.get(activeIdx);
    if (!lineEl) return;
    const targetTop = lineEl.offsetTop - el.offsetHeight / 2 + lineEl.offsetHeight / 2;
    el.scrollTo({ top: targetTop, behavior: "smooth" });
  }, [currentMs]);

  return (
    <div
      ref={containerRef}
      className="lrc-container efc-container inspector-lrc p-3 lrc-hide-scrollbar"
      style={{
        maxHeight: 232,
        overflowY: "auto",
        overflowX: "hidden",
        textAlign: "center",
        scrollbarWidth: "none",
        msOverflowStyle: "none",
      }}
    >
      <Lrc
        lrc={lrc}
        currentMillisecond={currentMs}
        recoverAutoScrollInterval={1500}
        verticalSpace
        lineRenderer={({ index, active, line }) => (
          <div
            key={index}
            ref={(el) => { if (el) lineRefs.current.set(index, el); }}
            className="lrc-line"
            style={{
              padding: "6px 12px",
              borderRadius: 4,
              transition: "all 0.25s ease",
              fontSize: active ? "14px" : "12px",
              fontWeight: active ? 600 : 400,
              color: "var(--sidebar-ink)",
              opacity: active ? 1 : 0.68,
              transform: active ? "scale(1.02)" : "scale(1)",
              minHeight: 22,
              textAlign: "center",
              width: "100%",
            }}
          >
            {line.content.trim() || "·"}
          </div>
        )}
      />
    </div>
  );
}

// =============================================================
// Sub-components
// =============================================================

function UsageItem({
  record, onClick,
}: {
  record: UsageRecord;
  onClick: () => void;
}) {
  const usedDate = new Date(record.usedAt);
  const dateStr = `${usedDate.getFullYear()}-${String(usedDate.getMonth()+1).padStart(2,"0")}-${String(usedDate.getDate()).padStart(2,"0")}`;
  return (
    <button
      onClick={onClick}
      type="button"
      className="inspector-usage-item"
      title="点击查看 / 编辑"
    >
      <span className="inspector-usage-chevron" aria-hidden="true">▸</span>
      <span className="flex-1 truncate">{record.videoName}</span>
      {record.platform && (
        <span className="inspector-usage-platform">
          {USAGE_PLATFORMS.find((p) => p.value === record.platform)?.label ?? record.platform}
        </span>
      )}
      <span className="inspector-usage-date tabular-nums">{dateStr}</span>
    </button>
  );
}

function EditUsageDialog({
  record, onClose, onSave, onDelete,
}: {
  record: UsageRecord;
  onClose: () => void;
  onSave: (updated: UsageRecord) => void;
  onDelete: () => void;
}) {
  const [videoName, setVideoName] = useState(record.videoName);
  const [note, setNote] = useState(record.note ?? "");
  const [platform, setPlatform] = useState<UsagePlatform | "">(record.platform ?? "");
  const [usedAt, setUsedAt] = useState(() => {
    const d = new Date(record.usedAt);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center"
         style={{ background: "rgba(0,0,0,0.4)" }}
         onClick={onClose}>
      <div className="w-[480px] rounded-xl p-5 shadow-xl"
           style={{ background: "rgb(245,245,247)" }}
           onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-[15px] font-semibold">编辑使用记录</h3>
          <button onClick={onClose}
                  className="w-7 h-7 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
                  style={{ background: "rgba(120,120,128,0.12)" }}>×</button>
        </div>
        <label className="block text-[12px] opacity-70 mb-1">视频名</label>
        <input
          autoFocus
          value={videoName}
          onChange={(e) => setVideoName(e.target.value)}
          className="w-full h-9 px-3 rounded-md outline-none text-[13px] mb-3"
          style={{ background: "white", color: "#1C1C1E" }}
        />
        <label className="block text-[12px] opacity-70 mb-1">使用时间</label>
        <input
          type="date"
          value={usedAt}
          onChange={(e) => setUsedAt(e.target.value)}
          className="w-full h-9 px-3 rounded-md outline-none text-[13px] mb-3"
          style={{ background: "white", color: "#1C1C1E" }}
        />
        <label className="block text-[12px] opacity-70 mb-1">发布平台</label>
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value as UsagePlatform | "")}
          className="w-full h-9 px-3 rounded-md outline-none text-[13px] mb-3"
          style={{ background: "white", color: "#1C1C1E" }}
        >
          <option value="">未指定</option>
          {USAGE_PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
        <label className="block text-[12px] opacity-70 mb-1">备注（可选）</label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          className="w-full px-3 py-2 rounded-md outline-none text-[13px] mb-4 resize-none"
          style={{ background: "white", color: "#1C1C1E" }}
        />
        <div className="flex items-center justify-between gap-2">
          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <span className="text-[12px]">确定删除？</span>
              <button
                onClick={onDelete}
                className="h-8 px-3 text-[12px] rounded-md text-white"
                style={{ background: "#FF3B30" }}
              >
                删除
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="h-8 px-3 text-[12px] rounded-md"
                style={{ background: "rgba(120,120,128,0.12)" }}
              >
                取消
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              className="h-8 px-3 text-[12px] rounded-md text-white"
              style={{ background: "#FF3B30" }}
            >
              删除
            </button>
          )}
          <div className="flex gap-2">
            <button onClick={onClose}
                    className="h-8 px-4 text-[13px] rounded-md"
                    style={{ background: "rgba(120,120,128,0.12)" }}>取消</button>
            <button
              onClick={() => onSave({
                ...record,
                videoName: videoName.trim() || record.videoName,
                platform: platform || undefined,
                note: note.trim() || undefined,
                usedAt: new Date(usedAt).toISOString(),
              })}
              disabled={!videoName.trim()}
              className="h-8 px-4 text-[13px] rounded-md text-white disabled:opacity-40"
              style={{ background: "#FF3B30" }}
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function RelatedList({ songs, onJump }: { songs: Song[]; onJump: (id: string) => void }) {
  return (
    <div className="inspector-related-list">
      {songs.map((s) => (
        <button
          key={s.id}
          onClick={() => onJump(s.id)}
          className="inspector-related-item"
        >
          {s.source.coverUrl ? (
            <img
              src={s.source.coverUrl}
              alt=""
              className="w-7 h-7 rounded object-cover flex-shrink-0"
              loading="lazy"
              onError={(e) => { (e.currentTarget.style.display = "none"); }}
            />
          ) : (
            <span
              className="w-7 h-7 rounded text-[10px] text-white flex items-center justify-center flex-shrink-0"
              style={{ background: "linear-gradient(135deg, #FF3B30, #FF9500)" }}
            >
              ♪
            </span>
          )}
          <span className="text-[12px] truncate flex-1">{s.name}</span>
          <span className="inspector-related-duration">{formatDuration(s.durationSec)}</span>
        </button>
      ))}
    </div>
  );
}

function RelatedTabButton({
  active, onClick, count, children,
}: {
  active: boolean;
  onClick: () => void;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={count === 0}
      type="button"
      className="inspector-related-tab flex-1 h-8 px-3 rounded-lg text-[11px] font-medium transition-all disabled:opacity-30"
      style={{
        background: active ? "var(--sidebar-active-bg)" : "var(--sidebar-card)",
        color: active ? "var(--sidebar-active-ink)" : "var(--sidebar-ink-soft)",
        border: active ? "1px solid var(--sidebar-active-bg)" : "1px solid var(--sidebar-chip-border)",
      }}
    >
      {children}
    </button>
  );
}

function PlayerArea({
  song, playing, setPlaying, audioRef, onAutoFetchLyrics, fetchingLyrics, showToast,
  onReady,
  volume,
  muted,
}: {
  song: Song;
  playing: boolean;
  setPlaying: (b: boolean) => void;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  onAutoFetchLyrics: (song: Song) => void;
  fetchingLyrics: boolean;
  showToast: (text: string, kind?: "info" | "success" | "error") => void;
  onReady?: (controls: PlayerControls) => void;
  // v17: playback preferences bound from store
  volume: number;
  muted: boolean;
}) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const previousSongIdRef = useRef<string | undefined>(undefined);
  const shouldAutoPlayRef = useRef(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const audioUrlRef = useRef<string | null>(null);
  audioUrlRef.current = audioUrl;
  const loadingAudioRef = useRef(false);
  loadingAudioRef.current = loadingAudio;
  const audioErrorRef = useRef<string | null>(null);
  audioErrorRef.current = audioError;
  const lastErrorRef = useRef<{ message: string; at: number } | null>(null);

  const reportPlaybackError = useCallback(
    (e: any, audio?: HTMLAudioElement | null) => {
      const target = audio ?? audioRef.current;
      const detail = target?.error
        ? mediaErrorMessage(target.error.code)
        : String(e?.message ?? "").slice(0, 120);
      const message = detail || "音频加载失败，请稍后重试";
      setPlaying(false);
      setAudioError(message);
      // `error` events and rejected play() promises often describe the same
      // failure; rate-limit the toast so the user sees it only once (D-008).
      const now = Date.now();
      const last = lastErrorRef.current;
      if (!last || last.message !== message || now - last.at > 1200) {
        lastErrorRef.current = { message, at: now };
        showToast(`播放失败：${message}`, "error");
      }
    },
    [audioRef, setPlaying, showToast],
  );

  // Fetch online stream URL for the current song. Always use online (not
  // localFile) so playback survives file moves / renames.
  useEffect(() => {
    const songId = song.source.neteaseSongId;
    const songChanged = previousSongIdRef.current !== songId;
    // Auto-play only when switching songs while music is already on. This is
    // read through a ref so play/pause no longer re-fetches the stream URL.
    if (songChanged) {
      shouldAutoPlayRef.current = playingRef.current;
      if (songId) setPlaying(false);
    }
    previousSongIdRef.current = songId;

    let cancelled = false;
    setAudioError(null);
    lastErrorRef.current = null;
    if (!songId) {
      setAudioUrl(null);
      setLoadingAudio(false);
      return;
    }
    setAudioUrl(null);
    setLoadingAudio(true);
    (async () => {
      try {
        const { getDownloadUrl } = await import("../../lib/netease");
        const url = await getDownloadUrl(songId, "standard");
        if (!cancelled) setAudioUrl(url);
      } catch (e: any) {
        if (!cancelled) {
          const message = `无法获取音频地址：${String(e?.message ?? e).slice(0, 120)}`;
          shouldAutoPlayRef.current = false;
          setAudioUrl(null);
          setAudioError(message);
          showToast(message, "error");
        }
      } finally {
        if (!cancelled) setLoadingAudio(false);
      }
    })();
    return () => { cancelled = true; };
  }, [song.source.neteaseSongId, reloadTick, setPlaying, showToast]);

  // v17: imperative volume/muted sync from store props.
  // React's AudioHTMLAttributes don't include volume/muted, so we set the
  // DOM properties directly. The native <audio controls> slider stays
  // visually independent — only programmatic changes flow through.
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  // When the audio URL finishes loading, kick off playback if user was
  // already playing (i.e., they switched to a new song while music was on).
  useEffect(() => {
    if (!audioUrl || !shouldAutoPlayRef.current || !audioRef.current) return;
    const audio = audioRef.current;
    shouldAutoPlayRef.current = false;
    audio.play()
      .then(() => {
        setAudioError(null);
        setPlaying(true);
      })
      .catch((e) => reportPlaybackError(e, audio));
  }, [audioUrl, reportPlaybackError, setPlaying]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!song.source.neteaseSongId) {
      showToast("没有可播放来源（需要网易云歌曲 ID）", "error");
      return;
    }
    if (!audioUrlRef.current) {
      if (loadingAudioRef.current) {
        // The URL is still being prepared; auto-play once it arrives.
        shouldAutoPlayRef.current = true;
        showToast("正在准备音频，马上播放…", "info");
      } else if (audioErrorRef.current) {
        showToast(audioErrorRef.current, "error");
      }
      return;
    }
    // Auto-fetch lyrics on first play (silent — no toast on success).
    if (!playingRef.current && !song.lyrics && !fetchingLyrics) {
      onAutoFetchLyrics(song);
    }
    if (playingRef.current) {
      audio.pause();
      setPlaying(false);
      return;
    }
    try {
      await audio.play();
      setAudioError(null);
      setPlaying(true);
    } catch (e: any) {
      reportPlaybackError(e, audio);
    }
  };

  const retryAudio = () => {
    shouldAutoPlayRef.current = true;
    setReloadTick((v) => v + 1);
  };

  // Expose controls to RightPanel via callback so global shortcuts work.
  useEffect(() => {
    if (!onReady) return;
    const controls: PlayerControls = {
      playing,
      play: () => { void togglePlay(); },
      pause: () => {
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
          setPlaying(false);
        }
      },
      seek: (delta: number) => {
        if (!audioRef.current) return;
        const a = audioRef.current;
        const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : Infinity;
        a.currentTime = Math.max(0, Math.min(dur, a.currentTime + delta));
      },
    };
    onReady(controls);
    // Re-register whenever playing toggles so the closure has fresh value.
  }, [playing, onReady, audioRef]);

  if (!song.source.neteaseSongId) {
    return (
      <div className="inspector-player-empty">
        <span>没有可播放来源（需要网易云歌曲 ID）</span>
      </div>
    );
  }

  return (
    <div className="inspector-player">
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        onPlay={() => {
          setAudioError(null);
          setPlaying(true);
          // Auto-fetch lyrics on first play, regardless of how play was triggered
          // (handles both our togglePlay and the native controls button)
          if (!song.lyrics && song.source.neteaseSongId && !fetchingLyrics) {
            onAutoFetchLyrics(song);
          }
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          reportPlaybackError(null, audioRef.current);
        }}
        onWaiting={() => { /* buffering — keep current state */ }}
        onCanPlay={() => { /* ready — no-op */ }}
        controls
        className="w-full h-9"
        style={{ filter: "opacity(0.92)" }}
      />
      {!audioUrl && loadingAudio && (
        <div className="inspector-player-status">准备音频流…</div>
      )}
      {audioError && (
        <div
          className="inspector-player-error"
        >
          <span className="min-w-0 break-words">{audioError}</span>
          <button
            type="button"
            onClick={retryAudio}
            disabled={loadingAudio}
            className="inspector-retry-btn"
          >
            {loadingAudio ? "重试中…" : "重试"}
          </button>
        </div>
      )}
    </div>
  );
}

function AddUsageDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (rec: UsageRecord) => void;
}) {
  const [videoName, setVideoName] = useState("");
  const [note, setNote] = useState("");
  const [platform, setPlatform] = useState<UsagePlatform | "">("");
  const [usedAt, setUsedAt] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={onClose}
    >
      <div
        className="w-96 rounded-xl p-5 shadow-xl"
        style={{
          background: "rgb(245,245,247)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-[15px] font-semibold mb-4">记录新使用</h3>
        <label className="block text-[12px] opacity-70 mb-1">视频名</label>
        <input
          autoFocus
          value={videoName}
          onChange={(e) => setVideoName(e.target.value)}
          placeholder="例：Vlog 09-01 旅行篇"
          className="w-full h-9 px-3 rounded-md outline-none text-[13px] mb-3"
          style={{ background: "white", color: "#1C1C1E" }}
        />
        <label className="block text-[12px] opacity-70 mb-1">使用时间</label>
        <input
          type="date"
          value={usedAt}
          onChange={(e) => setUsedAt(e.target.value)}
          className="w-full h-9 px-3 rounded-md outline-none text-[13px] mb-3"
          style={{ background: "white", color: "#1C1C1E" }}
        />
        <label className="block text-[12px] opacity-70 mb-1">发布平台</label>
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value as UsagePlatform | "")}
          className="w-full h-9 px-3 rounded-md outline-none text-[13px] mb-3"
          style={{ background: "white", color: "#1C1C1E" }}
        >
          <option value="" disabled>请选择平台</option>
          {USAGE_PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
        <label className="block text-[12px] opacity-70 mb-1">备注（可选）</label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="用作 0:30 - 1:30 的卡点"
          rows={3}
          className="w-full px-3 py-2 rounded-md outline-none text-[13px] mb-4 resize-none"
          style={{ background: "white", color: "#1C1C1E" }}
        />
        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="h-8 px-4 text-[13px] rounded-md"
            style={{ background: "rgba(120,120,128,0.12)" }}
          >
            取消
          </button>
          <button
            disabled={!videoName.trim() || !platform}
            onClick={() =>
              onSubmit({
                id: crypto.randomUUID(),
                videoName: videoName.trim(),
                usedAt: usedAt ? new Date(usedAt).toISOString() : new Date().toISOString(),
                platform: platform as UsagePlatform,
                note: note.trim() || undefined,
              })
            }
            className="h-8 px-4 text-[13px] rounded-md text-white disabled:opacity-40"
            style={{ background: "#FF3B30" }}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================
// Download quality dialog
// =============================================================

function DownloadQualityDialog({
  onClose, onPick, isVip, busy,
}: {
  onClose: () => void;
  onPick: (quality: string) => void;
  isVip: boolean;
  busy: boolean;
}) {
  const options = [
    { value: "standard", label: "标准", desc: "MP3 128k", vipOnly: false },
    { value: "exhigh", label: "极高", desc: "MP3 320k", vipOnly: false },
    { value: "lossless", label: "无损", desc: "FLAC", vipOnly: true },
    { value: "hires", label: "Hi-Res", desc: "24bit/96kHz", vipOnly: true },
    { value: "sky", label: "沉浸环绕", desc: "Spatial", vipOnly: true },
    { value: "jymaster", label: "超清母带", desc: "Master", vipOnly: true },
  ];
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={busy ? undefined : onClose}
    >
      <div
        className="w-[460px] rounded-xl p-5 shadow-xl"
        style={{ background: "rgb(245,245,247)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[15px] font-semibold">选择下载音质</h3>
          <button
            onClick={onClose}
            disabled={busy}
            className="w-7 h-7 rounded-full flex items-center justify-center opacity-60 hover:opacity-100 disabled:opacity-30"
            style={{ background: "rgba(120,120,128,0.12)" }}
          >
            ×
          </button>
        </div>
        <p className="text-[12px] opacity-70 mb-3">
          高音质需要 VIP 会员或 Cookie。下载会自动写入封面与元数据。
        </p>
        <div className="flex flex-col gap-1.5">
          {options.map((o) => {
            const needsVip = o.vipOnly && isVip;
            const blocked = o.vipOnly && !isVip && false; // 不强制阻止，让用户尝试
            return (
              <button
                key={o.value}
                onClick={() => onPick(o.value)}
                disabled={busy}
                className="flex items-center justify-between p-3 rounded-lg text-left transition-all hover:scale-[1.01] disabled:opacity-40"
                style={{
                  background: needsVip ? "rgba(255,59,48,0.08)" : "white",
                  border: needsVip ? "1px solid rgba(255,59,48,0.2)" : "1px solid rgba(120,120,128,0.16)",
                }}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium">{o.label}</span>
                    {o.vipOnly && (
                      <span className="text-[9px] px-1 py-0.5 rounded font-semibold" style={{ background: "#FF3B30", color: "white" }}>VIP</span>
                    )}
                  </div>
                  <span className="text-[11px] opacity-60">{o.desc}</span>
                </div>
                {busy && <span className="text-[11px] opacity-60">下载中…</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// =============================================================
// Copy URL modal — fallback when clipboard API is blocked
// =============================================================

function CopyUrlModal({
  url, onClose, showToast,
}: {
  url: string;
  onClose: () => void;
  showToast: (text: string, kind?: "info" | "success" | "error") => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    // Auto-select on mount so user just hits ⌘C
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 50);
  }, []);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={onClose}
    >
      <div
        className="w-[520px] rounded-xl p-5 shadow-xl"
        style={{ background: "rgb(245,245,247)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[15px] font-semibold">复制网易云链接</h3>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
            style={{ background: "rgba(120,120,128,0.12)" }}
          >
            ×
          </button>
        </div>
        <p className="text-[12px] opacity-70 mb-3">
          链接已预选中，按 <KbdHint>⌘ C</KbdHint> 复制，然后关闭此窗口。
        </p>
        <input
          ref={inputRef}
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.currentTarget.select()}
          className="w-full h-9 px-3 rounded-md outline-none text-[12px] font-mono"
          style={{ background: "white", color: "#1C1C1E", border: "1px solid rgba(120,120,128,0.16)" }}
        />
        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                showToast("已复制", "success");
                onClose();
              } catch {
                showToast("请手动复制", "info");
              }
            }}
            className="h-8 px-4 text-[13px] rounded-md text-white"
            style={{ background: "#007AFF" }}
          >
            复制
          </button>
          <button
            onClick={onClose}
            className="h-8 px-4 text-[13px] rounded-md"
            style={{ background: "rgba(120,120,128,0.12)" }}
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

function KbdHint({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      className="inline-block px-1.5 py-0.5 mx-0.5 rounded text-[10px] font-mono"
      style={{ background: "rgba(120,120,128,0.18)" }}
    >
      {children}
    </kbd>
  );
}

// =============================================================
// Utility
// =============================================================

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function countLrcLines(text: string): number {
  return text.split(/\r?\n/).filter((l) => /\[\d{1,2}:\d{1,2}/.test(l)).length;
}
