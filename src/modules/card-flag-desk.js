/* THE FLAG ON THE DESK: the card's own button, its blue bubbles and the line under the reply. card-flag.js keeps
   the facts and decides them; this file draws them and answers the clicks. */
import { flagOffered, flagCard, flagNote, unflagCard, cardFlag, flagSeen, flagEndedIds, flagIds } from "./card-flag.js";
import { ICON_FLAG } from "./icons.js";
import { hangBubble } from "./bubble.js";
import { dismissNode, cutLeaves } from "./motion.js";
import { esc } from "./esc.js";
import { cssEsc } from "./css-esc.js";
import { t, toastRefusal, offerUndo } from "./ui-lang.js";
import { replyLine, lineAct, lineShut, replyText } from "./reply-line.js";
import { hooks } from "./hooks.js";
import { eLayer } from "./storage.js";
import { baseCard } from "./card-model.js";

/* WHETHER A FLAG CAN BE MADE costs the shell a look at the catalog in use and the share, so it is asked once and kept:
   asked again after the desk starts again, when the window comes back to the front, and after a press it refused. */
let offered=null, focusWired=false;
function flagOfferedNow(){
  if(offered===null){
    offered=!!flagOffered();
    if(!focusWired && typeof addEventListener==="function"){
      focusWired=true;
      addEventListener("focus",()=>{
        const was=offered;
        offered=null;
        if(flagOfferedNow()!==was) hooks.render();
      });
    }
  }
  return offered;
}
function forgetFlagOffered(){ offered=null; }
/* The card whose bubble stands. */
let flagOpen="";
/* The cards with a flag or an outcome, read once per draw: every change to either draws again (card-flag.js, tell; an
   edition's take starts the desk again), so the others need no read of their own. */
let flagged=null;
function flagState(id){
  if(flagged && !flagged.has(id)) return null;
  const f=cardFlag(id);
  if(!f || (f.state==="answered" && f.outcome==="gone")) return null;
  return f;
}
/* What the card's markup depends on, for the render's signature. */
function flagSig(id){
  const f=flagState(id);
  return (flagOfferedNow()?"o":"")+(f?f.state+(f.outcome||"")+(f.author?"a":"")+(f.passed?"p":"")+(f.waits?"w":"")+(f.note||""):"")+(flagOpen===id?"+":"");
}
function flagButtonHtml(id){
  if(!flagOfferedNow() || !baseCard(id)) return "";
  const f=flagState(id), lit=!!f;
  const w=esc(f && f.state==="sent" ? t("Issue reported") : t("Report an issue with this reply"));
  return '<button type="button" class="flag-btn'+(lit?" on":"")+'" data-act="flag" title="'+w+'" aria-label="'+w+'" aria-pressed="'
    +(lit?"true":"false")+'" aria-expanded="'+(flagOpen===id?"true":"false")+'">'+ICON_FLAG+'</button>';
}
/* Reported, with the description, or what came of it, under the reply until it is withdrawn or closed. */
function flagLineHtml(id){
  const f=flagState(id);
  if(!f) return "";
  if(f.passed) return replyLine("e-line-flag", ICON_FLAG+esc(t("The team leader has passed this on to the catalog's author."))+(f.note ? " <q>"+esc(f.note)+"</q>" : ""), lineAct("unflag", t("Withdraw")));
  if(f.state==="sent") return replyLine("e-line-flag", ICON_FLAG+esc(f.waits ? t("Waiting to be sent") : t("Issue reported to the team leader"))+(f.note ? ": <q>"+esc(f.note)+"</q>" : ""),
    lineAct("note", f.note ? t("Change the description") : t("Add a description"))+lineAct("unflag", t("Withdraw")));
  return replyLine("e-line-ans", ICON_FLAG+esc(f.outcome==="changed" ? f.author ? t("The catalog's author has changed this reply.") : t("The team leader has corrected this reply.")
    : f.outcome==="unlisted" ? t("The team no longer uses this catalog, so this report is closed.")
    : f.author ? t("The catalog's author has looked and left it as it is.") : t("The team leader has looked and left it as it is.")), lineShut("seen"));
}
/* The line's acts (list-pointer.js): true where `act` was one of them. */
function flagLineAct(id, act){
  if(act==="note"){ closeFlagBubbles(); showFlagNote(id); }
  else if(act==="unflag") withdrawFlag(id);
  else if(act==="seen"){ flagSeen(id); hooks.render(); }
  else return false;
  return true;
}
const buttonOf=id=>document.querySelector('#list .card[data-id="'+cssEsc(id)+'"] > .chead .cacts [data-act="flag"]');

