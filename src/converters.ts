// Canvas data types (subset of JSON Canvas spec)
export interface CanvasNode {
	id: string;
	type: string;
	x: number;
	y: number;
	width: number;
	height: number;
	text?: string;
	file?: string;
	subpath?: string;
	url?: string;
	color?: string;
	label?: string;
	_excalId?: string;
}

export interface CanvasEdge {
	id: string;
	fromNode: string;
	toNode: string;
	fromSide?: string;
	toSide?: string;
	label?: string;
}

export interface CanvasData {
	nodes: CanvasNode[];
	edges: CanvasEdge[];
}

export interface ExportOptions {
	baseName: string;
	groupTitleSize: number;
}

interface Bounds {
	minX: number; minY: number; maxX: number; maxY: number;
	OX: number; OY: number; W: number; H: number;
}

interface PreparedCanvas {
	canvas: CanvasData;
	nodeMap: Record<string, CanvasNode>;
	bounds: Bounds;
}

const PAD = 80;

function prepare(raw: CanvasData): PreparedCanvas {
	// Deep clone to avoid mutating input
	const canvas = JSON.parse(JSON.stringify(raw)) as CanvasData;

	// Strip YAML frontmatter from text nodes
	canvas.nodes.forEach(n => {
		if (n.type === 'text' && n.text) {
			n.text = n.text.replace(/^---\n[\s\S]*?\n---\n*/m, '').trim();
		}
	});

	const nodeMap: Record<string, CanvasNode> = {};
	canvas.nodes.forEach(n => { nodeMap[n.id] = n; });

	let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
	canvas.nodes.forEach(n => {
		minX = Math.min(minX, n.x);
		minY = Math.min(minY, n.y);
		maxX = Math.max(maxX, n.x + n.width);
		maxY = Math.max(maxY, n.y + n.height);
	});

	const OX = -minX + PAD;
	const OY = -minY + PAD;
	const W = maxX - minX + PAD * 2;
	const H = maxY - minY + PAD * 2;

	return { canvas, nodeMap, bounds: { minX, minY, maxX, maxY, OX, OY, W, H } };
}

// ─── Shared text utilities ───

function stripMd(text: string): string {
	return text
		.replace(/^#{1,3}\s+/gm, '')
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/\*\*(.+?)\*\*/g, '$1')
		.replace(/\*([^*\n]+)\*/g, '$1')
		.replace(/_([^_\n]+)_/g, '$1')
		.replace(/\t> /g, '  ')
		.trim();
}

