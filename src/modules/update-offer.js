/* The update offer: the release the shell offers, shown as a dot on the Menu button, the Menu's first row, and two lines in Settings'
   About. The shell reads and judges the note and opens the release page (shell/updates/updates.cjs says what its one state holds); the
   page only shows what the shell answered, and shows nothing in a browser. */
import { $ } from "./dom.js";
import { eHost } from "./host.js";
import { t } from "./ui-lang.js";

let updateNow={is:"unchecked", version:""};
/* What the shell's state is called while a release stands on offer, in whatever part of its way. */
const OFFERED=["out","downloading","stopped","ready","preparing","refused","downloaded","admin"];

function updateHost(){
  const h=eHost();
  return h && typeof h.updateState==="function" ? h : null;
}
/* The shell's answer as the page keeps it; one not shaped as a state is a look that could not be made. */
function updateRead(v){
  const o=v && typeof v==="object" ? v : {}, is=typeof o.is==="string" ? o.is : "";
  const version=typeof o.version==="string" && /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}(-test\.[0-9]{1,3})?$/.test(o.version) ? o.version : "";
  return OFFERED.indexOf(is)>=0 && !version ? {is:"unchecked", version:""} : {is, version};
}
/* The release offered, or "": only then is there a page to open. `watchOffer` hears each change of the answer. */
function updateOffered(){ return OFFERED.indexOf(updateNow.is)>=0 ? updateNow.version : ""; }
let offerWatch=null;
function watchOffer(fn){ offerWatch=fn; }
function openUpdatePage(){
  const h=updateHost();
  if(!h || typeof h.openUpdatePage!=="function") return;
  try{ Promise.resolve(h.openUpdatePage()).catch(()=>{}); }catch(e){ /* the shell has gone */ }
}
/* Settings' About under a host: the running release, then the offered one, the newest, or that the look could not be made.
   null in a browser, where nothing is looked for. */
function updateAbout(running){
  if(!updateHost()) return null;
  const is=updateNow.is, offer=updateOffered();
  const second=offer ? t("Newest available: {VERSION}").split("{VERSION}").join(offer)
    : is==="newest" || is==="installed" ? t("This is the newest version.")
    : is==="none" || is==="withdrawn" ? t("No version newer than this build has been published.")
    : t("Whether a newer version exists could not be checked just now.");
  return { lines:[t("This version: {VERSION}").split("{VERSION}").join(String(running)), second], offer };
}
function syncUpdateOffer(){
  const v=updateHost() ? updateOffered() : "";
  const btn=$("#settingsBtn"), dot=$("#updDot"), row=$("#menuUpdate"), sep=$("#menuUpdateSep");
  const words=t("Etiuda Desk {VERSION} is available").split("{VERSION}").join(v);
  if(dot){
    dot.hidden=!v;
    if(v){
      const said=t("A newer Etiuda Desk is available: {VERSION}").split("{VERSION}").join(v);
      dot.setAttribute("aria-label", said);
      dot.title=said;
    }
  }
  // The desk's node page builds a Menu button without removeAttribute (as paintMenuIcons notes for insertAdjacentHTML).
  if(btn && typeof btn.removeAttribute==="function"){ if(v) btn.setAttribute("aria-describedby","updDot"); else btn.removeAttribute("aria-describedby"); }
  if(row){
    row.hidden=!v;
    const head=$("#menuUpdateT"), see=$("#menuUpdateSee");
    if(head) head.textContent=v ? words : "";
    if(see){ see.textContent=t("See what's new"); see.title=t("Opens the page of this release"); }
  }
  if(sep) sep.hidden=!v;
  if(offerWatch) offerWatch();
}
/* The shell's answer at boot, then each one it sends. */
function wireUpdateOffer(){
  const h=updateHost();
  if(!h) return;
  try{ updateNow=updateRead(h.updateState()); }catch(e){ updateNow=updateRead(null); }
  if(typeof h.onUpdate==="function") h.onUpdate(v=>{ updateNow=updateRead(v); syncUpdateOffer(); });
  syncUpdateOffer();
}

export {
  openUpdatePage,
  syncUpdateOffer,
  updateAbout,
  updateOffered,
  updateRead,
  watchOffer,
  wireUpdateOffer
};
