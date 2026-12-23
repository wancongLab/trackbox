import { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { searchSongs, getSongDetail, getLyric, neteaseSongToParsed } from "../../lib/netease";
import type { NeteaseSong, ParsedSong } from "../../lib/netease";
import { formatDuration } from "../../types";

interface Props {
  onClose: () => void;
  /** ID3 元数据（从音频文件读出来的） */
  meta: {
    title: string;
    artist: string;
    album: string;
    durationSec: number;
    fileName: string;
  };
  /** 本地音频绝对路径（绑定到 song.localFile） */
  audioPath: string;
  /** 用户从候选列表里选了一首 API 歌曲 */
  onPick: (parsed: ParsedSong & { lyrics?: { text: string; source: string; fetchedAt: string } | null }) => void;
  /** 用户跳过 API 搜索，直接手动录入（用 ID3 已有信息） */
  onManual: () => void;
}

/**
 * v0.1.0 新增：拖入音频文件后的「API 匹配候选」弹窗
 * 设计目标：本地 ID3 信息往往不完整（艺人为空、专辑缺失、时长偏差），导致保存的歌曲
 *          无法播放（没 URL）/ 拉不到歌词。用 ID3 信息去 API 搜，让用户挑一首最像的，
 *          再用 API 返回的 neteaseSongId/shareUrl/coverUrl 完整数据落库。
 */
export function FileMatchModal({ onClose, meta, audioPath, onPick, onManual }: Props) {
  const [candidates, setCandidates] = useState<NeteaseSong[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pickingId, setPickingId] = useState<string | null>(null);

  // 搜索关键词：有艺人是「title artist」，没艺人就只用 title
  const keywords = useMemo(() => {
    const t = (meta.title || meta.fileName || "").trim();
    const a = (meta.artist || "").trim();
    if (t && a) return `${t} ${a}`;
    return t;
  }, [meta.title, meta.artist, meta.fileName]);

  // 启动时调 API
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        if (!keywords) {
          // 没标题也没文件名，跳过搜索
          setCandidates([]);
        } else {
          const result = await searchSongs(keywords, 20);
          if (!cancelled) setCandidates(result);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [keywords]);

  // Esc 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handlePick = async (song: NeteaseSong) => {
    setPickingId(String(song.id));
    try {
      // 1) 拉详情（拿 coverUrl / 高清封面 / 时长校正）
      let detail = song;
      try {
        detail = await getSongDetail(song.id);
      } catch (e) {
        console.warn("getSongDetail 失败，用搜索结果的基础信息:", e);
      }

      // 2) 拉歌词（best-effort，失败不阻塞保存）
      let lyrics: { text: string; source: string; fetchedAt: string } | null = null;
      try {
        const lrc = await getLyric(song.id);
        const text = lrc?.cleanLrc || lrc?.lrc || "";
        if (text.trim()) {
          lyrics = { text, source: "netease", fetchedAt: new Date().toISOString() };
        }
      } catch (e) {
        console.warn("getLyric 失败，跳过歌词:", e);
      }

      const parsed = neteaseSongToParsed(detail);
      onPick({ ...parsed, lyrics });
    } catch (e: any) {
      setError("拉取详情失败：" + (e?.message ?? String(e)));
      setPickingId(null);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.45)", zIndex: 2147483647 }}
      onClick={onClose}
    >
      <div
        className="w-[640px] max-h-[85vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        style={{
          background: "var(--bg-primary, #F5F5F7)",
          backgroundColor: "var(--bg-primary, #F5F5F7)",
          opacity: 1,
          border: "1px solid rgba(120,120,128,0.25)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b" style={{ borderColor: "rgba(120,120,128,0.16)" }}>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[16px] font-semibold">匹配歌曲</h2>
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-full opacity-60 hover:opacity-100"
              style={{ background: "var(--bg-subtle)" }}
            >
              ×
            </button>
          </div>
          {/* 文件信息 + 搜索关键词 */}
          <div className="text-[12px] leading-relaxed" style={{ color: "rgba(120,120,128,0.85)" }}>
            <div>📁 <span className="font-mono text-[11px]">{audioPath.split("/").pop()}</span></div>
            <div className="mt-1.5">
              🎵 从文件读到的信息：<strong style={{ color: "var(--fg-primary)" }}>{meta.title || meta.fileName}</strong>
              {meta.artist && <span> · {meta.artist}</span>}
              {meta.durationSec > 0 && <span> · {formatDuration(meta.durationSec)}</span>}
              {meta.album && <span> · 《{meta.album}》</span>}
            </div>
            {keywords && (
              <div className="mt-1">
                🔍 搜索关键词：<span className="font-mono text-[11px]">{keywords}</span>
              </div>
            )}
          </div>
        </div>

        {/* Body — candidates */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <div
                className="w-8 h-8 rounded-full border-2 animate-spin"
                style={{
                  borderColor: "rgba(120,120,128,0.18)",
                  borderTopColor: "#FF3B30",
                }}
              />
              <div className="text-[13px]" style={{ color: "rgba(120,120,128,0.85)" }}>
                正在搜索网易云…
              </div>
            </div>
          )}

          {!loading && error && (
            <div className="text-center py-8">
              <div className="text-[13px]" style={{ color: "#FF3B30" }}>
                搜索失败：{error}
              </div>
              <div className="text-[11px] mt-2" style={{ color: "rgba(120,120,128,0.7)" }}>
                可以点下方「跳过搜索，手动填写」继续
              </div>
            </div>
          )}

          {!loading && !error && candidates && candidates.length === 0 && (
            <div className="text-center py-8">
              <div className="text-[13px]" style={{ color: "rgba(120,120,128,0.85)" }}>
                没找到匹配的歌曲。
              </div>
              <div className="text-[11px] mt-2" style={{ color: "rgba(120,120,128,0.7)" }}>
                可以点下方「跳过搜索，手动填写」继续
              </div>
            </div>
          )}

          {!loading && !error && candidates && candidates.length > 0 && (
            <>
              <div className="text-[12px] mb-3" style={{ color: "rgba(120,120,128,0.85)" }}>
                找到 <strong style={{ color: "var(--fg-primary)" }}>{candidates.length}</strong> 个候选，挑最像的一首：
              </div>
              <div className="flex flex-col gap-2">
                {candidates.map((c) => {
                  const isPicking = pickingId === String(c.id);
                  const artistName = c.artists.map((a) => a.name).filter(Boolean).join(" / ");
                  const durDelta = meta.durationSec > 0 && c.duration > 0
                    ? Math.abs(meta.durationSec - c.duration)
                    : null;
                  return (
                    <button
                      key={c.id}
                      onClick={() => handlePick(c)}
                      disabled={!!pickingId}
                      className="flex items-center gap-3 p-2.5 rounded-lg text-left transition-colors"
                      style={{
                        background: isPicking ? "rgba(255,59,48,0.12)" : "var(--bg-subtle)",
                        border: "1px solid rgba(120,120,128,0.12)",
                        opacity: pickingId && !isPicking ? 0.5 : 1,
                      }}
                    >
                      <div
                        className="w-12 h-12 rounded flex-shrink-0 flex items-center justify-center text-white text-[14px]"
                        style={{
                          background: c.album?.picUrl
                            ? `url(${c.album.picUrl}) center/cover`
                            : "linear-gradient(135deg, #FF3B30, #FF9500)",
                        }}
                      >
                        {!c.album?.picUrl && "♪"}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-medium truncate" style={{ color: "var(--fg-primary)" }}>
                          {c.name}
                          {c.isVip && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ background: "#FF3B30", color: "white" }}>VIP</span>
                          )}
                        </div>
                        <div className="text-[12px] truncate mt-0.5" style={{ color: "rgba(120,120,128,0.85)" }}>
                          {artistName}
                          {c.album?.name && <span> · 《{c.album.name}》</span>}
                        </div>
                        {durDelta !== null && (
                          <div className="text-[10px] mt-0.5" style={{ color: durDelta < 5 ? "#34C759" : "#FF9500" }}>
                            时长偏差：{durDelta < 1 ? "<1s" : `${durDelta}s`}（文件 {formatDuration(meta.durationSec)} / API {formatDuration(c.duration)}）
                          </div>
                        )}
                      </div>
                      <div className="text-[12px] tabular-nums flex-shrink-0" style={{ color: "rgba(120,120,128,0.7)" }}>
                        {formatDuration(c.duration)}
                      </div>
                      {isPicking && (
                        <div
                          className="w-4 h-4 rounded-full border-2 animate-spin flex-shrink-0"
                          style={{
                            borderColor: "rgba(255,59,48,0.2)",
                            borderTopColor: "#FF3B30",
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t flex items-center justify-between" style={{ borderColor: "rgba(120,120,128,0.16)" }}>
          <div className="text-[11px]" style={{ color: "rgba(120,120,128,0.7)" }}>
            选错可以按 Esc 取消
          </div>
          <button
            onClick={onManual}
            disabled={!!pickingId}
            className="h-9 px-4 text-[13px] rounded-md disabled:opacity-40"
            style={{ background: "var(--bg-subtle)", color: "inherit" }}
          >
            跳过搜索，手动填写
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
