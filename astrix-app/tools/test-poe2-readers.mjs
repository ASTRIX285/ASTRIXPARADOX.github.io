// The Wayfinder's two ways in: GGG's official tree link (version 7) and GGG's .build file.
// Both turn into the one build shape.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OUTPUT} from './build-poe2-tree.mjs';
import {createTreeIndex} from '../games/poe2/engine/tree-index.mjs';
import {decodeTreeLink, encodeTreeLink} from '../games/poe2/engine/tree-link.mjs';
import {readBuildFile} from '../games/poe2/engine/build-file.mjs';
import {POE2_BUILD_KEYS, POE2_PASSIVE_KEYS, buildFromBuildFile, buildFromTreeLink} from '../games/poe2/engine/build-shape.mjs';

const fixture = name => readFileSync(new URL(`./fixtures/poe2/${name}`, import.meta.url), 'utf8');
const index = createTreeIndex(JSON.parse(readFileSync(OUTPUT, 'utf8')));
const links = JSON.parse(fixture('tree-links.json'));

// GGG's documented example: class 10, five nodes, three Attribute nodes set to Dexterity.
const example = decodeTreeLink(links.gggExample);
assert.equal(example.version, 7);
assert.equal(example.classIndex, 10, 'GGG\'s example is class 10');
assert.equal(index.className(example.classIndex), 'Monk', 'Class 10 is the Monk');
assert.equal(example.ascendancyIndex, 0);
assert.equal(example.nodes.length, 5, 'GGG\'s example has five nodes');
const picks = example.nodes.filter(node => node.override != null);
assert.equal(picks.length, 3, 'Three nodes carry a choice');
for (const node of picks) {
  assert.ok(index.node(node.hash).isGenericAttribute, `${index.node(node.hash).id} is an Attribute node`);
  assert.equal(index.attributeOf(node.override), 'Dexterity', 'Each choice is Dexterity');
}
assert.ok(example.nodes.every(node => index.node(node.hash)), 'Every node in GGG\'s example is in the 1.0.0 tree');

// Miguel's empty Monk tree.
const empty = decodeTreeLink(links.emptyMonk);
assert.deepEqual(empty, { version: 7, classIndex: 10, ascendancyIndex: 0, nodes: [] }, 'The empty Monk link is class 10 with no nodes');

// Input forms: full link, link without https, www, bare code, code without padding.
const code = links.gggExample.split('/').at(-1);
for (const input of [links.gggExample, links.gggExample.replace('https://', ''), links.gggExample.replace('://', '://www.'), code, code.replace(/=+$/, ''), `  ${code}\n`]) {
  assert.deepEqual(decodeTreeLink(input), example, `Reads ${JSON.stringify(input.slice(0, 30))}`);
}
assert.equal(encodeTreeLink(example), code, 'Writing the decoded example gives GGG\'s code back, padding included');
const withSet = { classIndex: 3, ascendancyIndex: 2, nodes: [{ hash: 100, flags: 1, weaponSet: 2, override: null }, { hash: 200, flags: 3, weaponSet: 1, override: 14927 }] };
assert.deepEqual(decodeTreeLink(encodeTreeLink(withSet)), { version: 7, ...withSet }, 'Weapon sets and choices survive a round trip');

// Strict, plain refusals.
const refuses = (input, pattern, name) => assert.throws(() => decodeTreeLink(input), error => pattern.test(error.message), name);
refuses('', /Paste an official passive tree link/, 'Empty input');
refuses('https://www.pathofexile.com/passive-skill-tree/3.15.0/AAAABQMADAQHES0fAiycLR9Ms18qg_eOvpLB37Dr5AA=', /not from pathofexile2\.com/, 'A PoE1 link is turned away');
refuses('AAAABQMADAQHES0fAiycLR9Ms18qg_eOvpLB37Dr5AA=', /version 5\. The Wayfinder reads Path of Exile 2 links, which are version 7/, 'Any version but 7 is refused with a plain reason');
refuses('https://pathofexile2.com/game/trade/AAAABwoAAAA=', /not a passive tree link/, 'Another pathofexile2.com page');
refuses('https://evil.example/game/passive-skill-tree/AAAABwoAAAA=', /not from pathofexile2\.com/, 'Another site');
refuses('http://pathofexile2.com/game/passive-skill-tree/AAAABwoAAAA=', /valid https link/, 'Plain http');
refuses(code.slice(0, 20), /cut short/, 'A truncated code');
refuses(Buffer.concat([Buffer.from(code, 'base64url'), Buffer.from([0, 0])]).toString('base64url'), /2 extra bytes/, 'Bytes after the last node');
refuses('not a link at all', /Paste an official passive tree link/, 'Text that is not a link');

