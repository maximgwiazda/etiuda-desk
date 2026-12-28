import { BASE_M, BASE_CATS, catalogCardId, keepBasesFrom, pack, rebuildBaseCards, savePack } from "./pack.js";
import { editionNameOf, storedCatalog } from "./catalog.js";
import { dropRestoredMark } from "./edition-marks.js";
import { dropNews } from "./revision-news.js";
import { intentIdAt, BASE_STORE } from "./intent-id.js";
import { CONTENT_LANGS, catalogLangs, intentFieldKey, INTENT_TEXT_FIELDS, INTENT_BLANK_CLEARS } from "./content-model.js";
import { normalizeCardIntents } from "./card-intent.js";
import { flagSha256 } from "./card-flag.js";
import { behindEdit, cardValue, keptOver, revOf, teamTextHash, wroteOver } from "./edit-over.js";
import { uid } from "./ids.js";
import { lyGet, lySet, ssGet, ssSet, ssDel } from "./storage.js";
import { catalogCountsLine, sayAfterLoad, toast } from "./ui-lang.js";
import { CAT_LABELS_BY_LANG } from "./icons.js";
import { catPackKey } from "./cat-set.js";
import { CARD_BOOL_FLAGS, cardFieldKey } from "./card-fields.js";
import { baseCard, splitPartsRaw } from "./card-model.js";
import { editionFieldKeys } from "./edition-changes.js";
import { v2AltLabel, v2BracketLines, v2CatKey, v2PlainMarker } from "./catalog-v2.js";

/* WHAT A PERSON MADE OUTLIVES THE CATALOG UNDER IT. A card still there keeps its edit, star, hide
   and place; an edit whose card is gone becomes an own card, carrying all three; a star on a card
   that is gone has nothing left to mark, and the desk is told how many went. */
const ID_LISTS=["favourites","hidden","cardOrder","removed"];
const CARRIED="eCarriedNow";
let bootKept=0;

function renameCard(from,to){
  const ov=pack.overrides||{};
  if(ov[from]!=null){ if(ov[to]==null) ov[to]=ov[from]; delete ov[from]; }
  [pack.unanswered||{}, pack.editOver||{}].forEach(q=>{
    if(q[from]!=null){ if(q[to]==null) q[to]=q[from]; delete q[from]; }
  });
  ID_LISTS.forEach(n=>{
    if(!Array.isArray(pack[n])) return;
    pack[n]=pack[n].map(x=>x===from?to:x).filter((x,i,a)=>a.indexOf(x)===i);
  });
  ["useCounts","useAt"].forEach(n=>{
    const o=pack[n];
    if(o && o[from]!=null){ if(o[to]==null) o[to]=o[from]; delete o[from]; }
  });
  const d=pack.dayIds, at=Array.isArray(d)?d.indexOf(from):-1;
  if(at>-1 && d.indexOf(to)<0) d[at]=to;
}
/* A 1.16.7 DESK KEYED A CARD "b:" + CATEGORY + ":" + TITLE, and tools/catalog-v2 mints the new id
   from the same two, the category becoming the shelf "t-" + key. So an old key names the one card
   with that exact title on that shelf; where there is not exactly one, nothing is guessed. */
function rekeyOldCards(list,alive){
  const byTitle=Object.create(null);
  list.forEach(m=>{ const k=String((m&&m.t)||"").trim(); (byTitle[k]=byTitle[k]||[]).push(m); });
  const held=new Set(Object.keys(pack.overrides||{}));
  ID_LISTS.forEach(n=>(pack[n]||[]).forEach(id=>held.add(id)));
  let n=0;
  held.forEach(id=>{
    const k=alive.has(id) ? null : /^b:([^:]*):([\s\S]*)$/.exec(String(id));
    if(!k) return;
    const hits=(byTitle[k[2].trim()]||[]).filter(m=>m.c===k[1]||m.c==="t-"+k[1]);
    if(hits.length!==1) return;
    renameCard(id,catalogCardId(hits[0]));
    n++;
  });
  return n;
}
/* The same conversion makes each category key the shelf "t-" + key, so a layer naming the old
   key follows it wherever the new catalog has that shelf and not the key. */
