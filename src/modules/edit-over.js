import { BASE_CATS, BASE_M, pack } from "./pack.js";
import { BASE_N, BASE_STORE, intentIdxFromId } from "./intent-id.js";
import { CONTENT_LANGS, INTENT_TEXT_FIELDS, intentFieldKey } from "./content-model.js";
import { CARD_SHARED_FIELDS, CARD_TEXT_FIELDS, cardFieldKey } from "./card-fields.js";
import { normalizeCardIntents } from "./card-intent.js";
import { catCatalogLabel, catPackKey } from "./cat-set.js";
import { CAT_COLORS_CATALOG, CAT_ICONS_CATALOG } from "./icons.js";
import { flagSha256 } from "./card-flag.js";
import { storedCatalog } from "./catalog.js";
import { v2Mark } from "./catalog-v2.js";

/* WHAT EACH EDIT OF THE TEAM'S OWN WAS WRITTEN OVER: one record an edit, {r, was, seen, kept}, kept while the edit stands, Keep mine or not.
   `was` holds, for each field the edit changes, the team's value when that field was first changed: "" where there was none, null where
   that is not known. `r` is the newest revision one of them came from. `seen` holds, for a text the person kept over the team's, the hash
   of the team's text answered, and `kept` the newest revision one was answered in. In the layer by reply (editOver), scenario (intentOver) and category (catOver). */
