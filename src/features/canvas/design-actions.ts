import type { Element } from "../../model";
import { elementBounds, unionBounds } from "./bounds";
import { translateElement } from "./translate";

/** Arrange selected sticky notes in columns by color or first tag. */
export function clusterStickyNotes(items: Element[], indices: number[], by: "color" | "tag", gap = 24): Element[] {
  const notes = [...new Set(indices)].flatMap(index => {
    const item = items[index];
    if (!item || item.type !== "group" || !item.note || item.locked || item.hidden) return [];
    const surface = item.elements.find(child => child.type === "rectangle");
    const color = surface?.type === "rectangle" ? surface.fillColor ?? "#ffffff" : "#ffffff";
    const key = by === "color" ? color : item.note.tags?.[0]?.trim().toLowerCase() || "untagged";
    return [{ index, item, key, bounds: elementBounds(item) }];
  });
  if (notes.length < 2) return items;
  const region = unionBounds(notes.map(note => note.bounds));
  if (!region) return items;
  const categories = new Map<string, typeof notes>();
  for (const note of notes) categories.set(note.key, [...(categories.get(note.key) ?? []), note]);
  const columnWidth = Math.max(...notes.map(note => note.bounds.w)); const rowGap = Math.max(12, Math.min(gap, 80));
  const next = [...items]; let x = region.x; let changed = false;
  for (const group of categories.values()) {
    let y = region.y;
    for (const note of group.sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x)) {
      const dx = x + (columnWidth - note.bounds.w) / 2 - note.bounds.x; const dy = y - note.bounds.y;
      if (Math.abs(dx) > .01 || Math.abs(dy) > .01) { next[note.index] = translateElement(note.item, dx, dy); changed = true; }
      y += note.bounds.h + rowGap;
    }
    x += columnWidth + Math.max(20, Math.min(gap * 2, 96));
  }
  return changed ? next : items;
}