function stripMdKeepUrls(text: string): string {
	return text
		.replace(/^#{1,3}\s+/gm, '')
		.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
		.replace(/\*\*(.+?)\*\*/g, '$1')
		.replace(/\*([^*\n]+)\*/g, '$1')
		.replace(/_([^_\n]+)_/g, '$1')
		.replace(/\t> /g, '  ')
		.trim();
}

function extractAllLinks(text: string): { label: string; url: string }[] {
	const links: { label: string; url: string }[] = [];
	const re = /\[([^\]]+)\]\(([^)]+)\)/g;
	let m;
	while ((m = re.exec(text)) !== null) {
		links.push({ label: m[1], url: m[2] });
	}
	const bareRe = /(?<!\()(?<!")(https?:\/\/[^\s)]+)/g;
	const linkedUrls = new Set(links.map(l => l.url));
	while ((m = bareRe.exec(text)) !== null) {
		if (!linkedUrls.has(m[1])) {
			const url = m[1];
			const parts = url.replace(/\/+$/, '').split('/');
			const label = decodeURIComponent(parts[parts.length - 1] || url).substring(0, 40);
			links.push({ label, url });
		}
	}
	return links;
}

// ─── Color maps ───

const darkColorMap: Record<string, { bg: string; border: string }> = {
	'1': { bg: '#4a2020', border: '#c44' },
	'2': { bg: '#4a3520', border: '#c84' },
	'3': { bg: '#2d2040', border: '#9775d4' },
	'4': { bg: '#1a3a2a', border: '#4a8' },
	'5': { bg: '#1a2a3a', border: '#48a' },
	'6': { bg: '#3a1a3a', border: '#a48' },
};

const lightColorMap: Record<string, { bg: string; border: string }> = {
	'1': { bg: '#ffc9c9', border: '#e03131' },
	'2': { bg: '#ffe8cc', border: '#e8590c' },
	'3': { bg: '#e5dbff', border: '#7950f2' },
	'4': { bg: '#b2f2bb', border: '#2f9e44' },
	'5': { bg: '#d0ebff', border: '#1c7ed6' },
	'6': { bg: '#fcc2d7', border: '#c2255c' },
};

// ─── HTML ───

export function buildHTML(raw: CanvasData, theme: 'light' | 'dark', opts: ExportOptions): string {
	const { canvas, bounds } = prepare(raw);
	const { OX, OY, W, H } = bounds;
	const { baseName, groupTitleSize } = opts;

	const isDark = theme === 'dark';
	const cmap = isDark ? darkColorMap : lightColorMap;
	const bodyBg = isDark ? '#1e1e1e' : '#ffffff';
	const textColor = isDark ? '#dcdcdc' : '#1e1e1e';
	const linkColor = isDark ? '#7eb8da' : '#1971c2';
	const linkHover = isDark ? '#a0d4f0' : '#1864ab';
	const nodeBg = isDark ? '#2a2a2a' : '#e7f5ff';
	const nodeBorder = isDark ? '#444' : '#1971c2';
	const groupBorder = isDark ? '#667' : '#868e96';
	const groupLabelColor = isDark ? '#aab' : '#868e96';
	const edgeColor = isDark ? '#667' : '#868e96';
	const headerColor = isDark ? '#f0c060' : '#e67700';
	const emColor = isDark ? '#aaa' : '#666';

	return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${baseName}</title>
<style>
  @page { size: landscape; margin: 0; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: ${bodyBg}; color: ${textColor}; }
  .canvas { position: relative; width: ${W}px; height: ${H}px; }
  .node { position: absolute; padding: 8px 10px; border-radius: 6px; font-size: 12px; line-height: 1.4; }
  .node-text { overflow: hidden; background: ${nodeBg}; border: 1px solid ${nodeBorder}; }
  .node a { color: ${linkColor}; text-decoration: none; }
  .node a:hover { text-decoration: underline; color: ${linkHover}; }
  ${Object.entries(cmap).map(([k, v]) => `.node-text.color-${k} { background: ${v.bg}; border-color: ${v.border}; }`).join('\n  ')}
  .node-group { background: ${isDark ? 'rgba(80,80,120,0.12)' : 'rgba(134,142,150,0.06)'}; border: 1.5px dashed ${groupBorder}; border-radius: 10px; padding: 0; overflow: visible; }
  .group-label { position: absolute; top: -${Math.round(12 * groupTitleSize / 100) + 6}px; left: 12px; font-size: ${Math.round(12 * groupTitleSize / 100)}px; font-weight: 600; color: ${groupLabelColor}; background: ${bodyBg}; padding: 0 6px; white-space: nowrap; }
  .node h1, .node h2 { font-size: 13px; margin-bottom: 4px; color: ${headerColor}; }
  .node em { color: ${emColor}; font-style: italic; }
  .node strong { color: ${isDark ? '#eee' : '#333'}; }
  .node ul { margin-left: 14px; font-size: 11px; }
  .node ul li { margin-bottom: 2px; }
  svg.edges { position: absolute; top: 0; left: 0; width: ${W}px; height: ${H}px; pointer-events: none; }
</style>
</head>
<body>
<div class="canvas" id="canvas">
<svg class="edges" id="edges"></svg>
</div>
<script>
const OX = ${OX};
const OY = ${OY};
const canvasData = ${JSON.stringify(canvas)};
const nodeMap = {};
canvasData.nodes.forEach(n => { nodeMap[n.id] = n; });

function md(text) {
  return text
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h2>$1</h2>')
    .replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>')
    .replace(/\\*([^*\\n]+)\\*/g, '<em>$1</em>')
    .replace(/_([^_\\n]+)_/g, '<em>$1</em>')
    .replace(/\\[([^\\]]+)\\]\\(([^)]+)\\)/g, '<a href="$2" target="_blank">$1</a>')
    .replace(/(?<!href=")(https?:\\/\\/[^\\s<]+)/g, '<a href="$1" target="_blank">$1</a>')
    .replace(/^\\* (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\\/li>)/gs, '<ul>$1</ul>')
    .replace(/<\\/ul>\\s*<ul>/g, '')
    .replace(/\\n/g, '<br>')
    .replace(/<br>\\s*(<\\/?[uo]l>|<li>)/g, '$1')
    .replace(/(<\\/?[uo]l>|<\\/li>)\\s*<br>/g, '$1');
}

const canvas = document.getElementById('canvas');

canvasData.nodes.filter(n => n.type === 'group').forEach(n => {
  const div = document.createElement('div');
  div.className = 'node node-group';
  if (n.color && n.color.startsWith('#')) { div.style.borderColor = n.color; }
  div.style.left = (n.x + OX) + 'px';
  div.style.top = (n.y + OY) + 'px';
  div.style.width = n.width + 'px';
  div.style.height = n.height + 'px';
  if (n.label) { const lbl = document.createElement('span'); lbl.className = 'group-label'; lbl.textContent = n.label; div.appendChild(lbl); }
  canvas.appendChild(div);
});

canvasData.nodes.filter(n => n.type !== 'group').forEach(n => {
  const div = document.createElement('div');
  const isHex = n.color && n.color.startsWith('#');
  div.className = 'node node-text' + (n.color && !isHex ? ' color-' + n.color : '');
  if (isHex) { div.style.borderColor = n.color; }
  div.style.left = (n.x + OX) + 'px';
  div.style.top = (n.y + OY) + 'px';
  div.style.width = n.width + 'px';
  div.style.height = n.height + 'px';
  if (n.type === 'text') {
    div.innerHTML = md(n.text);
  } else if (n.type === 'file') {
    const fname = n.file.split('/').pop();
    div.innerHTML = '\\ud83d\\udcc4 ' + fname + (n.subpath ? ' ' + n.subpath : '');
  } else if (n.type === 'link') {
    div.innerHTML = '<div style="font-size:10px;opacity:0.5;margin-bottom:2px">[embedded URL]</div>' +
      '<a href="' + n.url + '" target="_blank">' + n.url + '</a>';
  }
  canvas.appendChild(div);
});

const svg = document.getElementById('edges');
canvasData.edges.forEach(e => {
  const from = nodeMap[e.fromNode];
  const to = nodeMap[e.toNode];
  if (!from || !to) return;
  function anchor(node, side) {
    const x = node.x + OX, y = node.y + OY;
    switch(side) {
      case 'top': return {x: x+node.width/2, y};
      case 'bottom': return {x: x+node.width/2, y: y+node.height};
      case 'left': return {x, y: y+node.height/2};
      case 'right': return {x: x+node.width, y: y+node.height/2};
      default: return {x: x+node.width/2, y: y+node.height/2};
    }
  }
  const p1 = anchor(from, e.fromSide);
  const p2 = anchor(to, e.toSide);
  let cp1, cp2;
  if (e.fromSide === 'bottom' && e.toSide === 'top') {
    const off = Math.min(Math.abs(p2.y-p1.y)*0.5, 60);
    cp1 = {x:p1.x, y:p1.y+off}; cp2 = {x:p2.x, y:p2.y-off};
  } else if (e.fromSide === 'right' && e.toSide === 'left') {
    const off = Math.min(Math.abs(p2.x-p1.x)*0.4, 80);
    cp1 = {x:p1.x+off, y:p1.y}; cp2 = {x:p2.x-off, y:p2.y};
  } else {
    const dx=p2.x-p1.x, dy=p2.y-p1.y;
    cp1 = {x:p1.x+dx*0.3, y:p1.y+dy*0.3}; cp2 = {x:p1.x+dx*0.7, y:p1.y+dy*0.7};
  }
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d','M '+p1.x+' '+p1.y+' C '+cp1.x+' '+cp1.y+', '+cp2.x+' '+cp2.y+', '+p2.x+' '+p2.y);
  path.setAttribute('stroke','${edgeColor}');
  path.setAttribute('stroke-width','1.5');
  path.setAttribute('fill','none');
  path.setAttribute('opacity','0.6');
  const angle = Math.atan2(p2.y-cp2.y, p2.x-cp2.x);
  const al=8;
  const arrow = document.createElementNS('http://www.w3.org/2000/svg','polygon');
  arrow.setAttribute('points', p2.x+','+p2.y+' '+(p2.x-al*Math.cos(angle-0.4))+','+(p2.y-al*Math.sin(angle-0.4))+' '+(p2.x-al*Math.cos(angle+0.4))+','+(p2.y-al*Math.sin(angle+0.4)));
  arrow.setAttribute('fill','${edgeColor}');
  arrow.setAttribute('opacity','0.6');
  svg.appendChild(path);
  svg.appendChild(arrow);
});
</script>
</body>
</html>`;
}

// ─── Excalidraw ───

const excalColorMap: Record<string, { bg: string; stroke: string; text: string }> = {
	'1': { bg: '#ffc9c9', stroke: '#e03131', text: '#c92a2a' },
	'2': { bg: '#ffe8cc', stroke: '#e8590c', text: '#d9480f' },
	'3': { bg: '#e5dbff', stroke: '#7950f2', text: '#6741d9' },
	'4': { bg: '#b2f2bb', stroke: '#2f9e44', text: '#2b8a3e' },
	'5': { bg: '#d0ebff', stroke: '#1c7ed6', text: '#1864ab' },
	'6': { bg: '#fcc2d7', stroke: '#c2255c', text: '#a61e4d' },
};
const excalDefault = { bg: '#e7f5ff', stroke: '#1971c2', text: '#1e1e1e' };

function seed(): number { return Math.floor(Math.random() * 2000000000); }

let idCounter = 1;
function genId(): string { return 'elem_' + (idCounter++); }

function makeRect(id: string, x: number, y: number, w: number, h: number,
	colors: { bg: string; stroke: string }, link: string | null,
	boundElements: { id: string; type: string }[] | null): Record<string, unknown> {
	return {
		id, type: 'rectangle', x, y, width: w, height: h, angle: 0,
		strokeColor: colors.stroke, backgroundColor: colors.bg,
		fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100,
		groupIds: [], frameId: null, roundness: { type: 3 },
		seed: seed(), version: 1, versionNonce: seed(),
		isDeleted: false, boundElements: boundElements || null,
		updated: Date.now(), link, locked: false,
	};
}

function makeText(id: string, x: number, y: number, w: number, h: number,
	text: string, colors: { text: string }, containerId: string): Record<string, unknown> {
	return {
		id, type: 'text', x, y, width: w, height: h, angle: 0,
		strokeColor: colors.text, backgroundColor: 'transparent',
		fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100,
		groupIds: [], frameId: null, roundness: null,
		seed: seed(), version: 1, versionNonce: seed(),
		isDeleted: false, boundElements: null, updated: Date.now(),
		link: null, locked: false,
		text, fontSize: 12, fontFamily: 1,
		textAlign: 'center', verticalAlign: 'middle',
		containerId, originalText: text, autoResize: true, lineHeight: 1.25,
	};
}

export function buildExcalidraw(raw: CanvasData, opts: ExportOptions): Record<string, unknown> {
	const { canvas, nodeMap } = prepare(raw);
	const { groupTitleSize } = opts;
	idCounter = 1; // Reset for deterministic IDs

	const elements: Record<string, unknown>[] = [];

	canvas.nodes.filter(n => n.type === 'group').forEach(n => {
		const rectId = genId();
		elements.push({
			id: rectId, type: 'rectangle',
			x: n.x, y: n.y, width: n.width, height: n.height, angle: 0,
			strokeColor: '#868e96', backgroundColor: 'transparent',
			fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'dashed', roughness: 0, opacity: 30,
			groupIds: [], frameId: null, roundness: { type: 3 },
			seed: seed(), version: 1, versionNonce: seed(),
			isDeleted: false, boundElements: null, updated: Date.now(),
			link: null, locked: false,
		});
		if (n.label) {
			const fontSize = Math.round(12 * groupTitleSize / 100);
			elements.push({
				id: genId(), type: 'text',
				x: n.x + 12, y: n.y - fontSize - 6,
				width: n.label.length * Math.round(fontSize * 0.6), height: fontSize + 4, angle: 0,
				strokeColor: '#868e96', backgroundColor: 'transparent',
				fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100,
				groupIds: [], frameId: null, roundness: null,
				seed: seed(), version: 1, versionNonce: seed(),
				isDeleted: false, boundElements: null, updated: Date.now(),
				link: null, locked: false,
				text: n.label, fontSize, fontFamily: 1,
				textAlign: 'left', verticalAlign: 'top',
				containerId: null, originalText: n.label, autoResize: true, lineHeight: 1.25,
			});
		}
		n._excalId = rectId;
	});

	canvas.nodes.filter(n => n.type !== 'group').forEach(n => {
		let colors: { bg: string; stroke: string; text: string };
		if (n.color && n.color.startsWith('#')) {
			colors = { bg: n.color + '33', stroke: n.color, text: '#1e1e1e' };
		} else {
			colors = n.color && excalColorMap[n.color] ? excalColorMap[n.color] : excalDefault;
		}
		const rectId = genId();
		const textId = genId();

		let plainText: string, allLinks: { label: string; url: string }[], primaryLink: string | null;
		if (n.type === 'text' && n.text) {
			allLinks = extractAllLinks(n.text);
			plainText = allLinks.length > 1 ? stripMdKeepUrls(n.text) : stripMd(n.text);
			primaryLink = allLinks.length >= 1 ? allLinks[0].url : null;
		} else if (n.type === 'file') {
			const fname = (n.file || '').split('/').pop() || '';
			plainText = '\ud83d\udcc4 ' + fname + (n.subpath ? ' ' + n.subpath : '');
			allLinks = [];
			primaryLink = null;
		} else if (n.type === 'link') {
			plainText = '[embedded URL]\n' + (n.url || '');
			allLinks = [];
			primaryLink = n.url || null;
		} else {
			plainText = n.type;
			allLinks = [];
			primaryLink = null;
		}

		elements.push(makeRect(rectId, n.x, n.y, n.width, n.height, colors, primaryLink, [{ id: textId, type: 'text' }]));
		elements.push(makeText(textId, n.x + 8, n.y + 4, n.width - 16, n.height - 8, plainText, colors, rectId));

		n._excalId = rectId;
	});

	canvas.edges.forEach(e => {
		const from = nodeMap[e.fromNode];
		const to = nodeMap[e.toNode];
		if (!from || !to) return;

		function anchor(node: CanvasNode, side?: string) {
			switch (side) {
				case 'top': return { x: node.x + node.width / 2, y: node.y };
				case 'bottom': return { x: node.x + node.width / 2, y: node.y + node.height };
				case 'left': return { x: node.x, y: node.y + node.height / 2 };
				case 'right': return { x: node.x + node.width, y: node.y + node.height / 2 };
				default: return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
			}
		}

		const p1 = anchor(from, e.fromSide);
		const p2 = anchor(to, e.toSide);
		const arrowId = genId();

		if (from._excalId) {
			const rect = elements.find(el => el.id === from._excalId);
			if (rect) {
				if (!rect.boundElements) rect.boundElements = [];
				(rect.boundElements as { id: string; type: string }[]).push({ id: arrowId, type: 'arrow' });
			}
		}
		if (to._excalId) {
			const rect = elements.find(el => el.id === to._excalId);
			if (rect) {
				if (!rect.boundElements) rect.boundElements = [];
				(rect.boundElements as { id: string; type: string }[]).push({ id: arrowId, type: 'arrow' });
			}
		}

		elements.push({
			id: arrowId, type: 'arrow',
			x: p1.x, y: p1.y,
			width: p2.x - p1.x, height: p2.y - p1.y, angle: 0,
			strokeColor: '#868e96', backgroundColor: 'transparent',
			fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 60,
			groupIds: [], frameId: null, roundness: { type: 2 },
			seed: seed(), version: 1, versionNonce: seed(),
			isDeleted: false, boundElements: null, updated: Date.now(),
			link: null, locked: false,
			points: [[0, 0], [p2.x - p1.x, p2.y - p1.y]],
			lastCommittedPoint: null,
			startBinding: from._excalId ? { elementId: from._excalId, focus: 0, gap: 4, fixedPoint: null } : null,
			endBinding: to._excalId ? { elementId: to._excalId, focus: 0, gap: 4, fixedPoint: null } : null,
			startArrowhead: null,
			endArrowhead: 'arrow',
		});
	});

	return {
		type: 'excalidraw',
		version: 2,
		source: 'canvas-export',
		elements,
		appState: { gridSize: null, viewBackgroundColor: '#ffffff' },
		files: {},
	};
}

// ─── Mermaid ───

const mermaidColorMap: Record<string, { fill: string; stroke: string }> = {
	'1': { fill: '#ffc9c9', stroke: '#e03131' },
	'2': { fill: '#ffe8cc', stroke: '#e8590c' },
	'3': { fill: '#e5dbff', stroke: '#7950f2' },
	'4': { fill: '#b2f2bb', stroke: '#2f9e44' },
	'5': { fill: '#d0ebff', stroke: '#1c7ed6' },
	'6': { fill: '#fcc2d7', stroke: '#c2255c' },
};

function mermaidEscape(text: string): string {
	return text.replace(/"/g, '#quot;').replace(/\n/g, '<br>');
}

function mermaidId(id: string): string {
	return id.replace(/[^a-zA-Z0-9_]/g, '_');
}

function mermaidNodeLabel(n: CanvasNode): string {
	if (n.type === 'text' && n.text) return mermaidEscape(stripMdKeepUrls(n.text));
	if (n.type === 'file') return mermaidEscape((n.file || '').split('/').pop() + (n.subpath || ''));
	if (n.type === 'link') return mermaidEscape('[embedded URL] ' + (n.url || ''));
	return n.type;
}

function getNodeColor(n: CanvasNode): { fill: string; stroke: string } | null {
	if (!n.color) return null;
	if (n.color.startsWith('#')) return { fill: n.color + '33', stroke: n.color };
	return mermaidColorMap[n.color] || null;
}

function getGroupColor(g: CanvasNode): { fill: string; stroke: string } | null {
	if (!g.color) return null;
	if (g.color.startsWith('#')) return { fill: g.color + '22', stroke: g.color };
	return mermaidColorMap[g.color] ? { fill: mermaidColorMap[g.color].fill + '44', stroke: mermaidColorMap[g.color].stroke } : null;
}

function isInside(node: CanvasNode, group: CanvasNode): boolean {
	return node.x >= group.x && node.y >= group.y &&
		node.x + node.width <= group.x + group.width &&
		node.y + node.height <= group.y + group.height;
}

export function buildMermaid(raw: CanvasData, _opts: ExportOptions): string {
	const { canvas } = prepare(raw);

	const lines = ['flowchart TD'];
	const styles: string[] = [];
	const groups = canvas.nodes.filter(n => n.type === 'group');
	const nonGroups = canvas.nodes.filter(n => n.type !== 'group');
	const grouped = new Set<string>();

	groups.forEach(g => {
		const mid = mermaidId(g.id);
		const children = nonGroups.filter(n => isInside(n, g));
		if (!g.label || children.length === 0) return;
		lines.push(`  subgraph ${mid}["${mermaidEscape(g.label)}"]`);
		children.forEach(n => {
			const nid = mermaidId(n.id);
			lines.push(`    ${nid}["${mermaidNodeLabel(n)}"]`);
			grouped.add(n.id);
			const color = getNodeColor(n);
			if (color) styles.push(`  style ${nid} fill:${color.fill},stroke:${color.stroke},color:#000`);
		});
		lines.push('  end');
		const gColor = getGroupColor(g);
		if (gColor) styles.push(`  style ${mid} fill:${gColor.fill},stroke:${gColor.stroke}`);
	});

	nonGroups.filter(n => !grouped.has(n.id)).forEach(n => {
		const nid = mermaidId(n.id);
		lines.push(`  ${nid}["${mermaidNodeLabel(n)}"]`);
		const color = getNodeColor(n);
		if (color) styles.push(`  style ${nid} fill:${color.fill},stroke:${color.stroke},color:#000`);
	});

	canvas.edges.forEach(e => {
		const from = mermaidId(e.fromNode);
		const to = mermaidId(e.toNode);
		if (e.label) {
			lines.push(`  ${from} -->|"${mermaidEscape(e.label)}"| ${to}`);
		} else {
			lines.push(`  ${from} --> ${to}`);
		}
	});

	lines.push(...styles);
	return lines.join('\n') + '\n';
}

