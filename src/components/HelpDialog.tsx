import { Show } from "solid-js";
import { HelpFeatureCatalog } from "./HelpFeatureCatalog";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function HelpDialog(props: Props) {
  return <Show when={props.open}>
    <div class="confirm-backdrop help-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) props.onClose(); }}>
      <section class="confirm-dialog help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <header><div><span class="eyebrow">SKETCHDRAW GUIDE</span><h2 id="help-title">Guide</h2></div><button type="button" class="help-close" aria-label="Close help" onClick={props.onClose}>&times;</button></header>
        <div class="help-content">
          <div class="help-guide">
              <section><h3>Start a sketch</h3><p>Create or open a version 4 <code>.sketch</code> document. SketchDraw saves edits to the active file automatically; the save status shows whether changes are still being written. Older sketch formats are not supported.</p></section>
              <section><h3>Draw and style</h3><p>Choose a tool from the toolbar, then click or drag on the canvas. Common style controls sit beside the canvas; open Properties for the full settings panel. Lines and arrows support straight, elbow, and curve routes. A Curve is visibly bent as soon as it is drawn. Use the route menu to add or remove evenly spaced points, then drag a point to shape the curve. Hold Space or choose Hand to pan, or use the mouse wheel to zoom around the pointer.</p></section>
              <section><h3>Select and edit</h3><p>Use Select to click an object or drag a marquee around objects. Drag selected items to move them. Use handles to resize or rotate, and double-click a shape to edit its label. Select Text and click once to place text. The bucket fills a closed shape without selecting it. Right-click the canvas for object commands.</p></section>
              <section><h3>Files, pages, and export</h3><p>Use File to create, open, rename, or close sketches. Import or export Excalidraw and draw.io drawings, or export an image as PNG, SVG, or PDF. Add and manage pages from the page strip. Use View to change the theme and whiteboard appearance.</p></section>
              <section><h3>Properties and layers</h3><p>Use the style controls for common color and width changes. Open Properties for tool-specific options and use Layers to organize drawing objects.</p></section>
              <section><h3>Code to diagram</h3><p>Open Live Diagram Editor to create editable shapes from Mermaid, PlantUML, or D2 source. Generated objects are automatically arranged and can be moved and styled on the canvas.</p></section>
              <section><h3>Pen and touch input</h3><p>A compatible Windows pen uses the active tool, including pressure and tilt where supported. On a touchscreen, use two fingers to pan or pinch to zoom.</p></section>
              <HelpFeatureCatalog />
          </div>
        </div>
        <footer><span>&copy; 2026 Toushal Sampat. See the README for version 4 sketch format details.</span><button type="button" class="save-button" onClick={props.onClose}>Close</button></footer>
      </section>
    </div>
  </Show>;
}
