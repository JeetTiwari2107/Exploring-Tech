export function speak(text,language){
  if(!("speechSynthesis" in window)||typeof SpeechSynthesisUtterance==="undefined")return false;
  const voices=window.speechSynthesis.getVoices();
  const hasIndicScript=/[\u0900-\u0d7f]/.test(String(text||""));
  const targetLang=!hasIndicScript&&!String(language||"").toLowerCase().startsWith("en")?"en-IN":language;
  const findVoice=lang=>voices.find(item=>item.lang.toLowerCase()===lang.toLowerCase())||
    voices.find(item=>item.lang.toLowerCase().startsWith(lang.slice(0,2).toLowerCase()+"-"));
  const voice=findVoice(targetLang)||(targetLang!==language?findVoice(language):null);
  if(!voice)return false;
  window.speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(text);utterance.lang=voice.lang||targetLang;utterance.voice=voice;utterance.rate=0.92;
  window.speechSynthesis.speak(utterance);return true;
}

const LANGUAGE_CODES = new Map([["hi","hi-IN"],["en","en-IN"],["bn","bn-IN"],["ta","ta-IN"],["te","te-IN"]]);
export function preferredSpeechLanguage(browserLanguage = globalThis.navigator?.language || "en-IN") {
  const base = String(browserLanguage).toLowerCase().split("-")[0];
  return LANGUAGE_CODES.get(base) || "en-IN";
}

export function detectTranscriptLanguage(transcript) {
  const text = String(transcript || "");
  const scripts = [
    ["hi-IN", /[\u0900-\u097f]/gu], ["bn-IN", /[\u0980-\u09ff]/gu],
    ["ta-IN", /[\u0b80-\u0bff]/gu], ["te-IN", /[\u0c00-\u0c7f]/gu],
  ];
  for (const [language, pattern] of scripts) if ([...text.matchAll(pattern)].length >= 2) return language;
  if (/\b(aaj|kendra|bachche|bacche|wajan|vajan|khana|haan|nahi)\b/i.test(text)) return "hi-IN";
  if (/[a-z]{2}/i.test(text)) return "en-IN";
  return null;
}