// ─── D2 ───

const d2ColorMap: Record<string, { fill: string; stroke: string }> = {
	'1': { fill: '"#ffc9c9"', stroke: '"#e03131"' },
	'2': { fill: '"#ffe8cc"', stroke: '"#e8590c"' },
	'3': { fill: '"#e5dbff"', stroke: '"#7950f2"' },
	'4': { fill: '"#b2f2bb"', stroke: '"#2f9e44"' },
	'5': { fill: '"#d0ebff"', stroke: '"#1c7ed6"' },
	'6': { fill: '"#fcc2d7"', stroke: '"#c2255c"' },
};

function d2Escape(text: string): string {
	return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function d2Id(id: string): string {
	return id.replace(/[^a-zA-Z0-9_]/g, '_');
}

function d2Label(n: CanvasNode): string {
	if (n.type === 'text' && n.text) return d2Escape(stripMdKeepUrls(n.text));
	if (n.type === 'file') return d2Escape((n.file || '').split('/').pop() + (n.subpath || ''));
	if (n.type === 'link') return d2Escape('[embedded URL] ' + (n.url || ''));
	return n.type;
}

function getD2NodeColor(n: CanvasNode): { fill: string; stroke: string } | null {
	if (!n.color) return null;
	if (n.color.startsWith('#')) return { fill: `"${n.color}"`, stroke: `"${n.color}"` };
	return d2ColorMap[n.color] || null;
}

function d2QualifyId(nid: string, groups: CanvasNode[], nonGroups: CanvasNode[]): string {
	const node = nonGroups.find(n => d2Id(n.id) === nid);
	if (!node) return nid;
	for (const g of groups) {
		if (isInside(node, g)) {
			return d2Id(g.id) + '.' + nid;
		}
	}
	return nid;
}

export function buildD2(raw: CanvasData, _opts: ExportOptions): string {
	const { canvas } = prepare(raw);

	const lines = ['direction: down', ''];
	const groups = canvas.nodes.filter(n => n.type === 'group');
	const nonGroups = canvas.nodes.filter(n => n.type !== 'group');
	const grouped = new Set<string>();

	groups.forEach(g => {
		const children = nonGroups.filter(n => isInside(n, g));
		if (!g.label || children.length === 0) return;
		const gid = d2Id(g.id);
		lines.push(`${gid}: "${d2Escape(g.label)}" {`);
		const gColor = g.color && g.color.startsWith('#')
			? { fill: `"${g.color}"`, stroke: `"${g.color}"` }
			: (g.color && d2ColorMap[g.color] ? d2ColorMap[g.color] : null);
		if (gColor) {
			lines.push(`  style: {`);
			lines.push(`    fill: ${gColor.fill}`);
			lines.push(`    stroke: ${gColor.stroke}`);
			lines.push(`    stroke-dash: 5`);
			lines.push(`  }`);
		}
		children.forEach(n => {
			const nid = d2Id(n.id);
			lines.push(`  ${nid}: "${d2Label(n)}"`);
			const nColor = getD2NodeColor(n);
			if (nColor) {
				lines.push(`  ${nid}.style: {`);
				lines.push(`    fill: ${nColor.fill}`);
				lines.push(`    stroke: ${nColor.stroke}`);
				lines.push(`  }`);
			}
			if (n.type === 'link') {
				lines.push(`  ${nid}.link: ${n.url}`);
			}
			grouped.add(n.id);
		});
		lines.push('}');
		lines.push('');
	});

	nonGroups.filter(n => !grouped.has(n.id)).forEach(n => {
		const nid = d2Id(n.id);
		lines.push(`${nid}: "${d2Label(n)}"`);
		const nColor = getD2NodeColor(n);
		if (nColor) {
			lines.push(`${nid}.style: {`);
			lines.push(`  fill: ${nColor.fill}`);
			lines.push(`  stroke: ${nColor.stroke}`);
			lines.push(`}`);
		}
		if (n.type === 'link') {
			lines.push(`${nid}.link: ${n.url}`);
		}
	});

	lines.push('');

	canvas.edges.forEach(e => {
		const from = d2Id(e.fromNode);
		const to = d2Id(e.toNode);
		const fromQual = d2QualifyId(from, groups, nonGroups);
		const toQual = d2QualifyId(to, groups, nonGroups);
		if (e.label) {
			lines.push(`${fromQual} -> ${toQual}: "${d2Escape(e.label)}"`);
		} else {
			lines.push(`${fromQual} -> ${toQual}`);
		}
	});

	return lines.join('\n') + '\n';
}

// ─── Dimension export (for PDF) ───

export function getCanvasDimensions(raw: CanvasData): { W: number; H: number } {
	const { bounds } = prepare(raw);
	return { W: bounds.W, H: bounds.H };
}
