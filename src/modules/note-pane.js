import { placeBubble } from "./bubble.js";
import { findCard, noteFor, cardTitle, cardText } from "./card-model.js";
import { uiLang } from "./ui-lang.js";
import { plBindHtml } from "./pl-bind.js";
import { esc } from "./esc.js";
import { cutLeaves, dismissNode } from "./motion.js";
import { deckReach } from "./deck.js";
import { cssEsc } from "./css-esc.js";
import { intentEl } from "./dom.js";
import { entrySel, semiKind, railMarkIdx, railMarkUsed } from "./app-state.js";
import { listEntryEls } from "./entry-walk.js";
import { screenOn } from "./screen-tabs.js";
// The note beside a card: the family's bubble, and the hover that opens it.

/* THE NOTE IS A CALLOUT, NOT A BOX ON THE CARD: the family's bubble, placed by the family's
   routine with the whole card as its target. It closes on anything that moves the ground under
   it - a click elsewhere, Esc, a scroll, a resize, a render - so it can never be stale.
   BELOW THE CARD, NOT BESIDE IT: side-first always landed on the neighbouring column's card
   wherever the list has more than one, and below is the only side a three-column list leaves. */
/* THE NOTE'S VOICE IS ONE TOKEN, --note-voice in the sheet: `paper` for the catalog author's
   own words, which is what a note is and what the person asked to see, or `blue` for the
   program's own bubble. Read at open, so flipping the token and reopening the note shows the
   other. Everything else about the two is identical, which is the finding: one shape carries
   three voices and one colour does not. */
let notePaneEl=null, notePaneBtn=null;
function notePaneOpen(){ return !!notePaneEl; }
function closeNotePane(){
  noteKeyed=false;
  if(notePaneEl){ dismissNode(notePaneEl); notePaneEl=null; }
  if(notePaneBtn){ notePaneBtn.setAttribute("aria-expanded","false"); notePaneBtn=null; }
}
function toggleNotePane(btn, id){
  if(notePaneBtn===btn){ closeNotePane(); return; }
  openNotePane(btn.closest(".card"), id, btn);
}
function openNotePane(card, id, btn){
  closeNotePane();
  const m=findCard(id), note=m&&noteFor(m);
  if(!card||!note) return;
  const pane=document.createElement("div");
  const voice=(getComputedStyle(document.documentElement).getPropertyValue("--note-voice")||"").trim();
  pane.className="tour-card bub note-pane"+(voice==="blue"?"":" paper");
  pane.id="notePane"; pane.setAttribute("role","note");
  // A token named in a note wears the chip the macro gives it, not its braces.
  cutLeaves();
  /* Each line is Polish only where the card holds it in Polish; one falling back to the primary language is left as written. */
  const pl=f=>uiLang()==="pl" && !!cardText(m,f,"pl");
  const head=esc(cardTitle(m)), body=esc(note).replace(/\{([A-Z_]+)\}/g,'<span class="fillmiss">$1</span>');
  pane.innerHTML='<h3>'+(pl("t") ? plBindHtml(head) : head)+'</h3><p>'+(pl("note") ? plBindHtml(body) : body)+'</p>';
  document.body.appendChild(pane);
  // A few pixels of air around the card, so the pointer lands off its edge rather than on it; an
  // open deck counts down to its last reply.
  const pad=4, cr=card.getBoundingClientRect(), reach=deckReach(card);
  placeBubble(pane, {top:cr.top-pad, left:cr.left-pad, width:cr.width+pad*2, height:cr.height+reach+pad*2},
    {width:320});
  notePaneEl=pane; notePaneBtn=btn||null; if(btn) btn.setAttribute("aria-expanded","true");
  requestAnimationFrame(()=>{ if(notePaneEl===pane) pane.classList.add("in"); });
}
/* Hover opens the note where a hover exists; a rest of a third of a second,
   so a sweep across the list opens nothing. Leaving the card closes it unless the pointer went
   into the pane, and leaving the pane closes it unless it went back to the card. */
