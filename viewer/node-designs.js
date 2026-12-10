(() => {
	const SVG_NS = 'http://www.w3.org/2000/svg';
	const STORAGE_KEY = 'botcarta.node-design';
	const DEFAULT_DESIGN = 'avatar';
	const KINDS = ['frontend', 'backend', 'database', 'cloud', 'security', 'messagebus', 'external'];

	// body: 'plate' is a neutral card, 'kind' paints the node itself in its kind color.
	// mark: 'avatar' is a kind silhouette, 'tile' a rounded square, 'face' the eyes alone.
	// corner: px, or 'tile' for 20% of the shorter side.
	// inset, max, gap: the mark's margin from the body, its largest side, and its space to the text.
	// flush: beside the text the mark keeps the body's full height and never shrinks.
	const DESIGNS = {
		avatar: { label: 'Avatars', body: 'plate', mark: 'avatar', eyes: 'dot', corner: 12, inset: 5, max: 44, gap: 9 },
		icon: { label: 'Icons', body: 'plate', mark: 'tile', eyes: 'scribble', corner: 'tile', inset: 0, max: Infinity, gap: 9, flush: true },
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
	const PAD_Y = 4;
	const ROW_GAP = 2;
	const ABOVE_GAP = 3;
	const ABOVE_MAX = 44;
	const MIN_MARK = 16;
	const MIN_FONT = 6;
	const RING_CLEARANCE = 3;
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
			rows: texts.filter((text) => text !== index).map((text) => ({ el: text, size: Number(text.getAttribute('font-size')), ...measure(text) })),
			index: index ? { el: index, ...measure(index) } : null,
			saved: new Map(),
			mark: null,
		};
	}

	const rowHeight = (row, scale) => (row.ascent + row.descent) * scale;
	const blockHeight = (rows, scales) => rows.reduce((sum, row, i) => sum + rowHeight(row, scales[i]), 0) + ROW_GAP * Math.max(0, rows.length - 1);

	// Each row shrinks only as far as its own width needs; height shrinks them all alike.
	function fit(rows, width, height) {
		const unscaled = rows.reduce((sum, row) => sum + rowHeight(row, 1), 0) || 1;
		const tall = Math.min(1, (height - ROW_GAP * Math.max(0, rows.length - 1)) / unscaled);
		return rows.map((row) => Math.min(tall, width / Math.max(1, row.width)));
	}

	function stack(rows, scales, top, x, anchor) {
		return rows.map((row, i) => {
			const placed = { x, y: top + row.ascent * scales[i], top, bottom: top + rowHeight(row, scales[i]), anchor };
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

	function beside(box, rows, design, inset, size, corner) {
		const left = box.x + inset + size + design.gap;
		const scales = fit(rows, box.x + box.w - TEXT_PAD - left, box.h - 2 * PAD_Y);
		const place = () => stack(rows, scales, box.y + (box.h - blockHeight(rows, scales)) / 2, left, 'start');
		let placed = place();
		if (corner) {
			const room = corner.left - INDEX_GAP - left;
			placed.forEach((row, i) => {
				if (row.top < corner.bottom) scales[i] = Math.min(scales[i], room / Math.max(1, rows[i].width));
			});
			placed = place();
		}
		return { scales, rows: placed, mark: { x: box.x + inset, y: box.y + (box.h - size) / 2, size } };
	}

	function above(box, rows, design, corner) {
		const cx = box.x + box.w / 2;
		const room = box.h - 2 * PAD_Y - ABOVE_GAP;
		const scales = fit(rows, box.w - 2 * TEXT_PAD, room - MIN_MARK);
		let size = Math.min(design.max, ABOVE_MAX, box.w - 2 * TEXT_PAD, room - blockHeight(rows, scales));
		if (corner) size = Math.min(size, 2 * (corner.left - INDEX_GAP - cx));
		size = Math.max(size, MIN_MARK);
		const top = box.y + (box.h - size - ABOVE_GAP - blockHeight(rows, scales)) / 2;
		return { scales, rows: stack(rows, scales, top + size + ABOVE_GAP, cx, 'middle'), mark: { x: cx - size / 2, y: top, size } };
	}

	// Every beside size and the above mode are measured. A plan is legible when
	// no row drops under MIN_FONT. Its score is its worst row scale, where a mark
	// smaller than its full size counts as the square root of its share, so text
	// matters more than the mark.
	function layout(box, rows, design, { index, ringInset }) {
		const inset = ringInset ? Math.max(design.inset, ringInset + RING_CLEARANCE) : design.inset;
		const corner = indexBox(box, index, ringInset);
		const largest = Math.min(design.max, box.h - 2 * inset);
		const sizes = [largest];
		if (!design.flush) for (let size = Math.floor(largest) - 1; size >= MIN_MARK; size -= 1) sizes.push(size);
		const plans = [
			...sizes.map((size) => ({ key: `beside ${size}`, ...beside(box, rows, design, inset, size, corner) })),
			{ key: 'above', ...above(box, rows, design, corner) },
		];
		return plans.map((plan) => ({
			...plan,
			index: corner,
			legible: plan.scales.every((scale, i) => rows[i].size * scale >= MIN_FONT),
			score: Math.min(...plan.scales, Math.sqrt(Math.min(1, plan.mark.size / largest))),
		}));
	}

	// Nodes of one size share a plan, so a row of equal boxes reads as one set.
	// The plan whose worst node scores best wins, legible before illegible,
	// earlier (larger beside marks) on a tie.
	function shared(options) {
		let best = null;
		for (const { key } of options[0]) {
			const chosen = options.map((plans) => plans.find((plan) => plan.key === key));
			if (chosen.includes(undefined)) continue;
			const legible = chosen.every((plan) => plan.legible);
			const score = Math.min(...chosen.map((plan) => plan.score));
			if (!best || legible > best.legible || (legible === best.legible && score > best.score)) best = { legible, score, chosen };
		}
		return best.chosen;
	}

	function remember(node, el) {
		if (!node.saved.has(el)) node.saved.set(el, { attrs: {}, styles: {} });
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
		for (const [name, value] of Object.entries(styles)) {
			if (!(name in saved.styles)) saved.styles[name] = el.style.getPropertyValue(name);
			el.style.setProperty(name, value);
		}
	}

	function restore(node) {
		node.mark?.remove();
		node.mark = null;
		for (const [el, { attrs, styles }] of node.saved) {
			for (const [name, value] of Object.entries(attrs)) {
				if (value === null) el.removeAttribute(name);
				else el.setAttribute(name, value);
			}
			for (const [name, value] of Object.entries(styles)) {
				if (value) el.style.setProperty(name, value);
				else el.style.removeProperty(name);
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
			setAttrs(node, row.el, { x: n(at.x), y: n(at.y), 'text-anchor': at.anchor });
			if (plan.scales[i] < 1) setAttrs(node, row.el, { 'font-size': n(row.size * plan.scales[i]) });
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
		models ??= [...document.querySelectorAll('.diagram-container svg g[data-node-id]')].map(readNode);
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
		apply(id);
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

	html.dataset.nodeDesign = initialDesign();
	document.addEventListener('DOMContentLoaded', () => {
		picker = mountPicker();
		const ids = Object.keys(DESIGNS);
		Archify.preset.cycle = () => choose(ids[(ids.indexOf(html.dataset.nodeDesign) + 1) % ids.length]);
		render();
	});
})();
