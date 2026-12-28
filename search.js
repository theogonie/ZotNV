/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* Pure text and search helpers, shared with the dependency-free tests: nothing
 * here touches Zotero or a window. A note becomes an "entry" (entry()) and the
 * text of the search field a query (parseQuery()); search() lists the entries
 * a query matches, best first; title(), excerpt() and ranges() say what to
 * highlight; the rest serves the tags offered while typing and the [[links]]
 * between notes. Texts are compared in a "search form" (fold()): lower case,
 * no accents, the punctuation a keyboard types. Used by store.js, explorer.js,
 * highlight.js and markdown.js as NoteSearch. */
var NoteSearch = (() => {
  // Combining marks, which folding takes off; and what tells, at little cost,
  // that a text has anything to fold besides its capitals.
  const MARKS = /\p{M}+/gu;
  const NON_ASCII = /[^\x00-\x7f]/;

  // Characters whose search form is not their compatibility decomposition.
  // Typographic quotes, dashes and spaces fold to what a keyboard types, so
  // that "l'insupportable" finds "l’insupportable".
  const SPECIAL = new Map(Object.entries({
    "œ": "oe", "Œ": "oe", "æ": "ae", "Æ": "ae", "ß": "ss", "ẞ": "ss",
    "ø": "o", "Ø": "o", "ł": "l", "Ł": "l", "đ": "d", "Đ": "d", "ð": "d", "Ð": "d", "þ": "th", "Þ": "th",
    "’": "'", "‘": "'", "ʼ": "'", "‛": "'", "′": "'", "´": "'",
    "“": "\"", "”": "\"", "„": "\"", "‟": "\"", "«": "\"", "»": "\"", "″": "\"",
    "‐": "-", "‑": "-", "‒": "-", "–": "-", "—": "-", "―": "-", "−": "-",
    "\u00a0": " ", "\u2007": " ", "\u2009": " ", "\u200a": " ", "\u202f": " ", "\u3000": " ",
    // The final sigma is the same letter: ΟΔΟΣ is οδος.
    "ς": "σ"
  }));
  // Every character that stands for a quotation mark in the search field.
  const QUOTES = "\"" + [...SPECIAL].filter(([, to]) => to === "\"").map(([from]) => from).join("");
  // One piece of the search text: an operator at the start of a word (- leaves
  // out, # asks for a tag, -# leaves a tag out), then a word or a "quoted phrase".
  const TOKEN = new RegExp(`(?:(?<![^\\s])(-#|-|#))?(?:[${QUOTES}]([^${QUOTES}]*)[${QUOTES}]?|([^\\s${QUOTES}]+))`, "gu");
  // A date filter: > since, < before, = during; a year, a month or a day
  // (2026, 2026-11, 2026-11-05), or an age counted back from now (7j, 2w).
  const DATE = /^([<>=])(?:(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?|(\d{1,4})([jdswmay]))$/i;
  // The length in days of each unit of an age: jours or days, semaines or
  // weeks, months of 30 days, années or years.
  const DAYS = { j: 1, d: 1, s: 7, w: 7, m: 30, a: 365, y: 365 };
  // [[Title]], a link to the note of that title.
  const LINK = /\[\[([^\[\]\n]+)\]\]/g;
  // A character reference: &name;, &#233; or &#xE9;.
  const ENTITY = /&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g;
  // Tags that start or end a line of text, and those that only part two words.
  const BREAKS = new Set(("br hr p div h1 h2 h3 h4 h5 h6 li ul ol blockquote pre tr table dt dd section article figure "
    + "figcaption").split(" "));
  const CELLS = new Set(["td", "th"]);

  // The name of a tag in lower case: "p" for <p class="x"> as for </p>.
  function tagName(tag) {
    let start = tag.charCodeAt(1) === 47 ? 2 : 1, end = start;
    for (; end < tag.length; end++) {
      let code = tag.charCodeAt(end) | 32;
      if (!((code >= 97 && code <= 122) || (code >= 48 && code <= 57))) break;
    }
    return tag.slice(start, end).toLowerCase();
  }

  // The markup of a note is taken out by the four functions below. Each
  // gives what an expression would, and is written so that the time it
  // takes stays in proportion to the length of the note whatever the note
  // holds. An expression alone starts over from each "<" that nothing
  // closes, and reads to the end of the text each time: on a long note of
  // broken markup (a quotation mark left open in every tag, say) that took
  // seconds, then minutes, each time the notes were read.

  // Nothing that ends with `mark` can be found after the last `mark` of a
  // text: `work` is given the text up to there, and what follows is left as
  // it is. In what `work` is given, a search for `mark` does not run on to
  // the end for nothing.
  function upToLast(text, mark, work) {
    let last = text.lastIndexOf(mark);
    if (last < 0) return text;
    let end = last + mark.length;
    return work(text.slice(0, end)) + text.slice(end);
  }

  // Style sheets and scripts are no text of the note: each goes with what
  // it holds, and leaves a space. As replace() would with
  // /<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, except that once one
  // of the two is found with nothing to close it, no later one of the same
  // name is looked for: nothing closes it either.
  function dropBlocks(html) {
    let opening = /<(style|script)\b[^>]*>/gi, closing = { style: /<\/style\s*>/gi, script: /<\/script\s*>/gi };
    // The names still looked for.
    let names = ["style", "script"];
    let out = "", copied = 0;
    for (let match; (match = opening.exec(html)); ) {
      let name = match[1].toLowerCase(), close = closing[name];
      close.lastIndex = opening.lastIndex;
      if (!close.exec(html)) {
        // Not an element. Only the other name is looked for from here on,
        // and one of that name may start inside what was just read.
        names = names.filter(other => other !== name);
        if (!names.length) break;
        opening = new RegExp(`<(${names[0]})\\b[^>]*>`, "gi");
        opening.lastIndex = match.index + 1;
        continue;
      }
      out += html.slice(copied, match.index) + " ";
      copied = opening.lastIndex = close.lastIndex;
    }
    return copied ? out + html.slice(copied) : html;
  }

  // Replaces every tag of a text by what replace(tag) gives. A tag runs from
  // "<" to the first ">" that is not inside a quoted attribute value, as
  // with /<[^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>/g. The text is read one
  // character at a time, in one of three states: outside quotation marks
  // (1), inside "…" (2), inside '…' (4). A "<" that nothing closes is left
  // where it is, and the reading starts again from the next one.
  function replaceTags(html, replace) {
    let length = html.length, out = "", copied = 0;
    // For each place, the states in which a reading has passed it. A reading
    // that comes to a place already passed in the same state can only end as
    // the earlier one did, with nothing found, and stops there: no place is
    // read more than three times. The table is only made once a "<" was
    // found that nothing closes, which sound markup never has.
    let passed = null;
    for (let start = html.indexOf("<"); start >= 0; start = html.indexOf("<", start + 1)) {
      let state = 1, end = -1;
      for (let at = start + 1; at < length; at++) {
        if (passed) {
          if (passed[at] & state) break;
          passed[at] |= state;
        }
        let code = html.charCodeAt(at);
        if (state === 1) {
          // ">" closes the tag; a quotation mark opens a value.
          if (code === 62) {
            end = at + 1;
            break;
          }
          if (code === 34) state = 2;
          else if (code === 39) state = 4;
        }
        // The same mark closes the value.
        else if (code === (state === 2 ? 34 : 39)) state = 1;
      }
      if (end < 0) {
        passed ??= new Uint8Array(length);
        continue;
      }
      out += html.slice(copied, start) + replace(html.slice(start, end));
      copied = end;
      start = end - 1;
    }
    return copied ? out + html.slice(copied) : html;
  }

  // What a tag leaves in the text: the end of a line, a space, or nothing.
  function tagText(tag) {
    let name = tagName(tag);
    return BREAKS.has(name) ? "\n" : CELLS.has(name) ? " " : "";
  }
  // The search form of single characters, remembered: the same few hundred
  // come back in every note.
  const foldCache = new Map();

  // The search form of one character, which may be several ("œ" gives "oe")
  // or none (a combining accent).
  function foldChar(ch) {
    let folded = foldCache.get(ch);
    if (folded !== undefined) return folded;
    folded = SPECIAL.get(ch);
    if (folded === undefined) {
      folded = ch.normalize("NFKD").replace(MARKS, "").toLowerCase().normalize("NFKD").replace(MARKS, "");
    }
    if (foldCache.size < 20000) foldCache.set(ch, folded);
    return folded;
  }

  // Width in UTF-16 units of the character starting at index.
  function charSize(text, index) {
    let code = text.charCodeAt(index);
    if (code < 0xd800 || code > 0xdbff || index + 1 >= text.length) return 1;
    let next = text.charCodeAt(index + 1);
    return next >= 0xdc00 && next <= 0xdfff ? 2 : 1;
  }

  // The named character references a note may hold: those of Latin-1, listed
  // in the order of their codes from 160 on, then the others in common use.
  const LATIN1 = ("nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn "
    + "sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc "
    + "Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute "
    + "Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml "
    + "aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde "
    + "ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml").split(" ");
  const ENTITIES = new Map(LATIN1.map((name, index) => [name, 160 + index]));
  for (let [name, code] of Object.entries({
    amp: 38, lt: 60, gt: 62, quot: 34, apos: 39, OElig: 338, oelig: 339, Scaron: 352, scaron: 353, Yuml: 376,
    circ: 710, tilde: 732, ensp: 8194, emsp: 8195, thinsp: 8201, zwnj: 8204, zwj: 8205, ndash: 8211, mdash: 8212,
    lsquo: 8216, rsquo: 8217, sbquo: 8218, ldquo: 8220, rdquo: 8221, bdquo: 8222, dagger: 8224, Dagger: 8225,
    bull: 8226, hellip: 8230, permil: 8240, prime: 8242, Prime: 8243, lsaquo: 8249, rsaquo: 8250, euro: 8364,
    trade: 8482, larr: 8592, uarr: 8593, rarr: 8594, darr: 8595, harr: 8596, minus: 8722, infin: 8734,
    asymp: 8776, ne: 8800, le: 8804, ge: 8805
  })) ENTITIES.set(name, code);

  // The character a reference stands for. A reference that names nothing
  // known, or no character at all, is left as it is written.
  function decodeEntity(match, body) {
    let code;
    if (body[0] === "#") {
      code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    }
    else code = ENTITIES.get(body);
    if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match;
    return String.fromCodePoint(code);
  }

  // Ranges put in order, those that touch or overlap made one, and the
  // empty ones left out.
  function mergeRanges(ranges) {
    ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let merged = [];
    for (let [start, end] of ranges) {
      if (end <= start) continue;
      let last = merged[merged.length - 1];
      if (last && start <= last[1]) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
    }
    return merged;
  }

  // First index of map whose value is >= target (map is non-decreasing).
  function lowerBound(map, target) {
    let low = 0, high = map.length;
    while (low < high) {
      let middle = (low + high) >> 1;
      if (map[middle] < target) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  // Index in text of the character that produced unit `target` of fold(text).
  // Walks the text instead of keeping a map of it, which for a long note
  // would cost several times the note's own size.
  function unfoldIndex(text, target) {
    let folded = 0;
    for (let index = 0; index < text.length;) {
      let size = 1, length = 1;
      if (text.charCodeAt(index) >= 128) {
        size = charSize(text, index);
        length = foldChar(size === 1 ? text[index] : text.substr(index, size)).length;
      }
      if (folded + length > target) return index;
      folded += length;
      index += size;
    }
    return text.length;
  }

  // The date filter that a word of the search stands for, or null when it
  // is not one: { from }, { to } or both, in epoch milliseconds, from
  // included and to excluded. now: the time that ages are counted back from.
  function dateFilter(word, now) {
    let match = DATE.exec(word);
    if (!match) return null;
    let sign = match[1];
    if (match[5]) {
      // An age has no "during": =7j is ordinary text.
      if (sign === "=") return null;
      let limit = now - Number(match[5]) * DAYS[match[6].toLowerCase()] * 86400000;
      return sign === ">" ? { from: limit } : { to: limit };
    }
    let year = Number(match[2]), month = match[3] ? Number(match[3]) : 0, day = match[4] ? Number(match[4]) : 0;
    if ((match[3] && (month < 1 || month > 12)) || (match[4] && (day < 1 || day > 31))) return null;
    // Local time, as the dates of the list are shown.
    let start = new Date(year, month ? month - 1 : 0, day || 1).getTime();
    let end = day ? new Date(year, month - 1, day + 1).getTime()
      : month ? new Date(year, month, 1).getTime() : new Date(year + 1, 0, 1).getTime();
    return sign === ">" ? { from: start } : sign === "<" ? { to: start } : { from: start, to: end };
  }

  // ---- Near matches ---------------------------------------------------------

  // How many typing mistakes a term of this length may hold. None in a short
  // word, where one mistake makes another word.
  function tolerance(term) {
    let length = term.length;
    return length < 5 || length > 31 ? 0 : length < 9 ? 1 : 2;
  }

  // What the near search needs to know of a term, remembered for the few
  // terms of the search in hand: for each character, the places it holds in
  // the term, one bit each; how many mistakes are allowed; and the term with
  // each pair of neighbouring letters exchanged.
  const patterns = new Map();

  // That knowledge for one term, worked out the first time it is asked for.
  function pattern(term) {
    let known = patterns.get(term);
    if (known) return known;
    let ascii = new Int32Array(128), others = null;
    for (let index = 0; index < term.length; index++) {
      let code = term.charCodeAt(index), bit = 1 << index;
      if (code < 128) ascii[code] |= bit;
      else (others ||= new Map()).set(code, (others.get(code) | 0) | bit);
    }
    let errors = tolerance(term), swapped = [];
    // The term with two neighbouring letters exchanged, the commonest slip.
    for (let index = 1; errors && index + 1 < term.length; index++) {
      if (term[index] !== term[index + 1]) {
        swapped.push(term.slice(0, index) + term[index + 1] + term[index] + term.slice(index + 2));
      }
    }
    known = { term, ascii, others, last: 1 << (term.length - 1), errors, swapped };
    if (patterns.size > 200) patterns.clear();
    patterns.set(term, known);
    return known;
  }

  // End of the first passage of text, from an offset on, that is the term but
  // for a few letters added, missing or changed; -1 when there is none. The
  // first letter must be right. (Wu and Manber's bit-parallel search.)
  function nearEnd(text, { ascii, others, last, errors }, from = 0) {
    let r0 = 0, r1 = 0, r2 = 0;
    for (let index = from; index < text.length; index++) {
      let code = text.charCodeAt(index);
      let mask = code < 128 ? ascii[code] : others ? others.get(code) | 0 : 0;
      let p0 = r0, p1 = r1;
      r0 = ((r0 << 1) | 1) & mask;
      if (errors > 0) {
        r1 = (((r1 << 1) | 1) & mask) | p0 | (p0 << 1) | (r0 << 1);
        if (errors > 1) r2 = (((r2 << 1) | 1) & mask) | p1 | (p1 << 1) | (r1 << 1);
      }
      if ((errors > 1 ? r2 : errors ? r1 : r0) & last) return index + 1;
    }
    return -1;
  }

  // How many letters must be added, taken away or changed to make one text
  // of the other.
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (unused, index) => index);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        let above = row[j];
        row[j] = Math.min(above + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
        diagonal = above;
      }
    }
    return row[b.length];
  }

  // Where the near match that ends at `end` begins.
  function nearStart(text, { term, errors }, end) {
    let best = Math.max(0, end - term.length), least = Infinity;
    for (let start = Math.max(0, end - term.length - errors); start <= end - term.length + errors && start < end; start++) {
      if (text[start] !== term[0]) continue;
      let cost = distance(term, text.slice(start, end));
      if (cost < least) [best, least] = [start, cost];
    }
    return best;
  }

  // Whether the text holds the term, a slip of the fingers allowed.
  function near(text, term) {
    if (text.includes(term)) return true;
    let known = pattern(term);
    if (!known.errors) return false;
    for (let variant of known.swapped) if (text.includes(variant)) return true;
    return nearEnd(text, known) >= 0;
  }

  // Every place, from an offset on, where the term is found: [start, end) pairs.
  function occurrences(text, term, from, fuzzy) {
    let found = [];
    let exact = value => {
      for (let at = text.indexOf(value, from); at >= 0; at = text.indexOf(value, at + 1)) found.push([at, at + value.length]);
    };
    exact(term);
    let known = fuzzy ? pattern(term) : null;
    if (!known?.errors) return found;
    known.swapped.forEach(exact);
    for (let end = nearEnd(text, known, from); end >= 0; end = nearEnd(text, known, end)) {
      // The search stops at the first end that will do; a letter or two
      // further on the match may be closer, and then covers the whole word.
      let best = null;
      for (let stop = end; stop <= Math.min(text.length, end + known.errors); stop++) {
        let start = nearStart(text, known, stop), cost = distance(known.term, text.slice(start, stop));
        if (!best || cost < best.cost) best = { start, stop, cost };
      }
      found.push([best.start, best.stop]);
      end = best.stop;
    }
    return found;
  }

  // A cut at index would split a surrogate pair: move it after the pair.
  function boundary(text, index) {
    if (index <= 0 || index >= text.length) return Math.max(0, Math.min(text.length, index));
    let code = text.charCodeAt(index), before = text.charCodeAt(index - 1);
    return code >= 0xdc00 && code <= 0xdfff && before >= 0xd800 && before <= 0xdbff ? index + 1 : index;
  }

  // What the other files use, as NoteSearch.fold(), NoteSearch.search()…
  return {
    // Search form of a text: lower case, no diacritics, keyboard punctuation.
    fold(text) {
      text = String(text ?? "");
      if (!NON_ASCII.test(text)) return text.toLowerCase();
      let out = "", run = 0;
      for (let index = 0; index < text.length; index++) {
        if (text.charCodeAt(index) < 128) continue;
        if (index > run) out += text.slice(run, index).toLowerCase();
        let size = charSize(text, index);
        out += foldChar(size === 1 ? text[index] : text.substr(index, size));
        index += size - 1;
        run = index + 1;
      }
      return run < text.length ? out + text.slice(run).toLowerCase() : out;
    },

    // The same search form, plus for every folded unit the index of the source
    // character it came from; map[folded.length] is text.length. Folding can
    // change lengths ("œ" becomes "oe", combining accents vanish), and this is
    // what turns a match in the folded text back into a range to highlight.
    foldMap(text) {
      text = String(text ?? "");
      let folded = "", map = [];
      for (let index = 0; index < text.length;) {
        let code = text.charCodeAt(index), size = 1, piece;
        if (code < 128) piece = text[index].toLowerCase();
        else {
          size = charSize(text, index);
          piece = foldChar(size === 1 ? text[index] : text.substr(index, size));
        }
        for (let unit = 0; unit < piece.length; unit++) map.push(index);
        folded += piece;
        index += size;
      }
      map.push(text.length);
      return { folded, map };
    },

    // Character references (&amp;, &#233;) turned into the characters they stand for.
    decode(text) {
      return String(text ?? "").replace(ENTITY, decodeEntity);
    },

    // A text cut to a length for display, never through the middle of a character.
    clip(text, max) {
      return text.length > max ? text.slice(0, boundary(text, max)) + "…" : text;
    },

    // Plain text of a note: one line per block, single spaces, no markup.
    htmlToText(html) {
      if (!html) return "";
      let text = upToLast(String(html), ">", dropBlocks);
      text = upToLast(text, "-->", part => part.replace(/<!--[\s\S]*?-->/g, " "));
      // A block starts a line as well as ending one: the text of a list
      // item is not glued to the list nested under it.
      text = replaceTags(text, tagText);
      // What is left of a tag that a stray quotation mark kept from matching.
      text = upToLast(text, ">", part => part.replace(/<[^>]*>/g, ""));
      return text
        .replace(ENTITY, decodeEntity)
        .replace(/[^\S\n]+/g, " ")
        .split("\n").map(line => line.trim()).filter(Boolean).join("\n");
    },

    // Prefix comparison ignores quotation marks and leading punctuation, so
    // that typing mamie reaches « Mamie Fanta ».
    prefixKey(folded) {
      return folded.replace(/"/g, "").replace(/\s+/g, " ").trim().replace(/^[^\p{L}\p{N}]+/u, "");
    },

    // "2026-12-18 21:04:11" (UTC, as Zotero stores it) to epoch milliseconds.
    sqlToTime(value) {
      let match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?/.exec(String(value ?? ""));
      if (!match) return 0;
      return Date.UTC(+match[1], +match[2] - 1, +match[3], +(match[4] || 0), +(match[5] || 0), +(match[6] || 0));
    },

    // One searchable note. The title is its first line, as in Zotero.
    // parent is the title of the document a child note belongs to.
    entry({ id, key = "", note = "", added = 0, modified = 0, tags = [], libraryID = 0, parentID = null, parent = "", collections = [] }) {
      let text = this.htmlToText(note);
      let newline = text.indexOf("\n");
      let title = newline < 0 ? text : text.slice(0, newline);
      let body = newline < 0 ? "" : text.slice(newline + 1);
      let titleFolded = this.fold(title), bodyFolded = this.fold(body);
      return {
        id, key, title, body, tags, added, modified, titleFolded, libraryID, parentID, parent, collections,
        // What a pin is kept under: keys are only unique within a library.
        pin: libraryID + "/" + key,
        titleKey: this.prefixKey(titleFolded),
        tagKeys: tags.map(tag => this.fold(tag)),
        // Title, text, tags and parent in search form; the text is haystack[bodyAt, bodyEnd).
        haystack: titleFolded + "\n" + bodyFolded + (tags.length ? "\n" + this.fold(tags.join("\n")) : "")
          + (parent ? "\n" + this.fold(parent) : ""),
        bodyAt: titleFolded.length + 1,
        bodyEnd: titleFolded.length + 1 + bodyFolded.length
      };
    },

    // Words are ANDed; "quoted words" must appear together. A word that begins
    // with - must be absent, #word asks for a tag that contains it, and -#word
    // for no such tag. Between two words, | (or OR, OU) accepts either. >date,
    // <date and =date filter on the date shown in the list. A quoted phrase is
    // always taken literally.
    parseQuery(raw, now = Date.now()) {
      let text = String(raw ?? "").normalize("NFC");
      let groups = [], excluded = [], tags = [], excludedTags = [], dates = [];
      let lists = { "-": excluded, "#": tags, "-#": excludedTags };
      let plain = "", at = 0, either = false;
      // Not part of the title of a note created from this text.
      let strip = match => {
        plain += text.slice(at, match.index) + " ";
        at = match.index + match[0].length;
      };
      let term = value => {
        value = this.fold(value).replace(/\s+/g, " ").trim();
        if (!value) return;
        let group = either ? groups[groups.length - 1] : null;
        if (!group) groups.push([value]);
        else if (!group.includes(value)) group.push(value);
        either = false;
      };
      let end = text.trimEnd().length;
      for (let match of text.matchAll(TOKEN)) {
        let operator = match[1] || "", word = match[3];
        // A sign alone at the end is a filter being typed: it narrows nothing yet.
        if (!operator && (word === "#" || word === "-") && match.index + 1 === end) {
          strip(match);
          continue;
        }
        if (operator) {
          let value = this.fold(match[2] ?? word).replace(/\s+/g, " ").trim();
          // "-#" is the beginning of a tag being typed, not a word to leave out.
          if (operator === "-" && value === "#") value = "";
          strip(match);
          if (value && !lists[operator].includes(value)) lists[operator].push(value);
          continue;
        }
        if (word === undefined) {
          term(match[2]);
          continue;
        }
        let date = dateFilter(word, now);
        if (date) {
          strip(match);
          dates.push(date);
          continue;
        }
        for (let piece of word === "OR" || word === "OU" ? ["|"] : word.split(/(\|)/)) {
          // An "or" with nothing before it joins nothing.
          if (piece === "|") either = groups.length > 0;
          else term(piece);
        }
      }
      // What a note created from this text is called: the text without its filters.
      let title = (at ? plain + text.slice(at) : text).replace(/\s+/g, " ").trim();
      // Longest first: the rarest term rejects a note soonest.
      let longest = group => Math.max(...group.map(value => value.length));
      groups.sort((a, b) => longest(b) - longest(a));
      let terms = [...new Set(groups.flat())].sort((a, b) => b.length - a.length);
      return {
        terms, groups, excluded, tags, excludedTags, dates, title,
        key: this.prefixKey(this.fold(title).replace(/\s+/g, " ").trim()),
        active: !!(groups.length || excluded.length || tags.length || excludedTags.length || dates.length)
      };
    },

    // A query that asks for one phrase as it is written, without reading
    // any sign in it as a filter: what a [[link]] to a note, or the search
    // for the notes that hold one, looks for. A title is free to hold "-",
    // "#", "|", a date or quotation marks, which parseQuery() would take for
    // orders. title: what a note created from the search would be called;
    // none when the phrase is not a title.
    phraseQuery(phrase, title = "") {
      let value = this.fold(String(phrase ?? "").normalize("NFC")).replace(/\s+/g, " ").trim();
      title = String(title ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
      let groups = value ? [[value]] : [];
      return {
        terms: groups.flat(), groups, excluded: [], tags: [], excludedTags: [], dates: [], title,
        key: this.prefixKey(this.fold(title).replace(/\s+/g, " ").trim()),
        active: groups.length > 0
      };
    },

    // The same query, read with a slip of the fingers allowed in its longer
    // terms; null when no term is long enough for that.
    tolerant(query) {
      return query.terms.some(value => tolerance(value) > 0) ? { ...query, fuzzy: true } : null;
    },

    // -1: no match. 0: the title is the query. 1: the title starts with it.
    // 2: every term is in the title. 3: found in the text, the tags or the
    // parent's title. field: the date that the date filters look at.
    tier(entry, query, field = "modified") {
      if (!query.active) return 0;
      // fuzzy "titles": a slip of the fingers is forgiven in titles only, and
      // the rest of the text is compared as written, which stays quick.
      let holds = query.fuzzy === true ? near
        : query.fuzzy ? (text, value) => text.includes(value) || near(entry.titleFolded, value)
        : (text, value) => text.includes(value);
      for (let group of query.groups) if (!group.some(value => holds(entry.haystack, value))) return -1;
      for (let value of query.excluded) if (entry.haystack.includes(value)) return -1;
      for (let tag of query.tags) if (!entry.tagKeys.some(name => name.includes(tag))) return -1;
      for (let tag of query.excludedTags) if (entry.tagKeys.some(name => name.includes(tag))) return -1;
      for (let date of query.dates) {
        let time = entry[field];
        if ((date.from !== undefined && time < date.from) || (date.to !== undefined && time >= date.to)) return -1;
      }
      if (!query.groups.length) return 3;
      if (!query.fuzzy && query.key && entry.titleKey.startsWith(query.key)) return entry.titleKey === query.key ? 0 : 1;
      return query.groups.every(group => group.some(value => holds(entry.titleFolded, value))) ? 2 : 3;
    },

    // The order of the list: by title, or most recent first. pinned tells the
    // notes that stay at the top whatever the order.
    comparator(sort = "modified", collator = null, pinned = null) {
      let compare = collator ? (a, b) => collator.compare(a, b) : (a, b) => (a < b ? -1 : a > b ? 1 : 0);
      // By title, quotation marks and leading punctuation do not count:
      // « Tout est note » is filed under T.
      let order = sort === "title"
        ? (a, b) => compare(a.titleKey, b.titleKey) || compare(a.titleFolded, b.titleFolded) || b.modified - a.modified
        : sort === "added"
          ? (a, b) => b.added - a.added
          : (a, b) => b.modified - a.modified;
      let ranked = pinned ? (a, b) => pinned(b) - pinned(a) || order(a, b) : order;
      return (a, b) => ranked(a, b) || a.id - b.id;
    },

    // A sorted list brought up to date without sorting it again: the entries
    // with these ids leave, then the given entries take their places.
    reorder(ordered, entries, ids, compare) {
      let drop = new Set(ids);
      let next = drop.size ? ordered.filter(entry => !drop.has(entry.id)) : ordered.slice();
      if (entries.length > 64) return next.concat(entries).sort(compare);
      for (let entry of entries) {
        let low = 0, high = next.length;
        while (low < high) {
          let middle = (low + high) >> 1;
          if (compare(next[middle], entry) < 0) low = middle + 1;
          else high = middle;
        }
        next.splice(low, 0, entry);
      }
      return next;
    },

    // Matching notes, best title matches first, then in the chosen order.
    // keepID keeps one note listed even if it stopped matching, so a note does
    // not vanish from the list while it is being edited. sorted: the entries
    // already come in the chosen order, which saves sorting at every keystroke.
    search(entries, query, { sort = "modified", keepID = null, collator = null, sorted = false, pinned = null } = {}) {
      if (!sorted) entries = Array.from(entries).sort(this.comparator(sort, collator, pinned));
      if (!query.active) return { items: Array.isArray(entries) ? entries : Array.from(entries), best: null };
      let tiers = [[], [], [], []], field = sort === "added" ? "added" : "modified";
      for (let entry of entries) {
        let tier = this.tier(entry, query, field);
        if (tier < 0 && entry.id === keepID) tier = 3;
        if (tier >= 0) tiers[tier].push(entry);
      }
      let best = query.key && !query.fuzzy ? (tiers[0][0] || tiers[1][0])?.id ?? null : null;
      return { items: tiers[0].concat(tiers[1], tiers[2], tiers[3]), best };
    },

    // Ranges [start, end) of text that match a term, between two offsets.
    // fuzzy: near matches count too.
    ranges(mapped, terms, from = 0, to = Infinity, fuzzy = false) {
      let { folded, map } = mapped;
      let ranges = [];
      let first = lowerBound(map, from);
      for (let term of terms) {
        if (!term) continue;
        for (let [at, last] of occurrences(folded, term, first, fuzzy)) {
          let start = map[at];
          if (start >= to) continue;
          let end = map[last];
          // The match stops inside a character that folds to several, as "co"
          // does in "cœur": the whole character is part of it.
          if (end === map[last - 1]) {
            while (map[last] === end) last++;
            end = map[last];
          }
          ranges.push([Math.max(start, from), Math.min(end, to)]);
        }
      }
      return mergeRanges(ranges);
    },

    // Title text with the ranges to highlight.
    title(entry, query) {
      if (!query.terms.length || !entry.title) return { text: entry.title, ranges: [] };
      return { text: entry.title, ranges: this.ranges(this.foldMap(entry.title), query.terms, 0, Infinity, !!query.fuzzy) };
    },

    // A line of the note's text for the list: its beginning, or when searching
    // the passage around the first match, with the ranges to highlight.
    excerpt(entry, query, length = 180) {
      let body = entry.body;
      if (!body) return { text: "", ranges: [] };
      let flat = text => text.replace(/\n/g, " ");
      if (!query.terms.length) return { text: flat(body.slice(0, boundary(body, length))), ranges: [] };
      // The first match, found in the search form of the text.
      let first = -1, longest = 0;
      for (let term of query.terms) {
        longest = Math.max(longest, term.length);
        let at = entry.haystack.indexOf(term, entry.bodyAt), end = at + term.length;
        if (at < 0 && query.fuzzy) {
          [at, end] = occurrences(entry.haystack, term, entry.bodyAt, true).sort((a, b) => a[0] - b[0])[0] || [-1, -1];
        }
        if (at >= 0 && end <= entry.bodyEnd && (first < 0 || at < first)) first = at;
      }
      let start = 0;
      if (first >= 0) {
        let match = unfoldIndex(body, first - entry.bodyAt);
        if (match > 40) {
          start = match - 32;
          // Begin on a word, without stepping past the match itself.
          let space = body.slice(start, match).search(/\s/);
          start = boundary(body, space >= 0 ? start + space + 1 : start);
        }
      }
      let end = boundary(body, Math.min(body.length, start + length));
      let prefix = start > 0 ? "… " : "";
      // Only the passage is mapped back to its source characters, with enough
      // of what follows to see a match that the cut interrupts.
      let passage = this.foldMap(body.slice(start, Math.min(body.length, end + longest * 4 + 8)));
      let ranges = this.ranges(passage, query.terms, 0, end - start, !!query.fuzzy)
        .map(([from, to]) => [from + prefix.length, to + prefix.length]);
      return { text: prefix + flat(body.slice(start, end)), ranges };
    },

    // The #tag being typed where the caret is, in the text of the search field:
    // where it starts and ends, and what has been typed of it. null elsewhere.
    tagAt(text, caret) {
      text = String(text ?? "");
      for (let match of text.matchAll(TOKEN)) {
        let start = match.index, end = start + match[0].length;
        if (caret <= start || caret > end) continue;
        let operator = match[1] || "", value = match[2] ?? match[3] ?? "";
        // A lone # is the beginning of a tag: nothing of its name is typed yet.
        if (!operator && (value === "#" || value === "-#") && match[2] === undefined) [operator, value] = [value, ""];
        if (operator !== "#" && operator !== "-#") return null;
        return { start, end, operator, value: this.fold(value).replace(/\s+/g, " ").trim() };
      }
      return null;
    },

    // The tags to offer for what has been typed of one: those that begin with
    // it, then those that contain it, the most used first. counts: name → uses.
    suggestTags(counts, value, limit = 6) {
      let found = [];
      for (let [name, uses] of counts) {
        let key = this.fold(name), at = key.indexOf(value);
        if (at >= 0) found.push({ name, key, uses, rank: at === 0 ? 0 : 1 });
      }
      // Nothing to offer once the tag is typed in full.
      if (found.length === 1 && found[0].key === value) return [];
      found.sort((a, b) => a.rank - b.rank || b.uses - a.uses || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      return found.slice(0, limit).map(item => item.name);
    },

    // The search text with the tag at `token` written out in full, and where
    // the caret goes: after it.
    completeTag(text, token, name) {
      let written = token.operator + (/[\s"]/.test(name) ? `"${name.replace(/"/g, "")}"` : name) + " ";
      let rest = text.slice(token.end).replace(/^\s+/, "");
      return { text: text.slice(0, token.start) + written + rest, caret: token.start + written.length };
    },

    // Where the [[links]] of a text are, with the title each one names.
    links(text) {
      let found = [];
      for (let match of String(text ?? "").matchAll(LINK)) {
        let title = match[1].replace(/\s+/g, " ").trim();
        if (title) found.push([match.index, match.index + match[0].length, title]);
      }
      return found;
    },

    // Ranges of a text that is made of consecutive parts, as positions inside
    // the parts: [[part, offset], [part, offset]] for each range, in order.
    spans(lengths, ranges) {
      let out = [], part = 0, base = 0;
      for (let [start, end] of ranges) {
        while (part < lengths.length - 1 && start >= base + lengths[part]) base += lengths[part++];
        let last = part, lastBase = base;
        while (last < lengths.length - 1 && end > lastBase + lengths[last]) lastBase += lengths[last++];
        out.push([[part, start - base], [last, end - lastBase]]);
      }
      return out;
    },

    // The title inside the [[link]] that covers an offset of a text, or null.
    linkAt(text, offset) {
      for (let match of String(text ?? "").matchAll(LINK)) {
        if (offset >= match.index && offset <= match.index + match[0].length) return match[1].replace(/\s+/g, " ").trim() || null;
      }
      return null;
    }
  };
})();
