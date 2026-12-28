// The typeface of the open note, and the tags and links that Zotero shows under it.
errors();
await clear();
let size = [win.outerWidth, win.outerHeight];
win.resizeTo(1500, 900);
await sleep(300);
let french = String(Zotero.locale).startsWith("fr");
let sentence = "Le phare tenait bon contre la houle depuis plus d’un siècle, et ses gardiens successifs avaient noté dans de gros registres toilés "
  + "la force du vent, la couleur de la mer et le nom des bateaux qui doublaient la pointe à la tombée du jour. ";
let written = "<h1>Registre du phare</h1><p>" + sentence.repeat(4) + "</p><blockquote><p>Une citation.</p></blockquote>"
  + "<ul><li><p>un</p></li></ul><pre>du code</pre><p>Un mot.</p>";
let id = await note(written);
let tagged = Zotero.Items.get(id);
tagged.addTag("phare");
await tagged.saveTx();
await until(() => x.store.notes.has(id), 8000);
let stored = html(id);
x.select(id, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown", 8000);
let frame = () => x.editor.querySelector("#editor-view");
let page = selector => frame().contentDocument?.querySelector(selector);
await until(() => page(".primary-editor > p"), 8000);
await sleep(300);
let style = (node, name) => node.ownerDocument.defaultView.getComputedStyle(node).getPropertyValue(name);
// The families of the typefaces that really draw a piece of the note, lower case.
let drawn = selector => {
  let range = frame().contentDocument.createRange();
  range.selectNodeContents(page(selector));
  return [...new Set(win.InspectorUtils.getUsedFontFaces(range).map(face => face.CSSFamilyName.toLowerCase()))].sort();
};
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
let parts = [".primary-editor > p", ".primary-editor > h1", ".primary-editor blockquote p", ".primary-editor li p"];
let own = drawn(parts[0]), ownCode = drawn(".primary-editor pre");
same("at first the typeface is Zotero's own and the tags and links are shown",
  [Zotero.Prefs.get("noteExplorer.pageFont"), Zotero.Prefs.get("noteExplorer.pageFooter"), x.root.hasAttribute("data-footer")], ["", true, false]);

// The panel of the page: Zotero's own typeface, then those the computer has, kind by kind.
// The panel, opened by its button if it is not open; the typefaces it lists; those it marks.
let opened = async () => {
  if (!x.panel.open) x.pageButton.click();
  await until(() => x.panel.open, 3000);
  return x.panel.node;
};
let listed = () => [...x.panel.node.querySelectorAll('[data-setting="font"] [role="radio"]')];
let marked = () => listed().filter(one => one.getAttribute("aria-checked") === "true").map(one => one.getAttribute("data-value"));
let panel = await opened();
let list = panel.querySelector('[data-setting="font"]');
same("the panel of the page has a list for the typeface", [list?.getAttribute("role"), panel.querySelector("#" + list?.getAttribute("aria-labelledby"))?.textContent],
  ["radiogroup", french ? "Police" : "Typeface"]);
let fonts = listed();
let computer = new Set(x.families().map(name => name.toLowerCase()));
let names = fonts.map(item => item.getAttribute("data-value")).filter(Boolean);
same("it offers Zotero's own first, and has it marked", [fonts[0].textContent, fonts[0].getAttribute("data-value"), fonts[0].getAttribute("aria-checked"), marked()],
  [french ? "Celle de Zotero" : "Zotero's Own", "", "true", [""]]);
check("then typefaces that the computer has, and only those", names.length >= 3 && names.every(name => computer.has(name.toLowerCase())), names.length);
let groups = {};
for (let group of list.querySelectorAll(".znx-font-group")) {
  groups[group.querySelector(".znx-font-kind").textContent] = [...group.querySelectorAll('[role="radio"]')].map(one => one.getAttribute("data-value"));
}
let captions = [...list.querySelectorAll(".znx-font-kind")];
let wanted = french ? ["Avec empattements", "Sans empattements", "À chasse fixe"] : ["With Serifs", "Without Serifs", "Of a Single Width"];
check("sorted by kind, under captions that cannot be chosen",
  wanted.every(label => groups[label]?.length) && captions.length === Object.keys(groups).length
    && captions.every(caption => caption.localName === "div" && !caption.hasAttribute("role") && !caption.hasAttribute("tabindex") && !caption.querySelector("button")), Object.keys(groups).join(", "));
check("no kind offers more than ten", Object.values(groups).every(list => list.length <= 10), Object.values(groups).map(list => list.length).join(" "));
let serif = groups[wanted[0]][0], mono = groups[wanted[2]][0];
// The families of the typefaces that really draw an element of the main window, lower case.
let lettered = node => {
  let range = doc.createRange();
  range.selectNodeContents(node);
  return [...new Set(win.InspectorUtils.getUsedFontFaces(range).map(face => face.CSSFamilyName.toLowerCase()))];
};
let choice = value => listed().find(one => one.getAttribute("data-value") === value);
check("each name is written in its own typeface", fonts.slice(1).every(item => item.style.fontFamily.includes(item.getAttribute("data-value")))
  && [serif, mono].every(name => lettered(choice(name)).join("+") === name.toLowerCase()), [serif, mono].map(name => lettered(choice(name)).length));

// A typeface with serifs, chosen in the panel.
choice(serif).click();
await sleep(400);
same("a typeface chosen in the panel is kept, and the panel stays open", [Zotero.Prefs.get("noteExplorer.pageFont"), x.panel.open], [serif, true]);
same("and it is the one that draws the text, the title, the quotation and the list", parts.map(part => drawn(part).join("+")), parts.map(() => serif.toLowerCase()));
same("a passage of code keeps the editor's own", drawn(".primary-editor pre"), ownCode);
check("the toolbar of the editor is not touched", !style(page(".toolbar"), "font-family").toLowerCase().includes(serif.toLowerCase()));
same("the panel has it marked, and it alone", marked(), [serif]);
x.panel.close();
await opened();
same("as it has when it is opened again", marked(), [serif]);
let proportional = perLine();
check("the lines stay of a comfortable length, 50 to 85 characters", proportional >= 50 && proportional <= 85, proportional);

// One of a single width: a line is as many characters as it is widths of a 0.
x.setPage("font", mono);
await sleep(400);
same("a typeface of a single width draws the text as well", drawn(parts[0]).join("+"), mono.toLowerCase());
let fixed = perLine();
check("and its medium lines hold about 50 characters", fixed >= 46 && fixed <= 51, fixed);

// With colours, and another note.
x.setPage("theme", "peach");
x.setPage("font", serif);
await sleep(300);
same("colours and typeface go together", [style(page(".editor-core"), "background-color"), drawn(parts[0]).join("+")], ["rgb(237, 209, 176)", serif.toLowerCase()]);
x.setPage("theme", "");
let second = await note("<h1>Autre registre</h1><p>" + sentence + "</p>");
await until(() => x.store.notes.has(second), 8000);
x.select(second, { now: true });
await until(() => page(".primary-editor > h1")?.textContent === "Autre registre", 8000);
await sleep(300);
same("the typeface stays when another note is shown", drawn(parts[0]).join("+"), serif.toLowerCase());
x.select(id, { now: true });
await until(() => page(".primary-editor > h1")?.textContent === "Registre du phare", 8000);
await sleep(300);

// A name typed in the settings.
Zotero.Prefs.set("noteExplorer.pageFont", "Police Absente 123");
await sleep(300);
same("a typeface the computer lacks leaves the text in Zotero's own", drawn(parts[0]), own);
let apart = listed()[1];
same("and the panel, open all the while, shows it, marked, apart from the others",
  [x.panel.open, apart.getAttribute("data-value"), marked(), apart.parentNode.classList.contains("znx-fonts")], [true, "Police Absente 123", ["Police Absente 123"], true]);
Zotero.Prefs.set("noteExplorer.pageFont", 'x";}*{display:none');
await sleep(300);
same("a name that cannot be trusted is not used", [x.setting.font, drawn(parts[0]), style(page(".primary-editor > p"), "display")], ["", own, "block"]);

// The tags and links under the note.
let links = () => x.editor.querySelector("#links-container");
let shown = (box = links()) => win.getComputedStyle(box).display !== "none" && box.getBoundingClientRect().height > 0;
await until(() => shown(), 5000);
let before = frame().getBoundingClientRect().height, foot = links().getBoundingClientRect().height;
check("under the note, Zotero shows its tags and links", shown() && foot > 20, foot);
panel = await opened();
let footer = panel.querySelector(".znx-panel-box");
same("the panel has a tick for them", [footer.closest("label")?.textContent, footer.type, footer.checked],
  [french ? "Marqueurs et liens sous la note" : "Tags and Links Under the Note", "checkbox", true]);
footer.click();
await sleep(300);
same("unticked, they go, and the panel stays open", [shown(), x.root.getAttribute("data-footer"), Zotero.Prefs.get("noteExplorer.pageFooter"), footer.checked, x.panel.open], [false, "hidden", false, false, true]);
check("and the note takes their room", Math.abs(frame().getBoundingClientRect().height - before - foot) <= 2, [before, foot, frame().getBoundingClientRect().height].join(" "));
x.select(second, { now: true });
await until(() => page(".primary-editor > h1")?.textContent === "Autre registre", 8000);
await sleep(200);
check("they stay away when another note is shown", !shown());
x.select(id, { now: true });
await until(() => page(".primary-editor > h1")?.textContent === "Registre du phare", 8000);

// The tab closed and opened again.
x.setPage("font", serif);
win.Zotero_Tabs.close(x.tab.id);
await until(() => !x.tab, 5000);
x.open();
await until(() => x.tab && x.store?.loaded, 8000);
x.select(id, { now: true });
await until(() => page(".primary-editor > p"), 8000);
await sleep(400);
same("typeface and hidden links are kept when the tab is closed and opened again", [drawn(parts[0]).join("+"), shown()], [serif.toLowerCase(), false]);

// Zotero's own editor, in the library, is not touched.
let pane = win.ZoteroPane, other = null;
try {
  win.Zotero_Tabs.select("zotero-pane");
  await pane.selectItem(id);
  await until(() => {
    other = [...doc.querySelectorAll("note-editor")].find(editor => editor !== x.editor && editor.querySelector("#editor-view")?.contentDocument?.querySelector(".primary-editor > p"));
    return other;
  }, 10000);
  await sleep(300);
}
catch (error) {
  other = null;
}
let elsewhere = other?.querySelector("#editor-view").contentDocument, there = null;
if (elsewhere) {
  let range = elsewhere.createRange();
  range.selectNodeContents(elsewhere.querySelector(".primary-editor > p"));
  there = [...new Set(win.InspectorUtils.getUsedFontFaces(range).map(face => face.CSSFamilyName.toLowerCase()))].sort();
}
same("the same note in Zotero's own pane keeps Zotero's typeface, and its tags and links",
  other ? [there, shown(other.querySelector("#links-container"))] : "no editor found in the library pane", [own, true]);
win.Zotero_Tabs.select(x.tab.id);
await sleep(200);

// Followed when changed elsewhere, and given back by the reset.
Zotero.Prefs.set("noteExplorer.pageFooter", true);
await sleep(200);
check("a preference changed elsewhere brings them back at once", shown() && !x.root.hasAttribute("data-footer"));
x.setPage("footer", false);
panel = await opened();
let reset = panel.querySelector(".znx-panel-reset");
same("with a typeface chosen or the links hidden, the page can be reset, and the panel shows both", [reset.disabled, marked(), panel.querySelector(".znx-panel-box").checked], [false, [serif], false]);
reset.click();
await sleep(300);
same("after which the panel marks Zotero's own typeface, has its tick, and nothing left to reset", [marked(), panel.querySelector(".znx-panel-box").checked, reset.disabled], [[""], true, true]);
x.panel.close();
same("which gives back Zotero's typeface and the tags and links",
  [Zotero.Prefs.get("noteExplorer.pageFont"), Zotero.Prefs.get("noteExplorer.pageFooter"), drawn(parts[0]), shown()], ["", true, own, true]);
same("none of this wrote anything in the note, and its tag is still there", [html(id), Zotero.Items.get(id).getTags().map(tag => tag.tag)], [stored, ["phare"]]);
await Zotero.Items.trashTx([id, second]);
await clear();
win.resizeTo(...size);
same("no error was logged", errors(), []);
return results;
