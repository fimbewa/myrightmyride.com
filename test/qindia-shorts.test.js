// Q India Community: Shorts (a YouTube, Instagram or Facebook short video link, shown as a vertical swipe feed). Run with: npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const os = require("node:os"), path = require("node:path"), fs = require("node:fs");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qis-"));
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


test("shorts: post a link, feed, start, channel, react, comment, follow flag, edit, delete", async () => {
  const A = await signup("shortana"), B = await signup("shortbob");
  assert.equal((await call("POST", "/api/s/shorts", { link: "https://example.org/video.mp4" }, { token: A })).status, 400, "only YouTube, Instagram or Facebook");
  assert.equal((await call("POST", "/api/s/shorts", { link: "https://youtube.com/shorts/abcdefghijk" })).status, 401, "needs login");
  const y = (await call("POST", "/api/s/shorts", { link: "https://youtube.com/shorts/abcdefghijk?si=xyz", caption: "Queue at Thane" }, { token: A })).data.post;
  assert.equal(y.yt, "abcdefghijk"); assert.equal(y.short, true); assert.equal(y.caption, "Queue at Thane"); assert.equal(y.mine, true);
  assert.ok(!/si=xyz/.test(y.text), "link cleaned");
  const i = (await call("POST", "/api/s/shorts", { link: "https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=abc", caption: "Reel" }, { token: A })).data.post;
  assert.equal(i.ig, "C1a2B3c4D5e");
  const f = (await call("POST", "/api/s/shorts", { link: "https://www.facebook.com/reel/1234567890" }, { token: B })).data.post;
  assert.ok(f.fb);
  // a normal post is not a Short
  await call("POST", "/api/s/posts", { text: "Hello https://youtu.be/zzzzzzzzzzz" }, { token: B });
  const feed = (await call("GET", "/api/s/shorts")).data;
  assert.deepEqual(feed.posts.map(p => p.id), [f.id, i.id, y.id], "visitors see Shorts newest first");
  assert.deepEqual((await call("GET", "/api/s/shorts?start=" + y.id)).data.posts.map(p => p.id), [y.id, f.id, i.id], "shared Short first");
  assert.deepEqual((await call("GET", "/api/s/shorts?user=shortbob")).data.posts.map(p => p.id), [f.id], "one member's Shorts");
  assert.deepEqual((await call("GET", "/api/s/reels")).data.posts.map(p => p.id), [f.id, i.id, y.id], "old Reels address");
  // follow flag, reactions, comments, views
  assert.equal((await call("GET", "/api/s/shorts", null, { token: B })).data.posts.find(p => p.id === y.id).following, false);
  await call("POST", "/api/s/users/shortana/follow", {}, { token: B });
  assert.equal((await call("GET", "/api/s/shorts", null, { token: B })).data.posts.find(p => p.id === y.id).following, true);
  assert.equal((await call("POST", `/api/s/posts/${y.id}/like`, { like: true, reaction: "respect" }, { token: B })).data.likes, 1);
  assert.equal((await call("POST", `/api/s/posts/${y.id}/comments`, { text: "Well done" }, { token: B })).status, 200);
  await call("POST", `/api/s/shorts/${y.id}/view`, {}, { token: B }); await call("POST", `/api/s/shorts/${y.id}/view`, {}, { token: B });
  const y2 = (await call("GET", "/api/s/shorts?start=" + y.id, null, { token: B })).data.posts[0];
  assert.equal(y2.views, 1, "a view counts once"); assert.equal(y2.comments, 1); assert.equal(y2.reaction, "respect");
  // edit: only my own
  assert.equal((await call("POST", "/api/s/shorts/" + y.id, { link: "https://youtu.be/bbbbbbbbbbb", caption: "x" }, { token: B })).status, 404);
  assert.equal((await call("POST", "/api/s/shorts/" + y.id, { link: "nope", caption: "x" }, { token: A })).status, 400);
  const e = (await call("POST", "/api/s/shorts/" + y.id, { link: "https://youtu.be/bbbbbbbbbbb", caption: "Morning queue at Thane" }, { token: A })).data.post;
  assert.equal(e.yt, "bbbbbbbbbbb"); assert.equal(e.caption, "Morning queue at Thane"); assert.equal(e.likes, 1, "reactions kept");
  // a Short also opens as a post, shows in the feed, and the owner can delete it
  assert.equal((await call("GET", "/api/s/posts/" + i.id)).data.post.short, true);
  assert.ok((await call("GET", "/api/s/feed")).data.posts.some(p => p.id === y.id && p.short));
  assert.equal((await call("POST", `/api/s/posts/${i.id}/delete`, {}, { token: A })).status, 200);
  assert.deepEqual((await call("GET", "/api/s/shorts")).data.posts.map(p => p.id), [f.id, y.id]);
});

test("shorts: rude caption refused, paging", async () => {
  const C = await signup("shortcat");
  assert.equal((await call("POST", "/api/s/shorts", { link: "https://youtube.com/shorts/ccccccccccc", caption: "fuck" }, { token: C })).status, 400);
  for (let k = 0; k < 12; k++) assert.equal((await call("POST", "/api/s/shorts", { link: "https://youtube.com/shorts/ddddddddd" + String(k).padStart(2, "0") }, { token: C })).status, 200);
  const p1 = (await call("GET", "/api/s/shorts?user=shortcat")).data;
  assert.equal(p1.posts.length, 10); assert.equal(p1.more, true);
  const p2 = (await call("GET", "/api/s/shorts?user=shortcat&before=" + p1.next)).data;
  assert.equal(p2.posts.length, 2); assert.equal(p2.more, false);
});
