/* The update, as the page shows it: one bubble, a mark on the Menu's button and on its About row, About's version row, a line at
   the foot where no Menu is on show, the question before a Restart, and the cover while the new version is prepared. The shell judges and acts (shell/updates/updates.cjs says what its
   one state holds); the page shows what it answered, names no address, path or version of its own, and shows nothing in a browser. */
import { $ } from "./dom.js";
import { E_VERSION } from "./env.js";
import { statusFoot, statusPlace } from "./status-text.js";
import { eHost } from "./host.js";
import { t, uiLang, dateWords, sayAfterLoad } from "./ui-lang.js";
import { esc } from "./esc.js";
import { hangBubble } from "./bubble.js";
import { dismissNode } from "./motion.js";
import { hooks } from "./hooks.js";
import { whenLaunchLanded } from "./launch-mark.js";

/* What the shell's state is called while a release stands on offer, in whatever part of its way. */
const OFFERED=["out","downloading","stopped","ready","preparing","refused","downloaded","admin"];
/* The steps that bring the bubble by itself, and those that leave the dot. */
const ARRIVES=["out","stopped","ready","refused","withdrawn","downloaded"];
const WAITS=["out","stopped","ready","preparing","refused","downloaded"];
const VERSION_RE=/^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}(-test\.[0-9]{1,3})?$/;
const TICK_MS=600;

function updateHost(){
  const h=eHost();
  return h && typeof h.updateState==="function" ? h : null;
}
/* The shell's answer as the page keeps it; one not shaped as a state is a look that could not be made. */
function updateRead(v){
  const o=v && typeof v==="object" ? v : {}, is=typeof o.is==="string" ? o.is : "";
  const ver=x=>typeof x==="string" && VERSION_RE.test(x) ? x : "";
  const num=x=>Number.isSafeInteger(x) && x>0 ? x : 0;
  const word=x=>typeof x==="string" && /^[a-z-]{1,20}$/.test(x) ? x : "";
  const version=ver(o.version);
  if((OFFERED.indexOf(is)>=0 || is==="withdrawn" || is==="installed") && !version) return {is:"unchecked", version:""};
  return {is:is||"unchecked", version, old:ver(o.old), released:/^\d{4}-\d{2}-\d{2}$/.test(String(o.released)) ? String(o.released) : "",
    size:num(o.size), got:num(o.got), need:num(o.need), cause:word(o.cause), act:word(o.act), allUsers:o.allUsers===true,
    closed:word(o.closed), loses:o.loses===true};
}

let now={is:"unchecked", version:""};
/* The release offered, or "": only then is there a page to open. `watchOffer` hears each change of the answer. */
function updateOffered(){ return OFFERED.indexOf(now.is)>=0 ? now.version : ""; }
let offerWatch=null;
function watchOffer(fn){ offerWatch=fn; }
function openUpdatePage(){
  const h=updateHost();
  if(!h || typeof h.openUpdatePage!=="function") return;
  try{ Promise.resolve(h.openUpdatePage()).catch(()=>{}); }catch(e){ /* the shell has gone */ }
}
/* One act by its name, with Restart's yes or the step closed and nothing else. */
function act(name, arg){
  const h=updateHost();
  if(!h || typeof h.updateAct!=="function") return Promise.resolve("no");
  try{ return Promise.resolve(h.updateAct(name, arg)).catch(()=>"no"); }catch(e){ return Promise.resolve("no"); }
}

/* An act changes the buttons under the pointer, so the second press of a double press does nothing. A key press has detail 0. */
function repeated(e){
  return e.detail>1; /* plant:update-double-press */
}

/* ---- the words ---- */
const put=(s,o)=>Object.keys(o).reduce((a,k)=>a.split("{"+k+"}").join(String(o[k])),s);
/* MB of 1,048,576 bytes, as Windows shows a file's size. */
const mbOf=b=>Math.floor((b||0)/1048576);
const sizeMb=s=>Math.round((s.size||0)/1048576);
/* GB of 1,000,000,000 bytes, one decimal where there is one, a comma in Polish. */
function gbOf(b){
  const n=String(Math.round((b||0)/1e8)/10);
  return uiLang()==="pl" ? n.replace(".",",") : n;
}
function dayOf(iso){
  const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(iso||"");
  return m ? dateWords(Date.UTC(+m[1],+m[2]-1,+m[3]),{utc:true}) : "";
}
const platformNow=()=>{ const h=eHost(); return h ? h.platform : ""; };
/* Where the program is installed by running the installer on Windows, or by someone else, About alone says it: no mark, and no bubble
   but the one that says a setup refused the folder. */