const CAT_MAPS=["catRoles","catIcons","catColors"];
function rekeyOldShelves(cats){
  const to=k=>(k && !cats[k] && cats["t-"+k]) ? "t-"+k : k;
  let n=0;
  const move=m=>{ if(m && m.c && to(m.c)!==m.c){ m.c=to(m.c); n++; } };
  (pack.custom||[]).forEach(move);
  Object.keys(pack.overrides||{}).forEach(id=>move(pack.overrides[id]));
  CAT_MAPS.concat(Object.keys(pack).filter(f=>f.startsWith("catLabels"))).forEach(name=>{
    const o=pack[name]||{};
    Object.keys(o).forEach(k=>{
      const k2=to(k);
      if(k2===k) return;
      if(o[k2]==null) o[k2]=o[k];
      delete o[k]; n++;
    });
  });
  if(Array.isArray(pack.removedCats)) pack.removedCats=pack.removedCats.map(to);
  try{
    const order=JSON.parse(lyGet("CatOrder")||"null");
    if(Array.isArray(order) && order.some(k=>to(k)!==k)) lySet("CatOrder",JSON.stringify(order.map(to)));
  }catch(e){}
  return n;
}
/* A POSITION IN A LINK LIST MEANS WHATEVER SITS THERE IN THE NEXT CATALOG. Positions come from
   the catalog's own cards, and from links saved against one whose requests carry no id (see
   storeIntentIds). Each becomes the request's own id; failing that, the one request of the next
   catalog with its exact clause in the primary language, as rekeyOldCards finds a card, and
   none where either catalog has that clause twice. What finds none is kept aside, never dropped. */
const LINKS_ASIDE="LinksAside";
function linkFinder(c){
  const key=intentFieldKey("clause",CONTENT_LANGS[0]);
  const words=a=>(Array.isArray(a)?a:[]).map(v=>String(v==null?"":v).trim());
  const was=words(BASE_STORE[key]), now=words(c&&c.intents&&c.intents[key]);
  const ids=(c&&Array.isArray(c.intentIds))?c.intentIds:[];
  const once=(a,v)=>a.indexOf(v)===a.lastIndexOf(v);
  return i=>{
    const v=was[i]||"", at=v?now.indexOf(v):-1;
    return (at>-1 && once(was,v) && once(now,v) && ids[at]) ? "t:"+String(ids[at]) : "";
  };
}
function pinLinks(l,find,lost){
  if(!Array.isArray(l)) return l;
  const out=[];
  l.forEach(x=>{
    const id=(typeof x==="number")?intentIdAt(x):String(x);
    const pos=/^i:(\d+)$/.exec(id);
    const to=pos ? find(+pos[1]) : (/^ui:\d+$/.test(id) ? "" : id);
    if(to) out.push(to);
    else if(pos) lost.push(+pos[1]);
  });
  return out;
}
// A position alone means nothing once its catalog is gone, so what is kept aside keeps its words.
function clauseAt(at){
  const clause={};
  CONTENT_LANGS.forEach(l=>{ const v=(BASE_STORE[intentFieldKey("clause",l)]||[])[at]; if(v) clause[l]=String(v); });
  return clause;
}
// Under the card's id.
function setLinksAside(lost){
  const ids=Object.keys(lost);
  if(!ids.length) return;
  let rec=null;
  try{ rec=JSON.parse(lyGet(LINKS_ASIDE)||"null"); }catch(e){}
  if(!rec || typeof rec!=="object" || Array.isArray(rec)) rec={};
  ids.forEach(id=>{
    rec[id]=(Array.isArray(rec[id])?rec[id]:[]).concat(lost[id].map(at=>({at,clause:clauseAt(at)})));
  });
  try{ lySet(LINKS_ASIDE,JSON.stringify(rec)); }catch(e){}
}
/* THE REQUESTS' OWN LAYER, keyed "i:" + position wherever the catalog put down gave a request no
   id, follows by the finder above. What finds no request is kept aside, one entry per request,
   and so is an edit whose request already holds one under its id; no position survives for the
   next catalog to read as one of its own. */
