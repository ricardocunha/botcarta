import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ChromeMissingError, launchChrome } from './browser.mjs';
import { ensureArchify, ensureCitedFiles } from './pinned.mjs';
import { themeFailures } from './contrast.mjs';
import { renderIndex } from './index-page.mjs';

const PRIMARY_NODES = {
	architecture: 'components',
	workflow: 'nodes',
	sequence: 'participants',
	lifecycle: 'states',
	dataflow: 'nodes',
};
const PRESET = 'classic';
const MAX_PAGE_BYTES = 1_500_000;
const ARCHIFY_LICENSE_FILES = ['LICENSE', 'LICENSE-MIT', 'NOTICE', 'THIRD_PARTY_NOTICES.md'];
const FONT_FACES = /@font-face\s*\{[^}]*\}\s*/g;

const root = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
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

// The page's own export carries the nodes as the viewer draws them. The
// embedded fonts are dropped: an index thumbnail does not need them.
async function writePreviews(chrome, page, stem) {
	await chrome.open(page);
	await chrome.evaluate(`(async () => { await document.fonts.ready; await Archify.layoutStability.whenStable(); })()`);
	for (const theme of ['dark', 'light']) {
		const svg = (await chrome.download(`void Archify.exportMenu.run('svg-${theme}')`)).toString('utf8');
		writeFileSync(join(opt.out, `${stem}-${theme}.svg`), svg.replace(FONT_FACES, ''));
	}
}

async function buildDiagram({ archify, chrome, pageHead, tmp, bot, file }) {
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
	Object.assign(diagram.meta, { visual_preset: PRESET, parentHref: 'index.html', output: `${stem}.html` });
	const input = join(tmp, `${bot.id}-${file}`);
	writeFileSync(input, JSON.stringify(diagram));

	const cli = join(archify, 'bin/archify.mjs');
	const page = join(opt.out, `${stem}.html`);
	const { repository } = diagram.meta;
	const citedPaths = diagram[nodesKey].flatMap((node) => (node.sources ?? []).map((source) => source.path));
	const repoRoot = repository ? ['--repo-root', ensureCitedFiles(bot.id, repository, [...new Set(citedPaths)])] : [];
	run('node', [cli, 'render', type, input, page, ...repoRoot]);
	const html = readFileSync(page, 'utf8');
	if (html.split('</head>').length !== 2) {
		throw new BuildError(`${name}: the rendered page must contain exactly one </head> for the theme and node designs to go in`);
	}
	writeFileSync(page, html.replace('</head>', () => `${pageHead}</head>`));
	run('node', [cli, 'check', page]);
	const bytes = statSync(page).size;
	if (bytes > MAX_PAGE_BYTES) throw new BuildError(`${name}: the page is ${bytes} bytes, over the ${MAX_PAGE_BYTES} byte cap`);

	await writePreviews(chrome, page, stem);

	return {
		stem,
		type,
		title: diagram.meta.title,
		subtitle: diagram.meta.subtitle ?? '',
		nodeCount: diagram[nodesKey].length,
		repository,
	};
}

async function build() {
	const themeCss = readFileSync(opt.theme, 'utf8');
	const failures = themeFailures(themeCss);
	if (failures.length) throw new BuildError(`${opt.theme} fails the contrast check:\n${failures.join('\n')}`);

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
	mkdirSync(join(opt.out, 'licenses/archify'), { recursive: true });
	for (const file of ARCHIFY_LICENSE_FILES) cpSync(join(archify, file), join(opt.out, 'licenses/archify', file));

	const tmp = mkdtempSync(join(tmpdir(), 'gallery-build-'));
	const viewer = (file) => readFileSync(join(root, 'viewer', file), 'utf8');
	const pageHead = `<style>${themeCss}</style><style>${viewer('node-designs.css')}</style><script>${viewer('node-designs.js')}</script>`;

	const started = Date.now();
	const bots = [];
	for (const entry of readdirSync(opt.diagrams, { withFileTypes: true }).filter((item) => item.isDirectory())) {
		const bot = readBot(entry.name);
		const files = readdirSync(join(opt.diagrams, bot.id)).filter((file) => /^[a-z0-9-]+\.[a-z]+\.json$/.test(file));
		const diagrams = [];
		files.sort((a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b));
		for (const file of files) diagrams.push(await buildDiagram({ archify, chrome, pageHead, tmp, bot, file }));
		bots.push({ ...bot, diagrams });
	}
	bots.sort((a, b) => isTraced(b) - isTraced(a) || a.name.localeCompare(b.name));
	rmSync(tmp, { recursive: true, force: true });

	writeFileSync(join(opt.out, 'index.html'), renderIndex({ ...pkg.gallery, themeCss, bots }));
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
