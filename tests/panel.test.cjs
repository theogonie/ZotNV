/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The panel that sets the page of the open note (panel.js), and what the explorer does for it: the "Aa" button, the
   ways the panel closes, each of its controls, the keys, the size of the text, the reset, the marks that follow a
   setting changed elsewhere, and the selection watched for the editor's toolbar. On the test doubles of helpers.cjs. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, sleep, createZotero, createWindow, loadPlugin, key } = require("./helpers.cjs");

const { NotePage, NotePanel, NoteExplorerStrings } = loadPlugin(createZotero());
// The plugin runs in a scope of its own: its objects are compared by what they hold.
const plain = value => JSON.parse(JSON.stringify(value));
const NOTES = ["<h1>Carnet de bord</h1><p>Au soir, le phare enfin visible.</p>", "<h1>Liste de courses</h1><p>Pain, café, carnet neuf.</p>"];

// An explorer in a main window, its tab open and its notes read. With `shared`, a second explorer in another window
// of the same Zotero.
async function opened({ prefs = {}, fonts = [], shared = null } = {}) {
  let Zotero = shared?.Zotero ?? createZotero();
  if (!shared) {
    for (let [name, value] of Object.entries(prefs)) Zotero.Prefs.set("noteExplorer." + name, value);
    for (let note of NOTES) Zotero.addNote(note, { notify: false });
  }
  let window = createWindow(Zotero), scope = shared?.scope ?? loadPlugin(Zotero);
  window.fonts = fonts;
  let explorer = new scope.NoteExplorer(window, "jar:file:///plugin.xpi!/", "0.1.0");
  explorer.confirm = () => true;
  explorer.init();
  explorer.open();
  explorer.list.clientHeight = 600;
  await sleep(10);
  for (let end = Date.now() + 2000; Date.now() < end && explorer.store && !explorer.store.loaded; ) await sleep(5);
  let frame = explorer.editor.frame, document = window.document;
  // The page's sheets among those of the frame, as style sheets.
  let sheets = () => frame.sheets.map(uri => decodeURIComponent(uri.replace("data:text/css;charset=utf-8,", "")))
    .filter(css => css.includes("#editor-container") || css.includes(".primary-editor"));
  let click = node => node.dispatchEvent({ type: "click" });
  // The panel, opened by its button if it is not open yet.
  let panel = () => {
    if (!explorer.panel.open) click(explorer.pageButton);
    return explorer.panel.node;
  };
  let group = name => panel().querySelector(`[data-setting="${name}"]`);
  let radios = name => group(name).querySelectorAll('[role="radio"]');
  let radio = (name, value) => radios(name).find(one => one.getAttribute("data-value") === value);
  let chosen = name => radios(name).filter(one => one.getAttribute("aria-checked") === "true").map(one => one.getAttribute("data-value"));
  let stored = name => Zotero.Prefs.get("noteExplorer." + NotePage.pref(name));
  let focused = () => document.activeElement;
  return { Zotero, window, document, tabs: window.Zotero_Tabs, scope, explorer, frame, sheets, click, panel, group, radios, radio, chosen, stored, focused };
}

test("the Aa button, left of the ⋯ button, opens the panel under the bar and closes it", async () => {
  let { Zotero, explorer, click, focused } = await opened();
  let button = explorer.pageButton, bar = explorer.root.querySelector(".znx-bar");
  assert.equal(button.textContent, "Aa");
  assert.deepEqual(["title", "aria-label", "aria-haspopup", "aria-expanded", "type"].map(name => button.getAttribute(name)),
    ["Page de la note", "Page de la note", "dialog", "false", "button"]);
  assert.deepEqual(bar.elements.slice(-2), [button, explorer.optionsButton], "just before the ⋯ button");
  assert.equal(explorer.panel.open, false);
  assert.equal(explorer.root.querySelector(".znx-panel"), null, "nothing of the panel is there until it is asked for");

  click(button);
  let node = explorer.panel.node;
  assert.equal(explorer.panel.open, true);
  assert.equal(button.getAttribute("aria-expanded"), "true");
  assert.deepEqual([node.getAttribute("role"), node.getAttribute("aria-label"), node.getAttribute("class")], ["dialog", "Page de la note", "znx-panel"]);
  assert.equal(node.parentNode, explorer.body, "inside the explorer, over the list and the note");
  assert.equal(explorer.body.elements.at(-1), node);
  assert.equal(explorer.root.querySelectorAll(".znx-panel").length, 1);
  // The keyboard goes to the colours in force.
  assert.deepEqual([focused().getAttribute("role"), focused().getAttribute("data-value"), focused().parentNode.getAttribute("data-setting")], ["radio", "", "theme"]);
  // Every group is named by its title.
  for (let group of node.querySelectorAll('[role="radiogroup"]')) {
    let title = node.querySelector("#" + group.getAttribute("aria-labelledby"));
    assert.ok(title?.textContent, group.getAttribute("data-setting"));
  }
  click(button);
  assert.equal(explorer.panel.open, false);
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(explorer.root.querySelector(".znx-panel"), null);
  // Opened again, it is made anew.
  click(button);
  assert.notEqual(explorer.panel.node, node);
  assert.equal(explorer.root.querySelectorAll(".znx-panel").length, 1);
  // In English.
  let english = createZotero();
  english.locale = "en-US";
  let window = createWindow(english), scope = loadPlugin(english);
  let other = new scope.NoteExplorer(window, "jar:file:///plugin.xpi!/", "0.1.0");
  other.init();
  other.open();
  other.pageButton.dispatchEvent({ type: "click" });
  assert.deepEqual([other.pageButton.getAttribute("title"), other.panel.node.getAttribute("aria-label")], ["Note Page", "Note Page"]);
  assert.deepEqual(other.panel.node.querySelectorAll(".znx-panel-title").map(title => title.textContent),
    ["Theme", "Typeface", "Text Size", "Line Length", "Margins", "Line Spacing", "Paragraphs", "Formatting Toolbar"]);
  assert.deepEqual(other.panel.node.querySelector('[data-setting="toolbar"]').querySelectorAll('[role="radio"]').map(one => one.textContent), ["Always", "On Selection", "Hidden"]);
  assert.equal(Zotero.errors.length + english.errors.length, 0);
});