const REQUESTS_ASIDE="RequestsAside";
const INTENT_LISTS=["intentHidden","intentFavourites","intentRemoved"];
function carryIntentLayer(find){
  const aside={};
  const put=(n,k,v)=>{ (aside[n]=aside[n]||{at:n,clause:clauseAt(n)})[k]=v; };
  const posOf=k=>{ const m=/^i:(\d+)$/.exec(String(k)); return m ? +m[1] : -1; };
  ["intentOverrides","intentCounts"].forEach(name=>{
    const o=pack[name];
    if(!o || typeof o!=="object") return;
    Object.keys(o).forEach(k=>{
      const n=posOf(k);
      if(n<0) return;
      const to=find(n);
      if(to && name==="intentCounts") o[to]=(o[to]|0)+(o[k]|0);
      else if(to && o[to]==null) o[to]=o[k];
      else put(n,name,o[k]);
      delete o[k];
    });
  });
  const follow=(list,mark)=>list.map((k,i)=>{
    const n=posOf(k);
    if(n<0) return k;
    const to=find(n);
    if(!to) mark(n,i);
    return to;
  }).filter((x,i,a)=>x && a.indexOf(x)===i);
  INTENT_LISTS.forEach(name=>{
    if(Array.isArray(pack[name])) pack[name]=follow(pack[name],n=>put(n,name,true));
  });
  let order=null;
  try{ order=JSON.parse(lyGet("IntentOrder")||"null"); }catch(e){}
  if(Array.isArray(order) && order.some(k=>posOf(k)>-1)){
    try{ lySet("IntentOrder",JSON.stringify(follow(order,(n,i)=>put(n,"order",i)))); }catch(e){}
  }
  // A day bucket names an id by its place in dayIds (desk-stats.js), so the place is renamed.
  const ids=pack.dayIds, days=pack.days||{};
  if(Array.isArray(ids)) ids.forEach((k,at)=>{
    const n=posOf(k);
    if(n<0) return;
    const to=find(n), into=to ? ids.indexOf(to) : -1;
    ids[at]=(to && into<0) ? to : null;
    if(ids[at]) return;
    const kept={};
    Object.keys(days).forEach(d=>{
      const b=days[d]&&days[d].i;
      if(!b || b[at]==null) return;
      if(into>-1) b[into]=(b[into]|0)+(b[at]|0); else kept[d]=b[at];
      delete b[at];
    });
    if(Object.keys(kept).length) put(n,"days",kept);
  });
  const add=Object.keys(aside).map(n=>aside[n]);
  if(!add.length) return;
  let rec=null;
  try{ rec=JSON.parse(lyGet(REQUESTS_ASIDE)||"null"); }catch(e){}
  try{ lySet(REQUESTS_ASIDE,JSON.stringify((Array.isArray(rec)?rec:[]).concat(add))); }catch(e){}
}
/* THE ID OF A RESCUED REPLY comes from the card's id and the edit's date, which the sync carries, so an agent's computers that take an
   edition apart make one reply. The date gives a teammate's rescue of the same card, and a later edit once the card is back, other ids. */
function rescuedId(id,edit,alive,removed){
  if(!edit.changedAt) return uid("u:");
  const own="u:r"+flagSha256(new TextEncoder().encode(JSON.stringify([id,edit.changedAt]))).slice(0,15);
  return alive.has(own) || removed.has(own) ? uid("u:") : own;
}
/* The card an edit was written against: BASE_M while the catalog being put down is still in it,
   else the copy the desk's own save kept (pack.js keepEditBases). One with neither stays dormant. */
function rescueEdits(alive,pin,lost,rev){
  const ov=pack.overrides||{}, removed=new Set(pack.removed||[]), bases=pack.editBases||{};
  let kept=0;
  Object.keys(ov).forEach(id=>{
    if(alive.has(id) || removed.has(id)) return;
    if(behindEdit(id,rev)) return; /* plant:behind-no-rescue */
    const base=BASE_M.find(m=>m.id===id) || bases[id];
    if(!base) return;
    const full=Object.assign({},base,ov[id]), own={};
    Object.keys(full).forEach(k=>{ if(k.charAt(0)!=="_") own[k]=full[k]; });
    own.id=rescuedId(id,ov[id],alive,removed);
    delete own.retired;   // the base may have slept; an own card is never born asleep
    delete own.nextWas;   // an own card has no catalog list to have replaced
    // A link kept names a card that lives on; the card it came from and the ones gone with it do not.
    if(Array.isArray(own.next)){
      own.next=own.next.filter(e=>e && alive.has(e.to));
      if(!own.next.length) delete own.next;
    }
    if(lost[id]){ lost[own.id]=lost[id]; delete lost[id]; }
    if(own.intents) own.intents=pin(own.id,own.intents);
    pack.custom.push(own);
    delete ov[id];
    delete bases[id];
    // Their words are now a reply of their own, so no team text stands against them.
    delete (pack.unanswered||{})[id];
    delete (pack.editOver||{})[id];
    renameCard(id,own.id);
    alive.add(own.id);
    kept++;
  });
  return kept;
}
/* An own card needs a shelf to stand on, so one the new catalog lacks comes along as an own
   category under the name it had. A key with no name here is left, and reads No category. */
