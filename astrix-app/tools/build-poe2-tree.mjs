// Builds The Wayfinder's passive tree data from GGG's official tree export.
//   node astrix-app/tools/build-poe2-tree.mjs                  fetch data.json at the pinned tag and write the data file
//   node astrix-app/tools/build-poe2-tree.mjs --from <file>    use a data.json already downloaded from the pinned tag
//
// Source: github.com/grindinggear/poe2-skilltree-export, one git tag per game patch.
// Only data.json is read, never the assets/ art (GGG art stays off our pages).
// The output keeps what checks and drawing need, and every stat line exactly as GGG wrote it.
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';

export const EXPORT_REPOSITORY = 'https://github.com/grindinggear/poe2-skilltree-export';
export const EXPORT_TAG = '1.0.0';
// The commit the tag pointed to when it was pinned. If GGG ever moves the tag, the script stops.
export const EXPORT_COMMIT = '73854d1d3484e99dac5a4f82f3b6e0ab9ee45c18';
export const OUTPUT = fileURLToPath(new URL(`../games/poe2/data/tree-${EXPORT_TAG}.json`, import.meta.url));
// Speed standard: the tree file is the biggest thing The Wayfinder loads on a phone.
// 400 KB gzipped is about 2 seconds on Slow 4G, leaving room for the page inside the 3 to 4 second standard.
export const SIZE_BUDGET_GZIP = 400 * 1024;

const NODE_FLAGS = ['isNotable', 'isKeystone', 'isJewelSocket', 'isAscendancyStart', 'isFree', 'isGenericAttribute', 'isMultipleChoice', 'isMultipleChoiceOption', 'isMultipleChoiceVariant', 'isMastery', 'isBlighted'];
const NODE_NUMBERS = ['grantedStrength', 'grantedDexterity', 'grantedIntelligence', 'grantedPassivePoints', 'passivePointsGranted', 'weaponPassivePointsGranted'];
const round = value => Math.round(value * 100) / 100;
const skillName = granted => granted ? (granted.typeLine || granted.baseType || granted.name || null) : null;

function slimNode(node) {
  const out = { id: node.id ?? null, skill: node.skill, name: node.name ?? '' };
  if (node.stats?.length) out.stats = [...node.stats];
  for (const flag of NODE_FLAGS) if (node[flag]) out[flag] = true;
  for (const key of NODE_NUMBERS) if (typeof node[key] === 'number') out[key] = node[key];
  if (node.ascendancyId) out.ascendancyId = node.ascendancyId;
  if (node.classStartIndex) out.classStartIndex = [...node.classStartIndex];
  if (node.unlockConstraint) out.unlockConstraint = node.unlockConstraint;
  // Notables with a recipe can be taken through an amulet anointment, without a path to them.
  if (node.recipe) out.recipe = [...node.recipe];
  if (node.multipleChoiceParent !== undefined) out.multipleChoiceParent = node.multipleChoiceParent;
  const granted = skillName(node.grantedSkill);
  if (granted) out.grantedSkill = granted;
  if (node.variantEffects) out.variantEffects = node.variantEffects.map(effect => {
    const slim = { effect: effect.effect };
    if (effect.stats) slim.stats = [...effect.stats];
    const name = skillName(effect.grantedSkill);
    if (name) slim.grantedSkill = name;
    return slim;
  });
  if (node.group !== undefined) out.group = node.group;
  if (node.orbit !== undefined) out.orbit = node.orbit;
  if (typeof node.x === 'number') { out.x = round(node.x); out.y = round(node.y); }
  // Links are kept one way (out); the reader builds both directions.
  if (node.out?.length) out.out = node.out.map(Number);
  return out;
}

function slimOverride(override) {
  const out = { id: override.id, skill: override.skill, name: override.name ?? '' };
  if (override.stats?.length) out.stats = [...override.stats];
  for (const flag of ['isNotable', 'isMultipleChoiceOption']) if (override[flag]) out[flag] = true;
  for (const key of NODE_NUMBERS) if (typeof override[key] === 'number') out[key] = override[key];
  if (override.ascendancyId) out.ascendancyId = override.ascendancyId;
  const granted = skillName(override.grantedSkill);
  if (granted) out.grantedSkill = granted;
  return out;
}