test("the ring round what has the keyboard waits for a key when the panel was opened with the mouse", async () => {
  let { explorer, document, radio, focused } = await opened();
  let button = explorer.pageButton;
  // A press of the mouse counts in the click; Space or Enter on the button counts none.
  button.dispatchEvent({ type: "click", detail: 1 });
  assert.equal(focused().getAttribute("class"), "znx-tile");
  assert.equal(document.focusRing, false, "opened with the mouse: no ring yet");
  focused().dispatchEvent(key("Tab"));
  assert.equal(focused().getAttribute("class"), "znx-font");
  assert.equal(document.focusRing, true, "a key moved the keyboard: the ring shows");
  radio("width", "medium").focus();
  focused().dispatchEvent(key("ArrowRight"));
  assert.deepEqual([focused().getAttribute("data-value"), document.focusRing], ["wide", true]);
  focused().dispatchEvent(key("Escape"));
  assert.deepEqual([explorer.panel.open, focused() === button, document.focusRing], [false, true, true], "Escape gives the keyboard back to the button, ringed");
  button.dispatchEvent({ type: "click", detail: 0 });
  assert.deepEqual([focused().getAttribute("class"), document.focusRing], ["znx-tile", true], "opened with the keyboard: the ring at once");
  explorer.panel.close();
  // From the menu, which does not say how it was used: the ring as well.
  explorer.fillOptionsMenu();
  explorer.onOptionsCommand(explorer.optionsMenu.querySelector('[data-group="pagePanel"]'));
  assert.deepEqual([explorer.panel.open, document.focusRing], [true, true]);
});

test("the panel closes on Escape, on a click elsewhere, and when its tab is left or closed", async () => {
  let { Zotero, document, tabs, explorer, click, panel, radio, focused } = await opened();
  let outside = () => document.documentElement.listeners.filter(item => item.type === "mousedown").length;
  assert.equal(outside(), 0);
  // Escape, from a control of the panel: it closes, the keyboard goes back to the button, and nothing else happens.
  explorer.input.value = "carnet";
  explorer.input.dispatchEvent({ type: "input" });
  await sleep(120);
  let selected = explorer.selectedID;
  panel();
  assert.equal(outside(), 1);
  let escape = key("Escape");
  radio("width", "medium").dispatchEvent(escape);
  assert.equal(explorer.panel.open, false);
  assert.equal(focused(), explorer.pageButton);
  assert.equal(escape.defaultPrevented, true);
  assert.deepEqual([explorer.queryText, explorer.selectedID], ["carnet", selected], "the search is not emptied by that Escape");
  assert.equal(outside(), 0, "nothing is listened to once it is closed");
  // Escape from anywhere else in the explorer closes it as well, and only that.
  panel();
  explorer.input.dispatchEvent(key("Escape"));
  assert.deepEqual([explorer.panel.open, explorer.queryText, focused()], [false, "carnet", explorer.pageButton]);
  // The next Escape is the field's again.
  explorer.input.dispatchEvent(key("Escape"));
  assert.equal(explorer.queryText, "");

  // A click in the panel leaves it open; on the list, in the bar or in Zotero's own window, it closes.
  let node = panel();
  radio("line", "loose").dispatchEvent({ type: "mousedown" });
  node.dispatchEvent({ type: "mousedown" });
  assert.equal(explorer.panel.open, true);
  for (let place of [explorer.list, explorer.input, explorer.optionsButton, document.getElementById("zotero-tabs-toolbar")]) {
    panel();
    place.dispatchEvent({ type: "mousedown" });
    assert.equal(explorer.panel.open, false, place.getAttribute("class") || place.id);
  }
  // A click in the note: it comes up through the window from the editor's frame, with a target of another document.
  panel();
  explorer.editor.dispatchEvent({ type: "mousedown", target: { nodeName: "P" } });
  assert.equal(explorer.panel.open, false);
  // A press on the button itself is the button's: the click that follows closes the panel, and does not open it again.
  panel();
  explorer.pageButton.dispatchEvent({ type: "mousedown" });
  assert.equal(explorer.panel.open, true);
  click(explorer.pageButton);
  assert.equal(explorer.panel.open, false);

  // Another tab is gone to: the panel does not wait behind it.
  panel();
  tabs.select("zotero-pane");
  assert.equal(explorer.panel.open, false);
  assert.equal(explorer.pageButton.getAttribute("aria-expanded"), "false");
  tabs.select(explorer.tab.id);
  await sleep(5);
  assert.equal(explorer.panel.open, false, "and does not come back by itself");
  // The tab is closed.
  panel();
  let shown = explorer.panel;
  tabs.close(explorer.tab.id);
  assert.deepEqual([shown.open, explorer.panel, outside()], [false, null, 0]);
  // A new tab has a panel of its own.
  explorer.open();
  panel();
  assert.equal(explorer.panel.open, true);
  explorer.destroy();
  assert.equal(outside(), 0);
  assert.equal(Zotero.errors.length, 0);
});

