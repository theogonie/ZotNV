/* The page the open note is set on (page.js): colours, typeface, line length, margins, spacing, the editor's toolbar,
   and how the settings chosen in the panel reach the editor's frame. The panel itself is in panel.test.cjs. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, sleep, createZotero, createWindow, loadPlugin } = require("./helpers.cjs");

const { NotePage, NoteExplorer, NoteExplorerStrings } = loadPlugin(createZotero());
const CORE = "#editor-container .editor .editor-core", TEXT = CORE + " .primary-editor";
// The plugin runs in a scope of its own: its objects are compared by what they hold.
const plain = value => JSON.parse(JSON.stringify(value));

async function opened({ prefs = {}, notes = ["<h1>Carnet</h1><p>Un texte.</p>", "<h1>Autre</h1><p>Un autre texte.</p>"] } = {}) {
  let Zotero = createZotero();
  for (let [name, value] of Object.entries(prefs)) Zotero.Prefs.set("noteExplorer." + name, value);
  for (let note of notes) Zotero.addNote(note, { notify: false });
  let window = createWindow(Zotero), scope = loadPlugin(Zotero);
  let explorer = new scope.NoteExplorer(window, "jar:file:///plugin.xpi!/", "0.1.0");
  explorer.confirm = () => true;
  explorer.init();
  explorer.open();
  explorer.list.clientHeight = 600;
  await sleep(10);
  for (let end = Date.now() + 2000; Date.now() < end && explorer.store && !explorer.store.loaded; ) await sleep(5);
  let frame = explorer.editor.frame;
  // The page's sheets among those of the frame, as style sheets.
  let sheets = (from = frame) => from.sheets.map(uri => decodeURIComponent(uri.replace("data:text/css;charset=utf-8,", "")))
    .filter(css => css.includes(CORE) || css.includes(".primary-editor"));
  // The panel of the page, opened by its button if it is not open yet.
  let panel = () => {
    if (!explorer.panel.open) explorer.pageButton.dispatchEvent({ type: "click" });
    return explorer.panel.node;
  };
  // The choices of a setting in the panel; a click on one of them; and the values marked as in force.
  let radios = name => panel().querySelector(`[data-setting="${name}"]`).querySelectorAll('[role="radio"]');
  let choose = (name, value) => {
    let radio = radios(name).find(one => one.getAttribute("data-value") === value);
    radio.dispatchEvent({ type: "click" });
    return radio;
  };
  let chosen = name => radios(name).filter(one => one.getAttribute("aria-checked") === "true").map(one => one.getAttribute("data-value"));
  return { Zotero, window, explorer, frame, sheets, panel, radios, choose, chosen };
}

test("left alone, the page is Zotero's own but for the length of its lines", () => {
  let own = { theme: "", font: "", width: "medium", margins: "medium", line: "normal", paragraphs: "normal", toolbar: "shown", footer: true };
  assert.deepEqual(plain(NotePage.settings()), own);
  assert.deepEqual(plain(NotePage.settings({ theme: "pink", font: 12, width: 70, margins: null, line: "loose", paragraphs: "apart", toolbar: "sometimes", footer: "no" })),
    { ...own, line: "loose", paragraphs: "apart" });
  assert.equal(NotePage.changed(NotePage.settings()), false);
  assert.equal(NotePage.changed(NotePage.settings({ line: "tight" })), true);
  let css = NotePage.css(NotePage.DEFAULTS);
  assert.equal(css, `${CORE}{--editor-max-inner-width:${NotePage.WIDTH.medium}em!important}\n`
    + `${TEXT}{align-self:center!important;max-width:var(--editor-max-width)!important;`
    + "min-width:min(100%,var(--editor-max-width))!important;width:-moz-available!important}");
  // Every setting at what Zotero does: nothing is added to the editor.
  assert.equal(NotePage.css({ width: "full" }), "");
  for (let name of NotePage.NAMES) assert.ok(NotePage.CHOICES[name].includes(NotePage.DEFAULTS[name]), name);
  for (let name of NotePage.ALL) assert.equal(NotePage.named(NotePage.pref(name)), name);
  assert.equal(NotePage.named("noteZoom"), null);
});

test("the themes: the six pages of earlier versions are kept, and every page is easy to read", () => {
  let themes = NotePage.THEMES, named = name => NotePage.theme(name);
  // What was stored under these names since version 0.5 still means the same page.
  assert.deepEqual(plain(["paper", "cream", "peach", "grey", "night", "warmNight"].map(name => [named(name).background, named(name).foreground])), [
    ["#FAF4E8", "#121212"], ["#FAFAC8", "#000000"], ["#EDD1B0", "#000000"], ["#D7D7DB", "#15141A"], ["#121212", "#E0E0E0"], ["#282828", "#EBDBB2"]
  ]);
  assert.deepEqual(plain(NotePage.CHOICES.theme), ["", ...themes.map(theme => theme.name)]);
  assert.equal(new Set(themes.map(theme => theme.name)).size, themes.length, "no two themes share a name");
  assert.equal(new Set(themes.map(theme => theme.background + theme.foreground + theme.accent)).size, themes.length, "nor their colours");
  // Zotero's own and the light pages fill two rows of the panel, the dark ones the two after.
  assert.equal(NotePage.ROW, 7);
  assert.equal(themes.length, 4 * NotePage.ROW - 1);
  assert.deepEqual(themes.map(theme => NotePage.dark(theme)), themes.map((theme, at) => at >= 2 * NotePage.ROW - 1));
  for (let theme of themes) {
    for (let colour of [theme.background, theme.foreground, theme.accent, theme.side ?? "#000000"]) assert.match(colour, /^#[0-9A-F]{6}$/, theme.name);
    // The accessibility guidelines ask 7 to 1 of text, at their strictest level.
    assert.ok(NotePage.contrast(theme.background, theme.foreground) >= 7, theme.name);
    assert.equal(Object.isFrozen(theme), true);
  }
  // The pages whose colours come from studies of reading keep 10 to 1 and more.
  for (let name of ["paper", "cream", "peach", "grey", "night", "warmNight"]) assert.ok(NotePage.contrast(named(name).background, named(name).foreground) >= 10, name);
  assert.equal(Math.round(NotePage.contrast("#000000", "#FFFFFF")), 21);
  assert.equal(NotePage.theme("pink"), null);
  assert.equal(NotePage.theme(""), null, "Zotero's own page is no theme");
});

test("every colour worked out from a theme can be read where it is used", () => {
  for (let theme of NotePage.THEMES) {
    let p = NotePage.palette(theme), name = theme.name, apart = (one, other) => NotePage.contrast(one, other);
    assert.deepEqual([p.page, p.text, p.accent, p.dark], [theme.background, theme.foreground, theme.accent, NotePage.dark(theme)], name);
    if (theme.side) assert.equal(p.side, theme.side, name);
    // The list and the bars: a shade off the page, on which the text is still easy to read
    // (4.5 to 1 is what the guidelines ask of text; none goes under 6.5 there).
    for (let back of [p.side, p.bar]) {
      assert.ok(apart(back, p.page) < 1.4, `${name}: ${back} is a shade of the page`);
      assert.ok(apart(p.text, back) >= 6.5, `${name}: text on ${back} at ${apart(p.text, back).toFixed(2)}`);
      assert.ok(apart(p.soft, back) >= 4.5, `${name}: lesser text on ${back}`);
    }
    assert.notEqual(p.side, p.page, name);
    assert.ok(apart(p.soft, p.page) >= 4.5 && apart(p.soft, p.page) < apart(p.text, p.page), `${name}: lesser text on the page`);
    // Links, and the selected note, whose text is the page's colour on the link's.
    assert.ok(apart(p.link, p.page) >= 4.5, `${name}: link at ${apart(p.link, p.page).toFixed(2)}`);
    assert.ok(apart(p.link, p.side) >= 3, `${name}: the selected note stands out from the list`);
    // The accent is kept as it is wherever it can already be read.
    if (apart(theme.accent, p.page) >= 4.5) assert.equal(p.link, theme.accent, name);
    assert.ok(apart(p.line, p.page) >= 1.2 && apart(p.line, p.page) < 2, `${name}: the lines between the panes`);
  }
  // A colour that can be read is left alone; one that cannot is worked toward another until it can.
  assert.equal(NotePage.legible("#000000", "#FFFFFF", "#FFFFFF", 4.5), "#000000");
  let worked = NotePage.legible("#268BD2", "#FDF6E3", "#073642", 4.5);
  assert.notEqual(worked, "#268BD2");
  assert.ok(NotePage.contrast(worked, "#FDF6E3") >= 4.5 && NotePage.contrast(worked, "#FDF6E3") < 4.7, "and no further than needed");
  assert.equal(NotePage.legible("#FFFFFF", "#FFFFFF", "#000000", 30), "#000000", "what cannot be reached ends at the other colour");
});

test("a theme is handed to Zotero's windows and editor as the custom properties they are drawn with", () => {
  let theme = NotePage.theme("nord"), p = NotePage.palette(theme), list = NotePage.variables(theme), set = new Map(list);
  assert.equal(set.size, list.length, "each property once");
  for (let [name, value] of list) {
    assert.match(name, /^--(?:color|material|fill|accent)-[a-z0-9-]+$/, name);
    assert.ok(typeof value === "string" && value && !/[;{}!]/.test(value), name);
  }
  assert.deepEqual(["--material-background", "--material-sidepane", "--material-toolbar", "--fill-primary", "--fill-secondary", "--color-accent", "--color-accent-text",
    "--color-panedivider", "--material-panedivider", "--accent-highlight"].map(name => set.get(name)),
  [p.page, p.side, p.bar, p.text, p.soft, p.link, p.page, p.line, `1px solid ${p.line}`, p.mark]);
  assert.deepEqual([p.page, p.side, p.text, p.link], ["#2E3440", "#3B4252", "#D8DEE9", "#88C0D0"]);
  assert.equal(set.get("--fill-quinary"), "color-mix(in srgb,#D8DEE9 6%,transparent)");
  // What Zotero's sheets use for a colour and for its use go together.
  for (let name of ["background", "toolbar", "sidepane", "tabbar", "menu", "button", "control"]) assert.equal(set.get("--color-" + name), set.get("--material-" + name), name);
  // Every theme gives the same properties: one that follows another leaves nothing of it behind.
  for (let other of NotePage.THEMES) assert.deepEqual(NotePage.variables(other).map(([name]) => name), list.map(([name]) => name), other.name);
});

test("colours reach the page, its text, its links and its tables, and the rest of the editor through Zotero's properties", () => {
  let css = NotePage.css({ theme: "night", width: "full" }), rules = css.split("\n"), night = NotePage.theme("night");
  assert.equal(rules[0], `${CORE}{--color-background:#121212!important;background-color:#121212!important;`
    + "scrollbar-color:color-mix(in srgb,#E0E0E0 35%,transparent) transparent}");
  assert.equal(rules[1], `${TEXT}{color-scheme:dark!important;color:#E0E0E0!important;caret-color:#E0E0E0}`);
  assert.equal(rules[2], `${TEXT} a{color:#8AB4F8!important}`);
  assert.ok(rules[3].startsWith(`${TEXT} .tableWrapper table,`));
  assert.deepEqual(rules.slice(4, 7), [
    `${TEXT} blockquote{border-color:#8AB4F8!important}`,
    "::highlight(znx-match){background-color:#71460B!important;color:#E0E0E0!important}",
    "::highlight(znx-link){color:#8AB4F8!important}"
  ]);
  // The frame's root: every property of the theme, over Zotero's own, then what shows between two notes.
  let root = ":root{" + NotePage.variables(night).map(([name, value]) => `${name}:${value}!important`).join(";")
    + ";color-scheme:dark!important;background-color:#121212!important}";
  assert.equal(rules[7], root);
  assert.equal(rules[8], "#editor-container .editor .toolbar{color:#E0E0E0!important}");
  assert.equal(rules.length, 9);
  let light = NotePage.css({ theme: "peach", width: "full" });
  assert.ok(light.includes("color-scheme:light!important;color:#000000!important"));
  assert.ok(light.includes("::highlight(znx-match){background-color:#F6B358!important;color:#000000!important}"));
  assert.ok(light.includes(`${TEXT} blockquote{border-color:#9A4A1F!important}`));
  assert.ok(light.includes(";color-scheme:light!important;background-color:#EDD1B0!important}"));
  assert.ok(light.includes("::highlight(znx-link){color:#94471E!important}"));
});

test("the bar of a quotation and the words looked for are made of the theme's own colours", () => {
  assert.equal(NotePage.mix("#000000", "#FFFFFF", 0.5), "#808080");
  assert.equal(NotePage.mix("#FF9500", "#EDD1B0", 1), "#FF9500");
  for (let theme of NotePage.THEMES) {
    let bar = NotePage.rule(theme), mark = NotePage.mark(theme), dark = NotePage.dark(theme), name = theme.name;
    // The bar: the accent, at 3 to 1 against the page at least, which the accessibility guidelines ask of a
    // drawing that means something. Zotero's light blue has 1.04 to 1 on peach and 12 to 1 on the dark pages.
    assert.ok(NotePage.contrast(bar, theme.background) >= 3, `${name}: bar ${bar}`);
    if (NotePage.contrast(theme.accent, theme.background) >= 3) assert.equal(bar, theme.accent, name);
    // The marks: plainly not the page, darker than a light one and lighter than a dark one, and the text still
    // easy to read on them (4.5 to 1 is asked of text).
    assert.ok(NotePage.contrast(mark, theme.background) >= 1.2, `${name}: mark ${mark} against the page`);
    assert.equal(NotePage.luminance(mark) > NotePage.luminance(theme.background), dark, name);
    assert.ok(NotePage.contrast(theme.foreground, mark) >= 4.5, `${name}: text on ${mark}`);
    let css = NotePage.css({ theme: name, width: "full" });
    assert.ok(css.includes(`${TEXT} blockquote{border-color:${bar}!important}`), name);
    assert.ok(css.includes(`::highlight(znx-match){background-color:${mark}!important;color:${theme.foreground}!important}`), name);
    // What shows for an instant between two notes, when Zotero has taken its editor away: the page, not white.
    assert.ok(css.includes(`;background-color:${theme.background}!important}`), name);
  }
  // The marks of the six first pages are what they were; on them the text keeps 7 to 1 where the page is light.
  let first = ["paper", "cream", "peach", "grey", "night", "warmNight"].map(name => NotePage.theme(name));
  assert.deepEqual(plain(first.map(theme => NotePage.mark(theme))), ["#FDC574", "#FDC864", "#F6B358", "#EBB66E", "#71460B", "#7E5418"]);
  for (let theme of first) assert.ok(NotePage.contrast(theme.foreground, NotePage.mark(theme)) >= (NotePage.dark(theme) ? 4.5 : 7), theme.name);
  // Where the text is not that far from the page, less orange goes into the marks.
  let forest = NotePage.theme("forest");
  assert.notEqual(NotePage.mark(forest), NotePage.mix(NotePage.MARK, forest.background, 0.4));
  // Zotero's own page keeps Zotero's bar, marks and frame.
  let plainPage = NotePage.css({ width: "full", margins: "large", line: "loose", paragraphs: "apart", font: "Charter" });
  assert.equal(/blockquote\{border-color|::highlight|:root|--material/.test(plainPage), false);
});

test("line length, margins, line spacing and paragraphs each have their rule", () => {
  let only = settings => NotePage.css({ width: "full", ...settings });
  for (let [width, measure] of Object.entries(NotePage.WIDTH)) {
    assert.ok(NotePage.css({ width }).startsWith(`${CORE}{--editor-max-inner-width:${measure}em!important}`), width);
  }
  // In ems, not in widths of a 0: the column must not change with the typeface.
  assert.equal(/\dch\b/.test(NotePage.css({ width: "narrow", font: "Palatino", theme: "nord", margins: "large" })), false);
  assert.ok(NotePage.WIDTH.narrow < NotePage.WIDTH.medium && NotePage.WIDTH.medium < NotePage.WIDTH.wide);
  assert.equal(only({ margins: "small" }), `${CORE}{--editor-padding-inline:14px!important;--editor-padding-block:12px!important}`);
  assert.equal(only({ margins: "larger" }), `${CORE}{--editor-padding-inline:96px!important;--editor-padding-block:48px!important}`);
  assert.equal(only({ line: "loose" }), `${TEXT} p,${TEXT} ol li,${TEXT} ul li{line-height:1.7!important}`);
  assert.equal(only({ line: "tight" }).includes("line-height:1.35!important"), true);
  // Left for Zotero's own rules to win: the first and last lines of a note, lists, tables.
  assert.equal(only({ paragraphs: "apart" }), ".primary-editor>p,.primary-editor blockquote>p{margin-block:1.5em}");
  assert.equal(only({ paragraphs: "close" }), ".primary-editor>p,.primary-editor blockquote>p{margin-block:0.45em}");
  let all = NotePage.css({ theme: "paper", width: "narrow", margins: "large", line: "looser", paragraphs: "apart" });
  assert.equal(all.split("\n").length, 11);
  assert.ok(all.includes(`--editor-max-inner-width:${NotePage.WIDTH.narrow}em!important;--editor-padding-inline:56px!important`));
});

test("the editor's toolbar is shown as Zotero has it, hidden, or laid over the note while text is selected", () => {
  let only = settings => NotePage.css({ width: "full", ...settings });
  let EDITOR = "#editor-container .editor", BAR = EDITOR + " .toolbar";
  assert.deepEqual(plain(NotePage.CHOICES.toolbar), ["shown", "selection", "hidden"]);
  assert.equal(NotePage.DEFAULTS.toolbar, "shown");
  // What may be stored, and what is made of anything else.
  for (let value of NotePage.CHOICES.toolbar) assert.equal(NotePage.valid("toolbar", value), value);
  for (let bad of ["", "always", "Hidden", true, null, 0, undefined]) {
    assert.equal(NotePage.valid("toolbar", bad), undefined, String(bad));
    assert.equal(NotePage.settings({ toolbar: bad }).toolbar, "shown", String(bad));
  }
  assert.equal(NotePage.pref("toolbar"), "pageToolbar");
  assert.equal(NotePage.named("pageToolbar"), "toolbar");
  assert.equal(NotePage.changed(NotePage.settings({ toolbar: "hidden" })), true, "a toolbar put away is something to reset");
  assert.equal(NotePage.changed(NotePage.settings({ toolbar: "selection" })), true);

  // Shown: nothing is added, the toolbar is Zotero's.
  assert.equal(only({ toolbar: "shown" }), "");
  assert.equal(NotePage.css({ toolbar: "shown" }), NotePage.css(NotePage.DEFAULTS));
  // Hidden: not drawn at all, and nothing else.
  assert.equal(only({ toolbar: "hidden" }), `${BAR}{display:none!important}`);

  // Over a selection: six rules.
  let rules = only({ toolbar: "selection" }).split("\n");
  assert.equal(rules.length, 6);
  // It gives back the height Zotero gives it, lies over the text and under the editor's popups, lets nothing show
  // through, and neither shows nor takes a click.
  assert.equal(NotePage.TOOLBAR.height, 41);
  assert.equal(rules[0], `${BAR}{position:relative!important;z-index:50!important;margin-bottom:-41px!important;`
    + "background-color:Canvas!important;background-image:linear-gradient(var(--material-toolbar),var(--material-toolbar))!important;"
    + "opacity:0;pointer-events:none;transition:opacity .15s ease}");
  // It shows while text is selected, while the pointer or the keyboard is in it, and while a drop-down is open.
  assert.equal(rules[1], `:root[znx-selection] ${BAR},${BAR}:hover,${BAR}:focus-within{opacity:1;pointer-events:auto}`);
  assert.equal(rules[2], `${BAR}:has(.popup){opacity:1;pointer-events:auto}`);
  // The search inside the note and a notice stay above it.
  assert.equal(rules[3], `${EDITOR} .findbar,${EDITOR} .noticebar{order:-1}`);
  // The first line of the note starts under where the toolbar shows, whatever the margins.
  assert.equal(rules[4], `${EDITOR} .editor-core .primary-editor{padding-top:max(var(--editor-padding-block),49px)!important}`);
  assert.equal(rules[5], `@media (prefers-reduced-motion:reduce){${BAR}{transition:none}}`);
  // With the other settings, its rules come last and change none of theirs.
  let rest = NotePage.css({ theme: "night", margins: "larger", line: "loose" });
  for (let value of ["selection", "hidden"]) {
    let both = NotePage.css({ theme: "night", margins: "larger", line: "loose", toolbar: value });
    assert.equal(both, rest + "\n" + only({ toolbar: value }), value);
  }
  // Nothing of it reaches the text of the note.
  assert.equal(/\.ProseMirror|\.primary-editor [a-z]/.test(only({ toolbar: "selection" })), false);
});

test("every setting has its preference, its default and its name in both languages", () => {
  let defaults = fs.readFileSync(path.join(ROOT, "prefs.js"), "utf8");
  for (let name of NotePage.ALL) {
    assert.ok(defaults.includes(`pref("extensions.zotero.noteExplorer.${NotePage.pref(name)}", ${JSON.stringify(NotePage.DEFAULTS[name])});`), name);
    assert.ok(NoteExplorer.LIVE_PREFS.includes(NotePage.pref(name)), name);
  }
  for (let language of ["en", "fr"]) {
    let strings = NoteExplorerStrings[language];
    let keys = ["page", "page.reset", "page.font.none", ...NotePage.ALL.map(name => "page." + name), ...NotePage.KINDS.map(kind => "page.font." + kind)];
    for (let key of keys) assert.ok(strings[key], `${language} ${key}`);
    for (let name of NotePage.NAMES) {
      let labels = NotePage.CHOICES[name].map(value => strings[`page.${name}.${value || "none"}`]);
      assert.ok(labels.every(Boolean), `${language} ${name}`);
      assert.equal(new Set(labels).size, labels.length, `${language} ${name}: no two choices read the same`);
    }
  }
});

test("the page's sheet goes in the editor's frame and follows what the panel chooses", async () => {
  let { Zotero, explorer, sheets, panel, choose, chosen } = await opened();
  assert.deepEqual(sheets(), [NotePage.css(NotePage.DEFAULTS)], "from the start, before a note is shown");
  assert.equal(explorer.root.hasAttribute("data-page"), false);
  let reset = () => panel().querySelector(".znx-panel-reset");
  assert.equal(reset().disabled, true, "nothing to reset yet");
  assert.deepEqual(panel().querySelectorAll(".znx-panel-title").map(title => title.textContent),
    ["Thème", "Police", "Taille du texte", "Longueur des lignes", "Marges", "Interligne", "Paragraphes", "Barre de mise en forme"]);

  choose("theme", "night");
  assert.equal(explorer.panel.open, true, "the panel stays open, to try another");
  assert.deepEqual(sheets(), [NotePage.css({ theme: "night" })], "one sheet at a time");
  assert.equal(Zotero.Prefs.get("noteExplorer.pageTheme"), "night");
  assert.equal(explorer.root.getAttribute("data-page"), "dark");
  assert.equal(explorer.root.style["--znx-page-background"], "#121212");
  assert.equal(explorer.root.style["--znx-page-foreground"], "#E0E0E0");
  // The explorer itself takes the theme: the list, the bars and the lines, through Zotero's own properties.
  let onRoot = theme => NotePage.variables(NotePage.theme(theme)).every(([name, value]) => explorer.root.style[name] === value);
  assert.equal(onRoot("night"), true);
  assert.equal(explorer.root.style["--material-sidepane"], NotePage.palette(NotePage.theme("night")).side);
  choose("theme", "cream");
  assert.equal(explorer.root.getAttribute("data-page"), "light");
  assert.deepEqual([onRoot("cream"), onRoot("night")], [true, false], "the theme before leaves nothing behind");
  choose("width", "narrow");
  choose("margins", "large");
  choose("line", "loose");
  choose("paragraphs", "apart");
  let all = { theme: "cream", width: "narrow", margins: "large", line: "loose", paragraphs: "apart" };
  assert.deepEqual(sheets(), [NotePage.css(all)]);
  for (let [name, value] of Object.entries(all)) assert.equal(Zotero.Prefs.get("noteExplorer." + NotePage.pref(name)), value, name);
  // The panel shows what is in force, at once and when it is opened again.
  let marks = () => ["theme", "font", "width", "margins", "line", "paragraphs", "toolbar"].map(name => chosen(name));
  assert.deepEqual(marks(), [["cream"], [""], ["narrow"], ["large"], ["loose"], ["apart"], ["shown"]]);
  explorer.pageButton.dispatchEvent({ type: "click" });
  assert.equal(explorer.panel.open, false);
  assert.deepEqual(marks(), [["cream"], [""], ["narrow"], ["large"], ["loose"], ["apart"], ["shown"]]);
  assert.equal(reset().disabled, false);
  reset().dispatchEvent({ type: "click" });
  assert.deepEqual(sheets(), [NotePage.css(NotePage.DEFAULTS)]);
  assert.equal(explorer.root.hasAttribute("data-page"), false);
  assert.equal("--znx-page-background" in explorer.root.style, false);
  assert.deepEqual(Object.keys(explorer.root.style).filter(name => /^--(?:color|material|fill|accent)-/.test(name)), [], "back to Zotero's colours");
  for (let name of NotePage.ALL) assert.equal(Zotero.Prefs.get("noteExplorer." + NotePage.pref(name)), NotePage.DEFAULTS[name], name);
  // The whole width, and nothing else changed: the editor is left as Zotero made it.
  choose("width", "full");
  assert.deepEqual(sheets(), []);
  assert.equal(Zotero.errors.length, 0);
});

test("the page survives a reload of the frame, follows a preference changed elsewhere, and goes with the tab", async () => {
  let { Zotero, window, explorer, frame, sheets } = await opened({ prefs: { pageTheme: "paper", pageLine: "pink", pageWidth: "wide" } });
  let settings = { theme: "paper", width: "wide" };
  assert.deepEqual(sheets(), [NotePage.css(settings)], "what was kept is used, and an unknown value ignored");
  // The frame reloads: its document, and the sheets put in it, are new.
  // The window is the same one; the sheets it held went with the old document.
  let fresh = { sheets: [] };
  frame.sheets.length = 0;
  frame.contentWindow.windowUtils.loadSheetUsingURIString = uri => fresh.sheets.push(uri);
  frame.contentWindow.windowUtils.removeSheetUsingURIString = uri => {
    if (!fresh.sheets.includes(uri)) throw new Error("no such sheet");
    fresh.sheets.splice(fresh.sheets.indexOf(uri), 1);
  };
  frame.contentDocument = { ...frame.contentDocument };
  frame.dispatchEvent({ type: "load" });
  assert.deepEqual(sheets(fresh), [NotePage.css(settings)]);
  // Showing another note changes nothing to it.
  explorer.input.dispatchEvent({ type: "keydown", key: "ArrowDown" });
  await sleep(450);
  assert.equal(sheets(fresh).length, 1);
  Zotero.Prefs.set("noteExplorer.pageMargins", "small");
  await sleep(20);
  assert.deepEqual(sheets(fresh), [NotePage.css({ ...settings, margins: "small" })]);
  Zotero.Prefs.set("noteExplorer.pageMargins", "enormous");
  await sleep(20);
  assert.deepEqual(sheets(fresh), [NotePage.css(settings)], "an unknown value is the default");
  // A frame that refuses the sheet is reported, and the explorer goes on.
  let before = Zotero.errors.length;
  frame.contentWindow.windowUtils.loadSheetUsingURIString = () => { throw new Error("refused"); };
  Zotero.Prefs.set("noteExplorer.pageLine", "tight");
  await sleep(20);
  assert.equal(Zotero.errors.length, before + 1);
  frame.contentWindow.windowUtils.loadSheetUsingURIString = uri => fresh.sheets.push(uri);
  Zotero.Prefs.set("noteExplorer.pageLine", "loose");
  await sleep(20);
  assert.deepEqual(sheets(fresh), [NotePage.css({ ...settings, line: "loose" })]);
  window.Zotero_Tabs.close(explorer.tab.id);
  await sleep(20);
  assert.deepEqual(fresh.sheets, [], "closing the tab takes the sheet out");
  assert.equal(Zotero.errors.length, before + 1);
});

test("a typeface has its rule, a name that cannot be trusted has none, and a kind stands in for what is missing", () => {
  let only = settings => NotePage.css({ width: "full", ...settings });
  assert.equal(only({ font: "Georgia" }), `${TEXT}{font-family:"Georgia",serif!important}`);
  assert.equal(only({ font: "  helvetica   neue " }), `${TEXT}{font-family:"helvetica neue",sans-serif!important}`, "spaces tidied, the kind found whatever the case");
  assert.equal(only({ font: "Luciole" }), `${TEXT}{font-family:"Luciole",sans-serif!important}`);
  assert.equal(only({ font: "Menlo" }), `${TEXT}{font-family:"Menlo",monospace!important}`);
  // One the page does not know: what it lacks is drawn as Zotero would have.
  assert.equal(only({ font: "Ma Police à moi" }), `${TEXT}{font-family:"Ma Police à moi",var(--font-family)!important}`);
  for (let bad of ['Georgia";}body{display:none', "a\\b", "x".repeat(81), "url(https://example.org/f)", "serif;color:red", "", "   ", null, 12]) {
    assert.equal(only({ font: bad }), "", String(bad));
    assert.equal(NotePage.settings({ font: bad }).font, "");
  }
  // Beside the other settings, in the rule of the text.
  let all = NotePage.css({ theme: "paper", font: "Georgia" });
  assert.ok(all.includes(`color:#121212!important`) && all.includes(`font-family:"Georgia",serif!important;align-self:center!important`));
  assert.equal(NotePage.changed(NotePage.settings({ font: "Georgia" })), true);
  assert.equal(NotePage.changed(NotePage.settings({ footer: false })), true);
  // No typeface is in two kinds, and every kind has what stands in for it.
  let names = NotePage.KINDS.flatMap(kind => NotePage.FONTS[kind].map(name => NotePage.fold(name)));
  assert.equal(new Set(names).size, names.length);
  for (let kind of NotePage.KINDS) {
    assert.ok(NotePage.GENERIC[kind] && NotePage.OFFERED[kind] > 0, kind);
    for (let name of NotePage.FONTS[kind]) assert.equal(NotePage.cleanFont(name), name, name);
  }
});

test("only the typefaces the computer has are offered, the best of each kind first", () => {
  let computer = ["Zapfino", "Times New Roman", "georgia", "Palatino Linotype", "Palatino", "Arial", "Luciole", "Menlo", "Courier New", "Bad\"Name", "Literata"];
  let { groups, other } = NotePage.offered(computer);
  assert.deepEqual(plain(groups), [
    { kind: "serif", names: ["Literata", "Palatino", "georgia", "Times New Roman"] },
    { kind: "sans", names: ["Arial"] },
    { kind: "legible", names: ["Luciole"] },
    { kind: "mono", names: ["Menlo", "Courier New"] }
  ], "as the computer names them, in the page's order, and one Palatino");
  assert.equal(other, "");
  // The one in use, when it is not among them, is kept apart.
  assert.equal(NotePage.offered(computer, "Zapfino").other, "Zapfino");
  assert.equal(NotePage.offered(computer, "GEORGIA").other, "");
  assert.equal(NotePage.offered(computer, "Absente").other, "Absente");
  // No more of a kind than the menu has room for.
  let many = NotePage.offered(NotePage.FONTS.serif);
  assert.equal(many.groups[0].names.length, NotePage.OFFERED.serif);
  assert.deepEqual(plain(NotePage.offered([]).groups), []);
  assert.deepEqual(plain(NotePage.offered(null, "")), { groups: [], other: "" });
});

test("the panel offers the computer's typefaces and hides the tags and links under the note", async () => {
  let { Zotero, window, explorer, sheets, panel, radios, choose, chosen } = await opened();
  window.fonts = ["Georgia", "Zapfino", "Arial", "Menlo"];
  // The list, as it reads from top to bottom: the choices, and the captions of the kinds between them.
  let list = () => panel().querySelector(".znx-fonts");
  let lines = () => {
    let read = node => node.elements.flatMap(child => (child.getAttribute("role") === "radio" || child.classList.contains("znx-font-kind") ? [child] : read(child)));
    return read(list());
  };
  assert.deepEqual(lines().map(line => line.textContent),
    ["Celle de Zotero", "Avec empattements", "Georgia", "Sans empattements", "Arial", "À chasse fixe", "Menlo"]);
  assert.deepEqual(chosen("font"), [""]);
  assert.deepEqual(lines().filter(line => line.getAttribute("role") !== "radio").map(line => line.textContent),
    ["Avec empattements", "Sans empattements", "À chasse fixe"], "the kinds are captions, not choices");
  assert.deepEqual(list().querySelectorAll('[role="group"]').map(group => group.getAttribute("aria-label")),
    ["Avec empattements", "Sans empattements", "À chasse fixe"], "and each names the typefaces under it");
  assert.equal(radios("font")[1].style.fontFamily, '"Georgia",serif', "each name in its own typeface");
  assert.equal(radios("font")[0].style.fontFamily, undefined, "Zotero's own in the typeface of the panel");

  choose("font", "Georgia");
  assert.equal(explorer.panel.open, true);
  assert.deepEqual(sheets(), [NotePage.css({ font: "Georgia" })]);
  assert.equal(Zotero.Prefs.get("noteExplorer.pageFont"), "Georgia");
  assert.deepEqual(chosen("font"), ["Georgia"]);
  // One typed in the settings: used, and shown in the panel although the page does not know it.
  Zotero.Prefs.set("noteExplorer.pageFont", "Zapfino");
  await sleep(20);
  assert.deepEqual(sheets(), [NotePage.css({ font: "Zapfino" })]);
  assert.deepEqual(lines().slice(0, 2).map(line => line.textContent), ["Celle de Zotero", "Zapfino"], "the list is made again while the panel is open");
  assert.deepEqual(chosen("font"), ["Zapfino"]);
  // A name that cannot be trusted is not used.
  Zotero.Prefs.set("noteExplorer.pageFont", 'x";}*{display:none');
  await sleep(20);
  assert.deepEqual(sheets(), [NotePage.css(NotePage.DEFAULTS)]);
  assert.deepEqual(chosen("font"), [""]);

  // The tags and links under the note.
  let footer = () => panel().querySelector(".znx-panel-box");
  let tick = on => {
    footer().checked = on;
    footer().dispatchEvent({ type: "change" });
  };
  assert.equal(footer().parentNode.textContent, "Marqueurs et liens sous la note");
  assert.deepEqual([footer().getAttribute("type"), footer().checked], ["checkbox", true]);
  assert.equal(explorer.root.hasAttribute("data-footer"), false);
  tick(false);
  assert.equal(explorer.panel.open, true);
  assert.equal(explorer.root.getAttribute("data-footer"), "hidden");
  assert.equal(Zotero.Prefs.get("noteExplorer.pageFooter"), false);
  assert.deepEqual(sheets(), [NotePage.css(NotePage.DEFAULTS)], "nothing changes in the editor's frame");
  assert.equal(footer().checked, false);
  let reset = () => panel().querySelector(".znx-panel-reset");
  assert.equal(reset().disabled, false, "something to reset");
  // Changed elsewhere, it follows, and so does its tick; the reset brings both back.
  Zotero.Prefs.set("noteExplorer.pageFooter", true);
  await sleep(20);
  assert.equal(explorer.root.hasAttribute("data-footer"), false);
  assert.equal(footer().checked, true);
  choose("font", "Menlo");
  tick(false);
  reset().dispatchEvent({ type: "click" });
  assert.equal(explorer.root.hasAttribute("data-footer"), false);
  assert.deepEqual(sheets(), [NotePage.css(NotePage.DEFAULTS)]);
  assert.equal(Zotero.Prefs.get("noteExplorer.pageFont"), "");
  assert.equal(Zotero.Prefs.get("noteExplorer.pageFooter"), true);
  assert.deepEqual([chosen("font"), footer().checked, reset().disabled], [[""], true, true]);
  // A computer that will not list its typefaces: reported once, and the panel still opens.
  let before = Zotero.errors.length;
  assert.equal(before, 0);
  explorer.pageButton.dispatchEvent({ type: "click" });
  explorer.fontFamilies = null;
  window.Components = null;
  assert.deepEqual(lines().map(line => line.textContent), ["Celle de Zotero"]);
  assert.equal(Zotero.errors.length, before + 1);
});

test("the rule that hides the tags and links reaches the explorer's own editor only", () => {
  let css = fs.readFileSync(path.join(ROOT, "explorer.css"), "utf8");
  assert.ok(/#znx-root\[data-footer="hidden"\] note-editor\.znx-editor #links-container \{\s*display: none;\s*\}/.test(css));
});
