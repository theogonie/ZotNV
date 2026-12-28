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
  assert.equal(css, `${CORE}{--editor-max-inner-width:${NotePage.WIDTH.medium}ch!important}\n`
    + `${TEXT}{align-self:center!important;max-width:var(--editor-max-width)!important;`
    + "min-width:min(100%,var(--editor-max-width))!important;width:-moz-available!important}");
  // Every setting at what Zotero does: nothing is added to the editor.
  assert.equal(NotePage.css({ width: "full" }), "");
  for (let name of NotePage.NAMES) assert.ok(NotePage.CHOICES[name].includes(NotePage.DEFAULTS[name]), name);
  for (let name of NotePage.ALL) assert.equal(NotePage.named(NotePage.pref(name)), name);
  assert.equal(NotePage.named("noteZoom"), null);
});

test("the six colour pairs are those of ZotEpub, and each is easy to read", () => {
  assert.deepEqual(plain(NotePage.PAIRS.map(pair => [pair.name, pair.background, pair.foreground])), [
    ["paper", "#FAF4E8", "#121212"], ["cream", "#FAFAC8", "#000000"], ["peach", "#EDD1B0", "#000000"],
    ["grey", "#D7D7DB", "#15141A"], ["night", "#121212", "#E0E0E0"], ["warmNight", "#282828", "#EBDBB2"]
  ]);
  assert.deepEqual(plain(NotePage.CHOICES.theme), ["", ...NotePage.PAIRS.map(pair => pair.name)]);
  for (let pair of NotePage.PAIRS) {
    // The accessibility guidelines ask 7 to 1 for their strictest level.
    assert.ok(NotePage.contrast(pair.background, pair.foreground) >= 10, pair.name);
    assert.equal(NotePage.dark(pair), ["night", "warmNight"].includes(pair.name), pair.name);
  }
  assert.equal(Math.round(NotePage.contrast("#000000", "#FFFFFF")), 21);
  assert.equal(NotePage.pair("pink"), null);
});

test("colours reach the page, its text, its links and its tables, and nothing else of the editor", () => {
  let css = NotePage.css({ theme: "night", width: "full" }), rules = css.split("\n");
  assert.equal(rules[0], `${CORE}{--color-background:#121212!important;background-color:#121212!important;`
    + "scrollbar-color:color-mix(in srgb,#E0E0E0 35%,transparent) transparent}");
  assert.ok(rules[1].startsWith(`${TEXT}{color-scheme:dark!important;color:#E0E0E0!important;caret-color:#E0E0E0;--fill-primary:#E0E0E0!important;`));
  assert.ok(rules[1].includes("--fill-quinary:color-mix(in srgb,#E0E0E0 6%,transparent)!important"));
  assert.ok(!rules[1].includes("max-width"), "the whole width is kept when asked");
  assert.equal(rules[2], `${TEXT} a{color:color-mix(in srgb,#4072e5 70%,#E0E0E0)!important}`);
  assert.ok(rules[3].startsWith(`${TEXT} .tableWrapper table,`));
  assert.deepEqual(rules.slice(4), [
    `${TEXT} blockquote{border-color:#626262!important}`,
    "::highlight(znx-match){background-color:#71460B!important;color:#E0E0E0!important}",
    "::highlight(znx-link){color:#7fb0ff!important}",
    ":root{background-color:#121212!important}"
  ]);
  // Every rule but the marks' and the frame's is held inside the page: the toolbar keeps Zotero's colours.
  for (let rule of rules.slice(0, 5)) assert.ok(rule.startsWith(CORE), rule);
  let light = NotePage.css({ theme: "peach", width: "full" });
  assert.ok(light.includes("color-scheme:light!important;color:#000000!important"));
  assert.ok(light.includes("::highlight(znx-match){background-color:#F6B358!important;color:#000000!important}"));
  assert.ok(light.includes(`${TEXT} blockquote{border-color:#857563!important}`));
  assert.ok(light.endsWith(":root{background-color:#EDD1B0!important}"));
  assert.ok(light.includes("::highlight(znx-link){color:#2e6fd9!important}"));
});

