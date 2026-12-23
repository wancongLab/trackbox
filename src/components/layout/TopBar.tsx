import { useSongsStore } from "../../store/songs";

import { useEffect, useState, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { colorFor } from "../../lib/color";
import { formatDuration } from "../../types";

interface Props {
  onQuickAdd: () => void;
  onImport: () => void;
  onShowHelp: () => void;
  onShowSettings: () => void;
  onShowAbout: () => void;
  onEditSelected?: () => void;
}

function UiIcon({ children, className = "w-[18px] h-[18px]" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}


export function TopBar({ onQuickAdd, onImport, onShowHelp, onShowSettings, onShowAbout }: Props) {
  const initialize = useSongsStore((s) => s.initialize);

  useEffect(() => {
    initialize();
  }, [initialize]);

  // global ⌘K focus the search box; ⌘N triggers quick add
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const el = document.getElementById("search-input") as HTMLInputElement | null;
        el?.focus();
      } else if (meta && e.key.toLowerCase() === "n") {
        e.preventDefault();
        onQuickAdd();
      } else if (meta && e.key.toLowerCase() === "o") {
        e.preventDefault();
        onImport();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onQuickAdd, onImport]);

  return (
    <header
      className="flex items-center gap-2 h-14 px-4 border-b"
      style={{
        background: "var(--tauri-bg-elev, rgba(255,255,255,0.7))",
        borderColor: "var(--border)",
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
      }}
    >
      {/* 固定为品牌留出与左栏相近的宽度，搜索框不再从左侧操作台上方起跑。 */}
      <div className="flex w-[252px] flex-shrink-0 items-center gap-2 font-semibold text-[15px]">
        <img
          src="/trackbox-logo@2x.png"
          alt="Trackbox"
          className="inline-block w-6 h-6 rounded"
          draggable={false}
        />
        <div className="flex flex-col leading-none">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[16px] font-semibold tracking-tight">Trackbox</span>
              <span className="text-[15px] font-semibold tracking-wide">曲匣</span>
            </div>
          </div>
      </div>

      <div className="flex-1 min-w-0 max-w-[440px] mx-auto">
        <div className="relative">
          <UiIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-faint pointer-events-none">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </UiIcon>
          <input
            id="search-input"
            type="text"
            placeholder="搜索歌名、艺人、歌词或备注"
            aria-label="搜索歌曲"
            className="search-field w-full h-9 pl-9 pr-12 text-[13px] rounded-lg outline-none"
            style={{ color: "inherit" }}
            onChange={(e) => useSongsStore.getState().setSearchText(e.target.value)}
          />
          <kbd
            className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[10px] leading-none font-mono text-faint pointer-events-none"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
          >
            ⌘K
          </kbd>
        </div>
      </div>

      {/* v0.1.7：用户主要靠粘贴链接导入，所以把「导入」放在第一主入口；
          「快速记」保留 ⌘N，但降为次级，不再抢走视觉焦点。 */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <button
          onClick={onImport}
          className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap"
          title="导入歌单 / 单曲  ⌘O"
        >
          <UiIcon className="w-[15px] h-[15px]">
            <path d="M12 3v11" />
            <path d="m8 10 4 4 4-4" />
            <path d="M5 17v2h14v-2" />
          </UiIcon>
          导入
        </button>
        <button
          onClick={onQuickAdd}
          className="topbar-secondary-btn inline-flex h-9 items-center gap-1 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap"
          title="快速记 · 剪贴板没有链接时直接打开「快速记」  ⌘N"
        >
          <span aria-hidden="true" className="text-[15px] font-normal leading-none">＋</span>
          快速记
        </button>
      </div>

      {/* 最近播放属于曲库内容，紧挨导入/快速记；主题切换归设置，不再占顶栏。 */}
      <div className="ml-1 flex items-center flex-shrink-0" aria-label="曲库内容工具">
        <RecentPlaysDropdown />
      </div>

      <span className="mx-1 h-5 w-px flex-shrink-0" style={{ background: "var(--border)" }} aria-hidden="true" />

      {/* 资料与偏好：帮助 / 关于 / 设置 */}
      <div className="flex items-center gap-0.5 flex-shrink-0" aria-label="资料与设置">
        <button
          onClick={onShowHelp}
          className="icon-btn"
          title="操作说明"
          aria-label="操作说明"
        >
          <UiIcon>
            <circle cx="12" cy="12" r="9" />
            <path d="M9.6 9a2.6 2.6 0 1 1 4.3 2c-.9.6-1.9 1.1-1.9 2.4" />
            <circle cx="12" cy="17.1" r=".7" fill="currentColor" stroke="none" />
          </UiIcon>
        </button>

        <button
          onClick={onShowAbout}
          className="icon-btn"
          title="关于 Trackbox"
          aria-label="关于 Trackbox"
        >
          <UiIcon>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5" />
            <circle cx="12" cy="7.7" r=".8" fill="currentColor" stroke="none" />
          </UiIcon>
        </button>

        <button
          onClick={onShowSettings}
          className="icon-btn"
          title="设置"
          aria-label="设置"
        >
          <UiIcon>
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </UiIcon>
        </button>
      </div>
    </header>
  );
}


// =============================================================
// Recent plays dropdown (v18)
// =============================================================
function RecentPlaysDropdown() {
  const [btnRect, setBtnRect] = useState<{ top: number; bottom: number; right: number }>({ top: 0, bottom: 0, right: 0 });
  const recentIds = useSongsStore((s) => s.recentPlayed);
  const songs = useSongsStore((s) => s.songs);
  const selectSong = useSongsStore((s) => s.selectSong);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // 点外面关闭
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDoc);
    return () => window.removeEventListener("mousedown", onDoc);
  }, [open]);

  const items = recentIds
    .map((id) => songs.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => !!s)
    .slice(0, 8);

  if (items.length === 0) return null;

  return (
    <div ref={ref} className="relative" style={{ zIndex: 9999, position: "relative" }}>
      <button
        onClick={(e) => {
          if (!open) {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setBtnRect({ top: r.top, bottom: r.bottom, right: r.right });
          }
          setOpen((v) => !v);
        }}
        className="icon-btn"
        title="最近播放"
        aria-label="最近播放"
      >
        <UiIcon>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </UiIcon>
      </button>
      {open && createPortal(
        <div
          className="rounded-lg shadow-xl overflow-hidden"
          style={{
            position: "fixed",
            top: btnRect.bottom + 4,
            left: Math.max(8, btnRect.right - 288),
            width: 288,
            background: "var(--bg-primary, #F5F5F7)",
            backgroundColor: "var(--bg-primary, #F5F5F7)",
            opacity: 1,
            border: "1px solid rgba(120,120,128,0.25)",
            zIndex: 2147483647,
            boxShadow: "0 12px 32px rgba(0,0,0,0.20)",
          }}
        >
          <div
            className="text-[11px] font-semibold uppercase text-muted tracking-wider px-3 py-2 border-b"
            style={{ borderColor: "rgba(120,120,128,0.16)" }}
          >
            最近播放 · {items.length}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.map((song) => (
              <button
                key={song.id}
                onClick={() => { selectSong(song.id); setOpen(false); }}
                className="w-full text-left px-3 py-2.5 hover:bg-black/5 flex items-center gap-2 text-[12px]"
                style={{ borderBottom: "1px solid rgba(120,120,128,0.06)" }}
              >
                <div
                  className="w-7 h-7 rounded flex-shrink-0 flex items-center justify-center text-white text-[11px]"
                  style={{
                    background: song.source.coverUrl
                      ? `url(${song.source.coverUrl}) center/cover`
                      : "linear-gradient(135deg, #FF3B30, #FF9500)",
                  }}
                >
                  {!song.source.coverUrl && "♪"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{song.name}</div>
                  <div className="truncate text-muted text-[12px]">
                    {song.artist}
                    {song.album ? ` · 《${song.album}》` : ""}
                  </div>
                </div>
                <div className="text-[11px] text-faint tabular-nums flex-shrink-0">
                  {formatDuration(song.durationSec)}
                </div>
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