function keepOwnShelves(cats){
  (pack.custom||[]).forEach(m=>{
    const k=m&&m.c;
    const name=pack.catLabels[k]||BASE_CATS[k];
    if(!k || cats[k] || pack.customCats[k] || !name) return;
    pack.customCats[k]=name;
    Object.keys(CAT_LABELS_BY_LANG).forEach(l=>{
      const name=CAT_LABELS_BY_LANG[l][k], bag=catPackKey(l);
      if(name && !(pack[bag]||{})[k]) (pack[bag]||(pack[bag]={}))[k]=name;
    });
  });
}
/* THE CARDS WHOSE NEW TEXT THE AGENT TOOK in the offer, kept against the catalog object the offer
   was about, which is the object its load is handed. Nothing is written before that load. */
const takenFor=new WeakMap(), keptFor=new WeakMap();
const setOf=(map,c)=>{ let s=map.get(c); if(!s){ s=new Set(); map.set(c,s); } return s; };
function takeTeamText(c,id,on){
  setOf(takenFor,c)[on?"add":"delete"](String(id));
  // Keep mine, pressed in the panel, answers the question the load would otherwise ask.
  setOf(keptFor,c)[on?"delete":"add"](String(id));
}
function teamTextTaken(c,id){ const s=takenFor.get(c); return !!s && s.has(String(id)); }
/* THE SHAPE AN EDIT'S WORDS WERE WRITTEN IN: what the edit names, else what the card it was written against had; a labelled
   alternative in the words says alternatives whatever either says. null where nothing tells. */
const SHAPE=["alt","seq"];
const shapeOf=x=>({alt:+x.alt ? 1 : 0, seq:+x.alt && +x.seq ? 1 : 0});
const labelledIn=v=>v2BracketLines(v,true).some(l=>v2AltLabel(l));
// Whether words can stand in a reply of that shape: one text holds no marker line, and steps no labelled one.
const fitsShape=(v,s)=>s.alt ? !(s.seq && labelledIn(v)) : !v2PlainMarker(0,v);
function editShape(o,b,bodies){
  const s="alt" in o || b ? shapeOf(Object.assign({},b,o)) : null;
  return bodies.some(k=>labelledIn(o[k])) ? {alt:1,seq:0} : s;
}
/* An edit's words keep that shape over the edition's card `m`; no line of them is touched. `left` is what still stands of `bodies`:
   with none, or where the team's text was taken and what is left fits it, the edition's shape comes with its text. A language of `all` the
   agent did not edit arrives with the edition only where it means the same in the edit's shape: the edition's shape is that one, or its
   text is a single block that fits. Otherwise it stays as it was, or two alternatives would be copied as one message and one in pieces. */
function keepShape(o,m,b,shape,bodies,left,took,all){
  const was=JSON.stringify(o), team=shapeOf(m);
  if(!left.length) SHAPE.forEach(k=>{ if(k in o && (took || !!+o[k]===!!team[k] || (b && !!+o[k]===!!+b[k]))) delete o[k]; });
  else {
    const s=took && left.length<bodies.length && left.every(k=>fitsShape(o[k],team)) ? team : shape;
    SHAPE.forEach(k=>{ if(k in o || s[k]!==team[k]) o[k]=s[k]; });
    const means=v=>(s.alt===team.alt && s.seq===team.seq) || (splitPartsRaw(v).length<2 && fitsShape(v,s)), txt=v=>String(v==null?"":v);
    if(b) all.forEach(k=>{ if(!(k in o) && !means(m[k]) && fitsShape(b[k],s) && txt(b[k])!==txt(m[k])) o[k]=txt(b[k]); }); /* plant:other-language-means */
  }
  return JSON.stringify(o)!==was;
}
/* THE OPEN QUESTION a changed reply raises over their wording (choices.js): per body field still theirs and not what the team wrote, the
   text it was written over, kept from the first revision that moved it, so a later one asks about the newest text and loses none of it. */
