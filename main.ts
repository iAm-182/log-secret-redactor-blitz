import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Log secret redactor: masks API keys, email addresses and card numbers,
// in that order, leaving every other byte untouched.
//
// The text is handled as latin1 (one byte per character): every character
// the three patterns name is ASCII, and a non-ASCII byte is never a word
// character or part of a match, so byte classes decide matches exactly as
// the equivalent regular expressions would on the decoded UTF-8 text.

const KEY_RE = /(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g;
const CARD_RE = /\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g;

// Byte classes for the email scan.
const LOC = new Uint8Array(256); // local part [A-Za-z0-9._%+-]
// Domain bytes: 0 = not in [A-Za-z0-9.-], 1 = digit or '-', 2 = letter, 3 = '.'
const DOM = new Uint8Array(256);
for (let c = 48; c <= 57; c++) { LOC[c] = 1; DOM[c] = 1; }
for (let c = 65; c <= 90; c++) { LOC[c] = 1; DOM[c] = 2; }
for (let c = 97; c <= 122; c++) { LOC[c] = 1; DOM[c] = 2; }
LOC[46] = 1; LOC[95] = 1; LOC[37] = 1; LOC[43] = 1; LOC[45] = 1;
DOM[45] = 1; DOM[46] = 3;

// Emails: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g -> [EMAIL]
// Anchored on '@': expand left over the local-part run, then scan the
// domain run once. The domain part backtracks to the rightmost dot that
// is followed by at least two letters (and has a domain byte before it);
// the match ends at the end of that letter run. After a match the search
// resumes at its end, so the local expansion never crosses it.
function passEmails(s) {
  const n = s.length;
  const loc = LOC;
  const dom = DOM;
  const parts = [];
  let resume = 0; // end of the last match; the search restarts here
  let prev = 0; // start of the not-yet-copied segment
  let searchFrom = 0;
  let a;
  while ((a = s.indexOf('@', searchFrom)) >= 0) {
    let st = a - 1;
    while (st >= resume && loc[s.charCodeAt(st)]) st--;
    st++;
    if (st === a) { searchFrom = a + 1; continue; }
    let p = a + 1;
    let candEnd = -1;
    let curDot = -1;
    let letters = 0;
    while (p < n) {
      const d = dom[s.charCodeAt(p)];
      if (d === 0) break;
      if (d === 3) { // '.'
        curDot = p;
        letters = 0;
      } else if (d === 2) { // letter
        letters++;
        if (letters >= 2 && curDot > a + 1) candEnd = p + 1;
      } else { // digit or '-': later letters no longer follow the dot
        letters = 0;
        curDot = -1;
      }
      p++;
    }
    if (candEnd < 0) { searchFrom = a + 1; continue; }
    parts.push(s.slice(prev, st), '[EMAIL]');
    prev = candEnd;
    resume = candEnd;
    searchFrom = candEnd;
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
