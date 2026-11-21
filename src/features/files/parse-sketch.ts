import { SKETCH_FORMAT_VERSION } from "../../model";
import type { ArrowHead, ArrowRoute, Binding, CanvasLayer, CanvasLayerVisibilityPreset, ChecklistItem, ConnectionPoint, ContainerMetadata, D2Metadata, EdgeStyle, Element, FlowchartShape, FontFamily, LayerFlags, LineRoute, NoteKind, Point, ReviewCommentThread, ShapeElement, ShapeLabel, SketchFile, SketchPage, StrokePoint, StrokeStyle } from "../../model";
import { ensureCanvasLayerPath, normalizeCanvasLayers } from "../canvas/structure";
import { elementBounds, unionBounds } from "../canvas/bounds";
import { buildNoteGroup, estimateNoteCardContentHeight } from "../../notes";
import { validReferences } from "../../operations";
import { defaultCurveControlPoints } from "../connectors/geometry";
import { ALL_FLOWCHART_SHAPES } from "../shapes/shape-catalog";
import { MAX_DOCUMENT_STROKE_POINTS, MAX_STROKE_POINTS } from "../canvas/stroke-limits";
import { ALT_TEXT_MAX_LENGTH } from "../accessibility/accessibility";
import { MAX_TOOLTIP_LENGTH, normalizeExternalHref } from "../links/links";
import { normalizeStyleBindings, normalizeStyleLibrary } from "../styles/style-library";
import { normalizeBookmarks } from "../navigation/frame-navigation";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isColor(value: unknown): value is string {
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
}

function normalizeCanvasBackgroundColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const shortHex = /^#([\da-f])([\da-f])([\da-f])$/i.exec(value);
  if (shortHex) return `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`.toLowerCase();
  return isColor(value) ? value : undefined;
}

export function isEmbeddedRasterImage(value: unknown): value is string {
  return typeof value === "string" && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z\d+/]+={0,2}$/i.test(value);
}

export function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeConnectionPoints(value: unknown): ConnectionPoint[] | undefined {
  if (!Array.isArray(value) || value.length > 32) return undefined;
  const points = value.flatMap((raw): ConnectionPoint[] => isRecord(raw) && typeof raw.id === "string" && /^[\w.-]{1,80}$/.test(raw.id) && typeof raw.name === "string" && raw.name.trim().length > 0 && raw.name.length <= 80 && isRecord(raw.anchor) && finite(raw.anchor.x) && finite(raw.anchor.y) && raw.anchor.x >= 0 && raw.anchor.x <= 1 && raw.anchor.y >= 0 && raw.anchor.y <= 1 ? [{ id: raw.id, name: raw.name, anchor: { x: raw.anchor.x, y: raw.anchor.y } }] : []);
  return points.length === value.length && new Set(points.map(point => point.id)).size === points.length ? points : undefined;
}
const MAX_ELEMENT_DEPTH = 64;
const MAX_ELEMENTS_PER_PAGE = 20_000;
const MAX_DOCUMENT_ELEMENT_NODES = 100_000;
export const MAX_CANVAS_TEXT_LENGTH = 100_000;
type ElementParseBudget = { remaining: number; remainingStrokePoints: number };

function normalizeD2Metadata(value: unknown): D2Metadata | undefined {
  if (!isRecord(value)) return undefined;
  const rawLayout = isRecord(value.layout) ? value.layout : undefined;
  const layout = rawLayout ? {
    ...(rawLayout.direction === "up" || rawLayout.direction === "down" || rawLayout.direction === "left" || rawLayout.direction === "right" ? { direction: rawLayout.direction as "up" | "down" | "left" | "right" } : {}),
    ...(finite(rawLayout.gridGap) ? { gridGap: Math.max(0, Math.min(2000, rawLayout.gridGap as number)) } : {}),
    ...(finite(rawLayout.horizontalGap) ? { horizontalGap: Math.max(0, Math.min(2000, rawLayout.horizontalGap as number)) } : {}),
    ...(finite(rawLayout.verticalGap) ? { verticalGap: Math.max(0, Math.min(2000, rawLayout.verticalGap as number)) } : {}),
    ...(finite(rawLayout.padding) ? { padding: Math.max(0, Math.min(2000, rawLayout.padding as number)) } : {}),
  } : undefined;
  const metadata: D2Metadata = {
    ...(typeof value.shape === "string" && value.shape.length <= 80 ? { shape: value.shape } : {}),
    ...(typeof value.icon === "string" && value.icon.length <= 2048 ? { icon: value.icon } : {}),
    ...(typeof value.near === "string" && value.near.length <= 120 ? { near: value.near } : {}),
    ...(typeof value.fill === "string" && value.fill.length <= 64 ? { fill: value.fill } : {}),
    ...(typeof value.stroke === "string" && value.stroke.length <= 64 ? { stroke: value.stroke } : {}),
    ...(typeof value.fontColor === "string" && value.fontColor.length <= 64 ? { fontColor: value.fontColor } : {}),
    ...(finite(value.strokeWidth) ? { strokeWidth: Math.max(0, Math.min(100, value.strokeWidth)) } : {}),
    ...(typeof value.strokeDash === "string" && value.strokeDash.length <= 80 ? { strokeDash: value.strokeDash } : {}),
    ...(finite(value.fontSize) ? { fontSize: Math.max(6, Math.min(100, value.fontSize)) } : {}),
    ...(finite(value.gridRows) ? { gridRows: Math.max(1, Math.min(100, Math.floor(value.gridRows))) } : {}),
    ...(finite(value.gridColumns) ? { gridColumns: Math.max(1, Math.min(100, Math.floor(value.gridColumns))) } : {}),
    ...(value.sequenceKind === "participant" || value.sequenceKind === "message" ? { sequenceKind: value.sequenceKind } : {}),
    ...(finite(value.sequenceOrder) ? { sequenceOrder: Math.max(0, Math.min(10_000, Math.floor(value.sequenceOrder))) } : {}),
    ...(layout && Object.keys(layout).length ? { layout } : {}),
  };
  return Object.keys(metadata).length ? metadata : undefined;
}

