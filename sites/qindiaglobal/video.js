// Q India Community: the video screens (like YouTube, for long videos and Shorts). Loaded before community.js, which
// hands over its helpers with QI_VIDEO.init() and asks QI_VIDEO.route() first for every address.
// #/watch · #/watch/trending|latest|popular|subs · #/watch/cat/<category> · #/watch/search/<words> (Watch and search)
// #/v/<id> · #/v/<id>/l<playlist id> · #/v/<id>/t<seconds> · #/v/<id>/edit (watch page) · #/upload · #/upload/<page handle>
// #/c/u/<username> · #/c/pg/<handle> (+ /videos|shorts|live|playlists|about) (channel) · #/library · #/history · #/later
// #/liked · #/pl/<id> (playlist) · #/studio · #/studio/pg/<handle> (creator stats). Videos are links only: nothing is
// uploaded; YouTube, Facebook and Instagram players play them.
window.QI_VIDEO = (function () {
  "use strict";
  let H, h, api, show, go, avatar, ago, richText, needLogin, alertNote, report, msgBox, say, menu, ytThumb, liveTag, playerOf;
  const me = () => H.me();
  let cleanup = [];
  const later = fn => cleanup.push(fn);
  let CATS = ["Queue & discipline", "Travel & transport", "News & current affairs", "Education", "How-to & tips", "Science & technology", "Music", "Comedy", "Entertainment",
    "Film & animation", "Sports", "Gaming", "Food & cooking", "Health & fitness", "Spiritual & culture", "Nature & animals", "Vlogs & people", "Other"];
  const RULES = "No pornographic, obscene, nude or sexual content, nothing involving children, no violence, hate, or anything illegal. Such videos are removed at once, the account is blocked and may be reported to the authorities (IT Act and IT Rules 2021).";

  // ---------- numbers and small parts ----------
  const num = n => { n = Number(n) || 0; const f = (v, s) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + s; return n >= 1e7 ? f(n / 1e7, " Cr") : n >= 1e5 ? f(n / 1e5, " lakh") : n >= 1e3 ? f(n / 1e3, "K") : String(n); };
  const plural = (n, w) => num(n) + " " + w + (n === 1 ? "" : "s");
  const dur = s => { s = Math.round(s || 0); const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, "0"); return hh ? hh + ":" + String(mm).padStart(2, "0") + ":" + ss : mm + ":" + ss; };
  const wtime = m => (m >= 60 ? num(Math.round(m / 6) / 10) + " h" : (m || 0) + " min");
  const vlink = (v, extra = "") => "#/v/" + v.id + extra;
  const tileHref = v => (v.kind === "short" || v.short) ? "#/shorts/" + v.id : v.kind === "live" ? "#/live/" + v.id : vlink(v);
  const chanHref = u => (u.page ? "#/c/pg/" : "#/c/u/") + u.username;
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  function thumbOf(v) {
    if (v.yt) return h("img", { src: ytThumb(v.yt), alt: "", loading: "lazy" });
    if (v.poster) return h("img", { src: v.poster, alt: "", loading: "lazy" });
    if (v.video) return h("video", { src: v.video + "#t=0.5", preload: "metadata", muted: true, playsinline: true });
    return h("span", { cls: "vthumb-alt " + (v.ig ? "ig" : "fb"), text: v.ig ? "Instagram" : "Facebook" });
  }
  // A video in a grid or list: picture, length, progress, title, channel, views and age, and a ⋯ menu.
  function tile(v, opts = {}) {
    const a = h("a", { cls: "vt" + (opts.row ? " row-vt" : ""), href: opts.href || tileHref(v) },
      h("span", { cls: "thumb" + (v.kind === "short" || v.short ? " vshort" : "") }, liveTag(v), thumbOf(v), v.duration > 0 && h("i", { text: dur(v.duration) }),
        (v.kind === "short" || v.short) && h("i", { cls: "kindtag", text: "Shorts" }),
        v.resume > 0 && v.duration > 0 && h("span", { cls: "vprog" }, h("span", { style: "width:" + Math.min(100, 100 * v.resume / v.duration) + "%" }))),
      h("span", { cls: "row", style: "align-items:flex-start" }, !opts.row && avatar(v.user, "sm"), h("span", { cls: "grow" }, h("b", { text: v.title || "Video" }),
        h("small", { cls: "muted", text: (opts.noChan ? "" : v.user.name + " · ") + plural(v.views || 0, "view") + " · " + ago(v.created_at) }),
        opts.row && v.about && h("small", { cls: "muted clamp1", text: v.about }))));
    const wrap = h("div", { cls: "vtw" }, a);
    menu(wrap, [
      me() && ["🕒 Save to Watch later", () => saveLater(v, true)],
      me() && ["💾 Save to playlist", () => saveSheet(v)],
      ["↗ Share", () => shareSheet(v)],
      ...(opts.extra || []),
      me() && !v.mine && ["⚑ Report", () => reportVideo(v)],
    ]);
    return wrap;
  }
  const grid = (list, opts) => h("div", { cls: "vgrid" }, list.map(v => tile(v, opts)));
  async function saveLater(v, on) { if (!me()) return needLogin("Please log in to save videos."); try { await api(`/api/s/videos/${v.id}/later`, { body: { on } }); alertNote(on ? "Saved to Watch later." : "Removed from Watch later."); } catch (e) { alertNote(e.message); } }
  // Report with a clear reason. Nudity or sexual content hides the video at once until the owner checks it.
  function reportVideo(v) {
    if (!me()) return needLogin("Please log in to report.");
    const reasons = ["Nudity, pornography or sexual content", "Child abuse or anything sexual with a child", "Violence, gore or dangerous acts", "Hate, abuse or harassment", "Spam, fraud or misleading", "Copyright: my video was copied", "Fake news or deepfake", "Other"];
    const m = msgBox(), more = h("input", { maxlength: 200, placeholder: "More details (optional)" });
    const sheet = modal("Report this video", h("p", { cls: "muted", text: "The site owner checks every report. Videos reported for nudity or sexual content are hidden at once until checked." }),
      h("div", { cls: "vchoices" }, reasons.map(r => h("button", { type: "button", cls: "sbtn", onclick: async () => {
        try { await api("/api/s/report", { body: { kind: "post", id: v.id, reason: r + (more.value ? ": " + more.value : "") } }); sheet.close(); alertNote("Thank you. The site owner will check it" + (/^Nudity|^Child/.test(r) ? "; the video is hidden until then." : ".")); } catch (e) { say(m, e.message); }
      } }, r))), more, m);
  }
  // A sheet over the page (closes with ✕ or a tap outside).
  function modal(title, ...kids) {
    const close = h("button", { type: "button", cls: "sbtn", "aria-label": "Close" }, "✕");
    const box = h("div", { cls: "vmodal-box", role: "dialog", "aria-label": title }, h("div", { cls: "row" }, h("b", { cls: "grow", text: title }), close), ...kids);
    const bg = h("div", { cls: "vmodal" }, box);
    const done = () => bg.remove();
    close.onclick = done; bg.onclick = e => { if (e.target === bg) done(); };
    document.body.append(bg); later(done);
    return { close: done, box };
  }
  // Share: WhatsApp, Facebook, X, Telegram, email, SMS, copy link, on the Community, or the phone's own share. Every share is counted.
  function shareSheet(v, at) {
    let link = location.origin + "/community" + vlink(v);
    const title = v.title || "A video on Q India Community";
    const count = via => api(`/api/s/videos/${v.id}/share`, { body: { via } }).then(d => { v.shares = d.shares; H.onShare && H.onShare(v); }).catch(() => {});
    const t = at && Math.floor(at() || 0);
    const atBox = t > 5 && h("label", { cls: "row" }, h("input", { type: "checkbox", style: "width:auto" }), "Start at " + dur(t));
    const url = () => (atBox && atBox.firstChild.checked ? link + "/t" + t : link);
    const out = (via, u) => { count(via); window.open(u, "_blank", "noopener"); };
    const enc = encodeURIComponent;
    const s = modal("Share", h("p", { cls: "muted", text: title }), atBox,
      h("div", { cls: "vshare" },
        h("button", { type: "button", onclick: () => out("whatsapp", "https://wa.me/?text=" + enc(title + " " + url())) }, h("span", { text: "🟢" }), "WhatsApp"),
        h("button", { type: "button", onclick: () => out("facebook", "https://www.facebook.com/sharer/sharer.php?u=" + enc(url())) }, h("span", { text: "📘" }), "Facebook"),
        h("button", { type: "button", onclick: () => out("x", "https://twitter.com/intent/tweet?text=" + enc(title) + "&url=" + enc(url())) }, h("span", { text: "✖️" }), "X"),
        h("button", { type: "button", onclick: () => out("telegram", "https://t.me/share/url?url=" + enc(url()) + "&text=" + enc(title)) }, h("span", { text: "✈️" }), "Telegram"),
        h("button", { type: "button", onclick: () => out("linkedin", "https://www.linkedin.com/sharing/share-offsite/?url=" + enc(url())) }, h("span", { text: "💼" }), "LinkedIn"),
        h("button", { type: "button", onclick: () => { count("email"); location.href = "mailto:?subject=" + enc(title) + "&body=" + enc(url()); } }, h("span", { text: "✉️" }), "Email"),
        h("button", { type: "button", onclick: () => { count("sms"); location.href = "sms:?&body=" + enc(title + " " + url()); } }, h("span", { text: "💬" }), "SMS"),
        h("button", { type: "button", onclick: () => { if (!me()) return needLogin("Please log in to share on the Community."); count("community"); s.close(); go("#/share/" + v.id); } }, h("span", { text: "🔁" }), "Community"),
        h("button", { type: "button", onclick: () => { count("copy"); (navigator.clipboard ? navigator.clipboard.writeText(url()) : Promise.reject()).then(() => alertNote("Link copied."), () => prompt("Copy this link:", url())); s.close(); } }, h("span", { text: "🔗" }), "Copy link"),
        navigator.share && h("button", { type: "button", onclick: () => navigator.share({ title, url: url() }).then(() => count("native")).catch(() => {}) }, h("span", { text: "📤" }), "More apps")),
      h("p", { cls: "muted", text: plural(v.shares || 0, "share") + " so far" }));
  }
  // Save to a playlist (tick boxes), Watch later, or a new playlist.
  async function saveSheet(v) {
    if (!me()) return needLogin("Please log in to save videos.");
    let d, info; try { [d, info] = await Promise.all([api("/api/s/playlists"), api("/api/s/videos/" + v.id)]); } catch (e) { return alertNote(e.message); }
    const inPl = new Set(info.video.inPlaylists);
    const box = h("div", { cls: "vchecks" });
    const row = (label, checked, fn) => { const c = h("input", { type: "checkbox", style: "width:auto", checked }); c.onchange = () => fn(c.checked).catch(e => { c.checked = !c.checked; alertNote(e.message); }); return h("label", { cls: "row" }, c, label); };
    box.append(row("🕒 Watch later", info.video.later, on => api(`/api/s/videos/${v.id}/later`, { body: { on } })));
    d.playlists.forEach(pl => box.append(row((pl.public ? "🌐 " : "🔒 ") + pl.title, inPl.has(pl.id), on => api("/api/s/playlists/" + pl.id, { body: on ? { add: v.id } : { remove: v.id } }))));
    const m = msgBox(), name = h("input", { maxlength: 100, placeholder: "New playlist name" }), pub = h("select", {}, h("option", { value: "1" }, "🌐 Public"), h("option", { value: "0" }, "🔒 Private"));
    const f = h("form", { cls: "row", style: "flex-wrap:wrap" }, name, pub, h("button", { cls: "btn" }, "＋ Create"));
    f.onsubmit = async e => { e.preventDefault(); try { const r = await api("/api/s/playlists", { body: { title: name.value, public: pub.value === "1", add: v.id } }); box.append(row((r.playlist.public ? "🌐 " : "🔒 ") + r.playlist.title, true, on => api("/api/s/playlists/" + r.playlist.id, { body: on ? { add: v.id } : { remove: v.id } }))); name.value = ""; say(m, "Saved.", true); } catch (err) { say(m, err.message); } };
    modal("Save video to…", box, f, m);
  }

  // ---------- text with clickable times ("2:15" jumps there) and links ----------
  function timeText(text, seek) {
    if (!seek) return richText(text);
    const out = [], rx = /(https?:\/\/[^\s<]+[^\s<.,;:!?)'"])|(?:^|(?<=[\s(]))((?:\d{1,2}:)?\d{1,2}:\d{2})(?=$|[\s),.])/gm; let last = 0, m;
    while ((m = rx.exec(text))) {
      out.push(text.slice(last, m.index));
      if (m[1]) out.push(h("a", { href: m[1], target: "_blank", rel: "noopener nofollow ugc", text: m[1] }));
      else { const t = m[2].split(":").reduce((a, n) => a * 60 + Number(n), 0); out.push(h("a", { href: "#", cls: "tlink", onclick: e => { e.preventDefault(); seek(t); }, text: m[2] })); }
      last = m.index + m[0].length;
    }
    out.push(text.slice(last)); return out;
  }

  // ---------- the YouTube player, talked to through YouTube's own iframe messages (no extra script) ----------
  // Gives the time and length while playing, and lets chapters and timestamps jump. Other players are plain.
  function ytPlayer(id, start, onState) {
    const f = h("iframe", { src: "https://www.youtube-nocookie.com/embed/" + id + "?enablejsapi=1&autoplay=1&playsinline=1&rel=0&origin=" + encodeURIComponent(location.origin) + (start ? "&start=" + Math.floor(start) : ""),
      title: "YouTube video", allow: "autoplay; accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" });
    const st = { t: start || 0, d: 0, s: -1, got: false };
    const post = o => { try { f.contentWindow.postMessage(JSON.stringify(o), "*"); } catch {} };
    const listen = () => post({ event: "listening", id: 1, channel: "widget" });
    f.onload = () => { listen(); let n = 0; const iv = setInterval(() => { if (st.got || ++n > 15) clearInterval(iv); else listen(); }, 1000); later(() => clearInterval(iv)); };
    const onMsg = e => {
      if (e.source !== f.contentWindow) return;
      let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      if (!d || typeof d !== "object") return;
      st.got = true;
      const i = d.info && typeof d.info === "object" ? d.info : {};
      if (typeof i.currentTime === "number") st.t = i.currentTime;
      if (typeof i.duration === "number" && i.duration > 0) st.d = i.duration;
      const s = d.event === "onStateChange" ? d.info : i.playerState;
      if (typeof s === "number" && s !== st.s) { st.s = s; onState && onState(s); }
    };
    window.addEventListener("message", onMsg); later(() => window.removeEventListener("message", onMsg));
    return { el: h("div", { cls: "player yt" }, f), st, seek: t => { post({ event: "command", func: "seekTo", args: [t, true] }); post({ event: "command", func: "playVideo", args: [] }); window.scrollTo({ top: 0, behavior: "smooth" }); } };
  }

  // ---------- Watch home: Home (for you), Trending, Latest, Most viewed, Subscriptions, categories ----------
  const TABS = [["home", "🏠 Home"], ["trending", "🔥 Trending"], ["latest", "🆕 Latest"], ["popular", "👁 Most viewed"], ["subs", "📺 Subscriptions"]];
  function searchBar(q = "") {
    const i = h("input", { type: "search", name: "q", value: q, placeholder: "Search videos, Shorts, channels, playlists", "aria-label": "Search videos", enterkeyhint: "search" });
    const f = h("form", { cls: "vsearch", role: "search" }, i, h("button", { cls: "btn", "aria-label": "Search" }, "🔍"));
    f.onsubmit = e => { e.preventDefault(); const t = i.value.trim(); if (t) go("#/watch/search/" + encodeURIComponent(t)); };
    return f;
  }
  const topLinks = () => h("div", { cls: "quick" }, h("a", { href: me() ? "#/upload" : "#/signup" }, "＋ Publish video"), h("a", { href: "#/shorts" }, "📱 Shorts"), h("a", { href: "#/live" }, "🔴 Live"),
    h("a", { href: me() ? "#/library" : "#/login" }, "📚 Library"), me() && h("a", { href: "#/studio" }, "📊 Studio"));
  async function watchHome(sort, cat) {
    sort = TABS.some(t => t[0] === sort) ? sort : "home";
    if (sort === "subs" && !me()) return needLogin("Please log in to see videos from channels you subscribe to.");
    const tabs = h("div", { cls: "tabs" }, TABS.filter(t => t[0] !== "subs" || me()).map(([k, label]) => h("a", { href: "#/watch/" + k, cls: sort === k && !cat ? "on" : "" }, label)));
    const chips = h("div", { cls: "vchips" }, h("a", { href: "#/watch/" + sort, cls: !cat ? "on" : "" }, "All"), CATS.map(c => h("a", { href: "#/watch/cat/" + encodeURIComponent(c), cls: cat === c ? "on" : "" }, c)));
    const shelf = h("div"), cont = h("div"), list = h("div", { cls: "vgrid" });
    show(h("h1", { text: "Watch" }), searchBar(), topLinks(), tabs, chips, cont, shelf, list);
    // Continue watching, and a Shorts shelf, on Home.
    if (sort === "home" && !cat) {
      if (me()) api("/api/s/history").then(d => { const go2 = d.videos.filter(v => v.resume > 0 && v.kind !== "short").slice(0, 6); if (go2.length) cont.append(h("h2", { text: "▶ Continue watching" }), h("div", { cls: "vshelf" }, go2.map(v => tile(v, { href: vlink(v, "/t" + v.resume) })))); }).catch(() => {});
      api("/api/s/videos?type=short&sort=trending").then(d => { if (d.videos.length) shelf.append(h("div", { cls: "row" }, h("h2", { cls: "grow", text: "📱 Shorts" }), h("a", { cls: "sbtn", href: "#/shorts" }, "See all")), h("div", { cls: "vshelf shorts" }, d.videos.slice(0, 12).map(v => tile(v, { noChan: true })))); }).catch(() => {});
    }
    const qs = "sort=" + (cat ? "trending" : sort) + (cat ? "&cat=" + encodeURIComponent(cat) : "") + (sort === "home" && !cat ? "&type=video" : "");
    await pager(list, skip => "/api/s/videos?" + qs + "&skip=" + skip, d => d.videos.map(v => tile(v)),
      sort === "subs" ? "Videos from channels you subscribe to show here. Tap Subscribe on any channel." : "No videos here yet. Be the first to publish one!");
  }
  // Fills a list page by page with a "Show more" button.
  async function pager(list, url, render, empty, skip = 0) {
    let d; try { d = await api(url(skip)); } catch (e) { list.append(h("p", { cls: "msg bad", text: e.message })); return null; }
    const items = render(d);
    if (!items.length && !skip) list.append(h("p", { cls: "empty", text: empty }));
    list.append(...items);
    if (d.more) { const b = h("button", { cls: "sbtn loadmore" }, "Show more"); b.onclick = () => { b.remove(); pager(list, url, render, empty, d.next); }; list.after(b); later(() => b.remove()); }
    return d;
  }

  // ---------- search with filters ----------
  async function searchPage(q) {
    const f = JSON.parse(store("qi_vfilters") || "{}");
    const sel = (name, label, opts) => { const s = h("select", { name, "aria-label": label }, opts.map(([v, t]) => h("option", { value: v, selected: (f[name] || "") === v }, t))); s.onchange = () => { f[name] = s.value; store("qi_vfilters", JSON.stringify(f)); searchPage(q); }; return s; };
    const filters = h("details", { cls: "card vfilters", open: Object.values(f).some(Boolean) }, h("summary", {}, "⚙ Filters"),
      h("div", { cls: "vfgrid" },
        sel("type", "Type", [["", "All types"], ["video", "Videos"], ["short", "Shorts"], ["live", "Live now"]]),
        sel("date", "Upload date", [["", "Any time"], ["hour", "Last hour"], ["today", "Today"], ["week", "This week"], ["month", "This month"], ["year", "This year"]]),
        sel("len", "Length", [["", "Any length"], ["short", "Under 4 minutes"], ["medium", "4–20 minutes"], ["long", "Over 20 minutes"]]),
        sel("cat", "Category", [["", "All categories"], ...CATS.map(c => [c, c])]),
        sel("sort", "Sort by", [["", "Relevance"], ["latest", "Upload date"], ["popular", "View count"], ["trending", "Trending"], ["oldest", "Oldest"]])));
    const list = h("div", { cls: "vlist" }), extra = h("div");
    show(h("h1", { text: "Search" }), searchBar(q), filters, extra, list);
    const qs = "q=" + encodeURIComponent(q) + Object.entries(f).filter(([, v]) => v).map(([k, v]) => "&" + k + "=" + encodeURIComponent(v)).join("");
    const d = await pager(list, skip => "/api/s/videos?" + qs + "&skip=" + skip, d => d.videos.map(v => tile(v, { row: true })), "Nothing found. Try other words or fewer filters.");
    if (d && d.channels && d.channels.length) extra.append(h("h2", { text: "Channels" }), h("div", { cls: "list" }, d.channels.map(c => chanRow(c))));
    if (d && d.playlists && d.playlists.length) extra.append(h("h2", { text: "Playlists" }), h("div", { cls: "vgrid" }, d.playlists.map(plTile)));
    if (d && (d.channels || []).length + (d.playlists || []).length && d.videos.length) extra.append(h("h2", { text: "Videos" }));
  }
  const chanRow = c => h("a", { cls: "li", href: chanHref(c) }, avatar(c), h("span", { cls: "grow" }, h("b", { text: c.name }),
    h("div", { cls: "last", text: (c.page ? "Page · " : "") + "@" + c.username + " · " + plural(c.subscribers, "subscriber") + " · " + plural(c.videos, "video") })));
  const plTile = pl => h("a", { cls: "vt", href: "#/pl/" + pl.id }, h("span", { cls: "thumb plthumb" }, pl.first ? thumbOf(pl.first) : h("span", { cls: "vthumb-alt", text: "▶" }), h("i", { text: "☰ " + pl.count })),
    h("span", {}, h("b", { text: (pl.public ? "" : "🔒 ") + pl.title }), h("small", { cls: "muted", text: (pl.owner ? pl.owner.name + " · " : "") + "Playlist · " + plural(pl.count, "video") })));

  // ---------- the watch page ----------
  async function videoPage(id, extra) {
    const plId = /^l\d+$/.test(extra || "") ? Number(extra.slice(1)) : 0, startAt = /^t\d+$/.test(extra || "") ? Number(extra.slice(1)) : null;
    let d; try { d = await api("/api/s/videos/" + id + (plId ? "?list=" + plId : "")); } catch (e) { return show(h("p", { cls: "empty", text: e.message }), h("p", {}, h("a", { cls: "sbtn", href: "#/watch" }, "← Watch"))); }
    const v = d.video, ch = d.channel, pl = d.playlist;
    if (v.kind === "live") return go("#/live/" + v.id);
    let counted = false;
    const countView = () => { if (counted || v.status !== "ok") return; counted = true; api(`/api/s/videos/${v.id}/view`, { body: {} }).then(r => { v.views = r.views; stats(); }).catch(() => {}); };
    // After the video: next in the playlist, or (with Autoplay on) the first "Up next".
    const auto = store("qi_vauto") !== "0";
    const nextOne = () => { if (pl) { const i = pl.videos.findIndex(z => z.id === v.id); return pl.videos[i + 1] ? vlink(pl.videos[i + 1], "/l" + pl.id) : null; } return auto && d.next[0] ? vlink(d.next[0]) : null; };
    let p = null;
    if (v.yt) {
      p = ytPlayer(v.yt, startAt != null ? startAt : v.resume > 10 ? v.resume : 0, s => {
        if (s === 1) countView();
        if (s === 0) { const n = nextOne(); if (n) { alertNote("Playing the next video…"); const t = setTimeout(() => go(n), 2500); later(() => clearTimeout(t)); } }
      });
      // Watch time and "continue watching": every 15 seconds of playing.
      let acc = 0; const iv = setInterval(() => {
        if (p.st.s === 1) acc++;
        if (acc >= 15) { api(`/api/s/videos/${v.id}/progress`, { body: { t: p.st.t, d: p.st.d, watched: acc } }).catch(() => {}); acc = 0; }
      }, 1000);
      later(() => { clearInterval(iv); if (acc > 1 || p.st.t > 0) api(`/api/s/videos/${v.id}/progress`, { body: { t: p.st.t, d: p.st.d, watched: acc } }).catch(() => {}); });
      // If the player cannot report (an old browser, a blocker), the view still counts after a few seconds.
      const fb = setTimeout(() => { if (!p.st.got) countView(); }, 6000); later(() => clearTimeout(fb));
    } else countView();
    const seek = p ? p.seek : null;
    const player = p ? p.el : v.video ? h("video", { cls: "player", src: v.video, poster: v.poster || null, controls: true, playsinline: true, autoplay: true, preload: "metadata" }) : playerOf(v, "player yt" + (v.ig ? " vert" : ""));

    // Like / dislike (counts shown openly), share, save, Watch later, report.
    const likeB = h("button", { type: "button", cls: "sbtn" }), disB = h("button", { type: "button", cls: "sbtn" });
    const paintVote = () => { likeB.textContent = (v.vote === 1 ? "👍 " : "👍🏻 ") + num(v.likes); likeB.classList.toggle("main", v.vote === 1); disB.textContent = "👎 " + num(v.dislikes); disB.classList.toggle("dark", v.vote === -1); likeB.title = "I like this"; disB.title = "I dislike this"; };
    const vote = async n => { if (!me()) return needLogin("Please log in to like or dislike videos."); try { const r = await api(`/api/s/videos/${v.id}/vote`, { body: { vote: v.vote === n ? 0 : n } }); Object.assign(v, r); paintVote(); stats(); } catch (e) { alertNote(e.message); } };
    likeB.onclick = () => vote(1); disB.onclick = () => vote(-1); paintVote();
    const ratio = h("span", { cls: "vratio" }, h("span"));
    const shareB = h("button", { type: "button", cls: "sbtn", onclick: () => shareSheet(v, p && (() => p.st.t)) });
    H.onShare = z => { if (z.id === v.id) { shareB.textContent = "↗ Share · " + num(v.shares); stats(); } };
    shareB.textContent = "↗ Share · " + num(v.shares);
    const laterB = h("button", { type: "button", cls: "sbtn" });
    const paintLater = () => { laterB.textContent = v.later ? "🕒 Saved" : "🕒 Later"; laterB.classList.toggle("main", v.later); };
    laterB.onclick = async () => { if (!me()) return needLogin("Please log in to save videos."); try { await api(`/api/s/videos/${v.id}/later`, { body: { on: !v.later } }); v.later = !v.later; v.saves += v.later ? 1 : -1; paintLater(); stats(); } catch (e) { alertNote(e.message); } };
    paintLater();
    const acts = h("div", { cls: "vacts" }, h("span", { cls: "vvote" }, likeB, disB, ratio), shareB, h("button", { type: "button", cls: "sbtn", onclick: () => saveSheet(v) }, "💾 Save"), laterB,
      v.mine ? h("a", { cls: "sbtn", href: vlink(v, "/edit") }, "✏️ Edit") : h("button", { type: "button", cls: "sbtn", onclick: () => reportVideo(v) }, "⚑ Report"),
      v.mine && h("a", { cls: "sbtn", href: ch.page ? "#/studio/pg/" + ch.username : "#/studio" }, "📊 Stats"));

    // Subscribe (= follow the member or Page), with the count.
    const subs = h("small", { cls: "muted" });
    const paintSubs = () => { subs.textContent = plural(ch.subscribers, "subscriber") + " · " + plural(ch.videos, "video"); };
    paintSubs();
    const sub = !ch.mine && h("button", { cls: "sbtn" });
    const paintSub = () => { if (!sub) return; sub.textContent = ch.subscribed ? "🔔 Subscribed" : "Subscribe"; sub.className = "sbtn " + (ch.subscribed ? "" : "dark subscribe"); };
    if (sub) sub.onclick = async () => {
      if (!me()) return needLogin("Please log in to subscribe.");
      try { await api(ch.page ? `/api/s/pages/${ch.username}/follow` : `/api/s/users/${ch.username}/follow`, { body: { follow: !ch.subscribed } }); ch.subscribed = !ch.subscribed; ch.subscribers += ch.subscribed ? 1 : -1; paintSub(); paintSubs(); if (ch.subscribed) alertNote("Subscribed. You will get an alert for new videos."); } catch (e) { alertNote(e.message); }
    };
    paintSub();

    // Description: views, date, category, tags, chapters (clickable), the text with clickable times.
    const meta = h("p", { cls: "vmeta" });
    const stats = () => {
      meta.replaceChildren(h("b", { text: plural(v.views, "view") + " · " + new Date(v.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) }),
        ...(v.category ? [" · ", h("a", { href: "#/watch/cat/" + encodeURIComponent(v.category), text: v.category })] : []), " ", ...(v.tags || []).map(t => h("a", { cls: "vtag", href: "#/watch/search/" + encodeURIComponent(t), text: "#" + t })));
      const tot = v.likes + v.dislikes; ratio.firstChild.style.width = (tot ? 100 * v.likes / tot : 100) + "%"; ratio.title = tot ? Math.round(100 * v.likes / tot) + "% liked" : "";
      statBox.replaceChildren(...[["👁", "Views", v.views], ["👍", "Likes", v.likes], ["👎", "Dislikes", v.dislikes], ["💬", "Comments", v.comments], ["↗", "Shares", v.shares], ["💾", "Saves", v.saves], ["⏱", "Watch time", v.watchMinutes]]
        .map(([e, l, n]) => h("span", {}, h("b", { text: e + " " + (l === "Watch time" ? wtime(n) : num(n)) }), h("small", { text: l }))));
    };
    const statBox = h("div", { cls: "vstats" });
    stats();
    const chapters = v.chapters.length > 0 && h("div", { cls: "vchapters" }, h("b", { text: "Chapters" }), v.chapters.map(c => h("button", { type: "button", onclick: () => seek ? seek(c.t) : null }, h("span", { text: dur(c.t) }), c.title)));
    const desc = h("details", { cls: "card vdesc", open: (v.about || "").length < 200 }, h("summary", {}, meta), v.about && h("div", { cls: "vabout" }, timeText(v.about, seek)), statBox,
      v.yt && h("p", { cls: "muted small" }, "Plays from YouTube. ", h("a", { href: "https://www.youtube.com/watch?v=" + v.yt, target: "_blank", rel: "noopener" }, "Open on YouTube")),
      v.fb && h("p", { cls: "muted small" }, h("a", { href: v.fb, target: "_blank", rel: "noopener" }, "Open on Facebook")));

    // Playlist panel (when playing a playlist).
    const plBox = pl && h("div", { cls: "card vplbox" }, h("div", { cls: "row" }, h("a", { cls: "grow", href: "#/pl/" + pl.id }, h("b", { text: pl.title })), h("small", { cls: "muted", text: (pl.videos.findIndex(z => z.id === v.id) + 1) + " / " + pl.videos.length })),
      h("div", { cls: "vpllist" }, pl.videos.map((z, i) => h("a", { href: vlink(z, "/l" + pl.id), cls: "row" + (z.id === v.id ? " on" : "") }, h("small", { text: z.id === v.id ? "▶" : String(i + 1) }), h("span", { cls: "thumb sm" }, thumbOf(z)), h("span", { cls: "grow clamp2", text: z.title })))));
    const autoBox = !pl && h("label", { cls: "row muted small", style: "justify-content:flex-end" }, (() => { const c = h("input", { type: "checkbox", style: "width:auto", checked: auto }); c.onchange = () => store("qi_vauto", c.checked ? "1" : "0"); return c; })(), "Autoplay next");

    const comments = h("section", { cls: "vcomments" });
    show(h("div", { cls: "watch" }, player),
      v.status === "pending" && h("p", { cls: "note", text: "Only you can see this until the site owner checks it." }),
      h("h1", { cls: "vtitle", text: v.title }),
      h("div", { cls: "row vchan" }, h("a", { cls: "row who grow", href: chanHref(ch) }, avatar(ch), h("span", { cls: "grow" }, h("b", { text: ch.name }), subs)), sub),
      acts, chapters, desc, plBox, comments,
      h("div", { cls: "row" }, h("h2", { cls: "grow", text: "Up next" }), autoBox), h("div", { cls: "vgrid" }, d.next.map(z => tile(z))));
    commentsBox(comments, v, seek);
  }

  // ---------- comments: threaded, likes, ❤ from the creator, pinned, Top / Newest ----------
  async function commentsBox(box, v, seek, sort = "top") {
    let d; try { d = await api(`/api/s/videos/${v.id}/comments?sort=${sort}`); } catch (e) { return box.replaceChildren(h("p", { cls: "msg bad", text: e.message })); }
    const sorter = h("select", { "aria-label": "Sort comments", style: "width:auto" }, h("option", { value: "top", selected: sort === "top" }, "Top comments"), h("option", { value: "new", selected: sort === "new" }, "Newest first"));
    sorter.onchange = () => commentsBox(box, v, seek, sorter.value);
    const head = h("div", { cls: "row" }, h("h2", { cls: "grow", text: "💬 " + plural(d.count, "comment") }), sorter);
    const form = (parent, onDone) => {
      if (d.off) return h("p", { cls: "muted", text: "Comments are turned off for this video." });
      if (!me()) return h("p", { cls: "muted" }, h("a", { href: "#/login" }, "Log in"), " to comment.");
      const ta = h("textarea", { maxlength: 2000, rows: 2, required: true, placeholder: parent ? "Add a reply…" : "Add a comment… (be kind; type 1:23 to point to a moment)" });
      const m = msgBox(), f = h("form", { cls: "vcform" }, avatar(me(), "sm"), h("div", { cls: "grow" }, ta, h("div", { cls: "row" }, h("span", { cls: "grow" }), parent && h("button", { type: "button", cls: "sbtn", onclick: () => f.remove() }, "Cancel"), h("button", { cls: "btn" }, parent ? "Reply" : "Comment")), m));
      f.onsubmit = async e => { e.preventDefault(); try { await api(`/api/s/videos/${v.id}/comments`, { body: { text: ta.value, parent } }); v.comments++; onDone ? onDone() : commentsBox(box, v, seek, "new"); } catch (err) { say(m, err.message); } };
      return f;
    };
    const one = (c, top) => {
      const likeB = h("button", { type: "button", cls: "cbtn" + (c.liked ? " on" : ""), text: "👍 " + (c.likes || "") });
      likeB.onclick = async () => { if (!me()) return needLogin("Please log in to like comments."); try { const r = await api(`/api/s/vcomments/${c.id}/like`, { body: { on: !c.liked } }); c.liked = r.liked; c.likes = r.likes; likeB.textContent = "👍 " + (c.likes || ""); likeB.classList.toggle("on", c.liked); } catch (e) { alertNote(e.message); } };
      const replies = h("div", { cls: "creplies" });
      const replyB = top && !d.off && h("button", { type: "button", cls: "cbtn", text: "Reply" });
      if (replyB) replyB.onclick = () => { if (!me()) return needLogin("Please log in to reply."); if (!replies.querySelector("form")) replies.prepend(form(c.id, () => commentsBox(box, v, seek, sort))); };
      const row = h("div", { cls: "vc" + (c.pinned ? " pinned" : "") }, h("a", { href: "#/u/" + c.user.username }, avatar(c.user, "sm")),
        h("div", { cls: "grow" },
          c.pinned && h("small", { cls: "muted", text: "📌 Pinned by the creator" }),
          h("div", { cls: "row" }, h("a", { cls: "who" + (c.byCreator ? " creator" : ""), href: "#/u/" + c.user.username, text: "@" + c.user.username }), h("small", { cls: "muted grow", text: ago(c.created_at) })),
          h("div", { cls: "tx" }, timeText(c.text, seek)), c.status === "pending" && h("small", { cls: "muted", text: "Waiting for a check; only you can see it." }),
          h("div", { cls: "row cacts" }, likeB, replyB, c.hearted && h("span", { cls: "heart", title: "Loved by the creator", text: "❤️" })), replies));
      menu(row, [
        c.canPin && top && [c.pinned ? "📌 Unpin" : "📌 Pin to top", async () => { try { await api(`/api/s/vcomments/${c.id}/pin`, { body: { pin: !c.pinned } }); commentsBox(box, v, seek, sort); } catch (e) { alertNote(e.message); } }],
        c.canPin && [c.hearted ? "💔 Remove heart" : "❤️ Heart (loved by creator)", async () => { try { await api(`/api/s/vcomments/${c.id}/heart`, { body: { on: !c.hearted } }); commentsBox(box, v, seek, sort); } catch (e) { alertNote(e.message); } }],
        c.canDelete && ["🗑 Delete", async () => { if (!confirm("Delete this comment?")) return; try { await api(`/api/s/comments/${c.id}/delete`, { body: {} }); commentsBox(box, v, seek, sort); } catch (e) { alertNote(e.message); } }],
        !c.mine && me() && ["⚑ Report", () => report("comment", c.id)],
      ]);
      if (top && c.replies.length) {
        const list = h("div", { hidden: c.replies.length > 2 }, c.replies.map(r => one(r, false)));
        const t = h("button", { type: "button", cls: "cbtn more", text: "▾ " + plural(c.replies.length, "reply").replace("replys", "replies") });
        t.onclick = () => { list.hidden = !list.hidden; t.textContent = (list.hidden ? "▾ " : "▴ ") + c.replies.length + (c.replies.length === 1 ? " reply" : " replies"); };
        t.textContent = (list.hidden ? "▾ " : "▴ ") + c.replies.length + (c.replies.length === 1 ? " reply" : " replies");
        replies.append(t, list);
      }
      return row;
    };
    box.replaceChildren(head, form(null), ...(d.comments.length ? d.comments.map(c => one(c, true)) : [h("p", { cls: "muted", text: d.off ? "" : "No comments yet. Start the conversation!" })]));
  }

  // ---------- publish or edit a video (a link; nothing is uploaded) ----------
  async function uploadPage(editId, pageHandle) {
    if (!me()) return needLogin("Please log in or create a free account to publish videos.");
    let old = null;
    if (editId) { try { old = (await api("/api/s/videos/" + editId)).video; } catch (e) { return show(h("p", { cls: "empty", text: e.message })); } if (!old.mine) return go(vlink(old)); }
    const pages = (await api("/api/s/pages").catch(() => ({ mine: [] }))).mine.filter(x => !x.closed);
    const oldLink = old ? (old.yt ? "https://www.youtube.com/watch?v=" + old.yt : old.fb || (old.ig ? "https://www.instagram.com/reel/" + old.ig + "/" : "")) : "";
    const m = msgBox(), prev = h("div", { cls: "vprev" });
    const link = h("input", { name: "link", type: "url", required: true, maxlength: 500, value: oldLink, placeholder: "https://youtube.com/watch?v=…  or a Facebook / Instagram video link", autocapitalize: "none" });
    const title = h("input", { name: "title", required: true, maxlength: 120, value: old ? old.title : "", placeholder: "Title (what is the video about?)" });
    const about = h("textarea", { name: "about", maxlength: 5000, rows: 6, placeholder: "Description. Add chapters with times, one per line:\n0:00 Start\n1:30 How to stand in a queue\n4:10 Thank you" }, old ? old.about || "" : "");
    const cat = h("select", { name: "category" }, CATS.map(c => h("option", { value: c, selected: (old ? old.category || "Other" : "Queue & discipline") === c }, c)));
    const tags = h("input", { name: "tags", maxlength: 400, value: old ? (old.tags || []).join(", ") : "", placeholder: "Tags, separated by commas (e.g. queue, mumbai local, discipline)" });
    const len = h("input", { name: "duration", maxlength: 8, value: old && old.duration ? dur(old.duration) : "", placeholder: "Length, like 4:25 (optional; YouTube fills it in by itself)", inputmode: "numeric" });
    const cOff = h("input", { type: "checkbox", name: "commentsOff", style: "width:auto", checked: old ? false : false });
    if (old) api(`/api/s/videos/${old.id}/comments`).then(d => { cOff.checked = d.off; }).catch(() => {});
    const as = !old && pages.length ? h("select", { name: "page", "aria-label": "Publish as" }, h("option", { value: "" }, "Publish on my channel (" + me().name + ")"), pages.map(x => h("option", { value: x.handle, selected: x.handle === pageHandle }, "Publish on Page: " + x.name))) : null;
    const agree = h("input", { type: "checkbox", required: true, style: "width:auto" });
    const lookup = async () => {
      const l = link.value.trim(); if (!l) return;
      try { const r = await api("/api/s/videos-lookup?link=" + encodeURIComponent(l)); prev.replaceChildren(r.thumb ? h("img", { src: r.thumb, alt: "" }) : h("span", { cls: "vthumb-alt", text: r.source }), h("small", { cls: "muted", text: r.source + (r.short ? " · this will show in Shorts" : "") + (r.author ? " · " + r.author : "") })); if (r.title && !title.value) title.value = r.title; say(m, "", true); }
      catch (e) { prev.replaceChildren(); say(m, e.message); }
    };
    link.onchange = lookup; link.onpaste = () => setTimeout(lookup, 50);
    const f = h("form", { cls: "card compose vupload" },
      h("h1", { text: old ? "Edit video" : "Publish a video" }),
      h("p", { cls: "muted", text: "First put your video on YouTube (or Facebook or Instagram), then paste its link here. Nothing is uploaded to our server; it plays through their player. Shorts links go to Shorts by themselves." }),
      h("div", { cls: "vrules" }, h("b", { text: "⛔ Rules: " }), RULES),
      h("label", {}, "Video link", link), prev, h("label", {}, "Title", title), h("label", {}, "Description and chapters", about),
      H.writeHelp && H.writeHelp(about, "post", 5000),
      h("div", { cls: "vfgrid" }, h("label", {}, "Category", cat), h("label", {}, "Length", len)), h("label", {}, "Tags", tags), as,
      h("label", { cls: "row" }, cOff, "Turn off comments for this video"),
      h("label", { cls: "row" }, agree, h("span", {}, "I made this video or have the right to share it, and it has ", h("b", { text: "no pornographic, obscene, nude or sexual content" }), " and follows the ", h("a", { href: "/legal/community-guidelines", target: "_blank" }, "Community rules"), ".")),
      h("div", { cls: "row" }, h("button", { cls: "btn" }, old ? "Save" : "Publish"), h("a", { cls: "sbtn", href: old ? vlink(old) : "#/watch" }, "Cancel"),
        old && h("button", { type: "button", cls: "sbtn", onclick: async () => { if (!confirm("Delete this video forever?")) return; try { await api(`/api/s/posts/${old.id}/delete`, { body: {} }); go("#/watch"); } catch (e) { say(m, e.message); } } }, "🗑 Delete")), m);
    f.onsubmit = async e => {
      e.preventDefault(); say(m, old ? "Saving…" : "Publishing…", true);
      const body = { link: link.value, title: title.value, about: about.value, category: cat.value, tags: tags.value, duration: len.value, commentsOff: cOff.checked, page: as && as.value || undefined };
      try { const r = await api(old ? "/api/s/videos/" + old.id : "/api/s/videos", { body }); go(r.video.short ? "#/shorts/" + r.video.id : vlink(r.video)); if (r.video.status === "pending") setTimeout(() => alertNote("Your video will appear after a quick check by the site owner."), 400); }
      catch (err) { say(m, err.message); }
    };
    show(f);
    if (oldLink) lookup();
  }

  // ---------- channel page ----------
  async function channelPage(kind, name, tab = "home") {
    let d; try { d = await api("/api/s/channel?" + (kind === "pg" ? "page=" : "user=") + encodeURIComponent(name)); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const c = d.channel, base = "#/c/" + kind + "/" + c.username;
    const sub = !c.mine && h("button", { cls: "sbtn" + (c.subscribed ? "" : " dark subscribe") }, c.subscribed ? "🔔 Subscribed" : "Subscribe");
    if (sub) sub.onclick = async () => { if (!me()) return needLogin("Please log in to subscribe."); try { await api(c.page ? `/api/s/pages/${c.username}/follow` : `/api/s/users/${c.username}/follow`, { body: { follow: !c.subscribed } }); channelPage(kind, name, tab); } catch (e) { alertNote(e.message); } };
    const tabs = h("div", { cls: "tabs" }, [["home", "Home"], ["videos", "Videos"], ["shorts", "Shorts"], ["live", "Live"], ["playlists", "Playlists"], ["about", "About"]].map(([k, l]) => h("a", { href: base + (k === "home" ? "" : "/" + k), cls: tab === k ? "on" : "" }, l)));
    const body = h("div");
    const chq = (kind === "pg" ? "page=" : "user=") + encodeURIComponent(c.username);
    const findIn = h("input", { type: "search", placeholder: "Search this channel", "aria-label": "Search this channel" });
    findIn.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); body.replaceChildren(); const l = h("div", { cls: "vgrid" }); body.append(l); pager(l, s => `/api/s/videos?${chq}&q=${encodeURIComponent(findIn.value)}&skip=${s}`, d => d.videos.map(v => tile(v, { noChan: true })), "Nothing found on this channel."); } };
    show(h("div", { cls: "vbanner" }),
      h("div", { cls: "vchead" }, avatar(c, "xl"), h("div", { cls: "grow" }, h("h1", { text: c.name }), h("p", { cls: "muted", text: (c.page ? "Page · " : "") + "@" + c.username + " · " + plural(c.subscribers, "subscriber") + " · " + plural(c.videos, "video") }),
        h("p", { cls: "muted small", text: "👁 " + plural(c.views, "view") + " · 👍 " + plural(c.likes, "like") + " · 📱 " + plural(c.shorts, "Short") })), sub,
        c.mine && h("a", { cls: "sbtn main", href: c.page ? "#/upload/" + c.username : "#/upload" }, "＋ Publish"), c.mine && h("a", { cls: "sbtn", href: c.page ? "#/studio/pg/" + c.username : "#/studio" }, "📊 Studio")),
      tabs, findIn, body);
    const list = cls => { const l = h("div", { cls: cls || "vgrid" }); body.append(l); return l; };
    if (tab === "home") {
      const pop = await api(`/api/s/videos?${chq}&sort=popular&type=video`).catch(() => ({ videos: [] }));
      const lat = await api(`/api/s/videos?${chq}&sort=latest`).catch(() => ({ videos: [] }));
      if (!lat.videos.length) body.append(h("p", { cls: "empty", text: c.mine ? "Your channel has no videos yet. Publish your first one!" : "No videos yet." }));
      if (pop.videos[0]) body.append(h("h2", { text: "⭐ Most viewed" }), h("div", { cls: "vshelf" }, pop.videos.slice(0, 8).map(v => tile(v, { noChan: true }))));
      if (lat.videos.length) body.append(h("h2", { text: "🆕 Latest" }), grid(lat.videos.slice(0, 12), { noChan: true }));
      if (d.playlists.length) body.append(h("h2", { text: "☰ Playlists" }), h("div", { cls: "vshelf" }, d.playlists.map(plTile)));
    } else if (tab === "videos" || tab === "shorts" || tab === "live") {
      const s = store("qi_vchsort") || "latest";
      const sorts = h("div", { cls: "vchips" }, [["latest", "Latest"], ["popular", "Popular"], ["oldest", "Oldest"]].map(([k, l]) => h("a", { href: "#", cls: s === k ? "on" : "", onclick: e => { e.preventDefault(); store("qi_vchsort", k); channelPage(kind, name, tab); } }, l)));
      body.append(sorts);
      pager(list(), sk => `/api/s/videos?${chq}&sort=${s}&type=${tab === "videos" ? "video" : tab === "shorts" ? "short" : "live"}&skip=${sk}`, d => d.videos.map(v => tile(v, { noChan: true })), "Nothing here yet.");
    } else if (tab === "playlists") {
      body.append(c.mine ? h("p", {}, h("button", { cls: "sbtn main", type: "button", onclick: () => newPlaylist(c.page ? c.username : null) }, "＋ New playlist")) : "",
        d.playlists.length ? h("div", { cls: "vgrid" }, d.playlists.map(plTile)) : h("p", { cls: "empty", text: "No playlists yet." }));
    } else {
      body.append(h("div", { cls: "card" }, c.about ? h("p", { style: "white-space:pre-wrap" }, richText(c.about)) : h("p", { cls: "muted", text: "No description." }),
        h("p", { cls: "muted", text: "Joined " + new Date(c.joined).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) }),
        h("p", { text: "👁 " + plural(c.views, "view") + " · 👍 " + plural(c.likes, "like") + " · 🎬 " + plural(c.videos, "video") + " · 👥 " + plural(c.subscribers, "subscriber") }),
        h("p", {}, h("a", { href: (c.page ? "#/pg/" : "#/u/") + c.username }, c.page ? "Open the Page" : "Open the profile"), !c.mine && me() && [" · ", h("a", { href: "#", onclick: e => { e.preventDefault(); report(c.page ? "page" : "user", c.username); } }, "⚑ Report channel")])));
    }
  }
  function newPlaylist(page) {
    const m = msgBox(), t = h("input", { maxlength: 100, required: true, placeholder: "Playlist name" }), a = h("textarea", { maxlength: 1000, rows: 2, placeholder: "About (optional)" });
    const pub = h("select", {}, h("option", { value: "1" }, "🌐 Public: anyone can see it"), h("option", { value: "0" }, "🔒 Private: only me"));
    const f = h("form", {}, t, a, pub, h("button", { cls: "btn" }, "Create"), m);
    const s = modal("New playlist", f);
    f.onsubmit = async e => { e.preventDefault(); try { const r = await api("/api/s/playlists", { body: { title: t.value, about: a.value, public: pub.value === "1", page: page || undefined } }); s.close(); go("#/pl/" + r.playlist.id); } catch (err) { say(m, err.message); } };
  }

  // ---------- Library, history, Watch later, liked, playlists ----------
  async function libraryPage() {
    if (!me()) return needLogin("Please log in to see your Library.");
    let d; try { d = await api("/api/s/library"); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const sec = (title, href, list, count) => [h("div", { cls: "row" }, h("h2", { cls: "grow", text: title + (count != null ? " · " + count : "") }), href && h("a", { cls: "sbtn", href }, "See all")),
      list.length ? h("div", { cls: "vshelf" }, list.map(v => tile(v))) : h("p", { cls: "muted", text: "Nothing yet." })];
    show(h("h1", { text: "📚 Library" }), topLinks(),
      ...sec("🕘 History", "#/history", d.history, d.counts.history), d.paused && h("p", { cls: "note", text: "Your watch history is paused." }),
      ...sec("🕒 Watch later", "#/later", d.later, d.counts.later), ...sec("👍 Liked videos", "#/liked", d.liked, d.counts.liked),
      h("div", { cls: "row" }, h("h2", { cls: "grow", text: "☰ My playlists" }), h("button", { cls: "sbtn main", type: "button", onclick: () => newPlaylist() }, "＋ New")),
      d.playlists.length ? h("div", { cls: "vgrid" }, d.playlists.map(plTile)) : h("p", { cls: "muted", text: "Make playlists to keep videos together, and share them." }));
  }
  async function historyPage(q = "") {
    if (!me()) return needLogin("Please log in to see your history.");
    const list = h("div", { cls: "vlist" });
    const s = h("input", { type: "search", value: q, placeholder: "Search your watch history" });
    s.onkeydown = e => { if (e.key === "Enter") historyPage(s.value); };
    const pause = h("button", { type: "button", cls: "sbtn" }), clear = h("button", { type: "button", cls: "sbtn" }, "🗑 Clear all");
    clear.onclick = async () => { if (!confirm("Clear all your watch history?")) return; await api("/api/s/history", { body: { clear: true } }).catch(() => {}); historyPage(); };
    show(h("h1", { text: "🕘 Watch history" }), s, h("div", { cls: "row", style: "margin:8px 0;flex-wrap:wrap" }, pause, clear), list);
    const d = await pager(list, sk => "/api/s/history?q=" + encodeURIComponent(q) + "&skip=" + sk, d => d.videos.map(v => tile(v, { row: true, href: v.resume ? vlink(v, "/t" + v.resume) : tileHref(v),
      extra: [["✕ Remove from history", async () => { await api("/api/s/history", { body: { remove: v.id } }).catch(() => {}); historyPage(q); }]] })), "No videos in your history.");
    if (d) { pause.textContent = d.paused ? "▶ Turn history on" : "⏸ Pause history"; pause.onclick = async () => { await api("/api/s/history", { body: { pause: !d.paused } }).catch(() => {}); historyPage(q); }; }
  }
  async function simpleList(title, url, empty, extra) {
    if (!me()) return needLogin();
    let d; try { d = await api(url); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    show(h("h1", { text: title }), d.videos.length ? h("div", { cls: "vlist" }, d.videos.map(v => tile(v, { row: true, extra: extra && extra(v) }))) : h("p", { cls: "empty", text: empty }));
  }
  async function playlistPage(id) {
    let d; try { d = await api("/api/s/playlists/" + id); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    const pl = d.playlist, link = location.origin + "/community#/pl/" + pl.id;
    const edit = () => {
      const m = msgBox(), t = h("input", { maxlength: 100, value: pl.title }), a = h("textarea", { maxlength: 1000, rows: 2 }, pl.about), pub = h("select", {}, h("option", { value: "1", selected: pl.public }, "🌐 Public"), h("option", { value: "0", selected: !pl.public }, "🔒 Private"));
      const f = h("form", {}, t, a, pub, h("div", { cls: "row" }, h("button", { cls: "btn" }, "Save"), h("button", { type: "button", cls: "sbtn", onclick: async () => { if (!confirm("Delete this playlist? (The videos stay.)")) return; await api("/api/s/playlists/" + pl.id, { body: { delete: true } }); s.close(); go("#/library"); } }, "🗑 Delete playlist")), m);
      const s = modal("Edit playlist", f);
      f.onsubmit = async e => { e.preventDefault(); try { await api("/api/s/playlists/" + pl.id, { body: { title: t.value, about: a.value, public: pub.value === "1" } }); s.close(); playlistPage(id); } catch (err) { say(m, err.message); } };
    };
    const act = (body) => api("/api/s/playlists/" + pl.id, { body }).then(() => playlistPage(id)).catch(e => alertNote(e.message));
    show(h("div", { cls: "card vplhead" }, pl.first && h("span", { cls: "thumb" }, thumbOf(pl.first)),
        h("h1", { text: pl.title }), h("p", { cls: "muted", text: (pl.public ? "🌐 Public" : "🔒 Private") + " playlist · " + plural(pl.count, "video") + " · by " + (pl.owner ? pl.owner.name : "") + " · updated " + ago(pl.updated_at) }),
        pl.about && h("p", {}, richText(pl.about)),
        h("div", { cls: "row", style: "flex-wrap:wrap" }, pl.videos[0] && h("a", { cls: "sbtn main", href: vlink(pl.videos[0], "/l" + pl.id) }, "▶ Play all"),
          pl.public && h("button", { type: "button", cls: "sbtn", onclick: () => navigator.share ? navigator.share({ title: pl.title, url: link }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent(pl.title + " " + link), "_blank") }, "↗ Share"),
          pl.mine && h("button", { type: "button", cls: "sbtn", onclick: edit }, "✏️ Edit"))),
      pl.videos.length ? h("div", { cls: "vlist" }, pl.videos.map((v, i) => tile(v, { row: true, href: vlink(v, "/l" + pl.id), extra: pl.mine ? [
        i > 0 && ["⬆ Move up", () => act({ move: v.id, dir: -1 })], i < pl.videos.length - 1 && ["⬇ Move down", () => act({ move: v.id, dir: 1 })], ["✕ Remove from playlist", () => act({ remove: v.id })]] : [] })))
        : h("p", { cls: "empty", text: "No videos in this playlist yet. Tap ⋯ on any video and choose Save to playlist." }));
  }

  // ---------- Studio: private creator stats ----------
  async function studioPage(kind, name) {
    if (!me()) return needLogin("Please log in to see your Studio.");
    let d; try { d = await api("/api/s/channel?" + (kind === "pg" ? "page=" + encodeURIComponent(name) : "user=" + encodeURIComponent(me().username))); } catch (e) { return show(h("p", { cls: "empty", text: e.message })); }
    if (!d.studio) return show(h("p", { cls: "empty", text: "Only the channel's owner can see its Studio." }));
    const s = d.studio, c = d.channel;
    const pages = (await api("/api/s/pages").catch(() => ({ mine: [] }))).mine;
    const pick = pages.length > 0 && h("div", { cls: "vchips" }, h("a", { href: "#/studio", cls: kind !== "pg" ? "on" : "" }, "My channel"), pages.map(p => h("a", { href: "#/studio/pg/" + p.handle, cls: kind === "pg" && name === p.handle ? "on" : "" }, p.name)));
    const max = Math.max(1, ...s.byDay.map(z => z[1]));
    const tiles = [["👥", "Subscribers", c.subscribers, "+" + s.newSubs + " in 28 days"], ["👁", "Views (28 days)", s.views28, num(c.views) + " all time"], ["⏱", "Watch time", s.watchMinutes, "YouTube videos"],
      ["👍", "Likes", c.likes, num(s.dislikes) + " dislikes"], ["💬", "Comments", s.comments, ""], ["↗", "Shares", s.shares, ""], ["💾", "Saves", s.saves, "Watch later"], ["🎬", "Videos", c.videos, num(c.shorts) + " Shorts"]];
    show(h("h1", { text: "📊 Studio · " + c.name }), pick, h("p", { cls: "muted", text: "Only you can see this page." }),
      h("div", { cls: "vtiles" }, tiles.map(([e, l, n, sub]) => h("div", { cls: "card" }, h("small", { cls: "muted", text: e + " " + l }), h("b", { text: l === "Watch time" ? wtime(n) : num(n) }), sub && h("small", { cls: "muted", text: sub })))),
      h("h2", { text: "Views in the last 28 days" }),
      h("div", { cls: "vbars", role: "img", "aria-label": "Views per day for the last 28 days" }, s.byDay.map(([t, n]) => h("span", { title: new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + ": " + plural(n, "view") }, h("i", { style: "height:" + Math.max(2, 100 * n / max) + "%" })))),
      h("div", { cls: "row muted small" }, h("span", { cls: "grow", text: new Date(s.byDay[0][0]).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) }), h("span", { text: "Today" })),
      h("h2", { text: "Top videos" }),
      s.top.length ? h("div", { cls: "vtable" }, h("table", {}, h("tr", {}, ["Video", "Views", "👍", "👎", "💬", "↗", "💾", "⏱ h"].map(x => h("th", { text: x }))),
        s.top.map(v => h("tr", {}, h("td", {}, h("a", { href: v.short ? "#/shorts/" + v.id : "#/v/" + v.id, text: (v.short ? "📱 " : "") + v.title }), v.status !== "ok" && h("small", { cls: "muted", text: " (" + v.status + ")" })),
          [v.views, v.likes, v.dislikes, v.comments, v.shares, v.saves].map(n => h("td", { text: num(n) })), h("td", { text: String(v.watchHours) }))))) : h("p", { cls: "muted", text: "No videos yet." }),
      h("h2", { text: "Latest comments" }),
      s.latestComments.length ? h("div", { cls: "list" }, s.latestComments.map(z => h("a", { cls: "li", href: "#/v/" + z.post_id }, avatar(z.user, "sm"), h("span", { cls: "grow" }, h("b", { text: z.user.name }), h("div", { cls: "last", text: z.text }))))) : h("p", { cls: "muted", text: "No comments yet." }),
      h("p", {}, h("a", { cls: "sbtn main", href: kind === "pg" ? "#/upload/" + name : "#/upload" }, "＋ Publish a video"), " ", h("a", { cls: "sbtn", href: "#/c/" + (kind === "pg" ? "pg/" + name : "u/" + me().username) }, "View channel")));
  }

  // ---------- router: returns true when the address is a video screen ----------
  function route(a, b, c, d) {
    cleanup.forEach(fn => { try { fn(); } catch {} }); cleanup = []; H && (H.onShare = null);
    switch (a) {
      case "watch":
        if (b === "u" || b === "pg") { channelPage(b, c, "videos"); return true; }
        if (b === "search") { searchPage(c || ""); return true; }
        if (b === "cat") { watchHome("home", c); return true; }
        watchHome(b || "home"); return true;
      case "v": if (c === "edit") uploadPage(Number(b)); else videoPage(Number(b), c); return true;
      case "upload": uploadPage(null, b); return true;
      case "c": channelPage(b === "pg" ? "pg" : "u", c, d || "home"); return true;
      case "library": libraryPage(); return true;
      case "history": historyPage(); return true;
      case "later": simpleList("🕒 Watch later", "/api/s/later", "Nothing saved. Tap ⋯ on a video and choose Save to Watch later.", v => [["✕ Remove", async () => { await api(`/api/s/videos/${v.id}/later`, { body: { on: false } }).catch(() => {}); route("later"); }]]); return true;
      case "liked": simpleList("👍 Liked videos", "/api/s/videos?sort=liked", "Videos you like show here."); return true;
      case "pl": playlistPage(Number(b)); return true;
      case "studio": studioPage(b, c); return true;
    }
    return false;
  }
  function init(helpers) {
    H = helpers; ({ h, api, show, go, avatar, ago, richText, needLogin, alertNote, report, msgBox, say, menu, ytThumb, liveTag, playerOf } = helpers);
    api("/api/s/videos/categories").then(d => { CATS = d.categories; }).catch(() => {});
  }
  return { init, route, RULES };
})();
