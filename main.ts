import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Log secret redactor: masks API keys, email addresses and card numbers,
// in that order, leaving every other byte untouched.
//
// The text is handled as latin1 (one byte per character): every character
// the three patterns name is ASCII, and a non-ASCII byte is never a word
// character or part of a match, so byte classes decide matches exactly as
// the equivalent regular expressions would on the decoded UTF-8 text.

const KEY_RE = /(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g;
const CARD_RE = /\b(?:\d{4}[- ]?){3}\d{4}\b/g;
// Domain part of an email, anchored at the '@' by the sticky flag.
const DOMAIN_RE = /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/y;

// Byte classes: LOC = email local part [A-Za-z0-9._%+-],
// DOM = email domain [A-Za-z0-9.-]
const LOC = new Uint8Array(256);
const DOM = new Uint8Array(256);
for (let c = 48; c <= 57; c++) { LOC[c] = 1; DOM[c] = 1; }
for (let c = 65; c <= 90; c++) { LOC[c] = 1; DOM[c] = 1; }
for (let c = 97; c <= 122; c++) { LOC[c] = 1; DOM[c] = 1; }
LOC[46] = 1; LOC[95] = 1; LOC[37] = 1; LOC[43] = 1; LOC[45] = 1;
DOM[46] = 1; DOM[45] = 1;

// Emails: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g -> [EMAIL]
// Anchored on '@': the sticky domain pattern decides, for this '@', the
// same domain end the full pattern would (its backtracking settles on
// the rightmost dot followed by at least two letters). The match then
// starts at the beginning of the local-part run ending at the '@',
// clamped at the end of the previous match, exactly where the full
// pattern's leftmost search would start it. If either side fails, no
// match can use this '@', so the search moves past it.
function passEmails(s) {
  const parts = [];
  let resume = 0; // end of the last match; the search restarts here
  let prev = 0; // start of the not-yet-copied segment
  let searchFrom = 0;
  let a;
  while ((a = s.indexOf('@', searchFrom)) >= 0) {
    // A match needs a local-part byte before the '@' (at or after
    // resume) and a domain byte after it; skip the pattern otherwise.
    if (a === resume || !LOC[s.charCodeAt(a - 1)] || !DOM[s.charCodeAt(a + 1)]) { searchFrom = a + 1; continue; }
    DOMAIN_RE.lastIndex = a;
    const m = DOMAIN_RE.exec(s);
    if (m === null) { searchFrom = a + 1; continue; }
    let st = a - 1;
    while (st >= resume && LOC[s.charCodeAt(st)]) st--;
    st++;
    if (st === a) { searchFrom = a + 1; continue; }
    const end = a + m[0].length;
    parts.push(s.slice(prev, st), '[EMAIL]');
    prev = end;
    resume = end;
    searchFrom = end;
  }
  parts.push(s.slice(prev));
  return parts.join('');
}

function redact(buf) {
  const s = buf.toString('latin1').replace(KEY_RE, '[KEY]');
  return Buffer.from(passEmails(s).replace(CARD_RE, '[CARD]'), 'latin1');
}

//__IO__
const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inDir);
let inName = '';
for (let k = 0; k < names.length; k++) {
  if (names[k].endsWith('.in')) { inName = names[k]; break; }
}
const data = readFileSync(inDir + '/' + inName);
writeFileSync(outDir + '/' + inName.slice(0, -3) + '.out', redact(data));
