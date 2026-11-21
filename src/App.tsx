import { batch, createEffect, createMemo, createSignal, For, lazy, on, onCleanup, onMount, Show, Suspense } from "solid-js";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readFile, readTextFile, watch, writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { getVersion } from "@tauri-apps/api/app";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Update } from "@tauri-apps/plugin-updater";
import "./App.css";
import "/src/styles/app/web-preview.css";
import type { PdfRasterPage } from "./features/export/pdf-renderer";
import sketchDrawMark from "../icons/sketchdraw-mark.svg";

import { SKETCH_CLIPBOARD_VERSION, SKETCH_FORMAT_VERSION } from "./model";
import type { Point, StrokePoint, ArrowHead, FlowchartShape, ArrowRoute, LineRoute, StrokeStyle, ShapeElement, TextElement, ImageElement, Element, GroupElement, Tool, ToolbarItem, CanvasState, CanvasSnapGuides, CanvasSnapTarget, SketchPage, SketchFile, Preview, Bounds, TextDraft, Theme, Binding, ShapeLabel, EdgeStyle, FontFamily, CanvasLayer, CanvasLayerVisibilityPreset } from "./model";
import { ensureIds, resolveBindings, copyElements, flatten, isConnector, isLabelShape, isConnectable, anchorPoint, nearestBinding, validReferences, labelBox, alignedTextStartX, textElementLines, textFont, textLayout, DEFAULT_TEXT_WRAP_WIDTH } from "./operations";
import type { ChecklistItem, NoteKind } from "./model";
import { buildNoteGroup, checklistIndexAt, noteCollapseHit, drawNoteCard, defaultNoteTitle, measureNoteInlineText, noteCardMaxScroll, toggleChecklistItem } from "./notes";
import { checklistTextLength, checklistToText, parseChecklistText } from "./features/notes/checklist";
import { importDrawioWithReport, importExcalidraw, exportDrawio, exportExcalidraw } from "./features/diagrams/interchange";
import { autoLayoutElements, type DiagramLayoutAlgorithm } from "./features/diagrams/auto-layout";
import { makeWebPreviewCard, webEmbedUrl } from "./features/canvas/web-preview";
import { DesktopPageTabs } from "./platform/windows/DesktopPageTabs";
import { WindowsShapePalette, type WindowsShapeChoice } from "./platform/windows/WindowsShapePalette";
import { TextToolPanel } from "./features/canvas/TextToolPanel";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { AppSettingsMenu } from "./components/AppSettingsMenu";
import { ToolbarOrderEditor } from "./components/ToolbarOrderEditor";
import { ViewSettingsPopover } from "./components/ViewSettingsPopover";
import { createCanvasGradient, createPatternCanvas, applyShadowToContext, clearShadowFromContext, applyBlendMode } from "./features/canvas/visual-effects";
import { ghostLayerElements, drawGhostLayer } from "./features/canvas/ghost-layer";
import { PressureCurveEditor } from "./components/PressureCurveEditor";
import { WindowsRadialMenu, type WindowsRadialAction, type WindowsRadialContext } from "./platform/windows/WindowsRadialMenu";
import { addToClipboard } from "./features/canvas/infinite-clipboard";
import { addFileCard, readSpatialLayout, writeSpatialLayout } from "./features/canvas/spatial-file-browser";
import { BASIC_SHAPES, FLOWCHART_SHAPES, GENERAL_SHAPES } from "./features/shapes/shape-catalog";
import { pointInPolygon } from "./features/canvas/geometry";
import { adjustShapeAtPoint, shapeAdjustmentHandles, shapeDetailPathObject, shapeFillRule, shapePathObject } from "./features/shapes/geometry";
import { arrowHeadPoints, connectorControlPoints, connectorPoint, defaultCurveControlPoints, forkGeometry, jaggedVertices, connectorPolylines, connectorProgressAtPoint, doubleConnectorPolylines, arrowHeadEntries, traceConnector } from "./features/connectors/geometry";
import { unionBounds, elementBounds, elementGridBounds, visibleElementBounds, distanceToSegment, lockAspectResizeBounds, resizeHandleAxes, type ResizeHandleAxes } from "./features/canvas/bounds";
import { ElementSpatialIndex } from "./features/canvas/spatial-index";
import { getToolLayers, reorderToolLayers, toggleToolLayer, type ToolLayerKind } from "./features/canvas/tool-layers";
import { changeCanvasLayerNesting, deleteCanvasLayers, descendantLayerIds, ensureCanvasLayerPath, fitAutoResizeContainers, fitContainerToContent, layerHidden, layerLocked, moveCanvasLayer, orderCanvasLayers, resizeContainerWithChildren } from "./features/canvas/structure";
import { translateElement } from "./features/canvas/translate";
import { createCanvasHistory } from "./features/canvas/history";
import { canvasStateForTouchGesture, gridStepForStyle, gridSvgPattern, isometricRowHeight, isometricRowOffset, pointerToWorld, snapCanvasPoint, strokePointFromPointer as makeStrokePoint, zoomCanvasStateAt } from "./features/canvas/input";
import { canGroupSelection, deletableSelectionCount as countDeletableSelection, focusedSelectionElement, isGroupSelection, primarySelectionIndex, selectedElements as getSelectedElements } from "./features/canvas/selection";
import { createCanvasRenderScheduler, drawShapeLabel, fontCss, shapeLabelSvg, themeInk } from "./features/canvas/rendering";
import { strokeDashPattern, strokeStyleLineGap } from "./features/canvas/stroke-style";
import { createCanvasSceneRenderer, transformHandlePoints } from "./features/canvas/scene-renderer";
import { createFreehandRenderer } from "./features/canvas/freehand-rendering";
import { CanvasInteractionOverlay } from "./features/canvas/CanvasInteractionOverlay";
import { parseEditablePath, updateEditablePath } from "./features/canvas/path-editing";
import { replaceElementText } from "./features/canvas/text-replace";
import { ObjectSearchDialog, type ObjectSearchResult } from "./features/canvas/ObjectSearchDialog";
import { createStrokeSampleGate } from "./features/canvas/stroke-input";
import { appendSimplifiedStrokePoint } from "./features/canvas/stroke-simplification";
import { appendLassoPoint, lassoSelectIndices } from "./features/canvas/lasso-selection";
import { ALT_TEXT_MAX_LENGTH, buildDocumentOutline, describeElement, type OutlineEntry } from "./features/accessibility/accessibility";
import { MAX_COLOR_TOKENS, MAX_STROKE_STYLES, MAX_STYLE_MODES, MAX_TEXT_STYLES, STYLE_SLOT_LABELS, resolveColorToken, wouldCreateAliasCycle, applyTokenDeep, bindingState, captureToken, countTokenUsage, isStructuralGroup, isStyleLibraryEmpty, newColorToken, newStrokeStyleToken, newTextStyleToken, refreshElementList, removeBinding, supportedSlots } from "./features/styles/style-library";
import "./features/accessibility/accessibility.css";
import { reflowAutoLayoutFrames } from "./features/canvas/auto-layout-frame";
import type { CanvasBookmark, LiveDiagramFormat } from "./model";
import { LIVE_DIAGRAM_FORMATS, findLineForElement, generateLiveDiagram, loadLiveDiagramParser, matchLineElements } from "./features/diagrams/live-diagram";
import { MAX_BOOKMARKS_PER_PAGE, adjacentFrame, collectFrames, pageFrames } from "./features/navigation/frame-navigation";
import { MAX_PDF_IMPORT_PAGES, renderPdfPages } from "./features/files/pdf-import";
import type { StyleLibrary, StyleSlot } from "./model";
import { MAX_STROKE_POINTS } from "./features/canvas/stroke-limits";
import { isRecord, normalizeElement, parseSketchFile } from "./features/files/parse-sketch";
import { compareNamedDocumentSnapshot, parsePortableNamedSnapshots, readNamedDocumentSnapshots, serializePortableNamedSnapshots, writeNamedDocumentSnapshots, type NamedDocumentSnapshot } from "./features/document/named-snapshots";
import { withSketchExtension, normalizeFileUri, isSketchPath, isMissingFileError, displayPathName, filePathIdentity } from "./features/files/paths";
import { isWindowsPlatform } from "./platform/runtime";
import type { PaletteCommand } from "./platform/windows/CommandPalette";
import { createWindowsSyncMetadata } from "./platform/windows/sync";
import { DEFAULT_WINDOWS_SHORTCUTS, WINDOWS_SHORTCUTS, displayShortcut, formatShortcutBindings, loadWindowsShortcuts, matchesWindowsMouseShortcut, matchesWindowsShortcut, normalizeShortcut, shortcutFromMouseEvent, type WindowsShortcutId, type WindowsShortcutMap, type WindowsShortcutSlot } from "./platform/windows/shortcuts";
import { createDocumentSession } from "./features/document/document-session";
import { createDocumentSnapshotCoordinator } from "./features/document/document-snapshot";
import { createDocumentController } from "./features/document/document-controller";
import type { DocumentControllerStatus } from "./features/document/document-types";
import { serializeSketchSnapshot } from "./features/files/document-codec";
import { sketchFileStore } from "./features/files/sketch-file-store";
import { sketchRecoveryStore } from "./features/files/sketch-recovery-store";
import { createLocalDocumentArchive } from "./features/files/local-archive";
import { type OrderedToolbarEntry, toolbarItemsForCurrentPlatform, defaultToolbarLayout, readToolbarLayout } from "./app/toolbar-layout";
import { FONT_FAMILY_CHOICES, type WhiteboardStyle, type DisplayMetrics, readDisplayMetrics, GRID_SIZE, DEFAULT_UI_ACCENT, BOARD_COLORS, UI_ACCENTS, TOOLBAR_COLORS, BOARD_COLOR_NAMES, readPreference, readWhiteboardStyle, ERASER_SIZE_PRESETS, ARROW_ROUTES, LINE_ROUTES } from "./app/canvas-options";
import { THEME_OPTIONS, readThemePreference, writeThemePreference, applyTheme, resolvedColorScheme } from "./app/theme";
import { createDialogState } from "./app/dialog-state";
import { rotateCanvasPoint, emptyCanvas, cloneElements, isShapeLike, isShapeLikeType } from "./app/canvas-helpers";
import { WindowsToolBar } from "./platform/windows/WindowsToolBar";
const OPEN_POPOVER_DETAILS_SELECTOR = ".topbar-menu[open], .menu-dropdown[open], .page-menu[open]";


type TouchGesture = { fingerCount: 2 | 3; action: "panZoom"; initialDistance: number; initialZoom: number; initialPanX: number; initialPanY: number; initialMidpoint: Point; worldAnchor: Point };
const StyleLibraryPanel = lazy(() => import("./features/styles/StyleLibraryPanel").then(module => ({ default: module.StyleLibraryPanel })));
const LiveDiagramPanel = lazy(() => import("./features/diagrams/LiveDiagramPanel").then(module => ({ default: module.LiveDiagramPanel })));
const FrameNavigatorPanel = lazy(() => import("./features/navigation/FrameNavigatorPanel").then(module => ({ default: module.FrameNavigatorPanel })));
const DocumentOutlineDialog = lazy(() => import("./features/accessibility/DocumentOutlineDialog").then(module => ({ default: module.DocumentOutlineDialog })));
const HelpDialog = lazy(() => import("./components/HelpDialog").then(module => ({ default: module.HelpDialog })));


const WindowsCommandPalette = lazy(async () => { const module = await import("./platform/windows/CommandPalette"); return { default: module.CommandPalette }; });
const WindowsDocumentTabs = lazy(async () => { const module = await import("./platform/windows/DocumentTabs"); return { default: module.DocumentTabs }; });
const WindowsKeyboardShortcutsDialog = lazy(async () => { const module = await import("./platform/windows/KeyboardShortcutsDialog"); return { default: module.KeyboardShortcutsDialog }; });
const CanvasMinimap = lazy(async () => { const module = await import("./components/CanvasMinimap"); return { default: module.CanvasMinimap }; });
const WindowsFocusTools = lazy(async () => { const module = await import("./platform/windows/WindowsFocusTools"); return { default: module.WindowsFocusTools }; });

function App() {
  async function chooseSketchDocument() {
    const selected = await open({ title: "Open SketchDraw file", multiple: false, pickerMode: "document", filters: [{ name: "SketchDraw", extensions: ["sketch"] }] });
    return typeof selected === "string" ? selected : null;
  }
  async function createSketchDocument(fileName: string) {
    return save({ title: "Create SketchDraw file", defaultPath: fileName, filters: [{ name: "SketchDraw", extensions: ["sketch"] }] });
  }
  const [documentRevision, setDocumentRevision] = createSignal(0);
  const advanceDocumentRevision = () => setDocumentRevision(revision => revision + 1);
  const [rootElements, setElementsSignal] = createSignal<Element[]>([]);
  const [groupEditPath, setGroupEditPathSignal] = createSignal<string[]>([]);
  const activeElementSpatialIndex = new ElementSpatialIndex();
  function elementsAtGroupPath(items: Element[], path: string[]): Element[] | undefined {
    let scope = items;
    for (const id of path) {
      const group = scope.find((item): item is GroupElement => item.type === "group" && item.id === id);
      if (!group) return undefined;
      scope = group.elements;
    }
    return scope;
  }
  function replaceElementsAtGroupPath(items: Element[], path: string[], replacement: Element[]): Element[] {
    if (!path.length) return replacement;
    const [id, ...rest] = path;
    let found = false;
    const updated = items.map(item => {
      if (item.type !== "group" || item.id !== id) return item;
      const children = rest.length ? replaceElementsAtGroupPath(item.elements, rest, replacement) : replacement;
      if (children === item.elements) return item;
      found = true;
      return { ...item, elements: children };
    });
    return found ? updated : items;
  }
  const tracksGroupEditBounds = (group: GroupElement) => {
    if (group.note) return false;
    if (!group.container) return true;
    return !group.container.lockedSize && (group.container.kind === "container" && !group.container.clipChildren || group.container.autoResize === true);
  };
  function fitEditedGroupBounds(items: Element[], path: string[], depth = 0): Element[] {
    const id = path[depth];
    if (!id) return items;
    const index = items.findIndex((item): item is GroupElement => item.type === "group" && item.id === id);
    if (index < 0) return items;
    const group = items[index] as GroupElement;
    const children = depth === path.length - 1 ? group.elements : fitEditedGroupBounds(group.elements, path, depth + 1);
    let updated = children === group.elements ? group : { ...group, elements: children };
    if (tracksGroupEditBounds(updated)) {
      const fitted = fitContainerToContent(updated, updated.container?.padding ?? 3);
      const before = updated.bounds; const after = fitted.bounds;
      if (after && (!before || before.x !== after.x || before.y !== after.y || before.w !== after.w || before.h !== after.h)) {
        if (before && updated.rotation) {
          const centerBefore = { x: before.x + before.w / 2, y: before.y + before.h / 2 };
          const centerAfter = { x: after.x + after.w / 2, y: after.y + after.h / 2 };
          const delta = { x: centerAfter.x - centerBefore.x, y: centerAfter.y - centerBefore.y };
          const rotated = rotateCanvasPoint(delta, { x: 0, y: 0 }, updated.rotation);
          const correction = { x: rotated.x - delta.x, y: rotated.y - delta.y };
          if (Math.hypot(correction.x, correction.y) > 1e-7) {
            updated = { ...fitted, elements: fitted.elements.map(child => translateElement(child, correction.x, correction.y)) };
            updated = fitContainerToContent(updated, updated.container?.padding ?? 3);
          } else updated = fitted;
        } else updated = fitted;
      }
    }
    if (updated === group) return items;
    const next = items.slice(); next[index] = updated;
    return next;
  }
  const elements = () => elementsAtGroupPath(rootElements(), groupEditPath()) ?? [];
  const canonicalElements = () => rootElements();
  const setGroupEditPath = (path: string[]) => {
    setGroupEditPathSignal(path);
    activeElementSpatialIndex.update(elementsAtGroupPath(rootElements(), path) ?? rootElements());
  };
  const groupEditBreadcrumbs = () => {
    let scope = rootElements();
    const groups: GroupElement[] = [];
    for (const id of groupEditPath()) {
      const group = scope.find((item): item is GroupElement => item.type === "group" && item.id === id);
      if (!group) break;
      groups.push(group); scope = group.elements;
    }
    return groups;
  };
  const groupEditTransforms = () => groupEditBreadcrumbs().map(group => {
    const bounds = elementBounds({ ...group, rotation: 0 });
    return { center: { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, rotation: group.rotation ?? 0 };
  });
  const groupEditContextScenes = () => {
    const groups = groupEditBreadcrumbs();
    if (!groups.length) return [];
    const scenes: { elements: Element[]; sourceElements: Element[]; transforms: { center: Point; rotation: number }[] }[] = [];
    const roots = canonicalElements();
    scenes.push({ elements: roots.filter(item => item.id !== groups[0].id), sourceElements: roots, transforms: [] });
    for (let index = 0; index < groups.length - 1; index++) {
      const parent = groups[index]; const next = groups[index + 1];
      scenes.push({ elements: parent.elements.filter(item => item.id !== next.id), sourceElements: parent.elements, transforms: groupEditTransforms().slice(0, index + 1) });
    }
    return scenes;
  };
  const groupEditContextScenesMemo = createMemo(groupEditContextScenes);
  const groupEditCurrentName = () => { const groups = groupEditBreadcrumbs(); return groups[groups.length - 1]?.container?.name || "Group"; };
  const groupEditBoundary = () => {
    const groups = groupEditBreadcrumbs(); const group = groups[groups.length - 1];
    if (!group) return undefined;
    const boundary = tracksGroupEditBounds(group) ? fitContainerToContent(group, group.container?.padding ?? 3) : group;
    return { bounds: boundary.bounds ?? elementBounds({ ...boundary, rotation: 0 }), color: accentColor() };
  };
  const groupEditPointToScope = (point: Point): Point => {
    const transforms = groupEditTransforms();
    for (const transform of transforms) point = rotateCanvasPoint(point, transform.center, -transform.rotation);
    return point;
  };
  const scopePointToGroupEdit = (point: Point): Point => {
    const transforms = groupEditTransforms();
    for (let index = transforms.length - 1; index >= 0; index--) point = rotateCanvasPoint(point, transforms[index].center, transforms[index].rotation);
    return point;
  };
  const exitGroupEditingTo = (depth: number) => {
    const path = groupEditPath();
    if (!path.length) return;
    const targetDepth = Math.max(0, Math.min(path.length, depth));
    if (targetDepth === path.length) return;
    if (textDraft()) commitTextDraft();
    const exitedGroup = groupEditBreadcrumbs()[targetDepth];
    const parentPath = path.slice(0, targetDepth);
    setGroupEditPath(parentPath);
    setSelectedIndices([]);
    if (exitedGroup) {
      const index = elements().findIndex(item => item.id === exitedGroup.id);
      if (index >= 0) setSelectedIndices([index]);
    }
  };
  const enterGroupEditing = (index: number, group: GroupElement) => {
    if (!group.id || group.locked || boardLocked() || readOnlyView()) return;
    if (elements()[index]?.id !== group.id) return;
    setGroupEditPath([...groupEditPath(), group.id]);
    setSelectedIndices([]); setTool("select"); setSidebarTab("properties"); setStyleMenuMode("full");
  };
  const reflowFrames = (items: Element[]) => reflowAutoLayoutFrames(items);
  function setElements(next: Element[] | ((previous: Element[]) => Element[])) {
    advanceDocumentRevision();
    const path = groupEditPath();
    return setElementsSignal(previousRoot => {
      const previousScope = elementsAtGroupPath(previousRoot, path);
      if (!previousScope) return previousRoot;
      const requested = typeof next === "function" ? next(previousScope) : next;
      const candidate = replaceElementsAtGroupPath(previousRoot, path, requested);
      const normalized = reflowFrames(fitAutoResizeContainers(resolveBindings(ensureIds(candidate))));
      const updated = fitEditedGroupBounds(normalized, path);
      activeElementSpatialIndex.update(elementsAtGroupPath(updated, path) ?? updated);
      return updated;
    });
  }
  function replaceElementAtIndex(items: Element[], index: number, element: Element) {
    if (items[index] === element) return items;
    const updated = items.slice();
    updated[index] = element;
    return updated;
  }
  // Pointer drags run once per display frame. Keep their immutable preview
  // updates cheap: update layout only below changed roots, while the incremental
  // index refreshes changed objects only.
  function setElementsTransient(next: Element[] | ((previous: Element[]) => Element[]), changedIndices?: readonly number[], skipLayout = false) {
    advanceDocumentRevision();
    const path = groupEditPath();
    return setElementsSignal(previousRoot => {
      const previous = elementsAtGroupPath(previousRoot, path);
      if (!previous) return previousRoot;
      const edited = typeof next === "function" ? next(previous) : next;
      let updated = edited;
      if (!skipLayout) {
        if (!changedIndices?.length) updated = reflowFrames(fitAutoResizeContainers(edited));
        else {
          let laidOut = edited;
          for (const index of changedIndices) {
            const element = laidOut[index];
            if (!element) continue;
            const normalized = reflowFrames(fitAutoResizeContainers([element]))[0] ?? element;
            if (normalized !== element) {
              if (laidOut === edited) laidOut = edited.slice();
              laidOut[index] = normalized;
            }
          }
          updated = laidOut;
        }
      }
      const updatedRoot = replaceElementsAtGroupPath(previousRoot, path, updated);
      const visible = elementsAtGroupPath(updatedRoot, path) ?? updatedRoot;
      if (changedIndices) activeElementSpatialIndex.updateChanged(visible, changedIndices);
      else activeElementSpatialIndex.update(visible);
      return updatedRoot;
    });
  }
  const [canvasState, setCanvasStateSignal] = createSignal<CanvasState>(emptyCanvas());
  const setCanvasState: typeof setCanvasStateSignal = next => { advanceDocumentRevision(); return setCanvasStateSignal(next); };
  const documentSession = createDocumentSession();
  const {
    pages, setPages: setPagesSignal,
    activePageId, setActivePageId: setActivePageIdSignal,
    activePath, setActivePath,
    readOnlyView, setReadOnlyView,
    dirty, setDirty: setDirtySignal,
    saving, setSaving,
    savedAt, setSavedAt,
    windowsSyncMetadata, setWindowsSyncMetadata,
  } = documentSession;
  const setPages: typeof setPagesSignal = next => { advanceDocumentRevision(); return setPagesSignal(next); };
  const setActivePageId: typeof setActivePageIdSignal = next => { advanceDocumentRevision(); setGroupEditPath([]); return setActivePageIdSignal(next); };
  const setDirty = (value: boolean) => {
    if (value) advanceDocumentRevision();
    setDirtySignal(value);
  };
  const toolLayers = createMemo(() => getToolLayers(elements(), pages().find(page => page.id === activePageId())?.layers ?? []));
  const {
    renameFileOpen, setRenameFileOpen, styleLibraryOpen, setStyleLibraryOpen,
    outlineOpen, setOutlineOpen, navigatorOpen, setNavigatorOpen,
    commandPaletteOpen, setCommandPaletteOpen,
    shortcutDialogOpen, setShortcutDialogOpen,
    showPressureCurve, setShowPressureCurve,
    layerPanelOpen, setLayerPanelOpen, helpOpen, setHelpOpen,
    toolBarOpen, setToolBarOpen, showClearConfirm, setShowClearConfirm,
    exportOptionsOpen, setExportOptionsOpen,
    toolbarOrganizerOpen, setToolbarOrganizerOpen, moreToolsOpen, setMoreToolsOpen,
    namedSnapshotsOpen, setNamedSnapshotsOpen, objectSearchOpen, setObjectSearchOpen,
    webEmbedDialog, setWebEmbedDialog,
  } = createDialogState();
  const [renameFileName, setRenameFileName] = createSignal("");
  const [renameFileError, setRenameFileError] = createSignal("");
  const [topbarHeight, setTopbarHeight] = createSignal(66);
  
  const [moreBrushPickerOpen, setMoreBrushPickerOpen] = createSignal(false);
  const showWelcomeScreen = () => !activePath();
  const [tool, setTool] = createSignal<Tool>("pen");
  const [color, setColor] = createSignal("#252525");
  const [thickness, setThickness] = createSignal(2);
  const [eraserSize, setEraserSize] = createSignal(2);
  const [thicknessPickerMode, setThicknessPickerMode] = createSignal<"presets" | "stepper">(readPreference("sketchdraw-thickness-picker", "presets") === "stepper" ? "stepper" : "presets");
  const [penPressure] = createSignal(true);
  const [penTilt] = createSignal(true);
  const [penEraser] = createSignal(true);
  // Select and Lasso are separate toolbar tools that share the Select tool: Lasso switches the empty-space drag to a freeform loop.
  const [selectionMode, setSelectionMode] = createSignal<"box" | "lasso">("box");
  const [liveEditor, setLiveEditor] = createSignal<{ sessionId: string; format: LiveDiagramFormat; source: string }>();
  const [liveStatus, setLiveStatus] = createSignal<{ kind: "idle" | "ok" | "error"; message: string }>({ kind: "idle", message: "" });
  const [liveLinkedLine, setLiveLinkedLine] = createSignal<number>();
  let liveTextarea: HTMLTextAreaElement | undefined; let liveApplyTimer: number | undefined; let liveApplyGeneration = 0; let liveSyncSuppressed = false; let liveUndoAt = 0;
  let selectedNoteCardEdit: { index: number; before: Element[]; changed: boolean } | undefined; let selectedNoteCardEditTimer: number | undefined;
  const [screenReaderMessage, setScreenReaderMessage] = createSignal("");
  const [laserColor, setLaserColor] = createSignal((() => { const value = readPreference("sketchdraw-laser-color", "#ff3265"); return /^#[\da-f]{6}$/i.test(value) ? value : "#ff3265"; })());
  const [laserThickness, setLaserThickness] = createSignal(Math.max(1, Math.min(24, Number(readPreference("sketchdraw-laser-thickness", "5")) || 5)));
  const [laserFadeDuration, setLaserFadeDuration] = createSignal(Math.max(250, Math.min(5000, Number(readPreference("sketchdraw-laser-fade", "1100")) || 1100)));
  const [laserRainbow, setLaserRainbow] = createSignal(readPreference("sketchdraw-laser-rainbow", "false") === "true");
  const [error, setError] = createSignal("");
  const [preview, setPreview] = createSignal<Preview>();
  const [selectedIndices, setSelectedIndices] = createSignal<number[]>([]);
  const [copiedObjectStyle, setCopiedObjectStyle] = createSignal<{ type: Element["type"]; style: Record<string, unknown> }>();
  const [hoveredIndex, setHoveredIndex] = createSignal<number>();
  const [noteToggleHovered, setNoteToggleHovered] = createSignal(false);
  const [showGrid, setShowGrid] = createSignal(true);
  const [showMinimap, setShowMinimap] = createSignal(readPreference("sketchdraw-canvas-minimap", readPreference("sketchdraw-windows-minimap", isWindowsPlatform() ? "true" : "false")) !== "false");
  const [shortcuts, setShortcuts] = createSignal<WindowsShortcutMap>(isWindowsPlatform() ? loadWindowsShortcuts() : { ...DEFAULT_WINDOWS_SHORTCUTS });
  const [presentationMode, setPresentationMode] = createSignal(false);
  const [radialMenu, setRadialMenu] = createSignal<{ x: number; y: number; world: Point; targetIndex?: number; context: WindowsRadialContext } | null>(null);
  const [layerPresetName, setLayerPresetName] = createSignal("");
  const [selectedLayerPresetId, setSelectedLayerPresetId] = createSignal("");
  const [presentationTarget, setPresentationTarget] = createSignal<"pages" | "frames">("pages");
  const [presentationTransition, setPresentationTransition] = createSignal<"instant" | "fade" | "slide">();
  let presentationTransitionOutTimer: number | undefined;
  let presentationTransitionClearTimer: number | undefined;
  const [presentationFrameIndex, setPresentationFrameIndex] = createSignal(-1);
  const [openSketchPaths, setOpenSketchPaths] = createSignal<string[]>([]);
  const [whiteboardStyle, setWhiteboardStyle] = createSignal<WhiteboardStyle>(readWhiteboardStyle());
  const [snapToGrid, setSnapToGrid] = createSignal(false);
  const [snapToObjects, setSnapToObjects] = createSignal(true);
  const [snapMovesToPixel] = createSignal(readPreference("sketchdraw-snap-moves-to-pixel", readPreference("sketchdraw-snap-moves-to-ten", "true")) !== "false");
  const [measureMode, setMeasureMode] = createSignal(false);
  const [measureSourceIndex, setMeasureSourceIndex] = createSignal<number>();
  const [measurement, setMeasurement] = createSignal<{ start: Point; end: Point; detail?: { gapX: number; gapY: number; distance: number; alignment: string; equalSpacing?: { axis: "x" | "y"; gap: number } } }>();
  const [pathNodeEditMode, setPathNodeEditMode] = createSignal(false);
  const [selectedPathNodeIndex, setSelectedPathNodeIndex] = createSignal<number>();
  const [fillEnabled, setFillEnabled] = createSignal(false);
  const [fillColor, setFillColor] = createSignal("#6b91c9");
  const [fillOpacity, setFillOpacity] = createSignal(0.2);
  const [lineStyle, setLineStyle] = createSignal<StrokeStyle>("solid");
  type BrushMode = "fine" | "pencil" | "brush" | "marker" | "highlighter" | "chalk";
  const [brushMode, setBrushMode] = createSignal<BrushMode>("fine");
  const [lineRoute, setLineRouteValue] = createSignal<LineRoute>(readPreference("sketchdraw-orthogonal-connectors", "false") === "true" ? "elbow" : "straight");
  const setLineRoute = (value: LineRoute) => { if (orthogonalConnectors() && value !== "elbow") return; setLineRouteValue(value); };
  const [arrowRoute, setArrowRouteValue] = createSignal<ArrowRoute>(readPreference("sketchdraw-orthogonal-connectors", "false") === "true" ? "elbow" : "straight");
  const setArrowRoute = (value: ArrowRoute) => { if (orthogonalConnectors() && value !== "elbow") return; setArrowRouteValue(value); };
  const [orthogonalConnectors] = createSignal(readPreference("sketchdraw-orthogonal-connectors", "false") === "true");
  const [layoutAlgorithm] = createSignal<DiagramLayoutAlgorithm>((() => { const value = readPreference("sketchdraw-layout-algorithm", "layered"); return (["layered", "mrtree", "radial", "force", "stress"] as string[]).includes(value) ? value as DiagramLayoutAlgorithm : "layered"; })());
  const [layoutSpacing] = createSignal(48);
  const [flowchartShape, setFlowchartShape] = createSignal<FlowchartShape>("process");
  const [edgeStyle] = createSignal<EdgeStyle>("sharp");
  const [cornerRadius] = createSignal(14);
  const [defaultStartHead, setDefaultStartHead] = createSignal<ArrowHead>("none");
  const [defaultEndHead, setDefaultEndHead] = createSignal<ArrowHead>("open");
  const [defaultLineStartHead, setDefaultLineStartHead] = createSignal<ArrowHead>("none");
  const [defaultLineEndHead, setDefaultLineEndHead] = createSignal<ArrowHead>("none");
  const [defaultForkUpperHead] = createSignal<ArrowHead>("open");
  const [defaultForkLowerHead] = createSignal<ArrowHead>("open");
  const [boardColor, setBoardColor] = createSignal("#ffffff");
  const [boardColorFollowsTheme, setBoardColorFollowsTheme] = createSignal(true);
  const [boardLocked, setBoardLocked] = createSignal(false);
  const [sidebarTab, setSidebarTab] = createSignal<"properties">("properties");
  const [selectedLayerKeys, setSelectedLayerKeys] = createSignal<ToolLayerKind[]>([]);
  const [styleMenuMode, setStyleMenuMode] = createSignal<"quick" | "full">("quick");
  const [inspectorCollapsed, setInspectorCollapsed] = createSignal(readPreference("sketchdraw-inspector-collapsed", "false") === "true");
  const [quickStylePopover, setQuickStylePopover] = createSignal<"color" | "thickness" | "fill" | "route" | "lineStyle" | "heads" | "laser" | "brushes" | "text">();
  const [autosaveSeconds, setAutosaveSeconds] = createSignal<5 | 10>(readPreference("sketchdraw-autosave-seconds", "10") === "5" ? 5 : 10);
  const [interfaceScale, setInterfaceScale] = createSignal((() => { const value = Number(readPreference("sketchdraw-interface-scale", "1")); return [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4].includes(value) ? value : 1; })());
  const initialToolbarLayout = readToolbarLayout();
  const [toolbarOrder, setToolbarOrder] = createSignal<ToolbarItem[]>(initialToolbarLayout.toolbar);
  const [moreToolsOrder, setMoreToolsOrder] = createSignal<ToolbarItem[]>(initialToolbarLayout.more);
  const [whiteboardMode] = createSignal(readPreference("sketchdraw-whiteboard-mode", "false") === "true");
  const [historyActionsVisible, setHistoryActionsVisible] = createSignal(readPreference("sketchdraw-history-actions-visible", "true") !== "false");
  const [displayMetrics, setDisplayMetrics] = createSignal<DisplayMetrics>(readDisplayMetrics());
  const [toolbarColorChoice, setToolbarColorChoice] = createSignal((() => { const value = readPreference("sketchdraw-toolbar-color", "auto"); if (value.toLowerCase() === "#252c31") return "#171717"; return value === "auto" || /^#[\da-f]{6}$/i.test(value) ? value : "auto"; })());
  const [appVersion, setAppVersion] = createSignal("...");
  const [updateCheck, setUpdateCheck] = createSignal<"idle" | "checking" | "current" | "available" | "permission" | "unavailable" | "installing" | "error">("idle");
  const [updateVersion, setUpdateVersion] = createSignal<string>();
  const [updateNoticeVersion, setUpdateNoticeVersion] = createSignal<string>();
  let pendingUpdate: Update | undefined;
  const storedDefaultFontSize = Number(readPreference("sketchdraw-default-font-size", "12"));
  const [defaultFontSize, setDefaultFontSize] = createSignal(Number.isFinite(storedDefaultFontSize) && storedDefaultFontSize >= 8 && storedDefaultFontSize <= 160 ? Math.round(storedDefaultFontSize) : 12);
  const rememberFontSize = (requestedSize: number) => {
    if (!Number.isFinite(requestedSize)) return defaultFontSize();
    const size = Math.round(Math.max(8, Math.min(160, requestedSize)));
    setDefaultFontSize(size);
    try { localStorage.setItem("sketchdraw-default-font-size", String(size)); } catch { /* The selected size remains active for this session. */ }
    return size;
  };
  const [defaultFontFamily, setDefaultFontFamily] = createSignal<FontFamily>("sans");
  const [defaultBold, setDefaultBold] = createSignal(false);
  const [defaultItalic, setDefaultItalic] = createSignal(false);
  const [defaultUnderline, setDefaultUnderline] = createSignal(false);
  const [defaultTextAlign, setDefaultTextAlign] = createSignal<"left" | "center" | "right">("left");
  const [defaultListType, setDefaultListType] = createSignal<"none" | "bullet" | "number">("none");
  const [windowsFullscreenMode, setWindowsFullscreenMode] = createSignal(false);
  const [recoveryPrompt, setRecoveryPrompt] = createSignal<{ path: string; snapshot: SketchFile; baselineRaw?: string }>();
  const [syncConflict, setSyncConflict] = createSignal<{ path: string; remote: string }>();
  const [documentControllerStatus, setDocumentControllerStatus] = createSignal<DocumentControllerStatus>("idle");
  const [exportFormat, setExportFormat] = createSignal<"png" | "svg" | "pdf">("png");
  const [exportWidth, setExportWidth] = createSignal(1600);
  const [exportHeight, setExportHeight] = createSignal(1000);
  const [exportPaper, setExportPaper] = createSignal<"custom" | "fit" | "a0" | "a1" | "a2" | "a3" | "a4" | "a5" | "b4" | "b5" | "letter" | "legal" | "tabloid" | "slide" | "square">("custom");
  const [exportOrientation, setExportOrientation] = createSignal<"portrait" | "landscape">("portrait");
  const [exportQuality, setExportQuality] = createSignal<"screen" | "high" | "print">("screen");
  const [exportTransparent, setExportTransparent] = createSignal(false);
  const [textDraft, setTextDraft] = createSignal<TextDraft>();
  const [textMode, setTextMode] = createSignal<"text" | "markdown" | "table" | NoteKind>("text");
  const [noteEditor, setNoteEditor] = createSignal<{ x: number; y: number; width: number; height: number; fontSize: number; kind: NoteKind; content: string; checklistItems?: ChecklistItem[]; checklistText?: string; title: string; resized?: boolean; editingIndex?: number }>();
  const [noteEditorSession, setNoteEditorSession] = createSignal(0);
  let noteEditorTextarea: HTMLTextAreaElement | undefined;
  let noteEditorChecklistTextarea: HTMLTextAreaElement | undefined;
  let noteEditorTitleInput: HTMLInputElement | undefined;
  const [importSummary, setImportSummary] = createSignal<{ fileName: string; format: string; kept: number; simplified: number; skipped: number; details?: string[] }>();
  const [namedSnapshots, setNamedSnapshots] = createSignal<NamedDocumentSnapshot[]>([]);
  const [namedSnapshotTitle, setNamedSnapshotTitle] = createSignal("");
  const [snapshotComparison, setSnapshotComparison] = createSignal<string[]>([]);
  const [snapshotVisuals, setSnapshotVisuals] = createSignal<{ before: string; current: string }>();
  const [objectSearchQuery, setObjectSearchQuery] = createSignal("");
  const [objectReplaceText, setObjectReplaceText] = createSignal("");
  const [webEmbedInput, setWebEmbedInput] = createSignal("");
  const [webEmbedError, setWebEmbedError] = createSignal("");
  const [activeWebPreview, setActiveWebPreview] = createSignal<{ id: string; url: string; embedUrl: string }>();
  createEffect(() => {
    const preview = activeWebPreview();
    if (preview && (!activePath() || !elements().some(item => item.type === "image" && item.id === preview.id && !!item.previewUrl))) setActiveWebPreview(undefined);
  });
  const [isPanning, setIsPanning] = createSignal(false);
  const [spaceDown, setSpaceDown] = createSignal(false);
  const [historyVersion, setHistoryVersion] = createSignal(0);
  const imageCache = new Map<string, HTMLImageElement>();
  const [canvasAssetRevision, setCanvasAssetRevision] = createSignal(0);
  const [themeMode, setThemeMode] = createSignal<Theme>(readThemePreference());
  const systemThemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
  const [systemColorScheme, setSystemColorScheme] = createSignal<"light" | "dark">(systemThemeMedia.matches ? "dark" : "light");
  applyTheme(themeMode(), systemColorScheme());
  createEffect(() => applyTheme(themeMode(), systemColorScheme()));
  const [accentColor, setAccentColor] = createSignal((() => {
    try { const saved = localStorage.getItem("sketchdraw-accent"); return saved && /^#[\da-f]{6}$/i.test(saved) ? saved : DEFAULT_UI_ACCENT; }
    catch { return DEFAULT_UI_ACCENT; }
  })());
  const [recentFiles, setRecentFiles] = createSignal<string[]>((() => {
    try { const value: unknown = JSON.parse(localStorage.getItem("sketchdraw-v8-recent-files") ?? localStorage.getItem("sketchdraw-v6-recent-files") ?? "[]"); if (!Array.isArray(value)) return []; const seen = new Set<string>(); return value.flatMap((path): string[] => { if (typeof path !== "string" || !isSketchPath(path)) return []; const key = filePathIdentity(path); if (seen.has(key)) return []; seen.add(key); return [path]; }).slice(0, 8); }
    catch { return []; }
  })());
  const ignoredRecentFileIdentities = new Set<string>();
  createEffect(() => {
    selectedIndices();
    const currentTool = tool();
    if (currentTool === "select") setStyleMenuMode("quick");
    setQuickStylePopover(undefined);
  });
  const [marquee, setMarquee] = createSignal<{ start: Point; end: Point; lasso?: Point[] }>();
  const [laserTrail, setLaserTrail] = createSignal<{ points: Point[]; opacity: number }>();
  let canvas!: HTMLCanvasElement;
  let exportPreviewCanvas!: HTMLCanvasElement;
  let exportPreviewVersion = 0;
  let canvasWrap!: HTMLElement;
  const [appTopbar, setAppTopbar] = createSignal<HTMLElement>();
  let menu!: HTMLDetailsElement;
  let importExportMenu!: HTMLDetailsElement;
  let viewMenu!: HTMLDetailsElement;
  let helpMenu!: HTMLDetailsElement;
  let appSettingsMenu!: HTMLDetailsElement;
  let drawing = false;
  let activeDrawingTool: Preview["type"] = "pen";
  let currentPoints: StrokePoint[] = [];
  let currentPointsRevision = 0;
  const strokeSampleGate = createStrokeSampleGate();
  let strokePointLimitReached = false;

  const freehandRenderer = createFreehandRenderer();
  onCleanup(freehandRenderer.dispose);
  createEffect(() => { activePath(); activePageId(); theme(); freehandRenderer.clearRasterCache(); });
  let penEraserDrawing = false;
  let laserTimer: number | undefined;
  let restartAutosave: (() => void) | undefined;
  let syncPollTimer: number | undefined;
  let syncObservationTimer: number | undefined;
  let panOrigin: { x: number; y: number; panX: number; panY: number } | undefined;
  const touchPointers = new Map<number, Point>();
  const ignoredTouchPointers = new Set<number>();
  let activePenPointerId: number | undefined;
  let touchGesture: TouchGesture | undefined;
  let windowsFocusWasFullscreen = false;
  let windowsFocusUsedDocumentFullscreen = false;
  let presentationOwnsFullscreen = false;
  let moveOrigin: { indices: number[]; point: Point; before: Element[]; moved: boolean; dx: number; dy: number; axisLock?: "x" | "y"; guides?: CanvasSnapGuides; snapTargets: { x: CanvasSnapTarget[]; y: CanvasSnapTarget[]; spacingBoxes?: Bounds[] }; targets: Map<string, Element> } | undefined;
  let labelMoveOrigin: { index: number; labelIndex: number; point: Point; grabOffset: Point; routeOnly: boolean; before: Element[]; moved: boolean; routePreview?: ShapeElement } | undefined;
  let marqueeOrigin: { point: Point; additive: boolean; moved: boolean; cropIndex?: number; lasso?: Point[] } | undefined;
  let resizeOrigin: { index: number; handle: string; axes: ResizeHandleAxes; start: Point; original: Element; before: Element[]; moved: boolean; bypassSnap?: boolean; guides?: CanvasSnapGuides; endpointGuide?: { axis: "x" | "y"; coordinate: number; point: Point }; routePreview?: ShapeElement } | undefined;
  type GroupResizePreviewData = { original: GroupElement; source: Bounds; target: Bounds; kind: "container" };
  const groupResizePreviewData = new WeakMap<GroupElement, GroupResizePreviewData>();
  let resizeFrame: number | undefined;
  let pendingResize: { origin: NonNullable<typeof resizeOrigin>; point: Point; lockAspect: boolean } | undefined;
  function flushResizePreview() {
    if (resizeFrame !== undefined) { cancelAnimationFrame(resizeFrame); resizeFrame = undefined; }
    const pending = pendingResize; pendingResize = undefined;
    if (!pending || resizeOrigin !== pending.origin) return;
    const resized = resizeElement(pending.origin.original, pending.origin.handle, pending.origin.start, pending.point, pending.lockAspect, true);
    setElementsTransient(replaceElementAtIndex(pending.origin.before, pending.origin.index, resized), [pending.origin.index], isConnector(pending.origin.original) || resized.type === "group" && groupResizePreviewData.has(resized));
  }
  function queueResizePreview(origin: NonNullable<typeof resizeOrigin>, point: Point, lockAspect: boolean) {
    pendingResize = { origin, point, lockAspect };
    if (resizeFrame === undefined) resizeFrame = requestAnimationFrame(flushResizePreview);
  }

  function makeGroupResizePreview(group: GroupElement, target: Bounds): GroupElement {
    const source = group.bounds ?? elementBounds(group);
    if (source.w <= 0 || source.h <= 0) return group;
    const preview = { ...group, bounds: target };
    groupResizePreviewData.set(preview, { original: group, source, target, kind: "container" });
    return preview;
  }

  function resizeElement(element: Element, handle: string, start: Point, point: Point, lockAspect = false, preview = false): Element {
    const maxSize = 16_384;
    const axes = resizeHandleAxes(handle);
    if (element.type === "freehand") return element;
    if (element.type === "flowchart" && handle.startsWith("shape:")) return adjustShapeAtPoint(element, handle.slice(6) as "shaft" | "head" | "inset", point);
    if (element.type === "line" || element.type === "arrow") return resizeConnector(element, handle, point);
    if (handle === "rotate") {
      const bounds = elementBounds(element); const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
      const before = Math.atan2(start.y - center.y, start.x - center.x); const after = Math.atan2(point.y - center.y, point.x - center.x);
      return { ...element, rotation: (element.rotation ?? 0) + (after - before) * 180 / Math.PI } as Element;
    }
    if (element.rotation) {
      const unrotated = { ...element, rotation: 0 } as Element;
      const bounds = elementBounds(unrotated); const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
      const localStart = rotateCanvasPoint(start, center, -element.rotation); const localPoint = rotateCanvasPoint(point, center, -element.rotation);
      const resized = resizeElement(unrotated, handle, localStart, localPoint, lockAspect, false); const next = elementBounds(resized);
      const anchor = (box: Bounds) => ({ x: axes.x ? axes.west ? box.x + box.w : box.x : box.x + box.w / 2, y: axes.y ? axes.north ? box.y + box.h : box.y : box.y + box.h / 2 });
      const fixedBefore = rotateCanvasPoint(anchor(bounds), center, element.rotation); const nextCenter = { x: next.x + next.w / 2, y: next.y + next.h / 2 };
      const fixedAfter = rotateCanvasPoint(anchor(next), nextCenter, element.rotation); const anchored = moveElement(resized, fixedBefore.x - fixedAfter.x, fixedBefore.y - fixedAfter.y);
      return { ...anchored, rotation: element.rotation } as Element;
    }
    if (element.type === "group") {
      const before = elementBounds(element); const dx = point.x - start.x; const dy = point.y - start.y;
      if (element.container?.lockedSize) return element;
      const resizeAxis = (origin: number, size: number, delta: number, leading: boolean) => {
        const nextSize = Math.max(25, Math.min(maxSize, leading ? size - delta : size + delta));
        return { origin: leading ? origin + size - nextSize : origin, size: nextSize };
      };
      const horizontal = axes.x ? resizeAxis(before.x, before.w, dx, axes.west) : { origin: before.x, size: before.w };
      const vertical = axes.y ? resizeAxis(before.y, before.h, dy, axes.north) : { origin: before.y, size: before.h };
      const target = { x: horizontal.origin, y: vertical.origin, w: horizontal.size, h: vertical.size };
      const resized = lockAspect ? lockAspectResizeBounds(before, target, handle, 25, 25, maxSize, maxSize) : target;
      if (preview && element.container && !element.container.autoResize && !element.container.autoLayout) return makeGroupResizePreview(element, resized);
      if (element.note) {
        const rebuilt = buildNoteGroup(resized.x, resized.y, element.note.kind, element.note.content, { width: resized.w, height: resized.h, fontSize: element.note.fontSize, title: element.note.title, collapsed: element.note.collapsed, scrollY: element.note.scrollY, checklistItems: element.note.checklist?.items });
        return { ...rebuilt, ...element, bounds: rebuilt.bounds, note: rebuilt.note, elements: rebuilt.elements.map((child, index) => element.elements[index]?.id ? { ...child, id: element.elements[index].id } as Element : child) };
      }
      return resizeContainerWithChildren(element, resized);
    }
    if (element.type === "text") {
      const delta = axes.x ? point.x - start.x : point.y - start.y;
      return { ...element, fontSize: Math.round(Math.max(8, Math.min(160, element.fontSize + delta * .3))) };
    }
    const bounds = elementBounds(element); const dx = point.x - start.x; const dy = point.y - start.y;
    const resizeAxis = (origin: number, size: number, delta: number, leading: boolean) => {
      const nextSize = Math.max(25, Math.min(maxSize, leading ? size - delta : size + delta));
      return { origin: leading ? origin + size - nextSize : origin, size: nextSize };
    };
    const horizontal = axes.x ? resizeAxis(bounds.x, bounds.w, dx, axes.west) : { origin: bounds.x, size: bounds.w };
    const vertical = axes.y ? resizeAxis(bounds.y, bounds.h, dy, axes.north) : { origin: bounds.y, size: bounds.h };
    const target = { x: horizontal.origin, y: vertical.origin, w: horizontal.size, h: vertical.size };
    const resized = lockAspect ? lockAspectResizeBounds(bounds, target, handle, 25, 25, maxSize, maxSize) : target;
    return { ...element, ...resized };
  }
  let measureOrigin: Point | undefined;
  let pathNodeOrigin: { index: number; nodeIndex: number; before: Element[]; original: Element; moved: boolean } | undefined;
  const [nativeBusy, setNativeBusy] = createSignal(false);
  const [localArchiveRevision, setLocalArchiveRevision] = createSignal(0);
  let localArchiveInProgress = false;
  let lastLocalArchiveFailureKey = "";
  const completedLocalArchives = new Map<string, number>();
  createEffect(() => {
    localArchiveRevision();
    const sketchPath = activePath();
    const hasOpenDocument = !!sketchPath;
    const stable = (!sketchPath || !dirty()) && !saving() && !nativeBusy();
    if (!isTauri() || !hasOpenDocument || !stable || localArchiveInProgress) return;
    const keySource = normalizeFileUri(sketchPath ?? "");
    if (lastLocalArchiveFailureKey && lastLocalArchiveFailureKey !== keySource) lastLocalArchiveFailureKey = "";
    if (lastLocalArchiveFailureKey === keySource) return;
    let hash = 2166136261;
    for (const char of keySource) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    const preferenceKey = `sketchdraw-local-archive-${(hash >>> 0).toString(36)}`;
    let previousAt = 0;
    try { previousAt = Number(localStorage.getItem(preferenceKey)) || 0; } catch { /* Continue with this session's local archive check. */ }
    previousAt = Math.max(previousAt, completedLocalArchives.get(keySource) ?? 0);
    if (previousAt > 0 && Date.now() - previousAt < 7 * 86_400_000) return;
    localArchiveInProgress = true;
    void (async () => {
      try {
        const documents = [] as { name: string; contents: string }[];
        if (sketchPath) documents.push({ name: displayNameForPath(sketchPath), contents: await readTextFile(sketchPath) });
        if (activePath() !== sketchPath || dirty() || saving()) return;
        const archivedAt = Date.now();
        await createLocalDocumentArchive(documents, archivedAt);
        completedLocalArchives.set(keySource, archivedAt);
        try { localStorage.setItem(preferenceKey, String(archivedAt)); } catch { /* The file archive still protects this session when storage is unavailable. */ }
      } catch (cause) { lastLocalArchiveFailureKey = keySource; setError(`Could not create the local .sdbackup archive: ${String(cause)}`); }
      finally { localArchiveInProgress = false; setLocalArchiveRevision(value => value + 1); }
    })();
  });
  const [documentBusy, setDocumentBusy] = createSignal(false);
  const [openToolOptions, setOpenToolOptions] = createSignal<Tool | "paintBrushes">();
  const [shapeCatalogBusy, setShapeCatalogBusy] = createSignal(false);
  const [contextMenu, setContextMenu] = createSignal<{ x: number; y: number; world: Point }>();
  const [pageDialog, setPageDialog] = createSignal<"rename" | "delete">();
  const [pageName, setPageName] = createSignal("");
  const [exportScope, setExportScope] = createSignal<"drawing" | "selection" | "viewport" | "region" | "frame">("drawing");
  const [exportMarqueeRegion, setExportMarqueeRegion] = createSignal<Bounds>();
  const [exportPadding, setExportPadding] = createSignal(20);
  const [exportGrid, setExportGrid] = createSignal(false);
  const [pdfPaper, setPdfPaper] = createSignal<"fit" | "a0" | "a1" | "a2" | "a3" | "a4" | "a5" | "b4" | "b5" | "letter" | "legal" | "tabloid" | "executive" | "custom">("a4");
  const [pdfPageSet, setPdfPageSet] = createSignal<"current" | "all" | "range" | "frames">("current");
  const [pdfRangeStart, setPdfRangeStart] = createSignal(1);
  const [pdfRangeEnd, setPdfRangeEnd] = createSignal(1);
  const [pdfOrientation, setPdfOrientation] = createSignal<"portrait" | "landscape">("landscape");
  const [pdfLayout, setPdfLayout] = createSignal<"fit" | "tiled">("fit");
  const [pdfDpi, setPdfDpi] = createSignal<150 | 300>(150);
  const [pdfMarginMm, setPdfMarginMm] = createSignal(10);
  const [pdfOverlapMm, setPdfOverlapMm] = createSignal(5);
  const [pdfCustomWidthMm, setPdfCustomWidthMm] = createSignal(210);
  const [pdfCustomHeightMm, setPdfCustomHeightMm] = createSignal(297);
  const [pdfPreviewPage, setPdfPreviewPage] = createSignal(1);
  const [pdfColorMode, setPdfColorMode] = createSignal<"rgb" | "cmyk" | "grayscale">("rgb");
  const [pdfBleedMm, setPdfBleedMm] = createSignal(0);
  const [pdfCropMarks, setPdfCropMarks] = createSignal(false);
  const [pdfHeader, setPdfHeader] = createSignal("");
  const [pdfFooter, setPdfFooter] = createSignal("");
  const [attachmentHint, setAttachmentHint] = createSignal<Point>();
  let clipboardItems: Element[] = [];
  const canvasHistory = createCanvasHistory<Element[]>({
    getCurrent: canonicalElements,
    setCurrent: value => {
      advanceDocumentRevision(); setElementsSignal(value);
      if (elementsAtGroupPath(value, groupEditPath())) activeElementSpatialIndex.update(elements());
      else setGroupEditPath([]);
    },
    clone: cloneElements,
    canEdit: () => !boardLocked(),
    clearSelection: () => setSelectedIndices([]),
    markDirty: () => setDirty(true),
    changed: () => setHistoryVersion(version => version + 1),
  });
  const pushUndo = (before: Element[]) => {
    const path = groupEditPath();
    if (!path.length) { canvasHistory.push(before); return; }
    const canonicalBefore = replaceElementsAtGroupPath(canonicalElements(), path, before);
    const normalized = reflowFrames(fitAutoResizeContainers(resolveBindings(ensureIds(canonicalBefore))));
    canvasHistory.push(fitEditedGroupBounds(normalized, path));
  };
  const rememberPageHistory = () => canvasHistory.rememberPage(activePageId());
  const restorePageHistory = () => canvasHistory.restorePage(activePageId());
  function duplicatePage() {
    if (boardLocked() || pages().length >= 100) return;
    commitTextDraft(); storeCurrentPage(); rememberPageHistory();
    const source = pages().find(p => p.id === activePageId()); if (!source) return;
    const page = { ...source, id: crypto.randomUUID(), name: `${source.name} copy`.slice(0, 80), elements: copyElements(source.elements, 0, 0) };
    const index = pages().findIndex(p => p.id === source.id);
    setPages(items => [...items.slice(0, index + 1), page, ...items.slice(index + 1)]);
    switchPage(page.id); setDirty(true);
  }
  function reorderPage(direction: number) {
    if (boardLocked()) return;
    const index = pages().findIndex(p => p.id === activePageId()); const next = index + direction;
    if (next < 0 || next >= pages().length) return;
    const items = [...pages()]; [items[index], items[next]] = [items[next], items[index]]; setPages(items); setDirty(true);
  }
  function openPageDialog(action: "rename" | "delete") {
    commitTextDraft(); setPageName(currentPage()?.name ?? "Page"); setPageDialog(action);
  }
  function confirmPageDialog() {
    if (boardLocked()) return;
    if (pageDialog() === "rename" && pageName().trim()) { setPages(items => items.map(page => page.id === activePageId() ? { ...page, name: pageName().trim().slice(0, 80) } : page)); setDirty(true); }
    else if (pageDialog() === "delete") deleteCurrentPage();
    setPageDialog(undefined);
  }
  function changeSelected(operation: (element: Element) => Element) {
    if (boardLocked()) return;
    const selected = new Set(selectedIndices()); const before = cloneElements(elements());
    setElements(items => items.map((item, index) => selected.has(index) && canMoveElement(item) ? operation(item) : item));
    if (JSON.stringify(before) !== JSON.stringify(elements())) { pushUndo(before); setDirty(true); }
  }
  function selectedGeometryElement(): Element | undefined {
    return selectedIndices().length === 1 ? elements()[selectedIndices()[0]] : undefined;
  }
  function cycleSelection(direction: -1 | 1) {
    const available = elements().flatMap((item, index) => !isElementHidden(item) && !isElementLocked(item) ? [index] : []);
    if (!available.length) return;
    const selected = selectedIndices()[0]; const at = available.indexOf(selected);
    const next = at < 0 ? direction > 0 ? 0 : available.length - 1 : (at + direction + available.length) % available.length;
    setSelectedIndices([available[next]]); setSidebarTab("properties");
  }
  const pathNodeHandles = (): { index: number; x: number; y: number; selected: boolean }[] => {
    if (!pathNodeEditMode() || boardLocked() || readOnlyView() || selectedIndices().length !== 1) return [];
    const item = selectedGeometryElement(); if (!item) return [];
    const zoom = canvasState().zoom; const state = canvasState();
    if (item.type === "freehand") {
      const stride = Math.max(1, Math.ceil(item.points.length / 256));
      return item.points.flatMap((point, index) => index % stride === 0 || index === item.points.length - 1 ? [{ index, x: state.panX + point.x * zoom, y: state.panY + point.y * zoom, selected: selectedPathNodeIndex() === index }] : []);
    }
    if (item.type !== "svgPath") return [];
    const path = parseEditablePath(item.pathData); if (!path) return [];
    const pathWidth = Math.max(0.001, item.pathWidth ?? item.w); const pathHeight = Math.max(0.001, item.pathHeight ?? item.h);
    const bounds = elementBounds(item); const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
    return path.points.map((point, index) => {
      const world = rotateCanvasPoint({ x: item.x + point.x / pathWidth * item.w, y: item.y + point.y / pathHeight * item.h }, center, item.rotation ?? 0);
      return { index, x: state.panX + world.x * zoom, y: state.panY + world.y * zoom, selected: selectedPathNodeIndex() === index };
    });
  };

  function clipboardPayload() { return JSON.stringify({ format: "SketchDrawClipboard", version: SKETCH_CLIPBOARD_VERSION, elements: copyElements(selectedElements(), 0, 0) }); }
  function pastePayload(raw: string, at?: Point) {
    if (!activePath() || boardLocked()) return;
    try {
      const payload: unknown = JSON.parse(raw);
      if (!isRecord(payload) || payload.format !== "SketchDrawClipboard" || payload.version !== SKETCH_CLIPBOARD_VERSION || !Array.isArray(payload.elements)) throw new Error("Copy objects from this version of SketchDraw first.");
      const items = payload.elements.map(normalizeElement);
      if (!items.length || items.some(item => !item) || !validReferences(items as Element[])) throw new Error("The clipboard objects are invalid.");
      insertCopies(items as Element[], at);
    } catch (cause) { setError(`Could not paste: ${String(cause)}`); }
  }
  function insertCopies(items: Element[], at?: Point) {
    if (!activePath() || boardLocked() || readOnlyView() || !items.length) return;
    const box = unionBounds(items.map(elementBounds));
    const copies = copyElements(items, at && box ? at.x - box.x : 24, at && box ? at.y - box.y : 24); const start = elements().length;
    pushUndo(cloneElements(elements())); setElements(current => [...current, ...copies]); setSelectedIndices(copies.map((_, index) => start + index)); setTool("select"); setDirty(true);
  }
  function canvasCenterWorld(): Point {
    const view = canvasState(); const rect = canvas.getBoundingClientRect();
    return { x: (rect.width / 2 - view.panX) / view.zoom, y: (rect.height / 2 - view.panY) / view.zoom };
  }
  function pasteTextContent(raw: string, at?: Point) {
    const text = raw.trim(); if (!text || text.length > 200_000) return;
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { /* Ordinary pasted text becomes a note. */ }
    if (isRecord(parsed) && parsed.format === "SketchDrawClipboard") { pastePayload(text, at); return; }
    const position = at ?? canvasCenterWorld();
    if (!/\s/.test(text) && /^(?:https?:\/\/|www\.)/i.test(text) || !/\s/.test(text) && /^[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(text)) {
      try {
        const card = makeWebPreviewCard(text);
        const item: ImageElement = { type: "image", x: 0, y: 0, w: card.width, h: card.height, dataUrl: card.dataUrl, sourceWidth: card.width, sourceHeight: card.height, previewUrl: card.url };
        insertCopies([item], { x: position.x - card.width / 2, y: position.y - card.height / 2 }); return;
      } catch { /* Invalid or non-HTTPS addresses become ordinary notes. */ }
    }
    const note = buildNoteGroup(0, 0, "sticky", text, { width: 296, title: "Pasted text" });
    const bounds = elementBounds(note);
    insertCopies([note], { x: position.x - bounds.w / 2, y: position.y - bounds.h / 2 });
  }
  async function pasteImageBlob(blob: Blob, at?: Point) {
    if (!blob.type.startsWith("image/") || blob.size > 25 * 1024 * 1024) { setError("Pasted images must be a supported image smaller than 25 MB."); return; }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onerror = () => reject(reader.error ?? new Error("Could not read the pasted image."));
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the pasted image.")); reader.readAsDataURL(blob);
      });
      const image = new Image(); image.src = dataUrl; await image.decode();
      const scale = Math.min(1, 720 / image.naturalWidth, 520 / image.naturalHeight);
      const width = Math.max(1, image.naturalWidth * scale); const height = Math.max(1, image.naturalHeight * scale); const position = at ?? canvasCenterWorld();
      const item: ImageElement = { type: "image", x: 0, y: 0, w: width, h: height, dataUrl, sourceWidth: image.naturalWidth, sourceHeight: image.naturalHeight };
      insertCopies([item], { x: position.x - width / 2, y: position.y - height / 2 });
    } catch (cause) { setError(`Could not paste image: ${cause instanceof Error ? cause.message : String(cause)}`); }
  }
  async function copySelection() {
    if (!selectedElements().length) return;
    clipboardItems = copyElements(selectedElements(), 0, 0);
    addToClipboard(clipboardItems);
    try { await navigator.clipboard.writeText(clipboardPayload()); } catch { /* The in-app clipboard remains available. */ }
  }
  async function pasteSelection(at?: Point) {
    try {
      if (navigator.clipboard.read) {
        const entries = await navigator.clipboard.read();
        for (const entry of entries) {
          const imageType = entry.types.find(type => type.startsWith("image/"));
          if (imageType) { await pasteImageBlob(await entry.getType(imageType), at); return; }
        }
        for (const entry of entries) if (entry.types.includes("text/plain")) { pasteTextContent(await (await entry.getType("text/plain")).text(), at); return; }
      }
      pasteTextContent(await navigator.clipboard.readText(), at);
    }
    catch {
      try { const text = await navigator.clipboard.readText(); if (text) { pasteTextContent(text, at); return; } } catch { /* Clipboard permissions may reject both read APIs. */ }
      if (clipboardItems.length) insertCopies(clipboardItems, at); else setError("Press Ctrl/Cmd+V to grant clipboard access.");
    }
  }

  function copyObjectStyle() {
    const source = selectedElements()[0];
    if (!source) return;
    const common = ["opacity"];
    const allowed = source.type === "freehand" ? [...common, "color", "thickness"]
      : source.type === "text" ? [...common, "color", "fontSize", "fontFamily", "bold", "italic", "underline", "textAlign", "listType"]
      : source.type === "image" ? common
      : source.type === "group" ? common
      : [...common, "color", "thickness", "fillColor", "fillOpacity", "lineStyle", "edgeStyle", "cornerRadius", "flowchartShape", "lineRoute", "arrowRoute", "startHead", "endHead"];
    const style = Object.fromEntries(allowed.flatMap(key => key in source ? [[key, (source as unknown as Record<string, unknown>)[key]]] : []));
    setCopiedObjectStyle({ type: source.type, style });
    try { localStorage.setItem("sketchdraw-copied-object-style", JSON.stringify({ type: source.type, style })); } catch { /* The in-memory copy stays available for this session. */ }
  }

  function pasteObjectStyle() {
    const copied = copiedObjectStyle();
    if (!copied || boardLocked() || readOnlyView()) return;
    const indices = selectedIndices().filter(index => elements()[index] && !elements()[index].locked);
    if (!indices.length) return;
    const before = cloneElements(elements());
    const compatible = (target: Element) => target.type === copied.type || (isShapeLike(target) && isShapeLikeType(copied.type));
    const next = elements().map((element, index) => indices.includes(index) && compatible(element) ? { ...element, ...copied.style } as Element : element);
    if (JSON.stringify(next) === JSON.stringify(before)) return;
    pushUndo(before); setElements(next); setDirty(true);
  }
  function onContextMenu(event: MouseEvent) {
    event.preventDefault(); if (!activePath() || readOnlyView()) return;
    commitTextDraft(); const rect = canvas.getBoundingClientRect(); const view = canvasState(); const point = groupEditPointToScope({ x: (event.clientX - rect.left - view.panX) / view.zoom, y: (event.clientY - rect.top - view.panY) / view.zoom });
    const hit = hitTest(point);
    const previousSelection = selectedIndices();
    const contextSelection = hit === undefined ? [] : previousSelection.includes(hit) ? previousSelection : [hit];
    if (hit !== undefined) { setTool("select"); setSelectionMode("box"); }
    if (hit !== undefined && !previousSelection.includes(hit)) setSelectedIndices([hit]);
    const targetIndex = hit;
    const target = targetIndex === undefined ? undefined : elements()[targetIndex];
    const context: WindowsRadialContext = contextSelection.length > 1 ? "multiple"
      : target?.type === "text" ? "text"
      : target && isConnector(target) ? "connector"
      : target?.type === "freehand" ? "ink"
      : target?.type === "image" ? "image"
      : target?.type === "group" ? "group"
      : target ? "shape" : "canvas";
    if (menu) menu.open = false; if (viewMenu) viewMenu.open = false;
    const useRadial = readPreference("sketchdraw-radial-menu", "true") === "true";
    if (useRadial) { setRadialMenu({ x: event.clientX, y: event.clientY, world: point, targetIndex, context }); return; }
    setContextMenu({ x: Math.max(8, Math.min(event.clientX, window.innerWidth - 252)), y: Math.max(8, Math.min(event.clientY, window.innerHeight - 510)), world: point });
  }
  function handleRadialAction(action: WindowsRadialAction) {
    const position = radialMenu();
    const target = position?.targetIndex === undefined ? undefined : elements()[position.targetIndex];
    switch (action) {
      case "select":
        setTool("select"); setSelectionMode("box"); setStyleMenuMode("quick"); setSidebarTab("properties");
        break;
      case "pen": if (tool() !== "pen" || brushMode() !== "fine") activateTool("pen"); break;
      case "eraser": if (tool() !== "eraser") activateTool("eraser"); break;
      case "line": if (tool() !== "line") activateTool("line"); break;
      case "crop": if (tool() !== "crop") activateTool("crop"); break;
      case "copy": void copySelection(); break;
      case "undo": undo(); break;
      case "duplicate": insertCopies(selectedElements()); break;
      case "copyStyle": copyObjectStyle(); break;
      case "pasteStyle": pasteObjectStyle(); break;
      case "delete": deleteSelected(); break;
      case "group": groupSelection(); break;
      case "ungroup": groupSelection(); break;
      case "fill": {
        const enabled = !fillEnabled() && !selectedFillColor();
        setFillEnabled(enabled);
        if (hasStyleSelection()) updateProperty("fillColor", enabled ? fillColor() : undefined);
        break;
      }
      case "editText": if (target?.type === "text" && position) startTextDraft(position.world, position.targetIndex); break;
      case "editLabel": if (target && position?.targetIndex !== undefined && (isLabelShape(target) || isConnector(target))) editShapeLabel(position.targetIndex, isConnector(target) ? connectorLabelIndexAt(target, position.world) : 0); break;
      case "editGroup": if (target?.type === "group" && position?.targetIndex !== undefined) enterGroupEditing(position.targetIndex, target); break;
      case "textSize": adjustQuickFont(1); break;
      case "lineStyle": {
        const styles: StrokeStyle[] = ["solid", "dashed", "dotted", "double"];
        const current = styles.indexOf(quickCurrentLineStyle());
        updateQuickLineStyle(styles[(current + 1 + styles.length) % styles.length]);
        break;
      }
      case "route": {
        const routes = quickRouteChoices();
        if (!routes.length) break;
        const current = routes.findIndex(route => route.value === quickCurrentRoute());
        const nextRoute = routes[(current + 1 + routes.length) % routes.length].value;
        if (quickElementType() === "arrow") {
          if (styleTargetElement()?.type === "arrow") updateProperty("arrowRoute", nextRoute);
          else setArrowRoute(nextRoute as ArrowRoute);
        } else if (styleTargetElement()?.type === "line") updateProperty("lineRoute", nextRoute);
        else setLineRoute(nextRoute as LineRoute);
        break;
      }
      case "width":
      case "color":
        break;
    }
  }
  function connectorForView(item: ShapeElement, _sourceItems = elements()): ShapeElement { return item; }
  function connectorHandles(item: ShapeElement) {
    if (item.straightOnly) return [{ id: "start", x: item.x, y: item.y }, { id: "end", x: item.x + item.w, y: item.y + item.h }];
    
    const route = item.type === "arrow" ? item.arrowRoute ?? "straight" : item.lineRoute ?? "straight";
    if (item.type === "arrow" && route === "forked") {
      const fork = forkGeometry(item);
      return [
        { id: "start", x: item.x, y: item.y },
        { id: "end", x: item.x + item.w, y: item.y + item.h },
        { id: "route:0", x: fork.junction.x, y: fork.junction.y },
        ...(item.forkUpper?.routePoints ?? []).map((point, index) => ({ ...point, id: `fork:upper:route:${index}` })),
        { id: "fork:upper:end", x: fork.upper.x, y: fork.upper.y },
        ...(item.forkLower?.routePoints ?? []).map((point, index) => ({ ...point, id: `fork:lower:route:${index}` })),
        { id: "fork:lower:end", x: fork.lower.x, y: fork.lower.y },
      ];
    }
    const points = item.routePoints !== undefined ? item.routePoints : route === "straight" ? [{ x: item.x + item.w / 2, y: item.y + item.h / 2 }] : route === "elbow" ? [{ x: item.x + item.w, y: item.y }] : route === "jagged" ? jaggedVertices(item).slice(1, -1) : route === "curve" || route === "loop" ? connectorControlPoints(item, route) : [forkGeometry(item).junction];
    return [{ id: "start", x: item.x, y: item.y }, { id: "end", x: item.x + item.w, y: item.y + item.h }, ...points.map((point, index) => ({ ...point, id: `route:${index}` }))];
  }
  function connectorEndpointMinimum(requested: Point, fixed: Point, item: ShapeElement, endpoint: "start" | "end", useGrid = true): Point {
    const dx = requested.x - fixed.x; const dy = requested.y - fixed.y; const length = Math.hypot(dx, dy);
    if (length >= 25) return requested;
    const oldDirection = endpoint === "start" ? { x: -item.w, y: -item.h } : { x: item.w, y: item.h };
    const directionLength = Math.hypot(oldDirection.x, oldDirection.y);
    const direction = length > 0.001 ? { x: dx / length, y: dy / length } : directionLength > 0.001 ? { x: oldDirection.x / directionLength, y: oldDirection.y / directionLength } : { x: endpoint === "start" ? -1 : 1, y: 0 };
    if (useGrid && snapToGrid()) {
      const style = whiteboardStyle(); const step = gridStepForStyle(style, GRID_SIZE, canvasState().zoom); const candidates: Point[] = [];
      if (style === "isometric") {
        const rowStep = isometricRowHeight(step); const nearestRow = Math.round(fixed.y / rowStep);
        for (let row = nearestRow - 3; row <= nearestRow + 3; row++) {
          const phase = isometricRowOffset(row, step); const column = Math.round((requested.x - phase) / step);
          for (let index = column - 3; index <= column + 3; index++) candidates.push({ x: index * step + phase, y: row * rowStep });
        }
      } else {
        const centerX = Math.round(fixed.x / step); const centerY = Math.round(fixed.y / step);
        for (let x = centerX - 3; x <= centerX + 3; x++) for (let y = centerY - 3; y <= centerY + 3; y++) candidates.push({ x: x * step, y: y * step });
      }
      const valid = candidates.filter(candidate => Math.hypot(candidate.x - fixed.x, candidate.y - fixed.y) >= 25);
      valid.sort((left, right) => Math.hypot(left.x - requested.x, left.y - requested.y) - Math.hypot(right.x - requested.x, right.y - requested.y));
      if (valid[0]) return valid[0];
    }
    return { x: fixed.x + direction.x * 25, y: fixed.y + direction.y * 25 };
  }

  function resizeConnector(item: ShapeElement, handle: string, point: Point): ShapeElement {
    const needsBinding = handle === "start" || handle === "end" || /^fork:(?:upper|lower):end$/.test(handle);
    const port = needsBinding ? nearestBinding(elements(), point, 18 / canvasState().zoom, target => !isElementHidden(target) && !isElementLocked(target)) : undefined;
    setAttachmentHint(port?.point);
    const activeResize = resizeOrigin?.original === item ? resizeOrigin : undefined;
    if (activeResize) activeResize.endpointGuide = undefined;
    const bypassSnap = activeResize?.bypassSnap ?? false;
    const endpointTarget = (fixed: Point, endpoint: "start" | "end", endpointItem = item) => {
      const snapped = connectorPreviewEndpoint(fixed, point, port?.point, false, bypassSnap);
      let target = connectorEndpointMinimum(snapped.point, fixed, endpointItem, endpoint, !bypassSnap);
      let guide = snapped.alignmentGuide;
      if (guide && !port) {
        const freeAxis = guide.axis === "y" ? "x" : "y";
        const fixedValue = fixed[freeAxis];
        let freeValue = target[freeAxis];
        if (Math.abs(freeValue - fixedValue) < 25) {
          const requestedSign = Math.sign(snapped.point[freeAxis] - fixedValue);
          const oldSign = Math.sign(endpoint === "start" ? (freeAxis === "x" ? -endpointItem.w : -endpointItem.h) : (freeAxis === "x" ? endpointItem.w : endpointItem.h));
          freeValue = fixedValue + (requestedSign || oldSign || 1) * 25;
        }
        target = guide.axis === "y" ? { x: freeValue, y: fixed.y } : { x: fixed.x, y: freeValue };
      }
      const guideError = guide ? Math.abs((guide.axis === "y" ? target.y : target.x) - guide.coordinate) : 0;
      if (activeResize && guide && guideError <= .25 / Math.max(.02, canvasState().zoom)) activeResize.endpointGuide = { ...guide, point: target };
      return { requested: snapped.point, target };
    };
    if (handle === "start") {
      const fixed = { x: item.x + item.w, y: item.y + item.h }; const { requested, target } = endpointTarget(fixed, "start");
      return { ...item, x: target.x, y: target.y, w: fixed.x - target.x, h: fixed.y - target.y, startBinding: target === requested ? port?.binding : undefined, rotation: 0 };
    }
    if (handle === "end") {
      const fixed = { x: item.x, y: item.y }; const { requested, target } = endpointTarget(fixed, "end");
      return { ...item, w: target.x - fixed.x, h: target.y - fixed.y, endBinding: target === requested ? port?.binding : undefined, rotation: 0 };
    }
    const branchMatch = /^fork:(upper|lower):(end|route)(?::(\d+))?$/.exec(handle);
    if (branchMatch) {
      const name = branchMatch[1] as "upper" | "lower"; const branchKey = name === "upper" ? "forkUpper" : "forkLower";
      const branch = { ...(item[branchKey] ?? {}) };
      if (branchMatch[2] === "end") {
        const geometry = forkGeometry(item); const fixed = geometry.junction; const currentEnd = geometry[name];
        const branchItem = { ...item, w: currentEnd.x - fixed.x, h: currentEnd.y - fixed.y };
        const { requested, target } = endpointTarget(fixed, "end", branchItem);
        return { ...item, [branchKey]: { ...branch, end: target, endBinding: target === requested ? port?.binding : undefined } };
      }
      const points = [...(branch.routePoints ?? [])]; points[Number(branchMatch[3])] = snap(point);
      return { ...item, [branchKey]: { ...branch, routePoints: points } };
    }
    if (item.type === "arrow" && item.arrowRoute === "forked" && handle === "route:0") return { ...item, routePoints: [snap(point)] };
    const points = item.routePoints?.length ? [...item.routePoints] : connectorHandles(item).slice(2).map(({ x, y }) => ({ x, y }));
    points[Number(handle.split(":")[1])] = snap(point); return { ...item, routePoints: points };
  }
  function editShapeLabel(index: number, labelIndex = 0) {
    const shape = elements()[index]; if (!shape || !(isLabelShape(shape) || isConnector(shape)) || shape.locked || boardLocked()) return;
    commitTextDraft(); setSelectedIndices([index]); setTool("select");
    const label = labelIndex === 0 ? shape.label : isConnector(shape) ? shape.connectorLabels?.[labelIndex - 1] : undefined;
    const box = labelBox(isConnector(shape) ? connectorForView(shape) : shape, label);
    setTextDraft({ x: box.x, y: box.y, width: box.w, height: box.h, rotation: shape.rotation ?? 0, value: label?.text ?? "", editingIndex: index, shapeLabel: true, shapeLabelIndex: labelIndex, color: label?.color ?? color(), opacity: label?.opacity ?? 1, fontSize: label?.fontSize ?? defaultFontSize(), fontFamily: label?.fontFamily ?? defaultFontFamily(), bold: label?.bold ?? defaultBold(), italic: label?.italic ?? defaultItalic(), underline: label?.underline ?? defaultUnderline(), textAlign: label?.textAlign ?? "center", listType: label?.listType ?? "none", verticalAlign: label?.verticalAlign ?? "middle" });
  }
  function connectorLabelIndexAt(element: Element | undefined, point: Point): number {
    if (!element || !isConnector(element)) return 0;
    const view = connectorForView(element); const labels = [view.label, ...(view.connectorLabels ?? [])];
    const index = labels.findIndex(label => {
      if (!label?.text) return false;
      const box = labelBox(view, label);
      return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
    });
    return Math.max(0, index);
  }
  function connectorLocalPoint(element: ShapeElement, point: Point): Point {
    if (!element.rotation) return point;
    const bounds = elementBounds(element);
    return rotateCanvasPoint(point, { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, -element.rotation);
  }
  function connectorLabelHitAt(element: ShapeElement, point: Point): { index: number; bounds: Bounds; localPoint: Point } | undefined {
    const context = canvas?.getContext("2d"); if (!context) return undefined;
    const localPoint = connectorLocalPoint(element, point); const padding = 5 / Math.max(.02, canvasState().zoom);
    const labels = [element.label, ...(element.connectorLabels ?? [])];
    for (let index = 0; index < labels.length; index++) {
      const label = labels[index]; if (!label?.text) continue;
      context.save(); context.font = textFont(label);
      const runs = textLayout(context, { ...element, label });
      const runBounds = runs.map(run => ({ x: run.x, y: run.y, w: Math.max(1, context.measureText(run.text).width), h: Math.max(1, label.fontSize) }));
      context.restore();
      const bounds = unionBounds(runBounds); if (!bounds) continue;
      if (localPoint.x >= bounds.x - padding && localPoint.x <= bounds.x + bounds.w + padding && localPoint.y >= bounds.y - padding && localPoint.y <= bounds.y + bounds.h + padding) return { index, bounds, localPoint };
    }
    return undefined;
  }
  function editNestedText(index: number, group: GroupElement, child: Element) {
    if (!child.id || group.locked || child.locked || boardLocked()) return;
    const shapeLabel = (isLabelShape(child) || isConnector(child)) && !!child.label;
    if (!shapeLabel && child.type !== "text") return;
    commitTextDraft();
    const currentGroup = elements()[index]; if (currentGroup?.type !== "group") return;
    group = currentGroup;
    child = flatten(group.elements).find(item => item.id === child.id) ?? child;
    setSelectedIndices([index]); setTool("select");
    const box = child.type === "text" ? elementBounds(child) : labelBox(child as ShapeElement);
    const unrotatedGroupBounds = elementBounds({ ...group, rotation: 0 });
    const groupCenter = { x: unrotatedGroupBounds.x + unrotatedGroupBounds.w / 2, y: unrotatedGroupBounds.y + unrotatedGroupBounds.h / 2 };
    const childCenter = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const editorCenter = group.rotation ? rotateCanvasPoint(childCenter, groupCenter, group.rotation) : childCenter;
    const textStyle = child.type === "text" ? child : (child as ShapeElement).label!;
    const textAlign = textStyle.textAlign ?? defaultTextAlign();
    const anchorAlign = textAlign === "justify" ? "left" : textAlign;
    const x = child.type === "text"
      ? editorCenter.x + (anchorAlign === "center" ? 0 : anchorAlign === "right" ? box.w / 2 : -box.w / 2)
      : editorCenter.x - box.w / 2;
    setTextDraft({
      x, y: editorCenter.y - box.h / 2, width: child.type === "text" ? child.wrapWidth ?? Math.max(DEFAULT_TEXT_WRAP_WIDTH, box.w) : box.w, height: shapeLabel ? box.h : undefined,
      rotation: (group.rotation ?? 0) + (child.rotation ?? 0), value: child.type === "text" ? child.text : textStyle.text,
      editingIndex: index, editingChildId: child.id, shapeLabel,
      color: textStyle.color ?? color(), opacity: textStyle.opacity ?? 1,
      fontSize: textStyle.fontSize ?? defaultFontSize(), fontFamily: textStyle.fontFamily ?? defaultFontFamily(),
      bold: textStyle.bold ?? defaultBold(), italic: textStyle.italic ?? defaultItalic(), underline: textStyle.underline ?? defaultUnderline(),
      textAlign, listType: textStyle.listType ?? "none", verticalAlign: shapeLabel ? (textStyle as ShapeLabel).verticalAlign ?? "middle" : "top",
    });
  }
  function editorWidth(draft: TextDraft) {
    if (draft.width !== undefined) return draft.width;
    const bounds = elementBounds({ type: "text", x: 0, y: 0, text: draft.value, color: draft.color, fontSize: draft.fontSize, fontFamily: draft.fontFamily, bold: draft.bold, italic: draft.italic });
    return Math.max(160, bounds.w + 16);
  }
  function editorLeft(draft: TextDraft) {
    return draft.x - (draft.shapeLabel ? 0 : draft.textAlign === "center" ? editorWidth(draft) / 2 : draft.textAlign === "right" ? editorWidth(draft) : 0);
  }
  function scopePointToViewport(point: Point) {
    const projected = scopePointToGroupEdit(point); const view = canvasState();
    return { x: view.panX + projected.x * view.zoom, y: view.panY + projected.y * view.zoom };
  }
  function textEditorViewportPosition(draft: TextDraft) {
    const width = editorWidth(draft); const height = draft.height ?? Math.max(20, draft.fontSize * 1.4); const view = canvasState();
    const center = scopePointToViewport({ x: editorLeft(draft) + width / 2, y: draft.y + height / 2 });
    return { left: center.x - width * view.zoom / 2, top: center.y - height * view.zoom / 2 };
  }
  function setShapeLabelAt(shape: ShapeElement, labelIndex: number, label: ShapeLabel | undefined): ShapeElement {
    if (labelIndex === 0) return { ...shape, label };
    if (!isConnector(shape)) return shape;
    const labels = [...(shape.connectorLabels ?? [])]; const index = labelIndex - 1;
    if (index < 0 || index >= labels.length) return shape;
    if (!label?.text.trim()) labels.splice(index, 1); else labels[index] = label;
    return { ...shape, connectorLabels: labels.length ? labels : undefined };
  }
  function updateLabel(property: keyof ShapeLabel, value: string | number | boolean) {
    if (boardLocked() || focusedElement()?.locked) return;
    if (textDraft()?.shapeLabel && textDraft()?.editingChildId) { setTextDraft(draft => draft?.shapeLabel ? { ...draft, [property]: value } : draft); return; }
    setTextDraft(draft => draft?.shapeLabel ? { ...draft, [property]: value } : draft);
    changeSelected(item => isLabelShape(item) || isConnector(item) ? setShapeLabelAt(item, textDraft()?.shapeLabelIndex ?? 0, { text: "", color: color(), fontSize: defaultFontSize(), fontFamily: defaultFontFamily(), verticalAlign: "middle", textAlign: "center", listType: "none", ...(textDraft()?.shapeLabelIndex ? item.connectorLabels?.[(textDraft()!.shapeLabelIndex! - 1)] : item.label), [property]: value }) : item);
  }
  function drawLabel(ctx: CanvasRenderingContext2D, shape: ShapeElement) {
    drawShapeLabel(ctx, shape, theme());
  }
  function labelSvg(shape: ShapeElement) {
    const ctx = canvas.getContext("2d"); if (!shape.label?.text && !shape.connectorLabels?.some(label => label.text) || !ctx) return "";
    return shapeLabelSvg(shape, ctx, theme());
  }

  function displayNameForPath(path: string) {
    return displayPathName(path);
  }
  const openingAssociatedFiles = new Set<string>();
  const recentAssociatedFileOpens = new Map<string, number>();
  async function openAssociatedFile(candidate: string) {
    const path = normalizeFileUri(candidate);
    const key = path.toLowerCase();
    const lastOpened = recentAssociatedFileOpens.get(key) ?? 0;
    if (!path || openingAssociatedFiles.has(key) || Date.now() - lastOpened < 1500) return;
    openingAssociatedFiles.add(key);
    try {
      const name = displayNameForPath(path).toLowerCase();
      if (name.endsWith(".sketch")) {
        await loadFile(path);
        recentAssociatedFileOpens.set(key, Date.now());
      }
    } finally { openingAssociatedFiles.delete(key); }
  }
  async function openAssociatedFiles(paths: string[]) {
    for (const path of paths) await openAssociatedFile(path);
  }
  const fileName = () => activePath() ? displayNameForPath(activePath()!) : "Untitled sketch";
  const currentPage = () => pages().find((page) => page.id === activePageId());
  const activeStyleLibrary = () => currentPage()?.styleLibrary ?? { colors: [], textStyles: [], strokeStyles: [] };
  const currentLayers = () => currentPage()?.layers ?? [];
  const isElementHidden = (item: Element) => item.hidden || layerHidden(currentLayers(), item.layerId);
  const isElementHiddenOnPage = (item: Element, page: SketchPage) => item.hidden || layerHidden(page.layers ?? [], item.layerId);
  function elementsForPagePreview(items: Element[], page: SketchPage, inheritedHidden = false): Element[] {
    return items.map(item => {
      const hidden = inheritedHidden || isElementHiddenOnPage(item, page);
      const copy = { ...item, hidden, layerId: undefined } as Element;
      return item.type === "group" ? { ...copy, elements: elementsForPagePreview(item.elements, page, hidden) } as GroupElement : copy;
    });
  }
  const isElementLocked = (item: Element) => item.locked || layerLocked(currentLayers(), item.layerId);
  function updateCurrentLayers(operation: (layers: CanvasLayer[]) => CanvasLayer[]) {
    if (boardLocked() || readOnlyView()) return;
    const id = activePageId(); if (!id) return;
    setPages(items => items.map(page => {
      if (page.id !== id) return page;
      const layers = operation([...(page.layers ?? [])]);
      return { ...page, ...(layers.length ? { layers } : { layers: undefined }) };
    }));
    setDirty(true);
  }
  const currentVisibilityPresets = () => currentPage()?.visibilityPresets ?? [];
  function saveLayerVisibilityPreset(event?: SubmitEvent) {
    event?.preventDefault();
    const name = layerPresetName().trim().slice(0, 80);
    const pageId = activePageId();
    if (!name || boardLocked() || readOnlyView() || !pageId || currentVisibilityPresets().length >= 24) return;
    const preset: CanvasLayerVisibilityPreset = { id: crypto.randomUUID(), name, hiddenLayerIds: currentLayers().filter(layer => layer.hidden).map(layer => layer.id) };
    setPages(items => items.map(page => page.id === pageId ? { ...page, visibilityPresets: [...(page.visibilityPresets ?? []), preset] } : page));
    setSelectedLayerPresetId(preset.id);
    setLayerPresetName("");
    setDirty(true);
  }
  function applyLayerVisibilityPreset(id: string) {
    const preset = currentVisibilityPresets().find(item => item.id === id);
    if (!preset) return;
    setSelectedLayerPresetId(id);
    updateCurrentLayers(layers => {
      const hidden = new Set(preset.hiddenLayerIds);
      return layers.map(layer => ({ ...layer, hidden: hidden.has(layer.id) }));
    });
  }
  function deleteLayerVisibilityPreset() {
    const pageId = activePageId(); const id = selectedLayerPresetId();
    if (!pageId || !id || boardLocked() || readOnlyView()) return;
    setPages(items => items.map(page => page.id === pageId ? { ...page, visibilityPresets: (page.visibilityPresets ?? []).filter(preset => preset.id !== id) } : page));
    setSelectedLayerPresetId("");
    setDirty(true);
  }
  const theme = (): "light" | "dark" => resolvedColorScheme(themeMode(), systemColorScheme());
  const accentForTheme = () => accentColor() === DEFAULT_UI_ACCENT ? "var(--theme-primary)" : accentColor();
  const toolbarColor = () => toolbarColorChoice() === "auto" ? "var(--theme-surface)" : toolbarColorChoice();
  const selectedSet = createMemo(() => new Set(selectedIndices()));
  const selectedElements = () => getSelectedElements(elements(), selectedIndices());
  const primarySelection = () => primarySelectionIndex(selectedIndices());
  const selectedRootElement = () => primarySelection() === undefined ? undefined : elements()[primarySelection()!];
  const currentFrameElements = () => elements().filter((item): item is GroupElement => item.type === "group" && item.container?.kind === "frame" && !item.hidden);
  const allFrameExportTargets = () => pages().flatMap(page => page.elements.filter((item): item is GroupElement => item.type === "group" && item.container?.kind === "frame" && !item.hidden).map(frame => ({ frame, page })));
  const selectedFrameElement = () => selectedElements().find((item): item is GroupElement => item.type === "group" && item.container?.kind === "frame");
  function exportItemsForScope(scope = exportScope()): Element[] {
    if (scope === "selection") return selectedElements();
    if (scope === "frame") { const frame = selectedFrameElement(); return frame ? [frame] : []; }
    if (scope === "region") {
      const region = exportMarqueeRegion(); if (!region) return [];
      return canonicalElements().filter(item => { const bounds = elementBounds(item); return bounds.x < region.x + region.w && bounds.x + bounds.w > region.x && bounds.y < region.y + region.h && bounds.y + bounds.h > region.y; });
    }
    return canonicalElements();
  }
  function exportSceneBounds(items: Element[], scope: ReturnType<typeof exportScope>, view = canvasState(), rect = canvas?.getBoundingClientRect()): Bounds {
    const visibleBounds = (source: Element[]) => source.flatMap(item => visibleElementBounds(item, isElementHidden));
    if (scope === "viewport" && rect) return { x: -view.panX / view.zoom, y: -view.panY / view.zoom, w: rect.width / view.zoom, h: rect.height / view.zoom };
    if (scope === "region") return exportMarqueeRegion() ?? unionBounds(visibleBounds(items)) ?? { x: 0, y: 0, w: 800, h: 600 };
    if (scope === "frame") { const frame = selectedFrameElement(); if (frame) return unionBounds(visibleElementBounds(frame, isElementHidden)) ?? elementBounds(frame); }
    return unionBounds(visibleBounds(items)) ?? { x: 0, y: 0, w: 800, h: 600 };
  }
  function paddedExportBounds(raw: Bounds, scope: ReturnType<typeof exportScope>) {
    const padding = scope === "viewport" || scope === "region" ? 0 : Math.max(0, Math.min(2000, Number(exportPadding()) || 0));
    return { x: raw.x - padding, y: raw.y - padding, w: Math.max(1, raw.w + padding * 2), h: Math.max(1, raw.h + padding * 2) };
  }
  const selectedContainer = (): GroupElement | undefined => { const item = selectedRootElement(); return item?.type === "group" && item.container ? item : undefined; };
  const styleContainerSelection = (): GroupElement | undefined => selectedIndices().length === 1 && tool() === "select" ? selectedContainer() : undefined;
  const updateSelectedContainer = (update: (container: NonNullable<GroupElement["container"]>) => NonNullable<GroupElement["container"]>) => {
    const selected = selectedContainer();
    if (!selected?.container || boardLocked() || readOnlyView()) return;
    const before = cloneElements(elements());
    setElements(items => items.map(item => item.id === selected.id && item.type === "group" && item.container ? { ...item, container: update(item.container) } : item));
    if (JSON.stringify(before) !== JSON.stringify(elements())) { pushUndo(before); setDirty(true); }
  };
  const groupSelected = () => isGroupSelection(selectedElements());
  const groupActionEnabled = () => canGroupSelection(selectedElements());
  const focusedElement = (): Element | undefined => { const selected = primarySelection() === undefined ? undefined : elements()[primarySelection()!]; return selected?.type === "group" && (selected.container || selected.note) ? selected : focusedSelectionElement(elements(), selectedIndices()); };
  function openNamedSnapshots() {
    const path = activePath(); if (!path) return;
    setNamedSnapshots(readNamedDocumentSnapshots(path)); setNamedSnapshotTitle(`Version ${new Date().toLocaleString()}`); setSnapshotComparison([]); setSnapshotVisuals(undefined); setNamedSnapshotsOpen(true);
  }
  function saveNamedSnapshot() {
    const path = activePath(); const name = namedSnapshotTitle().trim(); if (!path || !name) return;
    const record: NamedDocumentSnapshot = { id: crypto.randomUUID(), name: name.slice(0, 80), createdAt: Date.now(), contents: snapshotRaw(documentSnapshot()) };
    try {
      const records = [record, ...readNamedDocumentSnapshots(path)].slice(0, 10);
      writeNamedDocumentSnapshots(path, records); setNamedSnapshots(records); setSnapshotComparison([`Saved “${record.name}” with ${documentSnapshot().pages.length} page${documentSnapshot().pages.length === 1 ? "" : "s"}.`]);
    } catch (cause) { setError(`Could not save this named version in local app storage: ${String(cause)}`); }
  }
  function compareNamedSnapshot(record: NamedDocumentSnapshot) {
    setSnapshotComparison(compareNamedDocumentSnapshot(record.contents, snapshotRaw(documentSnapshot())));
    setSnapshotVisuals({ before: renderNamedSnapshotPreview(record.contents), current: renderNamedSnapshotPreview(snapshotRaw(documentSnapshot())) });
  }
  function renderNamedSnapshotPreview(raw: string): string {
    const file = parseSketchFile(raw); if (!file) return "";
    const page = file.pages.find(candidate => candidate.id === file.activePageId) ?? file.pages[0]; if (!page) return "";
    const width = 480; const height = 260; const output = document.createElement("canvas"); output.width = width; output.height = height;
    const context = output.getContext("2d"); if (!context) return "";
    const bounds = unionBounds(page.elements.filter(item => !item.hidden).map(elementBounds));
    const zoom = bounds ? Math.min((width - 32) / Math.max(1, bounds.w), (height - 32) / Math.max(1, bounds.h), 2) : 1;
    const panX = bounds ? (width - bounds.w * zoom) / 2 - bounds.x * zoom : width / 2;
    const panY = bounds ? (height - bounds.h * zoom) / 2 - bounds.y * zoom : height / 2;
    drawScene(context, width, height, 1, false, false, { ...page.canvasState, zoom, panX, panY }, page.elements, false, false);
    return output.toDataURL("image/png");
  }
  async function exportNamedSnapshots() {
    const path = activePath(); if (!path || !namedSnapshots().length || nativeBusy()) return;
    setNativeBusy(true);
    try {
      const target = await save({ title: "Export portable named versions", defaultPath: `${fileName().replace(/\.sketch$/i, "")}.versions.json`, filters: [{ name: "SketchDraw versions", extensions: ["json"] }] });
      if (!target) return;
      await writeTextFile(target.toLowerCase().endsWith(".json") ? target : `${target}.json`, serializePortableNamedSnapshots(namedSnapshots()));
      setError("");
    } catch (cause) { setError(`Could not export named versions: ${String(cause)}`); }
    finally { setNativeBusy(false); }
  }
  async function importNamedSnapshots() {
    const path = activePath(); if (!path || nativeBusy() || readOnlyView() || boardLocked()) return;
    setNativeBusy(true);
    try {
      const selected = await open({ title: "Import portable named versions", multiple: false, filters: [{ name: "SketchDraw versions", extensions: ["json"] }] });
      if (!selected || Array.isArray(selected)) return;
      const imported = parsePortableNamedSnapshots(await readTextFile(selected)).map(record => ({ ...record, id: crypto.randomUUID() }));
      const next = [...imported, ...namedSnapshots()].slice(0, 10);
      writeNamedDocumentSnapshots(path, next); setNamedSnapshots(next); setSnapshotComparison([]); setSnapshotVisuals(undefined); setError("");
    } catch (cause) { setError(`Could not import named versions: ${cause instanceof Error ? cause.message : String(cause)}`); }
    finally { setNativeBusy(false); }
  }
  function restoreNamedSnapshot(record: NamedDocumentSnapshot) {
    if (readOnlyView() || boardLocked()) return;
    const restored = parseSketchFile(record.contents); if (!restored) { setError("This named version could not be opened."); return; }
    const target = restored.pages.find(page => page.id === restored.activePageId) ?? restored.pages[0]; if (!target) return;
    canvasHistory.clearAll();
    batch(() => {
      setGroupEditPath([]); setPages(restored.pages); setActivePageId(target.id); setElements(target.elements); setCanvasState({ ...target.canvasState });
      setBoardColor(target.canvasState.backgroundColor); setBoardColorFollowsTheme(target.canvasState.boardColorFollowsTheme ?? false);
      setSelectedIndices([]); setHoveredIndex(undefined); setDirty(true);
    });
    documentSnapshotCoordinator.invalidate(); canvasHistory.resetCurrent(); setNamedSnapshotsOpen(false); setSnapshotComparison([]);
  }
  function deleteNamedSnapshot(record: NamedDocumentSnapshot) {
    const path = activePath(); if (!path) return;
    const records = namedSnapshots().filter(item => item.id !== record.id);
    try { writeNamedDocumentSnapshots(path, records); setNamedSnapshots(records); setSnapshotComparison([]); }
    catch (cause) { setError(`Could not update named versions: ${String(cause)}`); }
  }
  function openObjectSearch() { setObjectSearchQuery(""); setObjectReplaceText(""); setObjectSearchOpen(true); }
  let styleEditSession: { key: string; at: number } | undefined;
  /** Saves the library and re-applies it to every bound object. Rapid edits of one token share one undo step. */
  function commitStyleLibrary(next: StyleLibrary, editKey?: string) {
    if (boardLocked() || readOnlyView()) return;
    const before = cloneElements(elements());
    setPages(items => items.map((page, index) => ({ ...page, styleLibrary: index === 0 && !isStyleLibraryEmpty(next) ? next : undefined, ...(page.id === activePageId() ? {} : { elements: refreshElementList(page.elements, next) }) })));
    const refreshed = refreshElementList(elements(), next);
    if (refreshed !== elements()) {
      const continuing = !!editKey && styleEditSession?.key === editKey && Date.now() - styleEditSession.at < 1500;
      setElements(refreshed);
      if (!continuing) pushUndo(before);
    }
    styleEditSession = editKey ? { key: editKey, at: Date.now() } : undefined;
    setDirty(true);
  }
  const styleTarget = (): Element | undefined => {
    const indices = selectedIndices(); let item = indices.length ? elements()[indices[indices.length - 1]] : undefined;
    while (item?.type === "group" && isStructuralGroup(item)) item = item.elements[0];
    return item;
  };
  const styleSelectionInfo = () => {
    const target = styleTarget(); const indices = selectedIndices();
    if (!target) return undefined;
    const library = activeStyleLibrary();
    return { label: indices.length > 1 ? `${indices.length} objects` : describeElement(elements()[indices[0]]), slots: supportedSlots(target).map(slot => ({ slot, ...bindingState(target, slot, library) })) };
  };
  const styleTokenUsage = (slot: StyleSlot, tokenId: string) => pages().reduce((total, page) => total + countTokenUsage(page.id === activePageId() ? elements() : page.elements, slot, tokenId), 0);
  function applyStyleToSelection(slot: StyleSlot, tokenId: string) { const library = activeStyleLibrary(); changeSelected(item => applyTokenDeep(item, slot, tokenId, library)); }
  function detachStyleFromSelection(slot: StyleSlot) { changeSelected(item => removeBinding(item, slot)); }
  function addColorStyle(slot: "stroke" | "fill" | "text") {
    const library = activeStyleLibrary(); const target = styleTarget();
    if (library.colors.length >= MAX_COLOR_TOKENS) { setError(`A sketch can contain up to ${MAX_COLOR_TOKENS} color styles.`); return; }
    const captured = target ? captureToken(target, slot) : { color: slot === "fill" ? fillColor() : color() };
    if (!captured || typeof captured.color !== "string") { setError(`The selected object has no ${STYLE_SLOT_LABELS[slot].toLowerCase()} to save.`); return; }
    const token = newColorToken(crypto.randomUUID(), `${slot === "stroke" ? "Stroke" : slot === "fill" ? "Fill" : "Text"} ${library.colors.length + 1}`, captured.color);
    commitStyleLibrary({ ...library, colors: [...library.colors, token] });
    if (target) applyStyleToSelection(slot, token.id);
  }
  function updateColorStyle(id: string, patch: { name?: string; value?: string; aliasOf?: string | null }) {
    const library = activeStyleLibrary();
    const firstMode = library.modes?.[0]?.id; const activeMode = library.activeModeId ?? firstMode;
    commitStyleLibrary({ ...library, colors: library.colors.map(token => {
      if (token.id !== id) return token;
      let next = { ...token, name: patch.name !== undefined ? patch.name.trim().slice(0, 60) || token.name : token.name };
      if (patch.value && /^#[\da-f]{6}$/i.test(patch.value)) {
        const value = patch.value.toLowerCase();
        next = activeMode && activeMode !== firstMode ? { ...next, modeValues: { ...next.modeValues, [activeMode]: value } } : { ...next, value };
      }
      if (patch.aliasOf === null) { const { aliasOf: _removed, ...rest } = next; next = rest; }
      else if (patch.aliasOf && !wouldCreateAliasCycle(library, id, patch.aliasOf)) next = { ...next, aliasOf: patch.aliasOf };
      return next;
    }) }, patch.value ? `color:${id}` : undefined);
  }
  function enableStyleModes() { const library = activeStyleLibrary(); if (library.modes?.length) return; const modes = [{ id: crypto.randomUUID(), name: "Light" }, { id: crypto.randomUUID(), name: "Dark" }]; commitStyleLibrary({ ...library, modes, activeModeId: modes[0].id }); }
  function addStyleMode() {
    const library = activeStyleLibrary(); const modes = library.modes ?? [];
    if (!modes.length || modes.length >= MAX_STYLE_MODES) return;
    const mode = { id: crypto.randomUUID(), name: `Mode ${modes.length + 1}` };
    // A new mode starts from the colors of the mode it was created in.
    commitStyleLibrary({ ...library, modes: [...modes, mode], activeModeId: mode.id, colors: library.colors.map(token => ({ ...token, modeValues: { ...token.modeValues, [mode.id]: resolveColorToken(library, { ...token, aliasOf: undefined }) } })) });
  }
  function renameStyleMode(id: string, name: string) { const library = activeStyleLibrary(); commitStyleLibrary({ ...library, modes: library.modes?.map(mode => mode.id === id ? { ...mode, name: name.trim().slice(0, 60) || mode.name } : mode) }); }
  function setStyleMode(id: string) { const library = activeStyleLibrary(); if (library.modes?.some(mode => mode.id === id)) commitStyleLibrary({ ...library, activeModeId: id }); }
  function removeStyleMode(id: string) {
    const library = activeStyleLibrary(); const modes = library.modes ?? [];
    if (modes.length < 2 || !modes.some(mode => mode.id === id)) return;
    const remaining = modes.filter(mode => mode.id !== id);
    // Deleting the first mode promotes the next one, so its colors become each token's base value.
    const promote = modes[0].id === id ? remaining[0].id : undefined;
    commitStyleLibrary({ ...library, modes: remaining, activeModeId: remaining[0].id, colors: library.colors.map(token => {
      const { [id]: _gone, ...others } = token.modeValues ?? {};
      const value = promote ? others[promote] ?? token.value : token.value;
      const { [promote ?? ""]: _promoted, ...modeValues } = others;
      return { ...token, value, modeValues: Object.keys(modeValues).length ? modeValues : undefined };
    }) });
  }
  function addTextStyle() {
    const library = activeStyleLibrary(); const target = styleTarget();
    if (library.textStyles.length >= MAX_TEXT_STYLES) { setError(`A sketch can contain up to ${MAX_TEXT_STYLES} text styles.`); return; }
    const captured = target ? captureToken(target, "textStyle") : { fontSize: defaultFontSize(), fontFamily: "sans" };
    if (!captured) { setError("Select text or a labeled shape to save its text style."); return; }
    const token = newTextStyleToken(crypto.randomUUID(), `Text style ${library.textStyles.length + 1}`, captured);
    commitStyleLibrary({ ...library, textStyles: [...library.textStyles, token] });
    if (target) applyStyleToSelection("textStyle", token.id);
  }
  function updateTextStyle(id: string, patch: Record<string, unknown>) {
    const library = activeStyleLibrary();
    commitStyleLibrary({ ...library, textStyles: library.textStyles.map(token => token.id !== id ? token : newTextStyleToken(id, typeof patch.name === "string" ? patch.name : token.name, { ...token, ...patch })) });
  }
  function addStrokeStyle() {
    const library = activeStyleLibrary(); const target = styleTarget();
    if (library.strokeStyles.length >= MAX_STROKE_STYLES) { setError(`A sketch can contain up to ${MAX_STROKE_STYLES} stroke styles.`); return; }
    const captured = target ? captureToken(target, "strokeStyle") : { thickness: thickness(), lineStyle: lineStyle() };
    if (!captured) { setError("Select a drawing, shape, or line to save its stroke style."); return; }
    const token = newStrokeStyleToken(crypto.randomUUID(), `Stroke style ${library.strokeStyles.length + 1}`, { lineStyle: lineStyle(), ...captured });
    commitStyleLibrary({ ...library, strokeStyles: [...library.strokeStyles, token] });
    if (target) applyStyleToSelection("strokeStyle", token.id);
  }
  function updateStrokeStyle(id: string, patch: Record<string, unknown>) {
    const library = activeStyleLibrary();
    commitStyleLibrary({ ...library, strokeStyles: library.strokeStyles.map(token => token.id !== id ? token : newStrokeStyleToken(id, typeof patch.name === "string" ? patch.name : token.name, { ...token, ...patch })) });
  }
  function removeStyleToken(kind: "colors" | "textStyles" | "strokeStyles", id: string) {
    const library = activeStyleLibrary();
    commitStyleLibrary({ ...library, [kind]: (library[kind] as { id: string }[]).filter(token => token.id !== id) });
  }
  const documentOutline = createMemo(() => outlineOpen() ? buildDocumentOutline(elements()) : []);
  // Frame navigator: jump between pages, frames, and saved views.
  const livePages = () => pages().map(page => page.id === activePageId() ? { ...page, elements: canonicalElements() } : page);
  const navigatorPages = () => livePages().map(page => ({ id: page.id, name: page.name, active: page.id === activePageId(), frames: pageFrames(page.elements), bookmarks: page.bookmarks ?? [] }));
  const selectedFrameId = () => { const item = selectedRootElement(); return item?.type === "group" && item.container?.kind === "frame" ? item.id : undefined; };
  function goToFrame(pageId: string, frameId: string) {
    if (pageId !== activePageId()) switchPage(pageId);
    const index = elements().findIndex(item => item.id === frameId);
    if (index < 0) return;
    setSelectedIndices([index]); fitDocumentToViewport([elements()[index]]);
  }
  function stepFrame(direction: 1 | -1) {
    const target = adjacentFrame(collectFrames(livePages()), activePageId(), selectedFrameId(), direction);
    if (!target) { setError("This sketch has no frames yet. Create one from a selection first."); return; }
    goToFrame(target.pageId, target.id);
  }
  function addBookmark() {
    const pageId = activePageId(); if (!pageId || readOnlyView()) return;
    const state = canvasState(); const existing = pages().find(page => page.id === pageId)?.bookmarks ?? [];
    if (existing.length >= MAX_BOOKMARKS_PER_PAGE) { setError(`A page can hold up to ${MAX_BOOKMARKS_PER_PAGE} saved views.`); return; }
    const bookmark: CanvasBookmark = { id: crypto.randomUUID(), name: `View ${existing.length + 1}`, zoom: state.zoom, panX: state.panX, panY: state.panY };
    setPages(items => items.map(page => page.id === pageId ? { ...page, bookmarks: [...(page.bookmarks ?? []), bookmark] } : page)); setDirty(true);
  }
  function jumpToBookmark(pageId: string, bookmarkId: string) {
    const bookmark = pages().find(page => page.id === pageId)?.bookmarks?.find(item => item.id === bookmarkId); if (!bookmark) return;
    if (pageId !== activePageId()) switchPage(pageId);
    setCanvasState(current => ({ ...current, zoom: bookmark.zoom, panX: bookmark.panX, panY: bookmark.panY })); scheduleCanvasRender();
  }
  function jumpToBookmarkNumber(number: number) {
    const all = pages().flatMap(page => (page.bookmarks ?? []).map(bookmark => ({ pageId: page.id, id: bookmark.id })));
    const target = all[number - 1]; if (target) jumpToBookmark(target.pageId, target.id);
  }
  function updateBookmarks(pageId: string, operation: (items: CanvasBookmark[]) => CanvasBookmark[]) {
    if (readOnlyView()) return;
    setPages(items => items.map(page => { if (page.id !== pageId) return page; const next = operation(page.bookmarks ?? []); return { ...page, bookmarks: next.length ? next : undefined }; })); setDirty(true);
  }
  // Live diagram editor: code on the left rebuilds editable shapes on the canvas; caret and selection stay linked.
  function openLiveEditor() {
    if (!activePath()) return;
    liveApplyGeneration++;
    const selected = selectedIndices().length ? elements()[selectedIndices()[selectedIndices().length - 1]] : undefined;
    const carrier = selected?.liveSourceId ? elements().find(item => item.liveSourceId === selected.liveSourceId && item.liveSource) : undefined;
    if (carrier?.liveSource && carrier.liveSourceId) { setLiveEditor({ sessionId: carrier.liveSourceId, format: carrier.liveSource.format, source: carrier.liveSource.source }); setLiveStatus({ kind: "idle", message: "Opened the code behind this diagram." }); }
    else { setLiveEditor({ sessionId: crypto.randomUUID(), format: "mermaid", source: LIVE_DIAGRAM_FORMATS[0].example }); setLiveStatus({ kind: "idle", message: "" }); scheduleLiveApply(0); }
    setLiveLinkedLine(undefined); 
  }
  function closeLiveEditor() { liveApplyGeneration++; if (liveApplyTimer !== undefined) window.clearTimeout(liveApplyTimer); liveApplyTimer = undefined; setLiveEditor(undefined); setLiveLinkedLine(undefined); }
  function scheduleLiveApply(delay = 350) {
    const generation = ++liveApplyGeneration;
    if (liveApplyTimer !== undefined) window.clearTimeout(liveApplyTimer);
    liveApplyTimer = window.setTimeout(() => { liveApplyTimer = undefined; void applyLiveDiagram(generation); }, delay);
  }
  function updateLiveSource(source: string) { const session = liveEditor(); if (!session) return; setLiveEditor({ ...session, source }); scheduleLiveApply(); }
  function changeLiveFormat(format: LiveDiagramFormat) {
    const session = liveEditor(); if (!session) return;
    const previous = LIVE_DIAGRAM_FORMATS.find(item => item.id === session.format)?.example;
    const replaceSource = !session.source.trim() || session.source === previous;
    setLiveEditor({ ...session, format, source: replaceSource ? LIVE_DIAGRAM_FORMATS.find(item => item.id === format)!.example : session.source }); scheduleLiveApply(0);
  }
  async function applyLiveDiagram(generation: number) {
    const session = liveEditor(); const documentPath = activePath();
    if (!session || !documentPath || boardLocked() || readOnlyView() || !canvas) return;
    if (!session.source.trim()) { setLiveStatus({ kind: "idle", message: "Type some code to generate a diagram." }); return; }
    try {
      const d2ParserLoad = loadLiveDiagramParser(session.format);
      const d2Parser = d2ParserLoad ? await d2ParserLoad : undefined;
      if (generation !== liveApplyGeneration || activePath() !== documentPath || boardLocked() || readOnlyView() || !canvas || liveEditor()?.sessionId !== session.sessionId || liveEditor()?.source !== session.source || liveEditor()?.format !== session.format) return;
      const current = elements(); const existing = current.filter(item => item.liveSourceId === session.sessionId);
      const box = existing.length ? unionBounds(existing.map(elementBounds)) : undefined;
      const rect = canvas.getBoundingClientRect(); const view = canvasState();
      const center = box ? { x: box.x + box.w / 2, y: box.y + box.h / 2 } : { x: (rect.width / 2 - view.panX) / view.zoom, y: (rect.height / 2 - view.panY) / view.zoom };
      const generated = generateLiveDiagram(session.format, session.source, center, session.sessionId, d2Parser);
      const isSequence = session.source.trimStart().startsWith("sequenceDiagram")
        || /\b(?:participant|actor)\s+[\w"']+/i.test(session.source);
      const result = { ...generated, elements: await autoLayoutElements(
        generated.elements,
        [],
        isSequence ? "DOWN" : "RIGHT",
        isSequence ? "sequence" : "default",
        layoutAlgorithm(),
        "page",
        layoutSpacing(),
        isElementHidden,
        isElementLocked,
      ) };
      const kept = current.filter(item => item.liveSourceId !== session.sessionId);
      const firstIndex = existing.length ? current.findIndex(item => item.liveSourceId === session.sessionId) : current.length;
      const insertAt = Math.min(firstIndex, kept.length); const before = cloneElements(current);
      liveSyncSuppressed = true;
      setElements([...kept.slice(0, insertAt), ...result.elements, ...kept.slice(insertAt)]);
      // Typing rebuilds many times; one undo step covers a burst of edits.
      if (Date.now() - liveUndoAt >= 2000) pushUndo(before);
      liveUndoAt = Date.now(); setDirty(true); setSelectedIndices([]);
      setLiveStatus({ kind: "ok", message: result.warnings.length ? result.warnings.join(" ") : `${result.elements.length} objects generated.` });
      queueMicrotask(() => { liveSyncSuppressed = false; });
    } catch (cause) {
      if (generation === liveApplyGeneration) {
        liveSyncSuppressed = false;
        setLiveStatus({ kind: "error", message: cause instanceof Error ? cause.message : String(cause) });
      }
    }
  }
  function linkLiveLine(lineIndex: number, text: string) {
    const session = liveEditor(); if (!session) return;
    setLiveLinkedLine(lineIndex);
    const indices = matchLineElements(elements(), session.sessionId, text);
    liveSyncSuppressed = true; setSelectedIndices(indices); queueMicrotask(() => { liveSyncSuppressed = false; });
  }
  // Selecting a generated shape on the canvas moves the code selection to its line (unless the editor has focus).
  createEffect(on(selectedIndices, indices => {
    const session = liveEditor();
    if (!session || !liveTextarea || liveSyncSuppressed || document.activeElement === liveTextarea || !indices.length) return;
    const element = elements()[indices[indices.length - 1]];
    if (!element || element.liveSourceId !== session.sessionId) return;
    const line = findLineForElement(session.source, element);
    if (line === undefined) return;
    const lines = session.source.split("\n"); const start = lines.slice(0, line).reduce((total, text) => total + text.length + 1, 0);
    liveTextarea.setSelectionRange(start, start + lines[line].length);
    const lineHeight = Number.parseFloat(getComputedStyle(liveTextarea).lineHeight) || 18;
    liveTextarea.scrollTop = Math.max(0, (line - 2) * lineHeight); setLiveLinkedLine(line);
  }, { defer: true }));
  onCleanup(() => { liveApplyGeneration++; if (liveApplyTimer !== undefined) window.clearTimeout(liveApplyTimer); });
  function openDocumentOutline() { setOutlineOpen(true); }
  function selectOutlineEntry(entry: OutlineEntry) { setSelectedIndices([entry.indices[0]]); setSidebarTab("properties"); setOutlineOpen(false); }
  const hoverTooltip = () => { const index = hoveredIndex(); const item = index === undefined ? undefined : elements()[index]; return item?.tooltip ?? (item?.href ? `Link: ${item.href}` : undefined); };
  const canvasAccessibleLabel = () => `Drawing canvas, page ${currentPage()?.name ?? ""}, ${elements().length} ${elements().length === 1 ? "object" : "objects"}. Press Alt Shift O for the document outline.`;
  createEffect(() => {
    const indices = selectedIndices(); const items = elements();
    setScreenReaderMessage(!indices.length ? "" : indices.length === 1 && items[indices[0]] ? `Selected ${describeElement(items[indices[0]])}` : `${indices.length} objects selected`);
  });

  async function importPdf() {
    if (!activePath() || readOnlyView() || nativeBusy() || documentBusy() || boardLocked()) return;
    setNativeBusy(true);
    try {
      const selected = await open({ title: "Import PDF for markup", multiple: false, filters: [{ name: "PDF document", extensions: ["pdf"] }] });
      if (!selected || Array.isArray(selected)) return;
      const reuseCurrent = elements().length === 0;
      const room = 100 - pages().length + (reuseCurrent ? 1 : 0);
      if (room < 1) { setError("A sketch can contain up to 100 pages."); return; }
      const bytes = await readFile(selected);
      const result = await renderPdfPages(bytes, { maxPages: Math.min(room, MAX_PDF_IMPORT_PAGES) });
      if (!result.pages.length) throw new Error("No pages could be read from this PDF.");
      const baseName = displayPathName(selected).replace(/\.pdf$/i, "").trim() || "PDF";
      const viewport = { width: Math.max(320, canvas.clientWidth), height: Math.max(240, canvas.clientHeight) };
      const imported: SketchPage[] = result.pages.map((page, index) => {
        const zoom = Math.max(.1, Math.min(1.5, (viewport.width - 64) / page.width, (viewport.height - 64) / page.height));
        const image: ImageElement = { type: "image", id: crypto.randomUUID(), x: 0, y: 0, w: page.width, h: page.height, dataUrl: page.dataUrl, sourceWidth: page.pixelWidth, sourceHeight: page.pixelHeight, layerId: "pdf-source", altText: `${baseName}, page ${index + 1} of ${result.pageCount}${page.text ? `: ${page.text}` : ""}`.slice(0, ALT_TEXT_MAX_LENGTH) };
        return { id: crypto.randomUUID(), name: `${baseName} p${index + 1}`.slice(0, 80), canvasState: { ...emptyCanvas(), zoom, panX: (viewport.width - page.width * zoom) / 2, panY: Math.max(24, (viewport.height - page.height * zoom) / 2) }, elements: [image], layers: [{ id: "pdf-source", name: "PDF page", locked: true, order: 0 }] };
      });
      commitTextDraft(); storeCurrentPage(); rememberPageHistory();
      const currentId = activePageId();
      const [first, ...rest] = imported;
      setPages(items => {
        const at = Math.max(0, items.findIndex(page => page.id === currentId));
        const replaced = reuseCurrent ? items.map(page => page.id === currentId ? { ...first, id: page.id, canvasState: first.canvasState, name: first.name } : page) : items;
        const added = reuseCurrent ? rest : imported;
        return [...replaced.slice(0, at + 1), ...added, ...replaced.slice(at + 1)];
      });
      for (const page of result.pages) imageCache.set(page.dataUrl, Object.assign(new Image(), { src: page.dataUrl }));
      if (reuseCurrent) {
        setGroupEditPath([]); setElements(first.elements); setCanvasState({ ...first.canvasState }); setBoardColor(first.canvasState.backgroundColor); setBoardColorFollowsTheme(first.canvasState.boardColorFollowsTheme ?? true); setSelectedIndices([]);
        canvasHistory.resetCurrent();
      } else switchPage(first.id);
      setTool("pen"); setDirty(true); scheduleCanvasRender();
      if (result.truncated) setError(`Imported the first ${result.pages.length} of ${result.pageCount} PDF pages. Large PDFs are limited to 50 pages and 100 sketch pages.`);
    } catch (cause) { setError(`Could not import PDF: ${String(cause)}`); } finally { setNativeBusy(false); }
  }
  function objectSearchMatches() {
    const query = objectSearchQuery().trim().toLowerCase(); if (!query) return [];
    const textOf = (item: Element): string => {
      const own = item.type === "text" ? item.text : item.type === "group" ? [item.note?.title, item.note?.content, item.container?.name, item.liveSource?.format ? `${item.liveSource.format} diagram` : "", ...item.elements.map(textOf)].filter(Boolean).join(" ") : "label" in item ? item.label?.text ?? "" : item.type === "image" ? item.previewUrl ?? "image" : item.type;
      return own;
    };
    const titleOf = (item: Element) => item.type === "group" ? item.note?.title ?? item.container?.name ?? (item.liveSource ? `${item.liveSource.format} diagram` : "Group") : item.type === "text" ? item.text : "label" in item ? item.label?.text || item.type : item.type;
    return pages().flatMap(page => {
      const items = page.id === activePageId() ? elements() : page.elements;
      return items.flatMap((item, index) => textOf(item).toLowerCase().includes(query) ? [{ pageId: page.id, pageName: page.name, index, item, title: titleOf(item).replace(/\s+/g, " ").slice(0, 100) }] : []);
    }).slice(0, 100);
  }
  function selectObjectSearchResult(result: ObjectSearchResult) {
    if (result.pageId !== activePageId()) switchPage(result.pageId);
    const item = elements()[result.index]; if (!item) return;
    setSelectedIndices([result.index]); setTool("select"); setSidebarTab("properties"); setObjectSearchOpen(false); fitDocumentToViewport([item]);
  }
  function replaceObjectSearchResult(result: ObjectSearchResult) {
    if (boardLocked() || readOnlyView() || !objectSearchQuery().trim()) return;
    if (result.pageId !== activePageId()) switchPage(result.pageId);
    const current = elements(); const target = current[result.index]; if (!target || isElementLocked(target)) return;
    const replaced = replaceElementText(target, objectSearchQuery(), objectReplaceText(), item => !isElementLocked(item));
    if (!replaced.count) return;
    pushUndo(cloneElements(current));
    setElements(items => items.map((item, index) => index === result.index ? replaced.element : item));
    setSelectedIndices([result.index]); setTool("select"); setDirty(true);
  }
  const selectedLabel = () => { const item = focusedElement(); const index = textDraft()?.shapeLabelIndex ?? 0; return item && (isLabelShape(item) || isConnector(item)) ? index > 0 && isConnector(item) ? item.connectorLabels?.[index - 1] : item.label : undefined; };
  const nestedElement = (group: GroupElement | undefined, predicate: (item: Element) => boolean): Element | undefined => {
    if (!group) return undefined;
    for (const item of group.elements) {
      if (predicate(item)) return item;
      if (item.type === "group") { const nested = nestedElement(item, predicate); if (nested) return nested; }
    }
    return undefined;
  };
  const firstElementText = (item: Element | undefined): TextElement | ShapeLabel | undefined => {
    if (!item) return undefined;
    if (item.type === "text") return item.text.trim() ? item : undefined;
    if ((isLabelShape(item) || isConnector(item)) && item.label?.text.trim()) return item.label;
    if (item.type === "group") {
      const child = nestedElement(item, candidate => (candidate.type === "text" && !!candidate.text.trim()) || ((isLabelShape(candidate) || isConnector(candidate)) && !!candidate.label?.text.trim()));
      if (child?.type === "text") return child;
      if (child && (isLabelShape(child) || isConnector(child))) return child.label;
    }
    return undefined;
  };
  const selectedText = () => {
    const draft = textDraft();
    if (draft) return draft;
    const ordered = [...selectedIndices()].sort((a, b) => (a === primarySelection() ? -1 : b === primarySelection() ? 1 : 0));
    for (const index of ordered) {
      const item = elements()[index];
      const nested = firstElementText(item);
      if (nested) return nested;
    }
    return undefined;
  };
  const selectedTextValue = () => { const text = selectedText(); return text && "text" in text ? text.text : text && "value" in text ? text.value : ""; };
  const styleTargetElement = () => { const focused = focusedElement(); return tool() === "select" || focused?.type === tool() ? focused : undefined; };
  const hasStyleSelection = () => !!styleTargetElement() && selectedIndices().length > 0;
  const selectedColor = () => { const draft = textDraft(); if (draft) return draft.color; const container = styleContainerSelection(); if (container) return container.container?.borderColor ?? "#667085"; const element = styleTargetElement();  return element && "color" in element ? element.color : color(); };
  const selectedThickness = () => { if (tool() === "eraser") return eraserSize(); const container = styleContainerSelection(); if (container) return Math.round(container.container?.borderThickness ?? 1.5); const element = styleTargetElement(); return Math.round(element && "thickness" in element ? element.thickness : thickness()); };
  const selectedFillColor = () => {
    const element = styleTargetElement();
    
    return element && "fillColor" in element ? element.fillColor : undefined;
  };
  const selectedFillOpacity = () => {
    const element = styleTargetElement();
    
    return element && "fillOpacity" in element ? element.fillOpacity ?? fillOpacity() : fillOpacity();
  };
  const sidebarVisible = () => !!activePath();
  const showStrokeControls = () => { const focused = focusedElement(); return tool() !== "bucket" && (
    tool() === "pen" || tool() === "rectangle" || tool() === "circle" || tool() === "diamond" || tool() === "triangle" || tool() === "flowchart" || tool() === "line" || tool() === "arrow" || (tool() === "text" && textMode() === "text") ||
    !!styleContainerSelection() || (tool() === "select" && !!focused && ("color" in focused || focused.type === "group" && !!focused.container))
  ); };
  const showThicknessControls = () => { const focused = focusedElement(); return tool() !== "bucket" && tool() !== "text" && (
    tool() === "pen" || tool() === "rectangle" || tool() === "circle" || tool() === "diamond" || tool() === "triangle" || tool() === "flowchart" || tool() === "line" || tool() === "arrow" || tool() === "eraser" ||
    !!styleContainerSelection() || (tool() === "select" && !!focused && "thickness" in focused)
  ); };
  const isPenBrushThicknessTarget = () => tool() === "pen" || (tool() === "select" && focusedElement()?.type === "freehand");
  const quickElementType = () => tool() === "select" ? selectedText() ? "text" : focusedElement()?.type ?? "select" : tool();
  const quickHasShapeFill = () => { const focused = focusedElement(); return !!(focused && "fillColor" in focused) || ["rectangle", "circle", "diamond", "triangle", "flowchart", "svgPath"].includes(quickElementType()); };
  const quickHasText = () => {
    const target = styleTargetElement();
    if (tool() === "text" && textMode() === "text" || !!textDraft() || !!selectedTextValue().trim()) return true;
    
    
    if (target && isLabelShape(target)) return !!target.label?.text.trim() || !!textDraft()?.shapeLabel;
    
    return false;
  };
  const quickSupportsTextFormatting = () => tool() === "text" && textMode() === "text" || !!textDraft() || !!selectedText();
  const quickTextFontFamily = () => selectedText()?.fontFamily ?? defaultFontFamily();
  const quickTextControlsDisabled = () => boardLocked() || readOnlyView() || !!focusedElement()?.locked;
  const selectedNoteCard = () => { const element = primarySelection() === undefined ? undefined : elements()[primarySelection()!]; return element?.type === "group" && element.note ? element : undefined; };
  const quickCardFontSize = () => {
    const size = noteEditor()?.fontSize ?? selectedNoteCard()?.note?.fontSize ?? selectedText()?.fontSize ?? defaultFontSize();
    return Math.round(size);
  };
  const quickIsConnector = () => quickElementType() === "line" || quickElementType() === "arrow";
  const quickRouteChoices = () => quickElementType() === "arrow" ? ARROW_ROUTES : LINE_ROUTES;
  const quickCurrentRoute = () => { const focused = styleTargetElement(); if (quickElementType() === "arrow") return focused?.type === "arrow" ? focused.arrowRoute ?? "straight" : arrowRoute(); return focused?.type === "line" ? focused.lineRoute ?? "straight" : lineRoute(); };
  const quickCurrentLineStyle = () => { const container = styleContainerSelection(); if (container) return container.container?.borderStyle ?? (container.container?.kind === "frame" ? "dashed" : "solid"); const focused = styleTargetElement(); return focused && "lineStyle" in focused ? focused.lineStyle ?? "solid" : lineStyle(); };
  const quickFocusedHasLineStyle = () => { const focused = styleTargetElement(); return !!styleContainerSelection() || !!focused && "lineStyle" in focused; };
  const updateQuickLineStyle = (value: StrokeStyle) => { if (styleContainerSelection()) updateSelectedContainer(container => ({ ...container, borderStyle: value })); else if (quickFocusedHasLineStyle()) updateProperty("lineStyle", value); else setLineStyle(value); };
  const quickArrowHead = (end: "start" | "end") => { const focused = styleTargetElement(); if (focused && isConnector(focused)) return (end === "start" ? focused.startHead : focused.endHead) ?? (focused.type === "arrow" && end === "end" ? "open" : "none"); if (tool() === "line") return end === "start" ? defaultLineStartHead() : defaultLineEndHead(); return end === "start" ? defaultStartHead() : defaultEndHead(); };
  const automaticBoardColor = () => getComputedStyle(document.querySelector<HTMLElement>(".app-shell") ?? document.documentElement).getPropertyValue("--theme-board-background").trim();
  const renderedBoardColor = () => boardColorFollowsTheme() ? automaticBoardColor() : boardColor();
  createEffect(() => { if (boardColorFollowsTheme()) { theme(); advanceDocumentRevision(); } });
  const updateStrokeColor = (value: string) => { const selected = styleTargetElement(); if (boardLocked() || selected?.locked) return; if (textDraft()?.shapeLabel) { updateLabel("color", value); return; } setColor(value); setTextDraft((draft) => draft ? { ...draft, color: value } : undefined); if (styleContainerSelection()) updateSelectedContainer(container => ({ ...container, borderColor: value })); else if (hasStyleSelection()) updateProperty("color", value); };
  const updateThickness = (value: number) => { const bounded = Math.max(1, Math.min(24, Math.round(value))); if (tool() === "eraser") { setEraserSize(ERASER_SIZE_PRESETS.some(([size]) => size === bounded) ? bounded : 2); return; } setThickness(bounded); if (styleContainerSelection()) updateSelectedContainer(container => ({ ...container, borderThickness: bounded })); else if (hasStyleSelection()) updateProperty("thickness", bounded); };
  const setThicknessPickerPreference = (mode: "presets" | "stepper") => { setThicknessPickerMode(mode); try { localStorage.setItem("sketchdraw-thickness-picker", mode); } catch { /* The setting still applies for this session. */ } };
  const status = () => !activePath() ? "No file selected" : readOnlyView() ? "View only · changes are not saved" : documentControllerStatus() === "opening" ? "Opening sketch…" : (saving() || documentControllerStatus() === "saving") ? "Saving…" : (dirty() || textDraft()) ? "Unsaved changes" : savedAt() ? `Saved ${savedAt()}` : "Saved locally";
  const documentSnapshotCoordinator = createDocumentSnapshotCoordinator({
    readDocument: () => ({
      pages: pages(), activePageId: activePageId(), activeElements: canonicalElements(), activeCanvasState: canvasState(),
      activeRenderedBoardColor: renderedBoardColor(), theme: theme(), 
    }),
    activePath,
    revision: documentRevision,
    windowsSyncMetadata,
    setWindowsSyncMetadata,
  });
  const documentSnapshot = () => documentSnapshotCoordinator.snapshot();
  const snapshotRaw = serializeSketchSnapshot;
  createEffect(() => {
    const path = activePath();
    pages(); activePageId(); elements(); canvasState(); renderedBoardColor(); theme();  windowsSyncMetadata();
    if (syncObservationTimer !== undefined) window.clearTimeout(syncObservationTimer);
    syncObservationTimer = undefined;
    if (!path || !pages().length || !activePageId()) return;
    const observeWhenIdle = () => {
      if (activePath() !== path) return;
      if (drawing || panOrigin || moveOrigin || resizeOrigin || labelMoveOrigin) { syncObservationTimer = window.setTimeout(observeWhenIdle, 250); return; }
      syncObservationTimer = undefined;
      documentSnapshotCoordinator.observeCurrent();
    };
    syncObservationTimer = window.setTimeout(observeWhenIdle, 250);
  });
  function storeCurrentPage() {
    const id = activePageId();
    if (!id) return;
      setPages((items) => items.map((page) => page.id === id ? { ...page, elements: canonicalElements(), canvasState: { ...canvasState(), backgroundColor: renderedBoardColor(), boardColorFollowsTheme: boardColorFollowsTheme() } } : page));
  }
  function switchPage(id: string) {
    if (id === activePageId()) return;
    const target = pages().find((page) => page.id === id);
    if (!target) return;
    commitTextDraft(); rememberPageHistory(); storeCurrentPage();
    setGroupEditPath([]);
    setElements(target.elements); setCanvasState({ ...target.canvasState }); setBoardColor(target.canvasState.backgroundColor); setBoardColorFollowsTheme(target.canvasState.boardColorFollowsTheme ?? false);
    setActivePageId(id); setSelectedIndices([]); setHoveredIndex(undefined); setTextDraft(undefined); setMarquee(undefined);
    restorePageHistory(); setDirty(!readOnlyView());
  }
  function addPage() {
    if (boardLocked()) return;
    if (pages().length >= 100) { setError("A sketch can contain up to 100 pages."); return; }
    commitTextDraft(); storeCurrentPage(); rememberPageHistory();
    setGroupEditPath([]);
    const number = pages().length + 1; const page: SketchPage = { id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: `Page ${number}`, canvasState: emptyCanvas(), elements: [] };
    setPages((items) => [...items, page]); setActivePageId(page.id); setElements([]); setCanvasState(emptyCanvas()); setBoardColor("#ffffff"); setBoardColorFollowsTheme(true); setSelectedIndices([]); setDirty(true);
    canvasHistory.resetCurrent();
  }
  function deleteCurrentPage() {
    if (boardLocked() || pages().length <= 1) return;
    commitTextDraft();
    setGroupEditPath([]);
    const nextPages = pages().filter((page) => page.id !== activePageId());
    const styles = activeStyleLibrary(); if (!isStyleLibraryEmpty(styles)) nextPages[0] = { ...nextPages[0], styleLibrary: styles };
    const target = nextPages[Math.max(0, pages().findIndex((page) => page.id === activePageId()) - 1)] ?? nextPages[0];
    setPages(nextPages); setActivePageId(target.id); setElements(target.elements); setCanvasState({ ...target.canvasState }); setBoardColor(target.canvasState.backgroundColor); setBoardColorFollowsTheme(target.canvasState.boardColorFollowsTheme ?? false); setSelectedIndices([]); setTextDraft(undefined); setHoveredIndex(undefined); setMarquee(undefined); restorePageHistory(); setDirty(true);
  }
  const canUndo = () => { historyVersion(); return canvasHistory.canUndo(); };
  const canRedo = () => { historyVersion(); return canvasHistory.canRedo(); };
  const toWorld = (event: PointerEvent): Point => groupEditPointToScope(pointerToWorld(event.clientX, event.clientY, canvas.getBoundingClientRect(), canvasState()));
  const strokePointFromPointer = (event: PointerEvent, point: Point): StrokePoint => makeStrokePoint(event, point, penPressure(), penTilt());
  function appendStrokePoint(point: StrokePoint) {
    const simplifyInk = activeDrawingTool === "pen" && tool() === "pen";
    if (simplifyInk) {
      // Keep the maximum geometric error below a quarter screen pixel at the
      // capture zoom, while retaining bends and pressure/tilt transitions.
      const pixelTolerance = .25 / Math.max(.01, canvasState().zoom);
      const strokeThickness = Math.max(1, preview()?.thickness ?? thickness());
      const pressureTolerance = Math.min(.035, pixelTolerance / (strokeThickness * 1.15));
      appendSimplifiedStrokePoint(currentPoints, point, pixelTolerance, pressureTolerance, 1.25 / Math.max(.01, canvasState().zoom));
    } else currentPoints.push(point);
    if (currentPoints.length > MAX_STROKE_POINTS) {
      currentPoints.pop();
      if (!strokePointLimitReached) setError(`A stroke reached the ${MAX_STROKE_POINTS.toLocaleString()}-point limit. Its captured section was kept.`);
      strokePointLimitReached = true;
      return false;
    }
    currentPointsRevision++;
    return true;
  }

  const snap = (point: Point): Point => snapCanvasPoint(point, snapToGrid(), whiteboardStyle(), GRID_SIZE);
  function connectorPreviewEndpoint(start: Point, raw: Point, port: Point | undefined, constrainAngle: boolean, bypassSnap = false) {
    const axisGuide = (point: Point): Preview["alignmentGuide"] => {
      const tolerance = .25 / canvasState().zoom;
      if (Math.abs(point.y - start.y) <= tolerance && Math.abs(point.x - start.x) > tolerance) return { axis: "y", coordinate: start.y };
      if (Math.abs(point.x - start.x) <= tolerance && Math.abs(point.y - start.y) > tolerance) return { axis: "x", coordinate: start.x };
      return undefined;
    };
    if (port) return { point: port, alignmentGuide: axisGuide(port) };
    const zoom = Math.max(.02, canvasState().zoom);
    const step = gridStepForStyle(whiteboardStyle(), GRID_SIZE, canvasState().zoom);
    if (constrainAngle) {
      const dx = raw.x - start.x; const dy = raw.y - start.y; const distance = Math.hypot(dx, dy);
      if (distance < .01) return { point: raw };
      const angleStep = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / angleStep) * angleStep;
      const unitX = Math.cos(angle); const unitY = Math.sin(angle);
      const horizontal = Math.abs(unitY) < 1e-7; const vertical = Math.abs(unitX) < 1e-7;
      const interval = snapToGrid() ? step : 0;
      const amount = horizontal || vertical
        ? interval ? Math.round(distance / interval) * interval : distance
        : interval ? Math.round(distance / (Math.SQRT2 * interval)) * interval : distance / Math.SQRT2;
      const point = { x: start.x + (horizontal ? Math.sign(unitX) * amount : vertical ? 0 : Math.sign(unitX) * amount), y: start.y + (vertical ? Math.sign(unitY) * amount : horizontal ? 0 : Math.sign(unitY) * amount) };
      return { point, alignmentGuide: horizontal || vertical ? axisGuide(point) : undefined };
    }
    const point = bypassSnap ? raw : snap(raw);
    if (bypassSnap) return { point };
    const tolerance = 8 / zoom;
    const horizontalError = Math.abs(raw.y - start.y); const verticalError = Math.abs(raw.x - start.x);
    if (horizontalError <= tolerance && (verticalError > tolerance || horizontalError <= verticalError)) {
      const aligned = { ...point, y: start.y };
      return { point: aligned, alignmentGuide: axisGuide(aligned) };
    }
    if (verticalError <= tolerance) {
      const aligned = { ...point, x: start.x };
      return { point: aligned, alignmentGuide: axisGuide(aligned) };
    }
    return { point };
  }
  function measureObjectBounds(first: Bounds, second: Bounds) {
    const firstRight = first.x + first.w; const secondRight = second.x + second.w;
    const firstBottom = first.y + first.h; const secondBottom = second.y + second.h;
    const overlapX = Math.max(0, Math.min(firstRight, secondRight) - Math.max(first.x, second.x));
    const overlapY = Math.max(0, Math.min(firstBottom, secondBottom) - Math.max(first.y, second.y));
    const gapX = Math.max(0, second.x - firstRight, first.x - secondRight);
    const gapY = Math.max(0, second.y - firstBottom, first.y - secondBottom);
    const x1 = firstRight <= second.x ? firstRight : secondRight <= first.x ? first.x : Math.max(first.x, second.x) + overlapX / 2;
    const x2 = second.x >= firstRight ? second.x : first.x >= secondRight ? secondRight : x1;
    const y1 = firstBottom <= second.y ? firstBottom : secondBottom <= first.y ? first.y : Math.max(first.y, second.y) + overlapY / 2;
    const y2 = second.y >= firstBottom ? second.y : first.y >= secondBottom ? secondBottom : y1;
    const alignment = [
      Math.abs(first.x - second.x) < 1 && "left edges",
      Math.abs(firstRight - secondRight) < 1 && "right edges",
      Math.abs(first.y - second.y) < 1 && "top edges",
      Math.abs(firstBottom - secondBottom) < 1 && "bottom edges",
      Math.abs(first.x + first.w / 2 - second.x - second.w / 2) < 1 && "horizontal centers",
      Math.abs(first.y + first.h / 2 - second.y - second.h / 2) < 1 && "vertical centers",
    ].filter(Boolean).join(", ");
    return { start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, gapX, gapY, distance: Math.hypot(gapX, gapY), alignment };
  }
  function equalSpacingAroundCanvasObject(index: number) {
    const target = elements()[index];
    if (!target) return undefined;
    const bounds = elementBounds(target);
    const peers = elements().flatMap((item, itemIndex) => itemIndex !== index && !isElementHidden(item) && !isElementLocked(item) ? [{ bounds: elementBounds(item) }] : []);
    const horizontal = peers.filter(item => Math.min(bounds.y + bounds.h, item.bounds.y + item.bounds.h) > Math.max(bounds.y, item.bounds.y));
    const left = horizontal.filter(item => item.bounds.x + item.bounds.w <= bounds.x).sort((a, b) => b.bounds.x + b.bounds.w - (a.bounds.x + a.bounds.w))[0];
    const right = horizontal.filter(item => item.bounds.x >= bounds.x + bounds.w).sort((a, b) => a.bounds.x - b.bounds.x)[0];
    if (left && right) {
      const first = bounds.x - (left.bounds.x + left.bounds.w); const second = right.bounds.x - (bounds.x + bounds.w);
      if (first > 0 && second > 0 && Math.abs(first - second) <= 1) return { axis: "x" as const, gap: (first + second) / 2 };
    }
    const vertical = peers.filter(item => Math.min(bounds.x + bounds.w, item.bounds.x + item.bounds.w) > Math.max(bounds.x, item.bounds.x));
    const above = vertical.filter(item => item.bounds.y + item.bounds.h <= bounds.y).sort((a, b) => b.bounds.y + b.bounds.h - (a.bounds.y + a.bounds.h))[0];
    const below = vertical.filter(item => item.bounds.y >= bounds.y + bounds.h).sort((a, b) => a.bounds.y - b.bounds.y)[0];
    if (above && below) {
      const first = bounds.y - (above.bounds.y + above.bounds.h); const second = below.bounds.y - (bounds.y + bounds.h);
      if (first > 0 && second > 0 && Math.abs(first - second) <= 1) return { axis: "y" as const, gap: (first + second) / 2 };
    }
    return undefined;
  }
  const toggleMeasureMode = () => {
    const enabled = !measureMode(); setMeasureMode(enabled);
    const selected = selectedIndices();
    setMeasureSourceIndex(enabled && selected.length === 1 ? selected[0] : undefined);
    if (!enabled) { measureOrigin = undefined; setMeasurement(undefined); }
  };
  function editPathNode(original: Element, nodeIndex: number, world: Point): Element {
    if (original.type === "freehand") return { ...original, points: original.points.map((point, index) => index === nodeIndex ? { ...point, x: world.x, y: world.y } : point) };
    if (original.type !== "svgPath") return original;
    const parsed = parseEditablePath(original.pathData); if (!parsed || nodeIndex < 0 || nodeIndex >= parsed.points.length) return original;
    const bounds = elementBounds(original); const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
    const localWorld = rotateCanvasPoint(world, center, -(original.rotation ?? 0));
    const pathWidth = Math.max(0.001, original.pathWidth ?? original.w); const pathHeight = Math.max(0.001, original.pathHeight ?? original.h);
    const nodes = parsed.points.map(point => ({ ...point }));
    nodes[nodeIndex] = { x: (localWorld.x - original.x) / original.w * pathWidth, y: (localWorld.y - original.y) / original.h * pathHeight };
    return updateEditablePath(original, nodes);
  }
  function beginPathNodeEdit(nodeIndex: number, event: PointerEvent) {
    if (boardLocked() || readOnlyView() || selectedIndices().length !== 1) return;
    const index = selectedIndices()[0]; const original = elements()[index];
    if (!original || !(original.type === "freehand" || original.type === "svgPath")) return;
    event.currentTarget instanceof SVGElement && event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
    setSelectedPathNodeIndex(nodeIndex);
    pathNodeOrigin = { index, nodeIndex, before: cloneElements(elements()), original, moved: false };
  }
  function moveEditedPathNode(event: PointerEvent) {
    const origin = pathNodeOrigin; if (!origin) return;
    const point = toWorld(event);
    if (Math.hypot(point.x - pathNodeWorld(origin.original, origin.nodeIndex).x, point.y - pathNodeWorld(origin.original, origin.nodeIndex).y) > 0.25) origin.moved = true;
    if (!origin.moved) return;
    const edited = editPathNode(origin.original, origin.nodeIndex, point);
    setElementsTransient(replaceElementAtIndex(origin.before, origin.index, edited), [origin.index]); setDirty(true);
  }
  function pathNodeWorld(element: Element, nodeIndex: number): Point {
    if (element.type === "freehand") return element.points[nodeIndex] ?? { x: 0, y: 0 };
    if (element.type !== "svgPath") return { x: 0, y: 0 };
    const parsed = parseEditablePath(element.pathData); const point = parsed?.points[nodeIndex]; if (!point) return { x: 0, y: 0 };
    const world = { x: element.x + point.x / Math.max(0.001, element.pathWidth ?? element.w) * element.w, y: element.y + point.y / Math.max(0.001, element.pathHeight ?? element.h) * element.h };
    const bounds = elementBounds(element); return rotateCanvasPoint(world, { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, element.rotation ?? 0);
  }
  function finishPathNodeEdit() {
    const origin = pathNodeOrigin; if (!origin) return;
    if (origin.moved) { setElements(elements()); pushUndo(origin.before); }
    pathNodeOrigin = undefined;
  }
  function cancelPathNodeEdit() {
    const origin = pathNodeOrigin; if (!origin) return;
    if (origin.moved) setElements(origin.before);
    pathNodeOrigin = undefined;
  }
  const undo = () => { if (textDraft()) commitTextDraft(); finishSelectedNoteCardEdit(); canvasHistory.undo(); };
  const redo = () => { if (textDraft()) commitTextDraft(); finishSelectedNoteCardEdit(); canvasHistory.redo(); };
  function deleteSelected() {
    if (boardLocked()) return;
    const indices = selectedIndices().filter((index) => { const element = elements()[index]; return !!element && canMoveElement(element); });
    if (!indices.length) return;
    const before = cloneElements(elements());
    const selected = new Set(indices);
    const removed = [...selected].sort((a, b) => a - b);
    setElements((items) => items.filter((_, itemIndex) => !selected.has(itemIndex)));
    pushUndo(before); setSelectedIndices((current) => current.filter((index) => !selected.has(index)).map((index) => index - removed.filter((deleted) => deleted < index).length)); setDirty(true);
  }
  const deletableSelectionCount = () => countDeletableSelection(elements(), selectedIndices(), canMoveElement);

  function groupSelection() {
    if (boardLocked()) return;
    const indices = [...new Set(selectedIndices())].filter((index) => !!elements()[index] && canMoveElement(elements()[index])).sort((a, b) => a - b);
    const onlySelected = indices.length === 1 ? elements()[indices[0]] : undefined;
    if (onlySelected?.type === "group" && !onlySelected.note) { ungroupSelection(); return; }
    if (indices.length < 2) return;
    const before = cloneElements(elements()); const selected = new Set(indices); const first = indices[0];
    const children = indices.map((index) => elements()[index]); const grouped: Element[] = [];
    const content = unionBounds(children.map(elementBounds));
    // Keep group bounds flush with their visible contents so grid and object snapping use the same edge.
    const groupInset = 0;
    elements().forEach((element, index) => { if (index === first) grouped.push({ type: "group", id: crypto.randomUUID(), elements: children, ...(content ? { bounds: { x: content.x - groupInset, y: content.y - groupInset, w: content.w + groupInset * 2, h: content.h + groupInset * 2 } } : {}), container: { kind: "container", name: "Group", showBorder: false, showLabel: false, clipChildren: false, autoResize: false, padding: groupInset } }); if (!selected.has(index)) grouped.push(element); });
    setElements(grouped); pushUndo(before); setSelectedIndices([first]); setDirty(true);
  }

  function createFrameFromSelection() {
    if (boardLocked() || readOnlyView()) return;
    const indices = [...new Set(selectedIndices())].filter(index => !!elements()[index] && canMoveElement(elements()[index])).sort((a, b) => a - b);
    if (!indices.length) return;
    const children = indices.map(index => elements()[index]); const content = unionBounds(children.map(elementBounds)); if (!content) return;
    const name = window.prompt("Name this frame", `Frame ${elements().filter(item => item.type === "group" && item.container?.kind === "frame").length + 1}`)?.trim().slice(0, 120);
    if (!name) return;
    const padding = 24; const frame: GroupElement = { type: "group", id: crypto.randomUUID(), elements: children, bounds: { x: content.x - padding, y: content.y - padding, w: Math.max(160, content.w + padding * 2), h: Math.max(100, content.h + padding * 2) }, container: { kind: "frame", name, clipChildren: false, autoResize: false, padding } };
    const before = cloneElements(elements()); const selected = new Set(indices); const first = indices[0];
    const next = elements().flatMap((item, index) => index === first ? [frame] : selected.has(index) ? [] : [item]);
    setElements(next); pushUndo(before); setSelectedIndices([first]); setDirty(true);
  }

  function ungroupSelection() {
    if (boardLocked()) return;
    const indices = new Set(selectedIndices().filter(index => { const item = elements()[index]; return !!item && canMoveElement(item) && !(item.type === "group" && item.note); })); if (!indices.size) return;
    const before = cloneElements(elements()); const next: Element[] = []; const selectedAfter: number[] = []; let changed = false;
    elements().forEach((element, index) => {
      if (indices.has(index) && element.type === "group" && !element.note && canMoveElement(element)) {
        if (!element.elements.length) { next.push(element); return; }
        changed = true;
        const children = element.elements;
        const start = next.length; next.push(...children);
        for (let offset = 0; offset < children.length; offset++) selectedAfter.push(start + offset);
      } else next.push(element);
    });
    if (!changed) return;
    setElements(next); pushUndo(before); setSelectedIndices(selectedAfter); setDirty(true);
  }

  function updateProperty(property: "color" | "textColor" | "thickness" | "opacity" | "fontSize" | "fontFamily" | "fillColor" | "fillOpacity" | "bold" | "italic" | "underline" | "textAlign" | "listType" | "lineStyle" | "lineRoute" | "arrowRoute" | "flowchartShape" | "edgeStyle" | "cornerRadius" | "startHead" | "endHead" | "forkUpperHead" | "forkLowerHead" | "pathData" | "fillRule" | "svgNonScalingStroke", value: string | number | boolean | undefined) {
    if (boardLocked()) return;
    if (orthogonalConnectors() && (property === "lineRoute" || property === "arrowRoute")) return;
    if (property === "pathData" && (typeof value !== "string" || !value.trim() || value.length > 500_000 || !/^[\d\s.,+\-eEmlhvcsqtazMLHVCSQTAZ]+$/.test(value))) return;
    if (property === "fontSize") {
      if (!Number.isFinite(Number(value)) || Number(value) < 8 || Number(value) > 160) return;
      rememberFontSize(Number(value));
    }
    const indices = new Set(selectedIndices().filter((index) => !!elements()[index] && canMoveElement(elements()[index]))); if (!indices.size) return;
    const before = cloneElements(elements());
    const update = (element: Element): Element => {
      if (isElementLocked(element)) return element;
      if (element.type === "group") return { ...element, elements: element.elements.map(update) };
      if (property === "color") return { ...element, color: String(value) } as Element;
      if (element.type === "text" && property === "textColor") return { ...element, color: String(value) };
      if (property === "opacity") return { ...element, opacity: Number(value) } as Element;
      if (property === "thickness" && "thickness" in element) return { ...element, thickness: Math.max(1, Math.round(Number(value))) } as Element;
      if (element.type === "text" && property === "fontSize") return { ...element, fontSize: Math.max(8, Math.round(Number(value))) };
      if (element.type === "text" && property === "fontFamily") return { ...element, fontFamily: value as TextElement["fontFamily"] };
      if (element.type === "text" && ["bold", "italic", "underline", "textAlign", "listType"].includes(property)) return { ...element, [property]: value } as Element;
      if ((isLabelShape(element) || isConnector(element)) && element.label && ["textColor", "fontSize", "fontFamily", "bold", "italic", "underline", "textAlign", "listType"].includes(property)) {
        const labelProperty = property === "textColor" ? "color" : property;
        return { ...element, label: { ...element.label, [labelProperty]: property === "fontSize" ? Math.max(8, Math.round(Number(value))) : value } } as Element;
      }
      if (element.type === "rectangle" || element.type === "circle" || element.type === "diamond" || element.type === "triangle" || element.type === "flowchart" || element.type === "svgPath") {
        if (element.type === "svgPath" && property === "pathData") return { ...element, pathData: String(value) };
        if (element.type === "svgPath" && property === "fillRule") return { ...element, fillRule: value as ShapeElement["fillRule"] };
        if (element.type === "svgPath" && property === "svgNonScalingStroke") return { ...element, svgNonScalingStroke: Boolean(value) };
        if (property === "fillColor") return { ...element, fillColor: value ? String(value) : undefined };
        if (property === "fillOpacity") return { ...element, fillOpacity: Number(value) };
        if (property === "lineStyle") return { ...element, lineStyle: value as ShapeElement["lineStyle"] };
        if (property === "edgeStyle") return { ...element, edgeStyle: value as ShapeElement["edgeStyle"] };
        if (property === "cornerRadius") return { ...element, cornerRadius: Math.max(0, Math.min(100, Number(value))) };
      }
      if ((element.type === "line" || element.type === "arrow") && property === "lineStyle") return { ...element, lineStyle: value as ShapeElement["lineStyle"] };
      if (element.type === "line" && property === "lineRoute") {
        const route = value as LineRoute;
        const points = route === "curve" ? defaultCurveControlPoints({ ...element, routePoints: undefined }, 1) : undefined;
        return { ...element, lineRoute: route, routePoints: points, autoRoute: undefined, routeWaypoints: undefined };
      }
      if (element.type === "arrow" && property === "arrowRoute") {
        const route = value as ArrowRoute;
        const points = route === "curve" ? defaultCurveControlPoints({ ...element, routePoints: undefined }, 1) : undefined;
        return { ...element, arrowRoute: route, routePoints: points, autoRoute: undefined, routeWaypoints: undefined };
      }
      if (element.type === "arrow" && property === "forkUpperHead") return { ...element, forkUpper: { ...(element.forkUpper ?? {}), endHead: value as ArrowHead } };
      if (element.type === "arrow" && property === "forkLowerHead") return { ...element, forkLower: { ...(element.forkLower ?? {}), endHead: value as ArrowHead } };
      if (element.type === "flowchart" && property === "flowchartShape") return { ...element, flowchartShape: value as FlowchartShape };
      if (isConnector(element) && (property === "startHead" || property === "endHead")) {
        const head = value as ArrowHead;
        return element.type === "arrow" && property === "endHead" && element.arrowRoute === "forked"
          ? { ...element, endHead: head, forkUpper: { ...(element.forkUpper ?? {}), endHead: head }, forkLower: { ...(element.forkLower ?? {}), endHead: head } }
          : { ...element, [property]: head };
      }
      return element;
    };
    setElements((items) => items.map((element, index) => indices.has(index) ? update(element) : element));
    pushUndo(before); setDirty(true);
  }

  /** Replace one nested element while preserving its enclosing group structure. */
  function updateNestedGroupChild(group: GroupElement, childId: string, update: (child: Element) => Element): GroupElement | undefined {
    let found = false;
    const visit = (items: Element[]): Element[] => items.map(child => {
      if (child.id === childId) { found = true; return update(child); }
      return child.type === "group" ? { ...child, elements: visit(child.elements) } : child;
    });
    const children = visit(group.elements);
    return found ? { ...group, elements: children } : undefined;
  }

  function commitTextDraft() {
    const draft = textDraft();
    if (draft?.shapeLabel && draft.editingIndex !== undefined && !draft.editingChildId) {
      const index = draft.editingIndex; const item = elements()[index];
      if (item && (isLabelShape(item) || isConnector(item)) && !item.locked && !boardLocked()) {
        const before = cloneElements(elements());
        const labelIndex = draft.shapeLabelIndex ?? 0;
        const previousLabel = labelIndex === 0 ? item.label : isConnector(item) ? item.connectorLabels?.[labelIndex - 1] : undefined;
        const label: ShapeLabel = { ...previousLabel, text: draft.value, color: draft.color, opacity: draft.opacity, fontSize: draft.fontSize, fontFamily: draft.fontFamily, bold: draft.bold, italic: draft.italic, underline: draft.underline, textAlign: draft.textAlign, listType: draft.listType, verticalAlign: draft.verticalAlign ?? "middle" };
        setElements(items => items.map((element, i) => i === index && (isLabelShape(element) || isConnector(element)) ? setShapeLabelAt(element, labelIndex, draft.value.trim() ? label : undefined) : element));
        if (JSON.stringify(before) !== JSON.stringify(elements())) { pushUndo(before); setDirty(true); }
      }
      setTextDraft(undefined); return;
    }
    if (draft?.editingChildId && draft.editingIndex !== undefined) {
      const index = draft.editingIndex; const group = elements()[index];
      if (group?.type === "group" && !group.locked && !boardLocked()) {
        const before = cloneElements(elements());
        const updated = updateNestedGroupChild(group, draft.editingChildId, child => {
          if (draft.shapeLabel && (isLabelShape(child) || isConnector(child))) {
            const label: ShapeLabel = { ...child.label, text: draft.value, color: draft.color, opacity: draft.opacity, fontSize: draft.fontSize, fontFamily: draft.fontFamily, bold: draft.bold, italic: draft.italic, underline: draft.underline, textAlign: draft.textAlign, listType: draft.listType, verticalAlign: draft.verticalAlign ?? "middle" };
            return { ...child, label: draft.value.trim() ? label : undefined } as Element;
          }
          if (child.type === "text") return { ...child, text: draft.value, color: draft.color, opacity: draft.opacity, fontSize: draft.fontSize, fontFamily: draft.fontFamily, bold: draft.bold, italic: draft.italic, underline: draft.underline, textAlign: draft.textAlign, listType: draft.listType, wrapWidth: draft.width };
          return child;
        });
        if (updated) {
          setElements(items => items.map((item, current) => current === index ? updated : item));
          if (JSON.stringify(before) !== JSON.stringify(elements())) { pushUndo(before); setDirty(true); }
        }
      }
      setTextDraft(undefined); return;
    }
    if (draft && !boardLocked()) {
      const existing = draft.editingIndex === undefined ? undefined : elements()[draft.editingIndex];
      if (draft.editingIndex !== undefined && existing?.type === "text" && !draft.value.trim()) {
        pushUndo(cloneElements(elements()));
        const removedIndex = draft.editingIndex;
        setElements((items) => items.filter((_, index) => index !== removedIndex));
        setSelectedIndices((indices) => indices.filter((index) => index !== removedIndex).map((index) => index > removedIndex ? index - 1 : index));
        setDirty(true);
      } else if (draft.value.trim()) {
        const item: TextElement = { type: "text", x: draft.x, y: draft.y, text: draft.value, color: draft.color, opacity: draft.opacity, fontSize: draft.fontSize, fontFamily: draft.fontFamily, bold: draft.bold, italic: draft.italic, underline: draft.underline, textAlign: draft.textAlign, listType: draft.listType, wrapWidth: draft.width };
        const before = cloneElements(elements());
        if (draft.editingIndex !== undefined) setElements((items) => items.map((element, index) => index === draft.editingIndex && element.type === "text" ? { ...element, ...item } : element));
        else setElements((items) => [...items, item]);
        pushUndo(before); setDirty(true);
      }
    }
    setTextDraft(undefined);
  }

  function startTextDraft(point: Point, editingIndex?: number) {
    if (textDraft()) commitTextDraft();
    const existing = editingIndex === undefined ? undefined : elements()[editingIndex];
    if (existing?.locked) return;
    setSelectedIndices(editingIndex === undefined ? [] : [editingIndex]);
    setTool("text");
    const text = existing?.type === "text" ? existing : undefined;
    setTextDraft({ x: text?.x ?? point.x, y: text?.y ?? point.y, width: text?.wrapWidth ?? DEFAULT_TEXT_WRAP_WIDTH, value: text?.text ?? "", editingIndex, color: text?.color ?? color(), opacity: text?.opacity ?? 1, fontSize: text?.fontSize ?? defaultFontSize(), fontFamily: text?.fontFamily ?? defaultFontFamily(), bold: text?.bold ?? defaultBold(), italic: text?.italic ?? defaultItalic(), underline: text?.underline ?? defaultUnderline(), textAlign: text?.textAlign ?? defaultTextAlign(), listType: text?.listType ?? defaultListType() });
  }

  function openNoteEditor(point: Point, kind: NoteKind, editingIndex?: number, initial?: { content?: string; title?: string }) {
    if (boardLocked()) return;
    const existing = editingIndex === undefined ? undefined : elements()[editingIndex];
    if (existing?.locked) return;
    const group = existing?.type === "group" ? existing : undefined;
    const bounds = group ? elementBounds(group) : undefined;
    const checklistItems = kind === "checklist" ? group?.note?.checklist?.items ?? [] : undefined;
    setNoteEditor({ x: bounds?.x ?? point.x, y: bounds?.y ?? point.y, width: group?.note?.width ?? bounds?.w ?? (kind === "sticky" ? 296 : 340), height: group?.note?.height ?? bounds?.h ?? 190, fontSize: group?.note?.fontSize ?? Math.min(32, defaultFontSize()), kind, content: kind === "checklist" ? "" : group?.note?.content ?? initial?.content ?? "", ...(checklistItems ? { checklistItems, checklistText: checklistToText(checklistItems) } : {}), title: group?.note?.title ?? initial?.title ?? defaultNoteTitle(kind), editingIndex });
    if (editingIndex !== undefined) setSelectedIndices([editingIndex]);
    setSidebarTab("properties");
    setNoteEditorSession(session => session + 1);
  }

  function saveNoteEditor() {
    const draft = noteEditor();
    if (!draft || boardLocked()) return;
    const editedContent = draft.kind === "checklist" ? "" : noteEditorTextarea?.isConnected ? noteEditorTextarea.value : draft.content;
    const title = noteEditorTitleInput?.isConnected ? noteEditorTitleInput.value : draft.title;
    const checklistItems = draft.kind === "checklist" ? parseChecklistText(draft.checklistText ?? noteEditorChecklistTextarea?.value ?? checklistToText(draft.checklistItems ?? []), draft.checklistItems ?? []) : undefined;
    if (draft.kind === "checklist" ? checklistTextLength(checklistItems!) > 50000 : editedContent.length > 50000) { setError("Notes and checklists are limited to 50,000 characters."); return; }
    const content = editedContent;
    if (!content.trim() && !title.trim() && !checklistItems?.length) { setNoteEditor(undefined); return; }
    if (checklistItems && checklistItems.length > 1000) {
      setError("A checklist can contain up to 1,000 tasks and headings.");
      return;
    }
    const previous = draft.editingIndex === undefined ? undefined : elements()[draft.editingIndex];
    let group = buildNoteGroup(draft.x, draft.y, draft.kind, content, { width: draft.width, ...(draft.editingIndex !== undefined || draft.resized ? { height: draft.height } : {}), fontSize: draft.fontSize, title, scrollY: previous?.type === "group" ? previous.note?.scrollY : undefined, checklistItems });
    if (previous?.type === "group") {
      group = { ...group, ...previous, note: { ...group.note, kind: draft.kind, content: group.note?.content ?? content }, elements: group.elements.map((child, index) => previous.elements[index]?.id ? { ...child, id: previous.elements[index].id } as Element : child) };
    }
    const before = cloneElements(elements());
    let index = draft.editingIndex;
    if (index === undefined) { index = elements().length; setElements(items => [...items, group]); }
    else setElements(items => items.map((item, i) => i === index ? group : item));
    pushUndo(before); setSelectedIndices([index]); setTool("select"); setTextMode("text"); setDirty(true); setNoteEditor(undefined);
  }

  function toggleChecklist(index: number, itemId: string) {
    const previous = elements()[index];
    if (previous?.type !== "group" || previous.note?.kind !== "checklist" || boardLocked() || previous.locked) return;
    const before = cloneElements(elements());
    const checklistItems = toggleChecklistItem(previous.note.checklist?.items ?? [], itemId);
    const rebuilt = buildNoteGroup(elementBounds(previous).x, elementBounds(previous).y, "checklist", "", { width: previous.note.width, height: previous.note.height, fontSize: previous.note.fontSize, title: previous.note.title, collapsed: previous.note.collapsed, scrollY: previous.note.scrollY, checklistItems });
    const replacement: Element = { ...rebuilt, ...previous, note: { ...rebuilt.note, kind: "checklist", content: "", checklist: { items: checklistItems } }, elements: rebuilt.elements.map((child, childIndex) => previous.elements[childIndex]?.id ? { ...child, id: previous.elements[childIndex].id } as Element : child) };
    setElements(items => items.map((item, current) => current === index ? replacement : item)); pushUndo(before); setDirty(true);
  }

  function toggleNoteCollapsed(index: number) {
    const previous = elements()[index];
    const viewOnly = readOnlyView();
    if (previous?.type !== "group" || !previous.note || !viewOnly && (boardLocked() || previous.locked)) return;
    const bounds = elementBounds(previous); const before = viewOnly ? undefined : cloneElements(elements());
    const next = buildNoteGroup(bounds.x, bounds.y, previous.note.kind, previous.note.content, {
      width: previous.note.width ?? bounds.w,
      height: previous.note.height ?? Math.max(100, bounds.h),
      fontSize: previous.note.fontSize,
      title: previous.note.title,
      collapsed: !previous.note.collapsed,
      scrollY: previous.note.scrollY,
      checklistItems: previous.note.checklist?.items,
    });
    const replacement: Element = { ...next, ...previous, note: next.note, elements: next.elements.map((child, childIndex) => previous.elements[childIndex]?.id ? { ...child, id: previous.elements[childIndex].id } as Element : child) };
    setElements(items => items.map((item, current) => current === index ? replacement : item));
    if (!viewOnly) { pushUndo(before!); setSelectedIndices([index]); setDirty(true); }
  }

  function handleCanvasDoubleClick(event: MouseEvent) {
    const rect = canvas.getBoundingClientRect(); const view = canvasState();
    const point = groupEditPointToScope({ x: (event.clientX - rect.left - view.panX) / view.zoom, y: (event.clientY - rect.top - view.panY) / view.zoom });
    const hit = hitTest(point) ?? hitInterior(point); const target = hit === undefined ? undefined : elements()[hit];
    if (target?.type === "image" && target.previewUrl) { event.preventDefault(); setActiveWebPreview({ id: target.id!, url: target.previewUrl, embedUrl: webEmbedUrl(target.previewUrl) }); return; }
    
    if (readOnlyView() || boardLocked() || tool() === "text") return;
    event.preventDefault();
    if (target?.type === "group" && !target.note && hit !== undefined) {
      
      const nearestEditableChild = (group: GroupElement) => flatten(group.elements)
        .filter((item): item is Element => item.type === "text" || (isLabelShape(item) || isConnector(item)) && !!item.label)
        .map(item => {
          const box = item.type === "text" ? elementBounds(item) : labelBox(item as ShapeElement);
          const dx = Math.max(box.x - point.x, 0, point.x - box.x - box.w);
          const dy = Math.max(box.y - point.y, 0, point.y - box.y - box.h);
          return { item, distance: dx * dx + dy * dy };
        })
        .sort((a, b) => a.distance - b.distance)[0]?.item;
      const child = nearestEditableChild(target);
      if (child) { editNestedText(hit, target, child); return; }
      
      setSelectedIndices([hit]); setSidebarTab("properties"); setStyleMenuMode("full"); return;
    }
    
    if (target?.type === "group" && target.note) { if (!noteCollapseHit(target, point)) openNoteEditor(point, target.note.kind, hit); return; }
    if (hit !== undefined && (isLabelShape(elements()[hit]) || isConnector(elements()[hit]))) editShapeLabel(hit, connectorLabelIndexAt(elements()[hit], point));
    else if (hit !== undefined && elements()[hit]?.type === "text") startTextDraft(point, hit);
    else startTextDraft(point);
  }


  function spawnAllShapes() {
    if (!activePath() || !canvas || readOnlyView() || boardLocked() || shapeCatalogBusy()) return;
    setShapeCatalogBusy(true);
    try {
      const catalog: Element[] = [];
      const caption = (value: string, x: number, y: number, fontSize: number, bold = false): TextElement => ({ type: "text", id: crypto.randomUUID(), x, y, text: value, color: theme() === "dark" ? "#e7e9ec" : "#30363b", fontSize, fontFamily: "sans", bold, italic: false, underline: false, textAlign: "left", listType: "none" });
      const label = (value: string) => ({ text: value, color: theme() === "dark" ? "#e7e9ec" : "#30363b", fontSize: 12, fontFamily: "sans" as const, bold: false, italic: false, underline: false, textAlign: "center" as const, listType: "none" as const, verticalAlign: "middle" as const });
      const ink = theme() === "dark" ? "#aeb8c2" : "#52606d"; const fill = theme() === "dark" ? "#252a30" : "#ffffff";
      const columns = 5; const cellWidth = 190; const rowHeight = 142; let sectionTop = 38;
      catalog.push(caption(`Shape catalog · ${BASIC_SHAPES.length + FLOWCHART_SHAPES.length + GENERAL_SHAPES.length} shapes`, 0, 0, 25, true));
      const addSection = (title: string, items: { label: string; shape: ShapeElement }[]) => {
        catalog.push(caption(`${title} · ${items.length}`, 0, sectionTop, 16, true));
        const top = sectionTop + 30;
        items.forEach((item, index) => {
          const x = (index % columns) * cellWidth; const y = top + Math.floor(index / columns) * rowHeight;
          catalog.push({ ...item.shape, id: crypto.randomUUID(), x, y, label: label(item.label) });
        });
        sectionTop = top + Math.ceil(items.length / columns) * rowHeight + 28;
      };
      addSection("Basic shapes", BASIC_SHAPES.map(item => ({ label: item.label, shape: { type: item.value, x: 0, y: 0, w: 148, h: 88, color: ink, thickness: 1.5, fillColor: fill } as ShapeElement })));
      const groups = [{ title: "Flowchart", shapes: FLOWCHART_SHAPES }, { title: "General", shapes: GENERAL_SHAPES }];
      for (const group of groups) {
        const items = group.shapes.map(shape => ({ label: shape.label, shape: { type: "flowchart" as const, x: 0, y: 0, w: 148, h: 88, color: ink, thickness: 1.5, fillColor: fill, flowchartShape: shape.value } as ShapeElement }));
        addSection(group.title, items);
      }
      const bounds = unionBounds(catalog.map(elementBounds));
      if (!bounds) return;
      const rect = canvas.getBoundingClientRect(); const view = canvasState();
      const center = { x: (rect.width / 2 - view.panX) / view.zoom, y: (rect.height / 2 - view.panY) / view.zoom };
      const positioned = catalog.map(item => moveElement(item, center.x - bounds.x - bounds.w / 2, center.y - bounds.y - bounds.h / 2));
      pushUndo(cloneElements(elements())); setElements(current => [...current, ...positioned]); setSelectedIndices([]); setTool("select"); setSidebarTab("properties"); setOpenToolOptions(undefined); setDirty(true); setError("");
      requestAnimationFrame(() => fitDocumentToViewport(positioned));
    } catch (cause) {
      setError(`Could not spawn the shape catalog: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally { setShapeCatalogBusy(false); }
  }

  function fitDocumentToViewport(items: Element[]) {
    if (!canvas || items.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const bounds = unionBounds(items.filter((element) => !isElementHidden(element)).map(elementBounds)); if (!bounds) return;
    const { x: left, y: top } = bounds; const right = left + bounds.w; const bottom = top + bounds.h;
    const width = Math.max(1, right - left); const height = Math.max(1, bottom - top);
    const inset = sidebarVisible() ? 330 : 40; const availableWidth = Math.max(100, rect.width - inset - 40); const availableHeight = Math.max(100, rect.height - 180);
    const zoom = Math.max(0.02, Math.min(4, availableWidth / width, availableHeight / height));
    setCanvasState(current => ({ ...current, zoom, panX: inset + (availableWidth - width * zoom) / 2 - left * zoom, panY: 90 + (availableHeight - height * zoom) / 2 - top * zoom, backgroundColor: renderedBoardColor(), boardColorFollowsTheme: boardColorFollowsTheme() }));
    setDirty(!readOnlyView());
  }

  function resetZoomAndCenter() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect(); const current = canvasState();
    const centerWorld = { x: (rect.width / 2 - current.panX) / current.zoom, y: (rect.height / 2 - current.panY) / current.zoom };
    setCanvasState(current => ({ ...current, zoom: 1, panX: rect.width / 2 - centerWorld.x, panY: rect.height / 2 - centerWorld.y, backgroundColor: renderedBoardColor(), boardColorFollowsTheme: boardColorFollowsTheme() })); setDirty(!readOnlyView());
  }

  function hitElement(element: Element, point: Point, zoom: number, eraserSizePx?: number): boolean {
    if (isElementHidden(element) || isElementLocked(element)) return false;
    const eraserTolerance = eraserSizePx === undefined ? undefined : Math.max(1, eraserSizePx / 2) / zoom;
    if (element.type === "group") {
      
      
      if (element.container?.clipChildren && element.bounds && !containsPoint(element.bounds, point)) return false;
      if (element.container?.collapsed && element.bounds) { const tolerance = Math.max(5 / zoom, eraserTolerance ?? 0); return containsPoint({ x: element.bounds.x - tolerance, y: element.bounds.y - tolerance, w: element.bounds.w + tolerance * 2, h: element.bounds.h + tolerance * 2 }, point); }
      if (element.elements.some((child) => hitElement(child, point, zoom, eraserSizePx))) return true;
      if (element.container && element.bounds) { const tolerance = Math.max(5 / zoom, eraserTolerance ?? 0); return containsPoint({ x: element.bounds.x - tolerance, y: element.bounds.y - tolerance, w: element.bounds.w + tolerance * 2, h: element.bounds.h + tolerance * 2 }, point); }
      return false;
    }
    const box = elementBounds(element); const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    if (element.rotation) { const angle = -element.rotation * Math.PI / 180; const dx = point.x - center.x; const dy = point.y - center.y; point = { x: center.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: center.y + dx * Math.sin(angle) + dy * Math.cos(angle) }; }
    if (isConnector(element)) for (const label of [element.label, ...(element.connectorLabels ?? [])]) {
      if (!label?.text) continue;
      const labelBounds = labelBox(element, label);
      if (point.x >= labelBounds.x && point.x <= labelBounds.x + labelBounds.w && point.y >= labelBounds.y && point.y <= labelBounds.y + labelBounds.h) return true;
    }
    const tolerance = eraserTolerance === undefined ? Math.max(5 / zoom, "thickness" in element ? element.thickness / 2 + 2 / zoom : 2 / zoom) : Math.max(eraserTolerance, "thickness" in element ? element.thickness / 2 : 0);
    if (element.type === "svgPath") {
      const context = canvas?.getContext("2d"); if (!context || !element.pathData || !element.pathWidth || !element.pathHeight) return false;
      try {
        const path = new Path2D(element.pathData); const local = { x: (point.x - element.x) * element.pathWidth / element.w, y: (point.y - element.y) * element.pathHeight / element.h };
        context.save(); context.setTransform(1, 0, 0, 1, 0, 0);
        const inside = !!element.fillColor && context.isPointInPath(path, local.x, local.y, element.fillRule ?? "nonzero");
        const scale = Math.min(element.w / element.pathWidth, element.h / element.pathHeight); context.lineWidth = Math.max(1, element.thickness / scale + tolerance * 2 / scale);
        const border = element.svgStroke !== false && context.isPointInStroke(path, local.x, local.y); context.restore(); return inside || border;
      } catch { return false; }
    }
    if (element.type === "image") return point.x >= element.x - tolerance && point.x <= element.x + element.w + tolerance && point.y >= element.y - tolerance && point.y <= element.y + element.h + tolerance;
    
    if (element.type === "text") {
      const bounds = elementBounds(element);
      return point.x >= bounds.x - tolerance && point.x <= bounds.x + bounds.w + tolerance && point.y >= bounds.y - tolerance && point.y <= bounds.y + bounds.h + tolerance;
    }
    if (element.type === "line" || element.type === "arrow") {
      const routed = connectorForView(element);
      const display = routed;
      const labels = [display.label, ...(display.type === "line" || display.type === "arrow" ? display.connectorLabels ?? [] : [])];
      
      for (const label of labels) if (label?.text) { const textBox = labelBox(display, label); if (point.x >= textBox.x && point.x <= textBox.x + textBox.w && point.y >= textBox.y && point.y <= textBox.y + textBox.h) return true; }
      const route = routed.type === "arrow" ? routed.arrowRoute ?? "straight" : routed.lineRoute ?? "straight";
      for (const samples of connectorPolylines(routed, route, 33)) for (let index = 1; index < samples.length; index++) if (distanceToSegment(point, samples[index - 1], samples[index]) <= tolerance + strokeStyleLineGap(routed.lineStyle, routed.thickness)) return true;
      for (const { tip, angle: direction, kind } of arrowHeadEntries(routed, route)) {
        if (kind === "dot" && Math.hypot(point.x - tip.x, point.y - tip.y) <= Math.max(4, routed.thickness * 1.5) + tolerance) return true;
        const points = arrowHeadPoints(tip, direction, kind, routed.thickness);
        if ((kind === "solid" || kind === "thick" || kind === "diamond") && pointInPolygon(point, points)) return true;
        if (kind === "open" || kind === "crow") { for (const endpoint of points) if (distanceToSegment(point, tip, endpoint) <= tolerance) return true; }
        else {
          const closed = ["solid", "hollow", "thick", "diamond", "open-diamond"].includes(kind);
          const edgeCount = closed ? points.length : points.length - 1;
          for (let i = 0; i < edgeCount; i++) if (distanceToSegment(point, points[i], points[(i + 1) % points.length]) <= tolerance) return true;
        }
      }
      return false;
    }
    if (isLabelShape(element) && element.label?.text) { const box = labelBox(element); if (point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h) return true; }
    if (element.type === "freehand") {
      for (let i = 1; i < element.points.length; i++) if (distanceToSegment(point, element.points[i - 1], element.points[i]) <= tolerance) return true;
      return element.points.length === 1 && Math.hypot(point.x - element.points[0].x, point.y - element.points[0].y) <= tolerance;
    }
    if (isLabelShape(element)) {
      const context = canvas?.getContext("2d"); const path = shapePathObject(element);
      if (!context || !path) return false;
      context.save(); context.setTransform(1, 0, 0, 1, 0, 0);
      const inside = !!element.fillColor && context.isPointInPath(path, point.x, point.y, shapeFillRule(element));
      context.lineWidth = tolerance * 2;
      let border = context.isPointInStroke(path, point.x, point.y);
      const detailPath = shapeDetailPathObject(element);
      if (detailPath) border ||= context.isPointInStroke(detailPath, point.x, point.y);
      context.restore();
      return inside || border;
    }
    return false;
  }

  function hitTest(point: Point, eraserSizePx?: number): number | undefined {
    const zoom = canvasState().zoom;
    const tolerance = Math.max(12, eraserSizePx === undefined ? 0 : eraserSizePx / 2 + 4) / zoom;
    const items = elements();
    const candidates = activeElementSpatialIndex.query({ x: point.x - tolerance, y: point.y - tolerance, w: tolerance * 2, h: tolerance * 2 });
    for (let candidateIndex = candidates.length - 1; candidateIndex >= 0; candidateIndex--) {
      const index = candidates[candidateIndex];
      const element = items[index]; const bounds = elementBounds(element);
      if (!intersectsBounds(point.x - tolerance, point.y - tolerance, point.x + tolerance, point.y + tolerance, bounds)) continue;
      if (hitElement(element, point, zoom, eraserSizePx)) return index;
    }
    return undefined;
  }

  function intersectsBounds(left: number, top: number, right: number, bottom: number, bounds: Bounds) {
    return bounds.x <= right && bounds.x + bounds.w >= left && bounds.y <= bottom && bounds.y + bounds.h >= top;
  }

  function connectorMayIntersect(item: ShapeElement, viewport: Bounds, sourceItems: Element[] = elements()) {
    return intersectsBounds(viewport.x, viewport.y, viewport.x + viewport.w, viewport.y + viewport.h, elementBounds(connectorForView(item, sourceItems)));
  }

  function containsPoint(bounds: Bounds, point: Point) { return point.x >= bounds.x && point.x <= bounds.x + bounds.w && point.y >= bounds.y && point.y <= bounds.y + bounds.h; }

  function resolveDraggedConnector(element: Element, index: number, drag: NonNullable<typeof moveOrigin>): Element {
    if (!isConnector(element) || drag.indices.includes(index)) return element;
    const movedPoint = (binding?: Binding) => {
      const target = binding ? drag.targets.get(binding.elementId) : undefined;
      if (!binding || !target || !isConnectable(target)) return undefined;
      const point = anchorPoint(target, binding.anchor, binding.portId);
      return { x: point.x + drag.dx, y: point.y + drag.dy };
    };
    const moveBranch = (branch: ShapeElement["forkUpper"]) => {
      if (!branch?.endBinding) return branch;
      const end = movedPoint(branch.endBinding);
      return end ? { ...branch, end } : branch;
    };
    const start = movedPoint(element.startBinding); const end = movedPoint(element.endBinding);
    const forkUpper = moveBranch(element.forkUpper); const forkLower = moveBranch(element.forkLower);
    if (!start && !end && forkUpper === element.forkUpper && forkLower === element.forkLower) return element;
    const x = start?.x ?? element.x; const y = start?.y ?? element.y;
    return { ...element, x, y, w: (end?.x ?? element.x + element.w) - x, h: (end?.y ?? element.y + element.h) - y, forkUpper, forkLower };
  }

  function drawElement(ctx: CanvasRenderingContext2D, element: Element, viewport?: Bounds, sourceItems = elements()) {
    if (isElementHidden(element)) return;
    drawElementBase(ctx, element, viewport, sourceItems);
  }

  function drawResizePreviewChildren(ctx: CanvasRenderingContext2D, group: GroupElement, preview: GroupResizePreviewData, viewport: Bounds | undefined, sourceItems: Element[]) {
    const { source, target } = preview;
    const sx = target.w / source.w; const sy = target.h / source.h;
    const rotated = !!group.rotation;
    ctx.save();
    if (rotated) { const centerX = target.x + target.w / 2; const centerY = target.y + target.h / 2; ctx.translate(centerX, centerY); ctx.rotate(group.rotation! * Math.PI / 180); ctx.translate(-centerX, -centerY); }
    if (preview.kind === "container" && group.container?.background) { ctx.fillStyle = group.container.background; ctx.fillRect(target.x, target.y, target.w, target.h); }
    if (preview.kind === "container" && group.container?.clipChildren) { ctx.beginPath(); ctx.rect(target.x, target.y, target.w, target.h); ctx.clip(); }
    const mapPoint = (point: Point): Point => ({ x: target.x + (point.x - source.x) * sx, y: target.y + (point.y - source.y) * sy });
    const previewConnector = (item: ShapeElement): ShapeElement => {
      const start = mapPoint({ x: item.x, y: item.y }); const end = mapPoint({ x: item.x + item.w, y: item.y + item.h });
      const fontScale = preview.kind === "container" ? Math.sqrt(Math.abs(sx * sy)) : 1;
      const mapLabel = (label: NonNullable<ShapeElement["label"]>) => ({ ...label, fontSize: Math.max(8, label.fontSize * fontScale), ...(label.offsetX !== undefined ? { offsetX: label.offsetX * sx } : {}), ...(label.offsetY !== undefined ? { offsetY: label.offsetY * sy } : {}) });
      return {
        ...item, x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y, thickness: item.thickness,
        ...(item.label ? { label: mapLabel(item.label) } : {}),
        ...(item.connectorLabels ? { connectorLabels: item.connectorLabels.map(mapLabel) } : {}),
        ...(item.routePoints ? { routePoints: item.routePoints.map(mapPoint) } : {}),
        ...(item.routeWaypoints ? { routeWaypoints: item.routeWaypoints.map(mapPoint) } : {}),
        ...(item.forkUpper ? { forkUpper: { ...item.forkUpper, ...(item.forkUpper.end ? { end: mapPoint(item.forkUpper.end) } : {}), ...(item.forkUpper.routePoints ? { routePoints: item.forkUpper.routePoints.map(mapPoint) } : {}) } } : {}),
        ...(item.forkLower ? { forkLower: { ...item.forkLower, ...(item.forkLower.end ? { end: mapPoint(item.forkLower.end) } : {}), ...(item.forkLower.routePoints ? { routePoints: item.forkLower.routePoints.map(mapPoint) } : {}) } } : {}),
      };
    };
    const applyChildScale = () => { ctx.save(); ctx.translate(target.x, target.y); ctx.scale(sx, sy); ctx.translate(-source.x, -source.y); };
    applyChildScale();
    const sourceViewport = viewport && !rotated ? { x: source.x + (viewport.x - target.x) / sx, y: source.y + (viewport.y - target.y) / sy, w: viewport.w / sx, h: viewport.h / sy } : undefined;
    for (const child of group.elements) {
      if (isConnector(child)) {
        ctx.restore();
        const viewConnector = connectorForView(child, sourceItems);
        const scaledConnector = previewConnector(viewConnector);
        if (!viewport || rotated || intersectsBounds(viewport.x, viewport.y, viewport.x + viewport.w, viewport.y + viewport.h, elementBounds(scaledConnector))) drawElement(ctx, scaledConnector, viewport, sourceItems);
        applyChildScale();
        continue;
      }
      if (sourceViewport && !intersectsBounds(sourceViewport.x, sourceViewport.y, sourceViewport.x + sourceViewport.w, sourceViewport.y + sourceViewport.h, elementBounds(child))) continue;
      drawElement(ctx, child, sourceViewport, sourceItems);
    }
    ctx.restore();
    if (preview.kind === "container" && group.container?.clipChildren) ctx.restore();
    if (preview.kind === "container" && group.container) {
      if (group.container.showBorder !== false) {
        const frame = group.container.kind === "frame"; const borderStyle = group.container.borderStyle ?? (frame ? "dashed" : "solid"); const borderWidth = group.container.borderThickness ?? 1.5;
        ctx.strokeStyle = themeInk(group.container.borderColor ?? "#667085", theme()); ctx.lineWidth = borderWidth; ctx.setLineDash(strokeDashPattern(borderStyle, borderWidth));
        ctx.strokeRect(target.x, target.y, target.w, target.h);
        if (borderStyle === "double") { ctx.setLineDash([]); const inset = Math.max(2, borderWidth * 1.5); ctx.strokeRect(target.x + inset, target.y + inset, Math.max(0, target.w - inset * 2), Math.max(0, target.h - inset * 2)); }
        ctx.setLineDash([]);
      }
      if (group.container.showLabel !== false && group.container.name.trim()) { ctx.font = `600 14px ${fontCss("sans")}`; ctx.textBaseline = "bottom"; ctx.fillStyle = themeInk("#475467", theme()); ctx.fillText(group.container.name, target.x + 8, target.y - 5); }
    }
    ctx.restore();
  }

  function drawElementBase(ctx: CanvasRenderingContext2D, element: Element, viewport?: Bounds, sourceItems = elements()) {
    if (isElementHidden(element)) return;
    const resizePreview = element.type === "group" ? groupResizePreviewData.get(element) : undefined;
    if (element.type === "group") {
      if (element.container?.collapsed && element.bounds) {
        const bounds = element.bounds; const centerX = bounds.x + bounds.w / 2; const centerY = bounds.y + bounds.h / 2;
        ctx.save();
        if (element.rotation) { ctx.translate(centerX, centerY); ctx.rotate(element.rotation * Math.PI / 180); ctx.translate(-centerX, -centerY); }
        ctx.fillStyle = theme() === "dark" ? "#242a35" : "#f7f9fc"; ctx.strokeStyle = themeInk(element.container.borderColor ?? "#77859a", theme()); ctx.lineWidth = element.container.borderThickness ?? 1.5;
        ctx.beginPath(); if (typeof ctx.roundRect === "function") ctx.roundRect(bounds.x, bounds.y, bounds.w, bounds.h, 8); else ctx.rect(bounds.x, bounds.y, bounds.w, bounds.h); ctx.fill(); ctx.stroke();
        ctx.font = `600 13px ${fontCss("sans")}`; ctx.textBaseline = "middle"; ctx.fillStyle = themeInk(theme() === "dark" ? "#f2f4f8" : "#253044", theme());
        ctx.fillText(`${element.container.name || "Group"}  ·  ${flatten(element.elements).length} items`, bounds.x + 14, centerY);
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(bounds.x + bounds.w - 20, centerY + 3); ctx.lineTo(bounds.x + bounds.w - 16, centerY - 2); ctx.lineTo(bounds.x + bounds.w - 12, centerY + 3); ctx.stroke();
        ctx.restore(); return;
      }
      if (element.note) { drawNoteCard(ctx, element, theme(), "simple"); return; }
      
      if (element.container && element.bounds) {
        if (resizePreview?.kind === "container") { drawResizePreviewChildren(ctx, element, resizePreview, viewport, sourceItems); return; }
        const bounds = element.bounds;
        ctx.save();
        if (element.rotation) { const centerX = bounds.x + bounds.w / 2; const centerY = bounds.y + bounds.h / 2; ctx.translate(centerX, centerY); ctx.rotate(element.rotation * Math.PI / 180); ctx.translate(-centerX, -centerY); }
        ctx.globalAlpha = 1;
        if (element.container.background) { ctx.fillStyle = element.container.background; ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h); }
        if (element.container.clipChildren) { ctx.beginPath(); ctx.rect(bounds.x, bounds.y, bounds.w, bounds.h); ctx.clip(); }
        for (const child of element.elements) if (element.rotation || !viewport || intersectsBounds(viewport.x, viewport.y, viewport.x + viewport.w, viewport.y + viewport.h, elementBounds(child))) drawElement(ctx, connectorForView(child as ShapeElement, sourceItems), viewport, sourceItems);
        ctx.restore();
        ctx.save();
        if (element.rotation) { const centerX = bounds.x + bounds.w / 2; const centerY = bounds.y + bounds.h / 2; ctx.translate(centerX, centerY); ctx.rotate(element.rotation * Math.PI / 180); ctx.translate(-centerX, -centerY); }
        const frame = element.container.kind === "frame";
        if (element.container.showBorder !== false) {
          const borderStyle = element.container.borderStyle ?? (frame ? "dashed" : "solid"); const borderWidth = element.container.borderThickness ?? 1.5;
          ctx.strokeStyle = themeInk(element.container.borderColor ?? "#667085", theme()); ctx.lineWidth = borderWidth;
          ctx.setLineDash(strokeDashPattern(borderStyle, borderWidth));
          ctx.strokeRect(bounds.x, bounds.y, bounds.w, bounds.h);
          if (borderStyle === "double") { ctx.setLineDash([]); const inset = Math.max(2, borderWidth * 1.5); ctx.strokeRect(bounds.x + inset, bounds.y + inset, Math.max(0, bounds.w - inset * 2), Math.max(0, bounds.h - inset * 2)); }
          ctx.setLineDash([]);
        }
        if (element.container.showLabel !== false && element.container.name.trim()) { ctx.font = `600 14px ${fontCss("sans")}`; ctx.textBaseline = "bottom"; ctx.fillStyle = themeInk("#475467", theme()); ctx.fillText(element.container.name, bounds.x + 8, bounds.y - 5); }
        ctx.restore(); return;
      }
      
      
      for (const child of element.elements) if (element.rotation || !viewport || intersectsBounds(viewport.x, viewport.y, viewport.x + viewport.w, viewport.y + viewport.h, elementBounds(child))) drawElement(ctx, connectorForView(child as ShapeElement, sourceItems), viewport, sourceItems);
       return;
    }
    if (element.rotation) { const elementBox = elementBounds(element); const centerX = elementBox.x + elementBox.w / 2; const centerY = elementBox.y + elementBox.h / 2; ctx.save(); ctx.translate(centerX, centerY); ctx.rotate(element.rotation * Math.PI / 180); ctx.translate(-centerX, -centerY); }
    if (element.type === "image") {
      const image = imageCache.get(element.dataUrl);
      ctx.save(); ctx.globalAlpha = element.opacity ?? 1;
      if (element.blendMode && element.blendMode !== "normal") applyBlendMode(ctx, element.blendMode);
      if (element.dropShadow) applyShadowToContext(ctx, element.dropShadow);
      if (image?.complete && image.naturalWidth) {
        const sx = element.cropX ?? 0; const sy = element.cropY ?? 0; const sw = element.cropW ?? image.naturalWidth; const sh = element.cropH ?? image.naturalHeight;
        ctx.drawImage(image, sx, sy, sw, sh, element.x, element.y, element.w, element.h);
      }
      ctx.restore(); if (element.rotation) ctx.restore(); return;
    }
    if (element.type === "svgPath") {
      try {
        const path = new Path2D(element.pathData ?? ""); const sx = element.w / (element.pathWidth ?? element.w); const sy = element.h / (element.pathHeight ?? element.h);
        ctx.save(); ctx.globalAlpha = element.opacity ?? 1; ctx.translate(element.x, element.y); ctx.scale(sx, sy);
        if (element.fillColor) { ctx.fillStyle = element.fillColor; ctx.globalAlpha = (element.opacity ?? 1) * (element.fillOpacity ?? 1); ctx.fill(path, element.fillRule ?? "nonzero"); }
        if (element.svgStroke !== false) { ctx.globalAlpha = element.opacity ?? 1; ctx.strokeStyle = themeInk(element.color, theme()); const shapeScale = Math.max(0.001, Math.min(Math.abs(sx), Math.abs(sy))); ctx.lineWidth = element.thickness / (shapeScale * (element.svgNonScalingStroke ? canvasState().zoom : 1)); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.setLineDash(strokeDashPattern(element.lineStyle, ctx.lineWidth)); ctx.stroke(path); if (element.lineStyle === "double") { const pathWidth = element.pathWidth ?? element.w; const pathHeight = element.pathHeight ?? element.h; ctx.setLineDash([]); ctx.translate(pathWidth / 2, pathHeight / 2); ctx.scale(.94, .94); ctx.translate(-pathWidth / 2, -pathHeight / 2); ctx.stroke(path); } ctx.setLineDash([]); }
        ctx.restore();
      } catch { /* Malformed legacy vector paths remain selectable by their bounds. */ }
      if (element.rotation) ctx.restore(); return;
    }
    if (element.type === "text") {
      if (textDraft()?.editingChildId === element.id || textDraft()?.editingIndex !== undefined && elements()[textDraft()!.editingIndex!]?.id === element.id) { if (element.rotation) ctx.restore(); return; }
      ctx.save(); ctx.globalAlpha = element.opacity ?? 1;
      if (element.blendMode && element.blendMode !== "normal") applyBlendMode(ctx, element.blendMode);
      if (element.dropShadow) applyShadowToContext(ctx, element.dropShadow);
      ctx.fillStyle = themeInk(element.color, theme());
      ctx.font = (element.italic ? "italic " : "") + (element.bold ? "700 " : "400 ") + element.fontSize + "px " + fontCss(element.fontFamily); ctx.textBaseline = "top"; ctx.textAlign = element.textAlign === "justify" ? "left" : element.textAlign ?? "left";
      const lines = textElementLines(element, ctx);
      lines.forEach((line, index) => { const y = element.y + index * element.fontSize * 1.25; ctx.fillText(line, element.x, y); if (element.underline) { const measured = ctx.measureText(line).width; const startX = alignedTextStartX(element.x, measured, element.textAlign); ctx.fillRect(startX, y + element.fontSize * 1.06, measured, Math.max(1, element.fontSize / 18)); } }); ctx.restore(); if (element.rotation) ctx.restore(); return;
    }
    // Draw cards from shared metrics so field-bound connectors and exports use matching row positions.
    
    ctx.save(); ctx.globalAlpha = element.opacity ?? 1;
    const renderedInk = themeInk(element.color, theme());
    ctx.strokeStyle = renderedInk; ctx.lineWidth = element.thickness; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.beginPath();
    if ("lineStyle" in element) ctx.setLineDash(strokeDashPattern(element.lineStyle, element.thickness));
      if (element.type === "line" || element.type === "arrow") {
      const routeElement = element;
      const route = routeElement.type === "arrow" ? routeElement.arrowRoute ?? "straight" : routeElement.lineRoute ?? "straight";
      if (element.lineStyle === "double") {
        const paths = doubleConnectorPolylines(routeElement);
        // The shared geometry already returns the two offset paths; draw each once.
        ctx.beginPath();
        for (const points of paths) { if (!points.length) continue; ctx.moveTo(points[0].x, points[0].y); for (const point of points.slice(1)) ctx.lineTo(point.x, point.y); }
        ctx.stroke();
      } else { traceConnector(ctx, routeElement); ctx.stroke(); }
      if (element.type === "arrow" || element.type === "line") {
        for (const { tip, angle: direction, kind } of arrowHeadEntries(routeElement, route)) {
          if (kind === "none") continue;
          if (kind === "dot") { ctx.beginPath(); ctx.arc(tip.x, tip.y, Math.max(3, element.thickness * 1.15), 0, Math.PI * 2); ctx.fillStyle = renderedInk; ctx.fill(); continue; }
          const points = arrowHeadPoints(tip, direction, kind, element.thickness); ctx.beginPath();
          if (kind === "open") { ctx.moveTo(tip.x, tip.y); ctx.lineTo(points[0].x, points[0].y); ctx.moveTo(tip.x, tip.y); ctx.lineTo(points[1].x, points[1].y); }
          else if (kind === "crow") { for (const point of points) { ctx.moveTo(tip.x, tip.y); ctx.lineTo(point.x, point.y); } }
          else { ctx.moveTo(points[0].x, points[0].y); for (let index = 1; index < points.length; index++) ctx.lineTo(points[index].x, points[index].y); if (["solid", "hollow", "thick", "diamond", "open-diamond"].includes(kind)) ctx.closePath(); }
          if (["solid", "thick", "diamond"].includes(kind)) { ctx.fillStyle = renderedInk; ctx.fill(); }
          ctx.stroke();
        }
      }
      ctx.restore();  if (element.rotation) ctx.restore(); return;
    }
    if (element.type === "freehand") {
      freehandRenderer.draw(ctx, element, renderedInk);
      ctx.restore(); if (element.rotation) ctx.restore(); return;
    }
    const shapePath = shapePathObject(element);
    if (!shapePath) { ctx.restore(); if (element.rotation) ctx.restore(); return; }
    if (element.blendMode && element.blendMode !== "normal") applyBlendMode(ctx, element.blendMode);
    if (element.dropShadow) applyShadowToContext(ctx, element.dropShadow);
    if (element.fillColor || element.gradientFill || element.patternFill) {
      ctx.save(); ctx.globalAlpha = (element.opacity ?? 1) * (element.fillOpacity ?? fillOpacity());
      if (element.gradientFill) { ctx.fillStyle = createCanvasGradient(ctx, element.gradientFill, element.x, element.y, element.w, element.h); }
      else if (element.patternFill) { const patCanvas = createPatternCanvas(element.patternFill, Math.max(element.w, element.h)); const pat = ctx.createPattern(patCanvas, "repeat"); if (pat) ctx.fillStyle = pat; }
      else if (element.fillColor) { ctx.fillStyle = element.fillColor; }
      ctx.fill(shapePath, shapeFillRule(element)); ctx.restore();
    }
    if (element.dropShadow) clearShadowFromContext(ctx);
    ctx.stroke(shapePath);
    if (element.lineStyle === "double") {
      ctx.save(); ctx.setLineDash([]); ctx.translate(element.x + element.w / 2, element.y + element.h / 2); ctx.scale(.94, .94); ctx.translate(-(element.x + element.w / 2), -(element.y + element.h / 2)); ctx.stroke(shapePath); ctx.restore();
    }
    const shapeDetails = shapeDetailPathObject(element);
    if (shapeDetails) ctx.stroke(shapeDetails);
    if (element.blendMode && element.blendMode !== "normal") ctx.globalCompositeOperation = "source-over";
    ctx.restore(); if (isLabelShape(element) && textDraft()?.editingChildId !== element.id && !(textDraft()?.shapeLabel && elements()[textDraft()!.editingIndex!]?.id === element.id)) drawLabel(ctx, element); if (element.rotation) ctx.restore();
  }

  function drawLaserStroke(ctx: CanvasRenderingContext2D, points: Point[], opacity: number, thickness: number) {
    if (!points.length) return;
    ctx.save(); ctx.globalAlpha = opacity; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = thickness; ctx.shadowBlur = thickness * 2.2;
    if (points.length === 1) {
      ctx.beginPath(); ctx.arc(points[0].x, points[0].y, thickness / 2, 0, Math.PI * 2);
      ctx.fillStyle = laserRainbow() ? `hsl(${Date.now() / 22 % 360} 100% 62%)` : laserColor(); ctx.shadowColor = ctx.fillStyle; ctx.fill();
    } else if (laserRainbow()) {
      for (let index = 1; index < points.length; index++) {
        const hue = (Date.now() / 22 + index * 8) % 360; ctx.strokeStyle = `hsl(${hue} 100% 62%)`; ctx.shadowColor = ctx.strokeStyle;
        ctx.beginPath(); ctx.moveTo(points[index - 1].x, points[index - 1].y); ctx.lineTo(points[index].x, points[index].y); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = laserColor(); ctx.shadowColor = laserColor(); ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index++) ctx.lineTo(points[index].x, points[index].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function findTransformHandle(point: Point): { index: number; handle: string } | undefined {
    if (selectedIndices().length !== 1) return undefined;
    const index = selectedIndices()[0]; const element = elements()[index]; 
    
    if (element.type === "flowchart") for (const handle of shapeAdjustmentHandles(element)) {
      if (Math.hypot(point.x - handle.x, point.y - handle.y) <= 9 / canvasState().zoom) return { index, handle: `shape:${handle.id}` };
    }
    const canRotate = true;
    const rotation = element.rotation ?? 0;
    const handleBounds = rotation ? elementBounds({ ...element, rotation: 0 } as Element) : elementBounds(element);
    const threshold = 9 / canvasState().zoom;
    let nearest: { handle: string; distance: number } | undefined;
    for (const handle of isConnector(element) ? connectorHandles(element) : transformHandlePoints(handleBounds, canvasState().zoom, canRotate, rotation)) {
      const distance = Math.hypot(point.x - handle.x, point.y - handle.y);
      const isCorner = /^[nwse]{2}$/.test(handle.id);
      const nearestIsCorner = nearest ? /^[nwse]{2}$/.test(nearest.handle) : false;
      if (distance <= threshold && (!nearest || distance < nearest.distance - .001 || Math.abs(distance - nearest.distance) <= .001 && isCorner && !nearestIsCorner)) nearest = { handle: handle.id, distance };
    }
    return nearest ? { index, handle: nearest.handle } : undefined;
  }

  function resizePointerPoint(origin: NonNullable<typeof resizeOrigin>, point: Point): Point {
    const { axes } = origin;
    if (axes.x && axes.y || !axes.x && !axes.y) return point;
    const rotation = origin.original.rotation ?? 0;
    const unrotated = rotation ? { ...origin.original, rotation: 0 } as Element : origin.original;
    const bounds = elementBounds(unrotated);
    const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
    const start = rotation ? rotateCanvasPoint(origin.start, center, -rotation) : origin.start;
    const local = rotation ? rotateCanvasPoint(point, center, -rotation) : point;
    if (!axes.x) local.x = start.x;
    if (!axes.y) local.y = start.y;
    return rotation ? rotateCanvasPoint(local, center, rotation) : local;
  }

  function snapResizePoint(element: Element, handle: string, start: Point, point: Point, bypass = false): { point: Point; guides?: CanvasSnapGuides } {
    if (bypass || handle === "rotate" || element.type === "text") return { point };
    const axes = resizeHandleAxes(handle);
    const rotation = element.rotation ?? 0;
    const resizeBounds = rotation ? elementBounds({ ...element, rotation: 0 } as Element) : element.type === "group" ? elementBounds(element) : elementGridBounds(element) ?? elementBounds(element);
    const movesX = axes.x;
    const movesY = axes.y;
    if (!movesX && !movesY) return { point };

    const center = { x: resizeBounds.x + resizeBounds.w / 2, y: resizeBounds.y + resizeBounds.h / 2 };
    const localStart = rotation ? rotateCanvasPoint(start, center, -rotation) : start;
    const localPoint = rotation ? rotateCanvasPoint(point, center, -rotation) : point;
    const dx = localPoint.x - localStart.x; const dy = localPoint.y - localStart.y;
    const edgeX = axes.west ? resizeBounds.x + dx : resizeBounds.x + resizeBounds.w + dx;
    const edgeY = axes.north ? resizeBounds.y + dy : resizeBounds.y + resizeBounds.h + dy;
    const threshold = 8 / canvasState().zoom;
    const gridEnabled = snapToGrid();
    const gridStyle = whiteboardStyle();
    const gridCoordinate = (position: number, axis: "x" | "y") => axis === "x"
      ? snapCanvasPoint({ x: position, y: 0 }, true, gridStyle, GRID_SIZE).x
      : snapCanvasPoint({ x: 0, y: position }, true, gridStyle, GRID_SIZE).y;
    const nearest = (position: number, axis: "x" | "y") => {
      const alignments: { target: number; correction: number; reference?: Bounds }[] = [];
      if (!rotation && snapToObjects()) {
        const margin = 32 / Math.max(.02, canvasState().zoom);
        const nearby = activeElementSpatialIndex.query({ x: resizeBounds.x - margin, y: resizeBounds.y - margin, w: resizeBounds.w + margin * 2, h: resizeBounds.h + margin * 2 });
        for (const index of nearby) {
          if (index === resizeOrigin?.index) continue;
          const target = elements()[index]; if (!target || isElementHidden(target)) continue;
          const bounds = elementBounds(target);
          const values = axis === "x" ? [bounds.x, bounds.x + bounds.w / 2, bounds.x + bounds.w] : [bounds.y, bounds.y + bounds.h / 2, bounds.y + bounds.h];
          for (const value of values) {
            if (Math.abs(value - position) <= threshold) alignments.push({ target: value, correction: value - position, reference: bounds });
          }
        }
      }
      const aligned = alignments.sort((a, b) => Math.abs(a.correction) - Math.abs(b.correction))[0];
      if (aligned) return aligned;
      const target = gridEnabled ? gridCoordinate(position, axis) : Math.round(position);
      return { target, correction: target - position };
    };
    const correctionX = movesX ? nearest(edgeX, "x") : undefined;
    const correctionY = movesY ? nearest(edgeY, "y") : undefined;
    const corrected = { x: movesX ? localPoint.x + (correctionX?.correction ?? 0) : localPoint.x, y: movesY ? localPoint.y + (correctionY?.correction ?? 0) : localPoint.y };
    const bounds = elementBounds(element);
    const left = axes.west ? bounds.x + (correctionX?.correction ?? 0) : bounds.x;
    const top = axes.north ? bounds.y + (correctionY?.correction ?? 0) : bounds.y;
    const right = axes.x && !axes.west ? bounds.x + bounds.w + (correctionX?.correction ?? 0) : bounds.x + bounds.w;
    const bottom = axes.y && !axes.north ? bounds.y + bounds.h + (correctionY?.correction ?? 0) : bounds.y + bounds.h;
    const moving = { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
    return {
      point: rotation ? rotateCanvasPoint(corrected, center, rotation) : corrected,
      guides: {
        x: correctionX?.reference ? { coordinate: correctionX.target, moving, reference: correctionX.reference } : undefined,
        y: correctionY?.reference ? { coordinate: correctionY.target, moving, reference: correctionY.reference } : undefined,
      },
    };
  }

  const sceneRenderer = createCanvasSceneRenderer({
    elements, contentTransforms: groupEditTransforms, contextScenes: groupEditContextScenesMemo, groupEditBoundary, isHidden: isElementHidden, isLocked: isElementLocked, spatialIndex: () => activeElementSpatialIndex, canvasState, renderedBoardColor, whiteboardStyle, showGrid, gridSize: GRID_SIZE, selectedSet,
    moveOrigin: () => moveOrigin, resizeOrigin: () => resizeOrigin,
    hoveredIndex, boardLocked, tool, attachmentHint, marquee,
    tileCacheKey: () => `${theme()}|${canvasAssetRevision()}|${currentLayers().map(layer => `${layer.id}:${layer.hidden ? 1 : 0}`).join(",")}`, tileCacheAllowed: () => !textDraft() && !noteEditor() && !resizeOrigin && !labelMoveOrigin,
    laserTrail, laserThickness, preview, currentPoints: () => currentPoints,
    lineStyle, edgeStyle, cornerRadius, fillEnabled, fillColor, fillOpacity,
    defaultLineStartHead, defaultLineEndHead, defaultStartHead, defaultEndHead, defaultForkUpperHead, defaultForkLowerHead,
    drawElement, drawLaserStroke, connectorForView, connectorMayIntersect, connectorHandles, resolveDraggedConnector, intersectsBounds,
    drawFreehandPreview: (ctx, element) => { ctx.save(); ctx.globalAlpha = element.opacity ?? 1; freehandRenderer.draw(ctx, element, themeInk(element.color, theme()), false, true); ctx.restore(); },
  });
  onCleanup(sceneRenderer.dispose);
  const rawDrawScene = sceneRenderer.drawScene;
  const drawScene: typeof rawDrawScene = (ctx, width, height, dpr, selection, transparent, viewOverride, sourceItems, includeGrid, includeStrokePreview) => {
    rawDrawScene(ctx, width, height, dpr, selection, transparent, viewOverride, sourceItems, includeGrid, includeStrokePreview);
    const page = pages().find(p => p.id === activePageId());
    if (page?.ghostLayer && page.ghostLayer.sourcePageId) {
      const ghostElements = ghostLayerElements(page.ghostLayer, pages());
      if (ghostElements?.length) {
        const state = viewOverride ?? canvasState();
        ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(state.panX, state.panY); ctx.scale(state.zoom, state.zoom);
        drawGhostLayer(ctx, ghostElements, page.ghostLayer, state, (c, el) => drawElement(c, el));
        ctx.restore();
      }
    }
  };

  const canvasRenderScheduler = createCanvasRenderScheduler({
    canvas: () => canvas, hasDocument: () => !!activePath(),
    hasStrokePreview: () => preview()?.type === "pen" && tool() === "pen",
    drawStrokePreview: sceneRenderer.drawStrokePreview,
    drawScene: (ctx, width, height, dpr, selection, strokePreview = true) => drawScene(ctx, width, height, dpr, selection, false, undefined, undefined, true, strokePreview),
  });
  const scheduleCanvasRender = canvasRenderScheduler.schedule;
  onCleanup(canvasRenderScheduler.dispose);
  
  onMount(() => {
    const updateSystemTheme = (event: MediaQueryListEvent) => setSystemColorScheme(event.matches ? "dark" : "light");
    systemThemeMedia.addEventListener("change", updateSystemTheme);
    onCleanup(() => systemThemeMedia.removeEventListener("change", updateSystemTheme));
    void getVersion().then(setAppVersion).catch(() => setAppVersion("Unavailable"));
    const timer = window.setTimeout(() => void checkForUpdates(true), 4000);
    onCleanup(() => window.clearTimeout(timer));
  });
  createEffect(() => { const session = noteEditorSession(); if (!session) return; requestAnimationFrame(() => { if (noteEditorTextarea?.isConnected) noteEditorTextarea.focus(); }); });
  createEffect(() => { exportOptionsOpen(); exportFormat(); exportScope(); exportMarqueeRegion(); exportPadding(); exportGrid(); exportTransparent(); exportWidth(); exportHeight(); exportPaper(); exportOrientation(); exportQuality(); pdfPaper(); pdfPageSet(); pdfRangeStart(); pdfRangeEnd(); pdfOrientation(); pdfLayout(); pages(); pdfDpi(); pdfMarginMm(); pdfOverlapMm(); pdfCustomWidthMm(); pdfCustomHeightMm(); pdfPreviewPage(); pdfColorMode(); pdfBleedMm(); pdfCropMarks(); pdfHeader(); pdfFooter(); elements(); selectedIndices(); canvasState(); theme(); boardColor(); whiteboardStyle(); renderExportPreview(); });
  createEffect(() => {
    if (!exportOptionsOpen() || exportFormat() === "pdf" || exportPaper() !== "fit") return;
    const size = fitExportPixelSize();
    if (exportWidth() !== size.width) setExportWidth(size.width);
    if (exportHeight() !== size.height) setExportHeight(size.height);
    fitExportQualityToSize();
  });
  function handleCanvasWheel(event: WheelEvent) {
    event.preventDefault();
    const target = event.currentTarget as HTMLCanvasElement;
    const bounds = target.getBoundingClientRect(); const px = event.clientX - bounds.left; const py = event.clientY - bounds.top;
    const world = { x: (px - canvasState().panX) / canvasState().zoom, y: (py - canvasState().panY) / canvasState().zoom };
    
    const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? event.deltaY * target.clientHeight : event.deltaY;
    if (!event.ctrlKey && delta) {
      const index = hitTest(groupEditPointToScope(world)); const item = index === undefined ? undefined : elements()[index];
      if (item?.type === "group" && item.note) {
        const context = target.getContext("2d");
        const measure = context ? (text: string, size: number, bold: boolean) => measureNoteInlineText(context, text, size, bold) : undefined;
        const maxScroll = noteCardMaxScroll(item, measure);
        if (maxScroll > 0) {
          const scrollY = Math.max(0, Math.min(maxScroll, (item.note.scrollY ?? 0) + delta / canvasState().zoom));
          if (scrollY !== (item.note.scrollY ?? 0)) setElements(items => items.map((element, current) => current === index && element.type === "group" && element.note ? { ...element, note: { ...element.note, scrollY: scrollY || undefined } } : element));
          return;
        }
      }
    }
    const old = canvasState(); const nextZoom = Math.max(0.02, Math.min(8, old.zoom * Math.exp(-delta * 0.001)));
    const next = zoomCanvasStateAt(old, { x: px, y: py }, nextZoom);
    setCanvasState(next);
    if (panOrigin) panOrigin = { x: event.clientX, y: event.clientY, panX: next.panX, panY: next.panY };
    setDirty(!readOnlyView());
  }
  createEffect(() => {
    if (!activePath() || !canvas) return;
    const resize = new ResizeObserver(scheduleCanvasRender); resize.observe(canvas);
    const rawPen = (event: PointerEvent) => pointerRawUpdate(event);
    canvas.addEventListener("pointerrawupdate", rawPen as EventListener);
    window.addEventListener("resize", scheduleCanvasRender);
    window.visualViewport?.addEventListener("resize", scheduleCanvasRender);
    onCleanup(() => { resize.disconnect(); canvas.removeEventListener("pointerrawupdate", rawPen as EventListener); window.removeEventListener("resize", scheduleCanvasRender); window.visualViewport?.removeEventListener("resize", scheduleCanvasRender); });
  });
  createEffect(() => {
    const items = elements();
    const retained = new Set<string>();
    const visit = (children: Element[]) => { for (const child of children) { if (child.type === "image") retained.add(child.dataUrl); else if (child.type === "group") visit(child.elements); } };
    visit(items);
    for (const key of imageCache.keys()) if (!retained.has(key)) imageCache.delete(key);
    for (const key of retained) if (!imageCache.has(key)) { const image = new Image(); image.onload = () => { if (imageCache.get(key) === image) { setCanvasAssetRevision(version => version + 1); scheduleCanvasRender(); } }; image.src = key; imageCache.set(key, image); }
  });
  createEffect(() => {
    if (!activePath() || !canvasWrap) return;
    const resize = new ResizeObserver(() => { setHistoryVersion((version) => version + 1); });
    resize.observe(canvasWrap);
    onCleanup(() => resize.disconnect());
  });

  onMount(() => {
    const updateTopbarHeight = () => { const topbar = appTopbar(); if (topbar) setTopbarHeight(topbar.offsetHeight); };
    const topbarResize = new ResizeObserver(updateTopbarHeight);
    const topbar = appTopbar();
    if (topbar) topbarResize.observe(topbar);
    updateTopbarHeight();
    onCleanup(() => topbarResize.disconnect());
    if (isTauri()) void invoke<string[]>("load_recent_sketches").then(paths => {
      const seen = new Set<string>(); const combined = [...recentFiles(), ...paths].flatMap((path): string[] => { if (typeof path !== "string" || !isSketchPath(path)) return []; const key = filePathIdentity(path); if (ignoredRecentFileIdentities.has(key) || seen.has(key)) return []; seen.add(key); return [path]; }).slice(0, 8);
      setRecentFiles(combined);
      try { localStorage.setItem("sketchdraw-v8-recent-files", JSON.stringify(combined)); } catch { /* Native storage remains the durable copy. */ }
      if (combined.length) void invoke("save_recent_sketches", { paths: combined }).catch(() => undefined);
    }).catch(() => undefined);
    let openFileEventsDisposed = false;
    let unlistenOpenFiles: (() => void) | undefined;
    onCleanup(() => { openFileEventsDisposed = true; unlistenOpenFiles?.(); });
    void (async () => {
      try {
        const unlisten = await listen<string[]>("open-files", event => { void openAssociatedFiles(event.payload); });
        if (openFileEventsDisposed) unlisten(); else unlistenOpenFiles = unlisten;
      } catch (cause) { setError(`Could not listen for files opened by the operating system: ${String(cause)}`); }
      try {
        const paths = await invoke<string[]>("take_startup_files");
        await openAssociatedFiles(paths);
      } catch (cause) { setError(`Could not check for a SketchDraw file to open: ${String(cause)}`); }
    })();
    const keyDown = (event: KeyboardEvent) => {
      // WebView2 reports the Windows key as Meta. Leave its combinations to
      // Explorer and other Windows shell features such as Snipping Tool.
      if (isWindowsPlatform() && (event.metaKey || event.key === "Meta")) return;
      if (isWindowsPlatform() && activePath() && event.key === "F11") { event.preventDefault(); void toggleWindowsFullscreen(); return; }
      if (event.key === "Escape") {
        if (commandPaletteOpen()) { event.preventDefault(); setCommandPaletteOpen(false); return; }
        if (shortcutDialogOpen()) { event.preventDefault(); setShortcutDialogOpen(false); return; }
        if (presentationMode()) { event.preventDefault(); void togglePresentationMode(false); return; }
        if (windowsFullscreenMode()) { event.preventDefault(); void toggleWindowsFullscreen(false); return; }
        if (noteEditor()) { event.preventDefault(); saveNoteEditor(); if (isWindowsPlatform()) { setTool("select"); setStyleMenuMode("quick"); } return; }
        
        
        if (objectSearchOpen()) { event.preventDefault(); setObjectSearchOpen(false); return; }
        if (outlineOpen()) { event.preventDefault(); setOutlineOpen(false); return; }
        
        
        if (webEmbedDialog()) { event.preventDefault(); setWebEmbedDialog(false); return; }
        if (renameFileOpen()) { event.preventDefault(); setRenameFileOpen(false); return; }
        if (pageDialog()) { event.preventDefault(); setPageDialog(undefined); return; }
        if (helpOpen()) { event.preventDefault(); setHelpOpen(false); return; }
        if (contextMenu()) { event.preventDefault(); setContextMenu(undefined); return; }
        
        if (openToolOptions()) { closeToolOptions(); return; }
        if (toolbarOrganizerOpen()) { event.preventDefault(); setToolbarOrganizerOpen(false); return; }
        if (measureMode()) { event.preventDefault(); toggleMeasureMode(); return; }
        document.querySelectorAll<HTMLDetailsElement>(OPEN_POPOVER_DETAILS_SELECTOR).forEach(detail => detail.open = false);
        if (showClearConfirm()) { event.preventDefault(); setShowClearConfirm(false); return; }
        if (exportOptionsOpen()) { event.preventDefault(); setExportOptionsOpen(false); return; }
        if (recoveryPrompt() || syncConflict()) return;
        if (textDraft()) commitTextDraft();
        if (groupEditPath().length) { event.preventDefault(); exitGroupEditingTo(groupEditPath().length - 1); return; }
        event.preventDefault(); setTool(readOnlyView() ? "laser" : isWindowsPlatform() ? "select" : "pan"); if (isWindowsPlatform() && !readOnlyView()) setStyleMenuMode("quick"); setQuickStylePopover(undefined); setSelectedIndices([]); setHoveredIndex(undefined); setMarquee(undefined); marqueeOrigin = undefined; resizeOrigin = undefined; moveOrigin = undefined; labelMoveOrigin = undefined; setPreview(undefined); drawing = false; setSpaceDown(false); setIsPanning(false); panOrigin = undefined;
        if (menu) menu.open = false; if (viewMenu) viewMenu.open = false; return;
      }
      if (event.key === "F1") { event.preventDefault(); setHelpOpen(false); setShortcutDialogOpen(true); return; }
      if (recoveryPrompt() || syncConflict() || exportOptionsOpen() || showClearConfirm() || pageDialog() || renameFileOpen() || objectSearchOpen() || outlineOpen() || webEmbedDialog() || noteEditor() || contextMenu()) return;
      if (event.target instanceof HTMLElement && event.target.closest("details[open], .tool-options")) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || (event.target instanceof HTMLElement && event.target.isContentEditable)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f" && activePath()) { event.preventDefault(); openObjectSearch(); return; }
      const typingTarget = event.target instanceof HTMLElement && (event.target.isContentEditable || !!event.target.closest("input, textarea, select"));
      if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && !typingTarget && activePath()) {
        if (event.code === "KeyO") { event.preventDefault(); openDocumentOutline(); return; }
        if (event.code === "KeyF") { event.preventDefault(); setNavigatorOpen(value => !value); return; }
        if (event.code === "KeyP") { event.preventDefault(); setShowPressureCurve(v => !v); return; }
        const digit = /^Digit([1-9])$/.exec(event.code); if (digit) { event.preventDefault(); jumpToBookmarkNumber(Number(digit[1])); return; }
      }
      
      if (event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && !typingTarget && activePath() && (event.key === "PageDown" || event.key === "PageUp")) { event.preventDefault(); stepFrame(event.key === "PageDown" ? 1 : -1); return; }
      if (isWindowsPlatform()) {
        const matched = WINDOWS_SHORTCUTS.find(item => shortcuts()[item.id].some(binding => matchesWindowsShortcut(event, binding)));
        if (matched) { event.preventDefault(); runWindowsShortcut(matched.id); return; }
        const reassignedDefault = WINDOWS_SHORTCUTS.some(item => matchesWindowsShortcut(event, item.defaultKey) && !shortcuts()[item.id].some(binding => normalizeShortcut(binding) === normalizeShortcut(item.defaultKey)));
        if (reassignedDefault) { event.preventDefault(); return; }
        if (presentationMode() && (event.key === "ArrowRight" || event.key === "ArrowLeft")) { event.preventDefault(); changePresentationPage(event.key === "ArrowRight" ? 1 : -1); return; }
      }
      if (!activePath()) return;
      if (readOnlyView()) {
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && key === "o") { event.preventDefault(); void openFile(); }
        else if (key === "0") resetZoomAndCenter();
        else if (key === "1") fitDocumentToViewport(elements());
        return;
      }
      if (event.code === "Space" && event.target instanceof HTMLElement && event.target.closest("button, summary, select, [role='menuitem']")) return;
      if (event.code === "Space") { if (!event.repeat) { event.preventDefault(); setSpaceDown(true); } return; }
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "n") { event.preventDefault(); void createFile(); return; }
      if ((event.ctrlKey || event.metaKey) && key === "o") { event.preventDefault(); void openFile(); return; }
      if ((event.ctrlKey || event.metaKey) && key === "s") { event.preventDefault(); void saveCurrentWorkspace(); return; }
      if ((event.ctrlKey || event.metaKey) && key === "g") { event.preventDefault(); if (event.shiftKey) ungroupSelection(); else groupSelection(); return; }
      if ((event.ctrlKey || event.metaKey) && key === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if ((event.ctrlKey || event.metaKey) && key === "y") { event.preventDefault(); redo(); return; }
      if ((event.ctrlKey || event.metaKey) && key === "d") { event.preventDefault(); insertCopies(selectedElements()); return; }
      if ((event.ctrlKey || event.metaKey) && key === "a") { event.preventDefault(); setSelectedIndices(elements().flatMap((item, index) => !isElementHidden(item) && !isElementLocked(item) ? [index] : [])); return; }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (key === "m") { toggleMeasureMode(); return; }
      if (key === "[") { cycleSelection(-1); return; }
      if (key === "]") { cycleSelection(1); return; }
      if (key === "1") { fitDocumentToViewport(elements()); return; }
      if (key === "2") { fitDocumentToViewport(selectedElements()); return; }
      if (["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) { event.preventDefault(); const step = event.shiftKey ? 10 : 1; changeSelected(item => moveElement(item, key === "arrowleft" ? -step : key === "arrowright" ? step : 0, key === "arrowup" ? -step : key === "arrowdown" ? step : 0)); return; }
      if (key === "g" && event.shiftKey) { setSnapToGrid((enabled) => !enabled); return; }
      if (key === "o" && event.shiftKey) { setSnapToObjects((enabled) => !enabled); return; }
      if (key === "g") { setShowGrid((visible) => !visible); return; }
      if (key === "k") { setBoardLocked((locked) => !locked); return; }
      if (key === "0") { resetZoomAndCenter(); return; }
      if (key === "v") activateTool("select"); else if (key === "p") activateTool("pen"); else if (key === "y") activateTool("laser"); else if (key === "r") activateTool("rectangle"); else if (key === "c" || key === "o") activateTool("circle"); else if (key === "d") activateTool("diamond"); else if (key === "n") activateTool("triangle"); else if (key === "l") activateTool("line"); else if (key === "a") activateTool("arrow"); else if (key === "f") activateTool("flowchart"); else if (key === "t") activateTool("text"); else if (key === "b") activateTool("bucket"); else if (key === "e") activateTool("eraser"); else if (key === "x") activateTool("crop");
      else if (key === "delete" || key === "backspace") { event.preventDefault(); deleteSelected(); }
    };
    const clipboardAllowed = (target: EventTarget | null) => !readOnlyView() && activePath() && !pageDialog() && !objectSearchOpen() && !outlineOpen() && !webEmbedDialog() && !exportOptionsOpen() && !showClearConfirm() && !recoveryPrompt() && !syncConflict() && !noteEditor() && !(target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea")));
    const copy = (event: ClipboardEvent) => { if (!clipboardAllowed(event.target) || !selectedElements().length) return; event.preventDefault(); event.clipboardData?.setData("text/plain", clipboardPayload()); clipboardItems = copyElements(selectedElements(), 0, 0); addToClipboard(clipboardItems); };
    const paste = (event: ClipboardEvent) => {
      if (!clipboardAllowed(event.target) || boardLocked()) return;
      const items = [...(event.clipboardData?.items ?? [])]; const image = items.find(item => item.type.startsWith("image/"))?.getAsFile();
      if (image) { event.preventDefault(); void pasteImageBlob(image); return; }
      const raw = event.clipboardData?.getData("text/plain");
      if (raw) { event.preventDefault(); pasteTextContent(raw); }
    };
    const cut = (event: ClipboardEvent) => { if (!clipboardAllowed(event.target) || boardLocked()) return; copy(event); if (event.defaultPrevented) deleteSelected(); };
    document.addEventListener("copy", copy); document.addEventListener("paste", paste); document.addEventListener("cut", cut);
    onCleanup(() => { document.removeEventListener("copy", copy); document.removeEventListener("paste", paste); document.removeEventListener("cut", cut); });
    const keyUp = (event: KeyboardEvent) => { if (event.code === "Space") setSpaceDown(false); };
    let lastMouseShortcut: { binding: string; at: number } | undefined;
    const runMouseShortcut = (event: MouseEvent, allowAction: boolean) => {
      if (!isWindowsPlatform() || shortcutDialogOpen() || recoveryPrompt() || syncConflict() || helpOpen() || pageDialog() || renameFileOpen() || objectSearchOpen() || outlineOpen() || webEmbedDialog() || exportOptionsOpen() || showClearConfirm() || noteEditor()) return;
      if (event instanceof PointerEvent && event.pointerType !== "mouse") return;
      const binding = shortcutFromMouseEvent(event);
      if (!binding) return;
      const matched = WINDOWS_SHORTCUTS.find(item => shortcuts()[item.id].some(binding => matchesWindowsMouseShortcut(event, binding)));
      if (!matched) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!allowAction) return;
      if (event.type === "auxclick" && lastMouseShortcut?.binding === binding && Date.now() - lastMouseShortcut.at < 750) return;
      lastMouseShortcut = { binding, at: Date.now() };
      runWindowsShortcut(matched.id);
    };
    const mouseShortcutPointerDown = (event: PointerEvent) => runMouseShortcut(event, true);
    const mouseShortcutAuxClick = (event: MouseEvent) => runMouseShortcut(event, true);
    const mouseShortcutContextMenu = (event: MouseEvent) => runMouseShortcut(event, false);
    const blur = () => {
      setSpaceDown(false);
      activePenPointerId = undefined; ignoredTouchPointers.clear(); touchPointers.clear(); touchGesture = undefined;
      cancelCanvasInteraction();
    };
    const updateDisplayMetrics = () => setDisplayMetrics(readDisplayMetrics());
    const outsideClick = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      document.querySelectorAll<HTMLDetailsElement>(OPEN_POPOVER_DETAILS_SELECTOR).forEach(detail => { if (!detail.contains(event.target as Node)) detail.open = false; });
      if (!target?.closest(".tool-family")) closeToolOptions();
      if (!target?.closest(".more-tools-family")) setMoreToolsOpen(false);
      if (!target?.closest(".quick-style-panel")) setQuickStylePopover(undefined);
      if (!target?.closest(".canvas-context-menu")) setContextMenu(undefined);
      if (textDraft() && target && !target.closest(".canvas-text-editor, .style-pane, .drawing-canvas")) commitTextDraft();
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
      if (viewMenu?.open && !viewMenu.contains(event.target as Node)) viewMenu.open = false;
    };
    const closeMenuOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { setQuickStylePopover(undefined); setToolbarOrganizerOpen(false); setMoreToolsOpen(false); document.querySelectorAll<HTMLDetailsElement>(OPEN_POPOVER_DETAILS_SELECTOR).forEach(detail => detail.open = false); } };
    let closeInProgress = false;
    let unlistenClose: (() => void) | undefined;
    if (isTauri()) {
      try {
        const nativeWindow = getCurrentWindow();
        void nativeWindow.onCloseRequested(async (event) => {
          if (!dirty() && !textDraft() && !saving()) return;
          event.preventDefault();
          if (closeInProgress) return;
          closeInProgress = true;
          try {
            if (textDraft()) commitTextDraft();
            persistRecovery();
            while (docController.isSaveInFlight()) await new Promise<void>((resolve) => window.setTimeout(resolve, 30));
            const path = activePath();
            if (path && dirty() && !syncConflict()) await saveToPath(path);
            if (textDraft()) commitTextDraft();
            if (dirty() || syncConflict()) persistRecovery();
            // The original close request was prevented while the async save ran.
            // Remove this listener before requesting close again so it cannot
            // intercept its own retry. Recovery data has already been persisted
            // if the save failed or a cloud-sync conflict blocked it.
            unlistenClose?.();
            unlistenClose = undefined;
            await nativeWindow.destroy();
          } catch (cause) {
            setError(`Could not close SketchDraw: ${String(cause)}`);
            closeInProgress = false;
          }
        }).then((unlisten) => { unlistenClose = unlisten; }).catch((cause) => setError(`Could not prepare safe closing: ${String(cause)}`));
      } catch (cause) { setError(`Could not prepare safe closing: ${String(cause)}`); }
    }
    window.addEventListener("keydown", keyDown); window.addEventListener("keyup", keyUp); window.addEventListener("pointerdown", mouseShortcutPointerDown, true); window.addEventListener("auxclick", mouseShortcutAuxClick, true); window.addEventListener("contextmenu", mouseShortcutContextMenu, true); window.addEventListener("blur", blur); window.addEventListener("resize", alignViewSettingsPopover); window.addEventListener("resize", updateDisplayMetrics); window.addEventListener("orientationchange", updateDisplayMetrics);
    document.addEventListener("pointerdown", outsideClick); document.addEventListener("keydown", closeMenuOnEscape);
    let autosaveTimer: number | undefined;
    const scheduleAutosave = () => {
      autosaveTimer = window.setTimeout(() => {
        if (textDraft() && !recoveryPrompt() && !syncConflict()) persistRecovery();
        if (activePath() && dirty() && !documentBusy() && !recoveryPrompt() && !textDraft() && !drawing && !panOrigin && !resizeOrigin && !moveOrigin && !labelMoveOrigin) {
          persistRecovery();
          if (!syncConflict() && !docController.isSaveInFlight()) void saveToPath(activePath()!);
        }
        scheduleAutosave();
      }, autosaveSeconds() * 1000);
    };
    restartAutosave = () => { if (autosaveTimer !== undefined) window.clearTimeout(autosaveTimer); scheduleAutosave(); };
    scheduleAutosave();
    syncPollTimer = window.setInterval(() => void pollSharedSketch(), 30_000);
    onCleanup(() => { restartAutosave = undefined; unlistenClose?.(); window.clearInterval(laserTimer); if (autosaveTimer !== undefined) window.clearTimeout(autosaveTimer); if (syncPollTimer !== undefined) window.clearInterval(syncPollTimer); if (syncObservationTimer !== undefined) window.clearTimeout(syncObservationTimer); window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); window.removeEventListener("pointerdown", mouseShortcutPointerDown, true); window.removeEventListener("auxclick", mouseShortcutAuxClick, true); window.removeEventListener("contextmenu", mouseShortcutContextMenu, true); window.removeEventListener("blur", blur); window.removeEventListener("resize", alignViewSettingsPopover); window.removeEventListener("resize", updateDisplayMetrics); window.removeEventListener("orientationchange", updateDisplayMetrics); document.removeEventListener("pointerdown", outsideClick); document.removeEventListener("keydown", closeMenuOnEscape); });
  });

  function setThemePreference(value: Theme) {
    setThemeMode(value);
    writeThemePreference(value);
    applyTheme(value, systemColorScheme());
  }

  function setAccentPreference(value: string) {
    if (!/^#[\da-f]{6}$/i.test(value)) return;
    setAccentColor(value);
    try { localStorage.setItem("sketchdraw-accent", value); } catch { /* Accent still applies for this session. */ }
  }

  function setAutosavePreference(seconds: 5 | 10) {
    setAutosaveSeconds(seconds);
    try { localStorage.setItem("sketchdraw-autosave-seconds", String(seconds)); } catch { /* This session still uses the selected interval. */ }
    restartAutosave?.();
  }
  function setInterfaceScalePreference(scale: number) {
    if (![0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4].includes(scale)) return;
    setInterfaceScale(scale);
    try { localStorage.setItem("sketchdraw-interface-scale", String(scale)); } catch { /* The scale still applies for this session. */ }
  }
  function saveToolbarLayout(toolbar: ToolbarItem[], more: ToolbarItem[]) {
    const available = toolbarItemsForCurrentPlatform();
    const nextToolbar = [...new Set(toolbar.filter(value => available.includes(value)))];
    const nextMore = [...new Set(more.filter(value => available.includes(value) && !nextToolbar.includes(value)))];
    for (const value of available) if (!nextToolbar.includes(value) && !nextMore.includes(value)) nextToolbar.push(value);
    setToolbarOrder(nextToolbar);
    setMoreToolsOrder(nextMore);
    try {
      localStorage.setItem("sketchdraw-toolbar-layout", JSON.stringify({ toolbar: nextToolbar, more: nextMore }));
      localStorage.removeItem("sketchdraw-toolbar-order");
    } catch { /* The selected layout remains active for this session. */ }
  }
  function setHistoryActionsVisiblePreference(visible: boolean) {
    setHistoryActionsVisible(visible);
    try { localStorage.setItem("sketchdraw-history-actions-visible", String(visible)); } catch { /* The setting still applies for this session. */ }
  }
  function resetToolbarOrder() {
    const defaults = defaultToolbarLayout();
    setToolbarOrder(defaults.toolbar);
    setMoreToolsOrder(defaults.more);
    setHistoryActionsVisible(true);
    try { localStorage.removeItem("sketchdraw-toolbar-layout"); localStorage.removeItem("sketchdraw-toolbar-order"); localStorage.removeItem("sketchdraw-history-actions-visible"); } catch { /* The default toolbar remains active for this session. */ }
  }
  function restoreAppSettings() {
    setThemePreference("system");
    setAccentPreference(UI_ACCENTS[0].value);
    setToolbarColorPreference("auto");
    setInterfaceScalePreference(1);
    setAutosavePreference(10);
    setThicknessPickerPreference("presets");
    resetToolbarOrder();
  }
  function setToolbarColorPreference(value: string) {
    if (value !== "auto" && !/^#[\da-f]{6}$/i.test(value)) return;
    setToolbarColorChoice(value);
    try { localStorage.setItem("sketchdraw-toolbar-color", value); } catch { /* Color still applies this session. */ }
  }
  function setWhiteboardStylePreference(style: WhiteboardStyle) {
    setWhiteboardStyle(style);
    try { localStorage.setItem("sketchdraw-whiteboard-style", style); } catch { /* The style remains active for this session. */ }
  }
  const toolbarInk = () => {
    if (toolbarColorChoice() === "auto") return "var(--theme-text-primary)";
    const value = toolbarColor().slice(1);
    const channels = [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16) / 255).map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2] > .42 ? "var(--theme-ink-on-light)" : "var(--theme-ink-on-dark)";
  };

  function recoverySnapshot(): SketchFile {
    const snapshot = documentSnapshot(); const draft = textDraft(); if (!draft) return snapshot;
    const pageIndex = snapshot.pages.findIndex(page => page.id === snapshot.activePageId); if (pageIndex < 0) return snapshot;
    const page = { ...snapshot.pages[pageIndex], elements: [...snapshot.pages[pageIndex].elements] };
    const editPath = groupEditPath();
    let editScope = elementsAtGroupPath(page.elements, editPath) ?? page.elements;
    snapshot.pages = snapshot.pages.map((current, index) => index === pageIndex ? page : current);
    const style = { color: draft.color, opacity: draft.opacity, fontSize: draft.fontSize, fontFamily: draft.fontFamily, bold: draft.bold, italic: draft.italic, underline: draft.underline, textAlign: draft.textAlign, listType: draft.listType };
    if (draft.editingChildId && draft.editingIndex !== undefined) {
      const item = editScope[draft.editingIndex];
      if (item?.type === "group") {
        const updated = updateNestedGroupChild(item, draft.editingChildId, child => {
          if (draft.shapeLabel && (isLabelShape(child) || isConnector(child))) return { ...child, label: draft.value.trim() ? { ...child.label, ...style, text: draft.value, verticalAlign: draft.verticalAlign ?? "middle" } : undefined } as Element;
          return child.type === "text" ? { ...child, ...style, text: draft.value } : child;
        });
        if (updated) editScope = replaceElementAtIndex(editScope, draft.editingIndex, updated);
      }
    }
    else if (draft.shapeLabel && draft.editingIndex !== undefined) { const item = editScope[draft.editingIndex]; if (item && (isLabelShape(item) || isConnector(item))) { const labelIndex = draft.shapeLabelIndex ?? 0; const currentLabel = labelIndex === 0 ? item.label : isConnector(item) ? item.connectorLabels?.[labelIndex - 1] : undefined; editScope = replaceElementAtIndex(editScope, draft.editingIndex, setShapeLabelAt(item, labelIndex, { ...currentLabel, ...style, text: draft.value, verticalAlign: draft.verticalAlign ?? "middle" })); } }
    else { const item: TextElement = { ...style, type: "text", x: draft.x, y: draft.y, text: draft.value, id: draft.editingIndex !== undefined ? editScope[draft.editingIndex]?.id : crypto.randomUUID() }; if (draft.editingIndex !== undefined) editScope = replaceElementAtIndex(editScope, draft.editingIndex, item); else if (draft.value.trim()) editScope = [...editScope, item]; }
    page.elements = replaceElementsAtGroupPath(page.elements, editPath, editScope);
    return snapshot;
  }
  function persistRecovery() {
    if (readOnlyView() || !activePath() || (!dirty() && !textDraft())) return;
    docController.persistRecovery({ savedAt: Date.now(), baselineRaw: docController.baselineRaw(), snapshot: recoverySnapshot() });
  }

  function applySnapshot(snapshot: SketchFile, path: string, rawText: string) {
    setGroupEditPath([]);
    canvasHistory.clearAll(); setTextDraft(undefined); setNoteEditor(undefined); setContextMenu(undefined); setLayerPanelOpen(false); setQuickStylePopover(undefined);  closeToolOptions(); setPreview(undefined); setMarquee(undefined); drawing = false; moveOrigin = undefined; resizeOrigin = undefined;
    const syncMeta = documentSnapshotCoordinator.initializeMetadata(snapshot, snapshot.windowsSync ?? createWindowsSyncMetadata());
    const preparedSnapshot = { ...snapshot, windowsSync: syncMeta };
    const currentPage = documentSession.activate(preparedSnapshot, path);
    setElements(currentPage.elements); setCanvasState({ ...currentPage.canvasState });
    setBoardColor(currentPage.canvasState.backgroundColor); setBoardColorFollowsTheme(currentPage.canvasState.boardColorFollowsTheme ?? false);
    documentSnapshotCoordinator.seed(preparedSnapshot);
    rememberFile(path); setDirty(!snapshot.windowsSync); setSelectedIndices([]); setHoveredIndex(undefined); setBoardLocked(false); docController.setBaselineRaw(rawText);
    setError("");
  }

  function restoreOpenedViewAt100(path: string, pageId: string) {
    requestAnimationFrame(() => {
      if (activePath() !== path || activePageId() !== pageId || !canvas) return;
      const viewport = canvas.getBoundingClientRect();
      const saved = canvasState();
      const focusX = (viewport.width / 2 - saved.panX) / saved.zoom;
      const focusY = (viewport.height / 2 - saved.panY) / saved.zoom;
      const restored = { ...saved, zoom: 1, panX: viewport.width / 2 - focusX, panY: viewport.height / 2 - focusY };
      setCanvasState(restored);
      setPages((items) => items.map((page) => page.id === pageId ? { ...page, canvasState: restored } : page));
    });
  }

  function restoreRecovery() {
    docController.restoreRecovery();
  }
  function discardRecovery() {
    docController.discardRecovery();
  }
  async function reloadConflictingFile() {
    await docController.reloadConflict();
  }
  async function saveToPath(path: string, duringDocumentTransition = false) {
    if (documentBusy() && !duringDocumentTransition) return;
    await docController.save(path);
  }
  async function saveCurrentWorkspace() {
    if (activePath()) return saveToPath(activePath()!);
    return saveAs();
  }

  async function saveAs() {
    if (!activePath()) { await createFile(); return; }
    if (nativeBusy() || documentBusy()) return;
    setNativeBusy(true);
    try {
      const selected = await createSketchDocument("Untitled.sketch");
      if (selected) {
        const path = withSketchExtension(selected);
        if (/^content:\/\//i.test(path)) await sketchFileStore.authorize(path);
        await saveToPath(path);
      }
    } catch (cause) { setError(`Could not choose save location: ${String(cause)}`); } finally { setNativeBusy(false); }
  }

  function rememberFile(path: string) {
    path = normalizeFileUri(path);
    const identity = filePathIdentity(path); ignoredRecentFileIdentities.delete(identity); const updated = [path, ...recentFiles().filter(recent => filePathIdentity(recent) !== identity)].slice(0, 8);
    setRecentFiles(updated);
    try { localStorage.setItem("sketchdraw-v8-recent-files", JSON.stringify(updated)); } catch { /* Native storage remains the durable copy. */ }
    if (isTauri()) void invoke("save_recent_sketches", { paths: updated }).catch(() => undefined);
  }

  function forgetRecentFile(path: string) {
    const identity = filePathIdentity(path);
    ignoredRecentFileIdentities.add(identity);
    const current = recentFiles();
    const updated = current.filter(recent => filePathIdentity(recent) !== identity);
    if (updated.length !== current.length) {
      setRecentFiles(updated);
      try { localStorage.setItem("sketchdraw-v8-recent-files", JSON.stringify(updated)); } catch { /* Keep the current session list clean if browser storage is unavailable. */ }
    }
    if (isTauri()) void invoke("save_recent_sketches", { paths: updated }).catch(() => undefined);
  }

  function replaceRecentFilePath(previousPath: string, nextPath: string) {
    const normalizedPrevious = normalizeFileUri(previousPath);
    const normalizedNext = normalizeFileUri(nextPath);
    const previousIdentity = filePathIdentity(normalizedPrevious); const nextIdentity = filePathIdentity(normalizedNext);
    const updated = [normalizedNext, ...recentFiles().filter(path => filePathIdentity(path) !== previousIdentity && filePathIdentity(path) !== nextIdentity)].slice(0, 8);
    setRecentFiles(updated);
    try { localStorage.setItem("sketchdraw-v8-recent-files", JSON.stringify(updated)); } catch { /* Native storage remains the durable copy. */ }
    if (isTauri()) void invoke("save_recent_sketches", { paths: updated }).catch(() => undefined);
  }

  function openRenameFileDialog() {
    const path = activePath();
    if (!path || readOnlyView() || documentBusy() || nativeBusy()) return;
    setRenameFileName(displayNameForPath(path).replace(/\.sketch$/i, ""));
    setRenameFileError("");
    setRenameFileOpen(true);
  }

  async function confirmRenameFile() {
    const path = activePath();
    const name = renameFileName().trim();
    if (!path || !name || readOnlyView() || documentBusy() || nativeBusy()) return;
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name) || name.endsWith(".") || name.endsWith(" ")) {
      setRenameFileError("Use a file name without path separators, reserved characters, or a trailing dot or space.");
      return;
    }
    setRenameFileError("");
    setDocumentBusy(true);
    setNativeBusy(true);
    try {
      while (docController.isSaveInFlight()) await new Promise<void>(resolve => window.setTimeout(resolve, 30));
      if (activePath() !== path) return;
      commitTextDraft();
      if (syncConflict()) return;
      if (dirty()) {
        await saveToPath(path, true);
        if (dirty() || syncConflict()) {
          setRenameFileError(syncConflict() ? "This file changed in the shared folder. Resolve that update before renaming it." : error() || "The latest sketch changes could not be saved, so the file was not renamed.");
          return;
        }
      }
      const fileName = name.toLowerCase().endsWith(".sketch") ? name : `${name}.sketch`;
      const renamedPath = /^content:\/\//i.test(path)
        ? await invoke<string>("rename_sketch_document", { uri: path, fileName })
        : await invoke<string>("rename_sketch_file", { path: normalizeFileUri(path), fileName });
      setActivePath(renamedPath);
      setOpenSketchPaths(paths => paths.map(item => normalizeFileUri(item) === normalizeFileUri(path) ? renamedPath : item));
      replaceRecentFilePath(path, renamedPath);
      sketchRecoveryStore.remove(path);
      setRenameFileOpen(false);
      setError("");
    } catch (cause) {
      setRenameFileError(String(cause));
    } finally {
      setNativeBusy(false);
      setDocumentBusy(false);
    }
  }

  function nextUntitledFileName() {
    let sequence = 1;
    try { sequence = Math.max(1, Number(localStorage.getItem("sketchdraw-untitled-sequence")) || 1); } catch { /* The system picker still supplies a unique copy name if browser storage is unavailable. */ }
    try { localStorage.setItem("sketchdraw-untitled-sequence", String(sequence + 1)); } catch { /* Best effort. */ }
    return sequence === 1 ? "Untitled.sketch" : `Untitled ${sequence}.sketch`;
  }

  async function saveBeforeReplacingDocument(): Promise<boolean> {
    while (docController.isSaveInFlight()) await new Promise<void>((resolve) => window.setTimeout(resolve, 30));
    if (readOnlyView()) return true;
    commitTextDraft();
    const path = activePath();
    if (!path) return true;
    if (syncConflict()) return false;
    if (dirty()) {
      if (activePath() !== path || syncConflict()) return false;
      if (dirty()) await saveToPath(path, true);
      if (dirty() || syncConflict()) { setError("The current sketch could not be saved, so it was kept open."); return false; }
    }
    return true;
  }

  function resetDocumentSession() {
    
    setGroupEditPath([]); canvasHistory.clearAll();
    setElements([]); setCanvasState(emptyCanvas());
    documentSession.reset();
    setBoardColor("#ffffff"); setBoardColorFollowsTheme(true); setSelectedIndices([]); setHoveredIndex(undefined); setBoardLocked(false);
    setTextDraft(undefined); setPreview(undefined); setMarquee(undefined); setContextMenu(undefined); setLayerPanelOpen(false); documentSnapshotCoordinator.reset(); setOpenSketchPaths([]);
    setRecoveryPrompt(undefined); setSyncConflict(undefined);
    setTool("pen"); setToolBarOpen(true);
  }

  const docController = createDocumentController({
    activePath, setActivePath,
    dirty: () => dirty(), setDirty,
    readOnly: readOnlyView, setReadOnly: setReadOnlyView,
    documentBusy, setDocumentBusy, setSaving, setSavedAt, setError,
    recoveryPrompt, setRecoveryPrompt, syncConflict, setSyncConflict,
    snapshot: documentSnapshot, snapshotRaw, applySnapshot,
    setStatus: setDocumentControllerStatus,
    documentRevision,
    resetDocument: resetDocumentSession,
    beforeReplace: saveBeforeReplacingDocument,
    commitTextDraft,
    rememberFile,
    onOpened(path, viewOnly) {
      if (isWindowsPlatform() && !viewOnly) setOpenSketchPaths(paths => paths.includes(path) ? paths : [...paths, path]);
      if (viewOnly) { setTool("laser"); setSelectedIndices([]); setToolBarOpen(true); }
      else if (tool() === "laser") setTool("pen");
    },
    restoreOpenedView: restoreOpenedViewAt100,
    canCheckForUpdates: () => !document.hidden && !documentBusy() && !recoveryPrompt() && !docController.isSaveInFlight() && !drawing && !panOrigin && !moveOrigin && !resizeOrigin && !labelMoveOrigin && !textDraft(),
    shouldKeepDocumentDirtyAfterUpdate: remote => isWindowsPlatform() && !remote.windowsSync,
    normalizePath: normalizeFileUri,
    isSketchPath,
  });

  async function closeFile() {
    if (!activePath() || documentBusy()) return;
    
    if (isWindowsPlatform() && openSketchPaths().length > 1) { await closeSketchTab(activePath()!); return; }
    await docController.close();
  }

  async function closeSketchTab(path: string) {
    if (!isWindowsPlatform()) return;
    const currentPath = activePath();
    if (path !== currentPath) { setOpenSketchPaths(paths => paths.filter(item => item !== path)); return; }
    const remaining = openSketchPaths().filter(item => item !== path);
    if (!remaining.length) { await closeFile(); return; }
    if (!await saveBeforeReplacingDocument()) return;
    await loadFile(remaining[0]);
    if (activePath() === remaining[0] || normalizeFileUri(activePath() ?? "") === normalizeFileUri(remaining[0])) setOpenSketchPaths(paths => paths.filter(item => item !== path));
  }

  async function loadFile(path: string, viewOnly = false) {
    
    
    let openReadOnly = viewOnly;
    setError("");
    const opened = await docController.open(path, openReadOnly);
    if (opened) {
      try { const cards = readSpatialLayout(); const name = path.split(/[\\/]/).pop() ?? path; const card = addFileCard(name, path, cards); if (!cards.find(c => c.path === path)) writeSpatialLayout([...cards, card]); else writeSpatialLayout(cards); } catch { /* spatial browser is optional */ }
    }
    if (!opened && isMissingFileError(error())) forgetRecentFile(path);
  }

  async function pollSharedSketch() {
    await docController.checkForUpdates();
  }

  createEffect(() => {
    const path = activePath();
    if (!isWindowsPlatform() || !path || !sketchFileStore.adapter(path).capabilities.supportsBackgroundUpdateCheck) return;
    let disposed = false;
    let unwatch: (() => void) | undefined;
    let changeTimer: number | undefined;
    void watch(path, () => {
      if (disposed) return;
      if (changeTimer !== undefined) window.clearTimeout(changeTimer);
      changeTimer = window.setTimeout(() => {
        changeTimer = undefined;
        if (!disposed && !document.hidden) void pollSharedSketch();
      }, 500);
    }, { delayMs: 350 }).then(stop => {
      if (disposed) stop();
      else unwatch = stop;
    }).catch(() => {
      // Cloud folders and removable volumes may not expose reliable watch events.
      // The 30-second check above remains active as a fallback.
    });
    onCleanup(() => {
      disposed = true;
      if (changeTimer !== undefined) window.clearTimeout(changeTimer);
      unwatch?.();
    });
  });

  function setWindowsShortcut(id: WindowsShortcutId, slot: WindowsShortcutSlot, value: string) {
    const normalized = value ? normalizeShortcut(value) : "";
    if (normalized && WINDOWS_SHORTCUTS.some(item => shortcuts()[item.id].some((binding, index) => (item.id !== id || index !== slot) && normalizeShortcut(binding) === normalized))) return false;
    const next = { ...shortcuts(), [id]: [...shortcuts()[id]] as [string, string] };
    next[id][slot] = normalized;
    setShortcuts(next);
    try { localStorage.setItem("sketchdraw-windows-shortcuts", JSON.stringify(next)); } catch { /* The current session still uses the new shortcut. */ }
    return true;
  }

  function resetWindowsShortcuts() {
    setShortcuts({ ...DEFAULT_WINDOWS_SHORTCUTS });
    try { localStorage.removeItem("sketchdraw-windows-shortcuts"); } catch { /* Defaults still apply for this session. */ }
  }

  function runWindowsShortcut(id: WindowsShortcutId) {
    if (readOnlyView() && !["commandPalette", "openSketch", "fitDrawing", "fitSelection", "resetZoom", "presentation", "measureTool", "cycleSelectionPrevious", "cycleSelectionNext"].includes(id)) return;
    switch (id) {
      case "commandPalette": setCommandPaletteOpen(true); break;
      case "newSketch": void createFile(); break;
      case "openSketch": void openFile(); break;
      case "saveSketch": void saveCurrentWorkspace(); break;
      case "saveAs": void saveAs(); break;
      case "undo": undo(); break;
      case "redo": redo(); break;
      case "group": groupSelection(); break;
      case "ungroup": ungroupSelection(); break;
      case "duplicate": insertCopies(selectedElements()); break;
      case "selectAll": setSelectedIndices(elements().flatMap((item, index) => !isElementHidden(item) && !isElementLocked(item) ? [index] : [])); break;
      case "fitDrawing": fitDocumentToViewport(elements()); break;
      case "fitSelection": fitDocumentToViewport(selectedElements()); break;
      case "resetZoom": resetZoomAndCenter(); break;
      case "toggleGrid": setShowGrid(value => !value); break;
      case "snapGrid": setSnapToGrid(value => !value); break;
      case "snapObjects": setSnapToObjects(value => !value); break;
      case "measureTool": toggleMeasureMode(); break;
      case "cycleSelectionPrevious": cycleSelection(-1); break;
      case "cycleSelectionNext": cycleSelection(1); break;
      case "lockCanvas": setBoardLocked(value => !value); break;
      case "selectTool": activateTool("select"); break;
      case "penTool": activateTool("pen"); break;
      case "laserTool": activateTool("laser"); break;
      case "rectangleTool": activateTool("rectangle"); break;
      case "circleTool": activateTool("circle"); break;
      case "diamondTool": activateTool("diamond"); break;
      case "triangleTool": activateTool("triangle"); break;
      case "lineTool": activateTool("line"); break;
      case "arrowTool": activateTool("arrow"); break;
      case "flowchartTool": activateTool("flowchart"); break;
      case "textTool": activateTool("text"); break;
      case "bucketTool": activateTool("bucket"); break;
      case "eraserTool": activateTool("eraser"); break;
      case "cropTool": activateTool("crop"); break;
      case "copyStyle": copyObjectStyle(); break;
      case "pasteStyle": pasteObjectStyle(); break;
      case "presentation": void togglePresentationMode(); break;
    }
  }

  async function togglePresentationMode(enabled = !presentationMode()) {
    if (enabled === presentationMode()) return;
    if (enabled) {
      if (windowsFullscreenMode()) await toggleWindowsFullscreen(false);
      commitTextDraft();
      document.querySelectorAll<HTMLDetailsElement>(OPEN_POPOVER_DETAILS_SELECTOR).forEach(detail => detail.open = false);
      setCommandPaletteOpen(false); setPresentationTarget(currentFrameElements().length ? "frames" : "pages"); setPresentationFrameIndex(-1); setPresentationMode(true);
      try {
        if (isTauri()) {
          const appWindow = getCurrentWindow(); presentationOwnsFullscreen = !(await appWindow.isFullscreen());
          if (presentationOwnsFullscreen) await appWindow.setFullscreen(true);
        } else if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          presentationOwnsFullscreen = true; await document.documentElement.requestFullscreen();
        }
      } catch { /* Presentation controls remain available if fullscreen is unavailable. */ }
      if (currentFrameElements().length) requestAnimationFrame(() => focusPresentationFrame(0));
    } else {
      if (presentationTransitionOutTimer !== undefined) window.clearTimeout(presentationTransitionOutTimer);
      if (presentationTransitionClearTimer !== undefined) window.clearTimeout(presentationTransitionClearTimer);
      presentationTransitionOutTimer = undefined; presentationTransitionClearTimer = undefined; setPresentationTransition(undefined);
      setPresentationMode(false); setPresentationFrameIndex(-1);
      if (!presentationOwnsFullscreen) return;
      presentationOwnsFullscreen = false;
      try { if (isTauri()) await getCurrentWindow().setFullscreen(false); else if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* The presentation layout still exits if fullscreen is unavailable. */ }
    }
  }

  function focusPresentationFrame(index: number) {
    const frame = currentFrameElements()[index]; if (!frame || !canvas) { setPresentationFrameIndex(-1); return; }
    const rect = canvas.getBoundingClientRect(); const bounds = elementBounds(frame); const inset = 56;
    const zoom = Math.max(.02, Math.min(4, (rect.width - inset * 2) / Math.max(1, bounds.w), (rect.height - inset * 2) / Math.max(1, bounds.h)));
    setCanvasState(current => ({ ...current, zoom, panX: (rect.width - bounds.w * zoom) / 2 - bounds.x * zoom, panY: (rect.height - bounds.h * zoom) / 2 - bounds.y * zoom }));
    setPresentationFrameIndex(index);
  }

  function setPresentationModeTarget(target: "pages" | "frames") {
    setPresentationTarget(target);
    if (target === "frames" && currentFrameElements().length) focusPresentationFrame(0);
    else setPresentationFrameIndex(-1);
  }

  function changePresentationPage(direction: -1 | 1) {
    const index = pages().findIndex(page => page.id === activePageId());
    const target = pages()[index + direction];
    if (presentationMode() && presentationTarget() === "frames") {
      const frames = currentFrameElements(); const current = presentationFrameIndex(); const nextIndex = current + direction;
      if (current >= 0 && nextIndex >= 0 && nextIndex < frames.length) { focusPresentationFrame(nextIndex); return; }
      if (current < 0 && direction > 0 && frames.length) { focusPresentationFrame(0); return; }
      if (target) {
        switchPage(target.id); setPresentationFrameIndex(-1);
        requestAnimationFrame(() => { const nextFrames = currentFrameElements(); if (nextFrames.length) focusPresentationFrame(direction > 0 ? 0 : nextFrames.length - 1); });
        return;
      }
    }
    if (target) switchPage(target.id);
  }

  async function openFile() {
    if (nativeBusy() || documentBusy()) return;
    setNativeBusy(true);
    try {
      const selected = await chooseSketchDocument();
      if (!selected) return;
      await loadFile(selected);
    } catch (cause) { setError(`Could not choose file: ${String(cause)}`); } finally { setNativeBusy(false); }
  }

  async function openFileAsView() {
    if (nativeBusy() || documentBusy()) return;
    setNativeBusy(true);
    try {
      const selected = await chooseSketchDocument();
      if (!selected) return;
      await loadFile(selected, true);
    } catch (cause) { setError(`Could not choose file: ${String(cause)}`); } finally { setNativeBusy(false); }
  }

  function notifyAvailableUpdate(version: string) {
    let dismissed: string | null = null;
    try { dismissed = localStorage.getItem("sketchdraw-dismissed-update"); } catch { /* A fresh notice is still useful this session. */ }
    if (dismissed !== version) setUpdateNoticeVersion(version);
  }

  function dismissUpdateNotice() {
    const version = updateNoticeVersion();
    if (version) try { localStorage.setItem("sketchdraw-dismissed-update", version); } catch { /* The notice stays dismissed for this session. */ }
    setUpdateNoticeVersion(undefined);
  }

  async function checkForUpdates(automatic = false) {
    if (updateCheck() === "checking" || updateCheck() === "installing") return;
    setUpdateCheck("checking"); setUpdateVersion(undefined); if (!automatic) setError("");
    if (pendingUpdate) { await pendingUpdate.close().catch(() => undefined); pendingUpdate = undefined; }
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      pendingUpdate = await check() ?? undefined;
      if (pendingUpdate) {
        setUpdateVersion(pendingUpdate.version);
        setUpdateCheck("available");
        notifyAvailableUpdate(pendingUpdate.version);
      } else setUpdateCheck("current");
    } catch (cause) {
      if (automatic) setUpdateCheck("idle");
      else { setUpdateCheck("error"); setError(`Update check failed: ${String(cause)}`); }
    }
  }

  async function installUpdate() {
    const update = pendingUpdate;
    if (!update || updateCheck() === "installing") return;
    setUpdateNoticeVersion(undefined); setUpdateCheck("installing"); setError("");
    try {
      await update.downloadAndInstall();
      pendingUpdate = undefined;
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (cause) {
      pendingUpdate = undefined;
      setUpdateCheck("error");
      setError(`Update installation failed: ${String(cause)}`);
    }
  }

  async function importImage() {
    if (!activePath() || readOnlyView()) return;
    if (nativeBusy() || documentBusy()) return;
    setNativeBusy(true);
    if (boardLocked()) { setNativeBusy(false); return; }
    try {
      const selected = await open({ title: "Import image", multiple: false, filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }] });
      if (!selected || Array.isArray(selected)) return;
      const bytes = await readFile(selected); let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
       const imagePath = normalizeFileUri(selected);
       const cleanPath = (() => { try { return decodeURIComponent(imagePath); } catch { return imagePath; } })().split(/[?#]/, 1)[0]; const extension = cleanPath.split(".").pop()?.toLowerCase();
       const mime = extension === "jpg" || extension === "jpeg" ? "image/jpeg" : extension === "webp" ? "image/webp" : extension === "gif" ? "image/gif" : bytes[0] === 0x89 && bytes[1] === 0x50 ? "image/png" : bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : String.fromCharCode(...bytes.subarray(0, 4)) === "GIF8" ? "image/gif" : String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP" ? "image/webp" : "image/png";
      const dataUrl = `data:${mime};base64,${btoa(binary)}`; const image = new Image(); image.src = dataUrl;
      await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("Could not load image.")); });
      const width = Math.min(700, image.naturalWidth); const height = image.naturalHeight * width / image.naturalWidth; const rect = canvas.getBoundingClientRect(); const view = canvasState();
      const item: ImageElement = { type: "image", x: (rect.width / 2 - view.panX) / view.zoom - width / 2, y: (rect.height / 2 - view.panY) / view.zoom - height / 2, w: width, h: height, dataUrl, sourceWidth: image.naturalWidth, sourceHeight: image.naturalHeight };
      pushUndo(cloneElements(elements())); setElements((items) => [...items, item]); imageCache.set(dataUrl, image); setSelectedIndices([elements().length - 1]); setDirty(true);
    } catch (cause) { setError(`Could not import image: ${String(cause)}`); } finally { setNativeBusy(false); }
  }

  async function importSvg() {
    if (!activePath() || readOnlyView() || nativeBusy() || documentBusy() || boardLocked()) return;
    setNativeBusy(true);
    try {
      const selected = await open({ title: "Import SVG artwork", multiple: false, filters: [{ name: "SVG image", extensions: ["svg"] }] });
      if (!selected || Array.isArray(selected)) return;
      const source = await readTextFile(selected);
      if (source.length > 10_000_000) throw new Error("This SVG is larger than the 10 MB import limit.");
      const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
      const root = parsed.documentElement;
      if (root.localName.toLowerCase() !== "svg" || parsed.querySelector("parsererror")) throw new Error("The selected file is not a valid SVG image.");
      parsed.querySelectorAll("script,foreignObject,iframe,object,embed,audio,video").forEach(node => node.remove());
      const unsafeUrl = /url\s*\(\s*(?!['"]?#)[^)]*\)/i;
      parsed.querySelectorAll("style").forEach(node => { if (/@import|url\s*\(\s*(?!['"]?#)/i.test(node.textContent ?? "")) node.remove(); });
      for (const node of [root, ...root.querySelectorAll("*")]) for (const attribute of [...node.attributes]) {
        const name = attribute.name.toLowerCase(); const value = attribute.value.trim();
        const safeDataImage = /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(value);
        if (name.startsWith("on") || ((name === "href" || name.endsWith(":href") || name === "src" || name === "srcset") && value && !value.startsWith("#") && !safeDataImage) || unsafeUrl.test(value) || /javascript:/i.test(value)) node.removeAttribute(attribute.name);
      }
      root.removeAttribute("onload"); root.removeAttribute("onerror");
      const viewBox = root.getAttribute("viewBox")?.trim().split(/[ ,]+/).map(Number);
      const width = Math.max(1, Math.min(6000, Number.parseFloat(root.getAttribute("width") ?? "") || (viewBox?.[2] ?? 800)));
      const height = Math.max(1, Math.min(6000, Number.parseFloat(root.getAttribute("height") ?? "") || (viewBox?.[3] ?? 600)));
      root.setAttribute("width", String(width)); root.setAttribute("height", String(height));
                  // Keep unsupported SVG features as embedded SVG artwork. The input has
      // already had scripts, event handlers, and external URLs removed above.
      const safeSvg = new XMLSerializer().serializeToString(root);
      const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
      addRasterImage(svgDataUrl, width, height);
    } catch (cause) { setError(`Could not import SVG: ${String(cause)}`); } finally { setNativeBusy(false); }
  }

  function addRasterImage(dataUrl: string, sourceWidth: number, sourceHeight: number) {
    const width = Math.min(700, sourceWidth); const height = sourceHeight * width / sourceWidth; const rect = canvas.getBoundingClientRect(); const view = canvasState();
    const item: ImageElement = { type: "image", x: (rect.width / 2 - view.panX) / view.zoom - width / 2, y: (rect.height / 2 - view.panY) / view.zoom - height / 2, w: width, h: height, dataUrl, sourceWidth, sourceHeight };
    pushUndo(cloneElements(elements())); setElements(items => [...items, item]); imageCache.set(dataUrl, new Image()); imageCache.get(dataUrl)!.src = dataUrl; setSelectedIndices([elements().length - 1]); setDirty(true);
  }

  function remapImportedElementIds(imported: Element[]): Element[] {
    const remapped = new Map<string, string>();
    const collect = (items: Element[]) => { for (const item of items) { if (item.id && !remapped.has(item.id)) remapped.set(item.id, crypto.randomUUID()); if (item.type === "group") { collect(item.elements);  } } };
    collect(imported);
    const binding = (value?: Binding): Binding | undefined => value ? { ...value, elementId: remapped.get(value.elementId) ?? value.elementId } : undefined;
    const convert = (item: Element): Element => {
      const id = item.id ? remapped.get(item.id) ?? crypto.randomUUID() : crypto.randomUUID();
      if (item.type === "group") return { ...item, id, elements: item.elements.map(convert) };
      if (item.type === "line" || item.type === "arrow") return { ...item, id, startBinding: binding(item.startBinding), endBinding: binding(item.endBinding), forkUpper: item.forkUpper ? { ...item.forkUpper, endBinding: binding(item.forkUpper.endBinding) } : undefined, forkLower: item.forkLower ? { ...item.forkLower, endBinding: binding(item.forkLower.endBinding) } : undefined };
      
      return { ...item, id };
    };
    return imported.map(convert);
  }

  function addMissingImportedIds(value: unknown): unknown {
    if (!isRecord(value)) return value;
    const id = typeof value.id === "string" && value.id ? value.id : crypto.randomUUID();
    return {
      ...value,
      id,
      ...(value.type === "group" && Array.isArray(value.elements) ? { elements: value.elements.map(addMissingImportedIds) } : {}),
    };
  }

  function placeImportedElements(source: Element[]) {
    if (!source.length) throw new Error("No editable objects were found in this file.");
    const normalized = source.map(item => normalizeElement(addMissingImportedIds(item)));
    if (normalized.some(item => !item)) throw new Error("One or more objects contain incomplete or unsupported data.");
    const unique = remapImportedElementIds(normalized as Element[]);
    const bounds = unionBounds(unique.map(elementBounds));
    if (!bounds) throw new Error("The imported diagram has no drawable objects.");
    const view = canvasState(); const rect = canvas.getBoundingClientRect();
    const center = { x: (rect.width / 2 - view.panX) / view.zoom, y: (rect.height / 2 - view.panY) / view.zoom };
    const moved = unique.map(item => moveElement(item, center.x - bounds.x - bounds.w / 2, center.y - bounds.y - bounds.h / 2));
    const resolved = resolveBindings([...elements(), ...moved]).slice(elements().length);
    const offset = elements().length;
    pushUndo(cloneElements(elements())); setElements(current => [...current, ...resolved]);
    setSelectedIndices(resolved.map((_, index) => offset + index)); setTool("select"); setDirty(true);
  }

  async function importDiagramFile(drawioOnly = false) {
    if (!activePath() || readOnlyView() || nativeBusy() || documentBusy() || boardLocked()) return;
    setNativeBusy(true);
    try {
      const filters = drawioOnly
        ? [{ name: "draw.io diagrams", extensions: ["drawio", "xml"] }]
        : [{ name: "Sketch and diagram files", extensions: ["drawio", "xml", "excalidraw", "d2", "mmd", "mermaid", "puml", "plantuml"] }];
      const selected = await open({ title: drawioOnly ? "Import draw.io diagram" : "Import editable diagram or diagram code", multiple: false, filters });
      if (!selected || Array.isArray(selected)) return;
      const path = normalizeFileUri(selected); const fileName = path.split(/[\\/]/).pop() ?? ""; const extension = fileName.split(".").pop()?.toLowerCase();
      const source = await readTextFile(selected);
      let imported: Element[]; let fidelityReport: { format: string; kept: number; simplified: number; skipped: number; details?: string[] } | undefined;
      if (extension === "drawio" || extension === "xml") { const result = await importDrawioWithReport(source); imported = result.elements; fidelityReport = { format: "draw.io", ...result.report }; }
      else if (extension === "excalidraw") imported = importExcalidraw(source);
      else {
        const format: LiveDiagramFormat | undefined = extension === "d2" ? "d2" : extension === "mmd" || extension === "mermaid" ? "mermaid" : extension === "puml" || extension === "plantuml" ? "plantuml" : undefined;
        if (!format) throw new Error("Choose a draw.io, Excalidraw, Mermaid, PlantUML, or D2 file.");
        const parserLoad = loadLiveDiagramParser(format); const parser = parserLoad ? await parserLoad : undefined;
        imported = generateLiveDiagram(format, source, { x: 0, y: 0 }, crypto.randomUUID(), parser).elements;
      }
      placeImportedElements(imported); setError("");
      if (fidelityReport) setImportSummary({ fileName, ...fidelityReport });
    } catch (cause) { setError(`Could not import editable diagram: ${String(cause)}`); }
    finally { setNativeBusy(false); }
  }

  async function exportEditableDiagram(format: "drawio" | "excalidraw") {
    if (!activePath() || readOnlyView() || nativeBusy() || documentBusy()) return;
    setNativeBusy(true);
    try {
      commitTextDraft();
      const source = format === "drawio" ? exportDrawio(canonicalElements()) : exportExcalidraw(canonicalElements());
      const label = format === "drawio" ? "draw.io" : "Excalidraw";
      const selected = await save({ title: `Export editable ${label} diagram`, defaultPath: `SketchDraw.${format}`, filters: [{ name: `${label} diagram`, extensions: [format] }] });
      if (!selected) return;
      const target = selected.toLowerCase().endsWith(`.${format}`) ? selected : `${selected}.${format}`;
      await writeTextFile(target, source); setError("");
    } catch (cause) { setError(`Could not export editable diagram: ${String(cause)}`); }
    finally { setNativeBusy(false); }
  }

  function openWebEmbedDialog() {
    if (!activePath() || readOnlyView() || boardLocked() || nativeBusy() || documentBusy()) return;
    setWebEmbedInput(""); setWebEmbedError(""); setWebEmbedDialog(true);
  }

  function insertWebEmbed() {
    if (!activePath() || readOnlyView() || boardLocked()) return;
    try {
      const card = makeWebPreviewCard(webEmbedInput()); const view = canvasState(); const rect = canvas.getBoundingClientRect();
      const { width, height } = card;
      const item: ImageElement = { type: "image", id: crypto.randomUUID(), x: (rect.width / 2 - view.panX) / view.zoom - width / 2, y: (rect.height / 2 - view.panY) / view.zoom - height / 2, w: width, h: height, dataUrl: card.dataUrl, sourceWidth: card.width, sourceHeight: card.height, previewUrl: card.url };
      const index = elements().length; pushUndo(cloneElements(elements())); setElements(current => [...current, item]); setSelectedIndices([index]); setDirty(true); setWebEmbedDialog(false); setWebEmbedInput(""); setWebEmbedError(""); setError("");
    } catch (cause) { setWebEmbedError(cause instanceof Error ? cause.message : String(cause)); }
  }

  function toggleLayer(key: ToolLayerKind, property: "hidden" | "locked") {
    if (boardLocked() || readOnlyView()) return;
    if (key.startsWith("layer:")) {
      const requested = new Set(selectedLayerKeys().filter(item => item.startsWith("layer:")).map(item => item.slice(6)));
      requested.add(key.slice(6));
      const explicit = currentLayers().filter(layer => requested.has(layer.id));
      const nextValue = explicit.some(layer => !layer[property]);
      const affected = descendantLayerIds(currentLayers(), requested);
      updateCurrentLayers(layers => layers.map(layer => affected.has(layer.id) ? { ...layer, [property]: nextValue } : layer));
      return;
    }
    const before = cloneElements(elements());
    setElements(items => toggleToolLayer(items, key, property));
    pushUndo(before); setDirty(true);
  }

  function moveLayerTo(key: ToolLayerKind, targetRow: number) {
    if (boardLocked() || readOnlyView()) return;
    if (key.startsWith("layer:")) {
      const currentRow = toolLayers().findIndex(layer => layer.key === key);
      const delta = targetRow < currentRow ? -1 : 1;
      updateCurrentLayers(layers => moveCanvasLayer(layers, key.slice(6), delta));
      return;
    }
    const current = elements();
    const selectedLayers = selectedLayerKeys().filter(item => !item.startsWith("layer:"));
    const moveKeys = selectedLayers.includes(key) ? selectedLayers : [key];
    const visibleImplicit = toolLayers().filter(layer => !layer.persistent);
    const implicitTargetRow = Math.max(0, Math.min(visibleImplicit.length - 1, targetRow - toolLayers().filter(layer => layer.persistent).length));
    const reordered = reorderToolLayers(current, moveKeys, implicitTargetRow);
    if (reordered === current) return;
    const selectedObjects = new Set(selectedIndices().map(index => current[index]).filter((item): item is Element => !!item));
    const nextIndices = reordered.flatMap((item, index) => selectedObjects.has(item) ? [index] : []);
    const before = cloneElements(current);
    setElements(reordered); setSelectedIndices(nextIndices); pushUndo(before); setDirty(true);
  }

  function createLayerFromSelection() {
    if (boardLocked() || readOnlyView() || !selectedIndices().length) return;
    const name = window.prompt("Name this layer. Use Parent / Child to nest it.");
    if (!name?.trim()) return;
    const layerPath = name.split("/").map(part => part.trim().replace(/\s+/g, " ")).filter(Boolean).slice(0, 8).join(" / ").slice(0, 400);
    if (!layerPath) return;
    const ensured = ensureCanvasLayerPath(currentLayers(), layerPath); if (!ensured.id) return;
    updateCurrentLayers(() => ensured.layers);
    const selected = new Set(selectedIndices()); const before = cloneElements(elements());
    setElements(items => items.map((item, index) => selected.has(index) ? { ...item, layerId: ensured.id, layerName: layerPath } as Element : item));
    pushUndo(before); setDirty(true);
  }

  function renameSelectedLayer() {
    const ids = selectedLayerKeys().filter(key => key.startsWith("layer:")).map(key => key.slice(6)); if (ids.length !== 1 || boardLocked() || readOnlyView()) return;
    const layer = currentLayers().find(item => item.id === ids[0]); if (!layer) return;
    const name = window.prompt("Rename layer", layer.name)?.trim().slice(0, 80); if (!name || name === layer.name) return;
    updateCurrentLayers(layers => layers.map(item => item.id === layer.id ? { ...item, name } : item));
  }

  function nestSelectedLayers(action: "nest" | "unnest") {
    const ids = selectedLayerKeys().filter(key => key.startsWith("layer:")).map(key => key.slice(6)); if (!ids.length || boardLocked() || readOnlyView()) return;
    updateCurrentLayers(layers => {
      let next = layers;
      const ordered = orderCanvasLayers(layers);
      const sequence = action === "nest" ? ids : [...ids].reverse();
      for (const id of sequence) next = changeCanvasLayerNesting(next, id, action);
      return next.length === ordered.length ? next : layers;
    });
  }

  function deleteSelectedLayers() {
    const ids = [...new Set(selectedLayerKeys().filter(key => key.startsWith("layer:")).map(key => key.slice(6)))]; if (!ids.length || boardLocked() || readOnlyView()) return;
    const result = deleteCanvasLayers(currentLayers(), ids);
    const layerPath = (id: string) => {
      const names: string[] = []; let current = result.layers.find(layer => layer.id === id); let guard = 0;
      while (current && guard++ < 32) { names.unshift(current.name); current = current.parentId ? result.layers.find(layer => layer.id === current!.parentId) : undefined; }
      return names.join(" / ");
    };
    const reassign = (items: Element[]): Element[] => items.map(item => {
      const newLayer = item.layerId && result.reassignment.has(item.layerId) ? result.reassignment.get(item.layerId) : item.layerId;
      const layerName = newLayer ? layerPath(newLayer) : item.layerId && result.reassignment.has(item.layerId) ? undefined : item.layerName;
      return item.type === "group" ? { ...item, layerId: newLayer, layerName, elements: reassign(item.elements) } : newLayer === item.layerId && layerName === item.layerName ? item : { ...item, layerId: newLayer, layerName } as Element;
    });
    updateCurrentLayers(() => result.layers); setElements(reassign(elements())); setDirty(true); setSelectedLayerKeys([]);
  }

  function moveSelectionToLayer(key: ToolLayerKind) {
    if (!key.startsWith("layer:") || !selectedIndices().length || boardLocked() || readOnlyView()) return;
    const layer = currentLayers().find(item => item.id === key.slice(6)); if (!layer) return;
    const row = toolLayers().find(item => item.key === key); const selected = new Set(selectedIndices()); const before = cloneElements(elements());
    setElements(items => items.map((item, index) => selected.has(index) ? { ...item, layerId: layer.id, layerName: row?.path ?? layer.name } as Element : item));
    pushUndo(before); setDirty(true);
  }

  async function createFile() {
    if (nativeBusy() || documentBusy()) return;
    setNativeBusy(true);
    try {
      const requestedName = nextUntitledFileName();
      const selected = await createSketchDocument(requestedName);
      if (!selected) return;
      if (!await saveBeforeReplacingDocument()) return;
      const path = withSketchExtension(selected);
      if (/^content:\/\//i.test(path)) await sketchFileStore.authorize(path);
      const initialElements: Element[] = [];
      const page: SketchPage = { id: "page-1", name: "Page 1", canvasState: emptyCanvas(), elements: initialElements };
        const windowsSync = createWindowsSyncMetadata();
      if (windowsSync) windowsSync.clocks[`p:${page.id}`] = windowsSync.updatedAt;
      const document: SketchFile = { format: "SketchDraw", version: SKETCH_FORMAT_VERSION, activePageId: page.id, pages: [page], ...(windowsSync ? { windowsSync } : {}) };
      const contents = snapshotRaw(document);
      await sketchFileStore.write(path, contents, null);
      setGroupEditPath([]); canvasHistory.clearAll(); documentSession.activate(document, path); setElements(initialElements); setCanvasState(emptyCanvas()); setBoardColor("#ffffff"); setBoardColorFollowsTheme(true); setSelectedIndices([]); setTool("pen"); rememberFile(path); if (isWindowsPlatform()) setOpenSketchPaths(paths => paths.includes(path) ? paths : [...paths, path]); documentSnapshotCoordinator.seed(document); setDirty(false); setBoardLocked(false); setError(""); docController.setBaselineRaw(contents);
      
    } catch (cause) { setError(`Could not create SketchDraw file: ${String(cause)}`); } finally { setNativeBusy(false); }
  }

  function openExportOptions(format: "png" | "svg" | "pdf") {
    if (readOnlyView()) return;
    setExportFormat(format);
    setExportOptionsOpen(true);
    requestAnimationFrame(renderExportPreview);
  }

  function fitExportPixelSize() {
    const scope = exportScope(); const items = exportItemsForScope(scope).filter(item => !item.hidden);
    const raw = exportSceneBounds(items, scope, canvasState(), canvas?.getBoundingClientRect());
    const bounds = paddedExportBounds(raw, scope);
    return { width: Math.max(1, Math.ceil(bounds.w)), height: Math.max(1, Math.ceil(bounds.h)) };
  }

  function exportPresetPixels(preset = exportPaper(), orientation = exportOrientation()) {
    const paperMm: Partial<Record<Exclude<ReturnType<typeof exportPaper>, "custom" | "fit">, readonly [number, number]>> = {
      a0: [841, 1189], a1: [594, 841], a2: [420, 594], a3: [297, 420], a4: [210, 297], a5: [148, 210],
      b4: [250, 353], b5: [176, 250], letter: [215.9, 279.4], legal: [215.9, 355.6], tabloid: [279.4, 431.8],
      slide: [338.67, 190.5], square: [254, 254],
    };
    if (preset === "custom") return { width: exportWidth(), height: exportHeight() };
    if (preset === "fit") return fitExportPixelSize();
    let [widthMm, heightMm] = paperMm[preset] ?? [210, 297];
    if (orientation === "landscape" && heightMm > widthMm || orientation === "portrait" && widthMm > heightMm) [widthMm, heightMm] = [heightMm, widthMm];
    return { width: Math.round(widthMm * 96 / 25.4), height: Math.round(heightMm * 96 / 25.4) };
  }

  function chooseExportPaper(preset: ReturnType<typeof exportPaper>) {
    setExportPaper(preset);
    if (preset !== "custom") { const size = exportPresetPixels(preset); setExportWidth(size.width); setExportHeight(size.height); }
    fitExportQualityToSize();
  }

  function chooseExportOrientation(orientation: "portrait" | "landscape") {
    setExportOrientation(orientation);
    if (exportPaper() !== "custom") { const size = exportPresetPixels(exportPaper(), orientation); setExportWidth(size.width); setExportHeight(size.height); }
    fitExportQualityToSize();
  }

  function fitExportQualityToSize() {
    if (exportPngDimensionsFit(exportQuality())) return;
    if (exportPngDimensionsFit("high")) setExportQuality("high");
    else if (exportPngDimensionsFit("screen")) setExportQuality("screen");
  }

  function changeExportBaseDimension(axis: "width" | "height", value: number) {
    setExportPaper("custom");
    if (axis === "width") setExportWidth(value); else setExportHeight(value);
    fitExportQualityToSize();
  }

  function exportPngDimensions(quality = exportQuality()) {
    const dpi = quality === "screen" ? 96 : quality === "high" ? 144 : 300;
    const scale = dpi / 96;
    return { width: Math.round(exportWidth() * scale), height: Math.round(exportHeight() * scale), dpi };
  }

  function exportPngDimensionsFit(quality = exportQuality()) {
    const { width, height } = exportPngDimensions(quality);
    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 && width <= 12000 && height <= 12000 && width * height <= 60_000_000;
  }

  function changePdfPaper(paper: ReturnType<typeof pdfPaper>) {
    setPdfPaper(paper);
    if (paper === "fit") setPdfLayout("fit");
    if (pdfDpi() === 300 && !pdfQualityFits(300)) setPdfDpi(150);
  }

  function fitPdfContentSizeMm() {
    const paddingFor = (scope: ReturnType<typeof exportScope>) => scope === "viewport" || scope === "region" ? 0 : Math.max(0, Math.min(2000, Number(exportPadding()) || 0));
    let sizes: { width: number; height: number }[];
    if (pdfPageSet() === "current") {
      const scope = exportScope(); const raw = exportSceneBounds(exportItemsForScope(scope), scope, canvasState(), canvas?.getBoundingClientRect()); const padding = paddingFor(scope);
      sizes = [{ width: raw.w + padding * 2, height: raw.h + padding * 2 }];
    } else if (pdfPageSet() === "frames") {
      sizes = allFrameExportTargets().map(({ frame, page }) => { const isHidden = (item: Element) => isElementHiddenOnPage(item, page); const bounds = unionBounds(visibleElementBounds(frame, isHidden)) ?? elementBounds(frame); const padding = paddingFor("frame"); return { width: bounds.w + padding * 2, height: bounds.h + padding * 2 }; });
    } else {
      sizes = selectedPdfPages().map(page => { const isHidden = (item: Element) => isElementHiddenOnPage(item, page); const bounds = unionBounds(page.elements.flatMap(item => visibleElementBounds(item, isHidden))) ?? { x: 0, y: 0, w: 800, h: 600 }; const padding = paddingFor("drawing"); return { width: bounds.w + padding * 2, height: bounds.h + padding * 2 }; });
    }
    const largest = { width: Math.max(1, ...sizes.map(size => size.width)), height: Math.max(1, ...sizes.map(size => size.height)) };
    const margin = Math.max(0, Math.min(50, Number(pdfMarginMm()) || 0));
    return { widthMm: largest.width * 25.4 / 96 + margin * 2, heightMm: largest.height * 25.4 / 96 + margin * 2 };
  }

  function pdfPageSpec() {
    const preset: Partial<Record<Exclude<ReturnType<typeof pdfPaper>, "custom">, readonly [number, number]>> = { a0: [841, 1189], a1: [594, 841], a2: [420, 594], a3: [297, 420], a4: [210, 297], a5: [148, 210], b4: [250, 353], b5: [176, 250], letter: [215.9, 279.4], legal: [215.9, 355.6], tabloid: [279.4, 431.8], executive: [184.15, 266.7] };
    const paper = pdfPaper();
    const content = paper === "fit" ? fitPdfContentSizeMm() : undefined;
    let [widthMm, heightMm] = paper === "custom" ? [pdfCustomWidthMm(), pdfCustomHeightMm()] : content ? [content.widthMm, content.heightMm] : preset[paper] ?? [210, 297];
    widthMm = Math.max(25, Math.min(1000, Number.isFinite(widthMm) ? widthMm : 210));
    heightMm = Math.max(25, Math.min(1000, Number.isFinite(heightMm) ? heightMm : 297));
    if (paper !== "fit" && (pdfOrientation() === "landscape" && heightMm > widthMm || pdfOrientation() === "portrait" && widthMm > heightMm)) [widthMm, heightMm] = [heightMm, widthMm];
    return { widthMm, heightMm, widthPt: widthMm * 72 / 25.4, heightPt: heightMm * 72 / 25.4 };
  }

  function pdfMetrics(dpiOverride?: 150 | 300) {
    const page = pdfPageSpec();
    const marginMm = Math.max(0, Math.min(50, Number.isFinite(pdfMarginMm()) ? pdfMarginMm() : 0));
    const dpi = dpiOverride ?? pdfDpi();
    const innerWidthPx = Math.max(1, Math.floor((page.widthMm - marginMm * 2) * dpi / 25.4));
    const innerHeightPx = Math.max(1, Math.floor((page.heightMm - marginMm * 2) * dpi / 25.4));
    const overlapPx = pdfLayout() === "tiled" ? Math.max(0, Math.min(Math.floor(Math.min(innerWidthPx, innerHeightPx) / 3), Math.floor(Math.max(0, pdfOverlapMm()) * dpi / 25.4))) : 0;
    const stepX = Math.max(1, innerWidthPx - overlapPx); const stepY = Math.max(1, innerHeightPx - overlapPx);
    const columns = pdfLayout() === "fit" ? 1 : Math.max(1, Math.ceil(Math.max(1, exportWidth() - overlapPx) / stepX));
    const rows = pdfLayout() === "fit" ? 1 : Math.max(1, Math.ceil(Math.max(1, exportHeight() - overlapPx) / stepY));
    const pageCount = pdfPageSet() === "current" ? columns * rows : pdfPageSet() === "frames" ? allFrameExportTargets().length : selectedPdfPages().length;
    return { page, marginMm, dpi, innerWidthPx, innerHeightPx, overlapPx, stepX, stepY, columns, rows, pageCount };
  }

  function pdfQualityFits(dpi: 150 | 300) {
    if (pdfLayout() === "fit") return pdfMetrics(dpi).pageCount <= 1000;
    const metrics = pdfMetrics(dpi); const pagePixels = metrics.innerWidthPx * metrics.innerHeightPx;
    return metrics.pageCount <= 1000 && pagePixels <= 60_000_000 && metrics.pageCount * pagePixels <= 240_000_000 && (pdfLayout() !== "tiled" || exportWidth() * exportHeight() <= 60_000_000);
  }

  function selectedPdfPages() {
    if (pdfPageSet() === "current") return currentPage() ? [currentPage()!] : [];
    if (pdfPageSet() === "all") return pages();
    const start = Math.max(1, Math.min(pages().length, Math.floor(pdfRangeStart())));
    const end = Math.max(start, Math.min(pages().length, Math.floor(pdfRangeEnd())));
    return pages().slice(start - 1, end);
  }

  function pageOffsets(length: number, tileSize: number, step: number) {
    const offsets: number[] = [];
    for (let offset = 0; offset < length; offset += step) {
      offsets.push(offset);
      if (offset + tileSize >= length) break;
      if (offsets.length > 1000) break;
    }
    return offsets.length ? offsets : [0];
  }

  function renderExportPreview() {
    const ticket = ++exportPreviewVersion;
    const target = exportPreviewCanvas;
    if (!target || !exportOptionsOpen() || !canvas) return;
    const format = exportFormat();
    const metrics = format === "pdf" ? pdfMetrics() : undefined;
    const aspect = metrics ? metrics.page.widthMm / metrics.page.heightMm : Math.max(0.05, exportWidth()) / Math.max(1, exportHeight());
    let previewWidth = 640; let previewHeight = previewWidth / aspect;
    if (previewHeight > 400) { previewHeight = 400; previewWidth = previewHeight * aspect; }
    target.width = Math.max(1, Math.round(previewWidth)); target.height = Math.max(1, Math.round(previewHeight));
    const ctx = target.getContext("2d"); if (!ctx) return;
    const pdfFrameTarget = metrics && pdfPageSet() === "frames" ? allFrameExportTargets()[Math.max(0, Math.min(allFrameExportTargets().length - 1, pdfPreviewPage() - 1))] : undefined;
    const pdfFrame = pdfFrameTarget?.frame;
    const pdfPage = metrics && pdfPageSet() !== "current" && pdfPageSet() !== "frames" ? selectedPdfPages()[Math.max(0, Math.min(selectedPdfPages().length - 1, pdfPreviewPage() - 1))] : undefined;
    const selected = pdfFrame ? [pdfFrame] : pdfPage ? pdfPage.elements : exportItemsForScope();
    const previewPage = pdfFrameTarget?.page ?? pdfPage;
    const previewItems = previewPage ? elementsForPagePreview(selected, previewPage) : selected;
    const items = cloneElements(previewItems).filter(item => !item.hidden);
    const rect = canvas.getBoundingClientRect(); const view = { ...(pdfPage?.canvasState ?? pdfFrameTarget?.page.canvasState ?? canvasState()) };
    const previewIsHidden = previewPage ? (item: Element) => isElementHiddenOnPage(item, previewPage) : isElementHidden;
    const rawBounds = pdfFrame ? unionBounds(visibleElementBounds(pdfFrame, previewIsHidden)) ?? elementBounds(pdfFrame) : pdfPage ? unionBounds(items.flatMap(item => visibleElementBounds(item, previewIsHidden))) ?? { x: 0, y: 0, w: 800, h: 600 } : exportSceneBounds(items, exportScope(), view, rect);
    const bounds = paddedExportBounds(rawBounds, pdfFrame ? "frame" : pdfPage ? "drawing" : exportScope());
    const exportViewFor = (width: number, height: number) => { const zoom = Math.min(width / bounds.w, height / bounds.h); return { ...view, zoom, panX: (width - bounds.w * zoom) / 2 - bounds.x * zoom, panY: (height - bounds.h * zoom) / 2 - bounds.y * zoom }; };
    if (metrics) setPdfPreviewPage(value => Math.max(1, Math.min(metrics.pageCount, value)));
    void (async () => {
      const prepare = async (list: Element[]): Promise<void> => { await Promise.all(list.map(async item => { if (item.type === "group") {  await prepare(item.elements); } else if (item.type === "image") { let image = imageCache.get(item.dataUrl); if (!image) { image = new Image(); image.src = item.dataUrl; imageCache.set(item.dataUrl, image); } try { await image.decode(); } catch { /* Keep a preview even if an image cannot be decoded. */ } } })); };
      await prepare(items);
      if (ticket !== exportPreviewVersion || !exportOptionsOpen() || target !== exportPreviewCanvas) return;
      if (!metrics) { drawScene(ctx, target.width, target.height, 1, false, exportTransparent(), exportViewFor(target.width, target.height), items, exportGrid() && !exportTransparent()); return; }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, target.width, target.height); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, target.width, target.height);
      const marginX = target.width * metrics.marginMm / metrics.page.widthMm; const marginY = target.height * metrics.marginMm / metrics.page.heightMm;
      const innerW = Math.max(1, target.width - marginX * 2); const innerH = Math.max(1, target.height - marginY * 2);
      const pageNumber = pdfPreviewPage() - 1;
      if (pdfLayout() === "fit") {
        const content = document.createElement("canvas"); content.width = Math.max(1, Math.round(innerW)); content.height = Math.max(1, Math.round(innerH));
        const contentCtx = content.getContext("2d");
        if (contentCtx) drawScene(contentCtx, content.width, content.height, 1, false, false, exportViewFor(content.width, content.height), items, exportGrid());
        ctx.drawImage(content, marginX, marginY, innerW, innerH);
      } else {
        const source = document.createElement("canvas"); source.width = Math.max(1, Math.floor(exportWidth())); source.height = Math.max(1, Math.floor(exportHeight()));
        const sourceCtx = source.getContext("2d");
        if (sourceCtx) drawScene(sourceCtx, source.width, source.height, 1, false, false, exportViewFor(source.width, source.height), items, exportGrid());
        const xs = pageOffsets(source.width, metrics.innerWidthPx, metrics.stepX); const ys = pageOffsets(source.height, metrics.innerHeightPx, metrics.stepY);
        const column = pageNumber % xs.length; const row = Math.floor(pageNumber / xs.length);
        if (row < ys.length) {
          const sx = xs[column] ?? 0; const sy = ys[row] ?? 0; const cropW = Math.min(metrics.innerWidthPx, source.width - sx); const cropH = Math.min(metrics.innerHeightPx, source.height - sy);
          ctx.drawImage(source, sx, sy, cropW, cropH, marginX, marginY, cropW * innerW / metrics.innerWidthPx, cropH * innerH / metrics.innerHeightPx);
        }
      }
      ctx.strokeStyle = "#d8d8d3"; ctx.lineWidth = 1; ctx.strokeRect(.5, .5, target.width - 1, target.height - 1);
      if (pdfHeader().trim() || pdfFooter().trim()) { ctx.fillStyle = "#343434"; ctx.font = "10px sans-serif"; ctx.textAlign = "left"; if (pdfHeader().trim()) ctx.fillText(pdfHeader(), marginX + 6, Math.max(12, marginY / 2)); if (pdfFooter().trim()) ctx.fillText(pdfFooter(), marginX + 6, target.height - Math.max(6, marginY / 2)); }
      if (pdfCropMarks()) { ctx.strokeStyle = "#222"; ctx.lineWidth = 1; const x=marginX,y=marginY,w=innerW,h=innerH; ctx.beginPath(); [[x-7,y,x-2,y],[x,y-7,x,y-2],[x+w+2,y,x+w+7,y],[x+w,y-7,x+w,y-2],[x-7,y+h,x-2,y+h],[x,y+h+2,x,y+h+7],[x+w+2,y+h,x+w+7,y+h],[x+w,y+h+2,x+w,y+h+7]].forEach(([x1,y1,x2,y2])=>{ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);});ctx.stroke(); }
      if (pdfColorMode() === "grayscale") { const pixels=ctx.getImageData(0,0,target.width,target.height);for(let i=0;i<pixels.data.length;i+=4){const value=Math.round(pixels.data[i]*.2126+pixels.data[i+1]*.7152+pixels.data[i+2]*.0722);pixels.data[i]=value;pixels.data[i+1]=value;pixels.data[i+2]=value;}ctx.putImageData(pixels,0,0); }
    })();
  }

  async function exportAs(format: "png" | "svg" | "pdf") {
    if (!canvas || nativeBusy() || documentBusy()) return;
    setNativeBusy(true);
    try {
      const requestedPixels = format === "png" ? exportPngDimensions() : { width: exportWidth(), height: exportHeight() };
      if ((!Number.isFinite(requestedPixels.width) || !Number.isFinite(requestedPixels.height) || requestedPixels.width < 1 || requestedPixels.height < 1 || requestedPixels.width > 12000 || requestedPixels.height > 12000 || requestedPixels.width * requestedPixels.height > 60_000_000)) throw new Error("Choose output dimensions between 1 and 12,000 pixels, totaling no more than 60 megapixels.");
      commitTextDraft();
      const scope = exportScope();
      const exportItems = cloneElements(exportItemsForScope(scope)).filter(item => !item.hidden);
      if ((scope === "selection" || scope === "frame") && !exportItems.length) throw new Error(scope === "frame" ? "Select a frame to export." : "Select one or more visible objects to export.");
      if (scope === "region" && !exportMarqueeRegion()) throw new Error("Draw a marquee region on the canvas before exporting a region.");
      if (format === "pdf" && pdfPageSet() !== "current" && (pdfPageSet() === "frames" ? !allFrameExportTargets().length : !selectedPdfPages().length)) throw new Error("There are no frames or sketch pages in the selected PDF export set.");
      const rect = canvas.getBoundingClientRect(); const view = { ...canvasState() };
      const prepareImages = async (items: Element[]): Promise<void> => { await Promise.all(items.map(async item => { if (item.type === "group") await prepareImages(item.elements); else if (item.type === "image") { let bitmap = imageCache.get(item.dataUrl); if (!bitmap) { bitmap = new Image(); bitmap.src = item.dataUrl; imageCache.set(item.dataUrl, bitmap); } await bitmap.decode(); } })); };
      const framePdfTargets = format === "pdf" && pdfPageSet() === "frames" ? allFrameExportTargets() : [];
      await prepareImages(format === "pdf" && pdfPageSet() !== "current" ? pdfPageSet() === "frames" ? framePdfTargets.map(target => target.frame) : selectedPdfPages().flatMap(page => page.elements) : exportItems);
      const rawBounds = exportSceneBounds(exportItems, scope, view, rect);
      const bounds = paddedExportBounds(rawBounds, scope);
      const exportViewFor = (width: number, height: number) => { const zoom = Math.min(width / bounds.w, height / bounds.h); return { ...view, zoom, panX: (width - bounds.w * zoom) / 2 - bounds.x * zoom, panY: (height - bounds.h * zoom) / 2 - bounds.y * zoom }; };
      const path = await save({ title: `Export SketchDraw as ${format.toUpperCase()}`, defaultPath: `SketchDraw.${format}`, filters: [{ name: format.toUpperCase(), extensions: [format] }] });
      if (!path) return;
      const target = path.toLowerCase().endsWith(`.${format}`) ? path : `${path}.${format}`;

      if (format === "pdf") {
        const metrics = pdfMetrics();
        if (metrics.pageCount > 1000) throw new Error("This layout would create more than 1,000 PDF pages. Increase the page size, reduce the artwork dimensions, or lower the overlap.");
        if (pdfLayout() === "tiled" && (metrics.innerWidthPx * metrics.innerHeightPx > 60_000_000 || exportWidth() * exportHeight() > 60_000_000)) throw new Error("PDF raster dimensions exceed 60 megapixels. Reduce the page DPI or artwork size.");
        if (pdfLayout() === "tiled" && metrics.pageCount * metrics.innerWidthPx * metrics.innerHeightPx > 240_000_000) throw new Error("This PDF would exceed the 240-megapixel output budget. Lower print quality, reduce the page count, or use a smaller paper size.");
        const pdfRenderer = await import("./features/export/pdf-renderer");
        if (pdfLayout() === "fit") {
          const scenes = pdfPageSet() === "current" ? [{ items: exportItems, view, bounds: rawBounds, padding: scope === "viewport" || scope === "region" ? 0 : exportPadding() }] : pdfPageSet() === "frames" ? framePdfTargets.map(({ frame, page }) => { const isHidden = (item: Element) => isElementHiddenOnPage(item, page); return { items: [frame], view: page.canvasState, bounds: unionBounds(visibleElementBounds(frame, isHidden)) ?? elementBounds(frame), padding: exportPadding(), isHidden }; }) : selectedPdfPages().map(page => ({ items: cloneElements(page.elements).filter(item => !item.hidden), view: page.canvasState, padding: exportPadding(), isHidden: (item: Element) => isElementHiddenOnPage(item, page) }));
          await writeFile(target, await pdfRenderer.makeVectorPdf(scenes, { widthPt: metrics.page.widthPt, heightPt: metrics.page.heightPt }, metrics.marginMm, { pdfColorMode, pdfBleedMm, pdfHeader, pdfFooter, pdfCropMarks, imageCache, theme, isHidden: isElementHidden, drawElement, drawNoteCard }));
          setError("");
          return;
        }
        const marginPt = metrics.marginMm * 72 / 25.4;
        const toJpeg = async (source: HTMLCanvasElement): Promise<Uint8Array> => {
          if (pdfColorMode() === "grayscale") {
            const ctx = source.getContext("2d");
            if (ctx) { const image = ctx.getImageData(0, 0, source.width, source.height); for (let i = 0; i < image.data.length; i += 4) { const gray = Math.round(image.data[i] * .2126 + image.data[i + 1] * .7152 + image.data[i + 2] * .0722); image.data[i] = gray; image.data[i + 1] = gray; image.data[i + 2] = gray; } ctx.putImageData(image, 0, 0); }
          }
          const blob = await new Promise<Blob>((resolve, reject) => source.toBlob(value => value ? resolve(value) : reject(new Error("PDF page image encoding failed.")), "image/jpeg", .94));
          return new Uint8Array(await blob.arrayBuffer());
        };
        const rasterPages: PdfRasterPage[] = [];
        const source = document.createElement("canvas"); source.width = Math.floor(exportWidth()); source.height = Math.floor(exportHeight());
        const sourceCtx = source.getContext("2d"); if (!sourceCtx) throw new Error("Could not create the tiled PDF source image.");
        drawScene(sourceCtx, source.width, source.height, 1, false, false, exportViewFor(source.width, source.height), exportItems, exportGrid());
        const xs = pageOffsets(source.width, metrics.innerWidthPx, metrics.stepX); const ys = pageOffsets(source.height, metrics.innerHeightPx, metrics.stepY);
        for (const y of ys) for (const x of xs) {
          const width = Math.min(metrics.innerWidthPx, source.width - x); const height = Math.min(metrics.innerHeightPx, source.height - y);
          const tile = document.createElement("canvas"); tile.width = width; tile.height = height;
          const tileCtx = tile.getContext("2d"); if (!tileCtx) throw new Error("Could not create a tiled PDF page.");
          tileCtx.drawImage(source, x, y, width, height, 0, 0, width, height);
          rasterPages.push({ jpeg: await toJpeg(tile), imageWidth: width, imageHeight: height, pageWidth: metrics.page.widthPt, pageHeight: metrics.page.heightPt, x: marginPt, y: marginPt, drawWidth: width * 72 / metrics.dpi, drawHeight: height * 72 / metrics.dpi, bleedPt: pdfBleedMm() * 72 / 25.4, grayscale: pdfColorMode() === "grayscale" });
        }
        await writeFile(target, pdfRenderer.imagePdfPages(rasterPages, { pdfHeader, pdfFooter, pdfCropMarks }));
      } else if (format === "png") {
        const outputDimensions = exportPngDimensions(); const width = Math.floor(outputDimensions.width); const height = Math.floor(outputDimensions.height);
        if (width * height > 60_000_000) throw new Error("Export is too large. Choose dimensions totaling no more than 60 megapixels.");
        const output = document.createElement("canvas"); output.width = width; output.height = height;
        const ctx = output.getContext("2d"); if (!ctx) throw new Error("Could not create PNG image.");
        drawScene(ctx, width, height, 1, false, exportTransparent(), exportViewFor(width, height), exportItems, exportGrid());
        const blob = await new Promise<Blob>((resolve, reject) => output.toBlob(value => value ? resolve(value) : reject(new Error("PNG image encoding failed.")), "image/png"));
        await writeFile(target, new Uint8Array(await blob.arrayBuffer()));
      } else {
        const state = exportViewFor(exportWidth(), exportHeight());
        const { createSvgElementSerializer } = await import("./features/export/svg-renderer");
    const elementToSvg = createSvgElementSerializer({ theme, isHidden: isElementHidden, sourceItems: exportItems, connectorForView, labelSvg });
        const shapes = exportItems.map(elementToSvg).join("\n");
        const pattern = whiteboardStyle(); const svgGridColor = theme() === "dark" ? "#414653" : "#deddd6"; const gridStep = gridStepForStyle(pattern as "plain" | "dots" | "lines" | "small-dots" | "ruled" | "small-grid" | "isometric", GRID_SIZE, state.zoom) * state.zoom;
        const gridPattern = gridSvgPattern(pattern as "plain" | "dots" | "lines" | "small-dots" | "ruled" | "small-grid" | "isometric", gridStep);
        const gridMark = gridPattern.path !== undefined ? `<path d="${gridPattern.path}" fill="none" stroke="${svgGridColor}" stroke-width="0.65"/>` : `<circle cx="0" cy="0" r="${gridPattern.dotRadius}" fill="${svgGridColor}"/>`;
        const grid = exportGrid() && showGrid() && pattern !== "plain" && !exportTransparent() ? `<pattern id="grid" width="${gridPattern.width}" height="${gridPattern.height}" patternUnits="userSpaceOnUse" x="${state.panX}" y="${state.panY}">${gridMark}</pattern><rect width="100%" height="100%" fill="url(#grid)"/>` : "";
        const svgBackground = renderedBoardColor();
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${exportWidth()}" height="${exportHeight()}" viewBox="0 0 ${exportWidth()} ${exportHeight()}">${exportTransparent() ? "" : `<rect width="100%" height="100%" fill="${svgBackground}"/>`}${grid}<g transform="translate(${state.panX} ${state.panY}) scale(${state.zoom})">${shapes}</g></svg>`;
        await writeTextFile(target, svg);
      }
      setError("");
    } catch (cause) { setError(`Could not export image: ${String(cause)}`); } finally { setNativeBusy(false); }
  }

  function touchGestureGeometry(points: Point[]) {
    const midpoint = points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }), { x: 0, y: 0 });
    let distanceTotal = 0; let distanceCount = 0;
    for (let first = 0; first < points.length; first++) for (let second = first + 1; second < points.length; second++) {
      distanceTotal += Math.hypot(points[second].x - points[first].x, points[second].y - points[first].y); distanceCount++;
    }
    return { midpoint, distance: Math.max(1, distanceTotal / Math.max(1, distanceCount)) };
  }

  function startTouchGesture(event: PointerEvent): boolean {
    if (touchPointers.size < 2) return false;
    const fingerCount = Math.min(touchPointers.size, 3) as 2 | 3;
    if (touchGesture?.fingerCount === fingerCount) {
      event.preventDefault();
      try { canvas.setPointerCapture(event.pointerId); } catch { /* The pointer can be canceled before capture. */ }
      return true;
    }
    const continuingGesture = touchGesture !== undefined;
    const points = [...touchPointers.values()].slice(0, fingerCount);
    const { midpoint, distance } = touchGestureGeometry(points);
    const rect = canvas.getBoundingClientRect(); const state = canvasState();
    const action = "panZoom" as const;
    touchGesture = {
      fingerCount,
      action,
      initialDistance: distance,
      initialZoom: state.zoom,
      initialPanX: state.panX,
      initialPanY: state.panY,
      initialMidpoint: midpoint,
      worldAnchor: { x: (midpoint.x - rect.left - state.panX) / state.zoom, y: (midpoint.y - rect.top - state.panY) / state.zoom },
    };
    event.preventDefault();
    if (!continuingGesture) cancelCanvasInteraction();
    for (const pointerId of touchPointers.keys()) { try { canvas.setPointerCapture(pointerId); } catch { /* A pointer may have left the canvas. */ } }
    setIsPanning(true);
    return true;
  }

  function updateTouchGesture() {
    if (!touchGesture || touchPointers.size < touchGesture.fingerCount) return;
    const points = [...touchPointers.values()].slice(0, touchGesture.fingerCount);
    const { midpoint, distance } = touchGestureGeometry(points);
    const rect = canvas.getBoundingClientRect(); const current = canvasState();
    setCanvasState(canvasStateForTouchGesture(current, touchGesture, midpoint, distance, { x: rect.left, y: rect.top }));
    setDirty(!readOnlyView());
  }

  function beginCanvasInteraction(event: PointerEvent) {
    if (!activePath()) return;
    if (noteEditor()) saveNoteEditor();
    setContextMenu(undefined); penEraserDrawing = false;
    const isPenEraser = !readOnlyView() && penEraser() && event.pointerType === "pen" && (event.button === 5 || (event.buttons & 32) !== 0);
    if (textDraft()) { commitTextDraft(); if (tool() === "text" && !isPenEraser) return; }
    if (!isPenEraser && (event.button === 1 || spaceDown() || tool() === "pan")) {
      event.preventDefault(); setIsPanning(true); panOrigin = { x: event.clientX, y: event.clientY, panX: canvasState().panX, panY: canvasState().panY }; canvas.setPointerCapture(event.pointerId); return;
    }
    if (event.button !== 0 && !isPenEraser) return;
    const point = toWorld(event);
    if (presentationMode()) return;
    if (readOnlyView() && tool() === "laser") {
      const hit = hitTest(point); const target = hit === undefined ? undefined : elements()[hit];
      if (hit !== undefined && target?.type === "group" && target.note && noteCollapseHit(target, point)) {
        toggleNoteCollapsed(hit); canvas.setPointerCapture(event.pointerId); return;
      }
    }
    if (boardLocked() && tool() !== "laser") return;
    if (isPenEraser) { event.preventDefault(); penEraserDrawing = true; drawing = true; eraseAtPoint(point); canvas.setPointerCapture(event.pointerId); return; }
    if (tool() === "select") {
      labelMoveOrigin = undefined;
      const labelHit = hitTest(point); const labelTarget = labelHit === undefined ? undefined : elements()[labelHit];
      if (labelHit !== undefined && labelTarget && isConnector(labelTarget) && !isElementLocked(labelTarget)) {
        const labelTargetView = connectorForView(labelTarget);
        const labelInfo = connectorLabelHitAt(labelTargetView, point);
        if (labelInfo) {
          const center = { x: labelInfo.bounds.x + labelInfo.bounds.w / 2, y: labelInfo.bounds.y + labelInfo.bounds.h / 2 };
          setSelectedIndices([labelHit]);
          labelMoveOrigin = { index: labelHit, labelIndex: labelInfo.index, point, grabOffset: { x: labelInfo.localPoint.x - center.x, y: labelInfo.localPoint.y - center.y }, routeOnly: event.altKey, before: elements(), moved: false, routePreview: labelTargetView };
          canvas.setPointerCapture(event.pointerId); return;
        }
      }
      const handle = findTransformHandle(point);
      if (handle) {
        const before = elements(); const original = before[handle.index];
        resizeOrigin = { ...handle, axes: resizeHandleAxes(handle.handle), start: point, original, before, moved: false };
        canvas.setPointerCapture(event.pointerId); return;
      }
      const hit = hitTest(point);
      if (hit !== undefined) {
        const target = elements()[hit];
        
        if (target?.type === "group" && target.note && noteCollapseHit(target, point)) { toggleNoteCollapsed(hit); canvas.setPointerCapture(event.pointerId); return; }
        if (target?.type === "group" && target.note?.kind === "checklist") {
          const context = canvas.getContext("2d");
          const measure = context ? (text: string, size: number, bold: boolean) => measureNoteInlineText(context, text, size, bold) : undefined;
          const row = checklistIndexAt(target, point, measure);
          if (row !== undefined) { toggleChecklist(hit, row); canvas.setPointerCapture(event.pointerId); return; }
        }
        const current = selectedIndices(); const additive = event.shiftKey || event.ctrlKey || event.metaKey;
        const next = additive
          ? current.includes(hit) ? current.filter((index) => index !== hit) : [...current, hit]
          : current.includes(hit) ? current : [hit];
        setSelectedIndices(next);
        setSidebarTab("properties");
        if (additive && current.includes(hit)) { canvas.setPointerCapture(event.pointerId); return; }
        const movable = next.filter((index) => { const element = elements()[index]; return !!element && canMoveElement(element); });
        if (movable.includes(hit)) {
          const before = elements();
          moveOrigin = { indices: movable, point, before, moved: false, dx: 0, dy: 0, snapTargets: collectSnapTargets(movable, before), targets: collectMoveTargets(movable, before) };
        }
      } else {
        const additive = event.shiftKey || event.ctrlKey || event.metaKey;
        if (!additive) setSelectedIndices([]);
        // Alt flips between box and freeform selection for this drag.
        const lasso = (selectionMode() === "lasso") !== event.altKey;
        marqueeOrigin = { point, additive, moved: false, ...(lasso ? { lasso: [point] } : {}) };
        setMarquee({ start: point, end: point, ...(lasso ? { lasso: [point] } : {}) });
      }
      canvas.setPointerCapture(event.pointerId); return;
    }
    if (tool() === "line" || tool() === "arrow") {
      const handle = findTransformHandle(point);
      if (handle && isConnector(elements()[handle.index])) {
        const before = elements(); const original = before[handle.index] as ShapeElement;
        resizeOrigin = { ...handle, axes: resizeHandleAxes(handle.handle), start: point, original, before, moved: false };
        canvas.setPointerCapture(event.pointerId); return;
      }
    }
    if (tool() === "text") {
      const activeTextMode = textMode();
      if (activeTextMode !== "text") {
        const hit = hitTest(point); const element = hit === undefined ? undefined : elements()[hit];
        if (element?.type === "group" && element.note && (activeTextMode === "markdown" || activeTextMode === "table" || element.note.kind === activeTextMode)) openNoteEditor(point, element.note.kind, hit);
        else if (activeTextMode === "markdown") openNoteEditor(point, "note", undefined, { title: "Markdown" });
        else if (activeTextMode === "table") openNoteEditor(point, "note", undefined, { title: "Markdown table", content: "| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |\n| Cell | Cell |" });
        else openNoteEditor(point, activeTextMode);
        return;
      }
      const hit = hitTest(point) ?? hitInterior(point); if (hit !== undefined && (isLabelShape(elements()[hit]) || isConnector(elements()[hit]))) editShapeLabel(hit, connectorLabelIndexAt(elements()[hit], point)); else startTextDraft(point, hit !== undefined && elements()[hit]?.type === "text" ? hit : undefined); return;
    }
    if (tool() === "bucket") { const hit = hitInterior(point); if (hit !== undefined) updatePropertyForIndex(hit, fillColor()); return; }
    if (tool() === "eraser") { eraseAtPoint(point); drawing = true; canvas.setPointerCapture(event.pointerId); return; }
    if (tool() === "crop") { const hit = hitTest(point); if (hit !== undefined && elements()[hit].type === "image") { setSelectedIndices([hit]); marqueeOrigin = { point, additive: false, moved: false, cropIndex: hit }; setMarquee({ start: point, end: point }); canvas.setPointerCapture(event.pointerId); } return; }
    drawing = true; canvas.setPointerCapture(event.pointerId);
    activeDrawingTool = tool() === "laser" ? "pen" : tool() as Preview["type"];
    const start = activeDrawingTool === "line" || activeDrawingTool === "arrow" ? nearestBinding(elements(), point, 18 / canvasState().zoom, item => !isElementHidden(item) && !isElementLocked(item))?.point ?? snap(point) : activeDrawingTool === "pen" ? point : snap(point);
    if (activeDrawingTool === "pen") {
      const laser = tool() === "laser"; const mode = brushMode();
      const strokePoint = tool() === "pen" ? strokePointFromPointer(event, point) : point; currentPoints = [strokePoint]; strokePointLimitReached = false;
      strokeSampleGate.reset(event.timeStamp);
      const brushStyle: Record<BrushMode, { width: number; opacity: number }> = { fine: { width: 1, opacity: 1 }, pencil: { width: .72, opacity: .62 }, brush: { width: 2.2, opacity: .9 }, marker: { width: 3, opacity: .78 }, highlighter: { width: 6, opacity: .28 }, chalk: { width: 1.7, opacity: .48 } };
      const style = brushStyle[mode];
      setPreview({ type: "pen", start: point, end: point, color: laser ? laserColor() : color(), thickness: laser ? laserThickness() / canvasState().zoom : Math.max(mode === "highlighter" ? 12 : mode === "marker" ? 6 : 1, thickness() * style.width), opacity: laser ? 1 : style.opacity });
    }
    else setPreview({ type: activeDrawingTool, start, end: start, color: color(), thickness: thickness(), ...(activeDrawingTool === "flowchart" ? { flowchartShape: flowchartShape() } : {}), ...(activeDrawingTool === "line" ? { lineRoute: lineRoute() } : {}), ...(activeDrawingTool === "arrow" ? { arrowRoute: arrowRoute() } : {}) });
  }

  function cancelCanvasInteraction() {
    if (resizeFrame !== undefined) { cancelAnimationFrame(resizeFrame); resizeFrame = undefined; }
    pendingResize = undefined;
    if (resizeOrigin) setElements(resizeOrigin.before);
    if (labelMoveOrigin) setElements(labelMoveOrigin.before);
    if (pathNodeOrigin) setElements(pathNodeOrigin.before);
    if (moveOrigin) { moveOrigin = undefined; scheduleCanvasRender(); }
    drawing = false; currentPoints = []; strokePointLimitReached = false; penEraserDrawing = false;
    setPreview(undefined); setMarquee(undefined); setAttachmentHint(undefined);
    resizeOrigin = undefined; moveOrigin = undefined; labelMoveOrigin = undefined; pathNodeOrigin = undefined; measureOrigin = undefined; marqueeOrigin = undefined; panOrigin = undefined;
    setMeasurement(undefined);
    setIsPanning(false);
  }

  function pointerDown(event: PointerEvent) {
    if (!activePath()) return;
    if (event.target === canvas && measureMode() && event.button === 0) {
      event.preventDefault();
      const point = toWorld(event);
      const hit = hitTest(point);
      if (hit !== undefined) {
        setMeasureSourceIndex(hit);
        setSelectedIndices([hit]);
        setMeasurement(undefined);
        return;
      }
      setMeasureSourceIndex(undefined);
      measureOrigin = point;
      setMeasurement({ start: point, end: point });
      try { canvas.setPointerCapture(event.pointerId); } catch { /* The pointer can be canceled before capture. */ }
      return;
    }
    if (event.pointerType === "pen") event.preventDefault();
    if (event.pointerType === "touch" && activePenPointerId !== undefined && !drawing && !panOrigin && !resizeOrigin && !moveOrigin && !labelMoveOrigin && !marqueeOrigin) activePenPointerId = undefined;
    if (activePenPointerId !== undefined && event.pointerType !== "touch" && event.pointerId !== activePenPointerId) return;
    if (event.pointerType === "pen") {
      activePenPointerId = event.pointerId;
      if (touchPointers.size) {
        touchPointers.clear(); touchGesture = undefined;
        cancelCanvasInteraction();
      }
    }
    if (event.pointerType === "touch" && activePenPointerId !== undefined) {
      ignoredTouchPointers.add(event.pointerId);
      event.preventDefault();
      return;
    }
    if (event.pointerType === "touch") {
      const point = { x: event.clientX, y: event.clientY };
      touchPointers.set(event.pointerId, point);
      if (startTouchGesture(event)) return;
    }
    beginCanvasInteraction(event);
  }

  function appendStrokeSample(event: PointerEvent, point: Point) {
    if (event.pointerType === "pen" && event.pressure <= 0 && (event.buttons & 1) === 0) return;
    if (!strokeSampleGate.accept(event.timeStamp)) return;
    const previous = currentPoints[currentPoints.length - 1];
    const minDistance = event.pointerType === "pen" ? .01 : .05;
    if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) * canvasState().zoom < minDistance) return;
    appendStrokePoint(tool() === "pen" ? strokePointFromPointer(event, point) : point);
  }

  function appendPenSamples(event: PointerEvent, appendTerminal = true) {
    const bounds = canvas.getBoundingClientRect(); const state = canvasState();
    let samples: PointerEvent[] = [];
    try { samples = event.getCoalescedEvents?.() ?? []; } catch { /* Some WebViews expose this API without implementing it. */ }
    if (!samples.length) samples = [event];
    for (const sample of samples) appendStrokeSample(sample, groupEditPointToScope({ x: (sample.clientX - bounds.left - state.panX) / state.zoom, y: (sample.clientY - bounds.top - state.panY) / state.zoom }));
    if (appendTerminal && samples[samples.length - 1] !== event) appendStrokeSample(event, groupEditPointToScope({ x: (event.clientX - bounds.left - state.panX) / state.zoom, y: (event.clientY - bounds.top - state.panY) / state.zoom }));
  }

  function pointerRawUpdate(event: PointerEvent) {
    if (event.pointerType !== "pen" || activePenPointerId !== event.pointerId || activeDrawingTool !== "pen" || (!drawing && !preview())) return;
    const previousRevision = currentPointsRevision;
    appendPenSamples(event);
    if (currentPointsRevision !== previousRevision) canvasRenderScheduler.schedulePreview();
  }

  function pointerMove(event: PointerEvent) {
    if (measureOrigin) { event.preventDefault(); setMeasurement({ start: measureOrigin, end: toWorld(event) }); return; }
    if (measureMode()) {
      const sourceIndex = measureSourceIndex();
      const point = toWorld(event);
      const targetIndex = hitTest(point);
      const firstElement = sourceIndex === undefined ? undefined : elements()[sourceIndex];
      const secondElement = targetIndex === undefined || targetIndex === sourceIndex ? undefined : elements()[targetIndex];
      if (firstElement && secondElement && !isElementHidden(firstElement) && !isElementHidden(secondElement)) {
        const measured = measureObjectBounds(elementBounds(firstElement), elementBounds(secondElement));
        const equalSpacing = equalSpacingAroundCanvasObject(targetIndex!);
        const round = (value: number) => Math.round(value * 10) / 10;
        setMeasurement({ start: measured.start, end: measured.end, detail: { gapX: round(measured.gapX), gapY: round(measured.gapY), distance: round(measured.distance), alignment: measured.alignment, equalSpacing: equalSpacing ? { axis: equalSpacing.axis, gap: round(equalSpacing.gap) } : undefined } });
      } else setMeasurement(undefined);
      return;
    }
    if (pathNodeOrigin) { event.preventDefault(); moveEditedPathNode(event); return; }
    if (activePenPointerId !== undefined && event.pointerType !== "touch" && event.pointerId !== activePenPointerId) return;
    if (ignoredTouchPointers.has(event.pointerId) || event.pointerType === "touch" && !touchPointers.has(event.pointerId)) return;
    if (event.pointerType === "touch" && touchPointers.has(event.pointerId)) {
      touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchGesture) { updateTouchGesture(); return; }
    }
    if (marqueeOrigin) {
      const end = toWorld(event);
      if (Math.hypot(end.x - marqueeOrigin.point.x, end.y - marqueeOrigin.point.y) > 2 / canvasState().zoom) marqueeOrigin.moved = true;
      if (marqueeOrigin.lasso) {
        if (marqueeOrigin.lasso.length < 5000) appendLassoPoint(marqueeOrigin.lasso, end, 2 / canvasState().zoom);
        const path = [...marqueeOrigin.lasso];
        setMarquee((current) => current ? { ...current, end, lasso: path } : undefined); return;
      }
      setMarquee((current) => current ? { ...current, end } : undefined); return;
    }
    if (panOrigin) {
      setCanvasState({ ...canvasState(), panX: panOrigin.panX + event.clientX - panOrigin.x, panY: panOrigin.panY + event.clientY - panOrigin.y }); setDirty(!readOnlyView());
      return;
    }
    if (labelMoveOrigin) {
      const origin = labelMoveOrigin; const worldPoint = toWorld(event); const dx = worldPoint.x - origin.point.x; const dy = worldPoint.y - origin.point.y;
      if (Math.hypot(dx, dy) > 0.5) origin.moved = true;
      if (origin.moved) {
        const element = origin.before[origin.index];
        if (element && isConnector(element)) {
          const currentLabel = origin.labelIndex === 0 ? element.label : element.connectorLabels?.[origin.labelIndex - 1];
          const routed = origin.routePreview ?? element as ShapeElement; const route = routed.type === "arrow" ? routed.arrowRoute ?? "straight" : routed.lineRoute ?? "straight";
          const labelLayout = currentLabel ?? (origin.labelIndex === 0 ? routed.label : undefined);
          if (labelLayout) {
            const localPoint = connectorLocalPoint(routed, worldPoint);
            const center = { x: localPoint.x - origin.grabOffset.x, y: localPoint.y - origin.grabOffset.y };
            const routePosition = connectorProgressAtPoint(routed, route, center);
            const anchor = connectorPoint(routed, route, routePosition);
            const box = labelBox(routed, labelLayout);
            const offsetX = origin.routeOnly ? labelLayout.offsetX ?? 0 : center.x - anchor.x;
            const offsetY = origin.routeOnly ? labelLayout.offsetY ?? 0 : center.y - (anchor.y - labelLayout.fontSize * 1.75 + box.h / 2);
            const storedLabel = currentLabel ?? { ...labelLayout, text: "" };
            const edited = setShapeLabelAt(element, origin.labelIndex, { ...storedLabel, routePosition, offsetX, offsetY });
            setElementsTransient(replaceElementAtIndex(origin.before, origin.index, edited), [origin.index], true);
          }
        }
        setDirty(true);
      }
      return;
    }
    if (resizeOrigin) {
      const origin = resizeOrigin;
      const pointerPoint = resizePointerPoint(origin, toWorld(event)); if (Math.hypot(pointerPoint.x - origin.start.x, pointerPoint.y - origin.start.y) > 0.5) origin.moved = true;
      if (!origin.moved) return;
      const freeResize = event.ctrlKey || event.metaKey || event.shiftKey;
      origin.bypassSnap = freeResize;
      origin.endpointGuide = undefined;
      const snapped = isConnector(origin.original) || origin.handle.startsWith("shape:") ? { point: pointerPoint } : snapResizePoint(origin.original, origin.handle, origin.start, pointerPoint, freeResize);
      origin.guides = snapped.guides;
      queueResizePreview(origin, snapped.point, !freeResize && !!origin.original.aspectLocked); setDirty(true); return;
    }
    if (moveOrigin) {
      const point = toWorld(event); let dx = point.x - moveOrigin.point.x; let dy = point.y - moveOrigin.point.y;
      if (event.shiftKey) {
        if (!moveOrigin.axisLock) moveOrigin.axisLock = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
        if (moveOrigin.axisLock === "x") dy = 0; else dx = 0;
      } else moveOrigin.axisLock = undefined;
      if (Math.hypot(dx, dy) > 0.5) moveOrigin.moved = true;
      if (moveOrigin.moved) {
        const snapped = snapTranslation(moveOrigin.indices, moveOrigin.before, dx, dy, moveOrigin.snapTargets, event.ctrlKey || event.metaKey);
        moveOrigin.dx = snapped.dx; moveOrigin.dy = snapped.dy; moveOrigin.guides = snapped.guides;
        if (moveOrigin.axisLock === "x") { moveOrigin.dy = 0; moveOrigin.guides = { x: snapped.guides?.x }; }
        else if (moveOrigin.axisLock === "y") { moveOrigin.dx = 0; moveOrigin.guides = { y: snapped.guides?.y }; }
        scheduleCanvasRender(); setDirty(true);
      }
      return;
    }
    if (!drawing) {
      const point = toWorld(event); const hit = tool() === "select" || readOnlyView() ? hitTest(point) : undefined;
      setHoveredIndex(hit);
      const target = hit === undefined ? undefined : elements()[hit];
      setNoteToggleHovered(target?.type === "group" && !!target.note && noteCollapseHit(target, point));
      return;
    }
    if (penEraserDrawing || tool() === "eraser") { eraseAtPoint(toWorld(event)); return; }
    if (activeDrawingTool === "pen") {
      const previousRevision = currentPointsRevision;
      if (event.pointerType === "pen") { event.preventDefault(); appendPenSamples(event); }
      else appendStrokeSample(event, toWorld(event));
      if (currentPointsRevision !== previousRevision) canvasRenderScheduler.schedulePreview();
      return;
    }
    const raw = toWorld(event); const port = activeDrawingTool === "line" || activeDrawingTool === "arrow" ? nearestBinding(elements(), raw, 18 / canvasState().zoom, item => !isElementHidden(item) && !isElementLocked(item)) : undefined;
    const activePreview = preview();
    const endpoint = activeDrawingTool === "line" || activeDrawingTool === "arrow"
      ? connectorPreviewEndpoint(activePreview?.start ?? raw, raw, port?.point, event.shiftKey)
      : { point: snap(raw) };
    setAttachmentHint(port?.point); setPreview((previous) => previous ? { ...previous, end: endpoint.point, alignmentGuide: endpoint.alignmentGuide } : undefined);
  }

  function moveElement(element: Element, dx: number, dy: number): Element {
    return translateElement(element, dx, dy, item => !isElementLocked(item));
  }

  function canMoveElement(element: Element): boolean {
    return !isElementLocked(element) && (element.type !== "group" || element.elements.every(canMoveElement));
  }

  function collectSnapTargets(indices: number[], before: Element[]) {
    const selected = new Set(indices);
    const moving = unionBounds(before.flatMap((element, index) => {
      if (!selected.has(index) || isElementHidden(element)) return [];
      return [elementBounds(element)];
    }));
    const x: CanvasSnapTarget[] = []; const y: CanvasSnapTarget[] = []; const spacingBoxes: Bounds[] = [];
    if (moving) {
      const margin = 120 / Math.max(.02, canvasState().zoom);
      const nearby = activeElementSpatialIndex.query({ x: moving.x - margin, y: moving.y - margin, w: moving.w + margin * 2, h: moving.h + margin * 2 });
      const center = { x: moving.x + moving.w / 2, y: moving.y + moving.h / 2 };
      const candidates = nearby.flatMap(index => {
        const element = before[index]; if (!element || selected.has(index) || isElementHidden(element)) return [];
        const box = elementBounds(element); const distance = Math.hypot(box.x + box.w / 2 - center.x, box.y + box.h / 2 - center.y);
        return [{ box, distance }];
      }).sort((left, right) => left.distance - right.distance).slice(0, 48);
      const seenX = new Set<number>(); const seenY = new Set<number>();
      for (const { box } of candidates) {
        spacingBoxes.push(box);
        const xValues = [box.x, box.x + box.w / 2, box.x + box.w]; const yValues = [box.y, box.y + box.h / 2, box.y + box.h];
        for (const [anchor, coordinate] of xValues.entries()) if (!seenX.has(coordinate)) { x.push({ coordinate, bounds: box, anchor: anchor as 0 | 1 | 2 }); seenX.add(coordinate); }
        for (const [anchor, coordinate] of yValues.entries()) if (!seenY.has(coordinate)) { y.push({ coordinate, bounds: box, anchor: anchor as 0 | 1 | 2 }); seenY.add(coordinate); }
      }
    }
    x.sort((left, right) => left.coordinate - right.coordinate); y.sort((left, right) => left.coordinate - right.coordinate);
    return { x, y, spacingBoxes };
  }

  function collectMoveTargets(indices: number[], before: Element[]) {
    const selected = new Set(indices); const targets = new Map<string, Element>();
    const visit = (element: Element) => { if (element.id) targets.set(element.id, element); if (element.type === "group") element.elements.forEach(visit); };
    for (let index = 0; index < before.length; index++) if (selected.has(index)) visit(before[index]);
    return targets;
  }

  function snapTranslation(indices: number[], before: Element[], dx: number, dy: number, snapTargets: { x: CanvasSnapTarget[]; y: CanvasSnapTarget[]; spacingBoxes?: Bounds[] }, bypass = false): { dx: number; dy: number; guides?: CanvasSnapGuides } {
    const selected = new Set(indices); const moving = unionBounds(before.flatMap((element, index) => {
      if (!selected.has(index) || isElementHidden(element)) return [];
      const bounds = elementGridBounds(element);
      return bounds ? [bounds] : [];
    }));
    const aligned = unionBounds(before.flatMap((element, index) => selected.has(index) && !isElementHidden(element) ? [elementBounds(element)] : []));
    if (!moving || !aligned) return { dx, dy };
    const left = aligned.x; const top = aligned.y; const right = aligned.x + aligned.w; const bottom = aligned.y + aligned.h;
    const movingX = [{ coordinate: left, anchor: 0 as const }, { coordinate: (left + right) / 2, anchor: 1 as const }, { coordinate: right, anchor: 2 as const }];
    const movingY = [{ coordinate: top, anchor: 0 as const }, { coordinate: (top + bottom) / 2, anchor: 1 as const }, { coordinate: bottom, anchor: 2 as const }];
    const threshold = 8 / canvasState().zoom;
    const closest = (targets: CanvasSnapTarget[], movingValues: { coordinate: number; anchor: 0 | 1 | 2 }[], delta: number) => {
      let best: { correction: number; target: CanvasSnapTarget; anchorRank: number; distance: number } | undefined;
      for (const source of movingValues) {
        const value = source.coordinate + delta; let low = 0; let high = targets.length;
        while (low < high) { const middle = (low + high) >>> 1; if (targets[middle].coordinate < value) low = middle + 1; else high = middle; }
        for (const index of [low - 1, low]) {
          if (index < 0 || index >= targets.length) continue;
          const target = targets[index]; const correction = target.coordinate - value;
          const anchorRank = source.anchor === 1 && target.anchor === 1 ? 0 : source.anchor === target.anchor ? 1 : source.anchor !== 1 && target.anchor !== 1 ? 2 : 3;
          const distance = Math.hypot(target.bounds.x + target.bounds.w / 2 - (aligned.x + aligned.w / 2), target.bounds.y + target.bounds.h / 2 - (aligned.y + aligned.h / 2));
          const isBetter = !best || anchorRank < best.anchorRank
            || anchorRank === best.anchorRank && (Math.abs(correction) < Math.abs(best.correction) - .0001
              || Math.abs(Math.abs(correction) - Math.abs(best.correction)) <= .0001 && distance < best.distance);
          if (Math.abs(correction) <= threshold && isBetter) best = { correction, target, anchorRank, distance };
        }
      }
      return best;
    };
    if (bypass) return { dx, dy };
    const objectX = snapToObjects() ? closest(snapTargets.x, movingX, dx) : undefined;
    const objectY = snapToObjects() ? closest(snapTargets.y, movingY, dy) : undefined;
    const findEqualGap = (axis: "x" | "y") => {
      if (!snapToObjects()) return undefined;
      const boxes = [...(snapTargets.spacingBoxes ?? [])].sort((left, right) => (axis === "x" ? left.x : left.y) - (axis === "x" ? right.x : right.y));
      const length = axis === "x" ? moving.w : moving.h;
      const movingStart = (axis === "x" ? moving.x : moving.y) + (axis === "x" ? dx : dy);
      const movingCrossStart = axis === "x" ? moving.y : moving.x;
      const movingCrossLength = axis === "x" ? moving.h : moving.w;
      let best: { correction: number; target: number } | undefined;
      for (let leftIndex = 0; leftIndex < boxes.length; leftIndex++) for (let rightIndex = leftIndex + 1; rightIndex < boxes.length; rightIndex++) {
        const left = boxes[leftIndex]; const right = boxes[rightIndex];
        const leftStart = axis === "x" ? left.x : left.y; const leftLength = axis === "x" ? left.w : left.h;
        const rightStart = axis === "x" ? right.x : right.y;
        const leftCrossStart = axis === "x" ? left.y : left.x; const leftCrossLength = axis === "x" ? left.h : left.w;
        const rightCrossStart = axis === "x" ? right.y : right.x; const rightCrossLength = axis === "x" ? right.h : right.w;
        const crossAligned = Math.abs((leftCrossStart + leftCrossLength / 2) - (movingCrossStart + movingCrossLength / 2)) <= Math.max(16 / canvasState().zoom, Math.min(leftCrossLength, movingCrossLength) * .5)
          && Math.abs((rightCrossStart + rightCrossLength / 2) - (movingCrossStart + movingCrossLength / 2)) <= Math.max(16 / canvasState().zoom, Math.min(rightCrossLength, movingCrossLength) * .5);
        const gapStart = leftStart + leftLength; const gapEnd = rightStart;
        if (!crossAligned || gapEnd - gapStart < length) continue;
        const target = gapStart + (gapEnd - gapStart - length) / 2;
        const correction = target - movingStart;
        if (Math.abs(correction) <= threshold && (!best || Math.abs(correction) < Math.abs(best.correction))) best = { correction, target };
      }
      return best;
    };
    const spacingX = findEqualGap("x"); const spacingY = findEqualGap("y");
    const gridEnabled = snapToGrid();
    let gridX: number | undefined; let gridY: number | undefined;
    if (gridEnabled) {
      const style = whiteboardStyle();
      const snapped = snapCanvasPoint({ x: moving.x + dx, y: moving.y + dy }, true, style, GRID_SIZE);
      gridX = snapped.x - (moving.x + dx); gridY = snapped.y - (moving.y + dy);
    }
    // A nearby object alignment is the strongest snap; the active grid is used when no guide target is close.
    const objectCorrectionX = objectX?.correction;
    const objectCorrectionY = objectY?.correction;
    const objectOrSpaceX = spacingX && (!objectCorrectionX || Math.abs(spacingX.correction) < Math.abs(objectCorrectionX)) ? spacingX : objectCorrectionX !== undefined ? { correction: objectCorrectionX, target: objectX!.target.coordinate } : undefined;
    const objectOrSpaceY = spacingY && (!objectCorrectionY || Math.abs(spacingY.correction) < Math.abs(objectCorrectionY)) ? spacingY : objectCorrectionY !== undefined ? { correction: objectCorrectionY, target: objectY!.target.coordinate } : undefined;
    const correctionX = objectOrSpaceX?.correction ?? gridX ?? 0;
    const correctionY = objectOrSpaceY?.correction ?? gridY ?? 0;
    const moveStepX = snapMovesToPixel() && !objectOrSpaceX ? Math.round(moving.x + dx) - (moving.x + dx) : 0;
    const moveStepY = snapMovesToPixel() && !objectOrSpaceY ? Math.round(moving.y + dy) - (moving.y + dy) : 0;
    const finalDx = dx + correctionX + (!objectOrSpaceX && gridX === undefined ? moveStepX : 0);
    const finalDy = dy + correctionY + (!objectOrSpaceY && gridY === undefined ? moveStepY : 0);
    const movingAfter = { ...aligned, x: aligned.x + finalDx, y: aligned.y + finalDy };
    const guideX = objectCorrectionX !== undefined && (!spacingX || Math.abs(objectCorrectionX) <= Math.abs(spacingX.correction)) && objectX
      ? { coordinate: objectX.target.coordinate, moving: movingAfter, reference: objectX.target.bounds } : undefined;
    const guideY = objectCorrectionY !== undefined && (!spacingY || Math.abs(objectCorrectionY) <= Math.abs(spacingY.correction)) && objectY
      ? { coordinate: objectY.target.coordinate, moving: movingAfter, reference: objectY.target.bounds } : undefined;
    const distances: import("./model").CanvasDistanceGuide[] = [];
    if (snapToObjects() && (guideX || guideY)) {
      const mAfter = movingAfter;
      const mCx = mAfter.x + mAfter.w / 2; const mCy = mAfter.y + mAfter.h / 2;
      for (const { box } of (snapTargets.spacingBoxes ?? []).map(b => ({ box: b }))) {
        const bCx = box.x + box.w / 2; const bCy = box.y + box.h / 2;
        if (Math.hypot(bCx - mCx, bCy - mCy) > 600 / Math.max(.02, canvasState().zoom)) continue;
        const gapLeft = box.x - (mAfter.x + mAfter.w);
        const gapRight = mAfter.x - (box.x + box.w);
        const gapTop = box.y - (mAfter.y + mAfter.h);
        const gapBottom = mAfter.y - (box.y + box.h);
        const yOverlap = Math.min(mAfter.y + mAfter.h, box.y + box.h) - Math.max(mAfter.y, box.y);
        const xOverlap = Math.min(mAfter.x + mAfter.w, box.x + box.w) - Math.max(mAfter.x, box.x);
        if (yOverlap > 0) {
          const crossY = Math.max(mAfter.y, box.y) + Math.min(yOverlap, mAfter.h, box.h) / 2;
          if (gapLeft > 1) distances.push({ axis: "x", movingEdge: mAfter.x + mAfter.w, referenceEdge: box.x, cross: crossY, gap: gapLeft });
          else if (gapRight > 1) distances.push({ axis: "x", movingEdge: mAfter.x, referenceEdge: box.x + box.w, cross: crossY, gap: gapRight });
        }
        if (xOverlap > 0) {
          const crossX = Math.max(mAfter.x, box.x) + Math.min(xOverlap, mAfter.w, box.w) / 2;
          if (gapTop > 1) distances.push({ axis: "y", movingEdge: mAfter.y + mAfter.h, referenceEdge: box.y, cross: crossX, gap: gapTop });
          else if (gapBottom > 1) distances.push({ axis: "y", movingEdge: mAfter.y, referenceEdge: box.y + box.h, cross: crossX, gap: gapBottom });
        }
      }
    }
    return { dx: finalDx, dy: finalDy, guides: { x: guideX, y: guideY, distances: distances.length ? distances.slice(0, 6) : undefined } };
  }

  function hitInterior(point: Point): number | undefined {
    const context = canvas?.getContext("2d"); if (!context) return undefined;
    for (let index = elements().length - 1; index >= 0; index--) {
      const shape = elements()[index]; if (!isLabelShape(shape) || shape.hidden || shape.locked) continue;
      const cx = shape.x + shape.w / 2; const cy = shape.y + shape.h / 2; const angle = -(shape.rotation ?? 0) * Math.PI / 180;
      const local = { x: cx + (point.x - cx) * Math.cos(angle) - (point.y - cy) * Math.sin(angle), y: cy + (point.x - cx) * Math.sin(angle) + (point.y - cy) * Math.cos(angle) };
      context.save(); context.setTransform(1, 0, 0, 1, 0, 0); context.beginPath();
      if (shape.type === "svgPath") { try { const path = new Path2D(shape.pathData ?? ""); const px = (local.x - shape.x) * (shape.pathWidth ?? shape.w) / shape.w; const py = (local.y - shape.y) * (shape.pathHeight ?? shape.h) / shape.h; const inside = !!shape.fillColor && context.isPointInPath(path, px, py, shape.fillRule ?? "nonzero"); context.restore(); if (inside) return index; continue; } catch { context.restore(); continue; } }
      const shapePath = shapePathObject(shape);
      const inside = shapePath ? context.isPointInPath(shapePath, local.x, local.y, shapeFillRule(shape)) : false;
      context.restore(); if (inside) return index;
    }
    return undefined;
  }

  function updatePropertyForIndex(index: number, value: string) {
    const before = cloneElements(elements()); setElements((items) => items.map((element, current) => current === index && (element.type === "rectangle" || element.type === "circle" || element.type === "diamond" || element.type === "triangle" || element.type === "flowchart" || element.type === "svgPath") ? { ...element, fillColor: value, fillOpacity: 1 } : element)); pushUndo(before); setDirty(true);
  }

  function eraseAtPoint(point: Point) {
    const hit = hitTest(point, eraserSize()); if (hit === undefined) return;
    const before = cloneElements(elements()); setElements((items) => items.filter((_, index) => index !== hit)); setSelectedIndices((indices) => indices.filter((index) => index !== hit).map((index) => index > hit ? index - 1 : index)); pushUndo(before); setDirty(true);
  }

  function pointerCancel(event: PointerEvent) {
    if (activePenPointerId !== undefined && event.pointerType !== "touch" && event.pointerId !== activePenPointerId) return;
    if (ignoredTouchPointers.delete(event.pointerId) || event.pointerType === "touch" && !touchPointers.has(event.pointerId)) return;
    if (event.pointerType === "pen" && activePenPointerId === event.pointerId) activePenPointerId = undefined;
    touchPointers.clear(); touchGesture = undefined;
    cancelCanvasInteraction();
  }

  function pointerLostCapture(event: PointerEvent) {
    if (event.pointerType === "pen" && activePenPointerId === event.pointerId || event.pointerType === "touch" && touchPointers.has(event.pointerId)) pointerCancel(event);
  }

  function pointerUp(event: PointerEvent) {
    
    if (measureOrigin) { measureOrigin = undefined; return; }
    if (pathNodeOrigin) { finishPathNodeEdit(); return; }
    if (activePenPointerId !== undefined && event.pointerType !== "touch" && event.pointerId !== activePenPointerId) return;
    if (ignoredTouchPointers.delete(event.pointerId) || event.pointerType === "touch" && !touchPointers.has(event.pointerId)) return;
    if (event.pointerType === "pen" && activePenPointerId === event.pointerId) activePenPointerId = undefined;
    if (event.pointerType === "touch") {
      touchPointers.delete(event.pointerId);
      if (touchGesture) {
        if (touchPointers.size < 2) { touchGesture = undefined; setIsPanning(false); }
        else startTouchGesture(event);
        return;
      }
    }
    setAttachmentHint(undefined);
    if (panOrigin) { panOrigin = undefined; setIsPanning(false); return; }
    if (marqueeOrigin) {
      const activeMarquee = marquee();
      if (activeMarquee && marqueeOrigin.moved && marqueeOrigin.lasso && marqueeOrigin.cropIndex === undefined) {
        const picked = lassoSelectIndices(elements(), marqueeOrigin.lasso, item => !isElementHidden(item) && !isElementLocked(item));
        setSelectedIndices(marqueeOrigin.additive ? [...new Set([...selectedIndices(), ...picked])] : picked);
        setSidebarTab("properties");
        marqueeOrigin = undefined; setMarquee(undefined); return;
      }
      if (activeMarquee && marqueeOrigin.moved) {
        const box = { x: Math.min(activeMarquee.start.x, activeMarquee.end.x), y: Math.min(activeMarquee.start.y, activeMarquee.end.y), w: Math.abs(activeMarquee.end.x - activeMarquee.start.x), h: Math.abs(activeMarquee.end.y - activeMarquee.start.y) };
        setExportMarqueeRegion(box);
        if (marqueeOrigin.cropIndex !== undefined) {
          const index = marqueeOrigin.cropIndex; const image = elements()[index]; const bitmap = image?.type === "image" ? imageCache.get(image.dataUrl) : undefined;
          if (image?.type === "image" && bitmap?.naturalWidth && box.w > 2 && box.h > 2) {
            const sourceX = image.cropX ?? 0; const sourceY = image.cropY ?? 0; const sourceW = image.cropW ?? bitmap.naturalWidth; const sourceH = image.cropH ?? bitmap.naturalHeight;
            const left = Math.max(image.x, box.x); const top = Math.max(image.y, box.y); const right = Math.min(image.x + image.w, box.x + box.w); const bottom = Math.min(image.y + image.h, box.y + box.h);
            if (right > left && bottom > top) { const before = cloneElements(elements()); const sx = sourceX + (left - image.x) / image.w * sourceW; const sy = sourceY + (top - image.y) / image.h * sourceH; const sw = (right - left) / image.w * sourceW; const sh = (bottom - top) / image.h * sourceH; setElements((items) => items.map((element, current) => current === index && element.type === "image" ? { ...element, x: left, y: top, w: right - left, h: bottom - top, cropX: sx, cropY: sy, cropW: sw, cropH: sh } : element)); pushUndo(before); setDirty(true); }
          }
          marqueeOrigin = undefined; setMarquee(undefined); return;
        }
        const overlaps: number[] = [];
        elements().forEach((element, index) => {
          if (isElementHidden(element) || isElementLocked(element)) return;
          const bounds = elementBounds(element);
          if (bounds.x >= box.x && bounds.y >= box.y && bounds.x + bounds.w <= box.x + box.w && bounds.y + bounds.h <= box.y + box.h) overlaps.push(index);
        });
        setSelectedIndices(marqueeOrigin.additive ? [...new Set([...selectedIndices(), ...overlaps])] : overlaps);
        setSidebarTab("properties");
      }
      marqueeOrigin = undefined; setMarquee(undefined); return;
    }
    if (labelMoveOrigin) {
      const origin = labelMoveOrigin;
      if (origin.moved) { setElements(elements()); pushUndo(origin.before); }
      labelMoveOrigin = undefined; scheduleCanvasRender(); return;
    }
    if (resizeOrigin) {
      const origin = resizeOrigin;
      if (origin.moved) {
        const pointerPoint = resizePointerPoint(origin, toWorld(event)); const freeResize = event.ctrlKey || event.metaKey || event.shiftKey;
        origin.bypassSnap = freeResize; origin.endpointGuide = undefined;
        const snapped = isConnector(origin.original) || origin.handle.startsWith("shape:") ? { point: pointerPoint } : snapResizePoint(origin.original, origin.handle, origin.start, pointerPoint, freeResize);
        origin.guides = snapped.guides;
        queueResizePreview(origin, snapped.point, !freeResize && !!origin.original.aspectLocked);
      }
      flushResizePreview();
      if (origin.moved) {
        const preview = elements()[origin.index];
        const previewData = preview?.type === "group" ? groupResizePreviewData.get(preview) : undefined;
        if (previewData?.original === origin.original) {
          const resized = resizeContainerWithChildren(previewData.original, previewData.target);
          setElements(replaceElementAtIndex(origin.before, origin.index, resized));
        } else setElements(elements());
        pushUndo(origin.before);
      }
      resizeOrigin = undefined;
      return;
    }
    if (moveOrigin) {
      const origin = moveOrigin;
      if (origin.moved) {
        const selected = new Set(origin.indices);
        setElements(origin.before.map((element, index) => selected.has(index) ? moveElement(element, origin.dx, origin.dy) : element));
        pushUndo(origin.before);
      }
      moveOrigin = undefined; scheduleCanvasRender(); return;
    }
    if (!drawing) return;
    if (penEraserDrawing) { penEraserDrawing = false; drawing = false; return; }
    if (tool() === "eraser") { drawing = false; return; }
    if (activeDrawingTool === "pen") {
      if (event.pointerType === "pen") event.preventDefault();
      if (event.pointerType === "pen") appendPenSamples(event, false);
      const end = toWorld(event); const last = currentPoints[currentPoints.length - 1];
      const minDistance = event.pointerType === "pen" ? .01 : .05;
      if (last && Math.hypot(end.x - last.x, end.y - last.y) * canvasState().zoom >= minDistance) {
        appendStrokePoint(tool() === "pen" ? { ...end, pressure: last.pressure, tiltX: last.tiltX, tiltY: last.tiltY, orientation: last.orientation } : end);
      }
    }
    if (activeDrawingTool === "line" || activeDrawingTool === "arrow") {
      const raw = toWorld(event); const port = nearestBinding(elements(), raw, 18 / canvasState().zoom, item => !isElementHidden(item) && !isElementLocked(item));
      const start = preview()?.start ?? raw; const endpoint = connectorPreviewEndpoint(start, raw, port?.point, event.shiftKey);
      setAttachmentHint(port?.point); setPreview(previous => previous ? { ...previous, end: endpoint.point, alignmentGuide: endpoint.alignmentGuide } : undefined);
    }
    drawing = false; const activePreview = preview();
    if (tool() === "laser") {
      if (activePreview && currentPoints.length) {
        setLaserTrail({ points: [...currentPoints], opacity: 1 });
        window.clearInterval(laserTimer);
        const startedAt = Date.now();
        laserTimer = window.setInterval(() => setLaserTrail((trail) => {
          if (!trail) return undefined;
          const opacity = 1 - (Date.now() - startedAt) / laserFadeDuration();
          if (opacity <= 0) { window.clearInterval(laserTimer); laserTimer = undefined; return undefined; }
          return { ...trail, opacity };
        }), 32);
      }
      currentPoints = []; strokePointLimitReached = false; setPreview(undefined); return;
    }
    if (activePreview) {
      const item: Element = activePreview.type === "pen"
        ? { type: "freehand", points: currentPoints, color: activePreview.color, thickness: activePreview.thickness, opacity: activePreview.opacity }
        : { type: activePreview.type, x: activePreview.start.x, y: activePreview.start.y, w: activePreview.end.x - activePreview.start.x, h: activePreview.end.y - activePreview.start.y, color: activePreview.color, thickness: activePreview.thickness, lineStyle: lineStyle(), edgeStyle: edgeStyle(), cornerRadius: cornerRadius(), flowchartShape: activePreview.type === "flowchart" ? activePreview.flowchartShape : undefined, lineRoute: activePreview.type === "line" ? activePreview.lineRoute : undefined, arrowRoute: activePreview.type === "arrow" ? activePreview.arrowRoute : undefined, ...(fillEnabled() && (activePreview.type === "rectangle" || activePreview.type === "circle" || activePreview.type === "diamond" || activePreview.type === "triangle" || activePreview.type === "flowchart") ? { fillColor: fillColor(), fillOpacity: fillOpacity() } : {}), ...(activePreview.type === "line" ? { startHead: defaultLineStartHead(), endHead: defaultLineEndHead() } : {}), ...(activePreview.type === "arrow" ? { startHead: defaultStartHead(), endHead: defaultEndHead(), ...(activePreview.arrowRoute === "forked" ? { forkUpper: { endHead: defaultForkUpperHead() }, forkLower: { endHead: defaultForkLowerHead() } } : {}) } : {}) } as ShapeElement;
      const valid = activePreview.type === "pen" ? currentPoints.length > 0 : Math.hypot(activePreview.end.x - activePreview.start.x, activePreview.end.y - activePreview.start.y) > 1;
      if (item.type === "rectangle" || item.type === "circle" || item.type === "diamond" || item.type === "triangle" || item.type === "flowchart" || item.type === "svgPath") {
        if (Math.abs(item.w) < 25) item.w = Math.sign(item.w || 1) * 25;
        if (Math.abs(item.h) < 25) item.h = Math.sign(item.h || 1) * 25;
      }
      if (isConnector(item)) {
        const connectorStart = activePreview.type === "pen" ? { x: item.x, y: item.y } : activePreview.start;
        const connectorEnd = activePreview.type === "pen" ? { x: item.x + item.w, y: item.y + item.h } : activePreview.end;
        item.startBinding = nearestBinding(elements(), connectorStart, 18 / canvasState().zoom, target => !isElementHidden(target) && !isElementLocked(target))?.binding;
        item.endBinding = nearestBinding(elements(), connectorEnd, 18 / canvasState().zoom, target => !isElementHidden(target) && !isElementLocked(target))?.binding;
        if (Math.hypot(item.w, item.h) < 25) {
          const finish = { x: item.x + item.w, y: item.y + item.h };
          const adjustedFinish = connectorEndpointMinimum(finish, { x: item.x, y: item.y }, item, "end");
          item.w = adjustedFinish.x - item.x; item.h = adjustedFinish.y - item.y;
          if (adjustedFinish !== finish) item.endBinding = undefined;
        }
        if (item.type === "arrow" && item.arrowRoute === "forked") {
          const fork = forkGeometry(item); const upper = nearestBinding(elements(), fork.upper, 18 / canvasState().zoom, target => !isElementHidden(target) && !isElementLocked(target)); const lower = nearestBinding(elements(), fork.lower, 18 / canvasState().zoom, target => !isElementHidden(target) && !isElementLocked(target));
          if (upper) item.forkUpper = { ...(item.forkUpper ?? {}), end: upper.point, endBinding: upper.binding };
          if (lower) item.forkLower = { ...(item.forkLower ?? {}), end: lower.point, endBinding: lower.binding };
        }
      }
      if (valid) {
        let createdNode: ShapeElement | undefined;
        if (isConnector(item) && item.startBinding && !item.endBinding && hitTest(activePreview.end) === undefined) {
          const nodeWidth = 128; const nodeHeight = 64; const nodeId = crypto.randomUUID();
          const node: ShapeElement = {
            type: "rectangle", id: nodeId, x: activePreview.end.x - nodeWidth / 2, y: activePreview.end.y - nodeHeight / 2,
            w: nodeWidth, h: nodeHeight, color: item.color, thickness: item.thickness, edgeStyle: "rounded",
            fillColor: theme() === "dark" ? "#252c38" : "#ffffff", fillOpacity: 1,
            label: { text: "New node", color: theme() === "dark" ? "#f1f5f9" : "#26313b", fontSize: 12, fontFamily: "sans", verticalAlign: "middle", textAlign: "center", listType: "none" },
          };
          const target = nearestBinding([node], activePreview.end, 1000);
          if (target) {
            item.endBinding = target.binding; item.w = target.point.x - item.x; item.h = target.point.y - item.y; createdNode = node;
          }
        }
        const newIndex = elements().length + (createdNode ? 1 : 0);
        // Appending a stroke preserves existing immutable elements. Reuse them
        // for undo instead of serializing every previous point on pen-up.
        pushUndo(item.type === "freehand" ? elements() : cloneElements(elements()));
        setElements(items => createdNode ? [...items, createdNode, item] : [...items, item]); setDirty(true);
        if (isConnector(item)) { setSelectedIndices([newIndex]); setSidebarTab("properties"); }
      }
    }
    currentPoints = []; strokePointLimitReached = false; setPreview(undefined);
  }

  const tools: { value: Tool; label: string; key: string; path: string }[] = [
    { value: "select", label: "Select", key: "V", path: "M5 3l14 11-7 .8-3 6z" },
    { value: "pan", label: "Hand / Pan", key: "Space", path: "M8 11V5a1.5 1.5 0 0 1 3 0v5-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v5c0 5-3 8-8 8h-1c-3 0-5-2-6-4l-2-4a1.5 1.5 0 0 1 2.5-1.5L8 15" },
    { value: "pen", label: "Pen", key: "P", path: "M4 20l4.5-1 10.8-10.8a2.2 2.2 0 0 0-3.1-3.1L5.4 15.9 4 20zM14.8 6.3l3 3" },
    { value: "laser", label: "Laser pointer", key: "Y", path: "M5 19 17 7m-8 0 8 0 0 8M5 5l1 1M19 19l-1-1" },
    { value: "line", label: "Line", key: "L", path: "M4 20L20 4" },
    { value: "arrow", label: "Arrow", key: "A", path: "M4 20 20 4m-11 0h11v11" },
    ...BASIC_SHAPES.map(shape => ({ ...shape, key: ({ rectangle: "R", circle: "C", diamond: "D", triangle: "N" } as const)[shape.value] })),
    { value: "flowchart", label: "Flowchart shapes", key: "F", path: "M4 4h6v6H4zM14 4h6v6h-6zM9 14l4 0 3 3-3 3H9l-3-3z" },
    { value: "text", label: "Text", key: "T", path: "M5 6h14M12 6v13M8 19h8" },
    { value: "bucket", label: "Fill bucket", key: "B", path: "M4 14l6-6 8 8-6 6H4zM10 8l3-3 8 8-3 3M18 19h.01" },
    { value: "eraser", label: "Eraser", key: "E", path: "M3 14l9-10 9 9-8 8H7zM12 18l5-5" },
    { value: "crop", label: "Crop image", key: "X", path: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h8v8H8z" },
  ];
  const shortcutIdByTool: Partial<Record<Tool, WindowsShortcutId>> = {
    select: "selectTool", pen: "penTool", laser: "laserTool", line: "lineTool", arrow: "arrowTool",
    rectangle: "rectangleTool", circle: "circleTool", diamond: "diamondTool", triangle: "triangleTool",
    flowchart: "flowchartTool", text: "textTool", bucket: "bucketTool", eraser: "eraserTool", crop: "cropTool",
  };
  const toolGroups: { id: string; label: string; tools: ToolbarItem[] }[] = readOnlyView() ? [
    { id: "laser", label: "Laser pointer", tools: ["laser"] },
  ] : [
    { id: "navigation", label: "Navigation", tools: ["select", "lasso", "pan"] },
    { id: "pen", label: "Pen", tools: ["pen"] },
    { id: "paint-brushes", label: "Paint brushes", tools: ["paintBrushes"] },
    { id: "erase", label: "Erase", tools: ["eraser"] },
    { id: "laser", label: "Laser pointer", tools: ["laser"] },
    { id: "connectors", label: "Connectors", tools: ["line", "arrow"] },
    { id: "shapes", label: "Shapes", tools: ["rectangle", "circle", "diamond", "flowchart"] },
    { id: "content", label: "Text and image tools", tools: ["text", "image", "bucket", "crop"] },
    { id: "code-data", label: "Live diagram editor", tools: ["codeData"] },
    { id: "precision", label: "Precision tools", tools: ["measure", "pathEdit", "frame"] },
  ];
  const organizerItems = (values: ToolbarItem[]) => values.map(value => ({ value, label: value === "paintBrushes" ? "Paint brushes" : tools.find(item => item.value === value)?.label ?? ({ lasso: "Lasso select", measure: "Measure distance", pathEdit: "Edit selected path nodes", frame: "Create frame from selection", codeData: "Live diagram editor" } as const)[value as "measure" | "pathEdit" | "frame" | "codeData"] ?? value, canTransfer: value !== "eraser" }));
  const whiteboardToolbarItems = new Set<ToolbarItem>(["select", "pen", "paintBrushes", "eraser", "line", "arrow", "rectangle", "circle", "flowchart", "text", "frame"]);
  const visibleToolbarOrder = () => whiteboardMode() ? toolbarOrder().filter(value => whiteboardToolbarItems.has(value)) : toolbarOrder();
  const visibleMoreToolsOrder = () => whiteboardMode()
    ? [...moreToolsOrder(), ...toolbarOrder().filter(value => !whiteboardToolbarItems.has(value) && !moreToolsOrder().includes(value))]
    : moreToolsOrder();
  const orderedToolbarEntries = (): OrderedToolbarEntry[] => {
    const entries: OrderedToolbarEntry[] = [];
    for (const value of visibleToolbarOrder()) {
      const definition = toolGroups.find(group => group.tools.includes(value));
      if (!definition) continue;
      const previous = entries[entries.length - 1];
      if (previous?.id === definition.id) previous.tools.push(value);
      else entries.push({ ...definition, tools: [value] });
    }
    return entries;
  };
  const swatches = () => ["#252525", "#e76b62", "#6b91c9", "#74a582", "#d8a448", "#a581bb", "#e5915b"];
  const inspectorColorControl = (label: string, value: () => string, onChange: (color: string) => void) => <div class="property-label inspector-color-control">
    <span>{label}</span>
    <div class="quick-style-popover quick-color-popover inspector-inline-color-popover" role="group" aria-label={`${label} colors`}>
      <div class="quick-style-swatches">
        {swatches().map(swatch => <button type="button" class={`color-swatch ${value() === swatch ? "active" : ""}`} style={{ background: swatch }} aria-label={`${label}: ${swatch}`} aria-pressed={value() === swatch} title={swatch} disabled={boardLocked()} onClick={() => onChange(swatch)} />)}
        <label class="custom-color-swatch" title={`Custom ${label.toLowerCase()}`}><input aria-label={`Custom ${label.toLowerCase()}`} type="color" value={value()} disabled={boardLocked()} onInput={event => onChange(event.currentTarget.value)} /></label>
      </div>
    </div>
  </div>;
  const windowsShortcutReference: [string, string][] = [["Space", "Hold to pan"], ["Esc", "Pan tool and clear selection"], ["Ctrl + C / X / V", "Copy / cut / paste"], ["Delete / Backspace", "Delete selection"], ["Arrow keys", "Nudge selection by 1 px"], ["Shift + Arrow", "Nudge selection by 10 px"], ["F1", "Open Keyboard shortcuts"]];
  const updateTextDraft = (value: string) => setTextDraft((draft) => draft ? { ...draft, value } : undefined);
  function finishSelectedNoteCardEdit() {
    if (selectedNoteCardEditTimer !== undefined) window.clearTimeout(selectedNoteCardEditTimer);
    selectedNoteCardEditTimer = undefined;
    const edit = selectedNoteCardEdit; selectedNoteCardEdit = undefined;
    if (edit?.changed) pushUndo(edit.before);
  }
  function setSelectedNoteFontSize(size: number) {
    if (!Number.isFinite(size)) return;
    const bounded = Math.max(8, Math.min(32, Math.round(size)));
    if (noteEditor()) { rememberFontSize(bounded); setNoteEditor(draft => draft ? { ...draft, fontSize: bounded } : draft); return; }
    const index = primarySelection(); const previous = index === undefined ? undefined : elements()[index];
    if (previous?.type !== "group" || !previous.note || previous.locked || boardLocked()) return;
    rememberFontSize(bounded);
    const bounds = elementBounds(previous); const before = cloneElements(elements());
    const rebuilt = buildNoteGroup(bounds.x, bounds.y, previous.note.kind, previous.note.content, { width: previous.note.width ?? bounds.w, height: previous.note.height ?? bounds.h, fontSize: bounded, title: previous.note.title, collapsed: previous.note.collapsed, scrollY: previous.note.scrollY, checklistItems: previous.note.checklist?.items });
    const replacement: Element = { ...rebuilt, ...previous, note: rebuilt.note, elements: rebuilt.elements.map((child, childIndex) => previous.elements[childIndex]?.id ? { ...child, id: previous.elements[childIndex].id } as Element : child) };
    setElements(items => items.map((item, current) => current === index ? replacement : item)); pushUndo(before); setDirty(true);
  }
  const adjustQuickFont = (delta: number) => {
    if (noteEditor() || selectedNoteCard()) { setSelectedNoteFontSize(quickCardFontSize() + delta); return; }
    setTextFormat("fontSize", Math.max(8, Math.min(160, (selectedText()?.fontSize ?? defaultFontSize()) + delta)));
  };
  const setTextFormat = (property: "bold" | "italic" | "underline" | "textAlign" | "listType" | "fontSize" | "fontFamily" | "color", value: boolean | string | number) => {
    if (boardLocked() || readOnlyView() || focusedElement()?.locked) return;
    if (property === "fontSize" && (!Number.isFinite(Number(value)) || Number(value) < 8 || Number(value) > 160)) return;
    if (property === "fontSize") value = Math.round(Number(value));
    if (property === "fontSize" && (noteEditor() || selectedNoteCard())) { setSelectedNoteFontSize(Number(value)); return; }
    
    
    if (textDraft()) {
      if (property === "fontSize") value = rememberFontSize(Number(value));
      setTextDraft(draft => draft ? { ...draft, [property]: value } : draft);
      return;
    }
    if (property === "fontSize") value = rememberFontSize(Number(value));
    if (selectedText()) updateProperty(property === "color" ? "textColor" : property, value);
    else {
      if (property === "bold") setDefaultBold(Boolean(value)); else if (property === "italic") setDefaultItalic(Boolean(value)); else if (property === "underline") setDefaultUnderline(Boolean(value));
      else if (property === "textAlign") setDefaultTextAlign(value as "left" | "center" | "right"); else if (property === "listType") setDefaultListType(value as "none" | "bullet" | "number");
      else if (property === "fontSize") setDefaultFontSize(Number(value)); else if (property === "fontFamily") setDefaultFontFamily(value as FontFamily); else if (property === "color") setColor(String(value));
    }
    setTextDraft((draft) => draft ? { ...draft, [property]: value } : undefined);
  };
  const closeSystemMenu = (action: () => void) => { if (menu) menu.open = false; if (importExportMenu) importExportMenu.open = false; if (viewMenu) viewMenu.open = false; if (helpMenu) helpMenu.open = false; action(); };
  const showToolOptions = (value: Tool | "paintBrushes") => { setMoreToolsOpen(false); setOpenToolOptions(value); };
  const closeToolOptions = () => setOpenToolOptions(undefined);

  const alignDesktopMenuPopover = (details?: HTMLDetailsElement) => {
    if (!details || !details.open) return;
    requestAnimationFrame(() => {
      if (!details.isConnected || !details.open) return;
      const anchor = details.querySelector<HTMLElement>("summary");
      const panel = details.querySelector<HTMLElement>(".system-menu-popover");
      if (!anchor || !panel) return;
      const visualViewport = window.visualViewport;
      const viewportLeft = visualViewport?.offsetLeft ?? 0;
      const viewportTop = visualViewport?.offsetTop ?? 0;
      const viewportWidth = visualViewport?.width ?? window.innerWidth;
      const viewportHeight = visualViewport?.height ?? window.innerHeight;
      const anchorRect = anchor.getBoundingClientRect();
      const uiScale = Math.max(0.5, interfaceScale());
      const edge = 8;
      const maxWidth = Math.max(0, viewportWidth - edge * 2);
      panel.style.setProperty("position", "fixed");
      panel.style.setProperty("z-index", "1800");
      panel.style.setProperty("box-sizing", "border-box");
      panel.style.setProperty("right", "auto");
      panel.style.setProperty("bottom", "auto");
      const preferredWidth = panel.classList.contains("view-settings-popover") ? 520
        : panel.classList.contains("app-settings-popover") ? 380 : 300;
      const preferredHeight = panel.classList.contains("app-settings-popover") ? 560 : 720;
      panel.style.setProperty("width", `${Math.min(preferredWidth, maxWidth) / uiScale}px`);
      panel.style.setProperty("max-width", `${maxWidth / uiScale}px`);
      panel.style.setProperty("max-height", `${Math.min(preferredHeight, Math.max(0, viewportHeight - edge * 2)) / uiScale}px`);
      panel.style.setProperty("overflow-y", "auto");
      panel.style.setProperty("margin", "0");
      panel.style.setProperty("transform", "none");
      const panelWidth = Math.min(panel.getBoundingClientRect().width || Math.min(preferredWidth, maxWidth), maxWidth);
      const naturalHeight = Math.min(panel.getBoundingClientRect().height || preferredHeight, preferredHeight, viewportHeight - edge * 2);
      const availableBelow = Math.max(0, viewportTop + viewportHeight - anchorRect.bottom - 6 - edge);
      const availableAbove = Math.max(0, anchorRect.top - viewportTop - 6 - edge);
      const opensBelow = availableBelow >= naturalHeight || availableBelow >= availableAbove;
      const availableHeight = Math.max(80, Math.min(viewportHeight - edge * 2, opensBelow ? availableBelow : availableAbove));
      panel.style.setProperty("max-height", `${availableHeight / uiScale}px`);
      const panelHeight = Math.min(panel.getBoundingClientRect().height || availableHeight, availableHeight);
      const maxTop = Math.max(viewportTop + edge, viewportTop + viewportHeight - panelHeight - edge);
      const top = Math.max(viewportTop + edge, Math.min(opensBelow ? anchorRect.bottom + 6 : anchorRect.top - panelHeight - 6, maxTop));
      const inset = viewportLeft + edge;
      const maxLeft = Math.max(inset, viewportLeft + viewportWidth - panelWidth - edge);
      const left = Math.max(inset, Math.min(anchorRect.left, maxLeft));
      panel.style.setProperty("left", `${left / uiScale}px`);
      panel.style.setProperty("top", `${top / uiScale}px`);
    });
  };
  const alignViewSettingsPopover = () => {
    requestAnimationFrame(() => {
      const panel = viewMenu?.querySelector<HTMLElement>(".view-settings-popover");
      if (!panel || !viewMenu?.open) return;
      alignDesktopMenuPopover(viewMenu);
    });
  };
  const keepOnlyActiveMenuOpen = (active?: HTMLDetailsElement) => {
    if (!active?.open) return;
    document.querySelectorAll<HTMLDetailsElement>(OPEN_POPOVER_DETAILS_SELECTOR).forEach(details => {
      if (details !== active) details.open = false;
    });
  };
  const onAppSettingsMenuToggle = () => {
    keepOnlyActiveMenuOpen(appSettingsMenu);
    alignDesktopMenuPopover(appSettingsMenu);
  };
  const onViewMenuToggle = () => {
    keepOnlyActiveMenuOpen(viewMenu);
    alignViewSettingsPopover();
  };
  const toggleWindowsFullscreen = async (enabled = !windowsFullscreenMode()) => {
    if (!isWindowsPlatform() || !activePath() || enabled === windowsFullscreenMode()) return;
    if (enabled) {
      if (presentationMode()) await togglePresentationMode(false);
      commitTextDraft(); closeToolOptions(); setLayerPanelOpen(false); setQuickStylePopover(undefined);
 setCommandPaletteOpen(false); setShortcutDialogOpen(false);
      document.querySelectorAll<HTMLDetailsElement>(OPEN_POPOVER_DETAILS_SELECTOR).forEach(detail => detail.open = false);
      setWindowsFullscreenMode(true);
      if (isTauri()) {
        try {
          const appWindow = getCurrentWindow();
          windowsFocusWasFullscreen = await appWindow.isFullscreen();
          if (!windowsFocusWasFullscreen) await appWindow.setFullscreen(true);
          return;
        } catch { windowsFocusWasFullscreen = false; }
      }
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        try { await document.documentElement.requestFullscreen(); windowsFocusUsedDocumentFullscreen = true; }
        catch { windowsFocusUsedDocumentFullscreen = false; }
      }
      return;
    }
    setWindowsFullscreenMode(false);
    if (windowsFocusUsedDocumentFullscreen && document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch { /* The canvas focus view still exits. */ }
    } else if (isTauri() && !windowsFocusWasFullscreen) {
      try { await getCurrentWindow().setFullscreen(false); } catch { /* The canvas focus view still exits. */ }
    }
    windowsFocusWasFullscreen = false; windowsFocusUsedDocumentFullscreen = false;
  };
  const activateTool = (next: Tool) => { if (readOnlyView()) { setTool("laser"); return; } commitTextDraft(); setQuickStylePopover(undefined); closeToolOptions(); if (next === "text") setTextMode("text"); const switchFromBrush = next === "pen" && tool() === "pen" && brushMode() !== "fine"; const lassoToBox = next === "select" && tool() === "select" && selectionMode() === "lasso"; const chosen = switchFromBrush ? "pen" : lassoToBox ? "select" : tool() === next ? "pan" : next; if (next === "pen" && chosen === "pen") setBrushMode("fine"); setTool(chosen); if (chosen === "select") { setSelectionMode("box"); setStyleMenuMode("quick"); } if (chosen !== "select" && chosen !== "pan") { setSelectedIndices([]); setSidebarTab("properties"); } };
  function activateLassoTool() {
    if (readOnlyView()) { setTool("laser"); return; }
    commitTextDraft(); setQuickStylePopover(undefined); closeToolOptions();
    setTool("select"); setSelectionMode("lasso"); setStyleMenuMode("quick");
  }
  const penBrushChoices: { value: BrushMode; label: string; path: string }[] = [
    { value: "fine", label: "Pen", path: "m5 19 13-14M4 21h16" },
    { value: "pencil", label: "Pencil", path: "m5 19 11-11 3 3L8 22H5zm10-13 2-2 4 4-2 2" },
    { value: "brush", label: "Soft brush", path: "M5 18c4 0 3-8 8-8 4 0 4 4 7 4m-15 4h14M15 5l3 3" },
    { value: "marker", label: "Marker", path: "M5 18 17 6l3 3L8 21H5zm9-9 3 3" },
    { value: "highlighter", label: "Highlighter", path: "M4 16 15 5l5 5-11 11H4zm4-2 5 5" },
    { value: "chalk", label: "Chalk", path: "M5 18 17 6m-8 12 2 2M4 21h16" },
  ];
  const paintBrushChoices = penBrushChoices.filter(brush => brush.value !== "fine");
  const renderPaintBrushesTool = () => {
    const selectedBrush = paintBrushChoices.find(brush => brush.value === brushMode()) ?? paintBrushChoices[0];
    const active = () => tool() === "pen" && brushMode() !== "fine";
    const menuOpen = () => openToolOptions() === "paintBrushes";
    return <div class="tool-family paint-brushes-family" data-tool-popover="paintBrushes" classList={{ "options-open": menuOpen() }} onPointerEnter={event => { if (event.pointerType === "mouse") showToolOptions("paintBrushes"); }} onPointerLeave={event => { if (event.pointerType === "mouse") closeToolOptions(); }} onFocusOut={event => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) closeToolOptions(); }}>
      <button type="button" class={`tool-icon-button paint-brushes-button has-options ${active() ? "selected " : ""} `} data-toolbar-label="Brushes" title={active() ? `Paint brushes: ${selectedBrush.label}` : "Paint brushes"} aria-label={active() ? `Paint brushes, ${selectedBrush.label} selected` : "Paint brushes"} aria-pressed={active()} aria-haspopup="menu" aria-expanded={menuOpen()} onFocus={() => { showToolOptions("paintBrushes"); }} onClick={() => { commitTextDraft(); setQuickStylePopover(undefined); setBrushMode(selectedBrush.value); setTool("pen"); setSelectedIndices([]); setSidebarTab("properties"); closeToolOptions(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={selectedBrush.path} /></svg><svg class="tool-family-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3 3.5-3" /></svg></button>
      <div class="tool-options paint-brush-options" role="menu" aria-label="Paint brushes">{paintBrushChoices.map(brush => <button type="button" class={tool() === "pen" && brushMode() === brush.value ? "active" : ""} role="menuitemradio" aria-checked={tool() === "pen" && brushMode() === brush.value} title={brush.label} onClick={() => { commitTextDraft(); setQuickStylePopover(undefined); setBrushMode(brush.value); setTool("pen"); setSelectedIndices([]); setSidebarTab("properties"); closeToolOptions(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={brush.path} /></svg><span>{brush.label}</span></button>)}</div>
    </div>;
  };
  const renderToolbarTool = (definition: typeof tools[number]) => {
    const { value, label, key } = definition;
    const windowsShapeFamily = value === "flowchart";
    const path = definition.path;
    const active = (value === "pen" ? tool() === "pen" && brushMode() === "fine" : value === "flowchart" ? BASIC_SHAPES.some(shape => shape.value === tool()) || tool() === "flowchart" : value === "select" ? tool() === "select" && selectionMode() === "box" : tool() === value) || (value === "pan" && spaceDown());
    const hasOptions = value === "flowchart" || value === "line" || value === "arrow" || value === "text";
    const displayLabel = value === "flowchart" ? "Shapes" : label;
    const shortcutId = shortcutIdByTool[value];
    const bindings = shortcutId ? shortcuts()[shortcutId] : undefined;
    const displayedKey = displayShortcut(bindings?.find(Boolean) ?? key);
    const shortcutLabel = bindings ? formatShortcutBindings(bindings) || key : key;
    const button = <button class={`tool-icon-button ${active ? "selected" : ""} ${hasOptions ? "has-options" : ""}`} data-toolbar-label={displayLabel} title={`${displayLabel} (${shortcutLabel})`} aria-label={displayLabel} aria-haspopup={hasOptions ? "menu" : undefined} aria-pressed={active} aria-expanded={hasOptions ? openToolOptions() === value : undefined} onFocus={() => { if (hasOptions) showToolOptions(value); }} onClick={() => { closeToolOptions(); if (hasOptions) { commitTextDraft(); setQuickStylePopover(undefined); if (value === "text") setTextMode("text"); if (value === "line") setLineRoute(LINE_ROUTES[0].value); if (value === "arrow") setArrowRoute(ARROW_ROUTES[0].value); setTool(value); setSelectedIndices([]); setSidebarTab("properties"); } else activateTool(value); }}><svg viewBox="0 0 24 24" aria-hidden="true">{windowsShapeFamily ? <><rect x="3.25" y="3.25" width="7.5" height="7.5" rx="1.2"/><circle cx="17" cy="7" r="3.75"/><path d="m7 13.25 4.25 4.25L7 21.75l-4.25-4.25zM17 13.5l4.5 7.5h-9z"/></> : <path d={path} />}</svg><kbd>{displayedKey}</kbd>{hasOptions && <svg class="tool-family-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3 3.5-3"/></svg>}</button>;
    if (value === "flowchart") return <div class="tool-family flowchart-family" data-tool-popover={value} classList={{ "options-open": openToolOptions() === value }} onPointerEnter={event => { if (event.pointerType === "mouse") showToolOptions(value); }} onPointerLeave={event => { if (event.pointerType === "mouse") closeToolOptions(); }} onFocusOut={(event) => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) closeToolOptions(); }}>{button}<WindowsShapePalette activeTool={tool()} activeFlowchartShape={flowchartShape()} canSpawnAll={!!activePath() && !readOnlyView() && !boardLocked()} busy={shapeCatalogBusy()} onSpawnAll={() => { closeToolOptions(); spawnAllShapes(); }} onSelect={(choice: WindowsShapeChoice) => { closeToolOptions(); if (choice.kind === "flowchart") { setFlowchartShape(choice.shape); setTool("flowchart"); } else setTool(choice.tool); setSidebarTab("properties"); setSelectedIndices([]); }} />
</div>;
    if (value === "text") return <div class="tool-family text-family" data-tool-popover={value} classList={{ "options-open": openToolOptions() === value }} onPointerEnter={event => { if (event.pointerType === "mouse") showToolOptions(value); }} onPointerLeave={event => { if (event.pointerType === "mouse") closeToolOptions(); }} onFocusOut={(event) => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) closeToolOptions(); }}>{button}<TextToolPanel activeMode={textMode()} onSelect={mode => { closeToolOptions(); setTextMode(mode); setTool("text"); setSelectedIndices([]); setSidebarTab("properties"); }} /></div>;
    if (value === "line") return <div class="tool-family route-family" data-tool-popover={value} classList={{ "options-open": openToolOptions() === value }} onPointerEnter={event => { if (event.pointerType === "mouse") showToolOptions(value); }} onPointerLeave={event => { if (event.pointerType === "mouse") closeToolOptions(); }} onFocusOut={(event) => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) closeToolOptions(); }}>{button}<div class="tool-options route-options" role="menu" aria-label="Line routes">{LINE_ROUTES.map((route) => <button disabled={orthogonalConnectors() && route.value !== "elbow"} class={lineRoute() === route.value ? "active" : ""} role="menuitem" title={orthogonalConnectors() ? "Orthogonal-only policy is active" : route.label} aria-label={route.label} onClick={() => { if (orthogonalConnectors()) return; closeToolOptions(); setLineRoute(route.value); setTool("line"); setSidebarTab("properties"); setSelectedIndices([]); }}><svg viewBox="0 0 24 24"><path d={route.path} /></svg><span>{route.label}</span></button>)}</div></div>;
    if (value === "arrow") return <div class="tool-family route-family" data-tool-popover={value} classList={{ "options-open": openToolOptions() === value }} onPointerEnter={event => { if (event.pointerType === "mouse") showToolOptions(value); }} onPointerLeave={event => { if (event.pointerType === "mouse") closeToolOptions(); }} onFocusOut={(event) => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) closeToolOptions(); }}>{button}<div class="tool-options route-options" role="menu" aria-label="Arrow routes">{ARROW_ROUTES.map((route) => <button disabled={orthogonalConnectors() && route.value !== "elbow"} class={arrowRoute() === route.value ? "active" : ""} role="menuitem" title={orthogonalConnectors() ? "Orthogonal-only policy is active" : route.label} aria-label={route.label} onClick={() => { if (orthogonalConnectors()) return; closeToolOptions(); setArrowRoute(route.value); setTool("arrow"); setSidebarTab("properties"); setSelectedIndices([]); }}><svg viewBox="0 0 24 24"><path d={route.path} /></svg><span>{route.label}</span></button>)}</div></div>;
    return button;
  };
  const renderToolbarItem = (value: ToolbarItem) => {
    if (value === "paintBrushes") return renderPaintBrushesTool();
    if (value === "image") return <button type="button" class="tool-icon-button" data-toolbar-label="Image" aria-label="Import image" title="Import image" onClick={() => void importImage()}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="1.5"/><circle cx="9" cy="9" r="1.4"/><path d="m5 17 5-5 3 3 2-2 4 4"/></svg></button>;
    if (value === "codeData") return <button type="button" class="tool-icon-button code-data-tool" data-toolbar-label="Live diagram editor" aria-label="Open live diagram editor" title="Live diagram editor" onClick={openLiveEditor}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h6l2 2-2 2H4m16 4h-6l-2 2 2 2h6M9 12l-2 2 2 2m6-8 2 2-2 2"/></svg></button>;
    if (value === "measure") return <button type="button" class={`tool-icon-button ${measureMode() ? "selected" : ""}`} data-toolbar-label="Measure" aria-label={measureMode() ? "Exit measure tool" : "Measure distance"} aria-pressed={measureMode()} title="Measure distance (M)" onClick={toggleMeasureMode}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19 19 4l2 2L6 21H4zM8 15l2 2m1-5 2 2m1-5 2 2" /></svg></button>;
    if (value === "pathEdit") {
      const target = focusedElement(); const canEdit = target?.type === "freehand" || target?.type === "svgPath" && !!parseEditablePath(target.pathData);
      return <button type="button" class={`tool-icon-button ${pathNodeEditMode() ? "selected" : ""}`} data-toolbar-label="Path nodes" disabled={!canEdit || boardLocked() || readOnlyView()} aria-label={pathNodeEditMode() ? "Finish path editing" : "Edit selected path nodes"} aria-pressed={pathNodeEditMode()} title="Edit selected path nodes" onClick={() => { setPathNodeEditMode(mode => !mode); setSelectedPathNodeIndex(undefined); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14h14M5 5l14 14M5 12h7m0-7v7" /><circle cx="5" cy="5" r="1.7" /><circle cx="19" cy="19" r="1.7" /><circle cx="12" cy="12" r="1.7" /></svg></button>;
    }
    if (value === "lasso") { const active = tool() === "select" && selectionMode() === "lasso"; return <button type="button" class={`tool-icon-button ${active ? "selected " : ""}`} data-toolbar-label="Lasso" disabled={readOnlyView()} aria-label="Lasso select" aria-pressed={active} title="Lasso select: draw a loop around objects" onClick={activateLassoTool}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4c-4.4 0-8 2.2-8 5s3.6 5 8 5c.9 0 1.7-.1 2.5-.3M20 9c0 1.6-1.2 3-3 4M12 14l-1 3.5c-.3 1.2.4 2.5 1.5 3" stroke-dasharray="3 2.5"/></svg></button>; }
    if (value === "frame") return <button type="button" class="tool-icon-button" data-toolbar-label="Frame" disabled={!selectedIndices().length || boardLocked() || readOnlyView()} aria-label="Create frame from selection" title="Create frame from selection" onClick={createFrameFromSelection}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M7 8h10v8H7z" /></svg></button>;
    const definition = tools.find(item => item.value === value);
    return definition ? renderToolbarTool(definition) : null;
  };
  const moreToolPath = (value: ToolbarItem) => value === "measure"
    ? "M4 19 19 4l2 2L6 21H4zM8 15l2 2m1-5 2 2m1-5 2 2"
    : value === "codeData" ? "M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z"
    : value === "pathEdit" ? "M5 5v14h14M5 5l14 14M5 12h7m0-7v7"
    : value === "lasso" ? "M12 4c-4.4 0-8 2.2-8 5s3.6 5 8 5c.9 0 1.7-.1 2.5-.3M20 9c0 1.6-1.2 3-3 4M12 14l-1 3.5c-.3 1.2.4 2.5 1.5 3"
    : value === "frame" ? "M3 4h18v16H3zM7 8h10v8H7z"
    : tools.find(item => item.value === value)?.path ?? "M4 4h16v16H4z";
  const runMoreTool = (value: ToolbarItem) => {
    setMoreToolsOpen(false);
    setMoreBrushPickerOpen(false);
    if (value === "paintBrushes") return;
    if (value === "image") { void importImage(); return; }
    if (value === "codeData") { openLiveEditor(); return; }
    if (value === "measure") { toggleMeasureMode(); return; }
    if (value === "lasso") { activateLassoTool(); return; }
    if (value === "pathEdit") { setPathNodeEditMode(mode => !mode); setSelectedPathNodeIndex(undefined); return; }
    if (value === "frame") { createFrameFromSelection(); return; }
    activateTool(value);
  };
  const renderMoreToolChoice = (value: ToolbarItem) => {
    const item = organizerItems([value])[0];
    const definition = tools.find(toolDefinition => toolDefinition.value === value);
    const active = value === "lasso" ? tool() === "select" && selectionMode() === "lasso" : value === "measure" ? measureMode() : value === "pathEdit" ? pathNodeEditMode() : value === "frame" ? false : tool() === value;
    const selected = focusedElement();
    const canEditPath = selected?.type === "freehand" || selected?.type === "svgPath" && !!parseEditablePath(selected.pathData);
    const disabled = value === "codeData" ? readOnlyView()
      : value === "frame" ? !selectedIndices().length || boardLocked() || readOnlyView()
      : value === "pathEdit" ? !canEditPath || boardLocked() || readOnlyView()
      : value === "measure" || value === "lasso" ? readOnlyView() : !definition || readOnlyView();
    return <button type="button" role="menuitem" class={active ? "active" : ""} aria-pressed={active} disabled={disabled} title={item.label} onClick={() => runMoreTool(value)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={moreToolPath(value)} /></svg><span>{item.label}</span><Show when={definition?.key}><kbd>{definition?.key}</kbd></Show></button>;
  };
  const renderMoreToolEntry = (value: ToolbarItem) => {
    if (value !== "paintBrushes") return renderMoreToolChoice(value);
    const selectedBrush = () => paintBrushChoices.find(brush => brush.value === brushMode()) ?? paintBrushChoices[0];
    return <div class="more-tools-paint-entry">
      <button type="button" role="menuitem" class={tool() === "pen" && brushMode() !== "fine" ? "active" : ""} aria-haspopup="true" aria-expanded={moreBrushPickerOpen()} onClick={() => setMoreBrushPickerOpen(open => !open)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={selectedBrush().path} /></svg><span>Paint brushes · {selectedBrush().label}</span><svg class="more-tools-submenu-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="m4 2.5 3.5 3.5L4 9.5" /></svg></button>
      
    </div>;
  };
  const renderMoreToolsFamily = () => <Show when={!readOnlyView()}><div class="tool-family more-tools-family tool-extra-family" classList={{ "options-open": moreToolsOpen() }} onFocusOut={event => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) { setMoreToolsOpen(false); setMoreBrushPickerOpen(false); } }}>
    <button type="button" class="tool-icon-button has-options" title="More Tools" aria-label="More Tools" aria-haspopup="menu" aria-expanded={moreToolsOpen()} onClick={() => { const opening = !moreToolsOpen(); setMoreToolsOpen(opening); setMoreBrushPickerOpen(false); closeToolOptions(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg><svg class="tool-family-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3 3.5-3"/></svg></button>
    <div class="tool-options more-tools-options" role="menu" aria-label="More Tools">
      <For each={visibleMoreToolsOrder()}>{renderMoreToolEntry}</For>
      <div class="more-tools-divider" />
      <button type="button" role="menuitem" class="more-tools-customize" onClick={() => { setMoreToolsOpen(false); setToolbarOrganizerOpen(true); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h7v14H4zM13 5h7v14h-7zM7 9h1m-1 4h1m8-4h2m-2 4h2"/></svg><span>Customize toolbar…</span></button>
    </div>
  </div></Show>;
  const windowsCommands = createMemo<PaletteCommand[]>(() => [
      { id: "new", label: "New sketch", category: "File", run: () => void createFile() },
      { id: "open", label: "Open sketch", category: "File", run: () => void openFile() },
      { id: "save", label: "Save sketch", category: "File", run: () => void saveCurrentWorkspace() },
      { id: "undo", label: "Undo", category: "Edit", run: undo },
      { id: "redo", label: "Redo", category: "Edit", run: redo },
      { id: "live-diagram-editor", label: "Live diagram editor (Mermaid, PlantUML, D2)", category: "Diagram", run: openLiveEditor },
    ]);


  return (
    <main class="app-shell" classList={{ "home-screen-active": showWelcomeScreen(), "platform-windows": isWindowsPlatform(), "windows-presentation-mode": isWindowsPlatform() && presentationMode(), "presentation-mode": presentationMode(), "windows-fullscreen-mode": isWindowsPlatform() && windowsFullscreenMode(), "read-only-view": readOnlyView() }} style={`--ui-accent: ${accentForTheme()}; --toolbar-surface: ${toolbarColor()}; --toolbar-ink: ${toolbarInk()}; --app-ui-scale: ${interfaceScale()}; --app-shell-width: ${displayMetrics().viewportWidth / interfaceScale()}px; --app-shell-height-vh: ${100 / interfaceScale()}vh; --app-shell-height-dvh: ${100 / interfaceScale()}dvh; --app-topbar-height: ${topbarHeight()}px;`}>
      <Show when={toolbarOrganizerOpen()}><ToolbarOrderEditor toolbarItems={toolbarOrder()} excludedItems={moreToolsOrder()} defaultToolbarItems={defaultToolbarLayout().toolbar} defaultExcludedItems={defaultToolbarLayout().more} historyActionsVisible={historyActionsVisible()} onSave={(toolbar, excluded, historyVisible) => { saveToolbarLayout(toolbar, excluded); setHistoryActionsVisiblePreference(historyVisible); setToolbarOrganizerOpen(false); }} onClose={() => setToolbarOrganizerOpen(false)} /></Show>
      
      
      <Show when={updateNoticeVersion()}>{version => <aside class="update-notice" role="alert" aria-live="polite"><span><strong>SketchDraw {version()} is available.</strong><small>Update now or choose Later to keep working.</small></span><div>{<button type="button" class="save-button" onClick={() => void installUpdate()}>Update</button>}<button type="button" class="quiet-button" onClick={dismissUpdateNotice}>Later</button></div></aside>}</Show>
      <header class="topbar" ref={element => { setAppTopbar(element); }}>
        <div class="topbar-lead">
          <img class="topbar-logo" src={sketchDrawMark} alt="" />
          <span class="topbar-filename" title={activePath() ? fileName() : "SketchDraw"}>{activePath() ? fileName() : "SketchDraw"}</span>
          <Show when={readOnlyView()}><span class="topbar-badge">VIEW ONLY</span></Show>
        </div>

        <nav class="topbar-menus" aria-label="Application menus">
          <details class="topbar-menu" ref={menu} onToggle={() => { keepOnlyActiveMenuOpen(menu); alignDesktopMenuPopover(menu); }}>
            <summary><svg class="topbar-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-14a2 2 0 0 1-2-2zM3.5 10h18" /></svg><span>File</span><svg class="topbar-menu-chevron" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg></summary>
            <div class="topbar-popover">
              <div class="topbar-popover-label">{activePath() ? fileName() : "No file open"}</div>
              
              <Show when={true}>
                <button onClick={() => closeSystemMenu(() => void createFile())}>New sketch <kbd>{formatShortcutBindings(shortcuts().newSketch)}</kbd></button>
                <button onClick={() => closeSystemMenu(() => void openFile())}>Open sketch <kbd>{formatShortcutBindings(shortcuts().openSketch)}</kbd></button>
                <button onClick={() => closeSystemMenu(() => void openFileAsView())}>Open sketch as view only</button>
                <button disabled={!activePath() || readOnlyView()} onClick={() => closeSystemMenu(() => { if (activePath()) void saveToPath(activePath()!); })}>Save sketch <kbd>{formatShortcutBindings(shortcuts().saveSketch)}</kbd></button>
                <button disabled={!activePath() || documentBusy()} onClick={() => closeSystemMenu(() => { if (activePath()) void saveAs(); })}>Save sketch as...</button>
                <button disabled={!activePath() || readOnlyView()} onClick={() => closeSystemMenu(openRenameFileDialog)}>Rename sketch...</button>
                <div class="topbar-popover-sep" />
                <button disabled={!activePath() || documentBusy()} onClick={() => closeSystemMenu(() => void closeFile())}>Close sketch</button>
              </Show>
            </div>
          </details>
          <Show when={activePath()}>
            <details class="topbar-menu" ref={importExportMenu} onToggle={() => { keepOnlyActiveMenuOpen(importExportMenu); alignDesktopMenuPopover(importExportMenu); }}>
              <summary><svg class="topbar-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v8m0 0-3-3m3 3 3-3M5 14v5h14v-5M5 7H3v11h4m14-11h-2" /></svg><span>Import / Export</span><svg class="topbar-menu-chevron" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg></summary>
              <div class="topbar-popover">
                <button disabled={readOnlyView()} onClick={() => closeSystemMenu(() => { if (activePath()) void importImage(); })}>Import image...</button>
                <button disabled={readOnlyView()} onClick={() => closeSystemMenu(() => void importSvg())}>Import SVG...</button>
                <button disabled={readOnlyView() || boardLocked() || nativeBusy() || documentBusy()} onClick={() => closeSystemMenu(() => void importPdf())}>Import PDF for markup...</button>
                <button disabled={readOnlyView() || boardLocked() || nativeBusy() || documentBusy()} onClick={() => closeSystemMenu(() => void importDiagramFile(true))}>Import draw.io diagram...</button>
                <button disabled={readOnlyView() || boardLocked() || nativeBusy() || documentBusy()} onClick={() => closeSystemMenu(() => void importDiagramFile())}>Import editable diagram/code...</button>
                <button disabled={readOnlyView() || boardLocked()} onClick={() => closeSystemMenu(openWebEmbedDialog)}>Embed web page...</button>
                <div class="topbar-popover-sep" />
                <button disabled={readOnlyView()} onClick={() => closeSystemMenu(() => { if (activePath()) openExportOptions("png"); })}>Export PNG...</button>
                <button disabled={readOnlyView()} onClick={() => closeSystemMenu(() => { if (activePath()) openExportOptions("pdf"); })}>Print preview / PDF...</button>
                <button disabled={readOnlyView()} onClick={() => closeSystemMenu(() => { if (activePath()) openExportOptions("svg"); })}>Export SVG...</button>
                <button disabled={readOnlyView() || !elements().length || nativeBusy() || documentBusy()} onClick={() => closeSystemMenu(() => void exportEditableDiagram("drawio"))}>Export draw.io...</button>
                <button disabled={readOnlyView() || !elements().length || nativeBusy() || documentBusy()} onClick={() => closeSystemMenu(() => void exportEditableDiagram("excalidraw"))}>Export Excalidraw...</button>
                
              </div>
            </details>
          </Show>
          <details class="topbar-menu topbar-menu-view" ref={viewMenu} onToggle={onViewMenuToggle}>
            <summary><svg class="topbar-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></svg><span>View</span><svg class="topbar-menu-chevron" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg></summary>
            <ViewSettingsPopover
              themeMode={themeMode()}
              themeOptions={THEME_OPTIONS}
              onThemeChange={setThemePreference}
              accentColor={accentColor()}
              toolbarColorChoice={toolbarColorChoice()}
              accentOptions={UI_ACCENTS}
              toolbarColorOptions={TOOLBAR_COLORS}
              boardColor={boardColor()}
              renderedBoardColor={renderedBoardColor()}
              boardColorUsesDefault={boardColorFollowsTheme()}
              boardLocked={boardLocked()}
              boardColors={BOARD_COLORS.map(value => ({ value, label: BOARD_COLOR_NAMES[value] ?? value }))}
              paperPattern={whiteboardStyle()}
              patterns={[{ value: "plain", label: "Plain" }, { value: "dots", label: "Dots" }, { value: "small-dots", label: "Fine dots" }, { value: "lines", label: "Grid" }, { value: "small-grid", label: "Fine grid" }, { value: "ruled", label: "Ruled" }, { value: "isometric", label: "Isometric" }]}
              namedVersionsDisabled={!activePath()}
              canvasToolsDisabled={!activePath()}
              canvasTools={{
                pressureCurve: showPressureCurve(),
                onTogglePressureCurve: () => setShowPressureCurve(v => !v),
              }}
              accessibility={{
                documentDisabled: !activePath(),
                onOpenOutline: () => { viewMenu.open = false; openDocumentOutline(); },
                onOpenNavigator: () => { viewMenu.open = false; setNavigatorOpen(true); },
              }}
              onAccentChange={setAccentPreference}
              onToolbarColorChange={setToolbarColorPreference}
              onBoardUseDefault={() => { if (!boardLocked()) { setBoardColorFollowsTheme(true); setCanvasState({ ...canvasState(), boardColorFollowsTheme: true }); setDirty(true); } }}
              onBoardColorChange={value => { if (!boardLocked()) { setBoardColor(value); setBoardColorFollowsTheme(false); setCanvasState({ ...canvasState(), backgroundColor: value, boardColorFollowsTheme: false }); setDirty(true); } }}
              onPaperPatternChange={setWhiteboardStylePreference}
              onNamedVersions={openNamedSnapshots}
            />
          </details>
          <details class="topbar-menu" ref={helpMenu} onToggle={() => { keepOnlyActiveMenuOpen(helpMenu); alignDesktopMenuPopover(helpMenu); }}>
            <summary><svg class="topbar-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.4 2.4 0 1 1 4.2 1.6c-1.3 1.1-1.9 1.4-1.9 3M12 17.4v.1" /></svg><span>Help</span><svg class="topbar-menu-chevron" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg></summary>
            <div class="topbar-popover">
              <button onClick={() => closeSystemMenu(() => setHelpOpen(true))}>Guide</button>
              <button onClick={() => closeSystemMenu(() => setShortcutDialogOpen(true))}>Keyboard shortcuts <kbd>F1</kbd></button>
              <button onClick={() => closeSystemMenu(() => setCommandPaletteOpen(true))}>Command palette <kbd>{formatShortcutBindings(shortcuts().commandPalette)}</kbd></button>
              <div class="topbar-popover-sep" />
              <button disabled={updateCheck() === "checking" || updateCheck() === "installing"} onClick={() => void checkForUpdates()}>{updateCheck() === "checking" ? "Checking for updates..." : "Check for updates"}</button>
              <span class="update-menu-version">Installed version {appVersion()}</span>
              <Show when={updateCheck() === "installing"}><span class="update-menu-status available">Installing update {updateVersion()}…</span></Show>
              <Show when={updateCheck() === "current"}><span class="update-menu-status current">No newer release is available.</span></Show>
              <Show when={updateCheck() === "available"}><span class="update-menu-status available">New version {updateVersion()} is available.</span><button onClick={() => void installUpdate()}>Download and install</button></Show>
              <Show when={updateCheck() === "error"}><span class="update-menu-status error">Update check or installation failed.</span></Show>
            </div>
          </details>
        </nav>

        <div class="topbar-tabs">
          <Show when={activePath() && openSketchPaths().length > 0}><Suspense fallback={null}><WindowsDocumentTabs paths={openSketchPaths()} activePath={activePath()} displayName={displayNameForPath} onSelect={path => { if (path !== activePath()) void loadFile(path); }} onClose={path => void closeSketchTab(path)} /></Suspense></Show>
          
        </div>

        

        <div class="topbar-trail">
          
          <Show when={activePath()}>
            <span class={`topbar-save ${saving() ? "is-saving" : (dirty() || textDraft()) ? "is-dirty" : "is-saved"}`} role="status" aria-live="polite" aria-label={status()} title={status()}><i /><time>{savedAt() || "—"}</time></span>
          </Show>
          <AppSettingsMenu
            interfaceScale={interfaceScale()}
            autosaveSeconds={autosaveSeconds()}
            thicknessPickerMode={thicknessPickerMode()}
            onInterfaceScaleChange={setInterfaceScalePreference}
            onAutosaveChange={setAutosavePreference}
            onThicknessPickerModeChange={setThicknessPickerPreference}
            onRestoreDefaults={restoreAppSettings}
            detailsRef={element => { appSettingsMenu = element; }}
            onToggle={onAppSettingsMenuToggle}
          />
        </div>
      </header>
      
      <Show when={showWelcomeScreen()}>
          <WelcomeScreen recentFiles={recentFiles} displayNameForPath={displayNameForPath} onCreateFile={createFile} onOpenFile={openFile} onOpenRecentFile={loadFile} />
      </Show>
      <Show when={true}>
      <Show when={activePath()}>
        <>
          <section class="canvas-wrap" ref={canvasWrap} classList={{ "canvas-minimap-visible": showMinimap() }}>
            <Show when={groupEditPath().length > 0}><div class="canvas-group-edit-status" role="status"><span class="group-edit-status-mark" aria-hidden="true" /><span>Editing group</span><strong>{groupEditCurrentName()}</strong><kbd>Esc to exit</kbd></div></Show>
            <Show when={isWindowsPlatform() && windowsFullscreenMode()}><WindowsFocusTools tool={tool()} readOnly={readOnlyView()} onSelect={selectedTool => { if (readOnlyView() && selectedTool !== "select" && selectedTool !== "laser") { setTool("laser"); return; } if (selectedTool === "select") { setTool("select"); setStyleMenuMode("quick"); } else activateTool(selectedTool); }} onExit={() => void toggleWindowsFullscreen(false)} /></Show>
            <canvas ref={canvas} class="drawing-canvas" role="application" aria-roledescription="drawing canvas" aria-label={canvasAccessibleLabel()} title={hoverTooltip()} style={{ cursor: isPanning() ? "grabbing" : spaceDown() || tool() === "pan" ? "grab" : boardLocked() && !readOnlyView() ? "not-allowed" : noteToggleHovered() ? "pointer" : tool() === "select" ? hoveredIndex() !== undefined ? "move" : "default" : tool() === "text" ? "text" : tool() === "eraser" ? "cell" : tool() === "bucket" ? "copy" : tool() === "crop" ? "crosshair" : "crosshair" }} onWheel={handleCanvasWheel} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} onLostPointerCapture={pointerLostCapture} onPointerLeave={() => { if (!moveOrigin && !resizeOrigin) setHoveredIndex(undefined); if (measureMode() && !measureOrigin) setMeasurement(undefined); setNoteToggleHovered(false); }} onDblClick={handleCanvasDoubleClick} onContextMenu={onContextMenu} />
            <Show when={presentationMode() && presentationTransition()}><div class="canvas-presentation-transition" classList={{ "canvas-presentation-transition-fade": presentationTransition() === "fade", "canvas-presentation-transition-slide": presentationTransition() === "slide" }} aria-hidden="true" /></Show>
            <CanvasInteractionOverlay state={canvasState()} measurement={measurement()} nodeHandles={pathNodeHandles()} disabled={boardLocked() || readOnlyView()} onPathNodePointerDown={beginPathNodeEdit} onPathNodePointerMove={moveEditedPathNode} onPathNodePointerUp={finishPathNodeEdit} onPathNodePointerCancel={cancelPathNodeEdit} />
            <Show when={activeWebPreview()}>{preview => <Show when={elements().find((item): item is ImageElement => item.type === "image" && item.id === preview().id)}>{item => {
              const zoom = canvasState().zoom; const width = Math.min(Math.max(320, item().w * zoom), Math.max(280, canvasWrap.clientWidth - 16)); const height = Math.min(Math.max(260, item().h * zoom), Math.max(220, canvasWrap.clientHeight - 16));
              const left = Math.max(8, Math.min(canvasWrap.clientWidth - width - 8, canvasState().panX + item().x * zoom)); const top = Math.max(8, Math.min(canvasWrap.clientHeight - height - 8, canvasState().panY + item().y * zoom));
              return <section class="canvas-web-preview" role="dialog" aria-label={`Web preview for ${new URL(preview().url).hostname}`} style={{ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, transform: `rotate(${item().rotation ?? 0}deg)` }} onPointerDown={event => event.stopPropagation()}>
                <header><strong>{new URL(preview().url).hostname}</strong><a href={preview().url} target="_blank" rel="noreferrer">Open in browser</a><button type="button" aria-label="Close web preview" title="Close preview" onClick={() => setActiveWebPreview(undefined)}>&times;</button></header>
                 <iframe title={`Web preview of ${new URL(preview().url).hostname}`} src={preview().embedUrl} loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
              </section>;
            }}</Show>}</Show>
            <button class="canvas-zoom-reset" title="Center view and reset zoom to 100% (0)" aria-label={`Center view and reset zoom, currently ${Math.round(canvasState().zoom * 100)} percent`} onClick={resetZoomAndCenter}><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M10.5 7v7m-3.5-3.5h7"/></svg><kbd>{Math.round(canvasState().zoom * 100)}%</kbd></button>
            <Show when={showMinimap()}><Suspense fallback={null}><CanvasMinimap elements={elements()} zoom={canvasState().zoom} panX={canvasState().panX} panY={canvasState().panY} viewportWidth={canvas.clientWidth} viewportHeight={canvas.clientHeight} onNavigate={center => setCanvasState(current => ({ ...current, panX: canvas.clientWidth / 2 - center.x * current.zoom, panY: canvas.clientHeight / 2 - center.y * current.zoom }))} onClose={() => { setShowMinimap(false); try { localStorage.setItem("sketchdraw-canvas-minimap", "false"); } catch { /* The current view still updates. */ } }} /></Suspense></Show>
            <Show when={presentationMode()}><div class="canvas-presentation-controls"><button title="Previous frame or page" aria-label="Previous frame or page" onClick={() => changePresentationPage(-1)}>‹</button><span>{presentationTarget() === "frames" && presentationFrameIndex() >= 0 ? (currentFrameElements()[presentationFrameIndex()]?.container?.name ?? "Frame") + " · " + (presentationFrameIndex() + 1) + "/" + currentFrameElements().length : currentPage()?.name ?? "Sketch"}</span><button title="Next frame or page" aria-label="Next frame or page" onClick={() => changePresentationPage(1)}>›</button><button class={presentationTarget() === "pages" ? "active" : ""} title="Present pages" onClick={() => setPresentationModeTarget("pages")}>Pages</button><button class={presentationTarget() === "frames" ? "active" : ""} disabled={!currentFrameElements().length} title="Present frames on this page" onClick={() => setPresentationModeTarget("frames")}>Frames</button><button title="Exit presentation mode" onClick={() => void togglePresentationMode(false)}>Exit</button></div></Show>
            <DesktopPageTabs pages={pages()} activePageId={activePageId()} boardLocked={boardLocked() || readOnlyView()} onSelectPage={switchPage} onAddPage={addPage} onRenamePage={() => openPageDialog("rename")} onDuplicatePage={duplicatePage} onReorderPage={direction => reorderPage(direction)} onDeletePage={() => openPageDialog("delete")} />
            <WindowsToolBar open={toolBarOpen()} label="Canvas tools" onShow={() => setToolBarOpen(true)} onHide={() => setToolBarOpen(false)}>
              <div class="canvas-toolbar" role="toolbar" aria-label="Canvas tools">
                <For each={orderedToolbarEntries()}>{entry => <div class={`toolbar-group toolbar-group-${entry.id}`} role="group" aria-label={entry.label}>
                  <For each={entry.tools}>{renderToolbarItem}</For>
                </div>}</For>
                {renderMoreToolsFamily()}
                <Show when={historyActionsVisible()}><div class="toolbar-history-controls" role="group" aria-label="History">
                  <button type="button" title="Undo" aria-label="Undo" disabled={!canUndo() || boardLocked() || readOnlyView()} onClick={undo}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 6 3.5 9.5 7 13M4 9.5h7a5.5 5.5 0 0 1 5.5 5.5" /></svg></button>
                  <button type="button" title="Redo" aria-label="Redo" disabled={!canRedo() || boardLocked() || readOnlyView()} onClick={redo}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m13 6 3.5 3.5L13 13m3.5-3.5h-7A5.5 5.5 0 0 0 4 15" /></svg></button>
                </div></Show>
              </div>
            </WindowsToolBar>
            <Show when={layerPanelOpen()}>
              <aside class="floating-layer-panel" aria-label="Canvas layers">
                <header class="layer-panel-heading">
                  <div><strong>Layers</strong></div>
                  <span class="layer-count-badge" aria-label={`${toolLayers().length} tool layers`}>{toolLayers().length}</span>
                  <button class="pane-close-icon" aria-label="Close layers" title="Close layers" onClick={() => setLayerPanelOpen(false)}>&times;</button>
                </header>
                <section class="layer-visibility-presets" aria-label="Layer visibility states">
                  <label>Saved views<select aria-label="Apply a saved layer visibility state" value={currentVisibilityPresets().some(preset => preset.id === selectedLayerPresetId()) ? selectedLayerPresetId() : ""} onChange={event => { if (event.currentTarget.value) applyLayerVisibilityPreset(event.currentTarget.value); }}><option value="">Current visibility</option><For each={currentVisibilityPresets()}>{preset => <option value={preset.id}>{preset.name}</option>}</For></select></label>
                  <form onSubmit={saveLayerVisibilityPreset}><input aria-label="Name this visibility state" maxlength="80" placeholder="Current or future state" value={layerPresetName()} onInput={event => setLayerPresetName(event.currentTarget.value)} /><button type="submit" disabled={boardLocked() || readOnlyView() || !layerPresetName().trim() || currentVisibilityPresets().length >= 24}>Save</button></form>
                  <Show when={selectedLayerPresetId() && currentVisibilityPresets().some(preset => preset.id === selectedLayerPresetId())}><button class="layer-preset-delete" type="button" disabled={boardLocked() || readOnlyView()} onClick={deleteLayerVisibilityPreset}>Delete selected view</button></Show>
                </section>
                <div class="layer-list" aria-label="Tool layers">
                  <For each={toolLayers()}>{(layer, rowIndex) => {
                    const count = () => layer.indices.length;
                    const selected = () => selectedLayerKeys().includes(layer.key) || layer.indices.some(index => selectedSet().has(index));
                    return <article class="layer-row" style={{ "margin-left": `${layer.depth * 14}px` }} classList={{ selected: selected(), "layer-multi-selected": selectedLayerKeys().includes(layer.key), hidden: layer.hidden, locked: layer.locked }}>
                      <button class="layer-name" type="button" title={`Select all ${count()} ${layer.path || layer.label.toLowerCase()} objects. Shift-click layers to move them together. Double-click to rename.`} onDblClick={() => { if (layer.key.startsWith("layer:")) { setSelectedLayerKeys([layer.key]); renameSelectedLayer(); } }} onClick={event => { setSelectedLayerKeys(event.shiftKey ? [...new Set([...selectedLayerKeys(), layer.key])] : [layer.key]); setSelectedIndices(event.shiftKey ? [...new Set([...selectedIndices(), ...layer.indices])] : layer.indices); }}>
                        <span class="layer-type-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="m10 2 7 3.5-7 3.5-7-3.5L10 2Zm-7 7 7 3.5L17 9M3 12.5 10 16l7-3.5" /></svg></span>
                        <span class="layer-copy"><strong>{layer.label}</strong><small>{count()} {count() === 1 ? "object" : "objects"}{layer.hidden ? " · Hidden" : ""}{layer.locked ? " · Locked" : ""}</small></span>
                      </button>
                      <div class="layer-actions">
                        <div class="layer-order-controls" aria-label={`Reorder ${layer.label}`}>
                          <button type="button" title="Move layer up" aria-label={`Move ${layer.label} up`} disabled={boardLocked() || rowIndex() === 0} onClick={() => moveLayerTo(layer.key, rowIndex() - 1)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 10 5-5 5 5" /></svg></button>
                          <button type="button" title="Move layer down" aria-label={`Move ${layer.label} down`} disabled={boardLocked() || rowIndex() === toolLayers().length - 1} onClick={() => moveLayerTo(layer.key, rowIndex() + 1)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg></button>
                        </div>
                        <button class="layer-action" type="button" title={`${layer.hidden ? "Show" : "Hide"} ${layer.label}`} aria-label={`${layer.hidden ? "Show" : "Hide"} ${layer.label}`} aria-pressed={layer.hidden} onClick={() => toggleLayer(layer.key, "hidden")}><svg viewBox="0 0 20 20" aria-hidden="true"><path d={layer.hidden ? "M3 3l14 14M8.6 8.6a2 2 0 0 0 2.8 2.8M7.1 5.2A9.3 9.3 0 0 1 10 4.7c4.2 0 7.2 4.1 8 5.3a8.6 8.6 0 0 1-2.1 2.7M5.2 6.3A13.7 13.7 0 0 0 2 10c.8 1.2 3.8 5.3 8 5.3 1 0 1.9-.2 2.7-.6" : "M2 10s3-5.3 8-5.3 8 5.3 8 5.3-3 5.3-8 5.3S2 10 2 10Z M10 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"} /></svg></button>
                        <button class="layer-action" type="button" title={`${layer.locked ? "Unlock" : "Lock"} ${layer.label}`} aria-label={`${layer.locked ? "Unlock" : "Lock"} ${layer.label}`} aria-pressed={layer.locked} onClick={() => toggleLayer(layer.key, "locked")}><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3.5" y="8.5" width="13" height="9" rx="2"/><path d={layer.locked ? "M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5" : "M6.5 8.5V6a3.5 3.5 0 0 1 6.1-2.3"} /></svg></button>
                      </div>
                    </article>;
                  }}</For>
                  <Show when={!elements().length}><div class="layer-empty-state"><span class="layer-type-icon"><svg viewBox="0 0 20 20"><path d="m10 2 7 3.5-7 3.5-7-3.5L10 2Zm-7 7 7 3.5L17 9M3 12.5 10 16l7-3.5" /></svg></span><strong>No layers yet</strong></div></Show>
                </div>
                <Show when={selectedLayerKeys().some(key => key.startsWith("layer:"))}><div class="layer-create-button layer-structure-actions">
                  <button class="quiet-button" type="button" disabled={boardLocked() || selectedLayerKeys().filter(key => key.startsWith("layer:")).length !== 1} onClick={renameSelectedLayer}>Rename</button>
                  <button class="quiet-button" type="button" disabled={boardLocked()} onClick={() => nestSelectedLayers("nest")}>Nest</button>
                  <button class="quiet-button" type="button" disabled={boardLocked()} onClick={() => nestSelectedLayers("unnest")}>Unnest</button>
                  <button class="quiet-button" type="button" disabled={boardLocked()} onClick={deleteSelectedLayers}>Delete</button>
                  <button class="quiet-button" type="button" disabled={boardLocked() || !selectedIndices().length || selectedLayerKeys().filter(key => key.startsWith("layer:")).length !== 1} onClick={() => moveSelectionToLayer(selectedLayerKeys().find(key => key.startsWith("layer:"))!)}>Move selection here</button>
                </div></Show>
                <button class="quiet-button layer-create-button" type="button" disabled={boardLocked() || !selectedIndices().length} onClick={createLayerFromSelection}>Create layer from selection</button>
              </aside>
            </Show>
            <Show when={sidebarVisible()}><aside class="style-pane full-style-mode" classList={{ "inspector-collapsed": inspectorCollapsed() }} data-active-tab={sidebarTab()} data-style-mode={styleMenuMode()} data-quick-style={quickStylePopover() ?? "closed"} aria-label="Drawing properties">
              <div class="full-inspector">
                <header class="full-inspector-header">
                  <div class="full-inspector-heading"><strong>{selectedIndices().length ? "Selection" : "Tool settings"}</strong><Show when={selectedLabel()?.text}><small>{selectedLabel()!.text}</small></Show></div>
                  <button class="full-inspector-toggle" type="button" aria-label={inspectorCollapsed() ? "Expand drawing properties" : "Collapse drawing properties"} aria-expanded={!inspectorCollapsed()} title={inspectorCollapsed() ? "Expand properties" : "Collapse properties"} onClick={() => { const collapsed = !inspectorCollapsed(); setInspectorCollapsed(collapsed); try { localStorage.setItem("sketchdraw-inspector-collapsed", String(collapsed)); } catch { /* Keep the panel state for this session. */ } }}>
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12.5 4.5-5 5 5 5" /></svg>
                  </button>
                </header>
                <Show when={showStrokeControls()}><section class="pane-section">{inspectorColorControl("Stroke", selectedColor, updateStrokeColor)}</section></Show>
                <Show when={showThicknessControls()}><section class="pane-section"><label class="property-label"><span>{isPenBrushThicknessTarget() ? "Brush width" : tool() === "eraser" ? "Eraser size" : "Line width"}</span><input type="range" min="1" max="24" value={selectedThickness()} disabled={boardLocked() || readOnlyView()} onInput={event => updateThickness(Number(event.currentTarget.value))} /><output>{selectedThickness()} px</output></label></section></Show>
                <Show when={tool() === "laser"}><section class="pane-section inspector-laser-settings"><h3 class="inspector-section-heading">Laser pointer</h3><label class="property-label"><span>Color</span><input type="color" value={laserColor()} onInput={event => { const value = event.currentTarget.value; setLaserColor(value); try { localStorage.setItem("sketchdraw-laser-color", value); } catch { /* Keep the color for this session. */ } }} /></label><label class="property-label"><span>Width · {laserThickness()} px</span><input type="range" min="1" max="24" value={laserThickness()} onInput={event => { const value = Number(event.currentTarget.value); setLaserThickness(value); try { localStorage.setItem("sketchdraw-laser-thickness", String(value)); } catch { /* Keep the width for this session. */ } }} /></label><label class="property-label"><span>Trail duration · {laserFadeDuration()} ms</span><input type="range" min="250" max="5000" step="250" value={laserFadeDuration()} onInput={event => { const value = Number(event.currentTarget.value); setLaserFadeDuration(value); try { localStorage.setItem("sketchdraw-laser-fade", String(value)); } catch { /* Keep the duration for this session. */ } }} /></label><label class="property-label property-checkbox"><input type="checkbox" checked={laserRainbow()} onChange={event => { const value = event.currentTarget.checked; setLaserRainbow(value); try { localStorage.setItem("sketchdraw-laser-rainbow", String(value)); } catch { /* Keep the mode for this session. */ } }} /><span>Rainbow trail</span></label></section></Show>
                <Show when={quickHasShapeFill()}><section class="pane-section"><h3 class="inspector-section-heading">Fill</h3><label class="property-label property-checkbox"><input type="checkbox" checked={!!selectedFillColor() || (!hasStyleSelection() && fillEnabled())} disabled={boardLocked() || readOnlyView()} onChange={event => { const enabled = event.currentTarget.checked; if (hasStyleSelection()) updateProperty("fillColor", enabled ? selectedFillColor() ?? fillColor() : undefined); else setFillEnabled(enabled); }} /><span>Use fill</span></label><Show when={!!selectedFillColor() || (!hasStyleSelection() && fillEnabled())}><label class="property-label"><span>Fill color</span><input type="color" value={selectedFillColor() ?? fillColor()} disabled={boardLocked() || readOnlyView()} onInput={event => hasStyleSelection() ? updateProperty("fillColor", event.currentTarget.value) : setFillColor(event.currentTarget.value)} /></label><label class="property-label"><span>Fill opacity</span><input type="range" min="0" max="100" value={Math.round(selectedFillOpacity() * 100)} disabled={boardLocked() || readOnlyView()} onInput={event => hasStyleSelection() ? updateProperty("fillOpacity", Number(event.currentTarget.value) / 100) : setFillOpacity(Number(event.currentTarget.value) / 100)} /><output>{Math.round(selectedFillOpacity() * 100)}%</output></label></Show></section></Show>
                <Show when={quickSupportsTextFormatting() && quickHasText()}><section class="pane-section"><h3 class="inspector-section-heading">Text</h3><label class="property-label"><span>Size</span><input type="number" min="8" max="160" value={selectedText()?.fontSize ?? defaultFontSize()} disabled={quickTextControlsDisabled()} onChange={event => setTextFormat("fontSize", Number(event.currentTarget.value))} /></label><label class="property-label"><span>Font</span><select value={quickTextFontFamily()} disabled={quickTextControlsDisabled()} onChange={event => setTextFormat("fontFamily", event.currentTarget.value)}>{FONT_FAMILY_CHOICES.map(choice => <option value={choice.value}>{choice.label}</option>)}</select></label><div class="style-pane-inline-controls"><button type="button" classList={{ active: selectedText()?.bold ?? defaultBold() }} aria-pressed={selectedText()?.bold ?? defaultBold()} disabled={quickTextControlsDisabled()} onClick={() => setTextFormat("bold", !(selectedText()?.bold ?? defaultBold()))}>Bold</button><button type="button" classList={{ active: selectedText()?.italic ?? defaultItalic() }} aria-pressed={selectedText()?.italic ?? defaultItalic()} disabled={quickTextControlsDisabled()} onClick={() => setTextFormat("italic", !(selectedText()?.italic ?? defaultItalic()))}>Italic</button><button type="button" classList={{ active: selectedText()?.underline ?? defaultUnderline() }} aria-pressed={selectedText()?.underline ?? defaultUnderline()} disabled={quickTextControlsDisabled()} onClick={() => setTextFormat("underline", !(selectedText()?.underline ?? defaultUnderline()))}>Underline</button></div></section></Show>
                <Show when={quickIsConnector()}><section class="pane-section"><h3 class="inspector-section-heading">Connector</h3><label class="property-label"><span>Route</span><select value={quickCurrentRoute()} disabled={boardLocked() || readOnlyView() || orthogonalConnectors()} onChange={event => quickElementType() === "arrow" ? hasStyleSelection() ? updateProperty("arrowRoute", event.currentTarget.value) : setArrowRoute(event.currentTarget.value as ArrowRoute) : hasStyleSelection() ? updateProperty("lineRoute", event.currentTarget.value) : setLineRoute(event.currentTarget.value as LineRoute)}>{quickRouteChoices().map(route => <option value={route.value}>{route.label}</option>)}</select></label><label class="property-label"><span>Line style</span><select value={quickCurrentLineStyle()} disabled={boardLocked() || readOnlyView()} onChange={event => updateQuickLineStyle(event.currentTarget.value as StrokeStyle)}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="double">Double</option></select></label><label class="property-label"><span>Start head</span><select value={quickArrowHead("start")} disabled={boardLocked() || readOnlyView()} onChange={event => hasStyleSelection() ? updateProperty("startHead", event.currentTarget.value as ArrowHead) : tool() === "line" ? setDefaultLineStartHead(event.currentTarget.value as ArrowHead) : setDefaultStartHead(event.currentTarget.value as ArrowHead)}>{["none", "open", "solid", "hollow", "thick", "dot", "diamond", "open-diamond", "bar", "crow"].map(value => <option value={value}>{value}</option>)}</select></label><label class="property-label"><span>End head</span><select value={quickArrowHead("end")} disabled={boardLocked() || readOnlyView()} onChange={event => hasStyleSelection() ? updateProperty("endHead", event.currentTarget.value as ArrowHead) : tool() === "line" ? setDefaultLineEndHead(event.currentTarget.value as ArrowHead) : setDefaultEndHead(event.currentTarget.value as ArrowHead)}>{["none", "open", "solid", "hollow", "thick", "dot", "diamond", "open-diamond", "bar", "crow"].map(value => <option value={value}>{value}</option>)}</select></label></section></Show>
              </div>
            </aside></Show>
            
            <Show when={textDraft()}>{draft => <div class="text-editor-frame" style={{ left: `${textEditorViewportPosition(draft()).left}px`, top: `${textEditorViewportPosition(draft()).top}px`, width: `${editorWidth(draft()) * canvasState().zoom}px`, height: draft().height ? `${draft().height! * canvasState().zoom}px` : undefined, transform: `rotate(${(draft().rotation ?? 0) + groupEditTransforms().reduce((total, item) => total + item.rotation, 0)}deg)`, "justify-content": draft().verticalAlign === "bottom" ? "flex-end" : draft().verticalAlign === "middle" ? "center" : "flex-start", "font-size": `${draft().fontSize * canvasState().zoom}px`, "font-family": fontCss(draft().fontFamily), "font-weight": draft().bold ? 700 : 400, "font-style": draft().italic ? "italic" : "normal", "text-decoration": draft().underline ? "underline" : "none", "text-align": draft().textAlign, color: themeInk(draft().color, theme()), opacity: draft().opacity }}>
              <div ref={element => { requestAnimationFrame(() => { if (element.isConnected && textDraft()) { element.innerText = draft().value; element.focus(); const range = document.createRange(); range.selectNodeContents(element); range.collapse(false); const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); } }); }} class="canvas-text-editor" contentEditable={true} role="textbox" aria-label="Canvas text" aria-multiline="true" data-placeholder="Type here…" onInput={event => updateTextDraft(event.currentTarget.innerText)} onBlur={event => { const next = event.relatedTarget; if (!(next instanceof HTMLElement && next.closest(".style-pane"))) commitTextDraft(); }} onPointerDown={event => event.stopPropagation()} onPaste={event => { event.preventDefault(); const text = event.clipboardData?.getData("text/plain") ?? ""; const selection = window.getSelection(); if (selection?.rangeCount) { const range = selection.getRangeAt(0); range.deleteContents(); const node = document.createTextNode(text); range.insertNode(node); range.setStartAfter(node); range.collapse(true); selection.removeAllRanges(); selection.addRange(range); updateTextDraft(event.currentTarget.innerText); } }} onKeyDown={event => { event.stopPropagation(); if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) { event.preventDefault(); commitTextDraft(); if (event.key === "Escape") { setTool("select"); setStyleMenuMode("quick"); setSelectedIndices([]); setHoveredIndex(undefined); } } }} />
            </div>}</Show>
            <div class="canvas-help">Wheel to zoom <span>|</span> Hold Space or select the hand tool to pan <span>|</span> V to select and drag to move</div>
          </section>
        </>
      </Show>
      <Show when={contextMenu()}>{position => <div class="canvas-context-menu" role="menu" aria-label="Canvas context menu" style={{ left: `${position().x}px`, top: `${position().y}px` }} onClick={() => setContextMenu(undefined)} onKeyDown={event => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]; const index = buttons.indexOf(document.activeElement as HTMLButtonElement); buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus(); } }} ref={element => requestAnimationFrame(() => element.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus())}>
        <button role="menuitem" disabled={!selectedIndices().length} onClick={() => void copySelection()}>Copy <kbd>Ctrl C</kbd></button>
        <button role="menuitem" disabled={boardLocked()} onClick={() => void pasteSelection(position().world)}>Paste here <kbd>Ctrl V</kbd></button>
        <button role="menuitem" disabled={boardLocked() || !selectedIndices().length} onClick={() => insertCopies(selectedElements())}>Duplicate <kbd>Ctrl D</kbd></button>
        <button role="menuitem" disabled={boardLocked() || !groupActionEnabled()} onClick={groupSelection}>{groupSelected() ? "Ungroup" : "Group"} <kbd>Ctrl G</kbd></button>
        <button role="menuitem" disabled={!selectedIndices().length} onClick={() => fitDocumentToViewport(selectedElements())}>Zoom to selection <kbd>2</kbd></button>
        <button role="menuitem" onClick={() => fitDocumentToViewport(elements())}>Fit drawing <kbd>1</kbd></button>
        <button role="menuitem" disabled={!selectedIndices().length} onClick={() => { setExportScope("selection"); openExportOptions("png"); }}>Export selection…</button>
        <button role="menuitem" disabled={boardLocked() || !selectedIndices().length} onClick={deleteSelected}>Delete <kbd>Del</kbd></button>
      </div>}</Show>
      <Show when={radialMenu()}>{pos => {
        const targetIndex = pos().targetIndex;
        const target = targetIndex === undefined ? undefined : elements()[targetIndex];
        const canEditTarget = !!target && canMoveElement(target) && !boardLocked() && !readOnlyView();
        const copiedStyle = copiedObjectStyle();
        const canPasteStyle = !!copiedStyle && !boardLocked() && !readOnlyView() && selectedElements().some(item => item.type === copiedStyle.type || isShapeLike(item) && isShapeLikeType(copiedStyle.type));
        return <WindowsRadialMenu
          x={pos().x} y={pos().y} scale={interfaceScale()} activeTool={tool()} context={pos().context}
          width={tool() === "eraser" ? eraserSize() : selectedThickness()} color={selectedColor()}
          canEdit={!boardLocked() && !readOnlyView() && (pos().context === "canvas" || selectedIndices().some(index => !!elements()[index] && canMoveElement(elements()[index])))}
          canWidth={!boardLocked() && !readOnlyView() && (pos().context === "canvas" || !!target && "thickness" in target)}
          canFill={canEditTarget && quickHasShapeFill()}
          canLineStyle={canEditTarget && quickFocusedHasLineStyle()}
          canRoute={canEditTarget && !!target && isConnector(target) && !target.straightOnly && !orthogonalConnectors() && quickRouteChoices().length > 1}
          canEditText={canEditTarget && target?.type === "text"}
          canEditLabel={canEditTarget && !!target && (isLabelShape(target) || isConnector(target))}
          canEditGroup={canEditTarget && target?.type === "group"}
          canCopy={selectedIndices().length > 0} canUndo={canUndo() && !boardLocked()}
          canDuplicate={selectedIndices().length > 0 && !boardLocked() && !readOnlyView()}
          canDelete={deletableSelectionCount() > 0 && !boardLocked()}
          canCopyStyle={selectedIndices().length === 1}
          canPasteStyle={canPasteStyle}
          canGroup={groupActionEnabled() && !boardLocked() && !readOnlyView()}
          canUngroup={groupSelected() && selectedIndices().some(index => !!elements()[index] && elements()[index].type === "group" && canMoveElement(elements()[index])) && !boardLocked() && !readOnlyView()}
          onAction={handleRadialAction}
          onWidth={updateThickness}
          onColor={updateStrokeColor} onClose={() => setRadialMenu(null)}
        />;
      }}</Show>
      <Show when={showPressureCurve() && activePath()}><PressureCurveEditor onClose={() => setShowPressureCurve(false)} /></Show>
      
      
      <Show when={liveEditor() && activePath()}><Suspense fallback={null}><LiveDiagramPanel format={liveEditor()!.format} source={liveEditor()!.source} canEdit={!boardLocked() && !readOnlyView()} status={liveStatus()} linkedLine={liveLinkedLine()}
        onFormat={changeLiveFormat} onSource={updateLiveSource} onCaretLine={linkLiveLine} onTextarea={element => { liveTextarea = element; }}
        onExample={() => { const session = liveEditor(); if (session) { setLiveEditor({ ...session, source: LIVE_DIAGRAM_FORMATS.find(item => item.id === session.format)!.example }); scheduleLiveApply(0); } }} onClose={closeLiveEditor} /></Suspense></Show>
      <Show when={navigatorOpen() && activePath()}><Suspense fallback={null}><FrameNavigatorPanel pages={navigatorPages()} selectedFrameId={selectedFrameId()} canEdit={!readOnlyView()}
        onSelectPage={switchPage} onSelectFrame={goToFrame} onAddBookmark={addBookmark} onJumpBookmark={jumpToBookmark}
        onRenameBookmark={(pageId, id, name) => updateBookmarks(pageId, items => items.map(item => item.id === id ? { ...item, name: name.trim().slice(0, 60) || item.name } : item))}
        onDeleteBookmark={(pageId, id) => updateBookmarks(pageId, items => items.filter(item => item.id !== id))} onClose={() => setNavigatorOpen(false)} /></Suspense></Show>
      <Show when={outlineOpen() && activePath()}><Suspense fallback={null}><DocumentOutlineDialog pageName={currentPage()?.name ?? "Page"} entries={documentOutline()} selectedRoots={selectedSet()} onSelect={selectOutlineEntry} onClose={() => setOutlineOpen(false)} /></Suspense></Show>
      <Show when={styleLibraryOpen() && activePath()}><Suspense fallback={null}><StyleLibraryPanel
        library={activeStyleLibrary()} canEdit={!boardLocked() && !readOnlyView()} selection={styleSelectionInfo()} usage={styleTokenUsage} fontChoices={FONT_FAMILY_CHOICES}
        resolveColor={id => { const library = activeStyleLibrary(); const token = library.colors.find(item => item.id === id); return token ? resolveColorToken(library, token) : "#000000"; }}
        onEnableModes={enableStyleModes} onAddMode={addStyleMode} onRenameMode={renameStyleMode} onRemoveMode={removeStyleMode} onSetMode={setStyleMode}
        onAddColor={addColorStyle} onUpdateColor={updateColorStyle} onRemoveColor={id => removeStyleToken("colors", id)}
        onAddTextStyle={addTextStyle} onUpdateTextStyle={updateTextStyle} onRemoveTextStyle={id => removeStyleToken("textStyles", id)}
        onAddStrokeStyle={addStrokeStyle} onUpdateStrokeStyle={updateStrokeStyle} onRemoveStrokeStyle={id => removeStyleToken("strokeStyles", id)}
        onApply={applyStyleToSelection} onDetach={detachStyleFromSelection} onClose={() => setStyleLibraryOpen(false)} /></Suspense></Show>
      <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">{screenReaderMessage()}</div>
      <Show when={objectSearchOpen()}><ObjectSearchDialog query={objectSearchQuery()} replacement={objectReplaceText()} results={objectSearchMatches()} canReplace={!boardLocked() && !readOnlyView()} onQuery={setObjectSearchQuery} onReplacement={setObjectReplaceText} onSelect={selectObjectSearchResult} onReplace={replaceObjectSearchResult} onClose={() => setObjectSearchOpen(false)} /></Show>
      
      <Show when={namedSnapshotsOpen()}><div class="confirm-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setNamedSnapshotsOpen(false); }}><section class="confirm-dialog named-snapshots-dialog" role="dialog" aria-modal="true" aria-labelledby="named-snapshots-title"><header><div><span class="eyebrow">DOCUMENT HISTORY</span><h2 id="named-snapshots-title">Named versions</h2></div><button class="help-close" aria-label="Close named versions" onClick={() => setNamedSnapshotsOpen(false)}>&times;</button></header><p>Save up to ten local versions of this sketch. You can compare each with the open document and restore it as an unsaved change.</p><div class="named-snapshot-create"><label>Version name<input maxlength="80" value={namedSnapshotTitle()} onInput={event => setNamedSnapshotTitle(event.currentTarget.value)} /></label><button class="save-button" disabled={readOnlyView() || boardLocked() || !namedSnapshotTitle().trim()} onClick={saveNamedSnapshot}>Save current version</button></div><div class="named-snapshot-portability"><button class="quiet-button" disabled={!namedSnapshots().length || nativeBusy()} onClick={() => void exportNamedSnapshots()}>Export portable versions</button><button class="quiet-button" disabled={readOnlyView() || boardLocked() || nativeBusy()} onClick={() => void importNamedSnapshots()}>Import versions</button></div><Show when={namedSnapshots().length} fallback={<p>No named versions saved for this file yet.</p>}><ul class="named-snapshot-list">{namedSnapshots().map(record => <li><div><strong>{record.name}</strong><small>{new Date(record.createdAt).toLocaleString()}</small></div><button class="quiet-button" onClick={() => compareNamedSnapshot(record)}>Compare</button><button class="quiet-button" disabled={readOnlyView() || boardLocked()} onClick={() => restoreNamedSnapshot(record)}>Restore</button><button class="quiet-button" onClick={() => deleteNamedSnapshot(record)}>Delete</button></li>)}</ul></Show><Show when={snapshotVisuals()}>{visuals => <section class="named-snapshot-visual-compare"><figure><figcaption>Saved version</figcaption><img src={visuals().before} alt="Canvas preview of the saved version" /></figure><figure><figcaption>Current sketch</figcaption><img src={visuals().current} alt="Canvas preview of the current sketch" /></figure></section>}</Show><Show when={snapshotComparison().length}><section class="named-snapshot-diff"><strong>Comparison with current document</strong><ul>{snapshotComparison().map(change => <li>{change}</li>)}</ul></section></Show><div><button class="quiet-button" onClick={() => setNamedSnapshotsOpen(false)}>Done</button></div></section></div></Show>
      
      
      
      
      
      <Show when={importSummary()}>{summary => <div class="confirm-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setImportSummary(undefined); }}><section class="confirm-dialog import-fidelity-dialog" role="dialog" aria-modal="true" aria-labelledby="import-fidelity-title"><header><div><span class="eyebrow">{summary().format} IMPORT</span><h2 id="import-fidelity-title">Import compatibility</h2></div><button class="help-close" aria-label="Close import report" onClick={() => setImportSummary(undefined)}>&times;</button></header><p>{summary().fileName} was added as editable SketchDraw objects. The counts summarize imported content and any known conversion losses.</p><dl><div><dt>Kept</dt><dd>{summary().kept}</dd></div><div><dt>Simplified</dt><dd>{summary().simplified}</dd></div><div><dt>Skipped</dt><dd>{summary().skipped}</dd></div></dl><Show when={summary().details?.length}><ul class="import-fidelity-details"><For each={summary().details}>{detail => <li>{detail}</li>}</For></ul></Show><footer><button class="save-button" onClick={() => setImportSummary(undefined)}>Done</button></footer></section></div>}</Show>
      
      <Show when={webEmbedDialog()}><div class="confirm-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setWebEmbedDialog(false); }}><section class="confirm-dialog web-embed-dialog" role="dialog" aria-modal="true" aria-labelledby="web-embed-title"><header><div><span class="eyebrow">CANVAS CONTENT</span><h2 id="web-embed-title">Embed a web page</h2></div><button class="help-close" aria-label="Close web embed dialog" onClick={() => setWebEmbedDialog(false)}>&times;</button></header><p>Add a lightweight card to the canvas. Double-click it to load the live page. YouTube, Vimeo, Google Drive, Google Docs, and websites that allow embedded views can preview here; others can still open in your browser.</p><label>HTTPS address<input autofocus type="url" maxlength="2048" value={webEmbedInput()} placeholder="https://example.com" onInput={event => { setWebEmbedInput(event.currentTarget.value); setWebEmbedError(""); }} onKeyDown={event => { if (event.key === "Enter") insertWebEmbed(); }} /></label><Show when={webEmbedError()}><p class="web-embed-error" role="alert">{webEmbedError()}</p></Show><div><button class="quiet-button" onClick={() => setWebEmbedDialog(false)}>Cancel</button><button class="save-button" disabled={boardLocked() || !webEmbedInput().trim()} onClick={insertWebEmbed}>Add to canvas</button></div></section></div></Show>
      
      <Show when={pageDialog()}><div class="confirm-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setPageDialog(undefined); }}><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="page-dialog-title"><h2 id="page-dialog-title">{pageDialog() === "rename" ? "Rename page" : "Delete page?"}</h2><Show when={pageDialog() === "rename"} fallback={<p>Delete “{currentPage()?.name}” and its contents? This page deletion cannot be undone.</p>}><label>Page name<input autofocus maxlength="80" value={pageName()} onInput={event => setPageName(event.currentTarget.value)} onKeyDown={event => { if (event.key === "Enter" && pageName().trim()) confirmPageDialog(); }} /></label></Show><div><button class="quiet-button" onClick={() => setPageDialog(undefined)}>Cancel</button><button class={pageDialog() === "delete" ? "danger-button" : "save-button"} disabled={boardLocked() || (pageDialog() === "rename" && !pageName().trim())} onClick={confirmPageDialog}>{pageDialog() === "rename" ? "Rename" : "Delete page"}</button></div></section></div></Show>
      <Show when={renameFileOpen()}><div class="confirm-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setRenameFileOpen(false); }}><section class="confirm-dialog rename-file-dialog" role="dialog" aria-modal="true" aria-labelledby="rename-file-title"><h2 id="rename-file-title">Rename sketch file</h2><p>Choose a new name for <strong>{displayNameForPath(activePath() ?? "")}</strong>. The <code>.sketch</code> extension is kept automatically.</p><Show when={renameFileError()}><p class="rename-file-error" role="alert">{renameFileError()}</p></Show><label>File name<input autofocus maxlength="180" value={renameFileName()} onInput={event => setRenameFileName(event.currentTarget.value)} onKeyDown={event => { if (event.key === "Enter" && renameFileName().trim()) void confirmRenameFile(); }} /></label><div><button class="quiet-button" disabled={nativeBusy()} onClick={() => setRenameFileOpen(false)}>Cancel</button><button class="save-button" disabled={!renameFileName().trim() || nativeBusy() || documentBusy()} onClick={() => void confirmRenameFile()}>{nativeBusy() ? "Renaming…" : "Rename file"}</button></div></section></div></Show>
      <Show when={exportOptionsOpen()}><div class="confirm-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setExportOptionsOpen(false); }}><section class="confirm-dialog export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <header class="export-heading"><div><span class="eyebrow">EXPORT PREVIEW</span><h2 id="export-title">Export {exportFormat().toUpperCase()}</h2></div><button class="help-close" aria-label="Close export dialog" onClick={() => setExportOptionsOpen(false)}>&times;</button></header>
        <div class="export-layout"><div class="export-controls"><p>Choose what to export and review the result before saving.</p>
          <div class="export-scope">{(["drawing", "selection", "viewport", "region", "frame"] as const).map(scope => <button class={exportScope() === scope ? "active" : ""} disabled={(scope === "selection" && !selectedIndices().length) || (scope === "region" && !exportMarqueeRegion()) || (scope === "frame" && !selectedFrameElement()) || (exportFormat() === "pdf" && pdfPageSet() !== "current" && scope !== "drawing")} onClick={() => setExportScope(scope)}>{scope === "drawing" ? "Whole drawing" : scope === "selection" ? "Selection" : scope === "viewport" ? "Viewport" : scope === "region" ? "Marquee region" : "Frame"}</button>)}</div>
          <Show when={exportScope() !== "viewport" && exportScope() !== "region"}><label class="export-padding-control">Content padding (canvas units)<input type="number" min="0" max="2000" step="1" value={exportPadding()} onInput={event => setExportPadding(Math.max(0, Math.min(2000, Number(event.currentTarget.value) || 0)))} /></label></Show>
          <label class="export-transparent"><input type="checkbox" checked={exportGrid()} onChange={event => setExportGrid(event.currentTarget.checked)} /> Include visible grid</label>
          <Show when={exportFormat() === "pdf"}>
            <section class="pdf-settings"><div class="pdf-setting-heading">Sketch pages</div><div class="pdf-choice-row"><button class={pdfPageSet() === "current" ? "active" : ""} onClick={() => { setPdfPageSet("current"); setPdfPreviewPage(1); }}>Current page</button><button disabled={!allFrameExportTargets().length} class={pdfPageSet() === "frames" ? "active" : ""} onClick={() => { setPdfPageSet("frames"); setExportScope("drawing"); setPdfLayout("fit"); setPdfPreviewPage(1); }}>Each frame ({allFrameExportTargets().length})</button><button class={pdfPageSet() === "all" ? "active" : ""} onClick={() => { setPdfPageSet("all"); setExportScope("drawing"); setPdfLayout("fit"); setPdfPreviewPage(1); }}>All pages ({pages().length})</button><button class={pdfPageSet() === "range" ? "active" : ""} onClick={() => { setPdfPageSet("range"); setExportScope("drawing"); setPdfLayout("fit"); setPdfRangeStart(value => Math.min(value, pages().length)); setPdfRangeEnd(pages().length); setPdfPreviewPage(1); }}>Page range</button></div><Show when={pdfPageSet() === "range"}><div class="pdf-custom-size"><label>From page<input type="number" min="1" max={pages().length} value={pdfRangeStart()} onInput={event => setPdfRangeStart(Math.max(1, Math.min(pages().length, Number(event.currentTarget.value))))} /></label><label>To page<input type="number" min={pdfRangeStart()} max={pages().length} value={pdfRangeEnd()} onInput={event => setPdfRangeEnd(Math.max(pdfRangeStart(), Math.min(pages().length, Number(event.currentTarget.value))))} /></label></div></Show><div class="pdf-setting-heading">Paper size</div><div class="pdf-paper-grid">{([{ id: "fit", label: "Fit to content" }, { id: "a0", label: "A0" }, { id: "a1", label: "A1" }, { id: "a2", label: "A2" }, { id: "a3", label: "A3" }, { id: "a4", label: "A4" }, { id: "a5", label: "A5" }, { id: "b4", label: "B4" }, { id: "b5", label: "B5" }, { id: "letter", label: "Letter" }, { id: "legal", label: "Legal" }, { id: "tabloid", label: "Tabloid" }, { id: "executive", label: "Executive" }, { id: "custom", label: "Custom" }] as const).map(({ id, label }) => <button type="button" class={pdfPaper() === id ? "active" : ""} aria-pressed={pdfPaper() === id} onClick={() => changePdfPaper(id)}>{label}</button>)}</div><Show when={pdfPaper() === "fit"}><small class="export-quality-note">Matches the content bounds and padding. Multi-page exports use a page size that fits the largest selected page.</small></Show>
              <Show when={pdfPaper() === "custom"}><div class="pdf-custom-size"><label>Width (mm)<input type="number" min="25" max="1000" value={pdfCustomWidthMm()} onInput={event => { setPdfCustomWidthMm(Number(event.currentTarget.value)); if (pdfDpi() === 300 && !pdfQualityFits(300)) setPdfDpi(150); }} /></label><label>Height (mm)<input type="number" min="25" max="1000" value={pdfCustomHeightMm()} onInput={event => { setPdfCustomHeightMm(Number(event.currentTarget.value)); if (pdfDpi() === 300 && !pdfQualityFits(300)) setPdfDpi(150); }} /></label></div></Show>
              <Show when={pdfPaper() !== "fit"}><div class="pdf-setting-heading">Orientation</div><div class="pdf-choice-row"><button class={pdfOrientation() === "portrait" ? "active" : ""} onClick={() => setPdfOrientation("portrait")}><svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="1"/></svg><span>Portrait</span></button><button class={pdfOrientation() === "landscape" ? "active" : ""} onClick={() => setPdfOrientation("landscape")}><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="1"/></svg><span>Landscape</span></button></div></Show>
              <div class="pdf-setting-heading">Page layout</div><div class="pdf-choice-row"><button class={pdfLayout() === "fit" ? "active" : ""} onClick={() => { setPdfLayout("fit"); setPdfPreviewPage(1); }}><svg viewBox="0 0 24 24"><path d="M6 4h12v16H6zM9 8h6m-6 4h6m-6 4h4"/></svg><span>Fit on one page</span></button><button disabled={pdfPageSet() !== "current" || pdfColorMode() === "cmyk" || pdfPaper() === "fit"} class={pdfLayout() === "tiled" ? "active" : ""} onClick={() => { setPdfLayout("tiled"); if (pdfDpi() === 300 && !pdfQualityFits(300)) setPdfDpi(150); setPdfPreviewPage(1); }}><svg viewBox="0 0 24 24"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg><span>Multiple pages</span></button></div>
              <div class="pdf-custom-size pdf-output-settings"><Show when={pdfLayout() === "tiled"}><div class="pdf-quality-control"><div class="pdf-setting-heading">Raster quality</div><div class="pdf-quality-grid"><button type="button" class={pdfDpi() === 150 ? "active" : ""} aria-pressed={pdfDpi() === 150} onClick={() => setPdfDpi(150)}>Standard · 150 DPI</button><button type="button" class={pdfDpi() === 300 ? "active" : ""} aria-pressed={pdfDpi() === 300} disabled={!pdfQualityFits(300)} onClick={() => setPdfDpi(300)}>High · 300 DPI</button></div><small>Raster quality controls are capped at 60 megapixels per page and 240 megapixels per export.</small><Show when={!pdfQualityFits(pdfDpi())}><small class="export-limit-message">Selected PDF quality exceeds the output budget. Choose standard resolution or reduce the page count.</small></Show></div></Show><Show when={pdfLayout() === "fit"}><small class="export-quality-note">Fit-to-page PDF uses vector output and remains crisp at any resolution.</small></Show><label>Margins (mm)<input type="number" min="0" max="50" value={pdfMarginMm()} onInput={event => { setPdfMarginMm(Number(event.currentTarget.value)); if (pdfDpi() === 300 && !pdfQualityFits(300)) setPdfDpi(150); }} /></label></div>
              <Show when={pdfLayout() === "tiled"}><div class="pdf-custom-size pdf-output-settings"><label>Artwork width (px)<input type="number" min="1" max="12000" value={exportWidth()} onInput={event => setExportWidth(Number(event.currentTarget.value))} /></label><label>Artwork height (px)<input type="number" min="1" max="12000" value={exportHeight()} onInput={event => setExportHeight(Number(event.currentTarget.value))} /></label></div><label class="pdf-overlap-control">Page overlap <input type="range" min="0" max="20" value={pdfOverlapMm()} onInput={event => setPdfOverlapMm(Number(event.currentTarget.value))} /><span>{pdfOverlapMm()} mm</span></label></Show>
              <div class="pdf-custom-size pdf-output-settings"><label>Print color mode<select value={pdfColorMode()} disabled={pdfLayout() === "tiled"} onChange={event => setPdfColorMode(event.currentTarget.value as "rgb" | "cmyk" | "grayscale")}><option value="rgb">RGB color</option><option value="cmyk">CMYK press colors</option><option value="grayscale">Grayscale</option></select></label><label>Bleed (mm)<input type="number" min="0" max="20" value={pdfBleedMm()} onInput={event => setPdfBleedMm(Math.max(0, Math.min(20, Number(event.currentTarget.value))))} /></label></div><div class="pdf-custom-size pdf-output-settings"><label>PDF header<input maxlength="100" value={pdfHeader()} onInput={event => setPdfHeader(event.currentTarget.value)} placeholder="Optional header" /></label><label>PDF footer<input maxlength="100" value={pdfFooter()} onInput={event => setPdfFooter(event.currentTarget.value)} placeholder="Optional footer" /></label></div><label class="export-transparent"><input type="checkbox" checked={pdfCropMarks()} onChange={event => setPdfCropMarks(event.currentTarget.checked)} /> Add crop marks</label><div class="pdf-page-count"><strong>{pdfMetrics().pageCount} {pdfMetrics().pageCount === 1 ? "page" : "pages"}</strong><span>{pdfLayout() === "fit" ? "Vector shapes, selectable text, and images fit the printable area." : `${pdfMetrics().columns} columns by ${pdfMetrics().rows} rows, with matching edges overlapping.`}</span></div>
            </section>
          </Show>
          <Show when={exportFormat() !== "pdf"}><section class="export-size-settings">
            <div class="pdf-setting-heading">Output size</div>
            <div class="export-paper-grid"><button type="button" class={exportPaper() === "fit" ? "active" : ""} aria-pressed={exportPaper() === "fit"} onClick={() => chooseExportPaper("fit")}><strong>Fit to content</strong><small>Content + padding</small></button>{([{ id: "a0", label: "A0", detail: "841 × 1189 mm" }, { id: "a1", label: "A1", detail: "594 × 841 mm" }, { id: "a2", label: "A2", detail: "420 × 594 mm" }, { id: "a3", label: "A3", detail: "297 × 420 mm" }, { id: "a4", label: "A4", detail: "210 × 297 mm" }, { id: "a5", label: "A5", detail: "148 × 210 mm" }, { id: "b4", label: "B4", detail: "250 × 353 mm" }, { id: "b5", label: "B5", detail: "176 × 250 mm" }, { id: "letter", label: "Letter", detail: "8.5 × 11 in" }, { id: "legal", label: "Legal", detail: "8.5 × 14 in" }, { id: "tabloid", label: "Tabloid", detail: "11 × 17 in" }, { id: "slide", label: "Slide", detail: "16:9 · 13.33 in" }, { id: "square", label: "Square", detail: "10 × 10 in" }, { id: "custom", label: "Custom", detail: "Set pixels" }] as const).map(({ id, label, detail }) => <button type="button" class={exportPaper() === id ? "active" : ""} aria-pressed={exportPaper() === id} title={detail} onClick={() => chooseExportPaper(id)}><strong>{label}</strong><small>{detail}</small></button>)}</div>
            <Show when={exportPaper() === "fit"}><p class="export-quality-note">{exportScope() === "viewport" || exportScope() === "region" ? "Uses the captured viewport or marquee bounds." : `Fits the current ${exportScope() === "selection" ? "selection" : exportScope() === "frame" ? "frame" : "drawing"} bounds with ${exportPadding()} canvas units of padding on each edge; adjust Content padding above.`}</p></Show>
            <Show when={exportPaper() !== "custom" && exportPaper() !== "fit"}><div class="pdf-setting-heading">Orientation</div><div class="pdf-choice-row"><button type="button" class={exportOrientation() === "portrait" ? "active" : ""} aria-pressed={exportOrientation() === "portrait"} onClick={() => chooseExportOrientation("portrait")}>Portrait</button><button type="button" class={exportOrientation() === "landscape" ? "active" : ""} aria-pressed={exportOrientation() === "landscape"} onClick={() => chooseExportOrientation("landscape")}>Landscape</button></div></Show>
            <div class="export-dimensions"><label>Width (base px)<input type="number" min="1" max="12000" value={exportWidth()} onInput={event => changeExportBaseDimension("width", Number(event.currentTarget.value))} /></label><span>×</span><label>Height (base px)<input type="number" min="1" max="12000" value={exportHeight()} onInput={event => changeExportBaseDimension("height", Number(event.currentTarget.value))} /></label></div>
            <Show when={exportFormat() === "png"}><div class="pdf-setting-heading">PNG resolution</div><div class="export-quality-grid">{([{ id: "screen", label: "Screen", detail: "96 DPI · 1×" }, { id: "high", label: "High", detail: "144 DPI · 1.5×" }, { id: "print", label: "Print", detail: "300 DPI · 3.125×" }] as const).map(({ id, label, detail }) => <button type="button" class={exportQuality() === id ? "active" : ""} aria-pressed={exportQuality() === id} disabled={!exportPngDimensionsFit(id)} onClick={() => setExportQuality(id)}><strong>{label}</strong><small>{detail}</small></button>)}</div><p class="export-quality-note">Higher resolution sharpens vector lines and text. Embedded raster images retain their source resolution.</p><Show when={!exportPngDimensionsFit()}><p class="export-limit-message" role="alert">This size exceeds the 12,000 px or 60 megapixel limit at the selected quality. Choose a smaller size or lower resolution.</p></Show></Show>
            <Show when={exportFormat() === "svg"}><p class="export-quality-note">SVG is vector based and remains crisp at any zoom. Paper presets set its physical page ratio.</p></Show>
          </section><label class="export-transparent"><input type="checkbox" checked={exportTransparent()} onChange={event => setExportTransparent(event.currentTarget.checked)} /> Transparent background</label></Show>
          <div class="export-actions"><button class="quiet-button" onClick={() => setExportOptionsOpen(false)}>Cancel</button><button class="save-button" disabled={exportFormat() === "png" ? !exportPngDimensionsFit() : exportFormat() === "pdf" && !pdfQualityFits(pdfDpi())} onClick={() => { const format = exportFormat(); setExportOptionsOpen(false); void exportAs(format); }}>Export {exportFormat().toUpperCase()}{exportFormat() === "pdf" ? ` (${pdfMetrics().pageCount} pages)` : exportFormat() === "png" ? ` (${exportPngDimensions().width} x ${exportPngDimensions().height} px)` : ""}</button></div>
        </div><div class="export-preview-panel"><div class="export-preview-label"><strong>Preview</strong><Show when={exportFormat() === "pdf"} fallback={<span>{exportFormat() === "png" ? exportPngDimensions().width : exportWidth()} &times; {exportFormat() === "png" ? exportPngDimensions().height : exportHeight()} px</span>}><div class="pdf-preview-pages"><button disabled={pdfPreviewPage() <= 1} aria-label="Previous PDF page" onClick={() => setPdfPreviewPage(value => Math.max(1, value - 1))}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10 3-5 5 5 5"/></svg></button><span>Page {pdfPreviewPage()} of {pdfMetrics().pageCount}</span><button disabled={pdfPreviewPage() >= pdfMetrics().pageCount} aria-label="Next PDF page" onClick={() => setPdfPreviewPage(value => Math.min(pdfMetrics().pageCount, value + 1))}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button></div></Show></div><div class="export-preview-frame" classList={{ transparent: exportFormat() !== "pdf" && exportTransparent() }}><canvas ref={exportPreviewCanvas} aria-label={`${exportFormat().toUpperCase()} export preview`} /></div><small>{exportFormat() === "pdf" && pdfPageSet() === "frames" ? `Frame ${allFrameExportTargets()[pdfPreviewPage() - 1]?.frame.container?.name ?? ""} · ${allFrameExportTargets()[pdfPreviewPage() - 1]?.page.name ?? ""} · ${pdfPreviewPage()} of ${allFrameExportTargets().length}` : exportFormat() === "pdf" && pdfPageSet() === "all" ? `Sketch page ${pdfPreviewPage()} of ${pages().length}` : exportScope() === "drawing" ? "Whole drawing" : exportScope() === "selection" ? "Selected objects" : exportScope() === "region" ? "Marquee region" : exportScope() === "frame" ? "Selected frame" : "Current viewport"}{exportFormat() === "pdf" ? ` / ${pdfPageSpec().widthMm.toFixed(0)} x ${pdfPageSpec().heightMm.toFixed(0)} mm / ${pdfDpi()} DPI` : exportTransparent() ? " / transparent" : " / whiteboard background"}</small></div></div>
      </section></div></Show>
      <Show when={recoveryPrompt()}>{(recovery) => <div class="confirm-backdrop"><section class="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="recovery-title"><h2 id="recovery-title">Recover unsaved work?</h2><p>SketchDraw found a local recovery copy for <strong>{recovery().path.split(/[\\/]/).pop()}</strong>. Restore it or continue with the saved file.</p><div><button class="quiet-button" onClick={discardRecovery}>Use saved file</button><button class="save-button" onClick={restoreRecovery}>Restore recovery</button></div></section></div>}</Show>
      <Show when={syncConflict()}>{(conflict) => <div class="confirm-backdrop"><section class="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="conflict-title"><h2 id="conflict-title">File changed elsewhere</h2><p><strong>{displayPathName(conflict().path)}</strong> changed after you opened it, so SketchDraw paused this save to protect the newer copy. Your current work is still open. Save it as a separate file or load the disk version, which replaces your current work.</p><div class="conflict-actions"><button class="quiet-button" onClick={() => void saveAs()}>Save my version as…</button><button class="quiet-button" onClick={reloadConflictingFile}>Load disk version</button></div></section></div>}</Show>
      <Show when={showClearConfirm()}><div class="confirm-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) setShowClearConfirm(false); }}><section class="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="clear-title"><h2 id="clear-title">Clear this canvas?</h2><p>This will remove all {elements().length} items from the open sketch. You can undo this action.</p><div><button class="quiet-button" onClick={() => setShowClearConfirm(false)}>Cancel</button><button class="danger-button" onClick={() => { if (elements().length && !boardLocked()) { pushUndo(cloneElements(elements())); setElements([]); setSelectedIndices([]); setDirty(true); } setShowClearConfirm(false); }}>Clear canvas</button></div></section></div></Show>
      </Show>
      
      <Show when={isWindowsPlatform()}><Suspense fallback={null}><WindowsCommandPalette open={commandPaletteOpen()} commands={windowsCommands()} onClose={() => setCommandPaletteOpen(false)} /></Suspense></Show>
      <Show when={isWindowsPlatform() && shortcutDialogOpen()}><Suspense fallback={null}><WindowsKeyboardShortcutsDialog shortcuts={shortcuts()} referenceShortcuts={windowsShortcutReference} onChange={setWindowsShortcut} onReset={resetWindowsShortcuts} onClose={() => setShortcutDialogOpen(false)} /></Suspense></Show>
      <Show when={helpOpen()}><Suspense fallback={null}><HelpDialog open onClose={() => setHelpOpen(false)} /></Suspense></Show>
      <Show when={error()}><div class="error-toast" role="alert">{error()}<button onClick={() => setError("")}>Dismiss</button></div></Show>
    </main>
  );
}

export default App;

