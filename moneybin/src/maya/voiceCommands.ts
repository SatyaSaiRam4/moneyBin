/**
 * Spoken control words (en / te / hi, native script and English letters). Only whole short utterances
 * count ("stop", "ok stop it", "చాలు"), so "stop paying Ravi" or "cancel my bill reminder" go to Maya's
 * brain instead of silencing her.
 */
export type VoiceCommand = 'stop' | 'cancel' | 'wait' | 'repeat';

const STOP = [
  'stop', 'enough', 'thanks', 'thank you', 'thank u', 'bye', 'goodbye', 'that is all', 'thats all', 'no thanks',
  'bas', 'bas karo', 'bas itna', 'shukriya', 'dhanyavad', 'chalu', 'chalu', 'chalu le',
  'ఆపు', 'ఆపండి', 'చాలు', 'థాంక్స్', 'ధన్యవాదాలు', 'సరే చాలు',
  'बस', 'बस करो', 'रुको', 'रुकिए', 'धन्यवाद', 'शुक्रिया', 'बंद करो',
  'apu', 'apandi', 'chalu', 'thanks maya',
];
const CANCEL = [
  'cancel', 'cancel it', 'never mind', 'nevermind', 'forget it', 'dont', 'do not', 'no dont',
  'cancel karo', 'rehne do', 'mat karo',
  'రద్దు', 'రద్దు చేయి', 'వద్దు', 'cancel cheyyi', 'vaddu',
  'रद्द', 'रद्द करो', 'छोड़ो', 'रहने दो',
];
const WAIT = [
  'wait', 'hold on', 'one second', 'one minute', 'just a moment', 'pause',
  'ruko', 'ek minute', 'ek second', 'ruk jao',
  'ఆగు', 'ఆగండి', 'ఒక్క నిమిషం', 'agandi', 'okka nimisham',
  'रुक जाओ', 'एक मिनट', 'ठहरो',
];
const REPEAT = [
  'repeat', 'repeat that', 'say that again', 'say again', 'again', 'once more', 'what', 'come again', 'pardon',
  'dobara', 'phir se', 'dobara bolo', 'phir se bolo', 'kya',
  'మళ్ళీ చెప్పు', 'మళ్లీ చెప్పు', 'మళ్ళీ', 'malli cheppu', 'malli',
  'फिर से', 'दोबारा', 'फिर से बोलो', 'दोबारा बोलो',
];

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,!?;:'’"“”()\-–—_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FILLER = new Set(['ok', 'okay', 'maya', 'hey', 'please', 'ji', 'ra', 'plz', 'oh', 'ah', 'it', 'that', 'now', 'sorry']);

function strip(s: string): string {
  return s
    .split(' ')
    .filter(w => !FILLER.has(w))
    .join(' ');
}

const table: [VoiceCommand, Set<string>][] = [
  ['cancel', new Set(CANCEL.map(norm))],
  ['stop', new Set(STOP.map(norm))],
  ['wait', new Set(WAIT.map(norm))],
  ['repeat', new Set(REPEAT.map(norm))],
];

/** The control word the user said, or null (then it is a normal sentence). */
export function voiceCommand(text: string): VoiceCommand | null {
  const n = norm(text);
  if (!n || n.split(' ').length > 5) {
    return null;
  }
  const s = strip(n) || n;
  for (const [cmd, set] of table) {
    if (set.has(n) || set.has(s)) {
      return cmd;
    }
  }
  return null;
}

/** A short "yes" / "no" for the active confirmation card (en / te / hi). */
export function yesNo(text: string): 'yes' | 'no' | null {
  const n = strip(norm(text));
  if (
    /^(yes|yeah|yep|yup|sure|confirm|correct|right|save|save it|do it|haan|ha|haa|han|ji haan|theek hai|sahi|avunu|avnu|sare|sari|ఔను|అవును|సరే|సరి|हाँ|हां|जी हाँ|ठीक है|सही)$/.test(
      n,
    )
  ) {
    return 'yes';
  }
  if (/^(no|nope|nah|nahi|nahin|kaadu|kadu|vaddu|లేదు|కాదు|వద్దు|नहीं|ना|नही)$/.test(n)) {
    return 'no';
  }
  return null;
}

/** True when the words are (mostly) what Maya herself just said: her own voice picked up by the mic. */
export function isEcho(heard: string, lastReply: string): boolean {
  const h = norm(heard).split(' ').filter(Boolean);
  if (h.length < 3 || !lastReply) {
    return false;
  }
  const r = new Set(norm(lastReply).split(' '));
  const hit = h.filter(w => r.has(w)).length;
  return hit / h.length >= 0.8;
}