/* The team's text an edit's words were written over: the record's where it knows, else the copy kept beside the edit. That copy
   can be an older computer's, newer than nothing, so it never outranks the record. null where neither tells. */
function writtenOver(id,k,b){
  const was=((pack.editOver||{})[id]||{}).was||{};
  if(was[k]!=null) return was[k]; /* plant:due-by-record */
  return b ? String(b[k]==null?"":b[k]) : null;
}
function noteChoice(c,id,o,b,m,bodyKeys,same,answered){
  const q=pack.unanswered||(pack.unanswered={}), rec=q[id];
  if(answered){ delete q[id]; return false; }
  // A text answered with Keep mine, on this computer or another, is not asked about again.
  const seen=((pack.editOver||{})[id]||{}).seen||{};
  let left=bodyKeys.filter(k=>o[k]!=null && !same(k,o[k],m[k]));
  left=left.filter(k=>seen[k]!==teamTextHash(m[k])); /* plant:answered-not-asked */
  const moved=left.filter(k=>writtenOver(id,k,b)!=null && !same(k,writtenOver(id,k,b),m[k]));
  if(!left.length){ delete q[id]; return false; }
  const was={};
  left.forEach(k=>{
    // A language back to the text their words were written over asks nothing more.
    // Words written over the text that stands raise nothing, whatever an older copy says.
    const over=writtenOver(id,k,b);
    if(over!=null && same(k,over,m[k])) return;
    if(rec && k in rec.was){ if(!same(k,rec.was[k],m[k])) was[k]=rec.was[k]; }
    else if(moved.indexOf(k)>-1) was[k]=over;
  });
  if(!Object.keys(was).length){
    delete q[id];
    // Where every language asked about is back and nothing else differs, the reply is not a changed one for this agent.
    if(rec && Object.keys(rec.was).every(k=>same(k,rec.was[k],m[k])) && dropRestoredMark(id,m)) dropNews(id);
    return false;
  }
  // The question is renamed to the revision in use only where the team's text moved with it.
  const name=!rec || moved.some(k=>b && !same(k,b[k],m[k])) ? editionNameOf(c||storedCatalog()) : rec;
  const next={was:was, r:name.r, e:name.e||""};
  if(JSON.stringify(next)===JSON.stringify(rec)) return false;
  q[id]=next;
  return true;
}
/* THE TEAM'S TEXT TAKEN for the one language asked about (choices.js). Another still asked about whose words are word for word what
   stood before holds the team's old text, kept there for a shape, and goes too. What words of theirs remain settle the shape as a
   load with a take does (keepShape), read against the revision in use: the copy kept beside the edit can be an older computer's. */
function takeAsked(id,key,rec){
  const o=(pack.overrides||{})[id], m=baseCard(id);
  if(!o || !m) return;
  const b=m, all=CONTENT_LANGS.map(l=>cardFieldKey("body",l)).filter(Boolean); /* plant:take-by-revision */
  const bodies=all.filter(k=>k in o), shape=bodies.length ? editShape(o,b,bodies) : null;
  Object.keys(rec.was).forEach(k=>{
    if(k===key || o[k]===rec.was[k]){ delete o[k]; delete rec.was[k]; }
  });
  if(shape) keepShape(o,m,b,shape,bodies,bodies.filter(k=>k in o),true,all);
  if(!Object.keys(o).some(k=>k!=="changedAt")) delete pack.overrides[id];
}
/* AFTER A MERGE, each of this desk's edits is read against the edition arriving: a field it now holds
   as the agent wrote it is dropped, so a later change of the lead's reaches this desk; one the lead
   changed otherwise stays the agent's unless the offer took the team's text; an own card the edition
   now holds becomes that card, with whatever still differs kept as the agent's edit of it; an edit of the
   reply's words keeps the shape they were written in (keepShape). `was` is
   the edition being left, as far as it is known. Returns whether anything moved. */
