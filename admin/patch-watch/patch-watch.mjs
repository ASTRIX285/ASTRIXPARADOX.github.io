// Patch Watch page: reads latest.json, then each patch report when it is opened.
const DATA = '/astrix-app/data/patch-watch/';
const BUILDS = '/astrix-app/data/armor-3-builds.json';
const REPO = 'https://github.com/ASTRIX285/ASTRIXPARADOX.github.io';
const GRADE_CLASS = {ACTION: 'is-action', CHECK: 'is-check', 'NOT TRACKED': 'is-not-tracked'};
const shown = new Set(['ACTION', 'CHECK']);
const reports = new Map();

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};

async function getJson(url) {
  const response = await fetch(url, {cache: 'no-cache'});
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

const parts = version => String(version || '').split('.').map(n => Number.parseInt(n, 10) || 0);
function compare(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  }
  return 0;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'Date unavailable';
  return date.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
}

function issueLink(issue) {
  if (!issue) return null;
  if (issue.url) return {href: issue.url, text: 'GitHub issue'};
  if (!issue.needed) return null;
  const query = encodeURIComponent(`is:issue label:patch-watch in:title "${issue.title}"`);
  return {href: `${REPO}/issues?q=${query}`, text: 'Find the GitHub issue'};
}

function renderStatus(latest, reviewed) {
  $('pw-reviewed').textContent = reviewed || 'Not set';
  $('pw-latest').textContent = latest.version || 'None seen yet';
  const behind = $('pw-behind');
  if (!latest.version || !reviewed) {
    behind.textContent = 'Not enough data to compare yet.';
  } else if (compare(latest.version, reviewed) > 0) {
    behind.textContent = `Behind. Bungie is on ${latest.version}, our data is reviewed to ${reviewed}.`;
    behind.classList.add('is-behind');
  } else {
    behind.textContent = 'Up to date with Bungie\'s latest update.';
  }
  $('pw-updated').textContent = latest.updatedAt ? `Patch Watch last found a new update on ${formatDate(latest.updatedAt)}.` : '';
}

function countChip(label, value, cls) {
  return el('span', `pw-count ${cls}${value ? '' : ' is-zero'}`, `${label} ${value}`);
}

function renderItems(container, report) {
  container.replaceChildren();
  if (report.needsManualReview) {
    container.append(el('p', 'pw-note', 'Bungie sent no patch note text for this update. Read the article and review it by hand.'));
    return;
  }
  const items = report.items.filter(item => shown.has(item.grade));
  if (!items.length) {
    container.append(el('p', 'pw-note', report.items.length ? 'Nothing in the grades you picked.' : 'Nothing here touches data we track.'));
    return;
  }
  const list = el('ul', 'pw-items');
  for (const item of items) {
    const row = el('li', 'pw-item');
    const head = el('div', 'pw-item-head');
    head.append(el('span', `pw-grade ${GRADE_CLASS[item.grade] || ''}`, item.grade), el('span', 'pw-section', item.section));
    row.append(head, el('p', 'pw-line', item.line));
    if (item.matches?.length) {
      const matches = el('ul', 'pw-matches');
      for (const match of item.matches) {
        const entry = el('li', 'pw-match');
        entry.append(el('span', 'pw-match-where', `${match.name}  ·  ${match.file}  ·  ${match.jsonPath}`));
        if (item.grade === 'ACTION') {
          const ours = el('div', 'pw-side');
          ours.append(el('span', 'pw-side-label', 'Ours now'), el('p', '', match.currentText || 'No text held'));
          const patch = el('div', 'pw-side');
          patch.append(el('span', 'pw-side-label', 'Patch line'), el('p', '', item.line));
          entry.append(ours, patch);
        }
        matches.append(entry);
      }
      row.append(matches);
    }
    list.append(row);
  }
  container.append(list);
}

async function openPatch(details, patch, body) {
  if (reports.has(patch.version)) {
    renderItems(body, reports.get(patch.version));
    return;
  }
  body.replaceChildren(el('p', 'pw-note', 'Loading this report.'));
  try {
    const report = await getJson(DATA + patch.report);
    reports.set(patch.version, report);
    if (details.open) renderItems(body, report);
  } catch (error) {
    body.replaceChildren(el('p', 'pw-note', `This report could not load (${error.message}).`));
  }
}

function renderPatches(latest) {
  const host = $('pw-patches');
  host.replaceChildren();
  if (!latest.patches?.length) {
    host.append(el('p', 'pw-empty', 'No Destiny 2 Update has been reviewed yet.'));
    return;
  }
  for (const patch of latest.patches) {
    const details = el('details', 'pw-patch');
    const summary = el('summary');
    const title = el('div');
    title.append(el('h2', 'pw-patch-title', patch.title || `Destiny 2 Update ${patch.version}`), el('span', 'pw-patch-date', formatDate(patch.date)));
    const counts = el('div', 'pw-counts');
    counts.append(
      countChip('Action', patch.counts.action, 'is-action'),
      countChip('Check', patch.counts.check, 'is-check'),
      countChip('Not tracked', patch.counts.notTracked, ''),
    );
    summary.append(title, counts);
    const wrap = el('div', 'pw-patch-body');
    const links = el('p', 'pw-links');
    if (patch.link) {
      const a = el('a', '', 'Bungie article');
      a.href = patch.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      links.append(a);
    }
    const issue = issueLink(patch.issue);
    if (issue) {
      const a = el('a', '', issue.text);
      a.href = issue.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      links.append(a);
    }
    links.append(el('span', 'pw-section', `${patch.counts.info} other lines counted, not listed`));
    const body = el('div');
    wrap.append(links, body);
    details.append(summary, wrap);
    details.addEventListener('toggle', () => { if (details.open) openPatch(details, patch, body); });
    host.append(details);
  }
}

function bindFilters() {
  for (const chip of document.querySelectorAll('.pw-filters .ax-chip')) {
    chip.addEventListener('click', () => {
      const grade = chip.dataset.grade;
      const on = !shown.has(grade);
      if (on) shown.add(grade); else shown.delete(grade);
      chip.classList.toggle('active', on);
      chip.setAttribute('aria-pressed', String(on));
      for (const details of document.querySelectorAll('.pw-patch[open]')) details.dispatchEvent(new Event('toggle'));
    });
  }
}

async function start() {
  bindFilters();
  try {
    const latest = await getJson(DATA + 'latest.json');
    let reviewed = latest.reviewedGameVersion;
    try {
      const builds = await getJson(BUILDS);
      reviewed = builds?.sandbox?.gameVersion || reviewed;
    } catch { /* keep the version stored with the report */ }
    renderStatus(latest, reviewed);
    renderPatches(latest);
  } catch (error) {
    $('pw-behind').textContent = 'Patch Watch data is unavailable.';
    $('pw-patches').replaceChildren(el('p', 'pw-empty', `Patch Watch data could not load (${error.message}).`));
  }
}

start();
