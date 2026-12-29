/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The page the open note is set on: its colours, its typeface, the length of
   its lines, its margins, the space between lines and between paragraphs,
   when the editor's formatting toolbar shows, and whether the tags and links
   stay under it. Data and pure functions, shared with the tests: explorer.js
   reads the settings from the preferences, panel.js offers them in its panel,
   and explorer.js puts the style sheet that css() writes in the frame of
   Zotero's note editor. */

var NotePage = {
  // The themes: the colours of the page a note is set on, and through them
  // those of the whole explorer (the list, the bars, the editor's toolbar).
  // background and foreground: the page and its text. accent: what a link,
  // the bar of a quotation and the selected note are drawn from. side: the
  // background of the list, when the palette a theme comes from has one;
  // otherwise it is worked out from the page (see palette()).
  // The order is that of the panel, seven to a row: light pages in plain
  // tints, light pages from well-known palettes, then the same for dark ones.
  // The names of the first themes of version 0.5 are kept as they were stored.
  THEMES: Object.freeze([
    // ---- Light, plain tints -------------------------------------------------
    // White, whatever Zotero's own theme is: for whom Zotero is dark and
    // notes are not. The accent is Zotero's blue.
    { name: "white", background: "#FFFFFF", foreground: "#1A1A1A", accent: "#4072E5" },
    // An off-white, warm, with text nearly black: the "sepia" of Readium CSS.
    // It follows the British Dyslexia Association's style guide, "dark
    // coloured text on a light (not white) background".
    { name: "paper", background: "#FAF4E8", foreground: "#121212", accent: "#A8502A" },
    // Brown on a light sepia: the "sepia" of Firefox's Reader View.
    { name: "sepia", background: "#F4ECD8", foreground: "#5B4636", accent: "#8A5A2B" },
    // Black on cream: the pair read with the shortest fixations by readers
    // with dyslexia, and the second shortest by the others, in an
    // eye-tracking study of eight pairs (Rello and Baeza-Yates, 2012).
    { name: "cream", background: "#FAFAC8", foreground: "#000000", accent: "#7A6A00" },
    // Black on peach: the background read fastest, of ten, by readers with
    // and without dyslexia (Rello and Bigham, 2017). White was not among them.
    { name: "peach", background: "#EDD1B0", foreground: "#000000", accent: "#9A4A1F" },
    // A light grey with no tint, for whom white is too bright: the "gray"
    // of Firefox's Reader View.
    { name: "grey", background: "#D7D7DB", foreground: "#15141A", accent: "#4A5A8C" },
    // ---- Light, from palettes ------------------------------------------------
    // Two tinted pages of the explorer's own, green and pink.
    { name: "sage", background: "#E8EFE3", foreground: "#1D2A1E", accent: "#3F7A4E" },
    { name: "blush", background: "#F7E9EA", foreground: "#2D1F23", accent: "#B4476A" },
    // After Rosé Pine Dawn (its base, overlay and pine): the text is darker
    // than the palette's, which stands out from the page by 6.7 to 1 only.
    { name: "dawn", background: "#FAF4ED", foreground: "#4B4768", accent: "#286983", side: "#F2E9E1" },
    // Solarized, light: base3 and base2, with base02 for the text (the body
    // text the palette suggests, base00, stands out by 4.1 to 1), and blue.
    { name: "solarizedLight", background: "#FDF6E3", foreground: "#073642", accent: "#268BD2", side: "#EEE8D5" },
    // Gruvbox, light: light0 and light1, dark1 for the text, the faded orange.
    { name: "gruvboxLight", background: "#FBF1C7", foreground: "#3C3836", accent: "#AF3A03", side: "#EBDBB2" },
    // Nord, light: the "Snow Storm" for the page, nord0 for the text, nord10.
    { name: "nordLight", background: "#ECEFF4", foreground: "#2E3440", accent: "#5E81AC", side: "#E5E9F0" },
    // Catppuccin Latte: base, mantle, text and mauve.
    { name: "latte", background: "#EFF1F5", foreground: "#4C4F69", accent: "#8839EF", side: "#E6E9EF" },
    // ---- Dark, plain tints ---------------------------------------------------
    // A very dark grey and a light grey, neither black nor white: what
    // Material Design sets for a dark theme (its surface, and white at 87 %).
    { name: "night", background: "#121212", foreground: "#E0E0E0", accent: "#8AB4F8" },
    // Black, for screens whose black pixels are switched off.
    { name: "black", background: "#000000", foreground: "#D4D4D4", accent: "#0A84FF" },
    // A blue-grey: the background and the blue of Atom's One Dark, with a lighter text.
    { name: "slate", background: "#282C34", foreground: "#D7DAE0", accent: "#61AFEF", side: "#21252B" },
    // Three warm or tinted dark pages of the explorer's own: brown, the
    // amber of old monitors, and purple.
    { name: "coffee", background: "#2A211C", foreground: "#E8D8C3", accent: "#D19A66" },
    { name: "amber", background: "#1B1610", foreground: "#F5C987", accent: "#FFB000" },
    // A dark theme in warm tones: the dark colours of Gruvbox (dark0, light1,
    // dark0_hard for the list, the bright yellow).
    { name: "warmNight", background: "#282828", foreground: "#EBDBB2", accent: "#FABD2F", side: "#1D2021" },
    { name: "plum", background: "#2B1F2E", foreground: "#EADFEA", accent: "#D48CB3" },
    // ---- Dark, from palettes -------------------------------------------------
    // Nord: nord0, nord1, nord4 and nord8.
    { name: "nord", background: "#2E3440", foreground: "#D8DEE9", accent: "#88C0D0", side: "#3B4252" },
    // Solarized, dark: base03 and base02, with base2 for the text (base0,
    // which the palette suggests, stands out by 4.7 to 1), and cyan.
    { name: "solarizedDark", background: "#002B36", foreground: "#EEE8D5", accent: "#2AA198", side: "#073642" },
    // Dracula: background, foreground and purple.
    { name: "dracula", background: "#282A36", foreground: "#F8F8F2", accent: "#BD93F9", side: "#21222C" },
    // Tokyo Night: bg, bg_dark, fg and blue.
    { name: "tokyoNight", background: "#1A1B26", foreground: "#C0CAF5", accent: "#7AA2F7", side: "#16161E" },
    // Catppuccin Mocha: base, mantle, text and mauve.
    { name: "mocha", background: "#1E1E2E", foreground: "#CDD6F4", accent: "#CBA6F7", side: "#181825" },
    // Rosé Pine: base, surface, text and rose.
    { name: "rosePine", background: "#191724", foreground: "#E0DEF4", accent: "#EBBCBA", side: "#1F1D2E" },
    // Everforest, dark: bg0, bg_dim, fg and green.
    { name: "forest", background: "#2D353B", foreground: "#D3C6AA", accent: "#A7C080", side: "#232A2E" }
  ].map(theme => Object.freeze(theme))),
  // How many themes the panel puts on a row.
  ROW: 7,

  // What can be chosen, in the order of the panel. No theme, the "medium" and
  // "normal" of the rest, and a toolbar that is "shown", are what Zotero's
  // editor does by itself. The toolbar is the editor's own, with its buttons
  // for bold, colours, links and the like: always there ("shown"), only while
  // text is selected ("selection"), or never ("hidden").
  CHOICES: Object.freeze({
    // "" is Zotero's own page; the themes are added under this object, from THEMES.
    theme: Object.freeze([""]),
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

  // The longest line, in ems: times the size of the note's text. Measured in
  // Zotero 11 with a French text, these make lines of about 57, 71 and 88
  // characters in Zotero's own typeface and in the reading typefaces alike.
  // Typographers hold 45 to 75 to be comfortable, and 66 the ideal (Bringhurst,
  // The Elements of Typographic Style).
  // Not in widths of the digit 0 ("ch"), as Zotero does for a note opened in
  // a tab of its own (70ch): a 0 is 8.6px wide in Georgia and 7px in Palatino
  // at the same size, so the column changed with the typeface, by a fifth,
  // and the characters a line with it (57 to 71 for the same setting).
  WIDTH: Object.freeze({ narrow: 26, medium: 31, wide: 40 }),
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

  // The theme of that name, or null.
  theme(name) {
    return this.THEMES.find(theme => theme.name === name) ?? null;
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

  // Whether a theme is light text on a dark background.
  dark(theme) {
    return this.luminance(theme.background) < this.luminance(theme.foreground);
  },

  // Two colours mixed, the first for that share of the whole: "#RRGGBB".
  mix(one, other, share) {
    let parts = colour => [1, 3, 5].map(at => parseInt(String(colour).slice(at, at + 2), 16));
    let [first, second] = [parts(one), parts(other)];
    return "#" + first.map((part, at) => Math.round(part * share + second[at] * (1 - share)).toString(16).padStart(2, "0")).join("").toUpperCase();
  },

  // A colour as it is when it can be told from another: itself if it stands
  // out from "against" by "least" to 1, otherwise worked toward "toward", a
  // hundredth at a time, until it does.
  legible(colour, against, toward, least) {
    for (let share = 100; share >= 0; share--) {
      let mixed = this.mix(colour, toward, share / 100);
      if (this.contrast(mixed, against) >= least) return mixed;
    }
    return toward;
  },

  // The bar beside a quotation: the theme's accent, worked toward the text
  // until it stands out from the page by 3 to 1, which the accessibility
  // guidelines ask of a drawing that means something. The light blue Zotero
  // draws it in is all but lost on a tinted page (1.04 to 1 on peach) and
  // glares on a dark one.
  rule(theme) {
    return this.legible(theme.accent, theme.background, theme.foreground, 3);
  },

  // What is laid under the words searched for: an orange worked into the
  // page, so that it is darker than a light page and lighter than a dark one.
  // The yellow used on white is exactly as light as the peach and grey pages.
  MARK: "#FF9500",
  // That colour for a theme, as "#RRGGBB": half orange on a light page, two
  // fifths on a dark one, and less where the text would otherwise stand out
  // from it by less than 4.5 to 1, what the guidelines ask of text.
  mark(theme) {
    let colour = theme.background;
    for (let share = this.dark(theme) ? 40 : 50; share >= 15; share--) {
      colour = this.mix(this.MARK, theme.background, share / 100);
      if (this.contrast(theme.foreground, colour) >= 4.5) break;
    }
    return colour;
  },

  // Every colour of a theme, as "#RRGGBB": those it gives and those worked
  // out from them.
  //   page, text: the theme's own.
  //   side: the background of the list, a shade off the page: darker than a
  //     light page, lighter than a dark one, unless the theme gives its own.
  //   bar: the bars (the search field's, the editor's toolbar), between the two.
  //   line: the lines that part the panes.
  //   soft: the text that matters less (dates, excerpts, hints): the text
  //     thinned into the page, but never under 4.5 to 1 on any of the three
  //     backgrounds.
  //   link: links, and the background of the selected note, whose text is
  //     the page's colour: the accent, worked toward the text until 4.5 to 1.
  //   rule, mark: see rule() and mark().
  palette(theme) {
    let page = theme.background, text = theme.foreground, dark = this.dark(theme);
    let side = theme.side ?? this.mix(text, page, dark ? 0.06 : 0.05);
    let bar = this.mix(side, page, 0.5);
    let soft = text;
    for (let share = 55; share <= 100; share++) {
      soft = this.mix(text, page, share / 100);
      if ([page, side, bar].every(back => this.contrast(soft, back) >= 4.5)) break;
    }
    return {
      dark, page, text, side, bar, soft, accent: theme.accent,
      line: this.mix(text, page, 0.16),
      link: this.legible(theme.accent, page, text, 4.5),
      rule: this.rule(theme), mark: this.mark(theme)
    };
  },

  // A theme as the custom properties Zotero draws its windows and its note
  // editor with: [name, value] pairs. The explorer sets them on its root, the
  // page's sheet on the root of the editor's frame; everything under either
  // that is drawn with Zotero's properties, the explorer's own parts and
  // Zotero's alike, then takes the theme's colours. The names are Zotero's, as
  // found in Zotero 10 and 11 ("--color-…" are the colours, "--material-…"
  // what they are used for, "--fill-…" the text and its lighter shades): one
  // that Zotero renamed would simply leave its part in Zotero's colours.
  variables(theme) {
    let p = this.palette(theme);
    let faded = (colour, share) => `color-mix(in srgb,${colour} ${share}%,transparent)`;
    // A button: lighter than a light page, well off a dark one. A control (the knob of a switch): lighter still.
    let button = p.dark ? this.mix(p.text, p.page, 0.16) : this.mix("#FFFFFF", p.page, 0.6);
    let control = p.dark ? this.mix(p.text, p.page, 0.8) : "#FFFFFF";
    let colours = {
      background: p.page, background50: faded(p.page, 50), background70: faded(p.page, 70),
      toolbar: p.bar, sidepane: p.side, tabbar: p.side, menu: p.bar, button, control
    };
    let mixes = { quinary: this.mix(p.text, p.page, 0.05), quarternary: this.mix(p.text, p.page, 0.1) };
    let borders = { border: faded(p.text, 15), border50: faded(p.text, 8), panedivider: p.line };
    let list = [];
    for (let [name, value] of Object.entries(colours)) list.push([`--color-${name}`, value], [`--material-${name}`, value]);
    for (let [name, value] of Object.entries(borders)) list.push([`--color-${name}`, value], [`--material-${name}`, `1px solid ${value}`]);
    for (let [name, value] of Object.entries(mixes)) list.push([`--color-${name}-on-background`, value], [`--material-mix-${name}`, value]);
    list.push(
      ["--color-quarternary-on-sidepane", this.mix(p.text, p.side, 0.1)],
      ["--material-border-quinary", `1px solid ${faded(p.text, 6)}`], ["--material-border-quarternary", `1px solid ${faded(p.text, 12)}`],
      ["--fill-primary", p.text], ["--fill-secondary", p.soft], ["--fill-tertiary", faded(p.text, 30)],
      ["--fill-quarternary", faded(p.text, 12)], ["--fill-quinary", faded(p.text, 6)], ["--fill-senary", faded(p.text, 3)],
      // The accent: what is selected, the ring round what has the keyboard, the links.
      ["--color-accent", p.link], ["--color-accent-text", p.page],
      ["--accent-blue", p.link], ["--accent-blue10", faded(p.link, 10)], ["--accent-blue30", faded(p.link, 30)], ["--accent-blue50", faded(p.link, 50)],
      ["--color-focus-border", faded(p.link, 70)], ["--color-focus-search", faded(p.link, 70)],
      ["--color-scrollbar", faded(p.text, 35)], ["--color-scrollbar-hover", faded(p.text, 55)],
      // What is laid under the words searched for, in the list.
      ["--accent-highlight", p.mark]
    );
    return list;
  },

  // The style sheet that sets the editor's page so, or "" when Zotero's own
  // page is what is asked for. It goes in the editor's frame, over the
  // editor's own rules: hence the "!important".
  // The selectors and the custom properties are those of Zotero's note
  // editor, as found in Zotero 10: were they renamed, the rules would match
  // nothing and the page would go back to Zotero's own, without an error.
  css(values) {
    let settings = this.settings(values), rules = [];
    let core = "#editor-container .editor .editor-core", inner = core + " .primary-editor";
    // room: what is declared on the box around the text. body: on the text itself.
    let room = [], body = [];
    let theme = this.theme(settings.theme), colours = theme ? this.palette(theme) : null;
    if (colours) {
      let { page, text, dark } = colours;
      room.push(`--color-background:${page}!important`, `background-color:${page}!important`,
        `scrollbar-color:color-mix(in srgb,${text} 35%,transparent) transparent`);
      body.push(`color-scheme:${dark ? "dark" : "light"}!important`, `color:${text}!important`, `caret-color:${text}`);
    }
    // The titles, lists and tables of the note take it from the text; a
    // passage of code keeps the editor's own.
    let face = this.stack(settings.font);
    if (face) body.push(`font-family:${face}!important`);
    if (settings.width !== "full") room.push(`--editor-max-inner-width:${this.WIDTH[settings.width]}em!important`);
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
    if (body.length) rules.push(`${inner}{${body.join(";")}}`);
    if (colours) {
      let { page, text, dark, link, rule, mark } = colours;
      // A link must stay a link on any background: the theme's accent, made easy to read.
      rules.push(`${inner} a{color:${link}!important}`);
      rules.push(`${inner} .tableWrapper table,${inner} .tableWrapper table td,${inner} .tableWrapper table th`
        + `{border-color:color-mix(in srgb,${text} 28%,transparent)!important}`);
      // The bar of a quotation and the words searched for, in colours made of the theme's own.
      rules.push(`${inner} blockquote{border-color:${rule}!important}`);
      rules.push(`::highlight(znx-match){background-color:${mark}!important;color:${text}!important}`);
      // The links between notes.
      rules.push(`::highlight(znx-link){color:${link}!important}`);
      // The rest of the editor, its toolbar, its drop-downs and the bar of
      // its search, takes the theme through the properties Zotero draws
      // them with. The background is for the instant when Zotero makes its
      // editor anew for a note and nothing covers the frame: what shows
      // then must be the page, not white.
      let set = this.variables(theme).map(([name, value]) => `${name}:${value}!important`);
      rules.push(`:root{${set.join(";")};color-scheme:${dark ? "dark" : "light"}!important;background-color:${page}!important}`);
      // Zotero writes the colour of the toolbar's text as a fixed dark grey.
      rules.push(`#editor-container .editor .toolbar{color:${text}!important}`);
    }
    if (settings.line !== "normal") {
      rules.push(`${inner} p,${inner} ol li,${inner} ul li{line-height:${this.LINE[settings.line]}!important}`);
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

// The themes that can be chosen: Zotero's own page, then every theme.
NotePage.CHOICES = Object.freeze({ ...NotePage.CHOICES, theme: Object.freeze(["", ...NotePage.THEMES.map(theme => theme.name)]) });
