# Stylesheet ownership

`src/App.css` is the global stylesheet manifest, and import order affects the cascade. Keep styles with their owning feature when practical.

| Area | Owning styles |
| --- | --- |
| Interface tokens and shell | `src/styles/app/theme.css` and `src/styles/app/foundation.css` |
| Windows chrome and toolbar | `src/platform/windows/windows.css`, `src/styles/tools.css`, and `src/styles/app/toolbar-polish.css` |
| Canvas navigation and tools | `src/styles/canvas-navigation.css`, `src/styles/app/canvas-tools.css`, and `src/styles/canvas-features.css` |
| Properties and inspector | `src/styles/app/inspector.css`, `src/styles/full-inspector.css`, and `src/styles/property-panel-redesign.css` |
| Menus and dialogs | `src/styles/app/menus.css`, `src/styles/toolbar-and-view-popovers.css`, `src/styles/app/dialogs.css`, and `src/styles/app/export-pages.css` |
| Welcome screen | `src/styles/app/home.css` |
| Canvas web preview | `src/styles/app/web-preview.css`, imported directly by `src/App.tsx` |

Keep Windows-specific rules under `src/platform/windows/` and scope them to `.platform-windows`. Use the existing theme tokens for new controls. Treat `ui-overrides.css`, `toolbar-polish.css`, `canvas-polish.css`, and `property-panel-redesign.css` as refinement layers; prefer editing the owning component when a targeted change can replace an override safely.
