import { useState, useEffect } from "react";
import { useSongsStore } from "../../store/songs";
import { makeSong, makeKey, parseDuration } from "../../types";

interface Props {
  onClose: () => void;
  /** v17: when provided, pre-fill the link input on mount and on prop change */
  prefillUrl?: string;
}

type Tab = "netease" | "csv";

interface PreviewRow {
  name: string;
  artist: string;
  album?: string;
  durationSec: number;
  language: string;
  neteaseSongId?: string;
  shareUrl?: string;
  coverUrl?: string;
  isVip: boolean;
  scenes: string[];
  notes?: string;
  importantLyrics?: string;
  selected: boolean;
  duplicate: boolean;
}

export function ImportModal({ onClose, prefillUrl }: Props) {
  const [tab, setTab] = useState<Tab>("netease");
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [apiType, setApiType] = useState<string>("");
  const [toast, setToast] = useState<{ message: string; kind: "success" | "info" | "error" } | null>(null);
  const [showApiHelp, setShowApiHelp] = useState(false);
  const [linkInput, setLinkInput] = useState(prefillUrl ?? "");
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  // API connection check on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { ping } = await import("../../lib/netease");
      const r = await ping();
      if (!cancelled) {
        setApiConnected(r.ok);
        setApiType(r.apiType);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // v17: if parent passes a new prefillUrl after mount, apply it
  useEffect(() => {
    if (prefillUrl) setLinkInput(prefillUrl);
  }, [prefillUrl]);

  // Toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const handleRecheckApi = async () => {
    const { ping } = await import("../../lib/netease");
    const r = await ping();
    setApiConnected(r.ok);
    setApiType(r.apiType);
    if (r.ok) setToast({ message: `API 连接成功 (${r.elapsedMs}ms)`, kind: "success" });
    else setToast({ message: "仍然无法连接", kind: "error" });
  };

  const handleParseLink = async () => {
    if (!linkInput.trim()) return;
    setParsing(true);
    setParseError(null);
    try {
      const rows = await tryNeteaseParse(linkInput);
      const existing = useSongsStore.getState().songs;
  const { addSong } = useSongsStore.getState();
      const annotated: PreviewRow[] = rows.map((r) => ({
        ...r,
        selected: true,
        duplicate: existing.some(
          (s) =>
            makeKey(s.name) === makeKey(r.name) &&
            makeKey(s.artist) === makeKey(r.artist)
        ),
      }));
      setPreview(annotated);
    } catch (err: any) {
      setParseError(String(err?.message ?? err));
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmImport = () => {
    if (!preview) return;
    const { addSong } = useSongsStore.getState();
    const rows = preview.filter((r) => r.selected && !r.duplicate);
    // 网易云解析不会返回自定义场景；若留空，新歌会在编辑页因「场景 *」而无法保存。
    // 归入现有场景的第一项；场景库也为空时落到「未分类」，之后可在编辑页改。
    const firstScene = useSongsStore.getState().scenes[0]?.name;
    const fallbackScenes = [firstScene ?? "未分类"];
    for (const r of rows) {
      const song = makeSong({
        name: r.name,
        artist: r.artist,
        album: r.album ?? "",
        durationSec: r.durationSec,
        language: (r.language as any) || "CN",
        isInstrumental: r.language === "INSTRUMENTAL",
        scenes: r.scenes.length > 0 ? r.scenes : fallbackScenes,
        notes: r.notes,
        importantLyrics: r.importantLyrics,
        source: {
          type: "netease",
          neteaseSongId: r.neteaseSongId,
          shareUrl: r.shareUrl,
          coverUrl: r.coverUrl,
          coverLocalPath: undefined,
        },
        isVip: r.isVip,
      });
      addSong(song);
    }
    onClose();
  };

  const handleDownloadTemplate = async () => {
    const csv = `歌名,艺人,专辑,时长,语言,网易云歌曲ID,网易云链接,场景,备注,入心歌词
七里香,周杰伦,依然范特西,4:55,CN,169159,https://music.163.com/song?id=169159,燃;抒情,适合开场,雨下整夜 我的爱溢出就像雨水`;
    try {
      const { save: saveDialog } = await import("@tauri-apps/plugin-dialog");
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      const filePath = await saveDialog({
        title: "保存 CSV 模板",
        defaultPath: "song-import-template.csv",
        filters: [{ name: "CSV", extensions: ["csv"] }],
      });
      if (filePath) {
        await writeTextFile(filePath, csv);
        setToast({ message: `已保存到 ${filePath}`, kind: "success" });
      }
    } catch (e) {
      // Fallback to browser download
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "song-import-template.csv";
      a.click();
      setToast({ message: "已下载到默认下载文件夹", kind: "success" });
    }
  };

  const handleCsvFile = async (file: File) => {
    const text = await file.text();
    const rows = parseCsv(text);
    const existing = useSongsStore.getState().songs;
  const { addSong } = useSongsStore.getState();
    const annotated: PreviewRow[] = rows.map((r) => ({
      ...r,
      selected: true,
      duplicate: existing.some(
        (s) =>
          makeKey(s.name) === makeKey(r.name) &&
          makeKey(s.artist) === makeKey(r.artist)
      ),
    }));
    setPreview(annotated);
    setTab("csv");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={onClose}
    >
      <div
        className="modal-pop w-[640px] max-h-[88vh] overflow-y-auto rounded-2xl p-6 shadow-2xl"
        style={{ background: "var(--bg-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[18px] font-semibold">导入歌曲</h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full opacity-60 hover:opacity-100"
            style={{ background: "var(--bg-subtle)" }}
          >
            ×
          </button>
        </div>

        {/* Tabs */}
        <div
          className="flex gap-1 p-1 rounded-lg mb-4"
          style={{ background: "var(--bg-subtle)" }}
        >
          <TabButton active={tab === "netease"} onClick={() => setTab("netease")}>
            网易云链接
          </TabButton>
          <TabButton active={tab === "csv"} onClick={() => setTab("csv")}>
            CSV 上传
          </TabButton>
        </div>

        {tab === "netease" ? (
          <div>
            <label className="block text-[12px] opacity-70 mb-1">
              粘贴单首歌曲或歌单的网易云链接 / 分享文本
            </label>
            <textarea
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="https://music.163.com/playlist?id=xxxx 或 https://music.163.com/song?id=xxxx"
              rows={3}
              className="w-full px-3 py-2 rounded-md outline-none text-[13px] resize-none"
              style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
            />
            <div className="text-[11px] opacity-60 mt-1 mb-3 leading-relaxed">
              <p>打开网易云网页版 → 进入歌曲或歌单页面 → 点「分享」→ 复制链接或分享文本 → 粘贴到上面</p>
              <p className="mt-2 flex items-center gap-2 flex-wrap">
                <span className="font-medium">API 状态：</span>
                <ApiStatusIndicator connected={apiConnected} />
                <span className="opacity-50 text-[10px]">
                  {apiConnected === null
                    ? "检测中…"
                    : apiConnected
                      ? apiType === "local"
                        ? "本地服务已连接"
                        : "兼容服务已连接"
                      : "未连接"}
                </span>
                <button
                  onClick={() => setShowApiHelp(!showApiHelp)}
                  className="text-[12px] underline opacity-70 hover:opacity-100 transition-opacity"
                  type="button"
                >
                  {showApiHelp ? "收起说明 ▲" : "如何启动 API？ ▼"}
                </button>
              </p>
              {showApiHelp && (
                <div
                  className="mt-2 p-3 rounded-md text-[11px] leading-relaxed"
                  style={{ background: "var(--bg-subtle)" }}
                >
                  <p className="font-semibold mb-2">默认使用本地服务</p>
                  <p className="mb-2 opacity-80">
                    Trackbox 默认连接本机的 <code className="font-mono">Netease_url</code>（
                    <code className="font-mono">http://127.0.0.1:5001</code>），支持歌曲、歌单、专辑解析、歌词、封面与下载。
                    这是独立的开源服务，需要先安装并启动；只填地址不能使用，Trackbox 不读取或保存你的 Cookie。
                  </p>

                  <p className="font-semibold mt-3 mb-1">其他电脑首次安装</p>
                  <p className="mb-2 opacity-80">
                    从 GitHub 获取项目并按其 README 安装 Python 依赖：
                    <code className="font-mono block mt-1 break-all">https://github.com/Suxiaoqinx/Netease_url</code>
                    将你自己的网易云 Cookie 写入其 <code className="font-mono">cookie.txt</code>（高音质需黑胶会员）。
                    上游默认端口是 5000：推荐把其 <code className="font-mono">main.py</code> 的 <code className="font-mono">APIConfig.port</code> 改为 5001、<code className="font-mono">host</code> 改为 <code className="font-mono">127.0.0.1</code>，或在下方改用自定义地址。
                  </p>

                  <p className="font-semibold mt-3 mb-1">已经安装：启动服务</p>
                  <p className="mb-2 opacity-80">
                    激活项目的 Python 环境后运行 <code className="font-mono">python main.py</code>，保持终端运行；浏览器打开{" "}
                    <code className="font-mono">http://127.0.0.1:5001/health</code> 返回 <code className="font-mono">success:true</code> 后，再点「重新检测连接」。
                  </p>

                  <p className="font-semibold mt-3 mb-1">换了端口或使用其它机器？</p>
                  <p className="mb-3 opacity-80">
                    前往 设置 → 数据源 → 自定义地址，填写对应的 <code className="font-mono">http://主机:端口</code>（上游默认 5000）并保存，再测试连接。完整说明见项目文档《安装本地Netease_url服务》。
                  </p>

                  <button
                    onClick={handleRecheckApi}
                    className="h-8 px-4 rounded-md text-[12px] font-medium text-white transition-all hover:opacity-90 hover:scale-[1.02] active:scale-100"
                    style={{
                      background: apiConnected ? "#34C759" : "#007AFF",
                      boxShadow: "0 2px 8px rgba(0, 122, 255, 0.25)",
                    }}
                  >
                    重新检测连接
                  </button>
                </div>
              )}
            </div>
            <button
              onClick={handleParseLink}
              disabled={parsing || !linkInput.trim()}
              className="h-9 px-4 text-[13px] font-medium rounded-md text-white disabled:opacity-40"
              style={{ background: "#FF3B30" }}
            >
              {parsing ? "解析中…" : "解析"}
            </button>
            {parseError && (
              <p className="text-[12px] mt-2" style={{ color: "#FF3B30" }}>
                {parseError}
              </p>
            )}
          </div>
        ) : (
          <div>
            <div className="flex gap-2 mb-3">
              <button
                onClick={handleDownloadTemplate}
                className="h-9 px-4 text-[13px] rounded-md"
                style={{
                  background: "var(--bg-subtle)",
                  color: "inherit",
                }}
              >
                下载 CSV 模板
              </button>
              <label
                className="h-9 px-4 text-[13px] rounded-md flex items-center cursor-pointer"
                style={{
                  background: "#FF3B30",
                  color: "white",
                }}
              >
                选择 CSV 文件
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleCsvFile(f);
                  }}
                />
              </label>
            </div>
            <p className="text-[11px] opacity-60 mb-3">
              CSV 列：歌名, 艺人, 专辑, 时长, 语言, 网易云歌曲ID, 网易云链接, 场景, 备注
            </p>
          </div>
        )}

        {/* Preview */}
        {preview && (
          <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[13px] font-semibold">
                预览（{preview.length} 首）
              </h3>
              <button
                onClick={() => {
                  setPreview(
                    preview.map((r) => ({ ...r, selected: !r.selected }))
                  );
                }}
                className="text-[11px] opacity-60 hover:opacity-100"
              >
                全选 / 反选
              </button>
            </div>
            <div className="flex flex-col gap-1 max-h-80 overflow-y-auto">
              {preview.map((r, i) => (
                <label
                  key={i}
                  className="flex items-center gap-2 p-2 rounded-md text-[12px] cursor-pointer"
                  style={{
                    background: r.duplicate
                      ? "rgba(255,149,0,0.10)"
                      : "var(--bg-subtle)",
                    opacity: r.duplicate ? 0.6 : 1,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={r.selected && !r.duplicate}
                    disabled={r.duplicate}
                    onChange={(e) => {
                      const cp = [...preview];
                      cp[i] = { ...cp[i], selected: e.target.checked };
                      setPreview(cp);
                    }}
                  />
                  <span className="flex-1 truncate">
                    {r.name} — {r.artist}
                  </span>
                  <span className="opacity-60">
                    {Math.floor(r.durationSec / 60)}:
                    {(r.durationSec % 60).toString().padStart(2, "0")}
                  </span>
                  {r.duplicate && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded"
                      style={{
                        background: "rgba(255,149,0,0.18)",
                        color: "#FF9500",
                      }}
                    >
                      已存在
                    </span>
                  )}
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={onClose}
                className="h-9 px-4 text-[13px] rounded-md"
                style={{
                  background: "var(--bg-subtle)",
                  color: "inherit",
                }}
              >
                取消
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={preview.every((r) => !r.selected || r.duplicate)}
                className="h-9 px-4 text-[13px] font-medium rounded-md text-white disabled:opacity-40"
                style={{ background: "#FF3B30" }}
              >
                导入选中（{preview.filter((r) => r.selected && !r.duplicate).length}）
              </button>
            </div>
          </div>
        )}
      </div>
      {toast && (
        <div
          className="toast-pop absolute bottom-5 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-[13px] font-medium text-white"
          style={{
            background:
              toast.kind === "success" ? "#34C759" :
              toast.kind === "error" ? "#FF3B30" :
              "rgba(28,28,30,0.9)",
          }}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

// =============================================================
// Helpers
// =============================================================

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="flex-1 h-8 rounded-md text-[13px] font-medium"
      style={{
        background: active ? "white" : "transparent",
        color: active ? "#1C1C1E" : "inherit",
        boxShadow: active ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
      }}
    >
      {children}
    </button>
  );
}

// --- NetEase parse ---
async function tryNeteaseParse(input: string): Promise<Omit<PreviewRow, "selected" | "duplicate">[]> {
  const { parseNeteaseLink, getSongDetail, getPlaylistDetail, neteaseSongToParsed } = await import("../../lib/netease");

  const link = parseNeteaseLink(input);
  if (!link) {
    throw new Error("未能识别为网易云链接。请粘贴 song/playlist/album 等链接。");
  }

  const toRow = (p: Awaited<ReturnType<typeof neteaseSongToParsed>>) => ({
    name: p.name,
    artist: p.artist,
    album: p.album,
    durationSec: p.durationSec,
    language: "CN",
    neteaseSongId: p.neteaseSongId,
    shareUrl: p.shareUrl,
    coverUrl: p.coverUrl,
    isVip: p.isVip,
    scenes: [] as string[],
  });

  if (link.type === "song") {
    const s = await getSongDetail(link.id);
    return [toRow(neteaseSongToParsed(s))];
  }

  if (link.type === "playlist") {
    const { getPlaylistDetail } = await import("../../lib/netease");
    const pl = await getPlaylistDetail(link.id);
    if (!pl.tracks || pl.tracks.length === 0) {
      throw new Error("歌单为空或解析失败。");
    }
    return pl.tracks.map((t) => toRow(neteaseSongToParsed(t)));
  }

  if (link.type === "album") {
    const { getAlbumDetail } = await import("../../lib/netease");
    const al = await getAlbumDetail(link.id);
    return (al.tracks ?? []).map((t) => toRow(neteaseSongToParsed(t)));
  }

  throw new Error(`暂不支持 ${link.type} 类型链接。请粘贴歌曲或歌单链接。`);
}

// --- CSV parse (simple) ---
function parseCsv(text: string): Omit<PreviewRow, "selected" | "duplicate">[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  const rows: Omit<PreviewRow, "selected" | "duplicate">[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => (row[h] = cols[idx] ?? ""));
    if (!row["歌名"] || !row["艺人"]) continue;
    const lang = row["语言"] || "CN";
    rows.push({
      name: row["歌名"],
      artist: row["艺人"],
      album: row["专辑"] || undefined,
      durationSec: row["时长"] ? parseDuration(row["时长"]) : 0,
      language: lang,
      neteaseSongId: row["网易云歌曲ID"] || undefined,
      shareUrl: row["网易云链接"] || undefined,
      isVip: false,  // CSV import: unknown, assume non-VIP
      scenes: row["场景"] ? row["场景"].split(/[;,]/).map((s) => s.trim()).filter(Boolean) : [],
      notes: row["备注"] || undefined,
      importantLyrics: row["入心歌词"] || undefined,
    });
  }
  return rows;
}

function parseCsvLine(line: string): string[] {
  // Simple parser that respects double-quoted fields
  const result: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') {
        inQ = false;
      } else {
        cur += c;
      }
    } else {
      if (c === ",") {
        result.push(cur);
        cur = "";
      } else if (c === '"') {
        inQ = true;
      } else {
        cur += c;
      }
    }
  }
  result.push(cur);
  return result;
}

// =============================================================
// API status indicator (small colored dot + text)
// =============================================================
function ApiStatusIndicator({ connected }: { connected: boolean | null }) {
  if (connected === null) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#8E8E93" }} />
        <span className="opacity-60">检测中…</span>
      </span>
    );
  }
  if (connected) {
    return (
      <span className="inline-flex items-center gap-1.5" style={{ color: "#34C759" }}>
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#34C759" }} />
        <span className="font-medium">已连接</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5" style={{ color: "#FF9500" }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#FF9500" }} />
      <span>未连接</span>
    </span>
  );
}
