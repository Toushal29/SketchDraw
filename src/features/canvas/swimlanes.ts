import type { GroupElement, Point } from "../../model";

export type SwimlaneLayout = { count: number; header: number; contentTop: number; contentHeight: number; labelWidth: number; weights: number[]; boundaries: number[] };

export function swimlaneLayout(_group: GroupElement): SwimlaneLayout | undefined {
  return undefined;
}

export function swimlaneDividerHandles(_group: GroupElement): Array<{ index: number; point: Point }> {
  return [];
}

export function resizeSwimlaneDivider(group: GroupElement, _dividerIndex: number, _y: number): GroupElement {
  return group;
}

export function swimlaneIndexAtY(layout: SwimlaneLayout, y: number): number {
  const relative = Math.max(0, Math.min(1, (y - layout.contentTop) / layout.contentHeight));
  let accumulated = 0;
  for (let index = 0; index < layout.count - 1; index++) { accumulated += layout.weights[index]!; if (relative < accumulated) return index; }
  return layout.count - 1;
}

export function swimlaneCenterY(layout: SwimlaneLayout, index: number): number {
  const preceding = layout.weights.slice(0, index).reduce((sum, value) => sum + value, 0);
  return layout.contentTop + layout.contentHeight * (preceding + layout.weights[index]! / 2);
}
