// qindiaglobal.com "Check Your Local Train Time" (/local-train): commuter reports for Mumbai local trains.
// A traveller at a station taps one of a few fixed choices ("running on time", "running late", "very crowded", …).
// No free text, no names and no login, so nothing rude or private can be posted. Reports fade after 90 minutes and
// are deleted after 2 days. These are what fellow travellers say, not official railway information.
const crypto = require("crypto");
const express = require("express");
const DATA = require("../sites/qindiaglobal/local-train-data.js");

const STATUSES = ["ontime", "late", "verylate", "crowded", "queue"];
const DIRS = ["up", "down"]; // up = towards Churchgate / CSMT / Thane-side start of the line, down = away from it
const SHOW_FOR = 90 * 60_000, KEEP_FOR = 2 * 24 * 3600_000;

module.exports = function trains(db, { ipHash, banned, limited }) {
  db.exec(`CREATE TABLE IF NOT EXISTS q_train_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, station TEXT NOT NULL, line TEXT NOT NULL, dir TEXT NOT NULL, status TEXT NOT NULL,
  ip_hash TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS q_train_reports_at ON q_train_reports(created_at);`);
  const stations = DATA.stations();
  const r = express.Router();
  const now = () => Date.now();
  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
  const out = x => ({ station: x.station, line: x.line, dir: x.dir, status: x.status, at: x.created_at });

  // Recent reports: for one station (?station=Dadar), or the latest 30 across Mumbai.
  r.get("/api/trains/reports", (req, res) => {
    res.set("Cache-Control", "no-store");
    const since = now() - SHOW_FOR, st = String(req.query.station || "");
    const rows = st && stations.has(st)
      ? db.prepare("SELECT * FROM q_train_reports WHERE station = ? AND created_at > ? ORDER BY id DESC LIMIT 100").all(st, since)
      : db.prepare("SELECT * FROM q_train_reports WHERE created_at > ? ORDER BY id DESC LIMIT 30").all(since);
    res.json({ reports: rows.map(out), minutes: SHOW_FOR / 60_000 });
  });

  r.post("/api/trains/report", (req, res) => {
    res.set("Cache-Control", "no-store");
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // hidden field only robots fill in
    const station = String(b.station || ""), line = String(b.line || ""), dir = String(b.dir || ""), status = String(b.status || "");
    if (!stations.has(station)) return bad(res, "Please choose a station from the list.");
    if (!stations.get(station).has(line)) return bad(res, "Please choose a line that stops at this station.");
    if (!DIRS.includes(dir) || !STATUSES.includes(status)) return bad(res, "Please choose what you see.");
    const h = ipHash(req);
    if (banned(h)) return bad(res, "Sorry, reports from this connection are blocked.", 403);
    if (limited(req, "train-report", 12, 3600_000)) return bad(res, "Thank you! You have sent many reports this hour. Please try again later.", 429);
    // The same person repeating the same report within 10 minutes counts once.
    const dup = db.prepare("SELECT 1 FROM q_train_reports WHERE ip_hash = ? AND station = ? AND line = ? AND dir = ? AND status = ? AND created_at > ?")
      .get(h, station, line, dir, status, now() - 10 * 60_000);
    if (!dup) db.prepare("INSERT INTO q_train_reports(station, line, dir, status, ip_hash, created_at) VALUES(?,?,?,?,?,?)").run(station, line, dir, status, h, now());
    db.prepare("DELETE FROM q_train_reports WHERE created_at < ?").run(now() - KEEP_FOR);
    res.json({ ok: true });
  });

  // Short links people may type.
  r.get(["/trains", "/train", "/mumbai-local", "/local-trains", "/localtrain"], (req, res) => res.redirect(301, "/local-train"));
  return r;
};
module.exports.STATUSES = STATUSES;
