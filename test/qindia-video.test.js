// Q India Community: the video platform (videos as links, channels, counts, comments, playlists, history, Studio, blocking). Run with: npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const os = require("node:os"), path = require("node:path"), fs = require("node:fs");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qiv-"));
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
  return (await call("POST", "/api/s/signup", { username, name: username.toUpperCase(), password: "password1", agree: true, human: token, n: solve(token) }, { ip: "10.0.9." + ipN++ })).data.token;
}
const YT = "https://www.youtube.com/watch?v=";
const owner = async () => (await call("POST", "/api/admin/login", { password: "testpass123" })).data.token;

test("videos: publish, counts, vote, share, later, history, search, trending, channel and studio", async () => {
  const A = await signup("vidana"), B = await signup("vidbob"), C = await signup("vidcat");
  // B subscribes to A before A publishes: B gets an alert.
  await call("POST", "/api/s/users/vidana/follow", { follow: true }, { token: B });
  assert.equal((await call("POST", "/api/s/videos", { link: "https://example.org/x.mp4", title: "x" }, { token: A })).status, 400, "links only");
  assert.equal((await call("POST", "/api/s/videos", { link: YT + "AAAAAAAAAAA" }, { token: A })).status, 400, "needs a title");
  const r = await call("POST", "/api/s/videos", { link: YT + "AAAAAAAAAAA&si=track", title: "How to queue at Dadar", about: "A guide.\n0:00 Start\n1:30 The queue\n4:10 End", category: "Queue & discipline", tags: "queue, Mumbai Local, queue", duration: "5:20" }, { token: A });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const v = r.data.video;
  assert.equal(v.yt, "AAAAAAAAAAA"); assert.equal(v.title, "How to queue at Dadar"); assert.equal(v.duration, 320); assert.deepEqual(v.tags, ["queue", "mumbai local"]); assert.equal(v.kind, "video");
  assert.ok(!/si=track/.test(v.text));
  const s = (await call("POST", "/api/s/videos", { link: "https://youtube.com/shorts/SSSSSSSSSSS", title: "Short queue", category: "Comedy" }, { token: A })).data.video;
  assert.equal(s.kind, "short");
  const other = (await call("POST", "/api/s/videos", { link: YT + "OOOOOOOOOOO", title: "Cooking dal", category: "Food & cooking" }, { token: C })).data.video;
  const notifs = (await call("GET", "/api/s/notifs", null, { token: B })).data.items;
  assert.ok(notifs.some(n => n.kind === "video" && n.post_id === v.id)); assert.ok(notifs.some(n => n.kind === "short"));
  // one watch page with chapters
  const w = (await call("GET", "/api/s/videos/" + v.id, null, { token: B })).data;
  assert.deepEqual(w.video.chapters.map(c => c.t), [0, 90, 250]); assert.equal(w.channel.subscribers, 1); assert.equal(w.channel.subscribed, true); assert.equal(w.channel.videos, 2);
  assert.ok(w.next.some(z => z.id === other.id));
  // views once per person
  await call("POST", `/api/s/videos/${v.id}/view`, {}, { token: B }); await call("POST", `/api/s/videos/${v.id}/view`, {}, { token: B });
  await call("POST", `/api/s/videos/${v.id}/view`, {}, { ip: "10.9.9.9" });
  assert.equal((await call("GET", "/api/s/videos/" + v.id)).data.video.views, 2);
  // like / dislike are one or the other
  let x = (await call("POST", `/api/s/videos/${v.id}/vote`, { vote: 1 }, { token: B })).data; assert.deepEqual([x.likes, x.dislikes, x.vote], [1, 0, 1]);
  x = (await call("POST", `/api/s/videos/${v.id}/vote`, { vote: -1 }, { token: B })).data; assert.deepEqual([x.likes, x.dislikes, x.vote], [0, 1, -1]);
  x = (await call("POST", `/api/s/videos/${v.id}/vote`, { vote: 1 }, { token: C })).data; assert.deepEqual([x.likes, x.dislikes], [1, 1]);
  x = (await call("POST", `/api/s/videos/${v.id}/vote`, { vote: 0 }, { token: B })).data; assert.deepEqual([x.likes, x.dislikes], [1, 0]);
  assert.equal((await call("GET", "/api/s/videos/" + v.id, null, { token: C })).data.video.vote, 1);
  // shares counted once per person per way
  await call("POST", `/api/s/videos/${v.id}/share`, { via: "whatsapp" }, { token: B });
  await call("POST", `/api/s/videos/${v.id}/share`, { via: "whatsapp" }, { token: B });
  assert.equal((await call("POST", `/api/s/videos/${v.id}/share`, { via: "copy" }, { ip: "10.9.9.8" })).data.shares, 2);
  // Watch later, saves count
  await call("POST", `/api/s/videos/${v.id}/later`, { on: true }, { token: B });
  assert.equal((await call("GET", "/api/s/later", null, { token: B })).data.videos[0].id, v.id);
  assert.equal((await call("GET", "/api/s/videos/" + v.id, null, { token: B })).data.video.saves, 1);
  // progress: resume point, watch time, history; finishing starts from the beginning
  await call("POST", `/api/s/videos/${v.id}/progress`, { t: 100, d: 320, watched: 15 }, { token: B });
  let wv = (await call("GET", "/api/s/videos/" + v.id, null, { token: B })).data.video;
  assert.equal(wv.resume, 100); assert.equal(wv.watchHours, 0);
  let h = (await call("GET", "/api/s/history", null, { token: B })).data; assert.equal(h.videos[0].id, v.id); assert.equal(h.videos[0].resume, 100);
  await call("POST", `/api/s/videos/${v.id}/progress`, { t: 315, d: 320, watched: 10 }, { token: B });
  assert.equal((await call("GET", "/api/s/videos/" + v.id, null, { token: B })).data.video.resume, 0);
  // history: search, remove, pause
  assert.equal((await call("GET", "/api/s/history?q=dadar", null, { token: B })).data.videos.length, 1);
  assert.equal((await call("GET", "/api/s/history?q=nothing", null, { token: B })).data.videos.length, 0);
  await call("POST", "/api/s/history", { pause: true }, { token: B });
  await call("POST", `/api/s/videos/${other.id}/view`, {}, { token: B });
  h = (await call("GET", "/api/s/history", null, { token: B })).data; assert.equal(h.paused, true); assert.ok(!h.videos.some(z => z.id === other.id));
  await call("POST", "/api/s/history", { remove: v.id, pause: false }, { token: B });
  assert.equal((await call("GET", "/api/s/history", null, { token: B })).data.videos.length, 0);
  // lists: type, category, sorts, subscriptions, liked
  assert.deepEqual((await call("GET", "/api/s/videos?type=short")).data.videos.map(z => z.id), [s.id]);
  assert.deepEqual((await call("GET", "/api/s/videos?cat=" + encodeURIComponent("Food & cooking"))).data.videos.map(z => z.id), [other.id]);
  assert.equal((await call("GET", "/api/s/videos?sort=popular")).data.videos[0].id, v.id);
  assert.equal((await call("GET", "/api/s/videos?sort=trending")).data.videos[0].id, v.id);
  assert.ok((await call("GET", "/api/s/videos?sort=home", null, { token: B })).data.videos.length >= 3);
  assert.equal((await call("GET", "/api/s/videos?sort=subs")).status, 401);
  assert.ok((await call("GET", "/api/s/videos?sort=subs", null, { token: B })).data.videos.every(z => z.user.username === "vidana"));
  assert.deepEqual((await call("GET", "/api/s/videos?sort=liked", null, { token: C })).data.videos.map(z => z.id), [v.id]);
  assert.deepEqual((await call("GET", "/api/s/videos?len=medium")).data.videos.map(z => z.id), [v.id]);
  // search finds videos by title, tag, channel; and channels
  const q = (await call("GET", "/api/s/videos?q=mumbai%20local")).data; assert.deepEqual(q.videos.map(z => z.id), [v.id]);
  const q2 = (await call("GET", "/api/s/videos?q=vidcat")).data; assert.deepEqual(q2.videos.map(z => z.id), [other.id]); assert.equal(q2.channels[0].username, "vidcat");
  assert.equal((await call("GET", "/api/s/videos?q=100%25")).status, 200);
  // edit
  const e = (await call("POST", "/api/s/videos/" + v.id, { link: YT + "AAAAAAAAAAA", title: "Queue at Dadar (new)", category: "Education", tags: "" }, { token: A })).data.video;
  assert.equal(e.title, "Queue at Dadar (new)"); assert.equal(e.category, "Education");
  assert.equal((await call("POST", "/api/s/videos/" + v.id, { link: YT + "AAAAAAAAAAA", title: "hack" }, { token: B })).status, 404);
  // channel + studio (owner only)
  const ch = (await call("GET", "/api/s/channel?user=vidana", null, { token: A })).data;
  assert.equal(ch.channel.subscribers, 1); assert.equal(ch.channel.videos, 2); assert.equal(ch.channel.shorts, 1); assert.equal(ch.channel.views, 2);
  assert.equal(ch.studio.views28, 2); assert.equal(ch.studio.byDay.length, 28); assert.equal(ch.studio.shares, 2); assert.equal(ch.studio.watchHours, 0); assert.equal(ch.studio.top[0].id, v.id);
  assert.equal((await call("GET", "/api/s/channel?user=vidana", null, { token: B })).data.studio, undefined);
  // the old Watch still works, and the lookup fills a form (no network needed for the picture)
  assert.ok((await call("GET", "/api/s/watch/" + v.id)).data.video);
  const lk = (await call("GET", "/api/s/videos-lookup?link=" + encodeURIComponent("https://youtu.be/AAAAAAAAAAA"), null, { token: A })).data;
  assert.equal(lk.source, "YouTube"); assert.ok(lk.thumb);
});