const UNSETTLED=["intents","next","nextWas","ext","changedAt"];
/* The two of those an own card can still differ in, each as the text to compare: scenarios by their tag, next replies by their ids. */
const LINKS={intents:l=>JSON.stringify(l.map(x=>String(x).replace(/^t:/,""))), next:l=>JSON.stringify(l.map(e=>String((e&&e.to)||"")))};
/* A card's scenario links as ids, read against the catalog that holds it: the one arriving, or the one in use. */
function theirLinks(c,m){
  if(!c) return normalizeCardIntents(m);
  return (m.intents||[]).map(x=>typeof x==="number" ? String((c.intentIds||[])[x]||"i:"+x) : String(x));
}
/* The own copy's differing fields over the edit standing under `id`. Whether they came before the team's words or after is not known. */
function layOwn(all,name,id,mine,rev){
  const edit=all[id]||{}, rec=(pack[name]||{})[id];
  Object.keys(mine).forEach(k=>{ if(rec && JSON.stringify(edit[k])!==JSON.stringify(mine[k])) delete rec.was[k]; });
  all[id]=Object.assign({},edit,mine);
  wroteOver(name,id,Object.keys(mine),null,rev);
}
function settleEdits(c,list,was){
  const ov=pack.overrides||{}, bases=pack.editBases||{}, takes=takenFor.get(c);
  const now=new Map(list.map(m=>[catalogCardId(m),m])), old=new Map(was.map(m=>[m.id,m]));
  const rev=revOf(c||storedCatalog());
  let moved=0;
  const flag=new Set(CARD_BOOL_FLAGS);
  const fields=editionFieldKeys(c,{langs:CONTENT_LANGS.map(code=>({code:code}))}), bodyKeys=fields.filter(k=>k.field==="body").map(k=>k.key);
  const text=new Set(fields.map(k=>k.key));
  const same=(k,a,b)=>flag.has(k) ? !!(+a||0)===!!(+b||0) : String(a==null?"":a)===String(b==null?"":b);
  const settled=k=>k.charAt(0)!=="_" && UNSETTLED.indexOf(k)<0;
  Object.keys(ov).forEach(id=>{
    const m=now.get(id), o=ov[id];
    if(!m || !o || typeof o!=="object") return;
    const b=old.get(id)||bases[id]||null, took=!!takes && takes.has(id);
    if(!took && behindEdit(id,rev)) return; /* plant:behind-no-settle */
    // Words written over this revision are read in its card's shape: the copy kept beside them may be an older computer's.
    const r=((pack.editOver||{})[id]||{}).r;
    let over=b;
    if(r!=null && rev!=null && r>=rev) over=m; /* plant:shape-by-record */
    const bodies=bodyKeys.filter(k=>k in o), shape=bodies.length ? editShape(o,over,bodies) : null, had=Object.keys(o);
    Object.keys(o).forEach(k=>{
      if(!settled(k) || (shape && SHAPE.indexOf(k)>-1)) return;
      if(same(k,o[k],m[k]) || (took && text.has(k) && b && !same(k,b[k],m[k]))){ delete o[k]; moved++; }
    });
    if(shape && keepShape(o,m,over,shape,bodies,bodies.filter(k=>k in o),took,bodyKeys)) moved++; /* plant:edit-keeps-shape */
    // What the shape's keeping put in the edit is the team's text before this one, and is recorded as that.
    wroteOver("editOver",id,Object.keys(o).filter(k=>had.indexOf(k)<0),over ? k=>cardValue(over,k) : null,rev);
    const kept=!!keptFor.get(c) && keptFor.get(c).has(id);
    if(kept) bodies.filter(k=>k in o && writtenOver(id,k,b)!=null && !same(k,writtenOver(id,k,b),m[k])).forEach(k=>keptOver(id,k,m[k],rev));
    if(noteChoice(c,id,o,b,m,bodyKeys,same,took || kept)) moved++; /* plant:choice-noted */
    // The date stays with what is left of the edit, and alone is no edit.
    if(!Object.keys(o).some(k=>k!=="changedAt")){ delete ov[id]; moved++; }
  });
  pack.custom=(pack.custom||[]).filter(own=>{
    const m=own && now.get(own.id);
    if(!m || old.has(own.id)) return true;
    const o={};
    Object.keys(own).forEach(k=>{ if(k!=="id" && settled(k) && !same(k,own[k],m[k])) o[k]=own[k]; });
    // Filed elsewhere or given a next reply since it was sent: the person's change as much as words are.
    Object.keys(LINKS).forEach(k=>{ if((own[k]||[]).length && LINKS[k](own[k])!==LINKS[k](k==="intents" ? theirLinks(c,m) : m[k]||[])) o[k]=own[k]; }); /* plant:own-links-kept */
    const left=bodyKeys.filter(k=>k in o);
    if(left.length) keepShape(o,m,own,editShape(own,own,left),left,left,false,bodyKeys);
    if(Object.keys(o).length){
      layOwn(ov,"editOver",own.id,o,rev);
      if(own.changedAt) ov[own.id].changedAt=own.changedAt;
    }
    moved++;
    return false;
  });
  pack.overrides=ov;
  return moved>0;
}
/* A SCENARIO MADE HERE THAT THE EDITION NOW HOLDS becomes the edition's, under the id it has there: what the layer keeps of it
   follows, and words of the person's that still differ stay as their edit of it. Returns whether one did. */
