(() => {
	const SVG_NS = 'http://www.w3.org/2000/svg';
	const STORAGE_KEY = 'botcarta.node-design';
	const DEFAULT_DESIGN = 'avatar';
	// The build puts this font in every page, and node-designs.css names it.
	const NODE_FONT = '600 12px "Inter Variable"';
	const KINDS = ['frontend', 'backend', 'database', 'cloud', 'security', 'messagebus', 'external'];

	// body: 'plate' is a neutral card, 'kind' paints the node itself in its kind color.
	// mark: 'avatar' is a kind silhouette, 'tile' a rounded square, 'face' the eyes alone.
	// corner: px, or 'tile' for 20% of the shorter side.
	// inset, max, gap: the mark's margin from the body, its largest side, and its space to the text.
	// flush: the mark first fills the body's height, then steps down to tiles
	// set in evenly by at least this many px.
	const DESIGNS = {
		avatar: { label: 'Avatars', body: 'plate', mark: 'avatar', eyes: 'dot', corner: 12, inset: 5, max: 50, gap: 9 },
		icon: { label: 'Icons', body: 'plate', mark: 'tile', eyes: 'scribble', corner: 'tile', inset: 0, max: Infinity, gap: 9, flush: 5 },
		tile: { label: 'Tiles', body: 'kind', mark: 'face', eyes: 'scribble', corner: 'tile', inset: 3, max: 52, gap: 2 },
		card: { label: 'Cards', body: 'plate', mark: 'tile', eyes: 'scribble', corner: 12, inset: 8, max: 40, gap: 8 },
	};

	// Silhouettes in a unit square. A stroke in the fill color rounds every corner.
	// eyeY and eyeDx place the eyes; eyeR is their radius.
	const SHAPES = {
		frontend: { draw: [['circle', { cx: 0.5, cy: 0.5, r: 0.42 }]], eyeY: 0.5, eyeDx: 0.12, eyeR: 0.075 },
		backend: { draw: [['rect', { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rx: 0.2 }]], eyeY: 0.5, eyeDx: 0.12, eyeR: 0.075 },
		database: { draw: [['rect', { x: 0.06, y: 0.2, width: 0.88, height: 0.6, rx: 0.3 }]], eyeY: 0.5, eyeDx: 0.12, eyeR: 0.075 },
		cloud: { draw: [['path', { d: 'M0.24 0.8H0.77A0.17 0.17 0 0 0 0.79 0.46A0.25 0.25 0 0 0 0.33 0.36A0.22 0.22 0 0 0 0.24 0.8Z' }]], eyeY: 0.6, eyeDx: 0.11, eyeR: 0.07 },
		security: { draw: [['path', { d: 'M0.5 0.1L0.86 0.31V0.73L0.5 0.94L0.14 0.73V0.31Z' }]], eyeY: 0.53, eyeDx: 0.12, eyeR: 0.075 },
		messagebus: { draw: [['path', { d: 'M0.5 0.1L0.9 0.5L0.5 0.9L0.1 0.5Z' }]], eyeY: 0.5, eyeDx: 0.1, eyeR: 0.07 },
		external: { draw: [['path', { d: 'M0.5 0.14L0.9 0.84H0.1Z' }]], eyeY: 0.63, eyeDx: 0.09, eyeR: 0.065 },
	};
	const FACE = { eyeY: 0.5, eyeDx: 0.19, eyeR: 0.13 };

	// Archify's semantic sigil carries the node's state. Hiding it would lose
	// that meaning, so the eyes carry it instead.
	const MOODS = { success: 'happy', failure: 'crossed', waiting: 'sleepy', stop: 'closed', decision: 'glance' };
	const BLINKING_MOODS = new Set(['open', 'glance']);
	const MIN_SCRIBBLE_PX = 3.2;

	const TEXT_PAD = 7;
	const PAD_Y = 3;
	const ROW_GAP = 2;
	const ABOVE_GAP = 3;
	const ABOVE_MAX = 50;
	const MIN_MARK = 16;
	const MIN_FONT = 7;
	// Text may shrink this far and still count as full size. A two-word row
	// shrinks this far before it splits into one word per line.
	const NEAR_FULL = 0.95;
	const RING_CLEARANCE = 3;
	// A box at least this many times wider than tall keeps its mark beside the
	// text. Stacked there, the mark has to shrink to a dot to clear the text.
	const WIDE = 2;
	const INDEX_GAP = 4;

	const html = document.documentElement;
	const canvas = document.createElement('canvas').getContext('2d');
	let models = null;
	let picker = null;

	function isDesign(id) {
		return typeof id === 'string' && Object.hasOwn(DESIGNS, id);
	}

	function initialDesign() {
		const asked = new URLSearchParams(location.search).get('nodes');
		if (isDesign(asked)) return asked;
		try {
			const stored = localStorage.getItem(STORAGE_KEY);
			if (isDesign(stored)) return stored;
		} catch {}
		return DEFAULT_DESIGN;
	}

	function measure(text) {
		const style = getComputedStyle(text);
		canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		const metrics = canvas.measureText(text.textContent);
		return { width: metrics.width, ascent: metrics.fontBoundingBoxAscent, descent: metrics.fontBoundingBoxDescent };
	}

	// Words a line should not end on: a break after one reads as a dangling phrase.
	const LEADING = new Set(['a', 'an', 'the', 'and', 'or', 'nor', 'but', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'from', 'with', 'via', 'as', 'if', 'is', 'my', 'your', 'our', 'its', 'their', 'this', 'that']);
	const short = (word) => /^[\p{L}\p{N}]{1,3}$/u.test(word);

	// A first line shorter than the second costs a little, so "Phone and browser
	// / clients" beats "Phone / and browser clients" when both are about as wide.
	const cost = ({ widths: [first, second] }) => Math.max(first, second) + (first < second ? 0.05 * (first + second) : 0);

	// Two-line forms of a row: the break that leaves the wider line narrowest,
	// and the narrowest break after a comma, which reads better when it fits.
	// No break follows a word such as "the" or "and", and no word of three
	// letters or fewer sits alone on a line. The space at the break stays at
	// the end of the first line, so it is measured there.
	function splits(content) {
		const words = content.trim().split(/\s+/);
		let even = null;
		let comma = null;
		for (let i = 1; i < words.length; i += 1) {
			if (LEADING.has(words[i - 1].toLowerCase()) || (i === 1 && short(words[0])) || (i === words.length - 1 && short(words[i]))) continue;
			const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
			const form = { lines, widths: [canvas.measureText(`${lines[0]} `).width, canvas.measureText(lines[1]).width], weak: words.length === 2, rough: !lines[0].endsWith(',') };
			if (!even || cost(form) < cost(even)) even = form;
			if (!form.rough && (!comma || cost(form) < cost(comma))) comma = form;
		}
		return [even, comma].filter((form, i, forms) => form && forms.indexOf(form) === i);
	}

	// A row Archify drew under MIN_FONT is raised to it, so no node text reads smaller.
	function readRow(text) {
		const native = Number(text.getAttribute('font-size'));
		const { width, ascent, descent } = measure(text);
		const k = Math.max(1, MIN_FONT / native);
		const wrapped = splits(text.textContent);
		return {
			el: text,
			native,
			size: native * k,
			ascent: ascent * k,
			descent: descent * k,
			line: { lines: [text.textContent], widths: [width * k] },
			wrapped: wrapped.map((form) => ({ ...form, widths: form.widths.map((w) => w * k) })),
		};
	}

	function seedOf(id) {
		let hash = 2166136261;
		for (const char of id) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
		return hash >>> 0;
	}

	function readNode(el) {
		const [body, ring] = el.querySelectorAll(':scope > rect:not(.c-mask)');
		const box = ['x', 'y', 'width', 'height'].map((name) => Number(body.getAttribute(name)));
		const sigil = el.querySelector(':scope > .semantic-sigil');
		const texts = [...el.querySelectorAll(':scope > text')];
		const index = texts.find((text) => text.getAttribute('text-anchor') !== 'middle');
		return {
			el,
			body,
			ring: ring ?? null,
			mask: el.querySelector(':scope > rect.c-mask'),
			sigil,
			box: { x: box[0], y: box[1], w: box[2], h: box[3] },
			kind: KINDS.find((kind) => body.classList.contains(`c-${kind}`)) ?? 'external',
			mood: MOODS[sigil?.dataset.semanticSigil] ?? 'open',
			ringInset: ring ? Number(ring.getAttribute('x')) - box[0] : 0,
			seed: seedOf(el.dataset.nodeId),
			rows: texts.filter((text) => text !== index).map(readRow),
			index: index ? { el: index, ...measure(index) } : null,
			saved: new Map(),
			mark: null,
		};
	}

	const lineHeight = (row) => row.ascent + row.descent;
	const rowHeight = (row, form, scale) => form.lines.length * lineHeight(row) * scale;
	const blockHeight = (rows, forms, scales) => rows.reduce((sum, row, i) => sum + rowHeight(row, forms[i], scales[i]), 0) + ROW_GAP * Math.max(0, rows.length - 1);
	const widest = (form) => Math.max(1, ...form.widths);

	// Each row shrinks only as far as its own width needs; height shrinks them all alike.
	function fit(rows, forms, width, height) {
		const unscaled = rows.reduce((sum, row, i) => sum + rowHeight(row, forms[i], 1), 0) || 1;
		const tall = Math.min(1, (height - ROW_GAP * Math.max(0, rows.length - 1)) / unscaled);
		return forms.map((form) => Math.min(tall, width / widest(form)));
	}

	function stack(rows, forms, scales, top, x, anchor) {
		return rows.map((row, i) => {
			const placed = { x, y: top + row.ascent * scales[i], step: lineHeight(row) * scales[i], lines: forms[i].lines, rough: Boolean(forms[i].rough), top, bottom: top + rowHeight(row, forms[i], scales[i]), anchor };
			top = placed.bottom + ROW_GAP;
			return placed;
		});
	}

	function indexBox(box, index, ringInset) {
		if (!index) return null;
		const right = box.x + box.w - Math.max(TEXT_PAD, ringInset + RING_CLEARANCE);
		const top = box.y + Math.max(3, ringInset + RING_CLEARANCE);
		return { x: right, y: top + index.ascent, left: right - index.width, top, bottom: top + index.ascent + index.descent };
	}

	// Mark sizes to try beside the text, largest first. A flush mark fills the
	// body's height, then steps down to tiles set in evenly from the edge.
	function markSizes(box, design, ringInset) {
		const inset = ringInset ? Math.max(design.inset, ringInset + RING_CLEARANCE) : design.inset;
		const largest = Math.min(design.max, box.h - 2 * inset);
		const marks = [{ size: largest, inset }];
		const next = design.flush ? Math.min(largest - 1, box.h - 2 * Math.max(inset, design.flush)) : largest - 1;
		for (let size = Math.floor(next); size >= MIN_MARK; size -= 1) marks.push({ size, inset: design.flush ? (box.h - size) / 2 : inset });
		return marks;
	}

	function besideColumn(box, design, mark, corner) {
		const left = box.x + mark.inset + mark.size + design.gap;
		return { left, width: box.x + box.w - TEXT_PAD - left, room: corner ? corner.left - INDEX_GAP - left : Infinity };
	}

	function beside(box, rows, forms, design, mark, corner) {
		const { left, width, room } = besideColumn(box, design, mark, corner);
		const scales = fit(rows, forms, width, box.h - 2 * PAD_Y);
		const place = () => stack(rows, forms, scales, box.y + (box.h - blockHeight(rows, forms, scales)) / 2, left, 'start');
		let placed = place();
		if (corner) {
			placed.forEach((row, i) => {
				if (row.top < corner.bottom) scales[i] = Math.min(scales[i], room / widest(forms[i]));
			});
			placed = place();
		}
		return { scales, rows: placed, mark: { x: box.x + mark.inset, y: box.y + (box.h - mark.size) / 2, size: mark.size } };
	}

	function above(box, rows, forms, design, corner) {
		const cx = box.x + box.w / 2;
		const room = box.h - 2 * PAD_Y - ABOVE_GAP;
		const scales = fit(rows, forms, box.w - 2 * TEXT_PAD, room - MIN_MARK);
		const text = blockHeight(rows, forms, scales);
		let size = Math.min(design.max, ABOVE_MAX, box.w - 2 * TEXT_PAD, room - text);
		if (corner) size = Math.min(size, 2 * (corner.left - INDEX_GAP - cx));
		size = Math.max(size, MIN_MARK);
		const top = box.y + (box.h - size - ABOVE_GAP - text) / 2;
		return { scales, rows: stack(rows, forms, scales, top + size + ABOVE_GAP, cx, 'middle'), mark: { x: cx - size / 2, y: top, size } };
	}

	// A row tries two lines only when one line would have to shrink, and a
	// two-word row only when it would shrink past NEAR_FULL.
	function choices(rows, width) {
		const options = rows.map((row) => {
			const scale = width / widest(row.line);
			return [row.line, ...row.wrapped.filter((form) => scale < (form.weak ? NEAR_FULL : 1))];
		});
		return options.reduce((combos, forms) => combos.flatMap((combo) => forms.map((form) => [...combo, form])), [[]]);
	}

	// A plan is worth the smaller of two shares: its mark against the largest
	// mark, and its text area against full size. Text within NEAR_FULL of its
	// size counts as full, since a shrink that small is hard to see. So full-size text
	// beside a mark a third the size is worth a third, and so is a full-size
	// mark beside text at a third of its area.
	function rate(plan, rows, largest) {
		const scale = Math.min(1, ...plan.scales);
		return {
			...plan,
			legible: plan.scales.every((s, i) => rows[i].size * s >= MIN_FONT - 0.001),
			scale,
			share: Math.min(1, plan.mark.size / largest),
			wraps: plan.rows.filter((row) => row.lines.length > 1).length,
			rough: plan.rows.filter((row) => row.rough).length,
		};
	}

	const worth = ({ scale, share }) => Math.min(scale >= NEAR_FULL ? 1 : scale ** 2, share);

	// Legible first, then no mark stacked on a wide box, then worth in tenths,
	// then fewer wrapped rows, then fewer breaks away from a comma, then exact
	// worth. Tenths come first because a wrap costs more than a few px of mark.
	const rank = (plan) => [Number(plan.legible), -Number(plan.cramped), Math.floor(worth(plan) * 10), -plan.wraps, -plan.rough, worth(plan), plan.share, plan.scale];

	function better(a, b) {
		const [x, y] = [rank(a), rank(b)];
		const i = x.findIndex((value, j) => value !== y[j]);
		return i >= 0 && x[i] > y[i];
	}

	// Every beside size and the above mode are measured, each with the
	// wrapping that ranks best for this node.
	function layout(box, rows, design, { index, ringInset }) {
		const corner = indexBox(box, index, ringInset);
		const marks = markSizes(box, design, ringInset);
		const best = (width, cramped, place) => choices(rows, width)
			.map((forms) => ({ ...rate(place(forms), rows, marks[0].size), cramped }))
			.reduce((kept, plan) => (better(plan, kept) ? plan : kept));
		return [
			...marks.map((mark) => {
				const { width, room } = besideColumn(box, design, mark, corner);
				return { key: `beside ${mark.size}`, index: corner, ...best(Math.min(width, room), false, (forms) => beside(box, rows, forms, design, mark, corner)) };
			}),
			{ key: 'above', index: corner, ...best(box.w - 2 * TEXT_PAD, box.w >= WIDE * box.h, (forms) => above(box, rows, forms, design, corner)) },
		];
	}

	// Nodes of one size share a mark, so a row of equal boxes reads as one set.
	// The mark whose nodes rank best together wins, the larger mark on a tie.
	function shared(options) {
		let best = null;
		for (const { key } of options[0]) {
			const chosen = options.map((plans) => plans.find((plan) => plan.key === key));
			if (chosen.includes(undefined)) continue;
			const together = {
				legible: chosen.every((plan) => plan.legible),
				cramped: chosen.some((plan) => plan.cramped),
				share: Math.min(...chosen.map((plan) => plan.share)),
				scale: Math.min(...chosen.map((plan) => plan.scale)),
				wraps: chosen.reduce((sum, plan) => sum + plan.wraps, 0),
				rough: chosen.reduce((sum, plan) => sum + plan.rough, 0),
				chosen,
			};
			if (!best || better(together, best)) best = together;
		}
		return best.chosen;
	}

	function remember(node, el) {
		if (!node.saved.has(el)) node.saved.set(el, { attrs: {} });
		return node.saved.get(el);
	}

	function setAttrs(node, el, attrs) {
		const saved = remember(node, el);
		for (const [name, value] of Object.entries(attrs)) {
			if (!(name in saved.attrs)) saved.attrs[name] = el.getAttribute(name);
			el.setAttribute(name, value);
		}
	}

	function setStyles(node, el, styles) {
		const saved = remember(node, el);
		if (!('style' in saved.attrs)) saved.attrs.style = el.getAttribute('style');
		for (const [name, value] of Object.entries(styles)) el.style.setProperty(name, value);
	}

	// The text keeps the space at the break, so it still reads as one line.
	function setLines(node, el, lines, x, step) {
		const saved = remember(node, el);
		saved.children ??= [...el.childNodes];
		const second = svg('tspan', { x: n(x), dy: n(step) });
		second.textContent = lines[1];
		el.replaceChildren(svg('tspan', {}), ' ', second);
		el.firstChild.textContent = lines[0];
	}

	function restore(node) {
		node.mark?.remove();
		node.mark = null;
		for (const [el, { attrs, children }] of node.saved) {
			if (children) el.replaceChildren(...children);
			for (const [name, value] of Object.entries(attrs)) {
				if (value === null) el.removeAttribute(name);
				else el.setAttribute(name, value);
			}
		}
		node.saved.clear();
	}

	function svg(name, attrs) {
		const el = document.createElementNS(SVG_NS, name);
		for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
		return el;
	}

	const n = (value) => Number(value.toFixed(3));

	function random(seed) {
		let state = seed % 2147483647 || 1;
		return () => (state = (state * 48271) % 2147483647) / 2147483647;
	}

	// A spiral wound inward with a pen wider than its spacing reads as one
	// hand-filled disc with a rough edge.
	function scribble(cx, cy, r, seed) {
		const next = random(seed);
		const phase = next() * Math.PI * 2;
		const steps = 28;
		const points = [];
		for (let i = 0; i <= steps; i += 1) {
			const t = i / steps;
			const angle = phase + t * 2.3 * Math.PI * 2;
			const radius = r * (0.74 - 0.52 * t) * (0.9 + 0.2 * next());
			points.push(`${n(cx + radius * Math.cos(angle))} ${n(cy + radius * Math.sin(angle))}`);
		}
		return svg('path', { class: 'nd-pen', d: `M${points.join('L')}`, 'stroke-width': n(r * 0.52) });
	}

	function disc(cx, cy, r, style) {
		return style === 'dot'
			? svg('ellipse', { class: 'nd-ink', cx: n(cx), cy: n(cy), rx: n(r * 0.66), ry: n(r) })
			: svg('circle', { class: 'nd-ink', cx: n(cx), cy: n(cy), r: n(r) });
	}

	const pen = (d, r) => svg('path', { class: 'nd-pen', d, 'stroke-width': n(r * 0.42) });

	const EYES = {
		open: (cx, cy, r, style, seed) => (style === 'scribble' ? scribble(cx, cy, r, seed) : disc(cx, cy, r, style)),
		glance: (cx, cy, r, style, seed) => EYES.open(cx + r * 0.35, cy, r * 0.9, style, seed),
		happy: (cx, cy, r) => pen(`M${n(cx - r)} ${n(cy + r * 0.35)}Q${n(cx)} ${n(cy - r * 1.05)} ${n(cx + r)} ${n(cy + r * 0.35)}`, r),
		closed: (cx, cy, r) => pen(`M${n(cx - r)} ${n(cy)}Q${n(cx)} ${n(cy + r * 0.7)} ${n(cx + r)} ${n(cy)}`, r),
		crossed: (cx, cy, r) => {
			const k = r * 0.78;
			return pen(`M${n(cx - k)} ${n(cy - k)}L${n(cx + k)} ${n(cy + k)}M${n(cx + k)} ${n(cy - k)}L${n(cx - k)} ${n(cy + k)}`, r);
		},
		sleepy: (cx, cy, r) => svg('path', { class: 'nd-ink', d: `M${n(cx - r)} ${n(cy - r * 0.1)}A${n(r)} ${n(r)} 0 0 0 ${n(cx + r)} ${n(cy - r * 0.1)}Z` }),
	};

	function eyes(node, face, style, size) {
		const shown = style === 'scribble' && face.eyeR * size < MIN_SCRIBBLE_PX ? 'disc' : style;
		const group = svg('g', { class: 'nd-eyes' });
		if (BLINKING_MOODS.has(node.mood)) {
			group.setAttribute('data-blink', '');
			group.style.setProperty('--nd-blink-delay', `${-((node.seed % 61) / 10)}s`);
		}
		for (const [i, side] of [-1, 1].entries()) {
			group.append(EYES[node.mood](0.5 + side * face.eyeDx, face.eyeY, face.eyeR, shown, node.seed + i * 7919));
		}
		return group;
	}

	function drawMark(node, design, { x, y, size }) {
		const fill = `var(--${node.kind}-fill)`;
		const mark = svg('g', { 'data-node-mark': design.mark, 'aria-hidden': 'true', transform: `translate(${n(x)} ${n(y)}) scale(${n(size)})` });
		let face = FACE;
		if (design.mark === 'avatar') {
			face = SHAPES[node.kind];
			for (const [name, attrs] of face.draw) {
				const shape = svg(name, { class: 'nd-shape', ...attrs });
				shape.style.cssText = `fill: ${fill}; stroke: ${fill}`;
				mark.append(svg(name, { class: 'nd-edge', ...attrs }), shape);
			}
		} else if (design.mark === 'tile') {
			const tile = svg('rect', { x: 0, y: 0, width: 1, height: 1, rx: 0.2 });
			tile.style.cssText = `fill: ${fill}; stroke: var(--mark-edge)`;
			mark.append(tile);
		}
		mark.append(eyes(node, face, design.eyes, size));
		return mark;
	}

	function draw(node, design, plan) {
		const { box, kind } = node;
		const corner = design.corner === 'tile' ? 0.2 * Math.min(box.w, box.h) : design.corner;
		const onKind = design.body === 'kind';
		const round = (radius) => ({ rx: `${n(radius)}px`, ry: `${n(radius)}px` });

		setStyles(node, node.body, {
			fill: onKind ? `var(--${kind}-fill)` : 'var(--plate)',
			stroke: onKind ? `var(--${kind}-stroke)` : 'var(--plate-border)',
			'stroke-width': '1px',
			...round(corner),
		});
		if (node.mask) setStyles(node, node.mask, round(corner));
		if (node.ring) setStyles(node, node.ring, { ...round(Math.max(0, corner - node.ringInset)), ...(onKind && { stroke: 'var(--ink)' }) });
		if (node.sigil) setStyles(node, node.sigil, { display: 'none' });

		node.rows.forEach((row, i) => {
			const at = plan.rows[i];
			const size = n(row.size * plan.scales[i]);
			setAttrs(node, row.el, { x: n(at.x), y: n(at.y), 'text-anchor': at.anchor });
			if (size !== row.native) setAttrs(node, row.el, { 'font-size': size });
			if (at.lines.length > 1) setLines(node, row.el, at.lines, at.x, at.step);
			if (onKind) setStyles(node, row.el, { fill: i === 0 ? 'var(--ink)' : 'var(--ink-muted)' });
		});
		if (node.index) {
			setAttrs(node, node.index.el, { x: n(plan.index.x), y: n(plan.index.y), 'text-anchor': 'end' });
			if (onKind) setStyles(node, node.index.el, { fill: 'var(--ink-muted)' });
		}

		node.mark = drawMark(node, design, plan.mark);
		node.el.insertBefore(node.mark, node.el.querySelector(':scope > text'));
	}

	function apply(id) {
		const design = DESIGNS[id];
		const groups = Map.groupBy(models, ({ box, ringInset }) => `${box.w} ${box.h} ${ringInset}`);
		for (const nodes of groups.values()) {
			const plans = shared(nodes.map((node) => layout(node.box, node.rows, design, node)));
			nodes.forEach((node, i) => {
				restore(node);
				draw(node, design, plans[i]);
			});
		}
	}

	function render() {
		const id = html.dataset.nodeDesign;
		picker.value = id;
		// A reader can pick a design before the first drawing, which then uses it.
		if (models) apply(id);
	}

	function choose(id) {
		if (!isDesign(id)) return false;
		html.dataset.nodeDesign = id;
		try {
			localStorage.setItem(STORAGE_KEY, id);
		} catch {}
		const url = new URL(location.href);
		if (url.searchParams.has('nodes')) {
			url.searchParams.set('nodes', id);
			try {
				history.replaceState(history.state, '', url);
			} catch {}
		}
		render();
		return true;
	}

	function mountPicker() {
		const label = document.createElement('label');
		label.className = 'node-design-picker';
		label.title = 'Node design (S)';
		const select = document.createElement('select');
		for (const [id, design] of Object.entries(DESIGNS)) select.append(new Option(design.label, id));
		select.addEventListener('change', () => choose(select.value));
		const chevron = document.createElement('span');
		chevron.className = 'toolbar-icon toolbar-chevron';
		chevron.setAttribute('aria-hidden', 'true');
		label.append(Object.assign(document.createElement('span'), { textContent: 'Nodes' }), select, chevron);
		const group = document.querySelector('.toolbar .toolbar-group');
		group.insertBefore(label, group.querySelector('.preset-wrap'));
		return select;
	}

	// The layout measures text, so the first one waits for the font. When the
	// font does not load, the nodes are drawn in the next font of the stack.
	async function drawFirst() {
		await document.fonts.load(NODE_FONT).catch(() => {});
		models = [...document.querySelectorAll('.diagram-container svg g[data-node-id]')].map(readNode);
		render();
	}

	html.dataset.nodeDesign = initialDesign();
	// Keeps Archify's own boxes from showing before the first drawing.
	html.dataset.nodes = 'pending';
	document.addEventListener('DOMContentLoaded', () => {
		picker = mountPicker();
		const ids = Object.keys(DESIGNS);
		Archify.preset.cycle = () => choose(ids[(ids.indexOf(html.dataset.nodeDesign) + 1) % ids.length]);
		Archify.nodeDesigns = { drawn: drawFirst().finally(() => delete html.dataset.nodes) };
	});
})();
