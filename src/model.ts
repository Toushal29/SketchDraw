export type Point = { x: number; y: number };
export type StrokePoint = Point & { pressure?: number; tiltX?: number; tiltY?: number; orientation?: number };
export type ArrowHead = "none" | "open" | "solid" | "hollow" | "thick" | "dot" | "diamond" | "open-diamond" | "bar" | "crow";
export type FlowchartShape = "process" | "terminator" | "decision" | "data" | "document" | "multi-document" | "database" | "predefined-process" | "internal-storage" | "preparation" | "manual-input" | "manual-operation" | "connector" | "off-page" | "delay" | "stored-data" | "display" | "merge" | "extract" | "collate" | "sort" | "summing-junction" | "or" | "loop-limit" | "loop-start" | "loop-end" | "alternate-process" | "card" | "punched-tape" | "sequential-data" | "direct-data" | "cloud" | "star" | "lightning" | "heart" | "callout" | "gear" | "hexagon" | "parallelogram" | "trapezoid" | "pentagon" | "octagon" | "chevron" | "cross" | "folder" | "note" | "cube" | "rounded-rectangle" | "shield" | "right-arrow" | "left-arrow" | "double-arrow" | "up-arrow" | "down-arrow" | "ring" | "pie-slice" | "wave" | "banner" | "teardrop" | "funnel";
export type ArrowRoute = "straight" | "elbow" | "curve" | "forked" | "loop" | "jagged";
export type LineRoute = "straight" | "elbow" | "curve";
export type StrokeStyle = "solid" | "dashed" | "dotted" | "double";
export type LayerFlags = { id?: string; hidden?: boolean; locked?: boolean; rotation?: number; aspectLocked?: boolean; layerId?: string; layerName?: string; altText?: string; href?: string; tooltip?: string; styleBindings?: StyleBindings; layoutFill?: boolean; liveSourceId?: string; liveKey?: string; liveSource?: { format: LiveDiagramFormat; source: string }; d2?: D2Metadata };
/** `value` is the first mode's color; `modeValues` holds the others. `aliasOf` makes the token follow another color token. */
export type ColorToken = { id: string; name: string; value: string; modeValues?: Record<string, string>; aliasOf?: string };
export type StyleMode = { id: string; name: string };
export type TextStyleToken = { id: string; name: string; fontSize: number; fontFamily: FontFamily; bold?: boolean; italic?: boolean; underline?: boolean; textAlign?: "left" | "center" | "right" | "justify" };
export type StrokeStyleToken = { id: string; name: string; thickness: number; lineStyle: StrokeStyle };
export type StyleLibrary = { colors: ColorToken[]; textStyles: TextStyleToken[]; strokeStyles: StrokeStyleToken[]; modes?: StyleMode[]; activeModeId?: string };
export type StyleSlot = "stroke" | "fill" | "text" | "textStyle" | "strokeStyle";
/** `applied` records the literal values last written by the token, so a later manual edit detaches the binding. */
export type StyleBindings = Partial<Record<StyleSlot, { id: string; applied: string }>>;
/** Languages the live diagram editor turns into editable shapes. */
export type LiveDiagramFormat = "mermaid" | "plantuml" | "d2";
export type FontFamily = "sans" | "hand" | "serif" | "mono" | "rounded" | "display";
export type EdgeStyle = "sharp" | "rounded" | "pill" | "cut";

// ── Visual effect types ──
export type GradientStop = { offset: number; color: string };
export type GradientFill = { type: "linear" | "radial"; angle?: number; stops: GradientStop[] };
export type PatternFillType = "hatch" | "crosshatch" | "dots" | "diagonal" | "horizontal-lines" | "vertical-lines" | "custom";
export type PatternFill = { type: PatternFillType; color: string; spacing?: number; thickness?: number; svgPattern?: string };
export type DropShadow = { offsetX: number; offsetY: number; blur: number; spread?: number; color: string };
export type BlendMode = "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "color-dodge" | "color-burn" | "hard-light" | "soft-light" | "difference" | "exclusion";

// ── Pressure and stroke dynamics ──
export type PressureCurvePoint = { input: number; output: number };
export type PressureCurve = { points: PressureCurvePoint[]; minThickness: number; maxThickness: number };
export type StrokeDynamics = "pressure" | "velocity" | "tilt";
export type StrokeSmoothingProfile = { dynamics: StrokeDynamics; strength: number; curve?: PressureCurvePoint[] };

