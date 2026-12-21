// The Wayfinder's four checks, passing and failing, on real sample builds (fixtures/poe2/README.md).
// A build that does not check is explained plainly; an id that does not check stays pending.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OUTPUT} from './build-poe2-tree.mjs';
import {createTreeIndex} from '../games/poe2/engine/tree-index.mjs';
import {decodeTreeLink} from '../games/poe2/engine/tree-link.mjs';
import {readBuildFile} from '../games/poe2/engine/build-file.mjs';
import {buildFromBuildFile, buildFromTreeLink} from '../games/poe2/engine/build-shape.mjs';
import {checkBudget, checkClass, checkConnected, checkIds, runChecks} from '../games/poe2/engine/checks.mjs';
import {POE2_GAME_MODULE, createPoe2Module} from '../games/poe2/index.mjs';

const fixture = name => readFileSync(new URL(`./fixtures/poe2/${name}`, import.meta.url), 'utf8');
const tree = JSON.parse(readFileSync(OUTPUT, 'utf8'));
const index = createTreeIndex(tree);
const budget = JSON.parse(readFileSync(new URL('../games/poe2/data/point-budget.json', import.meta.url), 'utf8'));
const links = JSON.parse(fixture('tree-links.json'));
const acolyteFile = readBuildFile(fixture('acolyte-of-chayula-poe-ninja.build'));
const acolyte = () => buildFromBuildFile(acolyteFile, index);
const status = result => Object.fromEntries(result.checks.map(check => [check.id, check.status]));
const plain = message => { assert.ok(message.length > 20 && !/[\u2013\u2014]/.test(message) && !/undefined|null|NaN|\[object/.test(message), `Plain message: ${message}`); };
const withPassives = (build, passives) => ({ ...build, passives: [...build.passives, ...passives] });
const passive = (id, weaponSet = 0) => ({ id, hash: index.hashOf(id), weaponSet, override: null, text: null });

// Passing builds: GGG's example link, Miguel's empty Monk tree, a level 100 Acolyte of Chayula.
for (const [name, build] of [['GGG example', buildFromTreeLink(decodeTreeLink(links.gggExample), index)], ['empty Monk', buildFromTreeLink(decodeTreeLink(links.emptyMonk), index)], ['Acolyte', acolyte()]]) {
  const result = runChecks(build, index, budget);
  assert.ok(result.ok, `${name} passes every check: ${result.checks.map(check => check.message).join(' ')}`);
  assert.deepEqual(result.checks.map(check => check.id), ['ids', 'class', 'budget', 'connected'], 'Four checks, in order');
  result.checks.forEach(check => plain(check.message));
}

// 1. Every id exists. Quest rewards are not in the tree data: listed, not errors.
const ids = checkIds(acolyte(), index);
assert.equal(ids.status, 'pass');
assert.ok(ids.unchecked.length > 0 && ids.unchecked.every(id => id.startsWith('QuestFlagReward')), 'Quest passives are listed as unchecked');
assert.match(ids.message, /quest rewards? (is|are) not part of GGG's tree data/);
const unknown = checkIds(withPassives(acolyte(), [{ id: 'made_up_passive9', hash: null, weaponSet: 0, override: null, text: null }]), index);
assert.equal(unknown.status, 'pending', 'An id the tree does not have stays pending');
assert.match(unknown.message, /1 passive is not in it, so it stays pending: made_up_passive9\. It may come from a different patch\./);
assert.deepEqual(unknown.ids, ['made_up_passive9']);
const badHash = checkIds(buildFromTreeLink({ version: 7, classIndex: 10, ascendancyIndex: 0, nodes: [{ hash: 1, flags: 0, weaponSet: null, override: null }] }, index), index);
assert.equal(badHash.status, 'pending', 'A link node the tree does not have stays pending');
assert.match(badHash.message, /node 1/);

// 2. Class and ascendancy match the tree.
assert.equal(checkClass(acolyte(), index).status, 'pass');
assert.match(checkClass(acolyte(), index).message, /Acolyte of Chayula is a Monk ascendancy, and the tree grows from the Monk start/);
const wrongAscendancy = checkClass(buildFromBuildFile({ ...acolyteFile, ascendancy: 'Sorceress3' }, index), index);
assert.equal(wrongAscendancy.status, 'fail');
assert.match(wrongAscendancy.message, /This build says Disciple of Varashta \(Sorceress\), but its tree grows from the Shadow and Monk start, not the Sorceress start/);
const unknownAscendancy = checkClass(buildFromBuildFile({ ...acolyteFile, ascendancy: 'Monk9' }, index), index);
assert.equal(unknownAscendancy.status, 'fail');
assert.match(unknownAscendancy.message, /Monk9 is not an ascendancy in GGG's 1\.0\.0 tree/);
const otherClassLink = checkClass(buildFromTreeLink({ ...decodeTreeLink(links.gggExample), classIndex: 7 }, index), index);
assert.equal(otherClassLink.status, 'fail', 'Monk start passives on a Sorceress link fail');
assert.match(otherClassLink.message, /grows from the Shadow and Monk start, not the Sorceress start/);
const noAscendancyNodes = checkClass({ ...acolyte(), passives: acolyte().passives.filter(entry => !index.node(entry.hash ?? -1)?.ascendancyId) }, index);
assert.equal(noAscendancyNodes.status, 'fail');
assert.match(noAscendancyNodes.message, /names Acolyte of Chayula but takes none of its ascendancy passives/);
const invoker = tree.nodes[Object.keys(tree.nodes).find(key => tree.nodes[key].ascendancyId === 'Monk2' && !tree.nodes[key].isAscendancyStart)];
const mixed = checkClass(withPassives(acolyte(), [passive(invoker.id)]), index);
assert.equal(mixed.status, 'fail');
assert.match(mixed.message, /takes 1 ascendancy passive from Invoker, not Acolyte of Chayula/);
assert.deepEqual(mixed.ids, [invoker.id]);
const locked = tree.nodes[Object.keys(tree.nodes).find(key => tree.nodes[key].unlockConstraint?.ascendancy === 'Druid1')];
const lockedResult = checkClass(withPassives(acolyte(), [passive(locked.id)]), index);
assert.equal(lockedResult.status, 'fail', 'A node locked to another ascendancy fails');
assert.match(lockedResult.message, /needs the Oracle ascendancy/);
const noClass = checkClass({ ...acolyte(), ascendancyId: null, classIndex: null, passives: [] }, index);
assert.equal(noClass.status, 'pending', 'No class named: pending, never a guess');

// 3. Point budget: 123 passive, 25 per weapon set, 8 ascendancy, with free and granted points counted right.
const points = checkBudget(acolyte(), index, budget);
assert.equal(points.status, 'pass');
assert.match(points.message, /^Passive points: \d+ of 123\. Weapon set 1: \d+ of 25\. Weapon set 2: \d+ of 25\. Ascendancy points: 8 of 8\.$/);
assert.equal(points.points.ascendancy.used, 8, 'The ascendancy start is free: 8 points for 8 ascendancy passives');
const filler = Object.entries(tree.nodes).filter(([, node]) => !node.ascendancyId && !node.classStartIndex && !node.isFree && node.id && !acolyte().passives.some(entry => entry.id === node.id));
const overMain = checkBudget(withPassives(acolyte(), filler.slice(0, 40).map(([, node]) => passive(node.id))), index, budget);
assert.equal(overMain.status, 'fail');
assert.match(overMain.message, /This build spends \d+ passive points too many\./);
const overSet = checkBudget(withPassives(acolyte(), filler.slice(0, 6).map(([, node]) => passive(node.id, 2))), index, budget);
assert.equal(overSet.status, 'fail');
assert.match(overSet.message, /1 too many on weapon set 2/);
const extraAscendancy = Object.values(tree.nodes).find(node => node.ascendancyId === 'Monk3' && !node.isAscendancyStart && !node.isFree && !acolyte().passives.some(entry => entry.id === node.id));
const overAscendancy = checkBudget(withPassives(acolyte(), [passive(extraAscendancy.id)]), index, budget);
assert.equal(overAscendancy.status, 'fail');
assert.match(overAscendancy.message, /Ascendancy points: 9 of 8\. This build spends 1 ascendancy point too many\./);
const granter = Object.values(tree.nodes).find(node => node.grantedPassivePoints === 1);
assert.equal(checkBudget(withPassives(acolyte(), [passive(granter.id)]), index, budget).points.passive.available, 124, 'A node that grants a passive point raises the budget');
const free = Object.values(tree.nodes).find(node => node.isFree && node.ascendancyId);
assert.equal(checkBudget({ ...acolyte(), passives: [passive(free.id)] }, index, budget).points.ascendancy.used, 0, 'Free nodes cost nothing');
const weaponMaster = Object.values(tree.nodes).find(node => node.weaponPassivePointsGranted === 100);
const converter = checkBudget({ ...acolyte(), passives: [passive(weaponMaster.id)] }, index, budget);
assert.equal(converter.status, 'pending', 'Points turned into weapon set points: pending, never a guess');
assert.equal(converter.points.passive.available, 23, '100 passive points become weapon set points, as GGG\'s data says');

// 4. Every node connects back to the class start.
assert.equal(checkConnected(acolyte(), index).status, 'pass');
assert.match(checkConnected(acolyte(), index).message, /All Natural has no path, which only works through an amulet anointment/, 'An anointed notable is explained, not failed');
const example = buildFromTreeLink(decodeTreeLink(links.gggExample), index);
const broken = { ...example, passives: example.passives.filter(entry => entry.id !== 'dexterity2') };
const loose = checkConnected(broken, index);
assert.equal(loose.status, 'fail', 'Removing a link in the chain fails');
assert.match(loose.message, /2 passives do not connect back to the Monk start: Attribute and Step Like Mist\./);
assert.match(loose.message, /each passive needs a path of taken passives back to your start/);
const taken = new Set(example.passives.map(entry => entry.hash));
const step = from => [...index.neighbours(from)].find(hash => !taken.has(hash) && !index.isClassStart(hash) && !tree.nodes[hash].ascendancyId && tree.nodes[hash].id);
const setOne = step(index.hashOf('dexterity3'));
taken.add(setOne);
const setTwo = step(setOne);
assert.equal(checkConnected(withPassives(example, [passive(tree.nodes[setOne].id, 1)]), index).status, 'pass', 'A weapon set grows from the main tree');
const throughOther = checkConnected(withPassives(example, [passive(tree.nodes[setOne].id, 1), passive(tree.nodes[setTwo].id, 2)]), index);
assert.equal(throughOther.status, 'fail', 'A weapon set cannot grow through the other set');
assert.deepEqual(throughOther.ids, [tree.nodes[setTwo].id]);
const oracle = Object.values(tree.nodes).find(node => (node.stats ?? []).some(line => /allocated without being connected/i.test(line)));
const druidStart = index.classStart(11);
const druidNode = [...index.neighbours(druidStart)].map(hash => tree.nodes[hash]).find(node => !node.ascendancyId);
const far = Object.values(tree.nodes).find(node => !node.ascendancyId && !node.classStartIndex && node.id && Math.hypot(node.x, node.y) > 8000);
const druid = { ...example, classIndex: 11, ascendancyId: 'Druid1', passives: [passive(druidNode.id), passive(oracle.id), passive(far.id)] };
assert.equal(checkConnected(druid, index).status, 'pending', 'A tree with unconnected nodes allowed by a passive is pending, never a guess');
assert.equal(checkConnected({ ...example, classIndex: null, ascendancyId: null }, index).status, 'pending');

// The five sample builds: one valid, and four that each fail one check for a known reason.
const sample = name => runChecks(buildFromBuildFile(readBuildFile(fixture(name)), index), index, budget);
const expectOnly = (name, id, wanted, pattern) => {
  const result = sample(name);
  assert.equal(result.ok, false, `${name} does not pass`);
  for (const check of result.checks) {
    plain(check.message);
    const expected = check.id === id ? wanted : (id === 'class' && check.id === 'connected' ? 'pending' : 'pass');
    assert.equal(check.status, expected, `${name}: ${check.id} is ${expected} (${check.message})`);
  }
  assert.match(result.checks.find(check => check.id === id).message, pattern, `${name} says why`);
};
assert.ok(sample('acolyte-of-chayula-poe-ninja.build').ok, 'The valid sample passes every check');
expectOnly('over-budget.build', 'budget', 'fail', /Passive points: 124 of 123\..*This build spends 1 passive point too many\./);
expectOnly('not-connected.build', 'connected', 'fail', /1 passive does not connect back to the Monk start: Mace Stun Buildup\./);
assert.match(sample('wrong-ascendancy.build').checks[3].message, /waits until the class and ascendancy match/, 'A class mismatch does not bury its reason under a list of loose passives');
expectOnly('wrong-ascendancy.build', 'class', 'fail', /This build says Disciple of Varashta \(Sorceress\), but its tree grows from the Shadow and Monk start, not the Sorceress start\. Its passives were picked for a different class\./);
expectOnly('unknown-id.build', 'ids', 'pending', /so it stays pending: lightning_damage999_/);
assert.ok(sample('unknown-id.build').unchecked.includes('lightning_damage999_'), 'The unknown id is listed as unchecked');

// The game module wires the checks.
assert.equal(POE2_GAME_MODULE.getMetadata().id, 'poe2');
assert.equal(POE2_GAME_MODULE.getMetadata().productName, 'The Wayfinder');
assert.equal(POE2_GAME_MODULE.explainRecommendation(example).pending, true, 'Without data the module says pending');
const module = createPoe2Module({ tree, budget });
assert.equal(module.getMetadata().treeVersion, '1.0.0');
assert.equal(module.explainRecommendation(buildFromBuildFile(readBuildFile(fixture('wrong-ascendancy.build')), index)).ok, false);
assert.equal(module.normaliseCharacter(acolyte()).ascendancyName, 'Acolyte of Chayula');

console.log('POE2_CHECKS=PASS ids, class and ascendancy, budget and connections pass and fail; five sample builds give the expected results');
