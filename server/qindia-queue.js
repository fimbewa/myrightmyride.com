// qindiaglobal.com "Where to Queue" (/queue-spots): a free world map of public and private transport stops
// (bus stops, bus stations, railway and metro stations, tram stops, taxi and auto-rickshaw stands, ferry jetties)
// with members' text tips on exactly where to stand in line at each stop.
//
// Stops come from OpenStreetMap (free, open data, © OpenStreetMap contributors, ODbL) through the free Overpass API.
// Every map area is fetched once and kept for 14 days, so the volunteer servers are asked as little as possible.
// Members can also add stops that are missing from the map, such as a private bus pick-up point, a company or school
// shuttle stop or a share-auto stand. Tips are TEXT ONLY: no photos are stored. Links and phone numbers are not
// allowed in tips. Rude or sexual words are refused; doubtful text and members with many reports wait for the owner.
// Everything is free for everyone. Part of server/qindia-social.js (shares login, reports, blocks and the owner page).
const KINDS = ["bus", "rail", "metro", "tram", "taxi", "ferry", "cable", "private", "shuttle", "share", "other"];
const MEMBER_KINDS = KINDS.filter(k => k !== "cable");
const CELL = 0.04;                      // one map area is 0.04° × 0.04° (about 4 × 4 km)
const FRESH = 14 * 24 * 3600_000;       // map data is asked again after 14 days
const MAX_CELLS = 16, FETCH_PER_CALL = 4, MAX_STOPS = 3000, DAY = 24 * 3600_000;
const UA = "qindiaglobal.com/1.0 (citizens' queue initiative: where to queue at transport stops; +https://qindiaglobal.com)";
const OVERPASS = (process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter").split(",").map(s => s.trim()).filter(Boolean);
const NOMINATIM = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org/search";

// What kind of stop an OpenStreetMap object is (or null to leave it out).
function kindOf(t) {
  if (t.amenity === "taxi") return "taxi";
  if (t.amenity === "ferry_terminal" || t.ferry === "yes") return "ferry";
  if (t.aerialway === "station") return "cable";
  if (t.railway === "tram_stop" || (t.tram === "yes" && t.railway !== "station")) return "tram";
  if (/^(subway|light_rail|monorail)$/.test(t.station || "") || t.subway === "yes" || t.light_rail === "yes" || t.monorail === "yes") return "metro";
  if (t.railway === "station" || t.railway === "halt" || t.train === "yes") return "rail";
  if (t.amenity === "bus_station" || t.highway === "bus_stop" || t.bus === "yes") return "bus";
  return null;
}
const query = (s, w, n, e) => {
  const b = `(${s},${w},${n},${e})`;
  return `[out:json][timeout:40];(node["highway"="bus_stop"]${b};nwr["amenity"~"^(bus_station|taxi|ferry_terminal)$"]${b};`
    + `nwr["railway"~"^(station|halt|tram_stop)$"]${b};nwr["aerialway"="station"]${b};);out tags center 4000;`;
};
// Short form kept for each stop: [ref, lat, lng, kind, name, English name]
function compact(json) {
  const out = [];
  for (const el of (json && json.elements) || []) {
    const t = el.tags || {}, k = kindOf(t);
    const lat = el.lat ?? (el.center && el.center.lat), lng = el.lon ?? (el.center && el.center.lon);
    if (!k || typeof lat !== "number" || typeof lng !== "number") continue;
    const name = String(t.name || t.ref || "").slice(0, 100), en = String(t["name:en"] || "").slice(0, 100);
    out.push([el.type[0] + el.id, +lat.toFixed(6), +lng.toFixed(6), k, name, en && en !== name ? en : ""]);
  }
  return out;
}

module.exports = function queue(x) {
  const { db, r, login, bad, now, line, para, limited, isBad, isDoubtful, hold } = x;
  db.exec(`
CREATE TABLE IF NOT EXISTS q_osm_cells (cell TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS q_spots (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE,
  lat REAL NOT NULL, lng REAL NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok', reports INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS q_spots_at ON q_spots(lat, lng);
CREATE TABLE IF NOT EXISTS q_tips (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE,
  ref TEXT NOT NULL, stop_name TEXT, kind TEXT, lat REAL NOT NULL, lng REAL NOT NULL, text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok', reports INTEGER NOT NULL DEFAULT 0, helpful INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS q_tips_ref ON q_tips(ref, status);
CREATE INDEX IF NOT EXISTS q_tips_at ON q_tips(lat, lng);
CREATE TABLE IF NOT EXISTS q_tip_votes (tip_id INTEGER NOT NULL REFERENCES q_tips(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, PRIMARY KEY (tip_id, user_id));
`);
  const optional = (req, res, next) => { req.me = x.who(req); next(); };
  const meIdOf = req => (req.me && req.me.status === "ok" ? req.me.id : 0);
  const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
  const okRef = s => /^([nwr][0-9]{1,12}|s[0-9]{1,9})$/.test(String(s || ""));

  // ---------- OpenStreetMap stops, cached per map area ----------
  const cellKey = (i, j) => i + ":" + j;
  const cellBox = key => { const [i, j] = key.split(":").map(Number); return [i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL].map(v => +v.toFixed(5)); };
  const inflight = new Map();
  let running = 0; const waiting = [];
  const slot = () => new Promise(res => { if (running < 2) { running++; res(); } else waiting.push(res); });
  const free = () => { const nx = waiting.shift(); if (nx) nx(); else running--; };
  let busyUntil = 0; // after Overpass says "too many requests", wait a minute

  async function fetchCell(key) {
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      await slot();
      try {
        if (now() < busyUntil) throw new Error("busy");
        const [s, w, n, e] = cellBox(key);
        let last;
        for (const url of OVERPASS) {
          try {
            const res = await fetch(url, {
              method: "POST", headers: { "User-Agent": UA, "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
              body: new URLSearchParams({ data: query(s, w, n, e) }), signal: AbortSignal.timeout(45000),
            });
            if (res.status === 429 || res.status === 504) { last = new Error("busy " + res.status); continue; }
            if (!res.ok) { last = new Error("overpass " + res.status); continue; }
            const stops = compact(await res.json());
            db.prepare("INSERT INTO q_osm_cells(cell, data, at) VALUES(?,?,?) ON CONFLICT(cell) DO UPDATE SET data = excluded.data, at = excluded.at").run(key, JSON.stringify(stops), now());
            return stops;
          } catch (err) { last = err; }
        }
        if (last && /busy/.test(last.message)) busyUntil = now() + 60_000;
        throw last || new Error("no map server");
      } finally { free(); }
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }
  // Find a stop in the saved map data (to take its true name, kind and place, not what the browser sent).
  function osmStop(ref, lat, lng) {
    const row = db.prepare("SELECT data FROM q_osm_cells WHERE cell = ?").get(cellKey(Math.floor(lat / CELL), Math.floor(lng / CELL)));
    if (!row) return null;
    const s = JSON.parse(row.data).find(a => a[0] === ref);
    return s ? { lat: s[1], lng: s[2], kind: s[3], name: s[4] || s[5] || "" } : null;
  }

  // Stops in the visible part of the map: ?s=&w=&n=&e= (south, west, north, east).
  r.get("/api/queue/stops", optional, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const s = num(req.query.s, -90, 90), n = num(req.query.n, -90, 90), w = num(req.query.w, -180, 180), e = num(req.query.e, -180, 180);
    if ([s, n, w, e].includes(null) || s >= n || w >= e) return bad(res, "Please move the map.");
    if (n - s > 0.16 || e - w > 0.16) return bad(res, "Please zoom in closer to see the stops.", 422);
    const keys = [];
    for (let i = Math.floor(s / CELL); i <= Math.floor(n / CELL); i++) for (let j = Math.floor(w / CELL); j <= Math.floor(e / CELL); j++) keys.push(cellKey(i, j));
    if (keys.length > MAX_CELLS) return bad(res, "Please zoom in closer to see the stops.", 422);
    let partial = false, fetched = 0;
    const lists = await Promise.all(keys.map(async k => {
      const row = db.prepare("SELECT data, at FROM q_osm_cells WHERE cell = ?").get(k);
      if (row && now() - row.at < FRESH) return JSON.parse(row.data);
      if (fetched >= FETCH_PER_CALL) { partial = true; return row ? JSON.parse(row.data) : []; }
      fetched++;
      try { return await fetchCell(k); } catch { partial = true; return row ? JSON.parse(row.data) : []; } // old copy, if any, is better than nothing
    }));
    const inBox = a => a[1] >= s && a[1] <= n && a[2] >= w && a[2] <= e;
    const stops = lists.flat().filter(inBox).slice(0, MAX_STOPS);
    const meId = meIdOf(req);
    const mine = meId ? ` OR (q.user_id = ${Number(meId)} AND q.status = 'pending')` : "";
    db.prepare(`SELECT q.* FROM q_spots q JOIN s_users u ON u.id = q.user_id WHERE (q.status = 'ok'${mine}) AND u.status = 'ok'
      AND q.lat BETWEEN ? AND ? AND q.lng BETWEEN ? AND ? LIMIT 500`).all(s, n, w, e)
      .forEach(q => stops.push(["s" + q.id, q.lat, q.lng, q.kind, q.name, "", 1]));
    const tips = Object.fromEntries(db.prepare(`SELECT t.ref, COUNT(*) AS c FROM q_tips t JOIN s_users u ON u.id = t.user_id
      WHERE t.status = 'ok' AND u.status = 'ok' AND t.lat BETWEEN ? AND ? AND t.lng BETWEEN ? AND ? GROUP BY t.ref`).all(s - 0.001, n + 0.001, w - 0.001, e + 0.001).map(a => [a.ref, a.c]));
    res.json({
      stops: stops.map(a => ({ ref: a[0], lat: a[1], lng: a[2], kind: a[3], name: a[4], en: a[5] || "", member: !!a[6], tips: tips[a[0]] || 0 })),
      partial, kinds: KINDS,
    });
  });

  // Find a city, area or address (OpenStreetMap Nominatim, at most one question a second, answers kept for a day).
  const places = new Map(); let lastAsk = 0;
  r.get("/api/queue/place", async (req, res) => {
    const q = line(req.query.q, 120), lang = /^[a-z]{2,3}$/.test(String(req.query.lang || "")) ? String(req.query.lang) : "en";
    if (q.length < 2) return bad(res, "Please type a place name.");
    const key = lang + "|" + q.toLowerCase(), hit = places.get(key);
    if (hit && now() - hit.at < DAY) return res.json({ places: hit.list });
    if (limited(req, "queue-place", 40, 3600_000)) return bad(res, "Too many searches. Please try again later.", 429);
    const wait = Math.max(0, lastAsk + 1100 - now()); lastAsk = Math.max(now(), lastAsk + 1100);
    if (wait > 8000) return bad(res, "Search is busy. Please try again in a moment.", 503);
    if (wait) await new Promise(r2 => setTimeout(r2, wait));
    try {
      const u = NOMINATIM + "?" + new URLSearchParams({ q, format: "jsonv2", limit: "6", "accept-language": lang });
      const r2 = await fetch(u, { headers: { "User-Agent": UA, Referer: "https://qindiaglobal.com/queue-spots" }, signal: AbortSignal.timeout(10000) });
      if (!r2.ok) throw new Error("nominatim " + r2.status);
      const list = (await r2.json()).slice(0, 6).map(p => ({ name: String(p.display_name || "").slice(0, 200), lat: Number(p.lat), lng: Number(p.lon),
        box: Array.isArray(p.boundingbox) ? p.boundingbox.map(Number) : null })).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      places.set(key, { list, at: now() });
      if (places.size > 2000) places.delete(places.keys().next().value);
      res.json({ places: list });
    } catch { bad(res, "Search is not working right now. Please move the map by hand or tap Near me.", 503); }
  });

  // ---------- tips (text only) ----------
  const TIP_SQL = "SELECT t.*, u.username, u.name FROM q_tips t JOIN s_users u ON u.id = t.user_id";
  const tipOut = (t, meId) => ({
    id: t.id, text: t.text, at: t.created_at, helpful: t.helpful, status: t.status, mine: meId === t.user_id,
    voted: meId ? !!db.prepare("SELECT 1 FROM q_tip_votes WHERE tip_id = ? AND user_id = ?").get(t.id, meId) : false,
    user: { username: t.username, name: t.name },
  });
  const visibleTip = meId => `(t.status = 'ok' OR (t.user_id = ${Number(meId) || 0} AND t.status = 'pending')) AND u.status = 'ok'`
    + (meId ? ` AND t.user_id NOT IN (SELECT blocked_id FROM s_blocks WHERE blocker_id = ${Number(meId)}) AND t.user_id NOT IN (SELECT blocker_id FROM s_blocks WHERE blocked_id = ${Number(meId)})` : "");

  // Tips for one stop: ?ref=n123 (OpenStreetMap) or s5 (added by a member).
  r.get("/api/queue/tips", optional, (req, res) => {
    res.set("Cache-Control", "no-store");
    const ref = String(req.query.ref || ""), meId = meIdOf(req);
    if (!okRef(ref)) return bad(res, "Unknown stop.");
    let spot = null;
    if (ref[0] === "s") {
      const q = db.prepare("SELECT q.*, u.username, u.name AS uname FROM q_spots q JOIN s_users u ON u.id = q.user_id WHERE q.id = ? AND u.status = 'ok' AND (q.status = 'ok' OR (q.user_id = ? AND q.status = 'pending'))").get(Number(ref.slice(1)), meId);
      if (!q) return bad(res, "This stop is not available.", 404);
      spot = { id: q.id, name: q.name, kind: q.kind, lat: q.lat, lng: q.lng, status: q.status, mine: q.user_id === meId, by: { username: q.username, name: q.uname } };
    }
    const tips = db.prepare(`${TIP_SQL} WHERE t.ref = ? AND ${visibleTip(meId)} ORDER BY t.helpful DESC, t.id DESC LIMIT 50`).all(ref);
    res.json({ tips: tips.map(t => tipOut(t, meId)), spot });
  });

  function checkText(text, me) {
    if (text.length < 5) return { error: "Please write a little more (where exactly people should stand)." };
    if (isBad(text)) return { error: "Please remove links, phone numbers and rude or sexual words. Qindia is a family place." };
    return { status: isDoubtful(text) || me.reports >= 3 ? "pending" : "ok" };
  }

  // Add a tip to a stop.
  r.post("/api/queue/tips", login, (req, res) => {
    const me = req.me, b = req.body || {}, ref = String(b.ref || ""), text = para(b.text, 600);
    if (!okRef(ref)) return bad(res, "Please choose a stop on the map.");
    const c = checkText(text, me); if (c.error) return bad(res, c.error);
    let where;
    if (ref[0] === "s") {
      const q = db.prepare("SELECT * FROM q_spots WHERE id = ? AND (status = 'ok' OR user_id = ?)").get(Number(ref.slice(1)), me.id);
      if (!q) return bad(res, "This stop is not available.", 404);
      where = { lat: q.lat, lng: q.lng, kind: q.kind, name: q.name };
    } else {
      const lat = num(b.lat, -90, 90), lng = num(b.lng, -180, 180);
      if (lat === null || lng === null) return bad(res, "Please choose a stop on the map.");
      where = osmStop(ref, lat, lng) || { lat, lng, kind: KINDS.includes(b.kind) ? b.kind : "other", name: line(b.name, 100) };
    }
    if (limited(req, "queuetip:" + me.id, 30, DAY)) return bad(res, "You have added many tips today. Please try tomorrow.", 429);
    if (db.prepare("SELECT COUNT(*) AS n FROM q_tips WHERE ref = ? AND user_id = ?").get(ref, me.id).n >= 3) return bad(res, "You already have 3 tips for this stop. Please change or delete one of them.");
    const t = now();
    const id = db.prepare("INSERT INTO q_tips(user_id, ref, stop_name, kind, lat, lng, text, status, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run(me.id, ref, where.name || null, where.kind, where.lat, where.lng, text, c.status, t, t).lastInsertRowid;
    res.json({ tip: tipOut(db.prepare(`${TIP_SQL} WHERE t.id = ?`).get(id), me.id) });
  });

  // Change or delete my tip.
  r.post("/api/queue/tips/:id", login, (req, res) => {
    const me = req.me, tip = db.prepare("SELECT * FROM q_tips WHERE id = ? AND user_id = ?").get(Number(req.params.id), me.id);
    if (!tip) return bad(res, "Only the writer can change this tip.", 404);
    const text = para((req.body || {}).text, 600), c = checkText(text, me); if (c.error) return bad(res, c.error);
    const status = tip.status === "hidden" ? "hidden" : c.status === "pending" ? "pending" : tip.status;
    db.prepare("UPDATE q_tips SET text = ?, status = ?, updated_at = ? WHERE id = ?").run(text, status, now(), tip.id);
    res.json({ tip: tipOut(db.prepare(`${TIP_SQL} WHERE t.id = ?`).get(tip.id), me.id) });
  });
  r.post("/api/queue/tips/:id/delete", login, (req, res) => {
    if (!db.prepare("DELETE FROM q_tips WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.me.id).changes) return bad(res, "Not found.", 404);
    res.json({ ok: true });
  });
  // "Helpful" (tap again to take it back). The most helpful tips come first.
  r.post("/api/queue/tips/:id/helpful", login, (req, res) => {
    const me = req.me, tip = db.prepare("SELECT * FROM q_tips WHERE id = ? AND status = 'ok'").get(Number(req.params.id));
    if (!tip) return bad(res, "Not found.", 404);
    if (tip.user_id === me.id) return bad(res, "You cannot mark your own tip.");
    const had = db.prepare("DELETE FROM q_tip_votes WHERE tip_id = ? AND user_id = ?").run(tip.id, me.id).changes;
    if (!had) db.prepare("INSERT INTO q_tip_votes(tip_id, user_id) VALUES(?,?)").run(tip.id, me.id);
    db.prepare("UPDATE q_tips SET helpful = (SELECT COUNT(*) FROM q_tip_votes WHERE tip_id = ?) WHERE id = ?").run(tip.id, tip.id);
    res.json({ tip: tipOut(db.prepare(`${TIP_SQL} WHERE t.id = ?`).get(tip.id), me.id) });
  });

  // ---------- stops added by members (missing from the map, e.g. private bus pick-up points) ----------
  r.post("/api/queue/spots", login, (req, res) => {
    const me = req.me, b = req.body || {};
    const lat = num(b.lat, -90, 90), lng = num(b.lng, -180, 180), name = line(b.name, 100), kind = MEMBER_KINDS.includes(b.kind) ? b.kind : null;
    const text = para(b.text, 600);
    if (lat === null || lng === null) return bad(res, "Please tap the map where people wait.");
    if (!kind) return bad(res, "Please choose what kind of stop it is.");
    if (name.length < 2) return bad(res, "Please give the stop a name (e.g. 'Sai Travels pick-up, opposite Big Bazaar').");
    if (isBad(name)) return bad(res, "Please remove links, phone numbers and rude or sexual words. Qindia is a family place.");
    const c = text ? checkText(text, me) : { status: "ok" }; if (c.error) return bad(res, c.error);
    if (db.prepare("SELECT 1 FROM q_spots WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? AND lower(name) = lower(?) AND status != 'hidden'").get(lat - 0.0005, lat + 0.0005, lng - 0.0005, lng + 0.0005, name))
      return bad(res, "This stop is already on the map. Tap it to add your tip.");
    if (limited(req, "queuespot:" + me.id, 10, DAY)) return bad(res, "You have added many stops today. Please try tomorrow.", 429);
    const status = isDoubtful(name) || me.reports >= 3 || c.status === "pending" ? "pending" : "ok", t = now();
    const id = db.prepare("INSERT INTO q_spots(user_id, lat, lng, name, kind, status, created_at) VALUES(?,?,?,?,?,?,?)").run(me.id, +lat.toFixed(6), +lng.toFixed(6), name, kind, status, t).lastInsertRowid;
    if (text) db.prepare("INSERT INTO q_tips(user_id, ref, stop_name, kind, lat, lng, text, status, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run(me.id, "s" + id, name, kind, +lat.toFixed(6), +lng.toFixed(6), text, status, t, t);
    res.json({ spot: { ref: "s" + id, lat: +lat.toFixed(6), lng: +lng.toFixed(6), kind, name, member: true, status } });
  });
  r.post("/api/queue/spots/:id/delete", login, (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare("DELETE FROM q_spots WHERE id = ? AND user_id = ?").run(id, req.me.id).changes) return bad(res, "Not found.", 404);
    db.prepare("DELETE FROM q_tips WHERE ref = ?").run("s" + id);
    res.json({ ok: true });
  });

  // ---------- reports and the site owner ----------
  const bump = tbl => id => db.prepare(`UPDATE ${tbl} SET reports = reports + 1, status = CASE WHEN reports + 1 >= 3 AND status = 'ok' THEN 'pending' ELSE status END WHERE id = ?`).run(id);
  x.reportKinds.queuetip = { ok: (me, id) => !!db.prepare("SELECT 1 FROM q_tips WHERE id = ? AND user_id != ?").get(id, me.id), bump: bump("q_tips") };
  x.reportKinds.queuespot = { ok: (me, id) => !!db.prepare("SELECT 1 FROM q_spots WHERE id = ? AND user_id != ?").get(id, me.id), bump: bump("q_spots") };
  const map = (lat, lng) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;
  const tipText = t => `Queue tip at ${t.stop_name || "a stop"} (${t.kind}): ${t.text} · ${map(t.lat, t.lng)}`;
  const spotText = q => `New stop: ${q.name} (${q.kind}) · ${map(q.lat, q.lng)}`;
  x.reportItem.queuetip = id => { const t = db.prepare(TIP_SQL + " WHERE t.id = ?").get(id); return t && { username: t.username, text: tipText(t), status: t.status }; };
  x.reportItem.queuespot = id => { const q = db.prepare("SELECT q.*, u.username FROM q_spots q JOIN s_users u ON u.id = q.user_id WHERE q.id = ?").get(id); return q && { username: q.username, text: spotText(q), status: q.status }; };
  x.authorOf.queuetip = id => (db.prepare("SELECT user_id FROM q_tips WHERE id = ?").get(id) || {}).user_id;
  x.authorOf.queuespot = id => (db.prepare("SELECT user_id FROM q_spots WHERE id = ?").get(id) || {}).user_id;
  x.ownerPending.queueTips = () => db.prepare(TIP_SQL + " WHERE t.status = 'pending' ORDER BY t.id LIMIT 200").all()
    .map(t => ({ id: t.id, username: t.username, text: tipText(t), reports: t.reports, at: t.created_at }));
  x.ownerPending.queueSpots = () => db.prepare("SELECT q.*, u.username FROM q_spots q JOIN s_users u ON u.id = q.user_id WHERE q.status = 'pending' ORDER BY q.id LIMIT 200").all()
    .map(q => ({ id: q.id, username: q.username, text: spotText(q), reports: q.reports, at: q.created_at }));
  x.ownerActions["queuetip-ok"] = id => db.prepare("UPDATE q_tips SET status = 'ok', reports = 0 WHERE id = ?").run(id);
  x.ownerActions["queuetip-hide"] = id => db.prepare("UPDATE q_tips SET status = 'hidden' WHERE id = ?").run(id);
  x.ownerActions["queuetip-delete"] = id => {
    const t = db.prepare(TIP_SQL + " WHERE t.id = ?").get(id);
    if (t) hold.keep("queuetip", t.id, { id: t.id, username: t.username, stop: t.stop_name, ref: t.ref, text: t.text, created_at: t.created_at }, { reason: "removed by owner" });
    db.prepare("DELETE FROM q_tips WHERE id = ?").run(id);
  };
  x.ownerActions["queuespot-ok"] = id => db.prepare("UPDATE q_spots SET status = 'ok', reports = 0 WHERE id = ?").run(id);
  x.ownerActions["queuespot-hide"] = id => db.prepare("UPDATE q_spots SET status = 'hidden' WHERE id = ?").run(id);
  x.ownerActions["queuespot-delete"] = id => {
    const q = db.prepare("SELECT q.*, u.username FROM q_spots q JOIN s_users u ON u.id = q.user_id WHERE q.id = ?").get(id);
    if (q) hold.keep("queuespot", q.id, { id: q.id, username: q.username, name: q.name, kind: q.kind, lat: q.lat, lng: q.lng, created_at: q.created_at }, { reason: "removed by owner" });
    db.prepare("DELETE FROM q_spots WHERE id = ?").run(id);
    db.prepare("DELETE FROM q_tips WHERE ref = ?").run("s" + id);
  };
  x.ownerCounts.queueTips = () => db.prepare("SELECT COUNT(*) AS n FROM q_tips WHERE status = 'ok'").get().n;
  x.ownerCounts.queueSpots = () => db.prepare("SELECT COUNT(*) AS n FROM q_spots WHERE status = 'ok'").get().n;

  // Short links people may type.
  r.get(["/queue", "/queues", "/queue-map", "/where-to-queue", "/stops", "/queue-spot"], (req, res) => res.redirect(301, "/queue-spots"));
};
module.exports.kindOf = kindOf;
module.exports.compact = compact;
module.exports.KINDS = KINDS;
