// Q India Community: Marketplace (like Facebook Marketplace). Members list things to sell or give away for free:
// title, price, category, condition, area and details, plus an optional link to photos kept elsewhere (Google
// Photos, Drive, a shop page). Text and links only: no photos are stored on our server. Buyers contact the seller
// through Q India private messages. Qindia does not sell anything, take payments or deliver; members deal with
// each other at their own risk. Things that are illegal or risky to sell are refused. Free for everyone.
// Part of server/qindia-social.js.
const CATEGORIES = ["Books & study", "Mobiles & electronics", "Home & furniture", "Clothes & shoes", "Bicycles", "Vehicles", "Kids & toys", "Sports & fitness", "Services", "Free giveaway", "Other"];
const CONDITIONS = ["new", "like new", "used", "not applicable"];
const LIST = 30, DAY = 24 * 3600_000, SHOW_FOR = 60 * DAY, PRICE_MAX = 100_000_000;
// Things that may not be sold here (Indian law, safety, or common scams). Checked on the title and details.
const NOT_ALLOWED = new RegExp("\\b(" + [
  "guns?", "pistols?", "revolvers?", "rifles?", "bullets?", "ammunition", "explosives?", "weapons?", "air ?guns?",
  "drugs?", "ganja", "charas", "marijuana", "cannabis", "weed", "cocaine", "heroin", "mdma", "opium", "brown sugar",
  "alcohol", "liquor", "daru", "whisk(?:e)?y", "vodka", "(?:beer|wine|rum) bottles?", "cigarettes?", "tobacco", "gutkha?", "vapes?", "e-?cigarettes?", "hookah flavou?r",
  "medicines?", "prescription", "injections?", "steroids?",
  "railway tickets?", "train tickets?", "tatkal", "pnr", "lottery", "crypto", "bitcoin", "usdt", "forex", "double money", "loans?", "investment plan",
  "aadhaa?r", "pan card", "sim cards?", "ration card", "voter id", "driving licen[cs]e", "passport", "fake", "replica", "first copy", "duplicate", "counterfeit",
  "puppy", "puppies", "kittens?", "parrots?", "live animals?", "pets? for sale", "ivory", "wild animals?",
  "escorts?", "body massage", "dating", "sex",
].join("|") + ")\\b", "i");

