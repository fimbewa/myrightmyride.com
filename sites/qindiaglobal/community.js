// Q India Community: the page at qindiaglobal.com/community. One page; the part after # picks the screen:
// #/ feed · #/new · #/p/<id> post · #/u/<username> profile · #/search · #/chats · #/chat/<username> · #/notifs · #/me · #/login · #/signup · #/recover
// #/watch · #/watch/popular · #/watch/subs · #/watch/u/<username> · #/watch/pg/<handle> · #/v/<id> (Watch) · #/pages · #/pages/new · #/pg/<handle> · #/pg/<handle>/edit (Pages) · #/share/<post id> · #/shorts · #/shorts/<id> · #/shorts/u/<username> · #/shorts/pg/<handle> · #/shorts/new · #/shorts/<id>/edit (Shorts; #/reels opens Shorts) · #/status/new · #/status/<username> (Status / Stories) · #/groups · #/g/new · #/g/<id> · #/g/<id>/info · #/join/<code> (group chats)
// #/events · #/events/going|mine|past · #/e/new · #/e/new/<page handle> · #/e/<id> · #/e/<id>/edit (Events) · #/market · #/market/mine · #/m/new · #/m/<id> · #/m/<id>/edit (Marketplace)
(function () {
  "use strict";
  const view = document.getElementById("view");
  let tok = ""; try { tok = localStorage.getItem("qi_s_token") || ""; } catch {}
  // Invited by a member: qindiaglobal.com/community?ref=<username>. Remembered until sign-up.
  try { const ref = new URLSearchParams(location.search).get("ref"); if (ref && /^[a-z0-9_.]{3,20}$/i.test(ref)) localStorage.setItem("qi_s_ref", ref.toLowerCase()); } catch {}
  const savedRef = () => { try { return localStorage.getItem("qi_s_ref") || ""; } catch { return ""; } };
  let me = null; // { username, name, avatar, ... } when logged in
  let timer = null; // the open chat checks for new messages every few seconds

  // The disclaimer in the visitor's language (the rest of the page is English for now).
  try { if (window.QI_apply && window.QI_pick) { QI_apply(QI_pick()); document.documentElement.lang = "en"; document.documentElement.dir = "ltr"; } } catch {}

  // ---------- small helpers ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) e[k] = v; else if (k === "cls") e.className = v; else if (k === "text") e.textContent = v; else e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
    return e;
  }
  const show = (...nodes) => { view.replaceChildren(...nodes.filter(n => n != null && n !== false && n !== "")); };
  async function api(path, opts = {}) {
    const headers = { ...(opts.raw ? { "content-type": "application/octet-stream" } : { "content-type": "application/json" }) };
    if (tok) headers.authorization = "Bearer " + tok;
    let res;
    try { res = await fetch(path, { method: opts.method || (opts.body !== undefined ? "POST" : "GET"), headers, body: opts.raw || (opts.body !== undefined ? JSON.stringify(opts.body) : undefined) }); }
    catch { throw new Error("No internet connection. Please try again."); }
    const d = await res.json().catch(() => ({}));
    if (res.status === 401 && tok && !opts.noLogout) { setToken(""); me = null; }
    if (res.status === 413) throw new Error("This photo is too big. Please choose a smaller one.");
    if (!res.ok) throw Object.assign(new Error(d.error === "human" ? "Please wait a moment and try again." : d.error || "Something went wrong. Please try again."), { status: res.status });
    return d;
  }
  function setToken(t) { tok = t; try { t ? localStorage.setItem("qi_s_token", t) : localStorage.removeItem("qi_s_token"); } catch {} }
  // A page asked for login first (for example a group invite link): go back there afterwards.
  const afterLogin = dflt => { let x = ""; try { x = sessionStorage.getItem("qi_after_login") || ""; sessionStorage.removeItem("qi_after_login"); } catch {} return x || dflt; };
  const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };
  function ago(ms) {
    const s = (Date.now() - ms) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min"; if (s < 86400) return Math.floor(s / 3600) + " h";
    if (s < 7 * 86400) return Math.floor(s / 86400) + " d";
    return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  const clock = ms => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const avatar = (u, cls = "") => u.avatar ? h("img", { cls: "av " + cls, src: u.avatar, alt: "" }) : h("span", { cls: "av " + cls, "aria-hidden": "true", text: [...(u.name || u.username || "?")][0] });
  // A person (#/u/<username>) or a Page (#/pg/<handle>).
  const whoLink = (u, sub) => h("a", { cls: "row who grow", href: (u.page ? "#/pg/" : "#/u/") + u.username }, avatar(u), h("span", { cls: "grow" }, h("b", { text: u.name }), h("small", { text: (u.page ? "Page · @" : "@") + u.username + (sub ? " · " + sub : "") })));
  // Text with clickable web links (the text itself is never treated as HTML).
  function richText(text) {
    const out = [], rx = /https?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g; let last = 0, m;
    while ((m = rx.exec(text))) { out.push(text.slice(last, m.index)); out.push(h("a", { href: m[0], target: "_blank", rel: "noopener nofollow ugc", text: m[0] })); last = m.index + m[0].length; }
    out.push(text.slice(last)); return out;
  }
  // YouTube links play right in the post (youtube-nocookie.com); every other link opens in a new tab. No file is kept on our server.
  const ytFrame = (id, cls = "pic yt") => h("div", { cls }, h("iframe", { src: "https://www.youtube-nocookie.com/embed/" + id, title: "YouTube video", loading: "lazy",
    allow: "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" }));
  // Facebook videos and lives play through Facebook's own player; the link below opens the Facebook app.
  const fbFrame = (url, cls = "pic yt") => h("div", { cls }, h("iframe", { src: "https://www.facebook.com/plugins/video.php?show_text=false&href=" + encodeURIComponent(url), title: "Facebook video", loading: "lazy",
    allow: "autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen", allowfullscreen: true }));
  // Instagram Reels play through Instagram's own player.
  const igFrame = (code, cls = "pic yt") => h("div", { cls: cls + " ig" }, h("iframe", { src: "https://www.instagram.com/reel/" + code + "/embed/", title: "Instagram video", loading: "lazy",
    allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true }));
  const playerOf = (v, cls) => v.yt ? ytFrame(v.yt, cls) : v.fb ? fbFrame(v.fb, cls) : v.ig ? igFrame(v.ig, cls) : null;
  const liveTag = v => v.live ? h("span", { cls: "livetag", text: "🔴 LIVE" }) : null;
  const ytThumb = id => "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
  const msgBox = () => h("p", { cls: "msg" });
  // ✨ Writing help (write-help.js): ideas, tidy-up, translate and hashtags. Free: on-device AI where the browser has it, simple helpers everywhere else.
  const writeHelp = (ta, kind, max) => { try { return window.QI_WRITE ? QI_WRITE.panel(ta, { kind, max }) : null; } catch { return null; } };
  const say = (box, text, ok) => { box.textContent = text; box.className = "msg " + (ok ? "ok" : "bad"); };
  function needLogin(why) {
    show(h("div", { cls: "card" }, h("h1", { text: "Join Q India Community" }), h("p", { text: why || "Please log in or create a free account to do this." }),
      h("p", {}, h("a", { cls: "btn", href: "#/signup" }, "Create free account"), " ", h("a", { cls: "sbtn", href: "#/login" }, "Log in"))));
  }
  function menu(btnHost, items) {
    const dots = h("button", { cls: "dots", type: "button", "aria-label": "More" }, "⋯");
    const wrap = h("span", { cls: "more" }, dots);
    dots.onclick = e => {
      e.stopPropagation();
      const open = wrap.querySelector(".more-menu"); if (open) { open.remove(); return; }
      const m = h("div", { cls: "more-menu" }, items.filter(Boolean).map(([label, fn]) => h("button", { type: "button", onclick: ev => { ev.stopPropagation(); m.remove(); fn(); } }, label)));
      wrap.append(m);
      setTimeout(() => document.addEventListener("click", () => m.remove(), { once: true }));
    };
    if (btnHost) btnHost.append(wrap);
    return wrap;
  }
  async function report(kind, id) {
    if (!me) return needLogin("Please log in to report.");
    const reason = prompt("Why are you reporting this? (for example: nudity, abuse, spam, fake)") ;
    if (reason === null) return;
    try { await api("/api/s/report", { body: { kind, id, reason } }); alertNote("Thank you. The site owner will check it."); } catch (e) { alertNote(e.message); }
  }
  function alertNote(text) { const n = h("div", { cls: "note", role: "status", text }); view.prepend(n); setTimeout(() => n.remove(), 5000); window.scrollTo(0, 0); }

  // ---------- photos: shrink on the phone before sending (saves data and server space; removes GPS details) ----------
  async function shrink(file, max) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("This file is not a photo the browser can open. Please choose a JPEG or PNG photo.")); i.src = url; });
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.82));
    } finally { URL.revokeObjectURL(url); }
  }
  async function uploadPhoto(file, max = 1600) {
    const blob = await shrink(file, max);
    if (!blob) throw new Error("Could not read the photo.");
    return (await api("/api/s/upload", { method: "POST", raw: blob })).id;
  }
  // The Community is text only for now (the server says so in /api/s/me): no photo, video or voice buttons.
  const mediaOn = () => !!(me && me.media);
  function photoPicker(onPick, label = "📷 Photo") {
    if (!mediaOn()) return null;
    const input = h("input", { type: "file", accept: "image/*", "aria-label": "Add a photo" });
    input.onchange = () => { if (input.files[0]) onPick(input.files[0]); input.value = ""; };
    return h("label", { cls: "sbtn filebtn", title: "Add a photo" }, label, input);
  }

  // ---------- only humans (same check as the pledge form) ----------
  const K256 = []; (() => { const f = x => (x - Math.floor(x)) * 2 ** 32 | 0; let n = 2, c = 0; while (c < 64) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) K256[c++] = f(Math.cbrt(n)); n++; } })();
  function sha256hex(str) {
    const bytes = [...str].map(ch => ch.charCodeAt(0) & 255), l = bytes.length;
    bytes.push(128); while (bytes.length % 64 !== 56) bytes.push(0);
    const bits = l * 8; for (let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bits >>> (i * 8)) & 255);
    let hh = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Array(64), r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < bytes.length; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = (bytes[o + 4 * i] << 24) | (bytes[o + 4 * i + 1] << 16) | (bytes[o + 4 * i + 2] << 8) | bytes[o + 4 * i + 3];
      for (let i = 16; i < 64; i++) { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
      let [a, b, c, d, e, f, g, k] = hh;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      hh = hh.map((x, i) => (x + [a, b, c, d, e, f, g, k][i]) | 0);
    }
    return hh.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }
  let ticket = null, ticketAt = 0;
  const newTicket = () => { ticketAt = Date.now(); ticket = api("/api/human").catch(() => null); };
  async function prove() {
    const tk = await ticket, wait = ticketAt + 3300 - Date.now(); newTicket();
    if (!tk) return {};
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    for (let n = 0; n < 5e6; n++) if (sha256hex(tk.token + ":" + n).startsWith(tk.work)) return { human: tk.token, n };
    return {};
  }

  // ---------- log in, sign up, forgotten password ----------
  function showRecovery(code, then) {
    show(h("div", { cls: "card" },
      h("h1", { text: "Save your recovery code" }),
      h("p", { text: "If you ever forget your password, this code lets you set a new one. Write it down or take a screenshot now. It is shown only once." }),
      h("p", { cls: "code", text: code }),
      h("p", {}, h("button", { cls: "btn", onclick: then }, "I have saved it"))));
  }
  // "Continue with Google / Facebook" buttons, shown only for the ones the owner switched on.
  let oauthOn = null;
  function socialButtons() {
    const box = h("div", { cls: "social" });
    (oauthOn || (oauthOn = api("/api/s/oauth").catch(() => ({})))).then(on => {
      const ref = savedRef(), q = ref ? "?ref=" + encodeURIComponent(ref) : "";
      const btns = [["google", "Continue with Google", "G"], ["facebook", "Continue with Facebook", "f"]].filter(([p]) => on[p])
        .map(([p, label, icon]) => h("a", { cls: "sbtn social-" + p, href: "/auth/" + p + "/start" + q }, h("b", { "aria-hidden": "true", text: icon }), label));
      if (btns.length) box.append(...btns, h("p", { cls: "or", text: "or with a username" }));
    });
    return box;
  }
  function oauthError(why) {
    const TXT = { cancel: "Sign-in was cancelled.", expired: "The sign-in took too long or was opened in another browser. Please try again.", failed: "Google or Facebook did not confirm the sign-in. Please try again, or use a username and password.",
      off: "This sign-in option is not switched on yet. Please use a username and password.", banned: "This account has been stopped by the site owner for breaking the rules.", busy: "Too many tries. Please wait a little." };
    loginPage(); alertNote(TXT[why] || TXT.failed);
  }
  async function oauthPage(code) {
    let d; try { d = await api("/api/s/oauth/claim", { body: { code }, noLogout: true }); } catch (e) { loginPage(); return alertNote(e.message); }
    if (d.need2fa) return twoStepPage(d, () => go(afterLogin("#/")));
    if (d.token) { setToken(d.token); await loadMe(); return go(afterLogin("#/")); }
    const m = msgBox();
    const f = h("form", { cls: "card" },
      h("h1", { text: "Almost done" }),
      h("p", { cls: "muted", text: "You signed in with " + d.pending.provider + ". Choose how your name and username appear on Q India Community." }),
      h("div", {}, h("label", { for: "on", text: "Your name" }), h("input", { id: "on", name: "name", maxlength: 50, value: d.pending.name, required: true })),
      h("div", {}, h("label", { for: "ou", text: "Username" }), h("input", { id: "ou", name: "username", maxlength: 20, value: d.pending.username, autocapitalize: "none", required: true }),
        h("small", { cls: "muted", text: "3 to 20 small English letters, numbers, _ or ." })),
      h("div", {}, h("label", { for: "oc", text: "City (optional)" }), h("input", { id: "oc", name: "city", maxlength: 60 })),
      h("label", { cls: "tick" }, h("input", { type: "checkbox", name: "agree", required: true }), h("span", {}, "I am 18 or older. I agree to the ", h("a", { href: "/legal/terms", target: "_blank" }, "Terms of Use"), " and ", h("a", { href: "/legal/community-guidelines", target: "_blank" }, "Community Guidelines"), ", and I consent to Qindiaglobal using my details as the ", h("a", { href: "/legal/privacy", target: "_blank" }, "Privacy Policy"), " explains.")),
      h("p", { cls: "muted", style: "font-size:13px;margin:0", text: "From " + d.pending.provider + " we receive only your name and an account number, nothing else. We never post on your " + d.pending.provider + "." }),
      h("button", { cls: "btn" }, "Join"), m);
    f.username.oninput = () => { f.username.value = f.username.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""); };
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Please wait…", true);
      try {
        const r = await api("/api/s/oauth/finish", { body: { code, name: f.name.value, username: f.username.value, city: f.city.value, agree: f.agree.checked, ref: savedRef() }, noLogout: true });
        try { localStorage.removeItem("qi_s_ref"); } catch {}
        setToken(r.token); await loadMe(); go("#/me/edit");
      } catch (err) { say(m, err.message); }
    };
    show(f);
  }
  // Two-step login: the password was right; now the 6-digit code from the authenticator app (or a backup code).
  function twoStepPage(d, then) {
    const m = msgBox();
    const f = h("form", { cls: "card" },
      h("h1", { text: "Two-step login" }),
      h("p", { cls: "muted", text: "Open your authenticator app (for example Google Authenticator) and type the 6 numbers shown for Qindiaglobal (@" + d.username + ")." }),
      h("input", { name: "code", placeholder: "6-digit code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 9, required: true }),
      h("button", { cls: "btn" }, "Log in"), m,
      h("p", { cls: "muted", text: "Phone lost or changed? Type one of your backup codes (like abcd-2345) instead. Lost those too? Write to the site owner using the form on the home page." }));
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Please wait…", true);
      try {
        const r = await api("/api/s/login/2fa", { body: { ticket: d.ticket, code: f.code.value }, noLogout: true });
        setToken(r.token); await loadMe();
        await then(r);
        if (r.usedBackup) alertNote("You used a backup code. " + r.backupsLeft + " left. You can make new ones in Settings.");
      } catch (err) { say(m, err.message); if (err.status === 410) setTimeout(() => go("#/login"), 1500); }
    };
    show(f); f.code.focus();
  }
  function showBackup(codes, then) {
    show(h("div", { cls: "card" },
      h("h1", { text: "Save your backup codes" }),
      h("p", { text: "If you lose your phone, each of these codes lets you log in once instead of the app code. Write them down or take a screenshot and keep it private. They are shown only once." }),
      h("p", { cls: "code", style: "font-size:17px;line-height:1.7", text: codes.join("   ") }),
      h("p", {}, h("button", { cls: "btn", onclick: then }, "I have saved them"))));
  }
  function loginPage() {
    const m = msgBox();
    const f = h("form", { cls: "card" },
      h("h1", { text: "Log in" }), socialButtons(),
      h("div", {}, h("label", { for: "lu", text: "Username or email" }), h("input", { id: "lu", name: "username", autocomplete: "username", autocapitalize: "none", required: true })),
      h("div", {}, h("label", { for: "lp", text: "Password" }), h("input", { id: "lp", name: "password", type: "password", autocomplete: "current-password", required: true })),
      h("button", { cls: "btn" }, "Log in"), m,
      h("p", { cls: "muted" }, "New here? ", h("a", { href: "#/signup" }, "Create a free account"), " · ", h("a", { href: "#/recover" }, "Forgot password?")));
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Please wait…", true);
      try { const d = await api("/api/s/login", { body: { username: f.username.value, password: f.password.value }, noLogout: true }); if (d.need2fa) return twoStepPage(d, () => go(afterLogin("#/"))); setToken(d.token); await loadMe(); go(afterLogin("#/")); }
      catch (err) { say(m, err.message); }
    };
    show(f);
  }
  function signupPage() {
    newTicket();
    const m = msgBox();
    const f = h("form", { cls: "card" },
      h("h1", { text: "Create your free account" }), socialButtons(),
      h("p", { cls: "muted", text: "Join citizens who queue up and board with dignity. Share posts and photos, follow people and message friends. Everything is free." }),
      h("div", {}, h("label", { for: "sn", text: "Your name" }), h("input", { id: "sn", name: "name", maxlength: 50, autocomplete: "name", required: true })),
      h("div", {}, h("label", { for: "su", text: "Choose a username" }), h("input", { id: "su", name: "username", maxlength: 20, autocomplete: "username", autocapitalize: "none", placeholder: "for example ravi_patil", required: true }),
        h("small", { cls: "muted", text: "3 to 20 small English letters, numbers, _ or ." })),
      h("div", {}, h("label", { for: "sc", text: "City (optional)" }), h("input", { id: "sc", name: "city", maxlength: 60 })),
      h("div", {}, h("label", { for: "sp", text: "Password (at least 8 characters)" }), h("input", { id: "sp", name: "password", type: "password", minlength: 8, autocomplete: "new-password", required: true })),
      h("input", { name: "website", tabindex: "-1", autocomplete: "off", style: "position:absolute;left:-5000px", "aria-hidden": "true" }),
      h("label", { cls: "tick" }, h("input", { type: "checkbox", name: "agree", required: true }), h("span", {}, "I am 18 or older. I agree to the ", h("a", { href: "/legal/terms", target: "_blank" }, "Terms of Use"), " and ", h("a", { href: "/legal/community-guidelines", target: "_blank" }, "Community Guidelines"), ", and I consent to Qindiaglobal using my details as the ", h("a", { href: "/legal/privacy", target: "_blank" }, "Privacy Policy"), " explains. I will not post nudity, abuse, hate or spam.")),
      h("p", { cls: "muted", style: "font-size:13px;margin:0" }, "Privacy notice: we use your name, username, password (stored scrambled), optional city and photo, and what you post, only to run your free account and keep the community safe. You can delete your account and withdraw consent at any time in Settings. Questions or complaints: ", h("a", { href: "/legal/grievance", target: "_blank" }, "Grievance Officer"), "."),
      h("button", { cls: "btn" }, "Create account"), m,
      h("p", { cls: "muted" }, "Already have an account? ", h("a", { href: "#/login" }, "Log in")));
    f.username.oninput = () => { f.username.value = f.username.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""); };
    f.onsubmit = async e => {
      e.preventDefault(); const b = f.querySelector("button.btn"); b.disabled = true; say(m, "Checking that you are a person… (a few seconds)", true);
      try {
        const d = await api("/api/s/signup", { body: { name: f.name.value, username: f.username.value, city: f.city.value, password: f.password.value, agree: f.agree.checked, website: f.website.value, ref: savedRef(), ...(await prove()) }, noLogout: true });
        try { localStorage.removeItem("qi_s_ref"); } catch {}
        setToken(d.token); await loadMe(); showRecovery(d.recovery, () => go(afterLogin("#/me/edit")));
      } catch (err) { say(m, err.message); b.disabled = false; }
    };
    show(f);
  }
  // Forgotten password: a 6-digit code by email (when the member saved an email and the owner switched email on),
  // or the recovery code from sign-up. The username or the saved email both work.
  async function recoverPage() {
    const info = await api("/api/s/reset/info").catch(() => ({}));
    const done = d => { if (d.need2fa) return twoStepPage(d, r => showRecovery(r.recovery, () => go("#/"))); setToken(d.token); loadMe().then(() => showRecovery(d.recovery, () => go("#/"))); };
    const who = h("input", { name: "who", placeholder: "Username or email", autocomplete: "username", autocapitalize: "none", required: true });
    const tip = h("p", { cls: "muted", style: "font-size:13px;margin:4px 0 0", text: "Your username is on your profile, after the @ sign (for example @ravi_patil)." });
    // 1. code by email
    const em = msgBox(), step2 = h("div", { hidden: true });
    const send = h("button", { cls: "btn", type: "button" }, "Email me a code");
    const code = h("input", { name: "code", placeholder: "6-digit code from the email", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 7 });
    const pw1 = h("input", { name: "password", type: "password", placeholder: "New password (at least 8 characters)", minlength: 8, autocomplete: "new-password" });
    const set1 = h("button", { cls: "btn", type: "button" }, "Set new password");
    step2.append(code, pw1, set1);
    send.onclick = async () => {
      if (!who.value.trim()) return say(em, "Please type your username or email.");
      send.disabled = true; say(em, "Sending…", true);
      try { const d = await api("/api/s/reset/start", { body: { username: who.value }, noLogout: true }); say(em, "We sent a 6-digit code to " + d.to + " for @" + d.username + ". It works for 10 minutes. Not in your inbox? Look in Spam.", true); step2.hidden = false; send.textContent = "Send the code again"; code.focus(); }
      catch (err) { say(em, err.message); }
      setTimeout(() => { send.disabled = false; }, 2000);
    };
    set1.onclick = async () => {
      say(em, "Please wait…", true);
      try { done(await api("/api/s/reset/finish", { body: { username: who.value, code: code.value, password: pw1.value }, noLogout: true })); }
      catch (err) { say(em, err.message); }
    };
    // 2. recovery code
    const m = msgBox();
    const f = h("form", {},
      h("input", { name: "code", placeholder: "Recovery code, like ABCD-EFGH-JKLM-NPQR", autocapitalize: "characters", autocomplete: "off", required: true }),
      h("input", { name: "password", type: "password", placeholder: "New password (at least 8 characters)", minlength: 8, autocomplete: "new-password", required: true }),
      h("button", { cls: info.email ? "sbtn dark" : "btn" }, "Set new password"), m);
    f.onsubmit = async e => {
      e.preventDefault(); if (!who.value.trim()) return say(m, "Please type your username or email above.");
      say(m, "Please wait…", true);
      try { done(await api("/api/s/recover", { body: { username: who.value, code: f.code.value, password: f.password.value }, noLogout: true })); }
      catch (err) { say(m, err.message); }
    };
    show(h("div", { cls: "card" },
      h("h1", { text: "Forgot your password?" }),
      h("div", {}, h("label", { text: "Your username or email" }), who, tip),
      info.email && h("div", {}, h("h3", { text: "Get a code by email" }), h("p", { cls: "muted", text: "Works if you saved your email in Settings." }), send, em, step2),
      h("div", {}, h("h3", { text: info.email ? "Or use your recovery code" : "Use your recovery code" }), h("p", { cls: "muted", text: "The code you saved when you made your account. Capital or small letters and spaces do not matter." }), f),
      h("p", { cls: "muted", text: "Lost both? Write to the site owner using the form on the home page, with your username, name and city." })));
  }

  // ---------- posts ----------
  // Emoji reactions (like Facebook): tap Like for 👍, or hold it (or tap 😊) to pick another feeling.
  const REACT = { like: ["👍", "Like"], love: ["❤️", "Love"], haha: ["😂", "Haha"], wow: ["😮", "Wow"], sad: ["😢", "Sad"], angry: ["😡", "Angry"], respect: ["🙏", "Respect"] };
  function reactBar(p) {
    const btn = h("button", { type: "button" }), pick = h("button", { type: "button", cls: "rpick", "aria-label": "Choose a reaction", title: "Choose a reaction" }, "😊");
    const sum = h("button", { type: "button", cls: "rsum" });
    const paint = () => {
      const r = REACT[p.reaction];
      btn.className = p.reaction ? "on r-" + p.reaction : ""; btn.textContent = r ? r[0] + " " + r[1] : "👍 Like";
      const top = (p.reactions || []).slice(0, 3).map(x => (REACT[x[0]] || REACT.like)[0]).join("");
      sum.hidden = !p.likes; sum.textContent = top + " " + (p.likes || "");
    };
    const send = async (on, kind) => {
      if (!me) return needLogin("Please log in to react to posts.");
      try { Object.assign(p, await api(`/api/s/posts/${p.id}/like`, { body: { like: on, reaction: kind } })); paint(); } catch (e) { alertNote(e.message); }
    };
    const openPicker = () => {
      if (!me) return needLogin("Please log in to react to posts.");
      document.querySelectorAll(".reacts").forEach(x => x.remove());
      const bar = h("div", { cls: "reacts", role: "menu" }, Object.entries(REACT).map(([k, [emo, label]]) =>
        h("button", { type: "button", cls: p.reaction === k ? "on" : "", title: label, "aria-label": label, onclick: ev => { ev.stopPropagation(); bar.remove(); send(true, k); } }, emo)));
      btn.parentNode.style.position = "relative"; btn.parentNode.append(bar);
      setTimeout(() => document.addEventListener("click", () => bar.remove(), { once: true }));
    };
    let press = null, held = false;
    btn.onpointerdown = () => { held = false; press = setTimeout(() => { held = true; openPicker(); }, 450); };
    btn.onpointerup = btn.onpointerleave = btn.onpointercancel = () => clearTimeout(press);
    btn.oncontextmenu = e => { e.preventDefault(); };
    btn.onclick = e => { e.stopPropagation(); if (held) { held = false; return; } send(!p.reaction, p.reaction ? undefined : "like"); };
    pick.onclick = e => { e.stopPropagation(); openPicker(); };
    sum.onclick = async () => {
      const card = sum.closest(".post"), old = card && card.querySelector(".rlist");
      if (old) return old.remove();
      let d; try { d = await api(`/api/s/posts/${p.id}/reactions`); } catch (e) { return alertNote(e.message); }
      const tabs = (d.reactions || []).map(([k, n]) => (REACT[k] || REACT.like)[0] + " " + n).join("   ");
      card.append(h("div", { cls: "rlist" }, h("div", { cls: "muted", text: tabs }), d.people.map(x => h("a", { cls: "row who", href: "#/u/" + x.user.username }, avatar(x.user, "sm"), h("span", { cls: "grow" }, x.user.name), h("span", { text: (REACT[x.kind] || REACT.like)[0] })))));
    };
    paint();
    return { btn, pick, sum };
  }
  function postCard(p, { full } = {}) {
    const rx = reactBar(p), likeBtn = rx.btn;
    const link = location.origin + "/community#/p/" + p.id;
    // Share: on Q India Community (to my followers) or outside (WhatsApp and other apps).
    const share = h("button", { type: "button" }, "↗ Share");
    const outside = () => {
      const text = (p.text || "A post on Q India Community").slice(0, 100);
      if (navigator.share) return navigator.share({ title: "Q India Community", text, url: link }).catch(() => {});
      window.open("https://wa.me/?text=" + encodeURIComponent(text + " " + link), "_blank", "noopener");
    };
    share.onclick = e => {
      e.stopPropagation();
      if (p.status !== "ok") return outside();
      const m = h("div", { cls: "more-menu share-menu" },
        h("button", { type: "button", onclick: () => { m.remove(); me ? go("#/share/" + (p.shared && p.shared.id ? p.shared.id : p.id)) : needLogin("Please log in to share posts."); } }, "🔁 Share on Q India Community"),
        h("button", { type: "button", onclick: () => { m.remove(); outside(); } }, "📤 Share on WhatsApp or other apps"));
      share.parentNode.style.position = "relative"; share.parentNode.append(m);
      setTimeout(() => document.addEventListener("click", () => m.remove(), { once: true }));
    };
    const head = h("div", { cls: "row ph" }, whoLink(p.user, ago(p.created_at)));
    menu(head, [
      ["Copy link", () => navigator.clipboard && navigator.clipboard.writeText(link).then(() => alertNote("Link copied."))],
      p.mine && p.short && ["Edit Short", () => go("#/shorts/" + p.id + "/edit")],
      p.mine && ["Delete post", async () => { if (!confirm("Delete this post?")) return; try { await api(`/api/s/posts/${p.id}/delete`, { body: {} }); full ? go("#/") : card.remove(); } catch (e) { alertNote(e.message); } }],
      !p.mine && ["Report post", () => report("post", p.id)],
    ]);
    const card = h("article", { cls: "post" }, head,
      p.status === "pending" && h("p", { cls: "wait", text: "Only you can see this for now. The site owner checks photos and some posts before everyone sees them." }),
      p.text && h("div", { cls: "tx" }, richText(p.text)),
      p.photo && h("img", { cls: "pic", src: p.photo, alt: "Photo shared by " + p.user.name, loading: "lazy" }),
      p.video && videoEl(p.video, { cls: "pic vid", poster: p.poster || null }),
      p.video && p.status === "ok" && h("a", { cls: "watchlink", href: "#/v/" + p.id }, "▶ Open in Watch" + (p.duration ? " · " + dur(p.duration) : "") + " · " + views(p.views)),
      !p.video && (p.yt || p.fb || p.ig) && playerOf(p, p.short ? "pic yt vert" : undefined),
      !p.video && p.live && p.status === "ok" && h("a", { cls: "watchlink live", href: "#/live/" + p.id }, "🔴 LIVE now · Watch with live chat"),
      p.short && h("a", { cls: "watchlink", href: "#/shorts/" + p.id }, "📱 Open in Shorts · " + views(p.views)),
      !p.short && !p.video && !p.live && (p.yt || p.fb) && p.status === "ok" && h("a", { cls: "watchlink", href: "#/v/" + p.id }, "▶ Open in Watch · " + views(p.views)),
      p.shared && sharedBox(p.shared),
      p.status === "ok" && h("div", { cls: "rrow" }, rx.sum),
      h("div", { cls: "acts" }, likeBtn, rx.pick, full ? h("span", { cls: "muted", style: "flex:1;text-align:center;padding:8px", text: "💬 " + p.comments }) : h("a", { href: "#/p/" + p.id }, "💬 " + (p.comments || "") + " Comment"), share));
    return card;
  }
  // The original post inside a share.
  function sharedBox(o) {
    if (o.gone) return h("p", { cls: "shared muted", text: "This post is no longer available." });
    return h("a", { cls: "shared", href: "#/p/" + o.id }, h("div", { cls: "row" }, avatar(o.user, "sm"), h("span", { cls: "grow" }, h("b", { text: o.user.name }), " ", h("small", { cls: "muted", text: ago(o.created_at) }))),
      o.text && h("div", { cls: "tx" }, [...o.text].length > 300 ? [...o.text].slice(0, 300).join("") + "…" : o.text),
      o.photo && h("img", { src: o.photo, alt: "", loading: "lazy" }), o.video && h("video", { src: o.video + "#t=0.1", preload: "metadata", muted: true, playsinline: true }));
  }
  async function sharePage(id) {
    if (!me) return needLogin("Please log in to share posts.");
    let d; try { d = await api("/api/s/posts/" + id); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const pages = (await api("/api/s/pages").catch(() => ({ mine: [] }))).mine.filter(x => !x.closed);
    const m = msgBox();
    const as = pages.length ? h("select", { name: "as", "aria-label": "Share as" }, h("option", { value: "" }, "Share as me (" + me.name + ")"), pages.map(x => h("option", { value: x.handle }, "Share as Page: " + x.name))) : null;
    const f = h("form", { cls: "card compose" }, h("h1", { text: "Share this post" }),
      h("textarea", { name: "text", maxlength: 5000, placeholder: "Say something about this (optional)" }), sharedBox(d.post), as, h("button", { cls: "btn" }, "Share"), m);
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Sharing…", true);
      try { const r = await api("/api/s/posts", { body: { text: f.text.value, share: d.post.id, page: as && as.value || undefined } }); go("#/p/" + r.post.id); } catch (err) { say(m, err.message); }
    };
    show(f);
  }
  function composer(after, page) {
    const m = msgBox(); let photo = null, file = null, video = null, poster = null, vlen = 0;
    const prev = h("div", { cls: "prev", hidden: true });
    const ta = h("textarea", { name: "text", maxlength: 5000, placeholder: mediaOn() ? "What's happening? Share a good queue you saw, a tip, or a photo." : "What's happening? Share a good queue you saw, a tip, or paste a link (YouTube, Instagram, news…)." });
    const help = writeHelp(ta, "post", 5000);
    const f = h("form", { cls: "card compose" },
      h("div", { cls: "row" }, page ? avatar(page, "sm") : me && avatar(me, "sm"), h("b", { text: page ? "Post as " + page.name : "Share with the community" })),
      ta, help, prev,
      h("div", { cls: "row" }, photoPicker(async fl => {
        file = fl; photo = null; video = null; prev.hidden = false; prev.replaceChildren(h("p", { cls: "muted", text: "Preparing photo…" }));
        try {
          photo = await uploadPhoto(fl);
          if (file !== fl) return;
          const rm = h("button", { type: "button", cls: "sbtn" }, "✕ Remove"); rm.onclick = () => { photo = null; file = null; prev.hidden = true; prev.replaceChildren(); };
          prev.replaceChildren(h("img", { src: URL.createObjectURL(fl), alt: "" }), rm);
        } catch (e) { prev.replaceChildren(h("p", { cls: "msg bad", text: e.message })); photo = null; }
      }), videoPicker(async fl => {
        file = fl; photo = null; video = null; prev.hidden = false;
        const status = h("p", { cls: "muted", text: "Checking the video…" }); prev.replaceChildren(status);
        try {
          vlen = await checkVideo(fl);
          const pb = await posterOf(fl);
          poster = pb ? await api("/api/s/upload", { method: "POST", raw: pb }).then(r => r.id).catch(() => null) : null;
          const id = await uploadAV(fl, "video", pc => { status.textContent = "Uploading video… " + pc + "%"; }, vlen > VIDEO_MAX_S + 1);
          if (file !== fl) return;
          video = id;
          const rm = h("button", { type: "button", cls: "sbtn" }, "✕ Remove"); rm.onclick = () => { video = null; file = null; prev.hidden = true; prev.replaceChildren(); };
          prev.replaceChildren(h("video", { src: URL.createObjectURL(fl), controls: true, playsinline: true, muted: true, style: "max-width:100%;max-height:300px;border-radius:12px;display:block" }), rm);
        } catch (e) { prev.replaceChildren(h("p", { cls: "msg bad", text: e.message })); video = null; }
      }), h("a", { cls: "sbtn", href: page ? "#/shorts/new/" + page.handle : "#/shorts/new" }, "📱 Short"), h("a", { cls: "sbtn", href: page ? "#/live/new/" + page.handle : "#/live/new" }, "🔴 Go live"), h("span", { cls: "grow" }), h("button", { cls: "btn" }, "Post")), m);
    f.onsubmit = async e => {
      e.preventDefault();
      if (file && !photo && !video) return say(m, "Please wait until the photo or video is ready.");
      say(m, "Posting…", true);
      try {
        const d = await api("/api/s/posts", { body: { text: f.text.value, photo, video, poster: video ? poster : undefined, duration: video ? vlen : undefined, page: page ? page.handle : undefined } });
        f.reset(); photo = null; file = null; video = null; prev.hidden = true; prev.replaceChildren();
        say(m, d.post.status === "pending" ? "Posted. The site owner will check it soon; until then only you can see it." : "Posted.", true);
        after && after(d.post);
      } catch (err) { say(m, err.message); }
    };
    return f;
  }
  // Reminder of the rules, at least every 3 months and when they change (IT Intermediary Rules 2021, rule 3(1)(c)).
  function rulesNote() {
    if (!me || !me.rulesDue) return "";
    const box = h("div", { cls: "card", style: "border:2px solid #e85d04" },
      h("h2", { text: "A reminder of our rules" }),
      h("p", {}, "Please follow the ", h("a", { href: "/legal/terms", target: "_blank" }, "Terms of Use"), ", ", h("a", { href: "/legal/community-guidelines", target: "_blank" }, "Community Guidelines"), " and ", h("a", { href: "/legal/privacy", target: "_blank" }, "Privacy Policy"), "."),
      h("p", { text: "If you break them, we may remove your content and suspend or close your account at once. Posting unlawful content (for example sexual content, child abuse, deepfakes, hate, threats or false news) can be punished under the Information Technology Act, 2000, the Bharatiya Nyaya Sanhita, 2023 and other laws, and we must report some of it to the authorities." }),
      h("p", {}, "To complain or appeal, contact our ", h("a", { href: "/legal/grievance", target: "_blank" }, "Grievance Officer"), "."));
    const ok = h("button", { cls: "btn" }, "I understand");
    ok.onclick = async () => { ok.disabled = true; await api("/api/s/rules-seen", { body: {} }).catch(() => {}); me.rulesDue = false; box.remove(); };
    box.append(ok);
    return box;
  }
  async function feedPage(tab) {
    tab = me && tab !== "all" ? tab || "following" : "all";
    const list = h("div");
    const tabs = me && h("div", { cls: "tabs" }, h("a", { href: "#/following", cls: tab === "following" ? "on" : "" }, "Following"), h("a", { href: "#/all", cls: tab === "all" ? "on" : "" }, "Everyone"), h("a", { href: "#/pages" }, "Pages"));
    const top = me ? composer(p => list.prepend(postCard(p))) : h("div", { cls: "card" }, h("h1", { text: "Q India Community" }),
      h("p", { text: "Share posts and photos, follow people, and message friends privately. Free for everyone, always." }),
      h("p", {}, h("a", { cls: "btn", href: "#/signup" }, "Create free account"), " ", h("a", { cls: "sbtn", href: "#/login" }, "Log in")));
    const quick = h("div", { cls: "quick" }, h("a", { href: "#/shorts" }, "📱 Shorts"), h("a", { href: "#/events" }, "📅 Events"), h("a", { href: "#/market" }, "🛒 Marketplace"), me && h("a", { href: "#/groups" }, "👥 Groups"), me && h("a", { href: "#/pages" }, "📄 Pages"));
    show(rulesNote(), liveBar(), me && storyBar(), quick, top, tabs, list);
    await loadMore(list, b => `/api/s/feed?tab=${tab}&before=${b}`, d => d.posts.map(p => postCard(p)),
      tab === "following" ? h("div", { cls: "empty" }, h("p", { text: "Nothing here yet. Follow people to see their posts, or look at everyone's posts." }), h("a", { cls: "sbtn", href: "#/all" }, "See everyone"), " ", h("a", { cls: "sbtn", href: "#/search" }, "Find people"))
        : h("p", { cls: "empty", text: "No posts yet. Be the first to share something!" }));
    feedAd(list);
  }
  // One ad box in the feed, after the third post (always marked "Ad"; filled by /ads.js, hidden when there is no ad).
  function feedAd(list) {
    const posts = list.querySelectorAll("article.post");
    if (posts.length < 3 || list.querySelector(".qi-ad")) return;
    posts[2].after(h("div", { cls: "qi-ad", "data-slot": "feed" }));
    document.body.append(h("script", { src: "/ads.js" })); // ads.js looks for ad boxes each time it runs
  }
  // Fills a list page by page ("Show more" button at the end).
  async function loadMore(list, url, render, emptyNode, before = 2 ** 53) {
    let d;
    try { d = await api(url(before)); } catch (e) { list.append(h("p", { cls: "msg bad", text: e.message })); return null; }
    const items = render(d);
    if (!items.length && before === 2 ** 53) { list.append(emptyNode); return d; }
    list.append(...items);
    if (d.more) {
      const ids = (d.posts || []).map(p => p.id), b = h("button", { cls: "sbtn loadmore" }, "Show more");
      b.onclick = () => { b.remove(); loadMore(list, url, render, emptyNode, Math.min(...ids)); };
      list.append(b);
    }
    return d;
  }
  async function postPage(id) {
    let d; try { d = await api("/api/s/posts/" + id); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const box = h("div");
    const draw = c => {
      const bub = h("div", { cls: "bub" }, h("div", { cls: "row" }, h("a", { cls: "who grow", href: "#/u/" + c.user.username }, h("b", { text: c.user.name })), h("small", { cls: "muted", text: ago(c.created_at) })), h("p", {}, richText(c.text)),
        c.status === "pending" && h("small", { cls: "muted", text: "Waiting for a check; only you can see it." }));
      const row = h("div", { cls: "cmt" }, h("a", { href: "#/u/" + c.user.username }, avatar(c.user, "sm")), bub);
      menu(row, [
        c.canDelete && ["Delete comment", async () => { try { await api(`/api/s/comments/${c.id}/delete`, { body: {} }); row.remove(); } catch (e) { alertNote(e.message); } }],
        !c.mine && ["Report comment", () => report("comment", c.id)],
      ]);
      return row;
    };
    d.comments.forEach(c => box.append(draw(c)));
    let form = null;
    if (me) {
      const m = msgBox();
      form = h("form", { cls: "card" }, h("textarea", { name: "text", maxlength: 1000, placeholder: "Write a comment…", required: true }), h("button", { cls: "btn" }, "Comment"), m);
      form.onsubmit = async e => {
        e.preventDefault();
        try {
          const r = await api(`/api/s/posts/${id}/comments`, { body: { text: form.text.value } });
          box.append(draw({ id: r.id, text: form.text.value, created_at: Date.now(), status: r.status, mine: true, canDelete: true, user: me })); form.reset(); say(m, "", true);
        } catch (err) { say(m, err.message); }
      };
    } else form = h("p", { cls: "muted" }, h("a", { href: "#/login" }, "Log in"), " to comment.");
    show(postCard(d.post, { full: true }), h("h1", { text: "Comments" }), box, form);
  }

  // ---------- people ----------
  async function profilePage(username, list) {
    let d; try { d = await api("/api/s/users/" + encodeURIComponent(username)); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const u = d.user;
    if (list) {
      const r = await api(`/api/s/users/${encodeURIComponent(username)}/${list}`).catch(e => ({ users: [], error: e.message }));
      return show(h("h1", { text: (list === "followers" ? "Followers of " : "Followed by ") + u.name }),
        h("div", { cls: "list" }, r.users.length ? r.users.map(x => h("a", { cls: "li", href: "#/u/" + x.username }, avatar(x), h("span", { cls: "grow" }, h("b", { text: x.name }), h("div", { cls: "last", text: "@" + x.username })))) : h("p", { cls: "empty", text: "Nobody yet." })));
    }
    const btns = h("div", { cls: "btns" });
    if (u.me) btns.append(h("a", { cls: "sbtn dark", href: "#/me/edit" }, "Edit profile"), h("a", { cls: "sbtn", href: "#/me/settings" }, "Settings"));
    else if (u.iBlocked) {
      const ub = h("button", { cls: "sbtn" }, "Unblock"); ub.onclick = async () => { await api(`/api/s/users/${u.username}/block`, { body: { block: false } }).catch(() => {}); route(); }; btns.append(ub);
    } else {
      const fb = h("button", { cls: "sbtn " + (u.iFollow ? "" : "main") }, u.iFollow ? "Following ✓" : u.followsMe ? "Follow back" : "Follow");
      fb.onclick = async () => {
        if (!me) return needLogin("Please log in to follow people.");
        try { await api(`/api/s/users/${u.username}/follow`, { body: { follow: !u.iFollow } }); route(); } catch (e) { alertNote(e.message); }
      };
      btns.append(fb, h("a", { cls: "sbtn", href: me ? "#/chat/" + u.username : "#/login" }, "💬 Message"));
      menu(btns, [
        ["Report profile", () => report("user", u.username)],
        me && ["Block", async () => { if (!confirm("Block @" + u.username + "? They will not be able to message you or see your posts.")) return; await api(`/api/s/users/${u.username}/block`, { body: {} }).catch(() => {}); route(); }],
      ]);
    }
    btns.append(h("a", { cls: "sbtn", href: "#/shorts/u/" + u.username }, "📱 Shorts"));
    if (mediaOn()) btns.append(h("a", { cls: "sbtn", href: "#/watch/u/" + u.username }, "▶ Videos"));
    const head = h("div", { cls: "card prof" }, avatar(u, "big"), h("h1", { text: u.name }), h("div", { cls: "muted", text: "@" + u.username + (u.city ? " · " + u.city : "") + (u.followsMe && !u.me ? " · follows you" : "") }),
      u.bio && h("p", { cls: "bio" }, richText(u.bio)),
      h("div", { cls: "nums" }, h("span", {}, h("b", { text: u.posts }), "posts"), h("a", { href: `#/u/${u.username}/followers` }, h("b", { text: u.followers }), "followers"), h("a", { href: `#/u/${u.username}/following` }, h("b", { text: u.following }), "following")), btns);
    const listBox = h("div");
    show(head, u.iBlocked ? h("p", { cls: "empty", text: "You blocked this person." }) : listBox);
    if (!u.iBlocked) {
      listBox.append(...d.posts.map(p => postCard(p)));
      if (!d.posts.length) listBox.append(h("p", { cls: "empty", text: u.me ? "You have not posted yet. Tap ＋ Post below." : "No posts yet." }));
      if (d.more) { const b = h("button", { cls: "sbtn loadmore" }, "Show more"); b.onclick = () => { b.remove(); loadMore(listBox, x => `/api/s/users/${u.username}?before=${x}`, r => r.posts.map(p => postCard(p)), h("span"), Math.min(...d.posts.map(p => p.id))); }; listBox.append(b); }
    }
  }
  function searchPage() {
    const q = h("input", { type: "search", placeholder: "Search people by name, username or city", autocapitalize: "none" });
    const list = h("div", { cls: "list" });
    let t = null;
    const run = async () => {
      const d = await api("/api/s/search?q=" + encodeURIComponent(q.value)).catch(() => ({ users: [] }));
      list.replaceChildren(...(d.users.length ? d.users.map(x => h("a", { cls: "li", href: "#/u/" + x.username }, avatar(x), h("span", { cls: "grow" }, h("b", { text: x.name }), h("div", { cls: "last", text: "@" + x.username })))) : [h("p", { cls: "empty", text: "Nobody found." })]));
    };
    q.oninput = () => { clearTimeout(t); t = setTimeout(run, 300); };
    show(h("h1", { text: "Find people" }), q, h("p", { cls: "muted", text: "Newest members are shown first." }), list);
    run(); q.focus();
  }
  async function notifsPage() {
    if (!me) return needLogin();
    let d; try { d = await api("/api/s/notifs"); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const TXT = { like: "liked your post", comment: "commented on your post", follow: "started following you", share: "shared your post", live: "is live now 🔴",
      event_new: "made a new event 📅", event_going: "is going to your event", event_changed: "changed the time or place of an event", event_cancel: "cancelled an event" };
    show(h("h1", { text: "Alerts" }), h("div", { cls: "list" }, d.items.length ? d.items.map(n => h("a", { cls: "li" + (n.read ? "" : " unread"), href: n.post_id ? (n.kind === "live" ? "#/live/" : /^event/.test(n.kind) ? "#/e/" : "#/p/") + n.post_id : "#/u/" + n.user.username },
      avatar(n.user), h("span", { cls: "grow" }, h("b", { text: n.user.name }), " ", TXT[n.kind] || n.kind, h("div", { cls: "last", text: ago(n.created_at) })))) : h("p", { cls: "empty", text: "No alerts yet. When someone reacts, comments or follows you, it shows here." })));
    badges();
  }

  // ---------- my profile and settings ----------
  async function editPage() {
    if (!me) return needLogin();
    await loadMe();
    const m = msgBox(); let avatarId;
    const pic = h("div", { cls: "row" }, avatar(me, "big"));
    const f = h("form", { cls: "card" }, h("h1", { text: "Edit profile" }), pic,
      h("div", { cls: "row" }, photoPicker(async fl => {
        say(m, "Preparing photo…", true);
        try { avatarId = await uploadPhoto(fl, 512); pic.replaceChildren(h("img", { cls: "av big", src: URL.createObjectURL(fl), alt: "" })); say(m, "Tap Save to keep this photo.", true); } catch (e) { say(m, e.message); }
      }), me.avatar && h("button", { type: "button", cls: "sbtn", onclick: () => { avatarId = null; pic.replaceChildren(avatar({ name: me.name })); } }, "Remove photo")),
      h("div", {}, h("label", { text: "Name" }), h("input", { name: "name", maxlength: 50, value: me.name, required: true })),
      h("div", {}, h("label", { text: "City" }), h("input", { name: "city", maxlength: 60, value: me.city || "" })),
      h("div", {}, h("label", { text: "About me" }), h("textarea", { name: "bio", maxlength: 300, placeholder: "A few words about you" })),
      h("button", { cls: "btn" }, "Save"), m);
    f.bio.value = me.bio || "";
    f.onsubmit = async e => {
      e.preventDefault();
      const body = { name: f.name.value, city: f.city.value, bio: f.bio.value }; if (avatarId !== undefined) body.avatar = avatarId;
      try { await api("/api/s/me", { body }); await loadMe(); go("#/u/" + me.username); } catch (err) { say(m, err.message); }
    };
    show(f);
  }
  async function settingsPage() {
    if (!me) return needLogin();
    await loadMe();
    const dmMsg = msgBox();
    const dm = h("select", { name: "dm" }, h("option", { value: "everyone" }, "Everyone (people I don't follow can send one request)"), h("option", { value: "following" }, "Only people I follow"));
    dm.value = me.dm; dm.onchange = async () => { try { await api("/api/s/me", { body: { dm: dm.value } }); say(dmMsg, "Saved.", true); } catch (e) { say(dmMsg, e.message); } };
    const pm = msgBox();
    const pf = h("form", {}, !me.hasPassword && h("p", { cls: "muted", text: "You joined with Google or Facebook. Set a password if you also want to log in with your username." }),
      me.hasPassword && h("input", { name: "old", type: "password", placeholder: "Current password", autocomplete: "current-password", required: true }),
      h("input", { name: "password", type: "password", placeholder: "New password (at least 8 characters)", minlength: 8, autocomplete: "new-password", required: true }), h("button", { cls: "sbtn dark" }, "Change password"), pm);
    pf.onsubmit = async e => { e.preventDefault(); try { await api("/api/s/password", { body: { old: pf.old ? pf.old.value : "", password: pf.password.value } }); await loadMe(); pf.reset(); say(pm, "Password changed. Other phones were logged out.", true); } catch (err) { say(pm, err.message); } };
    // Email for password codes (checked with a code first)
    const emMsg = msgBox(), emBox = h("div", {});
    const drawEmail = () => {
      emBox.replaceChildren();
      if (me.email) {
        const rm = h("button", { cls: "sbtn", type: "button" }, "Remove");
        rm.onclick = async () => { try { await api("/api/s/email/remove", { body: {} }); await loadMe(); drawEmail(); say(emMsg, "Email removed.", true); } catch (e) { say(emMsg, e.message); } };
        emBox.append(h("p", { cls: "row" }, h("b", { cls: "grow", text: me.email }), rm), h("p", { cls: "muted", text: "If you forget your password, we can send a code to this email. To change it, type a new one below." }));
      } else emBox.append(h("p", { cls: "muted", text: me.emailOn ? "Add your email so that, if you forget your password, we can send you a code. It is never shown to anyone." : "Password codes by email will be switched on soon. Until then, keep your recovery code safe." }));
      if (!me.emailOn) return;
      const ef = h("form", {}, h("input", { name: "email", type: "email", placeholder: "Your email", autocomplete: "email", required: true }), h("button", { cls: "sbtn dark" }, "Send me a code"));
      const cf = h("form", { hidden: true }, h("input", { name: "code", placeholder: "6-digit code from the email", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 7, required: true }), h("button", { cls: "sbtn dark" }, "Save email"));
      ef.onsubmit = async e => { e.preventDefault(); say(emMsg, "Sending…", true); try { const d = await api("/api/s/email/start", { body: { email: ef.email.value } }); say(emMsg, "We sent a code to " + d.to + ". Type it here (look in Spam too).", true); cf.hidden = false; cf.code.focus(); } catch (err) { say(emMsg, err.message); } };
      cf.onsubmit = async e => { e.preventDefault(); try { await api("/api/s/email/confirm", { body: { code: cf.code.value } }); await loadMe(); drawEmail(); say(emMsg, "Email saved.", true); } catch (err) { say(emMsg, err.message); } };
      emBox.append(ef, cf);
    };
    drawEmail();
    // New recovery code (the old one stops working)
    const rcMsg = msgBox();
    const rf = h("form", {}, h("p", { cls: "muted", text: "Make a new recovery code if someone may have seen yours. The old code stops working at once." }),
      me.hasPassword && h("input", { name: "password", type: "password", placeholder: "Your password", autocomplete: "current-password", required: true }),
      h("button", { cls: "sbtn dark" }, "Make a new recovery code"), rcMsg);
    rf.onsubmit = async e => { e.preventDefault(); try { const d = await api("/api/s/recovery/new", { body: { password: rf.password ? rf.password.value : "" } }); showRecovery(d.recovery, () => go("#/me/settings")); } catch (err) { say(rcMsg, err.message); } };
    // Two-step login with an authenticator app
    const tMsg = msgBox(), tBox = h("div", {});
    const codeInput = ph => h("input", { name: "code", placeholder: ph, inputmode: "numeric", autocomplete: "one-time-code", maxlength: 9, required: true });
    if (me.tfa) {
      const off = h("form", {}, codeInput("Code from the app, or a backup code"), h("button", { cls: "sbtn" }, "Turn off two-step login"));
      off.onsubmit = async e => { e.preventDefault(); try { await api("/api/s/2fa/disable", { body: { code: off.code.value } }); settingsPage(); } catch (err) { say(tMsg, err.message); } };
      const nb = h("form", {}, codeInput("Code from the app"), h("button", { cls: "sbtn dark" }, "Make new backup codes"));
      nb.onsubmit = async e => { e.preventDefault(); try { const d = await api("/api/s/2fa/backup", { body: { code: nb.code.value } }); showBackup(d.backup, () => go("#/me/settings")); } catch (err) { say(tMsg, err.message); } };
      tBox.append(h("p", {}, h("b", { text: "ON. " }), "Logging in needs your password and the code from your authenticator app. Backup codes left: " + me.backupsLeft + "."), nb, off);
    } else {
      const start = h("button", { cls: "sbtn dark", type: "button" }, "Turn on two-step login");
      tBox.append(h("p", { cls: "muted", text: "Extra safety: even someone who learns your password cannot log in without your phone. You need a free authenticator app, such as Google Authenticator (Play Store)." }), start);
      start.onclick = async () => {
        try {
          const d = await api("/api/s/2fa/setup", { body: {} });
          const ef = h("form", {}, codeInput("6-digit code from the app"), h("button", { cls: "sbtn dark" }, "Check code and turn on"));
          ef.onsubmit = async e => { e.preventDefault(); try { const r = await api("/api/s/2fa/enable", { body: { code: ef.code.value } }); await loadMe(); showBackup(r.backup, () => go("#/me/settings")); } catch (err) { say(tMsg, err.message); } };
          tBox.replaceChildren(
            h("p", {}, h("b", { text: "1. " }), "On this phone: tap ", h("a", { href: d.uri }, "Add to authenticator app"), ". On a computer: scan this picture with the app."),
            h("img", { src: d.qr, alt: "QR code for the authenticator app", style: "width:180px;height:180px;display:block;margin:6px 0" }),
            h("p", { cls: "muted", style: "font-size:13px" }, "Or in the app choose \"Enter a setup key\" and type: ", h("b", { style: "word-break:break-all", text: d.secret.replace(/(.{4})/g, "$1 ").trim() })),
            h("p", {}, h("b", { text: "2. " }), "Type the 6 numbers the app now shows for Qindiaglobal:"), ef);
        } catch (err) { say(tMsg, err.message); }
      };
    }
    const dmsg = msgBox();
    const df = h("form", {}, h("p", { cls: "muted", text: "This removes your profile, posts, comments, likes, photos and the messages you sent. It cannot be undone." }),
      me.hasPassword ? h("input", { name: "password", type: "password", placeholder: "Your password", autocomplete: "current-password", required: true })
        : h("input", { name: "confirm", placeholder: "Type your username (" + me.username + ") to confirm", autocapitalize: "none", required: true }),
      h("button", { cls: "sbtn" }, "Delete my account"), dmsg);
    df.onsubmit = async e => {
      e.preventDefault(); if (!confirm("Delete your account and everything in it forever?")) return;
      try { await api("/api/s/delete-account", { body: { password: df.password ? df.password.value : "", confirm: df.confirm ? df.confirm.value : "" } }); setToken(""); me = null; badges(); go("#/"); } catch (err) { say(dmsg, err.message); }
    };
    const out = h("button", { cls: "sbtn" }, "Log out");
    out.onclick = async () => { await api("/api/s/logout", { body: {} }).catch(() => {}); setToken(""); me = null; badges(); go("#/"); };
    const invite = location.origin + "/community?ref=" + me.username;
    const inv = h("div", { cls: "card" }, h("label", { text: "Invite friends" }), h("p", { cls: "muted", text: "Share your own link and invite friends and family to join the queue movement." }),
      h("p", { cls: "muted" }, "Every friend you bring is one more person who queues with dignity, and inspires others to do the same. Inviting is voluntary; Qindiaglobal pays no fee, reward or commission for invitations. ", h("a", { href: "/legal/referral" }, "Why inviting matters")),
      h("p", { cls: "code", style: "font-size:15px", text: invite }),
      h("button", { cls: "sbtn main", onclick: () => navigator.share ? navigator.share({ title: "Join me on Q India Community", url: invite }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent("Join me on Q India Community: " + invite), "_blank", "noopener") }, "Share my invite link"));
    show(h("h1", { text: "Settings" }), inv,
      h("div", { cls: "card" }, h("label", { text: "Who can message me" }), dm, dmMsg),
      h("div", { cls: "card" }, h("label", { text: "Password" }), pf),
      h("div", { cls: "card" }, h("label", { text: "Email for password codes" }), emBox, emMsg),
      h("div", { cls: "card" }, h("label", { text: "Recovery code" }), rf),
      h("div", { cls: "card" }, h("label", { text: "Two-step login" }), tBox, tMsg),
      (me.linked || []).length > 0 && h("div", { cls: "card" }, h("label", { text: "Signed in with" }), ...(me.linked || []).map(p => {
        const b = h("button", { cls: "sbtn" }, "Remove");
        b.onclick = async () => { try { await api("/api/s/oauth/unlink", { body: { provider: p } }); settingsPage(); } catch (e) { alertNote(e.message); } };
        return h("p", { cls: "row" }, h("b", { cls: "grow", text: p === "google" ? "Google" : "Facebook" }), b);
      })),
      h("div", { cls: "card" }, h("p", {}, "Logged in as ", h("b", { text: "@" + me.username })), out),
      h("div", { cls: "card" }, h("label", { text: "Delete account" }), df));
  }

  // ---------- private messages ----------
  async function chatsPage() {
    if (!me) return needLogin("Please log in to see your messages.");
    let d; try { d = await api("/api/s/chats"); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    show(h("h1", { text: "Messages" }), chatTabs("chats"),
      h("p", { cls: "muted", text: "Private chats between two people. To start one, open someone's profile and tap Message." }),
      h("div", { cls: "list" }, d.chats.length ? d.chats.map(c => h("a", { cls: "li" + (c.unread ? " unread" : ""), href: "#/chat/" + c.user.username }, avatar(c.user),
        h("span", { cls: "grow" }, h("span", { cls: "row" }, h("b", { cls: "grow", text: c.user.name }), c.request && h("span", { cls: "tag", text: "Request" }), h("small", { cls: "muted", text: ago(c.at) })), h("div", { cls: "last", text: (c.lastMine ? "You: " : "") + c.last })),
        c.unread && h("span", { cls: "dot" }))) : h("div", { cls: "empty" }, h("p", { text: "No messages yet." }), h("a", { cls: "sbtn", href: "#/search" }, "Find people"))));
  }
  async function chatPage(username) {
    if (!me) return needLogin("Please log in to send messages.");
    let d; try { d = await api("/api/s/chats/" + encodeURIComponent(username)); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const u = d.user, box = h("div", { cls: "msgs" });
    let lastId = 0, lastDay = "";
    const add = m => {
      const day = new Date(m.at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
      if (day !== lastDay) { box.append(h("div", { cls: "day", text: day })); lastDay = day; }
      const b = h("div", { cls: "bubble" + (m.mine ? " me" : "") }, m.photo && h("img", { src: m.photo, alt: "Photo", loading: "lazy" }), m.audio && h("audio", { src: m.audio, controls: true, preload: "none" }), m.text && richText(m.text), h("small", { text: clock(m.at) }));
      b.oncontextmenu = e => { e.preventDefault(); };
      const opts = m.mine ? [["Delete for both", async () => { try { await api(`/api/s/messages/${m.id}/delete`, { body: {} }); b.remove(); } catch (er) { alertNote(er.message); } }]] : [["Report message", () => report("message", m.id)]];
      let press = null;
      b.onpointerdown = () => { press = setTimeout(() => { const mm = menu(null, opts); b.append(mm); mm.querySelector("button").click(); }, 600); };
      b.onpointerup = b.onpointerleave = () => clearTimeout(press);
      b.ondblclick = () => { const mm = menu(null, opts); b.append(mm); mm.querySelector("button").click(); };
      box.append(b); lastId = Math.max(lastId, m.id);
    };
    d.messages.forEach(add);
    const m = msgBox();
    const ta = h("textarea", { name: "text", rows: 1, maxlength: 2000, placeholder: "Message", "aria-label": "Message" });
    // "Message seller" on Marketplace starts the message for you.
    try { const dk = "qi_chat_draft:" + u.username, dr = sessionStorage.getItem(dk); if (dr) { ta.value = dr; sessionStorage.removeItem(dk); } } catch {}
    let sending = false;
    const send = async (text, photo, audio) => {
      if (sending) return; sending = true;
      try { await api("/api/s/chats/" + encodeURIComponent(u.username), { body: { text, photo, audio } }); say(m, "", true); await poll(); }
      catch (e) { say(m, e.message); } finally { sending = false; }
    };
    const voice = voiceButton(async blob => { say(m, "Sending voice message…", true); try { const id = await uploadAV(blob, "audio"); await send("", null, id); } catch (e) { say(m, e.message); } }, t => say(m, t));
    const f = h("form", {}, photoPicker(async fl => { say(m, "Sending photo…", true); try { const id = await uploadPhoto(fl); await send("", id); } catch (e) { say(m, e.message); } }, "📷"), voice, ta, h("button", { cls: "btn", "aria-label": "Send" }, "➤"));
    f.onsubmit = e => { e.preventDefault(); const t = ta.value.trim(); if (!t) return; ta.value = ""; send(t); };
    ta.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); f.requestSubmit(); } };
    const head = h("div", { cls: "head" }, h("a", { href: "#/chats", cls: "sbtn", "aria-label": "Back" }, "←"), whoLink(u, u.last_seen && Date.now() - u.last_seen < 15 * 60_000 ? "active now" : u.last_seen ? "active " + ago(u.last_seen) + (Date.now() - u.last_seen < 7 * 86400_000 ? " ago" : "") : ""));
    head.append(h("button", { type: "button", cls: "sbtn callbtn", "aria-label": "Voice call", title: "Voice call", onclick: () => startCall(u, "audio") }, "📞"),
      h("button", { type: "button", cls: "sbtn callbtn", "aria-label": "Video call", title: "Video call", onclick: () => startCall(u, "video") }, "📹"));
    menu(head, [["Report @" + u.username, () => report("user", u.username)], ["Block @" + u.username, async () => { if (!confirm("Block @" + u.username + "?")) return; await api(`/api/s/users/${u.username}/block`, { body: {} }).catch(() => {}); go("#/chats"); }]]);
    const notes = h("div");
    const setCannot = why => notes.replaceChildren(...(why ? [h("p", { cls: "note", text: why })] : []));
    setCannot(d.cannot);
    show(h("div", { cls: "chat" }, head, notes, box, f, m), h("p", { cls: "muted", text: "Messages are private between you two and are kept on the Qindia server. The site owner sees a message only if one of you reports it. Do not share passwords, OTPs or bank details." }));
    box.scrollTop = box.scrollHeight;
    async function poll() {
      const r = await api(`/api/s/chats/${encodeURIComponent(u.username)}?after=${lastId}`).catch(() => null);
      if (!r || !view.contains(box)) return;
      const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      r.messages.forEach(add); setCannot(r.cannot);
      if (r.messages.length && (near || r.messages.some(x => x.mine))) box.scrollTop = box.scrollHeight;
    }
    timer = setInterval(() => { if (!document.hidden) poll(); }, 3000);
  }

  // ---------- Pages (like Facebook Pages) ----------
  const pageRow = pg => h("a", { cls: "li", href: "#/pg/" + pg.handle }, avatar(pg), h("span", { cls: "grow" }, h("b", { text: pg.name }), h("div", { cls: "last", text: (pg.category || "Page") + " · " + pg.followers + " follower" + (pg.followers === 1 ? "" : "s") })), pg.closed && h("span", { cls: "tag", text: "Closed" }));
  async function pagesPage() {
    if (!me) return needLogin("Please log in to see Pages.");
    let d; try { d = await api("/api/s/pages"); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const q = h("input", { type: "search", placeholder: "Search Pages", autocapitalize: "none" });
    const disc = h("div", { cls: "list" });
    const paint = list => disc.replaceChildren(...(list.length ? list.map(pageRow) : [h("p", { cls: "muted", text: "No Pages found." })]));
    paint(d.discover);
    let t = null; q.oninput = () => { clearTimeout(t); t = setTimeout(async () => paint((await api("/api/s/pages?q=" + encodeURIComponent(q.value)).catch(() => d)).discover), 300); };
    show(h("div", { cls: "row", style: "margin:14px 0 4px" }, h("h1", { cls: "grow", style: "margin:0", text: "Pages" }), h("a", { cls: "sbtn main", href: "#/pages/new" }, "＋ Create a Page")),
      h("p", { cls: "muted", text: "Pages are for a station, a route, a cause, volunteers or an organisation. Follow a Page to see its posts in your Following feed." }),
      d.mine.length > 0 && h("h2", { text: "My Pages" }), d.mine.length > 0 && h("div", { cls: "list" }, d.mine.map(pageRow)),
      d.following.length > 0 && h("h2", { text: "Pages I follow" }), d.following.length > 0 && h("div", { cls: "list" }, d.following.map(pageRow)),
      h("h2", { text: "Discover Pages" }), q, disc);
  }
  async function pageForm(handle) {
    if (!me) return needLogin();
    let pg = null, cats = [];
    try { const d = await api("/api/s/pages"); cats = d.categories; if (handle) pg = d.mine.find(x => x.handle === handle); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    if (handle && !pg) return show(h("p", { cls: "empty", text: "Only the Page's owner can change it." }));
    const m = msgBox(), pics = {};
    const picBtn = (k, label, max) => photoPicker(async fl => { say(m, "Preparing photo…", true); try { pics[k] = await uploadPhoto(fl, max); say(m, "Photo ready. Tap Save.", true); } catch (e) { say(m, e.message); } }, label);
    const f = h("form", { cls: "card" }, h("h1", { text: pg ? "Edit Page" : "Create a Page" }),
      h("div", {}, h("label", { for: "pn", text: "Page name" }), h("input", { id: "pn", name: "name", maxlength: 60, value: pg ? pg.name : "", placeholder: "for example Dadar Queue Volunteers", required: true })),
      !pg && h("div", {}, h("label", { for: "ph", text: "Page address" }), h("input", { id: "ph", name: "handle", maxlength: 30, autocapitalize: "none", placeholder: "for example dadar_queue", required: true }),
        h("small", { cls: "muted", text: "3 to 30 small English letters, numbers, _ or . It cannot be changed later." })),
      h("div", {}, h("label", { for: "pc", text: "Category" }), h("select", { id: "pc", name: "category" }, cats.map(c => h("option", { value: c }, c)))),
      h("div", {}, h("label", { for: "pa", text: "About (optional)" }), h("textarea", { id: "pa", name: "about", maxlength: 1000, rows: 3 })),
      h("div", { cls: "row", style: "flex-wrap:wrap" }, picBtn("avatar", "📷 Page photo", 512), picBtn("cover", "🖼 Cover photo", 1600)),
      h("button", { cls: "btn" }, pg ? "Save" : "Create Page"), m);
    if (pg) { f.category.value = pg.category; f.about.value = pg.about; } else f.handle.oninput = () => { f.handle.value = f.handle.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""); };
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Please wait…", true);
      const body = { name: f.name.value, category: f.category.value, about: f.about.value, ...pics };
      try { if (pg) { await api("/api/s/pages/" + pg.handle, { body }); go("#/pg/" + pg.handle); } else { const r = await api("/api/s/pages", { body: { ...body, handle: f.handle.value } }); go("#/pg/" + r.handle); } }
      catch (err) { say(m, err.message); }
    };
    const parts = [f];
    if (pg) {
      const del = h("button", { cls: "sbtn", type: "button" }, "Delete this Page");
      del.onclick = async () => { if (!confirm("Delete the Page " + pg.name + " and all its posts forever?")) return; try { await api("/api/s/pages/" + pg.handle, { body: { delete: true } }); go("#/pages"); } catch (e) { alertNote(e.message); } };
      parts.push(h("div", { cls: "card" }, h("label", { text: "Delete Page" }), h("p", { cls: "muted", text: "This removes the Page and all its posts. It cannot be undone." }), del));
    }
    show(...parts);
  }
  async function pageView(handle) {
    if (!me) { try { sessionStorage.setItem("qi_after_login", "#/pg/" + handle); } catch {} return needLogin("Please log in or create a free account to see this Page."); }
    let d; try { d = await api("/api/s/pages/" + encodeURIComponent(handle)); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const pg = d.page, btns = h("div", { cls: "btns" });
    if (pg.mine) btns.append(h("a", { cls: "sbtn dark", href: `#/pg/${pg.handle}/edit` }, "Edit Page"), !pg.closed && h("a", { cls: "sbtn", href: "#/e/new/" + pg.handle }, "📅 Create event"));
    else {
      const fb = h("button", { cls: "sbtn " + (pg.following ? "" : "main") }, pg.following ? "Following ✓" : "Follow");
      fb.onclick = async () => { try { await api(`/api/s/pages/${pg.handle}/follow`, { body: { follow: !pg.following } }); route(); } catch (e) { alertNote(e.message); } };
      btns.append(fb);
      menu(btns, [["Report Page", () => report("page", pg.id)]]);
    }
    btns.append(h("a", { cls: "sbtn", href: "#/shorts/pg/" + pg.handle }, "📱 Shorts"));
    if (mediaOn()) btns.append(h("a", { cls: "sbtn", href: "#/watch/pg/" + pg.handle }, "▶ Videos"));
    const link = location.origin + "/community#/pg/" + pg.handle;
    btns.append(h("button", { cls: "sbtn", type: "button", onclick: () => navigator.share ? navigator.share({ title: pg.name, url: link }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent(pg.name + " on Q India Community: " + link), "_blank") }, "↗ Share"));
    const head = h("div", { cls: "card prof pg" }, pg.cover ? h("img", { cls: "cover", src: pg.cover, alt: "" }) : h("div", { cls: "cover" }), avatar(pg, "big"),
      h("h1", { text: pg.name }), h("div", { cls: "muted", text: (pg.category || "Page") + " · @" + pg.handle + " · " + pg.followers + " follower" + (pg.followers === 1 ? "" : "s") }),
      pg.closed && h("p", { cls: "note", text: "The site owner closed this Page for breaking the rules. Only you can see it." }),
      pg.about && h("p", { cls: "bio" }, richText(pg.about)), btns);
    const list = h("div");
    list.append(...d.posts.map(p => postCard(p)));
    if (!d.posts.length) list.append(h("p", { cls: "empty", text: pg.mine ? "Write the Page's first post above." : "No posts yet." }));
    if (d.more) { const b = h("button", { cls: "sbtn loadmore" }, "Show more"); b.onclick = () => { b.remove(); loadMore(list, x => `/api/s/pages/${pg.handle}?before=${x}`, r => r.posts.map(p => postCard(p)), h("span"), Math.min(...d.posts.map(p => p.id))); }; list.append(b); }
    show(head, pg.mine && !pg.closed && composer(p => { list.querySelector(".empty")?.remove(); list.prepend(postCard(p)); }, pg), list);
  }

  // ---------- Watch (like YouTube): videos, channels, views ----------
  const dur = s => { s = Math.round(s || 0); const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, "0"); return hh ? hh + ":" + String(mm).padStart(2, "0") + ":" + ss : mm + ":" + ss; };
  const views = n => (n >= 100000 ? (n / 100000).toFixed(1).replace(/\.0$/, "") + " lakh" : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K" : String(n || 0)) + " view" + (n === 1 ? "" : "s");
  const titleOf = v => { const t = (v.text || "").replace(/https?:\/\/\S+/g, "").split("\n").map(x => x.trim()).find(Boolean) || ""; return t ? ([...t].length > 90 ? [...t].slice(0, 90).join("") + "…" : t) : "Video by " + v.user.name; };
  const videoTile = v => h("a", { cls: "vt", href: "#/v/" + v.id },
    h("span", { cls: "thumb" }, liveTag(v), !v.video && v.fb && !v.yt ? h("span", { cls: "fbthumb", text: "f" }) : !v.video && v.yt ? h("img", { src: ytThumb(v.yt), alt: "", loading: "lazy" }) : v.poster ? h("img", { src: v.poster, alt: "", loading: "lazy" }) : h("video", { src: v.video + "#t=0.5", preload: "metadata", muted: true, playsinline: true }), v.duration > 0 && h("i", { text: dur(v.duration) })),
    h("span", { cls: "row", style: "align-items:flex-start" }, avatar(v.user, "sm"), h("span", { cls: "grow" }, h("b", { text: titleOf(v) }), h("small", { cls: "muted", text: v.user.name + " · " + views(v.views) + " · " + ago(v.created_at) }))));
  const watchTabs = on => h("div", { cls: "tabs" }, [["#/shorts", "Shorts", "shorts"], ["#/live", "🔴 Live", "live"], ["#/watch", "Latest", "latest"], ["#/watch/popular", "Popular", "popular"], me && ["#/watch/subs", "Subscriptions", "subs"]].filter(Boolean)
    .map(([href, label, k]) => h("a", { href, cls: on === k ? "on" : "" }, label)));
  async function watchPage(a, b) {
    const sort = a === "popular" || a === "subs" ? a : "latest";
    const chan = a === "u" ? "user=" + encodeURIComponent(b) : a === "pg" ? "page=" + encodeURIComponent(b) : "";
    const grid = h("div", { cls: "vgrid" });
    const title = chan ? h("div", { cls: "row", style: "margin:14px 0 6px" }, h("a", { cls: "sbtn", href: (a === "pg" ? "#/pg/" : "#/u/") + b }, "←"), h("h1", { style: "margin:0", text: "Videos" })) : null;
    show(title || h("h1", { text: "Watch" }), !chan && watchTabs(sort), !chan && me && h("p", {}, h("a", { cls: "sbtn main", href: "#/new" }, mediaOn() ? "＋ Upload a video" : "＋ Post a YouTube link")), grid);
    let skip = 0;
    const load = async () => {
      let d; try { d = await api(`/api/s/watch?${chan || "sort=" + sort}&skip=${skip}`); } catch (e) { return grid.append(h("p", { cls: "empty", text: e.message })); }
      grid.append(...d.videos.map(videoTile)); skip = d.next;
      if (!skip) grid.append(h("p", { cls: "empty", text: sort === "subs" ? "Videos from people and Pages you follow will show here." : "No videos yet." }));
      if (d.more) { const m = h("button", { cls: "sbtn loadmore" }, "Show more"); m.onclick = () => { m.remove(); load(); }; grid.after(m); }
    };
    await load();
  }
  async function videoPage(id) {
    let d; try { d = await api("/api/s/watch/" + id); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const v = d.video, ch = d.channel;
    if (v.live) return go("#/live/" + v.id); // a live stream opens with its live chat
    const player = !v.video && (v.yt || v.fb) ? playerOf(v, "player yt") : h("video", { cls: "player", src: v.video, poster: v.poster || null, controls: true, playsinline: true, autoplay: true, preload: "metadata" });
    let counted = false;
    if (!v.video) { counted = true; api(`/api/s/watch/${v.id}/view`, { body: {} }).catch(() => {}); } // a YouTube player cannot tell us when it plays
    player.onplay = () => { if (!counted) { counted = true; api(`/api/s/watch/${v.id}/view`, { body: {} }).catch(() => {}); } };
    const sub = !ch.mine && h("button", { cls: "sbtn " + (ch.subscribed ? "" : "dark") }, ch.subscribed ? "Subscribed ✓" : "Subscribe");
    if (sub) sub.onclick = async () => {
      if (!me) return needLogin("Please log in to subscribe.");
      try { await api(ch.page ? `/api/s/pages/${ch.username}/follow` : `/api/s/users/${ch.username}/follow`, { body: { follow: !ch.subscribed } }); ch.subscribed = !ch.subscribed; ch.subscribers += ch.subscribed ? 1 : -1;
        sub.textContent = ch.subscribed ? "Subscribed ✓" : "Subscribe"; sub.className = "sbtn " + (ch.subscribed ? "" : "dark"); subs.textContent = ch.subscribers + " subscriber" + (ch.subscribers === 1 ? "" : "s"); } catch (e) { alertNote(e.message); }
    };
    const subs = h("small", { cls: "muted", text: ch.subscribers + " subscriber" + (ch.subscribers === 1 ? "" : "s") });
    const like = h("button", { type: "button", cls: "sbtn" + (v.liked ? " main" : "") }, (v.liked ? "♥ " : "♡ ") + (v.likes || "") + " Like");
    like.onclick = async () => {
      if (!me) return needLogin("Please log in to like videos.");
      try { const r = await api(`/api/s/posts/${v.id}/like`, { body: { like: !v.liked } }); v.liked = r.liked; v.likes = r.likes; like.className = "sbtn" + (v.liked ? " main" : ""); like.textContent = (v.liked ? "♥ " : "♡ ") + (v.likes || "") + " Like"; } catch (e) { alertNote(e.message); }
    };
    const link = location.origin + "/community#/v/" + v.id;
    const desc = (v.text || "").trim();
    show(h("div", { cls: "watch" }, player),
      h("h1", { cls: "vtitle", text: titleOf(v) }), h("p", { cls: "muted", style: "margin:0", text: views(v.views) + " · " + ago(v.created_at) }),
      v.status === "pending" && h("p", { cls: "note", text: "Only you can see this until the site owner checks it." }),
      h("div", { cls: "row", style: "margin:10px 0;flex-wrap:wrap" }, h("a", { cls: "row who grow", href: (ch.page ? "#/watch/pg/" : "#/watch/u/") + ch.username }, avatar(ch), h("span", { cls: "grow" }, h("b", { text: ch.name }), subs)), sub),
      h("div", { cls: "row", style: "flex-wrap:wrap" }, like, h("a", { cls: "sbtn", href: "#/p/" + v.id }, "💬 " + (v.comments || "") + " Comments"),
        h("button", { cls: "sbtn", type: "button", onclick: () => navigator.share ? navigator.share({ title: titleOf(v), url: link }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent(titleOf(v) + " " + link), "_blank") }, "↗ Share"),
        !v.mine && h("button", { cls: "sbtn", type: "button", onclick: () => report("post", v.id) }, "⚑ Report")),
      desc && h("div", { cls: "card", style: "white-space:pre-wrap" }, richText(desc)),
      d.next.length > 0 && h("h2", { text: "Up next" }), h("div", { cls: "vgrid" }, d.next.map(videoTile)));
  }
  // A cover picture for a video, taken from the video on the phone (about a third of the way in).
  function posterOf(file) {
    return new Promise(ok => {
      const v = document.createElement("video"), url = URL.createObjectURL(file);
      v.muted = true; v.playsInline = true; v.preload = "auto";
      const done = b => { URL.revokeObjectURL(url); ok(b); };
      v.onloadeddata = () => { v.currentTime = Math.min(2, (v.duration || 3) / 3); };
      v.onseeked = () => {
        try {
          const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
          c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
          c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); c.toBlob(done, "image/jpeg", 0.8);
        } catch { done(null); }
      };
      v.onerror = () => done(null);
      setTimeout(() => done(null), 8000);
      v.src = url;
    });
  }

  // ---------- short videos and voice messages ----------
  // Short videos (Reels) up to 90 seconds / 40 MB; longer videos (Watch) up to 10 minutes / 100 MB.
  const VIDEO_MAX_MB = 40, VIDEO_MAX_S = 90, LONG_MAX_MB = 100, LONG_MAX_S = 600, VOICE_MAX_S = 120;
  // Sends a video or voice file, showing progress (videos can take a while on mobile data).
  function uploadAV(blob, kind, onProgress, long) {
    return new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open("POST", "/api/s/upload-av?kind=" + kind + (long ? "&long=1" : ""));
      x.setRequestHeader("content-type", "application/octet-stream");
      if (tok) x.setRequestHeader("authorization", "Bearer " + tok);
      if (onProgress) x.upload.onprogress = e => e.lengthComputable && onProgress(Math.round(100 * e.loaded / e.total));
      x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} x.status === 200 ? ok(d.id) : no(new Error(x.status === 413 ? "This file is too big. Please choose a shorter video (up to " + VIDEO_MAX_MB + " MB)." : d.error || "Could not send. Please try again.")); };
      x.onerror = () => no(new Error("No internet connection. Please try again."));
      x.send(blob);
    });
  }
  // Checks a video from the phone: size and length. Gives back its length in seconds.
  function checkVideo(file) {
    return new Promise((ok, no) => {
      const mb = Math.round(file.size / 1048576);
      if (file.size > LONG_MAX_MB * 1048576) return no(new Error("This video is " + mb + " MB. Please choose one up to " + LONG_MAX_MB + " MB (record in 720p or 480p to keep it small)."));
      const v = document.createElement("video"), url = URL.createObjectURL(file);
      v.preload = "metadata"; v.muted = true;
      v.onloadedmetadata = () => {
        const d = v.duration; URL.revokeObjectURL(url);
        if (d > LONG_MAX_S + 1) return no(new Error("This video is " + Math.round(d / 60) + " minutes long. Please choose one up to " + LONG_MAX_S / 60 + " minutes."));
        if (d <= VIDEO_MAX_S + 1 && file.size > VIDEO_MAX_MB * 1048576) return no(new Error("This short video is " + mb + " MB. Please choose one up to " + VIDEO_MAX_MB + " MB (record in 720p)."));
        ok(d);
      };
      v.onerror = () => { URL.revokeObjectURL(url); no(new Error("This video cannot be played in the browser. Please choose an MP4 video.")); };
      v.src = url;
    });
  }
  function videoPicker(onPick) {
    if (!mediaOn()) return null;
    const input = h("input", { type: "file", accept: "video/mp4,video/webm,video/quicktime,video/*", "aria-label": "Add a video" });
    input.onchange = () => { if (input.files[0]) onPick(input.files[0]); input.value = ""; };
    return h("label", { cls: "sbtn filebtn", title: "Add a short video" }, "🎬 Video", input);
  }
  const videoEl = (src, extra = {}) => h("video", { cls: "vid", src: src + "#t=0.1", controls: true, playsinline: true, preload: "metadata", ...extra });
  // 🎤 button for chats: tap to record, tap ✓ to send, ✕ to cancel. Stops by itself after 2 minutes.
  function voiceButton(onDone, onError) {
    if (!mediaOn()) return null;
    const wrap = h("span", { cls: "voice" });
    const mic = h("button", { type: "button", cls: "sbtn", "aria-label": "Record a voice message", title: "Voice message" }, "🎤");
    wrap.append(mic);
    if (!window.MediaRecorder || !navigator.mediaDevices) { mic.hidden = true; return wrap; }
    mic.onclick = async () => {
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch { return onError("Please allow the microphone to send a voice message."); }
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find(t => MediaRecorder.isTypeSupported(t)) || "";
      const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : {});
      const parts = []; let cancelled = false, secs = 0;
      const clockEl = h("b", { cls: "rec", text: "● 0:00" });
      const stopBtn = h("button", { type: "button", cls: "btn", "aria-label": "Send voice message" }, "✓");
      const cancelBtn = h("button", { type: "button", cls: "sbtn", "aria-label": "Cancel" }, "✕");
      const tick = setInterval(() => { secs++; clockEl.textContent = "● " + Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0"); if (secs >= VOICE_MAX_S) rec.stop(); }, 1000);
      rec.ondataavailable = e => e.data.size && parts.push(e.data);
      rec.onstop = () => {
        clearInterval(tick); stream.getTracks().forEach(t => t.stop()); wrap.replaceChildren(mic);
        if (!cancelled && parts.length && secs >= 1) onDone(new Blob(parts, { type: rec.mimeType || type }));
      };
      stopBtn.onclick = () => rec.stop();
      cancelBtn.onclick = () => { cancelled = true; rec.stop(); };
      wrap.replaceChildren(cancelBtn, clockEl, stopBtn);
      rec.start(1000);
    };
    return wrap;
  }

  // ---------- Shorts (like YouTube Shorts): short vertical videos, one screen each, swipe up for the next ----------
  // Members paste the link of a short video they put on YouTube, Instagram or Facebook; it plays here through that
  // site's own player (no video is kept on our server). Short videos uploaded before the Community became text only still play.
  const YT_ID = /(?:youtube\.com\/(?:watch\?(?:\S*?&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/;
  const IG_ID = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reels?|p)\/([A-Za-z0-9_-]{5,40})/;
  const FB_VID = /(?:facebook\.com\/(?:[^\s\/?#]+\/videos\/|watch\/?\?v=|reel\/|video\.php\?v=)|fb\.watch\/)/;
  const shortLinkKind = s => YT_ID.test(s) ? "YouTube" : IG_ID.test(s) ? "Instagram" : FB_VID.test(s) ? "Facebook" : "";
  // The player for one Short, made only when it is on screen (and removed when it leaves, which stops it).
  function shortPlayer(p) {
    const frame = (src, title, allow) => h("iframe", { src, title, allow, allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" });
    if (p.yt) return frame("https://www.youtube-nocookie.com/embed/" + p.yt + "?autoplay=1&mute=1&playsinline=1&loop=1&rel=0&playlist=" + p.yt, "YouTube Short", "autoplay; accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen");
    if (p.ig) return frame("https://www.instagram.com/reel/" + p.ig + "/embed/", "Instagram Reel", "autoplay; encrypted-media; picture-in-picture; fullscreen");
    if (p.fb) return frame("https://www.facebook.com/plugins/video.php?show_text=false&autoplay=1&mute=1&href=" + encodeURIComponent(p.fb), "Facebook Reel", "autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen");
    if (p.video) { const v = h("video", { src: p.video, playsinline: true, loop: true, muted: true, autoplay: true, controls: true, preload: "metadata", poster: p.poster || null }); v.play().catch(() => {}); return v; }
    return h("p", { cls: "muted", text: "This video cannot be shown." });
  }
  const shortLink = id => location.origin + "/community#/shorts/" + id;
  function shareShort(p) {
    const link = shortLink(p.id), text = (p.caption || "A Short on Q India Community").slice(0, 100);
    if (navigator.share) return navigator.share({ title: "Q India Community", text, url: link }).catch(() => {});
    window.open("https://wa.me/?text=" + encodeURIComponent(text + " " + link), "_blank", "noopener");
  }
  // Comments on a Short, in a sheet over the video (like YouTube).
  async function shortComments(p, countEl) {
    document.querySelector(".ssheet")?.remove();
    const list = h("div", { cls: "slist" }, h("p", { cls: "muted", text: "Loading…" }));
    const close = h("button", { type: "button", cls: "sbtn", "aria-label": "Close" }, "✕");
    const sheet = h("div", { cls: "ssheet", role: "dialog", "aria-label": "Comments" }, h("div", { cls: "row" }, h("b", { cls: "grow", text: "Comments" }), close), list);
    close.onclick = () => sheet.remove();
    const paint = d => list.replaceChildren(...(d.comments.length ? d.comments.map(c => h("div", { cls: "cm" }, h("a", { cls: "row who", href: "#/u/" + c.user.username }, avatar(c.user, "sm"), h("b", { text: c.user.name }), h("small", { cls: "muted", text: ago(c.created_at) })),
      h("div", { cls: "tx" }, richText(c.text)), c.status === "pending" && h("small", { cls: "muted", text: "Only you can see this for now." }))) : [h("p", { cls: "muted", text: "No comments yet. Be the first!" })]));
    if (me) {
      const ta = h("input", { name: "text", maxlength: 1000, placeholder: "Add a comment…", "aria-label": "Comment", autocomplete: "off" });
      const f = h("form", { cls: "row" }, ta, h("button", { cls: "btn" }, "Send"));
      f.onsubmit = async e => {
        e.preventDefault(); const t = ta.value.trim(); if (!t) return;
        try { await api(`/api/s/posts/${p.id}/comments`, { body: { text: t } }); ta.value = ""; const d = await api("/api/s/posts/" + p.id); paint(d); p.comments = d.post.comments; countEl.textContent = p.comments || ""; list.scrollTop = list.scrollHeight; } catch (err) { alertNote(err.message); }
      };
      sheet.append(f);
    } else sheet.append(h("p", { cls: "muted" }, h("a", { href: "#/login" }, "Log in"), " to comment."));
    document.body.append(sheet);
    try { paint(await api("/api/s/posts/" + p.id)); } catch (e) { list.replaceChildren(h("p", { cls: "msg bad", text: e.message })); }
  }
  // #/shorts (everyone) · #/shorts/<id> (start with this one) · #/shorts/u/<username> · #/shorts/pg/<handle> (one channel)
  async function shortsPage(start, chanKind, chanName) {
    const list = h("div", { cls: "reels shorts" });
    const chanQ = chanKind === "u" ? "&user=" + encodeURIComponent(chanName) : chanKind === "pg" ? "&page=" + encodeURIComponent(chanName) : "";
    const top = chanQ ? h("div", { cls: "row", style: "margin:8px 0" }, h("a", { cls: "sbtn", href: (chanKind === "pg" ? "#/pg/" : "#/u/") + chanName }, "←"), h("h1", { cls: "grow", style: "margin:0", text: "Shorts" }))
      : h("div", {}, watchTabs("shorts"));
    const add = me ? h("a", { cls: "sbtn main", href: "#/shorts/new" }, "＋ Add a Short") : h("a", { cls: "sbtn", href: "#/signup" }, "Join to add Shorts");
    show(top, h("p", { style: "margin:6px 0" }, add), list);
    const fit = () => { if (!view.contains(list)) return removeEventListener("resize", fit); list.style.height = Math.max(380, innerHeight - list.getBoundingClientRect().top - window.scrollY - document.getElementById("nav").offsetHeight - 8) + "px"; };
    fit(); addEventListener("resize", fit);
    const seen = new Set();
    const io = new IntersectionObserver(es => es.forEach(e => {
      const item = e.target, slot = item.querySelector(".sframe");
      if (e.isIntersecting) {
        if (!slot.firstChild) slot.append(shortPlayer(item._p));
        if (!item._viewed && item._p.status === "ok") { item._viewed = true; api(`/api/s/shorts/${item._p.id}/view`, { body: {} }).catch(() => {}); }
      } else slot.replaceChildren();
    }), { root: list, threshold: 0.6 });
    const item = p => {
      const slot = h("div", { cls: "sframe" });
      // Reaction: tap for 👍, hold (or tap 😊) to pick another feeling.
      const rcount = h("small", { text: p.likes || "" }), remo = h("span");
      const rpaint = () => { remo.textContent = p.reaction ? (REACT[p.reaction] || REACT.like)[0] : "👍"; rb.className = p.reaction ? "on" : ""; rcount.textContent = p.likes || ""; };
      const rb = h("button", { type: "button", "aria-label": "React" }, remo, rcount);
      const send = async (on, kind) => {
        if (!me) return needLogin("Please log in to react to Shorts.");
        try { Object.assign(p, await api(`/api/s/posts/${p.id}/like`, { body: { like: on, reaction: kind } })); rpaint(); } catch (e) { alertNote(e.message); }
      };
      const picker = () => {
        if (!me) return needLogin("Please log in to react to Shorts.");
        side.querySelector(".reacts")?.remove();
        const bar = h("div", { cls: "reacts", role: "menu" }, Object.entries(REACT).map(([k, [emo, label]]) => h("button", { type: "button", cls: p.reaction === k ? "on" : "", title: label, "aria-label": label, onclick: ev => { ev.stopPropagation(); bar.remove(); send(true, k); } }, emo)));
        side.append(bar); setTimeout(() => document.addEventListener("click", () => bar.remove(), { once: true }));
      };
      let press = null, held = false;
      rb.onpointerdown = () => { held = false; press = setTimeout(() => { held = true; picker(); }, 450); };
      rb.onpointerup = rb.onpointerleave = rb.onpointercancel = () => clearTimeout(press);
      rb.oncontextmenu = e => e.preventDefault();
      rb.onclick = e => { e.stopPropagation(); if (held) { held = false; return; } send(!p.reaction, p.reaction ? undefined : "like"); };
      const pk = h("button", { type: "button", cls: "rpk", "aria-label": "Choose a reaction" }, "😊");
      pk.onclick = e => { e.stopPropagation(); picker(); };
      const ccount = h("small", { text: p.comments || "" });
      const cb = h("button", { type: "button", "aria-label": "Comments" }, "💬", ccount);
      cb.onclick = () => shortComments(p, ccount);
      const sb = h("button", { type: "button", "aria-label": "Share" }, "↗", h("small", { text: "Share" }));
      sb.onclick = () => shareShort(p);
      // Next / previous: a finger on a video player moves the player, not the page, so these buttons always work.
      const nb = h("button", { type: "button", "aria-label": "Next video" }, "⌄", h("small", { text: "Next" }));
      nb.onclick = () => list.scrollBy({ top: list.clientHeight, behavior: "smooth" });
      const side = h("div", { cls: "side" }, rb, pk, cb, sb, nb);
      rpaint();
      const el = h("div", { cls: "reel short" }, slot);
      menu(side, [
        ["Copy link", () => navigator.clipboard && navigator.clipboard.writeText(shortLink(p.id)).then(() => alertNote("Link copied."))],
        ["Open as post", () => go("#/p/" + p.id)],
        p.mine && p.short && ["Edit", () => go("#/shorts/" + p.id + "/edit")],
        p.mine && ["Delete", async () => { if (!confirm("Delete this Short?")) return; try { await api(`/api/s/posts/${p.id}/delete`, { body: {} }); io.unobserve(el); el.remove(); } catch (e) { alertNote(e.message); } }],
        !p.mine && ["Report", () => report("post", p.id)],
      ]);
      let fol = null;
      if (!p.mine && (p.user.page || p.user.username !== (me && me.username))) {
        fol = h("button", { type: "button", cls: "sfol" + (p.following ? " on" : "") }, p.following ? "Following" : "Follow");
        fol.onclick = async () => {
          if (!me) return needLogin("Please log in to follow.");
          try { await api((p.user.page ? "/api/s/pages/" : "/api/s/users/") + p.user.username + "/follow", { body: { follow: !p.following } }); p.following = !p.following;
            list.querySelectorAll(".sfol").forEach(b => { const q = b.closest(".reel")._p; if (q.user.username === p.user.username && !!q.user.page === !!p.user.page) { q.following = p.following; b.textContent = p.following ? "Following" : "Follow"; b.className = "sfol" + (p.following ? " on" : ""); } });
          } catch (e) { alertNote(e.message); }
        };
      }
      const src = p.yt ? ["YouTube", "https://youtube.com/shorts/" + p.yt] : p.ig ? ["Instagram", "https://www.instagram.com/reel/" + p.ig + "/"] : p.fb ? ["Facebook", p.fb] : null;
      const cap = h("div", { cls: "cap" },
        h("div", { cls: "row" }, h("a", { href: (p.user.page ? "#/shorts/pg/" : "#/shorts/u/") + p.user.username, cls: "row who" }, avatar(p.user, "sm"), h("b", { text: p.user.name })), fol),
        p.caption && h("p", {}, richText(p.caption)),
        h("small", {}, views(p.views) + " · " + ago(p.created_at), src && " · ", src && h("a", { href: src[1], target: "_blank", rel: "noopener nofollow ugc" }, "Open in " + src[0])),
        p.status === "pending" && h("small", { cls: "swait", text: "Only you can see this until the site owner checks it." }));
      el.append(side, cap); el._p = p;
      io.observe(el);
      return el;
    };
    let before = 2 ** 53, busy = false, done = false, first = true;
    const more = async () => {
      if (busy || done) return; busy = true;
      try {
        const d = await api(`/api/s/shorts?before=${before}${chanQ}${first && start ? "&start=" + start : ""}`);
        first = false;
        d.posts.filter(p => !seen.has(p.id)).forEach(p => { seen.add(p.id); list.append(item(p)); });
        before = d.next; done = !d.more;
        if (!list.children.length) list.replaceWith(h("div", { cls: "empty" }, h("p", { text: chanQ ? "No Shorts here yet." : "No Shorts yet. Be the first to share a short video of a good queue!" }), me && h("a", { cls: "sbtn main", href: "#/shorts/new" }, "＋ Add a Short")));
      } catch (e) { alertNote(e.message); } finally { busy = false; }
    };
    list.onscroll = () => { if (list.scrollTop + list.clientHeight * 3 > list.scrollHeight) more(); };
    // Arrow keys on a computer.
    const keys = e => { if (!view.contains(list)) return removeEventListener("keydown", keys); if (/INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); list.scrollBy({ top: (e.key === "ArrowDown" ? 1 : -1) * list.clientHeight, behavior: "smooth" }); } };
    addEventListener("keydown", keys);
    await more();
  }
  // Add a Short (#/shorts/new, or #/shorts/new/<page handle> to post as a Page), or change my Short (#/shorts/<id>/edit).
  async function shortForm(editId, pageHandle) {
    if (!me) return needLogin("Please log in to add Shorts.");
    let old = null;
    if (editId) {
      try { old = (await api("/api/s/posts/" + editId)).post; } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
      if (!old.mine || !old.short) return show(h("p", { cls: "empty", text: "You can change only your own Shorts." }));
    }
    const oldLink = old ? ((old.text || "").match(/https?:\/\/\S+/) || [""])[0] : "";
    const oldCap = old ? (old.text || "").replace(/https?:\/\/\S+/g, "").trim() : "";
    const pages = !old && !pageHandle ? (await api("/api/s/pages").catch(() => ({ mine: [] }))).mine.filter(x => !x.closed) : [];
    const as = pages.length ? h("select", { name: "as", "aria-label": "Post as" }, h("option", { value: "" }, "Post as me (" + me.name + ")"), pages.map(x => h("option", { value: x.handle }, "Post as Page: " + x.name))) : null;
    const m = msgBox(), found = h("small", { cls: "muted" });
    const link = h("input", { name: "link", type: "url", required: true, maxlength: 500, value: oldLink, placeholder: "https://youtube.com/shorts/…", autocapitalize: "none" });
    const check = () => { const k = shortLinkKind(link.value); found.textContent = !link.value.trim() ? "" : k ? "✓ " + k + " video found" : "This does not look like a YouTube, Instagram or Facebook video link."; found.className = k || !link.value.trim() ? "muted" : "msg bad"; };
    link.oninput = check; check();
    const cap = h("textarea", { name: "caption", rows: 3, maxlength: 500, placeholder: "Caption (optional). For example: Perfect queue at Thane station this morning 👏 #QueueDiscipline" }, oldCap);
    const f = h("form", { cls: "card" }, h("h1", { text: old ? "Change your Short" : "📱 Add a Short" }),
      !old && h("ol", { cls: "steps" },
        h("li", {}, "Put your short vertical video (up to 60 seconds) on ", h("b", { text: "YouTube" }), " (in the app tap ＋, then ", h("b", { text: "Create a Short" }), "), ", h("b", { text: "Instagram" }), " (a Reel) or ", h("b", { text: "Facebook" }), " (a Reel). Make it Public."),
        h("li", {}, "In that app tap ", h("b", { text: "Share" }), ", then ", h("b", { text: "Copy link" }), "."),
        h("li", {}, "Paste the link here, add a caption and tap ", h("b", { text: "Post Short" }), ".")),
      h("label", {}, "Link of your short video", link), found,
      h("label", {}, "Caption", cap), writeHelp(cap, "post", 500), as,
      pageHandle && h("p", { cls: "muted", text: "You are posting as your Page @" + pageHandle + "." }),
      h("p", { cls: "muted", text: "The video stays on YouTube, Instagram or Facebook; Qindia only shows it. Share only your own videos. Follow the Rules: no faces of strangers without consent, no fights, accidents or anything unsafe." }),
      h("div", { cls: "row" }, h("button", { cls: "btn" }, old ? "Save" : "Post Short"), h("a", { cls: "sbtn", href: old ? "#/shorts/" + old.id : "#/shorts" }, "Cancel")), m);
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Please wait…", true);
      try {
        const body = { link: link.value, caption: cap.value, page: pageHandle || (as && as.value) || undefined };
        const d = await api(old ? "/api/s/shorts/" + old.id : "/api/s/shorts", { body });
        go("#/shorts/" + d.post.id);
      } catch (err) { say(m, err.message); }
    };
    show(f);
  }
  // The old Reels address opens Shorts.
  const reelsPage = () => go("#/shorts");

  // ---------- Status / Stories (disappear after 24 hours) ----------
  const BG = ["#1d3557", "#e85d04", "#2a9d8f", "#6a4c93", "#c1121f", "#264653"];
  let storyTimer = null;
  // ---------- Live (a stream on YouTube or Facebook, watched here with a live chat; no video passes through our server) ----------
  // "🔴 Live now" strip at the top of the feed; empty (and hidden) when nobody is live.
  function liveBar() {
    const bar = h("div", { cls: "livebar", hidden: true });
    api("/api/s/live").then(d => {
      if (!d.live.length) return;
      bar.replaceChildren(h("b", { text: "🔴 Live now" }), ...d.live.slice(0, 10).map(v => h("a", { cls: "livechip", href: "#/live/" + v.id }, avatar(v.user, "sm"), h("span", { text: [...v.user.name].slice(0, 16).join("") }))));
      bar.hidden = false;
    }).catch(() => {});
    return bar;
  }
  async function livesPage() {
    const grid = h("div", { cls: "vgrid" });
    show(h("h1", { text: "Watch" }), watchTabs("live"), me && h("p", {}, h("a", { cls: "sbtn main", href: "#/live/new" }, "🔴 Go live")), grid);
    let d; try { d = await api("/api/s/live"); } catch (e) { return grid.append(h("p", { cls: "empty", text: e.message })); }
    grid.append(...(d.live.length ? d.live.map(videoTile) : [h("p", { cls: "empty", text: "Nobody is live right now. Go live from the YouTube or Facebook app, then share the link here." })]));
  }
  function goLivePage(pageHandle) {
    if (!me) return needLogin("Please log in to go live.");
    const m = msgBox();
    const f = h("form", { cls: "card" }, h("h1", { text: "🔴 Go live" }),
      h("ol", { cls: "steps" },
        h("li", {}, "Start a live stream in the ", h("b", { text: "YouTube" }), " app (tap ＋, then ", h("b", { text: "Go live" }), ") or the ", h("b", { text: "Facebook" }), " app (tap ", h("b", { text: "Live" }), ")."),
        h("li", {}, "In that app tap ", h("b", { text: "Share" }), ", then ", h("b", { text: "Copy link" }), "."),
        h("li", {}, "Paste the link here and tap ", h("b", { text: "Go live" }), ". Your followers get an alert, and everyone can watch here with a live chat.")),
      h("label", {}, "Title", h("input", { name: "title", maxlength: 120, required: true, placeholder: "For example: Morning queue at Dadar station" })),
      h("label", {}, "Link of your live stream", h("input", { name: "link", type: "url", required: true, placeholder: "https://youtube.com/live/…  or  https://facebook.com/…" })),
      pageHandle && h("p", { cls: "muted", text: "You are going live as your Page @" + pageHandle + "." }),
      h("p", { cls: "muted", text: "The video stays on YouTube or Facebook; Qindia only shows it. Follow the Rules: no faces of strangers without consent, no fights or accidents." }),
      h("button", { cls: "btn" }, "Go live"), m);
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Please wait…", true);
      try { const d = await api("/api/s/live", { body: { title: f.title.value, link: f.link.value, page: pageHandle || undefined } }); go("#/live/" + d.post.id); }
      catch (err) { say(m, err.message); }
    };
    show(f);
  }
  async function livePage(id) {
    let d; try { d = await api("/api/s/watch/" + id); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const v = d.video, ch = d.channel;
    api(`/api/s/watch/${v.id}/view`, { body: {} }).catch(() => {});
    const state = h("p", { cls: "muted", style: "margin:0" });
    const setLive = on => { v.live = on; state.replaceChildren(on ? h("span", { cls: "livetag", text: "🔴 LIVE" }) : "Live ended · " + ago(v.created_at), " ", views(v.views)); };
    setLive(!!v.live);
    const chat = h("div", { cls: "livechat", "aria-live": "polite" });
    let last = 0;
    const line1 = c => h("div", { cls: "lc" }, h("a", { href: "#/u/" + c.user.username, text: c.user.name }), " ", richText(c.text));
    const pull = async () => {
      try {
        const r = await api(`/api/s/live/${id}/chat?after=${last}`);
        const near = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
        r.chat.forEach(c => { last = Math.max(last, c.id); chat.append(line1(c)); });
        if (!chat.children.length) chat.append(h("p", { cls: "muted lc-empty", text: "No messages yet. Say hello!" }));
        else chat.querySelector(".lc-empty")?.remove();
        if (near) chat.scrollTop = chat.scrollHeight;
        if (v.live !== r.live) setLive(r.live);
      } catch {}
    };
    let form;
    if (me) {
      const ta = h("input", { name: "text", maxlength: 300, placeholder: "Say something…", "aria-label": "Live chat message", autocomplete: "off" });
      form = h("form", { cls: "row lc-form" }, ta, h("button", { cls: "btn" }, "Send"));
      form.onsubmit = async e => { e.preventDefault(); const t = ta.value.trim(); if (!t) return; ta.value = ""; try { await api(`/api/s/posts/${id}/comments`, { body: { text: t } }); await pull(); } catch (err) { alertNote(err.message); } };
    } else form = h("p", { cls: "muted" }, h("a", { href: "#/login" }, "Log in"), " to chat.");
    const end = v.mine && v.live && h("button", { cls: "sbtn", type: "button", onclick: async () => { if (!confirm("End your live here? (Also stop it in the YouTube or Facebook app.)")) return; try { await api(`/api/s/live/${id}/end`, { body: {} }); setLive(false); end.remove(); } catch (e) { alertNote(e.message); } } }, "■ End live");
    const link = location.origin + "/community#/live/" + id;
    show(h("div", { cls: "watch" }, playerOf(v, "player yt")),
      h("h1", { cls: "vtitle", text: titleOf(v).replace(/^🔴 LIVE:\s*/, "") }), state,
      v.status === "pending" && h("p", { cls: "note", text: "Only you can see this until the site owner checks it." }),
      h("div", { cls: "row", style: "margin:10px 0;flex-wrap:wrap" }, h("a", { cls: "row who grow", href: (ch.page ? "#/pg/" : "#/u/") + ch.username }, avatar(ch), h("span", { cls: "grow" }, h("b", { text: ch.name }), h("small", { cls: "muted", text: ch.subscribers + " follower" + (ch.subscribers === 1 ? "" : "s") })))),
      h("div", { cls: "row", style: "flex-wrap:wrap" },
        h("button", { cls: "sbtn", type: "button", onclick: () => navigator.share ? navigator.share({ title: titleOf(v), url: link }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent(titleOf(v) + " " + link), "_blank") }, "↗ Share"),
        v.fb && h("a", { cls: "sbtn", href: v.fb, target: "_blank", rel: "noopener nofollow" }, "Open on Facebook"), end,
        !v.mine && h("button", { cls: "sbtn", type: "button", onclick: () => report("post", v.id) }, "⚑ Report")),
      h("h2", { text: "Live chat" }), chat, form);
    await pull();
    const timer = setInterval(() => { if (!chat.isConnected) return clearInterval(timer); if (!document.hidden) pull(); }, 4000);
  }

  function storyBar() {
    const bar = h("div", { cls: "stories", "aria-label": "Status updates" });
    api("/api/s/stories").then(d => {
      const mineP = d.people.find(p => p.me);
      const st = (href, ringCls, face, label) => h("a", { cls: "st", href }, h("span", { cls: "ring " + ringCls }, face), h("small", { text: label }));
      bar.append(st(mineP ? "#/status/" + me.username : "#/status/new", mineP ? "seen" : "add", avatar(me), "My status"));
      if (mineP) bar.append(st("#/status/new", "add", h("span", { cls: "av plus", "aria-hidden": "true", text: "＋" }), "Add"));
      d.people.filter(p => !p.me).forEach(p => bar.append(st("#/status/" + p.user.username, p.unseen ? "" : "seen", avatar(p.user), [...p.user.name].slice(0, 10).join(""))));
    }).catch(() => bar.remove());
    return bar;
  }
  async function storyPage(username) {
    if (!me) return needLogin("Please log in to see status updates.");
    let d; try { d = await api("/api/s/stories"); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const order = d.people;
    let pi = order.findIndex(p => p.user.username === username);
    if (pi < 0) { go("#/"); return setTimeout(() => alertNote("This status is no longer available."), 300); }
    let si = Math.max(0, order[pi].stories.findIndex(s => !s.seen));
    if (order[pi].me) si = 0;
    const bars = h("div", { cls: "sv-bars" }), body = h("div", { cls: "sv-body" }), head = h("div", { cls: "sv-head" }), foot = h("div", { cls: "sv-foot" });
    const box = h("div", { cls: "sv", role: "dialog", "aria-label": "Status" }, bars, head, body, foot);
    let paused = false, left = 0, startAt = 0, fill = null;
    const close = () => { clearTimeout(storyTimer); go("#/"); };
    function next() { const p = order[pi]; if (si < p.stories.length - 1) si++; else if (pi < order.length - 1) { pi++; si = 0; } else return close(); draw(); }
    function prev() { if (si > 0) si--; else if (pi > 0) { pi--; si = 0; } draw(); }
    function run(ms) { clearTimeout(storyTimer); left = ms; startAt = Date.now(); storyTimer = setTimeout(next, ms); if (fill) { fill.style.transition = "none"; fill.style.width = (100 * (1 - ms / 5500)) + "%"; requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.transition = "width " + ms + "ms linear"; fill.style.width = "100%"; })); } }
    function pause() { if (paused) return; paused = true; clearTimeout(storyTimer); left -= Date.now() - startAt; if (fill) { fill.style.width = getComputedStyle(fill).width; fill.style.transition = "none"; } }
    function resume() { if (!paused) return; paused = false; run(Math.max(300, left)); }
    function draw() {
      const p = order[pi], s = p.stories[si];
      bars.replaceChildren(...p.stories.map((x, i) => h("span", {}, h("i", { style: "width:" + (i < si ? 100 : 0) + "%" }))));
      fill = bars.children[si].firstChild;
      head.replaceChildren(h("a", { cls: "row who grow", href: "#/u/" + p.user.username }, avatar(p.user, "sm"), h("span", { cls: "grow" }, h("b", { text: p.me ? "My status" : p.user.name }), h("small", { text: ago(s.at) }))),
        menu(null, [p.me ? ["Delete this status", async () => { if (!confirm("Delete this status?")) return; try { await api(`/api/s/stories/${s.id}/delete`, { body: {} }); p.stories.splice(si, 1); if (!p.stories.length) return close(); si = Math.min(si, p.stories.length - 1); draw(); } catch (e) { alertNote(e.message); } }]
          : ["Report this status", () => { pause(); report("story", s.id); }]]),
        h("button", { cls: "sv-x", type: "button", "aria-label": "Close", onclick: close }, "✕"));
      body.replaceChildren();
      body.style.background = s.photo ? "#000" : BG[s.bg] || BG[0];
      if (s.photo) body.append(h("img", { src: s.photo, alt: s.text || "Status photo" }), s.text && h("p", { cls: "sv-cap", text: s.text }));
      else body.append(h("p", { cls: "sv-text" }, richText(s.text)));
      foot.replaceChildren();
      if (p.me) {
        const vb = h("button", { type: "button", cls: "sbtn" }, s.status === "pending" ? "Waiting for a check; only you can see it" : "👁 " + (s.views || 0) + " view" + (s.views === 1 ? "" : "s"));
        vb.onclick = async () => {
          pause();
          const r = await api(`/api/s/stories/${s.id}/viewers`).catch(() => ({ viewers: [] }));
          foot.replaceChildren(h("div", { cls: "sv-viewers" }, h("b", { text: "Viewed by" }), r.viewers.length ? r.viewers.map(v => h("div", { cls: "row" }, avatar(v, "sm"), h("span", { cls: "grow", text: v.name }), h("small", { text: ago(v.at) }))) : h("p", { text: "No views yet." }),
            h("button", { type: "button", cls: "sbtn", onclick: () => { draw(); } }, "Close")));
        };
        foot.append(vb);
      } else {
        const inp = h("input", { placeholder: "Reply to " + p.user.name + "…", maxlength: 1500, "aria-label": "Reply" });
        const f = h("form", { cls: "row" }, inp, h("button", { cls: "btn", "aria-label": "Send" }, "➤"));
        inp.onfocus = pause;
        f.onsubmit = async e => {
          e.preventDefault(); const t = inp.value.trim(); if (!t) return;
          try { await api("/api/s/chats/" + encodeURIComponent(p.user.username), { body: { text: "↩ Reply to your status" + (s.text ? " “" + [...s.text].slice(0, 80).join("") + "”" : "") + ":\n" + t } }); inp.value = ""; inp.blur(); alertNote("Reply sent privately."); resume(); }
          catch (er) { alertNote(er.message); }
        };
        foot.append(f);
        if (!s.seen) { s.seen = true; api(`/api/s/stories/${s.id}/view`, { body: {} }).catch(() => {}); }
      }
      paused = false; run(s.photo ? 6000 : 5500);
    }
    body.onclick = e => { if (paused) return resume(); (e.clientX - box.getBoundingClientRect().left < box.clientWidth / 3 ? prev : next)(); };
    body.onpointerdown = () => { body._t = setTimeout(pause, 250); };
    body.onpointerup = () => { clearTimeout(body._t); };
    show(box); draw();
  }
  function storyComposer() {
    if (!me) return needLogin();
    const m = msgBox(); let photo = null, file = null, bg = 0;
    const ta = h("textarea", { name: "text", maxlength: 700, placeholder: "Type a status…", "aria-label": "Status text" });
    const stage = h("div", { cls: "st-stage" }, ta);
    const paint = () => { stage.style.background = file ? "#000" : BG[bg]; ta.placeholder = file ? "Add a caption…" : "Type a status…"; stage.classList.toggle("photo", !!file); };
    const colour = h("button", { type: "button", cls: "sbtn", onclick: () => { bg = (bg + 1) % BG.length; paint(); } }, "🎨 Colour");
    const pick = photoPicker(fl => { file = fl; photo = null; stage.querySelector("img")?.remove(); stage.prepend(h("img", { src: URL.createObjectURL(fl), alt: "" })); colour.hidden = true; paint(); });
    const f = h("form", { cls: "card" }, h("h1", { text: "New status" }),
      h("p", { cls: "muted", text: "Your followers see it at the top of their feed for 24 hours, then it disappears." }),
      stage, h("div", { cls: "row" }, pick, colour), writeHelp(ta, "status", 700), h("button", { cls: "btn" }, "Share status"), m);
    f.onsubmit = async e => {
      e.preventDefault();
      if (!ta.value.trim() && !file) return say(m, mediaOn() ? "Type something or choose a photo." : "Type something first.");
      say(m, "Please wait…", true);
      try {
        if (file && !photo) photo = await uploadPhoto(file);
        const r = await api("/api/s/stories", { body: { text: ta.value, photo, bg } });
        go("#/"); if (r.status === "pending") setTimeout(() => alertNote("Your photo status will appear after a quick check by the site owner."), 300);
      } catch (err) { say(m, err.message); }
    };
    paint(); show(f); ta.focus();
  }

  // ---------- group chats ----------
  const chatTabs = on => h("div", { cls: "tabs" }, h("a", { href: "#/chats", cls: on === "chats" ? "on" : "" }, "Chats"), h("a", { href: "#/groups", cls: on === "groups" ? "on" : "" }, "Groups"));
  async function groupsPage() {
    if (!me) return needLogin("Please log in to see your groups.");
    let d; try { d = await api("/api/s/groups"); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    show(h("h1", { text: "Messages" }), chatTabs("groups"),
      h("p", {}, h("a", { cls: "sbtn main", href: "#/g/new" }, "＋ New group")),
      h("div", { cls: "list" }, d.groups.length ? d.groups.map(g => h("a", { cls: "li" + (g.unread ? " unread" : ""), href: "#/g/" + g.id }, avatar(g),
        h("span", { cls: "grow" }, h("span", { cls: "row" }, h("b", { cls: "grow", text: g.name }), g.closed && h("span", { cls: "tag", text: "Closed" }), h("small", { cls: "muted", text: ago(g.at) })), h("div", { cls: "last", text: g.last })),
        g.unread && h("span", { cls: "dot" }))) : h("div", { cls: "empty" }, h("p", { text: "No groups yet. Make one for your station, your train or your friends." }))));
  }
  // Pick people who follow me (only they can be added to a group).
  async function followerPicker(skip = new Set()) {
    const r = await api(`/api/s/users/${encodeURIComponent(me.username)}/followers`).catch(() => ({ users: [] }));
    const users = r.users.filter(u => !skip.has(u.username));
    const q = h("input", { type: "search", placeholder: "Search your followers", autocapitalize: "none" });
    const list = h("div", { cls: "pick" }, users.length ? users.map(u => h("label", { cls: "tick row" }, h("input", { type: "checkbox", value: u.username }), avatar(u, "sm"), h("span", { cls: "grow" }, h("b", { text: u.name }), " ", h("small", { cls: "muted", text: "@" + u.username }))))
      : h("p", { cls: "muted", text: skip.size ? "All your followers are already in this group." : "Nobody follows you yet. You can make the group and share its invite link." }));
    q.oninput = () => { const s = q.value.toLowerCase(); list.querySelectorAll("label").forEach(l => { l.hidden = !l.textContent.toLowerCase().includes(s); }); };
    return { node: h("div", {}, users.length > 8 && q, list), chosen: () => [...list.querySelectorAll("input:checked")].map(i => i.value) };
  }
  async function newGroupPage() {
    if (!me) return needLogin();
    const m = msgBox(); let photo;
    const pic = h("div", { cls: "row" }, avatar({ name: "＋" }, "big"));
    const pick = await followerPicker();
    const f = h("form", { cls: "card" }, h("h1", { text: "New group" }),
      h("div", { cls: "row" }, pic, photoPicker(async fl => { say(m, "Preparing photo…", true); try { photo = await uploadPhoto(fl, 512); pic.replaceChildren(h("img", { cls: "av big", src: URL.createObjectURL(fl), alt: "" })); say(m, "", true); } catch (e) { say(m, e.message); } }, "📷 Group photo")),
      h("div", {}, h("label", { for: "gn", text: "Group name" }), h("input", { id: "gn", name: "name", maxlength: 60, placeholder: "for example Dadar 8:15 local", required: true })),
      h("div", {}, h("label", { for: "ga", text: "About (optional)" }), h("textarea", { id: "ga", name: "about", maxlength: 500, rows: 2 })),
      h("div", {}, h("label", { text: "Add people" }), h("p", { cls: "muted", text: "You can add people who follow you. Anyone else can join with the group's invite link." }), pick.node),
      h("button", { cls: "btn" }, "Create group"), m);
    f.onsubmit = async e => {
      e.preventDefault(); say(m, "Please wait…", true);
      try { const r = await api("/api/s/groups", { body: { name: f.name.value, about: f.about.value, avatar: photo, members: pick.chosen() } }); go("#/g/" + r.id); }
      catch (err) { say(m, err.message); }
    };
    show(f);
  }
  async function groupPage(id) {
    if (!me) return needLogin("Please log in to see your groups.");
    let d; try { d = await api("/api/s/groups/" + id); } catch (e) { return show(h("p", { cls: "empty" }, e.message, h("br"), h("a", { cls: "sbtn", href: "#/groups" }, "My groups"))); }
    const g = d.group, box = h("div", { cls: "msgs" });
    let lastId = 0, lastDay = "";
    const add = x => {
      const day = new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
      if (day !== lastDay) { box.append(h("div", { cls: "day", text: day })); lastDay = day; }
      lastId = Math.max(lastId, x.id);
      if (x.info) return box.append(h("div", { cls: "day info", text: x.text }));
      const b = h("div", { cls: "bubble" + (x.mine ? " me" : "") }, !x.mine && x.user && h("a", { cls: "from", href: "#/u/" + x.user.username, text: x.user.name }),
        x.photo && h("img", { src: x.photo, alt: "Photo", loading: "lazy" }), x.audio && h("audio", { src: x.audio, controls: true, preload: "none" }), x.text && richText(x.text), h("small", { text: clock(x.at) }));
      const opts = [(x.mine || g.admin) && ["Delete for everyone", async () => { try { await api(`/api/s/group-messages/${x.id}/delete`, { body: {} }); b.remove(); } catch (er) { alertNote(er.message); } }],
        !x.mine && ["Report message", () => report("groupmsg", x.id)]].filter(Boolean);
      let press = null;
      b.oncontextmenu = e => e.preventDefault();
      const open = () => { const mm = menu(null, opts); b.append(mm); mm.querySelector("button").click(); };
      b.onpointerdown = () => { press = setTimeout(open, 600); };
      b.onpointerup = b.onpointerleave = () => clearTimeout(press);
      b.ondblclick = open;
      box.append(b);
    };
    d.messages.forEach(add); badges();
    const m = msgBox(), notes = h("div");
    const setCannot = why => notes.replaceChildren(...(why ? [h("p", { cls: "note", text: why })] : []));
    setCannot(d.cannot);
    const ta = h("textarea", { name: "text", rows: 1, maxlength: 2000, placeholder: "Message", "aria-label": "Message" });
    let sending = false;
    const send = async (text, photo, audio) => {
      if (sending) return; sending = true;
      try { await api(`/api/s/groups/${id}/messages`, { body: { text, photo, audio } }); say(m, "", true); await poll(); }
      catch (e) { say(m, e.message); } finally { sending = false; }
    };
    const voice = voiceButton(async blob => { say(m, "Sending voice message…", true); try { const aid = await uploadAV(blob, "audio"); await send("", null, aid); } catch (e) { say(m, e.message); } }, t => say(m, t));
    const f = h("form", {}, photoPicker(async fl => { say(m, "Sending photo…", true); try { const pid = await uploadPhoto(fl); await send("", pid); } catch (e) { say(m, e.message); } }, "📷"), voice, ta, h("button", { cls: "btn", "aria-label": "Send" }, "➤"));
    f.onsubmit = e => { e.preventDefault(); const t = ta.value.trim(); if (!t) return; ta.value = ""; send(t); };
    ta.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); f.requestSubmit(); } };
    const head = h("div", { cls: "head" }, h("a", { href: "#/groups", cls: "sbtn", "aria-label": "Back" }, "←"),
      h("a", { cls: "row who grow", href: `#/g/${id}/info` }, avatar(g), h("span", { cls: "grow" }, h("b", { text: g.name }), h("small", { text: g.members + " members · tap for group info" }))));
    show(h("div", { cls: "chat" }, head, notes, box, f, m), h("p", { cls: "muted", text: "Group messages are kept on the Qindia server. All members can see them. The site owner sees a message only if a member reports it. Never share passwords, OTPs or bank details." }));
    box.scrollTop = box.scrollHeight;
    async function poll() {
      const r = await api(`/api/s/groups/${id}?after=${lastId}`).catch(() => null);
      if (!r || !view.contains(box)) return;
      const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      r.messages.forEach(add); setCannot(r.cannot); g.admin = r.group.admin;
      if (r.messages.length && (near || r.messages.some(x => x.mine))) box.scrollTop = box.scrollHeight;
    }
    timer = setInterval(() => { if (!document.hidden) poll(); }, 3000);
  }
  async function groupInfoPage(id) {
    if (!me) return needLogin();
    let d; try { d = await api("/api/s/groups/" + id); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const g = d.group, act = async (path, body, msg) => { try { await api(path, { body }); if (msg) alertNote(msg); groupInfoPage(id); } catch (e) { alertNote(e.message); } };
    const parts = [h("p", {}, h("a", { cls: "sbtn", href: "#/g/" + id }, "← Back to chat")),
      h("div", { cls: "card prof" }, avatar(g, "big"), h("h1", { text: g.name }), h("div", { cls: "muted", text: "Group · " + g.members + " members" }), g.about && h("p", { cls: "bio" }, richText(g.about)))];
    if (g.invite) {
      const link = location.origin + "/community#/join/" + g.invite;
      parts.push(h("div", { cls: "card" }, h("label", { text: "Invite link" }), h("p", { cls: "muted", text: "Anyone with this link can join the group. Share it on WhatsApp or anywhere." }),
        h("p", { cls: "code", style: "font-size:14px", text: link }),
        h("div", { cls: "row", style: "flex-wrap:wrap" },
          h("button", { cls: "sbtn main", type: "button", onclick: () => navigator.share ? navigator.share({ title: "Join " + g.name + " on Q India Community", url: link }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent("Join my group " + g.name + " on Q India Community: " + link), "_blank") }, "Share link"),
          h("button", { cls: "sbtn", type: "button", onclick: () => navigator.clipboard && navigator.clipboard.writeText(link).then(() => alertNote("Link copied.")) }, "Copy"),
          g.admin && h("button", { cls: "sbtn", type: "button", onclick: () => confirm("Make a new link? The old link will stop working.") && act("/api/s/groups/" + id, { invite: "reset" }, "New link made.") }, "New link"),
          g.admin && h("button", { cls: "sbtn", type: "button", onclick: () => act("/api/s/groups/" + id, { invite: "off" }, "Invite link switched off.") }, "Switch off"))));
    } else if (g.admin) parts.push(h("div", { cls: "card" }, h("label", { text: "Invite link" }), h("p", { cls: "muted", text: "The invite link is off." }), h("button", { cls: "sbtn main", type: "button", onclick: () => act("/api/s/groups/" + id, { invite: "reset" }) }, "Switch on")));
    if (g.admin) {
      const m = msgBox(); let photo;
      const ef = h("form", { cls: "card" }, h("label", { text: "Edit group (admins)" }),
        h("input", { name: "name", maxlength: 60, value: g.name, required: true, "aria-label": "Group name" }),
        h("textarea", { name: "about", maxlength: 500, rows: 2, placeholder: "About the group", "aria-label": "About" }),
        h("div", { cls: "row" }, photoPicker(async fl => { say(m, "Preparing photo…", true); try { photo = await uploadPhoto(fl, 512); say(m, "Tap Save to keep this photo.", true); } catch (e) { say(m, e.message); } }, "📷 Group photo")),
        h("label", { cls: "tick" }, h("input", { type: "checkbox", name: "only" }), h("span", { text: "Only admins can send messages" })),
        h("button", { cls: "sbtn dark" }, "Save"), m);
      ef.about.value = g.about; ef.only.checked = g.onlyAdmins;
      ef.onsubmit = async e => { e.preventDefault(); const body = { name: ef.name.value, about: ef.about.value, onlyAdmins: ef.only.checked }; if (photo) body.avatar = photo; act("/api/s/groups/" + id, body, "Saved."); };
      const pick = await followerPicker(new Set(d.people.map(p => p.username)));
      const am = msgBox();
      const af = h("form", { cls: "card" }, h("label", { text: "Add people" }), pick.node, h("button", { cls: "sbtn main" }, "Add to group"), am);
      af.onsubmit = async e => { e.preventDefault(); const add = pick.chosen(); if (!add.length) return say(am, "Tick the people to add."); act(`/api/s/groups/${id}/members`, { add }, "Added."); };
      parts.push(ef, af);
    }
    parts.push(h("h2", { text: g.members + " members" }), h("div", { cls: "list" }, d.people.map(p => {
      const row = h("div", { cls: "li" }, h("a", { cls: "row who grow", href: "#/u/" + p.username }, avatar(p), h("span", { cls: "grow" }, h("b", { text: p.me ? "You" : p.name }), h("div", { cls: "last", text: "@" + p.username }))), p.admin && h("span", { cls: "tag", text: "Admin" }));
      if (g.admin && !p.me) menu(row, [
        p.admin ? ["Remove as admin", () => act(`/api/s/groups/${id}/members/${p.username}`, { action: "member" })] : ["Make group admin", () => act(`/api/s/groups/${id}/members/${p.username}`, { action: "admin" })],
        ["Remove from group", () => confirm("Remove " + p.name + " from the group?") && act(`/api/s/groups/${id}/members/${p.username}`, { action: "remove" })],
      ]);
      return row;
    })));
    const leave = h("button", { cls: "sbtn", type: "button" }, "Leave group");
    leave.onclick = async () => { if (!confirm("Leave " + g.name + "?")) return; try { await api(`/api/s/groups/${id}/leave`, { body: {} }); go("#/groups"); } catch (e) { alertNote(e.message); } };
    parts.push(h("div", { cls: "card row", style: "flex-wrap:wrap" }, leave, h("button", { cls: "sbtn", type: "button", onclick: () => report("group", g.id) }, "Report group")));
    show(...parts);
  }
  async function joinPage(code) {
    if (!me) { try { sessionStorage.setItem("qi_after_login", "#/join/" + code); } catch {} return needLogin("Please log in or create a free account to join this group."); }
    let d; try { d = await api("/api/s/join/" + encodeURIComponent(code)); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const g = d.group;
    if (g.member) return go("#/g/" + g.id);
    const m = msgBox(), b = h("button", { cls: "btn" }, "Join group");
    b.onclick = async () => { b.disabled = true; try { const r = await api("/api/s/join/" + encodeURIComponent(code), { body: {} }); go("#/g/" + r.id); } catch (e) { say(m, e.message); b.disabled = false; } };
    show(h("div", { cls: "card prof" }, avatar(g, "big"), h("h1", { text: g.name }), h("div", { cls: "muted", text: "Group · " + g.members + " members" }), g.about && h("p", { cls: "bio" }, richText(g.about)),
      h("p", { cls: "muted", text: "You were invited to this group. Members will see your name and messages." }), b, m));
  }

  // ---------- voice and video calls (WebRTC, phone to phone) ----------
  let callOn = null; // the call on screen, if any
  let iceCfg = null;
  const getIce = async () => iceCfg || (iceCfg = await api("/api/s/calls/config"));
  // Waits until the phone has found its network addresses (at most 4 seconds), so one message carries everything.
  const gathered = pc => new Promise(ok => { if (pc.iceGatheringState === "complete") return ok(); const t = setTimeout(ok, 4000); pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); ok(); } }); });
  function ringTone() {
    let ctx = null, timer = null;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
    const beep = () => { try { navigator.vibrate && navigator.vibrate([400, 200, 400]); if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 480; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.8); } catch {} };
    beep(); timer = setInterval(beep, 2500);
    return () => { clearInterval(timer); try { navigator.vibrate && navigator.vibrate(0); ctx && ctx.close(); } catch {} };
  }
  function callScreen(user, kind, label) {
    const remote = h("video", { cls: "c-remote", autoplay: true, playsinline: true });
    const local = h("video", { cls: "c-local", autoplay: true, playsinline: true, muted: true });
    const state = h("p", { cls: "c-state", text: label });
    const btns = h("div", { cls: "c-btns" });
    const box = h("div", { cls: "call " + kind, role: "dialog", "aria-label": "Call with " + user.name }, remote, h("div", { cls: "c-who" }, avatar(user, "big"), h("h2", { text: user.name }), state), local, btns);
    document.body.append(box);
    return { box, remote, local, state, btns, close: () => box.remove() };
  }
  // The call on screen: buttons, timer, hang up. ringing=true shows only "Cancel" until live() is called.
  function inCall(ui, pc, stream, callId, kind, ringing) {
    let muted = false, camOff = false, t0 = null, tick = null, ended = false;
    const mic = h("button", { type: "button", cls: "c-btn", "aria-label": "Mute" }, "🎤");
    mic.onclick = () => { muted = !muted; stream.getAudioTracks().forEach(t => { t.enabled = !muted; }); mic.classList.toggle("off", muted); };
    const cam = kind === "video" && h("button", { type: "button", cls: "c-btn", "aria-label": "Camera off" }, "📷");
    if (cam) cam.onclick = () => { camOff = !camOff; stream.getVideoTracks().forEach(t => { t.enabled = !camOff; }); cam.classList.toggle("off", camOff); };
    const hang = h("button", { type: "button", cls: "c-btn end", "aria-label": "End call" }, "📞");
    const finish = async (why, tell = true) => {
      if (ended) return; ended = true; clearInterval(tick); clearInterval(watch);
      try { pc.close(); } catch {} stream.getTracks().forEach(t => t.stop());
      if (tell) api(`/api/s/calls/${callId}/end`, { body: {} }).catch(() => {});
      ui.state.textContent = why || "Call ended"; ui.btns.replaceChildren();
      setTimeout(() => { ui.close(); callOn = null; }, 1500);
    };
    hang.onclick = () => finish("Call ended");
    const live = () => ui.btns.replaceChildren(mic, cam || "", hang);
    if (ringing) { const cancel = h("button", { type: "button", cls: "c-btn end", "aria-label": "Cancel call" }, "📞"); cancel.onclick = () => finish("Call cancelled"); ui.btns.replaceChildren(cancel); } else live();
    pc.ontrack = e => { ui.remote.srcObject = e.streams[0]; };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected" && !t0) { t0 = Date.now(); ui.box.classList.add("live"); tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); ui.state.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }, 1000); }
      if (pc.connectionState === "failed") finish("Could not connect. The network may be blocking calls.");
    };
    // The other person hung up?
    const watch = setInterval(async () => { const c = await api("/api/s/calls/" + callId).catch(() => null); if (c && c.status !== "accepted" && c.status !== "ringing") finish(c.status === "declined" ? "Call declined" : c.status === "missed" ? "No answer" : "Call ended", false); }, 3000);
    callOn = { finish, live };
    return callOn;
  }
  async function media(kind) {
    try { return await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === "video" ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } : false }); }
    catch { throw new Error(kind === "video" ? "Please allow the camera and microphone to make a video call." : "Please allow the microphone to make a call."); }
  }
  async function startCall(user, kind) {
    if (callOn) return;
    if (!window.RTCPeerConnection || !navigator.mediaDevices) return alertNote("Calls do not work in this browser. Please use Chrome or the Qindia app.");
    callOn = {};
    const ui = callScreen(user, kind, "Starting…");
    let stream, pc, id = null;
    const fail = msg => { try { pc && pc.close(); } catch {} stream && stream.getTracks().forEach(t => t.stop()); ui.state.textContent = msg; ui.btns.replaceChildren(h("button", { type: "button", cls: "c-btn", onclick: () => { ui.close(); callOn = null; } }, "✕")); if (id) api(`/api/s/calls/${id}/end`, { body: {} }).catch(() => {}); };
    try {
      stream = await media(kind); ui.local.srcObject = stream;
      pc = new RTCPeerConnection(await getIce());
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
      id = (await api("/api/s/calls", { body: { to: user.username, kind, offer: pc.localDescription.sdp } })).id;
    } catch (e) { return fail(e.message); }
    ui.state.textContent = "Ringing…";
    const call = inCall(ui, pc, stream, id, kind, true), finish = call.finish;
    // Wait for the answer.
    const wait = setInterval(async () => {
      const c = await api("/api/s/calls/" + id).catch(() => null);
      if (!c || !callOn) return clearInterval(wait);
      if (c.status === "accepted" && c.answer) {
        clearInterval(wait); ui.state.textContent = "Connecting…";
        try { await pc.setRemoteDescription({ type: "answer", sdp: c.answer }); } catch { return finish("Could not connect."); }
        call.live(); // shows the in-call buttons
      } else if (c.status !== "ringing") { clearInterval(wait); finish(c.status === "declined" ? user.name + " declined the call" : c.status === "missed" ? "No answer" : "Call ended", false); }
    }, 1500);
  }
  async function incoming(c) {
    if (callOn) return;
    callOn = {};
    const ui = callScreen(c.user, c.kind, c.kind === "video" ? "Video call…" : "Voice call…");
    ui.box.classList.add("ring");
    const stop = ringTone();
    const accept = h("button", { type: "button", cls: "c-btn ok", "aria-label": "Answer" }, c.kind === "video" ? "📹" : "📞");
    const decline = h("button", { type: "button", cls: "c-btn end", "aria-label": "Decline" }, "📞");
    const gone = setInterval(async () => { const s = await api("/api/s/calls/" + c.id).catch(() => null); if (s && s.status !== "ringing" && ui.box.classList.contains("ring")) { clearInterval(gone); stop(); ui.close(); callOn = null; } }, 2000);
    decline.onclick = () => { clearInterval(gone); stop(); api(`/api/s/calls/${c.id}/end`, { body: {} }).catch(() => {}); ui.close(); callOn = null; };
    accept.onclick = async () => {
      clearInterval(gone); stop(); ui.box.classList.remove("ring"); ui.state.textContent = "Connecting…"; ui.btns.replaceChildren();
      let stream, pc;
      try {
        stream = await media(c.kind); ui.local.srcObject = stream;
        pc = new RTCPeerConnection(await getIce());
        stream.getTracks().forEach(t => pc.addTrack(t, stream));
        inCall(ui, pc, stream, c.id, c.kind);
        await pc.setRemoteDescription({ type: "offer", sdp: c.offer });
        await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
        await api(`/api/s/calls/${c.id}/answer`, { body: { answer: pc.localDescription.sdp } });
      } catch (e) { callOn && callOn.finish ? callOn.finish(e.message) : (ui.close(), callOn = null); }
    };
    ui.btns.append(decline, accept);
  }
  // Is someone calling me? Checked every 4 seconds while the page is open.
  setInterval(async () => {
    if (!tok || !me || callOn || document.hidden) return;
    const d = await api("/api/s/calls/incoming").catch(() => null);
    if (d && d.call) incoming(d.call);
  }, 4000);

  // ---------- badges (unread messages and alerts) ----------
  async function loadMe() {
    if (!tok) { me = null; return; }
    try { me = await api("/api/s/me"); } catch (e) { if (e.status === 401 || e.status === 403) { me = null; setToken(""); } }
    paintBadges();
  }
  function paintBadges() {
    const set = (id, n) => { const b = document.getElementById(id); b.hidden = !n; b.textContent = n > 99 ? "99+" : n || ""; };
    set("bChats", me ? me.messages : 0); set("bNotifs", me ? me.notifs : 0);
  }
  const badges = () => (tok ? loadMe() : paintBadges());
  setInterval(() => { if (!document.hidden && tok) loadMe(); }, 30000);

  // ---------- screens ----------
  // ---------- Events (like Facebook Events) ----------
  // A member or a Page announces a queue drive, awareness walk, meeting or online meet. Text and links only.
  const when = ms => new Date(ms).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const localInput = ms => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
  const share = (title, link) => navigator.share ? navigator.share({ title, url: link }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent(title + " " + link), "_blank", "noopener");
  const calTile = ms => { const d = new Date(ms); return h("span", { cls: "caltile", "aria-hidden": "true" }, h("small", { text: d.toLocaleString("en-IN", { month: "short" }) }), h("b", { text: d.getDate() })); };
  const eventRow = e => h("a", { cls: "li", href: "#/e/" + e.id }, calTile(e.starts_at),
    h("span", { cls: "grow", style: "min-width:0" }, h("b", { text: e.title }), h("div", { cls: "last", text: when(e.starts_at) }),
      h("div", { cls: "last", text: [e.link && !e.place ? "Online" : e.place, e.city].filter(Boolean).join(", ") + " · " + e.going + " going" })),
    e.cancelled ? h("span", { cls: "tag bad", text: "Cancelled" }) : e.status === "pending" ? h("span", { cls: "tag", text: "Waiting" }) : e.my ? h("span", { cls: "tag ok", text: e.my === "going" ? "Going" : "Interested" }) : null);
  async function eventsPage(tab) {
    tab = ["past", "going", "mine"].includes(tab) && (me || tab === "past") ? tab : "upcoming";
    const list = h("div", { cls: "list" }), q = h("input", { type: "search", placeholder: "Search events by name, place or city", autocapitalize: "none" });
    const tabs = h("div", { cls: "tabs" }, [["", "Upcoming", "upcoming"], me && ["going", "Going", "going"], me && ["mine", "Hosting", "mine"], ["past", "Past", "past"]].filter(Boolean)
      .map(([k, label, on]) => h("a", { href: "#/events" + (k ? "/" + k : ""), cls: tab === on ? "on" : "" }, label)));
    let skip = 0;
    async function load(reset) {
      if (reset) { skip = 0; list.replaceChildren(); }
      let d; try { d = await api(`/api/s/events?when=${tab}&skip=${skip}&q=${encodeURIComponent(q.value)}`); } catch (e) { return list.append(h("p", { cls: "msg bad", text: e.message })); }
      skip += d.events.length;
      list.append(...d.events.map(eventRow));
      if (!list.children.length) list.append(h("div", { cls: "empty" }, h("p", { text: tab === "upcoming" ? "No upcoming events yet. Plan a queue drive or a meeting and invite people!" : "No events here." })));
      if (d.more) { const b = h("button", { cls: "sbtn loadmore" }, "Show more"); b.onclick = () => { b.remove(); load(); }; list.append(b); }
    }
    let t = null; q.oninput = () => { clearTimeout(t); t = setTimeout(() => load(true), 350); };
    show(h("div", { cls: "phead" }, h("h1", { text: "📅 Events" }), h("a", { cls: "sbtn main", href: me ? "#/e/new" : "#/login" }, "＋ Create event")),
      h("p", { cls: "muted", text: "Queue drives, awareness walks, volunteer meetings and online meets. Tap Going or Interested, and the host can plan." }), tabs, q, list);
    await load();
  }
  async function eventPage(id) {
    let d; try { d = await api("/api/s/events/" + id); } catch (e) { return show(h("p", { cls: "empty" }, e.message, h("br"), h("a", { cls: "sbtn", href: "#/events" }, "All events"))); }
    const e = d.event, link = location.origin + "/community#/e/" + e.id, m = msgBox();
    const where = [e.place, e.city].filter(Boolean).join(", ");
    const rsvp = h("div", { cls: "btns" });
    const paint = () => {
      rsvp.replaceChildren();
      if (e.status !== "ok" || e.cancelled || e.over) return;
      for (const [k, label] of [["going", "✓ Going"], ["interested", "★ Interested"]]) {
        const b = h("button", { cls: "sbtn" + (e.my === k ? " main" : ""), type: "button" }, label);
        b.onclick = async () => {
          if (!me) { try { sessionStorage.setItem("qi_after_login", "#/e/" + e.id); } catch {} return needLogin("Please log in to answer this event."); }
          try { Object.assign(e, (await api(`/api/s/events/${e.id}/rsvp`, { body: { kind: e.my === k ? "none" : k } })).event); paint(); counts.textContent = e.going + " going · " + e.interested + " interested"; } catch (er) { alertNote(er.message); }
        };
        rsvp.append(b);
      }
    };
    paint();
    const counts = h("div", { cls: "muted", text: e.going + " going · " + e.interested + " interested" });
    const fmt = ms => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const cal = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(e.title) + "&dates=" + fmt(e.starts_at) + "/" + fmt(e.ends_at || e.starts_at + 7200_000)
      + "&details=" + encodeURIComponent((e.details ? e.details + "\n\n" : "") + link) + "&location=" + encodeURIComponent(where || e.link);
    const tools = h("div", { cls: "btns" },
      h("button", { cls: "sbtn", type: "button", onclick: () => share(e.title + " · " + when(e.starts_at), link) }, "↗ Invite / Share"),
      !e.cancelled && !e.over && h("a", { cls: "sbtn", href: cal, target: "_blank", rel: "noopener" }, "📆 Add to calendar"),
      where && h("a", { cls: "sbtn", href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(where), target: "_blank", rel: "noopener" }, "📍 Map"));
    if (e.mine) {
      tools.append(h("a", { cls: "sbtn dark", href: `#/e/${e.id}/edit` }, "Edit"));
      menu(tools, [
        !e.cancelled && ["Cancel event", async () => { if (!confirm("Cancel this event? Everyone who answered gets an alert.")) return; try { await api(`/api/s/events/${e.id}/cancel`, { body: {} }); route(); } catch (er) { alertNote(er.message); } }],
        ["Delete event", async () => { if (!confirm("Delete this event forever?")) return; try { await api(`/api/s/events/${e.id}/delete`, { body: {} }); go("#/events/mine"); } catch (er) { alertNote(er.message); } }],
      ]);
    } else if (me) menu(tools, [["Report event", () => report("event", e.id)]]);
    const people = d.people.filter(p => p.kind === "going");
    show(h("p", {}, h("a", { cls: "sbtn", href: "#/events" }, "← Events")),
      h("div", { cls: "card ev" },
        e.cancelled && h("p", { cls: "note bad", text: "This event was cancelled by the host." }),
        e.status === "pending" && h("p", { cls: "wait", text: "Only you can see this for now. The site owner checks some events before everyone sees them." }),
        h("div", { cls: "row" }, calTile(e.starts_at), h("div", { cls: "grow" }, h("div", { cls: "muted", text: e.category + (e.over ? " · Over" : "") }), h("h1", { style: "margin:2px 0", text: e.title }))),
        h("p", {}, "🕒 ", h("b", { text: when(e.starts_at) }), e.ends_at ? " to " + when(e.ends_at) : ""),
        where && h("p", { text: "📍 " + where }),
        e.link && h("p", {}, "🔗 ", h("a", { href: e.link, target: "_blank", rel: "noopener nofollow ugc", text: e.link.length > 60 ? e.link.slice(0, 60) + "…" : e.link })),
        h("div", { cls: "row", style: "margin:8px 0" }, whoLink(e.host, "Host")),
        e.details && h("div", { cls: "tx", style: "padding:0;margin:8px 0" }, richText(e.details)),
        counts, rsvp, tools, m),
      people.length > 0 && h("h2", { text: "Going" }),
      people.length > 0 && h("div", { cls: "list" }, people.map(p => h("a", { cls: "li", href: "#/u/" + p.user.username }, avatar(p.user, "sm"), h("b", { text: p.user.name })))));
  }
  async function eventForm(id, pageHandle) {
    if (!me) return needLogin("Please log in to create an event.");
    let e = null, cats = ["Queue drive", "Awareness walk", "Volunteer meeting", "Cleanliness drive", "Online meet", "Training", "Other"];
    if (id) { try { const d = await api("/api/s/events/" + id); e = d.event; cats = d.categories; } catch (er) { return show(h("p", { cls: "empty", text: er.message })); } if (!e.mine) return show(h("p", { cls: "empty", text: "Only the host can change this event." })); }
    const m = msgBox(), v = k => (e ? e[k] || "" : "");
    const f = h("form", { cls: "card" }, h("h1", { text: e ? "Edit event" : "📅 Create an event" }),
      h("label", {}, "Event name", h("input", { name: "title", maxlength: 120, required: true, value: v("title"), placeholder: "For example: Queue drive at Dadar station" })),
      h("label", {}, "Type", h("select", { name: "category" }, cats.map(c => h("option", { value: c, selected: e && e.category === c }, c)))),
      h("label", {}, "Starts", h("input", { name: "starts", type: "datetime-local", required: true, value: localInput(e && e.starts_at) })),
      h("label", {}, "Ends (optional)", h("input", { name: "ends", type: "datetime-local", value: localInput(e && e.ends_at) })),
      h("label", {}, "Place", h("input", { name: "place", maxlength: 200, value: v("place"), placeholder: "For example: Dadar station, near ticket window, platform 1" })),
      h("label", {}, "City", h("input", { name: "city", maxlength: 60, value: v("city"), placeholder: "For example: Mumbai" })),
      h("label", {}, "Online meeting or map link (optional)", h("input", { name: "link", type: "url", maxlength: 500, value: v("link"), placeholder: "https://meet.google.com/…  or a Google Maps link" })),
      h("label", {}, "Details", h("textarea", { name: "details", rows: 5, maxlength: 3000, placeholder: "What will happen, what to bring, whom to meet…" }, v("details"))),
      pageHandle && h("p", { cls: "muted", text: "This event is made by your Page @" + pageHandle + ". The Page's followers get an alert." }),
      !e && !pageHandle && h("p", { cls: "muted", text: "Your followers get an alert. Keep events peaceful and lawful: no protests that block roads or trains, and follow the Rules." }),
      h("button", { cls: "btn" }, e ? "Save" : "Create event"), m);
    f.onsubmit = async ev => {
      ev.preventDefault(); say(m, "Please wait…", true);
      const body = { title: f.title.value, category: f.category.value, starts_at: f.starts.value ? new Date(f.starts.value).getTime() : NaN, ends_at: f.ends.value ? new Date(f.ends.value).getTime() : null,
        place: f.place.value, city: f.city.value, link: f.link.value, details: f.details.value, page: pageHandle || undefined };
      try { const d = await api(e ? "/api/s/events/" + e.id : "/api/s/events", { body }); go("#/e/" + d.event.id); } catch (er) { say(m, er.message); }
    };
    show(f);
  }

  // ---------- Marketplace (like Facebook Marketplace) ----------
  // Text and links only: photos stay on Google Photos / Drive etc. Qindia takes no payments and delivers nothing.
  const price = p => (p == null ? "Ask for price" : p === 0 ? "Free" : "₹" + Number(p).toLocaleString("en-IN"));
  const safety = () => h("div", { cls: "note safety" }, h("b", { text: "⚠ Stay safe" }),
    h("ul", {}, h("li", { text: "Qindia does not sell anything, take payments or deliver. You deal directly with the other member, at your own risk." }),
      h("li", { text: "Meet in a busy public place in daylight, check the item, then pay. Never pay an advance or a \"token amount\"." }),
      h("li", { text: "Never scan a QR code or accept a UPI \"request money\" to RECEIVE money. Never share an OTP, PIN or password." }),
      h("li", {}, "Report anything fake or suspicious. Cyber fraud? Call 1930 or visit ", h("a", { href: "https://cybercrime.gov.in", target: "_blank", rel: "noopener", text: "cybercrime.gov.in" }), ".")));
  const itemTile = l => h("a", { cls: "mk", href: "#/m/" + l.id }, h("b", { cls: "pr", text: l.sold ? "Sold" : price(l.price) }), h("span", { cls: "ti", text: l.title }),
    h("small", { text: l.place + " · " + ago(l.updated_at) }), l.status === "pending" && h("span", { cls: "tag", text: "Waiting" }), l.mine && l.expired && !l.sold && h("span", { cls: "tag", text: "Not shown (old)" }));
  async function marketPage(tab) {
    const mine = tab === "mine" && me;
    const grid = h("div", { cls: "mkgrid" }), q = h("input", { type: "search", placeholder: "Search: cycle, books, sofa…", autocapitalize: "none" });
    const place = h("input", { type: "search", placeholder: "Area or city", style: "flex:1 1 40%;width:auto;min-width:0" }), cat = h("select", { "aria-label": "Category", style: "flex:1 1 40%;width:auto;min-width:0" }, h("option", { value: "" }, "All categories"));
    let skip = 0, first = true;
    async function load(reset) {
      if (reset) { skip = 0; grid.replaceChildren(); }
      let d; try { d = await api(`/api/s/market?skip=${skip}&q=${encodeURIComponent(q.value)}&place=${encodeURIComponent(place.value)}&cat=${encodeURIComponent(cat.value)}${mine ? "&mine=1" : ""}`); }
      catch (e) { return grid.append(h("p", { cls: "msg bad", text: e.message })); }
      if (first) { first = false; d.categories.forEach(c => cat.append(h("option", { value: c }, c))); }
      skip += d.items.length;
      grid.append(...d.items.map(itemTile));
      if (!grid.children.length) grid.append(h("p", { cls: "empty", text: mine ? "You have not listed anything yet." : "Nothing found. List something you want to sell or give away!" }));
      if (d.more) { const b = h("button", { cls: "sbtn loadmore" }, "Show more"); b.onclick = () => { b.remove(); load(); }; grid.append(b); }
    }
    let t = null; q.oninput = place.oninput = () => { clearTimeout(t); t = setTimeout(() => load(true), 350); }; cat.onchange = () => load(true);
    show(h("div", { cls: "phead" }, h("h1", { text: "🛒 Marketplace" }), h("a", { cls: "sbtn main", href: me ? "#/m/new" : "#/login" }, "＋ Sell")),
      h("p", { cls: "muted", text: "Buy, sell or give away things near you. Free for everyone, no commission." }),
      me && h("div", { cls: "tabs" }, h("a", { href: "#/market", cls: mine ? "" : "on" }, "Browse"), h("a", { href: "#/market/mine", cls: mine ? "on" : "" }, "My listings")),
      !mine && h("div", { cls: "row", style: "gap:6px;flex-wrap:wrap" }, q, place, cat), grid);
    await load();
  }
  async function itemPage(id) {
    let d; try { d = await api("/api/s/market/" + id); } catch (e) { return show(h("p", { cls: "empty" }, e.message, h("br"), h("a", { cls: "sbtn", href: "#/market" }, "Marketplace"))); }
    const l = d.item, link = location.origin + "/community#/m/" + l.id;
    const btns = h("div", { cls: "btns" });
    if (l.mine) {
      const sold = h("button", { cls: "sbtn main", type: "button" }, l.sold ? "Mark as available" : "✓ Mark as sold");
      sold.onclick = async () => { try { await api("/api/s/market/" + l.id, { body: { sold: !l.sold } }); route(); } catch (e) { alertNote(e.message); } };
      btns.append(sold, h("a", { cls: "sbtn dark", href: `#/m/${l.id}/edit` }, "Edit"));
      menu(btns, [["Move to top (renew)", async () => { try { await api("/api/s/market/" + l.id, { body: { renew: true } }); alertNote("Done. It shows at the top again for 60 days."); } catch (e) { alertNote(e.message); } }],
        ["Delete", async () => { if (!confirm("Delete this listing?")) return; try { await api(`/api/s/market/${l.id}/delete`, { body: {} }); go("#/market/mine"); } catch (e) { alertNote(e.message); } }]]);
    } else {
      const msg = h("button", { cls: "sbtn main", type: "button" }, "💬 Message seller");
      msg.onclick = () => {
        if (!me) { try { sessionStorage.setItem("qi_after_login", "#/m/" + l.id); } catch {} return needLogin("Please log in to message the seller."); }
        try { sessionStorage.setItem("qi_chat_draft:" + l.seller.username, "Hi, is \"" + l.title + "\" still available? " + link); } catch {}
        go("#/chat/" + l.seller.username);
      };
      if (!l.sold) btns.append(msg);
      if (me) menu(btns, [["Report listing", () => report("listing", l.id)]]);
    }
    btns.append(h("button", { cls: "sbtn", type: "button", onclick: () => share(l.title + " · " + price(l.price), link) }, "↗ Share"));
    show(h("p", {}, h("a", { cls: "sbtn", href: "#/market" }, "← Marketplace")),
      h("div", { cls: "card" },
        l.status === "pending" && h("p", { cls: "wait", text: "Only you can see this for now. The site owner checks some listings before everyone sees them." }),
        l.sold && h("p", { cls: "note", text: "This item is sold." }),
        h("h1", { style: "margin:0 0 4px", text: l.title }), h("div", { cls: "mkprice", text: price(l.price) }),
        h("p", { cls: "muted", text: [l.category, l.condition !== "not applicable" && "Condition: " + l.condition, "📍 " + l.place, "Listed " + ago(l.created_at)].filter(Boolean).join(" · ") }),
        l.link && h("p", {}, h("a", { cls: "sbtn", href: l.link, target: "_blank", rel: "noopener nofollow ugc" }, "📷 See photos (opens another website)")),
        l.details && h("div", { cls: "tx", style: "padding:0;margin:8px 0" }, richText(l.details)),
        h("div", { cls: "row", style: "margin:10px 0" }, whoLink(l.seller, "Seller · joined " + new Date(l.seller.joined).toLocaleDateString("en-IN", { month: "short", year: "numeric" }))),
        btns),
      safety());
  }
  async function itemForm(id) {
    if (!me) return needLogin("Please log in to sell something.");
    let l = null, cats = [], conds = [];
    try { const d = await api(id ? "/api/s/market/" + id : "/api/s/market?mine=1"); l = d.item || null; cats = d.categories; conds = d.conditions; } catch (er) { return show(h("p", { cls: "empty", text: er.message })); }
    if (l && !l.mine) return show(h("p", { cls: "empty", text: "Only the seller can change this." }));
    const m = msgBox(), v = k => (l ? (l[k] == null ? "" : String(l[k])) : "");
    const f = h("form", { cls: "card" }, h("h1", { text: l ? "Edit listing" : "🛒 Sell or give away" }),
      h("label", {}, "What are you selling?", h("input", { name: "title", maxlength: 100, required: true, value: v("title"), placeholder: "For example: Hero cycle, 2 years old" })),
      h("label", {}, "Price in ₹ (leave empty for \"Ask for price\")", h("input", { name: "price", inputmode: "numeric", maxlength: 12, value: v("price"), placeholder: "For example: 1500" })),
      h("label", {}, "Category", h("select", { name: "category" }, cats.map(c => h("option", { value: c, selected: l && l.category === c }, c)))),
      h("label", {}, "Condition", h("select", { name: "condition" }, conds.map(c => h("option", { value: c, selected: l ? l.condition === c : c === "used" }, c[0].toUpperCase() + c.slice(1))))),
      h("label", {}, "Area and city", h("input", { name: "place", maxlength: 80, required: true, value: v("place"), placeholder: "For example: Dadar West, Mumbai" })),
      h("label", {}, "Details", h("textarea", { name: "details", rows: 5, maxlength: 3000, placeholder: "Size, age, any faults, when buyers can see it…" }, v("details"))),
      h("label", {}, "Link to photos (optional)", h("input", { name: "link", type: "url", maxlength: 500, value: v("link"), placeholder: "https://photos.app.goo.gl/…" })),
      h("p", { cls: "muted", text: "Qindia does not keep photos. Put them in Google Photos or Google Drive, tap Share, then Copy link, and paste it above. Do not write your phone number: buyers message you here." }),
      h("p", { cls: "muted", text: "Not allowed: weapons, drugs, alcohol, tobacco, medicines, railway or other tickets, lottery, crypto or loans, ID documents and SIM cards, fake or copied goods, animals, and adult services." }),
      h("button", { cls: "btn" }, l ? "Save" : "Post listing"), m);
    f.onsubmit = async ev => {
      ev.preventDefault(); say(m, "Please wait…", true);
      const body = { title: f.title.value, price: f.price.value, category: f.category.value, condition: f.condition.value, place: f.place.value, details: f.details.value, link: f.link.value };
      try { const d = await api(l ? "/api/s/market/" + l.id : "/api/s/market", { body }); go("#/m/" + d.item.id); } catch (er) { say(m, er.message); }
    };
    show(f);
  }

  async function route() {
    clearInterval(timer); timer = null; clearTimeout(storyTimer);
    document.querySelector(".ssheet")?.remove();
    const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    const [a, b, c] = parts;
    const nav = { "": "home", following: "home", all: "home", pages: "home", pg: "home", events: "home", e: "home", market: "home", m: "home", share: "home", search: "search", reels: "reels", shorts: "reels", watch: "reels", live: "reels", v: "reels", new: "new", chats: "chats", chat: "chats", groups: "chats", g: "chats", join: "chats", status: "home", notifs: "notifs", me: "me", login: "me", signup: "me", recover: "me" }[a || ""] || (a === "u" && me && b === me.username ? "me" : "");
    document.querySelectorAll("[data-nav]").forEach(x => x.classList.toggle("on", x.dataset.nav === nav));
    window.scrollTo(0, 0);
    switch (a || "") {
      case "": case "following": case "all": return feedPage(a);
      case "login": return me ? go("#/") : loginPage();
      case "signup": return me ? go("#/") : signupPage();
      case "recover": return recoverPage();
      case "oauth": return oauthPage(b);
      case "oauth-error": return me ? go("#/") : oauthError(b);
      case "new": return me ? show(composer(p => go("#/p/" + p.id))) : needLogin();
      case "p": return postPage(Number(b));
      case "u": return profilePage(b, c === "followers" || c === "following" ? c : null);
      case "search": return searchPage();
      case "reels": return reelsPage();
      case "shorts": return b === "new" ? shortForm(null, c) : c === "edit" ? shortForm(Number(b)) : b === "u" || b === "pg" ? shortsPage(null, b, c) : shortsPage(Number(b) || null);
      case "watch": return watchPage(b, c);
      case "v": return videoPage(Number(b));
      case "pages": return b === "new" ? pageForm() : pagesPage();
      case "pg": return c === "edit" ? pageForm(b) : pageView(b);
      case "share": return sharePage(Number(b));
      case "notifs": return notifsPage();
      case "chats": return chatsPage();
      case "chat": return chatPage(b);
      case "groups": return groupsPage();
      case "g": return b === "new" ? newGroupPage() : c === "info" ? groupInfoPage(Number(b)) : groupPage(Number(b));
      case "join": return joinPage(b);
      case "events": return eventsPage(b);
      case "e": return b === "new" ? eventForm(null, c) : c === "edit" ? eventForm(Number(b)) : eventPage(Number(b));
      case "market": return marketPage(b);
      case "m": return b === "new" ? itemForm() : c === "edit" ? itemForm(Number(b)) : itemPage(Number(b));
      case "live": return b === "new" ? goLivePage(c) : b ? livePage(Number(b)) : livesPage();
      case "status": return b === "new" ? storyComposer() : storyPage(b);
      case "me": return !me ? needLogin() : b === "edit" ? editPage() : b === "settings" ? settingsPage() : go("#/u/" + me.username);
      default: return feedPage();
    }
  }
  window.addEventListener("hashchange", route);
  loadMe().then(route);
})();
