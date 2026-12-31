import { useEffect, useRef } from "react";
import { useFilteredSongs, useSongsStore } from "../../store/songs";
import { colorFor, fillFor } from "../../lib/color";
import { formatDuration, makeKey } from "../../types";



export function CenterPanel() {
  const songs = useFilteredSongs();
  const selectedId = useSongsStore((s) => s.selectedId);
  const listCursorId = useSongsStore((s) => s.listCursorId);
  const selectedIds = useSongsStore((s) => s.selectedIds);
  const batchMode = useSongsStore((s) => s.batchMode);
  const enterBatchMode = useSongsStore((s) => s.enterBatchMode);
  const exitBatchMode = useSongsStore((s) => s.exitBatchMode);
  const selectSong = useSongsStore((s) => s.selectSong);
  const moveListCursor = useSongsStore((s) => s.moveListCursor);
  const moveCursorBy = useSongsStore((s) => s.moveCursorBy);
  const toggleSelectSong = useSongsStore((s) => s.toggleSelectSong);
  const selectRange = useSongsStore((s) => s.selectRange);
  const selectAll = useSongsStore((s) => s.selectAll);
  const clearSelection = useSongsStore((s) => s.clearSelection);
  const lastSelectedIdRef = useRef<string | null>(null);
  const scenes = useSongsStore((s) => s.scenes);
  const structureScenes = useSongsStore((s) => s.structureScenes);
  const listRef = useRef<HTMLDivElement>(null);
  const sortBy = useSongsStore((s) => s.sortBy);
  const setSortBy = useSongsStore((s) => s.setSortBy);
  const compactView = useSongsStore((s) => s.compactView);

  // Keep lastSelectedId in sync
  useEffect(() => {
    if (selectedId) lastSelectedIdRef.current = selectedId;
  }, [selectedId]);

  // ⌘A: select all visible
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (meta && e.key.toLowerCase() === "a") {
        e.preventDefault();
        if (e.shiftKey) {
          // ⌘⇧A: enter batch mode + select all
          enterBatchMode();
          selectAll();
        } else if (selectedIds.length > 0) {
          clearSelection();
        } else {
          selectAll();
        }
      } else if (e.key === "Escape" && selectedIds.length > 0) {
        e.preventDefault();
        clearSelection();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedIds.length, selectAll, clearSelection]);

  // Keyboard navigation: J / K to move selection
  const songsRef = useRef(songs);
  const listCursorRef = useRef<string | null>(listCursorId ?? selectedId);
  useEffect(() => { songsRef.current = songs; }, [songs]);
  useEffect(() => { listCursorRef.current = listCursorId ?? selectedId; }, [listCursorId, selectedId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const cur = listCursorRef.current;
      const list = songsRef.current;
      if (list.length === 0) return;
      let delta = 0;
      // v17: ↑/↓ now drives volume ±10%, so arrow keys are unbound here.
      if (e.key === "j" || e.key === "ArrowDown") delta = 1;
      else if (e.key === "k" || e.key === "ArrowUp") delta = -1;
      else return;
      e.preventDefault();
      const idx = list.findIndex((s) => s.id === cur);
      let next = idx + delta;
      if (next < 0) next = 0;
      if (next >= list.length) next = list.length - 1;
      // J/K 只移动列表光标，不触发 selectedId 变化（不打断当前播放）
      moveListCursor(list[next].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // v17: Playback shortcuts — Enter / Space / P / ←→ / ↑↓ / M / R.
  // All disabled when typing into INPUT/TEXTAREA or when modifier keys are held.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      // v17.1: native <audio controls> 自己有 Space/←/→ 快捷键；
      // 如果焦点在 audio 元素内，让原生处理（否则 play/pause 会抵消）
      if (tag === "AUDIO") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key;

      // Enter: 切到当前光标行（listCursorId 优先；没有则回退到 selectedId）
      if (key === "Enter") {
        if (tag === "BUTTON") return;
        const cur = listCursorRef.current ?? useSongsStore.getState().selectedId;
        if (!cur) return;
        e.preventDefault();
        if (cur !== useSongsStore.getState().selectedId) {
          selectSong(cur);
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent("bgmtag:audio:toggle-play"));
          }, 0);
        } else {
          window.dispatchEvent(new CustomEvent("bgmtag:audio:toggle-play"));
        }
        return;
      }

      // Space / P: toggle play/pause
      if (key === " " || key === "p" || key === "P") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("bgmtag:audio:toggle-play"));
        return;
      }

      // ArrowLeft / ArrowRight: seek ±5s
      if (key === "ArrowLeft" || key === "ArrowRight") {
        e.preventDefault();
        window.dispatchEvent(
          new CustomEvent("bgmtag:audio:seek", {
            detail: { delta: key === "ArrowLeft" ? -5 : 5 },
          })
        );
        return;
      }

      // Cmd + ArrowUp/Down: 音量 ±10%（不和列表导航冲突）
      if ((key === "ArrowUp" || key === "ArrowDown") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        const step = 0.1;
        const cur = useSongsStore.getState().volume;
        const next = key === "ArrowUp" ? cur + step : cur - step;
        useSongsStore.getState().setVolume(next);
        return;
      }

      // M: toggle mute
      if (key === "m" || key === "M") {
        e.preventDefault();
        useSongsStore.getState().toggleMuted();
        return;
      }

      // R: re-fetch lyrics for the currently selected song
      if (key === "r" || key === "R") {
        if (!useSongsStore.getState().selectedId) return;
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("bgmtag:audio:reload-lyrics"));
        return;
      }

      // v18: 1-9 加预设场景（按 store.scenes 顺序）
      if (key >= "1" && key <= "9") {
        const sel = useSongsStore.getState().selectedId;
        if (!sel) return;
        const idx = parseInt(key, 10) - 1;
        const scList = useSongsStore.getState().scenes;
        if (idx >= scList.length) return;
        e.preventDefault();
        const sceneName = scList[idx].name;
        const st = useSongsStore.getState();
        const song = st.songs.find((s) => s.id === sel);
        if (!song) return;
        if (song.scenes.includes(sceneName)) {
          st.updateSong(sel, { scenes: song.scenes.filter((s) => s !== sceneName) });
          window.dispatchEvent(new CustomEvent("bgmtag:toast", {
            detail: { text: `已移除场景：${sceneName}`, kind: "info" }
          }));
        } else {
          st.updateSong(sel, { scenes: [...song.scenes, sceneName] });
          window.dispatchEvent(new CustomEvent("bgmtag:toast", {
            detail: { text: `+ ${sceneName}`, kind: "success" }
          }));
        }
        return;
      }

      // v18: ; 标记当前播放位置为高潮
      if (key === ";") {
        const sel = useSongsStore.getState().selectedId;
        if (!sel) return;
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("bgmtag:audio:mark-climax"));
        return;
      }

      // v18: V 切换简明/详细视图
      if (key === "v" || key === "V") {
        e.preventDefault();
        useSongsStore.getState().toggleCompactView();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectSong]);

  if (songs.length === 0) {
    return (
      <main data-zone="center-panel" className="flex-1 flex items-center justify-center">
        <div className="text-center max-w-sm">
          <div className="empty-icon-bg gentle-pulse w-24 h-24 rounded-full mx-auto mb-5 flex items-center justify-center">
            <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
              <path
                d="M24 6L24 30M24 30C24 26 21 23 17 23C13 23 10 26 10 30C10 34 13 37 17 37C21 37 24 34 24 30ZM24 30C24 26 27 23 31 23C35 23 38 26 38 30C38 34 35 37 31 37C27 37 24 34 24 30Z"
                stroke="#FF3B30"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </div>
          <h2 className="text-[18px] font-semibold mb-2 opacity-90">还没有歌曲</h2>
          <p className="text-[13px] text-muted leading-relaxed mb-5">
            按 <kbd className="px-1.5 py-0.5 rounded text-[11px] font-mono" style={{ background: "rgba(120,120,128,0.16)" }}>⌘N</kbd> 快速记一首，
            <br />
            或点顶部「导入」从网易云导入歌单
          </p>
        </div>
      </main>
    );
  }

  return (
    <main data-zone="center-panel" ref={listRef} className="flex-1 overflow-y-auto p-4">
      <div className="text-[12px] text-muted mb-3 flex items-center justify-between gap-2">
        <span>
          {songs.length} 首歌曲

        </span>
        <div className="ml-auto flex items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-8 px-2.5 rounded-lg text-[12px] outline-none cursor-pointer"
            style={{ background: "var(--bg-subtle)", color: "var(--fg-secondary)" }}
            title="排序方式"
          >
            <option value="default">默认排序</option>
            <option value="name">按名称</option>
            <option value="artist">按艺人</option>
            <option value="duration">按时长</option>
            <option value="usage">按使用频次</option>
            <option value="climax">按高潮时间</option>
          </select>
          {batchMode ? (
            <button
              onClick={exitBatchMode}
              className="btn-primary h-8 px-3 rounded-lg text-[12px] font-medium"
            >
              完成批量
            </button>
          ) : (
            <button
              onClick={() => {
                enterBatchMode();
                // 也预选当前歌曲，避免用户进批量后不知选中什么
                if (selectedId) {
                  toggleSelectSong(selectedId, true);
                }
              }}
              className="btn-primary h-8 px-3 rounded-lg text-[12px] font-medium"
            >
              批量管理
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {songs.map((song, idx) => {
          const isActiveRow = song.id === listCursorId || song.id === selectedId;
          const isBatchSelected = selectedIds.includes(song.id);
          const noteExcerpt = song.notes?.replace(/\s+/g, " ").trim() ?? "";
          const vipBadge = song.isVip ? (
            <span
              className="text-[10px] font-semibold px-1 py-0.5 rounded whitespace-nowrap"
              style={{ background: "var(--accent-fill)", color: "white" }}
              title="VIP / 需要会员或 Cookie"
            >
              VIP
            </span>
          ) : null;
          return (
            <div
              key={song.id}
              onClick={(e) => {
                // (existing handler below)
                if (e.metaKey || e.ctrlKey) {
                  toggleSelectSong(song.id, true);
                  selectSong(song.id);
                  lastSelectedIdRef.current = song.id;
                } else if (e.shiftKey && lastSelectedIdRef.current) {
                  selectRange(lastSelectedIdRef.current, song.id);
                  selectSong(song.id);
                } else {
                  selectSong(song.id);
                  clearSelection();
                }
              }}
              className={`song-row song-row-enter flex items-center gap-3 rounded-lg cursor-pointer ${compactView ? "px-3 py-1.5" : "p-3"}`}
              style={{
                background: isBatchSelected
                  ? "rgba(255,59,48,0.075)"
                  : isActiveRow
                  ? "var(--highlight)"
                  : "transparent",
                boxShadow: isBatchSelected
                  ? "inset 0 0 0 1px rgba(255,59,48,0.3)"
                  : isActiveRow
                  ? "inset 0 0 0 1px var(--border)"
                  : "none",
                animationDelay: `${Math.min(idx, 10) * 0.025}s`,
              }}
            >
              {/* 批量模式复选框 */}
              {batchMode && (
                <div
                  className="flex-shrink-0 flex items-center justify-center"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSelectSong(song.id, true);
                  }}
                  style={{ width: 18, height: 18 }}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(song.id)}
                    onChange={() => {}}
                    className="cursor-pointer"
                    style={{ width: 16, height: 16, accentColor: "#FF3B30" }}
                  />
                </div>
              )}

              {/* 封面 */}
              <div
                className={compactView ? "w-8 h-8 rounded flex-shrink-0 flex items-center justify-center text-white text-[14px]" : "w-12 h-12 rounded-md flex-shrink-0 flex items-center justify-center text-white text-[18px] font-semibold"}
                style={{
                  background:
                    song.source.coverUrl
                      ? `url(${song.source.coverUrl}) center/cover`
                      : "linear-gradient(135deg, #FF3B30, #FF9500)",
                }}
              >
                {!song.source.coverUrl && "♪"}
              </div>

              {/* 中间：歌名 + 艺人 */}
              <div className="flex-1 min-w-0">
                <div className={compactView ? "text-[13px] truncate" : "text-[14px] font-medium truncate"}>
                  {song.name}
                  {compactView && song.artist && (
                    <span className="text-faint"> · {song.artist}</span>
                  )}
                </div>
                {!compactView && (
                  <div className="text-[12px] text-muted truncate">
                    {song.artist}
                    {song.album ? ` · 《${song.album}》` : ""}
                  </div>
                )}
                {!compactView && song.importantLyrics && (
                  <div
                    className="mt-1 flex items-center gap-1 text-[12px] min-w-0"
                    style={{ color: "var(--accent-text)" }}
                    title={`入心歌词：${song.importantLyrics}`}
                  >
                    <span aria-hidden="true" className="flex-shrink-0 opacity-80">❝</span>
                    <span className="truncate">
                      {song.importantLyrics.replace(/\s+/g, " ").trim()}
                    </span>
                  </div>
                )}
              </div>

              {!compactView ? (
                // 标签在上、备注摘要在下；右侧两行整体与左侧歌词所在行平行。
                <div className="song-row-side hidden sm:grid">
                  <div className="song-row-tags flex flex-wrap items-center justify-end gap-1.5 min-w-0">
                    {/* 场景大色块 */}
                    <div className="hidden md:flex items-center gap-1.5 flex-shrink-0">
                      {song.scenes.slice(0, 3).map((sc) => {
                        const key = makeKey(sc);
                        const preset = scenes.find((p) => p.key === key);
                        const color = preset?.color || colorFor(key);
                        return (
                          <span
                            key={key}
                            className="px-3 py-1 rounded-full text-[12px] font-semibold tracking-tight whitespace-nowrap"
                            style={{
                              background: color,
                              color: "white",
                              boxShadow: "0 1px 2px rgba(0,0,0,0.10)",
                            }}
                          >
                            {sc}
                          </span>
                        );
                      })}
                    </div>
                    {/* 推荐使用：和场景色块分开，用描边胶囊 + 对应色点显示。 */}
                    {song.structureTags.length > 0 && (
                      <div
                        className="song-structure-tags flex"
                        title={`推荐使用：${song.structureTags.join(" / ")}`}
                      >
                        {song.structureTags.slice(0, 3).map((tag) => {
                          const preset = structureScenes.find((sc) => sc.label === tag);
                          return (
                            <span key={tag} className="song-structure-tag">
                              <i
                                className="song-structure-dot"
                                style={{ background: preset?.color ?? "#FF9500" }}
                                aria-hidden="true"
                              />
                              {tag}
                            </span>
                          );
                        })}
                        {song.structureTags.length > 3 && (
                          <span className="song-structure-more">+{song.structureTags.length - 3}</span>
                        )}
                      </div>
                    )}
                  </div>
                  {/* VIP 是标签行的一员：和 .song-row-tags 在同一网格行内垂直居中（D-053）。 */}
                  <div className="song-row-vip-slot" aria-hidden={!song.isVip}>
                    {vipBadge}
                  </div>
                  {noteExcerpt && (
                    <div
                      className="song-note-excerpt"
                      title={noteExcerpt}
                    >
                      <span className="song-note-text">{noteExcerpt}</span>
                    </div>
                  )}
                </div>
              ) : (
                song.structureTags.length > 0 && (
                  <div
                    className="song-structure-tags hidden sm:flex"
                    title={`推荐使用：${song.structureTags.join(" / ")}`}
                  >
                    {song.structureTags.slice(0, 1).map((tag) => {
                      const preset = structureScenes.find((sc) => sc.label === tag);
                      return (
                        <span key={tag} className="song-structure-tag">
                          <i
                            className="song-structure-dot"
                            style={{ background: preset?.color ?? "#FF9500" }}
                            aria-hidden="true"
                          />
                          {tag}
                        </span>
                      );
                    })}
                    {song.structureTags.length > 1 && (
                      <span className="song-structure-more">+{song.structureTags.length - 1}</span>
                    )}
                  </div>
                )
              )}
              {compactView && song.importantLyrics && (
                <span
                  className="flex-shrink-0 text-[12px]"
                  style={{ color: "var(--accent-text)" }}
                  title={`入心歌词：${song.importantLyrics}`}
                  aria-label="已录入入心歌词"
                >
                  ❝
                </span>
              )}
              {compactView && (
                // 紧凑模式没有备注行，整行与标签行同高，仍保留 25px 槽位（D-052）。
                <div className="song-row-vip-slot" aria-hidden={!song.isVip}>
                  {vipBadge}
                </div>
              )}

              {/* 时长 */}
              <div className="flex-shrink-0 text-[12px] tabular-nums text-muted w-12 text-right">
                {formatDuration(song.durationSec)}
              </div>

            </div>
          );
        })}
      </div>
    </main>
  );
}