const refusedFolder=s=>s.is==="refused" && s.cause==="folder";
const byHand=s=>s.act==="folder" && platformNow()==="win32";
const quiet=s=>s.is==="admin" || byHand(s) || refusedFolder(s);
/* One step for the shell's Close: a download that stopped is closed as the offer it was. */
const stepOf=s=>s.is==="stopped" ? "out" : s.is;
const keyOf=s=>stepOf(s)+"|"+s.version;

/* A file gone when Restart wanted it: nothing was installed, and it is downloaded again. */
const goneAtRestart=s=>s.is==="stopped" && s.cause==="gone";
function stoppedWords(s){
  if(goneAtRestart(s)) return t("The downloaded file is gone; an antivirus may have removed it. Nothing was changed.");
  if(s.cause==="space") return put(t("About {GB} GB of free space is needed."),{GB:gbOf(s.need)});
  if(s.cause==="check") return t("The file failed its check and was not used.");
  return t("The download did not finish.");
}
function refusedWords(s){
  switch(s.cause){
    case "space": return put(t("About {GB} GB of free space is needed. Nothing was changed."),{GB:gbOf(s.need)});
    case "permission": return t("Windows did not give permission. Nothing was changed, and the new version is still ready.");
    case "other-person": return t("Another person signed in on this computer has Etiuda Desk open. The new version can be installed once they quit it.");
    case "blocked": return t("An antivirus or company settings stopped the installation. If trying again does not help, whoever manages this computer can allow it.");
    case "folder": return t("On this computer only an administrator can install it. Nothing was changed.");
    case "not-closed": return t("Etiuda Desk could not be closed just now. The new version is still ready.");
    case "held-files": return put(t("Another program was using Etiuda Desk's files, so version {OLD} opened again. The new version is still ready."),{OLD:s.old});
    default: return t("The installation could not be completed. Nothing was changed.");
  }
}
/* The title, the sentence and the acts of a state, the same in the bubble and About. An act is [name, word]. */
function sayOf(s){
  const V={VERSION:s.version};
  const get=()=>["download", t("Download")], folder=()=>["folder", t("Show in folder")];
  switch(s.is){
    case "out": return {title:put(t("Version {VERSION} is available"),V),
      line:s.got ? put(t("{GOT} of {SIZE} MB downloaded"),{GOT:mbOf(s.got), SIZE:sizeMb(s)}) : put(t("{DATE}, {SIZE} MB"),{DATE:dayOf(s.released), SIZE:sizeMb(s)}), acts:[get()]};
    case "downloading": return {title:put(t("Downloading version {VERSION}"),V),
      line:put(t("{GOT} of {SIZE} MB"),{GOT:mbOf(s.got), SIZE:sizeMb(s)}), acts:[["cancel", t("Cancel")]], bar:true};
    case "stopped": return goneAtRestart(s)
      ? {title:put(t("Version {VERSION} was not installed"),V), line:stoppedWords(s), acts:[get()]}
      : {title:put(t("Version {VERSION} was not downloaded"),V), line:stoppedWords(s), acts:[["download", t("Try again")]]};
    case "ready": return {title:put(t("Version {VERSION} is ready"),V),
      line:s.allUsers ? t("Restart installs it.")+" "+t("Windows may ask for permission.") : t("Restart installs it."),
      about:s.allUsers ? t("Windows may ask for permission.") : "", acts:[["restart", t("Restart")]]};
    case "downloaded": return {title:put(t("Version {VERSION} is downloaded"),V), line:t("The file is in Downloads."), acts:[folder()]};
    case "refused": return {title:put(t("Version {VERSION} was not installed"),V), line:refusedWords(s),
      acts:s.act==="folder" ? [get()] : [["restart", t("Try again")]]};
    case "withdrawn": return {title:put(t("Version {VERSION} has been withdrawn"),V),
      line:put(t("It was not installed. Etiuda Desk stays at version {OLD}."),{OLD:s.old}), acts:[]};
    case "preparing": return {title:put(t("Preparing version {VERSION}"),V), line:t("Etiuda Desk then closes and opens again."), acts:[]};
    default: return null;
  }
}
const sentence=x=>x && !/[.!?]$/.test(x) ? x+"." : x;

