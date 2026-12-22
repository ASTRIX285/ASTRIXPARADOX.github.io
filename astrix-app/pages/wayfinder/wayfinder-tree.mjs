/**
 * The Wayfinder's passive tree, drawn in the ASTRIX style on a canvas from the tree export's own
 * data: each node's x and y, its out links, and its keystone, notable, jewel socket and class start
 * flags. No game art of any kind: every mark here is a plain circle or line.
 *
 * createTreeView(canvas, { index, include, onSelect }) draws the nodes `include(hash, node)` keeps.
 * The main tree and the ascendancy inset are two views over the same data.
 */

const KIND = Object.freeze({ small: 0, notable: 1, keystone: 2, start: 3, socket: 4, ascStart: 5 });
// Radii in tree units, the same scale as the export's x and y.
const RADIUS = [17, 30, 48, 58, 26, 40];

const css = (element, name, fallback) => getComputedStyle(element).getPropertyValue(name).trim() || fallback;
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function createTreeView(canvas, { index, include, onSelect = () => {}, minScale = 0.004, maxScale = 0.6 }) {
  const ctx = canvas.getContext('2d');
  const hashes = [];
  const position = new Map();
  for (const [key, node] of Object.entries(index.tree.nodes)) {
    const hash = Number(key);
    if (!include(hash, node)) continue;
    position.set(hash, hashes.length);
    hashes.push(hash);
  }
  const count = hashes.length;
  const xs = new Float32Array(count);
  const ys = new Float32Array(count);
  const kinds = new Uint8Array(count);
  hashes.forEach((hash, i) => {
    const node = index.node(hash);
    xs[i] = node.x;
    ys[i] = node.y;
    kinds[i] = node.classStartIndex ? KIND.start
      : node.isAscendancyStart ? KIND.ascStart
      : node.isKeystone ? KIND.keystone
      : node.isJewelSocket ? KIND.socket
      : node.isNotable ? KIND.notable
      : KIND.small;
  });
  const edgeA = [];
  const edgeB = [];
  const seen = new Set();
  hashes.forEach((hash, i) => {
    for (const to of index.node(hash).out ?? []) {
      const j = position.get(to);
      if (j == null || j === i) continue;
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edgeA.push(i);
      edgeB.push(j);
    }
  });

  const bounds = list => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const i of list) {
      minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
      minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]);
    }
    return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
  };
  const all = bounds(hashes.keys());

  let width = 0, height = 0, ratio = 1;
  let scale = 0.02, centreX = 0, centreY = 0;
  let lit = new Uint8Array(count);       // 0 off, 1 lit
  let reach = new Float32Array(count);   // 0..1, when a lit node lights during the draw-in
  let problem = new Uint8Array(count);
  let weaponSet = new Uint8Array(count);
  let found = new Uint8Array(count);     // passives matching the search box
  let ownStart = -1;
  let selected = -1;
  let progress = 1;
  let frame = 0;
  let litCount = 0;
  let colours = null;

  const readColours = () => ({
      edge: css(canvas, '--wf-tree-edge', '#34343a'),
      node: css(canvas, '--wf-tree-node', '#3a3a40'),
      notable: css(canvas, '--wf-tree-notable', '#6a6a70'),
      fill: css(canvas, '--wf-tree-fill', '#1d1d20'),
      lit: css(canvas, '--wf-ice', '#8ec4ec'),
      litInk: css(canvas, '--wf-ice-ink', '#d2e8fa'),
      // Weapon set 1 and 2 each draw in their own colour, so the three paths read apart at a glance.
      set: [null, css(canvas, '--wf-set1', '#e3c98a'), css(canvas, '--wf-set2', '#62d6ad')],
      find: css(canvas, '--wf-find', '#ffffff'),
      start: css(canvas, '--wf-ember', '#ba1f12'),
      problem: css(canvas, '--wf-ember-hi', '#e6391f'),
      select: css(canvas, '--wf-select', '#ffffff')
  });

  const toScreenX = x => (x - centreX) * scale + width / 2;
  const toScreenY = y => (y - centreY) * scale + height / 2;

  function resize() {
    const box = canvas.getBoundingClientRect();
    ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
    width = Math.max(1, box.width);
    height = Math.max(1, box.height);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    draw();
  }

  function fitTo(box, padding = 0.08) {
    if (!box || !width) return;
    const spanX = Math.max(box.maxX - box.minX, 1200);
    const spanY = Math.max(box.maxY - box.minY, 1200);
    scale = clamp(Math.min(width / (spanX * (1 + padding * 2)), height / (spanY * (1 + padding * 2))));
    centreX = (box.minX + box.maxX) / 2;
    centreY = (box.minY + box.maxY) / 2;
    draw();
  }
  const clamp = value => Math.min(maxScale, Math.max(minScale, value));

  function strokeEdges(test, lineWidth, style, alpha = 1) {
    ctx.beginPath();
    let any = false;
    for (let e = 0; e < edgeA.length; e += 1) {
      const a = edgeA[e], b = edgeB[e];
      if (!test(a, b)) continue;
      ctx.moveTo(toScreenX(xs[a]), toScreenY(ys[a]));
      ctx.lineTo(toScreenX(xs[b]), toScreenY(ys[b]));
      any = true;
    }
    if (!any) return;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = style;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const shown = i => lit[i] && reach[i] <= progress;

  function draw() {
    if (!width) return;
    colours ??= readColours();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';
    const px = units => units * scale;
    const margin = 80;
    const onScreen = i => {
      const x = toScreenX(xs[i]), y = toScreenY(ys[i]);
      return x > -margin && y > -margin && x < width + margin && y < height + margin;
    };

    strokeEdges((a, b) => !(shown(a) && shown(b)), Math.max(0.6, px(9)), colours.edge);
    // A lit link takes the weapon set of whichever end belongs to a set; links inside the main tree stay ice.
    const linkSet = (a, b) => weaponSet[a] || weaponSet[b];
    for (const set of [0, 1, 2]) {
      const tone = set ? colours.set[set] : colours.lit;
      const test = (a, b) => shown(a) && shown(b) && linkSet(a, b) === set;
      strokeEdges(test, Math.max(4, px(34)), tone, 0.22);
      strokeEdges(test, Math.max(1.6, px(12)), tone);
    }

    for (let i = 0; i < count; i += 1) {
      if (!onScreen(i)) continue;
      const kind = kinds[i];
      const on = shown(i);
      const r = Math.max(kind === KIND.small ? 1.1 : kind === KIND.keystone ? 3 : kind === KIND.notable ? 2.2 : 2, px(RADIUS[kind]) + (on ? 1 : 0));
      const x = toScreenX(xs[i]), y = toScreenY(ys[i]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (on) {
        const tone = weaponSet[i] ? colours.set[weaponSet[i]] : colours.lit;
        ctx.fillStyle = weaponSet[i] ? tone : colours.litInk;
        ctx.fill();
        if (kind !== KIND.small) { ctx.lineWidth = Math.max(1, px(8)); ctx.strokeStyle = tone; ctx.stroke(); }
      } else if (kind === KIND.small) {
        ctx.fillStyle = colours.node;
        ctx.fill();
      } else {
        ctx.fillStyle = colours.fill;
        ctx.fill();
        ctx.lineWidth = Math.max(0.8, px(kind === KIND.keystone ? 10 : 7));
        ctx.strokeStyle = kind === KIND.start || kind === KIND.ascStart ? colours.edge : colours.notable;
        ctx.stroke();
      }
      if (found[i]) {
        // Search matches: a dashed white ring, so they show on lit and unlit passives alike.
        ctx.beginPath();
        ctx.arc(x, y, r + Math.max(4, px(26)), 0, Math.PI * 2);
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = colours.find;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (i === ownStart) {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(6, px(96)), 0, Math.PI * 2);
        ctx.lineWidth = Math.max(1.5, px(12));
        ctx.strokeStyle = colours.start;
        ctx.stroke();
      }
      if (problem[i]) {
        ctx.beginPath();
        ctx.arc(x, y, r + Math.max(3, px(22)), 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = colours.problem;
        ctx.stroke();
      }
      if (i === selected) {
        ctx.beginPath();
        ctx.arc(x, y, r + Math.max(5, px(30)), 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = colours.select;
        ctx.stroke();
      }
    }
  }

  function animateIn() {
    cancelAnimationFrame(frame);
    if (reducedMotion() || !litCount) { progress = 1; draw(); return; }
    const started = performance.now();
    const duration = 1100;
    const step = now => {
      const t = Math.min(1, (now - started) / duration);
      progress = 1 - (1 - t) ** 3;
      draw();
      if (t < 1) frame = requestAnimationFrame(step);
    };
    progress = 0;
    frame = requestAnimationFrame(step);
  }

  /** Light a build: hashes taken, hashes with a problem, weapon sets, and the class start hash. */
  function setBuild({ taken = [], problems = [], start = null, animate = true } = {}) {
    lit = new Uint8Array(count);
    reach = new Float32Array(count);
    problem = new Uint8Array(count);
    weaponSet = new Uint8Array(count);
    litCount = 0;
    for (const { hash, weaponSet: set } of taken) {
      const i = position.get(hash);
      if (i == null) continue;
      lit[i] = 1;
      weaponSet[i] = set ?? 0;
      litCount += 1;
    }
    for (const hash of problems) { const i = position.get(hash); if (i != null) problem[i] = 1; }
    ownStart = start == null ? -1 : position.get(start) ?? -1;
    if (ownStart >= 0) { lit[ownStart] = 1; }

    // The draw-in follows the build outwards from its start, by steps along taken links.
    const seeds = ownStart >= 0 ? [ownStart] : [...lit.keys()].filter(i => lit[i] && kinds[i] === KIND.ascStart);
    const steps = new Map(seeds.map(i => [i, 0]));
    const queue = [...seeds];
    const neighbours = new Map();
    for (let e = 0; e < edgeA.length; e += 1) {
      const a = edgeA[e], b = edgeB[e];
      if (!lit[a] || !lit[b]) continue;
      if (!neighbours.has(a)) neighbours.set(a, []);
      if (!neighbours.has(b)) neighbours.set(b, []);
      neighbours.get(a).push(b);
      neighbours.get(b).push(a);
    }
    while (queue.length) {
      const i = queue.shift();
      for (const j of neighbours.get(i) ?? []) if (!steps.has(j)) { steps.set(j, steps.get(i) + 1); queue.push(j); }
    }
    const furthest = Math.max(1, ...steps.values());
    for (let i = 0; i < count; i += 1) if (lit[i]) reach[i] = steps.has(i) ? steps.get(i) / furthest : 1;
    selected = -1;
    if (animate) animateIn(); else { progress = 1; draw(); }
    return litCount;
  }

  /** Mark search matches (hashes); returns how many of them this view draws. */
  function setFound(list = []) {
    found = new Uint8Array(count);
    let shownCount = 0;
    for (const hash of list) { const i = position.get(hash); if (i != null && !found[i]) { found[i] = 1; shownCount += 1; } }
    draw();
    return shownCount;
  }

  function litBounds() {
    const list = [];
    for (let i = 0; i < count; i += 1) if (lit[i]) list.push(i);
    return list.length ? bounds(list) : null;
  }

  function select(hash, { centre = false } = {}) {
    const i = hash == null ? -1 : position.get(hash) ?? -1;
    selected = i;
    if (centre && i >= 0) { centreX = xs[i]; centreY = ys[i]; scale = clamp(Math.max(scale, 0.12)); }
    draw();
    onSelect(i >= 0 ? hashes[i] : null);
  }

  function hit(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    const x = clientX - box.left, y = clientY - box.top;
    let best = -1, bestDistance = Infinity;
    for (let i = 0; i < count; i += 1) {
      const dx = toScreenX(xs[i]) - x, dy = toScreenY(ys[i]) - y;
      const distance = dx * dx + dy * dy;
      const reachPx = Math.max(12, RADIUS[kinds[i]] * scale + 6);
      if (distance < reachPx * reachPx && distance < bestDistance) { best = i; bestDistance = distance; }
    }
    return best;
  }

  function zoomAt(factor, clientX = null, clientY = null) {
    const box = canvas.getBoundingClientRect();
    const sx = clientX == null ? width / 2 : clientX - box.left;
    const sy = clientY == null ? height / 2 : clientY - box.top;
    const worldX = (sx - width / 2) / scale + centreX;
    const worldY = (sy - height / 2) / scale + centreY;
    scale = clamp(scale * factor);
    centreX = worldX - (sx - width / 2) / scale;
    centreY = worldY - (sy - height / 2) / scale;
    draw();
  }

  // Pointer: drag to pan (mouse, pen, or a sideways finger), tap to read a passive, two fingers to pinch.
  const pointers = new Map();
  let dragged = false;
  let pinch = null;
  const onDown = event => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragged = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale };
    }
    canvas.setPointerCapture?.(event.pointerId);
  };
  const onMove = event => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX - last.x, dy = event.clientY - last.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const target = clamp(pinch.scale * distance / pinch.distance);
      zoomAt(target / scale, (a.x + b.x) / 2, (a.y + b.y) / 2);
      dragged = true;
      return;
    }
    if (Math.abs(dx) + Math.abs(dy) > 0) {
      if (!dragged && Math.hypot(dx, dy) < 2) return;
      dragged = true;
      centreX -= dx / scale;
      centreY -= dy / scale;
      draw();
    }
  };
  const onUp = event => {
    const wasDrag = dragged;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!wasDrag && event.type === 'pointerup') {
      const i = hit(event.clientX, event.clientY);
      select(i >= 0 ? hashes[i] : null);
    }
  };
  const onWheel = event => {
    // Plain scrolling moves the page. Ctrl or a trackpad pinch zooms the tree.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomAt(Math.exp(-event.deltaY * 0.0025), event.clientX, event.clientY);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  observer?.observe(canvas);
  resize();

  return Object.freeze({
    count,
    hashes: () => hashes.slice(),
    setBuild,
    setFound,
    has: hash => position.has(hash),
    select,
    fitTree: () => fitTo(all),
    fitBuild: () => fitTo(litBounds() ?? all, 0.12),
    zoomIn: () => zoomAt(1.5),
    zoomOut: () => zoomAt(1 / 1.5),
    refreshColours: () => { colours = null; draw(); },
    state: () => ({ scale, centreX, centreY, width, height, lit: litCount, selected: selected >= 0 ? hashes[selected] : null }),
    redraw: draw,
    destroy: () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    }
  });
}