const SCENARIO_LISTS=["intentHidden","intentFavourites","intentRemoved"];
function renameScenario(from,to){
  const follow=l=>l.map(x=>x===from ? to : x).filter((x,i,a)=>a.indexOf(x)===i);
  SCENARIO_LISTS.forEach(n=>{ if(Array.isArray(pack[n])) pack[n]=follow(pack[n]); });
  (pack.custom||[]).concat(Object.values(pack.overrides||{})).forEach(m=>{ if(m && Array.isArray(m.intents)) m.intents=follow(m.intents); });
  const n=pack.intentCounts||{};
  if(n[from]!=null){ n[to]=(n[to]|0)+(n[from]|0); delete n[from]; }
  const d=pack.dayIds, at=Array.isArray(d)?d.indexOf(from):-1;
  if(at>-1 && d.indexOf(to)<0) d[at]=to;
  try{
    const order=JSON.parse(lyGet("IntentOrder")||"null");
    if(Array.isArray(order) && order.indexOf(from)>-1) lySet("IntentOrder",JSON.stringify(follow(order)));
  }catch(e){}
}
const EMPTIES=new Set(INTENT_TEXT_FIELDS.filter(f=>INTENT_BLANK_CLEARS[f]).flatMap(f=>CONTENT_LANGS.map(l=>intentFieldKey(f,l))));
function settleScenarios(c){
  const ids=(c&&c.intentIds)||[], had=(pack.intentCustom||[]).length;
  const theirs=(k,i)=>String((((c.intents||{})[k])||[])[i]||"").trim();
  pack.intentCustom=(pack.intentCustom||[]).filter(own=>{
    const i=own && own.id ? ids.indexOf(own.id) : -1;
    if(i<0) return true;
    const to="t:"+own.id, left={};
    // A blank the own copy holds is a word the person emptied (scenarioFields).
    Object.keys(own).forEach(k=>{ if(k!=="id" && typeof own[k]==="string" && own[k].trim()!==theirs(k,i) && (own[k] || EMPTIES.has(k))) left[k]=own[k]; }); /* plant:emptied-kept */
    if(Object.keys(left).length) layOwn(pack.intentOverrides||(pack.intentOverrides={}),"intentOver",to,left,revOf(c)); /* plant:newer-words-over */
    renameScenario(own.id,to);
    return false;
  });
  return pack.intentCustom.length<had;
}
/* THE PERSON'S WORDS AND LOOKS OF THE TEAM'S SCENARIOS AND CATEGORIES, each let go once the edition says the same, so a later change of
   the lead's reaches this desk, as a reply's are (settleEdits). A category made here that the edition now holds becomes the edition's. */
function settleTags(c){
  const ids=(c&&c.intentIds)||[], ov=pack.intentOverrides||{}, langs=catalogLangs(c);
  const same=(a,b)=>String(a==null?"":a).trim()===String(b==null?"":b).trim();
  Object.keys(ov).forEach(id=>{
    const i=/^t:/.test(id) ? ids.indexOf(id.slice(2)) : -1, o=ov[id];
    if(i<0 || !o) return;
    Object.keys(o).forEach(k=>{ if(same(o[k],((c.intents||{})[k]||[])[i])) delete o[k]; });
    if(!Object.keys(o).length) delete ov[id];
  });
  const bags=langs.map(l=>[catPackKey(l,langs[0]),c[v2CatKey(l,langs[0])]]).concat([["catIcons",c.icons],["catColors",c.colors]]);
  Object.keys(c.categories||{}).forEach(k=>{
    const left=bags.filter(([bag,theirs])=>{
      const mine=(pack[bag]||{})[k];
      if(mine==null) return false;
      if(!same(mine,(theirs||{})[k])) return true;
      delete pack[bag][k];
      return false;
    }).map(x=>x[0]);
    if((pack.customCats||{})[k]==null) return;
    delete pack.customCats[k];
    wroteOver("catOver",k,left,null,revOf(c));
  });
}
/** Before a catalog is put down: every personal layer re-read against the one arriving. Returns
 *  the ids that live on, for the prune that follows. The count rides the reload in the session. */
