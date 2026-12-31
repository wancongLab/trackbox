import { useEffect, useState } from "react";
import { TopBar } from "./components/layout/TopBar";
import { LeftPanel } from "./components/layout/LeftPanel";
import { CenterPanel } from "./components/layout/CenterPanel";
import { RightPanel } from "./components/layout/RightPanel";
import { QuickAddModal } from "./components/modals/QuickAddModal";
import { ImportModal } from "./components/modals/ImportModal";
import { FileMatchModal } from "./components/modals/FileMatchModal";
import { searchSongs, getSongDetail, getLyric, neteaseSongToParsed } from "./lib/netease";
import type { ParsedSong } from "./lib/netease";
import { HelpModal } from "./components/modals/HelpModal";
import { AboutModal } from "./components/modals/AboutModal";
import { SupportModal } from "./components/modals/SupportModal";
import { SettingsModal } from "./components/modals/SettingsModal";
import { useRef } from "react";
import { BatchToolbar } from "./components/ui/BatchToolbar";
import { GlobalToast } from "./components/ui/GlobalToast";
import { Splash } from "./components/Splash";
import { useSongsStore } from "./store/songs";
import { parseNeteaseLink } from "./lib/netease";
import { invoke } from "@tauri-apps/api/core";
import {
  dropZoneAtPoint,
  isChipDragActive,
  pickSupportedAudioPath,
} from "./lib/dropZones";

type ModalKind = null | "quickadd" | "import" | "help" | "settings" | "about" | "support";

