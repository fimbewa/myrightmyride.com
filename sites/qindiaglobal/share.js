// Share buttons for qindiaglobal.com pages (used on every blog post and on the blog list).
// Plain links to each network's own "share" page: no tracking scripts, no cookies, nothing loads until a button is tapped.
// Instagram and YouTube have no web "share" link, so the phone's own share menu ("More apps") and "Copy" cover them.
//
// The shared message is made from the post: its title, date, a short part of the text, and the post's own link.
//
// Use:  <div class="qshare" data-qshare data-url="…" data-title="…" data-date="…" data-excerpt="…"></div>   (buttons drawn here)
//       <button data-qshare-pop data-url="…" data-title="…" data-date="…" data-excerpt="…">Share</button>     (opens a share box)
//       QI_SHARE.render(element, { url, title, date, excerpt })    QI_SHARE.popup({ url, title, date, excerpt })
// Missing values come from the page: the canonical link, the <h1>, the <time> element and the description meta tag.
window.QI_SHARE = (function () {
  const e = encodeURIComponent;
  const cut = (s, n) => { const c = [...String(s || "")]; return c.length > n ? c.slice(0, n - 1).join("").replace(/\s+\S*$/, "") + "…" : c.join(""); };

  // Each network gets the message that fits it. m = { url, title, head, full, body }
  const NETS = [
    ["wa", "WhatsApp", m => "https://wa.me/?text=" + e(m.full)],
    ["fb", "Facebook", m => "https://www.facebook.com/sharer/sharer.php?u=" + e(m.url)],
    ["x", "X (Twitter)", m => "https://twitter.com/intent/tweet?text=" + e(cut(m.head, 200)) + "&url=" + e(m.url)],
    ["li", "LinkedIn", m => "https://www.linkedin.com/sharing/share-offsite/?url=" + e(m.url)],
    ["tg", "Telegram", m => "https://t.me/share/url?url=" + e(m.url) + "&text=" + e(m.body)],
    ["th", "Threads", m => "https://www.threads.net/intent/post?text=" + e(cut(m.body, 420) + "\n" + m.url)],
    ["rd", "Reddit", m => "https://www.reddit.com/submit?url=" + e(m.url) + "&title=" + e(m.title)],
    ["pi", "Pinterest", m => "https://pinterest.com/pin/create/button/?url=" + e(m.url) + "&description=" + e(cut(m.head, 400))],
    ["sms", "SMS", m => "sms:?&body=" + e(m.full)],
    ["em", "Email", m => "mailto:?subject=" + e(m.title) + "&body=" + e(m.full)],
  ];
  const ICON = { wa: "✆", fb: "f", x: "𝕏", li: "in", tg: "➤", th: "@", rd: "r", pi: "P", sms: "💬", em: "✉" };

  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const a = document.createElement("textarea"); a.value = text; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0";
      document.body.append(a); a.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch {}
      a.remove(); return ok;
    }
  }

  function pageDefaults() {
    const canon = document.querySelector('link[rel="canonical"]'), h1 = document.querySelector("h1"),
      time = document.querySelector("main time"), desc = document.querySelector('meta[name="description"]');
    return {
      url: (canon && canon.href) || location.origin + location.pathname,
      title: (h1 && h1.textContent.trim()) || document.title,
      date: time ? time.textContent.trim() : "",
      excerpt: desc ? desc.content : "",
    };
  }
  function fromData(n) {
    const o = {};
    for (const k of ["url", "title", "date", "excerpt"]) if (n && n.dataset[k]) o[k] = n.dataset[k];
    if (o.url && !/^https?:/.test(o.url)) o.url = new URL(o.url, location.origin).href;
    return o;
  }
  // The message: "Title (date)", then a short part of the post, then the link.
  function message(o) {
    const url = o.url, title = o.title || "", head = title + (o.date ? " (" + o.date + ")" : "");
    const excerpt = cut((o.excerpt || "").replace(/\s+/g, " ").trim(), 300);
    const body = head + (excerpt ? "\n\n" + excerpt : "");
    return { url, title, head, body, full: body + "\n\nRead here: " + url };
  }

  function flash(btn, label, done) {
    btn.lastChild.textContent = done; setTimeout(() => { btn.lastChild.textContent = label; }, 2500);
  }

  function render(box, opts) {
    if (!box) return;
    const o = Object.assign(pageDefaults(), fromData(box), opts || {}), m = message(o);
    box.textContent = "";
    box.classList.add("qshare");
    if (o.preview !== false) {
      const pre = el("textarea", "qs-preview"); pre.readOnly = true; pre.value = m.full; pre.rows = 5;
      pre.setAttribute("aria-label", "Message that will be shared");
      box.append(el("p", "qs-label", "This message will be shared:"), pre);
    }
    const row = el("div", "qs-row");
    const c1 = el("button", "qs-btn qs-copy"); c1.type = "button";
    c1.append(el("b", null, "⧉"), document.createTextNode("Copy link"));
    c1.onclick = async () => flash(c1, "Copy link", (await copy(m.url)) ? "Link copied ✓" : m.url);
    const c2 = el("button", "qs-btn qs-copy2"); c2.type = "button";
    c2.append(el("b", null, "❏"), document.createTextNode("Copy title, date, text + link"));
    c2.onclick = async () => flash(c2, "Copy title, date, text + link", (await copy(m.full)) ? "Copied ✓" : "Select the text above");
    row.append(c1, c2);
    if (navigator.share) {
      const s = el("button", "qs-btn qs-more"); s.type = "button";
      s.append(el("b", null, "⋯"), document.createTextNode("More apps (Instagram, YouTube…)"));
      s.onclick = () => navigator.share({ title: m.title, text: m.body, url: m.url }).catch(() => {});
      row.append(s);
    }
    for (const [k, name, make] of NETS) {
      const a = el("a", "qs-btn qs-" + k);
      a.href = make(m);
      if (k !== "em" && k !== "sms") { a.target = "_blank"; a.rel = "noopener"; }
      a.setAttribute("aria-label", "Share on " + name);
      a.append(el("b", null, ICON[k]), document.createTextNode(name));
      row.append(a);
    }
    box.append(row);
    if (o.note !== false) box.append(el("p", "qs-note",
      "Instagram and YouTube: tap “More apps” on your phone, or tap “Copy” and paste into your story, bio, post or video description."));
  }

  function popup(opts) {
    const old = document.querySelector(".qs-pop"); if (old) old.remove();
    const bg = el("div", "qs-pop"), card = el("div", "qs-card");
    card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true"); card.setAttribute("aria-label", "Share");
    const close = el("button", "qs-close", "✕"); close.type = "button"; close.setAttribute("aria-label", "Close");
    const shut = () => { bg.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = ev => { if (ev.key === "Escape") shut(); };
    close.onclick = shut; bg.onclick = ev => { if (ev.target === bg) shut(); };
    document.addEventListener("keydown", onKey);
    const box = el("div");
    card.append(close, el("h3", null, "Share: " + ((opts && opts.title) || "this post")), box);
    bg.append(card); document.body.append(bg);
    render(box, opts);
    close.focus();
  }

  function auto() { document.querySelectorAll("[data-qshare]").forEach(b => { if (!b.dataset.qsDone) { b.dataset.qsDone = "1"; render(b); } }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto); else auto();
  document.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("[data-qshare-pop]");
    if (!b) return;
    ev.preventDefault();
    popup(Object.assign(b.dataset.url ? {} : pageDefaults(), fromData(b)));
  });

  return { render, popup, copy, message };
})();
