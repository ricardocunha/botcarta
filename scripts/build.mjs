import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ChromeMissingError, launchChrome } from './browser.mjs';
import { ensureArchify, ensureCitedFiles } from './pinned.mjs';
import { readTheme, themeFailures } from './contrast.mjs';
import { esc, renderIndex, renderPageFooter } from './index-page.mjs';
import { CARD, renderShareCard, shareTags } from './share-card.mjs';

const PRIMARY_NODES = {
	architecture: 'components',
	workflow: 'nodes',
	sequence: 'participants',
	lifecycle: 'states',
	dataflow: 'nodes',
};
const PRESET = 'classic';
// Archify fits a workflow node to its text, as narrow as 92 px. The viewer
// draws a mark beside that text, so the build asks for a minimum width: the
// first of these that Archify's layout accepts. Wider nodes can make edges
// cross, or make the canvas too wide to read, and Archify rejects both.
const WORKFLOW_NODE_WIDTHS = [160, 152, 144, 136, 128];
// Archify's page draws a diagram smaller to fit the screen. A page can declare
// the smallest size for its labels and sublabels, and Archify keeps to it
// while the window is wide enough. A page that declares none gets this one.
const READING_FLOOR_PX = 8;
const MAX_PAGE_BYTES = 1_500_000;
const ARCHIFY_LICENSE_FILES = ['LICENSE', 'LICENSE-MIT', 'NOTICE', 'THIRD_PARTY_NOTICES.md'];
const FONT_FACES = /@font-face\s*\{[^}]*\}\s*/g;

const root = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const gallery = { ...pkg.gallery, author: pkg.author, source: pkg.repository, homepage: pkg.homepage };
const { values: opt } = parseArgs({
	options: {
		diagrams: { type: 'string', default: join(root, 'diagrams') },
		theme: { type: 'string', default: join(root, 'themes/default.css') },
		out: { type: 'string', default: join(root, 'dist') },
	},
});

class BuildError extends Error {}

function run(command, args) {
	try {
		return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
	} catch (error) {
		throw new BuildError(`${command} ${args.join(' ')}\n${error.stdout ?? ''}${error.stderr ?? ''}`);
	}
}

function readBot(id) {
	const file = join(opt.diagrams, id, 'bot.json');
	if (!existsSync(file)) throw new BuildError(`${id}: add ${id}/bot.json with "name", "url", and "about"`);
	return { id, ...JSON.parse(readFileSync(file, 'utf8')) };
}

const typeRank = (file) => Object.keys(PRIMARY_NODES).indexOf(file.split('.')[1]);
const isTraced = (bot) => Number(bot.diagrams.some((diagram) => diagram.repository));

function isCited(node, meta) {
	return Boolean(meta.repository && node.sources?.length) || /https:\/\/\S+/.test(node.explanation ?? '');
}

// What Archify found wrong with a layout, or null when it accepted it. Archify
// lists its findings one per line, each starting with a rule in brackets, and
// puts its advice after a dash. A failure with no finding is not about the
// layout, so it is thrown again.
function layoutFinding(action) {
	try {
		action();
		return null;
	} catch (error) {
		const lines = error instanceof BuildError ? error.message.split('\n').map((line) => line.replace(/^[-\s]+/, '')) : [];
		const finding = lines.find((line) => line.startsWith('['));
		if (!finding) throw error;
		return finding.split(' — ')[0];
	}
}

// The width Archify gave each node, read from the page it rendered.
function fittedWidths(name, html, nodes) {
	return new Map(nodes.map(({ id }) => {
		const at = html.indexOf(`data-node-id="${id}"`);
		const width = at < 0 ? NaN : Number(/<rect [^>]*width="([\d.]+)"/.exec(html.slice(at))?.[1]);
		if (!Number.isFinite(width)) throw new BuildError(`${name}: cannot read the width of node "${id}" from the rendered page`);
		return [id, width];
	}));
}

// `written` is the page of the diagram as written. This renders the diagram
// again with the widest nodes Archify accepts, and as written when it accepts
// none. A width the author set wins, and a node that Archify fitted wider
// keeps Archify's fit.
function renderWidened({ name, diagram, written, render }) {
	const fitted = fittedWidths(name, written, diagram.nodes);
	let rejected = null;
	for (const minimum of WORKFLOW_NODE_WIDTHS) {
		const nodes = diagram.nodes.map((node) => (!Number.isFinite(node.width) && fitted.get(node.id) < minimum ? { ...node, width: minimum } : node));
		if (nodes.every((node, i) => node === diagram.nodes[i])) break;
		const finding = layoutFinding(() => render({ ...diagram, nodes }));
		if (!finding) {
			if (rejected) console.warn(`${name}: nodes are at least ${minimum} px wide, not ${WORKFLOW_NODE_WIDTHS[0]} px. Archify rejected ${rejected}`);
			return;
		}
		rejected = `${minimum} px: ${finding}`;
	}
	if (!rejected) return;
	render(diagram);
	console.warn(`${name}: each node keeps the width Archify fits to its text. Archify rejected ${rejected}`);
}

