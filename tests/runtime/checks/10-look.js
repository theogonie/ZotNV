// What goes with the colours of the page: the bar of a quotation, the words looked for, and what shows between two
// notes. And the dates of the list, which can be left out.
errors();
await clear();
let size = [win.outerWidth, win.outerHeight];
win.resizeTo(1500, 900);
await sleep(300);
let french = String(Zotero.locale).startsWith("fr");
let para = "<p>" + "La balise du chenal clignait toutes les quatre secondes, et le pilote comptait à voix basse. ".repeat(8) + "</p>";
let first = await note("<h1>Journal du chenal</h1>" + para + "<blockquote>" + para + "</blockquote>" + para.repeat(3));
let second = await note("<h1>Journal de la balise</h1>" + para.repeat(5));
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
// A point of the page where no text is ever drawn: its left margin, half way down.
let margin = () => {
  let rect = frame().getBoundingClientRect();
  return [rect.left + 8, rect.top + rect.height * 0.6];
};
let show = async id => {
  x.select(id, { now: true });
  await until(() => x.root.getAttribute("data-note") === "shown" && page(".primary-editor > p"), 8000);
  await sleep(400);
};
await show(first);

// Zotero's own page: nothing of the editor is changed.
same("without colours the bar of a quotation is Zotero's light blue, and the frame keeps its own background",
  [style(page("blockquote"), "border-left-color"), style(frame().contentDocument.documentElement, "background-color")], ["rgb(173, 216, 230)", "rgb(255, 255, 255)"]);

// One page after the other: the bar and the marks are made of the page's colours.
// The six pages of earlier versions, whose marks are what they were, and three of the newer themes.
let marksBefore = { paper: "#FDC574", cream: "#FDC864", peach: "#F6B358", grey: "#EBB66E", night: "#71460B", warmNight: "#7E5418" };
let Page = x.Page, tried = [...Object.keys(marksBefore), "solarizedLight", "nord", "forest"];
let expected = Object.fromEntries(tried.map(name => [name, [Page.rule(Page.theme(name)), Page.mark(Page.theme(name))]]));
let backgrounds = Object.fromEntries(Page.THEMES.map(theme => [theme.name, theme.background]));
same("the marks of the six first pages are the colours they were", Object.fromEntries(Object.keys(marksBefore).map(name => [name, expected[name][1]])), marksBefore);
check("the bar of a quotation is the theme's accent wherever it stands out from the page by 3 to 1",
  tried.every(name => Page.contrast(expected[name][0], backgrounds[name]) >= 3) && expected.nord[0] === Page.theme("nord").accent, expected);
await search("balise");
await show(first);
let marks = () => { let found = []; frame().contentWindow.CSS.highlights.get("znx-match")?.forEach(range => found.push(range)); return found; };
await until(() => marks().length > 3, 5000);
for (let [theme, [bar, mark]] of Object.entries(expected)) {
  Zotero.Prefs.set("noteExplorer.pageTheme", theme);
  await until(() => style(page(".editor-core"), "background-color") === rgb(backgrounds[theme]), 3000);
  await sleep(150);
  // A corner of the first marked word, where no letter reaches.
  let range = marks().find(one => one.getBoundingClientRect().top > 60 && one.getBoundingClientRect().bottom < frame().clientHeight - 20), rect = range.getBoundingClientRect(), box = frame().getBoundingClientRect();
  same(`${theme}: the bar of a quotation, the frame behind the editor and the words looked for take colours made of the theme's`,
    [style(page("blockquote"), "border-left-color"), style(frame().contentDocument.documentElement, "background-color"), await pixel(box.left + rect.left + 1, box.top + rect.top + 1)],
    [rgb(bar), rgb(backgrounds[theme]), rgb(mark)]);
}
await clear();

