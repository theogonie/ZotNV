// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of the page: its button, how it opens and closes, each of its controls and what it keeps. And the
// toolbar of Zotero's editor: shown as Zotero has it, hidden, or laid over the note while text is selected.
errors();
await clear();
let size = [win.outerWidth, win.outerHeight];
win.resizeTo(1500, 900);
await sleep(300);
let french = String(Zotero.locale).startsWith("fr");
let Explorer = x.constructor;
let pref = name => Zotero.Prefs.get("noteExplorer." + name);
let para = "<p>" + "Le feu de la jetée tournait sur la rade, et le gardien notait chaque passage au registre. ".repeat(6) + "</p>";
let first = await note("<h1>Registre de la jetée</h1>" + para.repeat(8));
let second = await note("<h1>Feu de la rade</h1><p>Un éclat blanc toutes les cinq secondes.</p>" + para);
// The one the keys are tried on: the others are never written in.
let keys = await note("<h1>Essai des touches</h1><p>Une ligne pour les raccourcis du clavier.</p>");
await until(() => [first, second, keys].every(id => x.store.notes.has(id)), 8000);
let stored = [html(first), html(second)];
let frame = (explorer = x) => explorer.editor.querySelector("#editor-view");
let page = selector => frame().contentDocument?.querySelector(selector);
let style = (node, name) => node.ownerDocument.defaultView.getComputedStyle(node).getPropertyValue(name);
let show = async id => {
  x.select(id, { now: true });
  await until(() => x.root.getAttribute("data-note") === "shown" && x.editor.item?.id === id && page(".primary-editor > p"), 8000);
  await until(() => !x.editorPane.querySelector(".znx-still"), 3000);
  await sleep(300);
};
// A real pointer, as the mouse sends it, at a point of the main window: Gecko decides what is under it, the
// editor's frame included. Zotero 10's engine sends it through windowUtils, Zotero 11's through the window.
// A move is sent with no button held.
let pointer = (type, left, top, count = 1) => {
  let utils = win.windowUtils;
  if (typeof utils.sendMouseEvent === "function") {
    if (type === "mousemove") utils.sendMouseEvent(type, left, top, 0, 0, 0, false, 0, 1, true, false, 0);
    else utils.sendMouseEvent(type, left, top, 0, count, 0);
  }
  else win.synthesizeMouseEvent(type, left, top, type === "mousemove" ? { buttons: 0 } : { button: 0, clickCount: count }, {});
};
let moveTo = async (left, top) => { pointer("mousemove", left, top); await sleep(120); };
// A click, or with count 2 a double click, which selects a word.
let click = async (left, top, count = 1) => {
  pointer("mousemove", left, top);
  for (let n = 1; n <= count; n++) {
    pointer("mousedown", left, top, n);
    pointer("mouseup", left, top, n);
  }
  await sleep(150);
};
// The middle of an element, in the main window's coordinates, be it in the editor's frame.
let middle = node => {
  let rect = node.getBoundingClientRect(), box = node.ownerDocument !== doc ? frame().getBoundingClientRect() : { left: 0, top: 0 };
  return [box.left + rect.left + rect.width / 2, box.top + rect.top + rect.height / 2];
};
// The colour of one point of the main window, as it is drawn.
let pixel = async (left, top) => {
  let bitmap = await win.browsingContext.currentWindowGlobal.drawSnapshot(new win.DOMRect(Math.round(left), Math.round(top), 1, 1), 1, "rgb(255,0,255)");
  let canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  canvas.width = canvas.height = 1;
  let context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0);
  let [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
};
// How light a colour is, from 0 to 1; and whether nothing shows through it.
let light = colour => { let [r, g, b] = colour.match(/[\d.]+/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
let opaque = colour => /^rgb\(/.test(colour);
// The listeners of one kind on a node, as Firefox itself counts them.
let listening = (node, type) => Services.els.getListenerInfoFor(node).filter(info => info.type === type).length;
// The panel, opened by its button if it is not open; its controls.
let open = async () => {
  if (!x.panel.open) x.pageButton.click();
  await until(() => x.panel.open, 3000);
  return x.panel.node;
};
let radios = name => [...x.panel.node.querySelectorAll(`[data-setting="${name}"] [role="radio"]`)];
let radio = (name, value) => radios(name).find(one => one.getAttribute("data-value") === value);
let marked = name => radios(name).filter(one => one.getAttribute("aria-checked") === "true").map(one => one.getAttribute("data-value"));
let focused = () => doc.activeElement;
// Where the keyboard is in the panel: the setting of the group, or the class of the control.
let where = () => focused()?.closest?.("[data-setting]")?.getAttribute("data-setting") ?? focused()?.className ?? null;
await show(first);

// ---- The button, and the panel it opens ----
let button = x.pageButton, name = french ? "Page de la note" : "Note Page";
let outside = listening(doc.documentElement, "mousedown");
same("the bar has a button for the page of the note, just before the one of the options",
  [button.localName, button.textContent, button.getAttribute("title"), button.getAttribute("aria-label"), button.getAttribute("aria-haspopup"), button.getAttribute("aria-expanded"),
    button.nextElementSibling === x.optionsButton, button.getBoundingClientRect().left < x.optionsButton.getBoundingClientRect().left, win.getComputedStyle(button).display !== "none"],
  ["button", "Aa", name, name, "dialog", "false", true, true, true]);
same("nothing of the panel is there before it is asked for", [x.panel.open, doc.querySelectorAll(".znx-panel").length], [false, 0]);
await click(...middle(button));
let panel = x.panel.node, box = panel?.getBoundingClientRect(), body = x.body.getBoundingClientRect();
same("a click on it opens the panel: a dialog named after the page, made of HTML inside the explorer",
  [x.panel.open, panel?.getAttribute("role"), panel?.getAttribute("aria-label"), button.getAttribute("aria-expanded"), panel?.namespaceURI, x.root.contains(panel), doc.querySelectorAll(".znx-panel").length],
  [true, "dialog", name, "true", "http://www.w3.org/1999/xhtml", true, 1]);
check("it lies under the button, against the right edge, 320 wide, and whole in the room it has",
  box.top >= button.getBoundingClientRect().bottom - 1 && Math.abs(body.right - box.right - 10) <= 1 && Math.abs(box.width - 320) < 0.5 && box.bottom <= body.bottom
    && panel.scrollHeight <= panel.clientHeight && panel.scrollWidth <= panel.clientWidth,
  [box.left, box.top, box.width, box.height, body.right, body.bottom, panel.scrollHeight, panel.clientHeight]);
check("it is drawn over the note", ["left", "right"].every(side => panel.contains(doc.elementFromPoint(side === "left" ? box.left + 6 : box.right - 6, box.bottom - 6)))
  && box.left < x.editorPane.getBoundingClientRect().right && box.bottom > x.editorPane.getBoundingClientRect().top);
same("the keyboard is on the colours in force; after a click of the mouse no ring is drawn round them yet",
  [panel.contains(focused()), where(), focused()?.getAttribute("data-value"), focused()?.matches(":focus-visible")], [true, "theme", "", false]);
same("its background lets nothing show through, and its text stands out on it",
  [opaque(style(panel, "background-color")), Math.abs(light(style(panel, "background-color")) - light(style(panel, "color"))) > 0.5], [true, true]);
// The list above the note: the panel lies over both.
x.setLayout("stack");
await sleep(200);
box = panel.getBoundingClientRect();
let over = pane => { let rect = pane.getBoundingClientRect(); return box.top < rect.bottom && box.bottom > rect.top && box.left < rect.right && box.right > rect.left; };
check("with the list above the note it lies over the list and over the note", x.panel.open && over(x.list) && over(x.editorPane)
  && panel.contains(doc.elementFromPoint(box.left + 6, box.top + 6)) && panel.contains(doc.elementFromPoint(box.left + 6, box.bottom - 6)), [box.top, box.bottom]);
x.setLayout("side");
await sleep(200);

// Every name on one line, nothing cut, the rows aligned.
// Whether the text of an element is whole inside it, and on one line.
let whole = node => {
  let range = doc.createRange();
  range.selectNodeContents(node);
  let text = range.getBoundingClientRect(), rect = node.getBoundingClientRect(), all = panel.getBoundingClientRect();
  return text.width > 0 && text.height < 24 && text.left >= rect.left - 0.5 && text.right <= rect.right + 0.5 && text.top >= rect.top - 0.5 && text.bottom <= rect.bottom + 0.5
    && rect.left >= all.left && rect.right <= all.right;
};
let texts = [...panel.querySelectorAll(".znx-panel-title, .znx-words .znx-segment, .znx-panel-check, .znx-panel-reset, .znx-zoom-value, .znx-step, .znx-tile, .znx-font-kind")];
same("every name of the panel is whole and on one line, in this language", [texts.length > 25, texts.filter(node => !whole(node)).map(node => node.textContent)], [true, []]);
let rows = [...panel.querySelectorAll(".znx-panel-row")], edges = rows.map(row => row.lastElementChild.getBoundingClientRect());
same("the five rows are of one height, and their controls share their two edges",
  [rows.length, new Set(rows.map(row => Math.round(row.getBoundingClientRect().height))).size, new Set(edges.map(rect => Math.round(rect.left))).size, new Set(edges.map(rect => Math.round(rect.right))).size],
  [5, 1, 1, 1]);

// ---- The ways it closes ----
same("while it is open, clicks are listened to in the window", listening(doc.documentElement, "mousedown") - outside, 1);
await click(box.left + 5, box.top + 5);
same("a click on the panel itself, between two controls, leaves it open and the keyboard in it", [x.panel.open, focused() === panel], [true, true]);
await search("jetée");
x.select(first, { now: true });
await open();
radio("theme", "").focus();
key("Escape");
await sleep(100);
same("Escape closes it and gives the keyboard back to the button; it does nothing else: the search and the note stay",
  [x.panel.open, doc.querySelectorAll(".znx-panel").length, focused() === button, button.getAttribute("aria-expanded"), x.queryText, x.selectedID === first, x.root.getAttribute("data-note")],
  [false, 0, true, "false", "jetée", true, "shown"]);
same("closed, it listens to nothing any more", listening(doc.documentElement, "mousedown") - outside, 0);
await clear();
await show(first);
await click(...middle(button));
let reopened = x.panel.open;
await click(...middle(button));
same("a second click on the button closes it", [reopened, x.panel.open, button.getAttribute("aria-expanded")], [true, false, "false"]);
await click(...middle(button));
let words = page(".primary-editor > p").getBoundingClientRect(), at = frame().getBoundingClientRect();
await click(at.left + words.left + 30, at.top + words.top + 60);
same("a click in the text of the note closes it", [x.panel.open, doc.querySelectorAll(".znx-panel").length], [false, 0]);
await click(...middle(button));
let row = [...x.list.querySelectorAll(".znx-row")].find(one => Number(one.getAttribute("data-id")) === second);
await click(...middle(row));
same("a click in the list closes it, and chooses the note clicked", [x.panel.open, x.selectedID === second], [false, true]);
await show(first);
await open();
win.Zotero_Tabs.select("zotero-pane");
await until(() => !x.panel.open, 3000);
let left = [x.panel.open, doc.querySelectorAll(".znx-panel").length];
win.Zotero_Tabs.select(x.tab.id);
await sleep(300);
same("it closes when the tab is left, and is not back when the tab is", [left, x.panel.open, button.getAttribute("aria-expanded")], [[false, 0], false, "false"]);
// From the options menu.
x.fillOptionsMenu();
let entry = x.optionsMenu.querySelector('menuitem[data-group="pagePanel"]');
entry.doCommand();
await until(() => x.panel.open, 3000);
same("the entry of the options menu opens it, the keyboard in it", [entry.getAttribute("label"), x.panel.open, x.panel.node?.contains(focused())], [french ? "Page de la note…" : "Note Page…", true, true]);
panel = x.panel.node;

// ---- Each control, and what it keeps ----
let choices = { theme: [...x.Page.CHOICES.theme], width: ["narrow", "medium", "wide", "full"], margins: ["small", "medium", "large", "larger"],
  line: ["tight", "normal", "loose", "looser"], paragraphs: ["close", "normal", "apart"], toolbar: ["shown", "selection", "hidden"] };
let kept = { theme: "pageTheme", width: "pageWidth", margins: "pageMargins", line: "pageLine", paragraphs: "pageParagraphs", toolbar: "pageToolbar" };
same("each setting is a group of choices, of which one holds, named by its title",
  Object.fromEntries(Object.keys(choices).map(setting => {
    let group = panel.querySelector(`[data-setting="${setting}"]`);
    return [setting, [group.getAttribute("role"), !!panel.querySelector("#" + group.getAttribute("aria-labelledby"))?.textContent, radios(setting).map(one => one.getAttribute("data-value"))]];
  })), Object.fromEntries(Object.entries(choices).map(([setting, values]) => [setting, ["radiogroup", true, values]])));
let followed = {}, wanted = {};
for (let [setting, values] of Object.entries(choices)) {
  followed[setting] = [];
  wanted[setting] = values.map(value => [value, [value], true]);
  for (let value of values) {
    await click(...middle(radio(setting, value)));
    followed[setting].push([pref(kept[setting]), marked(setting), x.panel.open]);
  }
}
same("a click on any choice keeps it, marks it and it alone, and leaves the panel open", followed, wanted);
x.resetPage();
await sleep(150);
let named = french
  ? { width: ["Courtes", "Moyennes", "Longues", "Toute la largeur"], margins: ["Petites", "Moyennes", "Grandes", "Très grandes"], line: ["Serré", "Normal", "Aéré", "Très aéré"], paragraphs: ["Rapprochés", "Normaux", "Espacés"] }
  : { width: ["Short", "Medium", "Long", "Whole Width"], margins: ["Small", "Medium", "Large", "Very Large"], line: ["Tight", "Normal", "Open", "Very Open"], paragraphs: ["Close Together", "Normal", "Spaced Out"] };
same("the choices of the four rows are drawings, each with its name for the pointer and for a screen reader",
  Object.fromEntries(Object.keys(named).map(setting => [setting, radios(setting).map(one => (one.getAttribute("title") === one.getAttribute("aria-label") && one.querySelector("svg path") ? one.getAttribute("title") : null))])), named);
// What a drawing measures: the width or the height of its lines.
let drawn = (setting, measure) => radios(setting).map(one => Math.round(one.querySelector("svg path").getBBox()[measure] * 100) / 100);
let rising = list => list.every((value, at) => !at || value > list[at - 1]);
check("the drawings read as what they stand for: lines that lengthen, margins that widen, lines and paragraphs further apart",
  rising(drawn("width", "width")) && rising(drawn("margins", "width").reverse()) && rising(drawn("line", "height")) && rising(drawn("paragraphs", "height"))
    && radios("margins").every(one => one.querySelector("svg rect")) && radios("width").every(one => one.querySelector("svg").getBoundingClientRect().width === 24),
  [drawn("width", "width"), drawn("margins", "width"), drawn("line", "height"), drawn("paragraphs", "height")]);
same("the toolbar has three words", radios("toolbar").map(one => one.textContent), french ? ["Toujours", "À la sélection", "Masquée"] : ["Always", "On Selection", "Hidden"]);
// The tiles.
let tiles = radios("theme"), ring = tile => win.getComputedStyle(tile).boxShadow !== "none";
let rowsOf = list => { let tops = [...new Set(list.map(tile => Math.round(tile.getBoundingClientRect().top)))]; return tops.map(top => list.filter(tile => Math.round(tile.getBoundingClientRect().top) === top).length); };
same("the tiles stand in four rows of seven: Zotero's own and the light pages, then the dark ones", [tiles.length, rowsOf(tiles),
  tiles.slice(1).map(tile => x.Page.dark(x.Page.theme(tile.getAttribute("data-value")))).indexOf(true)], [28, [7, 7, 7, 7], 13]);
check("each tile reads \"Aa\"; the pointer is told the name of a theme and how far apart its colours are",
  tiles.every(tile => tile.textContent === "Aa")
    && tiles[0].getAttribute("title") === tiles[0].getAttribute("aria-label")
    && tiles.slice(1).every(tile => tile.getAttribute("title").startsWith(tile.getAttribute("aria-label") + " (") && (french ? /contraste de \d+(,\d)? pour 1\)$/ : /contrast \d+(\.\d)? to 1\)$/).test(tile.getAttribute("title"))),
  tiles.map(tile => tile.getAttribute("title")));
x.setPage("theme", "cream");
await sleep(100);
same("the theme in force is the one ringed, and named beside the title", [tiles.map(ring).map((ringed, at) => (ringed ? tiles[at].getAttribute("data-value") : null)).filter(Boolean),
  panel.querySelector(".znx-panel-value").textContent], [["cream"], french ? "Crème" : "Cream"]);
x.setPage("theme", "");
// The tick.
let tick = panel.querySelector(".znx-panel-box");
await click(...middle(tick));
let unticked = [tick.checked, pref("pageFooter"), x.root.getAttribute("data-footer"), x.panel.open];
await click(...middle(tick.closest("label").querySelector("span")));
same("the tick hides the tags and links under the note, and a click on its words brings them back", [unticked, tick.checked, pref("pageFooter"), x.root.hasAttribute("data-footer")],
  [[false, false, "hidden", true], true, true, false]);

// ---- The keyboard ----
radio("width", "medium").focus();
key("ArrowRight");
await sleep(60);
let arrows = [[pref("pageWidth"), where(), focused()?.getAttribute("data-value")]];
for (let pressed of ["ArrowRight", "ArrowRight", "ArrowLeft", "Home", "End", "ArrowDown", "ArrowUp"]) {
  key(pressed);
  await sleep(40);
  arrows.push([pref("pageWidth"), where(), focused()?.getAttribute("data-value")]);
}
same("in a row the arrows, Home and End move to another choice, which is chosen at once; past the last comes the first",
  arrows, ["wide", "full", "narrow", "full", "narrow", "full", "narrow", "full"].map(value => [value, "width", value]));
same("the choice the keyboard is on is ringed", [focused().matches(":focus-visible"), style(focused(), "outline-style"), style(focused(), "outline-width")], [true, "solid", "3px"]);
x.setPage("width", "medium");
radio("theme", "").focus();
let stops = [];
for (let n = 0; n < 13; n++) {
  key("Tab");
  await sleep(40);
  stops.push(where());
}
same("Tab goes from one control to the next, to the choice in force of each row, and from the last to the first without leaving the panel",
  [stops, panel.contains(focused()), pref("pageWidth")],
  [["font", "znx-step", "znx-zoom-value", "znx-step", "width", "margins", "line", "paragraphs", "toolbar", "znx-panel-box", "znx-panel-box", "theme", "font"], true, "medium"]);
key("Tab", { shift: true });
key("Tab", { shift: true });
await sleep(60);
same("and Shift-Tab goes back, from the first to the last", [where(), x.panel.open], ["znx-panel-box", true]);

// ---- The size of the text ----
let [smaller, larger] = panel.querySelectorAll(".znx-step"), figure = panel.querySelector(".znx-zoom-value");
let written = () => figure.textContent.replace(/\s/g, " "), percent = n => (french ? n + " %" : n + "%"), rowsSize = x.zoom.list;
same("the size of the note's text is 100 % at first, with a key to each side", [x.zoom.note, written(), smaller.textContent, larger.textContent, smaller.disabled, larger.disabled], [100, percent(100), "−", "+", false, false]);
await click(...middle(larger));
let once = x.zoom.note;
same("+ makes the text of the note larger by one step, and of the note alone", [once, written(), Math.round(frame().browsingContext.textZoom * 100), x.zoom.list], [110, percent(110), 110, rowsSize]);
await click(...middle(figure));
same("a click on the size goes back to 100 %", [x.zoom.note, written(), Math.round(frame().browsingContext.textZoom * 100)], [100, percent(100), 100]);
await click(...middle(smaller));
let below = x.zoom.note;
x.setZoom("note", 100);
key("+", { meta: true });
await sleep(60);
let byKey = [x.zoom.note, written()];
key("-", { meta: true });
key("-", { meta: true });
await sleep(60);
same("the steps are those of the keyboard, which the panel follows", [byKey, x.zoom.note, written()], [[once, percent(once)], below, percent(below)]);
key("0", { meta: true });
await sleep(60);
x.setZoom("list", rowsSize);
x.setZoom("note", Explorer.ZOOM.max - 5);
larger.focus();
key(" ");
await sleep(80);
same("at the largest size + can go no further, and the keyboard is not lost with it", [x.zoom.note, larger.disabled, smaller.disabled, focused() === panel], [Explorer.ZOOM.max, true, false, true]);
key("Tab");
await sleep(40);
let rescued = where();
x.setZoom("note", Explorer.ZOOM.min);
await sleep(60);
same("at the smallest − can go no further", [rescued, written(), smaller.disabled, larger.disabled], ["theme", percent(Explorer.ZOOM.min), true, false]);
x.setZoom("note", 110);
await sleep(700);
let reset = panel.querySelector(".znx-panel-reset");
same("the size is kept as Zotero's other sizes are, and is not something the page can be reset from", [pref("noteZoom"), reset.disabled], [110, true]);

// ---- The typefaces ----
let list = panel.querySelector(".znx-fonts"), line = radios("font")[0].getBoundingClientRect().height, lines = list.clientHeight / line;
check("the list of typefaces shows about five lines, and scrolls for the rest",
  lines > 4.5 && lines < 5.8 && list.scrollHeight > list.clientHeight + line && style(list, "overflow-y") === "auto", [list.clientHeight, line, list.scrollHeight]);
let inView = node => { let rect = node.getBoundingClientRect(), well = list.getBoundingClientRect(); return rect.top >= well.top - 1 && rect.bottom <= well.bottom + 1; };
let last = radios("font").at(-1), family = last.getAttribute("data-value");
last.scrollIntoView({ block: "nearest" });
await sleep(60);
await click(...middle(last));
same("a typeface far down the list is chosen with a click", [pref("pageFont") === family, marked("font").length, marked("font")[0] === family, x.panel.open], [true, 1, true, true]);
x.panel.close();
await open();
panel = x.panel.node;
list = panel.querySelector(".znx-fonts");
check("opened again, the panel has it marked and in view", marked("font")[0] === family && inView(radio("font", family)) && list.scrollTop > 0, list.scrollTop);
radio("font", family).focus();
key("ArrowUp");
await sleep(60);
check("the arrows go up and down the list, choosing as they go, the choice kept in view",
  marked("font").length === 1 && marked("font")[0] !== family && pref("pageFont") === marked("font")[0] && focused() === radios("font").at(-2) && inView(focused()));

// ---- A setting changed elsewhere, and the reset ----
Zotero.Prefs.set("noteExplorer.pageLine", "looser");
Zotero.Prefs.set("noteExplorer.pageToolbar", "hidden");
Zotero.Prefs.set("noteExplorer.pageFooter", false);
await sleep(200);
same("the marks of the open panel follow settings changed elsewhere", [marked("line"), marked("toolbar"), panel.querySelector(".znx-panel-box").checked, x.panel.open], [["looser"], ["hidden"], false, true]);
Zotero.Prefs.set("noteExplorer.pageToolbar", "nonsense");
await sleep(150);
same("a toolbar setting that means nothing is read as Zotero's own", [x.setting.toolbar, marked("toolbar")], ["shown", ["shown"]]);
Zotero.Prefs.set("noteExplorer.pageToolbar", "selection");
await sleep(150);
reset = panel.querySelector(".znx-panel-reset");
same("with something changed the page can be reset", [reset.textContent, reset.disabled], [french ? "Rétablir la page" : "Reset the Page", false]);
await click(...middle(reset));
same("which gives every setting its default back, in the panel as in what is kept, and leaves the size of the text alone",
  [Object.keys(kept).map(setting => marked(setting)[0]), Object.values(kept).map(pref), marked("font"), pref("pageFont"), panel.querySelector(".znx-panel-box").checked, pref("pageFooter"), x.zoom.note, x.panel.open],
  [["", "medium", "medium", "normal", "normal", "shown"], ["", "medium", "medium", "normal", "normal", "shown"], [""], "", true, true, 110, true]);
same("after which there is nothing to reset, and the keyboard is still in the panel", [reset.disabled, panel.contains(focused())], [true, true]);
await click(...middle(radio("toolbar", "hidden")));
let offered = reset.disabled;
await click(...middle(radio("toolbar", "shown")));
same("the toolbar alone, hidden, is enough for the reset to be offered", [offered, reset.disabled], [false, true]);
x.setZoom("note", 100);

// ---- Zotero's dark look, and a short window ----
let looks = ["browser.theme.toolbar-theme", "browser.theme.content-theme"];
let day = [style(panel, "background-color"), style(panel, "color")];
for (let look of looks) Services.prefs.setIntPref(look, 0);
await until(() => light(style(panel, "background-color")) < 0.3, 4000);
await sleep(200);
let night = [style(panel, "background-color"), style(panel, "color")];
for (let look of looks) Services.prefs.clearUserPref(look);
await until(() => light(style(panel, "background-color")) > 0.7, 4000);
check("the panel follows Zotero's look: light on dark when Zotero is dark, dark on light otherwise, never see-through",
  opaque(day[0]) && opaque(night[0]) && light(day[0]) > 0.85 && light(day[1]) < 0.3 && light(night[0]) < 0.25 && light(night[1]) > 0.7, [day, night]);
win.resizeTo(1100, 430);
await sleep(400);
box = panel.getBoundingClientRect();
body = x.body.getBoundingClientRect();
check("in a short window the panel is no taller than the room under the bar, and scrolls",
  box.bottom <= body.bottom && box.top >= body.top && panel.scrollHeight > panel.clientHeight + 100 && style(panel, "overflow-y") === "auto", [box.top, box.bottom, body.bottom, panel.scrollHeight, panel.clientHeight]);
radio("toolbar", "shown").focus();
check("and what the keyboard goes to is scrolled into sight", focused().getBoundingClientRect().bottom <= box.bottom + 1 && focused().getBoundingClientRect().top >= box.top - 1 && panel.scrollTop > 0, panel.scrollTop);
win.resizeTo(1500, 900);
await sleep(300);
x.panel.close();

// ---- The toolbar of the editor ----
// A page whose colour is not the toolbar's: a point of the toolbar then tells which of the two is drawn.
x.setPage("theme", "peach");
await show(first);
let peach = "rgb(237, 209, 176)";
let root = () => frame().contentDocument.documentElement;
let bar = () => page(".toolbar"), core = () => page(".editor-core");
// How far below the top of the editor an element starts.
let down = node => Math.round((node.getBoundingClientRect().top - page(".editor").getBoundingClientRect().top) * 10) / 10;
// Whether the toolbar is seen, and whether it takes the pointer.
let lit = () => [style(bar(), "opacity"), style(bar(), "pointer-events")];
let selected = () => frame().contentWindow.getSelection().toString().length;
// A point of the toolbar where no button is drawn: near its left end.
let corner = () => { let rect = frame().getBoundingClientRect(); return [rect.left + 6, rect.top + 20]; };
// The pointer on a button of the toolbar, and away from it: low in the note.
let onBar = () => middle(bar().querySelector("button")), away = () => { let rect = frame().getBoundingClientRect(); return [rect.left + rect.width / 2, rect.top + rect.height - 60]; };
// Sets the toolbar from the panel, with a click on the word, then closes the panel.
let toolbar = async value => {
  await open();
  await click(...middle(radio("toolbar", value)));
  x.panel.close();
  await moveTo(...away());
  await sleep(250);
};
// Selects the first characters of the note with the keyboard: six of them, or as many as asked.
let selectByKeys = async (count = 6) => {
  await x.focusEditor();
  await sleep(300);
  for (let n = 0; n < count; n++) key("ArrowRight", { shift: true });
  await sleep(100);
};
await moveTo(...away());
let zotero = { height: bar().getBoundingClientRect().height, core: down(core()), room: core().getBoundingClientRect().height, back: await pixel(...corner()), first: down(page(".primary-editor").firstElementChild) };
same("as installed the toolbar is Zotero's own: displayed above the note, which starts under it, and nothing is watched",
  [pref("pageToolbar"), style(bar(), "display") !== "none", lit(), down(bar()), zotero.core === zotero.height, zotero.height > 30, zotero.back !== peach, x.selectionWatch, root().hasAttribute("znx-selection")],
  ["shown", true, ["1", "auto"], 0, true, true, true, null, false]);

// Hidden.
await toolbar("hidden");
same("hidden, the toolbar is not displayed and the note takes its room",
  [pref("pageToolbar"), style(bar(), "display"), down(core()), Math.round((core().getBoundingClientRect().height - zotero.room) * 10) / 10, await pixel(...corner()), x.selectionWatch], ["hidden", "none", 0, zotero.height, peach, null]);
await show(keys);
// The first word of the title, without the space after it: the editor keeps a space out of the bold.
await selectByKeys(5);
key("b", { meta: true });
await sleep(300);
let bold = page(".primary-editor strong")?.textContent;
key("b", { meta: true });
await sleep(300);
key("i", { meta: true });
await sleep(300);
let italic = page(".primary-editor em")?.textContent;
key("i", { meta: true });
await sleep(300);
same("without the toolbar Zotero's shortcuts work as before: Cmd-B makes the selection bold, Cmd-I slanted, and each plain again",
  [bold, italic, !!page(".primary-editor strong, .primary-editor em"), style(bar(), "display")], ["Essai", "Essai", false, "none"]);
key("f", { meta: true });
// The editor makes its search bar, then puts the keyboard in it.
await until(() => page(".findbar") && frame().contentDocument.activeElement?.localName === "input", 3000);
same("and Cmd-F opens the editor's own search, at the top of the note", [!!page(".findbar"), down(page(".findbar")), down(core()) > 30, root().contains(frame().contentDocument.activeElement) && frame().contentDocument.activeElement.localName], [true, 0, true, "input"]);
key("Escape");
await until(() => !page(".findbar"), 2000);
await show(first);

// Over the note, while text is selected.
await toolbar("selection");
let watched = x.selectionWatch?.doc === frame().contentDocument;
same("set to show with a selection, the toolbar takes no room and is not seen: it lies over the top of the note, lets clicks through, and the first line keeps clear of it",
  [pref("pageToolbar"), style(bar(), "display") !== "none", lit(), down(bar()), down(core()), Math.round((core().getBoundingClientRect().height - zotero.room) * 10) / 10, down(page(".primary-editor").firstElementChild) >= zotero.height + 8,
    await pixel(...corner()), watched, root().hasAttribute("znx-selection")],
  ["selection", true, ["0", "none"], 0, 0, zotero.height, true, peach, true, false]);
{
  let [across, along] = onBar(), rect = frame().getBoundingClientRect();
  check("where it lies, the pointer finds the note and not the toolbar", !bar().contains(frame().contentDocument.elementFromPoint(across - rect.left, along - rect.top)));
  await moveTo(across, along);
  await sleep(350);
  same("and the pointer passing there does not call it", [lit(), bar().matches(":hover")], [["0", "none"], false]);
  await moveTo(...away());
}
let firstLine = down(page(".primary-editor").firstElementChild);
words = page(".primary-editor > p").getBoundingClientRect();
at = frame().getBoundingClientRect();
await click(at.left + words.left + 60, at.top + words.top + 10, 2);
await until(() => lit()[0] === "1", 2000);
same("a word selected with the mouse brings it: seen, taking clicks, over the top of the note, which does not move",
  [selected() > 0, root().hasAttribute("znx-selection"), lit(), down(bar()), down(core()), down(page(".primary-editor").firstElementChild) === firstLine],
  [true, true, ["1", "auto"], 0, 0, true]);
// The fade is left out for a reader who asked the system for less motion, as the computer of these checks may: both
// are tried, through the preference Firefox reads before it asks the system.
let motion = "ui.prefersReducedMotion", motionWas = Services.prefs.prefHasUserValue(motion) ? Services.prefs.getIntPref(motion) : null;
let calm = () => frame().contentWindow.matchMedia("(prefers-reduced-motion: reduce)").matches, fades = [];
for (let asked of [0, 1]) {
  Services.prefs.setIntPref(motion, asked);
  await until(() => calm() === !!asked, 3000);
  fades.push([calm(), style(bar(), "transition-property"), style(bar(), "transition-duration")]);
}
if (motionWas === null) Services.prefs.clearUserPref(motion);
else Services.prefs.setIntPref(motion, motionWas);
await sleep(200);
same("it comes and goes in a short fade, or at once for a reader who asked the system for less motion", fades, [[false, "opacity", "0.15s"], [true, "none", "0s"]]);
// The note scrolled: its text passes under the toolbar.
core().scrollTop = 300;
await sleep(200);
same("its background is Zotero's and lets nothing of the note show through", [opaque(style(bar(), "background-color")), await pixel(...corner())], [true, zotero.back]);
core().scrollTop = 0;
await x.focusEditor();
await sleep(300);
key("ArrowLeft");
await until(() => lit()[0] === "0", 2000);
same("with nothing selected any more it goes", [selected(), root().hasAttribute("znx-selection"), lit(), await pixel(...corner())], [0, false, ["0", "none"], peach]);
await selectByKeys();
await until(() => lit()[0] === "1", 2000);
same("a selection made with the keyboard brings it as well", [selected(), root().hasAttribute("znx-selection"), lit()], [6, true, ["1", "auto"]]);
// The pointer on it keeps it.
await moveTo(...onBar());
frame().contentWindow.getSelection().collapseToStart();
await sleep(450);
let held = [selected(), root().hasAttribute("znx-selection"), bar().matches(":hover"), lit()];
await moveTo(...away());
await until(() => lit()[0] === "0", 2000);
same("the pointer on it keeps it when the selection goes, until the pointer leaves", [held, lit()], [[0, false, true, ["1", "auto"]], ["0", "none"]]);
// One of its drop-downs, open.
await selectByKeys();
await until(() => lit()[0] === "1", 2000);
await click(...middle(bar().querySelector(".dropdown button")));
await until(() => bar().querySelector(".popup"), 2000);
await moveTo(...away());
frame().contentWindow.getSelection().collapseToStart();
await sleep(450);
let dropped = [!!bar().querySelector(".popup"), root().hasAttribute("znx-selection"), bar().matches(":hover"), lit()];
key("Escape");
await until(() => !bar().querySelector(".popup") && lit()[0] === "0", 2000);
same("one of its drop-downs, open, keeps it too, and it goes when the drop-down closes", [dropped, !!bar().querySelector(".popup"), lit()], [[true, false, false, ["1", "auto"]], false, ["0", "none"]]);
// The keyboard in it.
await x.focusEditor();
await sleep(300);
bar().querySelector("button").focus();
await sleep(450);
let inside = [bar().contains(frame().contentDocument.activeElement), selected(), lit()];
x.focusSearch();
await until(() => lit()[0] === "0", 2000);
same("it shows while the keyboard is in it, and goes when the keyboard leaves", [inside, lit()], [[true, 0, ["1", "auto"]], ["0", "none"]]);
// The editor's own search: above the toolbar, never under it.
await x.focusEditor();
await sleep(300);
key("f", { meta: true });
await until(() => page(".findbar"), 2000);
let finder = [down(page(".findbar")), down(bar()) === page(".findbar").getBoundingClientRect().height, down(core()) === down(bar())];
key("Escape");
await until(() => !page(".findbar"), 2000);
same("the editor's search opens above the note, and the toolbar then lies under it, still over the note", finder, [0, true, true]);
// From one note to the next.
await selectByKeys();
await until(() => lit()[0] === "1", 2000);
let before = [root().hasAttribute("znx-selection"), lit()], sameDocument = frame().contentDocument;
await show(second);
await until(() => lit()[0] === "0", 2000);
same("a selection does not outlive its note: the next one is shown without the toolbar, in the same document, still watched",
  [before, root().hasAttribute("znx-selection"), lit(), frame().contentDocument === sameDocument, x.selectionWatch?.doc === sameDocument], [[true, ["1", "auto"]], false, ["0", "none"], true, true]);
words = page(".primary-editor > p").getBoundingClientRect();
await click(at.left + words.left + 40, at.top + words.top + 10, 2);
await until(() => lit()[0] === "1", 2000);
same("and a word selected in that note brings it again", [selected() > 0, lit()], [true, ["1", "auto"]]);

// A note that cannot be changed.
let locked = Zotero.Items.get(second);
locked.isEditable = () => false;
await show(first);
await show(second);
let readOnly = [x.editor.mode, !!bar()];
if (bar()) {
  words = page(".primary-editor > p").getBoundingClientRect();
  let none = lit();
  await click(at.left + words.left + 40, at.top + words.top + 10, 2);
  await sleep(450);
  let some = [selected() > 0, lit()];
  x.setPage("toolbar", "hidden");
  await sleep(150);
  readOnly.push(none, some, style(bar(), "display"));
  x.setPage("toolbar", "selection");
}
// Zotero 11 gives such a note a toolbar, shorter; a Zotero that gave it none would have nothing to hide.
check("a note that cannot be changed is shown as the setting asks, and nothing breaks",
  readOnly[0] === "view" && (!readOnly[1] || JSON.stringify(readOnly.slice(2)) === JSON.stringify([["0", "none"], [true, ["1", "auto"]], "none"])), readOnly);
delete locked.isEditable;
await show(first);

// Back to Zotero's own: nothing is watched any more.
await toolbar("shown");
await selectByKeys();
await sleep(300);
same("set back to Zotero's own, the toolbar is above the note again, and the selection is no longer watched",
  [selected(), root().hasAttribute("znx-selection"), x.selectionWatch, lit(), down(core()) === zotero.height, down(page(".primary-editor").firstElementChild) === zotero.first], [6, false, null, ["1", "auto"], true, true]);
x.focusSearch();

// Zotero's own editor, in the library, is not touched.
x.setPage("toolbar", "hidden");
let other = null;
try {
  win.Zotero_Tabs.select("zotero-pane");
  await win.ZoteroPane.selectItem(first);
  await until(() => {
    other = [...doc.querySelectorAll("note-editor")].find(editor => editor !== x.editor && editor.querySelector("#editor-view")?.contentDocument?.querySelector(".primary-editor > p"));
    return other;
  }, 10000);
}
catch (error) {
  other = null;
}
let elsewhere = other?.querySelector("#editor-view").contentDocument;
same("the same note in Zotero's own pane keeps its toolbar",
  elsewhere ? [style(elsewhere.querySelector(".toolbar"), "display") !== "none", style(elsewhere.querySelector(".toolbar"), "opacity"), elsewhere.documentElement.hasAttribute("znx-selection")] : "no editor found in the library pane",
  [true, "1", false]);
win.Zotero_Tabs.select(x.tab.id);
await sleep(300);
same("none of this wrote anything in the notes", [html(first), html(second)], stored);

// ---- In the explorer's own window ----
x.setPage("toolbar", "selection");
await show(first);
await open();
await x.toWindow();
await until(() => Explorer.out?.controller?.store?.loaded, 15000);
await sleep(300);
let w = Explorer.out.controller, nw = Explorer.out.window;
same("the panel closes when the explorer leaves for its own window: nothing of it stays behind", [doc.querySelectorAll(".znx-panel").length, listening(doc.documentElement, "mousedown") - outside, x.panel, x.selectionWatch], [0, 0, null, null]);
await until(() => w.root?.getAttribute("data-note") === "shown" && frame(w)?.contentDocument?.querySelector(".primary-editor > p"), 10000);
await sleep(300);
w.pageButton.click();
await until(() => w.panel.open, 3000);
let there = w.panel.node, edge = there.getBoundingClientRect(), room = w.body.getBoundingClientRect();
same("in the window the button opens the panel as in the tab: under the bar, against the right edge, whole",
  [there.ownerDocument === nw.document, there.getAttribute("role"), Math.round(edge.width), Math.abs(room.right - edge.right - 10) <= 1, edge.top >= w.pageButton.getBoundingClientRect().bottom - 1, edge.bottom <= room.bottom,
    there.contains(nw.document.activeElement)], [true, "dialog", 320, true, true, true, true]);
there.querySelector('[data-setting="line"] [data-value="looser"]').click();
await sleep(250);
let paragraph = frame(w).contentDocument.querySelector(".primary-editor > p"), spaced = Math.round(parseFloat(style(paragraph, "line-height")) / parseFloat(style(paragraph, "font-size")) * 100) / 100;
same("a choice made there is kept, reaches the note of the window, and leaves the panel open; the toolbar is as it was set",
  [pref("pageLine"), spaced, w.panel.open, style(frame(w).contentDocument.querySelector(".toolbar"), "opacity"), w.selectionWatch?.doc === frame(w).contentDocument], ["looser", 1.9, true, "0", true]);
// Its own keyboard: the one of the other checks types in the main window.
let typing = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
typing.beginInputTransactionForTests(nw);
let escape = new nw.KeyboardEvent("", { key: "Escape", code: "Escape" });
typing.keydown(escape);
typing.keyup(escape);
await sleep(100);
same("Escape closes it there too, the keyboard back on its button", [w.panel.open, nw.document.querySelectorAll(".znx-panel").length, nw.document.activeElement === w.pageButton], [false, 0, true]);
w.pageButton.click();
await until(() => w.panel.open, 3000);
await w.toTab();
await until(() => x.tab && x.store?.loaded && !Explorer.out, 15000);
await show(first);
same("back in its tab the explorer has its panel closed, its button ready, and the toolbar still as it was set",
  [nw.closed, x.panel.open, doc.querySelectorAll(".znx-panel").length, x.pageButton.getAttribute("aria-expanded"), style(bar(), "opacity"), x.selectionWatch?.doc === frame().contentDocument],
  [true, false, 0, "false", "0", true]);

// ---- Nothing is left behind ----
await open();
win.Zotero_Tabs.close(x.tab.id);
await until(() => !x.tab, 5000);
same("when the tab closes with the panel open, nothing of the panel is left, and nothing is listened to or watched any more",
  [x.panel, doc.querySelectorAll(".znx-panel").length, listening(doc.documentElement, "mousedown") - outside, x.selectionWatch, x.pageSheet], [null, 0, 0, null, null]);
x.open();
await until(() => x.tab && x.store?.loaded, 15000);
await show(first);
await open();
// The plugin stopped with the panel open and the selection watched.
const { AddonManager: Addons } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
let addon = await Addons.getAddonByID(PLUGIN_ID);
await addon.disable();
await until(() => !win.ZoteroNoteExplorer, 8000);
// The panel goes with the plugin, at once; Zotero takes the content of a closed tab away a moment later.
let stopped = [doc.querySelectorAll(".znx-panel").length, listening(doc.documentElement, "mousedown") - outside];
await until(() => !doc.querySelector("#znx-root"), 5000);
same("when the plugin stops, nothing of it is left in the window: no panel, no listener, then no explorer",
  [!!win.ZoteroNoteExplorer, stopped, doc.querySelectorAll(".znx-panel, #znx-root, .znx-still, [class^='znx-']").length], [false, [0, 0], 0]);
await addon.enable();
await until(() => win.ZoteroNoteExplorer, 20000);
let again = win.ZoteroNoteExplorer;
if (!again.tab) again.open();
await until(() => again.tab && again.store?.loaded, 20000);
same("when it starts again the panel is closed, and the page is as it was set", [again.panel?.open, again.setting.toolbar, again.setting.line, again.pageButton.getAttribute("aria-expanded")], [false, "selection", "looser", "false"]);

// As the other checks found it.
again.resetPage();
for (let id of [first, second, keys]) await Zotero.Items.erase(id);
await sleep(400);
again.clearQuery();
again.select(null);
win.resizeTo(...size);
same("no error was logged", errors(), []);
return results;
