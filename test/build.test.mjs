import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { ensureArchify } from '../scripts/pinned.mjs';

const root = resolve(import.meta.dirname, '..');
const example = JSON.parse(readFileSync(join(ensureArchify(), 'examples/agent-tool-call.workflow.json'), 'utf8'));
const defaultTheme = readFileSync(join(root, 'themes/default.css'), 'utf8');

function buildGallery({ diagram = (cited) => cited, theme = defaultTheme } = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'gallery-test-'));
	mkdirSync(join(dir, 'diagrams/demo'), { recursive: true });
	writeFileSync(join(dir, 'diagrams/demo/bot.json'), JSON.stringify({ name: 'Demo Bot', url: 'https://example.com', about: 'A bot for tests.' }));
	const cited = structuredClone(example);
	for (const node of cited.nodes) node.explanation = `What ${node.label} does. Source: https://example.com/${node.id}`;
	writeFileSync(join(dir, 'diagrams/demo/tool-call.workflow.json'), JSON.stringify(diagram(cited)));
	writeFileSync(join(dir, 'theme.css'), theme);
	const args = [join(root, 'scripts/build.mjs'), '--diagrams', join(dir, 'diagrams'), '--theme', join(dir, 'theme.css'), '--out', join(dir, 'dist')];
	const { status, stderr } = spawnSync('node', args, { encoding: 'utf8' });
	return { status, stderr, dist: join(dir, 'dist') };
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
});

test('rejects a theme whose text is too faint to read', () => {
	const { status, stderr } = buildGallery({ theme: defaultTheme.replace('--text: #ffffff', '--text: #333333') });
	assert.equal(status, 1);
	assert.match(stderr, /dark: --text on --bg is [\d.]+:1, needs 4\.5:1/);
});
