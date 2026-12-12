import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureArchify } from './pinned.mjs';

export class ChromeMissingError extends Error {
	constructor() {
		super('Chrome or Chromium not found. Set ARCHIFY_CHROME to its executable.');
	}
}

export async function launchChrome() {
	const { ChromeVisualBrowser, findChrome } = await import(join(ensureArchify(), 'bin/visual-check.mjs'));
	const chrome = findChrome();
	if (!chrome) throw new ChromeMissingError();

	const downloads = mkdtempSync(join(tmpdir(), 'gallery-chrome-'));
	const browser = new ChromeVisualBrowser(chrome);
	const session = await browser.sessionPromise;
	await browser.cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloads, eventsEnabled: true });

	async function evaluate(expression) {
		const reply = await browser.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session);
		if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
		return reply.result.value;
	}

	// A load event from the previous page can arrive after the next navigation
	// starts, and reopening the same URL keeps it until the new page replaces
	// it. So the old page is tagged, and the wait ends on a complete untagged one.
	async function open(file, query = '') {
		const url = pathToFileURL(file).href + query;
		await evaluate('window.galleryLeaving = true').catch(() => {});
		const navigation = await browser.cdp.send('Page.navigate', { url }, session);
		if (navigation.errorText) throw new Error(`${file} did not load: ${navigation.errorText}`);
		for (let attempt = 0; attempt < 600; attempt += 1) {
			const ready = await evaluate(`!window.galleryLeaving && location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`).catch(() => false);
			if (ready) return;
			await new Promise((done) => setTimeout(done, 25));
		}
		throw new Error(`${file} did not finish loading`);
	}

	// Waits until a diagram page has drawn its nodes and stopped moving.
	const settle = () => evaluate(`(async () => {
		await Archify.nodeDesigns.drawn;
		await document.fonts.ready;
		await Archify.layoutStability.whenStable();
	})()`);

	// A PNG of a page at an exact size.
	async function capture(file, { width, height }) {
		await browser.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, session);
		await open(file);
		await evaluate(`Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode())]).then(() => true)`);
		const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'png' }, session);
		await browser.cdp.send('Emulation.clearDeviceMetricsOverride', {}, session);
		return Buffer.from(data, 'base64');
	}

	async function download(expression) {
		let unsubscribe;
		const finished = new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error(`no download finished after ${expression}`)), 15000);
			unsubscribe = browser.cdp.subscribe(({ method, params }) => {
				if (method !== 'Browser.downloadProgress' || params.state === 'inProgress') return;
				clearTimeout(timer);
				if (params.state === 'completed') resolve(params.guid);
				else reject(new Error(`the download from ${expression} was ${params.state}`));
			});
		});
		finished.catch(() => {});
		try {
			await evaluate(expression);
			return readFileSync(join(downloads, await finished));
		} finally {
			unsubscribe();
		}
	}

	async function close() {
		await browser.close();
		rmSync(downloads, { recursive: true, force: true });
	}

	return { evaluate, open, settle, capture, download, close };
}