/* ---- About's version row ---- */
/* The line under the version and the buttons at the row's end; `key` moves only when a button does. `act` is the state's one act,
   [name, word] or null; `lead` the state's title where the line opens with it; `of` another state to word, to measure against. */
function aboutSays(of){
  const s=of||now, offer=updateOffered();
  let line, lead="", acts=[];
  const say=sayOf(s);
  /* A folder the setup refused is spoken of as if that had been known from the start. */
  const known=refusedFolder(s); /* plant:update-about-folder */
  if(s.is==="admin" || (known && s.act!=="folder")) line=put(t("Newest available: {VERSION}. An administrator installs it on this computer."),{VERSION:s.version});
  else if(known || (byHand(s) && s.is==="out" && !s.got)){
    line=put(t("Newest available: {VERSION}. On this computer it is installed by running its installer."),{VERSION:s.version});
    acts=say.acts;
  } else if(say){
    lead=sentence(say.title);
    line=lead+" "+sentence(say.about||say.line);
    acts=say.acts;
  } else line=s.is==="newest" || s.is==="installed" ? t("This is the newest version.")
    : s.is==="none" ? t("No version newer than this build has been published.")
    : t("Whether a newer version exists could not be checked just now.");
  const see=offer || s.is==="installed" || s.is==="newest";
  const buttons=acts.map(a=>'<button type="button" class="btn" data-up="'+a[0]+'">'+esc(a[1])+'</button>').join("")
    +(see ? '<button type="button" class="btn about-see" id="setUpdateSee" data-up="see" data-e-open="update" title="'+esc(t("Opens the page of this release"))+'">'
      +esc(t("See what's new"))+'</button>' : "");
  return {line, lead, offer, buttons, act:acts[0]||null, key:uiLang()+"|"+acts.map(a=>a[0]+a[1]).join()+(see ? "|see" : "")};
}
/* For Settings' About page under a host, null in a browser, where nothing is looked for. */
function updateAbout(){ return updateHost() ? aboutSays() : null; }
/* The standing page follows the state: the line is rewritten, and the buttons only when they change, so one under the pointer or the
   keyboard stays the same node while the numbers move. */
function paintAbout(){
  if(typeof document.querySelector!=="function" || !updateHost()) return;
  const row=document.querySelector(".about-ver");
  if(!row) return;
  const up=aboutSays(), line=row.querySelector(".about-up"), box=row.querySelector(".up-ab");
  if(line && line.textContent!==up.line) line.textContent=up.line;
  if(box && box.getAttribute("data-k")!==up.key){
    const had=box.contains(document.activeElement);
    box.setAttribute("data-k", up.key);
    box.innerHTML=up.buttons;
    if(had){ const b=box.querySelector("button"); if(b) b.focus({preventScroll:true}); }
  }
}
function aboutFront(){
  const v=typeof document.querySelector==="function" ? document.querySelector(".about-ver") : null;
  return !!v && !!v.getClientRects && v.getClientRects().length>0;
}

/* ---- the foot's line, where no Menu is on show: About's sentence and the state's one act ---- */
/* One test for every screen: the Menu's button is on the page and has no box. */
function menuOnShow(){
  const b=$("#settingsBtn");
  if(b && typeof b.getClientRects==="function" && !b.getClientRects().length) return false; /* plant:update-no-menu */
  return true;
}
let foot=null, footWords={line:"", rest:"", room:""};
/* The foot's credit in its parts: the maker, the program and its version, the licence. `who` is the maker's name, inflected in Polish,
   the two words before the sign. */
