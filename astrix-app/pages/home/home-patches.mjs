// Guardian Home patch notes panels (13 Dec 2026, Miguel).
//   Left: our own patch notes for The Forge (astrix-app/data/astrix-patch-notes.json), newest first.
//   Right: Bungie's latest Destiny 2 updates from Patch Watch (astrix-app/data/patch-watch/latest.json): title,
//   date, the areas the notes cover and a link to the full notes on Bungie.net. Nothing is rewritten or guessed.
// Both are small static files read after the stats are on screen. If one cannot load, its panel says so.
const OUR_NOTES_URL='/astrix-app/data/astrix-patch-notes.json';
const BUNGIE_NOTES_URL='/astrix-app/data/patch-watch/latest.json';
export const OUR_NOTES_SHOWN=4,BUNGIE_PATCHES_SHOWN=3,AREAS_SHOWN=4;

const byId=id=>document.getElementById(id);
function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
export function dateLabel(value){
  const time=Date.parse(value);
  return Number.isFinite(time)?new Date(time).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'';
}
// Bungie's article link, only when it is on bungie.net.
export function bungieLink(link){
  try{const url=new URL(link);return url.protocol==='https:'&&/(^|\.)bungie\.net$/.test(url.hostname)?url.href:null;}catch{return null;}
}
export function noteTotal(counts){
  return ['action','check','notTracked','info'].reduce((sum,key)=>sum+(Number.isFinite(counts?.[key])?counts[key]:0),0);
}
async function readJson(url){
  const response=await fetch(url,{cache:'no-cache',headers:{Accept:'application/json'}});
  if(!response.ok)throw new Error(String(response.status));
  return response.json();
}
// data-state says when a list is filled: ready, or unavailable when its file could not load.
function unavailable(list,text){if(!list)return;list.replaceChildren(el('li','home-notes-empty',text));list.dataset.state='unavailable';}

export function renderOurNotes(data,list=byId('homeOurNotesList')){
  if(!list)return;
  const notes=(Array.isArray(data?.notes)?data.notes:[]).filter(note=>note?.title&&Array.isArray(note.changes)&&note.changes.length).slice(0,OUR_NOTES_SHOWN);
  if(!notes.length){list.replaceChildren(el('li','home-notes-empty','Our first patch notes are on the way.'));list.dataset.state='ready';return;}
  list.replaceChildren(...notes.map(note=>{
    const item=el('li','home-note');
    const head=el('div','home-note-head');head.append(el('strong','home-note-title',note.title),el('time','home-note-date',dateLabel(note.date)));
    head.lastChild.dateTime=String(note.date||'');
    const changes=el('ul','home-note-changes');changes.append(...note.changes.map(text=>el('li',null,String(text))));
    item.append(head,changes);
    return item;
  }));
  list.dataset.state='ready';
}
export function renderBungieNotes(data,list=byId('homeBungieNotesList')){
  if(!list)return;
  const patches=(Array.isArray(data?.patches)?data.patches:[]).filter(patch=>patch?.title).slice(0,BUNGIE_PATCHES_SHOWN);
  if(!patches.length){list.replaceChildren(el('li','home-notes-empty','No Destiny 2 update notes yet.'));list.dataset.state='ready';return;}
  list.replaceChildren(...patches.map(patch=>{
    const item=el('li','home-note');
    const head=el('div','home-note-head');head.append(el('strong','home-note-title',patch.title),el('time','home-note-date',dateLabel(patch.date)));
    head.lastChild.dateTime=String(patch.date||'');
    item.append(head);
    const total=noteTotal(patch.counts);
    const areas=(Array.isArray(patch.sections)?patch.sections:[]).map(section=>section?.name).filter(Boolean).slice(0,AREAS_SHOWN);
    if(total)item.append(el('p','home-note-line',`${total} ${total===1?'note':'notes'}${areas.length?` covering ${areas.join(', ')}`:''}.`));
    const link=bungieLink(patch.link);
    if(link){const a=el('a','home-note-link','Read the full notes on Bungie.net');a.href=link;a.target='_blank';a.rel='noopener';item.append(a);}
    return item;
  }));
  list.dataset.state='ready';
}
export async function showPatchNotes(){
  const ours=byId('homeOurNotes'),bungie=byId('homeBungieNotes');
  if(ours)ours.hidden=false;if(bungie)bungie.hidden=false;
  await Promise.all([
    readJson(OUR_NOTES_URL).then(data=>renderOurNotes(data),()=>unavailable(byId('homeOurNotesList'),'Our patch notes could not load. Refresh to try again.')),
    readJson(BUNGIE_NOTES_URL).then(data=>renderBungieNotes(data),()=>unavailable(byId('homeBungieNotesList'),"Bungie's update notes could not load. Refresh to try again."))
  ]);
}