let closeOpen=null;
/* "back" gives the focus to the card's own button, as a close from inside the bubble does. */
function closeFlagBubbles(back){ if(closeOpen) closeOpen(back?"back":undefined); }
/* A press on the card's own button is its own to answer, never a press outside. */
function pressOnOwn(id, target){
  const b=buttonOf(id);
  return !!(b && b.contains(target));
}
/* A press that closed a bubble has yet to click: a redraw before that would replace what is under the pointer. */
function drawAfterPress(){
  const up=()=>{
    document.removeEventListener("pointerup",up,true);
    document.removeEventListener("pointercancel",up,true);
    setTimeout(()=>hooks.rebuildCards(),0);
  };
  document.addEventListener("pointerup",up,true);
  document.addEventListener("pointercancel",up,true);
}
/* One bubble at a time. Its own close and a press anywhere outside it close it, and so does a view left behind or another
   bubble opening; `after` runs on every one of those ways once it has gone. */
function flagBubble(id, html, origin, width, after){
  closeFlagBubbles();
  const el=document.createElement("div");
  el.className="bub bub-ask e-flag-bub";
  el.setAttribute("role","dialog");
  el.setAttribute("data-side","none");
  el.setAttribute("aria-labelledby","eFlagT");
  el.innerHTML=html;
  cutLeaves();
  document.body.appendChild(el);
  hangBubble(el, origin, {width:width, leave:()=>close()});
  const outside=e=>{ if(!el.contains(e.target) && !pressOnOwn(id, e.target)) close("outside"); };
  /* Closed from inside, the focus goes back to the card's own button. */
  const close=how=>{
    if(closeOpen!==close) return;
    closeOpen=null;
    const back=how==="back" || (!how && el.contains(document.activeElement));
    document.removeEventListener("pointerdown",outside,true);
    dismissNode(el);
    after();
    /* The session hears at once what is still typed: the key that closed goes up outside the bubble. */
    if(typeof hooks.saveSession==="function") hooks.saveSession();
    if(how==="outside") drawAfterPress(); else hooks.render();
    const to=back && buttonOf(id);
    if(to) try{ to.focus({preventScroll:true}); }catch(e){}
  };
  closeOpen=close;
  document.addEventListener("pointerdown",outside,true);
  return {el:el, close:close};
}
/* A flag taken back, with its Undo: the reply flagged again, the note with it. A flag that still stands after the press could not
   be withdrawn. */
function withdrawFlag(id){
  const had=cardFlag(id);
  if(!unflagCard(id)){
    const f=cardFlag(id);
    if(f && f.state==="sent") toastRefusal(t("The change could not be saved on this computer, so the report was not withdrawn. If it was already sent, the team leader still sees it."));
    return;
  }
  offerUndo("Report withdrawn", ()=>{
    flagCard(id, had && had.note);
    hooks.render();
  });
}
/* WHAT IS TYPED AND NOT SENT waits for its reply and catalog, in this run and, through typing-aside.js, past a restart.
   It is never sent by itself; Cancel and Esc drop it. */
const typed=new Map();
const typedKey=(at,id)=>at+"\n"+id;
/* The box in the bubble that stands: `base` is what it opens with where nothing typed waits. */
let noteBox=null;
function keepTyped(box, into){
  const key=typedKey(box.at, box.id), v=box.el.value;
  if(v===box.base) into.delete(key); else into.set(key, {card:box.id, note:v, at:box.at});
}
function flagTypingNow(){
  const all=new Map(typed);
  if(noteBox && noteBox.el.isConnected) keepTyped(noteBox, all);
  return all.size ? Array.from(all.values()) : null;
}
function flagTypingBack(kept){
  (Array.isArray(kept) ? kept : []).forEach(d=>{
    if(!d || typeof d.card!=="string" || typeof d.note!=="string" || typeof d.at!=="string") return;
    if(!typed.has(typedKey(d.at, d.card))) typed.set(typedKey(d.at, d.card), {card:d.card, note:d.note, at:d.at});
  });
}
/* Send: the flag as the box reads. A line break or a tab, which the flag cannot keep, is a space. `base` is the note of the flag
   the bubble was opened over, or null where none stood. True once nothing is left to send. */
