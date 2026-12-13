// Patch Watch (feature/forge-patch-watch, 12 Dec 2026):
//   - every committed report, latest.json, state.json and aliases.json keeps its schema;
//   - patch-watch.py never writes a curated file: one guarded write function in the source,
//     and a real offline run in a temp copy changes nothing outside astrix-app/data/patch-watch/;
//   - a failed run (no API key) writes nothing; a run with nothing new writes nothing;
//   - the private page /admin/patch-watch/ is noindex, nofollow and no public page links to it;
//   - Patch Watch fix (feature/patch-watch-autofix, 13 Dec 2026): Claude edits curated data only, never commits,
//     pushes or opens the PR itself; the workflow pushes a fix/ branch, never main, and never merges.
import assert from 'node:assert/strict';
import {spawnSync, execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const python = process.env.PYTHON || 'python3';
const script = join(root, 'astrix-app/tools/patch-watch.py');
const out = join(root, 'astrix-app/data/patch-watch');
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const GRADES = new Set(['ACTION', 'CHECK', 'NOT TRACKED']);
const SECTIONS = new Set(['Armor', 'Armor Set Bonuses', 'Exotic Weapons', 'Weapons', 'Abilities', 'Artifacts', 'Mods', 'Activities', 'General']);
const VERSION = /^\d+(\.\d+)+$/;
let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks += 1; };