// GGG's .build format: bare ids or objects, weapon set 0 to 2, hover text, player skills and slots passed through.
const sample = {
  name: 'Sample', author: 'Someone', ascendancy: 'Warrior1',
  passives: ['melee17', { id: 'area_attacks25_', additional_text: 'Why' }, { id: 'dexterity1', weapon_set: 1, level_interval: [0, 100] }],
  skills: [{ id: 'Metadata/Items/Gems/SkillGemEarthquake', additional_text: 'Main skill', support_skills: ['Metadata/Items/Gems/SupportGemFastForward'] }],
  inventory_slots: [{ inventory_id: 'Weapon1', additional_text: 'Any mace' }]
};
const read = readBuildFile(JSON.stringify(sample));
assert.deepEqual(read.passives, [{ id: 'melee17', weaponSet: 0, text: null }, { id: 'area_attacks25_', weaponSet: 0, text: 'Why' }, { id: 'dexterity1', weaponSet: 1, text: null, levelInterval: [0, 100] }]);
assert.deepEqual(read.skills, sample.skills, 'Skills are the player\'s own, passed through');
assert.deepEqual(read.inventorySlots, sample.inventory_slots, 'Inventory slots are the player\'s own, passed through');
assert.deepEqual(readBuildFile(`﻿${JSON.stringify(sample)}`).passives, read.passives, 'A byte order mark is fine');
assert.deepEqual(readBuildFile({ ...sample, extra: 1 }).notes, ['Ignored the field "extra", which GGG\'s Build Planner does not read.']);
const refusesFile = (input, pattern, name) => assert.throws(() => readBuildFile(input), error => pattern.test(error.message), name);
refusesFile('{nope', /not valid JSON/, 'Broken JSON');
refusesFile('[]', /should hold one build/, 'A list, not a build');
refusesFile(JSON.stringify({ passives: [] }), /no build name/, 'GGG requires a name');
refusesFile(JSON.stringify({ name: 'x', passives: [{ id: 'a', weapon_set: 3 }] }), /weapon set 3\. GGG allows 0, 1 or 2/, 'Weapon set out of range');
refusesFile(JSON.stringify({ name: 'x', passives: [{ weapon_set: 1 }] }), /Passive 1 has no passive id/, 'A passive without an id');
refusesFile(JSON.stringify({ name: 'x', passives: 'a' }), /passives should be a list/, 'Passives not a list');
refusesFile(JSON.stringify({ name: 'x', skills: [5] }), /Skills entry 1 is not in GGG's format/, 'A skill that is not text or an object');

// One build shape from both ways in.
const fromLink = buildFromTreeLink(example, index);
const acolyte = buildFromBuildFile(readBuildFile(fixture('acolyte-of-chayula-poe-ninja.build')), index);
const schema = JSON.parse(readFileSync(new URL('../games/poe2/schema/build.schema.json', import.meta.url), 'utf8'));
assert.deepEqual([...schema.required].sort(), [...POE2_BUILD_KEYS].sort(), 'build.schema.json matches the build shape keys');
assert.deepEqual([...schema.properties.passives.items.required].sort(), [...POE2_PASSIVE_KEYS].sort(), 'build.schema.json matches the passive keys');
for (const build of [fromLink, acolyte]) {
  assert.deepEqual(Object.keys(build), [...POE2_BUILD_KEYS], `${build.source} gives the one build shape`);
  for (const passive of build.passives) assert.deepEqual(Object.keys(passive), [...POE2_PASSIVE_KEYS]);
}
assert.equal(fromLink.classIndex, 10);
assert.equal(fromLink.passives.filter(passive => passive.override?.name === 'Dexterity').length, 3);
assert.equal(acolyte.ascendancyId, 'Monk3');
assert.equal(acolyte.classIndex, 10, 'A .build file\'s class comes from its ascendancy');
assert.equal(acolyte.passives.filter(passive => passive.weaponSet === 1).length > 0, true, 'Weapon set passives are kept');

// Every sample build reads into the shape.
for (const name of ['over-budget.build', 'not-connected.build', 'wrong-ascendancy.build', 'unknown-id.build']) {
  const build = buildFromBuildFile(readBuildFile(fixture(name)), index);
  assert.deepEqual(Object.keys(build), [...POE2_BUILD_KEYS], `${name} gives the one build shape`);
}
const unknownId = buildFromBuildFile(readBuildFile(fixture('unknown-id.build')), index).passives.find(passive => passive.id === 'lightning_damage999_');
assert.equal(unknownId.hash, null, 'An id the tree does not have keeps no hash, never a guessed one');

console.log('POE2_READERS=PASS tree link version 7 (GGG example, empty Monk), .build version 1, one build shape from both ways in');