function carryCardLayer(c){
  const list=(c&&c.cards)||[];
  const alive=new Set(list.map(catalogCardId));
  (pack.custom||[]).forEach(m=>{ if(m&&m.id) alive.add(m.id); });
  rekeyOldCards(list,alive);
  rekeyOldShelves((c&&c.categories)||{});
  settleEdits(c,list,BASE_M);
  settleScenarios(c); /* plant:own-scenario-settles */
  if(c) settleTags(c); /* plant:tags-settle */
  const find=linkFinder(c), lost={};
  const pin=(id,l)=>{
    const gone=[], out=pinLinks(l,find,gone);
    if(gone.length) lost[id]=(lost[id]||[]).concat(gone);
    return out;
  };
  (pack.custom||[]).forEach(m=>{ if(m&&m.intents) m.intents=pin(m.id,m.intents); });
  Object.keys(pack.overrides||{}).forEach(id=>{
    const o=pack.overrides[id];
    if(o&&o.intents) o.intents=pin(id,o.intents);
  });
  const kept=rescueEdits(alive,pin,lost,revOf(c));
  setLinksAside(lost);
  carryIntentLayer(find);
  keepOwnShelves((c&&c.categories)||{});
  const had=new Set(BASE_M.map(m=>m.id));
  const stars=(pack.favourites||[]).filter(id=>!alive.has(id) && had.has(id)).length;
  if(kept||stars){ try{ ssSet(CARRIED,JSON.stringify({kept,stars})); }catch(e){} }
  return alive;
}
/** The boot half, for a layer that arrives with no activation: a 1.16.7 desk's keys copied across,
 *  or a build carrying a new edition of its own catalog. Before the first rebuild. */
function carryAtBoot(){
  rebuildBaseCards();
  if(BASE_M.length){
    const alive=new Set(BASE_M.map(m=>m.id));
    (pack.custom||[]).forEach(m=>{ if(m&&m.id) alive.add(m.id); });
    const moved=rekeyOldCards(BASE_M,alive)+rekeyOldShelves(BASE_CATS);
    // The edition this build replaced is not here to read, so no own card counts as one it already held.
    const settled=[settleEdits(null,BASE_M,[]), settleScenarios(storedCatalog())].some(Boolean);
    // No catalog is put down here, so the links stay as written: the boot re-pins nothing.
    bootKept=rescueEdits(alive,(id,l)=>l,{},revOf(storedCatalog()));
    if(bootKept) keepOwnShelves(BASE_CATS);
    if(moved+bootKept || settled) savePack();
  }
  tellCarried();
}
/* A layer the sync brought is settled as the boot settles one, so an own copy changed on the other computer joins the edit standing here. */
function settleSynced(){
  const moved=BASE_M.length ? [settleEdits(null,BASE_M,[]), settleScenarios(storedCatalog())] : [];
  if(moved.some(Boolean)) savePack();
  return !!moved[1];   // a scenario of the person's own went: the order is read again
}
function tellCarried(){
  let kept=bootKept, stars=0;
  try{
    const v=JSON.parse(ssGet(CARRIED)||"null");
    ssDel(CARRIED);
    if(v){ kept+=v.kept|0; stars+=v.stars|0; }
  }catch(e){}
  if(!kept && !stars) return;
  const say=[];
  if(kept) say.push(catalogCountsLine("Edited replies this catalog does not have are kept as your own: {CARDS}.",kept,0,0,0));
  if(stars) say.push(catalogCountsLine("Starred replies this catalog does not have are off your list: {CARDS}.",stars,0,0,0));
  sayAfterLoad(say.join(" "));
}

export {
  carryCardLayer,
  carryAtBoot,
  settleSynced,
  takeAsked,
  takeTeamText,
  teamTextTaken
};
