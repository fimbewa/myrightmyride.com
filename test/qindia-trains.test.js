// "Check Your Local Train Time" (/local-train): page, station data and commuter reports. Run with: npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const os = require("node:os"), path = require("node:path"), fs = require("node:fs");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qit-"));
process.env.DB_FILE = path.join(dir, "test.db");
process.env.ADMIN_PASSWORD = "testpass123";
const { server } = require("../server/index.js");
const D = require("../sites/qindiaglobal/local-train-data.js");
let port;
before(() => new Promise(r => server.listen(0, () => { port = server.address().port; r(); })));
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function call(method, p, body, ip = "10.0.0.1") {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ port, path: p, method, headers: { host: "qindiaglobal.com", "content-type": "application/json", "x-forwarded-for": ip } }, res => {
      const chunks = []; res.on("data", c => chunks.push(c));
      res.on("end", () => { const s = Buffer.concat(chunks).toString("utf8"); let json = null; try { json = JSON.parse(s); } catch {} resolve({ status: res.statusCode, data: json, text: s, headers: res.headers }); });
    });
    req.on("error", reject); if (data) req.write(data); req.end();
  });
}

test("station data: every line is in order and interchanges are shared", () => {
  const st = D.stations();
  for (const L of D.LINES) for (const seg of L.segs) for (let i = 1; i < seg.length; i++) assert.ok(seg[i][1] > seg[i - 1][1], `${L.id} ${seg[i][0]} after ${seg[i - 1][0]}`);
  for (const [n, lines] of [["Dadar", "CW"], ["Kurla", "CH"], ["Thane", "CT"], ["Vashi", "HT"], ["Andheri", "HW"], ["Panvel", "HT"], ["Nerul", "HTU"]])
    assert.deepEqual([...st.get(n)].sort().join(""), lines, n);
});

test("page and short links", async () => {
  const p = await call("GET", "/local-train");
  assert.equal(p.status, 200); assert.match(p.text, /Check Your Local Train Time/); assert.match(p.text, /not connected with Indian Railways/);
  assert.equal((await call("GET", "/trains")).headers.location, "/local-train");
  assert.equal((await call("GET", "/local-train-data.js")).status, 200);
  assert.match((await call("GET", "/")).text, /href="\/local-train"/);
});

test("commuter reports: fixed choices only, shown for the station, repeats count once, limited", async () => {
  assert.equal((await call("POST", "/api/trains/report", { station: "Nowhere", line: "W", dir: "up", status: "late" })).status, 400);
  assert.equal((await call("POST", "/api/trains/report", { station: "Dadar", line: "H", dir: "up", status: "late" })).status, 400, "Harbour does not stop at Dadar");
  assert.equal((await call("POST", "/api/trains/report", { station: "Dadar", line: "W", dir: "up", status: "<b>hi</b>" })).status, 400);
  assert.equal((await call("POST", "/api/trains/report", { station: "Dadar", line: "W", dir: "up", status: "late" })).status, 200);
  assert.equal((await call("POST", "/api/trains/report", { station: "Dadar", line: "W", dir: "up", status: "late" })).status, 200);
  assert.equal((await call("POST", "/api/trains/report", { station: "Dadar", line: "C", dir: "down", status: "queue" }, "10.0.0.2")).status, 200);
  const r = (await call("GET", "/api/trains/reports?station=Dadar")).data.reports;
  assert.equal(r.length, 2, "same report from the same person counts once");
  assert.deepEqual(r.map(x => x.status).sort(), ["late", "queue"]);
  assert.ok(!("ip_hash" in r[0]), "no internet address details are shown");
  assert.equal((await call("GET", "/api/trains/reports?station=Thane")).data.reports.length, 0);
  assert.equal((await call("GET", "/api/trains/reports")).data.reports.length, 2);
  let last;
  for (let i = 0; i < 14; i++) last = await call("POST", "/api/trains/report", { station: "Thane", line: "C", dir: "up", status: ["ontime", "late", "crowded"][i % 3] }, "10.0.0.9");
  assert.equal(last.status, 429);
});