test("the panel closes when the explorer leaves for its window or comes back, and works there as in the tab", async () => {
  let { Zotero, window, scope, explorer, panel, stored } = await opened();
  scope.NoteExplorer.home = { rootURI: "jar:file:///plugin.xpi!/", version: "0.1.0", windowed: true };
  Zotero.getMainWindow = () => window;
  window.ZoteroNoteExplorer = explorer;
  panel();
  let first = explorer.panel;
  await explorer.toWindow();
  assert.deepEqual([first.open, explorer.tab, explorer.panel], [false, null, null]);
  let notes = scope.Services.ww.load(), outside = notes.ZoteroNoteExplorer;
  assert.ok(outside?.detached);
  outside.pageButton.dispatchEvent({ type: "click" });
  let there = outside.panel;
  assert.equal(there.open, true);
  assert.equal(there.node.parentNode, outside.body);
  there.node.querySelector('[data-setting="theme"]').querySelectorAll('[role="radio"]')[2].dispatchEvent({ type: "click" });
  assert.equal(stored("theme"), "paper");
  await outside.toTab();
  assert.deepEqual([there.open, outside.dead, !!explorer.tab], [false, true, true]);
  assert.equal(explorer.panel.open, false);
  assert.equal(notes.document.documentElement.listeners.filter(item => item.type === "mousedown").length, 0);
  assert.equal(Zotero.errors.length, 0);
});

