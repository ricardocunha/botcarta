import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { ensureArchify } from '../scripts/pinned.mjs';

const root = resolve(import.meta.dirname, '..');
const example = JSON.parse(readFileSync(join(ensureArchify(), 'examples/agent-tool-call.workflow.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const defaultTheme = readFileSync(join(root, 'themes/default.css'), 'utf8');

function buildGallery({ diagram = (cited) => cited, theme = defaultTheme, botTheme } = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'gallery-test-'));
	mkdirSync(join(dir, 'diagrams/demo'), { recursive: true });
	writeFileSync(join(dir, 'diagrams/demo/bot.json'), JSON.stringify({ name: 'Demo Bot', url: 'https://example.com', about: 'A bot for tests.' }));
	const cited = structuredClone(example);
	for (const node of cited.nodes) node.explanation = `What ${node.label} does. Source: https://example.com/${node.id}`;
	writeFileSync(join(dir, 'diagrams/demo/tool-call.workflow.json'), JSON.stringify(diagram(cited)));
	writeFileSync(join(dir, 'theme.css'), theme);
	if (botTheme) writeFileSync(join(dir, 'demo.css'), botTheme);
	const args = [join(root, 'scripts/build.mjs'), '--diagrams', join(dir, 'diagrams'), '--theme', join(dir, 'theme.css'), '--out', join(dir, 'dist')];
	const { status, stderr } = spawnSync('node', args, { encoding: 'utf8' });
	return { status, stderr, dist: join(dir, 'dist') };
}

function withoutWidths(cited) {
	for (const node of cited.nodes) delete node.width;
	return cited;
}

function diagramTag(dist) {
	const page = readFileSync(join(dist, 'demo-tool-call.html'), 'utf8');
	return page.slice(page.indexOf('class="diagram-container"')).match(/<svg viewBox="[^>]*>/)[0];
}

test('builds a themed page and lists it in the index', () => {
	const { status, stderr, dist } = buildGallery();
	assert.equal(status, 0, stderr);
	const index = readFileSync(join(dist, 'index.html'), 'utf8');
	assert.match(index, /href="demo-tool-call\.html"/);
	assert.ok(index.includes(example.meta.title));
	assert.ok(index.includes('Demo Bot'));
	assert.ok(readFileSync(join(dist, 'demo-tool-call.html'), 'utf8').includes(defaultTheme));
	const preview = readFileSync(join(dist, 'demo-tool-call-dark.svg'), 'utf8');
	assert.match(preview, /<\/style><rect [^>]*fill="#141414"\/>/);
	assert.equal(preview.match(/<g [^>]*data-node-mark=/g)?.length, example.nodes.length);
});

test('credits the author on every page and sends reports to this repository', () => {
	const { status, stderr, dist } = buildGallery();
	assert.equal(status, 0, stderr);
	for (const file of ['index.html', 'demo-tool-call.html']) {
		const page = readFileSync(join(dist, file), 'utf8');
		assert.ok(page.includes(`<a href="${pkg.author.url}">${pkg.author.name}</a>`), file);
		assert.ok(page.includes(`href="${pkg.repository}/issues/new"`), file);
		assert.doesNotMatch(page, /tt-a1i\/archify\/issues/, file);
	}
});

test('gives each page its own title, address, and image for a shared link', () => {
	const { status, stderr, dist } = buildGallery();
	assert.equal(status, 0, stderr);
	const page = readFileSync(join(dist, 'demo-tool-call.html'), 'utf8');
	assert.ok(page.includes(`<meta property="og:title" content="${example.meta.title}">`));
	assert.ok(page.includes(`<meta property="og:url" content="${pkg.homepage}demo-tool-call.html">`));
	assert.ok(page.includes(`<meta property="og:image" content="${pkg.homepage}demo-tool-call.png">`));
	assert.ok(readFileSync(join(dist, 'index.html'), 'utf8').includes(`<meta property="og:image" content="${pkg.homepage}index.png">`));
});

test('widens a workflow node for its icon, unless its author set a width', () => {
	const [fitted, authored] = example.nodes;
	const { status, stderr, dist } = buildGallery({
		diagram: (cited) => {
			delete cited.nodes[0].width;
			return cited;
		},
	});
	assert.equal(status, 0, stderr);
	const page = readFileSync(join(dist, 'demo-tool-call.html'), 'utf8');
	const widthOf = ({ id }) => Number(page.match(new RegExp(`data-node-id="${id}"[^]*?<rect [^>]*width="([\\d.]+)"`))?.[1]);
	assert.equal(widthOf(fitted), 160);
	assert.equal(widthOf(authored), authored.width);
});

test('narrows the nodes when Archify rejects the widest layout', () => {
	const { status, stderr, dist } = buildGallery({ diagram: withoutWidths });
	assert.equal(status, 0, stderr);
	const width = Number(stderr.match(/nodes are at least (\d+) px wide, not 160 px\. Archify rejected 160 px: \[/)?.[1]);
	assert.ok(width < 160, stderr);
	const page = readFileSync(join(dist, 'demo-tool-call.html'), 'utf8');
	assert.match(page, new RegExp(`data-node-id="${example.nodes[0].id}"[^]*?<rect [^>]*width="${width}"`));
});

test('declares a reading floor of 8 px and leaves the page fit to Archify', () => {
	const { status, stderr, dist } = buildGallery();
	assert.equal(status, 0, stderr);
	assert.match(diagramTag(dist), / data-reader-min-text="8"/);
	assert.doesNotMatch(diagramTag(dist), / data-reader-fit=/);
});

test('keeps the page fit of the diagram as written when its nodes widen', () => {
	const { status, stderr, dist } = buildGallery({ diagram: withoutWidths });
	assert.equal(status, 0, stderr);
	assert.match(diagramTag(dist), / data-reader-fit="width-first"/);
});

test('rejects a node that cites no source', () => {
	const { status, stderr } = buildGallery({
		diagram: (cited) => {
			delete cited.nodes[0].explanation;
			return cited;
		},
	});
	assert.equal(status, 1);
	assert.match(stderr, new RegExp(`cite no source: ${example.nodes[0].id}\\.`));
});

test('rejects an edge to a node that does not exist', () => {
	const { status, stderr } = buildGallery({
		diagram: (cited) => {
			cited.edges[0].to = 'no-such-node';
			return cited;
		},
	});
	assert.equal(status, 1);
	assert.match(stderr, /no-such-node/);
	assert.doesNotMatch(stderr, /Archify rejected/);
});

test('rejects a theme whose text is too faint to read', () => {
	const { status, stderr } = buildGallery({ theme: defaultTheme.replace('--text: #ffffff', '--text: #333333') });
	assert.equal(status, 1);
	assert.match(stderr, /dark: --text on --bg is [\d.]+:1, needs 4\.5:1/);
});

const darkBlock = (rule) => `[data-preset="classic"][data-theme="dark"] { ${rule} }`;

test('draws a bot in its own colors, and the index in the gallery colors', () => {
	const { status, stderr, dist } = buildGallery({ botTheme: darkBlock('--backend-fill: #aabbcc;') });
	assert.equal(status, 0, stderr);
	assert.equal(readFileSync(join(dist, 'demo-tool-call-dark.svg'), 'utf8').match(/:root, svg \{[^}]*--backend-fill: ([^;]+);/)?.[1], '#aabbcc');
	assert.ok(!readFileSync(join(dist, 'index.html'), 'utf8').includes('#aabbcc'));
});

test('rejects a bot theme whose eyes are too faint to see', () => {
	const { status, stderr } = buildGallery({ botTheme: darkBlock('--eye: #ffffff;') });
	assert.equal(status, 1);
	assert.match(stderr, /the theme of demo fails the contrast check:\ndark: --eye on --frontend-fill is [\d.]+:1, needs 3:1/);
});
