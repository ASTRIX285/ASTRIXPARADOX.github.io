/**
 * The Path of Exile 2 game module (The Wayfinder).
 *
 * Translates PoE2 concepts into the generic ASTRIX PARADOX platform contract
 * (platform/contracts/game-module.mjs). It holds no game values of its own: every node, class and
 * ascendancy comes from GGG's official tree export (data/tree-<tag>.json, pinned tag) and every
 * build from the player's own tree link or .build file. Anything not checked is pending.
 */
import { createTreeIndex } from './engine/tree-index.mjs';
import { runChecks } from './engine/checks.mjs';

export const POE2_CONCEPTS = Object.freeze({
  passiveNode: 'passive-modifier',
  ascendancyNode: 'passive-modifier',
  skill: 'ability',
  inventorySlot: 'equipment'
});

const pending = reason => ({ pending: true, reason });

/**
 * @param {object} data  { tree, budget } from data/. May be absent; lookups then return pending.
 */
export function createPoe2Module(data = null) {
  const index = data?.tree ? createTreeIndex(data.tree) : null;
  const budget = data?.budget ?? null;
  const needTree = what => pending(`${what} needs GGG's passive tree data, which is not loaded.`);

  return Object.freeze({
    getMetadata() {
      return {
        id: 'poe2',
        name: 'Path of Exile 2',
        productName: 'The Wayfinder',
        version: '0.1.0',
        treeVersion: index?.treeVersion ?? null,
        concepts: POE2_CONCEPTS
      };
    },

    normalisePlayer(build) {
      return { gameId: 'poe2', identitySource: build?.source ?? 'none', accountLinked: false, buildCount: build ? 1 : 0 };
    },

    normaliseCharacter(build) {
      if (!index) return needTree('The class');
      if (!build) return pending('No build loaded.');
      return {
        classIndex: build.classIndex,
        className: build.classIndex == null ? null : index.className(build.classIndex),
        ascendancyId: build.ascendancyId,
        ascendancyName: build.ascendancyId ? index.ascendancyName(build.ascendancyId) : null
      };
    },

    normaliseEquipment(build) {
      return (build?.inventorySlots ?? []).map(slot => ({ slotId: slot.inventory_id, text: slot.additional_text ?? null, uniqueName: slot.unique_name ?? null }));
    },

    normaliseAbilities(build) {
      return (build?.skills ?? []).map(skill => typeof skill === 'string' ? { id: skill } : { id: skill.id, text: skill.additional_text ?? null });
    },

    normalisePassives(build) {
      if (!index) return needTree('Passives');
      return (build?.passives ?? []).map(passive => {
        const node = passive.hash == null ? null : index.node(passive.hash);
        if (!node) return { id: passive.id, ...pending(`${passive.id ?? passive.hash} is not in GGG's ${index.treeVersion} tree data.`) };
        return { id: node.id, hash: passive.hash, name: node.name, stats: node.stats ?? [], weaponSet: passive.weaponSet, ascendancyId: node.ascendancyId ?? null };
      });
    },

    normaliseEncounter() {
      return pending('The Wayfinder does not read encounters.');
    },

    /** The four checks, as plain sentences. */
    explainRecommendation(build) {
      if (!index || !budget) return needTree('Checking a build');
      return runChecks(build, index, budget);
    }
  });
}

export const POE2_GAME_MODULE = createPoe2Module();
