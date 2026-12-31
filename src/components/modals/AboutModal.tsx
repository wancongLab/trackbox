import { useEffect } from "react";

interface Props {
  onClose: () => void;
  onOpenSupport: () => void;
}

/**
 * Trackbox · 曲匣 — 关于窗口
 *
 * 显示软件基本信息、创作者署名与 DeepSeek Harness 协作致谢。
 * 创作者：wancongLab。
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

export function AboutModal({ onClose, onOpenSupport }: Props) {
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
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        className="about-modal w-[460px] max-w-[calc(100vw-32px)] max-h-[calc(100vh-32px)] overflow-y-auto rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start gap-4 px-6 pb-5 pt-6">
          <img
            src="/trackbox-logo@2x.png"
            alt=""
            className="about-logo h-[50px] w-[50px] flex-none rounded-[14px]"
            draggable={false}
          />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="about-title"
                  className="about-brand-title text-[20px] font-semibold leading-none tracking-tight"
                >
                  Trackbox <span className="about-brand-cn">曲匣</span>
                </h2>
                <div className="about-tagline mt-2">Tracks by scene. Scenes by you.</div>
              </div>
              <span className="about-version flex-none">v{APP_VERSION}</span>
            </div>
          </div>
        </div>

        {/* Divider */}
        <div className="about-divider" />

        {/* Creator info */}
        <div className="px-6 py-5">
          <h3 className="about-section-heading">关于作者</h3>
          <div className="mt-3 flex items-center gap-4">
            <img
              src="/about/wanconglab-avatar.jpg"
              alt="wancongLab 的 GitHub 头像"
              width={64}
              height={64}
              className="about-avatar"
              draggable={false}
            />
            <div className="min-w-0">
              <div className="about-author-name">wancongLab</div>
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
          </div>
          <p className="about-author-bio">
            <span className="about-bio-sentence">
              Trackbox 是一款为视频剪辑师量身打造的 BGM 个人曲库管理工具。
            </span>
            <span className="about-bio-sentence">
              按「使用场景」分类、标记高潮秒数、绑定本地文件，让你剪辑时不再为「找首合适的 BGM」而翻遍整个歌单。
            </span>
          </p>
        </div>

        {/* Tech stack */}
        <div className="px-6 pb-5">
          <h3 className="about-section-heading">技术栈</h3>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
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

        {/* DeepSeek Harness acknowledgment */}
        <div className="px-6 pb-5">
          <section className="about-deepseek" aria-labelledby="about-deepseek-title">
            <div className="about-deepseek-head">
              <span className="about-deepseek-mark">
                <img
                  src="/about/deepseek-whale.svg"
                  alt="DeepSeek 标志"
                  width={30}
                  height={30}
                  draggable={false}
                />
              </span>
              <div className="min-w-0">
                <h3 id="about-deepseek-title" className="about-deepseek-title">
                  协助开发：DeepSeek Harness
                </h3>
              </div>
            </div>
            <p className="about-deepseek-copy">
              感谢 DeepSeek Harness，让我们每个人有想法都能实现。
            </p>
            <p className="about-deepseek-pledge">
              永远支持 DeepSeek Harness，为国产模型坚守。
            </p>
          </section>
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3 flex items-center justify-between"
          style={{ borderTop: "1px solid rgba(120,120,128,0.12)" }}
        >
          <div className="about-footer-note">© 2026 wancongLab</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenSupport}
              className="about-support-link h-8 px-3 text-[12px] font-medium rounded-md"
              title="打开支持曲匣页面"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1.1-1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z" />
              </svg>
              支持曲匣
            </button>
            <button
              onClick={onClose}
              className="h-8 px-3 text-[13px] rounded-md"
              style={{ background: "var(--bg-subtle)", color: "inherit" }}
            >
              关闭
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
