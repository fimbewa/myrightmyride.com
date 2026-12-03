// Q India Community: the video platform (like YouTube, for long videos and Shorts). Members and Pages are channels.
// A video is the LINK of a video the member put on YouTube, Facebook or Instagram: it plays here through that site's
// own player. No video, picture or sound file is ever kept on our server (the Community is text and links only).
// A video is an ordinary post (s_posts), so the feed, reactions, reports and owner moderation all work as before;
// this file adds what YouTube has and more, all free:
//  · title, description, category, tags, chapters (timestamps in the description), comments on/off
//  · counts: views, likes, dislikes, shares, saves, comments, watch time (all shown openly)
//  · threaded comments with replies, comment likes, creator ❤ and a pinned comment, Top / Newest order
//  · playlists (public or private), Watch later, Liked videos, watch history (pause, remove, clear), resume where you left
//  · search with filters (type, upload date, length, category, sort) that also finds channels and playlists
//  · Home (recommended for you), Trending, Latest, Most viewed, Subscriptions, categories
//  · channel page with subscriber, video, view and like totals; private creator stats (Studio) for the owner
//  · alerts to subscribers for a new video, alerts for replies and creator hearts
// Part of server/qindia-social.js.
const TITLE_MAX = 120, ABOUT_MAX = 5000, TAGS_MAX = 15, PL_MAX = 200, PL_ITEMS = 5000, ALERT_MAX = 5000;
const CATEGORIES = ["Queue & discipline", "Travel & transport", "News & current affairs", "Education", "How-to & tips", "Science & technology",
  "Music", "Comedy", "Entertainment", "Film & animation", "Sports", "Gaming", "Food & cooking", "Health & fitness", "Spiritual & culture", "Nature & animals", "Vlogs & people", "Other"];
const DAY = 24 * 3600_000;

