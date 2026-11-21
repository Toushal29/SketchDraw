import { createSignal } from "solid-js";

export function createDialogState() {
  const [renameFileOpen, setRenameFileOpen] = createSignal(false);
  const [styleLibraryOpen, setStyleLibraryOpen] = createSignal(false);
  const [outlineOpen, setOutlineOpen] = createSignal(false);
  const [navigatorOpen, setNavigatorOpen] = createSignal(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = createSignal(false);
  const [shortcutDialogOpen, setShortcutDialogOpen] = createSignal(false);
  const [showPressureCurve, setShowPressureCurve] = createSignal(false);
  const [layerPanelOpen, setLayerPanelOpen] = createSignal(false);
  const [helpOpen, setHelpOpen] = createSignal(false);
  const [toolBarOpen, setToolBarOpen] = createSignal(true);
  const [showClearConfirm, setShowClearConfirm] = createSignal(false);
  const [exportOptionsOpen, setExportOptionsOpen] = createSignal(false);
  const [toolbarOrganizerOpen, setToolbarOrganizerOpen] = createSignal(false);
  const [moreToolsOpen, setMoreToolsOpen] = createSignal(false);
  const [namedSnapshotsOpen, setNamedSnapshotsOpen] = createSignal(false);
  const [objectSearchOpen, setObjectSearchOpen] = createSignal(false);
  const [webEmbedDialog, setWebEmbedDialog] = createSignal(false);

  return {
    renameFileOpen, setRenameFileOpen,
    styleLibraryOpen, setStyleLibraryOpen,
    outlineOpen, setOutlineOpen,
    navigatorOpen, setNavigatorOpen,
    commandPaletteOpen, setCommandPaletteOpen,
    shortcutDialogOpen, setShortcutDialogOpen,
    showPressureCurve, setShowPressureCurve,
    layerPanelOpen, setLayerPanelOpen,
    helpOpen, setHelpOpen,
    toolBarOpen, setToolBarOpen,
    showClearConfirm, setShowClearConfirm,
    exportOptionsOpen, setExportOptionsOpen,
    toolbarOrganizerOpen, setToolbarOrganizerOpen,
    moreToolsOpen, setMoreToolsOpen,
    namedSnapshotsOpen, setNamedSnapshotsOpen,
    objectSearchOpen, setObjectSearchOpen,
    webEmbedDialog, setWebEmbedDialog,
  };
}

export type DialogState = ReturnType<typeof createDialogState>;
