// Mumbai suburban ("local") railway: lines, stations, approximate distances, fast-train stops and fares.
// Used by /local-train (the browser) and by server/qindia-trains.js (to check station names in commuter reports).
// Facts only (station order and rough distances), written by us. Distances are approximate kilometres from the
// first station of each segment; only the differences between neighbouring stations are used.
// NOT official data. Not connected with Indian Railways, Western Railway, Central Railway or CRIS.
(function (root) {
  // Each line has one or more segments. A segment is a list of [station, km]. "f" marks a usual fast-train stop.
  const LINES = [
    { id: "W", name: "Western Line", short: "Western", color: "#c1121f", fast: true, ends: "Churchgate ↔ Virar ↔ Dahanu Road",
      outerFrom: "Virar",
      segs: [[
        ["Churchgate", 0, "f"], ["Marine Lines", 1.3], ["Charni Road", 2.2], ["Grant Road", 3.2], ["Mumbai Central", 4.4, "f"],
        ["Mahalaxmi", 5.9], ["Lower Parel", 7.0], ["Prabhadevi", 8.0], ["Dadar", 9.1, "f"], ["Matunga Road", 10.2],
        ["Mahim Junction", 11.2], ["Bandra", 14.7, "f"], ["Khar Road", 16.0], ["Santacruz", 17.5], ["Vile Parle", 19.0],
        ["Andheri", 21.8, "f"], ["Jogeshwari", 23.6], ["Ram Mandir", 24.9], ["Goregaon", 26.5], ["Malad", 29.1],
        ["Kandivali", 31.5], ["Borivali", 34.0, "f"], ["Dahisar", 36.4], ["Mira Road", 39.9], ["Bhayandar", 42.5, "f"],
        ["Naigaon", 47.4], ["Vasai Road", 51.6, "f"], ["Nallasopara", 55.6, "f"], ["Virar", 60.0, "f"], ["Vaitarna", 69.2],
        ["Saphale", 77.0], ["Kelve Road", 85.0], ["Palghar", 93.7], ["Umroli", 98.8], ["Boisar", 104.4], ["Vangaon", 113.0],
        ["Dahanu Road", 124.0]
      ]] },
    { id: "C", name: "Central Line", short: "Central", color: "#1d4ed8", fast: true, ends: "CSMT ↔ Kalyan ↔ Kasara / Karjat / Khopoli",
      outerFrom: "Titwala|Badlapur",
      segs: [[
        ["CSMT", 0, "f"], ["Masjid", 1.3], ["Sandhurst Road", 2.1], ["Byculla", 3.6, "f"], ["Chinchpokli", 5.0],
        ["Currey Road", 6.1], ["Parel", 7.4], ["Dadar", 9.0, "f"], ["Matunga", 10.2], ["Sion", 11.9], ["Kurla", 16.0, "f"],
        ["Vidyavihar", 17.2], ["Ghatkopar", 18.6, "f"], ["Vikhroli", 22.0], ["Kanjurmarg", 23.9], ["Bhandup", 25.6],
        ["Nahur", 27.1], ["Mulund", 28.9, "f"], ["Thane", 33.6, "f"], ["Kalwa", 35.4], ["Mumbra", 39.9], ["Diva", 42.4, "f"],
        ["Kopar", 46.3], ["Dombivli", 47.8, "f"], ["Thakurli", 49.1], ["Kalyan", 53.6, "f"],
        ["Shahad", 56.3], ["Ambivli", 58.4], ["Titwala", 64.4], ["Khadavli", 68.0], ["Vasind", 73.7], ["Asangaon", 80.8],
        ["Atgaon", 87.9], ["Thansit", 93.6], ["Khardi", 99.6], ["Umbermali", 108.0], ["Kasara", 120.6]
      ], [
        ["Kalyan", 53.6, "f"], ["Vithalwadi", 55.4], ["Ulhasnagar", 57.0], ["Ambernath", 60.0], ["Badlapur", 68.1],
        ["Vangani", 76.9], ["Shelu", 80.9], ["Neral", 86.4], ["Bhivpuri Road", 90.6], ["Karjat", 100.1], ["Palasdhari", 103.5],
        ["Kelavli", 107.1], ["Dolavli", 109.3], ["Lowjee", 112.6], ["Khopoli", 114.5]
      ]] },
    { id: "H", name: "Harbour Line", short: "Harbour", color: "#7c3aed", fast: false, ends: "CSMT ↔ Panvel, CSMT ↔ Goregaon",
      segs: [[
        ["CSMT", 0], ["Masjid", 1.3], ["Sandhurst Road", 2.1], ["Dockyard Road", 3.4], ["Reay Road", 4.6], ["Cotton Green", 5.6],
        ["Sewri", 6.9], ["Vadala Road", 8.6], ["GTB Nagar", 10.8], ["Chunabhatti", 12.0], ["Kurla", 14.9], ["Tilak Nagar", 16.0],
        ["Chembur", 17.2], ["Govandi", 19.3], ["Mankhurd", 20.7], ["Vashi", 26.0], ["Sanpada", 27.6], ["Juinagar", 29.3],
        ["Nerul", 31.1], ["Seawoods-Darave", 32.6], ["Belapur CBD", 34.5], ["Kharghar", 37.5], ["Mansarovar", 40.0],
        ["Khandeshwar", 42.0], ["Panvel", 48.9]
      ], [
        ["Vadala Road", 8.6], ["King's Circle", 10.4], ["Mahim Junction", 12.3], ["Bandra", 15.8], ["Khar Road", 17.1],
        ["Santacruz", 18.6], ["Vile Parle", 20.1], ["Andheri", 22.9], ["Jogeshwari", 24.7], ["Ram Mandir", 26.0], ["Goregaon", 27.6]
      ]] },
    { id: "T", name: "Trans-Harbour Line", short: "Trans-Harbour", color: "#0f766e", fast: false, ends: "Thane ↔ Vashi / Nerul / Panvel",
      segs: [[
        ["Thane", 0], ["Digha Gaon", 3.0], ["Airoli", 5.2], ["Rabale", 7.6], ["Ghansoli", 9.6], ["Kopar Khairane", 11.6],
        ["Turbhe", 14.2], ["Sanpada", 17.2], ["Vashi", 18.8]
      ], [
        ["Turbhe", 14.2], ["Juinagar", 17.6], ["Nerul", 19.4], ["Seawoods-Darave", 20.9], ["Belapur CBD", 22.8],
        ["Kharghar", 25.8], ["Mansarovar", 28.3], ["Khandeshwar", 30.3], ["Panvel", 37.2]
      ]] },
    { id: "U", name: "Uran Line", short: "Uran", color: "#b45309", fast: false, ends: "Nerul / Belapur ↔ Uran", outerFrom: "Nerul",
      segs: [[
        ["Nerul", 0], ["Seawoods-Darave", 1.5], ["Bamandongri", 6.0], ["Kharkopar", 8.0], ["Gavhan", 12.0], ["Ranjanpada", 15.0],
        ["Nhava Sheva", 18.0], ["Dronagiri", 22.5], ["Uran", 27.0]
      ]] }
  ];

  // Short local names people also type (search helps them find the station).
  const ALIASES = {
    "CSMT": "CST VT Chhatrapati Shivaji Maharaj Terminus Victoria Terminus छत्रपती शिवाजी महाराज टर्मिनस",
    "Churchgate": "चर्चगेट", "Dadar": "दादर", "Thane": "ठाणे", "Kalyan": "कल्याण", "Andheri": "अंधेरी", "Borivali": "Borivli बोरीवली",
    "Bandra": "वांद्रे बांद्रा", "Kurla": "कुर्ला", "Ghatkopar": "घाटकोपर", "Virar": "विरार", "Panvel": "पनवेल", "Vashi": "वाशी",
    "Dombivli": "डोंबिवली", "Mumbai Central": "Bombay Central मुंबई सेंट्रल", "Prabhadevi": "Elphinstone Road",
    "Vadala Road": "Wadala Road वडाळा", "GTB Nagar": "Guru Tegh Bahadur Nagar", "Seawoods-Darave": "Seawoods Darave",
    "Belapur CBD": "CBD Belapur", "Mahim Junction": "Mahim माहीम", "Mira Road": "मीरा रोड", "Bhayandar": "भाईंदर",
    "Nallasopara": "Nala Sopara नालासोपारा", "Vasai Road": "वसई", "Mulund": "मुलुंड", "Badlapur": "बदलापूर", "Karjat": "कर्जत",
    "Kasara": "कसारा", "Titwala": "टिटवाळा", "Ambernath": "अंबरनाथ", "Ulhasnagar": "उल्हासनगर", "Goregaon": "गोरेगाव",
    "Malad": "मालाड", "Kandivali": "कांदिवली", "Jogeshwari": "जोगेश्वरी", "Santacruz": "सांताक्रूझ", "Vile Parle": "विलेपार्ले",
    "Kanjurmarg": "Kanjur Marg", "Kopar Khairane": "Koparkhairane", "Diva": "दिवा", "Mumbra": "मुंब्रा", "Byculla": "भायखळा",
    "Chembur": "चेंबूर", "Kharghar": "खारघर", "Nerul": "नेरुळ", "Airoli": "ऐरोली"
  };

  // Approximate single-journey fares (₹) by distance. Second class: long-standing suburban slabs.
  // First class and AC: worked out from the station-to-station fares Railways announced for 5 May 2022
  // (reported unchanged in the July 2025 fare revision). Always check the exact fare in the UTS / RailOne app.
  const FARES = {
    second: [[10, 5], [20, 10], [45, 15], [70, 20], [100, 25], [130, 30]],
    first: [[10, 25], [15, 40], [25, 60], [35, 85], [45, 90], [55, 100], [70, 105]],
    ac: [[10, 35], [15, 50], [25, 70], [35, 95], [45, 100], [55, 105], [65, 115], [75, 120]]
  };

  // Usual gap between trains, in minutes, by line and time of day. A rough guide, not a timetable.
  // inner = busy city part, outer = beyond outerFrom (e.g. after Virar, Titwala or Badlapur).
  const GAPS = {
    W: { peak: [3, 5], day: [5, 8], late: [12, 20], outer: [30, 60] },
    C: { peak: [3, 5], day: [5, 8], late: [12, 20], outer: [20, 45] },
    H: { peak: [5, 8], day: [8, 12], late: [15, 25] },
    T: { peak: [10, 15], day: [15, 20], late: [20, 30] },
    U: { peak: [30, 60], day: [45, 90], late: [60, 120] }
  };

  const D = { LINES, ALIASES, FARES, GAPS };
  D.stations = function () {
    const m = new Map();
    for (const L of LINES) for (const s of L.segs) for (const [n] of s) { if (!m.has(n)) m.set(n, new Set()); m.get(n).add(L.id); }
    return m;
  };
  if (typeof module !== "undefined" && module.exports) module.exports = D; else root.QI_LOCAL = D;
})(typeof window !== "undefined" ? window : this);
