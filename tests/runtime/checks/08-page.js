// The page of the open note: colours, line length, margins and spacing reach Zotero's editor, here and nowhere else.
errors();
await clear();
let size = [win.outerWidth, win.outerHeight];
win.resizeTo(1500, 900);
await sleep(300);
let french = String(Zotero.locale).startsWith("fr");
let sentence = "Le phare tenait bon contre la houle depuis plus d’un siècle, et ses gardiens successifs avaient noté dans de gros registres toilés "
  + "la force du vent, la couleur de la mer et le nom des bateaux qui doublaient la pointe à la tombée du jour. ";
let written = "<h1>Registre du phare</h1><p>" + sentence.repeat(4) + "</p><p>" + sentence.repeat(2) + "</p>"
  + "<blockquote><p>Une citation.</p></blockquote><ul><li><p>un</p></li><li><p>deux</p></li></ul>"
  + "<p>Un <a href=\"https://example.org/\">lien</a>.</p>";
let id = await note(written);
await until(() => x.store.notes.has(id), 8000);
let stored = html(id);
x.select(id, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown", 8000);
let frame = () => x.editor.querySelector("#editor-view");
let page = selector => frame().contentDocument?.querySelector(selector);
await until(() => page(".primary-editor > p"), 8000);
await sleep(300);
let style = (node, name) => node.ownerDocument.defaultView.getComputedStyle(node).getPropertyValue(name);
let px = (node, name) => Math.round(parseFloat(style(node, name)) * 10) / 10;
let pages = ["pageTheme", "pageWidth", "pageMargins", "pageLine", "pageParagraphs"];
let kept = () => pages.map(name => Zotero.Prefs.get("noteExplorer." + name));
// How many characters the lines of the first paragraph hold, its last line left out.
let perLine = () => {
  let node = page(".primary-editor > p").firstChild, range = frame().contentDocument.createRange(), counts = [], top = null;
  for (let at = 0; at < node.data.length; at++) {
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    let rect = range.getClientRects()[0];
    if (!rect) continue;
    if (Math.round(rect.top) !== top) counts.push(0);
    top = Math.round(rect.top);
    counts[counts.length - 1]++;
  }
  let full = counts.slice(0, -1);
  return full.length ? Math.round(full.reduce((sum, count) => sum + count, 0) / full.length) : node.data.length;
};
let toolbar = style(page(".toolbar"), "background-color");

// As installed: Zotero's own page, in a column.
same("nothing is chosen at first but a medium line length", kept(), ["", "medium", "medium", "normal", "normal"]);
same("the text is a column of 50 widths of a 0, in the middle of the pane",
  [style(page(".editor-core"), "--editor-max-inner-width"), style(page(".primary-editor"), "max-width") !== "none",
    Math.abs(page(".primary-editor").getBoundingClientRect().left * 2 + page(".primary-editor").getBoundingClientRect().width - frame().contentWindow.innerWidth) < 20],
  ["50ch", true, true]);
let medium = perLine();
check("which makes lines of 60 to 75 characters: typographers hold 45 to 75 comfortable, and 66 the ideal", medium >= 60 && medium <= 75, medium);
same("colours, margins and line spacing are still Zotero's", [style(page(".editor-core"), "background-color"), px(page(".primary-editor"), "padding-left"),
  px(page(".primary-editor > p"), "line-height") / px(page(".primary-editor > p"), "font-size")], ["rgb(255, 255, 255)", 30, 1.5]);

// The menu: one sub-menu a setting, and a choice that leaves it open.
x.fillOptionsMenu();
let labels = [...x.optionsMenu.querySelectorAll("menu")].map(menu => menu.getAttribute("label"));
same("the options menu has a sub-menu for the page, and one in it for each setting", labels.slice(-7), french
  ? ["Page de la note", "Couleurs", "Police", "Longueur des lignes", "Marges", "Interligne", "Paragraphes"]
  : ["Note Page", "Colours", "Typeface", "Line Length", "Margins", "Line Spacing", "Paragraphs"]);
let item = (name, value) => x.optionsMenu.querySelector(`menuitem[data-group="page"][data-name="${name}"][data-value="${value}"]`);
same("the six colour pairs are offered after Zotero's own", [...x.optionsMenu.querySelectorAll('menuitem[data-name="theme"]')].map(one => one.getAttribute("label")), french
  ? ["Celles de Zotero", "Papier", "Crème", "Pêche", "Gris", "Nuit", "Nuit chaude"]
  : ["Zotero's Own", "Paper", "Cream", "Peach", "Grey", "Night", "Warm Night"]);
same("a choice leaves the menu open", item("theme", "night").getAttribute("closemenu"), "none");
item("theme", "night").doCommand();
await sleep(150);
same("chosen from the menu, a pair colours the page and its text",
  [style(page(".editor-core"), "background-color"), style(page(".primary-editor > p"), "color"), style(page(".primary-editor h1"), "color"), kept()[0]],
  ["rgb(18, 18, 18)", "rgb(224, 224, 224)", "rgb(224, 224, 224)", "night"]);
same("the editor's toolbar keeps Zotero's colours", style(page(".toolbar"), "background-color"), toolbar);

// Each pair, as written in the README.
let pairs = { paper: ["rgb(250, 244, 232)", "rgb(18, 18, 18)"], cream: ["rgb(250, 250, 200)", "rgb(0, 0, 0)"], peach: ["rgb(237, 209, 176)", "rgb(0, 0, 0)"],
  grey: ["rgb(215, 215, 219)", "rgb(21, 20, 26)"], night: ["rgb(18, 18, 18)", "rgb(224, 224, 224)"], warmNight: ["rgb(40, 40, 40)", "rgb(235, 219, 178)"] };
let seen = {};
for (let name of Object.keys(pairs)) {
  x.setPage("theme", name);
  await sleep(120);
  seen[name] = [style(page(".editor-core"), "background-color"), style(page(".primary-editor > p"), "color")];
}
same("each of the six pairs gives its background and its text colour", seen, pairs);
let link = style(page(".primary-editor a"), "color");
check("on a dark page a link is light enough to read", /^color\(srgb 0\.4\d+ 0\.5\d+ 0\.8\d+\)$/.test(link), link);

// The length of the lines.
let lengths = {};
for (let width of ["narrow", "medium", "wide", "full"]) {
  x.setPage("width", width);
  await sleep(150);
  lengths[width] = perLine();
}
check("lines grow from short to the whole width", lengths.narrow >= 45 && lengths.narrow < lengths.medium && lengths.medium < lengths.wide
  && lengths.wide <= 95 && lengths.wide < lengths.full, lengths);
same("the whole width is Zotero's page again: no limit", style(page(".primary-editor"), "max-width"), "none");
x.setPage("width", "medium");
await sleep(120);
let before = px(page(".primary-editor"), "max-width");
x.setZoom("note", 150);
await sleep(200);
let zoomed = px(page(".primary-editor"), "max-width");
check("larger text widens the column: a line keeps its number of characters", zoomed > before * 1.3 && Math.abs(perLine() - lengths.medium) <= 6, [before, zoomed, perLine(), lengths.medium]);
x.setZoom("note", 100);
await sleep(200);

// Margins, line spacing, paragraphs.
let margins = {};
for (let value of ["small", "medium", "large", "larger"]) {
  x.setPage("margins", value);
  await sleep(100);
  margins[value] = [px(page(".primary-editor"), "padding-left"), px(page(".primary-editor"), "padding-top")];
}
same("the margins are those asked for", margins, { small: [14, 12], medium: [30, 20], large: [56, 32], larger: [96, 48] });
x.setPage("margins", "medium");
let spacing = {};
for (let value of ["tight", "normal", "loose", "looser"]) {
  x.setPage("line", value);
  await sleep(100);
  let size = px(page(".primary-editor > p"), "font-size");
  spacing[value] = [Math.round(px(page(".primary-editor > p"), "line-height") / size * 100) / 100, Math.round(px(page(".primary-editor li"), "line-height") / size * 100) / 100];
}
same("lines are spaced as asked, in paragraphs and in lists", spacing, { tight: [1.35, 1.35], normal: [1.5, 1.5], loose: [1.7, 1.7], looser: [1.9, 1.9] });
x.setPage("line", "normal");
let gaps = {};
for (let value of ["close", "normal", "apart"]) {
  x.setPage("paragraphs", value);
  await sleep(100);
  let second = page(".primary-editor > p + p"), size = px(second, "font-size");
  gaps[value] = [Math.round(px(second, "margin-top") / size * 100) / 100, px(page(".primary-editor").firstElementChild, "margin-top"), px(page(".primary-editor li > p"), "margin-top")];
}
same("paragraphs are set apart as asked; the top of the note and the lists are left alone", gaps, { close: [0.45, 0, 0], normal: [1, 0, 0], apart: [1.5, 0, 0] });

// The page holds from one note to the next, in the empty pane, and after the tab was closed.
x.setPage("line", "loose");
x.select(byTitle("Carnet de bord").id, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown" && page(".primary-editor")?.textContent.includes("Carnet"), 8000);
await sleep(200);
same("another note is shown on the same page", [style(page(".editor-core"), "background-color"), Math.round(px(page(".primary-editor p"), "line-height") / px(page(".primary-editor p"), "font-size") * 100) / 100],
  ["rgb(40, 40, 40)", 1.7]);
x.select(null);
await sleep(150);
same("the pane that stands in for a note takes the page's colours", win.getComputedStyle(x.root.querySelector(".znx-empty")).backgroundColor, "rgb(40, 40, 40)");
win.Zotero_Tabs.close(x.tab.id);
await until(() => !x.tab, 5000);
x.open();
await until(() => x.tab && x.store?.loaded, 15000);
x.select(id, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown" && page(".primary-editor > p"), 8000);
await sleep(300);
same("the page is found again when the tab is opened anew", [style(page(".editor-core"), "background-color"), px(page(".primary-editor"), "padding-top"), kept()],
  ["rgb(40, 40, 40)", 20, ["warmNight", "medium", "medium", "loose", "apart"]]);

// A setting changed elsewhere, such as in another window, is followed.
Zotero.Prefs.set("noteExplorer.pageTheme", "peach");
await sleep(150);
same("a preference changed elsewhere reaches the page at once", style(page(".editor-core"), "background-color"), "rgb(237, 209, 176)");

// Zotero's own editor, in the library, is not touched.
x.setPage("theme", "night");
let pane = win.ZoteroPane, other = null;
try {
  win.Zotero_Tabs.select("zotero-pane");
  await pane.selectItem(id);
  await until(() => {
    other = [...doc.querySelectorAll("note-editor")].find(editor => editor !== x.editor && editor.querySelector("#editor-view")?.contentDocument?.querySelector(".primary-editor > p"));
    return other;
  }, 10000);
}
catch (error) {
  other = null;
}
let elsewhere = other?.querySelector("#editor-view").contentDocument;
same("the same note in Zotero's own pane keeps Zotero's page",
  elsewhere ? [style(elsewhere.querySelector(".editor-core"), "background-color"), style(elsewhere.querySelector(".primary-editor"), "max-width")] : "no editor found in the library pane",
  ["rgb(255, 255, 255)", "none"]);
win.Zotero_Tabs.select(x.tab.id);
await sleep(200);

// Back to how it was.
x.fillOptionsMenu();
let reset = x.optionsMenu.querySelector('menuitem[data-group="pageReset"]');
same("the page can be reset from the menu", [reset.getAttribute("label"), reset.hasAttribute("disabled")], [french ? "Rétablir la page" : "Reset the Page", false]);
reset.doCommand();
await sleep(200);
same("which gives back Zotero's colours and the medium lines", [style(page(".editor-core"), "background-color"), style(page(".editor-core"), "--editor-max-inner-width"), kept(), x.root.hasAttribute("data-page")],
  ["rgb(255, 255, 255)", "50ch", ["", "medium", "medium", "normal", "normal"], false]);
x.setPage("width", "full");
await sleep(150);
same("with the whole width and nothing else, no style sheet is left in the editor", [x.pageSheet, style(page(".primary-editor"), "max-width")], [null, "none"]);
x.setPage("width", "medium");
same("none of this wrote anything in the note", html(id), stored);
await Zotero.Items.trashTx([id]);
await clear();
win.resizeTo(...size);
same("no error was logged", errors(), []);
return results;
