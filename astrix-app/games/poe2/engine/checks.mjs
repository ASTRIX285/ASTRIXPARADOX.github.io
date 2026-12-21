/**
 * The Wayfinder's four build checks, run against the pinned tree data:
 *   1. every passive id exists in GGG's tree export
 *   2. the class and ascendancy match the tree
 *   3. the points fit the budget (data/point-budget.json)
 *   4. every allocated node connects back to the class start
 * Each check returns { id, status: pass | fail | pending, title, message, ids } with a plain message
 * a player understands. Pure, no network.
 */
import { QUEST_PASSIVE } from './tree-index.mjs';

const list = items => items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const shortList = (items, limit = 6) => items.length > limit ? `${items.slice(0, limit).join(', ')} and ${items.length - limit} more` : list(items);

/** The passives the tree data knows, with their nodes. */
function knownPassives(build, index) {
  return build.passives.filter(passive => passive.hash != null && index.node(passive.hash)).map(passive => ({ ...passive, node: index.node(passive.hash) }));
}

export function checkIds(build, index) {
  const quest = [];
  const missing = [];
  for (const passive of build.passives) {
    if (passive.hash != null && index.node(passive.hash)) continue;
    const name = passive.id ?? `node ${passive.hash}`;
    if (passive.id && QUEST_PASSIVE.test(passive.id)) quest.push(name);
    else missing.push(name);
  }
  const badOverride = build.passives.filter(passive => passive.override && !index.override(passive.override.hash)).map(passive => passive.id ?? `node ${passive.hash}`);
  const total = build.passives.length - quest.length - missing.length;
  const questNote = quest.length ? ` ${plural(quest.length, 'quest reward')} ${quest.length === 1 ? 'is' : 'are'} not part of GGG's tree data, so ${quest.length === 1 ? 'it is' : 'they are'} left aside: ${shortList(quest)}.` : '';
  // Anything that does not check is pending, never a guess about what it might be.
  if (missing.length || badOverride.length) {
    const parts = [`${plural(total, 'passive')} ${total === 1 ? 'checks' : 'check'} against GGG's ${index.treeVersion} tree.`];
    if (missing.length) parts.push(`${plural(missing.length, 'passive')} ${missing.length === 1 ? 'is' : 'are'} not in it, so ${missing.length === 1 ? 'it stays' : 'they stay'} pending: ${shortList(missing)}. ${missing.length === 1 ? 'It may come' : 'They may come'} from a different patch.`);
    if (badOverride.length) parts.push(`${shortList(badOverride)} ${badOverride.length === 1 ? 'has a choice' : 'have choices'} the ${index.treeVersion} tree does not list, so ${badOverride.length === 1 ? 'it stays' : 'they stay'} pending.`);
    return { id: 'ids', status: 'pending', title: 'Every passive exists', message: `${parts.join(' ')}${questNote}`, ids: [...missing, ...badOverride], unchecked: [...quest, ...missing] };
  }
  if (!total && !quest.length) return { id: 'ids', status: 'pass', title: 'Every passive exists', message: 'No passives taken yet, so there is nothing to look up.', ids: [], unchecked: [] };
  return { id: 'ids', status: 'pass', title: 'Every passive exists', message: `All ${plural(total, 'passive')} ${total === 1 ? 'is' : 'are'} in GGG's ${index.treeVersion} tree.${questNote}`, ids: [], unchecked: quest };
}

/** Start nodes the main tree (not ascendancy, not weapon set) grows out of. */
function startsUsed(passives, index) {
  const starts = new Set();
  for (const passive of passives) {
    if (passive.node.ascendancyId) continue;
    for (const next of index.neighbours(passive.hash)) if (index.isClassStart(next)) starts.add(next);
  }
  return [...starts];
}

const startName = (hash, index) => `the ${list(index.startClasses(hash))} start`;