export function normalizeElement(value: unknown): Element | undefined {
  return normalizeElementWithinBudget(value, 0, { remaining: MAX_DOCUMENT_ELEMENT_NODES, remainingStrokePoints: MAX_DOCUMENT_STROKE_POINTS });
}

function normalizeChecklistItems(value: unknown): ChecklistItem[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.items) || value.items.length > 1000) return undefined;
  const items: ChecklistItem[] = [];
  const ids = new Set<string>();
  let textLength = 0;
  for (const item of value.items) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id || item.id.length > 100 || ids.has(item.id) || typeof item.text !== "string" || item.text.length > 1000) return undefined;
    ids.add(item.id);
    textLength += item.text.length;
    if (textLength > 50000) return undefined;
    if (item.type === "heading") items.push({ id: item.id, type: "heading", text: item.text });
    else if (item.type === "task" && typeof item.checked === "boolean" && finite(item.level) && Number.isInteger(item.level) && item.level >= 0 && item.level <= 6) {
      items.push({ id: item.id, type: "task", text: item.text, checked: item.checked, level: item.level });
    } else return undefined;
  }
  return items;
}

function normalizeElementWithinBudget(value: unknown, depth: number, budget: ElementParseBudget): Element | undefined {
  if (depth > MAX_ELEMENT_DEPTH || budget.remaining <= 0) return undefined;
  budget.remaining -= 1;
  if (!isRecord(value) || typeof value.type !== "string" || typeof value.id !== "string" || !value.id || value.id.length > 100) return undefined;
  const flags: LayerFlags = {
    id: value.id,
    hidden: typeof value.hidden === "boolean" ? value.hidden : false,
    locked: typeof value.locked === "boolean" ? value.locked : false,
    rotation: finite(value.rotation) ? value.rotation : 0,
    ...(value.aspectLocked === true ? { aspectLocked: true } : {}),
    ...(typeof value.layerId === "string" && /^[\w.-]{1,100}$/.test(value.layerId) ? { layerId: value.layerId } : {}),
    ...(typeof value.layerName === "string" && value.layerName.trim().length <= 80 ? { layerName: value.layerName.trim() } : {}),
    ...(value.layoutFill === true ? { layoutFill: true } : {}),
    ...(normalizeExternalHref(value.href) ? { href: normalizeExternalHref(value.href) } : {}),
    ...(typeof value.tooltip === "string" && value.tooltip.trim() ? { tooltip: value.tooltip.trim().slice(0, MAX_TOOLTIP_LENGTH) } : {}),
    ...(typeof value.liveSourceId === "string" && /^[\w.-]{1,100}$/.test(value.liveSourceId) ? { liveSourceId: value.liveSourceId } : {}),
    ...(typeof value.liveKey === "string" && value.liveKey.length > 0 && value.liveKey.length <= 4096 ? { liveKey: value.liveKey } : {}),
    ...(isRecord(value.liveSource) && ["mermaid", "plantuml", "d2"].includes(String(value.liveSource.format)) && typeof value.liveSource.source === "string" && value.liveSource.source.length <= 100_000 && typeof value.liveSourceId === "string" ? { liveSource: { format: value.liveSource.format as "mermaid" | "plantuml" | "d2", source: value.liveSource.source } } : {}),
    ...(normalizeD2Metadata(value.d2) ? { d2: normalizeD2Metadata(value.d2) } : {}),
    ...(typeof value.altText === "string" && value.altText.trim() ? { altText: value.altText.trim().slice(0, ALT_TEXT_MAX_LENGTH) } : {}),
    ...(normalizeStyleBindings(value.styleBindings) ? { styleBindings: normalizeStyleBindings(value.styleBindings) } : {}),
  };
  if (value.type === "group") {
    if (!Array.isArray(value.elements) || value.elements.length > MAX_ELEMENTS_PER_PAGE) return undefined;
    const children = value.elements.map(child => normalizeElementWithinBudget(child, depth + 1, budget));
    if (children.some((child) => !child)) return undefined;
    const note = isRecord(value.note) && ["note", "sticky", "checklist"].includes(String(value.note.kind)) && typeof value.note.content === "string" && value.note.content.length <= 50000
      && (value.note.title === undefined || typeof value.note.title === "string" && value.note.title.length <= 120)
      && (value.note.width === undefined || finite(value.note.width) && value.note.width >= 180 && value.note.width <= 4000)
      && (value.note.height === undefined || finite(value.note.height) && value.note.height >= 32 && value.note.height <= 1_000_000)
      && (value.note.fontSize === undefined || finite(value.note.fontSize) && value.note.fontSize >= 8 && value.note.fontSize <= 32)
      && (value.note.collapsed === undefined || typeof value.note.collapsed === "boolean")
      && (value.note.scrollY === undefined || finite(value.note.scrollY) && value.note.scrollY >= 0 && value.note.scrollY <= 1_000_000)
      && (value.note.tags === undefined || Array.isArray(value.note.tags) && value.note.tags.length <= 16 && value.note.tags.every(tag => typeof tag === "string" && tag.trim().length <= 40))
      && (value.note.checklist === undefined || normalizeChecklistItems(value.note.checklist) !== undefined)
      ? (() => {
        const kind = value.note.kind as NoteKind; const width = finite(value.note.width) ? value.note.width : kind === "sticky" ? 296 : 340; const fontSize = finite(value.note.fontSize) ? Math.round(value.note.fontSize) : 12;
        const checklistItems = kind === "checklist" ? value.note.checklist === undefined ? [] : normalizeChecklistItems(value.note.checklist)! : undefined;
        const content = kind === "checklist" ? "" : value.note.content as string;
        const contentHeight = estimateNoteCardContentHeight(content, kind, width, fontSize, checklistItems);
        return { kind, content, ...(checklistItems ? { checklist: { items: checklistItems } } : {}), contentHeight, ...(typeof value.note.title === "string" ? { title: value.note.title } : {}), ...(finite(value.note.width) ? { width: value.note.width } : {}), ...(finite(value.note.height) ? { height: value.note.height } : {}), ...(finite(value.note.fontSize) ? { fontSize } : {}), ...(typeof value.note.collapsed === "boolean" ? { collapsed: value.note.collapsed } : {}), ...(finite(value.note.scrollY) && value.note.scrollY > 0 ? { scrollY: value.note.scrollY } : {}), ...(Array.isArray(value.note.tags) && value.note.tags.length ? { tags: [...new Set(value.note.tags.map(tag => (tag as string).trim()).filter(Boolean))].slice(0, 16) } : {}) };
      })() : undefined;
    const rawContainer = isRecord(value.container) ? value.container : undefined;
    const rawExpandedBounds = rawContainer && isRecord(rawContainer.expandedBounds) ? rawContainer.expandedBounds : undefined;
    const expandedBounds = rawExpandedBounds && finite(rawExpandedBounds.x) && finite(rawExpandedBounds.y) && finite(rawExpandedBounds.w) && rawExpandedBounds.w >= 2 && rawExpandedBounds.w <= 1_000_000 && finite(rawExpandedBounds.h) && rawExpandedBounds.h >= 2 && rawExpandedBounds.h <= 1_000_000
      ? { x: rawExpandedBounds.x, y: rawExpandedBounds.y, w: rawExpandedBounds.w, h: rawExpandedBounds.h } : undefined;
    const containerPorts = rawContainer?.connectionPoints === undefined ? undefined : normalizeConnectionPoints(rawContainer.connectionPoints);
    const rawAutoLayout = rawContainer && isRecord(rawContainer.autoLayout) ? rawContainer.autoLayout : undefined;
    const autoLayout = rawAutoLayout && ["horizontal", "vertical", "grid"].includes(String(rawAutoLayout.direction)) && finite(rawAutoLayout.gap) && rawAutoLayout.gap >= 0 && rawAutoLayout.gap <= 500 && finite(rawAutoLayout.padding) && rawAutoLayout.padding >= 0 && rawAutoLayout.padding <= 500 && ["start", "center", "end", "stretch"].includes(String(rawAutoLayout.align))
      && (rawAutoLayout.wrap === undefined || typeof rawAutoLayout.wrap === "boolean") && (rawAutoLayout.columns === undefined || finite(rawAutoLayout.columns) && rawAutoLayout.columns >= 1 && rawAutoLayout.columns <= 12)
      ? { direction: rawAutoLayout.direction as "horizontal" | "vertical" | "grid", gap: rawAutoLayout.gap, padding: rawAutoLayout.padding, align: rawAutoLayout.align as "start" | "center" | "end" | "stretch", ...(typeof rawAutoLayout.wrap === "boolean" ? { wrap: rawAutoLayout.wrap } : {}), ...(finite(rawAutoLayout.columns) ? { columns: Math.round(rawAutoLayout.columns) } : {}) } : undefined;
    const container: ContainerMetadata | undefined = rawContainer && ["frame", "container", "swimlane"].includes(String(rawContainer.kind))
      && (rawContainer.name === undefined || typeof rawContainer.name === "string" && rawContainer.name.length <= 120)
      && (rawContainer.background === undefined || isColor(rawContainer.background))
      && (rawContainer.borderColor === undefined || isColor(rawContainer.borderColor))
      && (rawContainer.borderThickness === undefined || finite(rawContainer.borderThickness) && rawContainer.borderThickness >= 0.5 && rawContainer.borderThickness <= 24)
      && (rawContainer.borderStyle === undefined || ["solid", "dashed", "dotted", "double"].includes(String(rawContainer.borderStyle)))
      && ["showBorder", "showLabel", "clipChildren", "autoResize", "lockedSize"].every(key => rawContainer[key] === undefined || typeof rawContainer[key] === "boolean")
      && (rawContainer.collapsed === undefined || typeof rawContainer.collapsed === "boolean")
      && (rawContainer.expandedBounds === undefined || !!expandedBounds)
      && (rawContainer.collapsed !== true || !!expandedBounds)
      && (rawContainer.padding === undefined || finite(rawContainer.padding) && rawContainer.padding >= 0 && rawContainer.padding <= 500)
      && (rawContainer.scrollDirection === undefined || ["vertical", "horizontal", "both"].includes(String(rawContainer.scrollDirection)))
      && (rawContainer.connectionPoints === undefined || containerPorts !== undefined)
      && (rawContainer.autoLayout === undefined || autoLayout !== undefined)
      ? { kind: rawContainer.kind as ContainerMetadata["kind"], name: typeof rawContainer.name === "string" ? rawContainer.name.trim().slice(0, 120) || "Container" : "Container", ...(isColor(rawContainer.background) ? { background: rawContainer.background } : {}), ...(typeof rawContainer.showBorder === "boolean" ? { showBorder: rawContainer.showBorder } : {}), ...(typeof rawContainer.showLabel === "boolean" ? { showLabel: rawContainer.showLabel } : {}), ...(isColor(rawContainer.borderColor) ? { borderColor: rawContainer.borderColor } : {}), ...(finite(rawContainer.borderThickness) ? { borderThickness: rawContainer.borderThickness } : {}), ...(typeof rawContainer.borderStyle === "string" ? { borderStyle: rawContainer.borderStyle as ContainerMetadata["borderStyle"] } : {}), ...(typeof rawContainer.clipChildren === "boolean" ? { clipChildren: rawContainer.clipChildren } : {}), ...(typeof rawContainer.autoResize === "boolean" ? { autoResize: rawContainer.autoResize } : {}), ...(typeof rawContainer.lockedSize === "boolean" ? { lockedSize: rawContainer.lockedSize } : {}), ...(typeof rawContainer.collapsed === "boolean" ? { collapsed: rawContainer.collapsed } : {}), ...(expandedBounds ? { expandedBounds } : {}), ...(finite(rawContainer.padding) ? { padding: rawContainer.padding } : {}), ...(rawContainer.scrollDirection ? { scrollDirection: rawContainer.scrollDirection as ContainerMetadata["scrollDirection"] } : {}), ...(autoLayout ? { autoLayout } : {}), ...(containerPorts?.length ? { connectionPoints: containerPorts } : {}) }
      : undefined;
    const boundsValue = isRecord(value.bounds) && finite(value.bounds.x) && finite(value.bounds.y) && finite(value.bounds.w) && value.bounds.w >= 2 && value.bounds.w <= 1_000_000 && finite(value.bounds.h) && value.bounds.h >= 2 && value.bounds.h <= 1_000_000
      ? { x: value.bounds.x, y: value.bounds.y, w: value.bounds.w, h: value.bounds.h } : undefined;
    const connectionPoints = value.connectionPoints === undefined ? undefined : normalizeConnectionPoints(value.connectionPoints);
    const contentBounds = container && !boundsValue ? unionBounds((children as Element[]).filter(child => !child.hidden).map(elementBounds)) : undefined;
    const inferredBounds = container && !boundsValue
      ? contentBounds ? { x: contentBounds.x - (container.padding ?? 24), y: contentBounds.y - (container.padding ?? 24), w: Math.max(25, contentBounds.w + (container.padding ?? 24) * 2), h: Math.max(25, contentBounds.h + (container.padding ?? 24) * 2) } : { x: 0, y: 0, w: 160, h: 100 }
      : undefined;
    const resolvedBounds = boundsValue ?? inferredBounds;
    if ((value.note !== undefined && !note) || (value.bounds !== undefined && !boundsValue) || (value.container !== undefined && !container) || (value.connectionPoints !== undefined && !connectionPoints) || (boundsValue && !container) || (container?.kind === "frame" && !resolvedBounds)) return undefined;
    let normalizedChildren = children as Element[];
    let normalizedNote = note;
    if (note && [84, 94, 154].includes(note.height ?? -1) && normalizedChildren.length === 1) {
      const surface = normalizedChildren[0];
      if (surface.type === "rectangle" && Math.abs(surface.h) === note.height && Math.abs(surface.w) === note.width) {
        const fitted = buildNoteGroup(surface.x, surface.y, note.kind, note.content, { width: note.width, fontSize: note.fontSize, title: note.title, collapsed: note.collapsed, checklistItems: note.checklist?.items });
        if (fitted.note && fitted.note.height !== undefined && fitted.note.height < note.height) {
          normalizedNote = { ...note, height: fitted.note.height };
          normalizedChildren = [{ ...surface, h: note.collapsed ? 32 : fitted.note.height }];
        }
      }
    }
    return { type: "group", ...flags, elements: normalizedChildren, ...(resolvedBounds ? { bounds: resolvedBounds } : {}), ...(container ? { container } : {}), note: normalizedNote, ...(connectionPoints?.length ? { connectionPoints } : {}) };
  }
  if (value.type === "freehand") {
    if (!Array.isArray(value.points) || value.points.length > MAX_STROKE_POINTS || value.points.length > budget.remainingStrokePoints || !isColor(value.color) || !finite(value.thickness) || value.thickness <= 0 || !value.points.every((point) => isRecord(point) && finite(point.x) && finite(point.y))) return undefined;
    budget.remainingStrokePoints -= value.points.length;
    const thickness = Math.max(1, Math.round(value.thickness));
    const points: StrokePoint[] = value.points.map((point) => ({ x: (point as Record<string, unknown>).x as number, y: (point as Record<string, unknown>).y as number, ...(finite((point as Record<string, unknown>).pressure) ? { pressure: Math.max(0, Math.min(1, (point as Record<string, unknown>).pressure as number)) } : {}), ...(finite((point as Record<string, unknown>).tiltX) ? { tiltX: Math.max(-90, Math.min(90, (point as Record<string, unknown>).tiltX as number)) } : {}), ...(finite((point as Record<string, unknown>).tiltY) ? { tiltY: Math.max(-90, Math.min(90, (point as Record<string, unknown>).tiltY as number)) } : {}), ...(finite((point as Record<string, unknown>).orientation) ? { orientation: ((point as Record<string, unknown>).orientation as number % 360 + 360) % 360 } : {}) }));
    return { type: "freehand", ...flags, points, color: value.color, thickness, opacity: finite(value.opacity) ? Math.max(0, Math.min(1, value.opacity)) : 1 };
  }
  if (value.type === "text") {
    if (!finite(value.x) || !finite(value.y) || typeof value.text !== "string" || value.text.length > MAX_CANVAS_TEXT_LENGTH || !isColor(value.color) || !finite(value.fontSize) || value.fontSize < 8) return undefined;
    const fontFamily: FontFamily = ["hand", "serif", "mono", "rounded", "display"].includes(String(value.fontFamily)) ? value.fontFamily as FontFamily : "sans";
    const textAlign = value.textAlign === "center" || value.textAlign === "right" || value.textAlign === "justify" ? value.textAlign : "left";
    const listType = value.listType === "bullet" || value.listType === "number" ? value.listType : "none";
    return { type: "text", ...flags, x: value.x, y: value.y, text: value.text, color: value.color, fontSize: Math.round(value.fontSize), fontFamily, bold: value.bold === true, italic: value.italic === true, underline: value.underline === true, textAlign, listType, opacity: finite(value.opacity) ? Math.max(0, Math.min(1, value.opacity)) : 1 };
  }
  if (value.type === "image") {
    if (!finite(value.x) || !finite(value.y) || !finite(value.w) || value.w <= 0 || !finite(value.h) || value.h <= 0 || !isEmbeddedRasterImage(value.dataUrl)) return undefined;
    const sourceWidth = finite(value.sourceWidth) && value.sourceWidth > 0 ? value.sourceWidth : value.w;
    const sourceHeight = finite(value.sourceHeight) && value.sourceHeight > 0 ? value.sourceHeight : value.h;
    const cropX = finite(value.cropX) ? value.cropX : 0; const cropY = finite(value.cropY) ? value.cropY : 0;
    const cropW = finite(value.cropW) ? value.cropW : sourceWidth; const cropH = finite(value.cropH) ? value.cropH : sourceHeight;
    if (cropX < 0 || cropY < 0 || cropW <= 0 || cropH <= 0 || cropX + cropW > sourceWidth || cropY + cropH > sourceHeight) return undefined;
    let previewUrl: string | undefined;
    if (typeof value.previewUrl === "string" && value.previewUrl.length <= 2048) {
      try { const url = new URL(value.previewUrl); if (url.protocol === "https:" && !url.username && !url.password) previewUrl = url.toString(); } catch { /* Ignore malformed or non-HTTPS preview links. */ }
    }
    return { type: "image", ...flags, x: value.x, y: value.y, w: value.w, h: value.h, dataUrl: value.dataUrl, sourceWidth, sourceHeight, cropX, cropY, cropW, cropH, opacity: finite(value.opacity) ? Math.max(0, Math.min(1, value.opacity)) : 1, ...(previewUrl ? { previewUrl } : {}) };
  }
  if (value.type === "svgPath") {
    if (!finite(value.x) || !finite(value.y) || !finite(value.w) || value.w <= 0 || !finite(value.h) || value.h <= 0 || !isColor(value.color) || !finite(value.thickness) || value.thickness <= 0 || typeof value.pathData !== "string" || !value.pathData.trim() || value.pathData.length > 500_000 || !finite(value.pathWidth) || value.pathWidth <= 0 || value.pathWidth > 100_000 || !finite(value.pathHeight) || value.pathHeight <= 0 || value.pathHeight > 100_000 || (value.fillRule !== undefined && value.fillRule !== "nonzero" && value.fillRule !== "evenodd")) return undefined;
    if (!/^[\d\s.,+\-eEmlhvcsqtazMLHVCSQTAZ]+$/.test(value.pathData)) return undefined;
    return { type: "svgPath", ...flags, x: value.x, y: value.y, w: value.w, h: value.h, color: value.color, thickness: Math.max(1, Math.round(value.thickness)), pathData: value.pathData, pathWidth: value.pathWidth, pathHeight: value.pathHeight, fillRule: value.fillRule === "evenodd" ? "evenodd" : "nonzero", svgStroke: value.svgStroke !== false, svgNonScalingStroke: value.svgNonScalingStroke === true, ...(isColor(value.fillColor) ? { fillColor: value.fillColor, fillOpacity: finite(value.fillOpacity) ? Math.max(0, Math.min(1, value.fillOpacity)) : 1 } : {}), opacity: finite(value.opacity) ? Math.max(0, Math.min(1, value.opacity)) : 1 };
  }
  if (["rectangle", "circle", "diamond", "triangle", "flowchart", "line", "arrow"].includes(value.type)) {
    if (!finite(value.x) || !finite(value.y) || !finite(value.w) || !finite(value.h) || !isColor(value.color) || !finite(value.thickness) || value.thickness <= 0) return undefined;
    const lineStyle: StrokeStyle = ["dashed", "dotted", "double"].includes(String(value.lineStyle)) ? value.lineStyle as StrokeStyle : "solid";
    const edgeStyle: EdgeStyle = ["rounded", "pill", "cut"].includes(String(value.edgeStyle)) ? value.edgeStyle as EdgeStyle : "sharp";
    const fillColor = isColor(value.fillColor) ? value.fillColor : undefined;
    const fillOpacity = finite(value.fillOpacity) ? Math.max(0, Math.min(1, value.fillOpacity)) : 0.2;
    const validHead = (head: unknown): head is ArrowHead => ["none", "open", "solid", "hollow", "thick", "dot", "diamond", "open-diamond", "bar", "crow"].includes(String(head));
    const flowchartShape: FlowchartShape = ALL_FLOWCHART_SHAPES.some(shape => shape.value === value.flowchartShape) ? value.flowchartShape as FlowchartShape : "process";
    const rawAdjustments = value.shapeAdjustments && typeof value.shapeAdjustments === "object" ? value.shapeAdjustments as Record<string, unknown> : undefined;
    const shapeAdjustments = rawAdjustments ? {
      ...(finite(rawAdjustments.shaft) ? { shaft: Math.max(.1, Math.min(.9, rawAdjustments.shaft)) } : {}),
      ...(finite(rawAdjustments.head) ? { head: Math.max(.1, Math.min(.85, rawAdjustments.head)) } : {}),
      ...(finite(rawAdjustments.inset) ? { inset: Math.max(.05, Math.min(.45, rawAdjustments.inset)) } : {}),
    } : undefined;
    const savedLineRoute = String(value.lineRoute);
    const lineRoute: LineRoute = savedLineRoute === "elbow" ? "elbow" : ["curve", "curve2", "curve3", "multi"].includes(savedLineRoute) ? "curve" : "straight";
    const oldCurveNodeCount = savedLineRoute === "curve2" ? 2 : savedLineRoute === "curve3" ? 3 : savedLineRoute === "multi" ? 4 : 1;
    const connectionPoints = value.connectionPoints === undefined ? undefined : normalizeConnectionPoints(value.connectionPoints);
    if (value.connectionPoints !== undefined && connectionPoints === undefined) return undefined;
    const thickness = Math.max(1, Math.round(value.thickness));
    const cornerRadius = finite(value.cornerRadius) ? Math.max(0, Math.min(100, value.cornerRadius)) : undefined;
    const arrowRoute: ArrowRoute = ["elbow", "curve", "forked", "loop", "jagged"].includes(String(value.arrowRoute)) ? value.arrowRoute as ArrowRoute : "straight";
    const binding = (raw: unknown): Binding | undefined => isRecord(raw) && typeof raw.elementId === "string" && isRecord(raw.anchor) && finite(raw.anchor.x) && finite(raw.anchor.y) && raw.anchor.x >= 0 && raw.anchor.x <= 1 && raw.anchor.y >= 0 && raw.anchor.y <= 1 && (raw.rowId === undefined || typeof raw.rowId === "string") && (raw.portId === undefined || typeof raw.portId === "string" && /^[\w.-]{1,80}$/.test(raw.portId)) ? { elementId: raw.elementId, anchor: { x: raw.anchor.x, y: raw.anchor.y }, ...(typeof raw.rowId === "string" ? { rowId: raw.rowId } : {}), ...(typeof raw.portId === "string" ? { portId: raw.portId } : {}) } : undefined;
    if ((value.startBinding && !binding(value.startBinding)) || (value.endBinding && !binding(value.endBinding))) return undefined;
    const forkBranch = (raw: unknown) => {
      if (raw === undefined) return undefined;
      if (!isRecord(raw)) return null;
      const end = raw.end === undefined ? undefined : isRecord(raw.end) && finite(raw.end.x) && finite(raw.end.y) ? { x: raw.end.x, y: raw.end.y } : null;
      const routePoints = raw.routePoints === undefined ? undefined : Array.isArray(raw.routePoints) && raw.routePoints.length <= 100 && raw.routePoints.every(p => isRecord(p) && finite(p.x) && finite(p.y)) ? raw.routePoints as Point[] : null;
      const endBinding = raw.endBinding === undefined ? undefined : binding(raw.endBinding) ?? null;
      if (end === null || routePoints === null || endBinding === null) return null;
      if (raw.endHead !== undefined && !validHead(raw.endHead)) return null;
      return { end, routePoints, endHead: raw.endHead as ArrowHead | undefined, endBinding: endBinding as Binding | undefined };
    };
    const forkUpper = forkBranch(value.forkUpper); const forkLower = forkBranch(value.forkLower);
    if (forkUpper === null || forkLower === null) return undefined;
    if (value.routePoints !== undefined && (!Array.isArray(value.routePoints) || value.routePoints.length > 100 || !value.routePoints.every(p => isRecord(p) && finite(p.x) && finite(p.y)))) return undefined;
    if (value.routeWaypoints !== undefined && (!Array.isArray(value.routeWaypoints) || value.routeWaypoints.length > 100 || !value.routeWaypoints.every(p => isRecord(p) && finite(p.x) && finite(p.y)))) return undefined;
    const labelText = value.label === undefined ? undefined : normalizeElementWithinBudget({ ...(isRecord(value.label) ? value.label : {}), type: "text", id: "label", x: 0, y: 0 }, depth + 1, budget);
    if (value.label !== undefined && labelText?.type !== "text") return undefined;
    const label: ShapeLabel | undefined = labelText?.type === "text" ? { ...labelText, verticalAlign: isRecord(value.label) && (value.label.verticalAlign === "top" || value.label.verticalAlign === "bottom") ? value.label.verticalAlign : "middle", ...(isRecord(value.label) && finite(value.label.offsetX) ? { offsetX: Math.max(-1_000_000, Math.min(1_000_000, value.label.offsetX)) } : {}), ...(isRecord(value.label) && finite(value.label.offsetY) ? { offsetY: Math.max(-1_000_000, Math.min(1_000_000, value.label.offsetY)) } : {}), ...(isRecord(value.label) && finite(value.label.routePosition) ? { routePosition: Math.max(0, Math.min(1, value.label.routePosition)) } : {}) } : undefined;
    const normalizeConnectorLabel = (raw: unknown, index: number): ShapeLabel | undefined => {
      if (!isRecord(raw)) return undefined;
      const normalized = normalizeElementWithinBudget({ ...raw, type: "text", id: `connector-label-${index}`, x: 0, y: 0 }, depth + 1, budget);
      if (normalized?.type !== "text") return undefined;
      return { ...normalized, verticalAlign: raw.verticalAlign === "top" || raw.verticalAlign === "bottom" ? raw.verticalAlign : "middle", ...(finite(raw.offsetX) ? { offsetX: Math.max(-1_000_000, Math.min(1_000_000, raw.offsetX)) } : {}), ...(finite(raw.offsetY) ? { offsetY: Math.max(-1_000_000, Math.min(1_000_000, raw.offsetY)) } : {}), ...(finite(raw.routePosition) ? { routePosition: Math.max(0, Math.min(1, raw.routePosition)) } : {}) };
    };
    const connectorLabels = value.connectorLabels === undefined ? undefined : Array.isArray(value.connectorLabels) && value.connectorLabels.length <= 16 ? value.connectorLabels.map(normalizeConnectorLabel) : null;
    if (connectorLabels === null || connectorLabels?.some(label => !label) || connectorLabels?.length && value.type !== "line" && value.type !== "arrow") return undefined;
    const storedRoutePoints = value.routePoints as Point[] | undefined;
    const straightOnly = (value.type === "line" || value.type === "arrow") && value.straightOnly === true;
    const autoRoute = !straightOnly && (value.type === "line" || value.type === "arrow") && value.autoRoute === true;
    const x = value.x as number; const y = value.y as number; const w = value.w as number; const h = value.h as number;
    const controlBase: ShapeElement = { type: "line", x, y, w, h, color: value.color as string, thickness, lineRoute };
    const normalizedRoutePoints = straightOnly ? undefined : autoRoute ? storedRoutePoints : value.type !== "line" ? storedRoutePoints
      : lineRoute === "curve" ? storedRoutePoints ?? defaultCurveControlPoints({ ...controlBase, routePoints: undefined }, oldCurveNodeCount)
      : storedRoutePoints;
    return { type: value.type as ShapeElement["type"], ...flags, ...(connectionPoints ? { connectionPoints } : {}), startBinding: binding(value.startBinding), endBinding: binding(value.endBinding), routePoints: normalizedRoutePoints, ...(autoRoute ? { autoRoute: true, routeWaypoints: value.routeWaypoints as Point[] | undefined } : {}), ...(straightOnly ? { straightOnly: true } : {}), forkUpper: straightOnly ? undefined : forkUpper ?? undefined, label, ...(connectorLabels?.length ? { connectorLabels: connectorLabels as ShapeLabel[] } : {}), x: value.x, y: value.y, w: value.w, h: value.h, color: value.color, thickness, fillColor, fillOpacity, lineStyle, edgeStyle, cornerRadius, flowchartShape: value.type === "flowchart" ? flowchartShape : undefined, ...(value.type === "flowchart" && shapeAdjustments && Object.keys(shapeAdjustments).length ? { shapeAdjustments } : {}), lineRoute: value.type === "line" ? straightOnly ? "straight" : lineRoute : undefined, arrowRoute: value.type === "arrow" ? straightOnly ? "straight" : arrowRoute : undefined, startHead: value.type === "arrow" || value.type === "line" ? validHead(value.startHead) ? value.startHead : "none" : undefined, endHead: value.type === "arrow" || value.type === "line" ? validHead(value.endHead) ? value.endHead : value.type === "arrow" ? "open" : "none" : undefined, opacity: finite(value.opacity) ? Math.max(0, Math.min(1, value.opacity)) : 1 };
  }
  return undefined;
}