// Between two notes Zotero takes its editor away and makes another: what shows meanwhile is the page, never white.
Zotero.Prefs.set("noteExplorer.pageTheme", "peach");
await show(first);
let peach = rgb(backgrounds.peach), seen = new Set(), gaps = 0;
for (let round = 0; round < 6; round++) {
  x.select(round % 2 ? first : second, { now: true });
  for (let start = win.performance.now(); win.performance.now() - start < 220;) {
    if (!page(".editor")) gaps++;
    seen.add(await pixel(...margin()));
  }
}
same("while six notes are shown one after the other, the margin of the page never changes colour", [...seen], [peach]);
await show(first);
// The instant itself, held still: the editor gone, what is left is the frame.
let editor = page(".editor");
editor.style.setProperty("display", "none", "important");
await sleep(60);
let bare = await pixel(...margin());
editor.style.removeProperty("display");
same("and with the editor taken away, the frame shows the colour of the page", bare, peach);
check("(the editor was seen missing " + gaps + " time(s) while the notes changed)", true);
// Nor does anything of the note go missing meanwhile: what was drawn stays until the next note is.
// How many points of a rectangle of the main window are dark, as letters and icons are.
let ink = async (left, top, width, height) => {
  let bitmap = await win.browsingContext.currentWindowGlobal.drawSnapshot(new win.DOMRect(Math.round(left), Math.round(top), Math.round(width), Math.round(height)), 1, "rgb(255,0,255)");
  let canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  let context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0);
  let data = context.getImageData(0, 0, bitmap.width, bitmap.height).data, count = 0;
  for (let at = 0; at < data.length; at += 4) if (data[at] < 150 && data[at + 1] < 150 && data[at + 2] < 150) count++;
  return count;
};
{
  let box = frame().getBoundingClientRect(), lines = page(".primary-editor > p").getBoundingClientRect(), bar = page(".toolbar").getBoundingClientRect();
  // The first lines of the note, and the toolbar above it.
  let text = [box.left + lines.left, box.top + lines.top, 300, 60], tools = [box.left + bar.left, box.top + bar.top, bar.width, bar.height];
  let before = [await ink(...text), await ink(...tools)], least = [Infinity, Infinity], held = 0;
  for (let round = 0; round < 6; round++) {
    x.select(round % 2 ? first : second, { now: true });
    for (let start = win.performance.now(); win.performance.now() - start < 300;) {
      least = [Math.min(least[0], await ink(...text)), Math.min(least[1], await ink(...tools))];
      if (x.editorPane.querySelector(".znx-still")) held++;
    }
  }
  check("while six notes are shown one after the other, neither the text nor the toolbar is ever missing from the screen",
    before[0] > 500 && before[1] > 100 && least[0] > before[0] / 2 && least[1] > before[1] / 2, { before, least });
  await until(() => !x.editorPane.querySelector(".znx-still"), 3000).catch(() => {});
  same("the picture of the note before was held meanwhile, it is gone once the next note is drawn, and that note is the one asked for",
    [held > 0, !!x.editorPane.querySelector(".znx-still"), page("h1")?.textContent], [true, false, "Journal du chenal"]);
}
Zotero.Prefs.clear("noteExplorer.pageTheme");
await sleep(200);

// The dates of the list.
let row = () => x.list.querySelector(".znx-row");
let dated = () => [x.root.getAttribute("data-dates"), win.getComputedStyle(row().querySelector(".znx-date")).display !== "none", row().querySelector(".znx-date").textContent.length > 0];
same("each note of the list has its date at first", dated(), ["true", true, true]);
let wide = row().querySelector(".znx-head").getBoundingClientRect().width;
x.fillOptionsMenu();
let entry = x.optionsMenu.querySelector('menuitem[data-group="dates"]');
same("the options menu can leave the dates out", [entry?.getAttribute("label"), entry?.getAttribute("type"), entry?.getAttribute("checked")],
  [french ? "Afficher les dates" : "Show Dates", "checkbox", "true"]);
x.onOptionsCommand(entry);
await sleep(150);
same("then no line shows a date, the choice is kept, and the titles have the room", [dated(), Zotero.Prefs.get("noteExplorer.dates"), row().querySelector(".znx-head").getBoundingClientRect().width > wide],
  [["false", false, false], false, true]);
for (let layout of ["stack", "side"]) {
  x.setLayout(layout);
  x.setPreviews(layout === "side");
  await sleep(100);
  check(`without dates in the ${layout === "stack" ? "stacked list of titles" : "list beside the note"} as well`, win.getComputedStyle(row().querySelector(".znx-date")).display === "none");
}
x.setPreviews(true);
// The setting applies from the preferences too, while Zotero runs.
Zotero.Prefs.set("noteExplorer.dates", true);
await sleep(150);
same("and they come back when asked", dated(), ["true", true, true]);
Zotero.Prefs.clear("noteExplorer.dates");

for (let id of [first, second]) await Zotero.Items.erase(id);
await sleep(300);
await clear();
win.resizeTo(...size);
same("no error was logged", errors(), []);
return results;
