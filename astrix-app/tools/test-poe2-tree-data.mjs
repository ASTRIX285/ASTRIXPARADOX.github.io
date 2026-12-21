// The Wayfinder's tree data: pinned to GGG's official export, provenance recorded, small enough
// for a phone, and GGG's words kept exactly.
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {EXPORT_COMMIT, EXPORT_REPOSITORY, EXPORT_TAG, OUTPUT, SIZE_BUDGET_GZIP, buildTree} from './build-poe2-tree.mjs';
import {createTreeIndex} from '../games/poe2/engine/tree-index.mjs';
import {checkRecords} from './validate-game-folders.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const text = readFileSync(OUTPUT, 'utf8');
const tree = JSON.parse(text);
const budget = read('../games/poe2/data/point-budget.json');

// Pinned tag and provenance.
assert.equal(EXPORT_TAG, '1.0.0', 'The tree is pinned to GGG tag 1.0.0');
assert.match(EXPORT_COMMIT, /^[0-9a-f]{40}$/, 'The pin records the full commit');
assert.ok(OUTPUT.replaceAll('\\', '/').endsWith(`games/poe2/data/tree-${EXPORT_TAG}.json`), 'The data file name carries the tag');
assert.equal(tree.treeVersion, EXPORT_TAG, 'The data says which tree version it is');
assert.deepEqual(Object.keys(tree.source).sort(), ['commit', 'file', 'rawBytes', 'rawSha256', 'repository', 'retrievedOn', 'tag'], 'The source block has repository, tag, commit, file, date, size and hash');
assert.equal(tree.source.repository, EXPORT_REPOSITORY);
assert.equal(EXPORT_REPOSITORY, 'https://github.com/grindinggear/poe2-skilltree-export', 'Only GGG\'s official export is a source');
assert.equal(tree.source.tag, EXPORT_TAG);
assert.equal(tree.source.commit, EXPORT_COMMIT);
assert.equal(tree.source.file, 'data.json', 'Only data.json is read, never the assets/ art');
assert.match(tree.source.retrievedOn, /^\d{4}-\d{2}-\d{2}$/);
assert.equal(tree.provenance.kind, 'official-post');
assert.equal(tree.provenance.url, `${EXPORT_REPOSITORY}/blob/${EXPORT_COMMIT}/data.json`, 'Provenance points at data.json at the pinned commit');
assert.equal(tree.provenance.gameVersion, EXPORT_TAG);
assert.equal(tree.provenance.retrievedOn, tree.source.retrievedOn);
for (const [label, data] of [['tree', tree], ['budget', budget]]) {
  const errors = [];
  checkRecords(data, label, errors);
  assert.deepEqual(errors, [], `${label} meets the shared provenance contract`);
}

// No GGG art: no image paths or CDN links anywhere in the data.
assert.ok(!/\.(png|jpe?g|webp|dds)\b/i.test(text), 'No art file paths in the tree data');
assert.ok(!/poecdn|Art\/2DArt/i.test(text), 'No GGG art links in the tree data');

// Size budget for phones.
const gzip = gzipSync(text).length;
assert.ok(gzip <= SIZE_BUDGET_GZIP, `Tree data is ${gzip} bytes gzipped, over the ${SIZE_BUDGET_GZIP} byte phone budget`);
assert.ok(statSync(OUTPUT).size < tree.source.rawBytes / 3, 'The trimmed file is far smaller than GGG\'s raw export');

// Shape of the 1.0.0 tree, as GGG published it.
const index = createTreeIndex(tree);
assert.equal(tree.classes.length, 12, '12 classes in the export');
assert.equal(tree.classes[10].name, 'Monk', 'Classes count from 0: Monk is 10');
assert.equal(index.className(10), 'Monk');
assert.equal(index.classStart(10), index.classStart(4), 'Monk and Shadow share a start');
assert.deepEqual(index.startClasses(index.classStart(10)), ['Shadow', 'Monk']);
assert.equal(index.classOfAscendancy('Monk3'), 10);
assert.equal(index.ascendancyName('Monk3'), 'Acolyte of Chayula');
assert.equal(index.classOfAscendancy('Sorceress3'), 7);
assert.ok(index.ascendancyStart('Monk3'), 'Each ascendancy has a start node');
assert.ok(!('root' in tree.nodes), 'The tree root is not a node');
assert.equal(index.override(14927).name, 'Dexterity', 'Skill override 14927 is the Dexterity choice');
assert.equal(index.attributeOf(14927), 'Dexterity');
assert.deepEqual(['Strength', 'Dexterity', 'Intelligence'].map(name => index.attributeOf(index.attributeOverride(name))), ['Strength', 'Dexterity', 'Intelligence']);