/** The small tree file from GGG's raw data.json. Pure, so the test can run it on a fixture. */
export function buildTree(raw, { commit, retrievedOn, rawBytes, rawSha256 }) {
  if (!raw || typeof raw !== 'object' || !raw.nodes || !Array.isArray(raw.classes) || !raw.skillOverrides) throw new TypeError('This is not GGG\'s passive tree export.');
  const nodes = {};
  for (const key of Object.keys(raw.nodes).sort((a, b) => Number(a) - Number(b))) {
    if (key === 'root') continue;
    nodes[key] = slimNode(raw.nodes[key]);
  }
  const skillOverrides = {};
  for (const key of Object.keys(raw.skillOverrides).sort((a, b) => Number(a) - Number(b))) skillOverrides[key] = slimOverride(raw.skillOverrides[key]);
  const classes = raw.classes.map((entry, index) => ({
    index,
    name: entry.name,
    baseStrength: entry.base_str,
    baseDexterity: entry.base_dex,
    baseIntelligence: entry.base_int,
    overridePairs: entry.overridePairs ? Object.fromEntries(Object.entries(entry.overridePairs).map(([node, override]) => [node, override])) : {},
    ascendancies: (entry.ascendancies ?? []).map(ascendancy => ({ id: ascendancy.id, name: ascendancy.name ?? null }))
  }));
  return {
    id: `poe2-passive-tree-${EXPORT_TAG}`,
    tree: raw.tree ?? null,
    treeVersion: EXPORT_TAG,
    provenance: {
      kind: 'official-post',
      url: `${EXPORT_REPOSITORY}/blob/${commit}/data.json`,
      gameVersion: EXPORT_TAG,
      retrievedOn
    },
    source: { repository: EXPORT_REPOSITORY, tag: EXPORT_TAG, commit, file: 'data.json', retrievedOn, rawBytes, rawSha256 },
    bounds: { minX: raw.min_x, minY: raw.min_y, maxX: raw.max_x, maxY: raw.max_y },
    rootOut: (raw.nodes.root?.out ?? []).map(Number),
    // Group centres, so arcs on an orbit can be drawn from each node's x and y.
    groups: Object.fromEntries(Object.entries(raw.groups ?? {}).map(([id, group]) => [id, { x: round(group.x), y: round(group.y) }])),
    classes,
    jewelSlots: [...(raw.jewelSlots ?? [])],
    nodes,
    skillOverrides
  };
}

async function fetchExport() {
  const api = 'https://api.github.com/repos/grindinggear/poe2-skilltree-export';
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'astrix-paradox-tree-build' };
  const ref = await fetch(`${api}/git/ref/tags/${EXPORT_TAG}`, { headers });
  if (!ref.ok) throw new Error(`Could not read tag ${EXPORT_TAG} (HTTP ${ref.status}).`);
  const commit = (await ref.json()).object?.sha;
  if (commit !== EXPORT_COMMIT) throw new Error(`Tag ${EXPORT_TAG} now points at ${commit}, not the pinned ${EXPORT_COMMIT}. Check GGG's change before moving the pin.`);
  const response = await fetch(`https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/${commit}/data.json`, { headers });
  if (!response.ok) throw new Error(`Could not download data.json (HTTP ${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fromIndex = process.argv.indexOf('--from');
  const bytes = fromIndex > 0 ? readFileSync(process.argv[fromIndex + 1]) : await fetchExport();
  const raw = JSON.parse(bytes.toString('utf8'));
  const tree = buildTree(raw, {
    commit: EXPORT_COMMIT,
    retrievedOn: new Date().toISOString().slice(0, 10),
    rawBytes: bytes.length,
    rawSha256: createHash('sha256').update(bytes).digest('hex')
  });
  const text = `${JSON.stringify(tree)}\n`;
  writeFileSync(OUTPUT, text);
  const gzip = gzipSync(text).length;
  console.log(`POE2_TREE raw=${bytes.length} bytes out=${Buffer.byteLength(text)} bytes gzip=${gzip} bytes budget=${SIZE_BUDGET_GZIP} nodes=${Object.keys(tree.nodes).length} overrides=${Object.keys(tree.skillOverrides).length}`);
  if (gzip > SIZE_BUDGET_GZIP) { console.error('POE2_TREE=FAIL output is over the phone size budget'); process.exitCode = 1; }
}
