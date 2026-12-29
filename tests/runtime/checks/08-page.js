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
same("the text is a column 31 times the size of its text wide, in the middle of the pane",
  [style(page(".editor-core"), "--editor-max-inner-width"), style(page(".primary-editor"), "max-width") !== "none",
    Math.abs(page(".primary-editor").getBoundingClientRect().left * 2 + page(".primary-editor").getBoundingClientRect().width - frame().contentWindow.innerWidth) < 20],
  ["31em", true, true]);
let medium = perLine();
check("which makes lines of 60 to 75 characters: typographers hold 45 to 75 comfortable, and 66 the ideal", medium >= 60 && medium <= 75, medium);
// The column is as wide whatever the typeface: a width counted in 0s of the typeface made it change by a fifth.
let columns = [];
for (let font of ["", "Georgia", "Palatino", "Menlo"]) {
  Zotero.Prefs.set("noteExplorer.pageFont", font);
  await sleep(350);
  columns.push([Math.round(page(".primary-editor > p").getBoundingClientRect().width), px(page(".primary-editor"), "font-size")]);
}
Zotero.Prefs.clear("noteExplorer.pageFont");
await sleep(350);
check("the column keeps its width from one typeface to another: 31 times the size of the text",
  columns.every(([width, size]) => width === Math.round(31 * size)) && new Set(columns.map(String)).size === 1, columns);
same("colours, margins and line spacing are still Zotero's", [style(page(".editor-core"), "background-color"), px(page(".primary-editor"), "padding-left"),
  px(page(".primary-editor > p"), "line-height") / px(page(".primary-editor > p"), "font-size")], ["rgb(255, 255, 255)", 30, 1.5]);

// The panel of the page: one entry of the options menu opens it; a name for each setting, and a choice that leaves it open.
x.fillOptionsMenu();
let entry = x.optionsMenu.querySelector('menuitem[data-group="pagePanel"]');
same("the options menu has one entry for the page, and no sub-menu for it any more",
  [entry?.getAttribute("label"), x.optionsMenu.querySelectorAll('[data-group="page"], [data-group="pageFooter"], [data-group="pageReset"]').length,
    [...x.optionsMenu.querySelectorAll("menu")].some(menu => /^(Page de la note|Note Page)/.test(menu.getAttribute("label")))],
  [french ? "Page de la note…" : "Note Page…", 0, false]);
entry.doCommand();
await until(() => x.panel.open, 3000);
let panel = x.panel.node;
same("it opens a panel named after the page, with a name in it for each setting",
  [panel?.getAttribute("role"), panel?.getAttribute("aria-label"), ...[...(panel?.querySelectorAll(".znx-panel-title") ?? [])].map(title => title.textContent)], french
    ? ["dialog", "Page de la note", "Thème", "Police", "Taille du texte", "Longueur des lignes", "Marges", "Interligne", "Paragraphes", "Barre de mise en forme"]
    : ["dialog", "Note Page", "Theme", "Typeface", "Text Size", "Line Length", "Margins", "Line Spacing", "Paragraphs", "Formatting Toolbar"]);
// The control of one choice of a setting, in the panel.
let choice = (name, value) => x.panel.node.querySelector(`[data-setting="${name}"] [role="radio"][data-value="${value}"]`);
let marked = name => [...x.panel.node.querySelectorAll(`[data-setting="${name}"] [aria-checked="true"]`)].map(one => one.getAttribute("data-value"));
same("the themes are offered after Zotero's own: the light ones, then the dark ones", [...panel.querySelectorAll('[data-setting="theme"] [role="radio"]')].map(one => one.getAttribute("aria-label")), french
  ? ["Celui de Zotero", "Blanc", "Papier", "Sépia", "Crème", "Pêche", "Gris", "Sauge", "Rose", "Aube", "Solarized clair", "Gruvbox clair", "Nord clair", "Latte",
    "Nuit", "Noir", "Ardoise", "Café", "Ambre", "Nuit chaude", "Prune", "Nord", "Solarized sombre", "Dracula", "Tokyo Night", "Mocha", "Rosé Pine", "Forêt"]
  : ["Zotero's Own", "White", "Paper", "Sepia", "Cream", "Peach", "Grey", "Sage", "Blush", "Dawn", "Solarized Light", "Gruvbox Light", "Nord Light", "Latte",
    "Night", "Black", "Slate", "Coffee", "Amber", "Warm Night", "Plum", "Nord", "Solarized Dark", "Dracula", "Tokyo Night", "Mocha", "Rosé Pine", "Forest"]);
