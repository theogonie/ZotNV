/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The page the open note is set on: its colours, its typeface, the length of
   its lines, its margins, the space between lines and between paragraphs,
   when the editor's formatting toolbar shows, and whether the tags and links
   stay under it. Data and pure functions, shared with the tests: explorer.js
   reads the settings from the preferences, panel.js offers them in its panel,
   and explorer.js puts the style sheet that css() writes in the frame of
   Zotero's note editor. */

var NotePage = {
  // Background and text colours that go together: the six pairs ZotEpub offers
  // for books, each with where it comes from.
  PAIRS: Object.freeze([
    // An off-white, warm, with text nearly black: the "sepia" of Readium CSS.
    // It follows the British Dyslexia Association's style guide, "dark
    // coloured text on a light (not white) background".
    Object.freeze({ name: "paper", background: "#FAF4E8", foreground: "#121212" }),
    // Black on cream: the pair read with the shortest fixations by readers
    // with dyslexia, and the second shortest by the others, in an
    // eye-tracking study of eight pairs (Rello and Baeza-Yates, 2012).
    Object.freeze({ name: "cream", background: "#FAFAC8", foreground: "#000000" }),
    // Black on peach: the background read fastest, of ten, by readers with
    // and without dyslexia (Rello and Bigham, 2017). White was not among them.
    Object.freeze({ name: "peach", background: "#EDD1B0", foreground: "#000000" }),
    // A light grey with no tint, for whom white is too bright: the "gray"
    // of Firefox's Reader View.
    Object.freeze({ name: "grey", background: "#D7D7DB", foreground: "#15141A" }),
    // A very dark grey and a light grey, neither black nor white: what
    // Material Design sets for a dark theme (its surface, and white at 87 %).
    Object.freeze({ name: "night", background: "#121212", foreground: "#E0E0E0" }),
    // A dark theme in warm tones: the dark colours of Gruvbox.
    Object.freeze({ name: "warmNight", background: "#282828", foreground: "#EBDBB2" })
  ]),

  // What can be chosen, in the order of the panel. No theme, the "medium" and
  // "normal" of the rest, and a toolbar that is "shown", are what Zotero's
  // editor does by itself. The toolbar is the editor's own, with its buttons
  // for bold, colours, links and the like: always there ("shown"), only while
  // text is selected ("selection"), or never ("hidden").
  CHOICES: Object.freeze({
    theme: Object.freeze(["", "paper", "cream", "peach", "grey", "night", "warmNight"]),
    width: Object.freeze(["narrow", "medium", "wide", "full"]),
    margins: Object.freeze(["small", "medium", "large", "larger"]),
    line: Object.freeze(["tight", "normal", "loose", "looser"]),
    paragraphs: Object.freeze(["close", "normal", "apart"]),
    toolbar: Object.freeze(["shown", "selection", "hidden"])
  }),

  // Only the width departs from Zotero: lines that run the whole width of a
  // large window are the first thing that tires the eye. No typeface is
  // Zotero's own; the footer is the tags, collections and related items that
  // Zotero shows under a note.
  DEFAULTS: Object.freeze({
    theme: "", font: "", width: "medium", margins: "medium", line: "normal", paragraphs: "normal", toolbar: "shown", footer: true
  }),

  // Typefaces that suit long reading or writing on a screen, kind by kind:
  // with serifs, without, drawn for readers who find ordinary type hard to
  // make out, and of a single width, as many like to write in. Within a kind
  // the order is a ranking: those a reader installs on purpose come first,
  // then those macOS, Windows or the usual Linux systems bring. Only those
  // the computer has are offered: the plugin brings no typeface of its own.
  KINDS: Object.freeze(["serif", "sans", "legible", "mono"]),
  FONTS: Object.freeze({
    serif: Object.freeze([
      "Literata", "Source Serif 4", "Merriweather", "Libre Baskerville", "Crimson Pro", "EB Garamond", "Bitter",
      "Bookerly", "IBM Plex Serif", "Charis", "Charis SIL", "Vollkorn", "Newsreader", "Lora", "Spectral", "Alegreya", "Faustina",
      "PT Serif", "Gentium Book", "Gentium Book Plus", "Gentium Plus", "Libertinus Serif", "Crimson Text", "Cormorant Garamond", "Roboto Serif",
      "Charter", "Iowan Old Style", "Athelas", "New York", "Sitka Text", "Palatino", "Palatino Linotype",
      "Georgia", "Constantia", "Cambria", "Baskerville", "Hoefler Text", "Noto Serif", "DejaVu Serif", "Liberation Serif", "Times New Roman"
    ]),
    sans: Object.freeze([
      "Source Sans 3", "IBM Plex Sans", "Source Sans Pro", "Fira Sans", "Libre Franklin", "Merriweather Sans", "PT Sans", "Inter", "Public Sans", "Lato",
      "Seravek", "Avenir Next", "Avenir", "Segoe UI", "Optima", "Verdana", "Calibri", "Helvetica Neue",
      "Noto Sans", "Cantarell", "Ubuntu", "DejaVu Sans", "Liberation Sans", "Open Sans", "Arial"
    ]),
    legible: Object.freeze([
      "Atkinson Hyperlegible Next", "Atkinson Hyperlegible", "Luciole", "Lexend", "Andika", "OpenDyslexic", "Accessible DfA", "AccessibleDfA"
    ]),
    mono: Object.freeze([
      "iA Writer Duo S", "iA Writer Duospace", "iA Writer Mono S", "JetBrains Mono", "IBM Plex Mono", "Fira Code", "Fira Mono",
      "Source Code Pro", "Courier Prime", "SF Mono", "Menlo", "Monaco", "Consolas", "Cascadia Mono", "DejaVu Sans Mono", "Liberation Mono", "Courier New"
    ])
  }),
  // How many of each kind are offered at most.
  OFFERED: Object.freeze({ serif: 10, sans: 6, legible: 5, mono: 4 }),
  // What stands in for a character a typeface lacks.
  GENERIC: Object.freeze({ serif: "serif", sans: "sans-serif", legible: "sans-serif", mono: "monospace" }),

  // The longest line, in widths of the digit 0. A letter of running text is
  // narrower than a 0: measured in Zotero 10 with its own typeface and a
  // French text, these make lines of about 55, 68 and 88 characters.
  // Typographers hold 45 to 75 to be comfortable, and 66 the ideal (Bringhurst,
  // The Elements of Typographic Style). Zotero gives a note opened in a tab of
  // its own 70 such widths, about 95 characters.
  WIDTH: Object.freeze({ narrow: 42, medium: 50, wide: 65 }),
  // The space beside the text, then above and below it, in pixels. Zotero's
  // own, the "medium", is 30 and 20.
  MARGINS: Object.freeze({ small: Object.freeze([14, 12]), large: Object.freeze([56, 32]), larger: Object.freeze([96, 48]) }),
  // The height of a line, in times the size of the text. Zotero's own is 1.5.
  LINE: Object.freeze({ tight: 1.35, loose: 1.7, looser: 1.9 }),
  // The space between two paragraphs, in times the size of the text. Zotero's own is 1.
  PARAGRAPHS: Object.freeze({ close: 0.45, apart: 1.5 }),
  // The toolbar of Zotero's editor, in pixels. height: what Zotero's own
  // sheet gives it, border included (".toolbar{height:41px!important}"); a
  // toolbar that only shows over a selection is laid over that much of the
  // note. clear: the space kept between it and the first line of the note.
  TOOLBAR: Object.freeze({ height: 41, clear: 8 }),

  // The settings chosen among a few values, in the order of the panel.
  NAMES: Object.freeze(["theme", "width", "margins", "line", "paragraphs", "toolbar"]),
  // Every setting of the page.
  ALL: Object.freeze(["theme", "font", "width", "margins", "line", "paragraphs", "toolbar", "footer"]),

  // The preference that keeps a setting.
  pref(name) {
    return "page" + name[0].toUpperCase() + name.slice(1);
  },

  // The setting a preference keeps, or null.
  named(pref) {
    return this.ALL.find(name => this.pref(name) === pref) ?? null;
  },

  // What a setting is taken to be, whatever was stored, typed or chosen;
  // undefined when it is nothing the page knows.
  valid(name, value) {
    if (name === "font") return typeof value === "string" ? this.cleanFont(value) : undefined;
    if (name === "footer") return typeof value === "boolean" ? value : undefined;
    return this.CHOICES[name]?.includes(value) ? value : undefined;
  },

  // The settings as they are used: anything unknown is the default.
  // read: a function that gives what is stored for a setting, by name, or an
  // object of such values.
  settings(read) {
    let settings = {};
    for (let name of this.ALL) {
      let value = this.valid(name, typeof read === "function" ? read(name) : read?.[name]);
      settings[name] = value === undefined ? this.DEFAULTS[name] : value;
    }
    return settings;
  },

  // Whether any setting departs from its default.
  changed(settings) {
    return this.ALL.some(name => settings[name] !== this.DEFAULTS[name]);
  },

  // The name of a typeface that can be trusted, whatever was stored or typed:
  // it ends up inside a style rule. Empty for Zotero's own typeface.
  cleanFont(value) {
    if (typeof value !== "string") return "";
    let name = value.normalize("NFC").replace(/\s+/g, " ").trim();
    // Letters, digits and the few signs found in the names of typefaces.
    if (!name || name.length > 80 || !/^[\p{L}\p{N} ._'()&+-]+$/u.test(name)) return "";
    return name;
  },

  // Names compared without regard to case or accents.
  fold(text) {
    return String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  },

  // The kind of a typeface the page knows, or null.
  kind(name) {
    let wanted = this.fold(name);
    return wanted ? this.KINDS.find(kind => this.FONTS[kind].some(known => this.fold(known) === wanted)) ?? null : null;
  },

  // The value of font-family for a typeface; empty when there is none. A
  // character the typeface lacks, or the whole text when the computer does
  // not have it, is drawn in a typeface of the same kind; when the kind is
  // not known, in the one Zotero would have used.
  stack(value) {
    let name = this.cleanFont(value);
    if (!name) return "";
    let kind = this.kind(name);
    // cleanFont() lets through neither quotes nor backslashes: the name can be quoted as it is.
    return `"${name}",${kind ? this.GENERIC[kind] : "var(--font-family)"}`;
  },

  // What to offer, given the families the computer lists and the typeface in
  // use: the best the computer has of each kind, and, apart, the one in use
  // when it is not among them.
  offered(installed, current = "") {
    let have = new Map();
    for (let name of installed || []) have.set(this.fold(name), name);
    let groups = [];
    for (let kind of this.KINDS) {
      let found = this.FONTS[kind].map(name => have.get(this.fold(name))).filter(name => name && this.cleanFont(name) === name);
      // Palatino and Palatino Linotype, Charis and Charis SIL: one is enough.
      let kept = [];
      for (let name of found) {
        if (!kept.some(other => this.fold(name).startsWith(this.fold(other)) || this.fold(other).startsWith(this.fold(name)))) kept.push(name);
      }
      if (kept.length) groups.push({ kind, names: kept.slice(0, this.OFFERED[kind]) });
    }
    let wanted = this.fold(this.cleanFont(current));
    let listed = !wanted || groups.some(group => group.names.some(name => this.fold(name) === wanted));
    return { groups, other: listed ? "" : this.cleanFont(current) };
  },

  // The pair of colours of that name, or null.
  pair(name) {
    return this.PAIRS.find(pair => pair.name === name) ?? null;
  },

  // How light a colour is, as the accessibility guidelines count it.
  luminance(colour) {
    let parts = [1, 3, 5].map(at => parseInt(String(colour).slice(at, at + 2), 16) / 255)
      .map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
    return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2];
  },

  // The contrast between two colours: from 1, the same colour, to 21, black and white.
  contrast(one, other) {
    let [light, dark] = [this.luminance(one), this.luminance(other)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  },

  // Whether a pair is light text on a dark background.
  dark(pair) {
    return this.luminance(pair.background) < this.luminance(pair.foreground);
  },

  // Two colours mixed, the first for that share of the whole: "#RRGGBB".
  mix(one, other, share) {
    let parts = colour => [1, 3, 5].map(at => parseInt(String(colour).slice(at, at + 2), 16));
    let [first, second] = [parts(one), parts(other)];
    return "#" + first.map((part, at) => Math.round(part * share + second[at] * (1 - share)).toString(16).padStart(2, "0")).join("").toUpperCase();
  },

  // The bar beside a quotation: the colour of the text, thinned into the page
  // until it stands out from it by 3 to 1, which the accessibility guidelines
  // ask of a drawing that means something. The light blue Zotero draws it in
  // is all but lost on a tinted page (1.04 to 1 on peach) and glares on a dark one.
  rule(pair) {
    for (let share = 1; share <= 100; share++) {
      let colour = this.mix(pair.foreground, pair.background, share / 100);
      if (this.contrast(colour, pair.background) >= 3) return colour;
    }
    return pair.foreground;
  },

  // What is laid under the words searched for: an orange worked into the
  // page, so that it is darker than a light page and lighter than a dark one.
  // The yellow used on white is exactly as light as the peach and grey pages.
  MARK: "#FF9500",
  // That colour for a pair, as "#RRGGBB".
  mark(pair) {
    return this.mix(this.MARK, pair.background, this.dark(pair) ? 0.4 : 0.5);
  },

  // The style sheet that sets the editor's page so, or "" when Zotero's own
  // page is what is asked for. It goes in the editor's frame, over the
  // editor's own rules: hence the "!important".
  // The selectors and the custom properties are those of Zotero's note
  // editor, as found in Zotero 10: were they renamed, the rules would match
  // nothing and the page would go back to Zotero's own, without an error.
  css(values) {
    let settings = this.settings(values), rules = [];
    let core = "#editor-container .editor .editor-core", text = core + " .primary-editor";
    // room: what is declared on the box around the text. body: on the text itself.
    let room = [], body = [];
    let pair = this.pair(settings.theme);
    if (pair) {
      let { background, foreground } = pair, dark = this.dark(pair);
      let faded = share => `color-mix(in srgb,${foreground} ${share}%,transparent)`;
      room.push(`--color-background:${background}!important`, `background-color:${background}!important`,
        `scrollbar-color:${faded(35)} transparent`);
      // The editor draws its text, rules and code blocks with these.
      body.push(`color-scheme:${dark ? "dark" : "light"}!important`, `color:${foreground}!important`, `caret-color:${foreground}`,
        `--fill-primary:${foreground}!important`, `--fill-secondary:${faded(55)}!important`, `--fill-tertiary:${faded(30)}!important`,
        `--fill-quarternary:${faded(12)}!important`, `--fill-quinary:${faded(6)}!important`, `--fill-senary:${faded(3)}!important`);
    }
    // The titles, lists and tables of the note take it from the text; a
    // passage of code keeps the editor's own.
    let face = this.stack(settings.font);
    if (face) body.push(`font-family:${face}!important`);
    if (settings.width !== "full") room.push(`--editor-max-inner-width:${this.WIDTH[settings.width]}ch!important`);
    if (settings.margins !== "medium") {
      let [inline, block] = this.MARGINS[settings.margins];
      room.push(`--editor-padding-inline:${inline}px!important`, `--editor-padding-block:${block}px!important`);
    }
    // As Zotero does for a note in a tab of its own: a column in the middle.
    if (settings.width !== "full") {
      body.push("align-self:center!important", "max-width:var(--editor-max-width)!important",
        "min-width:min(100%,var(--editor-max-width))!important", "width:-moz-available!important");
    }
    if (room.length) rules.push(`${core}{${room.join(";")}}`);
    if (body.length) rules.push(`${text}{${body.join(";")}}`);
    if (pair) {
      let { foreground } = pair, dark = this.dark(pair);
      // A link must stay a link on any of the six backgrounds.
      rules.push(`${text} a{color:color-mix(in srgb,#4072e5 70%,${foreground})!important}`);
      rules.push(`${text} .tableWrapper table,${text} .tableWrapper table td,${text} .tableWrapper table th`
        + `{border-color:color-mix(in srgb,${foreground} 28%,transparent)!important}`);
      // The bar of a quotation and the words searched for, in colours made of the page's own.
      rules.push(`${text} blockquote{border-color:${this.rule(pair)}!important}`);
      rules.push(`::highlight(znx-match){background-color:${this.mark(pair)}!important;color:${foreground}!important}`);
      // The links between notes, as on a dark or a light page.
      rules.push(`::highlight(znx-link){color:${dark ? "#7fb0ff" : "#2e6fd9"}!important}`);
      // Zotero makes its editor anew for each note, and for an instant nothing
      // covers the frame: what shows then must be the page, not white.
      rules.push(`:root{background-color:${pair.background}!important}`);
    }
    if (settings.line !== "normal") {
      rules.push(`${text} p,${text} ol li,${text} ul li{line-height:${this.LINE[settings.line]}!important}`);
    }
    if (settings.paragraphs !== "normal") {
      let space = this.PARAGRAPHS[settings.paragraphs];
      // Not the first and last lines of the note, nor a paragraph in a list
      // or in a table, which Zotero sets close on purpose.
      rules.push(`.primary-editor>p,.primary-editor blockquote>p{margin-block:${space}em}`);
    }
    rules.push(...this.toolbarRules(settings.toolbar));
    return rules.join("\n");
  },

  // The rules for the editor's toolbar: none when it is "shown", as Zotero
  // has it. The toolbar is the element ".toolbar", the first thing in
  // ".editor"; under it come the bar of the search inside the note
  // (".findbar") and a notice (".noticebar") when there is one, then the page
  // (".editor-core"). ".editor" stacks them as a column.
  toolbarRules(value) {
    let editor = "#editor-container .editor", bar = editor + " .toolbar";
    // Not drawn: the page takes its room. The editor's keyboard shortcuts do
    // not go through the toolbar, and work without it.
    if (value === "hidden") return [`${bar}{display:none!important}`];
    if (value !== "selection") return [];
    let { height, clear } = this.TOOLBAR;
    // What makes the toolbar show: the mark that the explorer puts on the
    // frame while text is selected in the note (the attribute
    // "znx-selection", see NoteExplorer.markSelection()), the pointer over it,
    // or the keyboard in it. A toolbar that is not shown takes no click, and
    // so the pointer cannot be "over" it: the pointer keeps it, it does not
    // call it.
    let shown = [`:root[znx-selection] ${bar}`, `${bar}:hover`, `${bar}:focus-within`].join(",");
    return [
      // It keeps its place in the column and gives its height back with a
      // margin: what follows moves up under it, and it lies over the top of
      // the page, over the text (z-index) but under the editor's own popups,
      // which are at 100. Its background is made opaque whatever Zotero's
      // theme gives it, so that the text under it does not show through.
      `${bar}{position:relative!important;z-index:50!important;margin-bottom:-${height}px!important;`
        + "background-color:Canvas!important;background-image:linear-gradient(var(--material-toolbar),var(--material-toolbar))!important;"
        + "opacity:0;pointer-events:none;transition:opacity .15s ease}",
      `${shown}{opacity:1;pointer-events:auto}`,
      // One of its drop-downs is open: a ".popup" is in it for as long. A
      // rule of its own, so that an engine without ":has()" keeps the rest.
      `${bar}:has(.popup){opacity:1;pointer-events:auto}`,
      // The search inside the note and the notice go above it: they take
      // room, and the toolbar then lies over the page just under them.
      `${editor} .findbar,${editor} .noticebar{order:-1}`,
      // With the note scrolled to its top, the toolbar would cover the first
      // line, the very one whose words are being selected: the page starts
      // just under where the toolbar shows. That room scrolls away with the
      // text; further down the note, nothing is kept for the toolbar.
      `${editor} .editor-core .primary-editor{padding-top:max(var(--editor-padding-block),${height + clear}px)!important}`,
      // No fade for a reader who asked the system for less motion.
      `@media (prefers-reduced-motion:reduce){${bar}{transition:none}}`
    ];
  }
};
