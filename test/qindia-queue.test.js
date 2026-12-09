// "Where to Queue" (/queue-spots): stops map from OpenStreetMap (faked here), members' text tips, added stops,
// reports and the owner. Run with: npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const os = require("node:os"), path = require("node:path"), fs = require("node:fs");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qiq-"));
process.env.DB_FILE = path.join(dir, "test.db");
process.env.ADMIN_PASSWORD = "testpass123";
process.env.QI_MIN_FILL_MS = "0";
process.env.OVERPASS_URL = "https://overpass.test/api/interpreter";
process.env.NOMINATIM_URL = "https://nominatim.test/search";

// Fake the free map services: no real internet in tests.
let overpassCalls = 0, overpassDown = false, nominatimCalls = 0;
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  url = String(url);
  if (url.startsWith("https://overpass.test/")) {
    overpassCalls++;
    if (overpassDown) return new Response("busy", { status: 429 });
    const q = new URLSearchParams(opts.body).get("data");
    assert.match(q, /highway"="bus_stop"/);
    const [s, w] = /\((-?[\d.]+),(-?[\d.]+),/.exec(q).slice(1).map(Number);
    return Response.json({ elements: [
      { type: "node", id: 101, lat: s + 0.01, lon: w + 0.01, tags: { highway: "bus_stop", name: "Dadar TT" } },
      { type: "node", id: 102, lat: s + 0.011, lon: w + 0.012, tags: { railway: "station", name: "Dadar", "name:en": "Dadar Station", train: "yes" } },
      { type: "way", id: 103, center: { lat: s + 0.012, lon: w + 0.013 }, tags: { railway: "station", station: "subway", name: "Metro Stn" } },
      { type: "node", id: 104, lat: s + 0.013, lon: w + 0.014, tags: { amenity: "taxi", name: "Auto stand" } },
      { type: "node", id: 105, lat: s + 0.014, lon: w + 0.015, tags: { shop: "bakery", name: "Not a stop" } },
    ] });
  }
  if (url.startsWith("https://nominatim.test/")) {
    nominatimCalls++;
    return Response.json([{ display_name: "Dadar, Mumbai, India", lat: "19.018", lon: "72.843", boundingbox: ["19.00", "19.03", "72.83", "72.86"] }]);
  }
  return realFetch(url, opts);
};

const { solve } = require("../server/qindia-safety");
const { server } = require("../server/index.js");
const Q = require("../server/qindia-queue.js");
let port;
before(() => new Promise(r => server.listen(0, () => { port = server.address().port; r(); })));
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let ipN = 1;
function call(method, p, body, { token, ip, headers } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ port, path: p, method, headers: { host: "qindiaglobal.com", "content-type": "application/json", "x-forwarded-for": ip || "10.0.0.1", ...(token ? { authorization: "Bearer " + token } : {}), ...headers } }, res => {
      const chunks = []; res.on("data", c => chunks.push(c));
      res.on("end", () => { const s = Buffer.concat(chunks).toString("utf8"); let json = null; try { json = JSON.parse(s); } catch {} resolve({ status: res.statusCode, data: json, text: s, headers: res.headers }); });
    });
    req.on("error", reject); if (data) req.write(data); req.end();
  });
}
async function signup(username) {
  const { token } = (await call("GET", "/api/human")).data;
  return (await call("POST", "/api/s/signup", { username, name: username.toUpperCase(), password: "password1", agree: true, human: token, n: solve(token) }, { ip: "10.0.9." + ipN++ })).data.token;
}
const owner = async () => (await call("POST", "/api/admin/login", { password: "testpass123" })).data;
const BOX = "s=19.005&w=72.805&n=19.03&e=72.835"; // inside one 0.04° map area (19.00–19.04, 72.80–72.84)

test("kinds of stop from OpenStreetMap tags", () => {
  assert.equal(Q.kindOf({ highway: "bus_stop" }), "bus");
  assert.equal(Q.kindOf({ amenity: "bus_station" }), "bus");
  assert.equal(Q.kindOf({ railway: "station", station: "subway" }), "metro");
  assert.equal(Q.kindOf({ railway: "halt" }), "rail");
  assert.equal(Q.kindOf({ railway: "tram_stop" }), "tram");
  assert.equal(Q.kindOf({ amenity: "taxi" }), "taxi");
  assert.equal(Q.kindOf({ amenity: "ferry_terminal" }), "ferry");
  assert.equal(Q.kindOf({ shop: "bakery" }), null);
});

test("page, map library, short links and home link", async () => {
  const p = await call("GET", "/queue-spots");
  assert.equal(p.status, 200); assert.match(p.text, /Where to Queue/); assert.match(p.text, /not approved by or connected with any government body/);
  const lf = await call("GET", "/vendor/leaflet/leaflet.js");
  assert.equal(lf.status, 200); assert.match(lf.headers["content-type"], /javascript/);
  assert.equal((await call("GET", "/where-to-queue")).headers.location, "/queue-spots");
  assert.match((await call("GET", "/")).text, /href="\/queue-spots"/);
});

test("stops: fetched once per map area, cached, zoom limit", async () => {
  assert.equal((await call("GET", "/api/queue/stops?s=18&w=72&n=19.5&e=73.5")).status, 422, "too big an area");
  const a = (await call("GET", "/api/queue/stops?" + BOX)).data;
  assert.equal(overpassCalls, 1);
  assert.equal(a.partial, false);
  const kinds = Object.fromEntries(a.stops.map(s => [s.ref, s.kind]));
  assert.deepEqual(kinds, { n101: "bus", n102: "rail", w103: "metro", n104: "taxi" }, "the bakery is left out");
  assert.equal(a.stops.find(s => s.ref === "n102").en, "Dadar Station");
  await call("GET", "/api/queue/stops?" + BOX);
  assert.equal(overpassCalls, 1, "second time comes from the cache");
  overpassDown = true;
  const b = (await call("GET", "/api/queue/stops?s=19.05&w=72.85&n=19.07&e=72.87")).data;
  assert.equal(b.partial, true); assert.equal(b.stops.length, 0);
  overpassDown = false;
});

