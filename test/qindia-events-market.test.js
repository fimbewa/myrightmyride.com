// Q India Community: emoji reactions, Events and Marketplace. Run with: npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const os = require("node:os"), path = require("node:path"), fs = require("node:fs");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qiem-"));
process.env.DB_FILE = path.join(dir, "test.db");
process.env.ADMIN_PASSWORD = "testpass123";
process.env.QI_MIN_FILL_MS = "0";
const { solve } = require("../server/qindia-safety");
const { server } = require("../server/index.js");
let port;
before(() => new Promise(r => server.listen(0, () => { port = server.address().port; r(); })));
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let ipN = 1;
function call(method, p, body, { token, raw, ip, headers } = {}) {
  return new Promise((resolve, reject) => {
    const data = raw || (body ? JSON.stringify(body) : null);
    const req = http.request({ port, path: p, method, headers: { host: "qindiaglobal.com", "content-type": raw ? "application/octet-stream" : "application/json", "x-forwarded-for": ip || "10.0.0.1", ...(token ? { authorization: "Bearer " + token } : {}), ...headers } }, res => {
      const chunks = []; res.on("data", c => chunks.push(c));
      res.on("end", () => { const buf = Buffer.concat(chunks), s = buf.toString("utf8"); let json = null; try { json = JSON.parse(s); } catch {} resolve({ status: res.statusCode, data: json, buf, headers: res.headers }); });
    });
    req.on("error", reject); if (data) req.write(data); req.end();
  });
}
async function signup(username) {
  const { token } = (await call("GET", "/api/human")).data;
  return (await call("POST", "/api/s/signup", { username, name: username.toUpperCase(), password: "password1", agree: true, human: token, n: solve(token) }, { ip: "10.0.7." + ipN++ })).data.token;
}

const owner = async () => (await call("POST", "/api/admin/login", { password: "testpass123" })).data;

test("reactions: pick an emoji, change it, remove it, see who reacted", async () => {
  const A = await signup("reacta"), B = await signup("reactb"), C = await signup("reactc");
  const p = (await call("POST", "/api/s/posts", { text: "Queue at the bus stop today" }, { token: A })).data.post;
  assert.equal(p.reaction, null); assert.deepEqual(p.reactions, []);
  let d = (await call("POST", `/api/s/posts/${p.id}/like`, { like: true, reaction: "love" }, { token: B })).data;
  assert.equal(d.likes, 1); assert.equal(d.reaction, "love"); assert.equal(d.liked, true);
  d = (await call("POST", `/api/s/posts/${p.id}/like`, { like: true, reaction: "haha" }, { token: B })).data;
  assert.equal(d.likes, 1, "changing the emoji keeps the count"); assert.equal(d.reaction, "haha");
  d = (await call("POST", `/api/s/posts/${p.id}/like`, { like: true }, { token: C })).data; // old app: plain like
  assert.equal(d.likes, 2); assert.equal(d.reaction, "like");
  d = (await call("POST", `/api/s/posts/${p.id}/like`, { like: true, reaction: "<script>" }, { token: A })).data;
  assert.equal(d.reaction, "like", "unknown emoji becomes like");
  const r = (await call("GET", `/api/s/posts/${p.id}/reactions`, null, { token: B })).data;
  assert.equal(r.people.length, 3); assert.equal(r.reaction, "haha");
  assert.deepEqual(r.reactions, [["like", 2], ["haha", 1]]);
  const feedPost = (await call("GET", "/api/s/feed?tab=all", null, { token: B })).data.posts.find(x => x.id === p.id);
  assert.equal(feedPost.reaction, "haha"); assert.equal(feedPost.reactions.length, 2);
  d = (await call("POST", `/api/s/posts/${p.id}/like`, { like: false }, { token: B })).data;
  assert.equal(d.likes, 2); assert.equal(d.reaction, null); assert.equal(d.liked, false);
  assert.equal((await call("GET", "/api/s/notifs", null, { token: A })).data.items.filter(n => n.kind === "like").length, 2, "one alert per person");
});

