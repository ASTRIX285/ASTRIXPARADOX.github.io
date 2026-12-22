/**
 * The Wayfinder page (/hub/wayfinder/): bring a build in, check it, explain it.
 *
 * Ways in: an official passive tree link (version 7) or a .build file read on this device. The
 * tree data (about 345 KB compressed) loads after the page has painted, so the import box is usable
 * at once. Everything shown comes from the pinned tree export and the player's own build.
 * No sign in, no upload, no network call beyond the two data files on this site.
 */
import { createTreeIndex } from '/astrix-app/games/poe2/engine/tree-index.mjs';
import { decodeTreeLink } from '/astrix-app/games/poe2/engine/tree-link.mjs';
import { readBuildFile, MAX_BUILD_FILE } from '/astrix-app/games/poe2/engine/build-file.mjs';
import { buildFromTreeLink, buildFromBuildFile } from '/astrix-app/games/poe2/engine/build-shape.mjs';
import { runChecks } from '/astrix-app/games/poe2/engine/checks.mjs';
import { createTreeView } from '/astrix-app/pages/wayfinder/wayfinder-tree.mjs';
import { explainBuild, plainStat, verdict } from '/astrix-app/pages/wayfinder/wayfinder-explain.mjs';

export const TREE_TAG = '1.0.0';
const DATA = '/astrix-app/games/poe2/data/';
const TREE_URL = `${DATA}tree-${TREE_TAG}.json?v=${TREE_TAG}-1`;
const BUDGET_URL = `${DATA}point-budget.json?v=${TREE_TAG}-1`;

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const ui = {
  form: $('#wfImport'),
  link: $('#wfLink'),
  file: $('#wfFile'),
  check: $('#wfCheck'),
  error: $('#wfError'),
  status: $('#wfTreeStatus'),
  canvas: $('#wfTree'),
  treeCaption: $('#wfTreeCaption'),
  litCount: $('#wfLitCount'),
  fitTree: $('#wfFitTree'),
  fitBuild: $('#wfFitBuild'),
  zoomIn: $('#wfZoomIn'),
  zoomOut: $('#wfZoomOut'),
  full: $('#wfFull'),
  treeBox: $('#wfTreeBox'),
  counters: $('#wfCounters'),
  legend: $('#wfLegend'),
  legendFix: $('#wfLegendFix'),
  legendFind: $('#wfLegendFind'),
  find: $('#wfFind'),
  search: $('#wfSearch'),
  findCount: $('#wfFindCount'),
  asc: $('#wfAsc'),
  ascCanvas: $('#wfAscTree'),
  ascName: $('#wfAscName'),
  node: $('#wfNode'),
  results: $('#wfResults'),
  verdict: $('#wfVerdict'),
  checks: $('#wfChecks'),
  explain: $('#wfExplain')
};

const setState = state => { root.dataset.wfState = state; };

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) if (child != null && child !== false) node.append(child);
  return node;
}

/* ---------- Data: loaded after first paint, once ---------- */
let dataPromise = null;
let data = null;
function loadData() {
  if (dataPromise) return dataPromise;
  setState('loading');
  ui.status.textContent = `Loading GGG's passive tree data, tree ${TREE_TAG}.`;
  const get = url => fetch(url, { credentials: 'omit' }).then(response => {
    if (!response.ok) throw new Error(`The tree data did not load (${response.status}).`);
    return response.json();
  });
  dataPromise = Promise.all([get(TREE_URL), get(BUDGET_URL)]).then(([tree, budget]) => {
    const index = createTreeIndex(tree);
    data = { tree, budget, index };
    startTree();
    ui.status.textContent = '';
    ui.status.hidden = true;
    ui.check.disabled = false;
    setState('ready');
    root.dispatchEvent(new CustomEvent('wayfinder:ready'));
    return data;
  }).catch(error => {
    dataPromise = null;
    ui.status.hidden = false;
    ui.status.textContent = 'The passive tree data did not load, so builds cannot be checked right now. Check your connection and try again.';
    ui.status.append(' ', el('button', { class: 'wf-retry', type: 'button', text: 'Try again', onclick: () => loadData() }));
    setState('data-error');
    throw error;
  });
  return dataPromise;
}

/* ---------- The tree ---------- */
let view = null;
let ascView = null;
let current = null;

