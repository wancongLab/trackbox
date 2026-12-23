import { useState } from "react";
import { useSongsStore } from "../../store/songs";

interface Props {
  selectedIds: string[];
  onClose: () => void;
}

export function BatchToolbar({ selectedIds, onClose }: Props) {
  const batchDelete = useSongsStore((s) => s.batchDelete);
  const batchAddScene = useSongsStore((s) => s.batchAddScene);
  const structureScenes = useSongsStore((s) => s.structureScenes);
  const batchRemoveScene = useSongsStore((s) => s.batchRemoveScene);
  const batchUpdate = useSongsStore((s) => s.batchUpdate);
  const batchDownload = useSongsStore((s) => s.batchDownload);
  const exportBatch = useSongsStore((s) => s.exportBatch);
  const batchSetClimax = useSongsStore((s) => s.batchSetClimax);
  const scenes = useSongsStore((s) => s.scenes);
  const languages = useSongsStore((s) => s.languages);

  const [showSceneMenu, setShowSceneMenu] = useState(false);
  const [showStructureMenu, setShowStructureMenu] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showClimaxMenu, setShowClimaxMenu] = useState(false);
  const [climaxInput, setClimaxInput] = useState("");
  const [downloadErrors, setDownloadErrors] = useState<string[] | null>(null);

  const n = selectedIds.length;

  const handleBatchClimax = () => {
    const trimmed = climaxInput.trim();
    if (!trimmed) return;
    let sec = 0;
    if (trimmed.includes(":")) {
      const parts = trimmed.split(":");
      sec = parseInt(parts[0], 10) * 60 + parseFloat(parts[1] || "0");
    } else if (trimmed.includes(".")) {
      const parts = trimmed.split(".");
      const m = parseInt(parts[0], 10) || 0;
      const s = (parts[1] || "0").padEnd(2, "0").slice(0, 2);
      sec = m * 60 + parseInt(s, 10);
    } else {
      sec = parseInt(trimmed, 10);
    }
    if (!sec || sec <= 0) {
      toast("请输入正确的时间，如 3:40 或 3.40", "error");
      return;
    }
    batchSetClimax(selectedIds, sec);
    setClimaxInput("");
    setShowClimaxMenu(false);
    toast(`已为 ${n} 首设置高潮时间 ${Math.floor(sec/60)}:${(sec%60).toString().padStart(2,"0")}`, "success");
  };

  const handleClearClimax = () => {
    batchSetClimax(selectedIds, null);
    setShowClimaxMenu(false);
    toast(`已清除 ${n} 首高潮标记`, "success");
  };

  const handleBatchScene = (scene: string, action: "add" | "remove") => {
    if (action === "add") batchAddScene(selectedIds, scene);
    else batchRemoveScene(selectedIds, scene);
    setShowSceneMenu(false);
  };

  const handleBatchStructure = (tag: string, action: "add" | "remove") => {
    const state = useSongsStore.getState();
    // Use batchUpdateNoPersist with a patch function — single set + single persist
    state.batchUpdateNoPersist(selectedIds, (song) => {
      const has = song.structureTags.includes(tag);
      return {
        structureTags: action === "add" || !has
          ? Array.from(new Set([...song.structureTags, tag]))
          : song.structureTags.filter((t) => t !== tag),
      };
    });
    setShowStructureMenu(false);
  };

  const handleBatchLanguage = (lang: string) => {
    batchUpdate(selectedIds, { language: lang });
    setShowLangMenu(false);
  };

  // Simple global toast via window event (defined by App)
  const toast = (text: string, kind: "info" | "success" | "error" = "info") => {
    window.dispatchEvent(new CustomEvent("bgmtag:toast", { detail: { text, kind } }));
  };

  const handleBatchDownload = async (quality: string) => {
    setShowDownloadMenu(false);
    const result = await batchDownload(selectedIds, quality);
    if (result.errors.length === 1 && result.errors[0].includes("未选择")) {
      // User cancelled folder dialog — silent
      return;
    }
    if (result.fail === 0) {
      toast(`已下载 ${result.ok} 首到本地。`, "success");
    } else {
      toast(`完成 ${result.ok} 首，失败 ${result.fail} 首。`, "error");
      // Tauri's webview does not expose window.alert, so show errors inline.
      setDownloadErrors(result.errors);
    }
  };

  const handleExport = async (format: "csv" | "json" | "xlsx") => {
    setShowExportMenu(false);
    try {
      const { save: saveDialog } = await import("@tauri-apps/plugin-dialog");
      const ext = format === "xlsx" ? "xlsx" : format === "json" ? "json" : "csv";
      const savePath = await saveDialog({
        title: `导出 ${n} 首为 ${format.toUpperCase()}`,
        defaultPath: `~/Desktop/bgmtag-export-${Date.now()}.${ext}`,
      });
      if (!savePath) return;

      if (format === "xlsx") {
        // Call Rust command to write real Excel file
        const { invoke } = await import("@tauri-apps/api/core");
        const data = await exportBatch(selectedIds, format);
        const parsed = JSON.parse(data);
        await invoke("export_xlsx", { rows: parsed.rows, savePath });
        toast(`已导出 ${parsed.rows.length} 首为 XLSX`, "success");
      } else {
        const data = await exportBatch(selectedIds, format);
        const { writeTextFile } = await import("@tauri-apps/plugin-fs");
        await writeTextFile(savePath, data);
        toast(`已导出到 ${savePath}`, "success");
      }
    } catch (e: any) {
      toast(`导出失败: ${String(e?.message ?? e)}`, "error");
    }
  };

  return (
    <>
      <div
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-2 py-2 rounded-xl shadow-2xl"
        style={{
          background: "rgb(245,245,247)",
          border: "1px solid rgba(120,120,128,0.24)",
          boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
        }}
      >
        <span className="text-[12px] font-medium px-2 opacity-70">
          已选 <strong>{n}</strong> 首
        </span>
        <span className="w-px h-4" style={{ background: "rgba(120,120,128,0.24)" }} />

        <PopMenu label="场景" open={showSceneMenu} onToggle={() => { setShowSceneMenu(!showSceneMenu); setShowStructureMenu(false); setShowLangMenu(false); setShowDownloadMenu(false); setShowExportMenu(false); }}>
          {scenes.length === 0 ? (
            <div className="px-3 py-2 text-[12px] opacity-60">暂无场景，先去录入一首歌</div>
          ) : (
            <>
              <div className="px-3 py-1 text-[10px] uppercase opacity-50 font-semibold">添加到</div>
              {scenes.map((sc) => (
                <button
                  key={"add-" + sc.key}
                  onClick={() => handleBatchScene(sc.name, "add")}
                  className="w-full text-left px-3 py-1.5 text-[12px] hover:opacity-70 flex items-center gap-2"
                >
                  <span className="w-3 h-3 rounded" style={{ background: sc.color }} />
                  {sc.name}
                </button>
              ))}
              <div className="border-t my-1" style={{ borderColor: "rgba(120,120,128,0.16)" }} />
              <div className="px-3 py-1 text-[10px] uppercase opacity-50 font-semibold">从选中移除</div>
              {scenes.map((sc) => (
                <button
                  key={"rm-" + sc.key}
                  onClick={() => handleBatchScene(sc.name, "remove")}
                  className="w-full text-left px-3 py-1.5 text-[12px] hover:opacity-70 flex items-center gap-2"
                >
                  <span className="w-3 h-3 rounded" style={{ background: sc.color }} />
                  {sc.name}
                </button>
              ))}
            </>
          )}
        </PopMenu>

        <PopMenu label="推荐使用" open={showStructureMenu} onToggle={() => { setShowStructureMenu(!showStructureMenu); setShowSceneMenu(false); setShowLangMenu(false); setShowDownloadMenu(false); setShowExportMenu(false); }}>
          {structureScenes.map((t) => (
            <div key={t.key} className="px-3 py-1.5 text-[12px] flex justify-between gap-3">
              <span>{t.label}</span>
              <div className="flex gap-1">
                <button
                  onClick={() => handleBatchStructure(t.label, "add")}
                  className="w-6 h-6 rounded text-[14px] font-semibold hover:opacity-70 flex items-center justify-center"
                  style={{ background: "rgba(255,59,48,0.12)", color: "#FF3B30" }}
                  title="添加"
                >
                  +
                </button>
                <button
                  onClick={() => handleBatchStructure(t.label, "remove")}
                  className="w-6 h-6 rounded text-[14px] font-semibold hover:opacity-70 flex items-center justify-center"
                  style={{ background: "rgba(120,120,128,0.16)" }}
                  title="移除"
                >
                  −
                </button>
              </div>
            </div>
          ))}
        </PopMenu>

        <PopMenu label="语言" open={showLangMenu} onToggle={() => { setShowLangMenu(!showLangMenu); setShowSceneMenu(false); setShowStructureMenu(false); setShowDownloadMenu(false); setShowExportMenu(false); }}>
          {languages.map((l) => (
            <button
              key={l.key}
              onClick={() => handleBatchLanguage(l.key)}
              className="w-full text-left px-3 py-1.5 text-[12px] hover:opacity-70"
            >
              {l.label}
            </button>
          ))}
        </PopMenu>

        <PopMenu label="高潮时间" open={showClimaxMenu} onToggle={() => { setShowClimaxMenu(!showClimaxMenu); setShowSceneMenu(false); setShowStructureMenu(false); setShowLangMenu(false); setShowDownloadMenu(false); setShowExportMenu(false); }}>
          <div className="px-3 py-2">
            <label className="block text-[10px] uppercase opacity-50 font-semibold mb-1">设置高潮时间</label>
            <input
              autoFocus
              value={climaxInput}
              onChange={(e) => setClimaxInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleBatchClimax();
                if (e.key === "Escape") setShowClimaxMenu(false);
              }}
              placeholder="3.40 或 3:40"
              className="w-32 h-7 px-2 rounded outline-none text-[12px] font-mono"
              style={{ background: "rgba(120,120,128,0.12)" }}
            />
            <div className="flex gap-1 mt-2">
              <button
                onClick={handleBatchClimax}
                className="flex-1 h-7 rounded text-[12px] text-white"
                style={{ background: "#FF3B30" }}
              >
                应用
              </button>
              <button
                onClick={handleClearClimax}
                className="h-7 px-2 rounded text-[11px]"
                style={{ background: "rgba(120,120,128,0.16)" }}
              >
                清除
              </button>
            </div>
          </div>
        </PopMenu>

        <PopMenu label="下载" open={showDownloadMenu} onToggle={() => { setShowDownloadMenu(!showDownloadMenu); setShowSceneMenu(false); setShowStructureMenu(false); setShowLangMenu(false); setShowExportMenu(false); }}>
          {[
            { v: "standard", l: "标准 128k MP3" },
            { v: "exhigh", l: "极高 320k MP3" },
            { v: "lossless", l: "无损 FLAC" },
          ].map((q) => (
            <button
              key={q.v}
              onClick={() => handleBatchDownload(q.v)}
              className="w-full text-left px-3 py-1.5 text-[12px] hover:opacity-70"
            >
              {q.l}
            </button>
          ))}
        </PopMenu>

        <PopMenu label="导出" open={showExportMenu} onToggle={() => { setShowExportMenu(!showExportMenu); setShowSceneMenu(false); setShowStructureMenu(false); setShowLangMenu(false); setShowDownloadMenu(false); }}>
          <button onClick={() => handleExport("csv")} className="w-full text-left px-3 py-1.5 text-[12px] hover:opacity-70">CSV</button>
          <button onClick={() => handleExport("json")} className="w-full text-left px-3 py-1.5 text-[12px] hover:opacity-70">JSON</button>
          <button onClick={() => handleExport("xlsx")} className="w-full text-left px-3 py-1.5 text-[12px] hover:opacity-70">Excel (.xlsx)</button>
        </PopMenu>

        <span className="w-px h-4 mx-1" style={{ background: "rgba(120,120,128,0.24)" }} />

        <button
          onClick={() => setShowConfirmDelete(true)}
          className="px-3 h-7 rounded-md text-[12px] font-medium text-white"
          style={{ background: "#FF3B30" }}
        >
          删除选中
        </button>
        <button
          onClick={onClose}
          className="px-2 h-7 rounded-md text-[12px] opacity-60 hover:opacity-100"
          title="取消选择"
        >
          取消
        </button>
      </div>

      {showConfirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: "rgba(0,0,0,0.4)" }}
          onClick={() => setShowConfirmDelete(false)}
        >
          <div
            className="w-96 rounded-xl p-5 shadow-xl"
            style={{ background: "rgb(245,245,247)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[15px] font-semibold mb-2">批量删除？</h3>
            <p className="text-[12px] opacity-70 mb-4">
              确定要从曲库删除这 {n} 首歌吗？此操作无法撤销。
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowConfirmDelete(false)}
                className="h-8 px-4 text-[13px] rounded-md"
                style={{ background: "rgba(120,120,128,0.12)" }}
              >
                取消
              </button>
              <button
                onClick={() => {
                  batchDelete(selectedIds);
                  setShowConfirmDelete(false);
                  onClose();
                }}
                className="h-8 px-4 text-[13px] rounded-md text-white"
                style={{ background: "#FF3B30" }}
              >
                删除 {n} 首
              </button>
            </div>
          </div>
        </div>
      )}

      {downloadErrors !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: "rgba(0,0,0,0.35)" }}
          onClick={() => setDownloadErrors(null)}
        >
          <div
            className="w-[440px] max-w-[85vw] rounded-xl shadow-2xl p-5"
            style={{ background: "var(--bg-base)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[14px] font-semibold mb-2">部分歌曲下载失败</h3>
            <p className="text-[12px] opacity-70 mb-3">
              成功或已在本地的歌曲已保留，下面是可以重试的失败原因：
            </p>
            <pre
              className="text-[11px] leading-relaxed p-3 rounded-lg whitespace-pre-wrap break-words max-h-64 overflow-auto mb-4"
              style={{ background: "var(--bg-subtle)" }}
            >
              {downloadErrors.join("\n") || "下载失败，请稍后重试。"}
            </pre>
            <div className="flex justify-end">
              <button
                onClick={() => setDownloadErrors(null)}
                className="h-8 px-4 text-[13px] rounded-md text-white"
                style={{ background: "#007AFF" }}
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function PopMenu({
  label, open, onToggle, children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="relative">
      <button
        onClick={onToggle}
        className="px-3 h-7 rounded-md text-[12px] hover:opacity-80 transition-opacity"
        style={{ background: open ? "rgba(255,59,48,0.12)" : "rgba(120,120,128,0.08)" }}
      >
        {label}
      </button>
      {open && (
        <div
          className="absolute bottom-full mb-1 left-0 min-w-[160px] rounded-lg shadow-xl py-1 z-50"
          style={{ background: "white", border: "1px solid rgba(120,120,128,0.16)" }}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      )}
    </div>
  );
}
