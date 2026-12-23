import { useEffect, useRef, useState } from "react";
import { useSongsStore } from "../../store/songs";
import { ConfirmDialog } from "./ConfirmDialog";

interface Props {
  sceneKey: string;
  sceneName: string;
  position: { x: number; y: number };
  onClose: () => void;
}

const PRESET_COLORS = [
  "#FF3B30", "#FF9500", "#FFCC00", "#34C759",
  "#00C7BE", "#30B0C7", "#007AFF", "#5856D6",
  "#AF52DE", "#FF2D55", "#A2845E", "#8E8E93",
];

/**
 * 场景右键菜单（v0.1.1）
 * - 删除了「合并到」功能（用 window.confirm，被 Tauri ACL 拦截）
 * - 删除改为 in-app ConfirmDialog，避免任何 confirm/alert/prompt 调用
 *   （Tauri 默认 ACL 不允许 plugin:dialog|confirm|ask，会抛"未处理的 Promise 异常"）
 * 保留：重命名 / 改色 / 删除
 */
export function SceneContextMenu({ sceneKey, sceneName, position, onClose }: Props) {
  const updateScene = useSongsStore((s) => s.updateScene);
  const removeScene = useSongsStore((s) => s.removeScene);

  const [mode, setMode] = useState<"menu" | "rename" | "color">("menu");
  const [newName, setNewName] = useState(sceneName);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (mode === "rename") {
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [mode]);

  const onRename = () => {
    if (newName.trim() && newName.trim() !== sceneName) {
      updateScene(sceneKey, { name: newName.trim() });
    }
    onClose();
  };

  const onDeleteClick = () => {
    // v0.1.1: 不用 window.confirm（被 ACL 拦截），弹 in-app ConfirmDialog
    // 注意：不能先 onClose() — 那会 unmount 当前组件，setConfirmDelete 永远不会渲染
    // 改为 ConfirmDialog 在菜单上方叠加渲染（z-50 > z-40），用户点确认/取消后再关菜单
    setConfirmDelete(true);
  };

  const onConfirmDelete = () => {
    removeScene(sceneKey);
    setConfirmDelete(false);
    onClose();
  };

  const onCancelDelete = () => {
    // 取消只关 ConfirmDialog，菜单保持打开
    setConfirmDelete(false);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        onContextMenu={(e) => { e.preventDefault(); onClose(); }}
      >
        <div
          className="absolute rounded-xl shadow-2xl overflow-hidden text-[13px]"
          style={{
            left: position.x,
            top: position.y,
            background: "var(--bg-primary)",
            minWidth: mode === "color" ? 200 : 160,
            border: "1px solid rgba(120,120,128,0.2)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {mode === "menu" && (
            <>
              <button
                onClick={() => setMode("rename")}
                className="w-full text-left px-3 py-2 hover:opacity-70"
              >
                重命名
              </button>
              <button
                onClick={() => setMode("color")}
                className="w-full text-left px-3 py-2 hover:opacity-70"
              >
                改色
              </button>
              <div style={{ borderTop: "1px solid rgba(120,120,128,0.16)" }} />
              <button
                onClick={onDeleteClick}
                className="w-full text-left px-3 py-2 hover:opacity-70"
                style={{ color: "#FF3B30" }}
              >
                删除场景
              </button>
            </>
          )}

          {mode === "rename" && (
            <div className="p-3">
              <div className="text-[11px] opacity-50 mb-2">新名称</div>
              <input
                ref={inputRef}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onRename();
                  if (e.key === "Escape") onClose();
                }}
                className="w-full h-8 px-2 rounded outline-none text-[13px]"
                style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
              />
              <div className="flex gap-2 mt-3 justify-end">
                <button onClick={onClose} className="h-7 px-3 text-[12px] rounded" style={{ background: "var(--bg-subtle)" }}>
                  取消
                </button>
                <button onClick={onRename} className="h-7 px-3 text-[12px] rounded text-white" style={{ background: "#007AFF" }}>
                  保存
                </button>
              </div>
            </div>
          )}

          {mode === "color" && (
            <div className="p-3">
              <div className="text-[11px] opacity-50 mb-2">选择颜色</div>
              <div className="grid grid-cols-6 gap-2">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => {
                      updateScene(sceneKey, { color: c });
                      onClose();
                    }}
                    className="w-7 h-7 rounded-full transition-transform hover:scale-110"
                    style={{ background: c }}
                    title={c}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title="删除场景"
          message={`确定删除场景「${sceneName}」吗？\n这将从所有歌曲中移除该标签。`}
          confirmText="删除"
          danger
          onConfirm={onConfirmDelete}
          onCancel={onCancelDelete}
        />
      )}
    </>
  );
}