module.exports = function video(x) {
  const { db, r, login, bad, now, line, para, POST_SQL, visible, notBlocked, postOut, ytOf, fbOf, notify, limited, isBad, isDoubtful, ipHash, blockedEither, avatarUrl, follows } = x;
  const { igOf } = require("./qindia-shorts");
  db.exec(`
CREATE TABLE IF NOT EXISTS v_meta (post_id INTEGER PRIMARY KEY REFERENCES s_posts(id) ON DELETE CASCADE, title TEXT, about TEXT, category TEXT, tags TEXT,
  comments_off INTEGER NOT NULL DEFAULT 0, pinned INTEGER, dislikes INTEGER NOT NULL DEFAULT 0, shares INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0, watch_secs INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS v_dislikes (post_id INTEGER NOT NULL REFERENCES s_posts(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE TABLE IF NOT EXISTS v_shares (post_id INTEGER NOT NULL REFERENCES s_posts(id) ON DELETE CASCADE, viewer TEXT NOT NULL, via TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post_id, viewer, via));
CREATE TABLE IF NOT EXISTS v_comment_likes (comment_id INTEGER NOT NULL REFERENCES s_comments(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE, PRIMARY KEY (comment_id, user_id));
CREATE TABLE IF NOT EXISTS v_history (user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE, post_id INTEGER NOT NULL REFERENCES s_posts(id) ON DELETE CASCADE, at INTEGER NOT NULL, pos INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, post_id));
CREATE INDEX IF NOT EXISTS v_history_at ON v_history(user_id, at);
CREATE TABLE IF NOT EXISTS v_prefs (user_id INTEGER PRIMARY KEY REFERENCES s_users(id) ON DELETE CASCADE, history_off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS v_later (user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE, post_id INTEGER NOT NULL REFERENCES s_posts(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (user_id, post_id));
CREATE TABLE IF NOT EXISTS v_playlists (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE, page_id INTEGER REFERENCES s_pages(id) ON DELETE CASCADE,
  title TEXT NOT NULL, about TEXT, public INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS v_playlists_user ON v_playlists(user_id);
CREATE TABLE IF NOT EXISTS v_pl_items (playlist_id INTEGER NOT NULL REFERENCES v_playlists(id) ON DELETE CASCADE, post_id INTEGER NOT NULL REFERENCES s_posts(id) ON DELETE CASCADE, pos REAL NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (playlist_id, post_id));
CREATE TABLE IF NOT EXISTS v_daily (post_id INTEGER NOT NULL REFERENCES s_posts(id) ON DELETE CASCADE, day INTEGER NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (post_id, day));
`);
  for (const col of ["parent_id INTEGER", "likes INTEGER NOT NULL DEFAULT 0", "hearted INTEGER NOT NULL DEFAULT 0"])
    if (!db.prepare("PRAGMA table_info(s_comments)").all().some(c => c.name === col.split(" ")[0])) db.exec(`ALTER TABLE s_comments ADD COLUMN ${col}`);
  db.exec("CREATE INDEX IF NOT EXISTS s_comments_parent ON s_comments(parent_id)");

  const optional = (req, res, next) => { req.me = x.who(req); next(); };
  const meIdOf = req => (req.me && req.me.status === "ok" ? req.me.id : 0);
  const viewerOf = req => (meIdOf(req) ? "u" + req.me.id : "ip" + ipHash(req));
  // Every video: a link to YouTube, Facebook or Instagram (or a video uploaded before the Community became text only).
  const IS_VID = "(p.short = 1 OR p.photo LIKE '%.mp4' OR p.photo LIKE '%.webm' OR (p.photo IS NULL AND p.share_of IS NULL AND (p.text LIKE '%youtu.be/%' OR p.text LIKE '%youtube.com/%' OR p.text LIKE '%facebook.com/%' OR p.text LIKE '%fb.watch/%' OR p.text LIKE '%instagram.com/%')))";
  const isVid = p => p.short || /\.(mp4|webm)$/.test(p.photo || "") || (!p.photo && !p.share_of && !!(ytOf(p.text) || fbOf(p.text) || igOf(p.text)));
  const V_SQL = POST_SQL.replace(" FROM s_posts p", ", m.title AS m_title, m.about AS m_about, m.category AS m_category, m.tags AS m_tags, m.comments_off AS m_comments_off, m.pinned AS m_pinned, IFNULL(m.dislikes,0) AS m_dislikes, IFNULL(m.shares,0) AS m_shares, IFNULL(m.saves,0) AS m_saves, IFNULL(m.watch_secs,0) AS m_watch FROM s_posts p")
    + " LEFT JOIN v_meta m ON m.post_id = p.id";
  const BASE = meId => `${visible(meId)}${notBlocked(meId)} AND ${IS_VID}`;
  const metaRow = id => { db.prepare("INSERT OR IGNORE INTO v_meta(post_id) VALUES(?)").run(id); return db.prepare("SELECT * FROM v_meta WHERE post_id = ?").get(id); };

  // The title: the one given, or the first line of the post that is not a link.
  const titleOf = p => p.m_title || (String(p.text || "").replace(/https?:\/\/\S+/g, "").split("\n").map(s => s.trim()).find(Boolean) || "").slice(0, TITLE_MAX) || "Video by " + (p.pg_name || p.name);
  const aboutOf = p => (p.m_title ? p.m_about || "" : String(p.text || "").replace(/https?:\/\/\S+/g, "").split("\n").map(s => s.trim()).filter(Boolean).slice(1).join("\n"));
  // Chapters: lines in the description starting with a time ("0:00 Intro", "1:05:30 End"), the first at 0:00, at least two.
  function chaptersOf(about) {
    const out = [];
    for (const l of String(about || "").split("\n")) {
      const m = l.trim().match(/^\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*[-–—:.]?\s*(.{1,100})$/);
      if (!m) continue;
      const t = m[1].split(":").reduce((a, n) => a * 60 + Number(n), 0);
      if (!out.length && t !== 0) continue;
      if (out.length && t <= out[out.length - 1].t) continue;
      out.push({ t, title: m[2].trim() });
    }
    return out.length >= 2 ? out : [];
  }
  const kindOf = p => (p.short ? "short" : p.live_until > now() ? "live" : "video");
  const vidOut = (p, meId) => {
    const o = postOut(p, meId);
    Object.assign(o, { title: titleOf(p), category: p.m_category || null, tags: p.m_tags ? p.m_tags.split(",") : [], dislikes: p.m_dislikes || 0, shares: p.m_shares || 0,
      saves: p.m_saves || 0, views: p.views || 0, duration: p.duration || 0, kind: kindOf(p), watchHours: Math.round((p.m_watch || 0) / 360) / 10, watchMinutes: Math.round((p.m_watch || 0) / 60) });
    if (o.yt && !o.thumb) o.thumb = "https://i.ytimg.com/vi/" + o.yt + "/hqdefault.jpg";
    return o;
  };

  // Ranking. Trending: lots of activity for its age. Each signal counts once per person, so it cannot be faked by one person.
  const hot = (p, t) => (1 + (p.views || 0) + 3 * (p.likes || 0) + 4 * (p.comments || 0) + 5 * (p.m_shares || 0) + 3 * (p.m_saves || 0) - 2 * (p.m_dislikes || 0)) / Math.pow((t - p.created_at) / 3600_000 + 2, 1.3);
  const PAGE_N = 24;

  // ---------- the list of videos: Home, Trending, Latest, Most viewed, Subscriptions, a channel, a category, search ----------
  // ?sort=home|trending|latest|popular|oldest|subs|liked · ?type=all|video|short|live · ?cat=<category> · ?q=<words>
  // ?date=hour|today|week|month|year · ?len=short|medium|long · ?user=<username> or ?page=<handle> · ?skip=<n>
  r.get("/api/s/videos", optional, (req, res) => {
    const meId = meIdOf(req), q = req.query, t = now();
    const sort = ["home", "trending", "latest", "popular", "oldest", "subs", "liked", "relevance"].includes(q.sort) ? q.sort : q.q ? "relevance" : "latest";
    const skip = Math.max(0, Math.min(5000, Number(q.skip) | 0));
    let where = BASE(meId); const args = [];
    if (q.page) { where += " AND pg.handle = ?"; args.push(String(q.page).toLowerCase()); }
    else if (q.user) { where += " AND p.page_id IS NULL AND u.username = ?"; args.push(String(q.user).toLowerCase()); }
    const type = ["video", "short", "live"].includes(q.type) ? q.type : "all";
    if (type === "short") where += " AND p.short = 1";
    if (type === "video") where += " AND IFNULL(p.short, 0) = 0 AND IFNULL(p.live_until, 0) <= " + t;
    if (type === "live") where += " AND p.live_until > " + t;
    if (q.cat && CATEGORIES.includes(String(q.cat))) { where += " AND m.category = ?"; args.push(String(q.cat)); }
    const since = { hour: 3600_000, today: DAY, week: 7 * DAY, month: 31 * DAY, year: 366 * DAY }[q.date];
    if (since) where += " AND p.created_at > " + (t - since);
    if (q.len === "short") where += " AND p.duration > 0 AND p.duration < 240";
    if (q.len === "medium") where += " AND p.duration >= 240 AND p.duration <= 1200";
    if (q.len === "long") where += " AND p.duration > 1200";
    if (sort === "subs" || sort === "liked") {
      if (!meId) return bad(res, "Please log in to see this.", 401);
      where += sort === "subs"
        ? ` AND ((p.page_id IS NULL AND p.user_id IN (SELECT followee_id FROM s_follows WHERE follower_id = ${meId})) OR p.page_id IN (SELECT page_id FROM s_page_follows WHERE user_id = ${meId}))`
        : ` AND p.id IN (SELECT post_id FROM s_likes WHERE user_id = ${meId})`;
    }
    const words = String(q.q || "").toLowerCase().split(/\s+/).map(w => w.replace(/[%_\\]/g, "")).filter(w => w.length > 0).slice(0, 8);
    for (const w of words) { where += " AND (LOWER(IFNULL(m.title,'') || ' ' || IFNULL(p.text,'') || ' ' || IFNULL(m.tags,'') || ' ' || IFNULL(m.category,'') || ' ' || u.name || ' ' || u.username || ' ' || IFNULL(pg.name,'')) LIKE ?)"; args.push("%" + w + "%"); }
    let rows;
    if (sort === "home" || sort === "trending" || sort === "relevance") {
      // Score a pool of candidates here (enough for a growing site; can move to a stored score later).
      const pool = db.prepare(`${V_SQL} WHERE ${where}${sort === "trending" ? " AND p.created_at > " + (t - 14 * DAY) : ""} ORDER BY p.id DESC LIMIT 600`).all(...args);
      let boost = () => 1;
      if (sort === "home" && meId) {
        const subU = new Set(db.prepare("SELECT followee_id AS id FROM s_follows WHERE follower_id = ?").all(meId).map(z => z.id));
        const subP = new Set(db.prepare("SELECT page_id AS id FROM s_page_follows WHERE user_id = ?").all(meId).map(z => z.id));
        const cats = new Map(db.prepare("SELECT m.category AS c, COUNT(*) AS n FROM v_history h JOIN v_meta m ON m.post_id = h.post_id WHERE h.user_id = ? AND m.category IS NOT NULL GROUP BY m.category").all(meId).map(z => [z.c, z.n]));
        const seen = new Set(db.prepare("SELECT post_id AS id FROM v_history WHERE user_id = ?").all(meId).map(z => z.id));
        const total = [...cats.values()].reduce((a, b) => a + b, 0) || 1;
        boost = p => (p.page_id ? subP.has(p.page_id) : subU.has(p.user_id) ? 2.5 : 1) * (1 + 2 * ((cats.get(p.m_category) || 0) / total)) * (seen.has(p.id) ? 0.25 : 1) * (p.user_id === meId ? 0.3 : 1);
      }
      if (sort === "relevance") {
        const score = p => { const ti = titleOf(p).toLowerCase(); return words.reduce((a, w) => a + (ti.includes(w) ? 3 : 1), 0) * (1 + Math.log10(1 + (p.views || 0) + 2 * (p.likes || 0))); };
        rows = pool.sort((a, b) => score(b) - score(a) || b.id - a.id);
      } else rows = pool.map(p => [p, hot(p, t) * boost(p)]).sort((a, b) => b[1] - a[1] || b[0].id - a[0].id).map(z => z[0]);
      rows = rows.filter(isVid).slice(skip, skip + PAGE_N + 1);
    } else {
      const order = { popular: "p.views DESC, p.likes DESC, p.id DESC", oldest: "p.id ASC" }[sort] || "p.id DESC";
      rows = db.prepare(`${V_SQL} WHERE ${where} ORDER BY ${order} LIMIT ${PAGE_N + 1} OFFSET ${skip}`).all(...args).filter(isVid);
    }
    const more = rows.length > PAGE_N; rows = rows.slice(0, PAGE_N);
    const out = { videos: rows.map(p => vidOut(p, meId)), more, next: skip + PAGE_N, sort };
    // A search also finds channels and public playlists.
    if (words.length && !skip && !q.user && !q.page) {
      const like = words.map(() => "(LOWER(name || ' ' || username) LIKE ?)").join(" AND ");
      const wargs = words.map(w => "%" + w + "%");
      out.channels = db.prepare(`SELECT id, username, name, avatar FROM s_users WHERE status = 'ok' AND ${like} LIMIT 5`).all(...wargs).map(u => ({ ...chanStats({ user_id: u.id }), username: u.username, name: u.name, avatar: avatarUrl(u.avatar), page: false }))
        .concat(db.prepare(`SELECT id, handle, name, avatar FROM s_pages WHERE status = 'ok' AND ${like.replace(/username/g, "handle")} LIMIT 5`).all(...wargs).map(g => ({ ...chanStats({ page_id: g.id }), username: g.handle, name: g.name, avatar: avatarUrl(g.avatar), page: true })));
      out.playlists = db.prepare(`SELECT * FROM v_playlists WHERE public = 1 AND ${words.map(() => "LOWER(title || ' ' || IFNULL(about,'')) LIKE ?").join(" AND ")} ORDER BY updated_at DESC LIMIT 6`).all(...wargs).map(pl => plOut(pl, meId)).filter(pl => pl.count > 0);
    }
    res.json(out);
  });

  r.get("/api/s/videos/categories", (req, res) => res.json({ categories: CATEGORIES }));

  // ---------- one video, with everything its watch page needs ----------
  r.get("/api/s/videos/:id", optional, (req, res) => {
    const meId = meIdOf(req);
    const p = db.prepare(`${V_SQL} WHERE p.id = ? AND ${BASE(meId)}`).get(Number(req.params.id));
    if (!p || !isVid(p)) return bad(res, "This video is not available.", 404);
    const v = vidOut(p, meId), about = aboutOf(p);
    Object.assign(v, { about, chapters: chaptersOf(about), commentsOff: !!p.m_comments_off,
      vote: meId ? (v.liked ? 1 : db.prepare("SELECT 1 FROM v_dislikes WHERE post_id = ? AND user_id = ?").get(p.id, meId) ? -1 : 0) : 0,
      later: meId ? !!db.prepare("SELECT 1 FROM v_later WHERE user_id = ? AND post_id = ?").get(meId, p.id) : false,
      resume: meId ? (db.prepare("SELECT pos FROM v_history WHERE user_id = ? AND post_id = ?").get(meId, p.id) || {}).pos || 0 : 0,
      inPlaylists: meId ? db.prepare("SELECT i.playlist_id AS id FROM v_pl_items i JOIN v_playlists l ON l.id = i.playlist_id WHERE l.user_id = ? AND i.post_id = ?").all(meId, p.id).map(z => z.id) : [] });
    const channel = channelOf(p, meId);
    // Up next: same channel and same category first, then trending. With ?list=<playlist id>, the playlist.
    const same = p.page_id ? "p.page_id = " + p.page_id : "p.page_id IS NULL AND p.user_id = " + p.user_id;
    const near = db.prepare(`${V_SQL} WHERE ${BASE(meId)} AND p.id != ? AND IFNULL(p.short,0) = 0 AND (${same} OR (m.category IS NOT NULL AND m.category = ?)) ORDER BY p.id DESC LIMIT 12`).all(p.id, p.m_category || "").filter(isVid);
    const t = now();
    const pop = db.prepare(`${V_SQL} WHERE ${BASE(meId)} AND p.id != ? AND IFNULL(p.short,0) = 0 ORDER BY p.id DESC LIMIT 200`).all(p.id).filter(isVid)
      .sort((a, b) => hot(b, t) - hot(a, t)).filter(z => !near.some(n => n.id === z.id)).slice(0, Math.max(0, 16 - near.length));
    const out = { video: v, channel, next: near.concat(pop).map(z => vidOut(z, meId)) };
    if (req.query.list) { const pl = playlistFor(Number(req.query.list), meId); if (pl) out.playlist = pl; }
    res.json(out);
  });

  // The channel of a video, member or Page: subscribers, videos, total views and likes.
  function chanStats(c) {
    const own = c.page_id ? "p.page_id = " + Number(c.page_id) : "p.page_id IS NULL AND p.user_id = " + Number(c.user_id);
    const s = db.prepare(`SELECT COUNT(*) AS videos, IFNULL(SUM(p.views),0) AS views, IFNULL(SUM(p.likes),0) AS likes, SUM(CASE WHEN p.short = 1 THEN 1 ELSE 0 END) AS shorts FROM s_posts p WHERE ${own} AND p.status = 'ok' AND ${IS_VID}`).get();
    const subscribers = c.page_id ? db.prepare("SELECT COUNT(*) AS n FROM s_page_follows WHERE page_id = ?").get(c.page_id).n : db.prepare("SELECT COUNT(*) AS n FROM s_follows WHERE followee_id = ?").get(c.user_id).n;
    return { subscribers, videos: s.videos, shorts: s.shorts || 0, views: s.views, likes: s.likes };
  }
  function channelOf(p, meId) {
    const c = p.page_id
      ? { page: true, username: p.pg_handle, name: p.pg_name, avatar: avatarUrl(p.pg_avatar), subscribed: meId ? !!db.prepare("SELECT 1 FROM s_page_follows WHERE page_id = ? AND user_id = ?").get(p.page_id, meId) : false }
      : { page: false, username: p.username, name: p.name, avatar: avatarUrl(p.avatar), subscribed: meId ? follows(meId, p.user_id) : false };
    return { ...c, ...chanStats(p), mine: meId === p.user_id };
  }

  // ---------- channel page ----------
  // ?user=<username> or ?page=<handle>. The owner also gets Studio stats (views by day, top videos, watch time).
  r.get("/api/s/channel", optional, (req, res) => {
    const meId = meIdOf(req);
    let c, ownerId, about, joined;
    if (req.query.page) {
      const g = db.prepare("SELECT * FROM s_pages WHERE handle = ? AND status = 'ok'").get(String(req.query.page).toLowerCase());
      if (!g) return bad(res, "This channel is not available.", 404);
      ownerId = g.owner_id; about = g.about || ""; joined = g.created_at;
      c = { page: true, username: g.handle, name: g.name, avatar: avatarUrl(g.avatar), page_id: g.id, subscribed: meId ? !!db.prepare("SELECT 1 FROM s_page_follows WHERE page_id = ? AND user_id = ?").get(g.id, meId) : false, ...chanStats({ page_id: g.id }) };
    } else {
      const u = db.prepare("SELECT * FROM s_users WHERE username = ? AND status = 'ok'").get(String(req.query.user || "").toLowerCase());
      if (!u) return bad(res, "This channel is not available.", 404);
      ownerId = u.id; about = u.bio || ""; joined = u.created_at;
      c = { page: false, username: u.username, name: u.name, avatar: avatarUrl(u.avatar), subscribed: meId ? follows(meId, u.id) : false, ...chanStats({ user_id: u.id }) };
    }
    if (meId && ownerId !== meId && blockedEither(meId, ownerId)) return bad(res, "This channel is not available.", 404);
    c.mine = meId === ownerId; c.about = about; c.joined = joined;
    const pls = db.prepare(`SELECT * FROM v_playlists WHERE ${c.page ? "page_id = ?" : "page_id IS NULL AND user_id = ?"} AND (public = 1 OR user_id = ?) ORDER BY updated_at DESC LIMIT 50`).all(c.page ? c.page_id : ownerId, meId);
    const out = { channel: c, playlists: pls.map(pl => plOut(pl, meId)) };
    if (c.mine) out.studio = studio(c.page ? "p.page_id = " + c.page_id : "p.page_id IS NULL AND p.user_id = " + ownerId, c);
    delete c.page_id;
    res.json(out);
  });
  // Creator stats: the last 28 days by day, all-time totals, top videos, and the latest comments.
  function studio(own, c) {
    const t = now(), today = Math.floor(t / DAY);
    const days = db.prepare(`SELECT d.day, SUM(d.views) AS views FROM v_daily d JOIN s_posts p ON p.id = d.post_id WHERE ${own} AND d.day > ? GROUP BY d.day`).all(today - 28);
    const byDay = Array.from({ length: 28 }, (_, i) => { const d = today - 27 + i; const row = days.find(z => z.day === d); return [d * DAY, row ? row.views : 0]; });
    const tot = db.prepare(`SELECT IFNULL(SUM(p.comments),0) AS comments, IFNULL(SUM(m.shares),0) AS shares, IFNULL(SUM(m.saves),0) AS saves, IFNULL(SUM(m.dislikes),0) AS dislikes, IFNULL(SUM(m.watch_secs),0) AS watch FROM s_posts p LEFT JOIN v_meta m ON m.post_id = p.id WHERE ${own} AND p.status = 'ok' AND ${IS_VID}`).get();
    const newSubs = c.page ? db.prepare("SELECT COUNT(*) AS n FROM s_page_follows WHERE page_id = ? AND created_at > ?").get(c.page_id, t - 28 * DAY).n
      : db.prepare("SELECT COUNT(*) AS n FROM s_follows f JOIN s_users u ON u.username = ? WHERE f.followee_id = u.id AND f.created_at > ?").get(c.username, t - 28 * DAY).n;
    const top = db.prepare(`${V_SQL} WHERE ${own} AND p.status IN ('ok','pending') AND ${IS_VID} ORDER BY p.views DESC, p.id DESC LIMIT 10`).all().filter(isVid)
      .map(p => ({ id: p.id, title: titleOf(p), views: p.views || 0, likes: p.likes, dislikes: p.m_dislikes, comments: p.comments, shares: p.m_shares, saves: p.m_saves, watchHours: Math.round(p.m_watch / 360) / 10, status: p.status, short: !!p.short, created_at: p.created_at }));
    const comments = db.prepare(`SELECT c.id, c.text, c.created_at, c.post_id, u.username, u.name, u.avatar FROM s_comments c JOIN s_posts p ON p.id = c.post_id JOIN s_users u ON u.id = c.user_id
      WHERE ${own} AND c.status = 'ok' AND u.status = 'ok' AND ${IS_VID} ORDER BY c.id DESC LIMIT 10`).all()
      .map(z => ({ id: z.id, text: z.text, created_at: z.created_at, post_id: z.post_id, user: { username: z.username, name: z.name, avatar: avatarUrl(z.avatar) } }));
    return { byDay, views28: byDay.reduce((a, z) => a + z[1], 0), newSubs, comments: tot.comments, shares: tot.shares, saves: tot.saves, dislikes: tot.dislikes, watchHours: Math.round(tot.watch / 360) / 10, watchMinutes: Math.round(tot.watch / 60), top, latestComments: comments };
  }

  // ---------- publish a video: { link, title, about, category, tags, page?, commentsOff? } ----------
  function cleanLink(link) {
    link = String(link || "").trim().slice(0, 500);
    const yt = ytOf(link); if (yt) return /\/shorts\//.test(link) ? "https://youtube.com/shorts/" + yt : "https://www.youtube.com/watch?v=" + yt;
    const fb = fbOf(link); if (fb) return fb;
    const ig = igOf(link); if (ig) return "https://www.instagram.com/reel/" + ig + "/";
    return null;
  }
  function readForm(b) {
    const link = cleanLink(b.link), title = line(b.title, TITLE_MAX), about = para(b.about, ABOUT_MAX);
    if (!link) return { error: "Please paste the link of your video on YouTube, Facebook or Instagram." };
    if (!title) return { error: "Please give your video a title." };
    if (isBad(title + "\n" + about, false)) return { error: "Please remove rude, sexual or abusive words. Qindia is a family place." };
    const category = CATEGORIES.includes(b.category) ? b.category : "Other";
    const tags = [...new Set(String(Array.isArray(b.tags) ? b.tags.join(",") : b.tags || "").split(/[,#\n]/).map(s => s.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 30)).filter(Boolean))].slice(0, TAGS_MAX).join(",");
    const dm = String(b.duration || "").trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$|^(\d{1,5})$/);
    const duration = dm ? (dm[4] ? Number(dm[4]) : (Number(dm[1] || 0) * 3600 + Number(dm[2]) * 60 + Number(dm[3]))) : 0;
    return { link, title, about, category, tags, duration: Math.min(36000, duration) || null, commentsOff: b.commentsOff ? 1 : 0, short: /youtube\.com\/shorts\/|instagram\.com\/reel/.test(link) || b.short === true };
  }
  const textOf = f => f.title + (f.about ? "\n" + f.about : "") + "\n" + f.link;
  r.post("/api/s/videos", login, (req, res) => {
    const me = req.me, b = req.body || {}, f = readForm(b);
    if (f.error) return bad(res, f.error);
    let pageId = null;
    if (b.page) { pageId = x.myPage(me.id, b.page); if (!pageId) return bad(res, "You can publish only on your own Page.", 403); }
    if (limited(req, "video:" + me.id, 30, DAY)) return bad(res, "You have published many videos today. Please try tomorrow.", 429);
    const status = isDoubtful(f.title + "\n" + f.about) || me.reports >= 3 ? "pending" : "ok", t = now();
    const id = db.transaction(() => {
      const id = db.prepare("INSERT INTO s_posts(user_id, text, photo, status, created_at, page_id, duration, short) VALUES(?,?,NULL,?,?,?,?,?)").run(me.id, textOf(f), status, t, pageId, f.duration, f.short ? 1 : null).lastInsertRowid;
      db.prepare("INSERT INTO v_meta(post_id, title, about, category, tags, comments_off) VALUES(?,?,?,?,?,?)").run(id, f.title, f.about, f.category, f.tags, f.commentsOff);
      return id;
    })();
    // Tell the subscribers (once per video).
    if (status === "ok") {
      const fans = pageId ? db.prepare("SELECT user_id AS id FROM s_page_follows WHERE page_id = ? LIMIT ?").all(pageId, ALERT_MAX)
        : db.prepare("SELECT follower_id AS id FROM s_follows WHERE followee_id = ? LIMIT ?").all(me.id, ALERT_MAX);
      db.transaction(() => fans.forEach(z => { if (!blockedEither(z.id, me.id)) notify(z.id, f.short ? "short" : "video", me.id, id); }))();
    }
    res.json({ video: vidOut(db.prepare(V_SQL + " WHERE p.id = ?").get(id), me.id) });
  });
  // Change my video (any of my videos, also ones posted before as plain posts).
  r.post("/api/s/videos/:id", login, (req, res) => {
    const me = req.me, b = req.body || {};
    const p = db.prepare("SELECT * FROM s_posts WHERE id = ? AND user_id = ?").get(Number(req.params.id), me.id);
    if (!p || !isVid(p)) return bad(res, "Not found.", 404);
    if (p.status === "hidden") return bad(res, "This video was removed by the site owner.", 403);
    const f = readForm(b); if (f.error) return bad(res, f.error);
    if (p.photo) f.link = ""; // an old uploaded video keeps its file; only the words change
    if (limited(req, "videoedit:" + me.id, 60, 3600_000)) return bad(res, "Too many changes in the last hour. Please wait a little.", 429);
    const status = isDoubtful(f.title + "\n" + f.about) || me.reports >= 3 ? "pending" : p.status;
    metaRow(p.id);
    db.prepare("UPDATE s_posts SET text = ?, status = ?, duration = IFNULL(?, duration), short = ? WHERE id = ?").run(p.photo ? f.title + (f.about ? "\n" + f.about : "") : textOf(f), status, f.duration, p.photo ? p.short : f.short ? 1 : null, p.id);
    db.prepare("UPDATE v_meta SET title = ?, about = ?, category = ?, tags = ?, comments_off = ? WHERE post_id = ?").run(f.title, f.about, f.category, f.tags, f.commentsOff, p.id);
    res.json({ video: vidOut(db.prepare(V_SQL + " WHERE p.id = ?").get(p.id), me.id) });
  });

  // The title and channel of a YouTube or Facebook link, to fill in the form (YouTube's free oEmbed; no key, nothing stored).
  r.get("/api/s/videos-lookup", login, async (req, res) => {
    const link = cleanLink(req.query.link);
    if (!link) return bad(res, "Please paste the link of your video on YouTube, Facebook or Instagram.");
    const out = { link, short: /\/shorts\/|instagram\.com\/reel/.test(link), source: ytOf(link) ? "YouTube" : fbOf(link) ? "Facebook" : "Instagram" };
    if (ytOf(link)) {
      out.thumb = "https://i.ytimg.com/vi/" + ytOf(link) + "/hqdefault.jpg";
      try {
        const r2 = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + ytOf(link)), { signal: AbortSignal.timeout(5000) });
        if (r2.ok) { const d = await r2.json(); out.title = String(d.title || "").slice(0, TITLE_MAX); out.author = String(d.author_name || "").slice(0, 80); }
      } catch { /* the member types the title */ }
    }
    res.json(out);
  });

  // ---------- views, watch time, history ----------
  const historyOn = id => !(db.prepare("SELECT history_off FROM v_prefs WHERE user_id = ?").get(id) || {}).history_off;
  const okVid = (id, meId) => { const p = db.prepare(`${V_SQL} WHERE p.id = ? AND p.status = 'ok' AND u.status = 'ok' AND ${IS_VID}`).get(Number(id)); return p && isVid(p) && !(meId && blockedEither(meId, p.user_id)) ? p : null; };
  // A view: once per member (or per connection for visitors), counted by day for the creator's stats.
  r.post("/api/s/videos/:id/view", optional, (req, res) => {
    const meId = meIdOf(req), p = okVid(req.params.id, meId);
    if (!p) return bad(res, "Not found.", 404);
    if (db.prepare("INSERT OR IGNORE INTO s_views(post_id, viewer, at) VALUES(?,?,?)").run(p.id, viewerOf(req), now()).changes) {
      db.prepare("UPDATE s_posts SET views = views + 1 WHERE id = ?").run(p.id);
      db.prepare("INSERT INTO v_daily(post_id, day, views) VALUES(?,?,1) ON CONFLICT(post_id, day) DO UPDATE SET views = views + 1").run(p.id, Math.floor(now() / DAY));
    }
    if (meId && historyOn(meId)) db.prepare("INSERT INTO v_history(user_id, post_id, at, pos) VALUES(?,?,?,0) ON CONFLICT(user_id, post_id) DO UPDATE SET at = excluded.at").run(meId, p.id, now());
    res.json({ ok: true, views: db.prepare("SELECT views FROM s_posts WHERE id = ?").get(p.id).views });
  });
  // While a YouTube video plays the page reports where it is ({ t: seconds, d: length, watched: seconds since last report }):
  // for "continue watching", watch time in the creator's stats, and the length when the member did not give it.
  r.post("/api/s/videos/:id/progress", optional, (req, res) => {
    const meId = meIdOf(req), p = okVid(req.params.id, meId), b = req.body || {};
    if (!p) return bad(res, "Not found.", 404);
    if (limited(req, "vprog:" + viewerOf(req), 400, 3600_000)) return res.json({ ok: true });
    const tSec = Math.max(0, Math.min(36000, Math.round(Number(b.t) || 0))), d = Math.max(0, Math.min(36000, Math.round(Number(b.d) || 0)));
    const watched = Math.max(0, Math.min(60, Math.round(Number(b.watched) || 0)));
    if (watched) { metaRow(p.id); db.prepare("UPDATE v_meta SET watch_secs = watch_secs + ? WHERE post_id = ?").run(watched, p.id); }
    if (d && !p.duration && ytOf(p.text)) db.prepare("UPDATE s_posts SET duration = ? WHERE id = ? AND duration IS NULL").run(d, p.id);
    if (meId && historyOn(meId)) db.prepare("INSERT INTO v_history(user_id, post_id, at, pos) VALUES(?,?,?,?) ON CONFLICT(user_id, post_id) DO UPDATE SET pos = excluded.pos, at = excluded.at")
      .run(meId, p.id, now(), d && tSec > d - 15 ? 0 : tSec); // finished: start from the beginning next time
    res.json({ ok: true });
  });
  const listOf = (rows, meId, extra) => rows.filter(isVid).map(p => Object.assign(vidOut(p, meId), extra ? extra(p) : {}));
  // History (newest first), with ?q to search it.
  r.get("/api/s/history", login, (req, res) => {
    const me = req.me, skip = Math.max(0, Number(req.query.skip) | 0), qq = String(req.query.q || "").toLowerCase().replace(/[%_\\]/g, "").trim();
    const rows = db.prepare(V_SQL.replace("SELECT p.*", "SELECT h.at AS h_at, h.pos AS h_pos, p.*") + ` JOIN v_history h ON h.post_id = p.id AND h.user_id = ? WHERE ${BASE(me.id)}${qq ? " AND LOWER(IFNULL(m.title,'') || ' ' || IFNULL(p.text,'')) LIKE ?" : ""} ORDER BY h.at DESC LIMIT ${PAGE_N + 1} OFFSET ${skip}`)
      .all(me.id, ...(qq ? ["%" + qq + "%"] : []));
    res.json({ videos: listOf(rows.slice(0, PAGE_N), me.id, p => ({ watchedAt: p.h_at, resume: p.h_pos })), more: rows.length > PAGE_N, next: skip + PAGE_N, paused: !historyOn(me.id) });
  });
  r.post("/api/s/history", login, (req, res) => {
    const me = req.me, b = req.body || {};
    if (b.clear) db.prepare("DELETE FROM v_history WHERE user_id = ?").run(me.id);
    if (b.remove) db.prepare("DELETE FROM v_history WHERE user_id = ? AND post_id = ?").run(me.id, Number(b.remove));
    if (b.pause !== undefined) db.prepare("INSERT INTO v_prefs(user_id, history_off) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET history_off = excluded.history_off").run(me.id, b.pause ? 1 : 0);
    res.json({ ok: true, paused: !historyOn(me.id) });
  });

  // ---------- like / dislike (one or the other; a like is the same as a 👍 reaction on the post) ----------
  r.post("/api/s/videos/:id/vote", login, (req, res) => {
    const me = req.me, p = okVid(req.params.id, me.id), vote = Number((req.body || {}).vote);
    if (!p) return bad(res, "Not found.", 404);
    if (limited(req, "vvote:" + me.id, 300, 3600_000)) return bad(res, "Too many taps. Please wait a little.", 429);
    metaRow(p.id);
    db.transaction(() => {
      const liked = db.prepare("SELECT 1 FROM s_likes WHERE post_id = ? AND user_id = ?").get(p.id, me.id);
      if (vote === 1 && !liked) {
        db.prepare("INSERT INTO s_likes(post_id, user_id, created_at, kind) VALUES(?,?,?,'like')").run(p.id, me.id, now());
        db.prepare("UPDATE s_posts SET likes = likes + 1 WHERE id = ?").run(p.id);
        if (!db.prepare("SELECT 1 FROM s_notifs WHERE user_id = ? AND kind = 'like' AND actor_id = ? AND post_id = ?").get(p.user_id, me.id, p.id)) notify(p.user_id, "like", me.id, p.id);
      }
      if (vote !== 1 && liked && db.prepare("DELETE FROM s_likes WHERE post_id = ? AND user_id = ?").run(p.id, me.id).changes) db.prepare("UPDATE s_posts SET likes = MAX(0, likes - 1) WHERE id = ?").run(p.id);
      if (vote === -1) { if (db.prepare("INSERT OR IGNORE INTO v_dislikes(post_id, user_id, at) VALUES(?,?,?)").run(p.id, me.id, now()).changes) db.prepare("UPDATE v_meta SET dislikes = dislikes + 1 WHERE post_id = ?").run(p.id); }
      else if (db.prepare("DELETE FROM v_dislikes WHERE post_id = ? AND user_id = ?").run(p.id, me.id).changes) db.prepare("UPDATE v_meta SET dislikes = MAX(0, dislikes - 1) WHERE post_id = ?").run(p.id);
    })();
    const q = db.prepare("SELECT p.likes, m.dislikes FROM s_posts p JOIN v_meta m ON m.post_id = p.id WHERE p.id = ?").get(p.id);
    res.json({ vote: vote === 1 || vote === -1 ? vote : 0, likes: q.likes, dislikes: q.dislikes });
  });

  // ---------- shares: counted once per person (or connection) per way of sharing ----------
  const VIA = ["whatsapp", "facebook", "x", "telegram", "email", "copy", "community", "native", "sms", "linkedin"];
  r.post("/api/s/videos/:id/share", optional, (req, res) => {
    const meId = meIdOf(req), p = okVid(req.params.id, meId), via = VIA.includes((req.body || {}).via) ? req.body.via : "native";
    if (!p) return bad(res, "Not found.", 404);
    if (db.prepare("INSERT OR IGNORE INTO v_shares(post_id, viewer, via, at) VALUES(?,?,?,?)").run(p.id, viewerOf(req), via, now()).changes) { metaRow(p.id); db.prepare("UPDATE v_meta SET shares = shares + 1 WHERE post_id = ?").run(p.id); }
    res.json({ shares: (db.prepare("SELECT shares FROM v_meta WHERE post_id = ?").get(p.id) || { shares: 0 }).shares });
  });

  // ---------- Watch later ----------
  r.post("/api/s/videos/:id/later", login, (req, res) => {
    const me = req.me, p = okVid(req.params.id, me.id), on = (req.body || {}).on !== false;
    if (!p) return bad(res, "Not found.", 404);
    metaRow(p.id);
    if (on) { if (db.prepare("INSERT OR IGNORE INTO v_later(user_id, post_id, at) VALUES(?,?,?)").run(me.id, p.id, now()).changes) db.prepare("UPDATE v_meta SET saves = saves + 1 WHERE post_id = ?").run(p.id); }
    else if (db.prepare("DELETE FROM v_later WHERE user_id = ? AND post_id = ?").run(me.id, p.id).changes) db.prepare("UPDATE v_meta SET saves = MAX(0, saves - 1) WHERE post_id = ?").run(p.id);
    res.json({ later: on });
  });
  r.get("/api/s/later", login, (req, res) => {
    const me = req.me;
    const rows = db.prepare(V_SQL.replace("SELECT p.*", "SELECT w.at AS w_at, p.*") + ` JOIN v_later w ON w.post_id = p.id AND w.user_id = ? WHERE ${BASE(me.id)} ORDER BY w.at DESC LIMIT 500`).all(me.id);
    res.json({ videos: listOf(rows, me.id) });
  });

  // ---------- Library: history, Watch later, liked videos and my playlists at a glance ----------
  r.get("/api/s/library", login, (req, res) => {
    const me = req.me;
    const pick = (sql, ...a) => listOf(db.prepare(sql).all(...a), me.id);
    res.json({
      history: pick(V_SQL + ` JOIN v_history h ON h.post_id = p.id AND h.user_id = ? WHERE ${BASE(me.id)} ORDER BY h.at DESC LIMIT 12`, me.id),
      later: pick(V_SQL + ` JOIN v_later w ON w.post_id = p.id AND w.user_id = ? WHERE ${BASE(me.id)} ORDER BY w.at DESC LIMIT 12`, me.id),
      liked: pick(V_SQL + ` JOIN s_likes l ON l.post_id = p.id AND l.user_id = ? WHERE ${BASE(me.id)} ORDER BY l.created_at DESC LIMIT 12`, me.id),
      playlists: db.prepare("SELECT * FROM v_playlists WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200").all(me.id).map(pl => plOut(pl, me.id)),
      counts: {
        history: db.prepare("SELECT COUNT(*) AS n FROM v_history WHERE user_id = ?").get(me.id).n, later: db.prepare("SELECT COUNT(*) AS n FROM v_later WHERE user_id = ?").get(me.id).n,
        liked: db.prepare(`SELECT COUNT(*) AS n FROM s_likes l JOIN s_posts p ON p.id = l.post_id WHERE l.user_id = ? AND p.status = 'ok' AND ${IS_VID}`).get(me.id).n,
      },
      paused: !historyOn(me.id),
    });
  });

  // ---------- playlists ----------
  function plOut(pl, meId) {
    const first = db.prepare(`${V_SQL} JOIN v_pl_items i ON i.post_id = p.id AND i.playlist_id = ? WHERE ${BASE(meId)} ORDER BY i.pos LIMIT 1`).get(pl.id);
    const count = db.prepare(`SELECT COUNT(*) AS n FROM v_pl_items i JOIN s_posts p ON p.id = i.post_id WHERE i.playlist_id = ? AND p.status = 'ok'`).get(pl.id).n;
    const owner = pl.page_id ? db.prepare("SELECT handle AS username, name, avatar FROM s_pages WHERE id = ?").get(pl.page_id) : db.prepare("SELECT username, name, avatar FROM s_users WHERE id = ?").get(pl.user_id);
    return { id: pl.id, title: pl.title, about: pl.about || "", public: !!pl.public, count, updated_at: pl.updated_at, mine: pl.user_id === meId,
      first: first ? vidOut(first, meId) : null, owner: owner && { username: owner.username, name: owner.name, avatar: avatarUrl(owner.avatar), page: !!pl.page_id } };
  }
  function playlistFor(id, meId) {
    const pl = db.prepare("SELECT * FROM v_playlists WHERE id = ?").get(id);
    if (!pl || (!pl.public && pl.user_id !== meId)) return null;
    if (meId && pl.user_id !== meId && blockedEither(meId, pl.user_id)) return null;
    const rows = db.prepare(`${V_SQL} JOIN v_pl_items i ON i.post_id = p.id AND i.playlist_id = ? WHERE ${BASE(meId)} ORDER BY i.pos LIMIT ${PL_ITEMS}`).all(pl.id);
    return { ...plOut(pl, meId), videos: listOf(rows, meId) };
  }
  const myPl = (id, meId) => db.prepare("SELECT * FROM v_playlists WHERE id = ? AND user_id = ?").get(Number(id), meId);
  r.get("/api/s/playlists", optional, (req, res) => {
    const meId = meIdOf(req);
    if (!req.query.user && !req.query.page) { if (!meId) return bad(res, "Please log in.", 401); return res.json({ playlists: db.prepare("SELECT * FROM v_playlists WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200").all(meId).map(pl => plOut(pl, meId)) }); }
    const rows = req.query.page
      ? db.prepare("SELECT l.* FROM v_playlists l JOIN s_pages g ON g.id = l.page_id WHERE g.handle = ? AND (l.public = 1 OR l.user_id = ?) ORDER BY l.updated_at DESC LIMIT 100").all(String(req.query.page).toLowerCase(), meId)
      : db.prepare("SELECT l.* FROM v_playlists l JOIN s_users u ON u.id = l.user_id WHERE u.username = ? AND l.page_id IS NULL AND (l.public = 1 OR l.user_id = ?) ORDER BY l.updated_at DESC LIMIT 100").all(String(req.query.user).toLowerCase(), meId);
    res.json({ playlists: rows.map(pl => plOut(pl, meId)) });
  });
  r.get("/api/s/playlists/:id", optional, (req, res) => {
    const pl = playlistFor(Number(req.params.id), meIdOf(req));
    if (!pl) return bad(res, "This playlist is private or no longer there.", 404);
    res.json({ playlist: pl });
  });
  // Make a playlist: { title, about, public, page?, add?: video id }.
  r.post("/api/s/playlists", login, (req, res) => {
    const me = req.me, b = req.body || {}, title = line(b.title, 100), about = para(b.about, 1000);
    if (!title) return bad(res, "Please give the playlist a name.");
    if (isBad(title + "\n" + about, false)) return bad(res, "Please remove rude, sexual or abusive words.");
    if (db.prepare("SELECT COUNT(*) AS n FROM v_playlists WHERE user_id = ?").get(me.id).n >= PL_MAX) return bad(res, "You have the most playlists allowed. Please delete one first.");
    if (limited(req, "pl:" + me.id, 50, DAY)) return bad(res, "Too many new playlists today.", 429);
    let pageId = null;
    if (b.page) { pageId = x.myPage(me.id, b.page); if (!pageId) return bad(res, "You can make playlists only on your own Page.", 403); }
    const id = db.prepare("INSERT INTO v_playlists(user_id, page_id, title, about, public, created_at, updated_at) VALUES(?,?,?,?,?,?,?)").run(me.id, pageId, title, about, b.public === false ? 0 : 1, now(), now()).lastInsertRowid;
    if (b.add && okVid(b.add, me.id)) db.prepare("INSERT OR IGNORE INTO v_pl_items(playlist_id, post_id, pos, added_at) VALUES(?,?,1,?)").run(id, Number(b.add), now());
    res.json({ playlist: plOut(db.prepare("SELECT * FROM v_playlists WHERE id = ?").get(id), me.id) });
  });
  // Change: { title, about, public } · { delete: true } · { add: id } · { remove: id } · { move: id, dir: -1|1 }.
  r.post("/api/s/playlists/:id", login, (req, res) => {
    const me = req.me, b = req.body || {}, pl = myPl(req.params.id, me.id);
    if (!pl) return bad(res, "Not found.", 404);
    if (b.delete) { db.prepare("DELETE FROM v_playlists WHERE id = ?").run(pl.id); return res.json({ ok: true }); }
    if (b.add) {
      if (!okVid(b.add, me.id)) return bad(res, "This video is not available.", 404);
      if (db.prepare("SELECT COUNT(*) AS n FROM v_pl_items WHERE playlist_id = ?").get(pl.id).n >= PL_ITEMS) return bad(res, "This playlist is full.");
      const last = db.prepare("SELECT IFNULL(MAX(pos), 0) AS m FROM v_pl_items WHERE playlist_id = ?").get(pl.id).m;
      db.prepare("INSERT OR IGNORE INTO v_pl_items(playlist_id, post_id, pos, added_at) VALUES(?,?,?,?)").run(pl.id, Number(b.add), last + 1, now());
    }
    if (b.remove) db.prepare("DELETE FROM v_pl_items WHERE playlist_id = ? AND post_id = ?").run(pl.id, Number(b.remove));
    if (b.move) {
      const items = db.prepare("SELECT post_id, pos FROM v_pl_items WHERE playlist_id = ? ORDER BY pos").all(pl.id);
      const i = items.findIndex(z => z.post_id === Number(b.move)), j = i + (Number(b.dir) < 0 ? -1 : 1);
      if (i >= 0 && j >= 0 && j < items.length) db.transaction(() => {
        db.prepare("UPDATE v_pl_items SET pos = ? WHERE playlist_id = ? AND post_id = ?").run(items[j].pos, pl.id, items[i].post_id);
        db.prepare("UPDATE v_pl_items SET pos = ? WHERE playlist_id = ? AND post_id = ?").run(items[i].pos, pl.id, items[j].post_id);
      })();
    }
    if (b.title !== undefined) {
      const title = line(b.title, 100), about = para(b.about, 1000);
      if (!title) return bad(res, "Please give the playlist a name.");
      if (isBad(title + "\n" + about, false)) return bad(res, "Please remove rude, sexual or abusive words.");
      db.prepare("UPDATE v_playlists SET title = ?, about = ?, public = ? WHERE id = ?").run(title, about, b.public === false ? 0 : 1, pl.id);
    }
    db.prepare("UPDATE v_playlists SET updated_at = ? WHERE id = ?").run(now(), pl.id);
    res.json({ playlist: playlistFor(pl.id, me.id) });
  });

  // ---------- comments: threaded, with likes, creator hearts and a pinned comment ----------
  // ?sort=top|new. Replies come with their comment (oldest first).
  r.get("/api/s/videos/:id/comments", optional, (req, res) => {
    const meId = meIdOf(req);
    const p = db.prepare(`${V_SQL} WHERE p.id = ? AND ${BASE(meId)}`).get(Number(req.params.id));
    if (!p) return bad(res, "This video is not available.", 404);
    const rows = db.prepare(`SELECT c.*, u.username, u.name, u.avatar${meId ? ", (SELECT 1 FROM v_comment_likes WHERE comment_id = c.id AND user_id = " + meId + ") AS i_liked" : ""}
      FROM s_comments c JOIN s_users u ON u.id = c.user_id WHERE c.post_id = ? AND (c.status = 'ok' OR c.user_id = ?) AND u.status = 'ok'
      ${meId ? `AND c.user_id NOT IN (SELECT blocked_id FROM s_blocks WHERE blocker_id = ${meId})` : ""} ORDER BY c.id LIMIT 3000`).all(p.id, meId);
    const ids = new Set(rows.map(c => c.id));
    const out = c => ({ id: c.id, text: c.text, created_at: c.created_at, status: c.status, likes: c.likes || 0, liked: !!c.i_liked, hearted: !!c.hearted, pinned: p.m_pinned === c.id,
      byCreator: c.user_id === p.user_id && !p.page_id, mine: c.user_id === meId, canDelete: c.user_id === meId || p.user_id === meId, canPin: p.user_id === meId,
      user: { username: c.username, name: c.name, avatar: avatarUrl(c.avatar) } });
    const top = rows.filter(c => !c.parent_id || !ids.has(c.parent_id)).map(c => Object.assign(out(c), { replies: rows.filter(z => z.parent_id === c.id).map(out) }));
    const score = c => c.likes * 2 + c.replies.length * 3 + (c.hearted ? 5 : 0) + 1 / (1 + (now() - c.created_at) / 3600_000);
    top.sort(req.query.sort === "new" ? (a, b) => b.id - a.id : (a, b) => score(b) - score(a) || b.id - a.id);
    const pin = top.findIndex(c => c.pinned); if (pin > 0) top.unshift(top.splice(pin, 1)[0]);
    res.json({ comments: top, count: p.comments, off: !!p.m_comments_off, canComment: !!meId && !p.m_comments_off });
  });
  // Add a comment or a reply: { text, parent? }.
  r.post("/api/s/videos/:id/comments", login, (req, res) => {
    const me = req.me, p = okVid(req.params.id, me.id), b = req.body || {};
    if (!p) return bad(res, "Not found.", 404);
    if (p.m_comments_off) return bad(res, "Comments are turned off for this video.", 403);
    const text = para(b.text, 2000);
    if (!text) return bad(res, "Write a comment.");
    if (isBad(text, false)) return bad(res, "Please remove rude, sexual or abusive words.");
    if (limited(req, "comment:" + me.id, 60, 3600_000)) return bad(res, "Too many comments in the last hour. Please wait a little.", 429);
    let parent = null;
    if (b.parent) {
      parent = db.prepare("SELECT * FROM s_comments WHERE id = ? AND post_id = ? AND status = 'ok'").get(Number(b.parent), p.id);
      if (!parent) return bad(res, "This comment is no longer there.", 404);
      if (parent.parent_id) parent = db.prepare("SELECT * FROM s_comments WHERE id = ?").get(parent.parent_id) || parent; // replies stay one level deep (like YouTube)
    }
    const status = isDoubtful(text) || me.reports >= 3 ? "pending" : "ok";
    const id = db.prepare("INSERT INTO s_comments(post_id, user_id, text, status, created_at, parent_id) VALUES(?,?,?,?,?,?)").run(p.id, me.id, text, status, now(), parent ? parent.id : null).lastInsertRowid;
    if (status === "ok") {
      db.prepare("UPDATE s_posts SET comments = comments + 1 WHERE id = ?").run(p.id);
      notify(p.user_id, "comment", me.id, p.id);
      if (parent && parent.user_id !== p.user_id) notify(parent.user_id, "reply", me.id, p.id);
    }
    res.json({ id, status });
  });
  const okComment = (id, meId) => db.prepare("SELECT c.*, p.user_id AS owner_id, p.page_id FROM s_comments c JOIN s_posts p ON p.id = c.post_id WHERE c.id = ? AND c.status = 'ok' AND p.status = 'ok'").get(Number(id));
  r.post("/api/s/vcomments/:id/like", login, (req, res) => {
    const me = req.me, c = okComment(req.params.id), on = (req.body || {}).on !== false;
    if (!c || blockedEither(me.id, c.user_id)) return bad(res, "Not found.", 404);
    if (limited(req, "clike:" + me.id, 300, 3600_000)) return bad(res, "Too many taps. Please wait a little.", 429);
    if (on) { if (db.prepare("INSERT OR IGNORE INTO v_comment_likes(comment_id, user_id) VALUES(?,?)").run(c.id, me.id).changes) db.prepare("UPDATE s_comments SET likes = likes + 1 WHERE id = ?").run(c.id); }
    else if (db.prepare("DELETE FROM v_comment_likes WHERE comment_id = ? AND user_id = ?").run(c.id, me.id).changes) db.prepare("UPDATE s_comments SET likes = MAX(0, likes - 1) WHERE id = ?").run(c.id);
    res.json({ liked: on, likes: db.prepare("SELECT likes FROM s_comments WHERE id = ?").get(c.id).likes });
  });
  // The video's creator: ❤ a comment, or pin one to the top ({ pin: false } unpins).
  r.post("/api/s/vcomments/:id/heart", login, (req, res) => {
    const me = req.me, c = okComment(req.params.id), on = (req.body || {}).on !== false;
    if (!c || c.owner_id !== me.id) return bad(res, "Only the video's creator can do this.", 403);
    db.prepare("UPDATE s_comments SET hearted = ? WHERE id = ?").run(on ? 1 : 0, c.id);
    if (on) notify(c.user_id, "heart", me.id, c.post_id);
    res.json({ hearted: on });
  });
  r.post("/api/s/vcomments/:id/pin", login, (req, res) => {
    const me = req.me, c = okComment(req.params.id), on = (req.body || {}).pin !== false;
    if (!c || c.owner_id !== me.id) return bad(res, "Only the video's creator can do this.", 403);
    metaRow(c.post_id);
    db.prepare("UPDATE v_meta SET pinned = ? WHERE post_id = ?").run(on ? c.id : null, c.post_id);
    res.json({ pinned: on });
  });

  // Deleting a comment also deletes its replies (the delete itself is /api/s/comments/<id>/delete in qindia-social.js).
  db.exec(`CREATE TRIGGER IF NOT EXISTS v_comment_replies AFTER DELETE ON s_comments BEGIN
    UPDATE s_posts SET comments = MAX(0, comments - (SELECT COUNT(*) FROM s_comments WHERE parent_id = OLD.id AND status = 'ok')) WHERE id = OLD.post_id;
    DELETE FROM s_comments WHERE parent_id = OLD.id; END`);

  x.ownerCounts.videos = () => db.prepare(`SELECT COUNT(*) AS n FROM s_posts p WHERE p.status = 'ok' AND ${IS_VID}`).get().n;
  x.ownerCounts.playlists = () => db.prepare("SELECT COUNT(*) AS n FROM v_playlists").get().n;
};
module.exports.CATEGORIES = CATEGORIES;