function creditParts(){
  const by=t("Created by Max Gwiazda © {YEAR}").replace("{YEAR}","2026"), who=/(\S+ \S+) ©/.exec(by);
  return {by, who:who ? who[1] : "", app:t("Etiuda Desk"), version:E_VERSION, lic:t("Etiuda Source-Available Licence 1.0")};
}
function footHtml(c, act){
  const name=c.who ? esc(c.by).replace(esc(c.who), "<b>"+esc(c.who)+"</b>") : esc(c.by);
  return '<span class="sf-cred">'+name+' · </span><span class="sf-app">'+esc(c.app)+" <b>"+esc(c.version)+"</b> · </span>"
    +'<span class="sf-say"><span class="sf-ghost" aria-hidden="true"></span><span class="sf-line"></span></span>'
    +(act ? '<button type="button" class="sf-act" data-up="'+act[0]+'">'+esc(act[1])+"</button>" : "")
    +'<span class="sf-lic"> · <b>'+esc(c.lic)+"</b></span>";
}
function paintFoot(){
  if(typeof document==="undefined" || !document.body) return;
  const box=updateHost() && updateOffered() && !menuOnShow() ? $("#stx") : null;
  if(!box){ if(foot){ foot.remove(); foot=null; statusFoot(false); } return; }
  const up=aboutSays(), key=uiLang()+"|"+(up.act ? up.act.join() : "");
  if(!foot){
    foot=document.createElement("div");
    foot.id="stxUpdate";
    foot.setAttribute("data-i18n-skip","");
    box.appendChild(foot);
    statusFoot(true);
  }
  if(foot.getAttribute("data-k")!==key){
    const had=foot.contains(document.activeElement);
    foot.setAttribute("data-k", key);
    foot.innerHTML=footHtml(creditParts(), up.act);
    if(had){ const b=foot.querySelector("button"); if(b) b.focus({preventScroll:true}); }
  }
  /* At the foot the act stands beside a ready version's title, so the sentence about Restart is left to About and the bubble. */
  const words=now.is==="ready" && !now.allUsers ? up.lead : up.line;
  /* While a download's numbers move the sentence keeps the room of its longest, so the act stays where it is. */
  footWords={line:words, rest:now.is==="refused" && up.lead ? up.line.slice(up.lead.length+1) : "",
    room:now.is==="downloading" ? aboutSays(Object.assign({}, now, {got:now.size})).line : words};
  fitFoot();
}
/* Short of width the maker and the licence leave first, then a refusal's title, so that its reason is read, then the sentence
   fades. The tooltip keeps the whole; the act is never cut. */
function fitFoot(){
  if(!foot) return;
  const say=foot.querySelector(".sf-say"), line=foot.querySelector(".sf-line"), ghost=foot.querySelector(".sf-ghost");
  const put=(el,x)=>{ if(el.textContent!==x) el.textContent=x; };
  const over=()=>say.scrollWidth>say.clientWidth;
  put(line, footWords.line);
  put(ghost, footWords.room);
  statusPlace();
  foot.classList.remove("tight");
  if(over()) foot.classList.add("tight");
  const short=!!footWords.rest && over();
  if(short){ put(line, footWords.rest); put(ghost, footWords.rest); }
  const cut=line.getBoundingClientRect().width>say.getBoundingClientRect().width+.5;
  say.classList.toggle("is-cut", cut);
  say.classList.toggle("cut-r", cut);
  const tip=cut || short ? footWords.line : "";
  if(say.title!==tip) say.title=tip;
}

/* ---- the mark: a dot while something waits, a ring that fills while it downloads ---- */
function paintMarks(){
  const s=now, say=sayOf(s);
  const kind=!updateHost() || quiet(s) ? "" : s.is==="downloading" ? "ring" : WAITS.indexOf(s.is)>=0 ? "dot" : "";
  ["#updDot","#updRow"].forEach(sel=>{
    const d=$(sel);
    if(!d) return;
    d.hidden=!kind;
    if(d.classList) d.classList.toggle("ring", kind==="ring");
    if(!kind || !say) return;
    d.setAttribute("aria-label", say.title);
    d.title=say.title;
    if(d.style && d.style.setProperty) d.style.setProperty("--got", s.size ? (s.got/s.size).toFixed(3) : "0");
  });
  const btn=$("#settingsBtn");
  // The desk's node page builds a Menu button without removeAttribute.
  if(btn && typeof btn.removeAttribute==="function"){ if(kind) btn.setAttribute("aria-describedby","updDot"); else btn.removeAttribute("aria-describedby"); }
}