export function checkClass(build, index) {
  const passives = knownPassives(build, index);
  const problems = [];
  const ids = [];
  const ascName = build.ascendancyId ? index.ascendancyName(build.ascendancyId) ?? build.ascendancyId : null;
  let classIndex = build.classIndex;

  if (build.ascendancyId) {
    const owner = index.classOfAscendancy(build.ascendancyId);
    if (owner == null) return { id: 'class', status: 'fail', title: 'Class and ascendancy match', message: `${build.ascendancyId} is not an ascendancy in GGG's ${index.treeVersion} tree.`, ids: [build.ascendancyId] };
    if (classIndex != null && classIndex !== owner) {
      problems.push(`${ascName} is a ${index.className(owner)} ascendancy, but this tree is for the ${index.className(classIndex) ?? `class number ${classIndex}`}.`);
    }
    classIndex ??= owner;
  }
  if (classIndex != null && !index.className(classIndex)) {
    return { id: 'class', status: 'fail', title: 'Class and ascendancy match', message: `Class number ${classIndex} is not a class in GGG's ${index.treeVersion} tree.`, ids: [] };
  }

  const className = classIndex == null ? null : index.className(classIndex);
  const start = classIndex == null ? null : index.classStart(classIndex);
  const used = startsUsed(passives, index);
  if (start != null && used.length && !used.includes(start)) {
    const said = ascName ? `${ascName} (${className})` : className;
    problems.push(`This build says ${said}, but its tree grows from ${list(used.map(hash => startName(hash, index)))}, not the ${className} start. Its passives were picked for a different class.`);
  } else if (start != null && used.length > 1) {
    const others = used.filter(hash => hash !== start);
    problems.push(`The tree also grows from ${list(others.map(hash => startName(hash, index)))}, which a ${className} cannot reach.`);
  }

  // Ascendancy nodes must all be from the build's ascendancy, and be there.
  const ascendancyNodes = passives.filter(passive => passive.node.ascendancyId && !passive.node.isAscendancyStart);
  const foreign = ascendancyNodes.filter(passive => passive.node.ascendancyId !== build.ascendancyId);
  if (foreign.length) {
    const others = [...new Set(foreign.map(passive => index.ascendancyName(passive.node.ascendancyId) ?? passive.node.ascendancyId))];
    problems.push(build.ascendancyId
      ? `It takes ${plural(foreign.length, 'ascendancy passive')} from ${list(others)}, not ${ascName}.`
      : `It takes ${plural(foreign.length, 'ascendancy passive')} from ${list(others)} but names no ascendancy.`);
    ids.push(...foreign.map(passive => passive.id ?? String(passive.hash)));
  }
  if (build.ascendancyId && !ascendancyNodes.some(passive => passive.node.ascendancyId === build.ascendancyId)) {
    problems.push(`It names ${ascName} but takes none of its ascendancy passives.`);
  }

  // Class versions of start nodes, and nodes locked to one ascendancy.
  for (const passive of passives) {
    if (passive.override?.classIndex != null && classIndex != null && passive.override.classIndex !== classIndex) {
      problems.push(`${passive.id} is the ${index.className(passive.override.classIndex)} version of a start passive.`);
      ids.push(passive.id);
    }
    const lock = passive.node.unlockConstraint?.ascendancy;
    if (lock && lock !== build.ascendancyId) {
      problems.push(`${index.label(passive.hash)} needs the ${index.ascendancyName(lock) ?? lock} ascendancy.`);
      ids.push(passive.id ?? String(passive.hash));
    }
  }

  if (problems.length) return { id: 'class', status: 'fail', title: 'Class and ascendancy match', message: problems.join(' '), ids: [...new Set(ids)] };
  if (className == null) return { id: 'class', status: 'pending', title: 'Class and ascendancy match', message: 'This build names no class or ascendancy, so the class cannot be checked.', ids: [] };
  return { id: 'class', status: 'pass', title: 'Class and ascendancy match', message: ascName ? `${ascName} is a ${className} ascendancy, and the tree grows from the ${className} start.` : `The tree grows from the ${className} start. No ascendancy picked yet.`, ids: [] };
}