// ── Symmetry ──
export type SymmetryMode = "off" | "horizontal" | "vertical" | "quad" | "radial";
export type SymmetryConfig = { mode: SymmetryMode; axes?: number; center?: Point };

// ── Ghost layer ──
export type GhostLayerConfig = { sourcePageId: string; opacity: number; tint?: string };

export type FreehandElement = LayerFlags & { type: "freehand"; points: StrokePoint[]; color: string; thickness: number; opacity?: number; closedPath?: boolean; smoothingProfile?: StrokeSmoothingProfile };
export type ConnectionPoint = { id: string; name: string; anchor: Point };
export type AutoLayoutConfig = { direction: "horizontal" | "vertical" | "grid"; gap: number; padding: number; align: "start" | "center" | "end" | "stretch"; wrap?: boolean; columns?: number };
export type ContainerMetadata = { kind: "frame" | "container" | "swimlane"; name: string; autoLayout?: AutoLayoutConfig; background?: string; showBorder?: boolean; showLabel?: boolean; borderColor?: string; borderThickness?: number; borderStyle?: StrokeStyle; clipChildren?: boolean; autoResize?: boolean; lockedSize?: boolean; collapsed?: boolean; expandedBounds?: Bounds; padding?: number; scrollDirection?: "vertical" | "horizontal" | "both"; connectionPoints?: ConnectionPoint[] };
export type CanvasLayer = { id: string; name: string; parentId?: string; hidden?: boolean; locked?: boolean; order: number };
export type CanvasLayerVisibilityPreset = { id: string; name: string; hiddenLayerIds: string[] };
export type ReviewCommentMessage = { id: string; author: string; text: string; createdAt: number };
export type ReviewCommentThread = { id: string; elementId?: string; anchor: Point; messages: ReviewCommentMessage[]; resolved?: boolean };
export type ForkBranch = { end?: Point; routePoints?: Point[]; endHead?: ArrowHead; endBinding?: Binding };
export type ShapeElement = LayerFlags & { type: "rectangle" | "circle" | "diamond" | "triangle" | "flowchart" | "line" | "arrow" | "svgPath"; x: number; y: number; w: number; h: number; color: string; thickness: number; fillColor?: string; fillOpacity?: number; opacity?: number; gradientFill?: GradientFill; patternFill?: PatternFill; dropShadow?: DropShadow; blendMode?: BlendMode; lineStyle?: StrokeStyle; edgeStyle?: EdgeStyle; cornerRadius?: number; flowchartShape?: FlowchartShape; shapeAdjustments?: { shaft?: number; head?: number; inset?: number }; pathData?: string; pathWidth?: number; pathHeight?: number; fillRule?: "nonzero" | "evenodd"; svgStroke?: boolean; svgNonScalingStroke?: boolean; connectionPoints?: ConnectionPoint[]; lineRoute?: LineRoute; arrowRoute?: ArrowRoute; autoRoute?: boolean; straightOnly?: boolean; routeWaypoints?: Point[]; startHead?: ArrowHead; endHead?: ArrowHead; startBinding?: Binding; endBinding?: Binding; routePoints?: Point[]; forkUpper?: ForkBranch; forkLower?: ForkBranch; label?: ShapeLabel; connectorLabels?: ShapeLabel[] };
export type TextElement = LayerFlags & { type: "text"; x: number; y: number; text: string; color: string; fontSize: number; fontFamily?: FontFamily; bold?: boolean; italic?: boolean; underline?: boolean; textAlign?: "left" | "center" | "right" | "justify"; listType?: "none" | "bullet" | "number"; wrapWidth?: number; opacity?: number; dropShadow?: DropShadow; blendMode?: BlendMode };
export type ImageElement = LayerFlags & { type: "image"; x: number; y: number; w: number; h: number; dataUrl: string; sourceWidth?: number; sourceHeight?: number; cropX?: number; cropY?: number; cropW?: number; cropH?: number; opacity?: number; previewUrl?: string; dropShadow?: DropShadow; blendMode?: BlendMode };
export type NoteKind = "note" | "sticky" | "checklist";
export type ChecklistItem = { id: string; type: "task"; text: string; checked: boolean; level: number } | { id: string; type: "heading"; text: string };
export type NoteMetadata = { kind: NoteKind; content: string; checklist?: { items: ChecklistItem[] }; title?: string; width?: number; height?: number; fontSize?: number; collapsed?: boolean; scrollY?: number; contentHeight?: number; tags?: string[] };
export type D2LayoutDirection = "up" | "down" | "right" | "left";
/** D2 source attributes retained when their meaning cannot be represented by geometry alone. */
export type D2Metadata = { shape?: string; icon?: string; near?: string; fill?: string; stroke?: string; fontColor?: string; strokeWidth?: number; strokeDash?: string; fontSize?: number; gridRows?: number; gridColumns?: number; sequenceKind?: "participant" | "message"; sequenceOrder?: number; layout?: { direction?: D2LayoutDirection; gridGap?: number; horizontalGap?: number; verticalGap?: number; padding?: number } };
export type GroupElement = LayerFlags & { type: "group"; elements: Element[]; bounds?: Bounds; container?: ContainerMetadata; note?: NoteMetadata; connectionPoints?: ConnectionPoint[] };
export type Element = FreehandElement | ShapeElement | TextElement | ImageElement | GroupElement;
export type Tool = "select" | "pan" | "pen" | "laser" | "rectangle" | "circle" | "diamond" | "triangle" | "flowchart" | "line" | "arrow" | "text" | "bucket" | "eraser" | "crop";
export type ToolbarItem = Tool | "lasso" | "paintBrushes" | "measure" | "pathEdit" | "frame" | "codeData" | "image";
export type CanvasGuide = { axis: "x" | "y"; position: number };
export type CanvasState = { zoom: number; panX: number; panY: number; backgroundColor: string; boardColorFollowsTheme?: boolean; guides?: CanvasGuide[] };
export type CanvasBookmark = { id: string; name: string; zoom: number; panX: number; panY: number };
export type SketchPage = { id: string; bookmarks?: CanvasBookmark[]; name: string; canvasState: CanvasState; elements: Element[]; layers?: CanvasLayer[]; visibilityPresets?: CanvasLayerVisibilityPreset[]; styleLibrary?: StyleLibrary; comments?: ReviewCommentThread[]; ghostLayer?: GhostLayerConfig };
export type WindowsSyncMetadata = { version: 1; updatedAt: number; deviceId: string; clocks: Record<string, number>; tombstones: Record<string, number> };
export const SKETCH_FORMAT_VERSION = 4 as const;
/** Clipboard payloads use the v4 document format. */
export const SKETCH_CLIPBOARD_VERSION = 4 as const;
export type SketchFileDocumentV4 = { format: "SketchDraw"; version: typeof SKETCH_FORMAT_VERSION; canvas: { activePageId: string; pages: SketchPage[] }; windowsSync?: WindowsSyncMetadata };
export type SketchFile = { format: "SketchDraw"; version: typeof SKETCH_FORMAT_VERSION; activePageId: string; pages: SketchPage[]; windowsSync?: WindowsSyncMetadata };
export type Preview = { type: Exclude<Tool, "select" | "pan" | "laser" | "text" | "bucket" | "eraser" | "crop">; start: Point; end: Point; color: string; thickness: number; opacity?: number; flowchartShape?: FlowchartShape; lineRoute?: LineRoute; arrowRoute?: ArrowRoute; alignmentGuide?: { axis: "x" | "y"; coordinate: number } };
export type Bounds = { x: number; y: number; w: number; h: number };
export type CanvasSnapTarget = { coordinate: number; bounds: Bounds; anchor: 0 | 1 | 2 };
export type SnapGuideLine = { coordinate: number; moving: Bounds; reference: Bounds };
export type CanvasDistanceGuide = { axis: "x" | "y"; movingEdge: number; referenceEdge: number; cross: number; gap: number };
export type CanvasSnapGuides = { x?: SnapGuideLine; y?: SnapGuideLine; distances?: CanvasDistanceGuide[] };
export type TextDraft = { x: number; y: number; value: string; editingIndex?: number; editingChildId?: string; shapeLabel?: boolean; shapeLabelIndex?: number; width?: number; height?: number; verticalAlign?: "top" | "middle" | "bottom"; rotation?: number; color: string; opacity: number; fontSize: number; fontFamily: FontFamily; bold: boolean; italic: boolean; underline: boolean; textAlign: "left" | "center" | "right" | "justify"; listType: "none" | "bullet" | "number" };
export type Theme = "light" | "dark" | "system";

export type Binding = { elementId: string; anchor: Point; portId?: string };
export type ShapeLabel = Omit<TextElement, keyof LayerFlags | "type" | "x" | "y"> & { verticalAlign: "top" | "middle" | "bottom"; offsetX?: number; offsetY?: number; routePosition?: number };