const text=v=>String(v==null?"":v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const revOf=c=>c && c.rev!=null && Number.isFinite(+c.rev) ? +c.rev : null;
function teamTextHash(v){ return flagSha256(new TextEncoder().encode(text(v))); }
/* Whether a catalog at `rev` is older than one this desk's edit of reply `id` was written over, kept over or asked about in, on another
   computer. Such a computer neither settles the edit nor makes it an own reply. */
function behindEdit(id,rev){
  const o=(pack.editOver||{})[id]||{}, q=(pack.unanswered||{})[id]||{};
  return rev!=null && [o.r,o.kept,q.r].some(r=>r!=null && r>rev);
}

/* The fields a record follows, by their name in the layer, each with its path in the file a leader reads. */
function cardPaths(){
  const out={c:"shelf", alt:"bodyShape", seq:"bodyShape", lockLang:"lockLang", intents:"requests", next:"next"}, name={t:"title"};
  CARD_SHARED_FIELDS.forEach(k=>{ out[k]=k; });
  CARD_TEXT_FIELDS.forEach(f=>CONTENT_LANGS.forEach(l=>{ out[cardFieldKey(f,l)]=(name[f]||f)+"."+l; }));
  return out;
}
function intentPaths(){
  const out={}, name={cmt:"action"};
  INTENT_TEXT_FIELDS.forEach(f=>CONTENT_LANGS.forEach(l=>{ out[intentFieldKey(f,l)]=(name[f]||f)+"."+l; }));
  return out;
}
function catPaths(){
  const out={catIcons:"icon", catColors:"hue"};
  CONTENT_LANGS.forEach(l=>{ out[catPackKey(l)]="label."+l; });
  return out;
}
function cardValue(m,k){
  return k==="intents" ? normalizeCardIntents(m) : k==="next" ? (m.next||[]) : k==="alt" || k==="seq" ? (+m[k] ? 1 : 0) : text(m[k]);
}
function catValue(id,k){
  const l=CONTENT_LANGS.find(x=>catPackKey(x)===k);
  return k==="catIcons" ? text(CAT_ICONS_CATALOG[id]) : k==="catColors" ? text(CAT_COLORS_CATALOG[id])
    : text(l===CONTENT_LANGS[0] ? BASE_CATS[id] : catCatalogLabel(l,id));
}
/* The three kinds alike: the edits as {id: the layer's fields}, and `of(id)`, a reader of the team's value in the catalog in use, or null. */
function kinds(){
  const byId=new Map(BASE_M.map(m=>[m.id,m])), cats={}, cat=catPaths();
  Object.keys(cat).forEach(bag=>Object.keys(pack[bag]||{}).forEach(k=>{ (cats[k]||(cats[k]={}))[bag]=pack[bag][k]; }));
  Object.keys(pack.customCats||{}).forEach(k=>{ delete cats[k]; });
  return [
    {name:"editOver", paths:cardPaths(), edits:pack.overrides||{}, of:id=>{ const m=byId.get(id); return m ? k=>cardValue(m,k) : null; }},
    {name:"intentOver", paths:intentPaths(), edits:pack.intentOverrides||{},
      of:id=>{ const i=intentIdxFromId(id); return i>=0 && i<BASE_N ? k=>text((BASE_STORE[k]||[])[i]) : null; }},
    {name:"catOver", paths:cat, edits:cats, of:id=>BASE_CATS[id]!=null ? k=>catValue(id,k) : null}
  ];
}
/* `rec` with the fields of `keys` it does not hold yet: the team's value from `of`, or null without one. */
function withFields(rec,keys,of,r){
  const was=Object.assign({},rec && rec.was), more=keys.filter(k=>!(k in was)), at=rec ? rec.r : null;
  if(rec && !more.length) return rec;
  more.forEach(k=>{ was[k]=of ? of(k) : null; });
  return Object.assign({},rec,{r:at==null ? r : r==null ? at : Math.max(at,r), was:was});
}
function wroteOver(name,id,keys,of,r){
  if(keys.length) (pack[name]||(pack[name]={}))[id]=withFields(pack[name][id],keys,of,r);
}
/* The person kept their words over the team's text `v` of body field `key`, in revision `rev`. */
function keptOver(id,key,v,rev){
  const all=pack.editOver||(pack.editOver={}), rec=all[id]||{r:null, was:{}};
  const next=Object.assign({},rec,{seen:Object.assign({},rec.seen,{[key]:teamTextHash(v)})});
  if(rev!=null) next.kept=Math.max(rec.kept==null ? rev : rec.kept, rev); /* plant:kept-revision */
  all[id]=next;
}
/* What a scenario of the person's own stores of its fields `next`: a blank only where `was`, the copy before, held the field, so that
   the settling can tell a word emptied from one never written. */
function scenarioFields(next,was){
  return Object.fromEntries(Object.entries(next).filter(([k,v])=>v || (!!was && k in was))); /* plant:blank-only-emptied */
}
/* At every save, with the catalog in use still the one the edits were made over: an edit's new fields are recorded, a field given back
   leaves its record, and a record goes with its edit. An edit of what this catalog does not hold keeps the record it came with. */
function keepEditsOver(){
  let rev;
  kinds().forEach(x=>{
    const all=pack[x.name]||{}, keep={};
    Object.keys(x.edits).forEach(id=>{
      const keys=Object.keys(x.edits[id]||{}).filter(k=>k in x.paths), of=x.of(id);
      const only=o=>Object.fromEntries(Object.keys(o||{}).filter(k=>keys.indexOf(k)>-1).map(k=>[k,o[k]]));
      let rec=all[id];
      if(!keys.length || (!rec && !of)) return;
      if(rec){
        const seen=only(rec.seen);
        rec=Object.assign({r:rec.r, was:only(rec.was)}, Object.keys(seen).length ? {seen:seen} : null,
          Object.keys(seen).length && rec.kept!=null ? {kept:rec.kept} : null);
      }
      if(of && !(rec && keys.every(k=>k in rec.was))){
        if(rev===undefined) rev=revOf(storedCatalog());
        rec=withFields(rec,keys,of,rev);
      }
      keep[id]=rec;
    });
    pack[x.name]=keep;
  });
}
/* FOR THE LEADER'S FILE, by reply and by tag: {r, was}, `was` by the file's own paths and only where the team's value is no longer the
   one written over in the revision the file names, or where that is not known (null). Null where there is none. */
function editsOverSent(){
  const out={};
  kinds().forEach(x=>Object.keys(pack[x.name]||{}).forEach(id=>{
    const rec=pack[x.name][id], of=x.of(id), was={};
    if(!of || !x.edits[id]) return;
    const shape=rec.was.alt ? (rec.was.seq ? "steps" : "alts") : "plain";
    Object.keys(rec.was).forEach(k=>{
      const v=rec.was[k], path=x.paths[k];
      if(!path || !(k in x.edits[id]) || (v!==null && same(v,of(k)))) return;
      was[path]=v===null ? null
        : path==="bodyShape" ? shape
        : /^body\./.test(path) && shape!=="plain" ? v2Mark(v, shape==="steps" ? "[step]" : "[alt]")
        : path==="requests" ? v.map(i=>i.replace(/^t:/,""))
        : path==="hue" && v ? +v
        : typeof v==="string" ? v.trim() : v;
    });
    if(!Object.keys(was).length) return;
    const at=x.name==="editOver" ? "cards" : "tags";
    (out[at]||(out[at]={}))[x.name==="intentOver" ? id.replace(/^t:/,"") : id]={r:rec.r, was:was};
  }));
  return Object.keys(out).length ? out : null;
}

export {
  cardValue,
  keepEditsOver,
  wroteOver,
  keptOver,
  teamTextHash,
  editsOverSent,
  scenarioFields,
  revOf,
  behindEdit
};