type SupportedSketchEnvelope = { kind: "v4"; canvas: Record<string, unknown> };

function supportedSketchEnvelope(value: Record<string, unknown>): SupportedSketchEnvelope | undefined {
  if (value.format !== "SketchDraw") return undefined;
  if (value.version === SKETCH_FORMAT_VERSION && isRecord(value.canvas)) {
    return { kind: "v4", canvas: value.canvas };
  }
  return undefined;
}

export function parseSketchFile(value: unknown): SketchFile | undefined {
  if (!isRecord(value)) return undefined;
  const envelope = supportedSketchEnvelope(value);
  if (!envelope) return undefined;
  const canvasSection = envelope.canvas;
  const normalizePage = (id: unknown, name: unknown, stateValue: unknown, elementsValue: unknown, budget: ElementParseBudget, rawLayers?: unknown, rawVisibilityPresets?: unknown, rawStyleLibrary?: unknown, rawBookmarks?: unknown, rawComments?: unknown): SketchPage | undefined => {
    if (typeof id !== "string" || typeof name !== "string" || !isRecord(stateValue) || !Array.isArray(elementsValue) || elementsValue.length > MAX_ELEMENTS_PER_PAGE) return undefined;
    const state = stateValue;
    const backgroundColor = normalizeCanvasBackgroundColor(state.backgroundColor);
    if (!finite(state.zoom) || state.zoom <= 0 || !finite(state.panX) || !finite(state.panY) || !backgroundColor) return undefined;
    const elements = elementsValue.map(element => normalizeElementWithinBudget(element, 0, budget));
    if (elements.some((element) => !element)) return undefined;
    let normalizedElements = elements as Element[];
    if (!validReferences(normalizedElements)) return undefined;
    const normalizedLayers = normalizeCanvasLayers(rawLayers);
    if (!normalizedLayers) return undefined;
    let layers: CanvasLayer[] = normalizedLayers;
    const layerIds = new Set(layers.map(layer => layer.id));
    const presetIds = new Set<string>();
    const visibilityPresets: CanvasLayerVisibilityPreset[] = Array.isArray(rawVisibilityPresets) && rawVisibilityPresets.length <= 24
      ? rawVisibilityPresets.flatMap(raw => {
        if (!isRecord(raw) || typeof raw.id !== "string" || !/^[\w.-]{1,100}$/.test(raw.id) || presetIds.has(raw.id) || typeof raw.name !== "string" || !raw.name.trim() || raw.name.length > 80 || !Array.isArray(raw.hiddenLayerIds) || raw.hiddenLayerIds.length > 500) return [];
        presetIds.add(raw.id);
        return [{ id: raw.id, name: raw.name.trim().slice(0, 80), hiddenLayerIds: [...new Set(raw.hiddenLayerIds.filter((value): value is string => typeof value === "string" && layerIds.has(value)))].slice(0, 500) }];
      })
      : [];
    const layerPaths = new Map<string, string>();
    const assignLayerIds = (items: Element[]): Element[] => items.map(item => {
      let layerId = item.layerId;
      if (!layerId && item.layerName) {
        const path = item.layerName.split("/").map(part => part.trim()).filter(Boolean).join(" / ");
        let resolved = layerPaths.get(path);
        if (!resolved) { const result = ensureCanvasLayerPath(layers, path); layers = result.layers; resolved = result.id; if (resolved) layerPaths.set(path, resolved); }
        layerId = resolved;
      }
      if (layerId && !layers.some(layer => layer.id === layerId)) layers = [...layers, { id: layerId, name: item.layerName?.split("/").pop()?.trim() || "Recovered layer", order: layers.length }];
      if (item.type !== "group") return layerId === item.layerId ? item : { ...item, layerId } as Element;
      const children = assignLayerIds(item.elements);
      return layerId === item.layerId && children.every((child, index) => child === item.elements[index]) ? item : { ...item, layerId, elements: children };
    });
    normalizedElements = assignLayerIds(normalizedElements);
    const guides = Array.isArray(state.guides) && state.guides.length <= 200 && state.guides.every(guide => isRecord(guide) && (guide.axis === "x" || guide.axis === "y") && finite(guide.position) && Math.abs(guide.position) <= 1_000_000_000)
      ? state.guides.map(guide => ({ axis: guide.axis as "x" | "y", position: guide.position as number })) : undefined;
    const comments: ReviewCommentThread[] = [];
    const commentIds = new Set<string>(); let messageCount = 0;
    if (Array.isArray(rawComments) && rawComments.length <= 500) for (const raw of rawComments) {
      if (!isRecord(raw) || typeof raw.id !== "string" || !/^[\w.-]{1,100}$/.test(raw.id) || commentIds.has(raw.id) || !isRecord(raw.anchor) || !finite(raw.anchor.x) || !finite(raw.anchor.y) || !Array.isArray(raw.messages) || !raw.messages.length || raw.messages.length > 100) continue;
      const elementId = typeof raw.elementId === "string" && raw.elementId.length <= 100 ? raw.elementId : undefined;
      const anchorInRange = elementId ? raw.anchor.x >= 0 && raw.anchor.x <= 1 && raw.anchor.y >= 0 && raw.anchor.y <= 1 : Math.abs(raw.anchor.x) <= 1_000_000_000 && Math.abs(raw.anchor.y) <= 1_000_000_000;
      if (!anchorInRange) continue;
      const messages = raw.messages.flatMap(message => {
        if (!isRecord(message) || typeof message.id !== "string" || !/^[\w.-]{1,100}$/.test(message.id) || typeof message.text !== "string" || !message.text.trim() || message.text.length > 10_000 || typeof message.author !== "string" || message.author.length > 80 || !finite(message.createdAt) || message.createdAt < 0 || messageCount >= 5000) return [];
        messageCount++;
        return [{ id: message.id, author: message.author.trim() || "You", text: message.text.trim(), createdAt: message.createdAt }];
      });
      if (!messages.length) continue;
      commentIds.add(raw.id);
      comments.push({ id: raw.id, ...(elementId ? { elementId } : {}), anchor: { x: raw.anchor.x, y: raw.anchor.y }, messages, ...(typeof raw.resolved === "boolean" ? { resolved: raw.resolved } : {}) });
    }
    return { id, name: name.slice(0, 80), canvasState: { zoom: state.zoom, panX: state.panX, panY: state.panY, backgroundColor, boardColorFollowsTheme: typeof state.boardColorFollowsTheme === "boolean" ? state.boardColorFollowsTheme : backgroundColor === "#ffffff", ...(guides?.length ? { guides } : {}) }, elements: normalizedElements, ...(layers.length ? { layers } : {}), ...(visibilityPresets.length ? { visibilityPresets } : {}), ...(normalizeStyleLibrary(rawStyleLibrary) ? { styleLibrary: normalizeStyleLibrary(rawStyleLibrary) } : {}), ...(normalizeBookmarks(rawBookmarks).length ? { bookmarks: normalizeBookmarks(rawBookmarks) } : {}), ...(comments.length ? { comments } : {}) };
  };
  const sourcePages = Array.isArray(canvasSection.pages) ? canvasSection.pages : undefined;
  if (!sourcePages || sourcePages.length < 1 || sourcePages.length > 100) return undefined;
  const elementBudget = { remaining: MAX_DOCUMENT_ELEMENT_NODES, remainingStrokePoints: MAX_DOCUMENT_STROKE_POINTS };
  const pages = sourcePages.map((page, index) => {
    if (!isRecord(page)) return undefined;
    const state = isRecord(page.canvasState) ? page.canvasState : {};
    return normalizePage(typeof page.id === "string" ? page.id : crypto.randomUUID(), typeof page.name === "string" ? page.name : "Page " + (index + 1), state, page.elements, elementBudget, page.layers, page.visibilityPresets, page.styleLibrary, page.bookmarks, page.comments);
  });
  if (pages.some((page) => !page)) return undefined;
  const normalized = pages as SketchPage[];
  if (new Set(normalized.map((page) => page.id)).size !== normalized.length) return undefined;
  const requestedPageId = canvasSection.activePageId;
  const activePageId = normalized.some((page) => page.id === requestedPageId) ? String(requestedPageId) : normalized[0].id;
  const sync = isRecord(value.windowsSync) ? value.windowsSync : undefined;
  const validClockMap = (raw: unknown) => {
    if (!isRecord(raw) || Object.keys(raw).length > 100_000) return {};
    return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, number] => entry[0].length <= 240 && finite(entry[1]) && entry[1] >= 0));
  };
  const windowsSync = sync?.version === 1 && finite(sync.updatedAt) && sync.updatedAt >= 0 && typeof sync.deviceId === "string" && sync.deviceId.length <= 100
    ? { version: 1 as const, updatedAt: sync.updatedAt, deviceId: sync.deviceId, clocks: validClockMap(sync.clocks), tombstones: validClockMap(sync.tombstones) }
    : undefined;
  return { format: "SketchDraw", version: SKETCH_FORMAT_VERSION, activePageId, pages: normalized, ...(windowsSync ? { windowsSync } : {}) };
}

