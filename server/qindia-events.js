// Q India Community: Events (like Facebook Events). A member or a Page announces a queue drive, an awareness walk,
// a volunteer meeting or an online meet: title, date and time, place (or an online meeting link) and details.
// Members tap "Going" or "Interested"; the host's followers get an alert; people who answered are told if the
// event changes or is cancelled. Text and links only: no photos are stored. Free for everyone.
// Part of server/qindia-social.js.
const CATEGORIES = ["Queue drive", "Awareness walk", "Volunteer meeting", "Cleanliness drive", "Online meet", "Training", "Other"];
const LIST = 30, ALERT_MAX = 5000, DAY = 24 * 3600_000;

module.exports = function events(x) {
  const { db, r, login, bad, now, line, para, notify, limited, isBad, isDoubtful, avatarUrl, blockedEither, hold } = x;
  db.exec(`
CREATE TABLE IF NOT EXISTS s_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE,
  page_id INTEGER REFERENCES s_pages(id) ON DELETE CASCADE,
  title TEXT NOT NULL, details TEXT, category TEXT, place TEXT, city TEXT, link TEXT,
  starts_at INTEGER NOT NULL, ends_at INTEGER,
  status TEXT NOT NULL DEFAULT 'ok',          -- ok | pending (waits for the owner) | hidden
  cancelled INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS s_events_start ON s_events(status, starts_at);
CREATE TABLE IF NOT EXISTS s_event_rsvps (
  event_id INTEGER NOT NULL REFERENCES s_events(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (event_id, user_id)   -- kind: going | interested
);
CREATE INDEX IF NOT EXISTS s_event_rsvps_user ON s_event_rsvps(user_id);
`);
  const optional = (req, res, next) => { req.me = x.who(req); next(); };
  const meIdOf = req => (req.me && req.me.status === "ok" ? req.me.id : 0);
  const SQL = `SELECT e.*, u.username, u.name, u.avatar, pg.handle AS pg_handle, pg.name AS pg_name, pg.avatar AS pg_avatar,
      (SELECT COUNT(*) FROM s_event_rsvps WHERE event_id = e.id AND kind = 'going') AS going,
      (SELECT COUNT(*) FROM s_event_rsvps WHERE event_id = e.id AND kind = 'interested') AS interested
    FROM s_events e JOIN s_users u ON u.id = e.user_id LEFT JOIN s_pages pg ON pg.id = e.page_id`;
  // Seen by everyone when "ok"; the host also sees it while it waits for the site owner.
  const visible = meId => `(e.status = 'ok' OR (e.user_id = ${Number(meId) || 0} AND e.status = 'pending')) AND u.status = 'ok' AND (e.page_id IS NULL OR pg.status = 'ok')`
    + (meId ? ` AND e.user_id NOT IN (SELECT blocked_id FROM s_blocks WHERE blocker_id = ${Number(meId)}) AND e.user_id NOT IN (SELECT blocker_id FROM s_blocks WHERE blocked_id = ${Number(meId)})` : "");
  // An event is over when it has ended (or 3 hours after it started, when no end time was given).
  const END = "COALESCE(e.ends_at, e.starts_at + 10800000)";
  const out = (e, meId) => {
    const mine = meId ? db.prepare("SELECT kind FROM s_event_rsvps WHERE event_id = ? AND user_id = ?").get(e.id, meId) : null;
    return {
      id: e.id, title: e.title, details: e.details || "", category: e.category || "Other", place: e.place || "", city: e.city || "", link: e.link || "",
      starts_at: e.starts_at, ends_at: e.ends_at || null, status: e.status, cancelled: !!e.cancelled, over: (e.ends_at || e.starts_at + 10800000) < now(),
      going: e.going, interested: e.interested, my: mine ? mine.kind : null, mine: meId === e.user_id, created_at: e.created_at,
      host: e.page_id ? { username: e.pg_handle, name: e.pg_name, avatar: avatarUrl(e.pg_avatar), page: true } : { username: e.username, name: e.name, avatar: avatarUrl(e.avatar) },
    };
  };
  const okLink = s => { s = String(s || "").trim().slice(0, 500); if (!s) return ""; try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };

  // Check and tidy what the host typed. Returns { error } or the clean fields.
  function fields(b) {
    const title = line(b.title, 120), details = para(b.details, 3000), place = line(b.place, 200), city = line(b.city, 60), link = okLink(b.link);
    const category = CATEGORIES.includes(b.category) ? b.category : "Other";
    const starts = Math.round(Number(b.starts_at)), ends = b.ends_at ? Math.round(Number(b.ends_at)) : null;
    if (!title) return { error: "Please give the event a name." };
    if (!Number.isFinite(starts) || starts < now() - 3600_000) return { error: "Please choose a date and time that has not passed." };
    if (starts > now() + 730 * DAY) return { error: "The event must be within the next two years." };
    if (ends != null && (!Number.isFinite(ends) || ends <= starts || ends > starts + 14 * DAY)) return { error: "The end time must be after the start (at most 14 days later)." };
    if (link === null) return { error: "The link must start with https:// (for example a Google Meet, Zoom or map link)." };
    if (!place && !link) return { error: "Please write where it is, or paste the online meeting link." };
    if ([title, details, place, city].some(t => isBad(t, false))) return { error: "Please remove rude, sexual or abusive words. Qindia is a family place." };
    return { title, details: details || null, place: place || null, city: city || null, link: link || null, category, starts_at: starts, ends_at: ends };
  }
  const byId = (id, meId) => db.prepare(`${SQL} WHERE e.id = ? AND ${visible(meId)}`).get(Number(id));
  const tell = (e, kind, actorId) => db.transaction(() => db.prepare("SELECT user_id FROM s_event_rsvps WHERE event_id = ?").all(e.id)
    .forEach(p => { if (!blockedEither(p.user_id, actorId)) notify(p.user_id, kind, actorId, e.id); }))();

  // Events list. when = upcoming (soonest first) | past | going (what I said yes or maybe to) | mine (I host).
  r.get("/api/s/events", optional, (req, res) => {
    const meId = meIdOf(req), when = String(req.query.when || "upcoming"), skip = Math.max(0, Number(req.query.skip) | 0);
    const q = line(req.query.q, 60).toLowerCase(), cat = CATEGORIES.includes(req.query.cat) ? req.query.cat : "";
    let where = `${visible(meId)}`, order = "e.starts_at ASC";
    const args = [];
    if (when === "past") { where += ` AND ${END} < ?`; args.push(now()); order = "e.starts_at DESC"; }
    else if (when === "mine" && meId) { where += ` AND e.user_id = ${meId}`; order = "e.starts_at DESC"; }
    else if (when === "going" && meId) { where += ` AND ${END} >= ? AND e.id IN (SELECT event_id FROM s_event_rsvps WHERE user_id = ${meId})`; args.push(now()); }
    else { where += ` AND ${END} >= ? AND e.cancelled = 0`; args.push(now()); }
    if (q) { where += " AND (lower(e.title) LIKE ? OR lower(IFNULL(e.city,'')) LIKE ? OR lower(IFNULL(e.place,'')) LIKE ?)"; args.push("%" + q + "%", "%" + q + "%", "%" + q + "%"); }
    if (cat) { where += " AND e.category = ?"; args.push(cat); }
    const rows = db.prepare(`${SQL} WHERE ${where} ORDER BY ${order}, e.id LIMIT ${LIST} OFFSET ${skip}`).all(...args);
    res.json({ events: rows.map(e => out(e, meId)), more: rows.length === LIST, categories: CATEGORIES });
  });

  // One event, with some of the people going.
  r.get("/api/s/events/:id", optional, (req, res) => {
    const meId = meIdOf(req), e = byId(req.params.id, meId);
    if (!e) return bad(res, "This event is not available.", 404);
    const people = db.prepare(`SELECT r.kind, u.username, u.name, u.avatar FROM s_event_rsvps r JOIN s_users u ON u.id = r.user_id
      WHERE r.event_id = ? AND u.status = 'ok' ORDER BY r.kind = 'going' DESC, r.created_at DESC LIMIT 100`).all(e.id);
    res.json({ event: out(e, meId), people: people.map(p => ({ kind: p.kind, user: { username: p.username, name: p.name, avatar: avatarUrl(p.avatar) } })), categories: CATEGORIES });
  });

  // Create an event (as me or as a Page I own). My followers (or the Page's followers) get an alert.
  r.post("/api/s/events", login, (req, res) => {
    const me = req.me, b = req.body || {}, f = fields(b);
    if (f.error) return bad(res, f.error);
    let pageId = null;
    if (b.page) { pageId = x.myPage(me.id, b.page); if (!pageId) return bad(res, "You can make events only for your own Page.", 403); }
    if (limited(req, "event:" + me.id, 10, DAY)) return bad(res, "You have made many events today. Please try tomorrow.", 429);
    const t = now(), status = [f.title, f.details, f.place].some(s => s && isDoubtful(s)) || me.reports >= 3 ? "pending" : "ok";
    const id = db.prepare(`INSERT INTO s_events(user_id, page_id, title, details, category, place, city, link, starts_at, ends_at, status, created_at, updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(me.id, pageId, f.title, f.details, f.category, f.place, f.city, f.link, f.starts_at, f.ends_at, status, t, t).lastInsertRowid;
    db.prepare("INSERT INTO s_event_rsvps(event_id, user_id, kind, created_at) VALUES(?,?,'going',?)").run(id, me.id, t); // the host is going
    if (status === "ok") {
      const fans = pageId
        ? db.prepare("SELECT user_id AS id FROM s_page_follows WHERE page_id = ? LIMIT ?").all(pageId, ALERT_MAX)
        : db.prepare("SELECT follower_id AS id FROM s_follows WHERE followee_id = ? LIMIT ?").all(me.id, ALERT_MAX);
      db.transaction(() => fans.forEach(u => { if (!blockedEither(u.id, me.id)) notify(u.id, "event_new", me.id, id); }))();
    }
    res.json({ event: out(byId(id, me.id), me.id) });
  });

  // Change my event. People who answered are told when the time or place changes.
  r.post("/api/s/events/:id", login, (req, res) => {
    const me = req.me, e = db.prepare("SELECT * FROM s_events WHERE id = ? AND user_id = ?").get(Number(req.params.id), me.id);
    if (!e) return bad(res, "Only the host can change this event.", 404);
    const f = fields({ ...req.body, starts_at: (req.body || {}).starts_at ?? e.starts_at });
    if (f.error) return bad(res, f.error);
    const status = e.status === "hidden" ? "hidden" : [f.title, f.details, f.place].some(s => s && isDoubtful(s)) || me.reports >= 3 ? "pending" : e.status;
    db.prepare("UPDATE s_events SET title = ?, details = ?, category = ?, place = ?, city = ?, link = ?, starts_at = ?, ends_at = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(f.title, f.details, f.category, f.place, f.city, f.link, f.starts_at, f.ends_at, status, now(), e.id);
    if (status === "ok" && (f.starts_at !== e.starts_at || f.ends_at !== e.ends_at || f.place !== e.place || f.link !== e.link)) tell(e, "event_changed", me.id);
    res.json({ event: out(byId(e.id, me.id), me.id) });
  });

  // Cancel (stays visible with "Cancelled", and everyone who answered is told) or delete my event.
  r.post("/api/s/events/:id/cancel", login, (req, res) => {
    const e = db.prepare("SELECT * FROM s_events WHERE id = ? AND user_id = ? AND cancelled = 0").get(Number(req.params.id), req.me.id);
    if (!e) return bad(res, "Only the host can cancel this event.", 404);
    db.prepare("UPDATE s_events SET cancelled = 1, updated_at = ? WHERE id = ?").run(now(), e.id);
    if (e.status === "ok") tell(e, "event_cancel", req.me.id);
    res.json({ ok: true });
  });
  r.post("/api/s/events/:id/delete", login, (req, res) => {
    if (!db.prepare("DELETE FROM s_events WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.me.id).changes) return bad(res, "Not found.", 404);
    res.json({ ok: true });
  });

  // Going / Interested / no answer.
  r.post("/api/s/events/:id/rsvp", login, (req, res) => {
    const me = req.me, e = byId(req.params.id, me.id), kind = String((req.body || {}).kind || "");
    if (!e || e.status !== "ok") return bad(res, "This event is not available.", 404);
    if (kind !== "none" && (e.cancelled || (e.ends_at || e.starts_at + 10800000) < now())) return bad(res, e.cancelled ? "This event was cancelled." : "This event is over.");
    if (kind === "going" || kind === "interested") {
      const before = db.prepare("SELECT kind FROM s_event_rsvps WHERE event_id = ? AND user_id = ?").get(e.id, me.id);
      db.prepare("INSERT INTO s_event_rsvps(event_id, user_id, kind, created_at) VALUES(?,?,?,?) ON CONFLICT(event_id, user_id) DO UPDATE SET kind = excluded.kind").run(e.id, me.id, kind, now());
      if (kind === "going" && !before && !db.prepare("SELECT 1 FROM s_notifs WHERE user_id = ? AND kind = 'event_going' AND actor_id = ? AND post_id = ?").get(e.user_id, me.id, e.id)) notify(e.user_id, "event_going", me.id, e.id);
    } else if (kind === "none") db.prepare("DELETE FROM s_event_rsvps WHERE event_id = ? AND user_id = ?").run(e.id, me.id);
    else return bad(res, "Please choose Going or Interested.");
    res.json({ event: out(byId(e.id, me.id), me.id) });
  });

  // ---------- reports and the site owner ----------
  x.reportKinds.event = {
    ok: (me, id) => !!db.prepare("SELECT 1 FROM s_events WHERE id = ? AND user_id != ?").get(id, me.id),
    // Three different people reporting an event hides it until the owner looks.
    bump: id => db.prepare("UPDATE s_events SET reports = reports + 1, status = CASE WHEN reports + 1 >= 3 AND status = 'ok' THEN 'pending' ELSE status END WHERE id = ?").run(id),
  };
  const ownerText = e => [e.title, new Date(e.starts_at).toISOString().slice(0, 16).replace("T", " ") + " UTC", e.place, e.city, e.link, e.details].filter(Boolean).join(" · ");
  x.reportItem.event = id => {
    const e = db.prepare("SELECT e.*, u.username FROM s_events e JOIN s_users u ON u.id = e.user_id WHERE e.id = ?").get(id);
    return e && { username: e.username, text: "Event: " + ownerText(e), status: e.status };
  };
  x.ownerPending.events = () => db.prepare("SELECT e.*, u.username FROM s_events e JOIN s_users u ON u.id = e.user_id WHERE e.status = 'pending' ORDER BY e.id LIMIT 200").all()
    .map(e => ({ id: e.id, username: e.username, text: ownerText(e), reports: e.reports, at: e.created_at }));
  x.ownerActions["event-ok"] = id => db.prepare("UPDATE s_events SET status = 'ok', reports = 0 WHERE id = ?").run(id);
  x.ownerActions["event-hide"] = id => db.prepare("UPDATE s_events SET status = 'hidden' WHERE id = ?").run(id);
  x.ownerActions["event-delete"] = id => {
    const e = db.prepare("SELECT e.id, e.title, e.details, e.place, e.city, e.link, e.starts_at, e.created_at, u.username FROM s_events e JOIN s_users u ON u.id = e.user_id WHERE e.id = ?").get(id);
    if (e) hold.keep("event", e.id, e, { reason: "removed by owner" });
    db.prepare("DELETE FROM s_events WHERE id = ?").run(id);
  };
  x.ownerCounts.eventsUpcoming = () => db.prepare(`SELECT COUNT(*) AS n FROM s_events e WHERE e.cancelled = 0 AND ${END} >= ?`).get(now()).n;
};