// ---------------------------------------------------------------- report schema
function checkReport(report, file) {
  const where = relative(root, file);
  check(report.schemaVersion === 1 && report.tool === 'patch-watch', `${where}: schemaVersion 1 and tool patch-watch`);
  check(VERSION.test(report.version) || /^unknown-/.test(report.version), `${where}: version looks like a game version`);
  check(typeof report.title === 'string' && report.title.startsWith('Destiny 2 Update'), `${where}: title starts with Destiny 2 Update`);
  check(typeof report.articleId === 'string' && report.articleId.length > 0, `${where}: articleId`);
  check(report.link === '' || /^https:\/\/www\.bungie\.net\//.test(report.link), `${where}: link is a bungie.net link`);
  check(typeof report.needsManualReview === 'boolean', `${where}: needsManualReview`);
  for (const key of ['action', 'check', 'notTracked', 'info']) check(Number.isInteger(report.counts?.[key]) && report.counts[key] >= 0, `${where}: counts.${key}`);
  check(Array.isArray(report.items), `${where}: items list`);
  const tally = {ACTION: 0, CHECK: 0, 'NOT TRACKED': 0};
  for (const item of report.items) {
    check(GRADES.has(item.grade), `${where}: grade ${item.grade} is ACTION, CHECK or NOT TRACKED (INFO is counted, never stored)`);
    tally[item.grade] += 1;
    check(SECTIONS.has(item.section), `${where}: section ${item.section}`);
    check(typeof item.line === 'string' && item.line.length > 0, `${where}: line text`);
    check(Array.isArray(item.matches), `${where}: matches list`);
    if (item.grade === 'NOT TRACKED') check(item.matches.length === 0, `${where}: NOT TRACKED has no match`);
    else check(item.matches.length > 0, `${where}: ${item.grade} names something we track`);
    for (const match of item.matches) {
      check(/^astrix-app\/data\/[\w./-]+\.json$/.test(match.file) && existsSync(join(root, match.file)), `${where}: match file ${match.file} exists`);
      check(typeof match.jsonPath === 'string' && match.jsonPath.length > 0, `${where}: match jsonPath`);
      if (item.grade === 'ACTION') check(typeof match.currentText === 'string', `${where}: ACTION shows our current text`);
    }
  }
  check(tally.ACTION === report.counts.action && tally.CHECK === report.counts.check && tally['NOT TRACKED'] === report.counts.notTracked, `${where}: counts match the stored items`);
  check(report.issue?.title === `Patch Watch: Destiny 2 Update ${report.version}`, `${where}: issue title`);
  check(report.issue.needed === Boolean(report.counts.action || report.counts.check), `${where}: an issue is needed only for ACTION or CHECK`);
  check(report.issue.url === null || /^https:\/\/github\.com\/ASTRIX285\/ASTRIXPARADOX\.github\.io\/issues\/\d+$/.test(report.issue.url), `${where}: issue url`);
}

function checkCommitted() {
  const reportsDir = join(out, 'reports');
  if (!existsSync(join(out, 'latest.json'))) {
    // Before the first run there is nothing to check but the alias file.
    check(!existsSync(reportsDir) && !existsSync(join(out, 'state.json')), 'no reports or state without latest.json');
    return;
  }
  const latest = readJson(join(out, 'latest.json'));
  const state = readJson(join(out, 'state.json'));
  const aliases = readJson(join(out, 'aliases.json'));
  const files = existsSync(reportsDir) ? readdirSync(reportsDir).filter(f => f.endsWith('.json')) : [];
  const reports = new Map();
  for (const name of files) {
    const report = readJson(join(reportsDir, name));
    checkReport(report, join(reportsDir, name));
    check(name === `${report.version}.json`, `reports/${name}: file name is the version`);
    reports.set(report.version, report);
  }
  check(latest.schemaVersion === 1 && latest.tool === 'patch-watch', 'latest.json: schema');
  check(Array.isArray(latest.patches) && latest.patches.length === reports.size, 'latest.json lists every report');
  for (const patch of latest.patches) {
    const report = reports.get(patch.version);
    check(report && patch.report === `reports/${patch.version}.json`, `latest.json: ${patch.version} has its report`);
    check(JSON.stringify(patch.counts) === JSON.stringify(report.counts), `latest.json: ${patch.version} counts match`);
  }
  if (latest.patches.length) {
    check(latest.version === latest.patches[0].version, 'latest.json: version is the newest patch');
    check(JSON.stringify(latest.counts) === JSON.stringify(latest.patches[0].counts), 'latest.json: counts are the newest patch counts');
  }
  check(latest.reviewedGameVersion === null || VERSION.test(latest.reviewedGameVersion), 'latest.json: reviewedGameVersion');
  check(Array.isArray(state.processed), 'state.json: processed list');
  for (const report of reports.values()) check(state.processed.some(p => p.articleId === report.articleId), `state.json holds ${report.version}`);
  for (const alias of aliases.aliases) {
    check(alias.bungieName && alias.ourName && alias.source?.definition === 'DestinyEquipableItemSetDefinition' && Number.isInteger(alias.source.hash), `aliases.json: ${alias.bungieName} names its manifest source`);
  }
}

// ---------------------------------------------------------------- never writes curated data
function checkSource() {
  const source = readFileSync(script, 'utf8');
  const writes = source.match(/\.write_text\(|\.write_bytes\(|json\.dump\(|shutil\.|os\.replace\(|os\.rename\(|\.unlink\(|rmtree/g) || [];
  check(writes.length === 1 && writes[0] === '.write_text(', 'patch-watch.py writes files in one place only');
  const opens = [...source.matchAll(/open\(([^)]*)\)/g)].map(m => m[1]);
  for (const args of opens) {
    const writing = /["'][wax+]/.test(args);
    check(!writing || /^target, "a"/.test(args), `open(${args}) is only used for the Actions output file`);
  }
  const fn = source.slice(source.indexOf('def write_output('), source.indexOf('\ndef ', source.indexOf('def write_output(') + 5));
  check(fn.includes('.write_text(') && /paths\.out\.resolve\(\) not in target\.parents/.test(fn) && fn.includes('raise PatchWatchError'), 'write_output refuses any repo path outside astrix-app/data/patch-watch/');
  check(!/armor-3-components\.json"\)\s*,\s*["']w/.test(source), 'no direct write to armor-3-components.json');
}

const CURATED = [
  'astrix-app/data/armor-3-components.json',
  'astrix-app/data/armor-3-builds.json',
  'astrix-app/data/game-components.json',
  'astrix-app/data/counter-rules.json',
  'astrix-app/data/weapon-information.curated.json',
  'astrix-app/data/paradox-forge/beta/beta-component-identities.json',
  'astrix-app/data/paradox-forge/beta/beta-current-artifact.json',
];

function hashTree(dir) {
  const result = new Map();
  const walk = folder => {
    for (const name of readdirSync(folder)) {
      const full = join(folder, name);
      if (statSync(full).isDirectory()) walk(full);
      else result.set(relative(dir, full).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(full)).digest('hex'));
    }
  };
  walk(dir);
  return result;
}

function run(args, env = {}) {
  return spawnSync(python, ['-B', script, ...args], {encoding: 'utf8', env: {...process.env, BUNGIE_API_KEY: '', ...env}});
}

function checkRuntime() {
  const temp = mkdtempSync(join(tmpdir(), 'patch-watch-'));
  try {
    const repo = join(temp, 'repo');
    for (const file of CURATED) {
      mkdirSync(join(repo, file, '..'), {recursive: true});
      cpSync(join(root, file), join(repo, file));
    }
    mkdirSync(join(repo, 'astrix-app/data/patch-watch'), {recursive: true});
    cpSync(join(out, 'aliases.json'), join(repo, 'astrix-app/data/patch-watch/aliases.json'));
    // A made-up feed page: test text only, written to the temp folder and never committed.
    const feed = join(temp, 'feed');
    mkdirSync(feed);
    const body = [
      '<h2>Gameplay and Investment</h2><h3>Armor Set Bonuses</h3><ul>',
      "<li>Reworked the First Ascent 2-piece set bonus so each stack of Stack 'Em Up grants 5 energy.</li>",
      '<li>Fixed an issue where Emergency Electromagnet would not trigger.</li>',
      '<li>Reduced the duration of a set bonus we do not hold from 8 to 5 seconds.</li>',
      '<li>Fixed an issue where some players saw the wrong menu.</li></ul>',
    ].join('');
    writeFileSync(join(feed, 'page-0.json'), JSON.stringify({
      NewsArticles: [
        {Title: 'Destiny 2 Update 99.0.0.1', Link: '/7/en/News/Article/test', PubDate: '2026-12-01T17:00:00Z', UniqueIdentifier: 'test-1', HtmlContent: body},
        {Title: 'Destiny 2 Update 99.0.0.2', Link: '/7/en/News/Article/test-2', PubDate: '2026-12-08T17:00:00Z', UniqueIdentifier: 'test-2'},
        {Title: 'Some Other Game Update 1.0', UniqueIdentifier: 'other', HtmlContent: '<ul><li>Reduced everything.</li></ul>'},
      ],
      NextPaginationToken: null,
    }));
    const before = hashTree(repo);

    const failed = run(['--root', repo]);
    check(failed.status === 2 && /PATCH_WATCH_ERROR/.test(failed.stderr), 'no API key: clean failure, exit 2, clear log line');
    check(JSON.stringify([...hashTree(repo)]) === JSON.stringify([...before]), 'a failed run writes nothing');

    // The guard itself: a write to curated data or a raw feed page inside the repo is refused.
    const guard = spawnSync(python, ['-B', '-c', [
      'import importlib.util, sys', 'from pathlib import Path',
      'spec = importlib.util.spec_from_file_location("pw", sys.argv[1]); pw = importlib.util.module_from_spec(spec); spec.loader.exec_module(pw)',
      'paths = pw.Paths(Path(sys.argv[2]))',
      'for target, outside in ((paths.data / "armor-3-components.json", False), (paths.root / "admin" / "x.json", False), (paths.out / "page-0.json", True)):',
      '    try:',
      '        pw.write_output(paths, target, "x", outside_only=outside); print("WROTE", target)',
      '    except pw.PatchWatchError:',
      '        print("REFUSED")',
    ].join('\n'), script, repo], {encoding: 'utf8'});
    check(guard.status === 0 && guard.stdout.trim().split(/\s+/).join(' ') === 'REFUSED REFUSED REFUSED', `write_output refuses curated data, pages and raw feed pages in the repo (${guard.stdout}${guard.stderr})`);

    const issues = join(temp, 'issues');
    const good = run(['--root', repo, '--offline', feed, '--issues-out', issues, '--now', '2026-12-12T00:00:00Z']);
    check(good.status === 0, `offline run exits 0 (${good.stderr})`);
    const after = hashTree(repo);
    for (const [file, hash] of before) {
      if (!file.startsWith('astrix-app/data/patch-watch/')) check(after.get(file) === hash, `${file} unchanged by patch-watch.py`);
    }
    for (const file of after.keys()) check(file.startsWith('astrix-app/data/patch-watch/') || before.has(file), `${file}: new files only under astrix-app/data/patch-watch/`);

    const report = readJson(join(repo, 'astrix-app/data/patch-watch/reports/99.0.0.1.json'));
    checkReport(report, join(repo, 'astrix-app/data/patch-watch/reports/99.0.0.1.json'));
    const grade = text => report.items.find(item => item.line.includes(text))?.grade || 'INFO';
    check(grade("Stack 'Em Up") === 'ACTION', 'a balance change to a tracked set bonus is ACTION');
    check(grade('Emergency Electromagnet') === 'CHECK', 'a bug fix to a tracked perk is CHECK');
    check(grade('we do not hold') === 'NOT TRACKED', 'a balance change to something untracked is NOT TRACKED');
    check(grade('wrong menu') === 'INFO' && report.counts.info === 1, 'everything else is counted as INFO and not stored');
    const empty = readJson(join(repo, 'astrix-app/data/patch-watch/reports/99.0.0.2.json'));
    check(empty.needsManualReview === true && empty.link.endsWith('/test-2') && empty.items.length === 0, 'an article with no body is marked for manual review with its link');
    check(!existsSync(join(repo, 'astrix-app/data/patch-watch/reports/1.0.json')), 'only titles that start with Destiny 2 Update are kept');
    check(existsSync(join(issues, '99.0.0.1.json')) && !existsSync(join(issues, '99.0.0.2.json')), 'an issue body only for a patch with ACTION or CHECK');
    const issueBody = readJson(join(issues, '99.0.0.1.json')).body;
    check(issueBody.indexOf('## ACTION') < issueBody.indexOf('## CHECK') && issueBody.indexOf('## CHECK') < issueBody.indexOf('## NOT TRACKED'), 'issue body lists ACTION, then CHECK, then NOT TRACKED');
    check(/astrix-app\/data\/armor-3-components\.json` `components\[\d+\]/.test(issueBody), 'issue items show the file and JSON path');

    const settled = hashTree(repo);
    const again = run(['--root', repo, '--offline', feed, '--issues-out', join(temp, 'issues-2')]);
    check(again.status === 0 && /Nothing written/.test(again.stdout), 'second run: nothing new');
    check(JSON.stringify([...hashTree(repo)]) === JSON.stringify([...settled]) && !existsSync(join(temp, 'issues-2')), 'nothing new means no file change and no issue');
  } finally {
    rmSync(temp, {recursive: true, force: true});
  }
}

// ---------------------------------------------------------------- private page
function checkPage() {
  const page = readFileSync(join(root, 'admin/patch-watch/index.html'), 'utf8');
  check(/<meta\s+name="robots"\s+content="noindex,\s*nofollow"/i.test(page), 'admin/patch-watch/ is noindex, nofollow');
  check(/Disallow:\s*\/admin\//.test(readFileSync(join(root, 'robots.txt'), 'utf8')), 'robots.txt keeps /admin/ out of search');
  check(!readFileSync(join(root, 'sitemap.xml'), 'utf8').includes('/admin/'), 'sitemap.xml lists no admin page');
  const tracked = execFileSync('git', ['ls-files'], {cwd: root, encoding: 'utf8'}).split('\n').filter(Boolean);
  const pageFiles = tracked.filter(file => /\.(html?|m?js|css|xml|json|webmanifest)$/.test(file)
    && !file.startsWith('admin/patch-watch/') && !file.startsWith('astrix-app/tools/') && !file.startsWith('astrix-app/data/patch-watch/')
    && !file.startsWith('ASTRIX285.github.io/') && !file.startsWith('.github/'));
  const linking = pageFiles.filter(file => /admin\/patch-watch/.test(readFileSync(join(root, file), 'utf8')));
  check(linking.length === 0, `no public page links to /admin/patch-watch/ (found in ${linking.join(', ')})`);
}

// ---------------------------------------------------------------- Patch Watch fix workflow
function checkFixWorkflow() {
  const fix = readFileSync(join(root, '.github/workflows/patch-watch-fix.yml'), 'utf8');
  const watch = readFileSync(join(root, '.github/workflows/patch-watch.yml'), 'utf8');
  check(/uses: anthropics\/claude-code-action@v1\b/.test(fix), 'fix workflow uses the Claude Code action v1');
  const disallowed = fix.match(/--disallowedTools "([^"]+)"/)?.[1] || '';
  for (const tool of ['Bash(git push:*)', 'Bash(git commit:*)', 'Bash(gh:*)', 'WebFetch'])
    check(disallowed.split(',').includes(tool), `Claude may not use ${tool}`);
  const allowedTools = fix.match(/--allowedTools "([^"]+)"/)?.[1] || '';
  check(!/Bash\((\*|git:\*|git push|gh)/.test(allowedTools), 'Claude gets no broad shell, git push or gh access');
  check(/--permission-mode default/.test(fix), 'Claude runs with a strict allow list');
  const allowed = fix.match(/allowed='([^']+)'/)?.[1] || '';
  check(/armor-3-components/.test(allowed) && !/patch-watch|paradox-forge|game-components\\\.json/.test(allowed), 'only curated data files may change');
  check(!/HEAD:main|push origin main|refs\/heads\/main/.test(fix), 'the fix workflow never pushes to main');
  check(/git push origin "HEAD:refs\/heads\/\$\{BRANCH\}"/.test(fix) && /branch="fix\/patch-watch-\$\{version\}"/.test(fix), 'the fix goes to its own fix/patch-watch-<version> branch');
  check(!/gh pr merge|--auto\b|enable-auto-merge/.test(fix + watch), 'nothing merges or turns on auto-merge');
  check(/gh pr create --base main/.test(fix), 'the fix opens a PR to main for review');
  check(/Co-Authored-By\|Generated with/.test(fix) && /no mention of AI or Claude, no attribution lines/.test(fix), 'no AI attribution in the PR');
  check(!/echo[^\n]*\$\{\{\s*secrets\./.test(fix + watch), 'no secret is printed');
  check(/git ls-remote --exit-code --heads origin "\$branch"/.test(fix), 'one fix PR per patch');
  check(/\.counts\.action/.test(watch) && /gh workflow run patch-watch-fix\.yml/.test(watch), 'Patch Watch hands only new ACTION issues to the fix workflow');
  check(/actions: write/.test(watch), 'Patch Watch may start the fix workflow');
}

checkCommitted();
checkFixWorkflow();
checkSource();
checkRuntime();
checkPage();
console.log(`PATCH_WATCH_VALIDATOR=PASS checks=${checks}`);