// Archify's page reads its reading rules from the diagram's <svg> tag.
function diagramTag(html) {
	const container = html.indexOf('class="diagram-container"');
	const start = container < 0 ? -1 : html.indexOf('<svg viewBox="', container);
	const end = start < 0 ? -1 : html.indexOf('>', start);
	return end < 0 ? null : { end, tag: html.slice(start, end) };
}

// Archify picks how a page fits the screen from the shape of the canvas, and
// wider nodes change that shape. The page keeps the fit Archify picked for
// the diagram as written, so widening changes the nodes and not the page.
function withReaderRules(html, written) {
	const [page, source] = [diagramTag(html), diagramTag(written)];
	if (!page || !source) return null;
	const fit = / data-reader-fit="[^"]*"/.exec(source.tag)?.[0];
	const rules = [
		fit && !page.tag.includes(' data-reader-fit=') && fit,
		!page.tag.includes(' data-reader-min-text=') && ` data-reader-min-text="${READING_FLOOR_PX}"`,
	];
	return html.slice(0, page.end) + rules.filter(Boolean).join('') + html.slice(page.end);
}

// Archify's page has no slot for a gallery's own parts, so each part goes in
// beside a piece of markup that occurs exactly once.
function dressPage(name, html, parts) {
	for (const [anchor, dressed] of parts) {
		if (html.split(anchor).length !== 2) throw new BuildError(`${name}: the rendered page must contain exactly one ${JSON.stringify(anchor)} for the gallery's own parts to go in`);
		html = html.replace(anchor, () => dressed);
	}
	return html;
}

// The page's own export carries the nodes as the viewer draws them. The index
// thumbnails drop the embedded fonts, which they do not need. Returns the light
// export with its fonts, for the share card.
async function writePreviews(chrome, page, stem) {
	await chrome.open(page);
	await chrome.settle();
	const exported = {};
	for (const theme of ['dark', 'light']) {
		exported[theme] = (await chrome.download(`void Archify.exportMenu.run('svg-${theme}')`)).toString('utf8');
		writeFileSync(join(opt.out, `${stem}-${theme}.svg`), exported[theme].replace(FONT_FACES, ''));
	}
	return exported.light;
}

async function buildDiagram({ archify, chrome, partsFor, writeCard, tmp, bot, file }) {
	const name = `${bot.id}/${file}`;
	const [slug, type] = file.split('.');
	const nodesKey = PRIMARY_NODES[type];
	if (!nodesKey) throw new BuildError(`${name}: "${type}" is not one of ${Object.keys(PRIMARY_NODES).join(', ')}`);

	const diagram = JSON.parse(readFileSync(join(opt.diagrams, bot.id, file), 'utf8'));
	const uncited = diagram[nodesKey].filter((node) => !isCited(node, diagram.meta)).map((node) => node.id);
	if (uncited.length) {
		throw new BuildError(`${name}: these nodes cite no source: ${uncited.join(', ')}. Give each one "sources" (with meta.repository) or an "explanation" that contains an https URL.`);
	}

	const stem = `${bot.id}-${slug}`;
	Object.assign(diagram.meta, { visual_preset: PRESET, parentHref: 'index.html', output: `${stem}.html`, feedback_links: false });
	const input = join(tmp, `${bot.id}-${file}`);

	const cli = join(archify, 'bin/archify.mjs');
	const page = join(opt.out, `${stem}.html`);
	const { repository } = diagram.meta;
	const citedPaths = diagram[nodesKey].flatMap((node) => (node.sources ?? []).map((source) => source.path));
	const repoRoot = repository ? ['--repo-root', ensureCitedFiles(bot.id, repository, [...new Set(citedPaths)])] : [];
	const render = (document) => {
		writeFileSync(input, JSON.stringify(document));
		run('node', [cli, 'render', type, input, page, ...repoRoot]);
	};
	render(diagram);
	const written = readFileSync(page, 'utf8');
	if (type === 'workflow') renderWidened({ name, diagram, written, render });
	const { title, subtitle = '' } = diagram.meta;
	const parts = partsFor(bot.themeCss, { title, about: subtitle, page: `${stem}.html`, image: `${stem}.png` });
	const ruled = withReaderRules(dressPage(name, readFileSync(page, 'utf8'), parts), written);
	if (!ruled) throw new BuildError(`${name}: the rendered page has no diagram <svg> to set the reading floor on`);
	writeFileSync(page, ruled);
	run('node', [cli, 'check', page]);
	const bytes = statSync(page).size;
	if (bytes > MAX_PAGE_BYTES) throw new BuildError(`${name}: the page is ${bytes} bytes, over the ${MAX_PAGE_BYTES} byte cap`);

	const svg = await writePreviews(chrome, page, stem);
	await writeCard(bot.themeCss, { title, svg, image: `${stem}.png` });

	return {
		stem,
		type,
		title,
		subtitle,
		svg,
		nodeCount: diagram[nodesKey].length,
		repository,
	};
}

