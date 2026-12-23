import { useCallback, useRef, useEffect } from "react";

interface Props {
  min: number;
  max: number;
  value: [number, number]; // [minVal, maxVal]
  onChange: (value: [number, number]) => void;
  step?: number;
  formatValue?: (v: number) => string;
}

export function RangeSlider({ min, max, value, onChange, step = 1, formatValue }: Props) {
  const [minVal, maxVal] = value;
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<"min" | "max" | null>(null);

  const leftPct = ((minVal - min) / (max - min)) * 100;
  const rightPct = ((maxVal - min) / (max - min)) * 100;

  const format = (v: number) => (formatValue ? formatValue(v) : String(v));

  const handlePointerDown = (handle: "min" | "max") => (e: React.PointerEvent) => {
    e.preventDefault();
    dragging.current = handle;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      if (!dragging.current || !trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const raw = min + (pct / 100) * (max - min);
      const snapped = Math.round(raw / step) * step;

      if (dragging.current === "min") {
        onChange([Math.min(snapped, maxVal - step), maxVal]);
      } else {
        onChange([minVal, Math.max(snapped, minVal + step)]);
      }
    },
    [min, max, minVal, maxVal, step, onChange]
  );

  const handlePointerUp = useCallback(() => {
    dragging.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [handlePointerMove, handlePointerUp]);

  return (
    <div className="select-none">
      <div className="range-readout">
        <span>{format(minVal)}</span>
        <span className="range-readout-divider" aria-hidden="true" />
        <span>{format(maxVal)}</span>
      </div>
      <div ref={trackRef} className="relative h-6 cursor-pointer">
        {/* Track background */}
        <div
          className="range-track-bg absolute top-1/2 left-0 right-0 h-1 -translate-y-1/2 rounded-full"
        />
        {/* Selected range */}
        <div
          className="range-track-fill absolute top-1/2 h-1 -translate-y-1/2 rounded-full"
          style={{
            left: `${leftPct}%`,
            width: `${Math.max(0, rightPct - leftPct)}%`,
          }}
        />
        {/* Min handle */}
        <div
          onPointerDown={handlePointerDown("min")}
          className="range-handle absolute top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full cursor-grab active:cursor-grabbing"
          style={{
            left: `${leftPct}%`,
            touchAction: "none",
          }}
        />
        {/* Max handle */}
        <div
          onPointerDown={handlePointerDown("max")}
          className="range-handle absolute top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full cursor-grab active:cursor-grabbing"
          style={{
            left: `${rightPct}%`,
            touchAction: "none",
          }}
        />
      </div>
    </div>
  );
}