/** Points spent and points available. Free nodes and ascendancy starts cost nothing. */
export function countPoints(build, index, budget) {
  const passives = knownPassives(build, index).filter(passive => !passive.node.isFree && !passive.node.isAscendancyStart && !index.isClassStart(passive.hash));
  const ascendancy = passives.filter(passive => passive.node.ascendancyId);
  const tree = passives.filter(passive => !passive.node.ascendancyId);
  const granted = knownPassives(build, index).reduce((total, passive) => total + (passive.node.grantedPassivePoints ?? 0) + (passive.node.passivePointsGranted ?? 0), 0);
  const weaponConverters = knownPassives(build, index).filter(passive => passive.node.weaponPassivePointsGranted);
  const sets = Array.from({ length: budget.weaponSets }, (_, i) => tree.filter(passive => passive.weaponSet === i + 1).length);
  return {
    passive: { used: tree.filter(passive => !passive.weaponSet).length, available: budget.passive + granted },
    weaponSets: sets.map(used => ({ used, available: budget.perWeaponSet })),
    ascendancy: { used: ascendancy.length, available: budget.ascendancy },
    weaponConverters: weaponConverters.map(passive => passive.id ?? String(passive.hash)),
    outOfRange: tree.filter(passive => passive.weaponSet > budget.weaponSets).map(passive => passive.id ?? String(passive.hash))
  };
}

export function checkBudget(build, index, budget) {
  const points = countPoints(build, index, budget);
  const lines = [
    `Passive points: ${points.passive.used} of ${points.passive.available}.`,
    ...points.weaponSets.map((set, i) => `Weapon set ${i + 1}: ${set.used} of ${set.available}.`),
    `Ascendancy points: ${points.ascendancy.used} of ${points.ascendancy.available}.`
  ];
  const over = [];
  if (points.passive.used > points.passive.available) over.push(`${points.passive.used - points.passive.available} passive ${points.passive.used - points.passive.available === 1 ? 'point' : 'points'} too many`);
  points.weaponSets.forEach((set, i) => { if (set.used > set.available) over.push(`${set.used - set.available} too many on weapon set ${i + 1}`); });
  if (points.ascendancy.used > points.ascendancy.available) over.push(`${points.ascendancy.used - points.ascendancy.available} ascendancy ${points.ascendancy.used - points.ascendancy.available === 1 ? 'point' : 'points'} too many`);
  if (points.outOfRange.length) over.push(`weapon set numbers the tree does not have on ${shortList(points.outOfRange)}`);
  const message = lines.join(' ');
  if (over.length) return { id: 'budget', status: 'fail', title: 'Points fit the budget', message: `${message} This build spends ${list(over)}.`, ids: points.outOfRange, points };
  if (points.weaponConverters.length) {
    return { id: 'budget', status: 'pending', title: 'Points fit the budget', message: `${message} ${shortList(points.weaponConverters)} turns passive points into weapon set points, and GGG's data does not say how they split between sets, so the weapon set totals cannot be checked yet.`, ids: points.weaponConverters, points };
  }
  return { id: 'budget', status: 'pass', title: 'Points fit the budget', message, ids: [], points };
}