test("events: create, list, going/interested, change, cancel, report, owner", async () => {
  const A = await signup("eventa"), B = await signup("eventb"), C = await signup("eventc"), D = await signup("eventd");
  await call("POST", "/api/s/users/eventa/follow", {}, { token: B });
  const soon = Date.now() + 2 * 86400_000;
  assert.equal((await call("POST", "/api/s/events", { title: "Queue drive", starts_at: Date.now() - 5 * 3600_000, place: "Dadar station" }, { token: A })).status, 400, "past time");
  assert.equal((await call("POST", "/api/s/events", { title: "Queue drive", starts_at: soon }, { token: A })).status, 400, "needs a place or link");
  assert.equal((await call("POST", "/api/s/events", { title: "Queue drive", starts_at: soon, link: "javascript:alert(1)" }, { token: A })).status, 400, "bad link");
  assert.equal((await call("POST", "/api/s/events", { title: "Queue drive", starts_at: soon, ends_at: soon - 1, place: "Dadar" }, { token: A })).status, 400, "end before start");
  assert.equal((await call("POST", "/api/s/events", { title: "x", starts_at: soon, place: "y" })).status, 401, "login needed");
  const e = (await call("POST", "/api/s/events", { title: "Queue drive at Dadar", details: "Bring a friend", starts_at: soon, ends_at: soon + 7200_000, place: "Dadar station, platform 1", city: "Mumbai", category: "Queue drive" }, { token: A })).data.event;
  assert.equal(e.going, 1, "host is going"); assert.equal(e.my, "going"); assert.equal(e.mine, true); assert.equal(e.host.username, "eventa");
  assert.ok((await call("GET", "/api/s/notifs", null, { token: B })).data.items.some(n => n.kind === "event_new" && n.post_id === e.id), "follower alerted");
  assert.deepEqual((await call("GET", "/api/s/events")).data.events.map(x => x.id), [e.id], "visitors see upcoming events");
  assert.equal((await call("GET", "/api/s/events?q=dadar")).data.events.length, 1);
  assert.equal((await call("GET", "/api/s/events?q=pune")).data.events.length, 0);
  let x = (await call("POST", `/api/s/events/${e.id}/rsvp`, { kind: "going" }, { token: B })).data.event;
  assert.equal(x.going, 2); assert.equal(x.my, "going");
  x = (await call("POST", `/api/s/events/${e.id}/rsvp`, { kind: "interested" }, { token: C })).data.event;
  assert.equal(x.interested, 1);
  assert.ok((await call("GET", "/api/s/notifs", null, { token: A })).data.items.some(n => n.kind === "event_going"), "host told someone is going");
  assert.deepEqual((await call("GET", "/api/s/events?when=going", null, { token: C })).data.events.map(x => x.id), [e.id]);
  const one = (await call("GET", "/api/s/events/" + e.id)).data;
  assert.equal(one.people.length, 3); assert.equal(one.event.details, "Bring a friend");
  // only the host can change; a time change tells people
  assert.equal((await call("POST", "/api/s/events/" + e.id, { title: "Hijack", starts_at: soon, place: "x" }, { token: B })).status, 404);
  x = (await call("POST", "/api/s/events/" + e.id, { title: "Queue drive at Dadar", starts_at: soon + 3600_000, place: "Dadar station, platform 1", city: "Mumbai" }, { token: A })).data.event;
  assert.equal(x.starts_at, soon + 3600_000);
  assert.ok((await call("GET", "/api/s/notifs", null, { token: C })).data.items.some(n => n.kind === "event_changed"));
  // cancel
  assert.equal((await call("POST", `/api/s/events/${e.id}/cancel`, {}, { token: B })).status, 404);
  assert.equal((await call("POST", `/api/s/events/${e.id}/cancel`, {}, { token: A })).status, 200);
  assert.ok((await call("GET", "/api/s/notifs", null, { token: B })).data.items.some(n => n.kind === "event_cancel"));
  assert.equal((await call("GET", "/api/s/events")).data.events.length, 0, "cancelled events leave the upcoming list");
  assert.equal((await call("GET", "/api/s/events/" + e.id)).data.event.cancelled, true);
  assert.equal((await call("POST", `/api/s/events/${e.id}/rsvp`, { kind: "going" }, { token: D })).status, 400);
  // report: three people hide it; the owner sees it and can delete it
  const e2 = (await call("POST", "/api/s/events", { title: "Online meet", starts_at: soon, link: "https://meet.google.com/abc-defg-hij", category: "Online meet" }, { token: A })).data.event;
  assert.equal((await call("POST", "/api/s/report", { kind: "event", id: e2.id, reason: "spam" }, { token: A })).status, 404, "cannot report my own");
  for (const t of [B, C, D]) assert.equal((await call("POST", "/api/s/report", { kind: "event", id: e2.id, reason: "spam" }, { token: t })).status, 200);
  assert.equal((await call("GET", "/api/s/events/" + e2.id)).status, 404, "hidden after 3 reports");
  const o = await owner();
  const adm = (await call("GET", "/api/admin/community", null, { headers: { authorization: "Bearer " + o.token } })).data;
  assert.ok(adm.reports.some(r => r.kind === "event" && r.id === e2.id && r.item.text.includes("Online meet")));
  assert.ok(adm.pendingEvents.some(p => p.id === e2.id));
  assert.equal(typeof adm.eventsUpcoming, "number");
  assert.equal((await call("POST", "/api/admin/community", { action: "event-delete", id: e2.id }, { headers: { authorization: "Bearer " + o.token } })).status, 200);
  assert.equal((await call("GET", "/api/s/events/" + e2.id, null, { token: A })).status, 404);
});

