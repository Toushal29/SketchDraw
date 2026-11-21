# SketchDraw coding-agent instructions

Read this guide before changing source files. Keep it aligned with the product's current scope.

## Product scope

SketchDraw is a local-first Windows desktop drawing application. The canvas is the main workspace for freehand sketching, text, images, common shapes, lines, arrows, flowcharts, notes, and general diagrams. Keep Windows pen and touch input.

Canvas documents use the `.sketch` extension and version 4 format. Version 4 is the only supported format; do not add migration or compatibility support for older file versions. Planning, UI Design, component libraries, modeling-specific palettes, and the former Design viewport are outside the product scope.

Keep the Live Diagram Editor for Mermaid, PlantUML, and D2. Generated objects should remain editable and use `src/features/diagrams/auto-layout.ts` for arrangement. Keep Excalidraw and draw.io interchange in `src/features/diagrams/interchange.ts`.

## Working rules

- Preserve unrelated edits and existing user work. Inspect `git status` before changing files; never reset or replace files to simplify a task.
- Read the owning code and nearby helpers before changing behavior. Prefer targeted fixes and existing shared geometry, rendering, file, and history helpers.
- When changing canvas behavior, keep rendering, hit testing, selection bounds, snapping, resizing, serialization, and export geometry consistent.
- Keep styles with their owning component or Windows platform code. Follow `src/platform/AGENTS.md` for platform-specific changes.
- Keep README.md accurate when user-visible behavior or supported formats change.
- Do not add component-modeling workflows, planning workspaces, UI Design, alternate canvas viewports, or live collaboration.
- Do not publish, deploy, send external communications, or release unless explicitly requested.
- If `LOCAL_SESSION_NOTES.md` exists, read it for recent uncommitted work; keep its contents local and do not force-add it to Git.

## Issue labels

- **Bug / defect:** Existing or directly requested behavior fails.
- **Visual / layout defect:** Content is clipped, misaligned, hard to read, obscured, or inconsistently spaced.
- **Regression:** Previously working behavior breaks, including file, input, or export behavior.
- **Execution / build defect:** A parse, type, import, runtime, save, or export error blocks a workflow.
- **Enhancement:** A new capability that was not already promised.

## Change and verification workflow

1. Identify the owner modules and read applicable project or platform instructions.
2. Reproduce or trace the behavior, then fix it at the narrowest shared layer that is correct.
3. Review related input, rendering, hit testing, persistence, and export paths where relevant.
4. Update README.md for user-visible changes.
5. Run `npm run typecheck` when source changes or verification is requested. Run `npm run test:canvas` only when tests or canvas verification are requested. Run a build only when the user requests one.
6. Report only checks that actually ran.

## Repository map

- `src/App.tsx`: app shell, canvas state, toolbar, and interaction wiring.
- `src/model.ts` and `src/operations.ts`: v4 document types and shared object operations.
- `src/features/canvas/`: drawing, rendering, geometry, pointer input, selection, snapping, and history.
- `src/features/diagrams/`: Mermaid, PlantUML, and D2 code-to-diagram, layout, and interchange.
- `src/features/files/` and `src/features/document/`: v4 `.sketch` parsing, serialization, and document lifecycle.
- `src/platform/windows/`: Windows-specific UI and behavior.
- `scripts/canvas-performance.browser.ts`: optional browser-based canvas audit; run only when requested.
