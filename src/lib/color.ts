// =============================================================
// BGMtag — Scene color generator (deterministic hash palette)
// =============================================================

// Curated palette tuned for: distinct, accessible, music-app feel
const PALETTE = [
  "#FF3B30", // 红
  "#FF9500", // 橙
  "#FFCC00", // 黄
  "#34C759", // 绿
  "#00C7BE", // 青
  "#30B0C7", // 蓝绿
  "#007AFF", // 蓝
  "#5856D6", // 紫
  "#AF52DE", // 紫红
  "#FF2D55", // 粉红
  "#A2845E", // 棕
  "#8E8E93", // 灰
];

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function colorFor(key: string): string {
  return PALETTE[hashCode(key) % PALETTE.length];
}

// Mix color with background at given alpha for soft fills
export function fillFor(color: string): string {
  // simple rgba conversion
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, 0.16)`;
}