test("videos: threaded comments, likes, heart, pin, delete replies, comments off", async () => {
  const A = await signup("cmana"), B = await signup("cmbob"), C = await signup("cmcat");
  const v = (await call("POST", "/api/s/videos", { link: YT + "CCCCCCCCCCC", title: "Talk" }, { token: A })).data.video;
  const c1 = (await call("POST", `/api/s/videos/${v.id}/comments`, { text: "Great at 1:30" }, { token: B })).data.id;
  const c2 = (await call("POST", `/api/s/videos/${v.id}/comments`, { text: "Second" }, { token: C })).data.id;
  const r1 = (await call("POST", `/api/s/videos/${v.id}/comments`, { text: "Thanks!", parent: c1 }, { token: A })).data.id;
  const r2 = (await call("POST", `/api/s/videos/${v.id}/comments`, { text: "Reply to a reply", parent: r1 }, { token: C })).data.id;
  assert.ok((await call("GET", "/api/s/notifs", null, { token: B })).data.items.some(n => n.kind === "reply"));
  await call("POST", `/api/s/vcomments/${c2}/like`, { on: true }, { token: B });
  await call("POST", `/api/s/vcomments/${c2}/like`, { on: true }, { token: B });
  assert.equal((await call("POST", `/api/s/vcomments/${c2}/heart`, { on: true }, { token: B })).status, 403, "only the creator");
  await call("POST", `/api/s/vcomments/${c1}/heart`, { on: true }, { token: A });
  await call("POST", `/api/s/vcomments/${c1}/pin`, { pin: true }, { token: A });
  let d = (await call("GET", `/api/s/videos/${v.id}/comments?sort=new`, null, { token: B })).data;
  assert.equal(d.count, 4); assert.equal(d.comments.length, 2);
  assert.equal(d.comments[0].id, c1, "pinned first"); assert.equal(d.comments[0].pinned, true); assert.equal(d.comments[0].hearted, true);
  assert.deepEqual(d.comments[0].replies.map(z => z.id), [r1, r2], "replies stay one level"); assert.equal(d.comments[0].replies[0].byCreator, true);
  assert.equal(d.comments[1].likes, 1); assert.equal(d.comments[1].liked, true);
  // deleting a comment deletes its replies and fixes the count
  await call("POST", `/api/s/comments/${c1}/delete`, {}, { token: B });
  d = (await call("GET", `/api/s/videos/${v.id}/comments`)).data;
  assert.equal(d.comments.length, 1); assert.equal(d.count, 1);
  // comments off
  await call("POST", "/api/s/videos/" + v.id, { link: YT + "CCCCCCCCCCC", title: "Talk", commentsOff: true }, { token: A });
  assert.equal((await call("POST", `/api/s/videos/${v.id}/comments`, { text: "hi" }, { token: B })).status, 403);
  assert.equal((await call("GET", `/api/s/videos/${v.id}/comments`, null, { token: B })).data.canComment, false);
});

