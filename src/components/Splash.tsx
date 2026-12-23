import { useEffect, useState } from "react";
import { useSongsStore } from "../store/songs";

/**
 * v19.3 → v0.1.0: 启动页 — 显示 logo + slogan，最少停留 300ms 后再消失
 * 设计原因：数据加载很快（< 100ms），不强制最短停留时间会闪一下就消失
 * 看起来像加载失败；300ms 是「足够看到 logo 又不显得拖沓」的折中
 */
const MIN_DISPLAY_MS = 500;

export function Splash() {
  const initialized = useSongsStore((s) => s.initialized);
  const mountedAtRef = useState(() => Date.now())[0];
  // visible 控制实际渲染；initialized 是 store 信号；二者配合实现最少停留
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!initialized) return; // 还在加载，保持显示
    const elapsed = Date.now() - mountedAtRef;
    const remaining = Math.max(0, MIN_DISPLAY_MS - elapsed);
    if (remaining === 0) {
      setVisible(false);
    } else {
      const t = setTimeout(() => setVisible(false), remaining);
      return () => clearTimeout(t);
    }
  }, [initialized, mountedAtRef]);

  if (!visible) return null;

  return (
    <div
      className="flex flex-col items-center justify-center"
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--bg-primary)",
        backgroundImage:
          "radial-gradient(ellipse at center top, rgba(255,59,48,0.10), transparent 60%)",
        zIndex: 9999,
        pointerEvents: "none",
      }}
    >
      <div className="flex flex-col items-center gap-5">
        <img
          src="/trackbox-logo@2x.png"
          alt="Trackbox"
          className="w-24 h-24 rounded-2xl"
          draggable={false}
          style={{ boxShadow: "0 20px 50px rgba(0,0,0,0.25)" }}
        />
        <div className="flex flex-col items-center">
          <div className="flex items-baseline gap-2">
            <span className="text-[28px] font-semibold tracking-tight">Trackbox</span>
            <span className="text-[28px] font-semibold tracking-wide">曲匣</span>
          </div>
          <div
            className="text-[12px] mt-2 tracking-wide"
            style={{ color: "rgba(120,120,128,0.85)", letterSpacing: "0.06em" }}
          >
            Tracks by scene. Scenes by you.
          </div>
        </div>
        <div
          className="mt-4 w-7 h-7 rounded-full border-2 animate-spin"
          style={{
            borderColor: "rgba(120,120,128,0.18)",
            borderTopColor: "#FF3B30",
          }}
        />
      </div>
    </div>
  );
}
