/**
 * The Wayfinder's one build shape. Both ways in (an official tree link and a .build file) turn into
 * it, the checks read it, and the .build download (PR 3) will write from it.
 *
 * core/build-format/build.mjs was looked at first and not reused: it is a slot and item build that
 * requires a platform and lower case hyphen ids, while a PoE2 build is a set of tree nodes with weapon
 * sets and choices, keyed by GGG's own ids (for example dexterity12_ or AscendancyMonk3Start).
 * Changing it would change WorkBench's share strings, so this shape lives with the game instead.
 */
import { QUEST_PASSIVE } from './tree-index.mjs';

export const POE2_BUILD_FORMAT = 'astrix-poe2-build';
export const POE2_BUILD_FORMAT_VERSION = 1;
export const POE2_BUILD_KEYS = Object.freeze(['format', 'formatVersion', 'game', 'treeVersion', 'source', 'name', 'classIndex', 'ascendancyId', 'linkAscendancy', 'passives', 'skills', 'inventorySlots', 'notes']);
export const POE2_PASSIVE_KEYS = Object.freeze(['id', 'hash', 'weaponSet', 'override', 'text']);

/** Hover text for an attribute pick, so the choice reaches the game's Build Planner. */
export const attributeText = name => `Allocate ${name}`;
const ATTRIBUTE_TEXT = /^Allocate (Strength|Dexterity|Intelligence)\b/;

function emptyBuild(index, source) {
  return {
    format: POE2_BUILD_FORMAT,
    formatVersion: POE2_BUILD_FORMAT_VERSION,
    game: 'poe2',
    treeVersion: index.treeVersion,
    source,
    name: '',
    classIndex: null,
    ascendancyId: null,
    linkAscendancy: null,
    passives: [],
    skills: [],
    inventorySlots: [],
    notes: []
  };
}

function overrideRecord(index, hash) {
  const override = index.override(hash);
  return { hash, id: override?.id ?? null, name: override?.name ?? null };
}

function addPassive(build, passive) {
  const key = passive.hash ?? passive.id;
  if (build.passives.some(existing => (existing.hash ?? existing.id) === key && existing.weaponSet === passive.weaponSet)) {
    build.notes.push(`${passive.id ?? passive.hash} was listed twice, so it is counted once.`);
    return;
  }
  build.passives.push(passive);
}

/** The build in a decoded tree link (engine/tree-link.mjs decodeTreeLink). */
export function buildFromTreeLink(decoded, index) {
  const build = emptyBuild(index, 'tree-link');
  build.classIndex = decoded.classIndex;
  build.linkAscendancy = decoded.ascendancyIndex;
  for (const node of decoded.nodes) {
    const record = index.node(node.hash);
    addPassive(build, {
      id: record?.id ?? null,
      hash: node.hash,
      weaponSet: node.weaponSet ?? 0,
      override: node.override == null ? null : overrideRecord(index, node.override),
      text: null
    });
  }
  // The link's ascendancy number is not mapped to a name in GGG's docs, so the ascendancy is read
  // from the ascendancy nodes the tree has taken.
  const ascendancies = [...new Set(build.passives.map(passive => index.node(passive.hash)?.ascendancyId).filter(Boolean))];
  if (ascendancies.length === 1) build.ascendancyId = ascendancies[0];
  return build;
}

/** The build in a .build file already read by engine/build-file.mjs readBuildFile. */
export function buildFromBuildFile(file, index) {
  const build = emptyBuild(index, 'build-file');
  build.name = file.name;
  build.ascendancyId = file.ascendancy;
  build.classIndex = file.ascendancy ? index.classOfAscendancy(file.ascendancy) : null;
  build.skills = structuredClone(file.skills);
  build.inventorySlots = structuredClone(file.inventorySlots);
  build.notes.push(...file.notes);
  for (const entry of file.passives) {
    let hash = index.hashOf(entry.id);
    let override = null;
    if (hash == null && !QUEST_PASSIVE.test(entry.id)) {
      // A class's own version of a start node is written with the class version's id.
      const overrideHash = index.overrideHashOf(entry.id);
      const pair = overrideHash == null ? null : index.classOverride(overrideHash);
      if (pair) { hash = pair.node; override = { ...overrideRecord(index, overrideHash), classIndex: pair.classIndex }; }
    }
    const node = hash == null ? null : index.node(hash);
    const pick = node?.isGenericAttribute && entry.text ? ATTRIBUTE_TEXT.exec(entry.text) : null;
    if (pick && !override) override = overrideRecord(index, index.attributeOverride(pick[1]));
    addPassive(build, { id: entry.id, hash, weaponSet: entry.weaponSet ?? 0, override, text: entry.text ?? null });
  }
  return build;
}