function checkContrast(name, css) {
	const failures = themeFailures(css);
	if (failures.length) throw new BuildError(`${name} fails the contrast check:\n${failures.join('\n')}`);
}

async function build() {
	const themeCss = readFileSync(opt.theme, 'utf8');
	checkContrast(opt.theme, themeCss);

	const archify = ensureArchify();
	const chrome = await launchChrome();
	try {
		await buildGallery({ archify, chrome, themeCss });
	} finally {
		await chrome.close();
	}
}

async function buildGallery({ archify, chrome, themeCss }) {
	rmSync(opt.out, { recursive: true, force: true });
	for (const file of ARCHIFY_LICENSE_FILES) cpSync(join(archify, file), join(opt.out, 'licenses/archify', file));
	cpSync(join(root, 'fonts/OFL.txt'), join(opt.out, 'licenses/inter/OFL.txt'));
	cpSync(join(root, 'diagrams/LICENSE'), join(opt.out, 'licenses/diagrams/LICENSE'));

	const tmp = mkdtempSync(join(tmpdir(), 'gallery-build-'));
	const viewer = (file) => readFileSync(join(root, 'viewer', file), 'utf8');
	const viewerHead = `<style>${viewer('node-designs.css')}${viewer('node-panel.css')}${viewer('footer.css')}</style><script>${viewer('node-designs.js')}${viewer('node-panel.js')}</script>`;
	const font = readFileSync(join(root, 'fonts/inter-latin.woff2')).toString('base64');
	const fontLicense = readFileSync(join(root, 'fonts/OFL.txt'), 'utf8');
	const fontFace = `/* Inter\n${fontLicense}*/\n@font-face { font-family: "Inter Variable"; font-weight: 100 900; src: url(data:font/woff2;base64,${font}) format("woff2"); }`;
	const partsFor = (css, shared) => [
		// The page's own export copies this block, so an exported file has the font too.
		['<style id="archify-fonts">', `<style id="archify-fonts">${fontFace}`],
		['</head>', `<meta name="description" content="${esc(shared.about)}">${shareTags({ gallery, ...shared })}<style>${css}</style>${viewerHead}</head>`],
		['<script>\n    var Archify = {};', `${renderPageFooter(gallery)}<script>\n    var Archify = {};`],
	];

	const writeCard = async (css, { title, svg, image }) => {
		const card = join(tmp, 'card.html');
		writeFileSync(card, renderShareCard({ gallery, title, svg, fontFace, themeCss: css }));
		writeFileSync(join(opt.out, image), await chrome.capture(card, CARD));
	};

	const started = Date.now();
	const bots = [];
	for (const entry of readdirSync(opt.diagrams, { withFileTypes: true }).filter((item) => item.isDirectory())) {
		const bot = { ...readBot(entry.name), themeCss: readTheme(opt.theme, entry.name) };
		checkContrast(`the theme of ${bot.id}`, bot.themeCss);
		const files = readdirSync(join(opt.diagrams, bot.id)).filter((file) => /^[a-z0-9-]+\.[a-z]+\.json$/.test(file));
		const diagrams = [];
		files.sort((a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b));
		for (const file of files) diagrams.push(await buildDiagram({ archify, chrome, partsFor, writeCard, tmp, bot, file }));
		bots.push({ ...bot, diagrams });
	}
	bots.sort((a, b) => isTraced(b) - isTraced(a) || a.name.localeCompare(b.name));

	const shared = { title: gallery.cardTitle, about: gallery.tagline, page: '', image: 'index.png' };
	await writeCard(themeCss, { ...shared, svg: bots[0].diagrams[0].svg });
	rmSync(tmp, { recursive: true, force: true });
	writeFileSync(join(opt.out, 'index.html'), renderIndex({ gallery, themeCss, bots, shareTags: shareTags({ gallery, ...shared }) }));
	const count = bots.reduce((sum, bot) => sum + bot.diagrams.length, 0);
	console.log(`built ${count} diagrams for ${bots.length} bots in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

try {
	await build();
} catch (error) {
	if (!(error instanceof BuildError || error instanceof ChromeMissingError)) throw error;
	console.error(error.message);
	process.exit(1);
}
