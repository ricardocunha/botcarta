import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launchChrome } from './browser.mjs';
import { parseTheme } from './contrast.mjs';

const root = resolve(import.meta.dirname, '..');
const { values: opt } = parseArgs({
	options: {
		theme: { type: 'string', default: join(root, 'themes/default.css') },
		out: { type: 'string', default: join(root, 'dist') },
	},
});

const DESIGNS = ['avatar', 'icon', 'tile', 'card'];
const DEFAULT_DESIGN = 'avatar';
const TEXT_FLOOR = 7;
const MAX_PREVIEW_BYTES = 300_000;

const palette = parseTheme(readFileSync(opt.theme, 'utf8'));
const chrome = await launchChrome().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
const { evaluate, settle } = chrome;
const open = (file, query) => chrome.open(join(opt.out, file), query);

async function exportedPngCorner() {
	const base64 = (await chrome.download(`void Archify.exportMenu.run('png')`)).toString('base64');
	return evaluate(`(async () => {
		const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,${base64}')).blob());
		const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
		context.drawImage(bitmap, 0, 0);
		const [r, g, b] = context.getImageData(4, 4, 1, 1).data;
		return '#' + [r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('');
	})()`);
}

const design = () => evaluate(`document.documentElement.dataset.nodeDesign`);