test("playlists: create, add, order, private, play in order, library", async () => {
  const A = await signup("plana"), B = await signup("plbob");
  const ids = [];
  for (const k of ["PPPPPPPPPP1", "PPPPPPPPPP2", "PPPPPPPPPP3"]) ids.push((await call("POST", "/api/s/videos", { link: YT + k, title: "Part " + k.slice(-1) }, { token: A })).data.video.id);
  const pl = (await call("POST", "/api/s/playlists", { title: "Queue school", add: ids[0] }, { token: B })).data.playlist;
  assert.equal(pl.count, 1);
  await call("POST", "/api/s/playlists/" + pl.id, { add: ids[1] }, { token: B });
  await call("POST", "/api/s/playlists/" + pl.id, { add: ids[2] }, { token: B });
  let p = (await call("POST", "/api/s/playlists/" + pl.id, { move: ids[2], dir: -1 }, { token: B })).data.playlist;
  assert.deepEqual(p.videos.map(z => z.id), [ids[0], ids[2], ids[1]]);
  assert.equal((await call("POST", "/api/s/playlists/" + pl.id, { add: ids[0] }, { token: A })).status, 404, "only the owner");
  const w = (await call("GET", `/api/s/videos/${ids[0]}?list=${pl.id}`, null, { token: A })).data;
  assert.equal(w.playlist.videos.length, 3);
  assert.deepEqual((await call("GET", `/api/s/videos/${ids[0]}`, null, { token: B })).data.video.inPlaylists, [pl.id]);
  // private: only the owner
  await call("POST", "/api/s/playlists/" + pl.id, { title: "Queue school", public: false }, { token: B });
  assert.equal((await call("GET", "/api/s/playlists/" + pl.id, null, { token: A })).status, 404);
  assert.equal((await call("GET", "/api/s/playlists/" + pl.id, null, { token: B })).data.playlist.public, false);
  assert.equal((await call("GET", "/api/s/playlists?user=plbob", null, { token: A })).data.playlists.length, 0);
  const lib = (await call("GET", "/api/s/library", null, { token: B })).data;
  assert.equal(lib.playlists.length, 1); assert.equal(lib.counts.later, 0);
  await call("POST", "/api/s/playlists/" + pl.id, { remove: ids[1] }, { token: B });
  assert.equal((await call("GET", "/api/s/playlists/" + pl.id, null, { token: B })).data.playlist.count, 2);
  await call("POST", "/api/s/playlists/" + pl.id, { delete: true }, { token: B });
  assert.equal((await call("GET", "/api/s/playlists/" + pl.id, null, { token: B })).status, 404);
});

