import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const NODE_TYPES = ['frontend', 'backend', 'database', 'cloud', 'security', 'messagebus', 'external'];

const CHECKS = [
	['text', 'bg', 4.5],
	['text', 'mask', 4.5],
	['text', 'plate', 4.5],
	['text-muted', 'bg', 4.5],
	['text-muted', 'mask', 4.5],
	['text-muted', 'plate', 4.5],
	['text-faint', 'bg', 4.5],
	['text-dim', 'bg', 3],
	['edge-label', 'bg', 4.5],
	['toolbar-text', 'toolbar-menu-bg', 4.5],
	['arrow', 'bg', 3],
	['arrow-emphasis', 'bg', 3],
	['arrow-security', 'bg', 3],
	['arrow-dashed', 'bg', 3],
	...NODE_TYPES.flatMap((type) => [
		[`${type}-stroke`, 'bg', 3],
		[`${type}-stroke`, 'plate', 4.5],
		['ink', `${type}-fill`, 4.5],
		['ink-muted', `${type}-fill`, 4.5],
		['eye', `${type}-fill`, 3],
	]),
];

// A bot can have its own colors, in a file named after it beside the theme.
// That file comes last, so it holds only the colors that differ.
export function readTheme(file, bot) {
	const own = join(dirname(file), `${bot}.css`);
	return readFileSync(file, 'utf8') + (existsSync(own) ? `\n${readFileSync(own, 'utf8')}` : '');
}

export function parseTheme(css) {
	const themes = {};
	for (const [, name, body] of css.matchAll(/\[data-preset="classic"\]\[data-theme="(dark|light)"\]\s*\{([^}]*)\}/g)) {
		themes[name] = { ...themes[name], ...Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*([^;]+);/g)].map(([, key, value]) => [key, value.trim()])) };
	}
	return themes;
}

function parseColor(value) {
	const hex = /^#([0-9a-f]{6})$/i.exec(value);
	if (hex) return [0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16)).concat(1);
	const rgba = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(value);
	if (rgba) return rgba.slice(1).map(Number);
	return null;
}

function over([r, g, b, a], [br, bg, bb]) {
	return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1];
}

function luminance([r, g, b]) {
	const [lr, lg, lb] = [r, g, b].map((channel) => {
		const c = channel / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function ratio(a, b) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

export function themeFailures(css) {
	const themes = parseTheme(css);
	const failures = [];
	for (const name of ['dark', 'light']) {
		const vars = themes[name];
		if (!vars) {
			failures.push(`${name}: no [data-preset="classic"][data-theme="${name}"] block`);
			continue;
		}
		const color = (key) => {
			const parsed = parseColor(vars[key] ?? '');
			if (!parsed) failures.push(`${name}: --${key} must be a #rrggbb or rgba() color, found "${vars[key] ?? 'nothing'}"`);
			return parsed;
		};
		const mask = color('mask');
		if (!mask) continue;
		for (const [fgKey, bgKey, minimum] of CHECKS) {
			const fg = color(fgKey);
			const bg = color(bgKey);
			if (!fg || !bg) continue;
			const actual = ratio(fg, over(bg, mask));
			if (actual < minimum) failures.push(`${name}: --${fgKey} on --${bgKey} is ${actual.toFixed(2)}:1, needs ${minimum}:1`);
		}
	}
	return [...new Set(failures)];
}
