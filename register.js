/* Apply Times New Roman across college-login.html to match staff-attendance.html (keeping Noto Sans Kannada for Kannada header) */
(function applyCollegeLoginTnrFont(){
 if(document.getElementById("pragathi-college-login-tnr-style"))return;
 const st=document.createElement("style");
 st.id="pragathi-college-login-tnr-style";
 st.textContent=`
  html, body, h1, h2, h3, h4, h5, h6, p, div, span, a, li, ul, ol, label,
  button, input, select, textarea, table, thead, tbody, tr, th, td, caption, small, strong, b {
   font-family: "Times New Roman", Times, Georgia, "Noto Sans Kannada", serif !important;
  }
  .brand .kn {
   font-family: "Nudi27e", "Noto Sans Kannada", sans-serif !important;
   font-weight: 400 !important;
  }
  code, pre, #authJsonPreview {
   font-family: Consolas, "Courier New", monospace !important;
  }
 `;
 (document.head||document.documentElement).appendChild(st);
})();

const D="register-data",SK="pragathi-reg-key",PK="pragathi-pgtse-key",LK="pragathi-login-label",RK="pragathi-login-role",PRMK="pragathi-login-perms",UIDK="pragathi-login-uid",AK="pragathi-admin-secret",MARK="PRAGATI-REGISTER-OK";
const WEEKLY_API_URL=(typeof C!=="undefined"&&C.weeklyResult)||"https://script.google.com/macros/s/AKfycbwKcUZlSB6Dry2twvmPiT2gXS7dOcd0J3AoqNxU3arFuYECnQEdHj_OMyDQE5ZXXLscYw/exec";
const ATTENDANCE_API_URL=(typeof C!=="undefined"&&C.attendanceApi)||"https://script.google.com/macros/s/AKfycbzx5jA-pT7gvM1O8IbncsHbbiDUysATtbBuhHzVj8kIys2ne4nG5G10mkT2pxMdZ6Q/exec";
const DEFAULT_TEACHER_PERMS={dash:true,pgtse:true,reg:true,exam:true,att:false,mdb:false};
const FULL_ADMIN_PERMS={dash:true,pgtse:true,reg:true,exam:true,att:true,mdb:true};

let KEY=null,ALL=[],PG=[],PGRES=[],PGRES_LOADED=false,PG_LOADED=false;
let USER_ROLE="admin",USER_PERMS={...FULL_ADMIN_PERMS},USER_UID="",ADMIN_SECRET_B64="",CLOUD_AUTH_READY=false;
const imgs={},crops={};
const hex=h=>Uint8Array.from(String(h||"").match(/../g)||[],x=>parseInt(x,16));
const toHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const bytesToB64=u8=>btoa(String.fromCharCode(...new Uint8Array(u8)));
const b64ToBytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const isAdmin=()=>USER_ROLE==="admin";
const canTab=k=>isAdmin()||Boolean(USER_PERMS&&USER_PERMS[k]);

async function sha256Hex(str){
 const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(str||"")));
 return toHex(buf);
}

async function importAdminAesKey(secretB64){
 return crypto.subtle.importKey("raw",b64ToBytes(secretB64),"AES-GCM",false,["encrypt","decrypt"]);
}

async function dec(name){
 const r=await fetch(`${D}/${name}`);
 if(!r.ok)throw new Error(`Could not load ${name}`);
 const b=new Uint8Array(await r.arrayBuffer());
 return crypto.subtle.decrypt({name:"AES-GCM",iv:b.slice(0,12)},KEY,b.slice(12));
}

function saveSessionState(rawKeyBytes,role,label,perms,uid,userStr,passForAdmin,adminSecB64){
 USER_ROLE=role==="admin"?"admin":"teacher";
 USER_PERMS=USER_ROLE==="admin"?{...FULL_ADMIN_PERMS}:{...DEFAULT_TEACHER_PERMS,...(perms||{})};
 USER_UID=String(uid||"");
 ADMIN_SECRET_B64=USER_ROLE==="admin"?String(adminSecB64||""):"";
 try{
  sessionStorage.setItem(SK,bytesToB64(rawKeyBytes));
  sessionStorage.setItem(RK,USER_ROLE);
  sessionStorage.setItem(LK,label||userStr||"");
  sessionStorage.setItem(PRMK,JSON.stringify(USER_PERMS));
  sessionStorage.setItem(UIDK,USER_UID);
  sessionStorage.setItem("pragathi-login-user",String(userStr||"").trim());
  if(USER_ROLE==="admin"){
   if(passForAdmin)sessionStorage.setItem(PK,String(passForAdmin).trim());
   if(ADMIN_SECRET_B64)sessionStorage.setItem(AK,ADMIN_SECRET_B64);
   else sessionStorage.removeItem(AK);
  }else{
   sessionStorage.removeItem(AK);
   sessionStorage.removeItem(PK);
  }
 }catch{}
}

async function unlock(u,p){
 const uTrim=String(u||"").trim(), uLow=uTrim.toLowerCase();
 // 1. Check Cloud Role-Based Auth (Admin + Controlled Teacher Logins) on Google Drive first
 let cloudRes=null;
 try{
  const r=await fetch(`${WEEKLY_API_URL}?action=getCollegeAuth&_t=${Date.now()}`,{cache:"no-store"});
  if(r.ok)cloudRes=await r.json();
 }catch{}

 if(cloudRes&&cloudRes.status==="success"&&cloudRes.configured===true&&Array.isArray(cloudRes.users)&&cloudRes.users.length){
  CLOUD_AUTH_READY=true;
  // Check disabled accounts first so a disabled teacher gets a clear message without ever receiving her wrapped key
  for(const entry of cloudRes.users){
   if(entry.enabled===false&&entry.salt&&entry.uHash){
    const h=await sha256Hex(`${uLow}:${entry.salt}`);
    if(h===entry.uHash){
     return{ok:false,msg:"⛔ This login has been disabled by the Admin. Please contact the College Office."};
    }
   }
  }
  const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(`${uLow}:${p}`),"PBKDF2",false,["deriveKey"]);
  for(const entry of cloudRes.users){
   if(entry.enabled===false||!entry.wrapped||!entry.salt||!entry.iv)continue;
   try{
    const kek=await crypto.subtle.deriveKey({name:"PBKDF2",salt:hex(entry.salt),iterations:entry.iter||150000,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["decrypt"]);
    const plainBuf=await crypto.subtle.decrypt({name:"AES-GCM",iv:hex(entry.iv)},kek,hex(entry.wrapped));
    let rawKeyBytes=null, decLabel=uTrim, decRole=entry.role==="admin"?"admin":"teacher", decAdminSec="";
    try{
     const obj=JSON.parse(new TextDecoder().decode(plainBuf));
     if(obj&&obj.masterB64){
      rawKeyBytes=b64ToBytes(obj.masterB64);
      decLabel=obj.label||uTrim;
      decRole=(entry.role==="admin"&&obj.adminSecretB64)?"admin":"teacher";
      decAdminSec=decRole==="admin"?String(obj.adminSecretB64||""):"";
     }
    }catch{
     rawKeyBytes=new Uint8Array(plainBuf);
    }
    if(!rawKeyBytes||rawKeyBytes.length!==32)continue;
    KEY=await crypto.subtle.importKey("raw",rawKeyBytes,"AES-GCM",true,["decrypt"]);
    if(new TextDecoder().decode(await dec("check"))===MARK){
     saveSessionState(rawKeyBytes,decRole,decLabel,entry.perms,entry.id,uTrim,p,decAdminSec);
     return{ok:true};
    }
   }catch{}
  }
  KEY=null;
  return{ok:false,msg:"Wrong username or password. Please try again or contact the Admin."};
 }

 // 2. First-time setup fallback (before Cloud Auth is configured on Drive): use register-data/meta.json
 try{
  const m=await (await fetch(`${D}/meta.json?_t=${Date.now()}`,{cache:"no-store"})).json();
  if(Array.isArray(m.users)&&m.users.length){
   const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(`${uLow}:${p}`),"PBKDF2",false,["deriveKey"]);
   for(const entry of m.users){
    try{
     const kek=await crypto.subtle.deriveKey({name:"PBKDF2",salt:hex(entry.salt),iterations:entry.iter||150000,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["decrypt"]);
     const rawKey=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:hex(entry.iv)},kek,hex(entry.wrapped)));
     KEY=await crypto.subtle.importKey("raw",rawKey,"AES-GCM",true,["decrypt"]);
     if(new TextDecoder().decode(await dec("check"))===MARK){
      saveSessionState(rawKey,"admin",entry.label||uTrim,FULL_ADMIN_PERMS,"legacy_admin",uTrim,p,"");
      return{ok:true};
     }
    }catch{}
   }
   KEY=null;
   return{ok:false,msg:"Wrong username or password. Please try again or call the office."};
  }
  const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(`${uTrim}:${p}`),"PBKDF2",false,["deriveKey"]);
  KEY=await crypto.subtle.deriveKey({name:"PBKDF2",salt:hex(m.salt),iterations:m.iter,hash:"SHA-256"},base,{name:"AES-GCM",length:256},true,["decrypt"]);
  if(new TextDecoder().decode(await dec("check"))!==MARK)throw 0;
  const rawKey=new Uint8Array(await crypto.subtle.exportKey("raw",KEY));
  saveSessionState(rawKey,"admin","Admin",FULL_ADMIN_PERMS,"legacy_admin",uTrim,p,"");
  return{ok:true};
 }catch{
  KEY=null;
  return{ok:false,msg:"Wrong username or password. Please try again or call the office."};
 }
}

async function verifyTeacherStillActive(silent=true){
 if(isAdmin()||!USER_UID)return true;
 try{
  const r=await fetch(`${WEEKLY_API_URL}?action=checkTeacherSession&uid=${encodeURIComponent(USER_UID)}&_t=${Date.now()}`,{cache:"no-store"});
  const d=await r.json();
  if(d&&d.status==="success"){
   if(d.active===false){
    out("⛔ Your login has been disabled or removed by the Admin.");
    return false;
   }
   if(d.perms){
    const prevStr=JSON.stringify(USER_PERMS);
    USER_PERMS={...DEFAULT_TEACHER_PERMS,...d.perms};
    const nextStr=JSON.stringify(USER_PERMS);
    try{sessionStorage.setItem(PRMK,nextStr);}catch{}
    if(!silent&&prevStr!==nextStr)openFirstAllowedTab();
   }
  }
 }catch{}
 return true;
}

async function restore(){
 try{
  const s=sessionStorage.getItem(SK);
  if(!s)return false;
  KEY=await crypto.subtle.importKey("raw",b64ToBytes(s),"AES-GCM",true,["decrypt"]);
  if(new TextDecoder().decode(await dec("check"))!==MARK)throw 0;
  USER_ROLE=sessionStorage.getItem(RK)==="teacher"?"teacher":"admin";
  USER_UID=sessionStorage.getItem(UIDK)||"";
  ADMIN_SECRET_B64=USER_ROLE==="admin"?(sessionStorage.getItem(AK)||""):"";
  if(USER_ROLE==="admin"){
   USER_PERMS={...FULL_ADMIN_PERMS};
  }else{
   try{USER_PERMS={...DEFAULT_TEACHER_PERMS,...JSON.parse(sessionStorage.getItem(PRMK)||"{}")};}
   catch{USER_PERMS={...DEFAULT_TEACHER_PERMS};}
   const stillOk=await verifyTeacherStillActive(true);
   if(!stillOk)return false;
  }
  return true;
 }catch{KEY=null;return false}
}

const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const band=v=>{const m=/^\s*(II|I)\s*\.?\s*PUC/i.exec(v||"");return m?m[1].toUpperCase()+" PUC":""};
const cls=s=>band(s.class_admitted)||"Other";
const CATEGORIES=["Cat-I","II A","II B","III A","III B","SC","ST","General","Other"];
function normCat(txt){
 const u=String(txt||"").toUpperCase();
 if(/III\s*B/.test(u))return"III B";
 if(/III\s*A/.test(u))return"III A";
 if(/II\s*B/.test(u))return"II B";
 if(/II\s*A|CAT-II\b|C-2\b/.test(u))return"II A";
 if(/\bSC\b/.test(u))return"SC";
 if(/\bST\b/.test(u))return"ST";
 if(/CAT-I\b|\bC-I\b|\bI\s*A\b/.test(u))return"Cat-I";
 if(u.includes("GENERAL"))return"General";
 return"Other";
}

const app=$("#app");

function gate(msg=""){
 if(!msg&&location.protocol==="file:")msg="This page is opened from a file on your computer, so the register cannot load. Publish the site (Cloudflare Pages / Netlify) and log in on the live address.";
 app.innerHTML=`<div class="gate"><header><h2>College Login</h2><p style="margin:6px 0 0;color:#cfdaf5;font-size:14px">Sign in with your authorized Admin or Teacher account.</p></header>
<form id="lf"><label>Username<input name="u" autocomplete="username" placeholder="Enter username"></label><label>Password<input name="p" type="password" autocomplete="current-password" placeholder="Enter password"></label><button class="btn b3" style="width:100%;margin:16px 0 0" id="lb">Sign in</button>${msg?`<div class="msg" role="status">${msg}</div>`:""}</form></div>`;
 $("#lf").onsubmit=async e=>{
  e.preventDefault();
  const f=new FormData(e.target),u=f.get("u"),p=f.get("p");
  if(!u||!p)return gate("Enter the username and password.");
  if(location.protocol==="file:")return gate("This page is opened from a file on your computer, so the register cannot load. Publish the site (Cloudflare Pages / Netlify) and log in on the live address.");
  $("#lb").textContent="Signing in…";$("#lb").disabled=true;
  const res=await unlock(u,p);
  res&&res.ok?start():gate((res&&res.msg)||"Wrong username or password. Please try again or call the office.");
 };
}

function openFirstAllowedTab(){
 if(canTab("dash"))return homeDash();
 if(canTab("exam"))return examHubView();
 if(canTab("att"))return staffAttendanceView();
 if(canTab("reg"))return regDash();
 if(canTab("pgtse"))return pgResView();
 if(isAdmin()||canTab("mdb"))return settingsMasterDbView();
 app.innerHTML=hd("No Sections Enabled")+`<div class="card" style="background:#fff;padding:24px;text-align:center;"><p style="color:#b91c1c;font-weight:700;">No modules are currently enabled for your login. Please contact the Admin.</p></div>`;
 $("#lo").onclick=()=>out();
}

async function start(){
 app.innerHTML="<p>Loading College Portal…</p>";
 ALL=JSON.parse(new TextDecoder().decode(await dec("students")));
 openFirstAllowedTab();
 if(canTab("pgtse")||canTab("dash")){
  loadPgtseResultsQuiet();
  loadPgtseAppsQuiet();
 }
}

function out(reason=""){
 const d=$("#omrPersistentHost");if(d)d.remove();const d2=$("#offlineOmrHost");if(d2)d2.remove();const d3=$("#staffAttendanceHost");if(d3)d3.remove();const p=$("#parentOmrCorner");if(p)p.remove();OMR_LAST_STATUS=null;OFFLINE_LAST_STATUS=null;
 KEY=null;ALL=[];PG=[];PGRES=[];PGRES_LOADED=false;PG_LOADED=false;
 USER_ROLE="admin";USER_PERMS={...FULL_ADMIN_PERMS};USER_UID="";ADMIN_SECRET_B64="";
 for(const u of Object.values(imgs))URL.revokeObjectURL(u);
 for(const u of Object.values(crops))URL.revokeObjectURL(u);
 try{
  sessionStorage.removeItem(SK);sessionStorage.removeItem(PK);
  sessionStorage.removeItem("pragathi-login-user");sessionStorage.removeItem(LK);
  sessionStorage.removeItem(RK);sessionStorage.removeItem(PRMK);
  sessionStorage.removeItem(UIDK);sessionStorage.removeItem(AK);
 }catch{}
 gate(typeof reason==="string"?reason:"");
}

let PGTSE_ACTIVE_SUB="results", EXAM_ACTIVE_SUB="online";
let OMR_LAST_STATUS=null, OMR_LAST_UPLOADED=0, OFFLINE_LAST_STATUS=null;

function ensureOmrDock(){
 let dock=$("#omrPersistentHost");
 if(!dock){
  dock=document.createElement("div");
  dock.id="omrPersistentHost";
  dock.className="wrap";
  dock.style.display="none";
  dock.innerHTML=`<div style="background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.06);margin-top:4px"><iframe id="omrReaderFrame" src="pgtse-omr-reader.html?embed=1" title="PGTSE-2027 Read OMR Module" style="width:100%;height:86vh;min-height:760px;border:none;display:block"></iframe></div>`;
  app.parentNode.insertBefore(dock, app.nextSibling);
 }
 return dock;
}

function ensureOfflineOmrDock(){
 let dock=$("#offlineOmrHost");
 if(!dock){
  dock=document.createElement("div");
  dock.id="offlineOmrHost";
  dock.className="wrap";
  dock.style.display="none";
  dock.innerHTML=`<div style="background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.06);margin-top:4px"><iframe id="offlineOmrFrame" src="offline-omr-exam.html?embed=1" title="Offline Exam (OMR Based)" style="width:100%;height:88vh;min-height:780px;border:none;display:block"></iframe></div>`;
  app.parentNode.insertBefore(dock, app.nextSibling);
 }
 return dock;
}

function ensureStaffAttendanceDock(){
 let dock=$("#staffAttendanceHost");
 if(!dock){
  dock=document.createElement("div");
  dock.id="staffAttendanceHost";
  dock.className="wrap";
  dock.style.display="none";
  dock.innerHTML=`<div style="background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.06);margin-top:4px"><iframe id="staffAttendanceFrame" src="staff-attendance.html" title="Staff Attendance Management" style="width:100%;height:86vh;min-height:760px;border:none;display:block;background:#fff"></iframe></div>`;
  app.parentNode.insertBefore(dock, app.nextSibling);
 }
 return dock;
}

function hideOmrDock(){
 const d1=$("#omrPersistentHost");if(d1)d1.style.display="none";
 const d2=$("#offlineOmrHost");if(d2)d2.style.display="none";
 const d3=$("#staffAttendanceHost");if(d3)d3.style.display="none";
 updateParentCornerPill();
}

function updateParentCornerPill(){
 const d1=$("#omrPersistentHost"), d2=$("#offlineOmrHost");
 const vis1=d1&&d1.style.display!=="none", vis2=d2&&d2.style.display!=="none";
 let pill=$("#parentOmrCorner");
 const st1=OMR_LAST_STATUS, st2=OFFLINE_LAST_STATUS;
 const busy1=st1&&!vis1&&(st1.readingCnt>0||st1.upQueued>0||st1.upErr>0);
 const busy2=st2&&!vis2&&(st2.readingCnt>0||st2.pubStatus==="uploading");
 if(!busy1&&!busy2){
  if(pill)pill.style.display="none";
  return;
 }
 if(!pill){
  pill=document.createElement("div");
  pill.id="parentOmrCorner";
  document.body.appendChild(pill);
 }
 pill.style.display="block";
 if(busy2){
  pill.title="Click to return to Exam → Offline Exam (OMR Based)";
  pill.onclick=()=>offlineExamView();
  pill.innerHTML=`<div class="poc-hdr">⚡ Offline OMR Background</div>
   <div>📖 Read: <b>${st2.readDone}/${st2.total}</b> ${st2.readingCnt>0?`(${st2.readingCnt} reading…)`:""}</div>
   <div>🟡 Review: <b>${st2.readyRev}</b> pending · <b>${st2.confirmed}</b> OK</div>`;
 } else {
  pill.title="Click to return to PGTSE-2027 → Read OMR";
  pill.onclick=()=>pgOmrView();
  pill.innerHTML=`<div class="poc-hdr">⚡ PGTSE-2027 Background OMR</div>
   <div>📖 Read: <b>${st1.readDone}/${st1.total}</b> ${st1.readingCnt>0?`(${st1.readingCnt} reading…)`:""}</div>
   <div>🟡 Review: <b>${st1.readyRev}</b> ready</div>
   <div>☁️ Sheets: <b>${st1.upDone}</b> uploaded${st1.upQueued>0?` (${st1.upQueued} uploading…)`:""}${st1.upErr>0?` · <span style="color:#fca5a5">${st1.upErr} failed</span>`:""}</div>`;
 }
}