choice("theme", "night").click();
await sleep(150);
same("a choice leaves the panel open, and is the one marked in it", [x.panel.open, marked("theme")], [true, ["night"]]);
same("chosen in the panel, a pair colours the page and its text",
  [style(page(".editor-core"), "background-color"), style(page(".primary-editor > p"), "color"), style(page(".primary-editor h1"), "color"), kept()[0]],
  ["rgb(18, 18, 18)", "rgb(224, 224, 224)", "rgb(224, 224, 224)", "night"]);
let rgbOf = colour => "rgb(" + [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16)).join(", ") + ")";
let Page = x.Page, palette = name => Page.palette(Page.theme(name));
same("the editor's toolbar takes the theme's colours as well: its background, and its text",
  [style(page(".toolbar"), "background-color"), style(page(".toolbar"), "color"), style(page(".toolbar"), "background-color") === toolbar],
  [rgbOf(palette("night").bar), "rgb(224, 224, 224)", false]);

// The six pages of earlier versions, as written in the README; then every theme.
let first = { paper: ["rgb(250, 244, 232)", "rgb(18, 18, 18)"], cream: ["rgb(250, 250, 200)", "rgb(0, 0, 0)"], peach: ["rgb(237, 209, 176)", "rgb(0, 0, 0)"],
  grey: ["rgb(215, 215, 219)", "rgb(21, 20, 26)"], night: ["rgb(18, 18, 18)", "rgb(224, 224, 224)"], warmNight: ["rgb(40, 40, 40)", "rgb(235, 219, 178)"] };
let pairs = Object.fromEntries(Page.THEMES.map(theme => [theme.name, [rgbOf(theme.background), rgbOf(theme.foreground)]]));
same("the six pages of earlier versions are what they were", Object.fromEntries(Object.keys(first).map(name => [name, pairs[name]])), first);
let seen = {}, links = {};
for (let name of Object.keys(pairs)) {
  x.setPage("theme", name);
  await sleep(100);
  seen[name] = [style(page(".editor-core"), "background-color"), style(page(".primary-editor > p"), "color")];
  links[name] = style(page(".primary-editor a"), "color");
}
same(`each of the ${Page.THEMES.length} themes gives the page its background and its text colour`, seen, pairs);
same("and a link the theme's accent, darkened or lightened where it could not be read",
  links, Object.fromEntries(Page.THEMES.map(theme => [theme.name, rgbOf(Page.palette(theme).link)])));
same("the tile of each theme, in the panel, is drawn in the two colours of its page",
  Object.fromEntries(Object.keys(pairs).map(name => [name, [win.getComputedStyle(choice("theme", name)).backgroundColor, win.getComputedStyle(choice("theme", name)).color]])), pairs);
same("the panel stayed open all the while, and marks the theme in force", [x.panel.open, marked("theme")], [true, [Page.THEMES.at(-1).name]]);
x.setPage("theme", "warmNight");
await sleep(120);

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

// Back to how it was. (The panel went with its tab: it is opened again, by its button.)
same("the panel closed with its tab", [x.panel.open, doc.querySelectorAll(".znx-panel").length], [false, 0]);
x.pageButton.click();
await until(() => x.panel.open, 3000);
same("opened again, the panel marks what is in force", ["theme", "width", "margins", "line", "paragraphs"].map(name => marked(name)), [["night"], ["medium"], ["medium"], ["loose"], ["apart"]]);
let reset = x.panel.node.querySelector(".znx-panel-reset");
same("the page can be reset from the panel", [reset.textContent, reset.disabled], [french ? "Rétablir la page" : "Reset the Page", false]);
reset.click();
await sleep(200);
same("which gives back Zotero's colours and the medium lines", [style(page(".editor-core"), "background-color"), style(page(".editor-core"), "--editor-max-inner-width"), kept(), x.root.hasAttribute("data-page")],
  ["rgb(255, 255, 255)", "31em", ["", "medium", "medium", "normal", "normal"], false]);
same("after which the panel has nothing left to reset", [reset.disabled, ["theme", "width", "margins", "line", "paragraphs"].map(name => marked(name))], [true, [[""], ["medium"], ["medium"], ["normal"], ["normal"]]]);
x.panel.close();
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