/* ---- the bubble ---- */
/* What the desk's other parts know, handed over at boot: the gap, what goes first, and how many paraphrases are still to be used. */
let desk={atGap:()=>false, revisionDue:()=>false, signinOpen:()=>false, openCount:()=>0, paraphrases:()=>0};
let standing=null;   // {by:"self"|"press"} while the bubble is to stand
let folded="";       // the step and version of a bubble that folded, until the next conversation or step
let question=null;   // {about, lost, typed} while Restart is asked
let pressed=null;    // {cover} while a Restart pressed here has not ended
let bub=null, cover=null, held=[], timer=0, told=false, wired=false;

/* Whether the state says something a bubble may hold. */
function shows(s){
  if(refusedFolder(s)) return true;
  return (ARRIVES.indexOf(s.is)>=0 || s.is==="downloading") && !quiet(s);
}
function closedStep(s){
  return !!s.closed && s.closed===stepOf(s); /* plant:update-closed-step */
}
const arrives=s=>ARRIVES.indexOf(s.is)>=0 && shows(s) && !closedStep(s);

function bubbleWords(){
  if(question){
    const lost=question.typed || now.loses ? t("Unsaved text will be lost.")
      : question.lost===1 ? t("A paraphrase that is not saved will be lost.")
      : put(t("Paraphrases that are not saved will be lost: {N}."),{N:question.lost});
    return {title:t("Restart Etiuda Desk?"), line:lost, ask:true, quiet:["sure", t("Restart")], main:["unask", t("Cancel")]};
  }
  const s=now, say=sayOf(s);
  const last=refusedFolder(s) || !say.acts.length ? ["close", t("Close")] : say.acts[0];
  return {title:say.title, line:say.line, see:s.is!=="withdrawn", bar:!!say.bar, soft:s.is==="downloading", main:last,
    quiet:last[0]==="close" ? null : ["close", t("Close")]};
}
/* A name of the program stays on one line, and so does the Polish of "nothing was changed". */
const nb=x=>esc(x).replace(/(Etiud\S*) Desk/g,"$1\u00a0Desk").replace("się nie zmieniło","się\u00a0nie\u00a0zmieniło");
function removeBubble(){
  if(!bub) return;
  dismissNode(bub);
  bub=null;
}
/* The act as it stands in About's row or at the foot, or null. */
function actAt(name){
  return Array.prototype.find.call(document.querySelectorAll('.about-ver [data-up="'+name+'"], #stxUpdate [data-up="'+name+'"]'),
    b=>b.getClientRects().length>0) || null;
}
/* Under the Menu's button while the Menu is shut, beside its About row while it is open; the question asked in About at its Restart. */
const hang={width:344};
function bubbleAnchor(){
  if(question && question.about){
    const b=actAt("restart");
    if(b){ hang.prefer=b.closest("#stxUpdate") ? "above" : "below"; hang.gap=12; return b; }
  }
  const menu=$("#settingsMenu"), row=menu && !menu.hidden ? menu.querySelector('[data-act="about"]') : null;
  if(row){
    hang.prefer="left";
    hang.gap=10+Math.max(0, row.getBoundingClientRect().left-menu.getBoundingClientRect().left);
    return row;
  }
  hang.prefer="below"; hang.gap=12;
  return $("#settingsBtn");
}
function bubbleHtml(w){
  const b=(a,cls)=>'<button type="button" class="upq'+cls+'" data-up="'+a[0]+'">'+esc(a[1])+"</button>";
  return '<h3 id="eUpdTitle">'+esc(w.title)+'</h3><p class="upb-p">'+nb(w.line)+'</p><i class="upb-bar"'+(w.bar ? "" : " data-off")+'><i></i></i>'
    +'<div class="upq-a">'+(w.see ? '<button type="button" class="upq-see" data-up="see" data-e-open="update">'+esc(t("See what's new"))+"</button>" : "")
    +(w.quiet ? b(w.quiet,"") : "")+b(w.main, w.soft ? "" : " main")+"</div>";
}
/* Rebuilt only when a word or a button moves, so while a download's numbers change its buttons stay the same nodes. */
function draw(){
  if(typeof document==="undefined" || !document.body) return;
  if(!question && standing){
    if(!shows(now)) standing=null;
    else if(standing.by==="self" && closedStep(now)) standing=null;
  }
  const behind=!question && (aboutFront() || !menuOnShow()); /* plant:update-not-under-about */
  if(cover || !(question || standing) || behind){ removeBubble(); return; }
  const w=bubbleWords();
  const key=JSON.stringify([w.title, !!w.ask, !!w.see, w.quiet, w.main, !!w.bar, w.bar ? "" : w.line]);
  const fresh=!bub || !bub.isConnected;
  if(fresh){
    bub=document.createElement("div");
    bub.id="eUpdBub";
    bub.className="bub bub-ask up-bub";
    bub.setAttribute("data-i18n-skip","");
    bub.setAttribute("data-side","none");
    bub.setAttribute("aria-labelledby","eUpdTitle");
    wireBubble(bub);
  }
  if(bub.getAttribute("data-k")!==key){
    const had=!fresh && bub.contains(document.activeElement);
    bub.setAttribute("data-k", key);
    bub.setAttribute("role", w.ask ? "alertdialog" : "status");
    bub.innerHTML=bubbleHtml(w);
    if(fresh) document.body.appendChild(bub);
    hangBubble(bub, bubbleAnchor, hang);
    if(w.ask || had){ const last=bub.querySelector(".upq-a>button:last-child"); if(last) last.focus({preventScroll:true}); }
  } else {
    const p=bub.querySelector(".upb-p"), words=w.line;
    if(p && p.getAttribute("data-line")!==words){ p.setAttribute("data-line", words); p.innerHTML=nb(words); }
  }
  const fill=bub.querySelector(".upb-bar>i");
  if(fill && w.bar) fill.style.width=(now.size ? 100*now.got/now.size : 0).toFixed(1)+"%";
}
function wireBubble(el){
  // A press inside is no press outside the Menu, or the Menu would shut and the bubble leave from under the pointer.
  el.addEventListener("pointerdown", e=>e.stopPropagation()); /* plant:update-bubble-press */
  el.addEventListener("mousedown", e=>e.preventDefault());
  el.addEventListener("click", e=>{
    const b=e.target.closest ? e.target.closest("[data-up]") : null;
    if(b && !repeated(e)) bubblePress(b.getAttribute("data-up"));
  });
  // Keys on its buttons are its own, not the list's or the tabs'.
  el.addEventListener("keydown", e=>{ if(/^(Tab|Enter| |Arrow|Home|End|Page)/.test(e.key)) e.stopPropagation(); });
}
function bubblePress(what){
  if(what==="close") return closeBubble();
  if(what==="unask") return unask();
  if(what==="sure") return restartNow(true);
  if(standing) standing.by="press";
  if(what==="see") openUpdatePage();
  else if(what==="restart") restartPressed(false);
  else act(what);
}
/* Close is for one step: the shell keeps it, and until it has said so the bubble stays away here. */
function closeBubble(){
  folded=keyOf(now);
  standing=null;
  if(now.is!=="downloading") act("closed", now.is);
  draw();
}
function aboutPress(what){
  if(what==="see") return openUpdatePage();
  if(what==="restart") return restartPressed(true);
  standing=null; // a download begun in About brings no bubble before it is ready
  draw();
  act(what);
}