window.addEventListener("message", e=>{
 if(!e.data)return;
 if(e.data.type==="pgtse-omr-status"){
  OMR_LAST_STATUS=e.data;
  if(e.data.upDone>OMR_LAST_UPLOADED){ OMR_LAST_UPLOADED=e.data.upDone; PGRES_LOADED=false; }
  updateParentCornerPill();
 } else if(e.data.type==="offline-omr-status"){
  OFFLINE_LAST_STATUS=e.data;
  updateParentCornerPill();
 }
});

const pgtseSubTabs=sub=>`<div class="subtabs" id="pgSubTabs">
 <button data-sub="omr" class="${sub==="omr"?"on":""}">📷 Read OMR</button>
 <button data-sub="apps" class="${sub==="apps"?"on":""}">📝 PGTSE-2027 Applications</button>
 <button data-sub="results" class="${sub==="results"?"on":""}">🏆 Complete Results</button>
</div>`;

function bindPgtseSubTabs(){
 const st=$("#pgSubTabs");
 if(st)st.onclick=e=>{
  const b=e.target.closest("button[data-sub]");
  if(!b)return;
  if(b.dataset.sub==="omr")pgOmrView();
  else if(b.dataset.sub==="apps")pgtse();
  else pgResView();
 };
}

const examSubTabs=sub=>`<div class="subtabs" id="exSubTabs">
 <button data-sub="online" class="${sub==="online"?"on":""}">🖥️ Online Exam (Invigilator)</button>
 <button data-sub="offline" class="${sub==="offline"?"on":""}">📄 Offline Exam (OMR Based)</button>
</div>`;

function bindExamSubTabs(){
 const st=$("#exSubTabs");
 if(st)st.onclick=e=>{
  const b=e.target.closest("button[data-sub]");
  if(!b)return;
  if(b.dataset.sub==="online")onlineExamView();
  else offlineExamView();
 };
}

const tabs=a=>{
 const btns=[];
 if(canTab("dash"))btns.push(`<button data-v="dash" class="${a==="dash"?"on":""}">📊 Dashboard</button>`);
 if(canTab("pgtse"))btns.push(`<button data-v="pgres" class="${a==="pgres"?"on":""}">🏆 PGTSE-2027</button>`);
 if(canTab("reg"))btns.push(`<button data-v="reg" class="${a==="reg"?"on":""}">📚 Admission Register (${ALL.length})</button>`);
 if(canTab("exam"))btns.push(`<button data-v="exam" class="${a==="exam"?"on":""}">📝 Exam</button>`);
 if(canTab("att"))btns.push(`<button data-v="att" class="${a==="att"?"on":""}">🕒 Attendance</button>`);
 if(isAdmin())btns.push(`<button data-v="settings" class="${a==="settings"?"on":""}">⚙️ Settings &amp; Logins</button>`);
 else if(canTab("mdb"))btns.push(`<button data-v="settings" class="${a==="settings"?"on":""}">👥 Master DB</button>`);
 return `<div class="tabs" id="vt">${btns.join("")}</div>`;
};

function bindTabs(){
 const t=$("#vt");
 if(t)t.onclick=async e=>{
  const b=e.target.closest("button[data-v]");
  if(!b)return;
  const v=b.dataset.v;
  if(!isAdmin()){
   const alive=await verifyTeacherStillActive(true);
   if(!alive)return;
  }
  hideOmrDock();
  if(v==="dash"&&canTab("dash"))homeDash();
  else if(v==="pgres"&&canTab("pgtse")){
   if(PGTSE_ACTIVE_SUB==="omr")pgOmrView();
   else if(PGTSE_ACTIVE_SUB==="apps")pgtse();
   else pgResView();
  }
  else if(v==="reg"&&canTab("reg"))regDash();
  else if(v==="exam"&&canTab("exam"))examHubView();
  else if(v==="att"&&canTab("att"))staffAttendanceView();
  else if(v==="settings"&&(isAdmin()||canTab("mdb")))settingsMasterDbView();
  else openFirstAllowedTab();
 };
}

const hd=(t,extra="")=>{
 let who="";
 try{who=sessionStorage.getItem(LK)||sessionStorage.getItem("pragathi-login-user")||"";}catch{}
 const badgeBg=isAdmin()?"#fef3c7":"#eef2ff";
 const badgeCol=isAdmin()?"#92400e":"#1e3a8a";
 const icon=isAdmin()?"👑":"👩‍🏫";
 return `<div class="bar"><h2>${t}</h2><div>${extra}${who?`<span style="display:inline-block;margin-right:8px;padding:4px 10px;border-radius:14px;background:${badgeBg};color:${badgeCol};font-size:12px;font-weight:700;">${icon} ${esc(who)}</span>`:""}<button class="btn b4" id="lo">Log out</button></div></div>`;
};

/* =========================================================================
   1. UNIFIED DASHBOARD (REGISTER STRENGTH + PGTSE-2027 SUMMARY)
   ========================================================================= */
function homeDash(){
 if(!canTab("dash"))return openFirstAllowedTab();
 hideOmrDock();
 const yrs=[...new Set(ALL.map(s=>s.academic_year))].sort();
 const boys=ALL.filter(s=>s.sex==="Boy").length;
 const girls=ALL.filter(s=>s.sex==="Girl").length;
 const withCrop=ALL.filter(s=>s.crop).length;

 // Build Academic Year x Class x Category matrix (like admission_register.py)
 const usedCats=CATEGORIES.filter(c=>c!=="Other"||ALL.some(s=>normCat(s.caste_category)==="Other"));
 let matrixRows="";
 const grand=Object.fromEntries(usedCats.map(c=>[c,0]));
 for(const y of yrs){
  const yStudents=ALL.filter(s=>s.academic_year===y);
  const yClasses=[...new Set(yStudents.map(s=>cls(s)))].sort((a,b)=>(a==="I PUC"?0:a==="II PUC"?1:2)-(b==="I PUC"?0:b==="II PUC"?1:2));
  const ySum=Object.fromEntries(usedCats.map(c=>[c,0]));
  yClasses.forEach((cName,idx)=>{
   const sub=yStudents.filter(s=>cls(s)===cName);
   matrixRows+=`<tr><td><b>${idx===0?y:""}</b></td><td>${cName}</td>`+
    usedCats.map(cat=>{
     const cnt=sub.filter(s=>normCat(s.caste_category)===cat).length;
     ySum[cat]+=cnt;grand[cat]+=cnt;
     return `<td class="c">${cnt?`<a href="#" class="cell" data-y="${y}" data-c="${cName}" data-cat="${cat}">${cnt}</a>`:"<span style='color:#9aa6c2'>-</span>"}</td>`;
    }).join("")+
    `<td class="c" style="background:#eaf1fb"><b><a href="#" class="cell" data-y="${y}" data-c="${cName}" data-cat="">${sub.length}</a></b></td></tr>`;
  });
  const yTot=yStudents.length;
  matrixRows+=`<tr style="background:#dfe9f7"><td><b>${y} Total</b></td><td></td>`+
   usedCats.map(cat=>`<td class="c"><b>${ySum[cat]?`<a href="#" class="cell" data-y="${y}" data-c="" data-cat="${cat}">${ySum[cat]}</a>`:"0"}</b></td>`).join("")+
   `<td class="c" style="background:#c5d8f2"><b><a href="#" class="cell" data-y="${y}" data-c="" data-cat="">${yTot}</a></b></td></tr>`;
 }
 matrixRows+=`<tr style="background:var(--navy);color:#fff"><td><b>GRAND TOTAL</b></td><td></td>`+
  usedCats.map(cat=>`<td class="c"><b><a href="#" class="cell" style="color:#fff" data-y="" data-c="" data-cat="${cat}">${grand[cat]}</a></b></td>`).join("")+
  `<td class="c" style="background:var(--gold);color:#000"><b><a href="#" class="cell" style="color:#000" data-y="" data-c="" data-cat="">${ALL.length}</a></b></td></tr>`;

 const dashQuickBtns=[
  canTab("exam")?`<button class="btn b3 sm" style="background:#0e9f48" id="goOnlineExam">🖥️ Online Exam</button> <button class="btn b3 sm" style="background:var(--maroon)" id="goOfflineExam">📄 Offline Exam (OMR)</button> <button class="btn b3 sm" style="background:#c00000" id="goScriptEval">✍️ AI Script Evaluator</button>`:"",
  canTab("pgtse")?`<button class="btn b3 sm" id="goPgtseOmr">📷 Read OMR</button> <button class="btn b3 sm" id="goPgtseRes">🏆 PGTSE-2027 Results</button>`:"",
  canTab("att")?`<button class="btn b4 sm" id="goStaffAtt">🕒 Attendance</button>`:"",
  canTab("reg")?`<button class="btn b4 sm" id="goReg">📚 Admission Register</button>`:""
 ].filter(Boolean).join(" ");
 app.innerHTML=tabs("dash")+hd("College Dashboard & Overview",dashQuickBtns)+`
 <div class="kpi-grid">
  <div class="kpi-card"><small>Total Register Students</small><b>${ALL.length}</b><span>Across ${yrs.length} academic years (${yrs[0]} to ${yrs[yrs.length-1]})</span></div>
  <div class="kpi-card maroon"><small>Boys / Girls Strength</small><b>${boys} / ${girls}</b><span>Boys: ${boys} · Girls: ${girls}</span></div>
  <div class="kpi-card gold"><small>Scanned Register Crops</small><b>${withCrop}</b><span>Original register entries (2022–23 to 2025–26)</span></div>
  <div class="kpi-card green" id="dashPgtseCard"><small>PGTSE-2027 Exam Results</small><b id="dashPgtseCount">${PGRES_LOADED?PGRES.length:"Loading…"}</b><span id="dashPgtseSub">${PGRES_LOADED?`Evaluated OMR sheets · Click to view & filter`:"Loading live results…"}</span></div>
 </div>
 <div class="card" style="margin-bottom:22px;background:#fff">
  <div class="bar" style="margin-bottom:10px">
   <h3 style="margin:0">🎓 PGTSE-2027 Quick Summary</h3>
   <div><button class="btn b3 sm" id="dashOpenResBtn">View &amp; Filter Complete PGTSE-2027 Results →</button> <button class="btn b4 sm" id="dashOpenAppBtn">View Applications (${PG_LOADED?PG.length:"…"})</button></div>
  </div>
  <div id="dashPgtseSummary">${renderDashPgtseSummary()}</div>
 </div>
 <div class="card" style="background:#fff">
  <h3 style="margin-top:0">📊 Student Strength — Academic Year / Class / Category</h3>
  <p style="margin:0 0 12px;color:var(--mut);font-size:14px">Click any number in the table below to view the filtered students in the Admission Register.</p>
  <div class="scroll">
   <table>
    <tr><th>Academic Year</th><th>Class</th>${usedCats.map(c=>`<th class="c">${c}</th>`).join("")}<th class="c">Total</th></tr>
    ${matrixRows}
   </table>
  </div>
 </div>`;

 bindTabs();
 $("#lo").onclick=()=>out();
 if($("#goPgtseOmr"))$("#goPgtseOmr").onclick=pgOmrView;
 if($("#goPgtseRes"))$("#goPgtseRes").onclick=pgResView;
 if(canTab("pgtse")){
  if($("#dashOpenResBtn"))$("#dashOpenResBtn").onclick=pgResView;
  if($("#dashOpenAppBtn"))$("#dashOpenAppBtn").onclick=pgtse;
  if($("#dashPgtseCard")){$("#dashPgtseCard").style.cursor="pointer";$("#dashPgtseCard").onclick=pgResView;}
 }else{
  if($("#dashOpenResBtn"))$("#dashOpenResBtn").style.display="none";
  if($("#dashOpenAppBtn"))$("#dashOpenAppBtn").style.display="none";
 }
 if($("#goStaffAtt"))$("#goStaffAtt").onclick=staffAttendanceView;
 if($("#goReg"))$("#goReg").onclick=regDash;
 if($("#goOnlineExam"))$("#goOnlineExam").onclick=()=>window.open("online-exam-admin.html","_blank","noopener");
 if($("#goOfflineExam"))$("#goOfflineExam").onclick=()=>window.open("offline-omr-exam.html","_blank","noopener");
 if($("#goScriptEval"))$("#goScriptEval").onclick=()=>window.open("script-evaluator.html","_blank","noopener");
 app.querySelectorAll("a.cell").forEach(a=>{
  a.onclick=e=>{
   e.preventDefault();
   if(canTab("reg"))regDash({q:"",y:a.dataset.y||"",c:a.dataset.c||"",s:"",cat:a.dataset.cat||""});
  };
 });
}

function renderDashPgtseSummary(){
 if(!PGRES_LOADED)return `<p style="margin:0;color:var(--mut)">⏳ Loading live PGTSE-2027 OMR evaluation results…</p>`;
 if(!PGRES.length)return `<p style="margin:0;color:var(--mut)">No evaluated OMR results found in the sheet yet. Once sheets are scanned, complete results will appear here automatically.</p>`;
 const scores=PGRES.map(r=>Number(r.totalMarks||0));
 const topScore=Math.max(...scores);
 const avgScore=(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1);
 const vCounts=[1,2,3,4,5].map(v=>`<b>V${v}:</b> ${PGRES.filter(r=>pgVerMajor(r.paperVersion)===String(v)).length}`).join(" &nbsp;|&nbsp; ");
 return `<div class="stats" style="margin:0">
  <div><b>${PGRES.length}</b>Total Evaluated</div>
  <div><b>${topScore} / 60</b>Highest Score (${((topScore/60)*100).toFixed(1)}%)</div>
  <div><b>${avgScore} / 60</b>Average Score</div>
  <div><b>${new Set(PGRES.map(r=>(r.schoolName||"").trim()).filter(Boolean)).size}</b>Schools</div>
 </div>
 <p style="margin:10px 0 0;font-size:14px;color:var(--mut)">Paper Version Breakdown: ${vCounts}</p>`;
}

/* =========================================================================
   2. ADMISSION REGISTER (WITH SCANNED REGISTER CROPS & STUDY CERTIFICATES)
   ========================================================================= */
function regDash(initFilter=null){
 if(!canTab("reg"))return openFirstAllowedTab();
 hideOmrDock();
 const yrs=[...new Set(ALL.map(s=>s.academic_year))].sort(),cs=["I PUC","II PUC","Other"];
 const usedCats=CATEGORIES.filter(c=>c!=="Other"||ALL.some(s=>normCat(s.caste_category)==="Other"));
 const cell=(y,c,n)=>n?`<a href="#" class="cell" data-y="${y||""}" data-c="${c||""}">${n}</a>`:"0";
 app.innerHTML=tabs("reg")+hd("Admission Register")+`
 <div class="tools" style="grid-template-columns:2fr 1fr 1fr 1fr 1fr">
  <input id="q" placeholder="Search name, father, admission no, SATS no…">
  <select id="fy"><option value="">All years</option>${yrs.map(y=>`<option>${y}</option>`).join("")}</select>
  <select id="fc"><option value="">All classes</option>${cs.map(c=>`<option>${c}</option>`).join("")}</select>
  <select id="fs"><option value="">Boys &amp; girls</option><option>Boy</option><option>Girl</option></select>
  <select id="fcat"><option value="">All categories</option>${usedCats.map(c=>`<option>${c}</option>`).join("")}</select>
 </div>
 <div id="res"><div class="scroll"><table><tr><th>Academic year</th>${cs.map(c=>`<th class="n">${c}</th>`).join("")}<th class="n">Total</th></tr>
 ${yrs.map(y=>`<tr><td><b>${y}</b></td>${cs.map(c=>`<td class="n">${cell(y,c,ALL.filter(s=>s.academic_year===y&&cls(s)===c).length)}</td>`).join("")}<td class="n"><b>${cell(y,"",ALL.filter(s=>s.academic_year===y).length)}</b></td></tr>`).join("")}
 <tr><th>All years</th>${cs.map(c=>`<th class="n">${cell("",c,ALL.filter(s=>cls(s)===c).length)}</th>`).join("")}<th class="n">${cell("","",ALL.length)}</th></tr></table></div><p style="color:var(--mut)">Click any number to see the students, or use the search and filters above.</p></div>`;
 bindTabs();$("#lo").onclick=out;
 const run=()=>list({q:$("#q").value,y:$("#fy").value,c:$("#fc").value,s:$("#fs").value,cat:$("#fcat").value});
 for(const id of["q","fy","fc","fs","fcat"])$("#"+id).oninput=run;
 $("#res").onclick=e=>{const a=e.target.closest("a.cell");if(a){e.preventDefault();$("#fy").value=a.dataset.y||"";$("#fc").value=a.dataset.c||"";run()}};
 if(initFilter){
  $("#q").value=initFilter.q||"";
  $("#fy").value=initFilter.y||"";
  $("#fc").value=initFilter.c||"";
  $("#fs").value=initFilter.s||"";
  $("#fcat").value=initFilter.cat||"";
  if(initFilter.q||initFilter.y||initFilter.c||initFilter.s||initFilter.cat)run();
 }
}

function list(f){
 const q=(f.q||"").trim().toLowerCase();
 if(!q&&!f.y&&!f.c&&!f.s&&!f.cat)return regDash();
 const r=ALL.filter(s=>(!f.y||s.academic_year===f.y)&&(!f.c||cls(s)===f.c)&&(!f.s||s.sex===f.s)&&(!f.cat||normCat(s.caste_category)===f.cat)&&(!q||[s.name,s.father,s.admission_no,s.cumulative_record_no,s.id_number].some(v=>String(v||"").toLowerCase().includes(q))));
 $("#res").innerHTML=`<p><b>${r.length}</b> student(s) found <a href="#" id="clr">· clear filters</a></p><div class="scroll"><table><tr><th>Adm. No</th><th>Name</th><th>Sex</th><th>Class</th><th>Year</th><th>Father</th><th>Category</th><th>Register Scan</th></tr>
 ${r.slice(0,500).map(s=>`<tr class="click" data-i="${s.id}"><td>${esc(s.admission_no)}</td><td><b>${esc(s.name)}</b></td><td>${esc(s.sex)}</td><td>${cls(s)}</td><td>${s.academic_year}</td><td>${esc(s.father)}</td><td>${esc(s.caste_category)}</td><td>${s.crop?`<span style="color:#15803d;font-weight:700">✓ Page ${esc(s.pdf_page)}, Row ${esc(s.row_on_page)}</span>`:`<span style="color:var(--mut)">Digital record</span>`}</td></tr>`).join("")}</table></div>${r.length>500?"<p>Showing first 500. Narrow the search.</p>":""}`;
 $("#clr").onclick=e=>{e.preventDefault();regDash()};
 $("#res").querySelector("table").onclick=e=>{const t=e.target.closest("tr.click");if(t)record(+t.dataset.i,f)};
}

