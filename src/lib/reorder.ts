export type DropPosition = "before" | "after";

/**
 * Move one keyed entry before/after another. Entries are moved by identity,
 * not by index, so a drag never has to know how wrapping changed the visual
 * row layout. Returning the original array lets stores skip a no-op write.
 */
export function reorderByDrop<T extends { key: string }>(
  items: T[],
  sourceKey: string,
  targetKey: string,
  position: DropPosition,
): T[] {
  const sourceIndex = items.findIndex((item) => item.key === sourceKey);
  const targetIndex = items.findIndex((item) => item.key === targetKey);
  if (sourceIndex < 0 || targetIndex < 0 || sourceKey === targetKey) return items;

  const next = items.filter((_, index) => index !== sourceIndex);
  const insertAt = next.findIndex((item) => item.key === targetKey) + (position === "after" ? 1 : 0);
  next.splice(insertAt, 0, items[sourceIndex]);
  return next.every((item, index) => item === items[index]) ? items : next;
}