/* ---- Restart: what would be lost is asked first ---- */
function restartPressed(fromAbout){
  if(now.is!=="ready" && now.is!=="refused") return;
  const lost=desk.paraphrases();
  if(lost>0 || now.loses){ ask(fromAbout, lost, false); return; } /* plant:update-question */
  restartNow(false, fromAbout);
}
function ask(about, lost, typed){
  // A bubble the sign-in screen has put out of sight is not reused for its question.
  if(bub && bub.classList.contains("e-under-door")) removeBubble();
  question={about, lost, typed};
  draw();
}
function unask(){
  const about=question && question.about;
  question=null;
  draw();
  if(about){ const b=actAt("restart"); if(b) b.focus({preventScroll:true}); }
}
function restartNow(yes, fromAbout){
  const about=question ? question.about : !!fromAbout;
  question=null;
  if(about) standing=null;
  else if(standing) standing.by="press";
  const mine=pressed={cover:false};
  draw();
  act("restart", yes ? true : undefined).then(r=>{
    if(r==="asks"){ pressed=null; ask(about, desk.paraphrases(), true); }
    else if((r==="no" || r==="busy") && pressed===mine) pressed=null;
  });
}

/* ---- the cover: from the press on Restart until the program closes ---- */
/* Everything but the path to the minimise button goes inert, what is added to the body meanwhile included. */
function holdBeneath(on){
  if(!on){ held.forEach(n=>{ n.inert=false; }); held=[]; return; }
  const min=$("#winMin");
  for(let n=min; n && n!==document.body && n.parentNode; n=n.parentNode)
    Array.prototype.forEach.call(n.parentNode.children, s=>{ if(s!==n) holdOne(s); });
  if(!min) Array.prototype.forEach.call(document.body.children, holdOne);
}
function holdOne(n){
  if(n===cover || n.inert || n.tagName==="SCRIPT" || n.tagName==="STYLE") return;
  n.inert=true; /* plant:update-inert */
  held.push(n);
}
function placeCover(){
  const min=$("#winMin"), bar=min && min.closest ? min.closest(".row") : null;
  cover.style.top=(bar ? Math.round(bar.getBoundingClientRect().bottom) : 0)+"px";
}
function paintCover(){
  if(typeof document==="undefined" || !document.body) return;
  const on=now.is==="preparing" && !!updateHost();
  if(!on){
    if(!cover) return;
    holdBeneath(false);
    removeEventListener("resize", placeCover);
    cover.remove();
    cover=null;
    return;
  }
  const say=sayOf(now);
  if(!cover){
    if(hooks.closeSettingsMenu) hooks.closeSettingsMenu();
    cover=document.createElement("div");
    cover.id="eUpdCover";
    cover.className="up-cover";
    cover.setAttribute("role","status");
    cover.setAttribute("data-i18n-skip","");
    document.body.appendChild(cover);
    placeCover();
    addEventListener("resize", placeCover);
    if(document.activeElement && document.activeElement!==document.body && document.activeElement.blur) document.activeElement.blur();
    holdBeneath(true);
  }
  const html="<div><b>"+esc(say.title)+"</b><p>"+nb(say.line)+"</p><i><i></i></i></div>";
  if(cover.getAttribute("data-h")!==html){ cover.setAttribute("data-h", html); cover.innerHTML=html; }
}
/* While the cover stands no key and no shortcut acts, but Tab and the minimise button's own press; Escape in the bubble is its own. */
function keys(e){
  if(cover){
    const min=$("#winMin");
    if(e.key==="Tab"){ e.preventDefault(); if(min && e.type==="keydown") min.focus({preventScroll:true}); }
    else if(!(e.target===min && (e.key==="Enter" || e.key===" "))) e.preventDefault();
    e.stopImmediatePropagation(); /* plant:update-keys */
    return;
  }
  if(e.type!=="keydown" || e.key!=="Escape" || !bub || !bub.contains(e.target)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if(question) unask(); else closeBubble();
}
function noDrop(e){ if(cover){ e.preventDefault(); e.stopImmediatePropagation(); } }

/* ---- when it comes by itself, and when it folds ---- */
/* The gap, after the revision's bubble and the sign-in's, About not in front, and no other bubble or offer to be seen. */
function othersFirst(){
  if(desk.revisionDue()) return true; /* plant:update-after-revision */
  return desk.signinOpen();
}
function clear(){
  return desk.atGap() && !othersFirst() && !aboutFront() && menuOnShow()
    && !Array.prototype.some.call(document.querySelectorAll(".bub:not(.e-gone), .e-offer, #eUndo, .e-launch-veil"), x=>x!==bub && x.getClientRects().length>0);
}
function tick(){
  clearTimeout(timer); timer=0;
  if(typeof document==="undefined" || !document.body) return;
  if(standing && standing.by==="self" && othersFirst()){ standing=null; draw(); }
  if(folded && !desk.atGap() && desk.openCount()>0) folded="";
  else if(!standing && !question && !cover && arrives(now) && folded!==keyOf(now) && clear()){ standing={by:"self"}; draw(); }
  if(standing || arrives(now)) later();
}
/* The next look, never inside the boot: the gap asks the tabs, which stand only once it is done. */
function later(){ clearTimeout(timer); timer=setTimeout(tick, TICK_MS); if(timer && timer.unref) timer.unref(); }
/* A key or a press elsewhere folds a bubble that came by itself; one opened by an act of the person's folds only as they go on typing.
   Folding is not closing, and the shell is not told. */
function fold(e){
  if(!bub || !standing || question || !e.isTrusted) return;
  const at=e.target && e.target.closest ? e.target : null;
  if(at && at.closest("#eUpdBub, .up-ab, #stxUpdate, #settingsBtn, #settingsMenu [data-act=about]")) return;
  if(e.type==="keydown" && (/^(Shift|Control|Alt|Meta|Tab)$/.test(e.key) || (at && at.closest("#settingsWrap")))) return;
  if(standing.by==="press" && !(e.type==="input" || (e.type==="keydown" && !e.ctrlKey && !e.metaKey && !e.altKey && /^(.|Backspace|Delete)$/.test(e.key)))) return;
  folded=keyOf(now);
  standing=null;
  draw();
}

/* ---- the new version's first start ---- */
function sayInstalled(version){
  if(told) return;
  told=true;
  // The start's own toasts come first: said once the desk stands and no other shows.
  whenLaunchLanded(()=>sayAfterLoad(put(t("Version {VERSION} is installed"),{VERSION:version})));
  act("closed","installed");
}

/* Everything the page shows, from the state it has now. */
function syncUpdateOffer(){
  paintMarks();
  paintAbout();
  paintFoot();
  paintCover();
  draw();
  if(offerWatch) offerWatch();
}
function take(v){
  now=updateHost() ? updateRead(v) : {is:"unchecked", version:""};
  if(folded && folded!==keyOf(now)) folded=""; // a new step is news
  if(question && now.is!=="ready" && now.is!=="refused") question=null;
  if(standing && standing.by==="self" && now.is==="downloading") standing=null;
  /* A Restart pressed here that ended with nothing changed is answered at once; in About, About says it. */
  if(pressed){
    if(now.is==="preparing") pressed.cover=true;
    else if(now.is==="refused" || now.is==="stopped" || now.is==="withdrawn"){
      pressed=null;
      if(!aboutFront() && menuOnShow() && shows(now)){ standing={by:"press"}; folded=""; } /* plant:update-answers-press */
    } else if(pressed.cover) pressed=null;
  }
  if(now.is==="installed") sayInstalled(now.version);
  syncUpdateOffer();
  tick();
}
/* What the shell's state cannot know, handed over once by the module that knows the gap. */
function wireUpdateGap(with_){ desk=Object.assign(desk, with_); later(); }
/* The shell's answer at boot, then each one it sends. */
function wireUpdateOffer(){
  const h=updateHost();
  if(!h) return;
  if(!wired){
    wired=true;
    if(typeof addEventListener==="function") ["keydown","keyup","keypress"].forEach(n=>addEventListener(n, keys, true));
    if(typeof addEventListener==="function") ["dragenter","dragover","drop"].forEach(n=>addEventListener(n, noDrop, true));
    ["input","pointerdown","keydown"].forEach(n=>document.addEventListener(n, fold, true));
    document.addEventListener("click", e=>{
      const b=e.target && e.target.closest ? e.target.closest(".up-ab [data-up], #stxUpdate [data-up]") : null;
      if(b && !repeated(e)) aboutPress(b.getAttribute("data-up"));
    });
    if(typeof addEventListener==="function") addEventListener("resize", fitFoot);
    watchPage();
  }
  let v=null;
  try{ v=h.updateState(); }catch(e){ v=null; }
  if(typeof h.onUpdate==="function") h.onUpdate(take);
  take(v);
}
/* About opening or leaving, the Menu, and what is added while the cover stands. */
function watchPage(){
  if(typeof MutationObserver!=="function" || !document.body) return;
  let due=0;
  const mine=n=>(bub && bub.contains(n)) || (cover && cover.contains(n)) || (foot && foot.contains(n));
  new MutationObserver(list=>{
    if(cover) list.forEach(m=>Array.prototype.forEach.call(m.addedNodes, n=>{ if(n.nodeType===1 && m.target===document.body) holdOne(n); }));
    if(due || list.every(m=>mine(m.target))) return;
    due=requestAnimationFrame(()=>{ due=0; paintAbout(); paintFoot(); draw(); });
  }).observe(document.body,{subtree:true, childList:true, attributes:true, attributeFilter:["hidden","class"]});
}

export {
  aboutFront,
  creditParts,
  openUpdatePage,
  syncUpdateOffer,
  updateAbout,
  updateOffered,
  updateRead,
  watchOffer,
  wireUpdateGap,
  wireUpdateOffer
};