export function sketchFileResourceError(file: SketchFile): string | undefined {
  let nodeCount = 0;
  let strokePointCount = 0;
  const visit = (elements: Element[], depth: number): string | undefined => {
    if (depth > MAX_ELEMENT_DEPTH) return "This sketch contains groups nested too deeply to save safely.";
    for (const element of elements) {
      nodeCount += 1;
      if (nodeCount > MAX_DOCUMENT_ELEMENT_NODES) return "This sketch contains too many canvas objects to save safely.";
      if (element.type === "group") {
        if (element.elements.length > MAX_ELEMENTS_PER_PAGE) return "A group contains too many canvas objects to save safely.";
        const error = visit(element.elements, depth + 1);
        if (error) return error;
      }
      const countLabel = (label: { text: string }) => {
        if (depth + 1 > MAX_ELEMENT_DEPTH) return "This sketch contains labels nested too deeply to save safely.";
        nodeCount += 1;
        if (nodeCount > MAX_DOCUMENT_ELEMENT_NODES) return "This sketch contains too many canvas objects to save safely.";
        if (label.text.length > MAX_CANVAS_TEXT_LENGTH) return `Canvas text exceeds the ${MAX_CANVAS_TEXT_LENGTH.toLocaleString()}-character save limit.`;
        return undefined;
      };
      if ("label" in element && element.label) {
        const labelError = countLabel(element.label);
        if (labelError) return labelError;
      }
      if ("connectorLabels" in element && element.connectorLabels) {
        for (const label of element.connectorLabels) {
          const labelError = countLabel(label);
          if (labelError) return labelError;
        }
      }
      if (element.type === "freehand") {
        if (element.points.length > MAX_STROKE_POINTS) return `A stroke exceeds the ${MAX_STROKE_POINTS.toLocaleString()}-point save limit.`;
        strokePointCount += element.points.length;
        if (strokePointCount > MAX_DOCUMENT_STROKE_POINTS) return `This sketch exceeds the ${MAX_DOCUMENT_STROKE_POINTS.toLocaleString()}-point save limit.`;
      } else if (element.type === "text" && element.text.length > MAX_CANVAS_TEXT_LENGTH) {
        return `Canvas text exceeds the ${MAX_CANVAS_TEXT_LENGTH.toLocaleString()}-character save limit.`;
      }
    }
    return undefined;
  };
  if (file.pages.length > 100) return "A sketch can contain up to 100 pages.";
  if (!file.pages.length) return "A sketch must contain at least one page.";
  for (const page of file.pages) {
    if (page.elements.length > MAX_ELEMENTS_PER_PAGE) return "A page contains too many canvas objects to save safely.";
    if (!validReferences(page.elements)) return `Page "${page.name}" has duplicate object IDs or invalid connector bindings.`;
    const error = visit(page.elements, 0);
    if (error) return error;
  }
  return undefined;
}