function describeNode(hash) {
  if (!data || hash == null) {
    ui.node.replaceChildren(el('p', { class: 'wf-node-hint', text: 'Tap or click a passive to read it.' }));
    return;
  }
  const { index } = data;
  const node = index.node(hash);
  const passive = current?.build.passives.find(entry => entry.hash === hash);
  const choice = passive?.override ? index.override(passive.override.hash) : null;
  const shownNode = choice ?? node;
  const kind = node.classStartIndex ? `${index.startClasses(hash).join(' and ')} start`
    : node.isAscendancyStart ? `${index.ascendancyName(node.ascendancyId) ?? 'Ascendancy'} start`
    : node.isKeystone ? 'Keystone'
    : node.isJewelSocket ? 'Jewel socket'
    : node.isNotable ? (node.ascendancyId ? 'Ascendancy notable' : 'Notable')
    : node.ascendancyId ? 'Ascendancy passive' : 'Passive';
  const taken = passive ? (passive.weaponSet ? `Taken on weapon set ${passive.weaponSet}` : 'Taken') : 'Not taken';
  ui.node.replaceChildren(
    el('p', { class: 'wf-node-kind' }, el('span', { text: kind }), el('span', { class: passive ? 'wf-node-taken' : 'wf-node-free', text: taken })),
    el('h3', { class: 'wf-node-name', text: shownNode.name || node.id || String(hash) }),
    (shownNode.stats ?? []).length
      ? el('ul', { class: 'wf-node-stats' }, shownNode.stats.flatMap(line => plainStat(line).split('\n')).map(line => el('li', { text: line })))
      : el('p', { class: 'wf-node-hint', text: 'No stat lines in GGG\'s data for this passive.' })
  );
}

function startTree() {
  const { index } = data;
  view = createTreeView(ui.canvas, {
    index,
    include: (hash, node) => !node.ascendancyId && (!node.isMastery || node.out?.length) && !node.isMultipleChoiceOption,
    onSelect: describeNode
  });
  view.fitTree();
  ui.canvas.closest('.wf-tree').classList.add('is-ready');
  ui.treeCaption.textContent = `Drawn from GGG's passive tree data, tree ${TREE_TAG}. ${view.count.toLocaleString('en-GB')} passives.`;
  for (const control of [ui.fitTree, ui.fitBuild, ui.zoomIn, ui.zoomOut, ui.full, ui.search]) control.disabled = false;
  ui.fitBuild.disabled = true;
  if (ui.search.value) runSearch();
  describeNode(null);
}

function idsToHashes(ids) {
  const { index } = data;
  return ids.map(id => index.hashOf(id) ?? (Number.isInteger(Number(id)) ? Number(id) : null)).filter(hash => hash != null);
}

function lightTree(build, result) {
  const { index } = data;
  const classIndex = build.classIndex ?? (build.ascendancyId ? index.classOfAscendancy(build.ascendancyId) : null);
  const start = classIndex == null ? null : index.classStart(classIndex);
  const taken = build.passives.filter(passive => passive.hash != null && index.node(passive.hash)).map(passive => ({ hash: passive.hash, weaponSet: passive.weaponSet }));
  const problems = idsToHashes(result.checks.flatMap(check => check.ids ?? []));
  const lit = view.setBuild({ taken, problems, start });
  ui.litCount.textContent = `${lit.toLocaleString('en-GB')} lit`;
  showCounters(result);
  ui.legend.hidden = !lit;
  ui.legendFix.hidden = !problems.length;
  // Open on wide screens; on a phone the legend starts folded so it never covers the tree.
  if (lit && !ui.legend.dataset.touched) openLegend(matchMedia('(min-width: 768px)').matches);
  ui.fitBuild.disabled = !lit;
  if (lit) view.fitBuild(); else view.fitTree();

  ascView?.destroy();
  ascView = null;
  const ascendancyId = build.ascendancyId && index.classOfAscendancy(build.ascendancyId) != null ? build.ascendancyId : null;
  ui.asc.hidden = !ascendancyId;
  if (ascendancyId) {
    ui.ascName.textContent = index.ascendancyName(ascendancyId) ?? ascendancyId;
    ascView = createTreeView(ui.ascCanvas, {
      index,
      include: (hash, node) => node.ascendancyId === ascendancyId && !node.isMultipleChoiceOption,
      onSelect: hash => { if (hash != null) view.select(null); describeNode(hash); },
      maxScale: 1.2
    });
    ascView.setBuild({ taken, problems });
    ascView.fitTree();
  }
  if (ui.search.value) runSearch();
}

// The page opens and folds the legend itself until the player touches it; after that it is theirs.
let legendAuto = false;
function openLegend(open) {
  if (ui.legend.open === open) return;
  legendAuto = true;
  ui.legend.open = open;
}