module.exports = function market(x) {
  const { db, r, login, bad, now, line, para, limited, isBad, isDoubtful, avatarUrl, hold } = x;
  db.exec(`
CREATE TABLE IF NOT EXISTS s_listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES s_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, details TEXT, price INTEGER, category TEXT, cond TEXT, place TEXT, link TEXT,
  status TEXT NOT NULL DEFAULT 'ok',          -- ok | pending (waits for the owner) | hidden
  sold INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS s_listings_new ON s_listings(status, updated_at);
CREATE INDEX IF NOT EXISTS s_listings_user ON s_listings(user_id, id);
`);
  const optional = (req, res, next) => { req.me = x.who(req); next(); };
  const meIdOf = req => (req.me && req.me.status === "ok" ? req.me.id : 0);
  const SQL = "SELECT l.*, u.username, u.name, u.avatar, u.city AS ucity, u.created_at AS joined FROM s_listings l JOIN s_users u ON u.id = l.user_id";
  const visible = meId => `(l.status = 'ok' OR (l.user_id = ${Number(meId) || 0} AND l.status = 'pending')) AND u.status = 'ok'`
    + (meId ? ` AND l.user_id NOT IN (SELECT blocked_id FROM s_blocks WHERE blocker_id = ${Number(meId)}) AND l.user_id NOT IN (SELECT blocker_id FROM s_blocks WHERE blocked_id = ${Number(meId)})` : "");
  const out = (l, meId) => ({
    id: l.id, title: l.title, details: l.details || "", price: l.price, category: l.category || "Other", condition: l.cond || "used", place: l.place || "", link: l.link || "",
    status: l.status, sold: !!l.sold, expired: l.updated_at + SHOW_FOR < now(), mine: meId === l.user_id, created_at: l.created_at, updated_at: l.updated_at,
    seller: { username: l.username, name: l.name, avatar: avatarUrl(l.avatar), joined: l.joined },
  });
  const okLink = s => { s = String(s || "").trim().slice(0, 500); if (!s) return ""; try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };

  function fields(b) {
    const title = line(b.title, 100), details = para(b.details, 3000), place = line(b.place, 80), link = okLink(b.link);
    const category = CATEGORIES.includes(b.category) ? b.category : "Other", cond = CONDITIONS.includes(b.condition) ? b.condition : "used";
    const free = category === "Free giveaway" || b.free === true;
    const raw = String(b.price ?? "").replace(/[₹,\s]/g, "");
    const price = free ? 0 : raw === "" ? null : Math.round(Number(raw));
    if (!title) return { error: "Please write what you are selling." };
    if (price != null && (!Number.isFinite(price) || price < 0 || price > PRICE_MAX)) return { error: "Please write the price in rupees, numbers only (for example 1500)." };
    if (!place) return { error: "Please write your area and city (for example Dadar, Mumbai), so buyers nearby can find it." };
    if (link === null) return { error: "The photos link must start with https:// (for example a Google Photos or Google Drive link)." };
    if ([title, details, place].some(t => isBad(t, false))) return { error: "Please remove rude, sexual or abusive words. Qindia is a family place." };
    if (NOT_ALLOWED.test(title + " " + details)) return { error: "This cannot be sold on Qindia Marketplace. Not allowed: weapons, drugs, alcohol, tobacco, medicines, tickets, lottery, crypto or loans, ID documents and SIM cards, fake or copied goods, animals, and adult services." };
    return { title, details: details || null, price, category, cond, place, link: link || null };
  }
  const byId = (id, meId) => db.prepare(`${SQL} WHERE l.id = ? AND ${visible(meId)}`).get(Number(id));

  // Listings, newest first. q = words, cat = category, place = area or city, mine=1 = my own (also sold and old ones).
  r.get("/api/s/market", optional, (req, res) => {
    const meId = meIdOf(req), skip = Math.max(0, Number(req.query.skip) | 0);
    const q = line(req.query.q, 60).toLowerCase(), place = line(req.query.place, 60).toLowerCase(), cat = CATEGORIES.includes(req.query.cat) ? req.query.cat : "";
    let where = visible(meId);
    const args = [];
    if (req.query.mine === "1" && meId) where += ` AND l.user_id = ${meId}`;
    else { where += " AND l.sold = 0 AND l.updated_at > ?"; args.push(now() - SHOW_FOR); }
    if (q) { where += " AND (lower(l.title) LIKE ? OR lower(IFNULL(l.details,'')) LIKE ?)"; args.push("%" + q + "%", "%" + q + "%"); }
    if (place) { where += " AND lower(IFNULL(l.place,'')) LIKE ?"; args.push("%" + place + "%"); }
    if (cat) { where += " AND l.category = ?"; args.push(cat); }
    const rows = db.prepare(`${SQL} WHERE ${where} ORDER BY l.updated_at DESC, l.id DESC LIMIT ${LIST} OFFSET ${skip}`).all(...args);
    res.json({ items: rows.map(l => out(l, meId)), more: rows.length === LIST, categories: CATEGORIES, conditions: CONDITIONS });
  });

  r.get("/api/s/market/:id", optional, (req, res) => {
    const meId = meIdOf(req), l = byId(req.params.id, meId);
    if (!l) return bad(res, "This item is not available.", 404);
    res.json({ item: out(l, meId), categories: CATEGORIES, conditions: CONDITIONS });
  });

  r.post("/api/s/market", login, (req, res) => {
    const me = req.me, f = fields(req.body || {});
    if (f.error) return bad(res, f.error);
    if (limited(req, "market:" + me.id, 10, DAY)) return bad(res, "You have listed many things today. Please try tomorrow.", 429);
    const t = now(), status = [f.title, f.details].some(s => s && isDoubtful(s)) || me.reports >= 3 ? "pending" : "ok";
    const id = db.prepare("INSERT INTO s_listings(user_id, title, details, price, category, cond, place, link, status, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
      .run(me.id, f.title, f.details, f.price, f.category, f.cond, f.place, f.link, status, t, t).lastInsertRowid;
    res.json({ item: out(byId(id, me.id), me.id) });
  });

  // Change my listing; or { sold: true/false }; or { renew: true } to show it again at the top for 60 more days.
  r.post("/api/s/market/:id", login, (req, res) => {
    const me = req.me, b = req.body || {}, l = db.prepare("SELECT * FROM s_listings WHERE id = ? AND user_id = ?").get(Number(req.params.id), me.id);
    if (!l) return bad(res, "Only the seller can change this.", 404);
    if (typeof b.sold === "boolean") db.prepare("UPDATE s_listings SET sold = ? WHERE id = ?").run(b.sold ? 1 : 0, l.id);
    else if (b.renew) {
      if (l.updated_at > now() - DAY) return bad(res, "You can move it to the top once a day.");
      db.prepare("UPDATE s_listings SET updated_at = ?, sold = 0 WHERE id = ?").run(now(), l.id);
    } else {
      const f = fields(b);
      if (f.error) return bad(res, f.error);
      const status = l.status === "hidden" ? "hidden" : [f.title, f.details].some(s => s && isDoubtful(s)) || me.reports >= 3 ? "pending" : l.status;
      db.prepare("UPDATE s_listings SET title = ?, details = ?, price = ?, category = ?, cond = ?, place = ?, link = ?, status = ? WHERE id = ?")
        .run(f.title, f.details, f.price, f.category, f.cond, f.place, f.link, status, l.id);
    }
    res.json({ item: out(byId(l.id, me.id), me.id) });
  });

  r.post("/api/s/market/:id/delete", login, (req, res) => {
    if (!db.prepare("DELETE FROM s_listings WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.me.id).changes) return bad(res, "Not found.", 404);
    res.json({ ok: true });
  });

  // ---------- reports and the site owner ----------
  x.reportKinds.listing = {
    ok: (me, id) => !!db.prepare("SELECT 1 FROM s_listings WHERE id = ? AND user_id != ?").get(id, me.id),
    // Three different people reporting a listing hides it until the owner looks.
    bump: id => db.prepare("UPDATE s_listings SET reports = reports + 1, status = CASE WHEN reports + 1 >= 3 AND status = 'ok' THEN 'pending' ELSE status END WHERE id = ?").run(id),
  };
  const ownerText = l => [l.title, l.price == null ? "price not given" : l.price === 0 ? "free" : "₹" + l.price, l.category, l.place, l.link, l.details].filter(Boolean).join(" · ");
  x.reportItem.listing = id => {
    const l = db.prepare("SELECT l.*, u.username FROM s_listings l JOIN s_users u ON u.id = l.user_id WHERE l.id = ?").get(id);
    return l && { username: l.username, text: "Marketplace: " + ownerText(l), status: l.status };
  };
  x.ownerPending.listings = () => db.prepare("SELECT l.*, u.username FROM s_listings l JOIN s_users u ON u.id = l.user_id WHERE l.status = 'pending' ORDER BY l.id LIMIT 200").all()
    .map(l => ({ id: l.id, username: l.username, text: ownerText(l), reports: l.reports, at: l.created_at }));
  x.ownerActions["listing-ok"] = id => db.prepare("UPDATE s_listings SET status = 'ok', reports = 0 WHERE id = ?").run(id);
  x.ownerActions["listing-hide"] = id => db.prepare("UPDATE s_listings SET status = 'hidden' WHERE id = ?").run(id);
  x.ownerActions["listing-delete"] = id => {
    const l = db.prepare("SELECT l.id, l.title, l.details, l.price, l.place, l.link, l.created_at, u.username FROM s_listings l JOIN s_users u ON u.id = l.user_id WHERE l.id = ?").get(id);
    if (l) hold.keep("listing", l.id, l, { reason: "removed by owner" });
    db.prepare("DELETE FROM s_listings WHERE id = ?").run(id);
  };
  x.ownerCounts.listings = () => db.prepare("SELECT COUNT(*) AS n FROM s_listings WHERE status = 'ok' AND sold = 0 AND updated_at > ?").get(now() - SHOW_FOR).n;
};
