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
  for (const button of [ui.fitTree, ui.fitBuild, ui.zoomIn, ui.zoomOut]) button.disabled = false;
  ui.fitBuild.disabled = true;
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

function passiveTile(entry, tag) {
  return el('article', { class: 'wf-tile wf-passive' },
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
  if (explanation.keystones.length) blocks.push(el('section', { class: 'wf-group', 'aria-labelledby': 'wfKeystones' },
    el('h3', { id: 'wfKeystones', text: explanation.keystones.length === 1 ? 'Keystone' : `Keystones (${explanation.keystones.length})` }),
    el('p', { class: 'wf-group-note', text: 'Keystones change how the game works for your character. Each line is GGG\'s own wording.' }),
    el('div', { class: 'wf-passive-grid' }, explanation.keystones.map(entry => passiveTile(entry, 'Keystone')))));
  if (explanation.ascendancy.length) blocks.push(el('section', { class: 'wf-group', 'aria-labelledby': 'wfAscNotables' },
    el('h3', { id: 'wfAscNotables', text: `${explanation.ascendancyGroup ?? 'Ascendancy'} notables (${explanation.ascendancy.length})` }),
    el('div', { class: 'wf-passive-grid' }, explanation.ascendancy.map(entry => passiveTile(entry, entry.ascendancy ?? 'Ascendancy')))));
  if (explanation.notables.length) blocks.push(el('section', { class: 'wf-group', 'aria-labelledby': 'wfNotables' },
    el('h3', { id: 'wfNotables', text: `Notables (${explanation.notables.length})` }),
    el('details', { class: 'wf-notables' },
      el('summary', { text: `Read all ${explanation.notables.length} notables` }),
      el('div', { class: 'wf-passive-grid' }, explanation.notables.map(entry => passiveTile(entry, entry.weaponSet ? `Weapon set ${entry.weaponSet}` : 'Notable'))))));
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