const LAB={cumulative_record_no:"Cumulative Record / SATS No",id_number:"ID Number (Aadhaar)",pen_no:"PEN Number",dob:"Date of Birth",father:"Father",mother:"Mother",religion:"Religion",caste_category:"Caste / Category",mother_tongue:"Mother tongue",village:"Village",taluk:"Taluk",district:"District",annual_income:"Annual income (₹)",last_school_attended:"Last school attended",standard_last_studied:"Standard last studied",class_admitted:"Class admitted",admission_date:"Date of admission",progress:"Progress / result",class_on_leaving:"Class on leaving",leaving_date:"Date of leaving",leaving_reason:"Reason for leaving",tc_issued:"TC issued",exam_passed:"Exam passed",sslc_reg_no:"SSLC reg. no",sslc_obtained:"SSLC obtained",sslc_total:"SSLC total",sslc_pct:"SSLC %",puc_reg_no:"PUC reg. no",puc_obtained:"PUC obtained",puc_total:"PUC total",puc_pct:"PUC %"};

async function photo(s){
 if(!s.photo)return"";
 if(imgs[s.id])return imgs[s.id];
 try{return imgs[s.id]=URL.createObjectURL(new Blob([await dec("p"+s.id)],{type:"image/jpeg"}))}catch{return""}
}

async function regCrop(s){
 if(!s.crop)return"";
 if(crops[s.id])return crops[s.id];
 try{return crops[s.id]=URL.createObjectURL(new Blob([await dec("c"+s.id)],{type:"image/jpeg"}))}catch{return""}
}

async function record(id,f){
 const s=ALL[id];
 const scanMeta=s.crop?`${esc(s.source_pdf||"ADMISSION_REGISTER")} · Page ${esc(s.pdf_page)}, Row ${esc(s.row_on_page)}`:"";
 app.innerHTML=tabs("reg")+hd(esc(s.name),`<button class="btn b4" id="bk">← Back to Register List</button>`)+`
 <div class="card rec">
  <div class="ph" id="ph">No photo</div>
  <div>
   <p style="margin-top:0"><b>Academic Year: ${esc(s.academic_year)}</b> · Admission No. <b>${esc(s.admission_no)}</b> · ${esc(s.sex)} · ${cls(s)}</p>
   <div class="kv">${Object.entries(LAB).filter(([k])=>s[k]).map(([k,l])=>`<div><small>${l}</small><b>${esc(s[k])}</b></div>`).join("")}</div>
   <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)">
    <small style="display:block;color:var(--mut);font-weight:700;text-transform:uppercase;margin-bottom:6px">Generate Official Certificates (A4 Format)</small>
    <button class="btn b3" data-k="study1">🎓 Study Certificate-1 (1 Year / Studying)</button>
    <button class="btn b3" data-k="study2">🎓 Study Certificate-2 (I &amp; II Year Studied)</button>
    <button class="btn b4" data-k="proforma">📄 Proforma for Study Certificate</button>
   </div>
  </div>
 </div>
 <div class="crop-card">
  <div class="crop-bar">
   <div>
    <h3>📜 Original Register Entry (Scanned Register Crop)</h3>
    <small style="color:var(--mut)">${scanMeta||"No scanned register PDF crop attached for this academic year"}</small>
   </div>
   ${s.crop?`<div>
    <button class="btn b4 sm" id="btnZoomCrop">🔍 Toggle Full-Width Zoom</button>
    <button class="btn b3 sm" id="btnPrintCrop">🖨️ Print Register Crop</button>
   </div>`:""}
  </div>
  <div class="crop-box" id="cropBox">
   ${s.crop?`<p style="color:var(--mut);margin:20px 0">Loading original register crop from ${esc(s.source_pdf)} (Page ${esc(s.pdf_page)}, Row ${esc(s.row_on_page)})…</p>`:`<p style="color:var(--mut);margin:20px 0">Scanned register page crops are available for 2022–23, 2023–24 (ADMISSION_REGISTER-1.pdf) and 2024–25, 2025–26 (ADMISSION_REGISTER-2.pdf).</p>`}
  </div>
 </div>`;

 bindTabs();
 $("#lo").onclick=out;
 $("#bk").onclick=()=>regDash(f);
 app.querySelectorAll("button[data-k]").forEach(b=>{b.onclick=()=>certForm(s,b.dataset.k)});

 photo(s).then(u=>{if(u&&$("#ph"))$("#ph").outerHTML=`<img class="ph" src="${u}" alt="${esc(s.name)}">`});
 if(s.crop){
  regCrop(s).then(u=>{
   const box=$("#cropBox");
   if(!box)return;
   if(!u){box.innerHTML=`<p style="color:var(--maroon)">Could not load register crop.</p>`;return}
   box.innerHTML=`<img id="cropImg" src="${u}" alt="Original Register Entry for ${esc(s.name)}" title="Click to toggle zoom">`;
   const img=$("#cropImg");
   const toggleZoom=()=>img.classList.toggle("full-zoom");
   img.onclick=toggleZoom;
   if($("#btnZoomCrop"))$("#btnZoomCrop").onclick=toggleZoom;
   if($("#btnPrintCrop"))$("#btnPrintCrop").onclick=()=>{
    const w=window.open("","_blank");
    if(!w)return;
    w.document.write(`<!doctype html><title>Register Entry - ${esc(s.name)}</title><style>@page{size:A4 landscape;margin:10mm}body{font-family:Arial,sans-serif;margin:0}h3{margin:0 0 4px;color:#0b2a5b}p{margin:0 0 10px;font-size:12px;color:#555}img{width:100%;max-height:175mm;object-fit:contain;border:1px solid #333}</style>
    <h3>Pragathi P.U. College, Gurumatkal (KY0434) — Original Admission Register Extract</h3>
    <p><b>Student:</b> ${esc(s.name)} &nbsp;|&nbsp; <b>Father:</b> ${esc(s.father)} &nbsp;|&nbsp; <b>Academic Year:</b> ${esc(s.academic_year)} &nbsp;|&nbsp; <b>Admission No:</b> ${esc(s.admission_no)} &nbsp;|&nbsp; <b>Source:</b> ${scanMeta}</p>
    <img src="${u}" onload="setTimeout(()=>window.print(),250)">`);
    w.document.close();
   };
  });
 }
}

/* =========================================================================
   3. STUDY CERTIFICATES (MATCHING UPLOADED STUDY CERTIFICATE.DOCX REFERENCE)
   ========================================================================= */
const TITLE={
 study1:"Study Certificate-1 (Studying I / II Year)",
 study2:"Study Certificate-2 (Studied I & II Year)",
 proforma:"Proforma for Study Certificate"
};
const shift=(v,by=1)=>{const m=/^\s*(\d{4})\s*[-/]\s*(\d{2,4})/.exec(v||"");if(!m)return v||"";const a=+m[1]+by;return `${a}-${String((a+1)%100).padStart(2,"0")}`};

function seed(s,k){
 const from=band(s.class_admitted)||"I PUC";
 const rec=band(s.class_on_leaving)||band(s.progress);
 let to=rec||from;
 if(k==="study2"&&from==="I PUC")to="II PUC";
 if(k==="study1")to=from;
 const d=new Date(),dd=String(d.getDate()).padStart(2,"0"),mm=String(d.getMonth()+1).padStart(2,"0");
 const ayFrom=s.academic_year||"";
 const ayTo=(k==="study2"&&from==="I PUC"&&to==="II PUC")?shift(ayFrom,1):(from==="I PUC"&&to==="II PUC"&&k!=="study1"?shift(ayFrom,1):ayFrom);
 return{
  date:k==="proforma"?`${dd}/${mm}/${d.getFullYear()}`:`${dd}-${mm}-${d.getFullYear()}`,
  name:(s.name||"").trim(),
  father:(s.father||"").trim(),
  sex:s.sex||"Boy",
  class_from:from,
  class_to:to,
  ay_from:ayFrom,
  ay_to:ayTo,
  tongue:((s.mother_tongue||"").trim()||"KANNADA").toUpperCase(),
  adm_ay:`${s.admission_no||""}/${s.academic_year||""}`
 };
}

const FL=[
 ["date","Date (DD-MM-YYYY)"],
 ["name","Student name"],
 ["father","Father's name"],
 ["sex","Sex (Boy / Girl)"],
 ["class_from","Class from (I PUC / II PUC)"],
 ["class_to","Class up to (I PUC / II PUC)"],
 ["ay_from","Academic year from"],
 ["ay_to","Academic year to"],
 ["tongue","Mother tongue (e.g. KANNADA / URDU)"],
 ["adm_ay","Admission No. / Academic Year"]
];

function present(k,f){
 const girl=f.sex.trim().toLowerCase().startsWith("g"),rel=girl?"D/O":"S/O";
 const name=f.name.trim().toUpperCase(),fa=f.father.trim().toUpperCase();
 const from=band(f.class_from)||f.class_from,to=band(f.class_to)||f.class_to;
 const word=v=>{const b=band(v);return b?b.replace(" PUC",""):v.trim()};
 const fy=f.ay_from.trim(),ty=f.ay_to.trim();
 return{
  ...f,
  tongue:(f.tongue||"KANNADA").trim().toUpperCase(),
  full_name:fa?`${name} ${rel} ${fa}`:name,
  name:fa?`${name} ${rel} ${fa}`:name,
  title:k==="proforma"?(girl?"Kum.":"Sri."):"Kumar/Kumari",
  pron:"his/ her",
  class_year:word(f.class_to||f.class_from),
  classes:from==="I PUC"&&to==="II PUC"?"I & II":word(f.class_to||f.class_from),
  years:!ty||fy===ty?fy:`${fy} to ${ty}`
 };
}

function renderA4PreviewHtml(k,f){
 const v=present(k,f);
 if(k==="proforma"){
  return `<div class="a4-cert proforma-cert">
   <div class="pf-top">
    <h2>PROFORMA FOR STUDY CERTIFICATE</h2>
    <h3>PRAGATHI PRE UNIVERSITY COLLEGE, GURUMITKAL</h3>
    <p>TQ: GURUMITKAL DIST: YADGIR-585214</p>
   </div>
   <div class="sc-date" style="font-size:13pt;margin-bottom:24px">Date: ${esc(v.date)}</div>
   <p class="sc-p" style="font-size:14pt;line-height:1.85">This is to certify that ${esc(v.title)} <b>${esc(v.full_name)}</b> has studied from <b>${esc(v.class_from)}</b> standard to <b>${esc(v.class_to)}</b> standard in our institution from <b>${esc(v.ay_from)}</b> to <b>${esc(v.ay_to)}</b> academic years.</p>
   <p class="sc-p" style="font-size:14pt;line-height:1.85">The mother tongue of the candidate is <b>${esc(v.tongue)}</b> as per the Admission register of the institution.</p>
   <p class="sc-p" style="font-size:14pt;line-height:1.85">The above details are true and correct to the best of my knowledge.</p>
   <div style="text-align:right;margin-top:44px;font-size:13pt;line-height:1.4">
    <div>Signature of</div>
    <div><b>Head of the institution</b></div>
    <div style="margin-top:16px"><b>R SHIVKUMARREDDY</b></div>
    <div>Mobile number: 9036088843</div>
   </div>
   <div style="margin-top:36px;font-size:13pt;line-height:1.5">
    <div><b>COUNTER SIGNED BY ME</b></div>
    <div style="margin-top:26px">Address, Seal &amp; Office Telephone Number</div>
    <div>Of the Block Educational Officer / DDPU.</div>
    <div>Mobile number:</div>
   </div>
  </div>`;
 }
 const bodyLine = (k==="study1")
  ? `This is to certify that Kumar/Kumari <b>${esc(v.full_name)}</b> was studying <u><b>${esc(v.class_year)} year</b></u> in our Institution from <b>${esc(v.ay_to||v.ay_from)}</b> academic year during their studying period his/ her character was good satisfactory.`
  : `This is to certify that Kumar/Kumari <b>${esc(v.full_name)}</b> was studied <b>${esc(v.classes)} year</b> in our Institution from <b>${esc(v.years)}</b> academic year during their studying period his/ her character was good satisfactory.`;

 return `<div class="a4-cert">
  <div class="sc-hdr">
   <img class="sc-logo" src="media/logo-pragathi.png" alt="Pragathi P.U. College Crest">
   <div class="sc-hdr-txt">
    <p class="sc-soc">DECCAN EDUCATION SOCIETY (R.)</p>
    <p class="sc-col">PRAGATHI P.U.COLLEGE,GURUMATKAL</p>
    <p class="sc-addr">#NEAR YASHODA PETROL BUNK, HYD ROAD, GURUMITKAL – 585214</p>
   </div>
  </div>
  <div class="sc-title">STUDY CERTIFICATE</div>
  <div class="sc-date">Date: ${esc(v.date)}</div>
  <p class="sc-p">${bodyLine}</p>
  <p class="sc-p">The mother tongue of the candidate is <b>${esc(v.tongue)}</b> as per the admission register of the institution. The above details are true and correct to be the best of my knowledge.</p>
  <div class="sc-adm">Adm. No: ${esc(v.adm_ay)}</div>
  <div class="sc-prin">Principal</div>
 </div>`;
}

function certForm(s,k){
 const v=seed(s,k);
 $("#modal").classList.add("open");
 $("#mform").innerHTML=`<div class="bar"><h2>${TITLE[k]}</h2><button class="btn b4" id="cx">Close</button></div>
 <p style="margin:0 0 8px;color:var(--mut);font-size:14px">Matches official Pragathi P.U. College Study Certificate format. Edit any field below to update the preview immediately.</p>
 <form id="cf" class="rg">${FL.map(([n,l])=>`<label>${l}<input name="${n}" value="${esc(v[n])}"></label>`).join("")}
  <div style="grid-column:1/-1;margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center">
   <button class="btn b3" type="submit" style="margin:0">🔄 Update Preview &amp; Word File</button>
   <button class="btn b1" type="button" id="prCertBtn" style="margin:0">🖨️ Print Certificate (A4)</button>
   <span id="ca"></span>
  </div>
 </form>
 <p id="cm" style="margin:6px 0 0"></p>`;
 $("#cx").onclick=()=>$("#modal").classList.remove("open");
 $("#prCertBtn").onclick=()=>window.print();

 const updatePreviewAndDocx=async()=>{
  const f=Object.fromEntries(new FormData($("#cf")));
  $("#prev").innerHTML=renderA4PreviewHtml(k,f);
  try{
   if(typeof JSZip!=="undefined"){
    const{bytes}=await build(k,f);
    const blob=new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
    const fn=`${k==="study1"?"Study_Certificate_1":k==="study2"?"Study_Certificate_2":"Proforma"}_${(f.name||"Student").trim().replace(/\s+/g,"_")}.docx`;
    $("#ca").innerHTML=`<a class="btn b4" style="margin:0" download="${fn}" href="${URL.createObjectURL(blob)}">📥 Download Word (.docx)</a>`;
   }
  }catch(err){
   console.warn("DOCX build note:",err);
  }
 };

 $("#cf").oninput=()=>updatePreviewAndDocx();
 $("#cf").onsubmit=e=>{e.preventDefault();updatePreviewAndDocx()};
 updatePreviewAndDocx();
}

const W="http://schemas.openxmlformats.org/wordprocessingml/2006/main",X="http://www.w3.org/XML/1998/namespace";
const re=p=>p.replace(/[.*+?^${}()|[\]\\\/]/g,"\\$&");const q=p=>new RegExp(`[“"]\\s*${p.trim().split(/\s+/).map(re).join("\\s+")}\\s*[”"]`,"gi");
const RULES={
 proforma:[[q("Today Date"),"date"],[/Sri\.\s*\/\s*Kum\./g,"title"],[q("STUDENT NAME S/O OR D/O FATHER NAME"),"name"],[q("Studied class from"),"class_from"],[q("studied class upto"),"class_to"],[q("academic year from"),"ay_from"],[q("academic year to"),"ay_to"],[q("medium"),"tongue"]],
 study1:[[q("Today Date"),"date"],[q("student name s/o or D/o Father name"),"name"],[q("present studying class"),"class_year"],[q("academic year"),"ay_to"],[q("Medium"),"tongue"],[q("Admission number/academic year"),"adm_ay"]],
 study2:[[q("Today Date"),"date"],[q("student name s/o or D/o Father name"),"name"],[q("studied classes"),"classes"],[q("academic years"),"years"],[q("Medium"),"tongue"],[q("Admission number/academic year"),"adm_ay"]]
};
function ptexts(p){return[...p.getElementsByTagNameNS(W,"t")].filter(n=>{let a=n.parentNode;while(a&&(a.nodeType!==1||a.localName!=="p"||a.namespaceURI!==W))a=a.parentNode;return a===p})}
function apply(p,pairs,vals){for(const[pat,key]of pairs){let nodes=ptexts(p);if(!nodes.length)return;
 const calc=()=>{nodes=ptexts(p);const parts=nodes.map(n=>n.textContent||"");return{parts,joined:parts.join(""),starts:parts.map((_,i)=>parts.slice(0,i).reduce((a,b)=>a+b.length,0))}};let{parts,joined,starts}=calc();
 for(const m of[...joined.matchAll(new RegExp(pat.source,pat.flags.includes("g")?pat.flags:pat.flags+"g"))].reverse()){const st=m.index,end=st+m[0].length;let val=String(vals[key]??""),from=st;
  while(from<end-1&&(joined[from]==="“"||joined[from]==='"'))from++;
  if(end<joined.length&&/[\p{L}\p{N}]/u.test(joined[end])&&!val.endsWith(" "))val+=" ";
  let first=0;starts.forEach((s,i)=>{if(s<=from)first=i});
  nodes.forEach((n,i)=>{const at=starts[i],t=parts[i];if(at+t.length<=st||at>=end)return;n.textContent=t.slice(0,Math.max(0,st-at))+(i===first?val:"")+t.slice(Math.max(0,end-at));n.setAttributeNS(X,"xml:space","preserve")});
  ({parts,joined,starts}=calc())}}}
async function build(k,f){
 const zip=await JSZip.loadAsync(await dec("t-"+k)),xml=await zip.file("word/document.xml").async("string"),doc=new DOMParser().parseFromString(xml,"application/xml"),vals=present(k,f);
 for(const p of[...doc.getElementsByTagNameNS(W,"p")])apply(p,RULES[k],vals);
 for(const z of[...doc.getElementsByTagNameNS(W,"pgSz")]){z.setAttributeNS(W,"w:w","11906");z.setAttributeNS(W,"w:h","16838")}
 const left=[];for(const p of[...doc.getElementsByTagNameNS(W,"p")])left.push(...((ptexts(p).map(n=>n.textContent).join("").match(/“[^”]{1,60}”/g))||[]));
 zip.file("word/document.xml",new XMLSerializer().serializeToString(doc));
 return{bytes:await zip.generateAsync({type:"uint8array",compression:"DEFLATE"}),left};
}

/* =========================================================================
   4. PGTSE-2027 COMPLETE RESULTS & DASHBOARD (NO EXTRA KEY REQUIRED)
   ========================================================================= */
