/**
 * GGG's Build Planner file (*.build): JSON holding one Build object, version 1, marked
 * Experimental in GGG's File Formats docs (pathofexile.com/developer/docs/game, Build Planner).
 *
 * Build: name (required), author, link, description, ascendancy, passives, skills, inventory_slots.
 * A passive is an id string or { id, level_interval, weapon_set (0 to 2), additional_text }.
 * Skills and inventory slots belong to the player: they are checked for shape and passed through
 * as they are. Pure, no network, never touches the player's game folders.
 * Writing a .build file arrives with the export (PR 3).
 */

export const BUILD_FILE_FIELDS = Object.freeze(['name', 'author', 'link', 'description', 'ascendancy', 'passives', 'skills', 'inventory_slots']);
export const PASSIVE_FIELDS = Object.freeze(['id', 'level_interval', 'weapon_set', 'additional_text']);
export const MAX_BUILD_FILE = 2 * 1024 * 1024;
const MAX_PASSIVES = 2000;

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string';
const optionalText = value => value === undefined || value === null || isText(value);
const isInterval = value => value === undefined || value === null || (Number.isInteger(value) && value >= 0) || (Array.isArray(value) && value.length <= 2 && value.every(item => Number.isInteger(item) && item >= 0));

/**
 * A Build object from file text (or an already parsed object). Throws an Error with a plain reason
 * when it is not a Build Planner file. Fields GGG does not document are ignored and listed in notes.
 */
export function readBuildFile(input) {
  let build = input;
  if (typeof input === 'string' || input instanceof Uint8Array) {
    const text = typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input);
    if (text.length > MAX_BUILD_FILE) throw new Error('This file is too big to be a Build Planner file.');
    try { build = JSON.parse(text.replace(/^﻿/, '')); }
    catch { throw new Error('This file is not a Build Planner file: it is not valid JSON.'); }
  }
  if (!isObject(build)) throw new Error('This file is not a Build Planner file: it should hold one build.');
  if (!isText(build.name)) throw new Error('This Build Planner file has no build name, and GGG requires one.');
  for (const key of ['author', 'link', 'description', 'ascendancy']) if (!optionalText(build[key])) throw new Error(`The build's ${key} should be text.`);
  const notes = Object.keys(build).filter(key => !BUILD_FILE_FIELDS.includes(key)).map(key => `Ignored the field "${key}", which GGG's Build Planner does not read.`);

  const passives = [];
  if (build.passives != null) {
    if (!Array.isArray(build.passives)) throw new Error('The build\'s passives should be a list.');
    if (build.passives.length > MAX_PASSIVES) throw new Error('This build lists more passives than any tree can hold.');
    build.passives.forEach((entry, index) => {
      const where = `Passive ${index + 1}`;
      if (isText(entry)) { passives.push({ id: entry, weaponSet: 0, text: null }); return; }
      if (!isObject(entry) || !isText(entry.id) || !entry.id) throw new Error(`${where} has no passive id.`);
      if (entry.weapon_set != null && !(Number.isInteger(entry.weapon_set) && entry.weapon_set >= 0 && entry.weapon_set <= 2)) throw new Error(`${where} (${entry.id}) has weapon set ${JSON.stringify(entry.weapon_set)}. GGG allows 0, 1 or 2.`);
      if (!optionalText(entry.additional_text)) throw new Error(`${where} (${entry.id}) has hover text that is not text.`);
      if (!isInterval(entry.level_interval)) throw new Error(`${where} (${entry.id}) has a level range GGG's format does not allow.`);
      for (const key of Object.keys(entry)) if (!PASSIVE_FIELDS.includes(key)) notes.push(`Ignored the field "${key}" on passive ${entry.id}.`);
      const passive = { id: entry.id, weaponSet: entry.weapon_set ?? 0, text: entry.additional_text ?? null };
      if (entry.level_interval != null) passive.levelInterval = entry.level_interval;
      passives.push(passive);
    });
  }

  const passThrough = (key, label, valid) => {
    if (build[key] == null) return [];
    if (!Array.isArray(build[key])) throw new Error(`The build's ${label} should be a list.`);
    build[key].forEach((entry, index) => { if (!valid(entry)) throw new Error(`${label[0].toUpperCase()}${label.slice(1)} entry ${index + 1} is not in GGG's format.`); });
    return structuredClone(build[key]);
  };
  const skills = passThrough('skills', 'skills', entry => isText(entry) || (isObject(entry) && isText(entry.id)));
  const inventorySlots = passThrough('inventory_slots', 'inventory slots', entry => isObject(entry) && isText(entry.inventory_id));

  return {
    name: build.name,
    author: build.author ?? null,
    link: build.link ?? null,
    description: build.description ?? null,
    ascendancy: build.ascendancy ?? null,
    passives,
    skills,
    inventorySlots,
    notes
  };
}
