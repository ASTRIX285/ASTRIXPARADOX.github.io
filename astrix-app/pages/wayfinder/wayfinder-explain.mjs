/**
 * The Wayfinder's plain words explanation of a build, drawn only from the tree export:
 * node names, GGG's own stat lines, keystone and notable flags, and the attribute values each node
 * grants. Nothing here is calculated beyond counting and adding what the data states. No damage
 * numbers, no guesses. Pure, no DOM, no network.
 */

/**
 * GGG's stat text marks keywords as [Key] or [Key|Shown], and styled words as <style>{Words}.
 * Players read the shown words.
 */
export const plainStat = line => String(line ?? '')
  .replace(/<[a-z]+>\{([^}]*)\}/gi, '$1')
  .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
  .replace(/\[([^\]]+)\]/g, '$1');

const ATTRIBUTES = Object.freeze(['Strength', 'Dexterity', 'Intelligence']);

const describe = (index, passive) => {
  const node = index.node(passive.hash);
  const choice = passive.override ? index.override(passive.override.hash) : null;
  const source = choice ?? node;
  return {
    hash: passive.hash,
    id: passive.id ?? node?.id ?? null,
    name: source?.name || node?.name || passive.id || String(passive.hash),
    stats: (source?.stats ?? []).map(plainStat),
    weaponSet: passive.weaponSet ?? 0
  };
};

/**
 * What a build takes, grouped the way a player reads a tree.
 * @returns {{ heading, summary: string[], keystones, ascendancy, notables, attributes, jewelSockets, notes: string[] }}
 */
export function explainBuild(build, index) {
  const known = build.passives.filter(passive => passive.hash != null && index.node(passive.hash));
  const nodeOf = passive => index.node(passive.hash);
  const className = build.classIndex == null ? null : index.className(build.classIndex);
  const ascendancyClass = build.ascendancyId ? index.classOfAscendancy(build.ascendancyId) : null;
  const ascendancyName = build.ascendancyId ? index.ascendancyName(build.ascendancyId) : null;
  const shownClass = className ?? (ascendancyClass == null ? null : index.className(ascendancyClass));

  const heading = ascendancyName && shownClass ? `${ascendancyName}, ${shownClass}`
    : shownClass ? shownClass
    : 'No class named';

  const taken = known.filter(passive => {
    const node = nodeOf(passive);
    return !node.isFree && !node.isAscendancyStart && !index.isClassStart(passive.hash);
  });
  const mainTree = taken.filter(passive => !nodeOf(passive).ascendancyId);
  const ascendancyTaken = taken.filter(passive => nodeOf(passive).ascendancyId);
  const setCount = set => mainTree.filter(passive => passive.weaponSet === set).length;

  const summary = [];
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  summary.push(`${plural(mainTree.filter(passive => !passive.weaponSet).length, 'passive')} on the main tree.`);
  const sets = [1, 2].map(set => setCount(set));
  if (sets.some(Boolean)) summary.push(`${sets[0]} on weapon set 1 and ${sets[1]} on weapon set 2.`);
  // Ascendancy passives are named by the ascendancy they belong to in the tree data, not by the
  // ascendancy the build says, so a mislabelled build reads true.
  const takenFrom = [...new Set(ascendancyTaken.map(passive => nodeOf(passive).ascendancyId))];
  for (const id of takenFrom) {
    const name = index.ascendancyName(id) ?? id;
    summary.push(`${plural(ascendancyTaken.filter(passive => nodeOf(passive).ascendancyId === id).length, 'ascendancy passive')} from ${name}.`);
  }
  if (ascendancyName && !takenFrom.includes(build.ascendancyId)) summary.push(`No ${ascendancyName} passives taken yet.`);

  const keystones = taken.filter(passive => nodeOf(passive).isKeystone).map(passive => describe(index, passive));
  const ascendancy = ascendancyTaken.filter(passive => nodeOf(passive).isNotable).map(passive => ({ ...describe(index, passive), ascendancy: index.ascendancyName(nodeOf(passive).ascendancyId) ?? nodeOf(passive).ascendancyId }));
  const ascendancyGroup = takenFrom.length === 1 ? (index.ascendancyName(takenFrom[0]) ?? takenFrom[0]) : null;
  const notables = mainTree.filter(passive => nodeOf(passive).isNotable && !nodeOf(passive).isKeystone).map(passive => describe(index, passive))
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

  // Attributes: the values GGG's data gives each taken node, or the pick made on an Attribute node.
  const attributes = { Strength: 0, Dexterity: 0, Intelligence: 0, unpicked: 0 };
  for (const passive of taken) {
    const node = nodeOf(passive);
    const choice = passive.override ? index.override(passive.override.hash) : null;
    if (node.isGenericAttribute && !choice) { attributes.unpicked += 1; continue; }
    const source = choice ?? node;
    for (const name of ATTRIBUTES) attributes[name] += Number(source[`granted${name}`] ?? 0);
  }

  const jewelSockets = taken.filter(passive => nodeOf(passive).isJewelSocket).length;
  const notes = [...(build.notes ?? [])];
  if (jewelSockets) notes.push(`${plural(jewelSockets, 'jewel socket')} taken. The Wayfinder reads the tree only, so what sits in ${jewelSockets === 1 ? 'it' : 'them'} is not shown.`);
  if (attributes.unpicked) notes.push(`${plural(attributes.unpicked, 'Attribute passive')} ${attributes.unpicked === 1 ? 'has' : 'have'} no Strength, Dexterity or Intelligence pick saved, so ${attributes.unpicked === 1 ? 'it is' : 'they are'} left out of the attribute totals.`);
  return { heading, className: shownClass, ascendancyName, ascendancyGroup, summary, keystones, ascendancy, notables, attributes, jewelSockets, notes };
}

/** One sentence for the top of the results: what the four checks say together. */
export function verdict(result) {
  const failed = result.checks.filter(check => check.status === 'fail');
  const pending = result.checks.filter(check => check.status === 'pending');
  if (result.ok) return { tone: 'pass', title: 'All four checks pass', text: 'Every passive is real, the class fits, the points fit and the tree is connected.' };
  if (failed.length) return {
    tone: 'fail',
    title: failed.length === 1 ? 'One check fails' : `${failed.length} checks fail`,
    text: `${failed.map(check => check.title).join(' and ')}: the reason is under ${failed.length === 1 ? 'that check' : 'each check'}. Fix ${failed.length === 1 ? 'it' : 'them'} in the passive tree and check again.`
  };
  return { tone: 'pending', title: pending.length === 1 ? 'One check is pending' : `${pending.length} checks are pending`, text: 'Nothing fails, but part of this build cannot be checked against GGG\'s data yet. The reason is under each pending check.' };
}