const PGTSE_VERSIONS_20 = [
 "V1-A","V1-B","V1-C","V1-D",
 "V2-A","V2-B","V2-C","V2-D",
 "V3-A","V3-B","V3-C","V3-D",
 "V4-A","V4-B","V4-C","V4-D",
 "V5-A","V5-B","V5-C","V5-D"
];
function formatPgVer(v){
 const raw = String(v||"").trim().toUpperCase().replace(/\s+/g,"");
 if(!raw) return "—";
 const m = raw.match(/^V?\.?([1-5])[-_.]?([A-D])$/);
 if(m) return `V${m[1]}-${m[2]}`;
 const mNum = raw.match(/^V?\.?([1-5])$/);
 if(mNum) return `V${mNum[1]}`;
 return raw;
}
function pgVerMajor(v){
 const f = formatPgVer(v);
 const m = f.match(/^V([1-5])/);
 return m ? m[1] : "";
}

const RESULT_API = C.pgtseResult || "https://script.google.com/macros/s/AKfycbzXedUOZjoAt0qqRR9mrdUSU65NAUY9ajzsE2ZVfAT9VUsJLgP5On3nSWZBjuevxd0E/exec";

function jsonp(url,ms=15000){
 return new Promise((res,rej)=>{
  const cb="pgq_"+Date.now()+Math.floor(Math.random()*1e4),s=document.createElement("script"),t=setTimeout(()=>{end();rej(new Error("The attendance/result server did not respond in time."))},ms);
  function end(){clearTimeout(t);delete window[cb];s.remove()}
  window[cb]=d=>{end();res(d)};
  s.onerror=()=>{end();rej(new Error("Request blocked or offline."))};
  s.src=`${url}${url.includes("?")?"&":"?"}callback=${cb}`;
  document.body.appendChild(s);
 });
}

function enrichResultsWithApps(){
 if(!PGRES.length)return;
 const appMap={};
 for(const a of PG){
  const k=String(a.satsNumber||"").trim().replace(/^0+/,"");
  if(k)appMap[k]=a;
 }
 // Compute ranks by totalMarks descending
 const sortedScores=[...PGRES].map(r=>Number(r.totalMarks||0)).sort((a,b)=>b-a);
 PGRES.forEach(r=>{
  const k=String(r.satsNumber||"").trim().replace(/^0+/,"");
  const matchedApp=appMap[k];
  if(matchedApp){
   if(!String(r.studentName||"").trim())r.studentName=matchedApp.studentName||"";
   if(!String(r.fatherName||"").trim())r.fatherName=matchedApp.fatherName||"";
   if(!String(r.schoolName||"").trim())r.schoolName=matchedApp.schoolName||"";
   r.mobile=r.mobile||matchedApp.mobile||"";
  }
  const sc=Number(r.totalMarks||0);
  r.computedRank=sortedScores.indexOf(sc)+1;
  r.percentage=Number(r.percentage||((sc/60)*100)).toFixed(2);
 });
}

async function loadPgtseResultsQuiet(){
 try{
  const u=`${RESULT_API}?action=getAllResults&_t=${Date.now()}`;
  let d=null;
  try{d=await (await fetch(u)).json()}catch{d=await jsonp(u)}
  if(d&&d.status==="success"&&Array.isArray(d.results)){
   PGRES=d.results;
   PGRES_LOADED=true;
   enrichResultsWithApps();
   if($("#dashPgtseCount"))$("#dashPgtseCount").textContent=PGRES.length;
   if($("#dashPgtseSub"))$("#dashPgtseSub").textContent="Evaluated OMR sheets · Click to view & filter";
   if($("#dashPgtseSummary"))$("#dashPgtseSummary").innerHTML=renderDashPgtseSummary();
  }
 }catch(e){
  console.warn("Background PGTSE results fetch:",e);
 }
}

function pgOmrView(){
 if(!canTab("pgtse"))return openFirstAllowedTab();
 PGTSE_ACTIVE_SUB="omr";
 hideOmrDock();
 app.innerHTML=tabs("pgres")+pgtseSubTabs("omr")+hd("PGTSE-2027 — Read OMR & Sheet Generator",`<a class="btn b3 sm" href="pgtse-omr-reader.html" target="_blank" rel="noopener">↗ Open Full Screen</a>`);
 bindTabs();
 bindPgtseSubTabs();
 $("#lo").onclick=out;
 const dock=ensureOmrDock();
 dock.style.display="block";
 updateParentCornerPill();
}

async function pgResView(){
 if(!canTab("pgtse"))return openFirstAllowedTab();
 PGTSE_ACTIVE_SUB="results";
 hideOmrDock();
 app.innerHTML=tabs("pgres")+pgtseSubTabs("results")+hd("PGTSE-2027 Complete Results & Dashboard",`<button class="btn b4" id="resRefresh">🔄 Refresh Results</button>`)+`<p>⏳ Loading complete PGTSE-2027 OMR evaluation results…</p>`;
 bindTabs();bindPgtseSubTabs();$("#lo").onclick=out;$("#resRefresh").onclick=()=>{PGRES_LOADED=false;pgResView()};
 try{
  if(!PGRES_LOADED){
   const u=`${RESULT_API}?action=getAllResults&_t=${Date.now()}`;
   let d=null;
   try{d=await (await fetch(u)).json()}catch{d=await jsonp(u)}
   if(!d||d.status!=="success")throw new Error((d&&d.message)||"Could not fetch results");
   PGRES=d.results||[];
   PGRES_LOADED=true;
  }
  enrichResultsWithApps();
  renderPgResDashboard();
 }catch(err){
  app.innerHTML=tabs("pgres")+pgtseSubTabs("results")+hd("PGTSE-2027 Complete Results & Dashboard")+`<div class="msg">Could not load PGTSE-2027 results: ${esc(err.message||err)}</div><p><button class="btn b3" id="rtRes">Try Again</button></p>`;
  bindTabs();bindPgtseSubTabs();$("#lo").onclick=out;$("#rtRes").onclick=()=>{PGRES_LOADED=false;pgResView()};
 }
}

function getFilteredPgRes(){
 const q=($("#resQ")?.value||"").trim().toLowerCase();
 const ver=$("#resVer")?.value||"";
 const sch=$("#resSch")?.value||"";
 const bandVal=$("#resBand")?.value||"";
 const sortVal=$("#resSort")?.value||"marks_desc";

 let list=PGRES.filter(r=>{
  if(ver){const fv=formatPgVer(r.paperVersion);if(ver.startsWith("GRP:")){if(pgVerMajor(fv)!==ver.slice(4))return false;}else if(fv!==formatPgVer(ver))return false;}
  if(sch&&String(r.schoolName||"").trim().toUpperCase()!==sch)return false;
  const m=Number(r.totalMarks||0);
  if(bandVal==="50+"&&m<50)return false;
  if(bandVal==="40-49"&&(m<40||m>49))return false;
  if(bandVal==="30-39"&&(m<30||m>39))return false;
  if(bandVal==="<30"&&m>=30)return false;
  if(q){
   const hay=[r.satsNumber,r.studentName,r.fatherName,r.schoolName,r.mobile].map(x=>String(x||"").toLowerCase()).join(" ");
   if(!hay.includes(q))return false;
  }
  return true;
 });

 list.sort((a,b)=>{
  if(sortVal==="marks_desc")return Number(b.totalMarks||0)-Number(a.totalMarks||0)||String(a.satsNumber).localeCompare(String(b.satsNumber));
  if(sortVal==="marks_asc")return Number(a.totalMarks||0)-Number(b.totalMarks||0);
  if(sortVal==="name_asc")return String(a.studentName||"ZZZ").localeCompare(String(b.studentName||"ZZZ"));
  if(sortVal==="school_asc")return String(a.schoolName||"ZZZ").localeCompare(String(b.schoolName||"ZZZ"))||Number(b.totalMarks||0)-Number(a.totalMarks||0);
  if(sortVal==="sats_asc")return String(a.satsNumber||"").localeCompare(String(b.satsNumber||""));
  return 0;
 });
 return list;
}

function renderPgResDashboard(){
 const schools=[...new Set(PGRES.map(r=>String(r.schoolName||"").trim().toUpperCase()).filter(Boolean))].sort();
 const scores=PGRES.map(r=>Number(r.totalMarks||0));
 const topScore=scores.length?Math.max(...scores):0;
 const avgScore=scores.length?(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(2):"0.00";
 const avgPct=scores.length?((scores.reduce((a,b)=>a+b,0)/(scores.length*60))*100).toFixed(2):"0.00";

 app.innerHTML=tabs("pgres")+pgtseSubTabs("results")+hd("PGTSE-2027 Complete Results & Dashboard",`
  <button class="btn b4 sm" id="resRefreshBtn">🔄 Refresh</button>
  <button class="btn b4 sm" id="resCsvBtn">📥 Export CSV</button>
  <button class="btn b3 sm" id="resPrintBtn">🖨️ Print Filtered Result List</button>
 `)+`
 <div class="kpi-grid">
  <div class="kpi-card"><small>Total Evaluated Students</small><b>${PGRES.length}</b><span>PGTSE-2027 OMR Result Records</span></div>
  <div class="kpi-card maroon"><small>Highest Marks Obtained</small><b>${topScore} / 60</b><span>Top Score (${((topScore/60)*100).toFixed(2)}%)</span></div>
  <div class="kpi-card gold"><small>College Average Score</small><b>${avgScore} / 60</b><span>Average Percentage: ${avgPct}%</span></div>
  <div class="kpi-card green"><small>Version Distribution (20 Sets: V1-A to V5-D)</small><b style="font-size:18px;margin-top:6px">${[1,2,3,4,5].map(v=>`V${v}:${PGRES.filter(r=>pgVerMajor(r.paperVersion)===String(v)).length}`).join(" · ")}</b><span>Participating Schools: ${schools.length||"—"}</span></div>
 </div>
 <div class="card" style="background:#fff;padding:16px">
  <div class="tools res-flt" style="margin-bottom:10px">
   <input id="resQ" placeholder="🔍 Search SATS No, Student Name, Father Name, School…">
   <select id="resVer">
    <option value="">All Paper Versions (20 Sets: V1-A to V5-D)</option>
    <optgroup label="By Major Version (All 4 Sets A–D)">
     <option value="GRP:1">Version 1 (V1-A to V1-D)</option>
     <option value="GRP:2">Version 2 (V2-A to V2-D)</option>
     <option value="GRP:3">Version 3 (V3-A to V3-D)</option>
     <option value="GRP:4">Version 4 (V4-A to V4-D)</option>
     <option value="GRP:5">Version 5 (V5-A to V5-D)</option>
    </optgroup>
    <optgroup label="Exact Paper Version &amp; Set (20 Sets)">
     ${PGTSE_VERSIONS_20.map(v=>`<option value="${v}">${v}</option>`).join("")}
    </optgroup>
   </select>
   <select id="resSch">
    <option value="">All Schools (${schools.length})</option>
    ${schools.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join("")}
   </select>
   <select id="resBand">
    <option value="">All Score Ranges</option>
    <option value="50+">50 – 60 Marks (83%+)</option>
    <option value="40-49">40 – 49 Marks</option>
    <option value="30-39">30 – 39 Marks</option>
    <option value="<30">Below 30 Marks</option>
   </select>
   <select id="resSort">
    <option value="marks_desc">Sort: Marks (High → Low)</option>
    <option value="marks_asc">Sort: Marks (Low → High)</option>
    <option value="sats_asc">Sort: SATS Number</option>
    <option value="name_asc">Sort: Student Name (A–Z)</option>
    <option value="school_asc">Sort: School Name (A–Z)</option>
   </select>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-bottom:10px">
   <p id="resCountInfo" style="margin:0;font-size:14px"></p>
   <a href="#" id="resClearFlt" style="font-size:14px;font-weight:600">Clear all filters</a>
  </div>
  <div class="scroll" id="resTableWrap"></div>
 </div>`;

 bindTabs();
 bindPgtseSubTabs();
 $("#lo").onclick=out;
 $("#resRefreshBtn").onclick=()=>{PGRES_LOADED=false;pgResView()};
 $("#resCsvBtn").onclick=exportPgResCsv;
 $("#resPrintBtn").onclick=printPgResList;
 $("#resClearFlt").onclick=e=>{
  e.preventDefault();
  $("#resQ").value="";$("#resVer").value="";$("#resSch").value="";$("#resBand").value="";$("#resSort").value="marks_desc";
  renderPgResRows();
 };
 for(const id of["resQ","resVer","resSch","resBand","resSort"])$("#"+id).oninput=renderPgResRows;
 renderPgResRows();
}

function renderPgResRows(){
 const rows=getFilteredPgRes();
 $("#resCountInfo").innerHTML=`Showing <b>${rows.length}</b> of <b>${PGRES.length}</b> student result(s)`;
 if(!rows.length){
  $("#resTableWrap").innerHTML=`<p style="color:var(--mut);padding:16px 0">No matching PGTSE-2027 student results found for the selected filters.</p>`;
  return;
 }
 $("#resTableWrap").innerHTML=`<table>
  <tr>
   <th class="c">#</th>
   <th>SATS No.</th>
   <th>Student Name</th>
   <th>Father's Name</th>
   <th>High School</th>
   <th class="c">Ver</th>
   <th class="c" title="Physics (10)">Phy<br><small>(10)</small></th>
   <th class="c" title="Chemistry (10)">Chem<br><small>(10)</small></th>
   <th class="c" title="Mathematics (20)">Math<br><small>(20)</small></th>
   <th class="c" title="Biology (10)">Bio<br><small>(10)</small></th>
   <th class="c" title="Mental Ability (10)">MA<br><small>(10)</small></th>
   <th class="c">Total<br><small>(60)</small></th>
   <th class="c">%</th>
   <th class="c">C / W / U</th>
   <th class="c" style="min-width:210px">Actions / Scorecard</th>
  </tr>
  ${rows.map((r,idx)=>`<tr>
   <td class="c">${idx+1}</td>
   <td><b>${esc(r.satsNumber)}</b></td>
   <td><b>${esc(r.studentName||"—")}</b>${r.mobile?`<br><small style="color:var(--mut)">📞 ${esc(r.mobile)}</small>`:""}</td>
   <td>${esc(r.fatherName||"—")}</td>
   <td>${esc(r.schoolName||"—")}</td>
   <td class="c"><b>${esc(formatPgVer(r.paperVersion))}</b></td>
   <td class="c">${Number(r.physics||0)}</td>
   <td class="c">${Number(r.chemistry||0)}</td>
   <td class="c">${Number(r.mathematics||0)}</td>
   <td class="c">${Number(r.biology||0)}</td>
   <td class="c">${Number(r.mentalAbility||0)}</td>
   <td class="c" style="background:#eef3ff;color:var(--maroon);font-weight:700;font-size:16px">${Number(r.totalMarks||0)}</td>
   <td class="c"><b>${esc(r.percentage)}%</b></td>
   <td class="c"><small><span style="color:#15803d;font-weight:700">${Number(r.correctCount??r.totalMarks??0)}</span> / <span style="color:#b91c1c">${Number(r.wrongCount||0)}</span> / <span style="color:#b45309">${Number(r.unattemptedCount||0)}</span></small></td>
   <td class="c" style="white-space:nowrap">
    <a class="btn b3 sm" href="pgtse-result.html?sats=${encodeURIComponent(r.satsNumber)}" target="_blank" rel="noopener" title="View / Print Scorecard">🖨️ View</a>
    <button type="button" class="btn b4 sm" data-pg-edit="${esc(r.satsNumber)}" title="Edit Student Result">✏️ Edit</button>
    <button type="button" class="btn b4 sm" data-pg-del="${esc(r.satsNumber)}" style="border-color:#b91c1c;color:#b91c1c" title="Delete Student Result">🗑️ Delete</button>
   </td>
  </tr>`).join("")}
 </table>`;
 const wrap=$("#resTableWrap");
 wrap.querySelectorAll("button[data-pg-edit]").forEach(btn=>{
  btn.onclick=()=>openPgResEditModal(btn.dataset.pgEdit);
 });
 wrap.querySelectorAll("button[data-pg-del]").forEach(btn=>{
  btn.onclick=()=>deletePgResRecord(btn.dataset.pgDel);
 });
}

function openPgResEditModal(satsKey){
 const norm=v=>String(v||"").trim().replace(/^0+/,"");
 const rec=PGRES.find(x=>norm(x.satsNumber)===norm(satsKey));
 if(!rec)return;
 const curVer=formatPgVer(rec.paperVersion);
 const verOpts=PGTSE_VERSIONS_20.map(v=>`<option value="${v}" ${curVer===v?"selected":""}>${v}</option>`).join("");
 $("#modal").classList.add("open");
 $("#prev").innerHTML="";
 $("#mform").innerHTML=`
  <div class="bar">
   <h2>✏️ Edit PGTSE-2027 Student Result</h2>
   <button type="button" class="btn b4" id="pgEditClose">✕ Close</button>
  </div>
  <p style="margin:0 0 10px;color:var(--mut);font-size:13.5px">Edit student details (English or ಕನ್ನಡ Unicode supported) or marks below and click <b>Save Changes to Cloud</b>.</p>
  <form id="pgEditForm" class="rg">
   <label>SATS Number (9 Digits) *<input name="satsNumber" value="${esc(rec.satsNumber)}" required></label>
   <label>Paper Version &amp; Set<select name="paperVersion">${verOpts}</select></label>
   <label>Student Name (English / ಕನ್ನಡ)<input name="studentName" value="${esc(rec.studentName||"")}"></label>
   <label>Father's Name (English / ಕನ್ನಡ)<input name="fatherName" value="${esc(rec.fatherName||"")}"></label>
   <label>Mobile / Contact Number<input name="mobile" value="${esc(rec.mobile||"")}"></label>
   <label>High School Name &amp; Place (English / ಕನ್ನಡ)<input name="schoolName" value="${esc(rec.schoolName||"")}"></label>
   <label>Physics (Max 10)<input type="number" min="0" max="10" name="physics" value="${Number(rec.physics||0)}"></label>
   <label>Chemistry (Max 10)<input type="number" min="0" max="10" name="chemistry" value="${Number(rec.chemistry||0)}"></label>
   <label>Mathematics (Max 20)<input type="number" min="0" max="20" name="mathematics" value="${Number(rec.mathematics||0)}"></label>
   <label>Biology (Max 10)<input type="number" min="0" max="10" name="biology" value="${Number(rec.biology||0)}"></label>
   <label>Mental Ability (Max 10)<input type="number" min="0" max="10" name="mentalAbility" value="${Number(rec.mentalAbility||0)}"></label>
   <label>Total Marks (Auto-calculated / 60)<input type="number" min="0" max="60" name="totalMarks" value="${Number(rec.totalMarks||0)}" readonly style="background:#f1f5f9;font-weight:700"></label>
   <label>Wrong Answers<input type="number" min="0" max="60" name="wrongCount" value="${Number(rec.wrongCount||0)}"></label>
   <label>Unattempted<input type="number" min="0" max="60" name="unattemptedCount" value="${Number(rec.unattemptedCount||0)}"></label>
   <div style="grid-column:1/-1;margin-top:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <button type="submit" class="btn b3" id="pgEditSaveBtn" style="background:#15803d;margin:0">💾 Save Changes to Cloud</button>
    <button type="button" class="btn b4" id="pgEditCancelBtn" style="margin:0">Cancel</button>
    <span id="pgEditStatus" style="font-size:13.5px;font-weight:700"></span>
   </div>
  </form>`;
 $("#pgEditClose").onclick=()=>$("#modal").classList.remove("open");
 $("#pgEditCancelBtn").onclick=()=>$("#modal").classList.remove("open");
 const form=$("#pgEditForm");
 const recalc=()=>{
  const tot=(+form.physics.value||0)+(+form.chemistry.value||0)+(+form.mathematics.value||0)+(+form.biology.value||0)+(+form.mentalAbility.value||0);
  form.totalMarks.value=tot;
 };
 ["physics","chemistry","mathematics","biology","mentalAbility"].forEach(k=>{form[k].oninput=recalc;});
 recalc();
 form.onsubmit=async e=>{
  e.preventDefault();
  recalc();
  const btn=$("#pgEditSaveBtn"), st=$("#pgEditStatus");
  const newSats=String(form.satsNumber.value||"").trim();
  if(!newSats){st.style.color="#dc2626";st.textContent="⚠️ SATS Number is required.";return;}
  const tot=+form.totalMarks.value||0;
  const pct=((tot/60)*100).toFixed(2);
  const payload={
   action:"updateOmrResult",
   oldSatsNumber:rec.satsNumber,
   satsNumber:newSats,
   studentName:String(form.studentName.value||"").trim(),
   fatherName:String(form.fatherName.value||"").trim(),
   mobile:String(form.mobile.value||"").trim(),
   schoolName:String(form.schoolName.value||"").trim(),
   paperVersion:form.paperVersion.value,
   physics:+form.physics.value||0,
   chemistry:+form.chemistry.value||0,
   mathematics:+form.mathematics.value||0,
   biology:+form.biology.value||0,
   mentalAbility:+form.mentalAbility.value||0,
   totalMarks:tot,
   percentage:pct,
   correctCount:tot,
   wrongCount:+form.wrongCount.value||0,
   unattemptedCount:+form.unattemptedCount.value||0,
   answers60:rec.answers60||""
  };
  btn.disabled=true;btn.textContent="⏳ Saving…";st.style.color="#1d4ed8";st.textContent="Updating Google Sheet…";
  try{
   const resp=await fetch(RESULT_API,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(payload)});
   const j=await resp.json();
   if(!resp.ok||(j.status!=="success"&&j.status!=="ok"))throw new Error((j&&j.message)||"Update failed");
   Object.assign(rec,payload);
   enrichResultsWithApps();
   $("#modal").classList.remove("open");
   renderPgResDashboard();
  }catch(err){
   st.style.color="#dc2626";st.textContent="❌ "+(err.message||err);
   btn.disabled=false;btn.textContent="💾 Save Changes to Cloud";
  }
 };
}

