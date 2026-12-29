// A theme colours the whole explorer, not the page alone: the list, the bar of the search field, the lines between
// the panes, the selected note, the editor's toolbar and what Zotero shows under a note. Without a theme everything
// is back in Zotero's colours.
errors();
await clear();
let size = [win.outerWidth, win.outerHeight];
win.resizeTo(1500, 900);
await sleep(300);
let Page = x.Page, Explorer = x.constructor;
let para = "<p>" + "Le canot de la station sortait par tous les temps, et le patron notait chaque sortie au crayon. ".repeat(4) + "</p>";
let first = await note("<h1>Sorties du canot</h1>" + para + "<blockquote>" + para + "</blockquote><p>Un <a href=\"https://example.org/\">lien</a>.</p>", { tags: ["station"] });
let second = await note("<h1>Rôle d’équipage</h1>" + para);
await until(() => x.store.notes.has(first) && x.store.notes.has(second), 8000);
let frame = () => x.editor.querySelector("#editor-view");
let page = selector => frame().contentDocument?.querySelector(selector);
let style = (node, name) => node.ownerDocument.defaultView.getComputedStyle(node).getPropertyValue(name);
let rgb = colour => "rgb(" + [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16)).join(", ") + ")";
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
x.select(first, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown" && page(".primary-editor > p"), 8000);
await sleep(400);
// The keyboard in the search field: the selected note is drawn in the accent.
x.focusSearch();
await sleep(100);
let row = () => x.list.querySelector(".znx-row.znx-selected"), other = () => x.list.querySelector(".znx-row:not(.znx-selected)");
// What is drawn where: the root's text, the list, the bar, the pane of the note, the line between the panes, the
// selected note and its text, a date of another note, then, in the editor's frame, its toolbar and the page.
let drawn = () => [
  style(x.root, "color"), style(x.root.querySelector(".znx-list-pane"), "background-color"), style(x.root.querySelector(".znx-bar"), "background-color"),
  style(x.editorPane, "background-color"), style(x.root.querySelector(".znx-splitter"), "background-color"),
  style(row(), "background-color"), style(row(), "color"), style(other().querySelector(".znx-date"), "color"),
  style(page(".toolbar"), "background-color"), style(page(".editor-core"), "background-color")
];
let wanted = theme => {
  let p = Page.palette(theme);
  return [p.text, p.side, p.bar, p.page, p.line, p.link, p.page, p.soft, p.bar, p.page].map(rgb);
};
// A point of the list under its last row, where nothing but its background is drawn.
let below = () => {
  let rect = x.list.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.bottom - 6];
};
let own = drawn(), ownPixel = await pixel(...below());
same("without a theme nothing is set on the explorer: it is drawn in Zotero's colours",
  [x.root.hasAttribute("data-page"), [...x.root.style].filter(name => /^--(?:color|material|fill|accent)-/.test(name)), own[1] === ownPixel], [false, [], true]);

// Every theme, one after the other.
let seen = {}, expected = {}, marks = {}, points = {};
for (let theme of Page.THEMES) {
  x.setPage("theme", theme.name);
  await sleep(90);
  seen[theme.name] = drawn();
  expected[theme.name] = wanted(theme);
  marks[theme.name] = [x.root.getAttribute("data-page"), style(x.root, "color-scheme"), style(frame().contentDocument.documentElement, "color-scheme")];
  points[theme.name] = await pixel(...below());
}
same(`each of the ${Page.THEMES.length} themes colours the text, the list, the bar, the note's pane, the line between them, the selected note, the dates, `
  + "the editor's toolbar and the page", seen, expected);
same("the list is really drawn in the theme's colour", points, Object.fromEntries(Page.THEMES.map(theme => [theme.name, rgb(Page.palette(theme).side)])));
same("and the explorer and the editor's frame are told whether the theme is light or dark, for their scroll bars and the like",
  marks, Object.fromEntries(Page.THEMES.map(theme => { let kind = Page.dark(theme) ? "dark" : "light"; return [theme.name, [kind, kind, kind]]; })));
check("in every theme the selected note stands out from the list, and its title can be read on it",
  Page.THEMES.every(theme => { let p = Page.palette(theme); return Page.contrast(p.link, p.side) >= 3 && Page.contrast(p.page, p.link) >= 4.5; }));

