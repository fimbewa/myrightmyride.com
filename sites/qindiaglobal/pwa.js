// Qindiaglobal web app: installs the website as an app on phones and computers (free, no app store needed).
// - registers the service worker (/sw.js) so the app opens fast and shows a friendly page when offline
// - any element with data-pwa-install becomes an "Install app" button (hidden where installing is not possible)
// - on the home page a small banner offers the install once (closing it hides it for 30 days)
// - iPhone/iPad Safari has no install button, so the button shows the Share → Add to Home Screen steps
(function () {
  const ua = navigator.userAgent || "";
  const inAndroidApp = /QindiaglobalApp\//.test(ua) || /; wv\)/.test(ua);
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const iosSafari = isIOS && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  const installed = () => matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: minimal-ui)").matches || navigator.standalone === true;

  if ("serviceWorker" in navigator && window.isSecureContext) {
    addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }

  const T = {
    en: { install: "Install app", installed: "App installed ✓", banner: "Install the free Qindiaglobal app on this phone or computer.", later: "Not now",
      iosH: "Add Qindiaglobal to your iPhone", ios: ["Open qindiaglobal.com in <b>Safari</b>.", "Tap the <b>Share</b> button (square with an arrow ↑).", "Scroll down and tap <b>Add to Home Screen</b>.", "Tap <b>Add</b>. The Qindiaglobal icon appears on your home screen."],
      iosOther: "On iPhone, please open this page in Safari first.",
      otherH: "Install Qindiaglobal", other: ["Open your browser menu (⋮ or ⋯).", "Tap <b>Install app</b> or <b>Add to Home screen</b>.", "Tap <b>Install</b> / <b>Add</b>."], ok: "OK" },
    hi: { install: "ऐप इंस्टॉल करें", installed: "ऐप इंस्टॉल हो गया ✓", banner: "इस फ़ोन या कंप्यूटर पर मुफ़्त Qindiaglobal ऐप इंस्टॉल करें।", later: "अभी नहीं",
      iosH: "iPhone पर Qindiaglobal जोड़ें", ios: ["qindiaglobal.com को <b>Safari</b> में खोलें।", "<b>शेयर</b> बटन (तीर ↑ वाला चौकोर) दबाएँ।", "नीचे जाकर <b>Add to Home Screen</b> दबाएँ।", "<b>Add</b> दबाएँ। होम स्क्रीन पर Qindiaglobal का आइकन आ जाएगा।"],
      iosOther: "iPhone पर पहले यह पेज Safari में खोलें।",
      otherH: "Qindiaglobal इंस्टॉल करें", other: ["ब्राउज़र का मेनू (⋮ या ⋯) खोलें।", "<b>Install app</b> या <b>Add to Home screen</b> दबाएँ।", "<b>Install</b> / <b>Add</b> दबाएँ।"], ok: "ठीक है" },
    mr: { install: "ॲप इन्स्टॉल करा", installed: "ॲप इन्स्टॉल झाले ✓", banner: "या फोन किंवा संगणकावर मोफत Qindiaglobal ॲप इन्स्टॉल करा.", later: "आत्ता नाही",
      iosH: "iPhone वर Qindiaglobal जोडा", ios: ["qindiaglobal.com <b>Safari</b> मध्ये उघडा.", "<b>शेअर</b> बटण (बाण ↑ असलेला चौकोन) दाबा.", "खाली जाऊन <b>Add to Home Screen</b> दाबा.", "<b>Add</b> दाबा. होम स्क्रीनवर Qindiaglobal चा आयकॉन येईल."],
      iosOther: "iPhone वर आधी हे पान Safari मध्ये उघडा.",
      otherH: "Qindiaglobal इन्स्टॉल करा", other: ["ब्राउझरचा मेनू (⋮ किंवा ⋯) उघडा.", "<b>Install app</b> किंवा <b>Add to Home screen</b> दाबा.", "<b>Install</b> / <b>Add</b> दाबा."], ok: "ठीक आहे" },
  };
  const lang = () => { let l = null; try { l = new URLSearchParams(location.search).get("lang") || localStorage.getItem("qi_lang"); } catch {} return T[l] ? l : "en"; };
  const t = k => T[lang()][k];

  let deferred = null;
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; refresh(); maybeBanner(); });
  addEventListener("appinstalled", () => { deferred = null; hideBanner(); refresh(true); });

  const canOffer = () => !inAndroidApp && !installed() && (deferred || isIOS);

  function help(force) {
    const box = document.createElement("div");
    box.className = "pwa-dlg"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    const ios = isIOS;
    const steps = ios ? t("ios") : t("other");
    box.innerHTML = `<div class="pwa-card"><img src="/icons/icon-192.png" alt="" width="56" height="56"><h2>${ios ? t("iosH") : t("otherH")}</h2>` +
      (ios && !iosSafari ? `<p>${t("iosOther")}</p>` : "") +
      `<ol>${steps.map(s => `<li>${s}</li>`).join("")}</ol><button type="button" class="btn">${t("ok")}</button></div>`;
    const close = () => box.remove();
    box.addEventListener("click", e => { if (e.target === box || e.target.tagName === "BUTTON") close(); });
    addEventListener("keydown", function k(e) { if (e.key === "Escape") { close(); removeEventListener("keydown", k); } });
    document.body.appendChild(box); box.querySelector("button").focus();
  }
  async function install() {
    if (deferred) {
      const d = deferred; deferred = null;
      d.prompt();
      try { await d.userChoice; } catch {}
      hideBanner(); refresh();
    } else help();
  }

  function refresh(justInstalled) {
    document.querySelectorAll("[data-pwa-install]").forEach(el => {
      const show = canOffer() || (el.hasAttribute("data-pwa-always") && !inAndroidApp && !installed());
      if (!el.dataset.pwaReady) { el.dataset.pwaReady = "1"; el.addEventListener("click", e => { e.preventDefault(); install(); }); }
      if (justInstalled || (installed() && el.hasAttribute("data-pwa-always"))) {
        el.hidden = false; el.textContent = t("installed"); el.disabled = true; return;
      }
      el.hidden = !show;
      if (!el.hasAttribute("data-pwa-keep-text")) el.textContent = "⬇ " + t("install");
    });
    document.querySelectorAll("[data-pwa-only]").forEach(el => { el.hidden = !(canOffer() || el.hasAttribute("data-pwa-always")) || inAndroidApp; });
  }

  // Home-page banner, offered once; "Not now" hides it for 30 days.
  const BKEY = "qi_pwa_banner_off";
  function bannerOff() { try { return Date.now() - Number(localStorage.getItem(BKEY) || 0) < 30 * 864e5; } catch { return false; } }
  function hideBanner() { const b = document.getElementById("pwaBanner"); if (b) b.remove(); }
  function maybeBanner() {
    if (!document.body || !document.body.hasAttribute("data-pwa-banner") || document.getElementById("pwaBanner") || !canOffer() || bannerOff()) return;
    if (isIOS && !iosSafari) return;
    const b = document.createElement("div");
    b.id = "pwaBanner"; b.className = "pwa-banner"; b.setAttribute("role", "region"); b.setAttribute("aria-label", t("install"));
    b.innerHTML = `<img src="/icons/icon-192.png" alt="" width="40" height="40"><span>${t("banner")}</span><button type="button" class="btn">${t("install")}</button><button type="button" class="pwa-x" aria-label="${t("later")}">✕</button>`;
    b.querySelector(".btn").onclick = install;
    b.querySelector(".pwa-x").onclick = () => { try { localStorage.setItem(BKEY, String(Date.now())); } catch {} hideBanner(); };
    document.body.appendChild(b);
  }

  const css = document.createElement("style");
  css.textContent = `
.pwa-dlg{position:fixed;inset:0;z-index:9999;background:rgba(20,33,61,.55);display:flex;align-items:flex-end;justify-content:center;padding:16px}
@media(min-width:600px){.pwa-dlg{align-items:center}}
.pwa-card{background:#fff;color:#14213d;border-radius:18px;max-width:420px;width:100%;padding:20px 20px 18px;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.25)}
.pwa-card img{border-radius:14px}.pwa-card h2{font-size:20px;margin:10px 0 6px}
.pwa-card ol{text-align:start;margin:10px 0 16px;padding-inline-start:22px}.pwa-card li{margin:6px 0}
.pwa-banner{position:fixed;left:12px;right:12px;bottom:12px;z-index:9000;max-width:560px;margin:0 auto;display:flex;align-items:center;gap:10px;background:#1d3557;color:#fff;border-radius:16px;padding:10px 10px 10px 12px;box-shadow:0 8px 28px rgba(0,0,0,.25);font-size:14px;line-height:1.35}
.pwa-banner img{border-radius:10px;flex:none}.pwa-banner span{flex:1}
.pwa-banner .btn{padding:8px 14px;font-size:14px;flex:none}
.pwa-x{background:none;border:0;color:#fff;font-size:18px;cursor:pointer;padding:4px 6px;flex:none}
[data-pwa-install][disabled]{opacity:.75;cursor:default}`;
  document.head.appendChild(css);

  const start = () => { refresh(); if (isIOS) setTimeout(maybeBanner, 4000); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  // Language change on the page: re-label the buttons.
  document.addEventListener("change", e => { if (e.target && e.target.id === "lang") setTimeout(refresh, 0); });
  window.QI_PWA = { install, refresh };
})();
