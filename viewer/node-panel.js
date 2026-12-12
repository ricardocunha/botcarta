// Archify's panel for a clicked node keeps the explanation behind a second
// button, where an address is plain text. A reader came for the explanation
// and its source, so this shows both in the panel at once.
document.addEventListener('DOMContentLoaded', () => {
	const id = document.querySelector('#focus-id');
	const about = document.createElement('div');
	about.className = 'node-about';
	document.querySelector('#focus-evidence').before(about);

	function linked(paragraph) {
		const p = document.createElement('p');
		for (const part of paragraph.split(/(https:\/\/[^\s<>()]*[^\s<>().,;:])/)) {
			if (!part.startsWith('https://')) {
				p.append(part);
				continue;
			}
			const address = part.replace('https://', '');
			p.append(Object.assign(document.createElement('a'), { href: part, textContent: `${address} ↗`, target: '_blank', rel: 'noopener noreferrer' }));
		}
		return p;
	}

	function explain() {
		const text = id.textContent && Archify.explanations.node(id.textContent);
		about.hidden = !text;
		about.replaceChildren(...(text || '').split(/\n\s*\n/).map(linked));
		Archify.focus.reposition();
	}

	new MutationObserver(explain).observe(id, { childList: true });
	explain();
});
