// "Check Your Local Train Time" (/local-train): Mumbai local journey planner. Everything is worked out in the
// browser from local-train-data.js; only commuter reports use the server (/api/trains/...).
(function () {
  const D = window.QI_LOCAL, $ = id => document.getElementById(id);
  const LINE = Object.fromEntries(D.LINES.map(L => [L.id, L]));
  const ST = D.stations(); // name -> Set(line ids)
  const NAMES = [...ST.keys()];
  // Which end of each line is "up" (towards the city) and "down".
  const ENDS = {
    W: ["Churchgate", "Virar / Dahanu Road"], C: ["CSMT", "Kalyan / Kasara / Khopoli"], H: ["CSMT", "Panvel / Goregaon"],
    T: ["Thane", "Vashi / Panvel"], U: ["Nerul", "Uran"]
  };

  // ---------- words (English, Hindi, Marathi; other languages show English) ----------
  const W = {
    en: {
      navTrain: "Local Train Time", h1: "Check Your Local Train Time", lead: "Mumbai local trains: choose where you start and where you are going.",
      noteH: "Please note:", note: "Times here are estimates from the usual service pattern, not live railway data. For live running status and tickets, use the official Indian Railways links below. Qindiaglobal is a citizens' initiative and is not connected with Indian Railways or any government body.",
      from: "From", to: "To", ph: "Type a station, e.g. Dadar", swap: "Swap", go: "Check trains",
      linesH: "Lines and stations", linesLead: "Tap a station to choose it. FAST = most fast trains stop here.",
      liveH: "Live status and tickets (official)", ntes: "Live running status of trains, by Indian Railways", uts: "Local train tickets and season passes on your phone",
      railone: "Indian Railways' official all-in-one app", wr: "Official notices, blocks and timetable", cr: "Official notices, blocks and timetable (Central, Harbour, Trans-Harbour)",
      madad: "Complaints and help during your journey", help: "In an emergency: Railway helpline 139 · RPF security 182 · Mumbai Railway Police (GRP) 1512 · Police 112.",
      qH: "Board like a Qindian 🙂", q1: "Stand in a line at the door mark. Let people get off first.", q2: "Never board or get off a moving train. Never sit on the footboard or roof.",
      q3: "Keep seats for women, senior citizens and people with disabilities in their coaches.", q4: "Cross tracks only by the bridge or subway.",
      pickBoth: "Please choose both stations from the list.", same: "From and To are the same station.", noRoute: "Sorry, we could not find a route.",
      journey: "Your journey", time: "Travel time (about)", dist: "Distance (about)", changes: "Changes", stopsN: "Stations",
      none: "None", min: "min", km: "km", board: "Board at", towards: "towards", getOff: "Get off at", stops: "stops",
      showStops: "Show all stations on the way", change: "Change trains at", walk: "Walk to the other platform (allow 5–10 min).",
      dadarWalk: "At Dadar, Western and Central platforms are side by side; use the foot bridge (allow 5–10 min).",
      slow: "slow train", fastT: "fast train", fastOk: "Fast trains also run between these two stations (fewer stops).",
      faresH: "Fare (about, one way)", second: "Second class", first: "First class", ac: "AC local", check: "check in app",
      fareNote: "Approximate. The UTS / RailOne app shows the exact fare, and season passes cost much less per trip.",
      nextH: "How often do trains run now?", every: "A train usually comes every", nextNote: "This is the usual pattern, not a live timetable. Trains can be late, cancelled or changed on Sundays, holidays and block days. Check NTES for live status.",
      night: "Very few or no trains run now (about 1:30 AM to 4 AM). The first trains of the day start around 4 AM.",
      lineLabel: "line", repH: "Live from fellow travellers at", repLead: "What people at this station reported in the last 90 minutes. Not official.",
      noRep: "No reports yet. Are you at the station? Tell others what you see.", tellH: "You are at the station? Tell others:",
      dirTo: "Trains towards", lineSel: "Line", dirSel: "Direction",
      s_ontime: "✅ Running on time", s_late: "⏱️ Running late", s_verylate: "⛔ Very late / stopped", s_crowded: "👥 Very crowded", s_queue: "🙂 People queuing nicely",
      thanks: "Thank you! Your report helps everyone.", ago: "min ago", now: "just now", share: "Share this route", copied: "Link copied",
      fastTag: "FAST", recentL: "Recent:"
    },
    hi: {
      navTrain: "लोकल ट्रेन समय", h1: "अपनी लोकल ट्रेन का समय देखें", lead: "मुंबई लोकल ट्रेन: चुनें कि आप कहाँ से चल रहे हैं और कहाँ जा रहे हैं।",
      noteH: "कृपया ध्यान दें:", note: "यहाँ समय सामान्य सेवा के आधार पर अनुमान है, लाइव रेलवे डेटा नहीं। लाइव स्थिति और टिकट के लिए नीचे दिए भारतीय रेल के आधिकारिक लिंक देखें। Qindiaglobal नागरिकों की पहल है, भारतीय रेल या किसी सरकारी संस्था से जुड़ी नहीं है।",
      from: "कहाँ से", to: "कहाँ तक", ph: "स्टेशन लिखें, जैसे Dadar", swap: "बदलें", go: "ट्रेन देखें",
      linesH: "लाइनें और स्टेशन", linesLead: "स्टेशन चुनने के लिए उस पर टैप करें। FAST = अधिकतर फास्ट ट्रेनें यहाँ रुकती हैं।",
      liveH: "लाइव स्थिति और टिकट (आधिकारिक)", ntes: "ट्रेनों की लाइव स्थिति, भारतीय रेल", uts: "फ़ोन पर लोकल टिकट और पास",
      railone: "भारतीय रेल का आधिकारिक ऐप", wr: "आधिकारिक सूचनाएँ, ब्लॉक और समय-सारणी", cr: "आधिकारिक सूचनाएँ, ब्लॉक और समय-सारणी (सेंट्रल, हार्बर, ट्रांस-हार्बर)",
      madad: "यात्रा में शिकायत और मदद", help: "आपात स्थिति में: रेल हेल्पलाइन 139 · RPF 182 · मुंबई रेलवे पुलिस (GRP) 1512 · पुलिस 112.",
      qH: "Qindian की तरह चढ़ें 🙂", q1: "दरवाज़े के निशान पर कतार में खड़े हों। पहले लोगों को उतरने दें।", q2: "चलती ट्रेन में कभी न चढ़ें या उतरें। फ़ुटबोर्ड या छत पर कभी न बैठें।",
      q3: "महिलाओं, वरिष्ठ नागरिकों और दिव्यांगों की सीटें उन्हीं के लिए छोड़ें।", q4: "पटरी केवल पुल या सबवे से पार करें।",
      pickBoth: "कृपया सूची से दोनों स्टेशन चुनें।", same: "दोनों स्टेशन एक ही हैं।", noRoute: "माफ़ कीजिए, रास्ता नहीं मिला।",
      journey: "आपकी यात्रा", time: "यात्रा समय (लगभग)", dist: "दूरी (लगभग)", changes: "ट्रेन बदलना", stopsN: "स्टेशन",
      none: "नहीं", min: "मिनट", km: "किमी", board: "यहाँ चढ़ें", towards: "की ओर", getOff: "यहाँ उतरें", stops: "स्टॉप",
      showStops: "रास्ते के सभी स्टेशन दिखाएँ", change: "यहाँ ट्रेन बदलें", walk: "दूसरे प्लेटफ़ॉर्म पर जाएँ (5–10 मिनट रखें)।",
      dadarWalk: "दादर में वेस्टर्न और सेंट्रल प्लेटफ़ॉर्म पास-पास हैं; फ़ुट ब्रिज से जाएँ (5–10 मिनट रखें)।",
      slow: "धीमी ट्रेन", fastT: "फास्ट ट्रेन", fastOk: "इन दोनों स्टेशनों के बीच फास्ट ट्रेनें भी चलती हैं (कम स्टॉप)।",
      faresH: "किराया (लगभग, एक तरफ़)", second: "सेकंड क्लास", first: "फ़र्स्ट क्लास", ac: "AC लोकल", check: "ऐप में देखें",
      fareNote: "अनुमान। सही किराया UTS / RailOne ऐप में दिखता है; सीज़न पास प्रति यात्रा बहुत सस्ता पड़ता है।",
      nextH: "अभी ट्रेनें कितनी बार चलती हैं?", every: "आम तौर पर हर इतने मिनट में ट्रेन आती है:", nextNote: "यह सामान्य पैटर्न है, लाइव समय-सारणी नहीं। ट्रेनें देर से, रद्द या रविवार, छुट्टी और ब्लॉक के दिन बदली हो सकती हैं। लाइव स्थिति के लिए NTES देखें।",
      night: "अभी बहुत कम या कोई ट्रेन नहीं (लगभग रात 1:30 से सुबह 4 बजे)। पहली ट्रेनें लगभग सुबह 4 बजे शुरू होती हैं।",
      lineLabel: "लाइन", repH: "साथी यात्रियों से लाइव:", repLead: "पिछले 90 मिनट में इस स्टेशन पर लोगों ने क्या बताया। आधिकारिक नहीं।",
      noRep: "अभी कोई रिपोर्ट नहीं। आप स्टेशन पर हैं? दूसरों को बताएँ।", tellH: "आप स्टेशन पर हैं? दूसरों को बताएँ:",
      dirTo: "इस ओर जाने वाली ट्रेनें", lineSel: "लाइन", dirSel: "दिशा",
      s_ontime: "✅ समय पर चल रही", s_late: "⏱️ देर से चल रही", s_verylate: "⛔ बहुत देर / रुकी हुई", s_crowded: "👥 बहुत भीड़", s_queue: "🙂 लोग अच्छी कतार में",
      thanks: "धन्यवाद! आपकी रिपोर्ट सबकी मदद करती है।", ago: "मिनट पहले", now: "अभी", share: "यह रास्ता शेयर करें", copied: "लिंक कॉपी हुआ",
      fastTag: "FAST", recentL: "हाल में:"
    },
    mr: {
      navTrain: "लोकल ट्रेन वेळ", h1: "तुमच्या लोकल ट्रेनची वेळ पाहा", lead: "मुंबई लोकल: तुम्ही कुठून निघता आणि कुठे जाता ते निवडा.",
      noteH: "कृपया लक्षात घ्या:", note: "येथील वेळा नेहमीच्या सेवेवरून अंदाज आहेत, थेट रेल्वे माहिती नाही. थेट स्थिती आणि तिकिटासाठी खालील भारतीय रेल्वेच्या अधिकृत लिंक वापरा. Qindiaglobal हा नागरिकांचा उपक्रम आहे, भारतीय रेल्वे किंवा कोणत्याही सरकारी संस्थेशी संबंधित नाही.",
      from: "कुठून", to: "कुठे", ph: "स्टेशन लिहा, उदा. Dadar", swap: "अदलाबदल", go: "ट्रेन पाहा",
      linesH: "लाईन आणि स्टेशन", linesLead: "स्टेशन निवडण्यासाठी त्यावर टॅप करा. FAST = बहुतेक जलद गाड्या येथे थांबतात.",
      liveH: "थेट स्थिती आणि तिकीट (अधिकृत)", ntes: "गाड्यांची थेट स्थिती, भारतीय रेल्वे", uts: "फोनवर लोकल तिकीट आणि पास",
      railone: "भारतीय रेल्वेचे अधिकृत ॲप", wr: "अधिकृत सूचना, ब्लॉक आणि वेळापत्रक", cr: "अधिकृत सूचना, ब्लॉक आणि वेळापत्रक (मध्य, हार्बर, ट्रान्स-हार्बर)",
      madad: "प्रवासात तक्रार आणि मदत", help: "आणीबाणीत: रेल्वे हेल्पलाइन 139 · RPF 182 · मुंबई रेल्वे पोलीस (GRP) 1512 · पोलीस 112.",
      qH: "Qindian सारखे चढा 🙂", q1: "दरवाज्याच्या खुणेजवळ रांगेत उभे राहा. आधी लोकांना उतरू द्या.", q2: "चालत्या गाडीत कधीही चढू किंवा उतरू नका. फूटबोर्ड किंवा छतावर कधीही बसू नका.",
      q3: "महिला, ज्येष्ठ नागरिक आणि दिव्यांगांच्या जागा त्यांच्यासाठीच ठेवा.", q4: "रूळ फक्त पूल किंवा भुयारी मार्गानेच ओलांडा.",
      pickBoth: "कृपया यादीतून दोन्ही स्टेशन निवडा.", same: "दोन्ही स्टेशन एकच आहेत.", noRoute: "माफ करा, मार्ग सापडला नाही.",
      journey: "तुमचा प्रवास", time: "प्रवास वेळ (अंदाजे)", dist: "अंतर (अंदाजे)", changes: "गाडी बदलणे", stopsN: "स्टेशन",
      none: "नाही", min: "मिनिटे", km: "किमी", board: "येथे चढा", towards: "च्या दिशेने", getOff: "येथे उतरा", stops: "थांबे",
      showStops: "वाटेतील सर्व स्टेशन दाखवा", change: "येथे गाडी बदला", walk: "दुसऱ्या प्लॅटफॉर्मवर जा (5–10 मिनिटे ठेवा).",
      dadarWalk: "दादरला पश्चिम आणि मध्य रेल्वेचे प्लॅटफॉर्म शेजारी आहेत; पादचारी पुलाने जा (5–10 मिनिटे ठेवा).",
      slow: "धीमी गाडी", fastT: "जलद गाडी", fastOk: "या दोन स्टेशनदरम्यान जलद गाड्याही धावतात (कमी थांबे).",
      faresH: "भाडे (अंदाजे, एकेरी)", second: "द्वितीय श्रेणी", first: "प्रथम श्रेणी", ac: "AC लोकल", check: "ॲपमध्ये पाहा",
      fareNote: "अंदाजे. नेमके भाडे UTS / RailOne ॲपमध्ये दिसते; पास घेतल्यास प्रत्येक प्रवास खूप स्वस्त पडतो.",
      nextH: "आता गाड्या किती वेळाने येतात?", every: "साधारणपणे दर इतक्या मिनिटांनी गाडी येते:", nextNote: "हा नेहमीचा क्रम आहे, थेट वेळापत्रक नाही. गाड्या उशिरा, रद्द किंवा रविवार, सुट्टी आणि ब्लॉकच्या दिवशी बदललेल्या असू शकतात. थेट स्थितीसाठी NTES पाहा.",
      night: "आता फार कमी किंवा एकही गाडी नाही (साधारण रात्री 1:30 ते पहाटे 4). पहिल्या गाड्या साधारण पहाटे 4 वाजता सुरू होतात.",
      lineLabel: "लाईन", repH: "सहप्रवाशांकडून थेट:", repLead: "गेल्या 90 मिनिटांत या स्टेशनवर लोकांनी काय सांगितले. अधिकृत नाही.",
      noRep: "अजून कोणतीही माहिती नाही. तुम्ही स्टेशनवर आहात? इतरांना सांगा.", tellH: "तुम्ही स्टेशनवर आहात? इतरांना सांगा:",
      dirTo: "या दिशेच्या गाड्या", lineSel: "लाईन", dirSel: "दिशा",
      s_ontime: "✅ वेळेवर धावत आहेत", s_late: "⏱️ उशिरा धावत आहेत", s_verylate: "⛔ खूप उशीर / थांबलेल्या", s_crowded: "👥 खूप गर्दी", s_queue: "🙂 लोक छान रांगेत",
      thanks: "धन्यवाद! तुमची माहिती सर्वांना मदत करते.", ago: "मिनिटांपूर्वी", now: "आत्ताच", share: "हा मार्ग शेअर करा", copied: "लिंक कॉपी झाली",
      fastTag: "FAST", recentL: "अलीकडील:"
    }
  };
  let L = "en";
  const t = k => (W[L] && W[L][k]) || W.en[k] || k;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function words() {
    document.querySelectorAll("[data-x]").forEach(e => { e.textContent = t(e.dataset.x); });
    document.querySelectorAll("[data-xph]").forEach(e => { e.placeholder = t(e.dataset.xph); });
  }

  // ---------- graph and route search ----------
  const adj = new Map(); // station -> [{to, line, km, seg, dirEnd}]
  const fastAt = new Map(); // "line|station" -> true
  D.LINES.forEach(Ln => Ln.segs.forEach((seg, si) => {
    seg.forEach(([n, , f]) => { if (f) fastAt.set(Ln.id + "|" + n, true); });
    for (let i = 0; i < seg.length - 1; i++) {
      const [a, ka] = seg[i], [b, kb] = seg[i + 1], km = Math.abs(kb - ka);
      (adj.get(a) || adj.set(a, []).get(a)).push({ to: b, line: Ln.id, km, dir: "down", end: seg[seg.length - 1][0] });
      (adj.get(b) || adj.set(b, []).get(b)).push({ to: a, line: Ln.id, km, dir: "up" });
    }
  }));
  const CHANGE = 6; // a change of train "costs" like 6 extra km, so routes with fewer changes win
  function route(from, to) {
    const dist = new Map(), prev = new Map(), done = new Set(), q = [];
    for (const ln of ST.get(from)) { const k = from + "|" + ln; dist.set(k, 0); q.push(k); }
    while (q.length) {
      q.sort((a, b) => dist.get(a) - dist.get(b));
      const k = q.shift(); if (done.has(k)) continue; done.add(k);
      const [s, ln] = k.split("|");
      if (s === to) {
        const path = []; let c = k;
        while (prev.has(c)) { const p = prev.get(c); path.unshift(p.edge ? { from: p.k.split("|")[0], ...p.edge } : null); c = p.k; }
        return path.filter(Boolean);
      }
      const go = (nk, cost, edge) => { if (!done.has(nk) && (!dist.has(nk) || cost < dist.get(nk))) { dist.set(nk, cost); prev.set(nk, { k, edge }); q.push(nk); } };
      for (const e of adj.get(s) || []) if (e.line === ln) go(e.to + "|" + ln, dist.get(k) + e.km, e);
      for (const other of ST.get(s)) if (other !== ln) go(s + "|" + other, dist.get(k) + CHANGE, null);
    }
    return null;
  }
  function legsOf(path) {
    const legs = [];
    for (const e of path) {
      const last = legs[legs.length - 1];
      if (last && last.line === e.line) { last.stops.push(e.to); last.km += e.km; last.dir = e.dir; last.end = e.end; }
      else legs.push({ line: e.line, stops: [e.from, e.to], km: e.km, dir: e.dir, end: e.end });
    }
    // Harbour / Trans-Harbour: name the branch end (Panvel or Goregaon); Western / Central: the usual end names.
    for (const l of legs) l.towards = l.dir === "up" ? ENDS[l.line][0] : (["H", "T"].includes(l.line) ? l.end : ENDS[l.line][1]);
    return legs;
  }
  const isFast = leg => LINE[leg.line].fast && fastAt.get(leg.line + "|" + leg.stops[0]) && fastAt.get(leg.line + "|" + leg.stops[leg.stops.length - 1]);
  const slowMin = leg => Math.round(Math.max((leg.stops.length - 1) * 3, leg.km * 1.5));
  const fastMin = leg => Math.round(leg.km * 1.1 + 3);
  function fare(kind, km) {
    const k = Math.max(1, Math.round(km));
    for (const [upto, rs] of D.FARES[kind]) if (k <= upto) return "₹" + rs;
    return null;
  }
  // Is this station in the "outer" (less frequent) part of a line?
  function outer(lineId, station) {
    const Ln = LINE[lineId]; if (!Ln.outerFrom) return false;
    const marks = Ln.outerFrom.split("|");
    return Ln.segs.some(seg => { const i = seg.findIndex(s => s[0] === station), m = seg.findIndex(s => marks.includes(s[0])); return i >= 0 && m >= 0 && i > m; });
  }
  function gapNow(leg) {
    const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
    if (h >= 1.5 && h < 4) return null;
    const G = D.GAPS[leg.line];
    if (G.outer && (outer(leg.line, leg.stops[0]) || outer(leg.line, leg.stops[leg.stops.length - 1]))) return G.outer;
    if ((h >= 7 && h < 11) || (h >= 17 && h < 21)) return G.peak;
    if (h >= 23 || h < 1.5 || h < 5) return G.late;
    return G.day;
  }

  // ---------- station inputs with suggestions ----------
  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, "");
  const find = s => NAMES.find(n => norm(n) === norm(s)) || NAMES.find(n => (D.ALIASES[n] || "").split(" ").some(a => norm(a) && norm(a) === norm(s)));
  const dots = n => '<span class="dots">' + [...ST.get(n)].map(l => `<i class="dot" style="background:${LINE[l].color}" title="${esc(LINE[l].name)}"></i>`).join("") + "</span>";
  function suggest(inp, ul) {
    let sel = -1;
    const draw = () => {
      const q = norm(inp.value);
      const hits = !q ? [] : NAMES.filter(n => norm(n).includes(q) || norm(D.ALIASES[n] || "").includes(q))
        .sort((a, b) => (norm(b).startsWith(q) - norm(a).startsWith(q)) || a.localeCompare(b)).slice(0, 8);
      if (!hits.length || (hits.length === 1 && hits[0] === inp.value)) { ul.hidden = true; return; }
      ul.innerHTML = hits.map((n, i) => `<li role="option" data-n="${esc(n)}" aria-selected="${i === sel}"><span>${esc(n)}</span>${dots(n)}</li>`).join("");
      ul.hidden = false;
    };
    inp.addEventListener("input", () => { sel = -1; draw(); });
    inp.addEventListener("focus", draw);
    inp.addEventListener("keydown", e => {
      const items = [...ul.querySelectorAll("li")]; if (ul.hidden || !items.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items.forEach((li, i) => li.setAttribute("aria-selected", i === sel)); }
      else if (e.key === "Enter" && sel >= 0) { e.preventDefault(); inp.value = items[sel].dataset.n; ul.hidden = true; }
      else if (e.key === "Escape") ul.hidden = true;
    });
    ul.addEventListener("mousedown", e => { const li = e.target.closest("li"); if (li) { e.preventDefault(); inp.value = li.dataset.n; ul.hidden = true; inp.dispatchEvent(new Event("change")); } });
    inp.addEventListener("blur", () => setTimeout(() => { ul.hidden = true; const f = find(inp.value); if (f) inp.value = f; }, 120));
  }
  const fromI = $("from"), toI = $("to");
  suggest(fromI, $("sug-from")); suggest(toI, $("sug-to"));
  $("swap").onclick = () => { [fromI.value, toI.value] = [toI.value, fromI.value]; };

  // ---------- recent searches (this phone only) ----------
  const store = { get() { try { return JSON.parse(localStorage.getItem("qi_lt_recent") || "[]"); } catch { return []; } },
    set(v) { try { localStorage.setItem("qi_lt_recent", JSON.stringify(v)); } catch {} } };
  function drawRecent() {
    const r = store.get().filter(p => ST.has(p[0]) && ST.has(p[1]));
    $("recent").innerHTML = r.length ? `<span class="small" style="color:var(--muted)">${esc(t("recentL"))}</span>` + r.map(p => `<button type="button" data-a="${esc(p[0])}" data-b="${esc(p[1])}">${esc(p[0])} → ${esc(p[1])}</button>`).join("") : "";
  }
  $("recent").onclick = e => { const b = e.target.closest("button"); if (b) { fromI.value = b.dataset.a; toI.value = b.dataset.b; show(); } };

  // ---------- result ----------
  const res = $("res");
  let shown = null;
  function show(push = true) {
    const a = find(fromI.value), b = find(toI.value), msg = $("planMsg");
    msg.textContent = "";
    if (!a || !b) { msg.textContent = t("pickBoth"); return; }
    if (a === b) { msg.textContent = t("same"); return; }
    fromI.value = a; toI.value = b;
    const path = route(a, b); if (!path) { msg.textContent = t("noRoute"); return; }
    const legs = legsOf(path), changes = legs.length - 1;
    const km = legs.reduce((s, l) => s + l.km, 0), nStations = legs.reduce((s, l) => s + l.stops.length - 1, 0);
    const slow = legs.reduce((s, l) => s + slowMin(l), 0) + changes * 7;
    const fast = legs.reduce((s, l) => s + (isFast(l) ? fastMin(l) : slowMin(l)), 0) + changes * 7;
    const time = fast < slow - 3 ? `${fast}–${slow}` : `${slow}`;
    shown = { a, b, legs };
    const r = store.get().filter(p => !(p[0] === a && p[1] === b)); r.unshift([a, b]); store.set(r.slice(0, 5)); drawRecent();
    if (push) history.replaceState(null, "", "/local-train?from=" + encodeURIComponent(a) + "&to=" + encodeURIComponent(b));

    let html = `<section class="box"><h2>${esc(t("journey"))}: ${esc(a)} → ${esc(b)}</h2>
      <div class="sum"><div><b>${time} ${esc(t("min"))}</b><span>${esc(t("time"))}</span></div><div><b>${km.toFixed(0)} ${esc(t("km"))}</b><span>${esc(t("dist"))}</span></div>
      <div><b>${changes || esc(t("none"))}</b><span>${esc(t("changes"))}</span></div><div><b>${nStations}</b><span>${esc(t("stopsN"))}</span></div></div>`;
    legs.forEach((leg, i) => {
      const Ln = LINE[leg.line], f = isFast(leg);
      if (i > 0) html += `<div class="chg">🔁 ${esc(t("change"))} <b>${esc(leg.stops[0])}</b>. ${esc(leg.stops[0] === "Dadar" && legs[i - 1].line !== leg.line && [leg.line, legs[i - 1].line].includes("W") ? t("dadarWalk") : t("walk"))}</div>`;
      html += `<div class="leg" style="border-color:${Ln.color}"><h3 style="color:${Ln.color}">${esc(Ln.name)}</h3>
        <p>🚉 ${esc(t("board"))} <b>${esc(leg.stops[0])}</b>, ${L === "en" ? esc(t("towards")) + " <b>" + esc(leg.towards) + "</b>" : "<b>" + esc(leg.towards) + "</b> " + esc(t("towards"))}</p>
        <p>🏁 ${esc(t("getOff"))} <b>${esc(leg.stops[leg.stops.length - 1])}</b> · ${leg.stops.length - 1} ${esc(t("stops"))} · ~${slowMin(leg)} ${esc(t("min"))} (${esc(t("slow"))})${f ? ` · ~${fastMin(leg)} ${esc(t("min"))} (${esc(t("fastT"))})` : ""}</p>
        ${f ? `<p class="small" style="color:var(--muted)">⚡ ${esc(t("fastOk"))}</p>` : ""}
        <details class="stops"><summary>${esc(t("showStops"))}</summary><ol>${leg.stops.map(s => `<li>${esc(s)}${fastAt.get(leg.line + "|" + s) && Ln.fast ? ` <span class="fast">${esc(t("fastTag"))}</span>` : ""}</li>`).join("")}</ol></details></div>`;
    });
    html += `<p><button type="button" class="btn ghost" id="shareRoute">↗ ${esc(t("share"))}</button></p></section>`;

    // how often
    html += `<section class="box"><h2>${esc(t("nextH"))}</h2>`;
    const g0 = gapNow(legs[0]);
    html += g0 ? `<p class="next">${esc(t("every"))} <b>${g0[0]}–${g0[1]} ${esc(t("min"))}</b> · ${esc(LINE[legs[0].line].name)}, ${esc(legs[0].stops[0])}</p>` : `<p class="next">🌙 ${esc(t("night"))}</p>`;
    html += `<p class="small" style="color:var(--muted);margin:0">${esc(t("nextNote"))} <a href="https://enquiry.indianrail.gov.in/mntes/" target="_blank" rel="noopener">NTES ↗</a></p></section>`;

    // fares
    const fr = k => fare(k, km) || `<span style="font-weight:400;color:var(--muted)">${esc(t("check"))}</span>`;
    html += `<section class="box"><h2>${esc(t("faresH"))}</h2><table class="fares"><tr><td>${esc(t("second"))}</td><td>${fr("second")}</td></tr>
      <tr><td>${esc(t("first"))}</td><td>${fr("first")}</td></tr><tr><td>${esc(t("ac"))}</td><td>${fr("ac")}</td></tr></table>
      <p class="small" style="color:var(--muted);margin:8px 0 0">${esc(t("fareNote"))} <a href="https://www.utsonmobile.indianrail.gov.in/" target="_blank" rel="noopener">UTS ↗</a></p></section>`;

    // commuter reports at the starting station
    html += `<section class="box" id="rep"><h2>📢 ${esc(t("repH"))} ${esc(a)}</h2><p class="small" style="color:var(--muted);margin:0">${esc(t("repLead"))}</p><div id="repBody"><p>…</p></div>
      <h3 style="font-size:16px;margin:14px 0 6px">${esc(t("tellH"))}</h3>
      <div class="rep-sel"><label>${esc(t("lineSel"))}<select id="repLine">${[...ST.get(a)].map(l => `<option value="${l}"${l === legs[0].line ? " selected" : ""}>${esc(LINE[l].name)}</option>`).join("")}</select></label>
      <label>${esc(t("dirSel"))}<select id="repDir"></select></label></div>
      <input class="hp" id="repHp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="rep-btns">${["ontime", "late", "verylate", "crowded", "queue"].map(s => `<button type="button" data-s="${s}">${esc(t("s_" + s))}</button>`).join("")}</div>
      <p class="msg" id="repMsg" role="status"></p></section>`;
    res.innerHTML = html; res.hidden = false;
    const dirSel = $("repDir"), lineSel = $("repLine");
    const fillDir = () => { const e = ENDS[lineSel.value]; dirSel.innerHTML = `<option value="up">${esc(t("dirTo"))}: ${esc(e[0])}</option><option value="down">${esc(t("dirTo"))}: ${esc(e[1])}</option>`; };
    lineSel.onchange = fillDir; fillDir();
    // Preselect the direction of the first leg.
    if (lineSel.value === legs[0].line) dirSel.value = legs[0].dir;
    res.querySelectorAll(".rep-btns button").forEach(btn => btn.onclick = () => report(a, btn.dataset.s));
    $("shareRoute").onclick = shareRoute;
    loadReports(a);
    if (push) res.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("plan").onsubmit = e => { e.preventDefault(); show(); };

  async function shareRoute() {
    const url = location.href, title = t("h1") + ": " + shown.a + " → " + shown.b;
    try { if (navigator.share) return await navigator.share({ title, url }); } catch { return; }
    try { await navigator.clipboard.writeText(url); $("shareRoute").textContent = "✓ " + t("copied"); } catch { prompt("", url); }
  }

  async function loadReports(st) {
    const box = $("repBody"); if (!box) return;
    try {
      const d = await (await fetch("/api/trains/reports?station=" + encodeURIComponent(st))).json();
      const list = d.reports || [];
      if (!list.length) { box.innerHTML = `<p>${esc(t("noRep"))}</p>`; return; }
      const count = {}; list.forEach(x => { count[x.status] = (count[x.status] || 0) + 1; });
      const ago = at => { const m = Math.round((Date.now() - at) / 60000); return m < 1 ? t("now") : m + " " + t("ago"); };
      box.innerHTML = `<div class="rep-sum">${Object.entries(count).sort((x, y) => y[1] - x[1]).map(([s, n]) => `<span>${esc(t("s_" + s))} × ${n}</span>`).join("")}</div>
        <ul class="rep-list">${list.slice(0, 8).map(x => `<li><i class="dot" style="background:${LINE[x.line] ? LINE[x.line].color : "#999"}"></i> ${esc(t("s_" + x.status))} · ${esc(LINE[x.line] ? LINE[x.line].short : x.line)}, ${esc(t("dirTo"))} ${esc((ENDS[x.line] || [])[x.dir === "up" ? 0 : 1] || "")} · <span style="color:var(--muted)">${esc(ago(x.at))}</span></li>`).join("")}</ul>`;
    } catch { box.innerHTML = `<p>${esc(t("noRep"))}</p>`; }
  }
  async function report(st, status) {
    const m = $("repMsg"); m.className = "msg"; m.textContent = "…";
    try {
      const r = await fetch("/api/trains/report", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ station: st, line: $("repLine").value, dir: $("repDir").value, status, website: $("repHp").value }) });
      const d = await r.json();
      if (!r.ok) { m.className = "msg bad"; m.textContent = d.error || "Error"; return; }
      m.className = "msg ok"; m.textContent = t("thanks"); loadReports(st);
    } catch { m.className = "msg bad"; m.textContent = "Network error. Please try again."; }
  }

  // ---------- lines and stations list ----------
  let curLine = "W";
  function drawLines() {
    $("ltabs").innerHTML = D.LINES.map(Ln => `<button type="button" style="--c:${Ln.color}" data-l="${Ln.id}" aria-pressed="${Ln.id === curLine}">${esc(Ln.short)}</button>`).join("");
    const Ln = LINE[curLine], ul = $("slist"); ul.style.setProperty("--c", Ln.color);
    let html = `<li class="seg">${esc(Ln.ends)}</li>`;
    Ln.segs.forEach((seg, i) => {
      if (i > 0) html += `<li class="seg">↳ ${esc(seg[0][0])} → ${esc(seg[seg.length - 1][0])}</li>`;
      (i > 0 ? seg.slice(1) : seg).forEach(([n, , f]) => {
        const others = [...ST.get(n)].filter(l => l !== Ln.id);
        html += `<li><span class="st"></span><button type="button" data-n="${esc(n)}">${esc(n)} ${f && Ln.fast ? `<span class="fast">${esc(t("fastTag"))}</span>` : ""}</button>${others.length ? `<small>${others.map(l => `<i class="dot" style="background:${LINE[l].color}"></i> ${esc(LINE[l].short)}`).join(" ")}</small>` : ""}</li>`;
      });
    });
    ul.innerHTML = html;
  }
  $("ltabs").onclick = e => { const b = e.target.closest("button"); if (b) { curLine = b.dataset.l; drawLines(); } };
  $("slist").onclick = e => {
    const b = e.target.closest("button[data-n]"); if (!b) return;
    const n = b.dataset.n;
    if (!find(fromI.value) || (find(fromI.value) && find(toI.value))) { fromI.value = n; toI.value = ""; toI.focus(); }
    else { toI.value = n; show(); return; }
    $("plan").scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // ---------- language ----------
  const sel = $("lang"); QI_fillSelect(sel);
  const go = l => {
    sel.value = l; QI_apply(l); L = W[l] ? l : "en";
    document.documentElement.lang = L; document.documentElement.dir = "ltr";
    words(); drawRecent(); drawLines(); if (shown) show(false);
  };
  sel.onchange = () => go(sel.value);
  go(QI_pick());

  // Open a shared link (?from=…&to=…).
  const qs = new URLSearchParams(location.search);
  if (qs.get("from")) fromI.value = find(qs.get("from")) || "";
  if (qs.get("to")) toI.value = find(qs.get("to")) || "";
  if (find(fromI.value) && find(toI.value)) show(false);
})();