export function checkConnected(build, index) {
  const passives = knownPassives(build, index);
  const classIndex = build.classIndex ?? (build.ascendancyId ? index.classOfAscendancy(build.ascendancyId) : null);
  const start = classIndex == null ? null : index.classStart(classIndex);
  if (start == null) return { id: 'connected', status: 'pending', title: 'Every node connects', message: 'With no class named, there is no start to trace the tree from.', ids: [] };

  const reached = new Set([start]);
  const walk = (seeds, allowed) => {
    const queue = [...seeds];
    while (queue.length) {
      const hash = queue.shift();
      for (const next of index.neighbours(hash)) if (allowed.has(next) && !reached.has(next)) { reached.add(next); queue.push(next); }
    }
  };
  const main = new Set(passives.filter(passive => !passive.node.ascendancyId && !passive.weaponSet).map(passive => passive.hash));
  walk([start], main);
  const mainReached = [...reached];
  const sets = [...new Set(passives.filter(passive => passive.weaponSet).map(passive => passive.weaponSet))];
  for (const set of sets) {
    // A weapon set grows from the main tree, never through the other set.
    const allowed = new Set(passives.filter(passive => !passive.node.ascendancyId && passive.weaponSet === set).map(passive => passive.hash));
    walk(mainReached, allowed);
  }
  const ascendancyStart = build.ascendancyId ? index.ascendancyStart(build.ascendancyId) : null;
  if (ascendancyStart != null) {
    reached.add(ascendancyStart);
    walk([ascendancyStart], new Set(passives.filter(passive => passive.node.ascendancyId === build.ascendancyId).map(passive => passive.hash)));
  }

  const unreached = passives.filter(passive => !reached.has(passive.hash) && !(passive.node.ascendancyId && passive.node.ascendancyId !== build.ascendancyId));
  // An unconnected notable with a recipe can come from an amulet anointment.
  const anointed = unreached.filter(passive => passive.node.isNotable && passive.node.recipe && !passive.weaponSet);
  const loose = unreached.filter(passive => !anointed.includes(passive));
  const anointNote = anointed.length ? ` ${shortList(anointed.map(passive => index.label(passive.hash)))} ${anointed.length === 1 ? 'has' : 'have'} no path, which only works through an amulet anointment.` : '';
  // Some passives (for example an Oracle notable) let nodes be taken without a path. The radius
  // those use is not in GGG's tree data, so such a tree cannot be traced yet.
  const unconnectedRule = passives.find(passive => (passive.node.stats ?? []).some(line => /allocated without being connected/i.test(line)));
  if (loose.length && unconnectedRule) {
    return { id: 'connected', status: 'pending', title: 'Every node connects', message: `${index.label(unconnectedRule.hash)} lets some passives be taken without a path, and GGG's tree data does not give the area it covers, so ${shortList(loose.map(passive => index.label(passive.hash)))} cannot be traced yet.${anointNote}`, ids: loose.map(passive => passive.id ?? String(passive.hash)) };
  }
  if (loose.length) {
    const names = loose.map(passive => index.label(passive.hash));
    return { id: 'connected', status: 'fail', title: 'Every node connects', message: `${plural(loose.length, 'passive')} ${loose.length === 1 ? 'does' : 'do'} not connect back to the ${index.className(classIndex)} start: ${shortList(names)}. In game, each passive needs a path of taken passives back to your start.`, ids: loose.map(passive => passive.id ?? String(passive.hash)) };
  }
  return { id: 'connected', status: 'pass', title: 'Every node connects', message: `Every passive connects back to the ${index.className(classIndex)} start.${anointNote}`, ids: [] };
}

/** All four checks. ok is true only when every check passes. */
export function runChecks(build, index, budget) {
  if (budget?.treeVersion && budget.treeVersion !== index.treeVersion) throw new TypeError(`The point budget is for tree ${budget.treeVersion}, not ${index.treeVersion}.`);
  const ids = checkIds(build, index);
  const classCheck = checkClass(build, index);
  // Connections are traced from the class start, so a class mismatch would only bury the real reason.
  const connected = classCheck.status === 'fail'
    ? { id: 'connected', status: 'pending', title: 'Every node connects', message: 'Connections are traced from the class start, so this waits until the class and ascendancy match.', ids: [] }
    : checkConnected(build, index);
  const checks = [ids, classCheck, checkBudget(build, index, budget), connected];
  return { ok: checks.every(check => check.status === 'pass'), checks, unchecked: ids.unchecked };
}