// Runs in the page. Lists every way a node breaks the drawing contract.
function nodeProblems(design, floor) {
	const TOLERANCE = 1;
	const DANGLING = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to']);
	const corners = (el) => {
		const box = el.getBBox();
		const matrix = el.transform?.baseVal.consolidate()?.matrix ?? new DOMMatrix();
		const points = [[box.x, box.y], [box.x + box.width, box.y + box.height]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
		return { left: points[0].x, top: points[0].y, right: points[1].x, bottom: points[1].y };
	};
	const inside = (inner, outer) => inner.left >= outer.left - TOLERANCE && inner.top >= outer.top - TOLERANCE
		&& inner.right <= outer.right + TOLERANCE && inner.bottom <= outer.bottom + TOLERANCE;
	const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
	const rendered = (el, node) => {
		for (let at = el; at !== node.parentNode; at = at.parentNode) {
			const style = getComputedStyle(at);
			if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
		}
		return true;
	};
	const problems = [];
	const shortNodes = new Map();
	for (const node of document.querySelectorAll('.diagram-container svg g[data-node-id]')) {
		const id = node.dataset.nodeId;
		const marks = node.querySelectorAll(':scope > [data-node-mark]');
		if (marks.length !== 1) {
			problems.push(`${id} has ${marks.length} marks`);
			continue;
		}
		const sigil = node.querySelector(':scope > .semantic-sigil');
		if (sigil && rendered(sigil, node)) problems.push(`${id} still shows Archify's sigil`);
		const [bodyRect, ringRect] = node.querySelectorAll(':scope > rect:not(.c-mask)');
		const body = corners(bodyRect);
		const ring = ringRect && corners(ringRect);
		const clear = ring ? { left: ring.left + 2, top: ring.top + 2, right: ring.right - 2, bottom: ring.bottom - 2 } : body;
		const mark = corners(marks[0]);
		if (!inside(mark, clear)) problems.push(`${id}: the mark ${ring ? 'touches the ring' : 'leaves the node'}`);
		const label = node.querySelector(':scope > text[data-node-label]');
		if (label && label.textContent !== node.dataset.nodeLabel) problems.push(`${id}: the label reads "${label.textContent}", not "${node.dataset.nodeLabel}"`);
		const all = [...node.querySelectorAll(':scope > text')];
		if (node.dataset.nodeSublabel && !all.some((text) => text.textContent === node.dataset.nodeSublabel)) problems.push(`${id}: no text reads "${node.dataset.nodeSublabel}"`);
		for (const text of all) {
			const lines = [...text.querySelectorAll('tspan')].map((line) => line.textContent);
			if (!lines.length) continue;
			if (lines.length !== 2) problems.push(`${id}: "${text.textContent}" is drawn on ${lines.length} lines`);
			if (lines.some((line) => /^[\p{L}\p{N}]{1,3}$/u.test(line))) problems.push(`${id}: "${lines.join(' / ')}" leaves a short word alone on a line`);
			if (DANGLING.has(lines[0].split(' ').at(-1).toLowerCase())) problems.push(`${id}: "${lines.join(' / ')}" breaks after "${lines[0].split(' ').at(-1)}"`);
		}
		const texts = all.filter((text) => getComputedStyle(text).display !== 'none').map((text) => ({ text: text.textContent, box: corners(text), size: parseFloat(getComputedStyle(text).fontSize) }));
		texts.forEach(({ text, box, size }, i) => {
			if (size < floor - 0.01) problems.push(`${id}: "${text}" is ${size}px, under ${floor}px`);
			if (!inside(box, body)) problems.push(`${id}: "${text}" leaves the node`);
			else if (!inside(box, clear)) problems.push(`${id}: "${text}" touches the ring`);
			if (overlap(box, mark)) problems.push(`${id}: "${text}" overlaps the mark`);
			for (const other of texts.slice(i + 1)) if (overlap(box, other.box)) problems.push(`${id}: "${text}" overlaps "${other.text}"`);
		});
		const labelBox = label && corners(label);
		const beside = labelBox && mark.right <= labelBox.left;
		// A tall node, such as a 150x120 hub, reads well with its mark on top.
		const { width, height } = bodyRect.getBBox();
		if (labelBox && width >= 150 && height < 100 && !beside) problems.push(`${id}: a wide node stacks its mark above the text`);
		if (labelBox && height < 100) {
			const row = shortNodes.get(height) ?? shortNodes.set(height, { beside: [], above: [] }).get(height);
			row[beside ? 'beside' : 'above'].push(id);
		}
		if (design === 'icon' && beside && !ring) {
			const gaps = [mark.left - body.left, mark.top - body.top, body.bottom - mark.bottom];
			if (Math.max(...gaps) - Math.min(...gaps) > TOLERANCE) problems.push(`${id}: the icon tile is not set in evenly (${gaps.map((gap) => gap.toFixed(1)).join(', ')})`);
		}
	}
	// A narrow node has no room beside its text, so its mark shrinks and moves
	// on top. Next to nodes that kept theirs beside, that reads as a mistake.
	for (const [height, { beside, above }] of shortNodes) {
		if (beside.length && above.length) problems.push(`${above.join(', ')}: the mark sits above the text, but beside it on ${beside.join(', ')} (all ${height}px tall). Shorten the text of the first group, or give those nodes a larger "width"`);
	}
	return problems;
}

// Runs in the page on the text of an exported SVG.
function exportProblems(source) {
	const exported = new DOMParser().parseFromString(source, 'image/svg+xml');
	const declared = new Set(exported.querySelector('style').textContent.match(/--[\w-]+(?=\s*:)/g));
	const problems = [];
	if (!/@font-face\s*\{[^}]*"Inter Variable"/.test(source)) problems.push('the file does not carry the node font');
	for (const node of exported.querySelectorAll('g[data-node-id]')) {
		const marks = node.querySelectorAll(':scope > [data-node-mark]').length;
		if (marks !== 1) problems.push(`${node.dataset.nodeId} has ${marks} marks`);
		for (const [, name] of node.outerHTML.matchAll(/var\((--[\w-]+)\)/g)) {
			if (!declared.has(name)) problems.push(`${node.dataset.nodeId} uses ${name}, which the export does not declare`);
		}
	}
	return [...new Set(problems)];
}

async function checkDesigns(file) {
	await open(file);
	assert.equal(await design(), DEFAULT_DESIGN, `${file}: a first visit does not show the ${DEFAULT_DESIGN} design`);
	assert.deepEqual(await evaluate(`[...document.querySelectorAll('.node-design-picker option')].map((option) => option.value)`), DESIGNS, `${file}: the picker does not offer ${DESIGNS.join(', ')}`);
	for (const id of DESIGNS) {
		await open(file, `?nodes=${id}`);
		await settle();
		assert.equal(await design(), id, `${file}: ?nodes=${id} does not show that design`);
		assert.ok(await evaluate(`[...document.fonts].some((font) => font.family.includes('Inter Variable') && font.status === 'loaded')`), `${file}: the node font did not load`);
		const problems = await evaluate(`(${nodeProblems})(${JSON.stringify(id)}, ${TEXT_FLOOR})`);
		assert.deepEqual(problems, [], `${file} with ${id} nodes:\n${problems.join('\n')}`);
		const source = (await chrome.download(`void Archify.exportMenu.run('svg-dark')`)).toString('utf8');
		const exported = await evaluate(`(${exportProblems})(${JSON.stringify(source)})`);
		assert.deepEqual(exported, [], `${file}: the SVG export of ${id} nodes:\n${exported.join('\n')}`);
	}
}

const pick = (id) => evaluate(`(() => {
	const picker = document.querySelector('.node-design-picker select');
	picker.value = ${JSON.stringify(id)};
	picker.dispatchEvent(new Event('change', { bubbles: true }));
})()`);

// Chrome can leave an empty style attribute behind once an inline style is cleared.
const drawnNodes = () => evaluate(`[...document.querySelectorAll('.diagram-container svg g[data-node-id]')].map((node) => node.outerHTML.replaceAll(' style=""', ''))`);

async function checkPicker(file) {
	const fresh = {};
	for (const id of DESIGNS) {
		await open(file, `?nodes=${id}`);
		await settle();
		fresh[id] = await drawnNodes();
	}
	await open(file);
	await settle();
	const firstMark = `document.querySelector('[data-node-mark]').outerHTML`;
	const before = await evaluate(firstMark);
	for (const id of [...DESIGNS.slice(1), DEFAULT_DESIGN]) {
		await pick(id);
		assert.deepEqual(await drawnNodes(), fresh[id], `${file}: switching to ${id} in the picker draws other nodes than loading it fresh`);
	}
	await pick(DESIGNS[2]);
	assert.equal(await design(), DESIGNS[2], `${file}: choosing ${DESIGNS[2]} in the picker did not switch to it`);
	assert.notEqual(await evaluate(firstMark), before, `${file}: choosing ${DESIGNS[2]} in the picker did not redraw the nodes`);
	await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', bubbles: true }))`);
	assert.equal(await design(), DESIGNS[3], `${file}: pressing S did not move from ${DESIGNS[2]} to ${DESIGNS[3]}`);
	await open(file);
	assert.equal(await design(), DESIGNS[3], `${file}: ${DESIGNS[3]} did not survive a reload`);
	assert.equal(await evaluate(`document.querySelector('.node-design-picker select').value`), DESIGNS[3], `${file}: after a reload the picker does not show ${DESIGNS[3]}`);
	await evaluate(`localStorage.clear()`);
}

// A click on any node shows what it does and a link to where that is written.
async function checkPanel(file) {
	const problems = await evaluate(`(async () => {
		const problems = [];
		const chip = document.querySelector('#focus-chip');
		const seen = (el) => el.checkVisibility() && el.getBoundingClientRect().height > 0;
		for (const { dataset: { nodeId } } of document.querySelectorAll('.diagram-container svg g[data-node-id]')) {
			Archify.focus.set(nodeId, { toggle: false });
			await new Promise((done) => setTimeout(done));
			const about = chip.querySelector('.node-about');
			const words = Archify.explanations.node(nodeId).split(' ').slice(0, 4).join(' ');
			if (!seen(about) || !about.textContent.startsWith(words)) problems.push(nodeId + ': the panel does not show its explanation');
			const links = [...chip.querySelectorAll('.node-about a, #focus-evidence-links a')].filter(seen);
			if (!links.some((link) => link.href.startsWith('https://'))) problems.push(nodeId + ': the panel links to no source');
			if (chip.getBoundingClientRect().bottom > chip.parentElement.getBoundingClientRect().bottom) problems.push(nodeId + ': the panel runs past the diagram');
		}
		return problems;
	})()`);
	assert.deepEqual(problems, [], `${file}:\n${problems.join('\n')}`);
}

// A shared link shows the page's card, at the size its tags promise.
async function checkCard(file) {
	const tag = (name) => evaluate(`document.querySelector('meta[property="og:${name}"]')?.content`);
	const image = new URL(await tag('image')).pathname.split('/').at(-1);
	assert.ok(existsSync(join(opt.out, image)), `${file}: its share image ${image} is missing`);
	const png = readFileSync(join(opt.out, image));
	assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)].map(String), [await tag('image:width'), await tag('image:height')], `${file}: ${image} is not the size its tags give`);
}