test("marketplace: list, search, safety rules, sold, renew, report, owner", async () => {
  const A = await signup("marketa"), B = await signup("marketb"), C = await signup("marketc"), D = await signup("marketd");
  assert.equal((await call("POST", "/api/s/market", { title: "Old cycle", price: "1500", place: "" }, { token: A })).status, 400, "needs a place");
  assert.equal((await call("POST", "/api/s/market", { title: "Old cycle", price: "abc", place: "Thane" }, { token: A })).status, 400, "price must be a number");
  const no = await call("POST", "/api/s/market", { title: "Tatkal train tickets available", price: "500", place: "Thane" }, { token: A });
  assert.equal(no.status, 400); assert.match(no.data.error, /cannot be sold/);
  assert.equal((await call("POST", "/api/s/market", { title: "Air gun", place: "Thane" }, { token: A })).status, 400);
  assert.equal((await call("POST", "/api/s/market", { title: "Cycle", place: "Thane", link: "ftp://x" }, { token: A })).status, 400);
  const it = (await call("POST", "/api/s/market", { title: "Hero cycle, good condition", price: "₹1,500", category: "Bicycles", condition: "used", place: "Thane West", details: "Two years old.", link: "https://photos.app.goo.gl/abc" }, { token: A })).data.item;
  assert.equal(it.price, 1500); assert.equal(it.category, "Bicycles"); assert.equal(it.seller.username, "marketa"); assert.equal(it.mine, true);
  const free = (await call("POST", "/api/s/market", { title: "School books class 8", category: "Free giveaway", price: "200", place: "Pune" }, { token: B })).data.item;
  assert.equal(free.price, 0, "giveaway is free");
  assert.equal((await call("GET", "/api/s/market")).data.items.length, 2, "visitors can browse");
  assert.deepEqual((await call("GET", "/api/s/market?q=cycle")).data.items.map(x => x.id), [it.id]);
  assert.deepEqual((await call("GET", "/api/s/market?place=pune")).data.items.map(x => x.id), [free.id]);
  assert.deepEqual((await call("GET", "/api/s/market?cat=Bicycles")).data.items.map(x => x.id), [it.id]);
  // only the seller changes it; sold items leave the list but stay in "mine"
  assert.equal((await call("POST", "/api/s/market/" + it.id, { sold: true }, { token: B })).status, 404);
  assert.equal((await call("POST", "/api/s/market/" + it.id, { sold: true }, { token: A })).data.item.sold, true);
  assert.equal((await call("GET", "/api/s/market")).data.items.length, 1);
  assert.equal((await call("GET", "/api/s/market?mine=1", null, { token: A })).data.items[0].sold, true);
  assert.equal((await call("POST", "/api/s/market/" + it.id, { renew: true }, { token: A })).status, 400, "renew once a day");
  const ed = (await call("POST", "/api/s/market/" + it.id, { title: "Hero cycle", price: "1200", category: "Bicycles", place: "Thane West" }, { token: A })).data.item;
  assert.equal(ed.price, 1200);
  // report: three people hide it; the owner deletes it
  for (const t of [A, C, D]) await call("POST", "/api/s/report", { kind: "listing", id: free.id, reason: "fake" }, { token: t });
  assert.equal((await call("GET", "/api/s/market/" + free.id)).status, 404);
  assert.equal((await call("GET", "/api/s/market/" + free.id, null, { token: B })).data.item.status, "pending", "seller still sees it");
  const o = await owner(), auth = { headers: { authorization: "Bearer " + o.token } };
  const adm = (await call("GET", "/api/admin/community", null, auth)).data;
  assert.ok(adm.pendingListings.some(p => p.id === free.id));
  assert.ok(adm.reports.some(r => r.kind === "listing" && r.item.text.includes("School books")));
  await call("POST", "/api/admin/community", { action: "listing-ok", id: free.id }, auth);
  assert.equal((await call("GET", "/api/s/market/" + free.id)).status, 200, "owner approved");
  assert.equal((await call("POST", "/api/s/market/" + free.id + "/delete", {}, { token: A })).status, 404);
  assert.equal((await call("POST", "/api/s/market/" + free.id + "/delete", {}, { token: B })).status, 200);
});