/* ---------- Point counters over the tree ---------- */
function showCounters(result) {
  const points = result.checks.find(check => check.id === 'budget')?.points;
  ui.counters.hidden = !points;
  if (!points) { ui.counters.replaceChildren(); return; }
  const chip = (label, key, { used, available }) => el('li', { class: `wf-counter is-${key}${used > available ? ' is-over' : ''}`, 'data-counter': key },
    el('i', { class: `wf-key is-${key}`, 'aria-hidden': 'true' }),
    el('span', { class: 'wf-counter-label', text: label }),
    el('strong', { text: String(used) }),
    el('span', { class: 'wf-counter-of', text: `/ ${available}` }),
    used > available ? el('span', { class: 'wf-sr', text: ` (${used - available} over)` }) : null);
  ui.counters.replaceChildren(
    chip('Main', 'main', points.passive),
    ...points.weaponSets.map((set, i) => chip(`Set ${i + 1}`, `set${i + 1}`, set)),
    chip('Ascendancy', 'asc', points.ascendancy));
}

/* ---------- Search: name or stat, across the main tree and the ascendancy inset ---------- */
let matches = [];
let matchAt = -1;
function searchText(hash) {
  const node = data.index.node(hash);
  return `${node.name ?? ''}\n${(node.stats ?? []).map(plainStat).join('\n')}`.toLowerCase();
}
function runSearch() {
  if (!data || !view) return;
  const query = ui.search.value.trim().toLowerCase();
  matchAt = -1;
  if (query.length < 2) {
    matches = [];
    view.setFound([]);
    ascView?.setFound([]);
    ui.findCount.textContent = query ? 'Type 2 letters or more' : '';
    ui.legendFind.hidden = true;
    return;
  }
  matches = view.hashes().concat(ascView ? ascView.hashes() : [])
    .filter(hash => !data.index.node(hash).classStartIndex && searchText(hash).includes(query));
  view.setFound(matches);
  ascView?.setFound(matches);
  ui.findCount.textContent = matches.length ? `${matches.length} found` : 'None found';
  ui.legendFind.hidden = !matches.length;
  if (matches.length && !ui.legend.hidden && matchMedia('(min-width: 768px)').matches) openLegend(true);
}
function nextMatch() {
  if (!matches.length) return;
  matchAt = (matchAt + 1) % matches.length;
  const hash = matches[matchAt];
  if (ascView?.has(hash)) { view.select(null); ascView.select(hash); }
  else view.select(hash, { centre: true });
  ui.findCount.textContent = `${matchAt + 1} of ${matches.length}`;
}

/* ---------- Full screen: the tree fills the window, Escape or the button brings it back ---------- */
function setFull(on) {
  ui.treeBox.classList.toggle('is-full', on);
  document.body.classList.toggle('wf-full', on);
  ui.full.setAttribute('aria-pressed', String(on));
  ui.full.textContent = on ? 'Close full screen' : 'Full screen';
  requestAnimationFrame(() => { view?.redraw(); if (on && current) view?.fitBuild(); });
}

/* ---------- Results ---------- */
const STATUS_WORD = { pass: 'Pass', fail: 'Fail', pending: 'Pending' };

function figureFor(check, build, explanation) {
  if (check.id === 'ids') {
    const known = build.passives.filter(passive => passive.hash != null && data.index.node(passive.hash)).length;
    return el('p', { class: 'wf-figure' }, String(known), el('small', { text: ' found' }));
  }
  if (check.id === 'class') return el('p', { class: 'wf-figure wf-figure-word', text: check.status === 'pending' ? 'Unknown' : (explanation.className ?? 'Unknown') });
  if (check.id === 'budget' && check.points) {
    const { passive, weaponSets, ascendancy } = check.points;
    const bar = (used, available) => el('span', { class: `wf-bar${used > available ? ' is-over' : ''}`, role: 'presentation' },
      el('i', { style: `width:${Math.min(100, available ? (used / available) * 100 : 0).toFixed(1)}%` }));
    return el('div', { class: 'wf-points' },
      el('p', { class: 'wf-figure' }, String(passive.used), el('small', { text: ` / ${passive.available}` })),
      bar(passive.used, passive.available),
      el('dl', { class: 'wf-point-rows' },
        weaponSets.flatMap((set, i) => [el('dt', { text: `Weapon set ${i + 1}` }), el('dd', { text: `${set.used} / ${set.available}` })]),
        el('dt', { text: 'Ascendancy' }), el('dd', { text: `${ascendancy.used} / ${ascendancy.available}` })));
  }
  if (check.id === 'connected') {
    const word = check.status === 'pass' ? 'Linked' : check.status === 'fail' ? `${check.ids.length} loose` : 'Waiting';
    return el('p', { class: 'wf-figure wf-figure-word', text: word });
  }
  return null;
}