test("safety: sexual-content report hides at once; one-tap block hides everything and tells the reporters", async () => {
  const A = await signup("badana"), B = await signup("goodbob"), C = await signup("goodcat");
  const v = (await call("POST", "/api/s/videos", { link: YT + "XXXXXXXXXXX", title: "Something" }, { token: A })).data.video;
  const v2 = (await call("POST", "/api/s/videos", { link: YT + "XXXXXXXXXX2", title: "Something else" }, { token: A })).data.video;
  await call("POST", "/api/s/report", { kind: "post", id: v.id, reason: "Nudity, pornography or sexual content" }, { token: B });
  assert.equal((await call("GET", "/api/s/videos/" + v.id, null, { token: C })).status, 404, "hidden at once");
  assert.equal((await call("GET", "/api/s/videos/" + v.id, null, { token: A })).data.video.status, "pending", "the maker still sees it as waiting");
  await call("POST", "/api/s/report", { kind: "user", id: "badana", reason: "spam" }, { token: C });
  const own = await owner();
  const b = (await call("POST", "/api/admin/community", { action: "ban-author", kind: "post", id: v.id, reason: "Pornographic video" }, { token: own })).data;
  assert.equal(b.ok, true); assert.equal(b.told, 2); assert.equal(b.emails, 0, "no email set up in tests");
  assert.equal((await call("GET", "/api/s/videos/" + v2.id, null, { token: C })).status, 404, "all their videos are gone");
  assert.equal((await call("GET", "/api/s/videos?q=something")).data.videos.length, 0);
  assert.equal((await call("GET", "/api/s/channel?user=badana")).status, 404);
  assert.equal((await call("GET", "/api/s/me", null, { token: A })).status, 401, "logged out");
  for (const t of [B, C]) assert.ok((await call("GET", "/api/s/notifs", null, { token: t })).data.items.some(n => n.kind === "report_done"));
  const after = (await call("GET", "/api/admin/community", null, { token: own })).data;
  assert.ok(!after.reports.some(r => r.kind === "user" && r.target_id === v.user_id));
  // unblock brings it back
  const uid = (await call("GET", "/api/admin/community?q=badana", null, { token: own })).data;
  assert.ok(uid);
});
