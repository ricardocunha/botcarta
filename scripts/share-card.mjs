import { esc } from './index-page.mjs';

export const CARD = { width: 1200, height: 630 };

// What a site such as LinkedIn reads to show a link to a page. It needs full
// addresses, so these come from "homepage" in package.json.
export function shareTags({ gallery, title, about, page, image }) {
	const at = (file) => esc(new URL(file, gallery.homepage));
	return `<meta name="author" content="${esc(gallery.author.name)}">
	<link rel="canonical" href="${at(page)}">
	<meta property="og:type" content="website">
	<meta property="og:site_name" content="${esc(gallery.title)}">
	<meta property="og:title" content="${esc(title)}">
	<meta property="og:description" content="${esc(about)}">
	<meta property="og:url" content="${at(page)}">
	<meta property="og:image" content="${at(image)}">
	<meta property="og:image:width" content="${CARD.width}">
	<meta property="og:image:height" content="${CARD.height}">
	<meta name="twitter:card" content="summary_large_image">`;
}

// The picture for that link: the title and the author above the top of the
// diagram. Chrome captures it at CARD size.
export function renderShareCard({ gallery, title, svg, fontFace, themeCss }) {
	return `<!doctype html>
<html lang="en" data-preset="classic" data-theme="light">
<meta charset="utf-8">
<style>${themeCss}${fontFace}
	body { margin: 0; width: ${CARD.width}px; height: ${CARD.height}px; overflow: hidden; background: var(--bg); color: var(--text); font-family: "Inter Variable"; }
	header { padding: 44px 56px 0; }
	h1 { margin: 0; font-size: 50px; line-height: 1.12; font-weight: 700; letter-spacing: -0.025em; text-wrap: balance; }
	p { margin: 14px 0 0; font-size: 25px; color: var(--text-muted); }
	p b { color: var(--text); font-weight: 600; }
	img { display: block; box-sizing: border-box; width: ${CARD.width - 112}px; height: 560px; margin: 30px 56px 0; padding: 12px; border: 1px solid var(--panel-border); border-radius: 18px; background: var(--bg); object-fit: cover; object-position: top; }
</style>
<header>
	<h1>${esc(title)}</h1>
	<p><b>${esc(gallery.title)}</b> by ${esc(gallery.author.name)} · ${esc(new URL(gallery.author.url).host)}</p>
</header>
<img alt="" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">
</html>
`;
}
