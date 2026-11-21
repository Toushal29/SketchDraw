# SketchDraw

SketchDraw is a local-first drawing application for Windows. Its canvas is built for sketching, notes, shapes, arrows, flowcharts, and general-purpose diagrams.

## Drawing on the canvas

- Draw with a mouse, touch, or a compatible Windows pen.
- Add freehand strokes, text, images, common shapes, lines, arrows, notes, and flowchart symbols.
- Select, move, resize, group, label, and style objects. Organize work with pages and layers.
- Zoom and pan around an open canvas; use grid and object snapping when useful.

## Code to diagram

The Live Diagram Editor generates editable canvas objects from **Mermaid**, **PlantUML**, and **D2**. Generated objects are arranged automatically with `src/features/diagrams/auto-layout.ts`, then can be edited like other drawing objects.

## Import and export

- Import and export editable drawings with **Excalidraw** and **draw.io**.
- Export drawings to **PNG**, **SVG**, or **PDF**.
- Import images, SVG files, and PDF pages for markup.

## Sketch files

SketchDraw creates and opens version 4 `.sketch` documents. Version 4 is the only supported SketchDraw document format; older versions are rejected and are not migrated.

Files are stored locally at the path you choose. Windows file watching detects outside changes and protects edits when a file changes elsewhere.

## Development

This repository targets the Windows desktop app. Useful checks:

```powershell
npm run typecheck
npm run test:canvas
```

The canvas audit runs in a local headless browser. It does not replace checks with physical pen or touch hardware.