export default function App() {
  console.log("[Trackbox] App mounted");
  const [modal, setModal] = useState<ModalKind>(null);
  const selectedId = useSongsStore((s) => s.selectedId);
  const selectedIds = useSongsStore((s) => s.selectedIds);
  const batchMode = useSongsStore((s) => s.batchMode);
  const selectSong = useSongsStore((s) => s.selectSong);
  const clearSelection = useSongsStore((s) => s.clearSelection);
  const exitBatch = useSongsStore((s) => s.exitBatch);

  // Global shortcuts: ESC + ⌘E
  // Global toast event listener (used by BatchToolbar, etc)
  const [globalToast, setGlobalToast] = useState<{ id: number; text: string; kind: "info" | "success" | "error" } | null>(null);
  // v17: NetEase paste-link import prompt
  const [pastePrompt, setPastePrompt] = useState<{
    id: number;
    url: string;
    kind: "song" | "playlist" | "album" | "program" | "artist";
  } | null>(null);
  const [pendingImportUrl, setPendingImportUrl] = useState<string | null>(null);
  // v19: 拖入音频文件后预填 QuickAdd（v0.1.0 扩展：含 API 数据 + 本地文件绑定）
  const [quickAddPrefill, setQuickAddPrefill] = useState<{
    name?: string;
    artist?: string;
    durationSec?: number;
    album?: string;
    neteaseSongId?: string;
    shareUrl?: string;
    coverUrl?: string;
    isVip?: boolean;
    lyrics?: { text: string; source: string; fetchedAt: string } | null;
    localFile?: { absolutePath: string; boundAt: string; format?: string } | null;
  } | null>(null);
  // v0.1.0: 拖入音频后的「API 匹配候选」弹窗数据
  const [fileMatchData, setFileMatchData] = useState<{
    meta: { title: string; artist: string; album: string; durationSec: number; fileName: string };
    audioPath: string;
  } | null>(null);
  useEffect(() => {
    const onToast = (e: any) => {
      const detail = e.detail;
      const id = Date.now() + Math.random();
      setGlobalToast({ id, text: detail.text, kind: detail.kind });
      setTimeout(() => setGlobalToast((t) => (t?.id === id ? null : t)), 2500);
    };
    window.addEventListener("bgmtag:toast", onToast);
    return () => window.removeEventListener("bgmtag:toast", onToast);
  }, []);

  // v19: 全局监听拖入音频文件 → 读取 ID3 → 打开 QuickAdd 预填
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    (async () => {
      try {
        const { getCurrentWebview } = await import("@tauri-apps/api/webview");
        const fn = await getCurrentWebview().onDragDropEvent((event) => {
          if (cancelled) return;
          const p = event.payload;
          if (p.type !== "drop") return;
          if (isChipDragActive()) return;
          // v0.1.17: file drops are accepted only by the explicitly marked
          // center list and right inspector. The left library and other
          // chrome must never react to a drag.
          if (dropZoneAtPoint((p as any).position) !== "center-panel") return;
          const audioFile = pickSupportedAudioPath(p.paths);
          if (!audioFile) return;
          // 已有歌曲里跳过
          const ext = audioFile.split(".").pop()?.toLowerCase() ?? "";
          (async () => {
            try {
              const meta: any = await invoke("read_audio_metadata", { path: audioFile });
              if (cancelled) return;
              // 如果某首歌的 localFile.absolutePath 完全匹配，跳过
              const existing = useSongsStore.getState().songs.find(
                (s) => s.localFile?.absolutePath === audioFile
              );
              if (existing) {
                useSongsStore.getState().selectSong(existing.id);
                window.dispatchEvent(new CustomEvent("bgmtag:toast", {
                  detail: { text: `已绑定：${existing.name}`, kind: "success" },
                }));
                return;
              }
              const fileName = audioFile.split("/").pop()?.replace(/\.${ext}$/i, "") ?? audioFile;
              const id3 = {
                title: meta?.title || "",
                artist: meta?.artist || "",
                album: meta?.album || "",
                durationSec: meta?.duration_sec || 0,
                fileName,
              };
              // 本地文件绑定：拖入就立刻绑定
              const localFile = {
                absolutePath: audioFile,
                boundAt: new Date().toISOString(),
                format: ext,
              };
              // 决定后续流程：有搜索关键词就弹 FileMatch 让用户挑 API 歌曲；
              // 没关键词（ID3 完全空）就直接进 QuickAdd 让用户手动填
              const keywords = [id3.title, id3.artist].filter(Boolean).join(" ").trim();
              if (!keywords) {
                setQuickAddPrefill({
                  name: id3.title || fileName,
                  artist: id3.artist,
                  durationSec: id3.durationSec,
                  album: id3.album,
                  localFile,
                });
                setModal("quickadd");
              } else {
                setFileMatchData({ meta: id3, audioPath: audioFile });
              }
            } catch (e: any) {
              window.dispatchEvent(new CustomEvent("bgmtag:toast", {
                detail: { text: "读取音频标签失败：" + (e?.message ?? "未知错误"), kind: "error" },
              }));
            }
          })();
        });
        if (cancelled) fn(); else unlisten = fn;
      } catch (e) {
        console.warn("v19 drag-drop listener failed:", e);
      }
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // v17: detect NetEase links on paste and prompt to import
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text") ?? "";
      if (!text.trim()) return;
      // Don't fire if user is pasting into a real input/textarea (they know what they're doing)
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const parsed = parseNeteaseLink(text);
      if (!parsed) return; // no match → don't bother the user
      const id = Date.now() + Math.random();
      setPastePrompt({ id, url: text.trim(), kind: parsed.type });
      // Auto-dismiss after 6s if user ignores
      setTimeout(() => {
        setPastePrompt((p) => (p?.id === id ? null : p));
      }, 6000);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") {
        if (modal) setModal(null);
        // 编辑 / 删除确认弹窗挂在 RightPanel 内，有自己的 Esc 处理；此处不能把详情栏一并关掉。
        else if (selectedId && !document.querySelector('[role="dialog"][aria-modal="true"]')) selectSong(null);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "e" && selectedId) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("bgmtag:edit-selected"));
      } else if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        // v18: ? 打开快捷键面板（HelpModal 已包含快捷键表）
        e.preventDefault();
        setModal("help");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, selectedId, selectSong]);

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{
        colorScheme: "light dark",
      }}
    >
      <Splash />
      <TopBar
        onQuickAdd={() => setModal("quickadd")}
        onImport={() => setModal("import")}
        onShowHelp={() => setModal("help")}
        onShowSettings={() => setModal("settings")}
        onShowAbout={() => setModal("about")}
        onEditSelected={() => {
          // trigger edit via right panel by storing an edit-request flag
          // for now, just send a custom event
          window.dispatchEvent(new CustomEvent("bgmtag:edit-selected"));
        }}
      />

      <div className="flex flex-1 overflow-hidden">
        <LeftPanel />
        <CenterPanel />
        {selectedId && <div data-zone="right-panel"><RightPanel onClose={() => selectSong(null)} /></div>}
      </div>

      {modal === "quickadd" && (
        <QuickAddModal
          onClose={() => { setModal(null); setQuickAddPrefill(null); }}
          prefill={quickAddPrefill}
        />
      )}

      {fileMatchData && (
        <FileMatchModal
          meta={fileMatchData.meta}
          audioPath={fileMatchData.audioPath}
          onClose={() => setFileMatchData(null)}
          onPick={(parsed) => {
            // 用户选了 API 歌曲 → 用 parsed 里的 neteaseSongId/shareUrl/coverUrl/lyrics 预填 QuickAdd
            // 本地文件绑定照旧（audioPath 来自 fileMatchData.audioPath）
            const ext = fileMatchData.audioPath.split(".").pop()?.toLowerCase() ?? "";
            setQuickAddPrefill({
              name: parsed.name,
              artist: parsed.artist,
              durationSec: parsed.durationSec,
              album: parsed.album,
              neteaseSongId: parsed.neteaseSongId,
              shareUrl: parsed.shareUrl,
              coverUrl: parsed.coverUrl,
              isVip: parsed.isVip,
              lyrics: parsed.lyrics ?? null,
              localFile: {
                absolutePath: fileMatchData.audioPath,
                boundAt: new Date().toISOString(),
                format: ext,
              },
            });
            setFileMatchData(null);
            setModal("quickadd");
          }}
          onManual={() => {
            // 用户跳过搜索 → 用 ID3 信息预填 QuickAdd + 绑定本地文件
            const m = fileMatchData.meta;
            const ext = fileMatchData.audioPath.split(".").pop()?.toLowerCase() ?? "";
            setQuickAddPrefill({
              name: m.title || m.fileName,
              artist: m.artist,
              durationSec: m.durationSec,
              album: m.album,
              localFile: {
                absolutePath: fileMatchData.audioPath,
                boundAt: new Date().toISOString(),
                format: ext,
              },
            });
            setFileMatchData(null);
            setModal("quickadd");
          }}
        />
      )}
      {modal === "import" && (
        <ImportModal
          onClose={() => {
            setModal(null);
            setPendingImportUrl(null);
          }}
          prefillUrl={pendingImportUrl ?? undefined}
        />
      )}
      {modal === "help" && <HelpModal onClose={() => setModal(null)} />}
      {modal === "settings" && <SettingsModal onClose={() => setModal(null)} />}
      {modal === "about" && (
        <AboutModal onClose={() => setModal(null)} onOpenSupport={() => setModal("support")} />
      )}
      {modal === "support" && (
        <SupportModal onClose={() => setModal(null)} onBack={() => setModal("about")} />
      )}

      {(batchMode || selectedIds.length > 0) && (
        <BatchToolbar selectedIds={selectedIds} onClose={exitBatch} />
      )}

      {pastePrompt && (
        <GlobalToast
          text={`检测到网易云${
            pastePrompt.kind === "playlist" ? "歌单" :
            pastePrompt.kind === "album" ? "专辑" :
            pastePrompt.kind === "artist" ? "艺人" :
            pastePrompt.kind === "program" ? "电台" : "歌曲"
          }链接，是否导入？`}
          kind="info"
          action={{
            label: "导入",
            onClick: () => {
              setPendingImportUrl(pastePrompt.url);
              setModal("import");
              setPastePrompt(null);
            },
          }}
          onClick={() => {
            setPendingImportUrl(pastePrompt.url);
            setModal("import");
            setPastePrompt(null);
          }}
        />
      )}
      {globalToast && (
        <GlobalToast text={globalToast.text} kind={globalToast.kind} />
      )}
    </div>
  );
}