async function checkDiagram(file) {
	await checkDesigns(file);
	await checkPicker(file);
	for (const theme of ['dark', 'light']) {
		await open(file, `?theme=${theme}`);
		await settle();
		const background = await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`);
		assert.equal(background, palette[theme].bg, `${file}: the ${theme} page background is not the theme's`);
		assert.equal(await exportedPngCorner(), palette[theme].bg, `${file}: the ${theme} PNG export does not use the theme background`);
	}
	await checkCard(file);
	const label = await evaluate(`(() => {
		const node = document.querySelector('g[data-node-id]');
		node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		return node.dataset.nodeLabel;
	})()`);
	assert.equal(await evaluate(`document.querySelector('#focus-label').textContent.trim()`), label, `${file}: clicking a node did not focus it`);
	await checkPanel(file);
}

async function checkIndex(diagrams) {
	await open('index.html');
	await checkCard('index.html');
	const links = await evaluate(`[...document.querySelectorAll('a.card')].map((card) => card.getAttribute('href'))`);
	assert.deepEqual(links.toSorted(), diagrams.toSorted(), 'index.html does not link every diagram exactly once');
	const images = await evaluate(`[...document.querySelectorAll('.card source, .card img')].map((image) => image.getAttribute('srcset') ?? image.getAttribute('src'))`);
	for (const image of images) {
		assert.ok(existsSync(join(opt.out, image)), `index.html shows a missing preview: ${image}`);
		const preview = readFileSync(join(opt.out, image), 'utf8');
		const nodes = preview.match(/<g [^>]*data-node-id=/g)?.length ?? 0;
		const marks = preview.match(/<g [^>]*data-node-mark=/g)?.length ?? 0;
		assert.ok(nodes > 0 && marks === nodes, `${image} shows ${marks} marks for ${nodes} nodes`);
		const bytes = Buffer.byteLength(preview);
		assert.ok(bytes < MAX_PREVIEW_BYTES, `${image} is ${bytes} bytes, over ${MAX_PREVIEW_BYTES}`);
	}
	const remote = await evaluate(`performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => !name.startsWith('file:'))`);
	assert.deepEqual(remote, [], 'index.html loads from another site');
}

try {
	const diagrams = readdirSync(opt.out).filter((file) => file.endsWith('.html') && file !== 'index.html');
	for (const file of diagrams) {
		await checkDiagram(file);
		console.log(`ok ${file}`);
	}
	await checkIndex(diagrams);
	console.log(`ok index.html, ${diagrams.length} diagrams`);
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
} finally {
	await chrome.close();
}
