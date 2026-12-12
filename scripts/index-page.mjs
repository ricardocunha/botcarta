const TYPE_LABELS = {
	architecture: 'Architecture',
	workflow: 'Workflow',
	sequence: 'Sequence',
	lifecycle: 'Lifecycle',
	dataflow: 'Data flow',
};

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (text) => String(text).replace(/[&<>"]/g, (char) => ESCAPES[char]);

const link = ([label, href]) => `<a href="${esc(href)}">${esc(label)}</a>`;
const authorLine = ({ author, authorLinks }) => [link([author.name, author.url]), ...Object.entries(authorLinks).map(link)];

// The last lines of a diagram page. Readers often arrive on one from a shared
// link, so each page names its maker and says where to report a mistake.
export function renderPageFooter(gallery) {
	return `<footer class="gallery-footer no-print">
		<p>${link([gallery.title, 'index.html'])} is made by ${authorLine(gallery).join(' · ')}</p>
		<p>${link(['Report a mistake', `${gallery.source}/issues/new`])} · Rendered with ${link(['Archify', 'https://github.com/tt-a1i/archify'])}</p>
	</footer>
	`;
}

function evidenceLine(diagrams) {
	const repository = diagrams.find((diagram) => diagram.repository)?.repository;
	if (!repository) return 'Drawn from the maker\'s public pages. Each node links to the page it rests on.';
	const short = repository.revision.slice(0, 7);
	return `Traced from <a href="${esc(repository.url)}/tree/${esc(repository.revision)}">source at commit <code>${short}</code></a>. Each node links to the lines it rests on.`;
}

function card(diagram) {
	return `
			<a class="card" href="${esc(diagram.stem)}.html">
				<picture>
					<source media="(prefers-color-scheme: dark)" srcset="${esc(diagram.stem)}-dark.svg">
					<img src="${esc(diagram.stem)}-light.svg" alt="" loading="lazy">
				</picture>
				<span class="kind">${esc(TYPE_LABELS[diagram.type])} · ${diagram.nodeCount} nodes</span>
				<strong>${esc(diagram.title)}</strong>
				<span class="about">${esc(diagram.subtitle)}</span>
			</a>`;
}

function section(bot) {
	return `
		<section>
			<h2><a href="${esc(bot.url)}">${esc(bot.name)}</a></h2>
			<p>${esc(bot.about)}</p>
			<p class="evidence">${evidenceLine(bot.diagrams)}</p>
			<div class="grid">${bot.diagrams.map(card).join('')}
			</div>
		</section>`;
}

export function renderIndex({ gallery, themeCss, bots, shareTags }) {
	const { title, tagline } = gallery;
	const [name, ...profiles] = authorLine(gallery);
	return `<!doctype html>
<html lang="en" data-preset="classic" data-theme="light">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>${esc(title)}</title>
	<meta name="description" content="${esc(tagline)}">
	${shareTags}
	<script>
		const scheme = matchMedia('(prefers-color-scheme: dark)');
		const apply = () => { document.documentElement.dataset.theme = scheme.matches ? 'dark' : 'light'; };
		apply();
		scheme.addEventListener('change', apply);
	</script>
	<style>${themeCss}
		* { box-sizing: border-box; }
		body {
			margin: 0;
			padding: 3rem 1.25rem 4rem;
			background: var(--bg);
			color: var(--text);
			font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
		}
		main { max-width: 68rem; margin: 0 auto; }
		a { color: inherit; }
		code, .kind { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
		h1 { margin: 0; font-size: clamp(2rem, 5vw, 3rem); letter-spacing: -0.02em; line-height: 1.1; }
		h1::after { content: ''; display: block; width: 3rem; height: 3px; margin-top: 1rem; background: var(--cloud-stroke); }
		.tagline { max-width: 40rem; margin: 1rem 0 0; font-size: 1.125rem; color: var(--text-muted); }
		.byline { max-width: 40rem; margin: 1rem 0 0; color: var(--text-muted); }
		.byline a { color: var(--text); text-underline-offset: 0.2em; }
		section { margin-top: 3.5rem; }
		h2 { margin: 0; font-size: 1.5rem; }
		h2 a { text-decoration: none; }
		h2 a:hover { text-decoration: underline; }
		section > p { max-width: 44rem; margin: 0.4rem 0 0; color: var(--text-muted); }
		.evidence { font-size: 0.875rem; }
		.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); gap: 1.25rem; margin-top: 1.5rem; }
		.card {
			display: flex;
			flex-direction: column;
			gap: 0.3rem;
			padding: 0.75rem 0.75rem 1rem;
			border: 1px solid var(--panel-border);
			border-radius: 0.75rem;
			background: var(--mask);
			text-decoration: none;
			transition: border-color 120ms, transform 120ms;
		}
		.card:hover, .card:focus-visible { border-color: var(--frontend-stroke); transform: translateY(-2px); }
		.card:focus-visible { outline: 2px solid var(--frontend-stroke); outline-offset: 2px; }
		.card img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: contain; border-radius: 0.4rem; background: var(--bg); margin-bottom: 0.5rem; }
		.kind { font-size: 0.6875rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-faint); }
		.card strong { font-size: 1.0625rem; line-height: 1.3; }
		.about { font-size: 0.875rem; color: var(--text-muted); }
		footer { max-width: 68rem; margin: 4rem auto 0; padding-top: 1.5rem; border-top: 1px solid var(--panel-border); font-size: 0.8125rem; color: var(--text-faint); }
		footer p { margin: 0 0 0.4rem; }
		@media (prefers-reduced-motion: reduce) { .card { transition: none; } .card:hover { transform: none; } }
	</style>
</head>
<body>
	<main>
		<h1>${esc(title)}</h1>
		<p class="tagline">${esc(tagline)}</p>
		<p class="byline">Made by ${name}, ${esc(gallery.authorAbout)}. ${profiles.join(' · ')}</p>${bots.map(section).join('')}
	</main>
	<footer>
		<p>Found a mistake in a diagram? ${link(['Open an issue', `${gallery.source}/issues/new`])}. The ${link(['source', gallery.source])} is open.</p>
		<p>This is an independent project. It is not affiliated with or endorsed by the makers of the products it describes. Product names belong to their owners.</p>
		<p>You may reuse the diagrams under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>: credit ${esc(gallery.author.name)} and link to this page.</p>
		<p>Diagrams are rendered with <a href="https://github.com/tt-a1i/archify">Archify</a>. Its <a href="licenses/archify/LICENSE">license</a> and <a href="licenses/archify/NOTICE">notices</a> apply to the viewer code in each page. Node labels are set in <a href="https://rsms.me/inter/">Inter</a>, under the <a href="licenses/inter/OFL.txt">SIL Open Font License</a>.</p>
	</footer>
</body>
</html>
`;
}
