import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ensureArchify } from './pinned.mjs';
import { parseTheme } from './contrast.mjs';

const root = resolve(import.meta.dirname, '..');
const { values: opt } = parseArgs({
	options: {
		theme: { type: 'string', default: join(root, 'themes/default.css') },
		out: { type: 'string', default: join(root, 'dist') },
	},
});

const palette = parseTheme(readFileSync(opt.theme, 'utf8'));
const { ChromeVisualBrowser, findChrome } = await import(join(ensureArchify(), 'bin/visual-check.mjs'));
const chrome = findChrome();
if (!chrome) {
	console.error('Chrome or Chromium not found. Set ARCHIFY_CHROME to its executable.');
	process.exit(1);
}

const downloads = mkdtempSync(join(tmpdir(), 'gallery-smoke-'));
const browser = new ChromeVisualBrowser(chrome);
const session = await browser.sessionPromise;
await browser.cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloads, eventsEnabled: true });

async function evaluate(expression) {
	const reply = await browser.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session);
	if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
	return reply.result.value;
}

async function open(file, query = '') {
	const loaded = browser.cdp.waitFor('Page.loadEventFired', session);
	const navigation = await browser.cdp.send('Page.navigate', { url: pathToFileURL(join(opt.out, file)).href + query }, session);
	assert.equal(navigation.errorText, undefined, `${file} did not load`);
	await loaded;
}

async function exportedPngCorner() {
	const started = browser.cdp.waitFor('Browser.downloadWillBegin', undefined, 15000);
	await evaluate(`void Archify.exportMenu.run('png')`);
	const file = join(downloads, (await started).guid);
	for (let attempt = 0; attempt < 400; attempt += 1) {
		if (existsSync(file) && readFileSync(file).subarray(-8, -4).toString('latin1') === 'IEND') break;
		await new Promise((done) => setTimeout(done, 25));
	}
	const base64 = readFileSync(file).toString('base64');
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
	await browser.close();
	rmSync(downloads, { recursive: true, force: true });
}