// The point budget lives in data with its source, not as numbers in code.
assert.deepEqual([budget.passive, budget.perWeaponSet, budget.weaponSets, budget.ascendancy], [123, 25, 2, 8], '123 passive, 25 per weapon set (two sets), 8 ascendancy');
assert.equal(budget.treeVersion, tree.treeVersion, 'The budget is for the same tree version');
assert.equal(budget.provenance.url, 'https://pathofexile2.com/game/passive-skill-tree', 'The budget comes from GGG\'s official tree viewer');
const checksSource = readFileSync(new URL('../games/poe2/engine/checks.mjs', import.meta.url), 'utf8');
assert.ok(!/\b(123|25|8)\b/.test(checksSource.replace(/\/\/.*$/gm, '')), 'The checks read the budget from data, never a literal');

// The build step keeps GGG's words, drops art and the root, and keeps links.
const raw = {
  tree: 'Default',
  classes: [{ name: 'Example', base_str: 7, base_dex: 11, base_int: 11, image: 'Art/x.png', ascendancies: [{ id: 'Example1', name: 'First', image: 'Art/y.png' }] }],
  groups: { 1: { x: 1.234, y: 2, orbits: [0], nodes: ['10'] } },
  nodes: {
    root: { out: ['10'] },
    10: { id: 'start', skill: 10, name: 'START', stats: [], classStartIndex: [0], group: 1, orbit: 0, orbitIndex: 0, x: 1.234, y: 2.345, out: ['20'], in: [], icon: 'Art/z.png' },
    20: { id: 'fire1', skill: 20, name: 'Fire Damage', icon: 'Art/f.png', stats: ['12% increased [Fire] Damage', 'Gain [Tailwind|Tailwind] on Skill use'], recipe: ['A'], isNotable: true, group: 1, orbit: 2, orbitIndex: 3, x: 5, y: 6, out: [], in: ['10'], grantedSkill: { icon: 'https://web.poecdn.com/a.png', typeLine: 'Life Remnants' } }
  },
  skillOverrides: { 30: { id: 'generic_attribute_dexterity', skill: 30, name: 'Dexterity', icon: 'Art/d.png', grantedDexterity: 5, stats: ['+5 to [Dexterity]'] } },
  jewelSlots: [], min_x: 0, min_y: 0, max_x: 1, max_y: 1
};
const built = buildTree(raw, { commit: 'a'.repeat(40), retrievedOn: '2026-12-20', rawBytes: 100, rawSha256: 'b'.repeat(64) });
assert.deepEqual(built.nodes[20].stats, raw.nodes[20].stats, 'Stat lines are kept exactly as GGG wrote them, markup included');
assert.equal(built.nodes[20].grantedSkill, 'Life Remnants', 'Granted skills keep their name only');
assert.deepEqual(built.nodes[10].out, [20], 'Links are kept');
assert.ok(!('root' in built.nodes), 'The root is dropped');
assert.ok(!JSON.stringify(built).includes('Art/'), 'No art paths survive the build step');
assert.equal(built.classes[0].baseDexterity, 11);
assert.throws(() => buildTree({}, {}), /not GGG's passive tree export/);

console.log(`POE2_TREE_DATA=PASS tag ${tree.source.tag} commit ${tree.source.commit.slice(0, 7)}, ${Object.keys(tree.nodes).length} nodes, ${statSync(OUTPUT).size} bytes (${gzip} gzipped, budget ${SIZE_BUDGET_GZIP})`);
