import type { Element, Point, ShapeElement, StrokeStyle } from "./model";

export type MermaidDirection = "TD" | "BT" | "LR" | "RL";
type MermaidNode = { key: string; label: string; shape: "rectangle" | "rounded" | "diamond" | "circle"; defined: boolean; subgraphId?: string; color?: string; fillColor?: string; labelColor?: string; thickness?: number; lineStyle?: StrokeStyle };
type MermaidSubgraph = { id: string; title: string; parentId?: string };
type MermaidLink = { from: string; to: string; label: string; lineStyle: StrokeStyle; thickness: number; startHead: ShapeElement["startHead"]; endHead: ShapeElement["endHead"]; color?: string };
export type MermaidFlowchart = { direction: MermaidDirection; nodes: MermaidNode[]; links: MermaidLink[]; subgraphs: MermaidSubgraph[] };
export type MermaidSequence = { participants: { id: string; label: string; kind: "participant" | "actor" }[]; messages: { from: string; to: string; label: string; operator: string }[] };

function nodeAt(line: string, offset: number): { node: MermaidNode; next: number } | undefined {
  const leading = /^\s*/.exec(line.slice(offset))?.[0].length ?? 0;
  let cursor = offset + leading;
  const id = /^[A-Za-z_]\w*(?:-[A-Za-z0-9_]+)*/.exec(line.slice(cursor));
  if (!id) return undefined;
  const key = id[0]; cursor += key.length;
  const rest = line.slice(cursor); let open = ""; let close = ""; let shape: MermaidNode["shape"] = "rectangle";
  if (rest.startsWith("((")) { open = "(("; close = "))"; shape = "circle"; }
  else if (rest.startsWith("{")) { open = "{"; close = "}"; shape = "diamond"; }
  else if (rest.startsWith("([")) { open = "(["; close = "])"; shape = "rounded"; }
  else if (rest.startsWith("[[")) { open = "[["; close = "]]"; shape = "rectangle"; }
  else if (rest.startsWith("[")) { open = "["; close = "]"; }
  else if (rest.startsWith("(")) { open = "("; close = ")"; shape = "rounded"; }
  if (!open) return { node: { key, label: key, shape, defined: false }, next: cursor };
  const labelStart = cursor + open.length; const closeAt = line.indexOf(close, labelStart);
  if (closeAt < 0) return undefined;
  let label = line.slice(labelStart, closeAt).trim();
  if ((label.startsWith('"') && label.endsWith('"')) || (label.startsWith("'") && label.endsWith("'"))) label = label.slice(1, -1);
  label = label.replace(/<br\s*\/?>/gi, "\n").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  return { node: { key, label: label || key, shape, defined: true }, next: closeAt + close.length };
}

