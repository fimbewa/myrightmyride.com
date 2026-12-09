// "Where to Queue" (/queue-spots): world map of public and private transport stops with members' queue tips.
// Map: Leaflet + OpenStreetMap pictures through our own cache (/tiles). Stops: /api/queue/stops (OpenStreetMap data,
// cached on our server, plus stops added by members). Tips are text only. Writing needs a free Q India Community login.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let tok = ""; try { tok = localStorage.getItem("qi_s_token") || ""; } catch {}
  const COLORS = { bus: "#e63946", rail: "#1d3557", metro: "#7b2cbf", tram: "#2a9d8f", taxi: "#e9a100", ferry: "#0077b6", cable: "#6c757d",
    private: "#d63384", shuttle: "#198754", share: "#fd7e14", other: "#495057" };
  const ICON = { bus: "🚌", rail: "🚆", metro: "🚇", tram: "🚋", taxi: "🚕", ferry: "⛴️", cable: "🚡", private: "🚐", shuttle: "🚌", share: "🛺", other: "📍" };
  const FILTERS = ["bus", "rail", "metro", "tram", "taxi", "ferry", "private"]; // "private" chip also shows shuttle, share and other member stops
  const group = k => (["shuttle", "share", "other", "cable"].includes(k) ? (k === "cable" ? "tram" : "private") : k);
  const MEMBER_KINDS = ["bus", "rail", "metro", "tram", "taxi", "ferry", "private", "shuttle", "share", "other"];
  const MIN_ZOOM = 15;

  // ---------- words (English, Hindi, Marathi, Spanish, French, Arabic; other languages show English) ----------
  const W = {
    en: {
      navHome: "Home", navQueue: "Where to Queue", navTrain: "Local Train Time", navCommunity: "Community",
      h1: "Where to Queue", lead: "Find any bus stop, railway or metro station, taxi or auto stand, ferry jetty or private bus pick-up point, anywhere in the world, and see where to stand in line.",
      noteH: "Please note:", note: "Stops come from OpenStreetMap (a free map made by volunteers) and from Qindia members. Queue tips are written by fellow travellers, not by any transport company. Qindiaglobal is a citizens' initiative and is not approved by or connected with any government body or transport operator.",
      ph: "Search a city, area or station", search: "Search", nearMe: "Near me", all: "All",
      k_bus: "Bus stops", k_rail: "Railway stations", k_metro: "Metro", k_tram: "Tram", k_taxi: "Taxi / auto stands", k_ferry: "Ferry", k_private: "Private & shared",
      s_bus: "Bus stop", s_rail: "Railway station", s_metro: "Metro station", s_tram: "Tram stop", s_taxi: "Taxi / auto-rickshaw stand", s_ferry: "Ferry jetty", s_cable: "Cable car / ropeway",
      s_private: "Private bus pick-up point", s_shuttle: "Company / school shuttle stop", s_share: "Share auto / jeep / van stand", s_other: "Other stop",
      zoomIn: "Zoom in to see the stops (or tap Near me)", loading: "Loading stops…", partial: "Loading more stops…", none: "No stops found here. Add one if it is missing.",
      busy: "The free map service is busy. Please try again in a minute.", addBtn: "Add a missing stop (e.g. private bus pick-up point)",
      addH: "Add a missing stop", addLead: "Tap the map exactly where people wait.", addLeadZoom: "First zoom in close, then tap the map exactly where people wait.",
      addPicked: "Place chosen. Tap the map again to move it.", kindL: "What kind of stop?", nameL: "Name", namePh: "e.g. Sai Travels pick-up, opposite City Mall",
      tipL: "Where should people stand in line? (optional)", tipPh: "e.g. Queue starts at the blue pole, along the wall. Board by booking number.",
      save: "Save", cancel: "Cancel", saved: "Saved. Thank you!", waits: "Saved. It will show to everyone after a quick check.",
      noName: "(no name on the map)", memberStop: "Added by a Qindia member", tipsH: "Where to queue here: tips from fellow travellers",
      noTips: "No tips yet for this stop. Are you a regular here? Tell others where the line starts.", addTipH: "Add your tip", addTipPh: "e.g. Line up along the railing behind the shelter. Ladies' line on the left. Front door to board, back door to get off.",
      addTip: "Add tip", login: "Log in to Q India Community (free) to add a tip or a stop", helpful: "Helpful", report: "Report", del: "Delete", sure: "Tap again to delete",
      repWhy: "Why report?", repRude: "Rude / sexual", repWrong: "Wrong / spam", reported: "Thank you. The site owner will check it.", pending: "Waiting for a check",
      share: "Share", copied: "Link copied", directions: "Directions", osm: "Open in OpenStreetMap", ago: "ago", away: "away", m: "m", km: "km",
      nearH: "Stops near the centre of the map", nearLead: "Zoom in on the map, search a place or tap Near me.", nearSome: "Tap a stop to see where to queue.",
      gpsNo: "Could not get your location. Please allow location, or search a place.", noPlace: "Place not found. Try another spelling, or move the map by hand.",
      how: "How to queue here", g_bus: "Line up behind the bus stop sign or shelter, one behind the other, leaving the footpath clear. Let people get off first; board by the entry door; have your ticket, pass or exact change ready.",
      g_rail: "Wait behind the yellow line. Queue at the coach position or door marks on the platform; women, senior citizens and people with disabilities have their own coaches. Let people get off first; never board a moving train.",
      g_metro: "Follow the floor markings: stand in line on both sides of the door, keep the centre free for people getting off. Board only after the doors are clear. Keep to the right/left on escalators as signs say.",
      g_tram: "Wait on the platform or footpath, not on the tracks. Line up near the door, let people get off first.",
      g_taxi: "First come, first served: join the line at the stand and take the first car or auto in the line. Do not wave down vehicles ahead of the line. Drivers: wait your turn in the stand.",
      g_ferry: "Queue at the gate or ticket line; wait for staff to signal boarding. Let people get off first; follow the life-jacket and capacity rules.",
      g_cable: "Queue at the gate and wait for staff to signal boarding.",
      g_private: "Wait at the exact pick-up point given by the operator. Line up by booking or seat number, keep luggage in a line beside you, and do not block the road.",
      g_shuttle: "Line up at the shuttle stop in order of arrival; let people get off first. Keep the road and gate clear.",
      g_share: "Line up at the stand in order of arrival; the vehicle at the front of the line leaves first. Do not run to vehicles out of turn.",
      g_other: "Line up in order of arrival, leave space for people getting off, and keep the road and footpath clear.",
      rulesH: "Queue like a Qindian 🙂 (everywhere)", r1: "Join the line at the back. Never push in or keep a place for friends who are not there.", r2: "Let people get off first, then board one by one.",
      r3: "Give your place or seat to elderly people, pregnant women, people with disabilities and parents with small children.", r4: "Keep your bag in front, keep a little space, and do not block doors, steps or footpaths.",
      r5: "Where there is no line, start one. Others will follow.", credit: "Map data © OpenStreetMap contributors (ODbL). Missing or wrong stop on the map? Anyone can fix it for free at openstreetmap.org, or add it here.",
      net: "Network error. Please try again."
    },
    hi: {
      navHome: "होम", navQueue: "कहाँ कतार लगाएँ", navTrain: "लोकल ट्रेन समय", navCommunity: "समुदाय",
      h1: "कहाँ कतार लगाएँ", lead: "दुनिया में कहीं भी बस स्टॉप, रेलवे या मेट्रो स्टेशन, टैक्सी या ऑटो स्टैंड, फ़ेरी घाट या प्राइवेट बस पिक-अप पॉइंट खोजें और देखें कि कतार कहाँ लगानी है।",
      noteH: "कृपया ध्यान दें:", note: "स्टॉप OpenStreetMap (स्वयंसेवकों का मुफ़्त नक्शा) और Qindia सदस्यों से आते हैं। कतार के सुझाव साथी यात्रियों के लिखे हैं, किसी परिवहन कंपनी के नहीं। Qindiaglobal नागरिकों की पहल है, किसी सरकारी संस्था या परिवहन संचालक से स्वीकृत या जुड़ी नहीं है।",
      ph: "शहर, इलाका या स्टेशन खोजें", search: "खोजें", nearMe: "मेरे पास", all: "सभी",
      k_bus: "बस स्टॉप", k_rail: "रेलवे स्टेशन", k_metro: "मेट्रो", k_tram: "ट्राम", k_taxi: "टैक्सी / ऑटो स्टैंड", k_ferry: "फ़ेरी", k_private: "प्राइवेट और शेयर",
      s_bus: "बस स्टॉप", s_rail: "रेलवे स्टेशन", s_metro: "मेट्रो स्टेशन", s_tram: "ट्राम स्टॉप", s_taxi: "टैक्सी / ऑटो-रिक्शा स्टैंड", s_ferry: "फ़ेरी घाट", s_cable: "रोपवे",
      s_private: "प्राइवेट बस पिक-अप पॉइंट", s_shuttle: "कंपनी / स्कूल बस स्टॉप", s_share: "शेयर ऑटो / जीप / वैन स्टैंड", s_other: "अन्य स्टॉप",
      zoomIn: "स्टॉप देखने के लिए ज़ूम करें (या 'मेरे पास' दबाएँ)", loading: "स्टॉप लोड हो रहे हैं…", partial: "और स्टॉप लोड हो रहे हैं…", none: "यहाँ कोई स्टॉप नहीं मिला। हो तो जोड़ें।",
      busy: "मुफ़्त नक्शा सेवा व्यस्त है। एक मिनट बाद फिर कोशिश करें।", addBtn: "छूटा हुआ स्टॉप जोड़ें (जैसे प्राइवेट बस पिक-अप पॉइंट)",
      addH: "छूटा हुआ स्टॉप जोड़ें", addLead: "नक्शे पर ठीक वहाँ टैप करें जहाँ लोग इंतज़ार करते हैं।", addLeadZoom: "पहले पास तक ज़ूम करें, फिर ठीक वहाँ टैप करें जहाँ लोग इंतज़ार करते हैं।",
      addPicked: "जगह चुनी गई। बदलने के लिए फिर टैप करें।", kindL: "कैसा स्टॉप?", nameL: "नाम", namePh: "जैसे साई ट्रैवल्स पिक-अप, सिटी मॉल के सामने",
      tipL: "लोग कतार कहाँ लगाएँ? (वैकल्पिक)", tipPh: "जैसे नीले खंभे से दीवार के साथ कतार। बुकिंग नंबर से चढ़ें।",
      save: "सहेजें", cancel: "रद्द करें", saved: "सहेजा गया। धन्यवाद!", waits: "सहेजा गया। जाँच के बाद सबको दिखेगा।",
      noName: "(नक्शे पर नाम नहीं)", memberStop: "Qindia सदस्य ने जोड़ा", tipsH: "यहाँ कतार कहाँ लगाएँ: साथी यात्रियों के सुझाव",
      noTips: "इस स्टॉप के लिए अभी कोई सुझाव नहीं। आप रोज़ आते हैं? दूसरों को बताएँ कि कतार कहाँ से शुरू होती है।", addTipH: "अपना सुझाव लिखें", addTipPh: "जैसे शेल्टर के पीछे रेलिंग के साथ कतार। महिलाओं की कतार बाईं ओर। आगे के दरवाज़े से चढ़ें, पीछे से उतरें।",
      addTip: "सुझाव जोड़ें", login: "सुझाव या स्टॉप जोड़ने के लिए Q India Community में लॉग इन करें (मुफ़्त)", helpful: "उपयोगी", report: "शिकायत", del: "हटाएँ", sure: "हटाने के लिए फिर टैप करें",
      repWhy: "शिकायत क्यों?", repRude: "अभद्र / अश्लील", repWrong: "गलत / स्पैम", reported: "धन्यवाद। साइट मालिक इसे देखेंगे।", pending: "जाँच बाकी",
      share: "शेयर", copied: "लिंक कॉपी हुआ", directions: "रास्ता", osm: "OpenStreetMap में खोलें", ago: "पहले", away: "दूर", m: "मी", km: "किमी",
      nearH: "नक्शे के बीच के पास के स्टॉप", nearLead: "नक्शे पर ज़ूम करें, जगह खोजें या 'मेरे पास' दबाएँ।", nearSome: "कतार की जगह देखने के लिए स्टॉप पर टैप करें।",
      gpsNo: "आपकी जगह नहीं मिली। लोकेशन की अनुमति दें या जगह खोजें।", noPlace: "जगह नहीं मिली। दूसरी स्पेलिंग आज़माएँ या नक्शा हाथ से खिसकाएँ।",
      how: "यहाँ कतार कैसे लगाएँ", g_bus: "बस स्टॉप के बोर्ड या शेल्टर के पीछे एक के पीछे एक खड़े हों, फ़ुटपाथ खाली रखें। पहले लोगों को उतरने दें; चढ़ने वाले दरवाज़े से चढ़ें; टिकट, पास या छुट्टे तैयार रखें।",
      g_rail: "पीली रेखा के पीछे रहें। प्लेटफ़ॉर्म पर डिब्बे या दरवाज़े के निशान पर कतार लगाएँ; महिलाओं, वरिष्ठ नागरिकों और दिव्यांगों के अलग डिब्बे हैं। पहले लोगों को उतरने दें; चलती ट्रेन में कभी न चढ़ें।",
      g_metro: "फ़र्श के निशान देखें: दरवाज़े के दोनों ओर कतार में खड़े हों, बीच की जगह उतरने वालों के लिए खाली रखें। दरवाज़ा खाली होने पर ही चढ़ें।",
      g_tram: "प्लेटफ़ॉर्म या फ़ुटपाथ पर रुकें, पटरी पर नहीं। दरवाज़े के पास कतार लगाएँ, पहले लोगों को उतरने दें।",
      g_taxi: "जो पहले आया, उसकी बारी पहले: स्टैंड पर कतार में लगें और कतार की पहली टैक्सी या ऑटो लें। कतार से आगे जाकर गाड़ी न रोकें। ड्राइवर: स्टैंड में अपनी बारी का इंतज़ार करें।",
      g_ferry: "गेट या टिकट की कतार में लगें; कर्मचारी के इशारे पर ही चढ़ें। पहले लोगों को उतरने दें; लाइफ़-जैकेट और क्षमता के नियम मानें।",
      g_cable: "गेट पर कतार लगाएँ और कर्मचारी के इशारे का इंतज़ार करें।",
      g_private: "संचालक के बताए ठीक पिक-अप पॉइंट पर रुकें। बुकिंग या सीट नंबर से कतार लगाएँ, सामान अपने पास कतार में रखें, सड़क न रोकें।",
      g_shuttle: "शटल स्टॉप पर आने के क्रम में कतार लगाएँ; पहले लोगों को उतरने दें। सड़क और गेट खाली रखें।",
      g_share: "स्टैंड पर आने के क्रम में कतार लगाएँ; कतार की सबसे आगे की गाड़ी पहले जाती है। बारी के बिना गाड़ियों की ओर न दौड़ें।",
      g_other: "आने के क्रम में कतार लगाएँ, उतरने वालों के लिए जगह छोड़ें, सड़क और फ़ुटपाथ खाली रखें।",
      rulesH: "Qindian की तरह कतार लगाएँ 🙂 (हर जगह)", r1: "कतार में पीछे से लगें। धक्का न दें, न ही गैर-मौजूद दोस्तों के लिए जगह रखें।", r2: "पहले लोगों को उतरने दें, फिर एक-एक करके चढ़ें।",
      r3: "बुज़ुर्गों, गर्भवती महिलाओं, दिव्यांगों और छोटे बच्चों वाले माता-पिता को अपनी जगह या सीट दें।", r4: "बैग आगे रखें, थोड़ी दूरी रखें, दरवाज़े, सीढ़ियाँ या फ़ुटपाथ न रोकें।",
      r5: "जहाँ कतार नहीं है, वहाँ आप शुरू करें। दूसरे भी पीछे लगेंगे।", credit: "नक्शा डेटा © OpenStreetMap योगदानकर्ता (ODbL)। नक्शे पर स्टॉप छूटा या गलत है? openstreetmap.org पर कोई भी मुफ़्त सुधार सकता है, या यहाँ जोड़ें।",
      net: "नेटवर्क त्रुटि। फिर कोशिश करें।"
    },
    mr: {
      navHome: "मुख्यपृष्ठ", navQueue: "रांग कुठे लावावी", navTrain: "लोकल ट्रेन वेळ", navCommunity: "समुदाय",
      h1: "रांग कुठे लावावी", lead: "जगात कुठेही बस थांबा, रेल्वे किंवा मेट्रो स्टेशन, टॅक्सी किंवा रिक्षा स्टँड, फेरी धक्का किंवा खासगी बस पिक-अप पॉइंट शोधा आणि रांग कुठे लावायची ते पाहा.",
      noteH: "कृपया लक्षात घ्या:", note: "थांबे OpenStreetMap (स्वयंसेवकांनी बनवलेला मोफत नकाशा) आणि Qindia सदस्यांकडून येतात. रांगेच्या सूचना सहप्रवाशांनी लिहिल्या आहेत, कोणत्याही वाहतूक कंपनीने नाही. Qindiaglobal हा नागरिकांचा उपक्रम आहे; कोणत्याही सरकारी संस्थेची किंवा वाहतूक संस्थेची मान्यता किंवा संबंध नाही.",
      ph: "शहर, भाग किंवा स्टेशन शोधा", search: "शोधा", nearMe: "माझ्या जवळ", all: "सर्व",
      k_bus: "बस थांबे", k_rail: "रेल्वे स्टेशन", k_metro: "मेट्रो", k_tram: "ट्राम", k_taxi: "टॅक्सी / रिक्षा स्टँड", k_ferry: "फेरी", k_private: "खासगी व शेअर",
      s_bus: "बस थांबा", s_rail: "रेल्वे स्टेशन", s_metro: "मेट्रो स्टेशन", s_tram: "ट्राम थांबा", s_taxi: "टॅक्सी / रिक्षा स्टँड", s_ferry: "फेरी धक्का", s_cable: "रोपवे",
      s_private: "खासगी बस पिक-अप पॉइंट", s_shuttle: "कंपनी / शाळा बस थांबा", s_share: "शेअर रिक्षा / जीप / व्हॅन स्टँड", s_other: "इतर थांबा",
      zoomIn: "थांबे पाहण्यासाठी झूम करा (किंवा 'माझ्या जवळ' दाबा)", loading: "थांबे लोड होत आहेत…", partial: "आणखी थांबे लोड होत आहेत…", none: "इथे थांबा सापडला नाही. नसेल तर जोडा.",
      busy: "मोफत नकाशा सेवा व्यस्त आहे. एका मिनिटाने पुन्हा प्रयत्न करा.", addBtn: "राहिलेला थांबा जोडा (उदा. खासगी बस पिक-अप पॉइंट)",
      addH: "राहिलेला थांबा जोडा", addLead: "लोक जिथे थांबतात तिथेच नकाशावर टॅप करा.", addLeadZoom: "आधी जवळ झूम करा, मग लोक जिथे थांबतात तिथेच टॅप करा.",
      addPicked: "जागा निवडली. बदलण्यासाठी पुन्हा टॅप करा.", kindL: "कोणता थांबा?", nameL: "नाव", namePh: "उदा. साई ट्रॅव्हल्स पिक-अप, सिटी मॉलसमोर",
      tipL: "लोकांनी रांग कुठे लावावी? (ऐच्छिक)", tipPh: "उदा. निळ्या खांबापासून भिंतीलगत रांग. बुकिंग क्रमांकाने चढा.",
      save: "जतन करा", cancel: "रद्द करा", saved: "जतन झाले. धन्यवाद!", waits: "जतन झाले. तपासणीनंतर सर्वांना दिसेल.",
      noName: "(नकाशावर नाव नाही)", memberStop: "Qindia सदस्याने जोडले", tipsH: "इथे रांग कुठे लावावी: सहप्रवाशांच्या सूचना",
      noTips: "या थांब्यासाठी अजून सूचना नाही. तुम्ही रोज येता? रांग कुठून सुरू होते ते इतरांना सांगा.", addTipH: "तुमची सूचना लिहा", addTipPh: "उदा. शेडमागे रेलिंगलगत रांग. महिलांची रांग डावीकडे. पुढच्या दारातून चढा, मागच्यातून उतरा.",
      addTip: "सूचना जोडा", login: "सूचना किंवा थांबा जोडण्यासाठी Q India Community मध्ये लॉग इन करा (मोफत)", helpful: "उपयोगी", report: "तक्रार", del: "काढा", sure: "काढण्यासाठी पुन्हा टॅप करा",
      repWhy: "तक्रार का?", repRude: "असभ्य / अश्लील", repWrong: "चुकीचे / स्पॅम", reported: "धन्यवाद. साइट मालक तपासतील.", pending: "तपासणी बाकी",
      share: "शेअर", copied: "लिंक कॉपी झाली", directions: "मार्ग", osm: "OpenStreetMap मध्ये उघडा", ago: "पूर्वी", away: "दूर", m: "मी", km: "किमी",
      nearH: "नकाशाच्या मध्याजवळचे थांबे", nearLead: "नकाशावर झूम करा, जागा शोधा किंवा 'माझ्या जवळ' दाबा.", nearSome: "रांगेची जागा पाहण्यासाठी थांब्यावर टॅप करा.",
      gpsNo: "तुमचे ठिकाण मिळाले नाही. लोकेशनला परवानगी द्या किंवा जागा शोधा.", noPlace: "जागा सापडली नाही. वेगळे स्पेलिंग वापरा किंवा नकाशा हाताने हलवा.",
      how: "इथे रांग कशी लावावी", g_bus: "बस थांब्याच्या फलकामागे किंवा शेडमागे एकामागे एक उभे राहा, फूटपाथ मोकळा ठेवा. आधी उतरणाऱ्यांना उतरू द्या; चढण्याच्या दारातून चढा; तिकीट, पास किंवा सुटे पैसे तयार ठेवा.",
      g_rail: "पिवळ्या रेषेमागे थांबा. प्लॅटफॉर्मवरील डबा किंवा दाराच्या खुणेवर रांग लावा; महिला, ज्येष्ठ नागरिक आणि दिव्यांगांचे स्वतंत्र डबे आहेत. आधी उतरणाऱ्यांना उतरू द्या; चालत्या गाडीत कधीही चढू नका.",
      g_metro: "जमिनीवरील खुणा पाळा: दाराच्या दोन्ही बाजूंना रांगेत उभे राहा, मधली जागा उतरणाऱ्यांसाठी मोकळी ठेवा. दार मोकळे झाल्यावरच चढा.",
      g_tram: "प्लॅटफॉर्मवर किंवा फूटपाथवर थांबा, रुळांवर नाही. दाराजवळ रांग लावा, आधी उतरणाऱ्यांना उतरू द्या.",
      g_taxi: "आधी आला त्याचा नंबर आधी: स्टँडवर रांगेत उभे राहा आणि रांगेतील पहिली टॅक्सी किंवा रिक्षा घ्या. रांगेच्या पुढे जाऊन गाडी थांबवू नका. चालकांनो: स्टँडवर आपल्या नंबरची वाट पाहा.",
      g_ferry: "गेट किंवा तिकिटाच्या रांगेत उभे राहा; कर्मचाऱ्यांच्या इशाऱ्यावरच चढा. आधी उतरणाऱ्यांना उतरू द्या; लाइफ-जॅकेट व क्षमतेचे नियम पाळा.",
      g_cable: "गेटवर रांग लावा आणि कर्मचाऱ्यांच्या इशाऱ्याची वाट पाहा.",
      g_private: "चालकाने सांगितलेल्या नेमक्या पिक-अप पॉइंटवर थांबा. बुकिंग किंवा सीट क्रमांकाने रांग लावा, सामान रांगेत आपल्याजवळ ठेवा, रस्ता अडवू नका.",
      g_shuttle: "शटल थांब्यावर येण्याच्या क्रमाने रांग लावा; आधी उतरणाऱ्यांना उतरू द्या. रस्ता व गेट मोकळे ठेवा.",
      g_share: "स्टँडवर येण्याच्या क्रमाने रांग लावा; रांगेतील पुढची गाडी आधी जाते. नंबर सोडून गाड्यांकडे धावू नका.",
      g_other: "येण्याच्या क्रमाने रांग लावा, उतरणाऱ्यांसाठी जागा ठेवा, रस्ता आणि फूटपाथ मोकळा ठेवा.",
      rulesH: "Qindian सारखी रांग लावा 🙂 (सगळीकडे)", r1: "रांगेत मागून लागा. घुसखोरी करू नका, नसलेल्या मित्रांसाठी जागा ठेवू नका.", r2: "आधी उतरणाऱ्यांना उतरू द्या, मग एकेक करून चढा.",
      r3: "वृद्ध, गर्भवती महिला, दिव्यांग आणि लहान मुलांसह पालकांना आपली जागा किंवा सीट द्या.", r4: "बॅग पुढे ठेवा, थोडे अंतर ठेवा, दारे, पायऱ्या किंवा फूटपाथ अडवू नका.",
      r5: "जिथे रांग नाही तिथे तुम्ही सुरू करा. इतर मागे लागतील.", credit: "नकाशा डेटा © OpenStreetMap योगदानकर्ते (ODbL). नकाशावर थांबा नाही किंवा चुकीचा आहे? openstreetmap.org वर कोणीही मोफत दुरुस्त करू शकतो, किंवा इथे जोडा.",
      net: "नेटवर्क त्रुटी. पुन्हा प्रयत्न करा."
    },
    es: {
      navHome: "Inicio", navQueue: "Dónde hacer fila", navTrain: "Horario del tren local", navCommunity: "Comunidad",
      h1: "Dónde hacer fila", lead: "Encuentra cualquier parada de autobús, estación de tren o metro, parada de taxi, embarcadero o punto de recogida de autobús privado en el mundo, y mira dónde hacer la fila.",
      noteH: "Atención:", note: "Las paradas vienen de OpenStreetMap (un mapa libre hecho por voluntarios) y de miembros de Qindia. Los consejos los escriben otros viajeros, no ninguna empresa de transporte. Qindiaglobal es una iniciativa ciudadana, sin aprobación ni relación con ningún organismo público ni operador de transporte.",
      ph: "Busca una ciudad, zona o estación", search: "Buscar", nearMe: "Cerca de mí", all: "Todo",
      k_bus: "Autobús", k_rail: "Tren", k_metro: "Metro", k_tram: "Tranvía", k_taxi: "Taxis", k_ferry: "Ferri", k_private: "Privado y compartido",
      s_bus: "Parada de autobús", s_rail: "Estación de tren", s_metro: "Estación de metro", s_tram: "Parada de tranvía", s_taxi: "Parada de taxis / mototaxis", s_ferry: "Embarcadero", s_cable: "Teleférico",
      s_private: "Punto de recogida de autobús privado", s_shuttle: "Parada de lanzadera de empresa / escuela", s_share: "Parada de transporte compartido", s_other: "Otra parada",
      zoomIn: "Acerca el mapa para ver las paradas (o pulsa Cerca de mí)", loading: "Cargando paradas…", partial: "Cargando más paradas…", none: "No hay paradas aquí. Añade una si falta.",
      busy: "El servicio de mapas gratuito está ocupado. Inténtalo en un minuto.", addBtn: "Añadir una parada que falta (p. ej. recogida de autobús privado)",
      addH: "Añadir una parada que falta", addLead: "Toca el mapa justo donde espera la gente.", addLeadZoom: "Primero acerca el mapa y luego toca justo donde espera la gente.",
      addPicked: "Lugar elegido. Toca de nuevo para moverlo.", kindL: "¿Qué tipo de parada?", nameL: "Nombre", namePh: "p. ej. Recogida Sai Travels, frente al centro comercial",
      tipL: "¿Dónde debe hacerse la fila? (opcional)", tipPh: "p. ej. La fila empieza en el poste azul, junto a la pared. Subir por número de reserva.",
      save: "Guardar", cancel: "Cancelar", saved: "Guardado. ¡Gracias!", waits: "Guardado. Se mostrará tras una revisión.",
      noName: "(sin nombre en el mapa)", memberStop: "Añadida por un miembro de Qindia", tipsH: "Dónde hacer fila aquí: consejos de otros viajeros",
      noTips: "Aún no hay consejos. ¿Vienes a menudo? Cuenta dónde empieza la fila.", addTipH: "Añade tu consejo", addTipPh: "p. ej. Fila junto a la barandilla detrás de la marquesina. Subir por delante, bajar por detrás.",
      addTip: "Añadir consejo", login: "Inicia sesión en Q India Community (gratis) para añadir un consejo o una parada", helpful: "Útil", report: "Denunciar", del: "Borrar", sure: "Toca otra vez para borrar",
      repWhy: "¿Por qué?", repRude: "Grosero / sexual", repWrong: "Falso / spam", reported: "Gracias. El dueño del sitio lo revisará.", pending: "Pendiente de revisión",
      share: "Compartir", copied: "Enlace copiado", directions: "Cómo llegar", osm: "Abrir en OpenStreetMap", ago: "hace", away: "de distancia", m: "m", km: "km",
      nearH: "Paradas cerca del centro del mapa", nearLead: "Acerca el mapa, busca un lugar o pulsa Cerca de mí.", nearSome: "Toca una parada para ver dónde hacer fila.",
      gpsNo: "No se pudo obtener tu ubicación. Permite la ubicación o busca un lugar.", noPlace: "Lugar no encontrado. Prueba otra forma de escribirlo o mueve el mapa.",
      how: "Cómo hacer fila aquí", g_bus: "Haz fila detrás de la señal o marquesina, uno detrás de otro, dejando libre la acera. Deja bajar primero; sube por la puerta de entrada; ten listo el billete o el importe justo.",
      g_rail: "Espera detrás de la línea amarilla. Haz fila en las marcas de puerta del andén. Deja bajar primero; nunca subas a un tren en marcha.",
      g_metro: "Sigue las marcas del suelo: fila a ambos lados de la puerta, centro libre para quien baja. Sube cuando la puerta quede libre.",
      g_tram: "Espera en el andén o la acera, no en las vías. Haz fila junto a la puerta y deja bajar primero.",
      g_taxi: "Por orden de llegada: únete a la fila y toma el primer vehículo de la fila. No pares vehículos antes de la fila.",
      g_ferry: "Haz fila en la puerta o taquilla y espera la señal del personal. Deja bajar primero; respeta las normas de seguridad.",
      g_cable: "Haz fila en la puerta y espera la señal del personal.",
      g_private: "Espera en el punto exacto indicado por el operador. Fila por número de reserva o asiento, equipaje a tu lado y sin bloquear la calle.",
      g_shuttle: "Fila por orden de llegada; deja bajar primero. Mantén libres la calle y la entrada.",
      g_share: "Fila por orden de llegada; sale primero el vehículo de delante. No corras hacia los vehículos fuera de turno.",
      g_other: "Fila por orden de llegada, deja espacio para quien baja y mantén libres la calle y la acera.",
      rulesH: "Haz fila como un Qindian 🙂 (en todas partes)", r1: "Ponte al final de la fila. No te cueles ni guardes sitio a quien no está.", r2: "Deja bajar primero y sube de uno en uno.",
      r3: "Cede tu lugar o asiento a mayores, embarazadas, personas con discapacidad y padres con niños pequeños.", r4: "Lleva la bolsa delante, deja un poco de espacio y no bloquees puertas, escalones ni aceras.",
      r5: "Si no hay fila, empieza una. Los demás te seguirán.", credit: "Datos del mapa © colaboradores de OpenStreetMap (ODbL). ¿Falta una parada o está mal? Cualquiera puede corregirla gratis en openstreetmap.org, o añadirla aquí.",
      net: "Error de red. Inténtalo de nuevo."
    },
    fr: {
      navHome: "Accueil", navQueue: "Où faire la queue", navTrain: "Horaires des trains locaux", navCommunity: "Communauté",
      h1: "Où faire la queue", lead: "Trouvez n'importe quel arrêt de bus, gare, station de métro, station de taxis, embarcadère ou point de prise en charge de car privé dans le monde, et voyez où faire la queue.",
      noteH: "À noter :", note: "Les arrêts viennent d'OpenStreetMap (une carte libre faite par des bénévoles) et des membres de Qindia. Les conseils sont écrits par d'autres voyageurs, pas par une compagnie de transport. Qindiaglobal est une initiative citoyenne, ni approuvée par ni liée à un organisme public ou un transporteur.",
      ph: "Cherchez une ville, un quartier ou une gare", search: "Chercher", nearMe: "Près de moi", all: "Tout",
      k_bus: "Bus", k_rail: "Gares", k_metro: "Métro", k_tram: "Tram", k_taxi: "Taxis", k_ferry: "Ferry", k_private: "Privé et partagé",
      s_bus: "Arrêt de bus", s_rail: "Gare", s_metro: "Station de métro", s_tram: "Arrêt de tram", s_taxi: "Station de taxis / rickshaws", s_ferry: "Embarcadère", s_cable: "Téléphérique",
      s_private: "Point de prise en charge de car privé", s_shuttle: "Arrêt de navette d'entreprise / scolaire", s_share: "Station de transport partagé", s_other: "Autre arrêt",
      zoomIn: "Zoomez pour voir les arrêts (ou touchez Près de moi)", loading: "Chargement des arrêts…", partial: "Chargement d'autres arrêts…", none: "Aucun arrêt ici. Ajoutez-le s'il manque.",
      busy: "Le service de carte gratuit est occupé. Réessayez dans une minute.", addBtn: "Ajouter un arrêt manquant (ex. car privé)",
      addH: "Ajouter un arrêt manquant", addLead: "Touchez la carte exactement là où les gens attendent.", addLeadZoom: "Zoomez d'abord, puis touchez exactement là où les gens attendent.",
      addPicked: "Lieu choisi. Touchez à nouveau pour le déplacer.", kindL: "Quel type d'arrêt ?", nameL: "Nom", namePh: "ex. Prise en charge Sai Travels, face au centre commercial",
      tipL: "Où faire la queue ? (facultatif)", tipPh: "ex. La queue commence au poteau bleu, le long du mur. Montée par numéro de réservation.",
      save: "Enregistrer", cancel: "Annuler", saved: "Enregistré. Merci !", waits: "Enregistré. Visible après une vérification.",
      noName: "(sans nom sur la carte)", memberStop: "Ajouté par un membre de Qindia", tipsH: "Où faire la queue ici : conseils d'autres voyageurs",
      noTips: "Pas encore de conseil. Vous venez souvent ? Dites où commence la queue.", addTipH: "Ajoutez votre conseil", addTipPh: "ex. Queue le long de la rambarde derrière l'abri. Monter à l'avant, descendre à l'arrière.",
      addTip: "Ajouter", login: "Connectez-vous à Q India Community (gratuit) pour ajouter un conseil ou un arrêt", helpful: "Utile", report: "Signaler", del: "Supprimer", sure: "Touchez encore pour supprimer",
      repWhy: "Pourquoi ?", repRude: "Grossier / sexuel", repWrong: "Faux / spam", reported: "Merci. Le propriétaire du site va vérifier.", pending: "En attente de vérification",
      share: "Partager", copied: "Lien copié", directions: "Itinéraire", osm: "Ouvrir dans OpenStreetMap", ago: "il y a", away: "d'ici", m: "m", km: "km",
      nearH: "Arrêts près du centre de la carte", nearLead: "Zoomez, cherchez un lieu ou touchez Près de moi.", nearSome: "Touchez un arrêt pour voir où faire la queue.",
      gpsNo: "Position introuvable. Autorisez la localisation ou cherchez un lieu.", noPlace: "Lieu introuvable. Essayez une autre orthographe ou déplacez la carte.",
      how: "Comment faire la queue ici", g_bus: "Faites la queue derrière le panneau ou l'abri, l'un derrière l'autre, sans bloquer le trottoir. Laissez descendre d'abord ; montez par la porte d'entrée ; préparez votre titre de transport.",
      g_rail: "Restez derrière la ligne jaune. Faites la queue aux repères de portes sur le quai. Laissez descendre d'abord ; ne montez jamais dans un train en marche.",
      g_metro: "Suivez les marquages au sol : queue des deux côtés de la porte, centre libre pour ceux qui descendent. Montez une fois la porte dégagée.",
      g_tram: "Attendez sur le quai ou le trottoir, pas sur les voies. Queue près de la porte, laissez descendre d'abord.",
      g_taxi: "Premier arrivé, premier servi : rejoignez la file et prenez le premier véhicule. N'arrêtez pas de véhicule avant la file.",
      g_ferry: "Faites la queue au portail ou au guichet et attendez le signal du personnel. Laissez descendre d'abord ; respectez les consignes de sécurité.",
      g_cable: "Faites la queue au portail et attendez le signal du personnel.",
      g_private: "Attendez au point exact indiqué par l'opérateur. Queue par numéro de réservation ou de siège, bagages à côté de vous, sans bloquer la route.",
      g_shuttle: "Queue par ordre d'arrivée ; laissez descendre d'abord. Gardez la route et l'entrée libres.",
      g_share: "Queue par ordre d'arrivée ; le véhicule en tête part en premier. Ne courez pas vers les véhicules hors de votre tour.",
      g_other: "Queue par ordre d'arrivée, laissez de la place à ceux qui descendent, gardez route et trottoir libres.",
      rulesH: "Faites la queue comme un Qindian 🙂 (partout)", r1: "Rejoignez la queue par l'arrière. Ne doublez pas et ne gardez pas de place pour des absents.", r2: "Laissez descendre d'abord, puis montez un par un.",
      r3: "Cédez votre place aux personnes âgées, femmes enceintes, personnes handicapées et parents avec de jeunes enfants.", r4: "Sac devant vous, un peu d'espace, et ne bloquez ni portes, ni marches, ni trottoirs.",
      r5: "S'il n'y a pas de queue, commencez-en une. Les autres suivront.", credit: "Données cartographiques © contributeurs OpenStreetMap (ODbL). Arrêt manquant ou faux ? Tout le monde peut le corriger gratuitement sur openstreetmap.org, ou l'ajouter ici.",
      net: "Erreur réseau. Réessayez."
    },
    ar: {
      navHome: "الرئيسية", navQueue: "أين تصطف", navTrain: "مواعيد القطارات المحلية", navCommunity: "المجتمع",
      h1: "أين تصطف", lead: "ابحث عن أي موقف حافلات أو محطة قطار أو مترو أو موقف سيارات أجرة أو رصيف عبّارة أو نقطة صعود لحافلة خاصة في أي مكان في العالم، واعرف أين تقف في الطابور.",
      noteH: "ملاحظة:", note: "تأتي المواقف من OpenStreetMap (خريطة مجانية يصنعها متطوعون) ومن أعضاء Qindia. النصائح يكتبها مسافرون آخرون وليست من أي شركة نقل. Qindiaglobal مبادرة مواطنين، غير معتمدة من أي جهة حكومية أو مشغّل نقل ولا علاقة لها بها.",
      ph: "ابحث عن مدينة أو حي أو محطة", search: "بحث", nearMe: "بالقرب مني", all: "الكل",
      k_bus: "الحافلات", k_rail: "القطارات", k_metro: "المترو", k_tram: "الترام", k_taxi: "سيارات الأجرة", k_ferry: "العبّارات", k_private: "خاص ومشترك",
      s_bus: "موقف حافلات", s_rail: "محطة قطار", s_metro: "محطة مترو", s_tram: "موقف ترام", s_taxi: "موقف سيارات أجرة", s_ferry: "رصيف عبّارة", s_cable: "تلفريك",
      s_private: "نقطة صعود حافلة خاصة", s_shuttle: "موقف حافلة شركة / مدرسة", s_share: "موقف نقل مشترك", s_other: "موقف آخر",
      zoomIn: "قرّب الخريطة لرؤية المواقف (أو اضغط بالقرب مني)", loading: "جارٍ تحميل المواقف…", partial: "جارٍ تحميل المزيد…", none: "لا توجد مواقف هنا. أضف موقفًا إن كان ناقصًا.",
      busy: "خدمة الخرائط المجانية مشغولة. حاول بعد دقيقة.", addBtn: "أضف موقفًا ناقصًا (مثل نقطة صعود حافلة خاصة)",
      addH: "أضف موقفًا ناقصًا", addLead: "اضغط على الخريطة حيث ينتظر الناس بالضبط.", addLeadZoom: "قرّب الخريطة أولًا ثم اضغط حيث ينتظر الناس بالضبط.",
      addPicked: "تم اختيار المكان. اضغط مرة أخرى لتغييره.", kindL: "نوع الموقف؟", nameL: "الاسم", namePh: "مثال: نقطة صعود ساي للسفريات، مقابل المجمع التجاري",
      tipL: "أين يقف الناس في الطابور؟ (اختياري)", tipPh: "مثال: يبدأ الطابور عند العمود الأزرق بمحاذاة الجدار. الصعود حسب رقم الحجز.",
      save: "حفظ", cancel: "إلغاء", saved: "تم الحفظ. شكرًا!", waits: "تم الحفظ. سيظهر للجميع بعد مراجعة.",
      noName: "(بلا اسم على الخريطة)", memberStop: "أضافه عضو في Qindia", tipsH: "أين تصطف هنا: نصائح من مسافرين آخرين",
      noTips: "لا توجد نصائح بعد. هل تأتي إلى هنا كثيرًا؟ أخبر الآخرين أين يبدأ الطابور.", addTipH: "أضف نصيحتك", addTipPh: "مثال: الطابور بمحاذاة السياج خلف المظلة. الصعود من الأمام والنزول من الخلف.",
      addTip: "أضف نصيحة", login: "سجّل الدخول إلى Q India Community (مجانًا) لإضافة نصيحة أو موقف", helpful: "مفيد", report: "إبلاغ", del: "حذف", sure: "اضغط مرة أخرى للحذف",
      repWhy: "لماذا؟", repRude: "مسيء / جنسي", repWrong: "خطأ / مزعج", reported: "شكرًا. سيراجعه مالك الموقع.", pending: "بانتظار المراجعة",
      share: "مشاركة", copied: "تم نسخ الرابط", directions: "الاتجاهات", osm: "افتح في OpenStreetMap", ago: "منذ", away: "بعيدًا", m: "م", km: "كم",
      nearH: "مواقف قرب وسط الخريطة", nearLead: "قرّب الخريطة أو ابحث عن مكان أو اضغط بالقرب مني.", nearSome: "اضغط على موقف لترى أين تصطف.",
      gpsNo: "تعذّر تحديد موقعك. اسمح بالموقع أو ابحث عن مكان.", noPlace: "المكان غير موجود. جرّب كتابة أخرى أو حرّك الخريطة.",
      how: "كيف تصطف هنا", g_bus: "قف في طابور خلف لافتة الموقف أو المظلة واحدًا خلف الآخر، واترك الرصيف فارغًا. دع النازلين أولًا؛ اصعد من باب الدخول؛ جهّز تذكرتك.",
      g_rail: "انتظر خلف الخط الأصفر. اصطف عند علامات الأبواب على الرصيف. دع النازلين أولًا؛ لا تصعد أبدًا إلى قطار متحرك.",
      g_metro: "اتبع علامات الأرض: اصطف على جانبي الباب واترك الوسط للنازلين. اصعد بعد أن يفرغ الباب.",
      g_tram: "انتظر على الرصيف لا على السكة. اصطف قرب الباب ودع النازلين أولًا.",
      g_taxi: "من يأتي أولًا يُخدم أولًا: انضم إلى الطابور وخذ أول سيارة في الصف. لا توقف السيارات قبل الطابور.",
      g_ferry: "اصطف عند البوابة أو شباك التذاكر وانتظر إشارة الموظفين. دع النازلين أولًا؛ التزم بقواعد السلامة.",
      g_cable: "اصطف عند البوابة وانتظر إشارة الموظفين.",
      g_private: "انتظر في نقطة الصعود التي حددها المشغّل بالضبط. اصطف حسب رقم الحجز أو المقعد، وأمتعتك بجانبك، ولا تسدّ الطريق.",
      g_shuttle: "اصطف حسب ترتيب الوصول؛ دع النازلين أولًا. اترك الطريق والبوابة فارغين.",
      g_share: "اصطف حسب ترتيب الوصول؛ تغادر المركبة الأولى في الصف أولًا. لا تركض إلى المركبات في غير دورك.",
      g_other: "اصطف حسب ترتيب الوصول، واترك مكانًا للنازلين، وأبقِ الطريق والرصيف فارغين.",
      rulesH: "اصطف مثل Qindian 🙂 (في كل مكان)", r1: "انضم إلى آخر الطابور. لا تتخطَّ الآخرين ولا تحجز مكانًا لغائب.", r2: "دع النازلين أولًا، ثم اصعد واحدًا تلو الآخر.",
      r3: "أعطِ مكانك أو مقعدك لكبار السن والحوامل وذوي الإعاقة والآباء مع أطفال صغار.", r4: "ضع حقيبتك أمامك، واترك مسافة صغيرة، ولا تسدّ الأبواب أو الدرج أو الأرصفة.",
      r5: "إن لم يكن هناك طابور، ابدأ واحدًا. سيتبعك الآخرون.", credit: "بيانات الخريطة © مساهمو OpenStreetMap (ODbL). موقف ناقص أو خاطئ؟ يمكن لأي شخص تصحيحه مجانًا على openstreetmap.org، أو أضفه هنا.",
      net: "خطأ في الشبكة. حاول مرة أخرى."
    }
  };
  let L = "en";
  const t = k => (W[L] && W[L][k]) || W.en[k] || k;

  // ---------- server ----------
  async function api(path, body) {
    const res = await fetch(path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let data = {}; try { data = await res.json(); } catch {}
    if (res.status === 401 && tok) { tok = ""; try { localStorage.removeItem("qi_s_token"); } catch {} }
    if (!res.ok) { const e = new Error(data.error || t("net")); e.status = res.status; throw e; }
    return data;
  }

  // ---------- map ----------
  const VIEW_KEY = "qi_q_view";
  let start = { lat: 20.6, lng: 78.9, z: 5 };
  try { const v = JSON.parse(localStorage.getItem(VIEW_KEY) || "null"); if (v && isFinite(v.lat) && isFinite(v.lng) && isFinite(v.z)) start = v; } catch {}
  const qs = new URLSearchParams(location.search);
  const at = (qs.get("at") || "").split(",").map(Number);
  if (at.length >= 2 && at.every(isFinite)) start = { lat: at[0], lng: at[1], z: at[2] || 17 };
  const map = L_map();
  function L_map() {
    const m = window.L.map("map", { preferCanvas: true, worldCopyJump: true }).setView([start.lat, start.lng], start.z);
    window.L.tileLayer("/tiles/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(m);
    return m;
  }
  const layer = window.L.layerGroup().addTo(map);
  const stops = new Map();   // ref -> stop
  const marks = new Map();   // ref -> marker
  const on = new Set(FILTERS);
  let selected = null, ring = null, meDot = null;

  function markerFor(s) {
    const c = COLORS[s.kind] || COLORS.other;
    const mk = window.L.circleMarker([s.lat, s.lng], { radius: s.tips ? 9 : 7, color: s.tips ? "#f59e0b" : "#fff", weight: s.tips ? 3 : 2, fillColor: c, fillOpacity: 0.95 });
    mk.bindTooltip((ICON[s.kind] || "") + " " + (s.name || s.en || t("s_" + s.kind)) + (s.tips ? " · 💬 " + s.tips : ""));
    mk.on("click", () => select(s.ref));
    return mk;
  }
  function draw() {
    for (const [ref, s] of stops) {
      const show = on.has(group(s.kind));
      let mk = marks.get(ref);
      if (show && !mk) { mk = markerFor(s); marks.set(ref, mk); }
      if (mk) { if (show && !layer.hasLayer(mk)) layer.addLayer(mk); if (!show && layer.hasLayer(mk)) layer.removeLayer(mk); }
    }
    drawNear();
  }

  // Load stops for what is on screen (only when zoomed in).
  let timer = null, seq = 0, retries = 0;
  const msg = s => { $("mapMsg").textContent = s || ""; };
  function moved() {
    clearTimeout(timer);
    const c = map.getCenter();
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), z: map.getZoom() })); } catch {}
    if (map.getZoom() < MIN_ZOOM) { msg(t("zoomIn")); drawNear(); return; }
    timer = setTimeout(load, 350);
  }
  async function load(isRetry) {
    if (map.getZoom() < MIN_ZOOM) return;
    if (!isRetry) retries = 0;
    const b = map.getBounds(), my = ++seq;
    msg(t(isRetry ? "partial" : "loading"));
    try {
      const d = await api(`/api/queue/stops?s=${b.getSouth().toFixed(5)}&w=${b.getWest().toFixed(5)}&n=${b.getNorth().toFixed(5)}&e=${b.getEast().toFixed(5)}`);
      if (my !== seq) return;
      for (const s of d.stops) {
        const old = stops.get(s.ref);
        if (old && old.tips !== s.tips && marks.has(s.ref)) { layer.removeLayer(marks.get(s.ref)); marks.delete(s.ref); }
        stops.set(s.ref, s);
      }
      if (stops.size > 6000) for (const [ref, s] of stops) { if (!b.pad(0.5).contains([s.lat, s.lng])) { stops.delete(ref); if (marks.has(ref)) { layer.removeLayer(marks.get(ref)); marks.delete(ref); } } }
      draw();
      if (d.partial && retries < 4) { retries++; msg(t("partial")); setTimeout(() => { if (my === seq) load(true); }, 4000); }
      else msg(d.stops.length ? "" : (d.partial ? t("busy") : t("none")));
    } catch (e) { if (my === seq) msg(e.status === 422 ? t("zoomIn") : e.message); }
  }
  map.on("moveend", moved);

  // ---------- filters ----------
  function drawChips() {
    $("chips").innerHTML = `<button type="button" data-k="all" aria-pressed="${on.size === FILTERS.length}">${esc(t("all"))}</button>`
      + FILTERS.map(k => `<button type="button" data-k="${k}" style="--c:${COLORS[k]}" aria-pressed="${on.has(k)}">${ICON[k]} ${esc(t("k_" + k))}</button>`).join("");
  }
  $("chips").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const k = b.dataset.k;
    if (k === "all") FILTERS.forEach(f => on.add(f));
    else if (on.size === FILTERS.length) { on.clear(); on.add(k); }   // first tap: show only this kind
    else if (on.has(k)) { on.delete(k); if (!on.size) FILTERS.forEach(f => on.add(f)); }
    else on.add(k);
    drawChips(); draw();
  };

  // ---------- nearby list ----------
  const dist = (a, b) => { const R = 6371000, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lng - a.lng) * r;
    const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  const fmtD = m => (m < 1000 ? Math.round(m / 10) * 10 + " " + t("m") : (m / 1000).toFixed(1) + " " + t("km"));
  const nameOf = s => s.name || s.en || t("s_" + s.kind);
  function drawNear() {
    const ul = $("near");
    if (map.getZoom() < MIN_ZOOM) { ul.innerHTML = ""; $("nearLead").textContent = t("nearLead"); return; }
    const c = map.getCenter(), b = map.getBounds();
    const list = [...stops.values()].filter(s => on.has(group(s.kind)) && b.contains([s.lat, s.lng]))
      .map(s => [dist(c, s), s]).sort((a, b2) => a[0] - b2[0]).slice(0, 25);
    $("nearLead").textContent = list.length ? t("nearSome") : t("none");
    ul.innerHTML = list.map(([d, s]) => `<li><button type="button" data-ref="${esc(s.ref)}" style="--c:${COLORS[s.kind] || COLORS.other}"><i class="dot"></i><span>${ICON[s.kind] || ""} ${esc(nameOf(s))}<br><small>${esc(t("s_" + s.kind))}${s.tips ? " · 💬 " + s.tips : ""}</small></span><small>${fmtD(d)}</small></button></li>`).join("");
  }
  $("near").onclick = e => { const b = e.target.closest("button[data-ref]"); if (b) { select(b.dataset.ref); } };

  // ---------- one stop ----------
  const ago = ts => { const m = Math.max(1, Math.round((Date.now() - ts) / 60000)); const v = m < 60 ? m + " min" : m < 1440 ? Math.round(m / 60) + " h" : Math.round(m / 1440) + " d";
    return L === "es" || L === "fr" || L === "ar" ? t("ago") + " " + v : v + " " + t("ago"); };
  async function select(ref, fly) {
    const s = stops.get(ref); if (!s) return;
    selected = ref;
    if (ring) map.removeLayer(ring);
    ring = window.L.circleMarker([s.lat, s.lng], { radius: 16, color: "#f59e0b", weight: 4, fill: false, interactive: false }).addTo(map);
    if (fly) map.setView([s.lat, s.lng], Math.max(map.getZoom(), 17));
    const p = $("panel"); p.hidden = false;
    const guide = t("g_" + s.kind);
    const dir = `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;
    const osm = s.member ? `https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=19/${s.lat}/${s.lng}` : `https://www.openstreetmap.org/${{ n: "node", w: "way", r: "relation" }[ref[0]]}/${ref.slice(1)}`;
    p.innerHTML = `<span class="kindtag" style="--c:${COLORS[s.kind] || COLORS.other}">${ICON[s.kind] || ""} ${esc(t("s_" + s.kind))}</span>
      <h2 style="margin-top:8px">${esc(s.name || s.en || t("noName"))}</h2>${s.name && s.en ? `<p class="small" style="margin:0;color:var(--muted)">${esc(s.en)}</p>` : ""}
      ${s.member ? `<p class="small" style="margin:2px 0 0;color:var(--muted)">👥 ${esc(t("memberStop"))} <span id="spotBy"></span></p>` : ""}
      <div class="howto"><b>${esc(t("how"))}:</b> ${esc(guide)}</div>
      <div class="tact"><a class="sbtn" href="${dir}" target="_blank" rel="noopener">🧭 ${esc(t("directions"))}</a><button type="button" id="shareStop">🔗 ${esc(t("share"))}</button><a class="sbtn" href="${osm}" target="_blank" rel="noopener">🗺️ ${esc(t("osm"))}</a></div>
      <h3 style="font-size:17px;margin:14px 0 4px">💬 ${esc(t("tipsH"))}</h3>
      <ul class="tips" id="tips"><li>${esc(t("loading"))}</li></ul>
      <div id="tipForm" style="margin-top:12px"></div><p class="msg" id="tipMsg" role="alert"></p>`;
    $("shareStop").onclick = () => share(s);
    drawTipForm(s);
    if (!fly) p.scrollIntoView({ behavior: "smooth", block: "nearest" });
    loadTips(s);
  }
  async function loadTips(s) {
    try {
      const d = await api("/api/queue/tips?ref=" + encodeURIComponent(s.ref));
      if (selected !== s.ref) return;
      if (d.spot && $("spotBy")) $("spotBy").textContent = "· @" + d.spot.by.username + (d.spot.status === "pending" ? " · " + t("pending") : "");
      if (d.spot && d.spot.mine && $("spotBy")) {
        const b = document.createElement("button"); b.type = "button"; b.className = "sbtn"; b.style.marginInlineStart = "6px"; b.textContent = t("del");
        b.onclick = async () => { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = t("sure"); return; }
          try { await api(`/api/queue/spots/${d.spot.id}/delete`, {}); removeStop(s.ref); } catch (e) { $("tipMsg").className = "msg bad"; $("tipMsg").textContent = e.message; } };
        $("spotBy").after(b);
      }
      const ul = $("tips");
      if (!d.tips.length) { ul.innerHTML = `<li style="color:var(--muted)">${esc(t("noTips"))}</li>`; return; }
      ul.innerHTML = d.tips.map(x => `<li data-id="${x.id}"><p>${esc(x.text)}</p><small>@${esc(x.user.username)} · ${esc(ago(x.at))}${x.status === "pending" ? ` · <span class="pend">${esc(t("pending"))}</span>` : ""}</small>
        <div class="tact">${x.mine ? `<button type="button" data-a="del">🗑️ ${esc(t("del"))}</button>` : `<button type="button" data-a="help" aria-pressed="${x.voted}">👍 ${esc(t("helpful"))} ${x.helpful || ""}</button><button type="button" data-a="rep">🚩 ${esc(t("report"))}</button>`}</div></li>`).join("");
    } catch (e) { if (selected === s.ref) $("tips").innerHTML = `<li class="msg bad">${esc(e.message)}</li>`; }
  }
  $("panel").addEventListener("click", async e => {
    const b = e.target.closest("button[data-a]"); if (!b) return;
    const li = b.closest("li[data-id]"), id = li && li.dataset.id, s = stops.get(selected), m = $("tipMsg");
    if (!tok && b.dataset.a !== "del") { m.className = "msg bad"; m.innerHTML = `<a href="/community#/login">${esc(t("login"))}</a>`; return; }
    try {
      if (b.dataset.a === "help") { await api(`/api/queue/tips/${id}/helpful`, {}); loadTips(s); }
      else if (b.dataset.a === "del") {
        if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = t("sure"); return; }
        await api(`/api/queue/tips/${id}/delete`, {}); s.tips = Math.max(0, (s.tips || 0) - 1); refreshMarker(s); loadTips(s);
      } else if (b.dataset.a === "rep") {
        const box = b.parentElement;
        box.innerHTML = `<small>${esc(t("repWhy"))}</small><button type="button" data-a="rep2" data-r="Rude or sexual">${esc(t("repRude"))}</button><button type="button" data-a="rep2" data-r="Wrong or spam">${esc(t("repWrong"))}</button>`;
      } else if (b.dataset.a === "rep2") {
        await api("/api/s/report", { kind: "queuetip", id: Number(id), reason: b.dataset.r });
        b.parentElement.innerHTML = `<small>${esc(t("reported"))}</small>`;
      }
    } catch (err) { m.className = "msg bad"; m.textContent = err.message; }
  });
  function drawTipForm(s) {
    const f = $("tipForm");
    if (!tok) { f.innerHTML = `<a class="sbtn" href="/community#/login">🔑 ${esc(t("login"))}</a>`; return; }
    f.innerHTML = `<form class="addf" id="tipF"><label><b>${esc(t("addTipH"))}</b><textarea id="tipText" maxlength="600" placeholder="${esc(t("addTipPh"))}"></textarea></label><button class="btn" type="submit">${esc(t("addTip"))}</button></form>`;
    $("tipF").onsubmit = async e => {
      e.preventDefault();
      const m = $("tipMsg"), text = $("tipText").value.trim(); if (!text) return;
      try {
        const d = await api("/api/queue/tips", { ref: s.ref, lat: s.lat, lng: s.lng, name: s.name || s.en || "", kind: s.kind, text });
        $("tipText").value = ""; m.className = "msg ok"; m.textContent = d.tip.status === "pending" ? t("waits") : t("saved");
        if (d.tip.status === "ok") { s.tips = (s.tips || 0) + 1; refreshMarker(s); }
        loadTips(s);
      } catch (err) { m.className = "msg bad"; m.textContent = err.message; }
    };
  }
  function refreshMarker(s) { if (marks.has(s.ref)) { layer.removeLayer(marks.get(s.ref)); marks.delete(s.ref); } draw(); }
  function removeStop(ref) { stops.delete(ref); if (marks.has(ref)) { layer.removeLayer(marks.get(ref)); marks.delete(ref); } if (ring) map.removeLayer(ring); $("panel").hidden = true; selected = null; draw(); }
  async function share(s) {
    const url = `${location.origin}/queue-spots?at=${s.lat},${s.lng},18&stop=${encodeURIComponent(s.ref)}`;
    const title = (s.name || t("s_" + s.kind)) + " · " + t("h1");
    try { if (navigator.share) { await navigator.share({ title, url }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(url); $("tipMsg").className = "msg ok"; $("tipMsg").textContent = t("copied"); } catch { $("tipMsg").className = "msg ok"; $("tipMsg").textContent = url; }
  }

  // ---------- search and near me ----------
  $("find").onsubmit = async e => {
    e.preventDefault();
    const q = $("q").value.trim(), ul = $("places"), m = $("findMsg"); m.textContent = ""; ul.hidden = true;
    if (q.length < 2) return;
    try {
      const d = await api(`/api/queue/place?q=${encodeURIComponent(q)}&lang=${L}`);
      if (!d.places.length) { m.textContent = t("noPlace"); return; }
      if (d.places.length === 1) return goPlace(d.places[0]);
      ul.innerHTML = d.places.map((p, i) => `<li><button type="button" data-i="${i}">${esc(p.name)}</button></li>`).join("");
      ul.hidden = false;
      ul.onclick = ev => { const b = ev.target.closest("button"); if (b) { ul.hidden = true; goPlace(d.places[Number(b.dataset.i)]); } };
    } catch (err) { m.textContent = err.message; }
  };
  function goPlace(p) {
    // Small places: go straight to street level; big ones (a city): show the centre close enough to see stops.
    if (p.box && Math.abs(p.box[1] - p.box[0]) < 0.02 && Math.abs(p.box[3] - p.box[2]) < 0.02) map.fitBounds([[p.box[0], p.box[2]], [p.box[1], p.box[3]]], { maxZoom: 17 });
    else map.setView([p.lat, p.lng], 16);
    $("map").scrollIntoView({ behavior: "smooth", block: "center" });
  }
  $("nearMe").onclick = () => {
    const m = $("findMsg"); m.textContent = "";
    if (!navigator.geolocation) { m.textContent = t("gpsNo"); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      const ll = [pos.coords.latitude, pos.coords.longitude];
      if (meDot) map.removeLayer(meDot);
      meDot = window.L.marker(ll, { icon: window.L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [16, 16] }), interactive: false }).addTo(map);
      map.setView(ll, 17);
      $("map").scrollIntoView({ behavior: "smooth", block: "center" });
    }, () => { m.textContent = t("gpsNo"); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };

  // ---------- add a missing stop ----------
  let adding = false, pick = null;
  function setAdding(v) {
    adding = v; $("addBox").hidden = !v; $("mapwrap").classList.toggle("adding", v); $("addForm").hidden = true; $("addMsg").textContent = "";
    if (pick) { map.removeLayer(pick); pick = null; }
    if (v) {
      if (!tok) { $("addLead").innerHTML = `<a class="sbtn" href="/community#/login">🔑 ${esc(t("login"))}</a>`; return; }
      $("addLead").textContent = map.getZoom() < MIN_ZOOM ? t("addLeadZoom") : t("addLead");
      $("addKind").innerHTML = MEMBER_KINDS.map(k => `<option value="${k}"${k === "private" ? " selected" : ""}>${ICON[k]} ${esc(t("s_" + k))}</option>`).join("");
      $("map").scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
  $("addBtn").onclick = () => setAdding(!adding);
  $("addCancel").onclick = () => setAdding(false);
  map.on("click", e => {
    if (!adding || !tok) return;
    if (map.getZoom() < MIN_ZOOM) { $("addLead").textContent = t("addLeadZoom"); map.setView(e.latlng, MIN_ZOOM + 1); return; }
    if (pick) map.removeLayer(pick);
    pick = window.L.marker(e.latlng).addTo(map);
    $("addLead").textContent = t("addPicked"); $("addForm").hidden = false; $("addName").focus();
  });
  $("addForm").onsubmit = async e => {
    e.preventDefault();
    const m = $("addMsg"); if (!pick) return;
    const ll = pick.getLatLng();
    try {
      const d = await api("/api/queue/spots", { lat: ll.lat, lng: ll.lng, name: $("addName").value, kind: $("addKind").value, text: $("addTip").value });
      const s = { ...d.spot, en: "", tips: d.spot.status === "ok" && $("addTip").value.trim() ? 1 : 0 };
      stops.set(s.ref, s); $("addName").value = ""; $("addTip").value = "";
      setAdding(false); draw(); select(s.ref);
      $("tipMsg").className = "msg ok"; $("tipMsg").textContent = s.status === "pending" ? t("waits") : t("saved");
    } catch (err) { m.className = "msg bad"; m.textContent = err.message; }
  };

  // ---------- language ----------
  function words() {
    document.querySelectorAll("[data-x]").forEach(el => { el.textContent = t(el.dataset.x); });
    document.querySelectorAll("[data-xph]").forEach(el => { el.placeholder = t(el.dataset.xph); });
    document.title = t("h1") + " · Qindiaglobal";
  }
  const sel = $("lang"); window.QI_fillSelect(sel);
  const go = l => {
    sel.value = l; window.QI_apply(l); L = W[l] ? l : "en";
    words(); drawChips(); drawNear(); moved();
    if (selected) select(selected);
  };
  sel.onchange = () => go(sel.value);
  go(window.QI_pick());

  // A shared link (?at=lat,lng,zoom&stop=n123): open that stop when it has loaded.
  const want = qs.get("stop");
  if (want) {
    let tries = 0;
    const iv = setInterval(() => { if (stops.has(want)) { clearInterval(iv); select(want); } else if (++tries > 30) clearInterval(iv); }, 1000);
  }
})();
