import { useEffect } from "react";

interface Props {
  onClose: () => void;
}

/**
 * Trackbox · 曲匣 — 关于窗口
 *
 * 显示软件基本信息 + 创作者署名。
 * 创作者：wancongLab（借助 OpenAI Codex 开发）
 */

const APP_VERSION = __APP_VERSION__;
const GITHUB_URL = "https://github.com/wancongLab";

async function openGithubProfile() {
  try {
    // 用系统浏览器打开；Tauri 没有浏览器模组时由下面的新窗口兜底。
    const { open } = await import("@tauri-apps/plugin-shell");
    await open(GITHUB_URL);
  } catch {
    window.open(GITHUB_URL, "_blank", "noopener,noreferrer");
  }
}

export function AboutModal({ onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.45)", zIndex: 2147483647 }}
      onClick={onClose}
    >
      <div
        className="w-[420px] rounded-2xl shadow-2xl overflow-hidden"
        style={{
          background: "var(--bg-primary, #F5F5F7)",
          backgroundColor: "var(--bg-primary, #F5F5F7)",
          opacity: 1,
          border: "1px solid rgba(120,120,128,0.25)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-col items-center pt-8 pb-4 px-6">
          <img
            src="/trackbox-logo@2x.png"
            alt="Trackbox"
            className="w-16 h-16 rounded-2xl"
            draggable={false}
            style={{ boxShadow: "0 12px 32px rgba(0,0,0,0.18)" }}
          />
          <div className="flex items-baseline gap-2 mt-4">
            <span className="text-[22px] font-semibold tracking-tight">Trackbox</span>
            <span className="text-[22px] font-semibold tracking-wide">曲匣</span>
          </div>
          <div
            className="text-[11px] mt-1.5 tracking-wide"
            style={{ color: "rgba(120,120,128,0.85)", letterSpacing: "0.06em" }}
          >
            Tracks by scene. Scenes by you.
          </div>
          <div
            className="mt-2 px-2.5 py-0.5 rounded-full text-[10px] font-mono"
            style={{ background: "var(--bg-subtle)", color: "rgba(120,120,128,0.85)" }}
          >
            v{APP_VERSION}
          </div>
        </div>

        {/* Divider */}
        <div style={{ borderTop: "1px solid rgba(120,120,128,0.12)" }} />

        {/* Creator info */}
        <div className="px-6 py-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider opacity-50 mb-3">
            关于作者
          </div>
          <div className="flex items-start gap-3 text-[13px] leading-relaxed">
            <span
              className="w-9 h-9 rounded-full flex items-center justify-center text-[14px] font-semibold flex-shrink-0 text-white"
              style={{ background: "linear-gradient(135deg, #FF3B30, #FF9500)" }}
            >
              WC
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                <span className="font-medium">wancongLab</span>
                <button
                  type="button"
                  onClick={openGithubProfile}
                  className="about-github-link"
                  title={`打开 GitHub 主页：${GITHUB_URL}`}
                  aria-label="在 GitHub 打开 wancongLab 的主页（https://github.com/wancongLab）"
                >
                  <svg
                    className="about-github-mark"
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
                  </svg>
                  <span>github.com/wancongLab</span>
                  <svg
                    className="external-arrow"
                    width="11"
                    height="11"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 3h7v7" />
                    <path d="M13 3 4 12" />
                  </svg>
                </button>
              </div>
              <div className="opacity-70 text-[12px] mt-0.5">
                本软件由 <strong>wancongLab</strong> 借助{" "}
                <strong>OpenAI Codex</strong> 协作开发完成。
              </div>
              <div className="opacity-60 text-[11px] mt-2 leading-relaxed">
                Trackbox 是一款为视频剪辑师量身打造的 BGM 个人曲库管理工具，
                按「使用场景」分类、标记高潮秒数、绑定本地文件，
                让你剪辑时不再为「找首合适的 BGM」而翻遍整个歌单。
              </div>
            </div>
          </div>
        </div>

        {/* Tech stack */}
        <div className="px-6 pb-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider opacity-50 mb-2">
            技术栈
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["Tauri 2", "React 18", "TypeScript", "Vite", "Zustand", "Tailwind"].map((t) => (
              <span
                key={t}
                className="text-[11px] px-2 py-0.5 rounded"
                style={{ background: "var(--bg-subtle)", color: "inherit" }}
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3 flex items-center justify-between"
          style={{ borderTop: "1px solid rgba(120,120,128,0.12)" }}
        >
          <div className="text-[11px] opacity-60">
            © 2026 wancongLab · Made with Codex
          </div>
          <button
            onClick={onClose}
            className="h-8 px-4 text-[13px] rounded-md text-white"
            style={{ background: "#007AFF" }}
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