test("the bar of a quotation and the words looked for are made of the page's own colours", () => {
  assert.equal(NotePage.mix("#000000", "#FFFFFF", 0.5), "#808080");
  assert.equal(NotePage.mix("#FF9500", "#EDD1B0", 1), "#FF9500");
  for (let pair of NotePage.PAIRS) {
    let bar = NotePage.rule(pair), mark = NotePage.mark(pair), dark = NotePage.dark(pair);
    // The bar: 3 to 1 against the page, which the accessibility guidelines ask of a drawing that means something,
    // and no more than is needed. Zotero's light blue has 1.04 to 1 on peach and 12 to 1 on the dark pages.
    let stands = NotePage.contrast(bar, pair.background);
    assert.ok(stands >= 3 && stands < 3.2, `${pair.name}: bar ${bar} at ${stands.toFixed(2)}`);
    assert.ok(NotePage.contrast("#ADD8E6", pair.background) < 1.5 || dark, pair.name);
    // The marks: plainly not the page, darker than a light one and lighter than a dark one, and the text still
    // easy to read on them (4.5 to 1 is asked of text, 7 to 1 at the strictest level).
    assert.ok(NotePage.contrast(mark, pair.background) >= 1.2, `${pair.name}: mark ${mark} against the page`);
    assert.equal(NotePage.luminance(mark) > NotePage.luminance(pair.background), dark, pair.name);
    assert.ok(NotePage.contrast(pair.foreground, mark) >= (dark ? 4.5 : 7), `${pair.name}: text on ${mark}`);
    let css = NotePage.css({ theme: pair.name, width: "full" });
    assert.ok(css.includes(`${TEXT} blockquote{border-color:${bar}!important}`), pair.name);
    assert.ok(css.includes(`::highlight(znx-match){background-color:${mark}!important;color:${pair.foreground}!important}`), pair.name);
    // What shows for an instant between two notes, when Zotero has taken its editor away: the page, not white.
    assert.ok(css.includes(`:root{background-color:${pair.background}!important}`), pair.name);
  }
  assert.deepEqual(plain(NotePage.PAIRS.map(pair => [NotePage.rule(pair), NotePage.mark(pair)])), [
    ["#8F8C86", "#FDC574"], ["#919174", "#FDC864"], ["#857563", "#F6B358"], ["#7A797E", "#EBB66E"], ["#626262", "#71460B"], ["#787161", "#7E5418"]
  ]);
  // Zotero's own page keeps Zotero's bar, marks and frame.
  let plainPage = NotePage.css({ width: "full", margins: "large", line: "loose", paragraphs: "apart", font: "Charter" });
  assert.equal(/blockquote\{border-color|::highlight|:root/.test(plainPage), false);
});

test("line length, margins, line spacing and paragraphs each have their rule", () => {
  let only = settings => NotePage.css({ width: "full", ...settings });
  for (let [width, measure] of Object.entries(NotePage.WIDTH)) {
    assert.ok(NotePage.css({ width }).startsWith(`${CORE}{--editor-max-inner-width:${measure}ch!important}`), width);
  }
  assert.ok(NotePage.WIDTH.narrow < NotePage.WIDTH.medium && NotePage.WIDTH.medium < NotePage.WIDTH.wide);
  assert.equal(only({ margins: "small" }), `${CORE}{--editor-padding-inline:14px!important;--editor-padding-block:12px!important}`);
  assert.equal(only({ margins: "larger" }), `${CORE}{--editor-padding-inline:96px!important;--editor-padding-block:48px!important}`);
  assert.equal(only({ line: "loose" }), `${TEXT} p,${TEXT} ol li,${TEXT} ul li{line-height:1.7!important}`);
  assert.equal(only({ line: "tight" }).includes("line-height:1.35!important"), true);
  // Left for Zotero's own rules to win: the first and last lines of a note, lists, tables.
  assert.equal(only({ paragraphs: "apart" }), ".primary-editor>p,.primary-editor blockquote>p{margin-block:1.5em}");
  assert.equal(only({ paragraphs: "close" }), ".primary-editor>p,.primary-editor blockquote>p{margin-block:0.45em}");
  let all = NotePage.css({ theme: "paper", width: "narrow", margins: "large", line: "looser", paragraphs: "apart" });
  assert.equal(all.split("\n").length, 10);
  assert.ok(all.includes(`--editor-max-inner-width:${NotePage.WIDTH.narrow}ch!important;--editor-padding-inline:56px!important`));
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
    ["Couleurs", "Police", "Taille du texte", "Longueur des lignes", "Marges", "Interligne", "Paragraphes", "Barre de mise en forme"]);

  choose("theme", "night");
  assert.equal(explorer.panel.open, true, "the panel stays open, to try another");
  assert.deepEqual(sheets(), [NotePage.css({ theme: "night" })], "one sheet at a time");
  assert.equal(Zotero.Prefs.get("noteExplorer.pageTheme"), "night");
  assert.equal(explorer.root.getAttribute("data-page"), "dark");
  assert.equal(explorer.root.style["--znx-page-background"], "#121212");
  assert.equal(explorer.root.style["--znx-page-foreground"], "#E0E0E0");
  choose("theme", "cream");
  assert.equal(explorer.root.getAttribute("data-page"), "light");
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