// One theme, looked at more closely.
x.setPage("theme", "nord");
await sleep(200);
let nord = Page.palette(Page.theme("nord"));
same("the buttons of the editor's toolbar, its text and what Zotero keeps for its drop-downs take the theme",
  [style(page(".toolbar"), "color"), style(page(".toolbar .toolbar-button"), "color"), style(frame().contentDocument.documentElement, "--material-toolbar"),
    style(frame().contentDocument.documentElement, "--fill-primary")],
  [rgb(nord.text), rgb(nord.soft), nord.bar, nord.text]);
let links = x.editor.querySelector("#links-container"), under = links?.getBoundingClientRect();
check("what Zotero shows under the note (its tags and related items) is drawn in the theme's colours too",
  !!under && under.height > 20 && [nord.page, nord.bar, nord.side].map(rgb).includes(await pixel(under.right - 60, under.top + 6)),
  under && [under.height, await pixel(under.right - 60, under.top + 6)]);
same("the search field is the page's colour, its text the theme's", [style(x.root.querySelector(".znx-field") || x.input.parentNode, "background-color"), style(x.input, "color")],
  [rgb(nord.page), rgb(nord.text)]);
// The words looked for, in the list: the theme's mark under the text.
await search("canot");
await sleep(200);
let mark = x.list.querySelector(".znx-row:not(.znx-selected) mark") || x.list.querySelector(".znx-row mark");
same("in the list the words looked for are laid on the theme's mark", [!!mark, mark && style(mark, "background-color")], [true, rgb(nord.mark)]);
await clear();
x.select(first, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown" && page(".primary-editor > p"), 8000);
// The keyboard in the note: the selection goes quiet.
frame().focus();
frame().contentWindow.focus();
page(".primary-editor").focus();
await until(() => x.root.getAttribute("data-focus") === "editor", 3000).catch(() => {});
await sleep(150);
same("while the note is being written the selected note is no longer drawn in the accent",
  [x.root.getAttribute("data-focus"), style(row(), "background-color") === rgb(nord.link), style(row(), "color")], ["editor", false, rgb(nord.text)]);
x.focusSearch();
await sleep(100);

// The panel takes the theme as well, but for the tile of Zotero's own colours.
x.pageButton.click();
await until(() => x.panel.open, 3000);
let tile = x.panel.node.querySelector('.znx-tile[data-value=""]');
same("the panel is drawn in the theme, the theme in force named in it; the tile of Zotero's own colours stays half light, half dark",
  [style(x.panel.node, "background-color"), style(x.panel.node, "color"), x.panel.node.querySelector(".znx-panel-value").textContent, style(tile, "background-image").includes("linear-gradient")],
  [rgb(nord.bar), rgb(nord.text), "Nord", true]);
x.panel.close();

// The theme is kept, and found again when the tab is opened anew.
win.Zotero_Tabs.close(x.tab.id);
await until(() => !x.tab, 5000);
x.open();
await until(() => x.tab && x.store?.loaded, 15000);
x.select(first, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown" && page(".primary-editor > p"), 8000);
x.focusSearch();
await sleep(300);
same("closed and opened again, the tab is in the theme at once", [Zotero.Prefs.get("noteExplorer.pageTheme"), drawn()], ["nord", wanted(Page.theme("nord"))]);

// A theme chosen elsewhere (another window, the settings) is followed; none gives everything back to Zotero.
Zotero.Prefs.set("noteExplorer.pageTheme", "sepia");
await until(() => style(x.editorPane, "background-color") === rgb(Page.theme("sepia").background), 3000).catch(() => {});
await sleep(150);
same("a theme set in the preferences reaches the list and the page alike", drawn(), wanted(Page.theme("sepia")));
x.setPage("theme", "");
await sleep(200);
same("with no theme the explorer is back in Zotero's colours, and nothing of the theme is left on it",
  [drawn(), await pixel(...below()), x.root.hasAttribute("data-page"), [...x.root.style].filter(name => /^--(?:color|material|fill|accent)-/.test(name))], [own, ownPixel, false, []]);
// A name that is no theme, typed in the settings, is Zotero's own.
Zotero.Prefs.set("noteExplorer.pageTheme", "no-such-theme");
await sleep(200);
same("a name that is no theme leaves Zotero's colours", [drawn(), x.root.hasAttribute("data-page")], [own, false]);
Zotero.Prefs.clear("noteExplorer.pageTheme");

for (let id of [first, second]) await Zotero.Items.erase(id);
await sleep(300);
await clear();
win.resizeTo(...size);
same("no error was logged", errors(), []);
return results;
