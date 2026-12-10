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

const palette = parseTheme(readFileSync(opt.theme, 'utf8'));
const chrome = await launchChrome().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
const { evaluate } = chrome;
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

async function checkDiagram(file) {
	for (const theme of ['dark', 'light']) {
		await open(file, `?theme=${theme}`);
		await evaluate(`(async () => { await document.fonts.ready; await Archify.layoutStability.whenStable(); })()`);
		const background = await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`);
		assert.equal(background, palette[theme].bg, `${file}: the ${theme} page background is not the theme's`);
		assert.equal(await exportedPngCorner(), palette[theme].bg, `${file}: the ${theme} PNG export does not use the theme background`);
	}
	const label = await evaluate(`(() => {
		const node = document.querySelector('g[data-node-id]');
		node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		return node.dataset.nodeLabel;
	})()`);
	assert.equal(await evaluate(`document.querySelector('#focus-label').textContent.trim()`), label, `${file}: clicking a node did not focus it`);
}

async function checkIndex(diagrams) {
	await open('index.html');
	const links = await evaluate(`[...document.querySelectorAll('a.card')].map((card) => card.getAttribute('href'))`);
	assert.deepEqual(links.toSorted(), diagrams.toSorted(), 'index.html does not link every diagram exactly once');
	const images = await evaluate(`[...document.querySelectorAll('.card source, .card img')].map((image) => image.getAttribute('srcset') ?? image.getAttribute('src'))`);
	for (const image of images) assert.ok(existsSync(join(opt.out, image)), `index.html shows a missing preview: ${image}`);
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
