import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const roster = { Meena: 11, Ravi: 12, Sita: 10, Arjun: 14, Lakshmi: 13, Kiran: 11, Pooja: 12, Imran: 15, Anita: 9, Gopal: 14, Meenu: 10, Deepak: 13 };
const counts = [0, 1, 5, 10, 24, 39, 40];
const thrCounts = [0, 1, 2, 5, 10, 25, 50, 100];
const deltas = [-0.5, 0, 0.4, 1.5];
const heights = [40, 90, 100, 130];
const activities = ["Pre-school education", "Personal hygiene session", "No additional activity reported"];
const devanagari = value => String(value).replace(/\d/g, digit => "०१२३४५६७८९"[Number(digit)]);
const forms = {
  "en-IN": {
    center: open => `centre ${open ? "open" : "closed"}`,
    count: value => `${value} children attended`,
    meal: served => served ? "hot meal served" : "no meal served",
    thr: value => `${value} THR packs given`,
    activity: value => value,
    child: (name, weight, height) => `${name} weight ${weight} kg height ${height} cm`,
  },
  "hi-Latn": {
    center: open => `kendra ${open ? "khula tha" : "band tha"}`,
    count: value => `${value} bachche aaye`,
    meal: served => served ? "garam khana mila" : "khana nahi mila",
    thr: value => `${value} THR diya`,
    activity: value => value,
    child: (name, weight, height) => `${name} ka wajan ${weight} kilo lambai ${height} cm`,
  },
  "hi-IN": {
    center: open => `केंद्र ${open ? "खुला था" : "बंद था"}`,
    count: value => `${devanagari(value)} बच्चे आए`,
    meal: served => served ? "गरम खाना मिला" : "खाना नहीं मिला",
    thr: value => `${devanagari(value)} टीएचआर दिया`,
    activity: value => ({ "Pre-school education": "पूर्व-प्राथमिक शिक्षा", "Personal hygiene session": "व्यक्तिगत स्वच्छता", "No additional activity reported": "कोई गतिविधि नहीं" })[value],
    child: (name, weight, height) => `${name === "Meenu" ? "मीनू" : "मीना"} का वजन ${devanagari(weight)} किलो लंबाई ${devanagari(height)} सेमी`,
  },
};

const positive = [];
for (const [language, phrase] of Object.entries(forms)) {
  for (let i = 0; i < 120; i++) {
    const names = language === "hi-IN" ? ["Meena", "Meenu"] : Object.keys(roster);
    const name = names[i % names.length];
    const attendance = counts[i % counts.length];
    const thr = thrCounts[Math.floor(i / counts.length) % thrCounts.length];
    const weightKg = Number((roster[name] + deltas[Math.floor(i / 9) % deltas.length]).toFixed(1));
    const heightCm = heights[Math.floor(i / 4) % heights.length];
    const centreOpen = i % 2 === 0;
    const mealServed = i % 3 !== 0;
    const activity = activities[i % activities.length];
    const transcript = [
      phrase.center(centreOpen), phrase.count(attendance), phrase.meal(mealServed), phrase.thr(thr),
      phrase.activity(language === "hi-IN" ? activity : activity.toLowerCase()),
      phrase.child(name, language === "hi-IN" ? weightKg : weightKg.toFixed(1), heightCm),
    ].join(", ");
    positive.push({ id: `${language}-${String(i + 1).padStart(3, "0")}`, language, transcript, expected: { centreOpen, attendance, mealServed, thrCount: thr, activity, childName: name, weightKg, heightCm } });
  }
}

const englishNumbers = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
  "twenty", "twenty one", "twenty two", "twenty three", "twenty four", "twenty five", "twenty six", "twenty seven", "twenty eight", "twenty nine",
  "thirty", "thirty one", "thirty two", "thirty three", "thirty four", "thirty five", "thirty six", "thirty seven", "thirty eight", "thirty nine",
  "forty", "forty one", "forty two", "forty three", "forty four", "forty five", "forty six", "forty seven", "forty eight", "forty nine",
  "fifty", "fifty one", "fifty two", "fifty three", "fifty four", "fifty five", "fifty six", "fifty seven", "fifty eight", "fifty nine", "sixty",
];
const hindiNumbers = "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सतावन अट्ठावन उनसठ साठ".split(" ");
const numberWords = [
  ...englishNumbers.map((word, attendance) => ({ transcript: `${word} children attended`, attendance })),
  ...hindiNumbers.map((word, attendance) => ({ transcript: `${word} बच्चे आए`, attendance })),
];

