import type { Bounds, Element, GroupElement, ShapeElement } from "../../model";

type PlantNode = { id: string; label: string; fields: string[] };
type PlantEdge = { from: string; to: string; label: string; operator: string };

const safeId = (value: string, fallback: string) => value.replace(/[^\w.-]+/g, "_").slice(0, 80) || fallback;

export function isPlantUmlSequence(source: string) {
  const hasParticipant = /^(?:actor|participant|boundary|control|entity|database|collections|queue)\s+/im.test(source);
  const hasMessage = /^\s*[\w.-]+\s*(?:-->>|->>|-->|->|<--|<-)\s*[\w.-]+(?:\s*:.*)?$/m.test(source);
  return hasMessage && hasParticipant;
}

function sequenceToElements(source: string): Element[] {
  type Participant = { id: string; label: string; kind: string };
  type Message = { from: string; to: string; operator: string; label: string };
  const participants = new Map<string, Participant>(); const messages: Message[] = [];
  const ensureParticipant = (id: string, label = id, kind = "participant") => {
    if (participants.size >= 40 && !participants.has(id)) throw new Error("A PlantUML sequence diagram can contain up to 40 participants.");
    const current = participants.get(id);
    if (current) { if (label !== id) current.label = label; return current; }
    const participant = { id, label, kind }; participants.set(id, participant); return participant;
  };
  const lines = source.replace(/\r/g, "").split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || line.startsWith("'") || /^@(?:startuml|enduml)\b/i.test(line)) continue;
    const declaration = /^(actor|participant|boundary|control|entity|database|collections|queue)\s+(?:"([^"]+)"(?:\s+as\s+([\w.-]+))?|([\w.-]+)(?:\s+as\s+([\w.-]+))?)$/i.exec(line);
    if (declaration) { const label = declaration[2] ?? declaration[4] ?? ""; const id = declaration[3] ?? declaration[5] ?? safeId(label, `participant_${participants.size + 1}`); ensureParticipant(id, label || id, declaration[1].toLowerCase()); continue; }
    if (/^(?:autonumber|hide\s+footbox|activate\s+|deactivate\s+|skinparam\s+)/i.test(line)) continue;
    const message = /^([\w.-]+)\s*(-->>|->>|-->|->|<--|<-)\s*([\w.-]+)(?:\s*:\s*(.*))?$/.exec(line);
    if (!message) throw new Error(`Unsupported PlantUML sequence syntax on line ${index + 1}.`);
    let from = message[1]; let to = message[3]; let operator = message[2];
    if (operator.startsWith("<")) { [from, to] = [to, from]; operator = operator === "<--" ? "-->" : "->"; }
    if (from === to) throw new Error(`PlantUML self messages are not supported (line ${index + 1}).`);
    ensureParticipant(from); ensureParticipant(to);
    if (messages.length >= 500) throw new Error("A PlantUML sequence diagram can contain up to 500 messages.");
    messages.push({ from, to, operator, label: message[4] ?? "" });
  }
  if (!messages.length) throw new Error("Add at least one message to the PlantUML sequence diagram.");
  const participantGroups = new Map<string, GroupElement>(); const output: Element[] = [];
  const left = 60; const top = 24; const gap = 210; const lifelineHeight = Math.max(100, messages.length * 58 + 24);
  [...participants.values()].forEach((participant, index) => {
    const x = left + index * gap; const id = `plantuml-participant-${safeId(participant.id, `${index + 1}`)}`;
    const header: ShapeElement = { type: "rectangle", id: `${id}-header`, x, y: top, w: 150, h: 42, color: "#657f98", thickness: 1.5, fillColor: "#f3f7fb", label: { text: participant.label, color: "#33495d", fontSize: 13, fontFamily: "sans", bold: false, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "middle" } };
    const lifeline: ShapeElement = { type: "line", id: `${id}-lifeline`, x: x + 75, y: top + 42, w: 0, h: lifelineHeight, color: "#9aa9b8", thickness: 1, lineStyle: "dashed" };
    const group: GroupElement = { type: "group", id, liveKey: participant.id, bounds: { x, y: top, w: 150, h: 42 + lifelineHeight }, elements: [lifeline, header], container: { kind: "container", name: participant.label, showBorder: false, showLabel: false, clipChildren: false, autoResize: false, padding: 0 } };
    participantGroups.set(participant.id, group); output.push(group);
  });
  messages.forEach((message, index) => {
    const from = participantGroups.get(message.from)!; const to = participantGroups.get(message.to)!; const fromBox = from.bounds!; const toBox = to.bounds!;
    const forward = fromBox.x < toBox.x; const y = top + 86 + index * 58; const start = { x: forward ? 1 : 0, y: (y - fromBox.y) / fromBox.h }; const end = { x: forward ? 0 : 1, y: (y - toBox.y) / toBox.h };
    output.push({ type: "arrow", id: `plantuml-message-${index + 1}`, x: fromBox.x + fromBox.w * start.x, y, w: toBox.x + toBox.w * end.x - (fromBox.x + fromBox.w * start.x), h: 0, color: "#71869b", thickness: 1.5, lineStyle: message.operator.startsWith("--") ? "dashed" : "solid", endHead: message.operator.endsWith(">>") ? "open" : "solid", startBinding: { elementId: from.id!, anchor: start }, endBinding: { elementId: to.id!, anchor: end }, ...(message.label ? { label: { text: message.label, color: "#52697e", fontSize: 12, fontFamily: "sans", bold: false, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "top" } } : {}) });
  });
  return output;
}

