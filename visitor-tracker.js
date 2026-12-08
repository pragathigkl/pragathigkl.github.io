/* Pragathi P.U. College (KY0434) — Page-Wise & Date-Wise Visitor Tracker */
(function(){
  if (window.__PRAGATHI_VISITOR_TRACKED__) return;
  window.__PRAGATHI_VISITOR_TRACKED__ = true;

  // PASTE YOUR DEPLOYED Pragathi_Visitor_Analytics_AppsScript.gs WEB APP URL BELOW:
  const DEFAULT_VISITOR_API_URL = "https://script.google.com/macros/s/AKfycbwZS9L0qc-RDOuVxdMWJ0QL4nX2t8roUtoP2b7v-9xEPdcnxfhc6AG1U4AtYYT3z_bL/exec";
  const getApiUrl = () => {
    const fromCfg = (typeof C !== "undefined" && C.visitorApi) ? String(C.visitorApi).trim() : "";
    const fromLs = (() => { try { return (localStorage.getItem("pragathi_visitor_api_url") || "").trim(); } catch { return ""; } })();
    return (DEFAULT_VISITOR_API_URL || fromCfg || fromLs || "").trim();
  };

  // Skip internal admin/staff tools so staff usage doesn't inflate student/parent visitor counts
  const rawPath = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const page = rawPath || "index.html";
  const ADMIN_PAGES = new Set([
    "college-login.html", "visitor-analytics.html", "online-exam-admin.html",
    "offline-omr-exam.html", "script-evaluator.html", "pgtse-omr-reader.html",
    "staff-attendance.html", "question-selector.html"
  ]);
  if (ADMIN_PAGES.has(page)) return;

  const PAGE_LABELS = {
    "index.html": "Home Page",
    "results.html": "Exam Results Menu",
    "weekly-test-result.html": "Weekly Test Result Portal",
    "script-result.html": "Evaluated Answer Scripts",
    "online-exam.html": "Online Exam Portal",
    "notifications.html": "Notifications & Circulars",
    "pgtse-2027.html": "PGTSE-2027 Application",
    "pgtse-result.html": "PGTSE-2027 Result",
    "study-material.html": "Study Material"
  };

  function getVisitorId() {
    const K = "pragathi_vid_v1";
    try {
      let id = localStorage.getItem(K);
      if (!id) {
        id = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
        localStorage.setItem(K, id);
      }
      return id;
    } catch {
      return "v" + Math.random().toString(36).slice(2, 10);
    }
  }

  function isMobileDevice() {
    return /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent || "") || window.innerWidth <= 768;
  }

  const apiUrl = getApiUrl();
  if (!apiUrl || !apiUrl.startsWith("https://script.google.com/")) return;

  // Prevent accidental double-count on rapid refresh of same page within 30 seconds
  const dedupKey = "pragathi_hit_" + page;
  let shouldSendHit = true;
  try {
    const lastTs = Number(sessionStorage.getItem(dedupKey) || 0);
    if (Date.now() - lastTs < 30000) shouldSendHit = false;
    else sessionStorage.setItem(dedupKey, String(Date.now()));
  } catch {}

  const payload = {
    action: "hit",
    page: page,
    label: PAGE_LABELS[page] || (document.title ? document.title.split("·")[0].split("|")[0].trim() : page),
    vid: getVisitorId(),
    dev: isMobileDevice() ? "mobile" : "desktop",
    ref: document.referrer ? document.referrer.replace(/^https?:\/\//, "").slice(0, 100) : "direct"
  };

  if (shouldSendHit) {
    try {
      const body = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        navigator.sendBeacon(apiUrl, new Blob([body], { type: "text/plain;charset=utf-8" }));
      } else {
        fetch(apiUrl, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain;charset=utf-8" }, body }).catch(() => {});
      }
    } catch {}
  }

  // Optional: populate subtle footer visitor counter badge if element exists
  function fillFooterBadge() {
    const el = document.getElementById("footerVisitorBadge");
    if (!el) return;
    fetch(`${apiUrl}?action=stats&summaryOnly=1&_t=${Date.now()}`)
      .then(r => r.json())
      .then(d => {
        if (d && d.status === "success" && d.summary) {
          const s = d.summary;
          el.innerHTML = `👁️ Today's Visitors: <b>${Number(s.todayUnique || 0).toLocaleString()}</b> &nbsp;|&nbsp; Total Visitors: <b>${Number(s.totalUnique || 0).toLocaleString()}</b> (${Number(s.totalViews || 0).toLocaleString()} views)`;
          el.style.display = "inline-block";
        }
      })
      .catch(() => {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fillFooterBadge);
  else fillFooterBadge();
})();
