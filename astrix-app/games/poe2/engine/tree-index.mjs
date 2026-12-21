/**
 * Lookups over The Wayfinder's tree data (data/tree-<tag>.json, built by tools/build-poe2-tree.mjs).
 * Pure: the caller loads the JSON and passes it in.
 */

/** Ids GGG's .build files can carry that are quest rewards, not tree nodes. */
export const QUEST_PASSIVE = /^QuestFlagReward/;

export function createTreeIndex(tree) {
  if (!tree || typeof tree !== 'object' || !tree.nodes || !Array.isArray(tree.classes)) throw new TypeError('The passive tree data is not loaded.');
  const byHash = new Map();
  const byId = new Map();
  for (const [key, node] of Object.entries(tree.nodes)) {
    const hash = Number(key);
    byHash.set(hash, node);
    if (node.id) byId.set(node.id, hash);
  }
  const overrideByHash = new Map();
  const overrideById = new Map();
  for (const [key, override] of Object.entries(tree.skillOverrides ?? {})) {
    overrideByHash.set(Number(key), override);
    if (override.id) overrideById.set(override.id, Number(key));
  }

  // Links in both directions. The tree root is not a node a player can take.
  const adjacency = new Map();
  const link = (a, b) => {
    if (!byHash.has(a) || !byHash.has(b)) return;
    if (!adjacency.has(a)) adjacency.set(a, new Set());
    if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a).add(b);
    adjacency.get(b).add(a);
  };
  for (const [hash, node] of byHash) for (const to of node.out ?? []) link(hash, to);

  const classStart = new Map();
  for (const [hash, node] of byHash) for (const index of node.classStartIndex ?? []) classStart.set(index, hash);
  const ascendancyClass = new Map();
  const ascendancyName = new Map();
  for (const entry of tree.classes) for (const ascendancy of entry.ascendancies) {
    ascendancyClass.set(ascendancy.id, entry.index);
    ascendancyName.set(ascendancy.id, ascendancy.name);
  }
  const ascendancyStart = new Map();
  for (const [hash, node] of byHash) if (node.isAscendancyStart && node.ascendancyId) ascendancyStart.set(node.ascendancyId, hash);

  // Class override pairs: base node hash to the class's own version of it, and back.
  const classOverrideOf = new Map();
  for (const entry of tree.classes) for (const [node, override] of Object.entries(entry.overridePairs ?? {})) {
    classOverrideOf.set(Number(override), { classIndex: entry.index, node: Number(node) });
  }

  // The three attribute choices an Attribute node can take (+5 Strength, Dexterity or Intelligence).
  const attributeOverride = new Map();
  for (const [hash, override] of overrideByHash) {
    const granted = ['Strength', 'Dexterity', 'Intelligence'].filter(name => typeof override[`granted${name}`] === 'number');
    if (granted.length === 1 && override.name === granted[0]) attributeOverride.set(granted[0], hash);
  }

  const className = index => tree.classes[index]?.name ?? null;
  const startClasses = hash => (byHash.get(hash)?.classStartIndex ?? []).map(className).filter(Boolean);

  return Object.freeze({
    treeVersion: tree.treeVersion,
    tree,
    node: hash => byHash.get(hash) ?? null,
    hashOf: id => byId.get(id) ?? null,
    override: hash => overrideByHash.get(hash) ?? null,
    overrideHashOf: id => overrideById.get(id) ?? null,
    classOverride: overrideHash => classOverrideOf.get(overrideHash) ?? null,
    attributeOverride: name => attributeOverride.get(name) ?? null,
    /** The attribute an override picks (Strength, Dexterity or Intelligence), or null. */
    attributeOf: overrideHash => [...attributeOverride].find(([, hash]) => hash === overrideHash)?.[0] ?? null,
    neighbours: hash => adjacency.get(hash) ?? new Set(),
    classStart: index => classStart.get(index) ?? null,
    isClassStart: hash => Boolean(byHash.get(hash)?.classStartIndex),
    className,
    classOfAscendancy: id => ascendancyClass.has(id) ? ascendancyClass.get(id) : null,
    ascendancyName: id => ascendancyName.get(id) ?? null,
    ascendancyStart: id => ascendancyStart.get(id) ?? null,
    startClasses,
    /** A node's name for players: its name, else its id, else its hash. */
    label: hash => {
      const node = byHash.get(hash);
      return node?.name || node?.id || String(hash);
    }
  });
}