function passiveButton(entry) {
  return el('button', { class: 'wf-passive-link', type: 'button', 'data-hash': String(entry.hash), text: entry.name,
    onclick: () => {
      const inAsc = data.index.node(entry.hash)?.ascendancyId;
      if (inAsc && ascView) { view.select(null); ascView.select(entry.hash); }
      else view.select(entry.hash, { centre: true });
      ui.canvas.closest('.wf-tree').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } });
}

function passiveTile(entry, tag, extra = '') {
  return el('article', { class: `wf-tile wf-passive ${extra}`.trim(), 'data-hash': String(entry.hash) },
    el('p', { class: 'wf-passive-tag', text: tag }),
    el('h4', {}, passiveButton(entry)),
    el('ul', { class: 'wf-passive-stats' }, entry.stats.flatMap(line => line.split('\n')).map(line => el('li', { text: line }))));
}

function renderResults(build, result) {
  const explanation = explainBuild(build, data.index);
  const summary = verdict(result);
  ui.verdict.className = `wf-verdict wf-tile is-${summary.tone}`;
  ui.verdict.replaceChildren(
    el('p', { class: 'wf-eyebrow', text: build.name ? `${build.name}` : (build.source === 'tree-link' ? 'Your tree link' : 'Your build file') }),
    el('h2', { id: 'wfVerdictTitle', text: summary.title }),
    el('p', { text: summary.text }));

  ui.checks.replaceChildren(...result.checks.map(check => el('article', { class: `wf-tile wf-check is-${check.status}`, 'data-check': check.id },
    el('p', { class: 'wf-status' }, el('span', { class: 'wf-status-mark', 'aria-hidden': 'true' }), STATUS_WORD[check.status]),
    el('h3', { text: check.title }),
    figureFor(check, build, explanation),
    // The budget card already lists its point rows, so it only adds words when something is wrong or pending.
    check.id === 'budget' && check.status === 'pass' ? null : el('p', { class: 'wf-check-text', text: check.status === 'pass' || check.id !== 'budget' ? check.message : check.message.replace(/^(?:[^.]*\d+ of \d+\.\s*)+/, '') }))));

  const { attributes } = explanation;
  const blocks = [
    el('div', { class: 'wf-explain-head' },
      el('p', { class: 'wf-eyebrow', text: 'What this build takes' }),
      el('h2', { id: 'wfExplainTitle', text: explanation.heading }),
      el('p', { class: 'wf-explain-summary', text: explanation.summary.join(' ') })),
    el('dl', { class: 'wf-attributes', 'aria-label': 'Attributes from the tree' },
      ['Strength', 'Dexterity', 'Intelligence'].map(name => el('div', { class: 'wf-attribute' }, el('dt', { text: name }), el('dd', { text: `+${attributes[name]}` }))))
  ];
  // Each group folds open and shut. Keystones and the ascendancy start open; the long notable list starts folded.
  const group = (id, title, open, note, grid) => el('details', { class: 'wf-group wf-fold', 'data-group': id, open },
    el('summary', {}, el('h3', { id, text: title }), el('span', { class: 'wf-fold-hint', 'aria-hidden': 'true' })),
    note ? el('p', { class: 'wf-group-note', text: note }) : null,
    grid);
  const groups = [];
  if (explanation.keystones.length) groups.push(group('wfKeystones',
    explanation.keystones.length === 1 ? 'Keystone' : `Keystones (${explanation.keystones.length})`, true,
    'Keystones change how the game works for your character. Each line is GGG\'s own wording.',
    el('div', { class: 'wf-passive-grid wf-keystone-grid' }, explanation.keystones.map(entry => passiveTile(entry, 'Keystone', 'wf-keystone')))));
  if (explanation.ascendancy.length) groups.push(group('wfAscNotables',
    `${explanation.ascendancyGroup ?? 'Ascendancy'} notables (${explanation.ascendancy.length})`, true, null,
    el('div', { class: 'wf-passive-grid' }, explanation.ascendancy.map(entry => passiveTile(entry, entry.ascendancy ?? 'Ascendancy')))));
  if (explanation.notables.length) groups.push(group('wfNotables',
    `Notables (${explanation.notables.length})`, false, null,
    el('div', { class: 'wf-passive-grid' }, explanation.notables.map(entry => passiveTile(entry, entry.weaponSet ? `Weapon set ${entry.weaponSet}` : 'Notable')))));
  if (groups.length > 1) {
    const toggle = el('button', { class: 'wf-tool wf-fold-all', type: 'button', text: 'Open all',
      onclick: () => {
        const open = !groups.every(details => details.open);
        for (const details of groups) details.open = open;
        sync();
      } });
    function sync() { toggle.textContent = groups.every(details => details.open) ? 'Fold all' : 'Open all'; }
    for (const details of groups) details.addEventListener('toggle', sync);
    sync();
    blocks.push(el('div', { class: 'wf-fold-bar' }, toggle));
  }
  blocks.push(...groups);
  if (!explanation.keystones.length && !explanation.ascendancy.length && !explanation.notables.length) {
    blocks.push(el('p', { class: 'wf-group-note', text: 'No keystones or notables taken yet.' }));
  }
  if (explanation.notes.length) blocks.push(el('ul', { class: 'wf-notes' }, explanation.notes.map(note => el('li', { text: note }))));
  ui.explain.replaceChildren(...blocks);
  ui.results.hidden = false;
}