const invalid = [
  { id: "empty", transcript: "", kind: "missing" },
  { id: "noise-only", transcript: "uh um … 🎙️", kind: "missing" },
  { id: "markup-like", transcript: "<script>alert(1)</script>", kind: "missing" },
  { id: "sql-like", transcript: "DROP TABLE daily_entries; --", kind: "missing" },
  { id: "unknown-child", transcript: "Rohan weight 12 kg", warning: { type: "unknown-name", field: "growthEntries" } },
  { id: "attendance-outlier", transcript: "41 children attended", warning: { type: "outlier", field: "attendance" } },
  { id: "attendance-max", transcript: "500 children attended", warning: { type: "outlier", field: "attendance" } },
  { id: "attendance-invalid", transcript: "501 children attended", warning: { type: "invalid", field: "attendance" } },
  { id: "thr-invalid", transcript: "101 THR packs given", warning: { type: "invalid", field: "thrCount" } },
  { id: "weight-outlier", transcript: "Meena weight 500 kg", warning: { type: "outlier", field: "weightKg" } },
  { id: "weight-invalid", transcript: "Meena weight 501 kg", warning: { type: "invalid", field: "weightKg" } },
  { id: "height-low", transcript: "Meena weight 11 kg height 39 cm", warning: { type: "outlier", field: "heightCm" } },
  { id: "height-high", transcript: "Meena weight 11 kg height 131 cm", warning: { type: "outlier", field: "heightCm" } },
  { id: "negative-weight", transcript: "Meena weight -1 kg", kind: "missing" },
  { id: "partial-fields", transcript: "centre open, 4 children attended", kind: "missing" },
  { id: "number-word-inside-none", transcript: "none children attended", kind: "missing" },
  { id: "negative-attendance", transcript: "-1 children attended", warning: { type: "invalid", field: "attendance" } },
  { id: "negative-weight", transcript: "Meena weight -1 kg", warning: { type: "invalid", field: "weightKg" } },
];
const mealVariants = [
  { transcript: "hot meal served", mealServed: true },
  { transcript: "meal served", mealServed: true },
  { transcript: "गरम खाना मिला", mealServed: true },
  { transcript: "गर्म खाना मिला", mealServed: true },
  { transcript: "no meal served", mealServed: false },
  { transcript: "meal nahi mila", mealServed: false },
  { transcript: "खाना नहीं मिला", mealServed: false },
  { transcript: "खाना नही मिला", mealServed: false },
  { transcript: "meal not served", mealServed: false },
];
const corrections = [
  { transcript: "Nahi, Meena 11 point 8", expected: 11.8 },
  { transcript: "Meena 11.8", expected: 11.8 },
  { transcript: "Meena weight 11.8 kg", expected: 11.8 },
  { transcript: "Meena weight 11,8 kg", expected: 11.8 },
  { transcript: "Meena 0 kg", expected: 0 },
  { transcript: "Meena -1 kg", expected: null },
  { transcript: "Meena weight -1 kg", expected: null },
  { transcript: "Meena 501 kilo", expected: null },
  { transcript: "noise only", expected: null },
];
const noiseParts = [" ", "?", "!", "…", "🎙️", "क", "ক্ষ", "ம", "క", "א", "\u0000", "<tag>", "--", "\\", "1.2", "नही", "none"];
let fuzzState = 0x5eed1234;
const fuzz = Array.from({ length: 128 }, (_, i) => {
  let transcript = "";
  for (let n = 0; n < (i % 7) + 1; n++) {
    fuzzState = (fuzzState * 1664525 + 1013904223) >>> 0;
    transcript += noiseParts[fuzzState % noiseParts.length];
  }
  return { id: `fuzz-${String(i + 1).padStart(3, "0")}`, transcript };
});
fuzz.push({ id: "long-noise", transcript: "noise, 🎙️ । ".repeat(1000) });

const languageTranscripts = [
  ...Array.from({ length: 20 }, (_, i) => ({ language: "hi-IN", transcript: ["केंद्र खुला था", "मीना का वजन ११ किलो", "आज खाना मिला"][i % 3] + (i % 2 ? "।" : ""), expected: "hi-IN" })),
  ...Array.from({ length: 20 }, (_, i) => ({ language: "bn-IN", transcript: ["আজ কেন্দ্র খোলা ছিল", "শিশুরা খাবার পেয়েছে", "কেন্দ্র আজ বন্ধ ছিল"][i % 3] + (i % 2 ? "।" : ""), expected: "bn-IN" })),
  ...Array.from({ length: 20 }, (_, i) => ({ language: "ta-IN", transcript: ["மையம் திறந்தது", "குழந்தைகள் உணவு பெற்றனர்", "மையம் இன்று மூடப்பட்டது"][i % 3] + (i % 2 ? "।" : ""), expected: "ta-IN" })),
  ...Array.from({ length: 20 }, (_, i) => ({ language: "te-IN", transcript: ["కేంద్రం తెరిచి ఉంది", "పిల్లలకు భోజనం ఇచ్చారు", "కేంద్రం మూసివేశారు"][i % 3] + (i % 2 ? "।" : ""), expected: "te-IN" })),
  ...Array.from({ length: 20 }, (_, i) => ({ language: "en-IN", transcript: ["The centre is open today", "Children received the meal", "Meena weight is 11 kilos"][i % 3], expected: "en-IN" })),
  { language: "unknown", transcript: "12345", expected: null },
  { language: "latin-hindi", transcript: "Aaj kendra khula tha", expected: "hi-IN" },
];

const data = { info: { synthetic: true, note: "Fictional test records only. No real beneficiaries or personal data.", positiveEntryCount: positive.length, numberWordCount: numberWords.length, invalidCaseCount: invalid.length, mealVariantCount: mealVariants.length, correctionCaseCount: corrections.length, fuzzCaseCount: fuzz.length, languageCaseCount: languageTranscripts.length }, positive, numberWords, invalid, mealVariants, corrections, fuzz, languageTranscripts };
await mkdir(root, { recursive: true });
await writeFile(resolve(root, "feature-corpus.json"), `${JSON.stringify(data, null, 2)}\n`, "utf8");
console.log(JSON.stringify(data.info));
