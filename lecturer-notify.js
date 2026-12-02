/**
 * ============================================================================
 * PRAGATHI P.U. COLLEGE, GURUMATKAL (KY0434)
 * LECTURER MOBILE APP NOTIFICATION MODULE (lecturer-notify.js)
 * ============================================================================
 * Add ONE line before </body> in question-selector.html:
 *   <script src="lecturer-notify.js"></script>
 *
 * Features:
 *  1. Adds a prominent "🔔 Notify Lecturers" button + Notification Composer Modal
 *     so the Exam Coordinator can send instant alerts to All Lecturers or a
 *     specific subject (Physics / Chemistry / Mathematics / Biology).
 *  2. Auto-polls Google Drive every 25 seconds for lecturers using the installed
 *     Android Mobile App — triggering BOTH:
 *       - Native Android status-bar notification (window.AndroidNotifier.showNotification)
 *       - Prominent in-app popup alert with Acknowledge button & read tracking!
 * ============================================================================
 */
(() => {
  const NOTIF_API = "https://script.google.com/macros/s/AKfycbwKcUZlSB6Dry2twvmPiT2gXS7dOcd0J3AoqNxU3arFuYECnQEdHj_OMyDQE5ZXXLscYw/exec";
  const SEEN_KEY  = "pragathi_seen_lecturer_notifs_v2";
  const ROLE_KEY  = "pragathi_lecturer_subject_pref";

  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const getSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch { return []; } };
  const markSeen = id => {
    const s = new Set(getSeen());
    s.add(id);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-120)));
  };

  async function sendLecturerAlert({ title, message, targetSubject = "ALL", testName = "", dueDate = "", sender = "Exam Coordinator" }) {
    const r = await fetch(NOTIF_API, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "sendLecturerNotification", title, message, targetSubject, testName, dueDate, sender })
    });
    return await r.json();
  }

  async function fetchLecturerAlerts(subject = "ALL") {
    const r = await fetch(`${NOTIF_API}?action=getLecturerNotifications&subject=${encodeURIComponent(subject)}&_t=${Date.now()}`);
    const d = await r.json();
    return (d && d.status === "success" && Array.isArray(d.notifications)) ? d.notifications : [];
  }

  function triggerDeviceNotification(title, body) {
    // 1. Installed Android App Native Notification Bridge
    try {
      if (window.AndroidNotifier && typeof window.AndroidNotifier.showNotification === "function") {
        window.AndroidNotifier.showNotification(title, body);
        return;
      }
      if (window.Android && typeof window.Android.showNotification === "function") {
        window.Android.showNotification(title, body);
        return;
      }
    } catch (e) {}
    // 2. Browser / PWA Web Notification fallback
    try {
      if ("Notification" in window) {
        if (Notification.permission === "granted") {
          new Notification(title, { body, icon: "favicon.png" });
        } else if (Notification.permission !== "denied") {
          Notification.requestPermission().then(p => { if (p === "granted") new Notification(title, { body, icon: "favicon.png" }); });
        }
      }
    } catch (e) {}
    // 3. Gentle vibration on mobile devices
    try { if (navigator.vibrate) navigator.vibrate([180, 90, 180]); } catch (e) {}
  }

  function showInAppAlertBanner(n, lecturerName) {
    if (document.getElementById("pNotifBanner_" + n.id)) return;
    const bar = document.createElement("div");
    bar.id = "pNotifBanner_" + n.id;
    bar.style.cssText = "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:99999;max-width:540px;width:92%;background:linear-gradient(135deg,#0b2a5b,#153d7a);color:#fff;border:2.5px solid #f2b705;border-radius:14px;padding:15px 18px;box-shadow:0 16px 40px rgba(0,0,0,.42);font-family:Lato,Segoe UI,Arial,sans-serif;";
    bar.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:5px;">
        <span style="font-size:11px;color:#fde047;font-weight:900;letter-spacing:.7px;text-transform:uppercase;">🔔 ${esc(n.targetSubject || "ALL")} LECTURERS · ${esc(n.sentAt || "")}</span>
        <button type="button" data-close style="background:rgba(255,255,255,.15);color:#fff;border:none;border-radius:6px;padding:2px 8px;font-weight:800;cursor:pointer;">✕</button>
      </div>
      <div style="font-size:16px;font-weight:900;margin-bottom:4px;">${esc(n.title)}</div>
      ${n.testName ? `<div style="font-size:12.5px;color:#93c5fd;font-weight:700;margin-bottom:4px;">📝 Exam: ${esc(n.testName)}${n.dueDate ? " · Deadline: " + esc(n.dueDate) : ""}</div>` : ""}
      <div style="font-size:13.5px;line-height:1.5;color:#f1f5f9;">${esc(n.message)}</div>
      <div style="margin-top:11px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <span style="font-size:11.5px;color:#cbd5e1;">From: ${esc(n.sender || "Exam Coordinator")}</span>
        <button type="button" data-ack style="background:#16a34a;color:#fff;border:none;border-radius:8px;padding:7px 14px;font-weight:800;font-size:12.5px;cursor:pointer;">✅ Acknowledge</button>
      </div>
    `;
    bar.querySelector("[data-close]").onclick = () => bar.remove();
    bar.querySelector("[data-ack]").onclick = () => {
      fetch(NOTIF_API, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "ackLecturerNotification", id: n.id, lecturer: lecturerName || localStorage.getItem("pragathi_lecturer_name") || "Lecturer" })
      }).catch(() => {});
      bar.remove();
    };
    document.body.appendChild(bar);
  }

  async function pollLecturerAlerts(subject = "ALL", lecturerName = "") {
    try {
      const list = await fetchLecturerAlerts(subject);
      const seen = new Set(getSeen());
      const fresh = list.filter(n => !seen.has(n.id));
      fresh.slice(0, 3).forEach(n => {
        markSeen(n.id);
        const body = `${n.testName ? "[" + n.testName + "] " : ""}${n.message}${n.dueDate ? " (Due: " + n.dueDate + ")" : ""}`;
        triggerDeviceNotification(n.title || "Pragathi Question Alert", body);
        showInAppAlertBanner(n, lecturerName);
      });
    } catch (e) {}
  }

  /* =========================================================================
     COMPOSER & HISTORY MODAL (Auto-injected for Exam Coordinator / Question Selector)
     ========================================================================= */
  function openNotifyModal(prefill = {}) {
    let modal = document.getElementById("pragathiLecturerNotifModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "pragathiLecturerNotifModal";
      modal.style.cssText = "position:fixed;inset:0;z-index:99998;background:rgba(15,23,42,.78);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;font-family:Lato,Segoe UI,Arial,sans-serif;";
      modal.innerHTML = `
        <div style="background:#fff;width:100%;max-width:760px;max-height:92vh;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.45);">
          <div style="background:linear-gradient(135deg,#0b2a5b,#153d7a);color:#fff;padding:14px 18px;border-bottom:3px solid #f2b705;display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:15.5px;font-weight:900;">🔔 Send Notification to Lecturers (Mobile App)</div>
              <div style="font-size:11.5px;color:#fde047;">Delivers instant push/in-app alert to lecturers who installed the Pragathi Mobile App</div>
            </div>
            <button type="button" id="plnCloseBtn" style="background:#dc2626;color:#fff;border:none;border-radius:7px;padding:6px 12px;font-weight:800;cursor:pointer;">✕ Close</button>
          </div>
          <div style="padding:16px 18px;overflow-y:auto;flex:1;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
              <span style="font-size:11.5px;font-weight:800;color:#475569;align-self:center;">Quick Templates:</span>
              <button type="button" data-tpl="neet" style="padding:5px 10px;border-radius:16px;border:1px solid #cbd5e1;background:#eff6ff;color:#1e3a8a;font-weight:700;font-size:12px;cursor:pointer;">🧬 NEET Question Selection</button>
              <button type="button" data-tpl="kcet" style="padding:5px 10px;border-radius:16px;border:1px solid #cbd5e1;background:#f0fdf4;color:#166534;font-weight:700;font-size:12px;cursor:pointer;">📘 KCET Question Selection</button>
              <button type="button" data-tpl="urgent" style="padding:5px 10px;border-radius:16px;border:1px solid #fecaca;background:#fef2f2;color:#991b1b;font-weight:700;font-size:12px;cursor:pointer;">⏰ Urgent Submission Reminder</button>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:10px;">
              <div>
                <label style="display:block;font-size:11px;font-weight:800;color:#0b2a5b;text-transform:uppercase;margin-bottom:4px;">Target Lecturers *</label>
                <select id="plnSubject" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:700;font-size:13px;">
                  <option value="ALL">All Subject Lecturers</option>
                  <option value="PHYSICS">Physics Lecturers</option>
                  <option value="CHEMISTRY">Chemistry Lecturers</option>
                  <option value="MATHEMATICS">Mathematics Lecturers</option>
                  <option value="BIOLOGY">Biology (Botany / Zoology)</option>
                </select>
              </div>
              <div>
                <label style="display:block;font-size:11px;font-weight:800;color:#0b2a5b;text-transform:uppercase;margin-bottom:4px;">Exam / Test Name</label>
                <input id="plnTestName" type="text" placeholder="e.g. WEEKLY TEST - 23" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:600;font-size:13px;">
              </div>
              <div>
                <label style="display:block;font-size:11px;font-weight:800;color:#0b2a5b;text-transform:uppercase;margin-bottom:4px;">Submission Deadline</label>
                <input id="plnDue" type="text" placeholder="e.g. Today 5:00 PM" style="width:100%;padding:8px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:600;font-size:13px;">
              </div>
            </div>
            <div style="margin-bottom:10px;">
              <label style="display:block;font-size:11px;font-weight:800;color:#0b2a5b;text-transform:uppercase;margin-bottom:4px;">Notification Title *</label>
              <input id="plnTitle" type="text" value="Question Paper Selection Required" style="width:100%;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:700;font-size:13.5px;">
            </div>
            <div style="margin-bottom:10px;">
              <label style="display:block;font-size:11px;font-weight:800;color:#0b2a5b;text-transform:uppercase;margin-bottom:4px;">Message to Lecturers *</label>
              <textarea id="plnMsg" rows="3" placeholder="Dear Lecturers, please select and submit your questions in Question Selector app…" style="width:100%;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:600;font-size:13.5px;"></textarea>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
              <span id="plnStatus" style="font-size:13px;font-weight:700;"></span>
              <button type="button" id="plnSendBtn" style="background:#0e9f48;color:#fff;border:none;border-radius:9px;padding:10px 20px;font-weight:800;font-size:14px;cursor:pointer;">🚀 Send Notification Now</button>
            </div>
            <div style="border-top:1.5px solid #e2e8f0;padding-top:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <b style="font-size:12.5px;color:#0b2a5b;text-transform:uppercase;">📜 Recent Sent Notifications &amp; Lecturer Acknowledgements</b>
                <button type="button" id="plnRefreshHist" style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;padding:4px 10px;font-size:11.5px;font-weight:700;cursor:pointer;">🔄 Refresh</button>
              </div>
              <div id="plnHistBox" style="max-height:200px;overflow-y:auto;font-size:12.5px;">Loading…</div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      modal.querySelector("#plnCloseBtn").onclick = () => modal.style.display = "none";
      modal.querySelectorAll("button[data-tpl]").forEach(b => {
        b.onclick = () => {
          const t = b.dataset.tpl;
          if (t === "neet") {
            modal.querySelector("#plnTitle").value = "NEET Weekly Test — Select 45 Questions";
            modal.querySelector("#plnMsg").value = "Dear Lecturers, please select 45 NCERT-aligned NEET questions for your subject in the Question Paper Selector app before the deadline.";
          } else if (t === "kcet") {
            modal.querySelector("#plnTitle").value = "KCET Weekly Test — Select 25 Questions";
            modal.querySelector("#plnMsg").value = "Dear Lecturers, please select 25 KCET questions for your subject in the Question Paper Selector app and confirm submission.";
          } else {
            modal.querySelector("#plnTitle").value = "⏰ Urgent: Question Paper Submission Pending";
            modal.querySelector("#plnMsg").value = "Reminder: Please finalize and submit your weekly test questions immediately so the exam paper can be compiled.";
          }
        };
      });

      const loadHist = async () => {
        const hb = modal.querySelector("#plnHistBox");
        hb.innerHTML = "<span style='color:#64748b'>Loading recent notifications…</span>";
        try {
          const list = await fetchLecturerAlerts("ALL");
          if (!list.length) { hb.innerHTML = "<span style='color:#64748b'>No notifications sent yet.</span>"; return; }
          hb.innerHTML = list.slice(0, 12).map(n => `
            <div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin-bottom:6px;background:#f8fafc;">
              <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;color:#475569;font-weight:700;">
                <span>🎯 ${esc(n.targetSubject)} ${n.testName ? "· " + esc(n.testName) : ""}</span>
                <span>${esc(n.sentAt)}</span>
              </div>
              <div style="font-weight:800;color:#0f172a;margin:2px 0;">${esc(n.title)}</div>
              <div style="color:#334155;">${esc(n.message)}</div>
              <div style="font-size:11px;color:#15803d;font-weight:700;margin-top:4px;">✅ Acknowledged: ${Array.isArray(n.ackedBy) && n.ackedBy.length ? esc(n.ackedBy.join(", ")) : "0 lecturers yet"}</div>
            </div>
          `).join("");
        } catch (e) { hb.innerHTML = "<span style='color:#dc2626'>Could not load history.</span>"; }
      };

      modal.querySelector("#plnRefreshHist").onclick = loadHist;
      modal.querySelector("#plnSendBtn").onclick = async () => {
        const btn = modal.querySelector("#plnSendBtn");
        const st = modal.querySelector("#plnStatus");
        const title = modal.querySelector("#plnTitle").value.trim();
        const message = modal.querySelector("#plnMsg").value.trim();
        const targetSubject = modal.querySelector("#plnSubject").value;
        const testName = modal.querySelector("#plnTestName").value.trim();
        const dueDate = modal.querySelector("#plnDue").value.trim();
        if (!title || !message) { st.style.color = "#dc2626"; st.textContent = "⚠️ Enter both Title and Message."; return; }
        btn.disabled = true; btn.textContent = "⏳ Sending…";
        st.style.color = "#1d4ed8"; st.textContent = "Sending alert to lecturers' app…";
        try {
          const res = await sendLecturerAlert({ title, message, targetSubject, testName, dueDate });
          if (res && res.status === "success") {
            if (res.notification && res.notification.id) markSeen(res.notification.id);
            st.style.color = "#15803d"; st.textContent = `✅ Notification sent to ${targetSubject} lecturers!`;
            loadHist();
          } else throw new Error((res && res.message) || "Send failed");
        } catch (err) {
          st.style.color = "#dc2626"; st.textContent = "❌ " + err.message;
        } finally {
          btn.disabled = false; btn.textContent = "🚀 Send Notification Now";
        }
      };
      modal._loadHist = loadHist;
    }

    if (prefill.testName) modal.querySelector("#plnTestName").value = prefill.testName;
    if (prefill.subject) modal.querySelector("#plnSubject").value = prefill.subject;
    modal.style.display = "flex";
    if (modal._loadHist) modal._loadHist();
  }

  // Auto-inject a clean floating "🔔 Notify Lecturers" button on question-selector.html
  // AND start automatic 25-second alert polling for lecturers using the mobile app!
  function autoInitOnQuestionSelector() {
    const isQSel = /question-selector/i.test(location.pathname || "") || document.title.toLowerCase().includes("question");
    if (isQSel && !document.getElementById("pragathiNotifyFab")) {
      const fab = document.createElement("button");
      fab.id = "pragathiNotifyFab";
      fab.type = "button";
      fab.textContent = "🔔 Notify Lecturers";
      fab.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:99990;background:linear-gradient(135deg,#8e1b2e,#b91c1c);color:#fff;border:2px solid #f2b705;border-radius:999px;padding:11px 18px;font:800 13.5px Lato,Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.32);cursor:pointer;";
      fab.onclick = () => openNotifyModal();
      document.body.appendChild(fab);
    }

    // Start polling automatically for lecturer app alerts every 25 seconds
    const subjPref = localStorage.getItem(ROLE_KEY) || "ALL";
    setTimeout(() => pollLecturerAlerts(subjPref), 2500);
    setInterval(() => pollLecturerAlerts(localStorage.getItem(ROLE_KEY) || "ALL"), 25000);
  }

  window.PragathiNotify = { sendLecturerAlert, fetchLecturerAlerts, pollLecturerAlerts, openNotifyModal };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoInitOnQuestionSelector);
  else autoInitOnQuestionSelector();
})();