test("place search is cached", async () => {
  const p = (await call("GET", "/api/queue/place?q=Dadar")).data.places;
  assert.equal(p[0].name, "Dadar, Mumbai, India"); assert.equal(p[0].lat, 19.018);
  await call("GET", "/api/queue/place?q=dadar");
  assert.equal(nominatimCalls, 1);
});

test("tips: login, text only, helpful, reports, owner and block", async () => {
  const A = await signup("queuea"), B = await signup("queueb"), C = await signup("queuec"), D = await signup("queued");
  const tip = { ref: "n102", lat: 19.011, lng: 72.812, name: "fake name", kind: "bus", text: "Ladies' queue at the front coach mark, near pillar 4." };
  assert.equal((await call("POST", "/api/queue/tips", tip)).status, 401, "needs login");
  assert.equal((await call("POST", "/api/queue/tips", { ...tip, text: "see https://spam.example" }, { token: A })).status, 400, "no links");
  assert.equal((await call("POST", "/api/queue/tips", { ...tip, ref: "x1" }, { token: A })).status, 400);
  const t1 = (await call("POST", "/api/queue/tips", tip, { token: A })).data.tip;
  assert.equal(t1.status, "ok");
  const list = (await call("GET", "/api/queue/tips?ref=n102")).data.tips;
  assert.equal(list.length, 1); assert.equal(list[0].user.username, "queuea");
  const row = (await call("GET", "/api/queue/stops?" + BOX)).data.stops.find(s => s.ref === "n102");
  assert.equal(row.tips, 1, "tip count shows on the map");
  // The stop's true name and kind are taken from the map data, not from what the browser sent.
  const o = await owner(), auth = { headers: { authorization: "Bearer " + o.token } };
  // Helpful
  assert.equal((await call("POST", `/api/queue/tips/${t1.id}/helpful`, {}, { token: A })).status, 400, "not your own");
  assert.equal((await call("POST", `/api/queue/tips/${t1.id}/helpful`, {}, { token: B })).data.tip.helpful, 1);
  assert.equal((await call("POST", `/api/queue/tips/${t1.id}/helpful`, {}, { token: B })).data.tip.helpful, 0, "tap again takes it back");
  // Three reports hide it until the owner looks.
  for (const tk of [B, C, D]) assert.equal((await call("POST", "/api/s/report", { kind: "queuetip", id: t1.id, reason: "Wrong or spam" }, { token: tk })).status, 200);
  assert.equal((await call("GET", "/api/queue/tips?ref=n102")).data.tips.length, 0);
  const adm = (await call("GET", "/api/admin/community", null, auth)).data;
  const rep = adm.reports.find(r => r.kind === "queuetip" && r.id === t1.id);
  assert.ok(rep && /Queue tip at Dadar \(rail\)/.test(rep.item.text), "owner sees the true stop name");
  assert.ok(adm.pendingQueueTips.some(p => p.id === t1.id));
  await call("POST", "/api/admin/community", { action: "queuetip-ok", id: t1.id }, auth);
  assert.equal((await call("GET", "/api/queue/tips?ref=n102")).data.tips.length, 1, "owner approved");
  // Owner blocks the writer: everything they wrote disappears.
  assert.equal((await call("POST", "/api/admin/community", { action: "ban-author", kind: "queuetip", id: t1.id, reason: "test" }, auth)).status, 200);
  assert.equal((await call("GET", "/api/queue/tips?ref=n102")).data.tips.length, 0, "blocked person's tips are hidden");
  assert.ok([401, 403].includes((await call("POST", "/api/queue/tips", tip, { token: A })).status), "blocked person cannot write");
});

test("members add a missing stop (private bus pick-up) with a tip", async () => {
  const E = await signup("queuee"), F = await signup("queuef");
  const spot = { lat: 19.02, lng: 72.83, name: "Sai Travels pick-up, opposite City Mall", kind: "private", text: "Line up by booking number along the wall." };
  assert.equal((await call("POST", "/api/queue/spots", { ...spot, kind: "spaceship" }, { token: E })).status, 400);
  const s = (await call("POST", "/api/queue/spots", spot, { token: E })).data.spot;
  assert.equal(s.kind, "private"); assert.equal(s.member, true);
  assert.equal((await call("POST", "/api/queue/spots", spot, { token: F })).status, 400, "same stop twice");
  const got = (await call("GET", "/api/queue/stops?" + BOX)).data.stops.find(x => x.ref === s.ref);
  assert.ok(got && got.member && got.tips === 1);
  const tips = (await call("GET", "/api/queue/tips?ref=" + s.ref)).data;
  assert.equal(tips.spot.by.username, "queuee"); assert.equal(tips.tips.length, 1);
  assert.equal((await call("POST", `/api/queue/spots/${s.ref.slice(1)}/delete`, {}, { token: F })).status, 404, "only the person who added it");
  assert.equal((await call("POST", `/api/queue/spots/${s.ref.slice(1)}/delete`, {}, { token: E })).status, 200);
  assert.equal((await call("GET", "/api/queue/tips?ref=" + s.ref)).status, 404);
});