function sendFlag(id, text, base){
  const v=String(text).replace(/[\u0000-\u001f\u007f]+/g," ").trim().slice(0,500);
  const f=cardFlag(id);
  if(f && f.state==="sent"){
    /* An empty box over a flag that arrived while the bubble stood takes nothing from it. */
    if(v===f.note || (base===null && !v)) return true;
    const changed=flagNote(id, v);
    if(changed && changed.refused){ toastRefusal(t("The description could not be saved on this computer. The report itself was kept.")); return false; }
    return true;
  }
  /* The answer arrived while the bubble stood over the flag. */
  if(base!==null){
    if(v===base) return true;
    toastRefusal(t("The description was not sent: this report is already closed."));
    return false;
  }
  const got=flagCard(id, v);
  if(got && !got.refused) return true;
  if(got && got.refused==="full") toastRefusal(t("Not sent: 100 of your reports are open, which is the limit. Withdrawing one makes room."));
  else if(got && got.refused==="not-written") toastRefusal(t("Not sent: the report could not be saved on this computer."));
  else { if(got && got.refused==="not-offered") offered=null; toastRefusal(t("Not sent: this reply can no longer be reported.")); }
  return false;
}
/* The bubble that sends: nothing leaves before Send, and an answer on the reply is told as seen only then. Over a report
   that stands it takes the description alone. */
function showFlagNote(id){
  const f=cardFlag(id), standing=!!f && f.state==="sent", at=eLayer();
  const base=standing ? f.note : "", key=typedKey(at, id), kept=typed.get(key), hint=t("Description (optional)");
  flagOpen=id;
  hooks.render();
  let settled=false;
  const b=flagBubble(id,
    '<h3 id="eFlagT">'+esc(standing ? t("Description for the team leader") : t("Report an issue with this reply"))+'</h3>'
    +(standing ? "" : '<p>'+esc(t("Asks the team leader to review this reply. A description helps them assess the issue."))+'</p>')
    +'<input type="text" class="e-flag-note" maxlength="500" value="'+esc(kept ? kept.note : base)+'" placeholder="'+esc(hint)+'" aria-label="'+esc(hint)+'" spellcheck="false" autocomplete="off">'
    +'<div class="tour-actions"><button type="button" class="btn" data-flag="cancel">'+esc(t("Cancel"))+'</button>'
    +'<button type="button" class="btn primary" data-flag="send">'+esc(t("Send"))+'</button></div>',
    ()=>replyText(id)||buttonOf(id), 372, ()=>{
      if(flagOpen===id) flagOpen="";
      if(settled) typed.delete(key); else keepTyped(noteBox, typed);
      noteBox=null;
    });
  const note=b.el.querySelector(".e-flag-note");
  noteBox={id:id, el:note, base:base, at:at};
  /* Sent or cancelled: nothing typed stays. */
  const done=()=>{ settled=true; b.close("back"); };
  const send=()=>{ if(sendFlag(id, note.value, standing ? base : null)) done(); };
  b.el.addEventListener("keydown",e=>{
    if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); done(); }
    else if(e.key==="Enter" && e.target===note && !e.isComposing){ e.preventDefault(); send(); }
  });
  b.el.querySelector('[data-flag="cancel"]').onclick=done;
  b.el.querySelector('[data-flag="send"]').onclick=send;
  /* The caret after what the box holds, so more typing follows it. */
  try{ note.focus({preventScroll:true}); note.setSelectionRange(note.value.length, note.value.length); }catch(e){}
}
/* The card's button opens the bubble and sends nothing; while its bubble stands, it closes it. */
function flagPressed(id){
  if(closeOpen && flagOpen===id){ closeFlagBubbles(true); return; }
  closeFlagBubbles();
  showFlagNote(id);
}
/* An outcome whose card the edition took away is told as seen, after the draw that found it. */
let goneAsked=false;
function flagFrame(){
  let ended=[];
  try{
    ended=flagEndedIds();
    flagged=new Set(flagIds().concat(ended));
  }catch(e){ flagged=null; }
  if(goneAsked) return;
  const gone=ended.filter(id=>{ const f=cardFlag(id); return f && f.outcome==="gone"; });
  if(!gone.length) return;
  goneAsked=true;
  setTimeout(()=>{ goneAsked=false; gone.forEach(id=>flagSeen(id)); },0);
}

export {
  flagOfferedNow,
  forgetFlagOffered,
  flagSig,
  flagButtonHtml,
  flagLineHtml,
  flagLineAct,
  flagPressed,
  flagTypingNow,
  flagTypingBack,
  closeFlagBubbles,
  flagFrame
};
