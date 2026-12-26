// Writing iCalendar (.ics) text, shared by the comment-deadline calendar (build-outputs.mjs) and the events calendar (events.mjs).
// Text values escape \ ; , and line breaks; a line longer than 75 bytes (74 here, to be safe) is folded onto continuation lines that start with a space.
export const icsEsc = t => String(t ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const halfPair = (s, n) => n > 0 && n < s.length && /[\ud800-\udbff]/.test(s[n - 1]) && /[\udc00-\udfff]/.test(s[n]); // cutting here would split one character (an emoji) into two broken halves
export const fold = l => { if (Buffer.byteLength(l) <= 74) return l; const parts = []; let s = l, first = true; while (Buffer.byteLength(s) > (first ? 74 : 73)) { let n = first ? 74 : 73; while (Buffer.byteLength(s.slice(0, n)) > (first ? 74 : 73)) n--; if (halfPair(s, n)) n--; parts.push(s.slice(0, n)); s = s.slice(n); first = false; } parts.push(s); return parts.join("\r\n "); };