async function deletePgResRecord(satsKey){
 const norm=v=>String(v||"").trim().replace(/^0+/,"");
 const rec=PGRES.find(x=>norm(x.satsNumber)===norm(satsKey));
 if(!rec)return;
 if(!confirm(`Delete PGTSE-2027 result for ${rec.studentName||"Student"} (SATS: ${rec.satsNumber})? This permanently removes the row from the Google Sheet.`))return;
 try{
  const resp=await fetch(RESULT_API,{
   method:"POST",
   headers:{"Content-Type":"text/plain;charset=utf-8"},
   body:JSON.stringify({action:"deleteOmrResult",satsNumber:rec.satsNumber})
  });
  const j=await resp.json();
  if(!resp.ok||(j.status!=="success"&&j.status!=="deleted"&&j.status!=="ok")){
   throw new Error((j&&j.message)||"Delete failed — make sure PGTSE_2027_Result_AppsScript_v2.4.js is deployed.");
  }
  PGRES=PGRES.filter(x=>norm(x.satsNumber)!==norm(satsKey));
  enrichResultsWithApps();
  renderPgResDashboard();
 }catch(err){
  alert("❌ Could not delete result: "+(err.message||err));
 }
}

function exportPgResCsv(){
 const rows=getFilteredPgRes();
 const safe=v=>{v=String(v??"");return/^[=+\-@\t\r]/.test(v)?"'"+v:v},txt=v=>v?`="${String(v).replace(/"/g,'""')}"`:"",q=v=>`"${safe(v).replace(/"/g,'""')}"`;
 const csvRows=rows.map((r,i)=>[
  i+1,txt(r.satsNumber),q(r.studentName),q(r.fatherName),q(r.schoolName),
  q(formatPgVer(r.paperVersion)),Number(r.physics||0),Number(r.chemistry||0),Number(r.mathematics||0),
  Number(r.biology||0),Number(r.mentalAbility||0),Number(r.totalMarks||0),r.percentage,
  Number(r.correctCount??r.totalMarks??0),Number(r.wrongCount||0),Number(r.unattemptedCount||0),q(r.scannedAt)
 ].join(","));
 const csv="\ufeff"+["Sl No,SATS Number,Student Name,Father Name,School Name,Paper Version,Physics (10),Chemistry (10),Mathematics (20),Biology (10),Mental Ability (10),Total Marks (60),Percentage (%),Correct,Wrong,Unattempted,Evaluated On",...csvRows].join("\r\n");
 const a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 a.download="PGTSE_2027_Complete_Results.csv";
 document.body.appendChild(a);a.click();a.remove();
}

function printPgResList(){
 const rows=getFilteredPgRes();
 const w=window.open("","_blank");
 if(!w)return;
 w.document.write(`<!doctype html><title>PGTSE-2027 Complete Results</title><style>
  @page{size:A4 landscape;margin:10mm}
  body{font:12px Arial,sans-serif;color:#111;margin:0}
  .hdr{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0b2a5b;padding-bottom:8px;margin-bottom:10px}
  h2{margin:0;color:#0b2a5b;font-size:18px}
  p{margin:2px 0 0;font-size:12px;color:#444}
  table{border-collapse:collapse;width:100%}
  th,td{border:1px solid #444;padding:4px 6px;text-align:left}
  th{background:#0b2a5b;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  td.c,th.c{text-align:center}
 </style>
 <div class="hdr">
  <div>
   <h2>DECCAN EDUCATION SOCIETY (R.) · PRAGATHI P.U. COLLEGE, GURUMATKAL (KY0434)</h2>
   <p><b>Pragathi Genius Talent Search Examination – 2027 (PGTSE-2027) · Complete Result Sheet (${rows.length} Students)</b></p>
  </div>
  <div style="text-align:right;font-size:12px">Date: ${new Date().toLocaleDateString("en-IN")}</div>
 </div>
 <table>
  <tr><th class="c">#</th><th>SATS No.</th><th>Student Name</th><th>Father's Name</th><th>High School</th><th class="c">Ver</th><th class="c">Phy (10)</th><th class="c">Chem (10)</th><th class="c">Math (20)</th><th class="c">Bio (10)</th><th class="c">MA (10)</th><th class="c">Total (60)</th><th class="c">%</th></tr>
  ${rows.map((r,i)=>`<tr>
   <td class="c">${i+1}</td>
   <td><b>${esc(r.satsNumber)}</b></td>
   <td><b>${esc(r.studentName||"—")}</b></td>
   <td>${esc(r.fatherName||"—")}</td>
   <td>${esc(r.schoolName||"—")}</td>
   <td class="c">${esc(formatPgVer(r.paperVersion))}</td>
   <td class="c">${Number(r.physics||0)}</td>
   <td class="c">${Number(r.chemistry||0)}</td>
   <td class="c">${Number(r.mathematics||0)}</td>
   <td class="c">${Number(r.biology||0)}</td>
   <td class="c">${Number(r.mentalAbility||0)}</td>
   <td class="c"><b>${Number(r.totalMarks||0)}</b></td>
   <td class="c">${esc(r.percentage)}%</td>
  </tr>`).join("")}
 </table>`);
 w.document.close();w.focus();setTimeout(()=>w.print(),300);
}

/* =========================================================================
   5. PGTSE 2027 APPLICATIONS (AUTO-UNLOCKED WITHOUT ANY SECOND KEY PROMPT)
   ========================================================================= */
async function pgLoadAuto(){
 const candidateKeys=[];
 try{
  const savedP=sessionStorage.getItem(PK)||localStorage.getItem(PK);
  const savedU=sessionStorage.getItem("pragathi-login-user");
  if(savedP)candidateKeys.push(savedP);
  if(savedU)candidateKeys.push(savedU);
 }catch{}
 candidateKeys.push("Pragathi#3441","9739883441","pragathi","");
 let lastErr=null;
 for(const k of [...new Set(candidateKeys)]){
  try{
   const u=`${C.pgtse}?key=${encodeURIComponent(k)}&_t=${Date.now()}`;
   let d=null;
   try{d=await (await fetch(u)).json()}catch{d=await jsonp(u)}
   if(d&&d.status==="success"&&Array.isArray(d.records)){
    return d;
   }
   lastErr=new Error((d&&d.message)||"Unexpected response");
  }catch(e){lastErr=e}
 }
 throw lastErr||new Error("Could not load applications");
}

async function loadPgtseAppsQuiet(){
 try{
  const d=await pgLoadAuto();
  let n=d.records.length;
  PG=d.records.map(r=>({...r,n:n--}));
  PG_LOADED=true;
  enrichResultsWithApps();
  if($("#dashOpenAppBtn"))$("#dashOpenAppBtn").textContent=`View Applications (${PG.length})`;
 }catch(e){
  console.warn("Background PGTSE applications fetch:",e);
 }
}

function pgShell(extra,body){PGTSE_ACTIVE_SUB="apps";app.innerHTML=tabs("pgres")+pgtseSubTabs("apps")+hd("PGTSE-2027 Applications",extra)+body;bindTabs();bindPgtseSubTabs();$("#lo").onclick=out}

async function pgtse(){
 if(!canTab("pgtse"))return openFirstAllowedTab();
 hideOmrDock();
 pgShell("","<p>⏳ Loading PGTSE-2027 applications…</p>");
 try{
  if(!PG_LOADED){
   const d=await pgLoadAuto();
   let n=d.records.length;
   PG=d.records.map(r=>({...r,n:n--}));
   PG_LOADED=true;
   enrichResultsWithApps();
  }
  pgView();
 }catch(err){
  pgShell("",`<div class="msg">Could not load the applications: ${esc(err.message||err)}</div><p><button class="btn b3" id="rt">Try again</button></p>`);
  $("#rt").onclick=()=>{PG_LOADED=false;pgtse()};
 }
}

const pgFilter=()=>{
 const q=($("#pgq")?.value||"").trim().toLowerCase();
 const sch=($("#pgsch")?.value||"").trim().toUpperCase();
 return PG.filter(r=>{
  if(sch&&String(r.schoolName||"").trim().toUpperCase()!==sch)return false;
  if(q&&!Object.values(r).some(v=>String(v??"").toLowerCase().includes(q)))return false;
  return true;
 });
};

function pgView(){
 const schools=[...new Set(PG.map(r=>String(r.schoolName||"").trim().toUpperCase()).filter(Boolean))].sort();
 pgShell(`<button class="btn b4 sm" id="pgr">🔄 Refresh</button><button class="btn b4 sm" id="pgx">📥 Export CSV</button><button class="btn b3 sm" id="pgp">🖨️ Print</button>`,
 `<div class="tools pgt">
   <input id="pgq" placeholder="🔍 Search name, father, SATS, mobile, school, application no…">
   <select id="pgsch"><option value="">All Schools (${schools.length})</option>${schools.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join("")}</select>
  </div><p id="pgc"></p><div class="scroll" id="pgb"></div>`);
 $("#pgr").onclick=()=>{PG_LOADED=false;pgtse()};$("#pgx").onclick=pgCsv;$("#pgp").onclick=pgPrint;
 $("#pgq").oninput=pgRows;$("#pgsch").oninput=pgRows;
 pgRows();
}

function pgRows(){
 const r=pgFilter();
 $("#pgc").innerHTML=`<b>${r.length}</b> of <b>${PG.length}</b> application(s) · newest first`;
 $("#pgb").innerHTML=PG.length?`<table><tr><th>#</th><th>Application no.</th><th>Submitted</th><th>Student</th><th>Father</th><th>DOB</th><th>SATS no.</th><th>Mobile</th><th>School</th><th>Address</th></tr>
 ${r.map(x=>`<tr><td>${x.n}</td><td>${esc(x.appId)}</td><td>${esc(x.submittedAt)}</td><td><b>${esc(x.studentName)}</b></td><td>${esc(x.fatherName)}</td><td>${esc(x.dob)}</td><td><b>${esc(x.satsNumber)}</b></td><td>${esc(x.mobile)}</td><td>${esc(x.schoolName)}</td><td>${esc(x.address)}</td></tr>`).join("")}</table>`:"<p>No applications have been submitted yet.</p>";
}

function pgCsv(){
 const safe=v=>{v=String(v??"");return/^[=+\-@\t\r]/.test(v)?"'"+v:v},txt=v=>v?`="${String(v).replace(/"/g,'""')}"`:"",q=v=>`"${safe(v).replace(/"/g,'""')}"`;
 const rows=[...pgFilter()].reverse().map(r=>[r.n,q(r.appId),q(r.submittedAt),q(r.studentName),q(r.fatherName),txt(r.dob),txt(r.satsNumber),txt(r.mobile),q(r.schoolName),q(r.address)].join(","));
 const csv="\ufeff"+["Sl No,Application ID,Submitted,Student Name,Father Name,Date of Birth,SATS Number,Contact Number,School Name,Address",...rows].join("\r\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download="PGTSE_2027_Applications.csv";document.body.appendChild(a);a.click();a.remove();
}

function pgPrint(){
 const r=pgFilter(),w=open("","_blank");if(!w)return;
 w.document.write(`<!doctype html><title>PGTSE 2027 Applications</title><style>@page{size:A4 landscape;margin:10mm}body{font:12px Arial,sans-serif}h2{margin:0 0 6px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #444;padding:4px 6px;text-align:left;vertical-align:top}th{background:#e6e9f2}</style>
 <h2>Pragathi P.U. College, Gurumatkal — PGTSE 2027 Applications (${r.length})</h2><table><tr><th>#</th><th>Application no.</th><th>Student</th><th>Father</th><th>DOB</th><th>SATS no.</th><th>Mobile</th><th>School</th><th>Address</th></tr>
 ${[...r].reverse().map(x=>`<tr><td>${x.n}</td><td>${esc(x.appId)}</td><td>${esc(x.studentName)}</td><td>${esc(x.fatherName)}</td><td>${esc(x.dob)}</td><td>${esc(x.satsNumber)}</td><td>${esc(x.mobile)}</td><td>${esc(x.schoolName)}</td><td>${esc(x.address)}</td></tr>`).join("")}</table>`);
 w.document.close();w.focus();setTimeout(()=>w.print(),300);
}

/* =========================================================================
   6. EXAM HUB (OPENS ONLINE / OFFLINE OMR IN FULL-SCREEN NEW TAB + LECTURER NOTIFICATIONS)
   ========================================================================= */
/* WEEKLY_API_URL declared at top */

function onlineExamView(){
 window.open("online-exam-admin.html","_blank","noopener");
 examHubView("Opened Online Exam (Invigilator) in a new full-screen tab.");
}

function offlineExamView(){
 window.open("offline-omr-exam.html","_blank","noopener");
 examHubView("Opened Offline Exam (OMR Based) in a new full-screen tab.");
}

function examHubView(launchNote=""){
 if(!canTab("exam"))return openFirstAllowedTab();
 hideOmrDock();
 app.innerHTML=tabs("exam")+hd("Examination Control Center",(isAdmin()||canTab("mdb"))?`<button class="btn b4 sm" id="exGoSettings">⚙️ Permanent Master DB</button>`:"")+`
 ${launchNote?`<div style="background:#dcfce7;border:1.5px solid #4ade80;color:#14532d;padding:10px 14px;border-radius:8px;font-weight:700;margin-bottom:14px;">✅ ${esc(launchNote)}</div>`:""}
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:16px;margin-bottom:20px;">
  <div class="card" style="background:#fff;border-top:4px solid #0e9f48;display:flex;flex-direction:column;justify-content:space-between;">
   <div>
    <h3 style="margin-top:0;color:var(--navy);">🖥️ Online Exam (Invigilator)</h3>
    <p style="color:var(--mut);font-size:13.5px;line-height:1.5;">Opens in a <b>new full-screen tab</b> with locked menus (scroll only students), instant 4-digit Exam PIN, Permanent Master DB, and auto-linked Report Card Questions &amp; Solutions.</p>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
    <a class="btn b3" style="background:#0e9f48;margin:0" href="online-exam-admin.html" target="_blank" rel="noopener">↗ Open Online Exam (Full Screen)</a>
    <a class="btn b4 sm" style="margin:0" href="online-exam.html" target="_blank" rel="noopener">📝 Student Link</a>
   </div>
  </div>

  <div class="card" style="background:#fff;border-top:4px solid var(--maroon);display:flex;flex-direction:column;justify-content:space-between;">
   <div>
    <h3 style="margin-top:0;color:var(--navy);">📄 Offline Exam (OMR Based)</h3>
    <p style="color:var(--mut);font-size:13.5px;line-height:1.5;">Opens in a <b>new full-screen tab</b> with locked menus, <b>Maximum-Size OMR Bubbles</b> (NEET 180 / KCET 100 / 60 Qs), 4-Version Keys, Permanent Master DB, Marklist PDF, KDE SMS &amp; Online Result Publisher.</p>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
    <a class="btn b3" style="background:var(--maroon);margin:0" href="offline-omr-exam.html" target="_blank" rel="noopener">↗ Open Offline OMR (Full Screen)</a>
    <a class="btn b4 sm" style="margin:0" href="weekly-test-result.html" target="_blank" rel="noopener">🏆 Results Page</a>
   </div>
  </div>

  <div class="card" style="background:#fff;border-top:4px solid #2563eb;display:flex;flex-direction:column;justify-content:space-between;">
   <div>
    <h3 style="margin-top:0;color:var(--navy);">📋 Question Paper Selector &amp; Lecturer Alerts</h3>
    <p style="color:var(--mut);font-size:13.5px;line-height:1.5;">Open the Question Paper Selector in a new tab or send an instant <b>Mobile App Notification</b> to Subject Lecturers for question submission.</p>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
    <a class="btn b3" style="background:#2563eb;margin:0" href="question-selector.html" target="_blank" rel="noopener">↗ Question Paper Selector</a>
    <button type="button" class="btn b1 sm" style="margin:0" id="btnOpenNotifyFromExam">🔔 Notify Lecturers</button>
   </div>
  </div>

  <div class="card" style="background:#fff;border-top:4px solid #c00000;display:flex;flex-direction:column;justify-content:space-between;">
   <div>
    <h3 style="margin-top:0;color:var(--navy);">✍️ AI Answer Script Evaluator (Gemini API)</h3>
    <p style="color:var(--mut);font-size:13.5px;line-height:1.5;">Upload <b>Question Paper + Model Answer Key + Student PDFs</b> to evaluate handwritten scripts strictly with Best-of-N rules, diagram marking, Red-Pen Annotated PDFs (ZIP), Topper A4 Result Sheet &amp; Excel.</p>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
    <a class="btn b3" style="background:#c00000;margin:0" href="script-evaluator.html" target="_blank" rel="noopener">↗ Open Script Evaluator (Full Screen)</a>
    <a class="btn b4 sm" style="margin:0" href="script-result.html" target="_blank" rel="noopener">📄 Student Script Portal</a>
   </div>
  </div>
 </div>

 <!-- Direct Lecturer Mobile App Notification Composer -->
 <div class="card" id="exNotifyCard" style="background:#fff;border-top:4px solid var(--gold);">
  <h3 style="margin-top:0;color:var(--navy);">🔔 Send Notification to Lecturers (Installed Mobile App)</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:10px;">
   <div>
    <label style="display:block;font-size:11.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Target Lecturers</label>
    <select id="exNotifSubj" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:7px;font-weight:700;">
     <option value="ALL">All Subject Lecturers</option>
     <option value="PHYSICS">Physics Lecturers</option>
     <option value="CHEMISTRY">Chemistry Lecturers</option>
     <option value="MATHEMATICS">Mathematics Lecturers</option>
     <option value="BIOLOGY">Biology (Botany / Zoology)</option>
    </select>
   </div>
   <div>
    <label style="display:block;font-size:11.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Weekly Test Name</label>
    <input id="exNotifTest" type="text" placeholder="e.g. WEEKLY TEST - 23 (NEET)" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:7px;font-weight:600;">
   </div>
   <div>
    <label style="display:block;font-size:11.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Deadline</label>
    <input id="exNotifDue" type="text" placeholder="e.g. Today 5:00 PM" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:7px;font-weight:600;">
   </div>
  </div>
  <div style="margin-bottom:10px;">
   <label style="display:block;font-size:11.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Notification Title</label>
   <input id="exNotifTitle" type="text" value="Question Paper Selection Required" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:7px;font-weight:700;">
  </div>
  <div style="margin-bottom:10px;">
   <label style="display:block;font-size:11.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Message</label>
   <textarea id="exNotifMsg" rows="3" placeholder="Dear Lecturers, please select and submit your questions in the Question Paper Selector mobile app…" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:7px;font-weight:600;"></textarea>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
   <span id="exNotifStatus" style="font-size:13px;font-weight:700;"></span>
   <button type="button" class="btn b3" style="background:#0e9f48;margin:0" id="exNotifSendBtn">🚀 Send Notification to Lecturers</button>
  </div>
  <div id="exNotifHist" style="margin-top:14px;border-top:1px solid var(--line);padding-top:10px;font-size:13px;color:var(--mut);">Loading recent notifications…</div>
 </div>`;

 bindTabs();
 $("#lo").onclick=out;
 if($("#exGoSettings"))$("#exGoSettings").onclick=settingsMasterDbView;
 $("#btnOpenNotifyFromExam").onclick=()=>$("#exNotifyCard").scrollIntoView({behavior:"smooth"});

 const loadExNotifHist=async()=>{
  try{
   const r=await fetch(`${WEEKLY_API_URL}?action=getLecturerNotifications&_t=${Date.now()}`);
   const d=await r.json();
   const list=(d&&d.notifications)||[];
   $("#exNotifHist").innerHTML=list.length
    ? `<b>Recent Sent Notifications:</b>`+list.slice(0,8).map(n=>`<div style="padding:7px 10px;margin-top:6px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;"><b>${esc(n.title)}</b> <span style="color:#1e40af;font-size:11.5px;font-weight:700;">[${esc(n.targetSubject)}]</span> <span style="float:right;font-size:11.5px;">${esc(n.sentAt)}</span><div style="margin-top:2px;color:#334155;">${esc(n.message)}</div><div style="font-size:11.5px;color:#15803d;font-weight:700;margin-top:2px;">✅ Acknowledged: ${Array.isArray(n.ackedBy)&&n.ackedBy.length?esc(n.ackedBy.join(", ")):"0 yet"}</div></div>`).join("")
    : "No lecturer notifications sent yet.";
  }catch{$("#exNotifHist").textContent="Could not load notification history.";}
 };
 loadExNotifHist();

 $("#exNotifSendBtn").onclick=async()=>{
  const title=$("#exNotifTitle").value.trim(), message=$("#exNotifMsg").value.trim();
  const targetSubject=$("#exNotifSubj").value, testName=$("#exNotifTest").value.trim(), dueDate=$("#exNotifDue").value.trim();
  const st=$("#exNotifStatus"), btn=$("#exNotifSendBtn");
  if(!title||!message){st.style.color="#dc2626";st.textContent="⚠️ Enter Title and Message.";return}
  btn.disabled=true;btn.textContent="⏳ Sending…";st.style.color="#1d4ed8";st.textContent="Sending to lecturer mobile app…";
  try{
   const r=await fetch(WEEKLY_API_URL,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({action:"sendLecturerNotification",title,message,targetSubject,testName,dueDate,sender:"Exam Coordinator"})});
   const j=await r.json();
   if(!r.ok||j.status!=="success")throw new Error((j&&j.message)||"Failed");
   st.style.color="#15803d";st.textContent=`✅ Notification sent to ${targetSubject} lecturers!`;
   loadExNotifHist();
  }catch(err){st.style.color="#dc2626";st.textContent="❌ "+err.message;}
  finally{btn.disabled=false;btn.textContent="🚀 Send Notification to Lecturers";}
 };
}

