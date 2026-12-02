// Q India Community: Shorts (like YouTube Shorts). A member (or a Page) pastes the link of a short vertical video
// they put on YouTube (Shorts), Instagram (Reels) or Facebook (Reels), with a caption. The Community shows all
// Shorts as a full-screen feed to swipe up through, played by YouTube's, Instagram's or Facebook's own player.
// No video is uploaded to or stored on our server (the Community is text and links only). A Short is an ordinary
// post with s_posts.short = 1, so reactions, comments, shares, reports and owner moderation all work as for posts.
// Members can change the caption or link of their own Short, or delete it. Part of server/qindia-social.js.
const CAPTION_MAX = 500, FEED = 10;
// Instagram Reel (or post) link: instagram.com/reel/<code>, /reels/<code> or /p/<code>.
const IG_RX = /https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reels?|p)\/([A-Za-z0-9_-]{5,40})/;
const igOf = text => { const m = String(text || "").match(IG_RX); return m ? m[1] : null; };

module.exports = function shorts(x) {
  const { db, r, login, bad, now, para, POST_SQL, visible, notBlocked, postOut, ytOf, fbOf, limited, isBad, isDoubtful, ipHash, follows } = x;
  if (!db.prepare("PRAGMA table_info(s_posts)").all().some(c => c.name === "short")) db.exec("ALTER TABLE s_posts ADD COLUMN short INTEGER");
  db.exec("CREATE INDEX IF NOT EXISTS s_posts_short ON s_posts(short, id)");
  const optional = (req, res, next) => { req.me = x.who(req); next(); };
  const meIdOf = req => (req.me && req.me.status === "ok" ? req.me.id : 0);
  // Shorts, plus the short videos members uploaded before the Community became text only (still shown).
  const IS_SHORT = "(p.short = 1 OR ((p.photo LIKE '%.mp4' OR p.photo LIKE '%.webm') AND IFNULL(p.duration, 0) <= 95))";

  // The cleaned-up link of a short video, or null when it is not a YouTube, Instagram or Facebook video.
  function cleanLink(link) {
    link = String(link || "").trim().slice(0, 500);
    const yt = ytOf(link); if (yt) return "https://youtube.com/shorts/" + yt;
    const ig = igOf(link); if (ig) return "https://www.instagram.com/reel/" + ig + "/";
    const fb = fbOf(link); if (fb) return fb;
    return null;
  }
  const textOf = (caption, link) => (caption ? caption + "\n" : "") + link;
  // A Short for the feed: the post, plus whether I follow its maker (for the Follow button).
  function shortOut(p, meId) {
    const out = postOut(p, meId);
    out.following = !meId || p.user_id === meId ? false
      : p.page_id ? !!db.prepare("SELECT 1 FROM s_page_follows WHERE page_id = ? AND user_id = ?").get(p.page_id, meId) : follows(meId, p.user_id);
    out.caption = String(p.text || "").replace(/https?:\/\/\S+/g, "").trim();
    return out;
  }

  // Post a Short: { link, caption, page? }.
  r.post("/api/s/shorts", login, (req, res) => {
    const me = req.me, b = req.body || {};
    const link = cleanLink(b.link), caption = para(b.caption, CAPTION_MAX);
    if (!link) return bad(res, "Please paste the link of your short video on YouTube, Instagram or Facebook.");
    if (isBad(caption, false)) return bad(res, "Please remove rude, sexual or abusive words. Qindia is a family place.");
    let pageId = null;
    if (b.page) { pageId = x.myPage(me.id, b.page); if (!pageId) return bad(res, "You can post only on your own Page.", 403); }
    if (limited(req, "short:" + me.id, 20, 24 * 3600_000)) return bad(res, "You have added many Shorts today. Please try tomorrow.", 429);
    const status = isDoubtful(caption) || me.reports >= 3 ? "pending" : "ok";
    const id = db.prepare("INSERT INTO s_posts(user_id, text, photo, status, created_at, page_id, short) VALUES(?,?,NULL,?,?,?,1)")
      .run(me.id, textOf(caption, link), status, now(), pageId).lastInsertRowid;
    res.json({ post: shortOut(db.prepare(POST_SQL + " WHERE p.id = ?").get(id), me.id) });
  });

  // Change my Short: { link, caption }. (Delete it with /api/s/posts/<id>/delete, like any post.)
  r.post("/api/s/shorts/:id", login, (req, res) => {
    const me = req.me, b = req.body || {};
    const p = db.prepare("SELECT * FROM s_posts WHERE id = ? AND user_id = ? AND short = 1").get(Number(req.params.id), me.id);
    if (!p) return bad(res, "Not found.", 404);
    if (p.status === "hidden") return bad(res, "This Short was removed by the site owner.", 403);
    const link = cleanLink(b.link), caption = para(b.caption, CAPTION_MAX);
    if (!link) return bad(res, "Please paste the link of your short video on YouTube, Instagram or Facebook.");
    if (isBad(caption, false)) return bad(res, "Please remove rude, sexual or abusive words. Qindia is a family place.");
    if (limited(req, "shortedit:" + me.id, 60, 3600_000)) return bad(res, "Too many changes in the last hour. Please wait a little.", 429);
    const status = isDoubtful(caption) || me.reports >= 3 ? "pending" : p.status;
    db.prepare("UPDATE s_posts SET text = ?, status = ? WHERE id = ?").run(textOf(caption, link), status, p.id);
    res.json({ post: shortOut(db.prepare(POST_SQL + " WHERE p.id = ?").get(p.id), me.id) });
  });

  // The Shorts feed, newest first: ?before=<id> for more · ?user=<username> or ?page=<handle> for one channel ·
  // ?start=<id> puts that Short first (a shared link), then the rest.
  r.get("/api/s/shorts", optional, (req, res) => {
    const meId = meIdOf(req);
    let where = `${visible(meId)}${notBlocked(meId)} AND ${IS_SHORT}`;
    const args = [];
    if (req.query.page) { where += " AND pg.handle = ?"; args.push(String(req.query.page).toLowerCase()); }
    else if (req.query.user) { where += " AND p.page_id IS NULL AND u.username = ?"; args.push(String(req.query.user).toLowerCase()); }
    const bf = Number(req.query.before), before = Number.isFinite(bf) && bf > 0 ? bf : 2 ** 53;
    const rows = db.prepare(`${POST_SQL} WHERE ${where} AND p.id < ? ORDER BY p.id DESC LIMIT ${FEED}`).all(...args, before);
    let first = null;
    if (req.query.start && before === 2 ** 53) {
      first = db.prepare(`${POST_SQL} WHERE ${visible(meId)}${notBlocked(meId)} AND ${IS_SHORT} AND p.id = ?`).get(Number(req.query.start)) || null;
      if (first) for (let i = rows.length - 1; i >= 0; i--) if (rows[i].id === first.id) rows.splice(i, 1);
    }
    const list = (first ? [first] : []).concat(rows);
    res.json({ posts: list.map(p => shortOut(p, meId)), more: rows.length === FEED, next: rows.length ? Math.min(...rows.map(p => p.id)) : before });
  });

  // A view: counted once per member (or per connection for visitors).
  r.post("/api/s/shorts/:id/view", optional, (req, res) => {
    const p = db.prepare(`SELECT p.id FROM s_posts p WHERE p.id = ? AND p.status = 'ok' AND ${IS_SHORT}`).get(Number(req.params.id));
    if (!p) return bad(res, "Not found.", 404);
    const viewer = req.me ? "u" + req.me.id : "ip" + ipHash(req);
    if (db.prepare("INSERT OR IGNORE INTO s_views(post_id, viewer, at) VALUES(?,?,?)").run(p.id, viewer, now()).changes)
      db.prepare("UPDATE s_posts SET views = views + 1 WHERE id = ?").run(p.id);
    res.json({ ok: true });
  });

  // The old Reels address keeps working.
  r.get("/api/s/reels", optional, (req, res) => {
    const meId = meIdOf(req);
    const bf = Number(req.query.before), before = Number.isFinite(bf) && bf > 0 ? bf : 2 ** 53;
    const rows = db.prepare(`${POST_SQL} WHERE ${visible(meId)}${notBlocked(meId)} AND ${IS_SHORT} AND p.id < ? ORDER BY p.id DESC LIMIT ${FEED}`).all(before);
    res.json({ posts: rows.map(p => shortOut(p, meId)), more: rows.length === FEED });
  });

  x.ownerCounts.shorts = () => db.prepare("SELECT COUNT(*) AS n FROM s_posts WHERE short = 1 AND status = 'ok'").get().n;
};
module.exports.igOf = igOf;