/* ---------- Ways in ---------- */
function showError(message) {
  ui.error.textContent = message;
  ui.error.hidden = !message;
}

async function check(build) {
  current = { build, result: runChecks(build, data.index, data.budget) };
  lightTree(build, current.result);
  renderResults(build, current.result);
  describeNode(null);
  setState('checked');
  root.dispatchEvent(new CustomEvent('wayfinder:checked', { detail: { ok: current.result.ok } }));
}

async function checkLink(text, { remember = true } = {}) {
  showError('');
  let decoded;
  try { decoded = decodeTreeLink(text); }
  catch (error) { showError(error.message); setState('error'); return; }
  await loadData();
  await check(buildFromTreeLink(decoded, data.index));
  if (remember) {
    const code = text.trim().split('/').filter(Boolean).at(-1);
    const url = new URL(location.href);
    url.searchParams.set('tree', code);
    history.replaceState(null, '', url);
  }
}

async function checkFile(file) {
  showError('');
  if (!file) return;
  if (file.size > MAX_BUILD_FILE) { showError('This file is too big to be a Build Planner file.'); setState('error'); return; }
  let build;
  try {
    const text = await file.text();
    const read = readBuildFile(text);
    await loadData();
    build = buildFromBuildFile(read, data.index);
  } catch (error) { showError(error.message); setState('error'); return; }
  // A file stays on this device: its build is never put in the address bar.
  const url = new URL(location.href);
  url.searchParams.delete('tree');
  history.replaceState(null, '', url);
  await check(build);
}

ui.form.addEventListener('submit', event => {
  event.preventDefault();
  checkLink(ui.link.value);
});
ui.file.addEventListener('change', () => {
  checkFile(ui.file.files?.[0]);
  ui.file.value = '';
});
ui.fitTree.addEventListener('click', () => view?.fitTree());
ui.fitBuild.addEventListener('click', () => view?.fitBuild());
ui.zoomIn.addEventListener('click', () => view?.zoomIn());
ui.zoomOut.addEventListener('click', () => view?.zoomOut());
ui.full.addEventListener('click', () => setFull(!ui.treeBox.classList.contains('is-full')));
addEventListener('keydown', event => { if (event.key === 'Escape' && ui.treeBox.classList.contains('is-full')) setFull(false); });
let searchTimer = 0;
ui.search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 120); });
ui.find.addEventListener('submit', event => { event.preventDefault(); clearTimeout(searchTimer); if (matchAt < 0 && !matches.length) runSearch(); nextMatch(); });
ui.legend.addEventListener('toggle', () => { if (legendAuto) { legendAuto = false; return; } ui.legend.dataset.touched = '1'; });

/* ---------- Start ---------- */
const shared = new URLSearchParams(location.search).get('tree');
if (shared) {
  ui.link.value = shared;
  loadData().then(() => checkLink(shared, { remember: false })).catch(() => {});
} else {
  // The import box works at once; the tree data follows when the page has finished painting.
  const later = () => (globalThis.requestIdleCallback ?? (fn => setTimeout(fn, 1)))(() => loadData().catch(() => {}), { timeout: 1500 });
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
}
ui.check.disabled = false;
setState(root.dataset.wfState ?? 'idle');