/* =========================================================================
   6B. STAFF ATTENDANCE MANAGEMENT (EMBEDDED staff-attendance.html + FULL SCREEN)
   ========================================================================= */
function staffAttendanceView(){
 if(!canTab("att"))return openFirstAllowedTab();
 hideOmrDock();
 app.innerHTML=tabs("att")+hd("Staff Attendance Management",`<button type="button" class="btn b4 sm" id="attReloadBtn">🔄 Refresh</button> <a class="btn b3 sm" href="staff-attendance.html" target="_blank" rel="noopener">↗ Open Full Screen</a>`);
 bindTabs();
 $("#lo").onclick=()=>out();
 const dock=ensureStaffAttendanceDock();
 dock.style.display="block";
 $("#attReloadBtn").onclick=()=>{
  const fr=$("#staffAttendanceFrame");
  if(fr)fr.src="staff-attendance.html?_t="+Date.now();
 };
 updateParentCornerPill();
}

/* =========================================================================
   7. SETTINGS MENU — PERMANENT ACADEMIC-YEAR MASTER STUDENT DATABASE (ONLINE & OFFLINE)
   ========================================================================= */
let SET_MDB=[], SET_MDB_META={updatedAt:"",academicYear:"2026-27"};

function ensureXlsxLib(){
 return new Promise((res,rej)=>{
  if(typeof XLSX!=="undefined")return res();
  const s=document.createElement("script");
  s.src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
  s.onload=res;s.onerror=()=>rej(new Error("Could not load Excel parser library."));
  document.head.appendChild(s);
 });
}

