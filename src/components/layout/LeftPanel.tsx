import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useSongsStore } from "../../store/songs";
import { ConfirmDialog } from "../modals/ConfirmDialog";
import { PromptDialog } from "../modals/PromptDialog";
import { SceneContextMenu } from "../modals/SceneContextMenu";
import { RangeSlider } from "../ui/RangeSlider";
import type { StructureScene } from "../../types";
import { makeKey } from "../../types";
import { StructureContextMenu } from "../modals/StructureContextMenu";
import type { DropPosition } from "../../lib/reorder";
import { setChipDragActive } from "../../lib/dropZones";


type SortKind = "scene" | "structure";
type DragItem = { kind: SortKind; key: string };
type DropMarker = DragItem & { position: DropPosition };
type PointerPress = {
  kind: SortKind;
  key: string;
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
};


export function LeftPanel() {
  const filterUsage = useSongsStore((s) => s.filterUsage);
  const setFilterUsage = useSongsStore((s) => s.setFilterUsage);
  const [newScenePrompt, setNewScenePrompt] = useState<{ open: boolean; renameKey?: string }>({ open: false });
  const [deleteSceneKey, setDeleteSceneKey] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ key: string; name: string; x: number; y: number } | null>(null);
  // v0.1.1: 「推荐使用」板块的右键菜单 + 新建 prompt
  const [structContextMenu, setStructContextMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const [newStructPrompt, setNewStructPrompt] = useState(false);
  const scenes = useSongsStore((s) => s.scenes);
  const languages = useSongsStore((s) => s.languages);
  const updateScene = useSongsStore((s) => s.updateScene);
  const mergeScene = useSongsStore((s) => s.mergeScene);
  const structureScenes = useSongsStore((s) => s.structureScenes);
  const addStructureScene = useSongsStore((s) => s.addStructureScene);
  const filterScenes = useSongsStore((s) => s.filterScenes);
  const setFilterScenes = useSongsStore((s) => s.setFilterScenes);
  const filterLanguages = useSongsStore((s) => s.filterLanguages);
  const filterStructures = useSongsStore((s) => s.filterStructures);
  const setFilterStructures = useSongsStore((s) => s.setFilterStructures);
  const setFilterLanguages = useSongsStore((s) => s.setFilterLanguages);
  const filterDuration = useSongsStore((s) => s.filterDuration);
  const setFilterDuration = useSongsStore((s) => s.setFilterDuration);
  const upsertScene = useSongsStore((s) => s.upsertScene);
  const removeScene = useSongsStore((s) => s.removeScene);
  const reorderScene = useSongsStore((s) => s.reorderScene);
  const reorderStructureScene = useSongsStore((s) => s.reorderStructureScene);
  const [dragItem, setDragItem] = useState<DragItem | null>(null);
  const [dropMarker, setDropMarker] = useState<DropMarker | null>(null);
  const pressRef = useRef<PointerPress | null>(null);
  const suppressClickRef = useRef(false);

  const toggleSceneFilter = (key: string) => {
    if (filterScenes.includes(key)) {
      setFilterScenes(filterScenes.filter((k) => k !== key));
    } else {
      setFilterScenes([...filterScenes, key]);
    }
  };

  const toggleLang = (lang: string) => {
    if (filterLanguages.includes(lang)) {
      setFilterLanguages(filterLanguages.filter((l) => l !== lang));
    } else {
      setFilterLanguages([...filterLanguages, lang]);
    }
  };

  const toggleStructure = (key: string) => {
    if (filterStructures.includes(key)) {
      setFilterStructures(filterStructures.filter((x) => x !== key));
    } else {
      setFilterStructures([...filterStructures, key]);
    }
  };

  const handleAddScene = () => {
    setNewScenePrompt({ open: true });
  };

  const handleRenameScene = (oldKey: string) => {
    const scene = scenes.find((s) => s.key === oldKey);
    if (!scene) return;
    setNewScenePrompt({ open: true, renameKey: oldKey });
  };

  const [minSec, maxSec] = filterDuration;
  const hasDurationFilter = minSec > 0 || maxSec < 600;
  const activeFilterCount =
    filterScenes.length +
    filterStructures.length +
    filterLanguages.length +
    (filterUsage !== "all" ? 1 : 0) +
    (hasDurationFilter ? 1 : 0);

  const dropPositionAt = (element: HTMLElement, clientX: number): DropPosition => {
    const rect = element.getBoundingClientRect();
    return clientX >= rect.left + rect.width / 2 ? "after" : "before";
  };

  // Tauri's WKWebView has never started native HTML5 drags from these
  // buttons reliably (a real mouse drag did nothing). Use pointer events as
  // the single source of truth; the same path also works for touch/stylus.
  const startChipPointer = (
    kind: SortKind,
    key: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (!event.isPrimary || event.button !== 0) return;
    pressRef.current = {
      kind,
      key,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
  };

  const chipAtPoint = (clientX: number, clientY: number) => {
    const hit = document.elementFromPoint(clientX, clientY);
    const chip = hit instanceof Element
      ? hit.closest<HTMLElement>("[data-reorder-kind][data-reorder-key]")
      : null;
    const kind = chip?.dataset.reorderKind;
    const key = chip?.dataset.reorderKey;
    if (!chip || !key || (kind !== "scene" && kind !== "structure")) return null;
    return { chip, kind: kind as SortKind, key };
  };

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;

      if (!press.active) {
        if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) < 6) return;
        press.active = true;
        setDragItem({ kind: press.kind, key: press.key });
        setDropMarker(null);
        setChipDragActive(true);
      }

      event.preventDefault();
      const target = chipAtPoint(event.clientX, event.clientY);
      if (!target || target.kind !== press.kind || target.key === press.key) {
        setDropMarker(null);
        return;
      }
      const position = dropPositionAt(target.chip, event.clientX);
      setDropMarker((current) =>
        current &&
        current.kind === target.kind &&
        current.key === target.key &&
        current.position === position
          ? current
          : { kind: target.kind, key: target.key, position },
      );
    };

    const clearPointerDrag = () => {
      pressRef.current = null;
      setDragItem(null);
      setDropMarker(null);
      setChipDragActive(false);
    };

    const onPointerUp = (event: PointerEvent) => {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      if (press.active) {
        event.preventDefault();
        const target = chipAtPoint(event.clientX, event.clientY);
        if (target && target.kind === press.kind && target.key !== press.key) {
          const position = dropPositionAt(target.chip, event.clientX);
          if (press.kind === "scene") {
            reorderScene(press.key, target.key, position);
          } else {
            reorderStructureScene(press.key, target.key, position);
          }
        }
        // A pointerup on a chip is followed by click; a completed drag must
        // never silently toggle the filter as well.
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 100);
      }
      clearPointerDrag();
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (pressRef.current?.pointerId === event.pointerId) clearPointerDrag();
    };
    const onWindowBlur = () => clearPointerDrag();
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("blur", onWindowBlur);
      setChipDragActive(false);
    };
  }, [reorderScene, reorderStructureScene]);

  const reorderChipWithKeyboard = (
    kind: SortKind,
    key: string,
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    if (!event.altKey) return;
    const step = event.key === "ArrowLeft" || event.key === "ArrowUp"
      ? -1
      : event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const items = kind === "scene" ? scenes : structureScenes;
    const index = items.findIndex((item) => item.key === key);
    const target = items[index + step];
    if (index < 0 || !target) return;
    const position: DropPosition = step > 0 ? "after" : "before";
    if (kind === "scene") {
      reorderScene(key, target.key, position);
    } else {
      reorderStructureScene(key, target.key, position);
    }
  };

  return (
    <aside data-zone="left-panel" className="trackbox-sidebar w-[272px] flex-shrink-0 h-full overflow-y-auto">
      <div className="px-5 pt-5 pb-6">
        {/* v0.1.7：左栏是一张完整的暖纸索引，不再是等重小窗口的堆叠；
            深棕 active 墨块统一所有选中态，场景色只留一颗小色点。 */}
        <div className="sidebar-masthead">
          <div>
            <h2 className="sidebar-title">曲库索引</h2>
          </div>
          <span
            className="sidebar-status"
            data-active={activeFilterCount > 0 ? "true" : "false"}
            aria-live="polite"
          >
            {activeFilterCount > 0 ? `已启用 ${activeFilterCount} 项` : "全部歌曲"}
          </span>
        </div>

        <SidebarSection
          title="场景库"
          action={
            <button
              type="button"
              onClick={handleAddScene}
              className="sidebar-add"
              title="新建场景"
              aria-label="新建场景"
            >
              <span aria-hidden="true">+</span>
            </button>
          }
        >
          {scenes.length === 0 ? (
            <p className="sidebar-empty">还没有场景，点右上角「+」创建第一个。</p>
          ) : (
            <div className="sidebar-chip-grid">
              {scenes.map((sc) => {
                const active = filterScenes.includes(sc.key);
                const dragging = dragItem?.kind === "scene" && dragItem.key === sc.key;
                const dropPosition =
                  dropMarker?.kind === "scene" && dropMarker.key === sc.key
                    ? dropMarker.position
                    : undefined;
                return (
                  <button
                    type="button"
                    key={sc.key}
                    className="sidebar-chip"
                    data-reorder-kind="scene"
                    data-reorder-key={sc.key}
                    data-active={active ? "true" : "false"}
                    data-dragging={dragging ? "true" : undefined}
                    data-drop-position={dropPosition}
                    aria-pressed={active}
                    onClick={() => {
                      if (!suppressClickRef.current) toggleSceneFilter(sc.key);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ key: sc.key, name: sc.name, x: e.clientX, y: e.clientY });
                    }}
                    onDoubleClick={() => setNewScenePrompt({ open: true, renameKey: sc.key })}
                    onPointerDown={(e) => startChipPointer("scene", sc.key, e)}
                    onKeyDown={(e) => reorderChipWithKeyboard("scene", sc.key, e)}
                    title={`${sc.name} · 单击筛选 / 拖动排序 / 双击重命名 / 右键更多`}
                  >
                    <span
                      className="sidebar-swatch"
                      style={{ background: sc.color }}
                      aria-hidden="true"
                    />
                    <span>{sc.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </SidebarSection>

        {/* 推荐使用：从 store 读取，支持新建 / 右键菜单。和场景库共用同一套行高与选中态。 */}
        <SidebarSection
          title="推荐使用"
          action={
            <button
              type="button"
              onClick={() => setNewStructPrompt(true)}
              className="sidebar-add"
              title="新建结构标签"
              aria-label="新建结构标签"
            >
              <span aria-hidden="true">+</span>
            </button>
          }
        >
          {structureScenes.length === 0 ? (
            <p className="sidebar-empty">还没有结构标签，点右上角「+」添加开头 / 中间 / 结尾。</p>
          ) : (
            <div className="sidebar-chip-grid">
              {structureScenes.map((s) => {
                const active = filterStructures.includes(s.key);
                const dragging = dragItem?.kind === "structure" && dragItem.key === s.key;
                const dropPosition =
                  dropMarker?.kind === "structure" && dropMarker.key === s.key
                    ? dropMarker.position
                    : undefined;
                return (
                  <button
                    type="button"
                    key={s.key}
                    className="sidebar-chip"
                    data-reorder-kind="structure"
                    data-reorder-key={s.key}
                    data-active={active ? "true" : "false"}
                    data-dragging={dragging ? "true" : undefined}
                    data-drop-position={dropPosition}
                    aria-pressed={active}
                    onClick={() => {
                      if (!suppressClickRef.current) toggleStructure(s.key);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setStructContextMenu({ key: s.key, x: e.clientX, y: e.clientY });
                    }}
                    onDoubleClick={() => setStructContextMenu({ key: s.key, x: 200, y: 200 })}
                    onPointerDown={(e) => startChipPointer("structure", s.key, e)}
                    onKeyDown={(e) => reorderChipWithKeyboard("structure", s.key, e)}
                    title={`${s.label} · 单击筛选 / 拖动排序 / 双击编辑 / 右键更多`}
                  >
                    <span
                      className="sidebar-swatch"
                      style={{ background: s.color }}
                      aria-hidden="true"
                    />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </SidebarSection>

        {/* 时长 */}
        <SidebarSection title="时长">
          <RangeSlider
            min={0}
            max={600}
            step={30}
            value={filterDuration}
            onChange={setFilterDuration}
            formatValue={(v) => `${Math.floor(v / 60)}:${(v % 60).toString().padStart(2, "0")}`}
          />
        </SidebarSection>

        {/* 语言：保留原生 checkbox 语义，只换掉系统白框，让它融进纸面。 */}
        <SidebarSection title="语言">
          <div className="sidebar-choice-list">
            {languages.map((l) => {
              const active = filterLanguages.includes(l.key);
              return (
                <label
                  key={l.key}
                  className="sidebar-choice"
                  data-active={active ? "true" : "false"}
                >
                  <input
                    type="checkbox"
                    className="sidebar-input-sr"
                    checked={active}
                    onChange={() => toggleLang(l.key)}
                  />
                  <span className="sidebar-check-indicator" aria-hidden="true">
                    <CheckGlyph />
                  </span>
                  <span>{l.label}</span>
                </label>
              );
            })}
          </div>
        </SidebarSection>

        {/* 使用频率 */}
        <SidebarSection title="使用频率">
          <div className="sidebar-choice-list">
            {([
              { v: "all", l: "全部" },
              { v: "unused", l: "未使用过" },
              { v: "used", l: "被使用过" },
              { v: "frequent", l: "高频 (3+ 次)" },
            ] as const).map((opt) => {
              const active = filterUsage === opt.v;
              return (
                <label
                  key={opt.v}
                  className="sidebar-choice"
                  data-active={active ? "true" : "false"}
                >
                  <input
                    type="radio"
                    name="usage-filter"
                    className="sidebar-input-sr"
                    checked={active}
                    onChange={() => setFilterUsage(opt.v)}
                  />
                  <span className="sidebar-radio" aria-hidden="true" />
                  <span>{opt.l}</span>
                </label>
              );
            })}
          </div>
        </SidebarSection>

        <button
          type="button"
          onClick={() => useSongsStore.getState().resetFilters()}
          className="sidebar-reset"
          data-active={activeFilterCount > 0 ? "true" : "false"}
          disabled={activeFilterCount === 0}
          title={activeFilterCount > 0 ? "清空场景、推荐使用、时长、语言与频率筛选" : "当前没有启用筛选"}
        >
          <ResetGlyph />
          <span>重置全部筛选</span>
          {activeFilterCount > 0 && <span className="sidebar-reset-count">{activeFilterCount}</span>}
        </button>
      </div>

      {newScenePrompt.open && (
        <PromptDialog
          title={newScenePrompt.renameKey ? "重命名场景" : "新建场景"}
          placeholder="如：燃 / 抒情 / 旅行..."
          defaultValue={
            newScenePrompt.renameKey
              ? scenes.find((s) => s.key === newScenePrompt.renameKey)?.name ?? ""
              : ""
          }
          onConfirm={(name) => {
            if (newScenePrompt.renameKey) {
              // rename
              const allSongs = useSongsStore.getState().songs;
              const oldName = scenes.find((s) => s.key === newScenePrompt.renameKey)?.name;
              if (oldName) {
                useSongsStore.setState((s) => ({
                  scenes: s.scenes.map((sc) =>
                    sc.key === newScenePrompt.renameKey
                      ? { ...sc, name, key: name.trim().toLowerCase().replace(/\s+/g, "") }
                      : sc
                  ),
                  songs: s.songs.map((sg) => ({
                    ...sg,
                    scenes: sg.scenes.map((sc) => (sc === oldName ? name : sc)),
                  })),
                }));
              }
            } else {
              upsertScene(name);
            }
            setNewScenePrompt({ open: false });
          }}
          onCancel={() => setNewScenePrompt({ open: false })}
        />
      )}


      {contextMenu && (
        <SceneContextMenu
          sceneKey={contextMenu.key}
          sceneName={contextMenu.name}
          position={{ x: contextMenu.x, y: contextMenu.y }}
          onClose={() => setContextMenu(null)}
        />
      )}

      {structContextMenu && (
        <StructureContextMenu
          sceneKey={structContextMenu.key}
          position={{ x: structContextMenu.x, y: structContextMenu.y }}
          onClose={() => setStructContextMenu(null)}
        />
      )}

      {newStructPrompt && (
        <PromptDialog
          title="新建结构标签"
          placeholder="如：片头 / 过渡 / 尾声..."
          defaultValue=""
          onConfirm={(label) => {
            if (label.trim()) addStructureScene(label.trim());
            setNewStructPrompt(false);
          }}
          onCancel={() => setNewStructPrompt(false)}
        />
      )}
    </aside>
  );
}

function CheckGlyph({ className = "w-3 h-3" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3.2 8.4 3 3.1 6.6-6.9" />
    </svg>
  );
}

function ResetGlyph() {
  return (
    <svg
      className="sidebar-reset-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.2 5.6A5.6 5.6 0 1 1 2.8 9" />
      <path d="M3 2.4v3.3h3.3" />
    </svg>
  );
}

function SidebarSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="sidebar-section">
      <div className="sidebar-section-head">
        <h3 className="sidebar-heading">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