test("the themes are tiles in their own colours, named, with how far apart their colours are", async () => {
  let { Zotero, explorer, panel, radios, radio, chosen, stored, click, sheets } = await opened();
  let tiles = radios("theme"), themes = NotePage.THEMES;
  assert.deepEqual(tiles.map(tile => tile.getAttribute("data-value")), ["", ...themes.map(theme => theme.name)]);
  assert.equal(tiles.length, 4 * NotePage.ROW, "four full rows");
  assert.ok(tiles.every(tile => tile.textContent === "Aa" && tile.classList.contains("znx-tile")));
  let labels = tiles.map(tile => tile.getAttribute("aria-label"));
  assert.deepEqual(labels.slice(0, 7), ["Celui de Zotero", "Blanc", "Papier", "Sépia", "Crème", "Pêche", "Gris"]);
  assert.deepEqual(labels.slice(7, 14), ["Sauge", "Rose", "Aube", "Solarized clair", "Gruvbox clair", "Nord clair", "Latte"]);
  assert.deepEqual(labels.slice(14, 21), ["Nuit", "Noir", "Ardoise", "Café", "Ambre", "Nuit chaude", "Prune"]);
  assert.deepEqual(labels.slice(21), ["Nord", "Solarized sombre", "Dracula", "Tokyo Night", "Mocha", "Rosé Pine", "Forêt"]);
  assert.equal(new Set(labels).size, labels.length);
  let titles = tiles.map(tile => tile.getAttribute("title"));
  assert.deepEqual([titles[0], titles[2], titles[4], titles[5], titles[6], titles[14], titles[19]], [
    "Celui de Zotero", "Papier (contraste de 17,1 pour 1)", "Crème (contraste de 19,6 pour 1)", "Pêche (contraste de 14,3 pour 1)",
    "Gris (contraste de 12,8 pour 1)", "Nuit (contraste de 14,2 pour 1)", "Nuit chaude (contraste de 10,7 pour 1)"
  ]);
  assert.ok(titles.slice(1).every(title => /^.+ \(contraste de \d+(,\d)? pour 1\)$/.test(title)));
  // Zotero's own is drawn by the style sheet, half light and half dark; each theme in its page's colours over its accent.
  assert.deepEqual(tiles.map(tile => [tile.style.backgroundColor, tile.style.color, tile.style.borderBottomColor]),
    [[undefined, undefined, undefined], ...themes.map(theme => [theme.background, theme.foreground, theme.accent])]);
  let css = fs.readFileSync(path.join(ROOT, "explorer.css"), "utf8");
  assert.ok(/\.znx-tile\[data-value=""\] \{[^}]*background-image: linear-gradient\(90deg, #fff 50%, #1e1e1e 50%\)/.test(css));
  assert.ok(!/\.znx-tile\[data-value=""\] \{[^}]*var\(--material/.test(css), "not the theme's own colours, which the panel takes too");
  assert.ok(css.includes(`grid-template-columns: repeat(${NotePage.ROW}, minmax(0, 1fr))`));
  // The name of the theme in force is written beside the title: the tiles all read the same.
  let name = () => panel().querySelector(".znx-panel-value").textContent;
  assert.deepEqual([chosen("theme"), name()], [[""], "Celui de Zotero"]);
  for (let theme of themes) {
    click(radio("theme", theme.name));
    assert.deepEqual([chosen("theme"), stored("theme"), sheets()], [[theme.name], theme.name, [NotePage.css({ theme: theme.name })]], theme.name);
    assert.equal(explorer.root.style["--znx-page-background"], theme.background);
    assert.equal(explorer.root.style["--material-sidepane"], NotePage.palette(theme).side);
    assert.equal(explorer.root.getAttribute("data-page"), NotePage.dark(theme) ? "dark" : "light");
    assert.equal(name(), labels[tiles.findIndex(tile => tile.getAttribute("data-value") === theme.name)]);
  }
  click(radio("theme", ""));
  assert.deepEqual([chosen("theme"), stored("theme"), explorer.root.hasAttribute("data-page"), name()], [[""], "", false, "Celui de Zotero"]);
  assert.equal("--material-sidepane" in explorer.root.style, false);
  assert.equal(Zotero.errors.length, 0);
});

test("each row of drawings sets its setting, and the three words set the toolbar", async () => {
  let { Zotero, explorer, panel, radios, radio, chosen, stored, click, sheets } = await opened();
  let expected = { ...NotePage.DEFAULTS };
  let names = { width: ["Courtes", "Moyennes", "Longues", "Toute la largeur"], margins: ["Petites", "Moyennes", "Grandes", "Très grandes"],
    line: ["Serré", "Normal", "Aéré", "Très aéré"], paragraphs: ["Rapprochés", "Normaux", "Espacés"] };
  assert.deepEqual(panel().querySelectorAll(".znx-panel-row").map(row => row.querySelector(".znx-panel-title").textContent),
    ["Taille du texte", "Longueur des lignes", "Marges", "Interligne", "Paragraphes"], "one row each, its name first");
  for (let [name, labels] of Object.entries(names)) {
    let segments = radios(name);
    assert.deepEqual(segments.map(one => one.getAttribute("data-value")), plain(NotePage.CHOICES[name]), name);
    assert.deepEqual(segments.map(one => one.getAttribute("aria-label")), labels, name);
    assert.deepEqual(segments.map(one => one.getAttribute("title")), labels, name);
    // Each segment is a drawing, and nothing to read.
    for (let segment of segments) {
      let drawing = segment.querySelector("svg");
      assert.equal(segment.textContent, "", name);
      assert.deepEqual([drawing.getAttribute("aria-hidden"), drawing.getAttribute("viewBox")], ["true", "0 0 24 16"], name);
      assert.equal(drawing.querySelector("path").getAttribute("d"), NotePanel.drawing(name, segment.getAttribute("data-value")).path);
      assert.equal(drawing.querySelector("path").getAttribute("stroke"), "currentColor", "in the colour of the panel's text, light or dark");
      assert.equal(!!drawing.querySelector("rect"), name === "margins", "only the margins are drawn on a sheet");
    }
    assert.deepEqual(chosen(name), [NotePage.DEFAULTS[name]], name);
    for (let value of NotePage.CHOICES[name]) {
      click(radio(name, value));
      expected[name] = value;
      assert.deepEqual([chosen(name), stored(name)], [[value], value], `${name} ${value}`);
      assert.deepEqual(sheets(), NotePage.css(expected) ? [NotePage.css(expected)] : [], `${name} ${value}`);
      // Tab stops at the choice in force, and at no other of its row.
      assert.deepEqual(segments.map(one => one.getAttribute("tabindex")), segments.map(one => (one === radio(name, value) ? "0" : "-1")));
    }
  }
  // The toolbar.
  assert.deepEqual(radios("toolbar").map(one => [one.getAttribute("data-value"), one.textContent]), [["shown", "Toujours"], ["selection", "À la sélection"], ["hidden", "Masquée"]]);
  assert.deepEqual(chosen("toolbar"), ["shown"]);
  for (let value of ["selection", "hidden", "shown"]) {
    click(radio("toolbar", value));
    expected.toolbar = value;
    assert.deepEqual([chosen("toolbar"), stored("toolbar"), explorer.setting.toolbar], [[value], value, value]);
    assert.deepEqual(sheets(), [NotePage.css(expected)], value);
  }
  assert.equal(explorer.panel.open, true, "open all the while");
  assert.equal(Zotero.errors.length, 0);
});

test("the drawings grow with what they stand for", () => {
  // The strokes of a drawing: [height, from, to], top to bottom.
  let strokes = (name, value) => [...NotePanel.drawing(name, value).path.matchAll(/M([\d.]+) ([\d.]+)H([\d.]+)/g)].map(match => [Number(match[2]), Number(match[1]), Number(match[3])]);
  let growing = list => list.every((value, at) => at === 0 || value > list[at - 1]);
  let { width, height } = NotePanel.BOX;
  for (let name of ["width", "margins", "line", "paragraphs"]) {
    for (let value of NotePage.CHOICES[name]) {
      for (let [y, from, to] of strokes(name, value)) {
        assert.ok(y >= 1 && y <= height - 1 && from >= 1 && to <= width - 1 && from < to, `${name} ${value}: inside the box`);
      }
    }
  }
  // Line length: three lines about the middle, longer each time.
  let lengths = NotePage.CHOICES.width.map(value => strokes("width", value));
  assert.ok(lengths.every(lines => lines.length === 3 && lines.every(([, from, to]) => from + to === width)));
  assert.ok(growing(lengths.map(lines => lines[0][2] - lines[0][1])));
  // Margins: a sheet, and lines that stop further from its edges each time.
  let margins = NotePage.CHOICES.margins.map(value => strokes("margins", value));
  assert.ok(NotePage.CHOICES.margins.every(value => NotePanel.drawing("margins", value).page));
  assert.ok(growing(margins.map(lines => lines[0][1])) && growing(margins.map(lines => -lines[0][2])));
  assert.ok(margins.every(lines => lines.every(([, from, to]) => from > 2.75 && to < 21.25)), "inside the sheet");
  // Line spacing: the same three lines, further apart each time.
  let spacing = NotePage.CHOICES.line.map(value => strokes("line", value));
  assert.ok(spacing.every(lines => lines.length === 3 && lines[1][0] === height / 2));
  assert.ok(growing(spacing.map(lines => lines[1][0] - lines[0][0])));
  // Paragraphs: two of two lines, the same within, further from each other each time.
  let blocks = NotePage.CHOICES.paragraphs.map(value => strokes("paragraphs", value));
  assert.ok(blocks.every(lines => lines.length === 4 && lines[1][0] - lines[0][0] === 2.5 && lines[3][0] - lines[2][0] === 2.5));
  assert.ok(growing(blocks.map(lines => lines[2][0] - lines[1][0])));
  assert.ok(blocks.every(lines => lines[2][0] - lines[1][0] > 2.5), "even the closest are two paragraphs, not four lines");
  // No two choices of a setting are drawn alike, and what has no drawing has none.
  for (let name of ["width", "margins", "line", "paragraphs"]) {
    let paths = NotePage.CHOICES[name].map(value => NotePanel.drawing(name, value).path);
    assert.equal(new Set(paths).size, paths.length, name);
  }
  assert.equal(NotePanel.drawing("width", "enormous"), null);
  assert.equal(NotePanel.drawing("toolbar", "hidden"), null);
});

test("in a row the arrows move to another choice and choose it; Tab goes from one control to the next, and round", async () => {
  let { Zotero, explorer, panel, radio, chosen, stored, focused } = await opened({ fonts: ["Georgia", "Menlo"] });
  panel();
  let press = (name, init) => {
    let event = key(name, init);
    focused().dispatchEvent(event);
    return event;
  };
  let where = () => [focused().parentNode.getAttribute("data-setting") ?? focused().getAttribute("class"), focused().getAttribute("data-value")];
  radio("width", "medium").focus();
  assert.equal(press("ArrowRight").defaultPrevented, true);
  assert.deepEqual([where(), chosen("width"), stored("width")], [["width", "wide"], ["wide"], "wide"]);
  press("ArrowDown");
  assert.deepEqual([where(), stored("width")], [["width", "full"], "full"]);
  press("ArrowRight");
  assert.deepEqual([where(), stored("width")], [["width", "narrow"], "narrow"], "past the last comes the first");
  press("ArrowLeft");
  assert.deepEqual([where(), stored("width")], [["width", "full"], "full"]);
  press("ArrowUp");
  assert.deepEqual([where(), stored("width")], [["width", "wide"], "wide"]);
  press("Home");
  assert.deepEqual([where(), stored("width")], [["width", "narrow"], "narrow"]);
  press("End");
  assert.deepEqual([where(), stored("width")], [["width", "full"], "full"]);
  // A key that means nothing here is left alone, and so is an arrow with a modifier.
  assert.equal(press("a").defaultPrevented, undefined);
  assert.equal(press("ArrowLeft", { metaKey: true }).defaultPrevented, undefined);
  assert.deepEqual(where(), ["width", "full"]);
  // Where text runs from right to left, so do the arrows.
  Zotero.rtl = true;
  press("ArrowRight");
  assert.deepEqual(where(), ["width", "wide"]);
  press("ArrowLeft");
  assert.deepEqual(where(), ["width", "full"]);
  Zotero.rtl = false;
  // The themes stand in rows of seven: right and left go along a row and on to the next, down and up from row to row.
  radio("theme", "").focus();
  press("ArrowRight");
  assert.deepEqual([where(), stored("theme")], [["theme", "white"], "white"]);
  press("ArrowRight");
  assert.deepEqual([where(), stored("theme")], [["theme", "paper"], "paper"]);
  press("ArrowDown");
  assert.deepEqual([where(), stored("theme")], [["theme", "dawn"], "dawn"]);
  press("ArrowDown");
  press("ArrowDown");
  assert.deepEqual([where(), stored("theme")], [["theme", "dracula"], "dracula"]);
  assert.equal(press("ArrowDown").defaultPrevented, true, "under the last row there is nothing: the key is taken, and nothing moves");
  assert.deepEqual([where(), stored("theme")], [["theme", "dracula"], "dracula"]);
  for (let step = 0; step < 3; step++) press("ArrowUp");
  assert.deepEqual([where(), stored("theme")], [["theme", "paper"], "paper"]);
  press("ArrowUp");
  assert.deepEqual([where(), stored("theme")], [["theme", "paper"], "paper"], "nor above the first");
  press("End");
  assert.deepEqual(where(), ["theme", "forest"]);
  press("ArrowRight");
  assert.deepEqual(where(), ["theme", ""], "past the last comes the first");
  press("ArrowRight");
  press("ArrowRight");
  assert.deepEqual([where(), stored("theme")], [["theme", "paper"], "paper"]);
  // The list of typefaces is a row too, from top to bottom.
  radio("font", "").focus();
  press("ArrowDown");
  assert.deepEqual([focused().getAttribute("data-value"), stored("font")], ["Georgia", "Georgia"]);
  press("ArrowDown");
  assert.deepEqual([focused().getAttribute("data-value"), stored("font")], ["Menlo", "Menlo"]);
  press("ArrowUp");
  press("ArrowUp");
  assert.deepEqual([focused().getAttribute("data-value"), stored("font")], ["", ""]);

  // Tab: the choice in force of each group, then the other controls, and round again.
  radio("theme", "paper").focus();
  let stops = [];
  for (let step = 0; step < 14; step++) {
    assert.equal(press("Tab").defaultPrevented, true);
    stops.push(focused().getAttribute("data-value") ?? focused().getAttribute("class"));
  }
  assert.deepEqual(stops, ["", "znx-step", "znx-zoom-value", "znx-step", "full", "medium", "normal", "normal", "shown", "znx-panel-box", "znx-panel-box", "znx-panel-reset", "paper", ""]);
  // Shift-Tab: the other way, from the first to the last.
  radio("theme", "paper").focus();
  press("Tab", { shiftKey: true });
  assert.equal(focused().getAttribute("class"), "znx-panel-reset");
  press("Tab", { shiftKey: true });
  assert.equal(focused().getAttribute("class"), "znx-panel-box");
  // From a choice that is not the one in force (it was clicked, say), Tab leaves its row all the same.
  radio("margins", "larger").focus();
  press("Tab");
  assert.deepEqual(where(), ["line", "normal"]);
  // From the panel itself, clicked between two controls: the first, or the last.
  explorer.panel.node.focus();
  press("Tab");
  assert.deepEqual(where(), ["theme", "paper"]);
  explorer.panel.node.focus();
  press("Tab", { shiftKey: true });
  assert.equal(focused().getAttribute("class"), "znx-panel-reset");
  assert.equal(Zotero.errors.length, 0);
});

test("the size of the note's text has its row: smaller, the size itself, larger", async () => {
  let { Zotero, explorer, frame, panel, click, focused } = await opened();
  let node = panel();
  let [smaller, larger] = node.querySelectorAll(".znx-step"), value = node.querySelector(".znx-zoom-value");
  assert.deepEqual([smaller.textContent, value.textContent, larger.textContent], ["−", "100 %", "+"]);
  assert.deepEqual([smaller, value, larger].map(button => button.getAttribute("title")), ["Réduire le texte", "Revenir à 100 %", "Agrandir le texte"]);
  assert.deepEqual([smaller.getAttribute("aria-label"), larger.getAttribute("aria-label")], ["Réduire le texte", "Agrandir le texte"]);
  assert.equal(smaller.parentNode.getAttribute("aria-labelledby"), "znx-panel-zoom");
  // The steps of the keyboard, for the note alone.
  click(larger);
  assert.deepEqual([{ ...explorer.zoom }, value.textContent, frame.browsingContext.textZoom], [{ list: 100, note: 110 }, "110 %", 1.1]);
  click(larger);
  assert.deepEqual([explorer.zoom.note, value.textContent], [121, "121 %"]);
  click(smaller);
  click(smaller);
  click(smaller);
  assert.deepEqual([explorer.zoom.note, value.textContent, frame.browsingContext.textZoom], [91, "91 %", 0.91]);
  // A step that passes through the normal size stops there.
  click(larger);
  assert.deepEqual([explorer.zoom.note, value.textContent], [100, "100 %"]);
  click(larger);
  click(larger);
  // The size itself goes back to 100 %.
  click(value);
  assert.deepEqual([{ ...explorer.zoom }, value.textContent, frame.browsingContext.textZoom], [{ list: 100, note: 100 }, "100 %", 1]);
  // It is kept once it has settled, like the sizes changed otherwise.
  click(larger);
  await sleep(450);
  assert.deepEqual([Zotero.Prefs.get("noteExplorer.noteZoom"), Zotero.Prefs.get("noteExplorer.listZoom")], [110, 100]);
  // The same limits as the keyboard and the wheel: at either end one button has nothing left to do.
  explorer.setZoom("note", 300);
  assert.deepEqual([value.textContent, smaller.disabled, larger.disabled], ["300 %", false, true]);
  explorer.setZoom("note", 60);
  assert.deepEqual([value.textContent, smaller.disabled, larger.disabled], ["60 %", true, false]);
  click(larger);
  assert.deepEqual([value.textContent, smaller.disabled, larger.disabled], ["66 %", false, false]);
  // The button that reaches the limit under the keyboard hands the keyboard to the panel.
  explorer.setZoom("note", 290);
  larger.focus();
  click(larger);
  assert.deepEqual([explorer.zoom.note, larger.disabled, focused()], [300, true, node]);
  // A size changed by the keyboard, the wheel or another window shows here at once.
  explorer.resetZoom();
  explorer.stepZoom(1);
  assert.deepEqual([{ ...explorer.zoom }, value.textContent], [{ list: 110, note: 110 }, "110 %"]);
  Zotero.Prefs.set("noteExplorer.noteZoom", 150);
  assert.equal(value.textContent, "150 %");
  // The size is not a setting of the page: it leaves nothing to reset.
  assert.equal(node.querySelector(".znx-panel-reset").disabled, true);
  assert.equal(Zotero.errors.length, 0);
});

test("the page is reset from the panel, which only offers it when something departs from the defaults", async () => {
  let { Zotero, explorer, panel, radio, chosen, stored, click, sheets, focused } = await opened();
  let node = panel(), reset = node.querySelector(".znx-panel-reset"), box = node.querySelector(".znx-panel-box");
  assert.deepEqual([reset.textContent, reset.disabled], ["Rétablir la page", true]);
  // Each setting alone is enough, the toolbar and the block under the note included.
  let changes = { theme: "peach", width: "wide", margins: "small", line: "tight", paragraphs: "close", toolbar: "selection" };
  for (let [name, value] of Object.entries(changes)) {
    click(radio(name, value));
    assert.equal(reset.disabled, false, name);
    click(radio(name, NotePage.DEFAULTS[name]));
    assert.equal(reset.disabled, true, name);
  }
  box.checked = false;
  box.dispatchEvent({ type: "change" });
  assert.equal(reset.disabled, false, "footer");
  for (let [name, value] of Object.entries(changes)) click(radio(name, value));
  Zotero.Prefs.set("noteExplorer.pageFont", "Georgia");
  explorer.setZoom("note", 130);
  // Pressed with the keyboard on it: everything goes back, the size of the text excepted, and the keyboard stays in the panel.
  reset.focus();
  click(reset);
  assert.deepEqual(plain(explorer.setting), plain(NotePage.DEFAULTS));
  for (let name of NotePage.ALL) assert.equal(stored(name), NotePage.DEFAULTS[name], name);
  assert.deepEqual(NotePage.NAMES.map(name => chosen(name)), NotePage.NAMES.map(name => [NotePage.DEFAULTS[name]]));
  assert.deepEqual([chosen("font"), box.checked, reset.disabled, explorer.zoom.note], [[""], true, true, 130]);
  assert.deepEqual(sheets(), [NotePage.css(NotePage.DEFAULTS)]);
  assert.equal(focused(), node);
  assert.equal(explorer.panel.open, true);
  // A click on it while there is nothing to reset changes nothing.
  let writes = Zotero.Prefs.writes.length;
  explorer.resetPage();
  assert.equal(Zotero.Prefs.writes.length, writes);
  assert.equal(Zotero.errors.length, 0);
});

test("the marks of an open panel follow a setting changed in the preferences or in another window", async () => {
  let first = await opened({ fonts: ["Georgia", "Menlo"] });
  let second = await opened({ shared: first, fonts: ["Georgia", "Menlo"] });
  let { Zotero } = first;
  first.panel();
  second.panel();
  // Chosen in one window: marked in the other, whose note follows.
  first.click(first.radio("theme", "grey"));
  first.click(first.radio("line", "looser"));
  first.click(first.radio("toolbar", "hidden"));
  first.click(first.radio("font", "Menlo"));
  assert.deepEqual(["theme", "line", "toolbar", "font"].map(name => second.chosen(name)), [["grey"], ["looser"], ["hidden"], ["Menlo"]]);
  assert.deepEqual(second.sheets(), [NotePage.css({ theme: "grey", line: "looser", toolbar: "hidden", font: "Menlo" })]);
  assert.equal(second.panel().querySelector(".znx-panel-reset").disabled, false);
  // Changed in the preferences: both follow, the tick and the reset too.
  Zotero.Prefs.set("noteExplorer.pageMargins", "larger");
  Zotero.Prefs.set("noteExplorer.pageFooter", false);
  for (let one of [first, second]) {
    assert.deepEqual([one.chosen("margins"), one.panel().querySelector(".znx-panel-box").checked], [["larger"], false]);
  }
  // A value that means nothing is the default, in the marks as in the note.
  Zotero.Prefs.set("noteExplorer.pageToolbar", "upside-down");
  assert.deepEqual([first.chosen("toolbar"), second.chosen("toolbar"), first.explorer.setting.toolbar], [["shown"], ["shown"], "shown"]);
  // A typeface written whatever the case is the one of the list.
  Zotero.Prefs.set("noteExplorer.pageFont", "georgia");
  assert.deepEqual([first.chosen("font"), second.chosen("font")], [["Georgia"], ["Georgia"]]);
  // The keyboard was in the list of typefaces when it had to be made again: it stays in the panel.
  second.radio("font", "Georgia").focus();
  Zotero.Prefs.set("noteExplorer.pageFont", "Zapfino");
  assert.deepEqual([second.chosen("font"), second.focused()], [["Zapfino"], second.explorer.panel.node]);
  // The reset of one window is the reset of both.
  second.click(second.panel().querySelector(".znx-panel-reset"));
  for (let one of [first, second]) {
    assert.deepEqual(NotePage.NAMES.map(name => one.chosen(name)), NotePage.NAMES.map(name => [NotePage.DEFAULTS[name]]));
    assert.deepEqual([one.chosen("font"), one.panel().querySelector(".znx-panel-reset").disabled], [[""], true]);
  }
  // A panel that is closed is not kept up to date, and shows what is in force when it opens.
  first.click(first.explorer.pageButton);
  Zotero.Prefs.set("noteExplorer.pageLine", "tight");
  assert.equal(first.explorer.panel.open, false);
  assert.deepEqual(first.chosen("line"), ["tight"]);
  assert.equal(Zotero.errors.length, 0);
});

test("the ⋯ menu has one entry for the page, which opens the panel", async () => {
  let { Zotero, explorer, click, focused } = await opened();
  click(explorer.optionsButton);
  let entries = explorer.optionsMenu.querySelectorAll("menuitem").filter(item => /^page/.test(item.getAttribute("data-group") || ""));
  assert.deepEqual(entries.map(item => [item.getAttribute("label"), item.getAttribute("data-group")]), [["Page de la note…", "pagePanel"]]);
  assert.deepEqual(explorer.optionsMenu.querySelectorAll("menu").map(menu => menu.getAttribute("label")), [], "no sub-menu is left for the page");
  entries[0].dispatchEvent({ type: "command" });
  assert.equal(explorer.panel.open, true);
  assert.equal(focused().parentNode.getAttribute("data-setting"), "theme");
  // Chosen again while the panel is open: it stays as it is.
  let node = explorer.panel.node;
  click(explorer.optionsButton);
  explorer.optionsMenu.querySelectorAll("menuitem").find(item => item.getAttribute("data-group") === "pagePanel").dispatchEvent({ type: "command" });
  assert.equal(explorer.panel.node, node);
  assert.equal(NoteExplorerStrings.en.pageOpen, "Note Page…");
  assert.equal(Zotero.errors.length, 0);
});

test("for a toolbar that shows over a selection, the selection is watched in the editor's frame, and let go of", async () => {
  let { Zotero, tabs, explorer, frame, panel, radio, click, sheets } = await opened();
  let root = frame.contentDocument.documentElement;
  let watched = () => frame.listeners.has("selectionchange");
  assert.deepEqual([watched(), root.hasAttribute("znx-selection")], [false, false], "nothing is listened to while the toolbar is Zotero's");
  panel();
  click(radio("toolbar", "selection"));
  assert.equal(watched(), true);
  assert.deepEqual(sheets(), [NotePage.css({ toolbar: "selection" })]);
  assert.equal(root.hasAttribute("znx-selection"), false);
  // Text is selected: the frame is marked, and the rule of the sheet shows the toolbar.
  frame.select(true);
  assert.equal(root.hasAttribute("znx-selection"), true);
  frame.select(false);
  assert.equal(root.hasAttribute("znx-selection"), false);
  // Another note, another setting: the same document is still watched, once.
  frame.select(true);
  explorer.input.dispatchEvent(key("ArrowDown"));
  await sleep(150);
  click(radio("line", "loose"));
  assert.deepEqual([watched(), root.hasAttribute("znx-selection")], [true, true]);
  // The toolbar hidden, or back to Zotero's: nothing is listened to any more, and the mark is taken away.
  click(radio("toolbar", "hidden"));
  assert.deepEqual([watched(), root.hasAttribute("znx-selection")], [false, false]);
  frame.select(true);
  assert.equal(root.hasAttribute("znx-selection"), false);
  click(radio("toolbar", "selection"));
  assert.equal(root.hasAttribute("znx-selection"), true, "a selection that is there already is seen at once");
  click(radio("toolbar", "shown"));
  assert.deepEqual([watched(), root.hasAttribute("znx-selection")], [false, false]);

  // Chosen in the preferences, before the explorer opens: watched from the first note.
  let kept = await opened({ prefs: { pageToolbar: "selection" } });
  assert.equal(kept.frame.listeners.has("selectionchange"), true);
  kept.frame.select(true);
  assert.equal(kept.frame.contentDocument.documentElement.hasAttribute("znx-selection"), true);
  // The frame reloads: its document is another, and that one is watched.
  let before = kept.frame.contentDocument, fresh = new Map();
  let again = { ...before, documentElement: new before.documentElement.constructor(kept.document, "html"),
    addEventListener: (type, handler) => fresh.set(type, handler), removeEventListener: type => fresh.delete(type) };
  kept.frame.contentDocument = again;
  kept.frame.dispatchEvent({ type: "load" });
  assert.deepEqual([kept.frame.listeners.has("selectionchange"), fresh.has("selectionchange")], [false, true]);
  assert.equal(before.documentElement.hasAttribute("znx-selection"), false, "the mark is taken off the document that is left");
  assert.equal(again.documentElement.hasAttribute("znx-selection"), true);
  // A selection that is not in the text of the note does not count.
  kept.frame.contentWindow.getSelection = () => ({ isCollapsed: false, anchorNode: { nodeType: 1, closest: () => null } });
  fresh.get("selectionchange")();
  assert.equal(again.documentElement.hasAttribute("znx-selection"), false);
  // A document that will not say what is selected: reported, and the explorer goes on.
  kept.frame.contentWindow.getSelection = () => { throw new Error("no selection here"); };
  fresh.get("selectionchange")();
  assert.equal(kept.Zotero.errors.length, 1);
  // The selection changes in a document that is being taken away, its element already gone: nothing to mark, no error.
  kept.frame.contentWindow.getSelection = () => ({ isCollapsed: false, anchorNode: { nodeType: 3, parentElement: { closest: () => ({}) } } });
  let element = again.documentElement;
  again.documentElement = null;
  fresh.get("selectionchange")();
  again.documentElement = element;
  assert.equal(kept.Zotero.errors.length, 1, "nothing more is logged");
  // The tab closes: nothing is left in the frame.
  fresh.get("selectionchange")();
  assert.equal(again.documentElement.hasAttribute("znx-selection"), true);
  kept.tabs.close(kept.explorer.tab.id);
  assert.deepEqual([fresh.has("selectionchange"), again.documentElement.hasAttribute("znx-selection"), kept.explorer.selectionWatch], [false, false, null]);
  // A frame that is gone when the tab closes is no failure.
  click(radio("toolbar", "selection"));
  frame.contentDocument.removeEventListener = () => { throw new Error("can't access dead object"); };
  tabs.close(explorer.tab.id);
  assert.equal(explorer.selectionWatch, null);
  assert.equal(Zotero.errors.length, 0);
});

test("a second box gives the page to Zotero's other notes; it follows its preference and is not part of the reset", async () => {
  let { Zotero, explorer, panel, click, radio } = await opened();
  let node = panel(), boxes = node.querySelectorAll(".znx-panel-box"), reset = node.querySelector(".znx-panel-reset");
  assert.equal(boxes.length, 2);
  let [footer, elsewhere] = boxes;
  assert.deepEqual(node.querySelectorAll(".znx-panel-check").map(label => label.textContent), ["Marqueurs et liens sous la note", "Aussi pour les autres notes de Zotero"]);
  assert.match(node.querySelectorAll(".znx-panel-check")[1].getAttribute("title"), /volet/);
  assert.deepEqual([footer.checked, elsewhere.checked, explorer.elsewhere], [true, false, false]);
  // Ticked: the preference is written, and the page of the explorer's own note is not touched.
  elsewhere.checked = true;
  elsewhere.dispatchEvent({ type: "change" });
  assert.equal(Zotero.Prefs.get("noteExplorer.pageElsewhere"), true);
  assert.equal(explorer.elsewhere, true);
  assert.equal(reset.disabled, true, "it is no setting of the page");
  // Changed elsewhere (another window, the configuration editor): the box follows.
  Zotero.Prefs.set("noteExplorer.pageElsewhere", false);
  assert.equal(elsewhere.checked, false);
  Zotero.Prefs.set("noteExplorer.pageElsewhere", true);
  assert.equal(elsewhere.checked, true);
  // The reset of the page leaves it as it is.
  click(radio("theme", "peach"));
  click(reset);
  assert.equal(Zotero.Prefs.get("noteExplorer.pageElsewhere"), true);
  assert.equal(elsewhere.checked, true);
  assert.equal(NotePage.ALL.includes("elsewhere"), false);
  assert.equal(Zotero.errors.length, 0);
});

test("every text of the panel is written in both languages, and the package holds the panel", () => {
  for (let language of ["en", "fr"]) {
    let strings = NoteExplorerStrings[language];
    let keys = ["page", "pageOpen", "page.zoom", "page.zoom.value", "page.zoom.smaller", "page.zoom.larger", "page.zoom.reset", "page.toolbar", "page.theme.contrast", "page.footer", "page.elsewhere", "page.elsewhere.title",
      ...NotePage.CHOICES.toolbar.map(value => "page.toolbar." + value)];
    for (let name of keys) assert.ok(strings[name], `${language} ${name}`);
    assert.ok(strings.pageOpen.startsWith(strings.page) && strings.pageOpen.endsWith("…"), language);
  }
  assert.ok(fs.readFileSync(path.join(ROOT, "scripts", "build.py"), "utf8").includes('"panel.js"'));
  assert.ok(fs.readFileSync(path.join(ROOT, "scripts", "build.py"), "utf8").includes('"elsewhere.js"'));
  assert.ok(/"page\.js", "elsewhere\.js", "panel\.js", "explorer\.js"\]/.test(fs.readFileSync(path.join(ROOT, "bootstrap.js"), "utf8")), "loaded after the page it sets and before the explorer that makes it");
  assert.ok(fs.readFileSync(path.join(ROOT, "panel.js"), "utf8").startsWith("/* SPDX-License-Identifier: AGPL-3.0-or-later */"));
});
