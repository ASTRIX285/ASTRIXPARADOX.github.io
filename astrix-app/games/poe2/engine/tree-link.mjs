/**
 * GGG's official passive tree link, version 7 (PoE2), as documented in GGG's developer docs
 * (pathofexile.com/developer/docs/reference, Passive Skill Tree URLs).
 *
 * base64url, then: uint32 version, uint8 class, uint8 ascendancy, uint16 count, and per node a
 * uint16 hash and uint16 flags, then a uint8 weapon set when flag bit 1 is set and a uint16 skill
 * override when flag bit 2 is set. Numbers are big endian.
 *
 * Like The Forge's DIM link reader: several input forms, strict checks, and a plain reason when
 * something is wrong. Pure, no network.
 */

export const TREE_LINK_VERSION = 7;
export const TREE_LINK_HOSTS = Object.freeze(['pathofexile2.com', 'www.pathofexile2.com']);
export const TREE_LINK_PATH = '/game/passive-skill-tree/';
export const FLAG_WEAPON_SET = 0b01;
export const FLAG_OVERRIDE = 0b10;
const MAX_INPUT = 20000;
const CODE = /^[A-Za-z0-9_-]+={0,2}$/;

function codeFrom(input) {
  const text = String(input ?? '').trim();
  if (!text) throw new Error('Paste an official passive tree link or its code.');
  if (text.length > MAX_INPUT) throw new Error('This tree link is too long to be a passive tree.');
  if (CODE.test(text)) return text;
  let url;
  try { url = new URL(/^(?:www\.)?pathofexile2\.com\//i.test(text) ? `https://${text}` : text); }
  catch { throw new Error('Paste an official passive tree link from pathofexile2.com, or its code.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Paste a valid https link from pathofexile2.com.');
  if (!TREE_LINK_HOSTS.includes(url.hostname.toLowerCase())) throw new Error('That link is not from pathofexile2.com. Paste an official passive tree link.');
  if (!url.pathname.startsWith(TREE_LINK_PATH)) throw new Error('That pathofexile2.com link is not a passive tree link.');
  const parts = url.pathname.slice(TREE_LINK_PATH.length).split('/').filter(Boolean);
  const code = parts.at(-1);
  if (!code || !CODE.test(code)) throw new Error('This passive tree link has no tree code in it.');
  return code;
}

function bytesFrom(code) {
  const base64 = code.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  let binary;
  try { binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)); }
  catch { throw new Error('This tree code could not be read. Copy the whole link again.'); }
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

/**
 * The raw contents of a tree link. Throws an Error with a plain reason when the link is not a
 * version 7 tree. The class and ascendancy are the numbers in the link; game names come from the tree data.
 */
export function decodeTreeLink(input) {
  const bytes = bytesFrom(codeFrom(input));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  const need = (count, what) => {
    if (offset + count > bytes.length) throw new Error(`This tree link is cut short (it ends before ${what}). Copy the whole link again.`);
  };
  need(4, 'the version');
  const version = view.getUint32(offset); offset += 4;
  if (version !== TREE_LINK_VERSION) throw new Error(`This tree link is version ${version}. The Wayfinder reads Path of Exile 2 links, which are version ${TREE_LINK_VERSION}.`);
  need(4, 'the class');
  const classIndex = view.getUint8(offset); offset += 1;
  const ascendancyIndex = view.getUint8(offset); offset += 1;
  const count = view.getUint16(offset); offset += 2;
  const nodes = [];
  for (let i = 0; i < count; i += 1) {
    need(4, `node ${i + 1} of ${count}`);
    const hash = view.getUint16(offset); offset += 2;
    const flags = view.getUint16(offset); offset += 2;
    let weaponSet = null;
    let override = null;
    if (flags & FLAG_WEAPON_SET) { need(1, `the weapon set of node ${i + 1}`); weaponSet = view.getUint8(offset); offset += 1; }
    if (flags & FLAG_OVERRIDE) { need(2, `the choice on node ${i + 1}`); override = view.getUint16(offset); offset += 2; }
    nodes.push({ hash, flags, weaponSet, override });
  }
  if (offset !== bytes.length) throw new Error(`This tree link has ${bytes.length - offset} extra bytes after its last node, so it is not a tree GGG wrote.`);
  return { version, classIndex, ascendancyIndex, nodes };
}

/** The base64url code for a tree (the inverse of decodeTreeLink), with GGG's padding. */
export function encodeTreeLink({ classIndex, ascendancyIndex = 0, nodes = [] }) {
  const size = 8 + nodes.reduce((total, node) => total + 4 + (node.weaponSet != null ? 1 : 0) + (node.override != null ? 2 : 0), 0);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  view.setUint32(offset, TREE_LINK_VERSION); offset += 4;
  view.setUint8(offset, classIndex); offset += 1;
  view.setUint8(offset, ascendancyIndex); offset += 1;
  view.setUint16(offset, nodes.length); offset += 2;
  for (const node of nodes) {
    const flags = (node.weaponSet != null ? FLAG_WEAPON_SET : 0) | (node.override != null ? FLAG_OVERRIDE : 0);
    view.setUint16(offset, node.hash); offset += 2;
    view.setUint16(offset, flags); offset += 2;
    if (node.weaponSet != null) { view.setUint8(offset, node.weaponSet); offset += 1; }
    if (node.override != null) { view.setUint16(offset, node.override); offset += 2; }
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_');
}