/** Convert the editable PlantUML class/object and sequence subsets into ordinary canvas shapes. */
export function plantUmlToDiagram(source: string): Element[] {
  if (source.length > 100_000) throw new Error("PlantUML input is limited to 100,000 characters.");
  if (!/@startuml\b/i.test(source) || !/@enduml\b/i.test(source)) throw new Error("PlantUML files need @startuml and @enduml markers.");
  if (isPlantUmlSequence(source)) return sequenceToElements(source);
  const nodes = new Map<string, PlantNode>(); const edges: PlantEdge[] = []; const lines = source.replace(/\r/g, "").split("\n"); let block: PlantNode | undefined;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || line.startsWith("'") || /^@(?:startuml|enduml)\b/i.test(line)) continue;
    if (block) { if (line === "}") { block = undefined; continue; } if (block.fields.length >= 100) throw new Error("A PlantUML class can contain up to 100 fields."); block.fields.push(line); continue; }
    const declaration = /^(?:abstract\s+)?(?:class|entity|object|rectangle|component|interface|enum|annotation|database|queue)\s+(?:"([^"]+)"\s+as\s+)?([\w.-]+)(?:\s*\{)?\s*$/i.exec(line);
    if (declaration) { const id = declaration[2]; if (nodes.has(id)) throw new Error(`Duplicate PlantUML element: ${id}`); const node = { id, label: declaration[1] ?? id, fields: [] }; nodes.set(id, node); if (line.endsWith("{")) block = node; continue; }
    const relationship = /^([\w.-]+)\s*(<\|\.\.|<\|--|\.\.\|>|\*--|--\*|o--|--o|<-->|<--|-->|\.\.>|--|\.\.|\*)\s*([\w.-]+)(?:\s*:\s*(.*))?$/.exec(line);
    if (relationship) { const [, from, operator, to, label = ""] = relationship; for (const id of [from, to]) if (!nodes.has(id)) nodes.set(id, { id, label: id, fields: [] }); edges.push({ from, to, operator, label }); continue; }
    throw new Error(`Unsupported PlantUML syntax on line ${index + 1}.`);
  }
  if (block) throw new Error("Close each PlantUML class body with }.");
  if (!nodes.size) throw new Error("Add at least one class, object, or relationship to the PlantUML file.");
  if (nodes.size > 200) throw new Error("A PlantUML import can contain up to 200 elements.");
  const ordered = [...nodes.values()]; const boxes = new Map<string, Bounds>();
  ordered.forEach((node, index) => boxes.set(node.id, { x: 60 + (index % 3) * 260, y: 40 + Math.floor(index / 3) * 190, w: 210, h: Math.max(88, 64 + node.fields.length * 20) }));
  const output: Element[] = ordered.map(node => { const bounds = boxes.get(node.id)!; const text = [node.label, ...node.fields].join("\n"); return { type: "rectangle", id: `plantuml-node-${safeId(node.id, "node")}`, liveKey: node.id, ...bounds, color: "#657f98", thickness: 1.5, fillColor: "#f3f7fb", label: { text, color: "#33495d", fontSize: 13, fontFamily: "sans", bold: false, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "middle" } }; });
  edges.forEach((edge, index) => { const from = boxes.get(edge.from)!; const to = boxes.get(edge.to)!; output.push({ type: "arrow", id: `plantuml-edge-${index + 1}`, x: from.x + from.w, y: from.y + from.h / 2, w: to.x - (from.x + from.w), h: to.y + to.h / 2 - (from.y + from.h / 2), color: "#71869b", thickness: 1.5, lineRoute: "elbow", endHead: edge.operator.includes(">") || edge.operator === "--" ? "solid" : "open", startBinding: { elementId: `plantuml-node-${safeId(edge.from, "node")}`, anchor: { x: 1, y: .5 } }, endBinding: { elementId: `plantuml-node-${safeId(edge.to, "node")}`, anchor: { x: 0, y: .5 } }, ...(edge.label ? { label: { text: edge.label, color: "#52697e", fontSize: 11, fontFamily: "sans", bold: false, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "top" } } : {}) }); });
  return output;
}