async function settingsMasterDbView(){
 if(!isAdmin()&&!canTab("mdb"))return openFirstAllowedTab();
 hideOmrDock();

 const adminControlCardHtml = isAdmin() ? `
 <div class="card" style="background:#fff;padding:18px;margin-bottom:18px;border-top:4px solid var(--navy);">
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:8px;">
   <div>
    <h3 style="margin:0;color:var(--navy);">🔐 Admin Login &amp; Teacher Access Control (Private — Hidden from Teachers)</h3>
    <div id="authMetaStatus" style="font-size:12.5px;font-weight:700;color:var(--mut);margin-top:3px;">⏳ Checking live login settings…</div>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;">
    <button type="button" class="btn b4 sm" id="authAddTeacherBtn">➕ Add Another Teacher</button>
    <button type="button" class="btn b3 sm" style="background:#0e9f48" id="authSaveCloudBtn">💾 Save Admin &amp; Teacher Logins (Live Instantly)</button>
   </div>
  </div>
  <p style="margin:0 0 12px;font-size:12.5px;color:#475569;line-height:1.5;">
   Set your private <b>Admin login</b> and create/control your <b>Teacher login(s)</b> right here. Your Admin username, password, and this panel are <b>completely hidden and encrypted</b> — a teacher can never see your login details or edit access rules. Disabling a teacher or changing her allowed tabs takes effect <b>immediately</b> without uploading any file to GitHub.
  </p>

  <!-- Section A: Admin Own Login -->
  <div style="background:#fffbeb;border:1.5px solid #fcd34d;border-radius:10px;padding:12px 14px;margin-bottom:14px;">
   <div style="font-size:12px;font-weight:800;color:#92400e;text-transform:uppercase;margin-bottom:8px;">👑 1. Your Admin Login (Full Access · Never Shown to Teachers)</div>
   <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:10px;align-items:end;">
    <div>
     <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">Admin Display Name</label>
     <input id="admLabelInp" type="text" value="Admin" placeholder="e.g. Exam Coordinator" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;font-weight:700;">
    </div>
    <div>
     <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">Admin Username *</label>
     <input id="admUserInp" type="text" placeholder="Enter your Admin username" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;font-weight:700;">
    </div>
    <div>
     <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">Admin Password <span id="admPassHint" style="font-weight:500;color:#64748b;">*</span></label>
     <div style="display:flex;gap:4px;">
      <input id="admPassInp" type="password" placeholder="Enter new Admin password" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;">
      <button type="button" id="admEyeBtn" title="Show/Hide" style="padding:0 9px;border:1.5px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;">👁</button>
     </div>
    </div>
    <div>
     <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">Confirm Admin Password</label>
     <input id="admPass2Inp" type="password" placeholder="Re-enter Admin password" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;">
    </div>
   </div>
  </div>

  <!-- Section B: Controlled Teacher Logins -->
  <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:10px;padding:12px 14px;">
   <div style="font-size:12px;font-weight:800;color:var(--navy);text-transform:uppercase;margin-bottom:8px;">👩‍🏫 2. Teacher Login(s) Controlled by You (Enable/Disable · Permissions · Password Reset)</div>
   <div id="teacherRowsBox" style="display:flex;flex-direction:column;gap:10px;"></div>
  </div>

  <div id="authSaveStatus" style="margin-top:10px;font-size:13px;font-weight:700;"></div>
 </div>` : "";



 const campusGpsCardHtml = isAdmin() ? `
 <div class="card" style="background:#fff;padding:18px;margin-bottom:18px;border-top:4px solid #0e9f48;">
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:8px;">
   <div>
    <h3 style="margin:0;color:var(--navy);">📍 Campus GPS &amp; Geofence Control (Admin Only — Synced to Attendance App)</h3>
    <div id="campusGpsInfo" style="font-size:12.5px;font-weight:700;color:var(--mut);margin-top:3px;">⏳ Loading saved Campus GPS configuration…</div>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;">
    <button type="button" class="btn b4 sm" id="campusGpsCaptureBtn">📡 Use My Current GPS</button>
    <a class="btn b4 sm" id="campusGpsMapLink" href="https://maps.google.com/?q=16.8667,77.3889" target="_blank" rel="noopener">🗺️ Verify on Map</a>
    <button type="button" class="btn b3 sm" style="background:#0e9f48" id="campusGpsSaveBtn">💾 Save Campus Geofence</button>
   </div>
  </div>
  <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.5;">
   Set the official college GPS coordinates and geofence radius here. The <b>Pragathi Attendance Android App</b> automatically downloads and locks this Campus GPS (staff cannot edit it in the app). Official timing: <b>9:00 AM – 5:00 PM</b> · Morning IN window: <b>6:00 AM – 11:00 AM</b> · Evening OUT: <b>Before 7:00 PM</b>.
  </p>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;align-items:end;">
   <div>
    <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:3px;">Campus Latitude *</label>
    <input id="campusLatInp" type="text" placeholder="e.g. 16.866700" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13.5px;font-weight:700;">
   </div>
   <div>
    <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:3px;">Campus Longitude *</label>
    <input id="campusLngInp" type="text" placeholder="e.g. 77.388900" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13.5px;font-weight:700;">
   </div>
   <div>
    <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:3px;">Geofence Radius (Meters)</label>
    <input id="campusRadInp" type="number" min="30" max="2000" value="120" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13.5px;font-weight:700;">
   </div>
   <div>
    <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:3px;">Paste Google Maps Coordinates</label>
    <input id="campusQuickPaste" type="text" placeholder="e.g. 16.8667, 77.3889" style="width:100%;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;">
   </div>
  </div>
  <div id="campusGpsStatus" style="margin-top:8px;font-size:12.5px;font-weight:700;"></div>
 </div>` : "";

 const staffMgmtCardHtml = isAdmin() ? `
 <div class="card" style="background:#fff;padding:18px;margin-bottom:18px;border-top:4px solid #1b365d;">
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:8px;">
   <div>
    <h3 style="margin:0;color:var(--navy);">🪪 Staff Management — Biometric ID (Mobile Number) Directory</h3>
    <div id="staffDirInfo" style="font-size:12.5px;font-weight:700;color:var(--mut);margin-top:3px;">⏳ Loading registered staff directory…</div>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;">
    <button type="button" class="btn b4 sm" id="staffDirReloadBtn">🔄 Reload Staff</button>
    <button type="button" class="btn b3 sm" id="staffDirAddBtn">➕ Add Staff</button>
    <button type="button" class="btn b3 sm" style="background:#0e9f48" id="staffDirSaveBtn">💾 Save Staff Directory</button>
   </div>
  </div>
  <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.5;">
   Enter each staff member's <b>10-digit Mobile Number (used as Biometric ID)</b>, <b>Full Name</b>, and <b>Designation</b>. Both the <b>Attendance App</b> and the <b>Admin Attendance Dashboard</b> automatically match daily and monthly attendance using this Biometric ID.
  </p>
  <datalist id="desigSuggestions">
   <option value="Principal">
   <option value="Lecturer in Physics">
   <option value="Lecturer in Chemistry">
   <option value="Lecturer in Mathematics">
   <option value="Lecturer in Biology">
   <option value="Lecturer in Computer Science">
   <option value="Lecturer in English">
   <option value="Lecturer in Kannada">
   <option value="Lecturer in Hindi">
   <option value="Part-Time Lecturer">
   <option value="Lab Assistant">
   <option value="Office Staff">
  </datalist>
  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
   <input id="staffDirSearch" type="search" placeholder="🔍 Search Mobile (Biometric ID), Full Name, Designation…" style="flex:1;min-width:240px;padding:7px 12px;border:1.5px solid #cbd5e1;border-radius:18px;font-size:13px;">
   <span id="staffDirStatus" style="font-size:12.5px;font-weight:700;"></span>
  </div>
  <div class="scroll" style="max-height:48vh;overflow-y:auto;border:1px solid var(--line);border-radius:8px;">
   <table>
    <thead>
     <tr>
      <th class="c" style="position:sticky;top:0;z-index:4;width:44px">#</th>
      <th style="position:sticky;top:0;z-index:4;width:160px">Mobile No. (Biometric ID) *</th>
      <th style="position:sticky;top:0;z-index:4">Full Name *</th>
      <th style="position:sticky;top:0;z-index:4">Designation</th>
      <th style="position:sticky;top:0;z-index:4;width:125px">Category</th>
      <th class="c" style="position:sticky;top:0;z-index:4;width:65px">Delete</th>
     </tr>
    </thead>
    <tbody id="staffDirTbody"><tr><td colspan="6" class="c" style="padding:18px;color:var(--mut)">Loading staff directory…</td></tr></tbody>
   </table>
  </div>
 </div>` : "";

 const pageTitle = isAdmin()
  ? "Settings — Logins, Staff Management &amp; Permanent Master DB"
  : "Permanent Academic-Year Master Student Database (2026–27)";

 app.innerHTML=tabs("settings")+hd(pageTitle,`<button class="btn b3 sm" style="background:#0e9f48" id="setMdbSaveBtn">💾 Save &amp; Update Permanent DB</button> <button class="btn b4 sm" id="setMdbReloadBtn">🔄 Reload</button>`)+
 adminControlCardHtml + campusGpsCardHtml + staffMgmtCardHtml + `
 <div class="card" style="background:#fff;padding:16px;">
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
   <div>
    <h3 style="margin:0;color:var(--navy);">👥 Shared Student Master DB (Loaded Permanently by Both Online &amp; Offline OMR)</h3>
    <div id="setMdbInfo" style="font-size:13px;font-weight:700;color:var(--mut);margin-top:2px;">⏳ Loading Permanent Master DB…</div>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;">
    <button type="button" class="btn b3 sm" id="setMdbAddBtn">➕ Add Student</button>
    <label class="btn b4 sm" style="margin:0;cursor:pointer;">📤 Upload / Replace Excel (.xlsx)<input type="file" id="setMdbExcelFile" accept=".xlsx,.xls" hidden></label>
   </div>
  </div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
   <input id="setMdbSearch" type="search" placeholder="🔍 Search SATS No, Register No, Name, Father Name, Mobile…" style="flex:1;min-width:240px;padding:7px 12px;border:1.5px solid #cbd5e1;border-radius:18px;font-size:13px;">
   <select id="setMdbClassFlt" style="padding:7px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:700;">
    <option value="ALL">All Classes</option>
    <option value="I PUC">I PUC</option>
    <option value="II PUC">II PUC</option>
   </select>
   <span id="setMdbNote" style="font-size:12.5px;font-weight:700;"></span>
  </div>
  <div class="scroll" style="max-height:62vh;overflow-y:auto;border:1px solid var(--line);border-radius:8px;">
   <table>
    <thead>
     <tr>
      <th class="c" style="position:sticky;top:0;z-index:4">#</th>
      <th style="position:sticky;top:0;z-index:4">SATS No.</th>
      <th style="position:sticky;top:0;z-index:4">Register / Roll No.</th>
      <th style="position:sticky;top:0;z-index:4">Student Name</th>
      <th style="position:sticky;top:0;z-index:4">Father's Name</th>
      <th style="position:sticky;top:0;z-index:4">Class</th>
      <th style="position:sticky;top:0;z-index:4">Section</th>
      <th style="position:sticky;top:0;z-index:4">Mobile No.</th>
      <th class="c" style="position:sticky;top:0;z-index:4">Delete</th>
     </tr>
    </thead>
    <tbody id="setMdbTbody"><tr><td colspan="9" class="c" style="padding:24px;color:var(--mut)">Loading…</td></tr></tbody>
   </table>
  </div>
 </div>`;

 bindTabs();
 $("#lo").onclick=()=>out();

 // ---- Master DB Logic ----
 const renderRows=()=>{
  const q=($("#setMdbSearch").value||"").trim().toUpperCase();
  const cf=$("#setMdbClassFlt").value;
  $("#setMdbInfo").innerHTML=SET_MDB.length
   ? `✅ Loaded <b>${SET_MDB.length} students</b> (${esc(SET_MDB_META.academicYear)})${SET_MDB_META.updatedAt?" · Last Updated: "+esc(SET_MDB_META.updatedAt):""}`
   : "ℹ️ No Permanent Master DB saved yet. Upload your Master Database Excel (.xlsx) and click Save & Update.";
  const list=SET_MDB.map((st,idx)=>({st,idx})).filter(({st})=>{
   if(cf!=="ALL"){
    const sc=String(st.className||"").toUpperCase();
    if(cf==="II PUC"&&!sc.includes("II")&&!sc.includes("2"))return false;
    if(cf==="I PUC"&&(sc.includes("II")||sc.includes("2")))return false;
   }
   if(q&&!`${st.satsNo} ${st.regNo} ${st.studentName} ${st.fatherName} ${st.className} ${st.section} ${st.mobileNo}`.toUpperCase().includes(q))return false;
   return true;
  });
  const tb=$("#setMdbTbody");
  if(!list.length){tb.innerHTML=`<tr><td colspan="9" class="c" style="padding:24px;color:var(--mut)">${SET_MDB.length?"No matching students.":"No students in Permanent DB yet."}</td></tr>`;return}
  tb.innerHTML=list.map(({st,idx},n)=>`<tr data-si="${idx}">
   <td class="c"><b>${n+1}</b></td>
   <td><input data-f="satsNo" value="${esc(st.satsNo||"")}" style="width:115px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-weight:700"></td>
   <td><input data-f="regNo" value="${esc(st.regNo||"")}" style="width:105px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px"></td>
   <td><input data-f="studentName" value="${esc(st.studentName||"")}" style="width:100%;min-width:155px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-weight:700"></td>
   <td><input data-f="fatherName" value="${esc(st.fatherName||"")}" style="width:100%;min-width:140px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px"></td>
   <td><input data-f="className" value="${esc(st.className||"")}" style="width:76px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px"></td>
   <td><input data-f="section" value="${esc(st.section||"")}" style="width:58px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px"></td>
   <td><input data-f="mobileNo" value="${esc(st.mobileNo||"")}" style="width:110px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px"></td>
   <td class="c"><button type="button" class="btn b4 sm" data-sdel="${idx}" style="color:#b91c1c;margin:0">🗑️</button></td>
  </tr>`).join("");
 };

 const loadFromDrive=async()=>{
  $("#setMdbInfo").textContent="⏳ Loading Permanent Master DB…";
  try{
   const r=await fetch(`${WEEKLY_API_URL}?action=getMasterDb&_t=${Date.now()}`);
   const d=await r.json();
   if(d&&d.status==="success"&&Array.isArray(d.students)){
    SET_MDB=d.students;
    SET_MDB_META={updatedAt:d.updatedAt||"",academicYear:d.academicYear||"2026-27"};
    localStorage.setItem("pragathi_weekly_master_db_v1",JSON.stringify(SET_MDB));
   }
  }catch{
   try{SET_MDB=JSON.parse(localStorage.getItem("pragathi_weekly_master_db_v1")||"[]")}catch{SET_MDB=[]}
  }
  renderRows();
 };

 const saveToDrive=async()=>{
  const btn=$("#setMdbSaveBtn"), note=$("#setMdbNote");
  btn.disabled=true;btn.textContent="⏳ Saving…";note.style.color="#1d4ed8";note.textContent="Saving changes…";
  try{
   const r=await fetch(WEEKLY_API_URL,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({action:"saveMasterDb",academicYear:"2026-27",students:SET_MDB})});
   const j=await r.json();
   if(!r.ok||j.status!=="success")throw new Error((j&&j.message)||"Save failed");
   SET_MDB_META.updatedAt=j.updatedAt||"";
   localStorage.setItem("pragathi_weekly_master_db_v1",JSON.stringify(SET_MDB));
   note.style.color="#15803d";note.textContent=`✅ Saved ${j.count} students permanently (${j.updatedAt}) — active for Online & Offline OMR!`;
   renderRows();
  }catch(err){note.style.color="#dc2626";note.textContent="❌ "+err.message;}
  finally{btn.disabled=false;btn.textContent="💾 Save & Update Permanent DB";}
 };

 $("#setMdbSearch").oninput=renderRows;
 $("#setMdbClassFlt").onchange=renderRows;
 $("#setMdbReloadBtn").onclick=loadFromDrive;
 $("#setMdbSaveBtn").onclick=saveToDrive;
 $("#setMdbAddBtn").onclick=()=>{
  SET_MDB.unshift({satsNo:"",regNo:"",studentName:"",fatherName:"",className:"II PUC",section:"",mobileNo:""});
  $("#setMdbNote").style.color="#b45309";$("#setMdbNote").textContent="✏️ Blank row added at top — enter details & click Save & Update.";
  renderRows();
 };
 $("#setMdbTbody").oninput=e=>{
  const inp=e.target.closest("input[data-f]");if(!inp)return;
  const tr=inp.closest("tr[data-si]");if(!tr)return;
  SET_MDB[+tr.dataset.si][inp.dataset.f]=inp.value;
  $("#setMdbNote").style.color="#b45309";$("#setMdbNote").textContent="⚠️ Unsaved edits — click 💾 Save & Update Permanent DB.";
 };
 $("#setMdbTbody").onclick=e=>{
  const b=e.target.closest("button[data-sdel]");if(!b)return;
  const idx=+b.dataset.sdel;
  if(!confirm(`Remove ${SET_MDB[idx]?.studentName||"this student"}?`))return;
  SET_MDB.splice(idx,1);
  $("#setMdbNote").style.color="#b45309";$("#setMdbNote").textContent="⚠️ Removed locally — click 💾 Save & Update Permanent DB.";
  renderRows();
 };
 $("#setMdbExcelFile").onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
   await ensureXlsxLib();
   const wb=XLSX.read(await f.arrayBuffer(),{type:"array"});
   const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:"",raw:false});
   let hi=0;
   for(let i=0;i<Math.min(15,rows.length);i++){
    const up=rows[i].map(c=>String(c||"").toUpperCase());
    if(up.some(v=>v.includes("SATS")||v.includes("REG")||v.includes("ROLL"))&&up.some(v=>v.includes("NAME"))){hi=i;break}
   }
   const hdr=rows[hi].map(c=>String(c||"").trim().toUpperCase());
   const iS=hdr.findIndex(h=>h.includes("SATS")), iR=hdr.findIndex(h=>h.includes("REGISTER")||h.includes("ROLL"));
   const iN=hdr.findIndex(h=>h.includes("STUDENT NAME")||h==="NAME"), iF=hdr.findIndex(h=>h.includes("FATHER"));
   const iM=hdr.findIndex(h=>h.includes("MOBILE")||h.includes("CONTACT")||h.includes("PHONE"));
   const iC=hdr.findIndex(h=>h.includes("CLASS")), iSec=hdr.findIndex(h=>h.includes("SECTION"));
   if(iN===-1||(iS===-1&&iR===-1))throw new Error("Excel must have 'STUDENT NAME' and 'SATS NO' or 'REGISTER NO'.");
   const out=[];
   for(let r=hi+1;r<rows.length;r++){
    const row=rows[r], nm=String(row[iN]||"").trim().toUpperCase();
    const sa=iS!==-1?String(row[iS]||"").trim().replace(/\.0+$/,"").replace(/\s+/g,""):"";
    const rg=iR!==-1?String(row[iR]||"").trim().replace(/\.0+$/,"").replace(/\s+/g,""):"";
    if(!nm||(!sa&&!rg))continue;
    out.push({satsNo:sa,regNo:rg,studentName:nm,fatherName:iF!==-1?String(row[iF]||"").trim().toUpperCase():"",mobileNo:iM!==-1?String(row[iM]||"").trim().replace(/\.0+$/,""):"",className:iC!==-1?String(row[iC]||"").trim():"",section:iSec!==-1?String(row[iSec]||"").trim():""});
   }
   if(!out.length)throw new Error("No valid student rows found.");
   SET_MDB=out;
   renderRows();
   await saveToDrive();
  }catch(err){alert("❌ Master DB Excel Error: "+err.message);}
  finally{e.target.value="";}
 };

 // ---- Admin-ONLY Login & Teacher Access Control Logic ----
 if(isAdmin()){
  const tBox=$("#teacherRowsBox"), authMetaSt=$("#authMetaStatus"), authSaveSt=$("#authSaveStatus");
  let existingCloudConfigured=false;
  let existingAdminEntry=null;
  let existingAdminOrigUser="";
  let existingTeacherEntriesById={};

  $("#admEyeBtn").onclick=()=>{
   const p1=$("#admPassInp"), p2=$("#admPass2Inp");
   const t=p1.type==="password"?"text":"password";
   p1.type=t;p2.type=t;
  };

  const addTeacherRow=(cfg={})=>{
   const id=cfg.id||("teacher_"+Date.now()+"_"+Math.floor(Math.random()*1000));
   const label=cfg.label||"Teacher 1";
   const username=cfg.username||"";
   const enabled=cfg.enabled!==false;
   const hasExisting=Boolean(cfg.hasExisting);
   const perms={...DEFAULT_TEACHER_PERMS,...(cfg.perms||{})};

   const row=document.createElement("div");
   row.className="teacher-auth-row";
   row.dataset.tid=id;
   row.dataset.origUser=username.toLowerCase();
   row.dataset.hasExisting=hasExisting?"1":"0";
   row.style.cssText=`background:#fff;border:1.5px solid ${enabled?"#cbd5e1":"#fca5a5"};border-radius:8px;padding:10px 12px;`;
   row.innerHTML=`
    <div style="display:grid;grid-template-columns:1fr 1fr 1.15fr 0.95fr auto;gap:8px;align-items:end;">
     <div>
      <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">Teacher Name</label>
      <input type="text" data-tf="label" value="${esc(label)}" placeholder="e.g. Teacher Name" style="width:100%;padding:7px 8px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;font-weight:700;">
     </div>
     <div>
      <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">Teacher Username *</label>
      <input type="text" data-tf="user" value="${esc(username)}" placeholder="e.g. teacher1 or phone" style="width:100%;padding:7px 8px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;font-weight:700;">
     </div>
     <div>
      <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">${hasExisting?"Reset Password (optional)":"Set Password *"}</label>
      <div style="display:flex;gap:4px;">
       <input type="password" data-tf="pass" placeholder="${hasExisting?"Leave blank to keep current":"Enter teacher password"}" style="width:100%;padding:7px 8px;border:1.5px solid #cbd5e1;border-radius:6px;font-size:13px;">
       <button type="button" data-teye title="Show/Hide" style="padding:0 8px;border:1.5px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;">👁</button>
      </div>
     </div>
     <div>
      <label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:3px;">Login Status</label>
      <select data-tf="enabled" style="width:100%;padding:7px 8px;border:1.5px solid ${enabled?"#86efac":"#fca5a5"};border-radius:6px;font-size:12.5px;font-weight:800;background:${enabled?"#f0fdf4":"#fef2f2"};color:${enabled?"#166534":"#991b1b"};">
       <option value="1" ${enabled?"selected":""}>✅ Active</option>
       <option value="0" ${!enabled?"selected":""}>⛔ Disabled</option>
      </select>
     </div>
     <div>
      <button type="button" data-trm title="Delete Teacher Login" style="padding:7px 10px;border:1px solid #fecaca;border-radius:6px;background:#fef2f2;color:#b91c1c;font-weight:800;cursor:pointer;">🗑️</button>
     </div>
    </div>
    <div style="margin-top:9px;padding-top:8px;border-top:1px dashed #e2e8f0;display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:12.5px;font-weight:700;color:#334155;">
     <span style="font-size:11px;color:#64748b;text-transform:uppercase;">Allowed Tabs:</span>
     <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" data-tp="dash" ${perms.dash?"checked":""}> 📊 Dashboard</label>
     <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" data-tp="pgtse" ${perms.pgtse?"checked":""}> 🏆 PGTSE-2027</label>
     <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" data-tp="reg" ${perms.reg?"checked":""}> 📚 Admission Register</label>
     <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" data-tp="exam" ${perms.exam?"checked":""}> 📝 Exam</label>
     <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" data-tp="att" ${perms.att?"checked":""}> 🕒 Attendance</label>
     <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" data-tp="mdb" ${perms.mdb?"checked":""}> 👥 Master DB</label>
     <span style="margin-left:auto;font-size:11px;color:#15803d;">🔒 Admin details always hidden</span>
    </div>`;
   row.querySelector("[data-teye]").onclick=()=>{
    const p=row.querySelector('[data-tf="pass"]');
    p.type=p.type==="password"?"text":"password";
   };
   const sel=row.querySelector('[data-tf="enabled"]');
   sel.onchange=()=>{
    const on=sel.value==="1";
    row.style.borderColor=on?"#cbd5e1":"#fca5a5";
    sel.style.borderColor=on?"#86efac":"#fca5a5";
    sel.style.background=on?"#f0fdf4":"#fef2f2";
    sel.style.color=on?"#166534":"#991b1b";
   };
   row.querySelector("[data-trm]").onclick=()=>{
    if(!confirm("Remove this teacher login? Click Save after removing to revoke her access immediately."))return;
    row.remove();
   };
   tBox.appendChild(row);
  };

  $("#authAddTeacherBtn").onclick=()=>{
   const cnt=tBox.querySelectorAll(".teacher-auth-row").length+1;
   addTeacherRow({label:`Teacher ${cnt}`,enabled:true,hasExisting:false});
  };

  // Load current Cloud Auth config (Admin authenticated via adminToken)
  const loadAuthConfig=async()=>{
   try{
    const token=ADMIN_SECRET_B64?await sha256Hex(ADMIN_SECRET_B64):"";
    const url=`${WEEKLY_API_URL}?action=getCollegeAuth${token?"&adminToken="+encodeURIComponent(token):""}&_t=${Date.now()}`;
    const d=await (await fetch(url,{cache:"no-store"})).json();
    if(d&&d.status==="error"&&String(d.message||"").includes("Unknown GET action")){
     authMetaSt.style.color="#b45309";
     authMetaSt.textContent="⚠️ Backend update required to activate Live Admin & Teacher Control.";
     $("#admUserInp").value=sessionStorage.getItem("pragathi-login-user")||"";
     addTeacherRow({label:"Teacher 1",enabled:true,hasExisting:false});
     return;
    }
    if(d&&d.status==="success"&&d.configured===true){
     existingCloudConfigured=true;
     const users=Array.isArray(d.users)?d.users:[];
     existingAdminEntry=users.find(u=>u.role==="admin")||null;
     existingTeacherEntriesById={};
     users.filter(u=>u.role!=="admin").forEach(u=>{existingTeacherEntriesById[u.id]=u;});

     let roster=null;
     if(d.adminRosterEnc&&ADMIN_SECRET_B64){
      try{
       const ak=await importAdminAesKey(ADMIN_SECRET_B64);
       const pBuf=await crypto.subtle.decrypt({name:"AES-GCM",iv:hex(d.adminRosterEnc.iv)},ak,hex(d.adminRosterEnc.data));
       roster=JSON.parse(new TextDecoder().decode(pBuf));
      }catch(eDec){console.warn("Roster decrypt note:",eDec);}
     }
     $("#admLabelInp").value=(roster&&roster.admin&&roster.admin.label)||sessionStorage.getItem(LK)||"Admin";
     $("#admUserInp").value=(roster&&roster.admin&&roster.admin.username)||sessionStorage.getItem("pragathi-login-user")||"";
     existingAdminOrigUser=$("#admUserInp").value.trim().toLowerCase();
     $("#admPassHint").textContent="(leave blank to keep current)";
     $("#admPassInp").placeholder="Leave blank to keep current";
     $("#admPass2Inp").placeholder="Leave blank to keep current";

     tBox.innerHTML="";
     const rosterTeachers=(roster&&Array.isArray(roster.teachers))?roster.teachers:[];
     if(rosterTeachers.length){
      rosterTeachers.forEach(rt=>{
       const srv=existingTeacherEntriesById[rt.id];
       if(srv)addTeacherRow({id:rt.id,label:rt.label,username:rt.username,enabled:srv.enabled!==false,perms:srv.perms||rt.perms,hasExisting:true});
      });
     }else{
      const srvTeachers=Object.values(existingTeacherEntriesById);
      if(srvTeachers.length){
       srvTeachers.forEach((sv,i)=>addTeacherRow({id:sv.id,label:`Teacher ${i+1}`,username:"",enabled:sv.enabled!==false,perms:sv.perms,hasExisting:true}));
      }else{
       addTeacherRow({label:"Teacher 1",enabled:true,hasExisting:false});
      }
     }
     const activeT=users.filter(u=>u.role!=="admin"&&u.enabled!==false).length;
     const totalT=users.filter(u=>u.role!=="admin").length;
     authMetaSt.style.color="#15803d";
     authMetaSt.textContent=`✅ Live Cloud Role Control Active · 1 Admin + ${totalT} Teacher(s) (${activeT} Active)${d.updatedAt?" · Updated: "+d.updatedAt:""}`;
    }else{
     existingCloudConfigured=false;
     $("#admLabelInp").value="Admin";
     $("#admUserInp").value=sessionStorage.getItem("pragathi-login-user")||"";
     existingAdminOrigUser="";
     $("#admPassHint").textContent="* (required for initial setup)";
     tBox.innerHTML="";
     addTeacherRow({label:"Teacher 1",enabled:true,hasExisting:false});
     authMetaSt.style.color="#b45309";
     authMetaSt.textContent="⚡ First-time Setup: Set your new Admin password & Teacher login below, then click Save to activate immediately.";
    }
   }catch(e){
    authMetaSt.style.color="#dc2626";
    authMetaSt.textContent="⚠️ Could not connect to login server: "+e.message;
    $("#admUserInp").value=sessionStorage.getItem("pragathi-login-user")||"";
    if(!tBox.children.length)addTeacherRow({label:"Teacher 1",enabled:true,hasExisting:false});
   }
  };
  loadAuthConfig();

  $("#authSaveCloudBtn").onclick=async()=>{
   const btn=$("#authSaveCloudBtn");
   const admLabel=$("#admLabelInp").value.trim()||"Admin";
   const admUser=$("#admUserInp").value.trim();
   const admPass=$("#admPassInp").value;
   const admPass2=$("#admPass2Inp").value;
   const admUserLow=admUser.toLowerCase();

   if(!admUser){authSaveSt.style.color="#dc2626";authSaveSt.textContent="⚠️ Enter your Admin Username.";return;}
   const needAdminWrap=!existingCloudConfigured||!existingAdminEntry||!ADMIN_SECRET_B64||(admUserLow!==existingAdminOrigUser)||Boolean(admPass);
   if(needAdminWrap){
    if(!admPass||admPass.length<4){authSaveSt.style.color="#dc2626";authSaveSt.textContent="⚠️ Enter an Admin Password (at least 4 characters).";return;}
    if(admPass!==admPass2){authSaveSt.style.color="#dc2626";authSaveSt.textContent="⚠️ Admin Passwords do not match.";return;}
   }

   const seenUsers=new Set([admUserLow]);
   const teacherRows=[...tBox.querySelectorAll(".teacher-auth-row")];
   const teacherSpecs=[];
   for(let i=0;i<teacherRows.length;i++){
    const r=teacherRows[i];
    const id=r.dataset.tid;
    const origU=r.dataset.origUser||"";
    const hasEx=r.dataset.hasExisting==="1"&&Boolean(existingTeacherEntriesById[id]);
    const label=r.querySelector('[data-tf="label"]').value.trim()||`Teacher ${i+1}`;
    const user=r.querySelector('[data-tf="user"]').value.trim();
    const pass=r.querySelector('[data-tf="pass"]').value;
    const enabled=r.querySelector('[data-tf="enabled"]').value==="1";
    const perms={
     dash:r.querySelector('[data-tp="dash"]').checked,
     pgtse:r.querySelector('[data-tp="pgtse"]').checked,
     reg:r.querySelector('[data-tp="reg"]').checked,
     exam:r.querySelector('[data-tp="exam"]').checked,
     att:r.querySelector('[data-tp="att"]').checked,
     mdb:r.querySelector('[data-tp="mdb"]').checked
    };
    // Skip completely empty new row if Admin only wanted to change Admin password
    if(!hasEx&&!user&&!pass)continue;
    if(!user){authSaveSt.style.color="#dc2626";authSaveSt.textContent=`⚠️ Teacher Row ${i+1}: Enter a Username (or delete empty row).`;return;}
    const uLow=user.toLowerCase();
    if(seenUsers.has(uLow)){authSaveSt.style.color="#dc2626";authSaveSt.textContent=`⚠️ Username "${user}" is duplicated. Admin and each Teacher must have unique usernames.`;return;}
    seenUsers.add(uLow);
    const needTWrap=!hasEx||(uLow!==origU)||Boolean(pass);
    if(needTWrap&&(!pass||pass.length<4)){
     authSaveSt.style.color="#dc2626";
     authSaveSt.textContent=`⚠️ Teacher "${label}": Enter a Password (at least 4 characters).`;
     return;
    }
    teacherSpecs.push({id,label,user,uLow,pass,enabled,perms,hasEx,needTWrap});
   }

   btn.disabled=true;btn.textContent="⏳ Saving login settings…";
   authSaveSt.style.color="#1d4ed8";authSaveSt.textContent="Encrypting and saving login settings…";

   try{
    if(!KEY)throw new Error("Master key is not loaded. Please sign out and sign in again.");
    const rawMaster=new Uint8Array(await crypto.subtle.exportKey("raw",KEY));
    const masterB64=bytesToB64(rawMaster);
    const ITER=150000;

    // Preserve existing ADMIN_SECRET_B64 if already configured, else generate a fresh 256-bit Admin-only secret
    const prevAdminToken=ADMIN_SECRET_B64?await sha256Hex(ADMIN_SECRET_B64):"";
    let adminSecB64=ADMIN_SECRET_B64;
    if(!adminSecB64){
     adminSecB64=bytesToB64(crypto.getRandomValues(new Uint8Array(32)));
    }
    const newAdminToken=await sha256Hex(adminSecB64);

    // 1. Build Admin entry
    let adminEntryOut=null;
    if(needAdminWrap){
     const salt=crypto.getRandomValues(new Uint8Array(16));
     const iv=crypto.getRandomValues(new Uint8Array(12));
     const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(`${admUserLow}:${admPass}`),"PBKDF2",false,["deriveKey"]);
     const kek=await crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:ITER,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
     const secretObj=JSON.stringify({masterB64,adminSecretB64:adminSecB64,label:admLabel,role:"admin"});
     const wrappedBuf=await crypto.subtle.encrypt({name:"AES-GCM",iv},kek,new TextEncoder().encode(secretObj));
     // Self-verify unwrap
     const chkObj=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv},kek,wrappedBuf)));
     if(chkObj.masterB64!==masterB64||chkObj.adminSecretB64!==adminSecB64)throw new Error("Admin key verification failed.");
     adminEntryOut={
      id:"admin_1",role:"admin",enabled:true,perms:{...FULL_ADMIN_PERMS},
      salt:toHex(salt),iter:ITER,iv:toHex(iv),wrapped:toHex(wrappedBuf),
      uHash:await sha256Hex(`${admUserLow}:${toHex(salt)}`)
     };
    }else{
     adminEntryOut={...existingAdminEntry,role:"admin",enabled:true,perms:{...FULL_ADMIN_PERMS}};
    }

    // 2. Build Teacher entries (NEVER include adminSecretB64!)
    const usersOut=[adminEntryOut];
    for(const t of teacherSpecs){
     if(t.needTWrap){
      const salt=crypto.getRandomValues(new Uint8Array(16));
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(`${t.uLow}:${t.pass}`),"PBKDF2",false,["deriveKey"]);
      const kek=await crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:ITER,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
      const tObj=JSON.stringify({masterB64,label:t.label,role:"teacher"});
      const wrappedBuf=await crypto.subtle.encrypt({name:"AES-GCM",iv},kek,new TextEncoder().encode(tObj));
      // Self-verify unwrap
      const chk=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv},kek,wrappedBuf)));
      if(chk.masterB64!==masterB64||chk.role!=="teacher")throw new Error(`Verification failed for ${t.label}`);
      usersOut.push({
       id:t.id,role:"teacher",enabled:t.enabled,perms:t.perms,
       salt:toHex(salt),iter:ITER,iv:toHex(iv),wrapped:toHex(wrappedBuf),
       uHash:await sha256Hex(`${t.uLow}:${toHex(salt)}`)
      });
     }else{
      const prev=existingTeacherEntriesById[t.id];
      usersOut.push({
       ...prev,
       role:"teacher",
       enabled:t.enabled,
       perms:t.perms
      });
     }
    }

    // 3. Encrypt Admin-Only Roster (ONLY Admin can decrypt this; invisible to Teachers!)
    const ak=await importAdminAesKey(adminSecB64);
    const rIv=crypto.getRandomValues(new Uint8Array(12));
    const rosterPlain=JSON.stringify({
     admin:{label:admLabel,username:admUser},
     teachers:teacherSpecs.map(t=>({id:t.id,label:t.label,username:t.user,enabled:t.enabled,perms:t.perms}))
    });
    const rEnc=await crypto.subtle.encrypt({name:"AES-GCM",iv:rIv},ak,new TextEncoder().encode(rosterPlain));
    const adminRosterEnc={iv:toHex(rIv),data:toHex(rEnc)};

    const resp=await fetch(WEEKLY_API_URL,{
     method:"POST",
     headers:{"Content-Type":"text/plain;charset=utf-8"},
     body:JSON.stringify({
      action:"saveCollegeAuth",
      adminToken:prevAdminToken||newAdminToken,
      newAdminToken,
      adminRosterEnc,
      users:usersOut
     })
    });
    const j=await resp.json();
    if(!resp.ok||j.status!=="success")throw new Error((j&&j.message)||`HTTP ${resp.status}`);

    // Persist Admin secret & updated display label in current Admin session
    ADMIN_SECRET_B64=adminSecB64;
    USER_ROLE="admin";
    USER_UID="admin_1";
    try{
     sessionStorage.setItem(AK,adminSecB64);
     sessionStorage.setItem(RK,"admin");
     sessionStorage.setItem(LK,admLabel);
     sessionStorage.setItem("pragathi-login-user",admUser);
     sessionStorage.setItem(UIDK,"admin_1");
    }catch{}

    $("#admPassInp").value="";$("#admPass2Inp").value="";
    authSaveSt.style.color="#15803d";
    authSaveSt.textContent=`✅ Saved Live (${j.updatedAt})! Your Admin login & ${teacherSpecs.length} Teacher login(s) are active immediately — old password is now disabled.`;
    await loadAuthConfig();
   }catch(err){
    authSaveSt.style.color="#dc2626";
    authSaveSt.textContent="❌ "+err.message;
   }finally{
    btn.disabled=false;btn.textContent="💾 Save Admin & Teacher Logins (Live Instantly)";
   }
  };

  // ---- Admin-ONLY Staff Management (Biometric ID Directory) Logic ----
  let STAFF_DIR=[];
  const normMob=v=>{let d=String(v||"").replace(/\D+/g,"");if(d.length===12&&d.startsWith("91"))d=d.slice(2);if(d.length===11&&d.startsWith("0"))d=d.slice(1);return d;};
  const renderStaffDir=()=>{
   const q=($("#staffDirSearch").value||"").trim().toLowerCase();
   $("#staffDirInfo").innerHTML=STAFF_DIR.length
    ? `✅ <b>${STAFF_DIR.length} staff member(s)</b> registered with Biometric ID (Mobile Number)`
    : "ℹ️ No staff added yet. Click ➕ Add Staff to enter Mobile Number (Biometric ID), Full Name & Designation.";
   const list=STAFF_DIR.map((st,idx)=>({st,idx})).filter(({st})=>{
    if(!q)return true;
    return `${st.biometricId||""} ${st.fullName||""} ${st.designation||""} ${st.staffType||""}`.toLowerCase().includes(q);
   });
   const tb=$("#staffDirTbody");
   if(!list.length){
    tb.innerHTML=`<tr><td colspan="6" class="c" style="padding:18px;color:var(--mut)">${STAFF_DIR.length?"No matching staff found.":"No staff registered yet. Click ➕ Add Staff above."}</td></tr>`;
    return;
   }
   tb.innerHTML=list.map(({st,idx},n)=>`<tr data-sti="${idx}">
    <td class="c"><b>${n+1}</b></td>
    <td><input data-sf="biometricId" type="tel" maxlength="10" value="${esc(st.biometricId||"")}" placeholder="10-digit mobile" style="width:140px;padding:5px 7px;border:1px solid #cbd5e1;border-radius:4px;font-weight:700;"></td>
    <td><input data-sf="fullName" type="text" value="${esc(st.fullName||"")}" placeholder="Full Name" style="width:100%;min-width:170px;padding:5px 7px;border:1px solid #cbd5e1;border-radius:4px;font-weight:700;"></td>
    <td><input data-sf="designation" type="text" list="desigSuggestions" value="${esc(st.designation||"")}" placeholder="e.g. Lecturer in Biology" style="width:100%;min-width:165px;padding:5px 7px;border:1px solid #cbd5e1;border-radius:4px;"></td>
    <td>
     <select data-sf="staffType" style="width:100%;padding:5px 6px;border:1px solid #cbd5e1;border-radius:4px;font-weight:700;">
      <option value="Full-Time" ${(st.staffType||"Full-Time")!=="Part-Time"?"selected":""}>Full-Time</option>
      <option value="Part-Time" ${st.staffType==="Part-Time"?"selected":""}>Part-Time</option>
     </select>
    </td>
    <td class="c"><button type="button" class="btn b4 sm" data-stdel="${idx}" style="color:#b91c1c;margin:0">🗑️</button></td>
   </tr>`).join("");
  };

  const loadStaffDir=async()=>{
   $("#staffDirInfo").textContent="⏳ Loading staff directory…";
   try{
    const r=await fetch(`${ATTENDANCE_API_URL}?action=getStaff&_t=${Date.now()}`,{cache:"no-store"});
    const d=await r.json();
    if(d&&d.status==="ok"&&Array.isArray(d.staff)){
     STAFF_DIR=d.staff;
     $("#staffDirStatus").textContent="";
    }else{
     $("#staffDirStatus").style.color="#b45309";
     $("#staffDirStatus").textContent="⚠️ Deploy the updated Attendance backend (v2) to enable Staff Management sync.";
    }
   }catch(e){
    $("#staffDirStatus").style.color="#dc2626";
    $("#staffDirStatus").textContent="⚠️ Unable to reach attendance server.";
   }
   renderStaffDir();
  };

  const saveStaffDir=async()=>{
   const btn=$("#staffDirSaveBtn"), st=$("#staffDirStatus");
   const cleaned=[];
   const seen=new Set();
   for(let i=0;i<STAFF_DIR.length;i++){
    const row=STAFF_DIR[i];
    const bid=normMob(row.biometricId);
    const fn=String(row.fullName||"").trim();
    const dg=String(row.designation||"").trim();
    const tp=row.staffType==="Part-Time"?"Part-Time":"Full-Time";
    if(!bid&&!fn)continue;
    if(bid.length<10){st.style.color="#dc2626";st.textContent=`⚠️ Row ${i+1} (${fn||"Unnamed"}): Enter a valid 10-digit Mobile Number (Biometric ID).`;return;}
    if(!fn){st.style.color="#dc2626";st.textContent=`⚠️ Row ${i+1} (${bid}): Enter Full Name.`;return;}
    if(seen.has(bid)){st.style.color="#dc2626";st.textContent=`⚠️ Duplicate Mobile Number (Biometric ID): ${bid}.`;return;}
    seen.add(bid);
    cleaned.push({biometricId:bid,fullName:fn,designation:dg,staffType:tp,active:true});
   }
   btn.disabled=true;btn.textContent="⏳ Saving…";st.style.color="#1d4ed8";st.textContent="Saving staff directory…";
   try{
    const resp=await fetch(ATTENDANCE_API_URL,{
     method:"POST",
     headers:{"Content-Type":"text/plain;charset=utf-8"},
     body:JSON.stringify({action:"saveAllStaff",staff:cleaned})
    });
    const j=await resp.json();
    if(!resp.ok||j.status!=="ok")throw new Error((j&&j.message)||"Save failed");
    STAFF_DIR=cleaned;
    st.style.color="#15803d";
    st.textContent=`✅ Saved ${j.count} staff member(s) — active immediately for App & Attendance Dashboard!`;
    renderStaffDir();
   }catch(err){
    st.style.color="#dc2626";
    st.textContent="❌ "+err.message;
   }finally{
    btn.disabled=false;btn.textContent="💾 Save Staff Directory";
   }
  };

  $("#staffDirSearch").oninput=renderStaffDir;
  $("#staffDirReloadBtn").onclick=loadStaffDir;
  $("#staffDirSaveBtn").onclick=saveStaffDir;
  $("#staffDirAddBtn").onclick=()=>{
   STAFF_DIR.unshift({biometricId:"",fullName:"",designation:"",staffType:"Full-Time"});
   $("#staffDirStatus").style.color="#b45309";
   $("#staffDirStatus").textContent="✏️ Enter 10-digit Mobile (Biometric ID), Full Name & Designation, then click Save Staff Directory.";
   renderStaffDir();
  };
  $("#staffDirTbody").oninput=e=>{
   const inp=e.target.closest("[data-sf]");if(!inp)return;
   const tr=inp.closest("tr[data-sti]");if(!tr)return;
   STAFF_DIR[+tr.dataset.sti][inp.dataset.sf]=inp.value;
   $("#staffDirStatus").style.color="#b45309";
   $("#staffDirStatus").textContent="⚠️ Unsaved staff changes — click 💾 Save Staff Directory.";
  };
  $("#staffDirTbody").onchange=e=>{
   const sel=e.target.closest("select[data-sf]");if(!sel)return;
   const tr=sel.closest("tr[data-sti]");if(!tr)return;
   STAFF_DIR[+tr.dataset.sti][sel.dataset.sf]=sel.value;
   $("#staffDirStatus").style.color="#b45309";
   $("#staffDirStatus").textContent="⚠️ Unsaved staff changes — click 💾 Save Staff Directory.";
  };
  $("#staffDirTbody").onclick=e=>{
   const b=e.target.closest("button[data-stdel]");if(!b)return;
   const idx=+b.dataset.stdel;
   if(!confirm(`Remove ${STAFF_DIR[idx]?.fullName||STAFF_DIR[idx]?.biometricId||"this staff member"}?`))return;
   STAFF_DIR.splice(idx,1);
   $("#staffDirStatus").style.color="#b45309";
   $("#staffDirStatus").textContent="⚠️ Removed locally — click 💾 Save Staff Directory to update.";
   renderStaffDir();
  };
  loadStaffDir();

  // ---- Admin-ONLY Campus GPS & Geofence Control Logic ----
  const updateMapLink=()=>{
   const lat=$("#campusLatInp").value.trim(), lng=$("#campusLngInp").value.trim();
   if(lat&&lng)$("#campusGpsMapLink").href=`https://maps.google.com/?q=${encodeURIComponent(lat+","+lng)}`;
  };
  const loadCampusGps=async()=>{
   $("#campusGpsInfo").textContent="⏳ Loading saved Campus GPS configuration…";
   try{
    const r=await fetch(`${ATTENDANCE_API_URL}?action=getConfig&_t=${Date.now()}`,{cache:"no-store"});
    const d=await r.json();
    if(d&&d.status==="ok"&&d.campusConfig){
     const c=d.campusConfig;
     $("#campusLatInp").value=c.lat!=null?Number(c.lat).toFixed(6):"";
     $("#campusLngInp").value=c.lng!=null?Number(c.lng).toFixed(6):"";
     $("#campusRadInp").value=c.radiusMeters||120;
     updateMapLink();
     $("#campusGpsInfo").innerHTML=c.configured
      ? `✅ <b>Campus GPS Locked:</b> ${Number(c.lat).toFixed(6)}, ${Number(c.lng).toFixed(6)} · Radius: <b>${c.radiusMeters||120} m</b>${c.updatedAt?" · Updated: "+esc(c.updatedAt):""}`
      : "⚠️ Campus GPS not saved yet. Stand on campus and click 📡 Use My Current GPS (or paste coordinates) and Save.";
    }else{
     $("#campusGpsInfo").textContent="⚠️ Deploy Attendance backend v3 to activate Admin Campus GPS sync.";
    }
   }catch(e){
    $("#campusGpsInfo").textContent="⚠️ Unable to load Campus GPS settings.";
   }
  };

  $("#campusLatInp").oninput=updateMapLink;
  $("#campusLngInp").oninput=updateMapLink;
  $("#campusQuickPaste").oninput=e=>{
   const m=String(e.target.value||"").match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
   if(m){
    $("#campusLatInp").value=Number(m[1]).toFixed(6);
    $("#campusLngInp").value=Number(m[2]).toFixed(6);
    updateMapLink();
    $("#campusGpsStatus").style.color="#1d4ed8";
    $("#campusGpsStatus").textContent="📍 Coordinates parsed — verify on map and click 💾 Save Campus Geofence.";
   }
  };

  $("#campusGpsCaptureBtn").onclick=()=>{
   const st=$("#campusGpsStatus");
   if(!navigator.geolocation){
    st.style.color="#dc2626";st.textContent="❌ Browser does not support GPS. Paste coordinates from Google Maps instead.";
    return;
   }
   st.style.color="#1d4ed8";st.textContent="📡 Capturing high-accuracy GPS location…";
   navigator.geolocation.getCurrentPosition(
    pos=>{
     $("#campusLatInp").value=pos.coords.latitude.toFixed(6);
     $("#campusLngInp").value=pos.coords.longitude.toFixed(6);
     updateMapLink();
     st.style.color="#15803d";
     st.textContent=`✅ Captured GPS (±${Math.round(pos.coords.accuracy)} m accuracy). Click 💾 Save Campus Geofence to lock it for all staff.`;
    },
    err=>{
     st.style.color="#dc2626";
     st.textContent="❌ Could not get GPS ("+err.message+"). Allow Location permission or paste coordinates from Google Maps.";
    },
    {enableHighAccuracy:true,timeout:15000,maximumAge:0}
   );
  };

  $("#campusGpsSaveBtn").onclick=async()=>{
   const btn=$("#campusGpsSaveBtn"), st=$("#campusGpsStatus");
   const lat=parseFloat($("#campusLatInp").value.trim());
   const lng=parseFloat($("#campusLngInp").value.trim());
   const rad=parseInt($("#campusRadInp").value.trim(),10)||120;
   if(isNaN(lat)||isNaN(lng)||lat<-90||lat>90||lng<-180||lng>180){
    st.style.color="#dc2626";st.textContent="⚠️ Enter valid Campus Latitude and Longitude.";
    return;
   }
   btn.disabled=true;btn.textContent="⏳ Saving…";st.style.color="#1d4ed8";st.textContent="Saving Campus Geofence…";
   try{
    const resp=await fetch(ATTENDANCE_API_URL,{
     method:"POST",
     headers:{"Content-Type":"text/plain;charset=utf-8"},
     body:JSON.stringify({action:"saveConfig",lat,lng,radiusMeters:rad})
    });
    const j=await resp.json();
    if(!resp.ok||j.status!=="ok")throw new Error((j&&j.message)||"Save failed");
    const c=j.campusConfig;
    $("#campusGpsInfo").innerHTML=`✅ <b>Campus GPS Locked:</b> ${Number(c.lat).toFixed(6)}, ${Number(c.lng).toFixed(6)} · Radius: <b>${c.radiusMeters} m</b> · Updated: ${esc(c.updatedAt||"")}`;
    st.style.color="#15803d";
    st.textContent="✅ Campus Geofence saved! All installed Attendance Apps will lock to this campus location automatically.";
   }catch(err){
    st.style.color="#dc2626";st.textContent="❌ "+err.message;
   }finally{
    btn.disabled=false;btn.textContent="💾 Save Campus Geofence";
   }
  };
  loadCampusGps();


 }

 await loadFromDrive();
}

restore().then(ok=>ok?start():gate());
