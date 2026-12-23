import { useState, useEffect, useRef } from "react";
import { useSongsStore } from "../../store/songs";
import {
  DEFAULT_LOCAL_API,
  getApiConfig,
  saveApiConfig,
  type ApiConfig,
} from "../../lib/apiConfig";

interface Props {
  onClose: () => void;
}

type Tab = "appearance" | "languages" | "data-source";

export function SettingsModal({ onClose }: Props) {
  const theme = useSongsStore((s) => s.theme);
  const setTheme = useSongsStore((s) => s.setTheme);
  const languages = useSongsStore((s) => s.languages);
  const addLanguage = useSongsStore((s) => s.addLanguage);
  const removeLanguage = useSongsStore((s) => s.removeLanguage);
  const renameLanguage = useSongsStore((s) => s.renameLanguage);

  const [activeTab, setActiveTab] = useState<Tab>("appearance");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={onClose}
    >
      <div
        className="modal-pop w-[600px] max-h-[80vh] rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: "var(--bg-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b" style={{ borderColor: "rgba(120,120,128,0.16)" }}>
          <h2 className="text-[18px] font-semibold">设置</h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
            style={{ background: "var(--bg-subtle)" }}
          >
            ×
          </button>
        </div>

        {/* Tabs */}
        <div
          className="flex gap-1 p-1 mx-5 mt-3 rounded-lg"
          style={{ background: "var(--bg-subtle)" }}
        >
          <TabButton active={activeTab === "appearance"} onClick={() => setActiveTab("appearance")}>
            外观
          </TabButton>
          <TabButton active={activeTab === "languages"} onClick={() => setActiveTab("languages")}>
            语言
          </TabButton>
          <TabButton active={activeTab === "data-source"} onClick={() => setActiveTab("data-source")}>
            数据源
          </TabButton>
        </div>

        <div className="p-5 overflow-y-auto" style={{ maxHeight: "calc(80vh - 130px)" }}>
          {activeTab === "appearance" && <AppearanceTab theme={theme} setTheme={setTheme} />}
          {activeTab === "languages" && (
            <LanguagesTab
              languages={languages}
              onAdd={addLanguage}
              onRemove={removeLanguage}
              onRename={renameLanguage}
            />
          )}
          {activeTab === "data-source" && <DataSourceTab />}
        </div>
      </div>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="flex-1 h-8 rounded-md text-[13px] font-medium transition-all"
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

// =============================================================
// Appearance Tab
// =============================================================

function AppearanceTab({ theme, setTheme }: { theme: "light" | "dark" | "system"; setTheme: (t: any) => void }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold mb-1">主题</h3>
      <p className="text-[12px] opacity-60 mb-4">选择 Trackbox 的外观风格</p>
      <div className="grid grid-cols-3 gap-3">
        <ThemeOption
          active={theme === "light"}
          onClick={() => setTheme("light")}
          icon="浅色"
          label="浅色"
          previewBg="#FFFFFF"
          previewFg="#1C1C1E"
        />
        <ThemeOption
          active={theme === "dark"}
          onClick={() => setTheme("dark")}
          icon="深色"
          label="深色"
          previewBg="#141417"
          previewFg="#EBEBF5"
        />
        <ThemeOption
          active={theme === "system"}
          onClick={() => setTheme("system")}
          icon="自动"
          label="跟随系统"
          previewBg="linear-gradient(90deg, #FFFFFF 50%, #141417 50%)"
          previewFg="#1C1C1E"
        />
      </div>
    </div>
  );
}

function ThemeOption({ active, onClick, icon, label, previewBg, previewFg }: any) {
  return (
    <button
      onClick={onClick}
      className="p-3 rounded-xl text-left transition-all hover:scale-[1.02]"
      style={{
        background: active ? "rgba(255,59,48,0.08)" : "white",
        border: active ? "2px solid #FF3B30" : "2px solid transparent",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}
    >
      <div
        className="h-16 rounded-lg mb-2 flex items-center justify-center text-[20px]"
        style={{ background: previewBg, color: previewFg }}
      >
        {icon}
      </div>
      <div className="text-[13px] font-medium">{label}</div>
    </button>
  );
}

// =============================================================
// Languages Tab
// =============================================================

function LanguagesTab({ languages, onAdd, onRemove, onRename }: any) {
  const [newKey, setNewKey] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");

  const handleAdd = () => {
    if (newKey.trim() && newLabel.trim()) {
      onAdd(newKey.trim(), newLabel.trim());
      setNewKey("");
      setNewLabel("");
    }
  };

  return (
    <div>
      <h3 className="text-[13px] font-semibold mb-1">语言列表</h3>
      <p className="text-[12px] opacity-60 mb-4">
        管理录入歌曲时可用的语言选项。常见的只需「中文 / 英文」两项即可。
      </p>

      <div className="flex flex-col gap-2 mb-5">
        {languages.map((l: any) => (
          <div
            key={l.key}
            className="flex items-center gap-2 p-2.5 rounded-lg"
            style={{ background: "var(--bg-input)" }}
          >
            <span
              className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold"
              style={{ background: "var(--bg-subtle)", color: "inherit" }}
            >
              {l.key}
            </span>
            {editingKey === l.key ? (
              <input
                value={editingLabel}
                onChange={(e) => setEditingLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (editingLabel.trim()) onRename(l.key, editingLabel.trim());
                    setEditingKey(null);
                  }
                  if (e.key === "Escape") setEditingKey(null);
                }}
                autoFocus
                className="flex-1 h-7 px-2 rounded outline-none text-[13px]"
                style={{ background: "var(--bg-subtle)", color: "var(--fg-primary)" }}
              />
            ) : (
              <span className="flex-1 text-[13px]">{l.label}</span>
            )}
            {editingKey === l.key ? (
              <button
                onClick={() => {
                  if (editingLabel.trim()) onRename(l.key, editingLabel.trim());
                  setEditingKey(null);
                }}
                className="h-7 px-3 text-[12px] rounded text-white"
                style={{ background: "#007AFF" }}
              >
                保存
              </button>
            ) : (
              <button
                onClick={() => {
                  setEditingKey(l.key);
                  setEditingLabel(l.label);
                }}
                className="h-7 w-7 rounded-full hover:opacity-70 flex items-center justify-center"
                style={{ background: "rgba(120,120,128,0.12)" }}
                title="编辑"
              >
                {/* 铅笔 SVG 图标（不依赖 emoji） */}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </button>
            )}
            <button
              onClick={() => onRemove(l.key)}
              className="h-7 w-7 rounded-full hover:opacity-70"
              style={{ background: "rgba(255,59,48,0.12)", color: "#FF3B30" }}
              title="删除"
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      <h4 className="text-[12px] font-semibold mb-2 opacity-70">添加语言</h4>
      <div className="flex gap-2">
        <input
          value={newKey}
          onChange={(e) => setNewKey(e.target.value.toUpperCase().slice(0, 4))}
          placeholder="代码 (如 JP)"
          className="w-24 h-9 px-3 rounded-lg outline-none text-[13px] font-mono"
          style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
        />
        <input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleAdd();
          }}
          placeholder="显示名 (如 日文)"
          className="flex-1 h-9 px-3 rounded-lg outline-none text-[13px]"
          style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
        />
        <button
          onClick={handleAdd}
          disabled={!newKey.trim() || !newLabel.trim()}
          className="h-9 px-4 text-[13px] rounded-lg text-white disabled:opacity-40"
          style={{ background: "#FF3B30" }}
        >
          添加
        </button>
      </div>
    </div>
  );
}

// =============================================================
// Data Source Tab
// =============================================================

function DataSourceTab() {
  const initial = getApiConfig();
  const [mode, setMode] = useState<ApiConfig["mode"]>(initial.mode);
  const [customUrl, setCustomUrl] = useState(initial.customUrl);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; ms: number; error?: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSave = async () => {
    if (mode === "custom") {
      const trimmed = customUrl.trim();
      if (!trimmed) {
        inputRef.current?.focus();
        return;
      }
      if (!/^https?:\/\//i.test(trimmed)) {
        setTestResult({ ok: false, ms: 0, error: "URL 必须以 http:// 或 https:// 开头" });
        inputRef.current?.focus();
        return;
      }
    }
    saveApiConfig({ mode, customUrl, baseUrl: "" });
    // Push to backend so subsequent calls use the new base immediately
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const finalUrl =
        mode === "local"
          ? DEFAULT_LOCAL_API
          : customUrl.trim().replace(/\/+$/, "");
      await invoke("set_api_base", { url: finalUrl });
    } catch (e) {
      console.warn("set_api_base failed:", e);
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const { ping } = await import("../../lib/netease");
      const r = await ping();
      setTestResult({
        ok: r.ok,
        ms: r.elapsedMs,
        error: r.error ?? undefined,
      });
    } catch (e: any) {
      setTestResult({ ok: false, ms: 0, error: String(e?.message ?? e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div>
      <h3 className="text-[13px] font-semibold mb-1">网易云音乐 API 数据源</h3>
      <p className="text-[12px] opacity-60 mb-4 leading-relaxed">
        Trackbox 默认连接本机的 Netease_url 服务，请保持服务运行。首次使用请先在「帮助」中查看安装与启动步骤。
      </p>

      <div className="flex flex-col gap-2.5 mb-5">
        <SourceOption
          active={mode === "local"}
          onClick={() => setMode("local")}
          iconType="server"
          title="本地服务（推荐）"
          desc="连接本机 Netease_url，默认 127.0.0.1:5001；需先安装并启动该服务"
          url={DEFAULT_LOCAL_API}
        />
        <SourceOption
          active={mode === "custom"}
          onClick={() => {
            setMode("custom");
            setTimeout(() => inputRef.current?.focus(), 50);
          }}
          iconType="server"
          title="自定义地址"
          desc="使用其它地址的 Netease_url 兼容服务"
          url={mode === "custom" ? customUrl || "未填写" : ""}
        />
      </div>

      {mode === "custom" && (
        <div className="mb-4">
          <label className="block text-[12px] opacity-70 mb-1">
            API 根地址
          </label>
          <div className="flex gap-2">
            <input
              ref={inputRef}
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave();
              }}
              placeholder="http://127.0.0.1:5001"
              className="flex-1 h-9 px-3 rounded-lg outline-none text-[13px] font-mono"
              style={{
                background: "var(--bg-input)",
                color: "var(--fg-primary)",
                border: "1px solid rgba(120,120,128,0.16)",
              }}
            />
            <button
              onClick={() => setCustomUrl("")}
              disabled={!customUrl}
              className="h-9 px-3 text-[12px] rounded-lg disabled:opacity-40"
              style={{ background: "var(--bg-subtle)" }}
              title="清空"
            >
              清空
            </button>
          </div>
          <p className="text-[11px] opacity-60 mt-1.5 leading-relaxed">
            默认是 <code className="font-mono">http://127.0.0.1:5001</code>。仅当你改了本地服务的端口或部署到其它机器时才需要改这里。
          </p>
        </div>
      )}

      <div className="flex items-center gap-2 mb-3">
        <button
          onClick={handleSave}
          className="h-9 px-4 text-[13px] rounded-lg text-white transition-all"
          style={{ background: saved ? "#34C759" : "#FF3B30" }}
        >
          {saved ? "✓ 已保存" : "保存"}
        </button>
        <button
          onClick={handleTest}
          disabled={testing}
          className="h-9 px-4 text-[13px] rounded-lg disabled:opacity-40"
          style={{ background: "var(--bg-subtle)" }}
        >
          {testing ? "检测中…" : "测试连接"}
        </button>
        {testResult && (
          <span
            className="text-[12px] ml-1"
            style={{ color: testResult.ok ? "#34C759" : "#FF9500" }}
          >
            {testResult.ok
              ? `✓ 已连接 (${testResult.ms}ms)`
              : `⚠ 无法连接${testResult.error ? " · " + truncate(testResult.error, 60) : ""}`}
          </span>
        )}
      </div>

      <p className="mt-4 text-[11px] opacity-60 leading-relaxed">
        首次使用还没安装服务？打开「帮助 → 网易云 API 配置」，里面有 GitHub 地址、安装依赖和启动步骤。
      </p>
    </div>
  );
}

function SourceOption({
  active, onClick, iconType, title, desc, url,
}: {
  active: boolean;
  onClick: () => void;
  iconType: "cloud" | "server";
  title: string;
  desc: string;
  url: string;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-start gap-3 p-3 rounded-xl text-left transition-all"
      style={{
        background: active ? "rgba(255,59,48,0.06)" : "var(--bg-input)",
        border: active ? "1.5px solid #FF3B30" : "1.5px solid transparent",
      }}
    >
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ background: active ? "#FF3B30" : "rgba(120,120,128,0.16)", color: active ? "white" : "inherit" }}
      >
        {iconType === "cloud" ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="3" width="20" height="8" rx="2" ry="2" />
            <line x1="2" y1="11" x2="22" y2="11" />
            <circle cx="6" cy="19" r="2" />
            <circle cx="18" cy="19" r="2" />
            <path d="M8 19h8" />
          </svg>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-[13px] font-medium">{title}</span>
          {active && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded font-medium"
              style={{ background: "#FF3B30", color: "white" }}
            >
              当前
            </span>
          )}
        </div>
        <p className="text-[11px] opacity-70 leading-relaxed">{desc}</p>
        {url && (
          <code
            className="block mt-1.5 text-[10px] font-mono opacity-60 truncate"
            style={{ background: "rgba(0,0,0,0.05)", padding: "2px 6px", borderRadius: 4 }}
          >
            {url}
          </code>
        )}
      </div>
    </button>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n) + "…" : s;
}