let noteHoverT=0, noteHoverCard=null;
function noteHoverOn(){ return matchMedia("(hover:hover)").matches; }
function noteHoverLeave(to){
  clearTimeout(noteHoverT); noteHoverT=0;
  if(to && ((to.closest && to.closest(".note-pane")) || (noteHoverCard && noteHoverCard.contains(to)))) return;
  noteHoverCard=null;
  if(notePaneEl && !notePaneBtn) closeNotePane();
}
/* THE KEYS OPEN IT TOO, a third of a second after the last one, on the reply they have come to. The next key closes it before that key's own
   work, so Escape does its usual work at once; only a note opened by its button takes an Escape of its own. */
let noteKeyT=0, noteKeyed=false, noteKeyGo=null;
/* The block Enter would copy: the marked one, or else, over a search's results with no scenario waiting to be taken, their first. */
function noteKeyBlock(){
  if(entrySel) return {id:entrySel.id, vi:entrySel.vi};
  const a=document.activeElement;
  if(screenOn || !intentEl || !String(intentEl.value||"").trim() || (a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName)))) return null;
  if(semiKind==="intent" && railMarkIdx>=0 && !railMarkUsed) return null;
  const el=listEntryEls()[0], card=el && el.closest(".card[data-id]");
  return card ? {id:card.dataset.id, vi:+el.dataset.v} : null;
}
const noteKeyName=b=>b ? b.id+" "+b.vi : "";
function noteKeyRest(){ clearTimeout(noteKeyT); noteKeyT=setTimeout(()=>{ noteKeyT=0; noteKeyGo(); },300); }
function noteKey(e){
  if(/^(Shift|Control|Alt|Meta)$/.test(e.key)) return;
  if(notePaneEl && !notePaneBtn && (noteKeyed || e.key==="Escape")) closeNotePane(); /* plant:note-keys-close */
  const was=noteKeyName(noteKeyBlock());
  noteKeyGo=()=>{
    const at=noteKeyBlock();
    if(!at || noteKeyName(at)===was || !document.body.classList.contains("e-kbdnav")) return;
    const card=document.querySelector('#list .card[data-id="'+cssEsc(at.id)+'"]');
    if(card && card.querySelector('[data-act="note"]')){ openNotePane(card, at.id, null); noteKeyed=notePaneOpen(); }
  };
  noteKeyRest();
}
/* Everything that moves the ground under the pane closes it, so it can never be stale.
   A module may not register a listener at load: boot calls this at the old position. */
function wireNotePane(){
  document.addEventListener("mouseover",e=>{
    if(!noteHoverOn()) return;
    const pane=e.target.closest(".note-pane");
    if(pane) return;
    const card=e.target.closest("#list .card[data-id]");
    if(!card){ noteHoverLeave(e.target); return; }
    if(card===noteHoverCard) return;
    noteHoverLeave(null);
    noteHoverCard=card;
    if(!card.querySelector('[data-act="note"]')) return;
    noteHoverT=setTimeout(()=>{ noteHoverT=0; if(noteHoverCard===card && noteHoverOn()) openNotePane(card, card.dataset.id, null); },300);
  });
  document.addEventListener("mouseout",e=>{
    if(!noteHoverCard && !notePaneEl) return;
    const to=e.relatedTarget;
    const from=e.target.closest(".note-pane") || e.target.closest("#list .card[data-id]");
    if(from && !(to && from.contains(to))) noteHoverLeave(to);
  });
  document.addEventListener("click",e=>{
    if(notePaneEl && !notePaneEl.contains(e.target) && !(notePaneBtn&&notePaneBtn.contains(e.target))) closeNotePane();
  },true);
  // On the window and capturing, so it runs before any key's own work.
  addEventListener("keydown",noteKey,true);
  /* A walk's own scroll is still running when the rest ends, so the rest starts again from it. */
  addEventListener("scroll",()=>{ if(notePaneEl) closeNotePane(); if(noteKeyT) noteKeyRest(); },true);
  addEventListener("resize",()=>{ if(notePaneEl) closeNotePane(); });
}
export {
  noteHoverOn,
  notePaneOpen,
  closeNotePane,
  toggleNotePane,
  openNotePane,
  wireNotePane,
};