function subgraphAt(raw: string, parentId: string | undefined, index: number): MermaidSubgraph | undefined {
  const match = /^subgraph\s+(.+)$/i.exec(raw);
  if (!match) return undefined;
  const declaration = match[1].trim();
  const bracket = /^([A-Za-z_][\w-]*)\s*\[\s*([\s\S]*?)\s*\]$/.exec(declaration);
  const quoted = /^([A-Za-z_][\w-]*)\s+["']([\s\S]*?)["']$/.exec(declaration);
  const plainId = /^([A-Za-z_][\w-]*)$/.exec(declaration);
  const title = bracket?.[2] ?? quoted?.[2] ?? (plainId ? plainId[1] : declaration);
  const id = bracket?.[1] ?? quoted?.[1] ?? plainId?.[1] ?? "subgraph-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + index;
  return { id, title: title.replace(/^(["'])(.*)\1$/, "$2"), parentId };
}

function linkAt(line: string, offset: number): { link: Omit<MermaidLink, "from" | "to">; next: number } | undefined {
  const leading = /^\s*/.exec(line.slice(offset))?.[0].length ?? 0; let cursor = offset + leading; const rest = line.slice(cursor);
  let label = ""; let lineStyle: StrokeStyle = "solid"; let thickness = 1.7; let startHead: ShapeElement["startHead"] = "none"; let endHead: ShapeElement["endHead"] = "solid"; let width = 0;
  const spaced = /^--\s+(.+?)\s+-->/i.exec(rest);
  const spacedDotted = /^-\.\s+(.+?)\s+\.->/i.exec(rest);
  if (spaced) { width = spaced[0].length; label = spaced[1].trim(); }
  else if (spacedDotted) { width = spacedDotted[0].length; label = spacedDotted[1].trim(); lineStyle = "dotted"; }
  else {
    const operators: [string, Partial<Omit<MermaidLink, "from" | "to" | "label">>][] = [
      ["o--o", { startHead: "dot", endHead: "dot" }], ["x--x", { startHead: "bar", endHead: "bar" }],
      ["<-->", { startHead: "solid", endHead: "solid" }], ["o-->", { startHead: "dot" }], ["x-->", { startHead: "bar" }], ["<--o", { startHead: "solid", endHead: "dot" }], ["<--x", { startHead: "solid", endHead: "bar" }],
      ["<--", { startHead: "solid", endHead: "none" }], ["o--", { startHead: "dot", endHead: "none" }], ["x--", { startHead: "bar", endHead: "none" }],
      ["---o", { endHead: "dot" }], ["---x", { endHead: "bar" }],
      ["-.->", { lineStyle: "dotted" }], ["-.-", { lineStyle: "dotted", endHead: "none" }], ["==>", { thickness: 3.2 }], ["===", { thickness: 3.2, endHead: "none" }],
      ["--o", { endHead: "dot" }], ["--x", { endHead: "bar" }], ["-->", {}], ["---", { endHead: "none" }],
    ];
    const operator = operators.find(([token]) => rest.startsWith(token));
    if (operator) { width = operator[0].length; lineStyle = operator[1].lineStyle ?? lineStyle; thickness = operator[1].thickness ?? thickness; startHead = operator[1].startHead ?? startHead; endHead = operator[1].endHead ?? endHead; }
  }
  if (!width) return undefined;
  cursor += width;
  const gap = /^\s*/.exec(line.slice(cursor))?.[0].length ?? 0; cursor += gap;
  if (line[cursor] === "|") {
    const end = line.indexOf("|", cursor + 1);
    if (end < 0) return undefined;
    label = line.slice(cursor + 1, end).trim(); cursor = end + 1;
  }
  return { link: { label, lineStyle, thickness, startHead, endHead }, next: cursor };
}

/** Parse an offline-friendly Mermaid flowchart subset, including subgraphs and common edge styles. */
export function parseMermaidFlowchart(source: string): MermaidFlowchart {
  if (source.length > 100_000) throw new Error("Mermaid input is limited to 100,000 characters.");
  let direction: MermaidDirection = "TD";
  const nodes = new Map<string, MermaidNode>(); const links: MermaidLink[] = []; const subgraphs: MermaidSubgraph[] = []; const stack: MermaidSubgraph[] = []; const nodeStyles = new Map<string, Record<string, string>>(); const linkStyles = new Map<number, Record<string, string>>();
  const lines = source.replace(/\r/g, "").split("\n");
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const sourceLine = lines[lineIndex].split("%%", 1)[0]; const raw = sourceLine.trim(); if (!raw) continue;
    const baseColumn = sourceLine.indexOf(raw) + 1;
    const location = (columnOffset = 0) => ` (line ${lineIndex + 1}, column ${baseColumn + columnOffset}).`;
    const header = /^(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\b/i.exec(raw);
    if (header) { direction = header[1].toUpperCase() === "TB" ? "TD" : header[1].toUpperCase() as MermaidDirection; continue; }
    const subgraph = subgraphAt(raw, stack[stack.length - 1]?.id, subgraphs.length + 1);
    if (subgraph) {
      if (subgraphs.some(item => item.id === subgraph.id)) throw new Error(`Duplicate Mermaid subgraph ID${location()}`);
      subgraphs.push(subgraph); if (subgraphs.length > 50) throw new Error("A Mermaid import can contain up to 50 subgraphs."); stack.push(subgraph); continue;
    }
    if (/^end\s*$/i.test(raw)) { if (!stack.length) throw new Error(`Unexpected subgraph end${location()}`); stack.pop(); continue; }
    const style = /^style\s+([A-Za-z_]\w*)\s+(.+)$/i.exec(raw);
    if (style) { nodeStyles.set(style[1], Object.fromEntries(style[2].split(",").map(part => { const [key, ...value] = part.split(":"); return [key.trim().toLowerCase(), value.join(":").trim()]; }).filter(([key, value]) => !!key && !!value))); continue; }
    const linkStyle = /^linkStyle\s+(\d+|default)\s+(.+)$/i.exec(raw);
    if (linkStyle) {
      const values = Object.fromEntries(linkStyle[2].split(",").map(part => { const [key, ...value] = part.split(":"); return [key.trim().toLowerCase(), value.join(":").trim()]; }).filter(([key, value]) => !!key && !!value));
      if (linkStyle[1].toLowerCase() === "default") links.forEach((_, index) => linkStyles.set(index, { ...linkStyles.get(index), ...values })); else linkStyles.set(Number(linkStyle[1]), values);
      continue;
    }
    if (/^(?:classDef\b|class\s|click\s|direction\s)/i.test(raw)) throw new Error(`This Mermaid flowchart directive is outside the editable subset${location()}`);
    let cursor = 0; const first = nodeAt(raw, cursor);
    if (!first) throw new Error(`Unsupported Mermaid flowchart syntax${location()}`);
    const remember = (node: MermaidNode) => {
      const previous = nodes.get(node.key);
      const assignedSubgraph = stack[stack.length - 1]?.id;
      const next = { ...node, ...(node.defined || !previous ? { subgraphId: assignedSubgraph } : { subgraphId: previous.subgraphId }) };
      if (!previous || node.defined) nodes.set(node.key, next);
    };
    remember(first.node); cursor = first.next; let from = first.node.key; let hadLink = false;
    while (cursor < raw.length) {
      const edge = linkAt(raw, cursor);
      if (!edge) {
        if (!hadLink && !raw.slice(cursor).trim()) break;
        throw new Error(`Unsupported Mermaid connector${location(cursor)}`);
      }
      const target = nodeAt(raw, edge.next);
      if (!target) throw new Error(`Expected a node after the connector${location(edge.next)}`);
      remember(target.node); links.push({ from, to: target.node.key, ...edge.link });
      if (links.length > 500) throw new Error("A Mermaid import can contain up to 500 connectors.");
      from = target.node.key; cursor = target.next; hadLink = true;
    }
  }
  if (stack.length) throw new Error("Close the Mermaid subgraph with end.");
  if (!nodes.size) throw new Error("Add at least one node to the Mermaid flowchart.");
  if (nodes.size > 200) throw new Error("A Mermaid import can contain up to 200 nodes.");
  for (const [key, attrs] of nodeStyles) {
    const node = nodes.get(key); if (!node) continue;
    const width = Number.parseFloat(attrs["stroke-width"] ?? "");
    const dashValues = (attrs["stroke-dasharray"] ?? "").split(/[\s,]+/).map(Number).filter(Number.isFinite);
    Object.assign(node, { ...(attrs.stroke ? { color: attrs.stroke } : {}), ...(attrs.fill ? { fillColor: attrs.fill } : {}), ...(attrs.color ? { labelColor: attrs.color } : {}), ...(Number.isFinite(width) && width > 0 ? { thickness: width } : {}), ...(attrs["stroke-dasharray"] ? { lineStyle: dashValues[0] <= 1 ? "dotted" : "dashed" } : {}) });
  }
  links.forEach((link, index) => { const attrs = linkStyles.get(index); if (!attrs) return; const width = Number.parseFloat(attrs["stroke-width"] ?? ""); Object.assign(link, { ...(attrs.stroke ? { color: attrs.stroke } : {}), ...(Number.isFinite(width) && width > 0 ? { thickness: width } : {}), ...(attrs["stroke-dasharray"] ? { lineStyle: "dashed" } : {}) }); });
  return { direction, nodes: [...nodes.values()], links, subgraphs };
}

/** Turn parsed Mermaid nodes and links into ordinary, editable canvas elements. */
export function layoutMermaidFlowchart(diagram: MermaidFlowchart, center: Point): Element[] {
  const incoming = new Map(diagram.nodes.map(node => [node.key, 0]));
  const outgoing = new Map(diagram.nodes.map(node => [node.key, [] as string[]]));
  for (const link of diagram.links) { incoming.set(link.to, (incoming.get(link.to) ?? 0) + 1); outgoing.get(link.from)?.push(link.to); }
  const rank = new Map(diagram.nodes.map(node => [node.key, 0])); const degree = new Map(incoming); const queue = diagram.nodes.filter(node => !degree.get(node.key));
  for (let at = 0; at < queue.length; at++) {
    const key = queue[at].key;
    for (const target of outgoing.get(key) ?? []) {
      rank.set(target, Math.max(rank.get(target) ?? 0, (rank.get(key) ?? 0) + 1));
      degree.set(target, (degree.get(target) ?? 1) - 1);
      if (degree.get(target) === 0) queue.push(diagram.nodes.find(node => node.key === target)!);
    }
  }
  const columns = new Map<number, MermaidNode[]>();
  for (const node of diagram.nodes) { const level = rank.get(node.key) ?? 0; columns.set(level, [...(columns.get(level) ?? []), node]); }
  const isHorizontal = diagram.direction === "LR" || diagram.direction === "RL"; const reverse = diagram.direction === "RL" || diagram.direction === "BT";
  const levels = [...columns.keys()].sort((a, b) => a - b); const maxLevel = levels[levels.length - 1] ?? 0;
  const positions = new Map<string, ShapeElement>();
  for (const [level, members] of columns) members.forEach((node, slot) => {
    const major = (level - maxLevel / 2) * (isHorizontal ? 286 : 170) * (reverse ? -1 : 1);
    const minor = (slot - (members.length - 1) / 2) * (isHorizontal ? 142 : 244);
    const width = node.shape === "circle" ? 112 : 184; const height = node.shape === "circle" ? 92 : 78;
    const x = center.x + (isHorizontal ? major : minor) - width / 2; const y = center.y + (isHorizontal ? minor : major) - height / 2;
    const shape: ShapeElement = { type: node.shape === "diamond" ? "diamond" : node.shape === "circle" ? "circle" : "rectangle", id: "mermaid-node:" + node.key, x, y, w: width, h: height, color: node.color ?? "#657f98", thickness: node.thickness ?? 1.6, fillColor: node.fillColor ?? "#f3f7fb", fillOpacity: 1, ...(node.lineStyle ? { lineStyle: node.lineStyle } : {}), edgeStyle: node.shape === "rounded" ? "pill" : "rounded", cornerRadius: node.shape === "rounded" ? 28 : 12, label: { text: node.label, color: node.labelColor ?? "#33495d", fontSize: 12, fontFamily: "sans", bold: false, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "middle" } };
    positions.set(node.key, shape);
  });
  const framesById = new Map<string, ShapeElement>();
  const subgraphById = new Map(diagram.subgraphs.map(item => [item.id, item]));
  const depth = (item: MermaidSubgraph) => { let count = 0; let parent = item.parentId; while (parent) { count++; parent = subgraphById.get(parent)?.parentId; } return count; };
  const belongs = (node: MermaidNode, ownerId: string) => { let current = node.subgraphId; while (current) { if (current === ownerId) return true; current = subgraphById.get(current)?.parentId; } return false; };
  for (const subgraph of [...diagram.subgraphs].sort((a, b) => depth(b) - depth(a))) {
    const members = diagram.nodes.filter(node => belongs(node, subgraph.id)).map(node => positions.get(node.key)).filter((node): node is ShapeElement => !!node);
    const childFrames = diagram.subgraphs.filter(item => item.parentId === subgraph.id).map(item => framesById.get(item.id)).filter((frame): frame is ShapeElement => !!frame);
    const content = [...members, ...childFrames];
    if (!content.length) continue;
    const left = Math.min(...content.map(item => item.x)); const top = Math.min(...content.map(item => item.y)); const right = Math.max(...content.map(item => item.x + item.w)); const bottom = Math.max(...content.map(item => item.y + item.h));
    framesById.set(subgraph.id, { type: "rectangle", id: "mermaid-subgraph:" + subgraph.id, x: left - 24, y: top - 56, w: right - left + 48, h: bottom - top + 78, color: "#91a4b6", thickness: 1.3, lineStyle: "dashed", fillColor: "#eaf0f5", fillOpacity: .6, edgeStyle: "rounded", cornerRadius: 14, label: { text: subgraph.title, color: "#52697e", fontSize: 12, fontFamily: "sans", bold: true, italic: false, underline: false, textAlign: "left", listType: "none", verticalAlign: "top" } });
  }
  const frames = [...diagram.subgraphs].sort((a, b) => depth(a) - depth(b)).map(subgraph => framesById.get(subgraph.id)).filter((frame): frame is ShapeElement => !!frame);
  const nodes = [...positions.values()];
  const links: ShapeElement[] = diagram.links.map((link, index) => {
    const from = positions.get(link.from)!; const to = positions.get(link.to)!;
    const fromRank = rank.get(link.from) ?? 0; const toRank = rank.get(link.to) ?? 0;
    const forward = fromRank === toRank ? (isHorizontal ? from.x <= to.x : from.y <= to.y) : reverse ? fromRank > toRank : fromRank < toRank;
    const horizontal = isHorizontal || (fromRank === toRank && Math.abs(to.x - from.x) > Math.abs(to.y - from.y));
    const startAnchor = horizontal ? { x: forward ? 1 : 0, y: .5 } : { x: .5, y: forward ? 1 : 0 };
    const endAnchor = horizontal ? { x: forward ? 0 : 1, y: .5 } : { x: .5, y: forward ? 0 : 1 };
    const start = { x: from.x + from.w * startAnchor.x, y: from.y + from.h * startAnchor.y };
    const end = { x: to.x + to.w * endAnchor.x, y: to.y + to.h * endAnchor.y };
    return { type: "line", id: "mermaid-link:" + index, x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y, color: link.color ?? "#71869b", thickness: link.thickness, lineStyle: link.lineStyle, startHead: link.startHead, endHead: link.endHead, startBinding: { elementId: from.id!, anchor: startAnchor }, endBinding: { elementId: to.id!, anchor: endAnchor }, ...(link.label ? { label: { text: link.label, color: "#566b7e", fontSize: 11, fontFamily: "sans", bold: false, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "top" as const } } : {}) } as ShapeElement;
  });
  return [...frames, ...nodes, ...links];
}

/** Parse the common participant/message subset of Mermaid sequence diagrams. */
export function parseMermaidSequence(source: string): MermaidSequence {
  if (source.length > 100_000) throw new Error("Mermaid input is limited to 100,000 characters.");
  if (!/^\s*sequenceDiagram\b/im.test(source)) throw new Error("Start a sequence diagram with sequenceDiagram.");
  const participants = new Map<string, MermaidSequence["participants"][number]>();
  const messages: MermaidSequence["messages"] = [];
  const lines = source.replace(/\r/g, "").split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].replace(/%%.*$/, "").trim();
    if (!line || /^sequenceDiagram\b/i.test(line)) continue;
    const column = lines[index].indexOf(line) + 1;
    const declaration = /^(participant|actor)\s+([A-Za-z_]\w*)(?:\s+as\s+(.+))?$/i.exec(line);
    if (declaration) {
      const id = declaration[2];
      if (participants.has(id)) throw new Error(`Duplicate Mermaid participant "${id}" (line ${index + 1}, column ${column}).`);
      participants.set(id, { id, label: (declaration[3] ?? id).replace(/^(["'])(.*)\1$/, "$2"), kind: declaration[1].toLowerCase() as "participant" | "actor" });
      continue;
    }
    const message = /^([A-Za-z_]\w*)\s*(-{1,2}(?:>>|>|x|\)|\|))\s*([A-Za-z_]\w*)\s*:\s*(.+)$/.exec(line);
    if (message) {
      const [, from, operator, to, label] = message;
      for (const id of [from, to]) if (!participants.has(id)) participants.set(id, { id, label: id, kind: "participant" });
      messages.push({ from, to, label: label.trim(), operator });
      if (messages.length > 500) throw new Error("A Mermaid sequence diagram can contain up to 500 messages.");
      continue;
    }
    if (/^(?:activate|deactivate|autonumber|title|note\b|loop\b|alt\b|else\b|opt\b|par\b|and\b|end\b|critical\b|break\b|rect\b|links\b)/i.test(line)) {
      throw new Error(`Mermaid sequence construct is not supported yet: ${line.split(/\s/, 1)[0]} (line ${index + 1}, column ${column}).`);
    }
    throw new Error(`Unsupported Mermaid sequence syntax (line ${index + 1}, column ${column}).`);
  }
  if (!participants.size) throw new Error("Add at least one participant or message to the Mermaid sequence diagram.");
  if (participants.size > 100) throw new Error("A Mermaid sequence diagram can contain up to 100 participants.");
  return { participants: [...participants.values()], messages };
}

/** Lay out sequence participants and messages as ordinary editable canvas elements. */
export function layoutMermaidSequence(diagram: MermaidSequence, center: Point): Element[] {
  const spacing = 220; const width = 154; const height = Math.max(280, 110 + diagram.messages.length * 58);
  const firstX = center.x - (diagram.participants.length - 1) * spacing / 2 - width / 2;
  const top = center.y - height / 2;
  const participants: ShapeElement[] = diagram.participants.map((participant, index) => ({
    type: "rectangle", id: `mermaid-sequence-participant:${participant.id}`,
    x: firstX + index * spacing, y: top, w: width, h: 34,
    color: "#617a92", thickness: 1.5, fillColor: "#f7fafc",
    label: { text: participant.label, color: "#33495d", fontSize: 12, fontFamily: "sans", bold: true, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "middle" },
  }));
  const lifelines: ShapeElement[] = participants.map(participant => ({
    type: "line", id: `${participant.id}:lifeline`,
    x: participant.x + width / 2, y: top + 34, w: 0, h: height - 34,
    color: "#91a0ae", thickness: 1, lineStyle: "dashed", lineRoute: "straight",
  }));
  const byId = new Map(diagram.participants.map((item, index) => [item.id, participants[index]]));
  const messages: ShapeElement[] = diagram.messages.map((message, index) => {
    const from = byId.get(message.from)!; const to = byId.get(message.to)!;
    const startX = from.x + width / 2; const endX = to.x + width / 2;
    const y = top + 74 + index * 58;
    const async = message.operator.startsWith("--") || message.operator.includes("x") || message.operator.includes(")");
    return {
      type: "arrow", id: `mermaid-sequence-message:${index + 1}`, x: startX, y, w: endX - startX, h: 0,
      color: "#617a92", thickness: 1.6, lineStyle: async ? "dashed" : "solid",
      startHead: "none", endHead: message.operator.includes("x") ? "bar" : message.operator.includes(")") ? "open" : "solid",
      startBinding: { elementId: `${from.id}:lifeline`, anchor: { x: .5, y: (y - (top + 34)) / (height - 34) } },
      endBinding: { elementId: `${to.id}:lifeline`, anchor: { x: .5, y: (y - (top + 34)) / (height - 34) } },
      label: { text: message.label, color: "#40556a", fontSize: 11, fontFamily: "sans", bold: false, italic: false, underline: false, textAlign: "center", listType: "none", verticalAlign: "top" },
    };
  });
  return [...participants, ...lifelines, ...messages];
}
