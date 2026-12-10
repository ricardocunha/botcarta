import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

export function checkoutPinned(dir, repo, commit, patterns) {
	const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
	mkdirSync(dir, { recursive: true });
	git('init', '--quiet');
	git('config', 'remote.origin.url', repo);
	try {
		git('cat-file', '-e', `${commit}^{commit}`);
	} catch {
		git('fetch', '--quiet', '--depth', '1', '--filter=blob:none', 'origin', commit);
	}
	git('sparse-checkout', 'set', '--no-cone', ...patterns);
	git('checkout', '--quiet', '--detach', commit);
	return dir;
}

export function ensureArchify() {
	const { repo, commit } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).archify;
	return join(checkoutPinned(join(root, 'vendor/archify'), repo, commit, ['/archify/']), 'archify');
}

export function ensureCitedFiles(botId, { url, revision }, paths) {
	return checkoutPinned(join(root, 'vendor/repos', botId), url, revision, paths.map((path) => `/${path}`));
}
