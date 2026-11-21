import { Show } from "solid-js";
import type { Theme } from "../model";

type ThemeOption = { value: Theme; label: string };
type WhiteboardStyle = "plain" | "dots" | "small-dots" | "lines" | "small-grid" | "ruled" | "isometric";
type ColorChoice = { label: string; value: string };

type Props = {
  themeMode: Theme;
  themeOptions: ThemeOption[];
  onThemeChange: (theme: Theme) => void;
  accentColor: string;
  toolbarColorChoice: string;
  accentOptions: ColorChoice[];
  toolbarColorOptions: ColorChoice[];
  boardColor: string;
  renderedBoardColor: string;
  boardColorUsesDefault: boolean;
  boardLocked: boolean;
  boardColors: ColorChoice[];
  paperPattern: WhiteboardStyle;
  patterns: { value: WhiteboardStyle; label: string }[];
  namedVersionsDisabled: boolean;
  canvasToolsDisabled: boolean;
  canvasTools?: { pressureCurve: boolean; onTogglePressureCurve: () => void };
  accessibility?: { documentDisabled: boolean; onOpenOutline: () => void; onOpenNavigator: () => void };
  onAccentChange: (value: string) => void;
  onToolbarColorChange: (value: string) => void;
  onBoardUseDefault: () => void;
  onBoardColorChange: (value: string) => void;
  onPaperPatternChange: (value: WhiteboardStyle) => void;
  onNamedVersions: () => void;
};

function Swatches(props: { label: string; options: ColorChoice[]; selected: string; onChange: (value: string) => void; customColor?: string; disabled?: boolean; automatic?: { selected: boolean; onSelect: () => void } }) {
  return <div class="view-color-picker" role="group" aria-label={props.label}>
    <Show when={props.automatic}>{item => <button type="button" class="view-color-swatch view-color-auto" classList={{ selected: item().selected }} aria-label="Automatic color" aria-pressed={item().selected} disabled={props.disabled} onClick={item().onSelect}><i /></button>}</Show>
    {props.options.map(option => <button type="button" class="view-color-swatch" classList={{ selected: props.selected === option.value }} aria-label={option.label} aria-pressed={props.selected === option.value} title={option.label} disabled={props.disabled} onClick={() => props.onChange(option.value)}><i style={{ background: option.value }} /></button>)}
    <label class="view-color-custom" title={`Choose custom ${props.label.toLowerCase()}`}><i style={{ background: props.customColor ?? props.selected }} /><span>Custom</span><input type="color" aria-label={`Custom ${props.label.toLowerCase()}`} value={props.customColor ?? props.selected} disabled={props.disabled} onInput={event => props.onChange(event.currentTarget.value)} /></label>
  </div>;
}

export function ViewSettingsPopover(props: Props) {
  return <div class="system-menu-popover view-popover view-settings-popover" aria-label="View settings">
    <header class="view-popover-heading">
      <span class="view-popover-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 5h18v14H3zM8 5v14M3 10h5" /></svg></span>
      <div><strong>View settings</strong><span>Appearance and drawing surface</span></div>
    </header>

    <section class="view-settings-card" aria-labelledby="view-appearance-heading">
      <div class="view-card-heading"><h3 id="view-appearance-heading">Appearance</h3><span>THEME</span></div>
      <div class="view-theme-options" role="group" aria-label="Application theme">
        {props.themeOptions.map(option => <div class="view-theme-choice"><button type="button" class="view-theme-option" classList={{ selected: props.themeMode === option.value }} aria-label={option.label} aria-pressed={props.themeMode === option.value} onClick={() => props.onThemeChange(option.value)}><span class={`view-theme-preview view-theme-preview-${option.value}`} aria-hidden="true"><i /><i /><i /></span></button><span>{option.label}</span></div>)}
      </div>
      <div class="view-setting-row"><span>Accent</span><Swatches label="Accent color" options={props.accentOptions} selected={props.accentColor} onChange={props.onAccentChange} /></div>
      <div class="view-setting-row"><span>Toolbar</span><Swatches label="Toolbar surface" options={props.toolbarColorOptions} selected={props.toolbarColorChoice} customColor={props.toolbarColorChoice === "auto" ? "#ffffff" : props.toolbarColorChoice} onChange={props.onToolbarColorChange} automatic={{ selected: props.toolbarColorChoice === "auto", onSelect: () => props.onToolbarColorChange("auto") }} /></div>
    </section>

    <section class="view-settings-card" aria-labelledby="view-canvas-heading">
      <div class="view-card-heading"><h3 id="view-canvas-heading">Canvas</h3><span>BOARD</span></div>
      <div class="view-setting-row"><span>Background</span><Swatches label="Whiteboard color" options={props.boardColors} selected={props.boardColor} customColor={props.renderedBoardColor} disabled={props.boardLocked} onChange={props.onBoardColorChange} automatic={{ selected: props.boardColorUsesDefault, onSelect: props.onBoardUseDefault }} /></div>
      <div class="view-setting-row view-pattern-row"><span>Paper pattern</span><div class="view-pattern-options" role="group" aria-label="Paper pattern">
        {props.patterns.map(option => <div class="view-pattern-choice"><button type="button" class="view-pattern-option" classList={{ selected: props.paperPattern === option.value }} aria-label={option.label} aria-pressed={props.paperPattern === option.value} onClick={() => props.onPaperPatternChange(option.value)}><i class={`paper-pattern-swatch ${option.value}`} /></button><span>{option.label}</span></div>)}
      </div></div>
    </section>

    <section class="view-settings-card view-tools-card" aria-labelledby="view-tools-heading">
      <div class="view-card-heading"><h3 id="view-tools-heading">Tools & navigation</h3></div>
      <Show when={props.canvasTools}>{tools => <label class="view-pressure-toggle"><input type="checkbox" checked={tools().pressureCurve} disabled={props.canvasToolsDisabled} onChange={tools().onTogglePressureCurve} /><span><strong>Pressure curve editor</strong><small>Adjust pen response to stylus pressure</small></span></label>}</Show>
      <Show when={props.accessibility}>{access => <div class="view-action-grid">
        <button type="button" disabled={access().documentDisabled} onClick={access().onOpenNavigator}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v16H3zM9 4v16M3 10h6" /></svg><span>Frame navigator</span><kbd>Alt ⇧ F</kbd></button>
        <button type="button" disabled={access().documentDisabled} onClick={access().onOpenOutline}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h9" /></svg><span>Document outline</span><kbd>Alt ⇧ O</kbd></button>
      </div>}</Show>
      <button type="button" class="view-named-version" disabled={props.namedVersionsDisabled} onClick={props.onNamedVersions}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4zM8 9h8m-8 4h5M7 3v4m10-4v4" /></svg><span><strong>Named versions</strong><small>Save and restore snapshots</small></span><b aria-hidden="true">›</b></button>
    </section>
  </div>;
}
