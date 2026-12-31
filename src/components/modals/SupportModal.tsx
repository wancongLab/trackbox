import { useEffect, useRef } from "react";

interface Props {
  onClose: () => void;
  onBack: () => void;
}

const SUPPORT_CARDS = [
  {
    key: "wechat",
    index: "01",
    platform: "微信支付 · 一杯咖啡",
    title: "请我喝杯咖啡",
    copy: "给下一次打磨曲匣，添一点熬夜的底气。",
    scan: "微信扫一扫",
    image: "/support/wechat.png",
    alt: "微信收款码：请我喝杯咖啡",
  },
  {
    key: "alipay",
    index: "02",
    platform: "支付宝 · 一杯奶茶",
    title: "请我喝杯奶茶",
    copy: "让那些细小的改进，多一点甜。",
    scan: "支付宝扫一扫",
    image: "/support/alipay.png",
    alt: "支付宝收款码：请我喝杯奶茶",
  },
] as const;

function HeartGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1.1-1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z" />
    </svg>
  );
}

function QrGlyph() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM18 18h3v3h-3zM21 14v1M14 21h1" />
    </svg>
  );
}

export function SupportModal({ onClose, onBack }: Props) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(18,14,12,0.44)", backdropFilter: "blur(5px)" }}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-title"
        aria-describedby="support-lead"
        className="support-modal modal-pop max-h-[90vh] w-[680px] max-w-[calc(100vw-32px)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="support-body px-8 pb-5 pt-6">
          <div className="flex items-center justify-between">
            <span className="support-eyebrow">
              <HeartGlyph />
              支持曲匣
            </span>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              className="support-close"
              aria-label="关闭支持曲匣"
              title="关闭 (Esc)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          <h2 id="support-title" className="support-title mt-4">
            如果它帮你找到了
            <br />
            <em>合适的那一首。</em>
          </h2>
          <p id="support-lead" className="support-lead mt-2.5">
            <span className="support-lead-line">曲匣免费使用，没有广告，也不需要登录。</span>
            <span className="support-lead-line">如果它曾帮你少翻一会儿歌单，欢迎请开发者喝杯咖啡或奶茶。</span>
          </p>

          <div className="support-grid mt-4">
            {SUPPORT_CARDS.map((card) => (
              <article key={card.key} className={`support-card support-card--${card.key}`}>
                <div className="support-card-head">
                  <span className="support-card-platform">{card.platform}</span>
                  <span className="support-card-index" aria-hidden="true">{card.index}</span>
                </div>
                <h3 className="support-card-title">{card.title}</h3>
                <p className="support-card-copy">{card.copy}</p>
                <div className="support-qr-frame">
                  <img src={card.image} alt={card.alt} draggable={false} />
                </div>
                <div className="support-scan">
                  <QrGlyph />
                  <span>{card.scan}</span>
                  <span className="support-scan-dot" aria-hidden="true">·</span>
                  <span>金额随心</span>
                </div>
              </article>
            ))}
          </div>

          <div className="support-reassurance mt-3.5">
            <span className="support-reassurance-icon"><HeartGlyph size={14} /></span>
            <div>
              <p className="support-reassurance-title">支持是心意，不是解锁条件。</p>
              <p className="support-reassurance-copy">
                打赏完全自愿。曲匣的全部功能不会因此改变，曲库和备注仍只保存在这台电脑上。
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4">
            <button type="button" onClick={onBack} className="support-back-link">
              <span aria-hidden="true">←</span>
              返回关于
            </button>
            <span className="support-footnote">谢谢你把它用得认真。</span>
          </div>
        </div>
      </section>
    </div>
  );
}
