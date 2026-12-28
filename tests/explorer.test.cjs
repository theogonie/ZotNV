/* The explorer as a whole (explorer.js, bootstrap.js, highlight.js, content/notes.js), on the test doubles of
   helpers.cjs: the tab and the window of its own, the list and the selection, the editor, pins, text sizes, Markdown
   and export, preferences, the plugin starting and stopping, and what the package holds. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ROOT, createZotero, createWindow, createServices, createFiles, loadPlugin, sleep, key, FakeNode } = require("./helpers.cjs");

const GROUP = { libraryID: 2, libraryType: "group", name: "Groupe", editable: false };
const USER = { libraryID: 1, libraryType: "user", name: "Ma bibliothèque", editable: true };

function setup({ libraries, prefs = {}, notes = [] } = {}) {
  let Zotero = createZotero(libraries ? { libraries } : undefined);
  for (let [name, value] of Object.entries(prefs)) Zotero.Prefs.set("noteExplorer." + name, value);
  let ids = notes.map(note => (typeof note === "string"
    ? Zotero.addNote(note, { notify: false })
    : Zotero.addNote(note.note, { ...note, notify: false })));
  let window = createWindow(Zotero);
  let scope = loadPlugin(Zotero);
  let explorer = new scope.NoteExplorer(window, "jar:file:///plugin.xpi!/", "0.1.0");
  explorer.confirm = () => true;
  return { Zotero, window, document: window.document, tabs: window.Zotero_Tabs, scope, explorer, ids };
}

async function opened(options) {
  let context = setup(options);
  context.explorer.init();
  context.explorer.open();
  context.explorer.list.clientHeight = 600;
  await sleep(10);
  // The notes are read in slices: on a busy machine a long list takes longer
  // than that, and a test must not start before the last slice is in.
  for (let end = Date.now() + 2000; Date.now() < end && context.explorer.store && !context.explorer.store.loaded; ) await sleep(5);
  return context;
}

function type(explorer, text) {
  explorer.input.value = text;
  explorer.input.dispatchEvent({ type: "input" });
}

// Values built by the plugin belong to its own realm: copy them before comparing.
const plain = value => JSON.parse(JSON.stringify(value));
const titles = explorer => plain(explorer.results.map(entry => entry.title));
const selectedTitle = explorer => explorer.store.notes.get(explorer.selectedID)?.title ?? null;
// Rows are positioned by offset, so their order in the document means nothing.
const rows = explorer => [...explorer.spacer.elements].sort((a, b) => a._index - b._index);
const shownRows = explorer => rows(explorer).map(row => row.querySelector(".znx-title").textContent);

const NOTES = [
  "<h1>Carnet de bord</h1><p>Au soir, le phare d’Eckmühl enfin visible.</p>",
  "<h1>Bibliographie à compléter</h1><p>Relire le chapitre sur les carnets.</p>",
  "<h1>L’œuvre et son double</h1><p>Notes de lecture.</p>",
  "<h1>Liste de courses</h1><p>Pain, café, carnet neuf.</p>"
];

test("init adds the button, the menu item and the shortcut, and destroy removes them", () => {
  let { explorer, document, tabs, Zotero } = setup();
  let state = tabs.getState;
  explorer.init();
  let toolbar = document.getElementById("zotero-tabs-toolbar");
  assert.equal(toolbar.firstChild.id, "znx-open");
  assert.equal(toolbar.firstChild.getAttribute("tooltiptext"), "Explorateur de notes (⇧⌘E)");
  assert.equal(document.getElementById("menu_ToolsPopup").firstChild.id, "znx-menu-open");
  let shortcut = document.getElementById("znx-key-open");
  assert.equal(shortcut.getAttribute("modifiers"), "accel shift");
  assert.ok(shortcut.hasAttribute("oncommand"));
  assert.equal(shortcut.parentNode.id, "znx-keyset");
  assert.ok(document.documentElement.querySelector("link").getAttribute("href").endsWith("explorer.css?v=0.1.0"));
  for (let name of ["refocus", "focusFirst", "restoreState", "getTitle"]) {
    assert.equal(typeof tabs.tabHooks[name].noteexplorer, "function");
  }
  assert.equal(tabs._tabs.length, 1, "no tab until asked for");
  assert.equal(Zotero.Notifier.count, 1);

  explorer.destroy();
  explorer.destroy();
  for (let id of ["znx-open", "znx-menu-open", "znx-keyset", "znx-key-open"]) assert.equal(document.getElementById(id), null);
  assert.equal(document.documentElement.querySelector("link"), null);
  for (let name of ["refocus", "focusFirst", "restoreState", "getTitle"]) assert.equal("noteexplorer" in tabs.tabHooks[name], false);
  assert.equal(tabs.getState, state);
  assert.equal(Zotero.Notifier.count, 0);
  explorer.open();
  assert.equal(tabs._tabs.length, 1);
});

test("the button, the menu item and the shortcut all open the same tab", async () => {
  let { explorer, document, tabs } = setup();
  explorer.init();
  document.getElementById("znx-open").doCommand();
  assert.equal(tabs._tabs.length, 2);
  let tab = tabs._tabs[1];
  assert.equal(tab.type, "noteexplorer");
  assert.equal(tab.type.includes("-"), false, "Zotero splits tab types on hyphens");
  assert.equal(tab.title, "Notes");
  assert.equal(tab.data.icon, "note");
  assert.equal(tabs.selectedID, tab.id);
  assert.equal(document.activeElement, explorer.input);

  tabs.select("zotero-pane");
  document.getElementById("znx-menu-open").doCommand();
  assert.equal(tabs._tabs.length, 2);
  assert.equal(tabs.selectedID, tab.id);
  tabs.select("zotero-pane");
  document.getElementById("znx-key-open").doCommand();
  assert.equal(tabs._tabs.length, 2);
  assert.equal(tabs.selectedID, tab.id);
  assert.equal(document.activeElement, explorer.input);
  await sleep(5);
});

test("the tab stays out of Zotero's saved session and hides the context pane only while selected", async () => {
  let { explorer, document, tabs, Zotero } = await opened();
  assert.deepEqual(tabs.getState().map(tab => tab.type), ["library"]);
  assert.equal(tabs._tabs.length, 2);
  assert.equal(document.documentElement.hasAttribute("znx-active"), true);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabActive"), true);
  tabs.select("zotero-pane");
  assert.equal(document.documentElement.hasAttribute("znx-active"), false);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabActive"), false);
  tabs.select(explorer.tab.id);
  assert.equal(document.documentElement.hasAttribute("znx-active"), true);
  // Zotero's own restore hook must get an answer for this tab type.
  assert.deepEqual(plain(await tabs.tabHooks.restoreState.noteexplorer()), { itemID: null });
  assert.equal(await tabs.tabHooks.getTitle.noteexplorer(), "Notes");
});

test("notes are listed most recently modified first, with a count", async () => {
  let { explorer } = await opened({ notes: NOTES });
  assert.deepEqual(titles(explorer), ["Liste de courses", "L’œuvre et son double", "Bibliographie à compléter", "Carnet de bord"]);
  assert.deepEqual(shownRows(explorer), titles(explorer));
  assert.equal(explorer.count.textContent, "4 notes");
  assert.equal(explorer.selectedID, null);
  assert.equal(explorer.root.getAttribute("data-note"), "none");
  assert.equal(explorer.hint.hidden, true);
  assert.equal(explorer.clearButton.hidden, true);
  assert.equal(explorer.emptyTitle.textContent, "Tapez pour rechercher dans vos notes");
});

test("typing filters on titles and text, and selects the note whose title starts with it", async () => {
  let { explorer } = await opened({ notes: NOTES });
  type(explorer, "carnet");
  assert.deepEqual(titles(explorer), ["Carnet de bord", "Liste de courses", "Bibliographie à compléter"]);
  assert.equal(selectedTitle(explorer), "Carnet de bord");
  assert.equal(explorer.count.textContent, "3 sur 4");
  assert.equal(explorer.hint.hidden, true);
  assert.equal(explorer.clearButton.hidden, false);
  assert.equal(explorer.editor.item, null, "the editor follows after a pause");
  await sleep(130);
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  assert.equal(explorer.editor.mode, "edit");
  assert.equal(explorer.editor.viewMode, "library");
  assert.equal(explorer.root.getAttribute("data-note"), "shown");

  // Accents and typography are ignored; a match in the text selects nothing.
  type(explorer, "l'oe");
  assert.equal(selectedTitle(explorer), "L’œuvre et son double");
  type(explorer, "eckmuhl");
  assert.deepEqual(titles(explorer), ["Carnet de bord"]);
  assert.equal(explorer.selectedID, null);
  assert.equal(explorer.root.getAttribute("data-note"), "none");
  assert.equal(explorer.hint.hidden, false);
  assert.equal(explorer.emptyTitle.textContent, "Aucune note n’est intitulée « eckmuhl »");
  assert.ok(explorer.emptyText.textContent.includes("ouvrir la note correspondante"));
  let row = rows(explorer)[0];
  assert.deepEqual(row.querySelectorAll("mark").map(mark => mark.textContent), ["Eckmühl"]);

  type(explorer, "zzz");
  assert.deepEqual(titles(explorer), []);
  assert.equal(explorer.spacer.elements.length, 0);
  assert.equal(explorer.count.textContent, "0 sur 4");
});

test("titles and excerpts are inserted as text, never parsed as markup", async () => {
  let { explorer } = await opened({ notes: ["<h1>a &lt;img src=x onerror=alert(1)&gt; b</h1><p>&lt;b&gt;gras&lt;/b&gt;</p>"] });
  type(explorer, "img");
  let row = rows(explorer)[0];
  assert.equal(row.querySelector(".znx-title").textContent, "a <img src=x onerror=alert(1)> b");
  assert.equal(row.querySelector(".znx-excerpt").textContent, "<b>gras</b>");
  assert.equal(row.querySelectorAll("img").filter(image => !image.classList.contains("znx-pin")).length, 0);
  assert.equal(row.querySelectorAll("b").length, 0);
  assert.equal(fs.readFileSync(path.join(ROOT, "explorer.js"), "utf8").includes("innerHTML"), false);
});

test("Enter creates a note titled with the search text when none is selected", async () => {
  let { explorer, Zotero, document } = await opened({ notes: NOTES });
  type(explorer, "  Idée <neuve> & test ");
  assert.equal(explorer.selectedID, null);
  explorer.input.dispatchEvent(key("Enter"));
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(40);
  let created = [...Zotero.rows.values()].filter(row => row.note.includes("neuve"));
  assert.equal(created.length, 1, "a second Enter while saving does not create a second note");
  assert.equal(created[0].note, "<h1>Idée &lt;neuve&gt; &amp; test</h1>\n<p></p>");
  assert.equal(created[0].libraryID, 1);
  assert.equal(explorer.selectedID, created[0].id);
  assert.equal(selectedTitle(explorer), "Idée <neuve> & test");
  assert.equal(explorer.editor.item.id, created[0].id);
  assert.equal(explorer.editor.focused, 1);
  assert.equal(document.activeElement, explorer.editor);
  assert.equal(explorer.root.getAttribute("data-focus"), "editor");
  assert.equal(explorer.hint.hidden, true);
  assert.equal(Zotero.errors.length, 0);
  await sleep(80);
  assert.deepEqual(explorer.editor.frame.caret, [["last block", 0]], "the caret goes into the empty paragraph under the new title");
});

test("Enter edits the selected note; Escape comes back to the field, then clears it", async () => {
  let { explorer, Zotero, document } = await opened({ notes: NOTES });
  type(explorer, "liste");
  let enter = key("Enter");
  explorer.input.dispatchEvent(enter);
  assert.equal(enter.defaultPrevented, true);
  await sleep(20);
  assert.equal(Zotero.rows.size, NOTES.length, "nothing was created");
  assert.equal(document.activeElement, explorer.editor);
  assert.equal(explorer.editor.item.id, explorer.selectedID);

  // Zotero's editor has already handled the key when it reaches the window.
  let inText = { classList: { contains: name => name === "ProseMirror" } };
  explorer.editor.dispatchEvent(key("Escape", { target: inText, defaultPrevented: true }));
  assert.equal(document.activeElement, explorer.input);
  assert.equal(explorer.input.selectedAll, true);
  assert.equal(explorer.input.value, "liste");

  // Escape in one of the editor's popups is left to the popup.
  await explorer.focusEditor();
  let inPopup = { classList: { contains: () => false } };
  explorer.editor.dispatchEvent(key("Escape", { target: inPopup, defaultPrevented: true }));
  assert.equal(document.activeElement, explorer.editor);

  explorer.focusSearch();
  explorer.input.dispatchEvent(key("Escape"));
  assert.equal(explorer.input.value, "");
  assert.equal(explorer.selectedID, null);
  assert.equal(explorer.results.length, NOTES.length);
  let again = key("Escape");
  explorer.input.dispatchEvent(again);
  assert.equal(again.defaultPrevented, true);
});

test("the search shortcuts work from the editor, which keeps its own find", async () => {
  let { explorer, document } = await opened({ notes: NOTES });
  type(explorer, "liste");
  await explorer.focusEditor();
  let find = key("f", { metaKey: true });
  explorer.editor.dispatchEvent(find);
  assert.equal(document.activeElement, explorer.editor);
  assert.notEqual(find.defaultPrevented, true);
  let go = key("l", { metaKey: true });
  explorer.editor.dispatchEvent(go);
  assert.equal(document.activeElement, explorer.input);
  assert.equal(go.defaultPrevented, true);
  explorer.list.focus();
  explorer.list.dispatchEvent(key("f", { metaKey: true }));
  assert.equal(document.activeElement, explorer.input);
  // Other shortcuts are left alone.
  let other = key("l", { metaKey: true, shiftKey: true });
  explorer.list.dispatchEvent(other);
  assert.notEqual(other.defaultPrevented, true);
});

test("arrow keys browse the list from the field and from the list", async () => {
  let { explorer, document } = await opened({ notes: NOTES });
  explorer.input.dispatchEvent(key("ArrowUp"));
  assert.equal(explorer.selectedID, null);
  explorer.input.dispatchEvent(key("ArrowDown"));
  assert.equal(selectedTitle(explorer), "Liste de courses");
  explorer.input.dispatchEvent(key("ArrowDown"));
  assert.equal(selectedTitle(explorer), "L’œuvre et son double");
  assert.equal(explorer.input.value, "", "browsing does not change the search text");
  explorer.input.dispatchEvent(key("ArrowUp"));
  explorer.input.dispatchEvent(key("ArrowUp"));
  assert.equal(selectedTitle(explorer), "Liste de courses");
  assert.deepEqual(rows(explorer).map(row => row.classList.contains("znx-selected")), [true, false, false, false]);

  explorer.list.focus();
  explorer.list.dispatchEvent(key("End"));
  assert.equal(selectedTitle(explorer), "Carnet de bord");
  explorer.list.dispatchEvent(key("Home"));
  assert.equal(selectedTitle(explorer), "Liste de courses");
  explorer.list.dispatchEvent(key("b"));
  assert.equal(document.activeElement, explorer.input, "typing over the list continues in the field");
  await sleep(130);
  assert.equal(explorer.editor.item.id, explorer.selectedID);
});

test("a click selects a note at once and a double click edits it", async () => {
  let { explorer, document } = await opened({ notes: NOTES });
  let row = rows(explorer)[2];
  row.querySelector(".znx-title").dispatchEvent({ type: "mousedown", button: 0 });
  assert.equal(selectedTitle(explorer), "Bibliographie à compléter");
  await sleep(5);
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  rows(explorer)[3].dispatchEvent({ type: "mousedown", button: 2 });
  assert.equal(selectedTitle(explorer), "Bibliographie à compléter");
  row.dispatchEvent({ type: "dblclick" });
  await sleep(5);
  assert.equal(document.activeElement, explorer.editor);
});

test("trashing asks first, then selects the neighbouring note", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  explorer.list.focus();
  explorer.list.dispatchEvent(key("ArrowDown"));
  explorer.list.dispatchEvent(key("ArrowDown"));
  let asked = [];
  explorer.confirm = (title, text) => { asked.push([title, text]); return false; };
  explorer.list.dispatchEvent(key("Backspace"));
  await sleep(10);
  assert.deepEqual(plain(asked), [["Mettre à la corbeille", "Mettre « L’œuvre et son double » à la corbeille ?"]]);
  assert.equal(explorer.results.length, 4);

  explorer.confirm = () => true;
  explorer.list.dispatchEvent(key("Delete"));
  await sleep(10);
  assert.equal([...Zotero.rows.values()].filter(row => row.deleted).length, 1);
  assert.deepEqual(titles(explorer), ["Liste de courses", "Bibliographie à compléter", "Carnet de bord"]);
  assert.equal(selectedTitle(explorer), "Bibliographie à compléter");
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  assert.equal(explorer.count.textContent, "3 notes");

  // The last note of the list falls back on the one before it.
  explorer.list.dispatchEvent(key("End"));
  explorer.list.dispatchEvent(key("Delete"));
  await sleep(10);
  assert.equal(selectedTitle(explorer), "Bibliographie à compléter");
  explorer.list.dispatchEvent(key("Delete"));
  explorer.list.dispatchEvent(key("Home"));
  await sleep(10);
  explorer.list.dispatchEvent(key("Delete"));
  await sleep(10);
  assert.equal(explorer.selectedID, null);
  assert.equal(explorer.root.getAttribute("data-note"), "none");
  assert.equal(explorer.count.textContent, "0 notes");
});

test("a note being edited stays listed when it stops matching the search", async () => {
  let { explorer, Zotero, ids } = await opened({ notes: NOTES });
  type(explorer, "liste");
  assert.equal(explorer.selectedID, ids[3]);
  Zotero.editNote(ids[3], { note: "<h1>Courses</h1><p>Pain.</p>" });
  Zotero.editNote(ids[0], { note: "<h1>Liste des escales</h1>" });
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Liste des escales", "Courses"]);
  assert.equal(explorer.selectedID, ids[3]);
  assert.deepEqual(shownRows(explorer), ["Liste des escales", "Courses"]);
  // Once another search is typed, the note is filtered like any other.
  type(explorer, "liste d");
  assert.deepEqual(titles(explorer), ["Liste des escales"]);
});

test("notes that arrive from elsewhere appear without disturbing the selection", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  explorer.input.dispatchEvent(key("ArrowDown"));
  let selected = explorer.selectedID;
  Zotero.addNote("<h1>Synchronisée</h1>", { modified: Date.UTC(2027, 0, 1) });
  await sleep(10);
  assert.equal(titles(explorer)[0], "Synchronisée");
  assert.equal(explorer.selectedID, selected);
  assert.equal(explorer.count.textContent, "5 notes");
});

test("text typed while the notes are loading is applied once they are there", async () => {
  let context = setup({ notes: NOTES });
  let { explorer } = context;
  explorer.init();
  explorer.open();
  assert.equal(explorer.count.textContent, "Chargement des notes…");
  type(explorer, "biblio");
  assert.equal(explorer.selectedID, null);
  assert.equal(explorer.hint.hidden, true, "nothing can be created before the notes are known");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(10);
  assert.equal(context.Zotero.rows.size, NOTES.length);
  assert.equal(selectedTitle(explorer), "Bibliographie à compléter");
});

test("a read-only library can be searched but not written to", async () => {
  let { explorer, Zotero } = await opened({
    libraries: [USER, GROUP], prefs: { libraryID: 2 },
    notes: [{ note: "<h1>Note du groupe</h1>", libraryID: 2 }, { note: "<h1>Note personnelle</h1>" }]
  });
  assert.deepEqual(titles(explorer), ["Note du groupe"]);
  type(explorer, "nouvelle");
  assert.equal(explorer.hint.hidden, true);
  assert.equal(explorer.emptyText.textContent, "Cette bibliothèque est en lecture seule");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(10);
  assert.equal(Zotero.rows.size, 2);

  type(explorer, "note");
  await sleep(130);
  assert.equal(explorer.editor.mode, "view");
  let asked = 0;
  explorer.confirm = () => { asked++; return true; };
  explorer.list.dispatchEvent(key("Delete"));
  await sleep(10);
  assert.equal(asked, 0);
  assert.equal([...Zotero.rows.values()].some(row => row.deleted), false);
  rows(explorer)[0].dispatchEvent({ type: "contextmenu", screenX: 1, screenY: 1 });
  assert.equal(explorer.rowMenu.querySelector('[data-action="trash"]').disabled, true);
});

test("the options menu sorts, changes the layout and switches library", async () => {
  let { explorer, Zotero } = await opened({
    libraries: [USER, { ...GROUP, editable: true }],
    notes: [...NOTES, { note: "<h1>Note du groupe</h1>", libraryID: 2 }]
  });
  let choose = (group, value) => {
    explorer.optionsButton.dispatchEvent({ type: "click" });
    let item = explorer.optionsMenu.querySelector(`[data-group="${group}"][data-value="${value}"]`);
    item.dispatchEvent({ type: "command" });
  };
  explorer.optionsButton.dispatchEvent({ type: "click" });
  let items = explorer.optionsMenu.querySelectorAll("menuitem");
  assert.deepEqual(items.map(item => item.getAttribute("label")), [
    "Trier par date de modification", "Trier par date de création", "Trier par titre",
    "Liste à gauche", "Liste en haut", "Afficher les extraits", "Afficher les dates", "Inclure les notes rattachées aux documents",
    "Ma bibliothèque", "Groupe", "Toutes les bibliothèques",
    "Celles de Zotero", "Papier", "Crème", "Pêche", "Gris", "Nuit", "Nuit chaude",
    "Celle de Zotero",
    "Courtes", "Moyennes", "Longues", "Toute la largeur",
    "Petites", "Moyennes", "Grandes", "Très grandes",
    "Serré", "Normal", "Aéré", "Très aéré",
    "Rapprochés", "Normaux", "Espacés", "Marqueurs et liens sous la note", "Rétablir la page",
    "Exporter les notes listées en Markdown…", "Rétablir la taille du texte", "Sortir dans une fenêtre"
  ]);
  assert.deepEqual(items.filter(item => item.hasAttribute("checked")).map(item => item.getAttribute("data-value") || item.getAttribute("data-group")),
    ["modified", "side", "previews", "dates", "1", "page", "page", "medium", "medium", "normal", "normal", "pageFooter"]);
  assert.equal(items.at(-2).getAttribute("disabled"), "true", "nothing to reset at the normal size");

  explorer.input.dispatchEvent(key("ArrowDown"));
  let selected = explorer.selectedID;
  choose("sort", "title");
  assert.deepEqual(titles(explorer), ["Bibliographie à compléter", "Carnet de bord", "L’œuvre et son double", "Liste de courses"]);
  assert.equal(explorer.selectedID, selected);
  assert.equal(Zotero.Prefs.get("noteExplorer.sort"), "title");

  assert.equal(explorer.listPane.style.flexBasis, "320px");
  assert.equal(explorer.spacer.style.height, 4 * 66 + "px");
  choose("layout", "stack");
  assert.equal(explorer.root.getAttribute("data-layout"), "stack");
  assert.equal(explorer.listPane.style.flexBasis, "220px");
  assert.equal(explorer.spacer.style.height, 4 * 28 + "px");
  assert.equal(rows(explorer)[1].style.transform, "translateY(28px)");
  assert.equal(Zotero.Prefs.get("noteExplorer.layout"), "stack");

  type(explorer, "carnet");
  choose("library", "2");
  await sleep(10);
  assert.equal(explorer.input.value, "");
  assert.deepEqual(titles(explorer), ["Note du groupe"]);
  assert.equal(explorer.selectedID, null);
  assert.equal(Zotero.Prefs.get("noteExplorer.libraryID"), 2);
  assert.equal(Zotero.Notifier.count, 2, "the previous library's store stopped listening");
  type(explorer, "Dans le groupe");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(40);
  assert.equal([...Zotero.rows.values()].find(row => row.note.includes("Dans le groupe")).libraryID, 2);
});

test("the row menu shows the note in the library or opens it in a window", async () => {
  let { explorer, Zotero, window, tabs, ids } = await opened({ notes: NOTES });
  let row = rows(explorer)[1];
  let event = { type: "contextmenu", screenX: 10, screenY: 10 };
  row.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(explorer.selectedID, ids[2]);
  assert.equal(explorer.rowMenu.opened, true);
  assert.equal(explorer.rowMenu.querySelector('[data-action="trash"]').disabled, false);
  explorer.rowMenu.querySelector('[data-action="window"]').dispatchEvent({ type: "command" });
  await sleep(5);
  assert.deepEqual(plain(Zotero.Notes.opened), [[ids[2], { openInWindow: true }]]);
  explorer.rowMenu.querySelector('[data-action="show"]').dispatchEvent({ type: "command" });
  await sleep(5);
  assert.equal(tabs.selectedID, "zotero-pane");
  assert.deepEqual(plain(window.ZoteroPane.selected), [ids[2]]);
});

test("only the rows in view exist, however many notes there are", async () => {
  let notes = Array.from({ length: 2000 }, (_, index) => `<h1>Note ${String(index).padStart(4, "0")}</h1><p>texte ${index}</p>`);
  let { explorer } = await opened({ notes, prefs: { sort: "title" } });
  assert.equal(explorer.results.length, 2000);
  assert.equal(explorer.spacer.style.height, 2000 * 66 + "px");
  assert.ok(explorer.spacer.elements.length <= 20, `${explorer.spacer.elements.length} rows`);
  assert.equal(shownRows(explorer)[0], "Note 0000");

  explorer.list.scrollTop = 1000 * 66;
  explorer.list.dispatchEvent({ type: "scroll" });
  await sleep(10);
  assert.ok(explorer.spacer.elements.length <= 20);
  assert.ok(shownRows(explorer).includes("Note 1000"));
  assert.equal(shownRows(explorer).includes("Note 0000"), false);
  let row = explorer.spacer.elements.find(item => item.querySelector(".znx-title").textContent === "Note 1000");
  assert.equal(row.style.transform, `translateY(${1000 * 66}px)`);

  // Moving the selection scrolls it into view.
  explorer.list.dispatchEvent(key("End"));
  assert.equal(explorer.list.scrollTop, 2000 * 66 - 600);
  assert.ok(shownRows(explorer).includes("Note 1999"));
  type(explorer, "note 0042");
  assert.equal(explorer.list.scrollTop, 0);
  assert.deepEqual(shownRows(explorer), ["Note 0042"]);
});

// The explorer as it is laid out on screen: list on the left, note on the right.
function place(explorer) {
  explorer.list.rect = { left: 0, top: 50, width: 320, height: 600 };
  explorer.editorPane.rect = { left: 320, top: 50, width: 480, height: 550 };
  explorer.editor.frame.rect = { left: 320, top: 90, width: 480, height: 400 };
}
const wheel = (init = {}) => ({ type: "wheel", deltaY: -100, deltaMode: 0, clientX: 10, clientY: 50, ...init });
// A wheel event that started in the editor's frame: its target and its coordinates belong to the frame.
const inFrame = (init = {}) => wheel({ target: { ownerGlobal: {}, ownerDocument: {} }, clientX: 100, clientY: 100, ...init });
const fiftyNotes = Array.from({ length: 50 }, (_, index) => `<h1>Note ${String(index).padStart(2, "0")}</h1><p>texte</p>`);

test("the zoom step follows the wheel, faster for a pinch, and is symmetrical", () => {
  let { NoteExplorer } = setup().scope;
  let near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, `${value} is not ${expected}`);
  near(NoteExplorer.zoomFactor(-3, 1, false), Math.exp(0.12));
  near(NoteExplorer.zoomFactor(-3, 1, false) * NoteExplorer.zoomFactor(3, 1, false), 1);
  near(NoteExplorer.zoomFactor(-10, 0, true), Math.exp(0.1));
  near(NoteExplorer.zoomFactor(-10, 0, false), Math.exp(0.02));
  near(NoteExplorer.zoomFactor(-5000, 0, false), Math.exp(0.25));
  near(NoteExplorer.zoomFactor(1, 2, false), Math.exp(-0.25));
  assert.equal(NoteExplorer.zoomFactor(0, 0, true), 1);
  for (let [value, expected] of [[100, 100], [10, 60], [5000, 300], ["abc", 100], [undefined, 100], [-3, 100], ["150", 150]]) {
    assert.equal(NoteExplorer.clampZoom(value), expected);
  }
});

test("Ctrl or Cmd with the wheel over the list changes its text size and keeps the row under the pointer", async () => {
  let { explorer, Zotero } = await opened({ notes: fiftyNotes, prefs: { sort: "title" } });
  place(explorer);
  let plainWheel = wheel();
  rows(explorer)[0].dispatchEvent(plainWheel);
  assert.notEqual(plainWheel.defaultPrevented, true, "an ordinary scroll is left alone");
  assert.equal(explorer.zoom.list, 100);
  assert.equal(explorer.root.style["--znx-zoom"], "1");
  assert.equal(explorer.root.style["--znx-row"], "66px");

  explorer.list.scrollTop = 10 * 66;
  explorer.list.dispatchEvent({ type: "scroll" });
  await sleep(5);
  let zoom = wheel({ ctrlKey: true });
  rows(explorer)[0].dispatchEvent(zoom);
  assert.equal(zoom.defaultPrevented, true);
  assert.equal(explorer.zoom.list, 128);
  assert.equal(explorer.zoom.note, 100);
  assert.equal(explorer.root.style["--znx-zoom"], "1.28");
  assert.equal(explorer.root.style["--znx-row"], "84px");
  assert.equal(explorer.spacer.style.height, 50 * 84 + "px");
  assert.equal(explorer.list.scrollTop, 10 * 84, "the row at the pointer has not moved");
  assert.ok(shownRows(explorer).includes("Note 10"));
  for (let row of rows(explorer)) assert.equal(row.style.transform, `translateY(${row._index * 84}px)`);
  assert.equal(explorer.editor.frame.browsingContext.textZoom, 1);

  // Cmd with a wheel takes smaller steps than a pinch.
  explorer.list.dispatchEvent(wheel({ metaKey: true, deltaY: 100 }));
  assert.equal(explorer.zoom.list, 105);
  // A wheel with no vertical movement, or with Alt, changes nothing.
  let flat = wheel({ ctrlKey: true, deltaY: 0 });
  explorer.list.dispatchEvent(flat);
  assert.equal(flat.defaultPrevented, true);
  let alt = wheel({ ctrlKey: true, altKey: true });
  explorer.list.dispatchEvent(alt);
  assert.notEqual(alt.defaultPrevented, true);
  assert.equal(explorer.zoom.list, 105);

  assert.equal(Zotero.Prefs.get("noteExplorer.listZoom"), 100, "saved once the gesture has settled");
  await sleep(450);
  assert.equal(Zotero.Prefs.get("noteExplorer.listZoom"), 105);
  assert.equal(Zotero.Prefs.get("noteExplorer.noteZoom"), 100);
});

test("a wheel event from the note's frame is told from one of the window, in Zotero 10 as in Zotero 11", async () => {
  let { explorer } = await opened({ notes: NOTES });
  place(explorer);
  // The same point, given from the frame's own corner: over the note once the frame's place is added.
  let point = { clientX: 100, clientY: 100 };
  // Zotero 10: the node names its window itself.
  assert.equal(explorer.regionAt(wheel({ target: { ownerGlobal: {}, ownerDocument: {} }, ...point })), "note");
  // Zotero 11: only the node's document names it.
  assert.equal(explorer.regionAt(wheel({ target: { ownerDocument: { defaultView: {} } }, ...point })), "note");
  // An event of the window itself, at the same numbers, is over the list.
  assert.equal(explorer.regionAt(wheel({ target: { ownerDocument: { defaultView: explorer.window } }, ...point })), "list");
  assert.equal(explorer.regionAt(wheel({ target: { ownerGlobal: explorer.window }, ...point })), "list");
});

test("over the note, the wheel changes the size of the note's text only", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  place(explorer);
  type(explorer, "liste");
  await sleep(130);
  let frame = explorer.editor.frame;
  let event = inFrame({ metaKey: true });
  explorer.editor.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true, "the note does not scroll while it is zoomed");
  assert.equal(explorer.zoom.note, 122);
  assert.equal(frame.browsingContext.textZoom, 1.22);
  assert.equal(explorer.zoom.list, 100);
  assert.equal(explorer.root.style["--znx-row"], "66px");

  // A gesture keeps the target it started on: the pointer's position decides.
  explorer.editor.dispatchEvent(inFrame({ ctrlKey: true, clientX: -281, clientY: 20 }));
  assert.equal(explorer.zoom.note, 122);
  assert.equal(explorer.zoom.list, 128);
  // Over the editor's own boxes under the frame, and over the empty pane.
  explorer.editor.dispatchEvent(inFrame({ metaKey: true, clientY: 450, deltaY: 100 }));
  assert.equal(explorer.zoom.note, 100);
  explorer.editorPane.dispatchEvent(wheel({ metaKey: true, clientX: 500, clientY: 300 }));
  assert.equal(explorer.zoom.note, 122);

  // The size follows from one note to the next.
  frame.browsingContext.textZoom = 1;
  type(explorer, "carnet");
  await sleep(130);
  assert.equal(frame.browsingContext.textZoom, 1.22);
  explorer.window.Zotero_Tabs.close(explorer.tab.id);
  assert.equal(Zotero.Prefs.get("noteExplorer.noteZoom"), 122, "closing the tab does not lose a size just chosen");
  assert.equal(Zotero.Prefs.get("noteExplorer.listZoom"), 128);
});

test("the text size stays within limits and stops at the normal size on its way through", async () => {
  let { explorer } = await opened({ notes: NOTES });
  place(explorer);
  for (let step = 0; step < 12; step++) explorer.list.dispatchEvent(wheel({ ctrlKey: true }));
  assert.equal(explorer.zoom.list, 300);
  for (let step = 0; step < 12; step++) explorer.list.dispatchEvent(wheel({ ctrlKey: true, deltaY: 100 }));
  assert.equal(explorer.zoom.list, 60);
  assert.equal(explorer.root.style["--znx-row"], "40px");

  explorer.setZoom("list", 110);
  explorer.list.dispatchEvent(wheel({ ctrlKey: true, deltaY: 100 }));
  assert.equal(explorer.zoom.list, 100);
  explorer.list.dispatchEvent(wheel({ ctrlKey: true, deltaY: 100 }));
  assert.equal(explorer.zoom.list, 78);
  // Small steps of a pinch add up even when each is under one percent.
  explorer.setZoom("note", 100);
  for (let step = 0; step < 10; step++) explorer.editor.dispatchEvent(inFrame({ ctrlKey: true, deltaY: -0.4 }));
  assert.equal(explorer.zoom.note, 104);
});

test("the menu resets both text sizes", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  place(explorer);
  explorer.list.dispatchEvent(wheel({ ctrlKey: true }));
  explorer.editor.dispatchEvent(inFrame({ metaKey: true }));
  explorer.optionsButton.dispatchEvent({ type: "click" });
  let reset = explorer.optionsMenu.querySelector('[data-group="zoom"]');
  assert.equal(reset.getAttribute("label"), "Rétablir la taille du texte (liste 128 %, note 122 %)");
  assert.equal(reset.hasAttribute("disabled"), false);
  reset.dispatchEvent({ type: "command" });
  assert.deepEqual({ ...explorer.zoom }, { list: 100, note: 100 });
  assert.equal(explorer.root.style["--znx-zoom"], "1");
  assert.equal(explorer.root.style["--znx-row"], "66px");
  assert.equal(explorer.editor.frame.browsingContext.textZoom, 1);
  await sleep(450);
  assert.equal(Zotero.Prefs.get("noteExplorer.listZoom"), 100);
  assert.equal(Zotero.Prefs.get("noteExplorer.noteZoom"), 100);
});

test("text sizes and the previews setting are restored, and odd values ignored", async () => {
  let { explorer } = await opened({ notes: NOTES, prefs: { listZoom: 150, noteZoom: 200, previews: false } });
  assert.equal(explorer.root.getAttribute("data-previews"), "false");
  assert.equal(explorer.root.style["--znx-zoom"], "1.5");
  assert.equal(explorer.root.style["--znx-row"], "42px");
  assert.equal(rows(explorer)[1].style.transform, "translateY(42px)");
  type(explorer, "liste");
  await sleep(130);
  assert.equal(explorer.editor.frame.browsingContext.textZoom, 2);

  let odd = await opened({ notes: NOTES, prefs: { listZoom: "abc", noteZoom: 5000, previews: "no" } });
  assert.deepEqual({ ...odd.explorer.zoom }, { list: 100, note: 300 });
  assert.equal(odd.explorer.previews, true);
});

test("without previews the list is a column of titles, in either layout", async () => {
  let { explorer, Zotero } = await opened({ notes: fiftyNotes, prefs: { sort: "title" } });
  place(explorer);
  let choose = (group, value) => {
    explorer.optionsButton.dispatchEvent({ type: "click" });
    let selector = value ? `[data-group="${group}"][data-value="${value}"]` : `[data-group="${group}"]`;
    explorer.optionsMenu.querySelector(selector).dispatchEvent({ type: "command" });
  };
  let excerpts = () => rows(explorer).map(row => row.querySelector(".znx-excerpt").textContent);
  assert.equal(explorer.root.getAttribute("data-previews"), "true");
  assert.ok(excerpts().every(text => text === "texte"));

  explorer.list.scrollTop = 20 * 66;
  explorer.list.dispatchEvent({ type: "scroll" });
  await sleep(5);
  choose("previews");
  assert.equal(explorer.root.getAttribute("data-previews"), "false");
  assert.equal(Zotero.Prefs.get("noteExplorer.previews"), false);
  assert.equal(explorer.root.style["--znx-row"], "28px");
  assert.equal(explorer.spacer.style.height, 50 * 28 + "px");
  assert.equal(explorer.list.scrollTop, 20 * 28, "the list stays on the same notes");
  assert.ok(shownRows(explorer).includes("Note 20"));
  assert.ok(excerpts().every(text => text === ""));
  for (let row of rows(explorer)) assert.equal(row.style.transform, `translateY(${row._index * 28}px)`);
  explorer.optionsButton.dispatchEvent({ type: "click" });
  assert.equal(explorer.optionsMenu.querySelector('[data-group="previews"]').hasAttribute("checked"), false);

  // Searching still finds text that the list no longer shows.
  type(explorer, "texte");
  assert.equal(explorer.results.length, 50);
  type(explorer, "");
  choose("layout", "stack");
  assert.equal(explorer.root.style["--znx-row"], "28px");
  explorer.list.dispatchEvent(wheel({ ctrlKey: true }));
  assert.equal(explorer.root.style["--znx-row"], "36px");
  choose("previews");
  assert.equal(explorer.root.getAttribute("data-previews"), "true");
  assert.equal(explorer.root.style["--znx-row"], "36px");
  assert.ok(excerpts().every(text => text === "texte"), "rows drawn without previews get their text back");
  choose("layout", "side");
  assert.equal(explorer.root.style["--znx-row"], "84px");
});

test("when the note being written disappears, the keyboard leaves the editor", async () => {
  let { explorer, Zotero, document, ids } = await opened({ notes: NOTES });
  type(explorer, "liste");
  await explorer.focusEditor();
  assert.equal(document.activeElement, explorer.editor);
  await Zotero.Items.trashTx([ids[3]]);
  await sleep(10);
  assert.equal(explorer.selectedID, null, "nothing else matched");
  assert.equal(document.activeElement, explorer.input, "typing must not carry on into a hidden note");

  // With a neighbour to fall back on, it is shown but not given the keyboard.
  type(explorer, "");
  explorer.input.dispatchEvent(key("ArrowDown"));
  await explorer.focusEditor();
  let selected = explorer.selectedID;
  Zotero.eraseNote(selected);
  await sleep(10);
  assert.notEqual(explorer.selectedID, null);
  assert.notEqual(explorer.selectedID, selected);
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  assert.equal(document.activeElement, explorer.input);
  assert.equal(explorer.root.getAttribute("data-focus"), "search");
});

test("the list order is kept up to date through any sequence of changes", async () => {
  let seed = 7;
  let random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let pick = list => list[Math.floor(random() * list.length)];
  let words = ["carnet", "Écrire", "œuvre", "liste", "Zotero", "index", "marée", "été", "Note 2", "note 10"];
  let note = () => `<h1>${pick(words)} ${pick(words)}</h1><p>${pick(words)}</p>`;
  let stamp = () => `2027-0${1 + Math.floor(random() * 9)}-1${Math.floor(random() * 9)} 10:00:00`;
  for (let sort of ["modified", "added", "title"]) {
    let { explorer, Zotero, scope } = await opened({ notes: Array.from({ length: 40 }, note), prefs: { sort } });
    let check = label => {
      let expected = scope.NoteSearch.search(explorer.store.list(), explorer.query, {
        sort, collator: explorer.collator, keepID: explorer.selectedID
      });
      assert.deepEqual(plain(explorer.results.map(entry => entry.id)), plain(expected.items.map(entry => entry.id)), `${sort}, ${label}`);
      assert.equal(explorer.ordered.length, explorer.store.notes.size);
    };
    check("at start");
    for (let step = 0; step < 60; step++) {
      let ids = [...explorer.store.notes.keys()];
      let action = pick(["edit", "edit", "edit", "add", "erase", "trash", "query"]);
      if (action === "edit") Zotero.editNote(pick(ids), { note: note(), modified: stamp() });
      else if (action === "add") Zotero.addNote(note(), { modified: Date.UTC(2027, Math.floor(random() * 9), 3) });
      else if (action === "erase" && ids.length > 5) Zotero.eraseNote(pick(ids));
      else if (action === "trash" && ids.length > 5) await Zotero.Items.trashTx([pick(ids)]);
      else type(explorer, pick(["", "carnet", "e", "note 1", "zz"]));
      await sleep(2);
      check(`step ${step} (${action})`);
    }
    // A large batch takes the other path: one sort instead of many insertions.
    for (let index = 0; index < 100; index++) Zotero.addNote(note(), { notify: false, modified: Date.UTC(2027, index % 9, 5) });
    Zotero.Notifier.trigger("add", "item", [...Zotero.rows.keys()]);
    await sleep(10);
    check("after a batch");
  }
});

test("a library that cannot be read says so instead of loading forever", async () => {
  let context = setup({ notes: NOTES });
  context.Zotero.DB.queryAsync = async () => { throw new Error("database is locked"); };
  context.explorer.init();
  context.explorer.open();
  assert.equal(context.explorer.count.textContent, "Chargement des notes…");
  await sleep(10);
  assert.equal(context.explorer.count.textContent, "Lecture des notes impossible");
  assert.equal(context.Zotero.errors.length, 1, "logged once");
  assert.equal(context.explorer.hint.hidden, true);
});

test("the active-tab preference is written only when it changes", async () => {
  let { explorer, tabs, Zotero } = await opened({ notes: NOTES });
  let writes = () => Zotero.Prefs.writes.filter(name => name === "noteExplorer.tabActive").length;
  assert.equal(writes(), 1);
  Zotero.Notifier.trigger("add", "tab", ["another"]);
  Zotero.Notifier.trigger("modify", "tab", ["another"]);
  assert.equal(writes(), 1);
  tabs.select("zotero-pane");
  tabs.select(explorer.tab.id);
  assert.equal(writes(), 3);
});

test("dragging the splitter resizes the list within limits and remembers the size", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  let splitter = explorer.splitter;
  splitter.dispatchEvent({ type: "pointerdown", button: 0, clientX: 800, clientY: 0, pointerId: 1 });
  assert.equal(explorer.root.classList.contains("znx-dragging"), true);
  splitter.dispatchEvent({ type: "pointermove", clientX: 400, clientY: 0 });
  assert.equal(explorer.listPane.style.flexBasis, "400px");
  splitter.dispatchEvent({ type: "pointermove", clientX: -5000, clientY: 0 });
  assert.equal(explorer.listPane.style.flexBasis, "180px");
  splitter.dispatchEvent({ type: "pointermove", clientX: 5000, clientY: 0 });
  assert.equal(explorer.listPane.style.flexBasis, "560px");
  splitter.dispatchEvent({ type: "pointerup" });
  assert.equal(explorer.root.classList.contains("znx-dragging"), false);
  assert.equal(Zotero.Prefs.get("noteExplorer.listWidth"), 560);
  splitter.dispatchEvent({ type: "pointermove", clientX: 300, clientY: 0 });
  assert.equal(explorer.listPane.style.flexBasis, "560px");
});

test("coming back to the tab puts the focus back where it was", async () => {
  let { explorer, document, tabs } = await opened({ notes: NOTES });
  type(explorer, "liste");
  await explorer.focusEditor();
  tabs.select("zotero-pane");
  document.activeElement = null;
  tabs.select(explorer.tab.id);
  await sleep(5);
  assert.equal(document.activeElement, explorer.editor);
  explorer.focusSearch();
  tabs.select("zotero-pane");
  document.activeElement = null;
  tabs.select(explorer.tab.id);
  await sleep(5);
  assert.equal(document.activeElement, explorer.input);
});

test("closing the tab releases the editor and the store, and is remembered", async () => {
  let { explorer, tabs, Zotero, document } = await opened({ notes: NOTES });
  type(explorer, "liste");
  let editor = explorer.editor, id = explorer.tab.id;
  tabs.close(id);
  assert.equal(editor.destroyed, 1);
  assert.equal(explorer.tab, null);
  assert.equal(explorer.store, null);
  assert.equal(Zotero.Notifier.count, 1, "only the tab observer is left");
  assert.equal(explorer.results.length + explorer.positions.size, 0, "the notes are let go of");
  assert.equal(explorer.ordered, null);
  await sleep(5);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), false);
  assert.equal(document.documentElement.hasAttribute("znx-active"), false);
  await sleep(130);
  assert.equal(Zotero.errors.length, 0);
  Zotero.addNote("<h1>Après fermeture</h1>");
  await sleep(10);
  assert.equal(Zotero.errors.length, 0);

  explorer.open();
  await sleep(10);
  assert.notEqual(explorer.tab.id, id);
  assert.equal(explorer.input.value, "");
  assert.equal(explorer.results.length, NOTES.length + 1);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);
});

test("disabling the plugin closes the tab but remembers it was open", async () => {
  let { explorer, tabs, Zotero, document } = await opened({ notes: NOTES });
  let editor = explorer.editor, id = explorer.tab.id;
  explorer.destroy();
  assert.deepEqual(tabs.closed, [id]);
  assert.equal(tabs._tabs.length, 1);
  assert.equal(editor.destroyed, 1);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);
  assert.equal(Zotero.Notifier.count, 0);
  assert.equal(document.getElementById("znx-open"), null);
  assert.equal(document.documentElement.hasAttribute("znx-active"), false);
});

test("a closing window keeps its session filter and saves nothing about the tab", async () => {
  let { explorer, tabs, Zotero, document } = await opened({ notes: NOTES });
  let editor = explorer.editor;
  explorer.destroy(true);
  assert.equal(editor.destroyed, 1);
  assert.deepEqual(tabs.closed, []);
  assert.deepEqual(tabs.getState().map(tab => tab.type), ["library"], "the session Zotero saves on quit is still filtered");
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabActive"), true);
  assert.equal(Zotero.Notifier.count, 0);
  assert.notEqual(document.getElementById("znx-open"), null);
});

test("the tab is reopened at startup, and selected only if it was", async () => {
  for (let active of [true, false]) {
    let { explorer, tabs, document } = setup({ notes: NOTES, prefs: { tabOpen: true, tabActive: active } });
    explorer.init();
    await sleep(10);
    assert.equal(tabs._tabs.length, 2);
    assert.equal(tabs.selectedID === explorer.tab.id, active);
    assert.equal(document.activeElement === explorer.input, active);
    assert.equal(document.documentElement.hasAttribute("znx-active"), active);
    assert.equal(explorer.results.length, NOTES.length);
  }
});

test("unknown preference values fall back on the defaults", async () => {
  let { explorer, tabs } = await opened({
    notes: NOTES, prefs: { sort: "random", layout: "grid", listWidth: 12, listHeight: "x", libraryID: 77, shortcutKey: "" }
  });
  assert.equal(explorer.sort, "modified");
  assert.equal(explorer.layout, "side");
  assert.deepEqual({ ...explorer.sizes }, { side: 180, stack: 220 });
  assert.equal(explorer.libraryID, 1);
  assert.equal(tabs._tabs.length, 2);
});

test("English is used when Zotero's language has no translation", async () => {
  let context = setup({ notes: NOTES });
  context.Zotero.locale = "de-DE";
  context.Zotero.isMac = false;
  let explorer = new context.scope.NoteExplorer(context.window, "jar:file:///plugin.xpi!/", "0.1.0");
  explorer.init();
  assert.equal(context.document.getElementById("znx-open").getAttribute("tooltiptext"), "Note Explorer (Ctrl+Shift+E)");
  explorer.open();
  assert.equal(explorer.input.getAttribute("placeholder"), "Search or create…");
  await sleep(10);
});

test("both languages define the same texts with the same placeholders", () => {
  let { NoteExplorerStrings } = loadPlugin(createZotero(), ["strings.js"]);
  let holes = text => (text.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.keys(NoteExplorerStrings.fr).sort(), Object.keys(NoteExplorerStrings.en).sort());
  for (let [name, text] of Object.entries(NoteExplorerStrings.en)) {
    assert.equal(holes(NoteExplorerStrings.fr[name]), holes(text), name);
  }
  let source = fs.readFileSync(path.join(ROOT, "explorer.js"), "utf8");
  let used = new Set([...source.matchAll(/\bt\("(\w+)"/g)].map(match => match[1]));
  for (let label of ["showInLibrary", "openInWindow", "trash", "sortModified", "sortAdded", "sortTitle", "layoutSide", "layoutStack"]) used.add(label);
  for (let name of used) assert.ok(name in NoteExplorerStrings.en, name);
});

function bootstrap({ chromeFails = false } = {}) {
  let Zotero = createZotero();
  let files = createFiles(Zotero);
  let windows = [createWindow(Zotero)];
  Zotero.getMainWindows = () => windows;
  Zotero.getMainWindow = () => windows[0] || null;
  let alerts = [];
  let Services = createServices(Zotero, alerts);
  // What the plugin registers with the application, and what it listens to.
  let chrome = [], topics = new Map();
  Services.io = { newURI: spec => ({ spec }) };
  Services.obs = { addObserver: (observer, topic) => topics.set(topic, observer), removeObserver: (observer, topic) => topics.delete(topic) };
  let Cc = {
    "@mozilla.org/addons/addon-manager-startup;1": {
      getService: () => ({
        registerChrome(manifest, entries) {
          if (chromeFails) throw new Error("no address for a plugin's window");
          let handle = { manifest: manifest.spec, entries, destructed: false, destruct() { handle.destructed = true; } };
          chrome.push(handle);
          return handle;
        }
      })
    }
  };
  let Ci = { amIAddonManagerStartup: "amIAddonManagerStartup" };
  Services.scriptloader = {
    loadSubScript(url, target) {
      let context = vm.createContext({ Zotero, Services, console, ...files });
      vm.runInContext(fs.readFileSync(path.join(ROOT, url.replace("root/", "")), "utf8"), context);
      for (let name of ["NoteExplorerStrings", "NoteSearch", "NoteMarkdown", "NoteStore", "NoteHighlighter", "NotePage", "NoteExplorer"]) {
        if (context[name]) target[name] = context[name];
      }
      // The scripts refer to one another through the shared scope.
      Object.assign(context, target);
      loaded.push(context);
    }
  };
  let loaded = [];
  let context = vm.createContext({ Zotero, Services, Cc, Ci, console });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "bootstrap.js"), "utf8"), context);
  let share = () => { for (let item of loaded) Object.assign(item, context.scope); };
  return { Zotero, Services, windows, context, share, alerts, chrome, topics };
}

test("the plugin starts in open windows, follows new ones and cleans up on shutdown", async () => {
  let { Zotero, windows, context, share } = bootstrap();
  await context.startup({ rootURI: "root/", version: "0.1.0" });
  share();
  let [first] = windows;
  assert.ok(first.ZoteroNoteExplorer);
  assert.notEqual(first.document.getElementById("znx-open"), null);
  await context.onMainWindowLoad({ window: first });
  assert.equal(first.document.documentElement.querySelectorAll("#znx-open").length, 1, "a window is set up once");

  let second = createWindow(Zotero);
  windows.push(second);
  await context.onMainWindowLoad({ window: second });
  assert.notEqual(second.document.getElementById("znx-open"), null);
  second.ZoteroNoteExplorer.open();
  await sleep(10);
  context.onMainWindowUnload({ window: second });
  windows.pop();
  assert.equal(second.ZoteroNoteExplorer, undefined);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);

  // Zotero quitting leaves the windows alone; disabling the plugin cleans them.
  context.shutdown({}, 2);
  assert.ok(first.ZoteroNoteExplorer);
  context.shutdown({}, 4);
  assert.equal(first.ZoteroNoteExplorer, undefined);
  assert.equal(first.document.getElementById("znx-open"), null);
  assert.equal(Zotero.Notifier.count, 0);
  assert.equal(Zotero.errors.length, 0);
});

test("a Zotero that lacks what the explorer is built on is left untouched, and says why once", async () => {
  let { Zotero, windows, context, alerts } = bootstrap();
  delete windows[0].Zotero_Tabs;
  let second = createWindow(Zotero);
  second.document.getElementById("zotero-tabs-toolbar").remove();
  windows.push(second);
  await context.startup({ rootURI: "root/", version: "0.1.0" });
  for (let window of windows) {
    assert.equal(window.ZoteroNoteExplorer, undefined);
    assert.equal(window.document.getElementById("znx-open"), null);
    assert.equal(window.document.documentElement.querySelector("link"), null);
  }
  assert.equal(Zotero.errors.length, 2, "logged for each window");
  assert.match(String(Zotero.errors[0].message), /Zotero_Tabs/);
  assert.match(String(Zotero.errors[1].message), /#zotero-tabs-toolbar/);
  assert.deepEqual(alerts, ["ZotNV ne peut pas fonctionner dans cette version de Zotero : il y manque Zotero_Tabs. "
    + "Cherchez une mise à jour de l’extension."], "said once, not once per window");
  assert.equal(Zotero.Notifier.count, 0);
});

test("the package holds every file the plugin loads", () => {
  let build = fs.readFileSync(path.join(ROOT, "scripts", "build.py"), "utf8");
  let loaded = fs.readFileSync(path.join(ROOT, "bootstrap.js"), "utf8").match(/\[("[\w.]+"(, )?)+\]/)[0];
  for (let file of [...JSON.parse(loaded), "bootstrap.js", "manifest.json", "prefs.js", "explorer.css"]) {
    assert.ok(build.includes(`"${file}"`), file);
    assert.ok(fs.existsSync(path.join(ROOT, file)), file);
  }
  let manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  let rules = fs.readFileSync(path.join(ROOT, "explorer.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(rules.includes("chrome://"), false,
    "a stylesheet in the package may not link to chrome:// images");
});

// ---- Version 0.3 ---------------------------------------------------------------

const press = (target, name, init) => {
  let event = key(name, init);
  target.dispatchEvent(event);
  return event;
};
const menu = (explorer, row) => {
  row.dispatchEvent({ type: "contextmenu", screenX: 1, screenY: 1 });
  return action => explorer.rowMenu.querySelector(`[data-action="${action}"]`);
};
const command = async item => {
  item.dispatchEvent({ type: "command" });
  await sleep(10);
};
const rowOf = (explorer, title) => rows(explorer).find(row => row.querySelector(".znx-title").textContent === title);

test("a note of a library that Zotero has not read yet opens all the same", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  Zotero.unloadedLibraries.add(1);
  type(explorer, "carnet");
  await sleep(130);
  assert.equal(explorer.root.getAttribute("data-note"), "shown");
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  assert.equal(Zotero.errors.length, 0);
});

test("what is typed right after Enter goes to the new note, not to the search field", async () => {
  let { explorer, Zotero, document } = await opened({ notes: NOTES });
  explorer.editor.focusDelay = 30;
  type(explorer, "Idée neuve");
  press(explorer.input, "Enter");
  // Before the note exists, then while the editor is taking the keyboard.
  for (let name of ["B", "o", "n", "x", "Backspace", " "]) assert.equal(press(explorer.input, name).defaultPrevented, true);
  assert.equal(press(explorer.input, "Enter").defaultPrevented, true, "a second Enter is swallowed");
  await sleep(20);
  for (let name of ["m", "o", "t"]) assert.equal(press(explorer.editor.frame, name).defaultPrevented, true);
  await sleep(250);
  assert.equal(explorer.queryText, "Idée neuve", "the search text is as it was");
  assert.equal([...Zotero.rows.values()].filter(row => row.note.includes("Idée neuve")).length, 1);
  assert.deepEqual(explorer.editor.frame.caret, [["last block", 0]], "the caret is under the title first");
  assert.deepEqual(plain(explorer.editor.frame.inserted), [["insertText", "Bon mot"]]);
  assert.equal(document.activeElement, explorer.editor);
  assert.equal(explorer.held, null);
  assert.equal(press(explorer.editor.frame, "a").defaultPrevented, undefined, "afterwards the keys are the editor's again");
  assert.equal(Zotero.errors.length, 0);
});

test("typing ahead also reaches a note that already exists; moving away drops it", async () => {
  let { explorer, document } = await opened({ notes: NOTES });
  type(explorer, "carnet");
  await sleep(130);
  explorer.editor.focusDelay = 30;
  press(explorer.input, "Enter");
  press(explorer.input, "a");
  assert.equal(press(explorer.input, "l", { metaKey: true }).defaultPrevented, true, "shortcuts still act");
  await sleep(80);
  assert.deepEqual(plain(explorer.editor.frame.inserted), [["insertText", "a"]]);
  assert.equal(document.activeElement, explorer.editor);

  // Enter, then another note is chosen before the editor has the keyboard.
  explorer.focusSearch();
  explorer.editor.frame.inserted.length = 0;
  let first = explorer.selectedID;
  press(explorer.input, "Enter");
  press(explorer.input, "z");
  press(explorer.input, "ArrowDown");
  assert.notEqual(explorer.selectedID, first);
  await sleep(180);
  assert.deepEqual(plain(explorer.editor.frame.inserted), []);
  assert.equal(document.activeElement, explorer.input, "the keyboard did not stay in the other note");
  assert.equal(explorer.held, null);
});

test("an editor that never answers does not block the creation of notes", async () => {
  let { explorer, Zotero, scope } = await opened({ notes: NOTES });
  scope.NoteExplorer.EDITOR_WAIT = 40;
  explorer.editor.stuck = true;
  type(explorer, "Première");
  press(explorer.input, "Enter");
  press(explorer.input, "x");
  await sleep(150);
  assert.equal(explorer.creating, false);
  assert.equal(explorer.held, null);
  assert.equal(Zotero.errors.length, 1);
  assert.match(String(Zotero.errors[0]), /did not answer/);
  explorer.editor.stuck = false;
  type(explorer, "Seconde");
  press(explorer.input, "Enter");
  await sleep(150);
  assert.equal([...Zotero.rows.values()].filter(row => /Première|Seconde/.test(row.note)).length, 2);
  assert.equal(press(explorer.input, "y").defaultPrevented, undefined);
});

test("Cmd with + − and 0 changes both text sizes from the keyboard", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  let zoom = () => ({ ...explorer.zoom });
  assert.equal(press(explorer.input, "=", { metaKey: true }).defaultPrevented, true);
  assert.deepEqual(zoom(), { list: 110, note: 110 });
  press(explorer.list, "+", { metaKey: true, shiftKey: true });
  assert.deepEqual(zoom(), { list: 121, note: 121 });
  assert.equal(explorer.root.style["--znx-zoom"], "1.21");
  assert.equal(explorer.editor.frame.browsingContext.textZoom, 1.21);
  // From inside the note too, where the keys arrive through the editor's frame.
  press(explorer.editor.frame, "-", { metaKey: true });
  assert.deepEqual(zoom(), { list: 110, note: 110 });
  press(explorer.input, "-", { metaKey: true });
  press(explorer.input, "-", { metaKey: true });
  assert.deepEqual(zoom(), { list: 91, note: 91 }, "back through the normal size, then below it");
  // Each size moves from where it is: the wheel set them apart.
  explorer.setZoom("note", 150);
  press(explorer.input, "=", { metaKey: true });
  assert.deepEqual(zoom(), { list: 100, note: 165 });
  // On a keyboard where the digits are shifted, the key of the zero does it.
  assert.equal(press(explorer.input, "à", { metaKey: true, code: "Digit0" }).defaultPrevented, true);
  assert.deepEqual(zoom(), { list: 100, note: 100 });
  press(explorer.input, "=", { metaKey: true });
  press(explorer.input, "0", { metaKey: true });
  assert.deepEqual(zoom(), { list: 100, note: 100 });
  // Without the command key these are characters; Ctrl is not the Mac's command key.
  assert.equal(press(explorer.input, "=").defaultPrevented, undefined);
  assert.equal(press(explorer.input, "=", { ctrlKey: true }).defaultPrevented, undefined);
  assert.equal(press(explorer.input, "=", { metaKey: true, altKey: true }).defaultPrevented, undefined);
  assert.deepEqual(zoom(), { list: 100, note: 100 });
  press(explorer.input, "=", { metaKey: true });
  await sleep(450);
  assert.equal(Zotero.Prefs.get("noteExplorer.listZoom"), 110);
  assert.equal(Zotero.Prefs.get("noteExplorer.noteZoom"), 110);
});

test("a pinned note stays at the top, whatever the order, and is remembered", async () => {
  let { explorer, Zotero, tabs, ids } = await opened({ notes: NOTES });
  assert.deepEqual(titles(explorer), ["Liste de courses", "L’œuvre et son double", "Bibliographie à compléter", "Carnet de bord"]);
  let item = menu(explorer, rowOf(explorer, "Carnet de bord"));
  assert.equal(item("pin").getAttribute("label"), "Épingler en tête de liste");
  await command(item("pin"));
  assert.deepEqual(titles(explorer), ["Carnet de bord", "Liste de courses", "L’œuvre et son double", "Bibliographie à compléter"]);
  assert.equal(Zotero.Prefs.get("noteExplorer.pins"), JSON.stringify({ 1: ["KEY" + ids[0]] }));
  let row = rowOf(explorer, "Carnet de bord");
  assert.equal(row.classList.contains("znx-pinned"), true);
  assert.equal(row.querySelector(".znx-pin").hidden, false);
  assert.equal(rowOf(explorer, "Liste de courses").querySelector(".znx-pin").hidden, true);
  assert.equal(menu(explorer, row)("pin").getAttribute("label"), "Ne plus épingler");

  explorer.setSort("title");
  assert.deepEqual(titles(explorer), ["Carnet de bord", "Bibliographie à compléter", "L’œuvre et son double", "Liste de courses"]);
  explorer.setSort("modified");
  // A note that changes takes its place under the pinned one.
  Zotero.editNote(ids[1], { modified: "2030-01-01 00:00:00" });
  await sleep(10);
  assert.deepEqual(titles(explorer).slice(0, 2), ["Carnet de bord", "Bibliographie à compléter"]);
  // Searching ranks titles first; the pin only orders notes of the same rank.
  type(explorer, "carnet");
  assert.deepEqual(titles(explorer), ["Carnet de bord", "Bibliographie à compléter", "Liste de courses"]);
  type(explorer, "liste");
  assert.deepEqual(titles(explorer), ["Liste de courses"]);
  type(explorer, "");

  tabs.close(explorer.tab.id);
  explorer.open();
  explorer.list.clientHeight = 600;
  await sleep(10);
  assert.equal(titles(explorer)[0], "Carnet de bord", "the pin is read back with the library");
  assert.equal(rowOf(explorer, "Carnet de bord").classList.contains("znx-pinned"), true);

  await command(menu(explorer, rowOf(explorer, "Carnet de bord"))("pin"));
  assert.equal(titles(explorer)[0], "Bibliographie à compléter");
  assert.equal(Zotero.Prefs.get("noteExplorer.pins"), "{}");
  assert.equal(rowOf(explorer, "Carnet de bord").classList.contains("znx-pinned"), false);
  assert.equal(Zotero.errors.length, 0);
});

test("pins belong to their library; a trashed note keeps its pin, an erased one loses it", async () => {
  let { explorer, Zotero, ids, tabs } = await opened({
    libraries: [USER, { ...GROUP, editable: true }],
    notes: [...NOTES, { note: "<h1>Note du groupe</h1>", libraryID: 2 }, { note: "<h1>Autre du groupe</h1>", libraryID: 2 }]
  });
  explorer.togglePin(ids[0]);
  explorer.togglePin(ids[2]);
  explorer.setLibrary(2);
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Autre du groupe", "Note du groupe"]);
  explorer.togglePin(ids[4]);
  assert.deepEqual(titles(explorer), ["Note du groupe", "Autre du groupe"]);
  assert.deepEqual(JSON.parse(Zotero.Prefs.get("noteExplorer.pins")), { 1: ["KEY" + ids[0], "KEY" + ids[2]], 2: ["KEY" + ids[4]] });

  await Zotero.Items.trashTx([ids[0]]);
  Zotero.eraseNote(ids[2]);
  explorer.setLibrary(1);
  await sleep(10);
  assert.deepEqual(JSON.parse(Zotero.Prefs.get("noteExplorer.pins")), { 1: ["KEY" + ids[0]], 2: ["KEY" + ids[4]] });
  Zotero.rows.get(ids[0]).deleted = false;
  Zotero.Notifier.trigger("modify", "item", [ids[0]]);
  await sleep(10);
  assert.equal(titles(explorer)[0], "Carnet de bord", "restored from the trash, it is pinned again");
  // A damaged preference is no reason to fail: the tab opens without pins.
  Zotero.Prefs.set("noteExplorer.pins", "{pas du json");
  tabs.close(explorer.tab.id);
  explorer.open();
  explorer.list.clientHeight = 600;
  explorer.setLibrary(2);
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Autre du groupe", "Note du groupe"]);
  assert.equal(Zotero.errors.length, 0);
});

test("tag and exclusion filters work in the field, and stay out of a new note's title", async () => {
  let { explorer, Zotero } = await opened({
    notes: [
      { note: "<h1>Lecture de mars</h1><p>brouillon</p>", tags: ["Lecture"] },
      { note: "<h1>Lecture d’avril</h1><p>au propre</p>", tags: ["lecture", "À lire"] },
      { note: "<h1>Archives</h1><p>une lecture</p>" }
    ]
  });
  type(explorer, "#lect");
  assert.deepEqual(titles(explorer), ["Lecture d’avril", "Lecture de mars"]);
  assert.equal(explorer.count.textContent, "2 sur 3");
  assert.equal(explorer.selectedID, null);
  assert.equal(explorer.hint.hidden, true, "a filter alone is not the title of a note to create");
  assert.equal(explorer.emptyTitle.textContent, "Tapez pour rechercher dans vos notes");
  press(explorer.input, "Enter");
  await sleep(20);
  assert.equal(Zotero.rows.size, 3);

  type(explorer, "lecture -brouillon -#lire");
  assert.deepEqual(titles(explorer), ["Archives"]);
  type(explorer, "#lect -brouillon Compte rendu");
  assert.deepEqual(titles(explorer), []);
  assert.equal(explorer.hint.hidden, false);
  assert.equal(explorer.emptyTitle.textContent, "Aucune note n’est intitulée « Compte rendu »");
  press(explorer.input, "Enter");
  await sleep(60);
  let created = [...Zotero.rows.values()].find(row => row.note.includes("Compte rendu"));
  assert.equal(created.note, "<h1>Compte rendu</h1>\n<p></p>");
  assert.equal(selectedTitle(explorer), "Compte rendu");
  assert.equal(Zotero.errors.length, 0);
});

test("a note is copied as Markdown, with what the editor has not saved yet", async () => {
  let { explorer, Zotero } = await opened({
    notes: ["<h1>Carnet</h1><p>Un <strong>gras</strong> et un <a href=\"https://example.org\">lien</a>.</p><ul><li>un</li><li>deux</li></ul>"]
  });
  let item = menu(explorer, rows(explorer)[0]);
  assert.equal(item("copy").getAttribute("label"), "Copier en Markdown");
  await sleep(10);
  await command(item("copy"));
  assert.deepEqual(plain(Zotero.clipboard), ["# Carnet\n\nUn **gras** et un [lien](https://example.org).\n\n- un\n- deux"]);
  assert.equal(explorer.count.textContent, "Note copiée en Markdown");
  explorer.editor.frame.unsaved = "<h1>Carnet</h1><p>Phrase en cours</p>";
  await command(item("copy"));
  assert.equal(Zotero.clipboard[1], "# Carnet\n\nPhrase en cours");
  assert.equal(Zotero.saves, 0, "copying writes nothing");
  assert.equal(Zotero.errors.length, 0);
});

test("the Markdown of a note is converted to formatted text, and the conversion can be undone", async () => {
  let raw = "<div data-schema-version=\"9\"><p># Titre brut</p><p>- un</p><p>- deux **gras**</p></div>";
  let { explorer, Zotero, ids } = await opened({ notes: [raw, "<h1>Déjà en forme</h1><p>Rien à convertir.</p>"] });
  let item = menu(explorer, rowOf(explorer, "# Titre brut"));
  await sleep(10);
  assert.equal(item("convert").getAttribute("label"), "Convertir le Markdown en texte mis en forme");
  assert.equal(item("convert").disabled, false);
  await command(item("convert"));
  assert.equal(Zotero.rows.get(ids[0]).note, "<div data-schema-version=\"9\"><h1>Titre brut</h1><ul><li>un</li><li>deux <strong>gras</strong></li></ul></div>");
  assert.equal(explorer.count.textContent, "Markdown converti");
  assert.equal(selectedTitle(explorer), "Titre brut");
  assert.equal(Zotero.DB.transactions, 1);

  item = menu(explorer, rowOf(explorer, "Titre brut"));
  assert.equal(item("convert").getAttribute("label"), "Annuler la conversion du Markdown");
  await command(item("convert"));
  assert.equal(Zotero.rows.get(ids[0]).note, raw);
  assert.equal(explorer.count.textContent, "Conversion annulée");
  assert.equal(menu(explorer, rowOf(explorer, "# Titre brut"))("convert").getAttribute("label"), "Convertir le Markdown en texte mis en forme");

  // Once the converted note has been written in, its old text is no longer offered.
  await command(menu(explorer, rowOf(explorer, "# Titre brut"))("convert"));
  Zotero.editNote(ids[0], { note: Zotero.rows.get(ids[0]).note.replace("un", "un et demi") });
  await sleep(10);
  assert.equal(menu(explorer, rowOf(explorer, "Titre brut"))("convert").getAttribute("label"), "Convertir le Markdown en texte mis en forme");

  let saves = Zotero.saves;
  await command(menu(explorer, rowOf(explorer, "Déjà en forme"))("convert"));
  assert.equal(explorer.count.textContent, "Aucun Markdown à convertir");
  assert.equal(Zotero.saves, saves, "nothing is written when there is nothing to convert");
  assert.equal(Zotero.errors.length, 0);
});

test("a converted note that is deleted leaves nothing to undo behind", async () => {
  let { explorer, Zotero, ids } = await opened({ notes: ["<p># Brut</p><p>Texte.</p>", "<p>Autre</p>"] });
  await command(menu(explorer, rowOf(explorer, "# Brut"))("convert"));
  await sleep(10);
  assert.equal(explorer.conversions.has(ids[0]), true);
  Zotero.eraseNote(ids[0]);
  await sleep(10);
  assert.equal(explorer.conversions.size, 0);
});

test("the conversion starts from what the editor holds, and is refused in a read-only library", async () => {
  let { explorer, Zotero, ids } = await opened({ notes: ["<p>Texte enregistré</p>"] });
  let item = menu(explorer, rows(explorer)[0]);
  await sleep(10);
  explorer.editor.frame.unsaved = "<p>## Depuis l’éditeur</p>";
  await command(item("convert"));
  assert.equal(Zotero.rows.get(ids[0]).note, "<h2>Depuis l’éditeur</h2>");

  let group = await opened({ libraries: [USER, GROUP], prefs: { libraryID: 2 }, notes: [{ note: "<p># Brut</p>", libraryID: 2 }] });
  item = menu(group.explorer, rows(group.explorer)[0]);
  await sleep(10);
  assert.equal(item("convert").disabled, true);
  await command(item("convert"));
  assert.equal(group.Zotero.rows.get(group.ids[0]).note, "<p># Brut</p>");
  assert.equal(item("pin").getAttribute("label"), "Épingler en tête de liste", "pinning needs no write access");
  assert.equal(item("copy").disabled, false);
});

test("a main window that closes takes its tab with it without forgetting it", async () => {
  let { explorer, tabs, Zotero, window } = await opened({ notes: NOTES });
  // Zotero closes every tab of the window on its way out.
  tabs.close(explorer.tab.id);
  window.closed = true;
  await sleep(10);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);
});

test("a tab closed and reopened at once is still remembered as open", async () => {
  let { explorer, tabs, Zotero } = await opened({ notes: NOTES });
  tabs.close(explorer.tab.id);
  explorer.open();
  await sleep(10);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);
});

test("a window announced before its tab bar is drawn is set up once the bar is there", async () => {
  let { Zotero, windows, context, share } = bootstrap();
  await context.startup({ rootURI: "root/", version: "0.3.0" });
  share();
  let second = createWindow(Zotero);
  windows.push(second);
  let bar = second.document.getElementById("tab-bar-container"), drawn = bar.elements[0];
  drawn.remove();
  let loading = context.onMainWindowLoad({ window: second });
  await sleep(80);
  assert.equal(second.ZoteroNoteExplorer, undefined, "nothing is added to a window that is not ready");
  assert.equal(second.document.getElementById("znx-open"), null);
  bar.append(drawn);
  await loading;
  assert.notEqual(second.document.getElementById("znx-open"), null);

  // A window that closes while it is waited for is left alone.
  let third = createWindow(Zotero);
  third.document.getElementById("tab-bar-container").elements[0].remove();
  let waiting = context.onMainWindowLoad({ window: third });
  third.closed = true;
  await waiting;
  assert.equal(third.ZoteroNoteExplorer, undefined);
  assert.equal(Zotero.errors.length, 0);
});

// ---- Version 0.4 ---------------------------------------------------------------

async function start(context) {
  context.explorer.init();
  context.explorer.open();
  context.explorer.list.clientHeight = 600;
  await sleep(10);
  return context;
}
// Open the options menu and choose one of its items.
const choose = (explorer, group, value) => {
  explorer.optionsButton.dispatchEvent({ type: "click" });
  let selector = value === undefined ? `[data-group="${group}"]` : `[data-group="${group}"][data-value="${value}"]`;
  explorer.optionsMenu.querySelector(selector).dispatchEvent({ type: "command" });
};
const click = (explorer, title, init = {}) => rowOf(explorer, title).dispatchEvent({ type: "mousedown", button: 0, ...init });
const picked = explorer => plain(explorer.selectedIDs().map(id => explorer.store.notes.get(id).title));
const created = (Zotero, text) => [...Zotero.rows.values()].find(row => row.type === "note" && row.note.includes(text));

test("the notes attached to documents are listed on request, with their document", async () => {
  let context = setup({ notes: NOTES });
  let { Zotero, explorer } = context;
  let book = Zotero.addDocument("Atlas des Pyrénées");
  Zotero.addNote("<h1>Fiche de lecture</h1><p>Cols et vallées.</p>", { parentID: book, notify: false });
  Zotero.addNote("<p>Sans document nommé</p>", { parentID: Zotero.addDocument(""), notify: false });
  await start(context);
  assert.equal(titles(explorer).includes("Fiche de lecture"), false);
  type(explorer, "liste");
  await sleep(130);
  choose(explorer, "children");
  await sleep(10);
  assert.equal(Zotero.Prefs.get("noteExplorer.children"), true);
  assert.equal(selectedTitle(explorer), "Liste de courses", "the selected note is kept");
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  type(explorer, "");
  assert.equal(titles(explorer).length, 6);
  let row = rowOf(explorer, "Fiche de lecture");
  assert.equal(row.querySelector(".znx-parent").textContent, "Atlas des Pyrénées");
  assert.equal(row.querySelector(".znx-parent").hidden, false);
  assert.equal(rowOf(explorer, "Carnet de bord").querySelector(".znx-parent").hidden, true);
  assert.equal(rowOf(explorer, "Sans document nommé").querySelector(".znx-parent").textContent, "Document sans titre");
  // Found by the title of the document, which shows where.
  type(explorer, "pyrenees");
  assert.deepEqual(titles(explorer), ["Fiche de lecture"]);
  assert.deepEqual(rowOf(explorer, "Fiche de lecture").querySelector(".znx-parent").querySelectorAll("mark").map(mark => mark.textContent), ["Pyrénées"]);
  explorer.optionsButton.dispatchEvent({ type: "click" });
  assert.equal(explorer.optionsMenu.querySelector(`[data-group="children"]`).getAttribute("checked"), "true");
  type(explorer, "");
  choose(explorer, "children");
  await sleep(10);
  assert.equal(titles(explorer).length, 4);
  assert.equal(Zotero.Prefs.get("noteExplorer.children"), false);
  assert.equal(Zotero.errors.length, 0);
});

test("all libraries can be listed together, each note with the rights of its own", async () => {
  let { explorer, Zotero, ids } = await opened({
    libraries: [USER, GROUP],
    notes: [...NOTES, { note: "<h1>Note du groupe</h1><p>carnet partagé</p>", libraryID: 2 }]
  });
  assert.equal(titles(explorer).length, 4);
  type(explorer, "carnet");
  choose(explorer, "library", "all");
  await sleep(10);
  assert.equal(explorer.input.value, "carnet", "the search goes on, over more notes");
  assert.equal(explorer.count.textContent, "4 sur 5");
  assert.equal(Zotero.Prefs.get("noteExplorer.allLibraries"), true);
  explorer.optionsButton.dispatchEvent({ type: "click" });
  let checked = explorer.optionsMenu.querySelectorAll("menuitem").filter(item => item.getAttribute("data-group") === "library" && item.hasAttribute("checked"));
  assert.deepEqual(checked.map(item => item.getAttribute("label")), ["Toutes les bibliothèques"]);
  type(explorer, "");
  // A note of a library that is read-only cannot be changed; it can be pinned, here.
  let item = menu(explorer, rowOf(explorer, "Note du groupe"));
  await sleep(10);
  assert.equal(item("trash").disabled, true);
  assert.equal(item("convert").disabled, true);
  await command(item("pin"));
  assert.equal(titles(explorer)[0], "Note du groupe");
  assert.deepEqual(JSON.parse(Zotero.Prefs.get("noteExplorer.pins")), { 2: ["KEY" + ids[4]] });
  item = menu(explorer, rowOf(explorer, "Carnet de bord"));
  assert.equal(item("trash").disabled, false);
  // A new note goes to the library that was chosen last.
  type(explorer, "Toute neuve");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  assert.equal(created(Zotero, "Toute neuve").libraryID, 1);
  // Back to one library.
  choose(explorer, "library", "2");
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Note du groupe"]);
  assert.equal(Zotero.Prefs.get("noteExplorer.allLibraries"), false);
  assert.equal(Zotero.errors.length, 0);
});

test("the list can be limited to a collection, where new notes are then filed", async () => {
  let context = setup({ notes: [{ note: NOTES[0], collections: [10] }, { note: NOTES[1], collections: [11] }, NOTES[2], NOTES[3]] });
  let { Zotero, explorer, ids, tabs } = context;
  Zotero.addCollection(10, { name: "Voyages" });
  Zotero.addCollection(11, { name: "Mer", parentID: 10 });
  Zotero.addCollection(12, { name: "Cuisine" });
  await start(context);
  explorer.optionsButton.dispatchEvent({ type: "click" });
  let offered = () => explorer.optionsMenu.querySelectorAll("menuitem").filter(item => item.getAttribute("data-group") === "collection");
  assert.deepEqual(offered().map(item => item.getAttribute("label")), ["Toutes les collections", "Voyages", "Mer", "Cuisine"]);
  assert.equal(explorer.optionsMenu.querySelector("menu").getAttribute("label"), "Collection");

  choose(explorer, "collection", "10");
  assert.deepEqual(titles(explorer).sort(), ["Bibliographie à compléter", "Carnet de bord"], "the collection and those inside it");
  assert.equal(explorer.count.textContent, "2 notes");
  assert.equal(Zotero.Prefs.get("noteExplorer.collectionID"), 10);
  explorer.optionsButton.dispatchEvent({ type: "click" });
  assert.equal(explorer.optionsMenu.querySelector("menu").getAttribute("label"), "Collection : Voyages");
  assert.deepEqual(offered().filter(item => item.hasAttribute("checked")).map(item => item.getAttribute("label")), ["Voyages"]);
  type(explorer, "phare");
  assert.equal(explorer.count.textContent, "1 sur 2");

  type(explorer, "Escale");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  assert.deepEqual(plain(created(Zotero, "Escale").collections), [10]);
  assert.deepEqual(titles(explorer), ["Escale"]);
  // A note that leaves the collection leaves the list; one that enters it joins.
  type(explorer, "");
  Zotero.file(ids[0], 10, false);
  Zotero.file(ids[3], 11);
  await sleep(10);
  assert.deepEqual(titles(explorer).sort(), ["Bibliographie à compléter", "Escale", "Liste de courses"]);
  // A selected note that is not in the collection chosen does not stay selected.
  click(explorer, "Liste de courses");
  choose(explorer, "collection", "12");
  assert.deepEqual(titles(explorer), []);
  assert.equal(explorer.selectedID, null);
  choose(explorer, "collection", "0");
  assert.equal(titles(explorer).length, 5);
  assert.equal(Zotero.Prefs.get("noteExplorer.collectionID"), 0);

  // A collection that no longer exists is forgotten.
  Zotero.Prefs.set("noteExplorer.collectionID", 99);
  tabs.close(explorer.tab.id);
  explorer.open();
  explorer.list.clientHeight = 600;
  await sleep(10);
  assert.equal(titles(explorer).length, 5);
  assert.equal(Zotero.Prefs.get("noteExplorer.collectionID"), 0);
  assert.equal(Zotero.errors.length, 0);
});

test("a new note is given the tags that the search names in full", async () => {
  let { explorer, Zotero } = await opened({ notes: [{ note: NOTES[0], tags: ["lecture", "À lire"] }, NOTES[1]] });
  type(explorer, "#lecture #\"à lire\" Fiche neuve");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  let row = created(Zotero, "Fiche neuve");
  assert.equal(row.note, "<h1>Fiche neuve</h1>\n<p></p>");
  assert.deepEqual(plain(row.tags).sort(), ["lecture", "À lire"]);
  assert.deepEqual(titles(explorer), ["Fiche neuve"], "so the new note stays in the list");
  await sleep(150);
  // A tag that is only begun, or that does not exist, is not made up.
  type(explorer, "#lect #inconnu Autre fiche");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  assert.deepEqual(plain(created(Zotero, "Autre fiche").tags), []);
  assert.equal(Zotero.errors.length, 0);
});

test("when nothing matches as typed, close spellings are offered after a pause", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  type(explorer, "bibliografie");
  assert.deepEqual(titles(explorer), []);
  assert.equal(explorer.count.textContent, "0 sur 4");
  await sleep(220);
  assert.deepEqual(titles(explorer), ["Bibliographie à compléter"]);
  assert.equal(explorer.count.textContent, "≈ 1 sur 4");
  assert.deepEqual(rows(explorer)[0].querySelector(".znx-title").querySelectorAll("mark").map(mark => mark.textContent), ["Bibliographie"]);
  assert.equal(explorer.selectedID, null, "no note is opened on a guess");
  assert.equal(explorer.hint.hidden, false, "Enter still creates the note as typed");
  // ↓ goes to what was found.
  explorer.input.dispatchEvent(key("ArrowDown"));
  assert.equal(selectedTitle(explorer), "Bibliographie à compléter");
  type(explorer, "bibliographie");
  assert.equal(explorer.count.textContent, "1 sur 4");
  // Typing on before the pause is over cancels the guess.
  type(explorer, "bibliografie");
  type(explorer, "bibliografie zzz");
  await sleep(220);
  assert.deepEqual(titles(explorer), []);
  // Switched off in the preferences.
  Zotero.Prefs.set("noteExplorer.fuzzy", false);
  type(explorer, "bibliografie");
  await sleep(220);
  assert.deepEqual(titles(explorer), []);
  assert.equal(explorer.count.textContent, "0 sur 4");
  assert.equal(Zotero.errors.length, 0);
});

test("tags are offered while a #tag is typed; Tab or a click writes one out", async () => {
  let { explorer, Zotero, document } = await opened({
    notes: [{ note: NOTES[0], tags: ["lecture", "À lire"] }, { note: NOTES[1], tags: ["lecture", "relecture"] }, NOTES[2], NOTES[3]]
  });
  let chips = () => explorer.tagBar.elements.map(chip => chip.elements[0].textContent);
  assert.equal(explorer.tagBar.hidden, true);
  type(explorer, "carnet #le");
  assert.deepEqual(chips(), ["#lecture", "#relecture"]);
  assert.equal(explorer.tagBar.hidden, false);
  assert.equal(explorer.tagBar.elements[0].querySelector("kbd").textContent, "⇥", "Tab takes the first");
  let tab = key("Tab");
  explorer.input.dispatchEvent(tab);
  assert.equal(tab.defaultPrevented, true);
  assert.equal(explorer.input.value, "carnet #lecture ");
  assert.equal(explorer.tagBar.hidden, true);
  assert.deepEqual(titles(explorer).sort(), ["Bibliographie à compléter", "Carnet de bord"]);
  // A lone # offers the tags most used.
  type(explorer, "#");
  assert.deepEqual(chips(), ["#lecture", "#À lire", "#relecture"]);
  explorer.tagBar.elements[1].elements[0].dispatchEvent({ type: "mousedown", button: 0 });
  assert.equal(explorer.input.value, "#\"À lire\" ");
  assert.deepEqual(titles(explorer), ["Carnet de bord"]);
  assert.equal(document.activeElement === explorer.tagBar, false);
  // Nothing is offered for a word, nor once the field is left.
  type(explorer, "lect");
  assert.deepEqual(chips(), []);
  type(explorer, "#rel");
  assert.deepEqual(chips(), ["#relecture"]);
  explorer.input.dispatchEvent({ type: "blur" });
  assert.equal(explorer.tagBar.hidden, true);
  // Tags offered do not outlive the text they were offered for.
  explorer.input.focus();
  type(explorer, "#rel");
  assert.equal(explorer.tagBar.hidden, false);
  explorer.clearQuery();
  assert.equal(explorer.tagBar.hidden, true, "clearing the search takes the tags away");
  assert.deepEqual(chips(), []);
  type(explorer, "#");
  assert.equal(explorer.tagBar.hidden, false);
  assert.equal(titles(explorer).length, 4, "a lone # narrows nothing yet");
  assert.equal(explorer.hint.hidden, true, "and offers no note called #");
  explorer.input.dispatchEvent(key("Escape"));
  assert.equal(explorer.input.value, "");
  assert.equal(explorer.tagBar.hidden, true);
  // Without a tag being typed, Tab goes to the note as before.
  type(explorer, "liste");
  await sleep(130);
  explorer.input.dispatchEvent(key("Tab"));
  await sleep(20);
  assert.equal(document.activeElement, explorer.editor);
  assert.equal(Zotero.errors.length, 0);
});

test("several notes can be selected and handled together", async () => {
  let { explorer, Zotero, window } = await opened({ notes: NOTES });
  assert.deepEqual(titles(explorer), ["Liste de courses", "L’œuvre et son double", "Bibliographie à compléter", "Carnet de bord"]);
  click(explorer, "Liste de courses");
  click(explorer, "Bibliographie à compléter", { metaKey: true });
  assert.deepEqual(picked(explorer), ["Liste de courses", "Bibliographie à compléter"]);
  assert.equal(explorer.root.getAttribute("data-note"), "many");
  assert.equal(explorer.emptyTitle.textContent, "2 notes sélectionnées");
  assert.deepEqual(rows(explorer).filter(row => row.classList.contains("znx-selected")).length, 2);
  // Shift-click: from the note clicked last to this one.
  click(explorer, "Carnet de bord", { shiftKey: true });
  assert.deepEqual(picked(explorer), ["Bibliographie à compléter", "Carnet de bord"]);
  // Cmd-click on a selected note takes it out; one note left is shown again.
  click(explorer, "Carnet de bord", { metaKey: true });
  await sleep(10);
  assert.deepEqual(picked(explorer), ["Bibliographie à compléter"]);
  assert.equal(explorer.root.getAttribute("data-note"), "shown");
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  // Shift with the arrows, in the list.
  explorer.list.dispatchEvent(key("ArrowUp", { shiftKey: true }));
  explorer.list.dispatchEvent(key("ArrowUp", { shiftKey: true }));
  assert.deepEqual(picked(explorer), ["Liste de courses", "L’œuvre et son double", "Bibliographie à compléter"]);
  explorer.list.dispatchEvent(key("ArrowDown", { shiftKey: true }));
  assert.deepEqual(picked(explorer), ["L’œuvre et son double", "Bibliographie à compléter"]);
  // Cmd-A takes every note listed; Enter then opens none of them.
  let all = key("a", { metaKey: true });
  explorer.list.dispatchEvent(all);
  assert.equal(all.defaultPrevented, true);
  assert.equal(picked(explorer).length, 4);
  assert.equal(explorer.emptyTitle.textContent, "4 notes sélectionnées");
  explorer.list.dispatchEvent(key("Enter"));
  await sleep(10);
  assert.equal(explorer.editor.focused, 0);

  // A right click on one of them is about them all.
  let item = menu(explorer, rowOf(explorer, "Carnet de bord"));
  assert.equal(picked(explorer).length, 4);
  for (let action of ["window", "link", "backlinks"]) assert.equal(item(action).disabled, true, action);
  assert.equal(item("trash").disabled, false);
  await command(item("pin"));
  assert.equal(Object.values(JSON.parse(Zotero.Prefs.get("noteExplorer.pins")))[0].length, 4);
  item = menu(explorer, rowOf(explorer, "Carnet de bord"));
  assert.equal(item("pin").getAttribute("label"), "Ne plus épingler");
  await command(item("pin"));
  assert.equal(Zotero.Prefs.get("noteExplorer.pins"), "{}");
  await command(item("copy"));
  assert.equal(Zotero.clipboard.at(-1), [
    "# Liste de courses\n\nPain, café, carnet neuf.", "# L’œuvre et son double\n\nNotes de lecture.",
    "# Bibliographie à compléter\n\nRelire le chapitre sur les carnets.", "# Carnet de bord\n\nAu soir, le phare d’Eckmühl enfin visible."
  ].join("\n\n---\n\n") + "\n");
  assert.equal(explorer.count.textContent, "4 notes copiées en Markdown");
  await command(item("show"));
  assert.equal(window.ZoteroPane.selected.length, 4);

  // A right click on a note that is not selected is about that note alone.
  click(explorer, "Liste de courses");
  click(explorer, "Carnet de bord", { metaKey: true });
  menu(explorer, rowOf(explorer, "Bibliographie à compléter"));
  assert.deepEqual(picked(explorer), ["Bibliographie à compléter"]);
  // Typing a search selects afresh.
  click(explorer, "Liste de courses", { metaKey: true });
  type(explorer, "carnet de");
  assert.deepEqual(picked(explorer), ["Carnet de bord"]);
  type(explorer, "");

  // Delete moves all the selected notes to the trash, after one question.
  click(explorer, "Liste de courses");
  click(explorer, "Bibliographie à compléter", { metaKey: true });
  let asked = [];
  explorer.confirm = (title, text) => asked.push(text) > 0;
  explorer.list.dispatchEvent(key("Delete"));
  await sleep(10);
  assert.deepEqual(asked, ["Mettre ces 2 notes à la corbeille ?"]);
  assert.deepEqual(titles(explorer), ["L’œuvre et son double", "Carnet de bord"]);
  assert.equal(picked(explorer).length, 1);
  await sleep(10);
  assert.equal(explorer.root.getAttribute("data-note"), "shown");
  assert.equal(Zotero.errors.length, 0);
});

test("a note that goes while several are selected leaves the others selected", async () => {
  let { explorer, Zotero, ids } = await opened({ notes: NOTES });
  click(explorer, "Liste de courses");
  click(explorer, "Carnet de bord", { metaKey: true });
  click(explorer, "Bibliographie à compléter", { metaKey: true });
  Zotero.eraseNote(ids[0]);
  await sleep(10);
  assert.deepEqual(picked(explorer), ["Liste de courses", "Bibliographie à compléter"]);
  assert.equal(explorer.emptyTitle.textContent, "2 notes sélectionnées");
  Zotero.eraseNote(ids[3]);
  await sleep(20);
  assert.deepEqual(picked(explorer), ["Bibliographie à compléter"]);
  assert.equal(explorer.root.getAttribute("data-note"), "shown");
  assert.equal(Zotero.errors.length, 0);
});

test("notes are exported as Markdown files, and no file is replaced", async () => {
  let { explorer, Zotero, ids } = await opened({
    notes: ["<h1>Carnet: bord/mer?</h1><p>Un <strong>gras</strong>.</p>", "<h1>Carnet: bord/mer?</h1><p>Homonyme.</p>", "<p></p>", "<h1>...Fin.</h1>"]
  });
  Zotero.files.set("/dossier/Carnet bord mer.md", { text: "déjà là" });
  let asked = [];
  explorer.pickFolder = async title => {
    asked.push(title);
    return "/dossier";
  };
  explorer.input.dispatchEvent(key("ArrowDown"));
  explorer.list.dispatchEvent(key("a", { metaKey: true }));
  await command(menu(explorer, rows(explorer)[0])("export"));
  assert.deepEqual(asked, ["Dossier où écrire les fichiers Markdown"]);
  let written = [...Zotero.files.keys()].filter(name => name.startsWith("/dossier/")).sort();
  assert.deepEqual(written, [
    "/dossier/Carnet bord mer 2.md", "/dossier/Carnet bord mer 3.md", "/dossier/Carnet bord mer.md", "/dossier/Fin.md", "/dossier/Note sans titre.md"
  ]);
  assert.equal(Zotero.files.get("/dossier/Carnet bord mer.md").text, "déjà là", "the file that was there is left alone");
  // In list order: the note changed last comes first.
  assert.equal(Zotero.files.get("/dossier/Carnet bord mer 2.md").text, "# Carnet: bord/mer?\n\nHomonyme.");
  assert.equal(Zotero.files.get("/dossier/Carnet bord mer 3.md").text, "# Carnet: bord/mer?\n\nUn **gras**.");
  assert.equal(Zotero.files.get("/dossier/Carnet bord mer 3.md").modified, explorer.store.notes.get(ids[0]).modified);
  assert.equal(explorer.count.textContent, "4 notes exportées");
  // One note, from the options menu, with what the editor has not saved yet.
  type(explorer, "fin");
  await sleep(130);
  explorer.editor.frame.unsaved = "<h1>...Fin.</h1><p>Dernière ligne.</p>";
  choose(explorer, "export");
  await sleep(10);
  assert.equal(Zotero.files.get("/dossier/Fin 2.md").text, "# ...Fin.\n\nDernière ligne.");
  assert.equal(explorer.count.textContent, "1 note exportée");
  // No folder chosen: nothing happens. A disk that refuses: said, and logged.
  let count = Zotero.files.size;
  explorer.pickFolder = async () => null;
  choose(explorer, "export");
  await sleep(10);
  assert.equal(Zotero.files.size, count);
  explorer.pickFolder = async () => "/plein";
  Zotero.failWrites = true;
  choose(explorer, "export");
  await sleep(10);
  assert.equal(explorer.count.textContent, "L’export a échoué");
  assert.equal(Zotero.errors.length, 1);
});

test("file names made from titles hold nothing a file system refuses", () => {
  let { scope } = setup();
  let name = scope.NoteExplorer.fileName;
  assert.equal(name("Carnet: bord/mer?"), "Carnet bord mer");
  assert.equal(name("  a\\b*c\"d<e>f|g\u0000h\ti  "), "a b c d e f g h i");
  assert.equal(name("...caché"), "caché");
  assert.equal(name("Fin. . ."), "Fin");
  assert.equal(name(""), "note");
  assert.equal(name("???"), "note");
  assert.equal(name("CON"), "note");
  assert.equal(name("e\u0301te\u0301"), "été", "composed, as file systems compare names");
  assert.equal(Array.from(name("😀".repeat(200))).length, 50, "cut between characters, not inside one, at 200 bytes");
  assert.equal(name(null), "note");
});

test("a conversion can still be undone after Zotero was restarted", async () => {
  let raw = "<p># Titre brut</p><p>- un</p>";
  let first = await opened({ notes: [raw, "<p>## Autre</p>"] });
  let { Zotero, ids } = first;
  await command(menu(first.explorer, rowOf(first.explorer, "# Titre brut"))("convert"));
  await sleep(10);
  let stored = () => JSON.parse(Zotero.files.get("/profile/note-explorer-conversions.json").text).conversions;
  assert.equal(stored().length, 1);
  assert.equal(stored()[0].before, raw);
  assert.equal(stored()[0].key, "KEY" + ids[0]);
  assert.equal(stored()[0].libraryID, 1);

  // A new session: the plugin is loaded again over the same profile and library.
  let window = createWindow(Zotero), scope = loadPlugin(Zotero);
  let explorer = new scope.NoteExplorer(window, "jar:file:///plugin.xpi!/", "0.4.0");
  await start({ explorer });
  await sleep(10);
  assert.equal(explorer.conversions.size, 1);
  let item = menu(explorer, rowOf(explorer, "Titre brut"));
  await sleep(10);
  assert.equal(item("convert").getAttribute("label"), "Annuler la conversion du Markdown");
  await command(item("convert"));
  assert.equal(Zotero.rows.get(ids[0]).note, raw);
  await sleep(10);
  assert.equal(stored().length, 0);
  // Several notes at once, then one of them deleted for good: its text is not kept.
  explorer.input.dispatchEvent(key("ArrowDown"));
  explorer.list.dispatchEvent(key("a", { metaKey: true }));
  await command(menu(explorer, rows(explorer)[0])("convert"));
  await sleep(10);
  assert.equal(explorer.count.textContent, "Markdown converti dans 2 notes");
  assert.equal(stored().length, 2);
  Zotero.eraseNote(ids[1]);
  await sleep(20);
  assert.deepEqual(stored().map(entry => entry.key), ["KEY" + ids[0]]);
  // A damaged file is no reason to fail.
  Zotero.files.set("/profile/note-explorer-conversions.json", { text: "{pas du json" });
  let third = loadPlugin(Zotero);
  await third.NoteExplorer.loadHistory();
  assert.equal(third.NoteExplorer.history.entries.size, 0);
});

test("[[links]] between notes are followed, copied and traced back", async () => {
  let { explorer, Zotero } = await opened({
    notes: ["<h1>Carnet de bord</h1><p>Voir [[Liste de courses]] et [[Note à écrire]].</p>", NOTES[3], NOTES[1]]
  });
  explorer.followLink("Liste de courses");
  assert.equal(explorer.input.value, "Liste de courses");
  assert.equal(selectedTitle(explorer), "Liste de courses");
  await sleep(10);
  assert.equal(explorer.editor.item.id, explorer.selectedID, "shown at once");
  // A link to a note that does not exist yet offers to create it.
  explorer.followLink("Note à écrire");
  assert.equal(explorer.selectedID, null);
  assert.equal(explorer.hint.hidden, false);
  type(explorer, "");
  let item = menu(explorer, rowOf(explorer, "Liste de courses"));
  assert.equal(item("link").getAttribute("label"), "Copier le lien [[…]] vers cette note");
  await command(item("link"));
  assert.equal(Zotero.clipboard.at(-1), "[[Liste de courses]]");
  assert.equal(explorer.count.textContent, "Lien copié");
  await command(item("backlinks"));
  assert.equal(explorer.input.value, "\"[[Liste de courses]]\"");
  assert.deepEqual(titles(explorer), ["Carnet de bord"]);

  // In the note: Cmd-click on a link follows it, a plain click does not.
  let frame = explorer.editor.frame;
  frame.setBlocks([["Voir [[Liste de ", "courses]] et la suite."]]);
  explorer.input.dispatchEvent(key("ArrowDown"));
  await sleep(400);
  let follow = init => {
    let event = { button: 0, clientX: 5, clientY: 5, preventDefault() { this.prevented = true; }, stopPropagation() {}, ...init };
    frame.listeners.get("click")(event);
    return !!event.prevented;
  };
  frame.caretAt = [frame.nodes[1], 3];
  assert.equal(follow({}), false);
  assert.equal(follow({ metaKey: true }), true);
  assert.equal(explorer.input.value, "Liste de courses");
  frame.caretAt = [frame.nodes[1], 15];
  assert.equal(follow({ metaKey: true }), false, "not on a link");
  assert.equal(Zotero.errors.length, 0);
});

test("the words searched for are marked in the open note, and its [[links]] shown", async () => {
  let { explorer, Zotero, window, tabs } = await opened({ notes: NOTES });
  let frame = explorer.editor.frame;
  frame.setBlocks([["Carnet de bord"], ["Au soir, le ", "pha", "re d’Eckmühl enfin visible. Voir [[Liste de courses]]."]]);
  frame.matchTop = 900;
  type(explorer, "carnet phare");
  explorer.input.dispatchEvent(key("ArrowDown"));
  await sleep(450);
  assert.deepEqual(frame.marks.get("znx-match"), ["Carnet", "phare"], "a word is found across the pieces of a block");
  assert.deepEqual(frame.marks.get("znx-link"), ["[[Liste de courses]]"]);
  assert.equal(frame.scrolled, 1, "the first match is brought into view");
  assert.equal(frame.sheets.length, 2, "the sheet of the marks, and the one of the page");
  // The search changes: the marks follow, without moving the note again.
  type(explorer, "carnet");
  await sleep(300);
  assert.deepEqual(frame.marks.get("znx-match"), ["Carnet"]);
  assert.equal(frame.scrolled, 1);
  // The text of the note changes: it is marked again.
  frame.setBlocks([["Carnet et carnets"]]);
  window.mutationObservers.at(-1).callback();
  await sleep(300);
  assert.deepEqual(frame.marks.get("znx-match"), ["Carnet", "carnet"]);
  assert.equal(frame.marks.has("znx-link"), false);
  // Switched off in the preferences: the links stay, the words are not marked.
  frame.setBlocks([["Carnet [[Autre]]"]]);
  Zotero.Prefs.set("noteExplorer.highlight", false);
  await sleep(50);
  assert.equal(frame.marks.has("znx-match"), false);
  assert.deepEqual(frame.marks.get("znx-link"), ["[[Autre]]"]);
  Zotero.Prefs.set("noteExplorer.highlight", true);
  await sleep(50);
  assert.deepEqual(frame.marks.get("znx-match"), ["Carnet"]);
  // No search: nothing is marked.
  type(explorer, "");
  explorer.input.dispatchEvent(key("ArrowDown"));
  await sleep(450);
  assert.equal(frame.marks.has("znx-match"), false);
  // Closing the tab leaves nothing in the editor.
  tabs.close(explorer.tab.id);
  assert.equal(frame.marks.size, 0);
  assert.equal(frame.sheets.length, 0);
  assert.equal(frame.listeners.size, 0);
  assert.equal(window.mutationObservers.at(-1).observing, false);
  assert.equal(Zotero.errors.length, 0);
});

test("a note too long to be marked quickly is left unmarked", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  let frame = explorer.editor.frame;
  frame.setBlocks(Array.from({ length: 700 }, () => ["carnet ".repeat(150)]));
  type(explorer, "carnet");
  explorer.input.dispatchEvent(key("ArrowDown"));
  await sleep(450);
  assert.equal(frame.marks.has("znx-match"), false);
  assert.equal(Zotero.errors.length, 0);
});

test("with a pin tag, pins are written on the notes and follow the sync", async () => {
  let { explorer, Zotero, ids } = await opened({
    libraries: [USER, GROUP], prefs: { pinTag: "épinglée", allLibraries: true },
    notes: [NOTES[0], { note: NOTES[1], tags: ["épinglée"] }, NOTES[2], { note: "<h1>Note du groupe</h1>", libraryID: 2 }]
  });
  // Tagged on another computer: pinned here.
  assert.equal(titles(explorer)[0], "Bibliographie à compléter");
  assert.equal(rowOf(explorer, "Bibliographie à compléter").classList.contains("znx-pinned"), true);
  let before = Zotero.rows.get(ids[0]).modified;
  await command(menu(explorer, rowOf(explorer, "Carnet de bord"))("pin"));
  assert.deepEqual(plain(Zotero.rows.get(ids[0]).tags), ["épinglée"]);
  assert.equal(Zotero.rows.get(ids[0]).modified, before, "pinning does not date the note");
  assert.deepEqual(titles(explorer).slice(0, 2).sort(), ["Bibliographie à compléter", "Carnet de bord"]);
  assert.equal(Zotero.Prefs.get("noteExplorer.pins"), "{}");
  let item = menu(explorer, rowOf(explorer, "Bibliographie à compléter"));
  assert.equal(item("pin").getAttribute("label"), "Ne plus épingler");
  await command(item("pin"));
  assert.deepEqual(plain(Zotero.rows.get(ids[1]).tags), []);
  assert.equal(rowOf(explorer, "Bibliographie à compléter").classList.contains("znx-pinned"), false);
  // In a library that cannot be written to, the pin stays on this computer.
  await command(menu(explorer, rowOf(explorer, "Note du groupe"))("pin"));
  assert.deepEqual(plain(Zotero.rows.get(ids[3]).tags), []);
  assert.deepEqual(JSON.parse(Zotero.Prefs.get("noteExplorer.pins")), { 2: ["KEY" + ids[3]] });
  assert.deepEqual(titles(explorer).slice(0, 2).sort(), ["Carnet de bord", "Note du groupe"]);
  // The tag is changed in the preferences: the list follows.
  Zotero.Prefs.set("noteExplorer.pinTag", "");
  assert.equal(titles(explorer)[0], "Note du groupe");
  assert.equal(rowOf(explorer, "Carnet de bord").classList.contains("znx-pinned"), false);
  assert.equal(Zotero.errors.length, 0);
});

test("settings changed in the preferences, or in another window, apply at once", async () => {
  let context = setup({ notes: NOTES });
  let { Zotero, explorer, document } = context;
  Zotero.addNote("<h1>Fiche de lecture</h1>", { parentID: Zotero.addDocument("Atlas"), notify: false });
  Zotero.addNote("<h1>Note du groupe</h1>", { libraryID: 2, notify: false });
  await start(context);
  assert.equal(titles(explorer).length, 4);
  Zotero.Prefs.set("noteExplorer.children", true);
  await sleep(10);
  assert.equal(titles(explorer).length, 5);
  Zotero.Prefs.set("noteExplorer.shortcutKey", "k");
  assert.equal(document.getElementById("znx-key-open").getAttribute("key"), "K");
  assert.equal(document.getElementById("znx-open").getAttribute("tooltiptext"), "Explorateur de notes (⇧⌘K)");
  assert.equal(document.documentElement.querySelectorAll("#znx-keyset").length, 1);
  Zotero.Prefs.set("noteExplorer.shortcutKey", "");
  assert.equal(document.getElementById("znx-key-open").getAttribute("key"), "E", "an empty setting is the default letter");
  explorer.destroy();
  assert.equal(Zotero.Prefs.watchers.size, 0);
  Zotero.Prefs.set("noteExplorer.children", false);
  assert.equal(Zotero.errors.length, 0);
});

test("an editor that Zotero does not provide leaves no half-made tab behind", async () => {
  let { explorer, Zotero, document, tabs } = setup({ notes: NOTES });
  let make = document.createXULElement;
  document.createXULElement = tag => (tag === "note-editor" ? new FakeNode(document, tag) : make(tag));
  explorer.init();
  explorer.open();
  assert.equal(explorer.tab, null);
  assert.deepEqual(tabs._tabs.map(tab => tab.type), ["library"]);
  assert.equal(Zotero.errors.length, 1);
  assert.match(String(Zotero.errors[0].message), /<note-editor>/);
  let { scope } = setup();
  assert.deepEqual(plain(scope.NoteExplorer.missing({ document: { getElementById: () => null } })), ["Zotero_Tabs", "#zotero-tabs-toolbar"]);
});

test("the package holds the preferences pane, in both languages, and names its update", () => {
  let build = fs.readFileSync(path.join(ROOT, "scripts", "build.py"), "utf8");
  let pane = fs.readFileSync(path.join(ROOT, "prefs.xhtml"), "utf8");
  let defaults = fs.readFileSync(path.join(ROOT, "prefs.js"), "utf8");
  let keys = file => [...fs.readFileSync(path.join(ROOT, file), "utf8").matchAll(/^([\w-]+) =/gm)].map(match => match[1]).sort();
  let english = keys("locale/en-US/note-explorer.ftl"), french = keys("locale/fr-FR/note-explorer.ftl");
  assert.deepEqual(french, english);
  let used = [...pane.matchAll(/data-l10n-id="([\w-]+)"/g)].map(match => match[1]).sort();
  assert.deepEqual(used, english, "every text of the pane is defined, and nothing else");
  for (let [, name] of pane.matchAll(/preference="([\w.]+)"/g)) assert.ok(defaults.includes(`pref("${name}"`), name);
  for (let file of ["prefs.xhtml", "highlight.js", "locale/en-US/note-explorer.ftl", "locale/fr-FR/note-explorer.ftl"]) {
    assert.ok(build.includes(`"${file}"`), file);
  }
  assert.ok(fs.readFileSync(path.join(ROOT, "bootstrap.js"), "utf8").includes(`rootURI + "prefs.xhtml"`));
  let manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.applications.zotero.update_url, "https://github.com/theochass/ZotNV/releases/latest/download/updates.json");
  let source = fs.readFileSync(path.join(ROOT, "explorer.js"), "utf8");
  for (let name of source.match(/static LIVE_PREFS = \[([^\]]+)\]/)[1].match(/\w+/g)) {
    assert.ok(defaults.includes(`noteExplorer.${name}"`), name);
  }
});

test("on request, images written in Markdown are fetched and kept with the note", async () => {
  let raw = "<p># Vues</p><p>![Le phare](https://example.org/phare.png) et ![perdue](https://example.org/absente.png) puis ![page](https://example.org/page.html)</p>";
  let { explorer, Zotero, ids } = await opened({ notes: [raw], prefs: { convertImages: true } });
  Zotero.web.set("https://example.org/phare.png", "image/png");
  Zotero.web.set("https://example.org/page.html", "text/html");
  await command(menu(explorer, rows(explorer)[0])("convert"));
  await sleep(20);
  let [image] = Zotero.Attachments.embedded;
  assert.equal(Zotero.Attachments.embedded.length, 1, "only what is an image is kept");
  assert.equal(Zotero.rows.get(image).parentID, ids[0]);
  // The image that was fetched is shown from the note's own copy; the others stay as written.
  assert.equal(Zotero.rows.get(ids[0]).note, `<h1>Vues</h1><p><img alt="Le phare" data-attachment-key="IMG${image}"> et `
    + "![perdue](https://example.org/absente.png) puis ![page](https://example.org/page.html)</p>");
  assert.equal(explorer.count.textContent, "Markdown converti");
  assert.equal(Zotero.errors.length, 0, "an address that does not answer is no error");
  // Undone like any conversion.
  let item = menu(explorer, rows(explorer)[0]);
  await sleep(10);
  assert.equal(item("convert").getAttribute("label"), "Annuler la conversion du Markdown");
  await command(item("convert"));
  assert.equal(Zotero.rows.get(ids[0]).note, raw);

  // Without the setting, nothing is fetched and images stay as written.
  Zotero.Prefs.set("noteExplorer.convertImages", false);
  Zotero.HTTP.requests.length = 0;
  await command(menu(explorer, rows(explorer)[0])("convert"));
  await sleep(20);
  assert.equal(Zotero.HTTP.requests.length, 0);
  assert.equal(Zotero.rows.get(ids[0]).note, "<h1>Vues</h1><p>![Le phare](https://example.org/phare.png) et "
    + "![perdue](https://example.org/absente.png) puis ![page](https://example.org/page.html)</p>");
});

test("a note that holds nothing but an image that cannot be fetched is left as it is", async () => {
  let raw = "<p>![perdue](https://example.org/absente.png)</p>";
  let { explorer, Zotero, ids } = await opened({ notes: [raw], prefs: { convertImages: true } });
  let saves = Zotero.saves;
  await command(menu(explorer, rows(explorer)[0])("convert"));
  await sleep(20);
  assert.equal(Zotero.rows.get(ids[0]).note, raw);
  assert.equal(Zotero.saves, saves);
  assert.equal(explorer.count.textContent, "Aucun Markdown à convertir");
  assert.equal(explorer.conversions.size, 0);
  // In a library whose files cannot be written, nothing is even asked of the web.
  Zotero.Libraries.get(1).filesEditable = false;
  Zotero.web.set("https://example.org/absente.png", "image/png");
  Zotero.HTTP.requests.length = 0;
  await command(menu(explorer, rows(explorer)[0])("convert"));
  await sleep(20);
  assert.equal(Zotero.HTTP.requests.length, 0);
  assert.equal(Zotero.rows.get(ids[0]).note, raw);
  assert.equal(Zotero.errors.length, 0);
});

test("images fetched for a note that changed meanwhile are not left behind", async () => {
  let raw = "<p># Vue</p><p>![Le phare](https://example.org/phare.png)</p>";
  let { explorer, Zotero, ids } = await opened({ notes: [raw], prefs: { convertImages: true } });
  Zotero.web.set("https://example.org/phare.png", "image/png");
  let request = Zotero.HTTP.request.bind(Zotero.HTTP);
  // While the image is on its way, the note is saved from elsewhere.
  Zotero.HTTP.request = async (...args) => {
    Zotero.editNote(ids[0], { note: "<p># Vue changée</p>" });
    return request(...args);
  };
  await command(menu(explorer, rows(explorer)[0])("convert"));
  await sleep(30);
  assert.equal(Zotero.rows.get(ids[0]).note, "<p># Vue changée</p>", "what was written meanwhile is not overwritten");
  assert.equal(Zotero.Attachments.embedded.length, 1);
  assert.equal(Zotero.rows.has(Zotero.Attachments.embedded[0]), false, "the image fetched for nothing is deleted");
  assert.equal(explorer.conversions.size, 0);
  assert.equal(Zotero.errors.length, 0);
});

test("the plugin has an icon, in the two sizes Zotero asks for", () => {
  let manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  let build = fs.readFileSync(path.join(ROOT, "scripts", "build.py"), "utf8");
  assert.deepEqual(manifest.icons, { 48: "icons/icon-48.png", 96: "icons/icon-96.png" });
  for (let [size, file] of Object.entries(manifest.icons)) {
    assert.ok(build.includes(`"${file}"`), file);
    // A PNG file says its width and height right after its signature.
    let bytes = fs.readFileSync(path.join(ROOT, file));
    assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG", file);
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [Number(size), Number(size)], file);
  }
  // The drawing they are made from, which the README shows.
  let drawing = fs.readFileSync(path.join(ROOT, "icons", "icon.svg"), "utf8");
  assert.match(drawing, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 96 96"/);
  assert.equal(/<script|href=|url\((?!#)/.test(drawing), false, "the drawing stands alone");
});

// ---- The dates of the list ----------------------------------------------------

test("the dates can be left out of the list, from the menu or from the preferences", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  let dates = () => rows(explorer).map(row => row._date.textContent);
  assert.equal(explorer.root.getAttribute("data-dates"), "true");
  assert.ok(dates().length > 1 && dates().every(text => text.length > 0), "each note has its date at first");
  explorer.optionsButton.dispatchEvent({ type: "click" });
  let entry = explorer.optionsMenu.querySelector('[data-group="dates"]');
  assert.deepEqual([entry.getAttribute("label"), entry.getAttribute("type"), entry.getAttribute("checked")], ["Afficher les dates", "checkbox", "true"]);
  entry.dispatchEvent({ type: "command" });
  await sleep(10);
  assert.equal(explorer.root.getAttribute("data-dates"), "false");
  assert.ok(dates().every(text => text === ""), "no line holds a date any more");
  assert.equal(Zotero.Prefs.get("noteExplorer.dates"), false);
  explorer.optionsButton.dispatchEvent({ type: "click" });
  assert.equal(explorer.optionsMenu.querySelector('[data-group="dates"]').hasAttribute("checked"), false);
  // Changed in another window, or in the preferences: it applies at once.
  Zotero.Prefs.set("noteExplorer.dates", true);
  await sleep(10);
  assert.equal(explorer.root.getAttribute("data-dates"), "true");
  assert.ok(dates().every(text => text.length > 0));
  // A rule of the sheet takes the dates away; the list keeps its columns.
  let css = fs.readFileSync(path.join(ROOT, "explorer.css"), "utf8");
  assert.match(css, /#znx-root\[data-dates="false"\] \.znx-date \{\s*display: none;/);
  assert.match(fs.readFileSync(path.join(ROOT, "prefs.js"), "utf8"), /noteExplorer\.dates", true\)/);
});

test("an explorer that starts with the dates left out shows none", async () => {
  let { explorer } = await opened({ notes: NOTES, prefs: { dates: false } });
  assert.equal(explorer.root.getAttribute("data-dates"), "false");
  assert.ok(rows(explorer).every(row => row._date.textContent === ""));
});

// ---- A window of its own ------------------------------------------------------

// The plugin started in a main window with two notes, its tab open and its notes read.
async function started(prefs = {}, options = {}) {
  let app = bootstrap(options);
  for (let [name, value] of Object.entries(prefs)) app.Zotero.Prefs.set("noteExplorer." + name, value);
  app.ids = ["<h1>Phare d'Eckmühl</h1><p>houle</p>", "<h1>Balise du chenal</h1><p>quatre secondes</p>"].map(note => app.Zotero.addNote(note, { notify: false }));
  await app.context.startup({ rootURI: "root/", version: "0.1.0" });
  app.share();
  app.main = app.windows[0];
  app.explorer = app.main.ZoteroNoteExplorer;
  app.Explorer = app.explorer.constructor;
  return app;
}

async function read(explorer) {
  explorer.list.clientHeight = 600;
  await sleep(10);
  for (let end = Date.now() + 2000; Date.now() < end && explorer.store && !explorer.store.loaded; ) await sleep(5);
  await sleep(10);
}

const lastEntry = explorer => {
  explorer.optionsButton.dispatchEvent({ type: "click" });
  return explorer.optionsMenu.querySelectorAll("menuitem").at(-1);
};

test("the explorer leaves its tab for a window of its own, and comes back with its search and its note", async () => {
  let { Zotero, Services, main, explorer, Explorer, context, ids, chrome } = await started();
  // (Read as text: the lists were made by the plugin, in its own scope.)
  assert.equal(JSON.stringify(chrome.map(handle => [handle.manifest, handle.entries])), JSON.stringify([["root/manifest.json", [["content", "zotnv", "content/"]]]]),
    "the window's address is registered when the plugin starts");
  explorer.open();
  await read(explorer);
  type(explorer, "balise");
  await sleep(120);
  assert.equal(explorer.selectedID, ids[1]);

  let out = lastEntry(explorer);
  assert.deepEqual([out.getAttribute("label"), out.getAttribute("data-group")], ["Sortir dans une fenêtre", "window"]);
  out.dispatchEvent({ type: "command" });
  await sleep(10);
  assert.equal(explorer.tab, null, "the tab is gone");
  assert.deepEqual(main.Zotero_Tabs._tabs.map(tab => tab.type), ["library"]);
  assert.equal(Services.ww.opened.length, 1);
  let asked = Services.ww.opened[0];
  assert.deepEqual([asked.url, asked.name, asked.features], ["chrome://zotnv/content/notes.xhtml", "zotnv-notes", "chrome,resizable,centerscreen,dialog=no"]);
  assert.deepEqual([Zotero.Prefs.get("noteExplorer.tabOpen"), Zotero.Prefs.get("noteExplorer.windowOpen")], [false, true]);

  // The window has loaded: the plugin puts an explorer in it.
  let notes = Services.ww.load(), outside = notes.ZoteroNoteExplorer;
  assert.ok(outside && outside.detached && Explorer.out.controller === outside);
  await read(outside);
  assert.equal(notes.document.title, "Notes");
  assert.equal(notes.document.getElementById("znx-host").querySelector("#znx-root"), outside.root);
  assert.equal(notes.document.getElementById("znx-open"), null, "no button, menu or shortcut is added to it");
  assert.deepEqual([outside.input.value, [...outside.results].map(entry => entry.title), outside.selectedID, outside.editor.item?.id],
    ["balise", ["Balise du chenal"], ids[1], ids[1]], "the search and the note came along");

  // From the main window, the button and the shortcut bring it forward.
  explorer.open();
  assert.deepEqual([explorer.tab, Services.ww.opened.length, notes.focused], [null, 1, 1]);
  // A note is shown in the library of the main window.
  await outside.onRowCommand("show");
  assert.deepEqual([[...main.ZoteroPane.selected], main.Zotero_Tabs.selectedID, main.focused], [[ids[1]], "zotero-pane", 1]);
  // A setting changed anywhere reaches it.
  Zotero.Prefs.set("noteExplorer.dates", false);
  assert.equal(outside.root.getAttribute("data-dates"), "false");

  // And back.
  let back = lastEntry(outside);
  assert.deepEqual([back.getAttribute("label"), back.getAttribute("data-group")], ["Remettre dans un onglet", "window"]);
  back.dispatchEvent({ type: "command" });
  await sleep(10);
  assert.deepEqual([notes.closed, Explorer.out, outside.dead, outside.editor.destroyed], [true, null, true, 1]);
  assert.ok(explorer.tab, "the tab is back");
  await read(explorer);
  assert.deepEqual([explorer.input.value, explorer.selectedID, explorer.editor.item?.id, main.Zotero_Tabs.selectedID === explorer.tab.id], ["balise", ids[1], ids[1], true]);
  assert.deepEqual([Zotero.Prefs.get("noteExplorer.tabOpen"), Zotero.Prefs.get("noteExplorer.windowOpen")], [true, false]);
  assert.equal(main.focused, 2);

  context.shutdown({}, 4);
  assert.equal(Zotero.Notifier.count, 0);
  assert.equal(Zotero.Prefs.watchers.size, 0, "no setting is watched any more");
  assert.equal(Zotero.errors.length, 0);
});

test("what was being written is handed over before the explorer moves, and only then", async () => {
  let { Zotero, Services, main, explorer, ids } = await started();
  explorer.open();
  await read(explorer);
  explorer.select(ids[0], { now: true });
  await sleep(10);
  let order = [], close = main.Zotero_Tabs.close;
  main.Zotero_Tabs.close = function (id) { order.push("tab closed"); return close.call(this, id); };
  // Nothing unsaved: the editor is not asked to save, and the move is immediate.
  await explorer.toWindow();
  assert.deepEqual([order, explorer.editor?.saves], [["tab closed"], undefined]);
  let outside = Services.ww.load().ZoteroNoteExplorer;
  await read(outside);
  // Text typed and not saved yet: saved first, Zotero told, and then the window goes.
  outside.editor.frame.unsaved = "<p>neuf</p>";
  outside.editor.onSave = () => {
    order.push("saved");
    outside.editor.frame.unsaved = null;
    setTimeout(() => { order.push("told"); Zotero.Notifier.trigger("modify", "item", [ids[0]]); }, 5);
  };
  let unload = Services.ww.opened[0].window.onunload;
  Services.ww.opened[0].window.onunload = () => { order.push("window closed"); unload(); };
  let moving = outside.toTab(), again = outside.toTab();
  await Promise.all([moving, again]);
  assert.deepEqual(order, ["tab closed", "saved", "told", "window closed"], "asked twice, done once, in this order");
  assert.ok(explorer.tab);
  await read(explorer);
  assert.equal(explorer.selectedID, ids[0]);
  assert.equal(Zotero.Notifier.count, 2, "only the tabs and the notes are still listened to");
  assert.equal(Zotero.errors.length, 0);
});

test("a window closed by its reader stays closed; closed by Zotero quitting or the plugin stopping, it comes back", async () => {
  let { Zotero, Services, main, explorer, Explorer, context, topics, chrome } = await started();
  let windowOpen = () => Zotero.Prefs.get("noteExplorer.windowOpen");
  explorer.open();
  await read(explorer);
  await explorer.toWindow();
  let notes = Services.ww.load(), outside = notes.ZoteroNoteExplorer;
  await read(outside);
  notes.close();
  assert.deepEqual([windowOpen(), Explorer.out, outside.dead, outside.editor.destroyed, explorer.tab], [false, null, true, 1, null],
    "closed by its reader: nothing is left to restore, and what was written was handed over");
  // The explorer opens in its tab again.
  explorer.open();
  assert.ok(explorer.tab);
  await read(explorer);

  // Zotero quits: every window is closed, and this one is to come back.
  await explorer.toWindow();
  notes = Services.ww.load();
  await read(notes.ZoteroNoteExplorer);
  assert.ok(topics.has("quit-application-granted"));
  topics.get("quit-application-granted").observe();
  notes.close();
  assert.equal(windowOpen(), true);
  context.shutdown({}, 2);
  assert.equal(windowOpen(), true);

  // The next start: the window, and no tab; a second main window calls nothing forward.
  let next = await started({ windowOpen: true });
  assert.equal(next.Services.ww.opened.length, 1);
  assert.equal(next.explorer.tab, null);
  let restored = next.Services.ww.load();
  await read(restored.ZoteroNoteExplorer);
  let second = createWindow(next.Zotero);
  next.windows.push(second);
  await next.context.onMainWindowLoad({ window: second });
  assert.deepEqual([next.Services.ww.opened.length, restored.focused, second.ZoteroNoteExplorer.tab], [1, 0, null]);
  // A main window that goes leaves it alone.
  next.context.onMainWindowUnload({ window: second });
  next.windows.pop();
  assert.equal(restored.closed, false);

  // The plugin is stopped or updated: the window goes with it, and is to come back.
  next.context.shutdown({}, 4);
  assert.deepEqual([restored.closed, next.Zotero.Prefs.get("noteExplorer.windowOpen"), next.Explorer.out, next.chrome[0].destructed, next.topics.size],
    [true, true, null, true, 0]);
  assert.equal(next.Zotero.Notifier.count, 0);
  assert.equal(next.Zotero.errors.length + Zotero.errors.length, 0);
  assert.equal(chrome[0].destructed, false, "Zotero quitting leaves the first plugin as it is");
});

test("a window that cannot be had leaves the explorer in its tab", async () => {
  // Zotero gives the window no address: the plugin starts all the same, and does not offer the window.
  let refused = await started({ windowOpen: true }, { chromeFails: true });
  assert.equal(refused.Zotero.errors.length, 1, "the refusal is logged, once");
  assert.match(String(refused.Zotero.errors[0]), /no address/);
  assert.ok(refused.explorer, "the explorer is there");
  await read(refused.explorer);
  assert.deepEqual([!!refused.explorer.tab, refused.Services.ww.opened.length, refused.Zotero.Prefs.get("noteExplorer.windowOpen")], [true, 0, false],
    "the window it was to restore becomes a tab");
  assert.equal(lastEntry(refused.explorer).getAttribute("data-group") === "window", false, "the menu does not offer what cannot be done");
  await refused.explorer.toWindow();
  assert.deepEqual([!!refused.explorer.tab, refused.Services.ww.opened.length], [true, 0]);
  refused.context.shutdown({}, 4);
  assert.equal(refused.Zotero.Notifier.count, 0);

  // The window has its address, and still does not open: the explorer goes back to its tab, as it was.
  let { Zotero, Services, explorer, ids, main } = await started();
  explorer.open();
  await read(explorer);
  type(explorer, "balise");
  await sleep(120);
  Services.ww.openWindow = () => { throw new Error("no window today"); };
  await explorer.toWindow();
  assert.ok(explorer.tab, "the tab is back");
  await read(explorer);
  assert.deepEqual([explorer.input.value, explorer.selectedID, main.Zotero_Tabs.selectedID === explorer.tab.id, explorer.constructor.out], ["balise", ids[1], true, null]);
  assert.deepEqual([Zotero.Prefs.get("noteExplorer.tabOpen"), Zotero.Prefs.get("noteExplorer.windowOpen")], [true, false]);
  assert.equal(Zotero.errors.length, 1);
  assert.match(String(Zotero.errors[0]), /no window today/);
});

test("the window's own files are in the package, and tell the plugin when the window comes and goes", () => {
  let build = fs.readFileSync(path.join(ROOT, "scripts", "build.py"), "utf8");
  for (let file of ["content/notes.xhtml", "content/notes.js"]) {
    assert.ok(build.includes(`"${file}"`), file);
    assert.ok(fs.existsSync(path.join(ROOT, file)), file);
  }
  let page = fs.readFileSync(path.join(ROOT, "content", "notes.xhtml"), "utf8");
  assert.ok(page.includes('windowtype="zotnv:notes"') && page.includes('<vbox id="znx-host" flex="1"/>'));
  // Zotero's note editor and its Edit menu come from Zotero's own scripts.
  for (let script of ["chrome://zotero/content/customElements.js", "chrome://zotero/content/editMenuOverlay.js", "chrome://zotnv/content/notes.js"]) {
    assert.ok(page.includes(`loadSubScript("${script}", this)`), script);
  }
  assert.equal(/<!DOCTYPE|&[a-zA-Z.]+;/.test(page), false, "no text of Zotero's is borrowed by name: its menus are named by Zotero itself");
  // The script, run as the window would run it.
  let calls = [], listeners = {};
  let io = { loaded: window => calls.push(["loaded", window === fake]), unloading: window => calls.push(["unloading", window === fake]) };
  let fake = { arguments: [{ wrappedJSObject: io }], addEventListener: (type, handler) => { listeners[type] = handler; } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "content", "notes.js"), "utf8"), { window: fake, Zotero: { logError() {} } });
  listeners.load();
  listeners.unload();
  assert.deepEqual(calls, [["loaded", true], ["unloading", true]]);
  assert.equal(new RegExp('"' + "content/notes" + '\\.[a-z]+' + '"', "g").test(build), true);
});


// ---- What the list does not show is not acted on ------------------------------

test("nothing stays selected that the list no longer shows", async () => {
  let context = setup({ notes: [{ note: NOTES[0], collections: [10] }, NOTES[1], NOTES[2], NOTES[3]] });
  let { Zotero, explorer, ids } = context;
  Zotero.addCollection(10, { name: "Voyages" });
  await start(context);
  let trashed = () => [...Zotero.rows.values()].filter(row => row.deleted).map(row => row.id);
  let asked = [];
  explorer.confirm = (title, text) => asked.push(text) > 0;

  // Three notes selected, then a collection that holds one of them is chosen.
  click(explorer, "Bibliographie à compléter");
  click(explorer, "Liste de courses", { metaKey: true });
  click(explorer, "Carnet de bord", { metaKey: true });
  assert.equal(picked(explorer).length, 3);
  choose(explorer, "collection", "10");
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Carnet de bord"]);
  assert.deepEqual(picked(explorer), ["Carnet de bord"], "the notes that left the list left the selection");
  assert.equal(explorer.extra.size, 0);
  assert.equal(explorer.root.getAttribute("data-note"), "shown", "down to one note, which is shown");
  explorer.list.dispatchEvent(key("Delete"));
  await sleep(10);
  assert.deepEqual(asked, ["Mettre « Carnet de bord » à la corbeille ?"]);
  assert.deepEqual(trashed(), [ids[0]], "only the note in sight went to the trash");

  // Two notes selected among those a search found; one is rewritten elsewhere and no longer matches.
  choose(explorer, "collection", "0");
  type(explorer, "carnet");
  assert.deepEqual(titles(explorer).sort(), ["Bibliographie à compléter", "Liste de courses"]);
  click(explorer, "Liste de courses");
  click(explorer, "Bibliographie à compléter", { metaKey: true });
  Zotero.editNote(ids[3], { note: "<h1>Liste de courses</h1><p>Pain, café.</p>" });
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Bibliographie à compléter"]);
  assert.deepEqual(picked(explorer), ["Bibliographie à compléter"]);
  assert.equal(explorer.root.getAttribute("data-note"), "shown");
  // The menu of the selection is about that note alone.
  await command(menu(explorer, rowOf(explorer, "Bibliographie à compléter"))("pin"));
  assert.deepEqual(JSON.parse(Zotero.Prefs.get("noteExplorer.pins")), { 1: ["KEY" + ids[1]] });

  // The note shown is taken out of the collection the list is limited to: it is no longer selected.
  type(explorer, "");
  Zotero.file(ids[1], 10);
  Zotero.file(ids[2], 10);
  choose(explorer, "collection", "10");
  await sleep(10);
  click(explorer, "L’œuvre et son double");
  await sleep(10);
  Zotero.file(ids[2], 10, false);
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Bibliographie à compléter"]);
  assert.deepEqual(picked(explorer), ["Bibliographie à compléter"], "the selection went to the note that is left");
  explorer.list.dispatchEvent(key("Delete"));
  await sleep(10);
  assert.deepEqual(trashed(), [ids[0], ids[1]], "the note that left the list was not touched");
  assert.equal(Zotero.errors.length, 0);
});

// ---- A Zotero that has changed ------------------------------------------------

test("the session filter hands back untouched an answer of Zotero's that is not a list", () => {
  let { explorer, tabs } = setup();
  // A later Zotero might describe its tabs otherwise: that is then none of the plugin's business.
  let answer = { tabs: [{ type: "library" }, { type: "noteexplorer" }], selected: 1 };
  tabs.getState = () => answer;
  explorer.init();
  assert.equal(tabs.getState(), answer);
  tabs.getState = () => null;
  explorer.destroy();
  let again = setup();
  again.tabs.getState = () => null;
  again.explorer.init();
  assert.equal(again.tabs.getState(), null);
});

test("a window of its own that does not load is given up, and the explorer goes back to its tab", async () => {
  let { Zotero, Services, main, explorer, Explorer, ids } = await started();
  let prefs = () => [Zotero.Prefs.get("noteExplorer.tabOpen"), Zotero.Prefs.get("noteExplorer.windowOpen")];
  Explorer.WINDOW_WAIT = 40;
  explorer.open();
  await read(explorer);
  type(explorer, "balise");
  await sleep(120);
  await explorer.toWindow();
  await sleep(10);
  assert.deepEqual([explorer.tab, Services.ww.opened.length, prefs()], [null, 1, [false, true]]);
  // The scripts of the window never run: nothing tells the plugin that it loaded, nor that it goes.
  let blank = Services.ww.opened[0].window;
  blank.onunload = null;
  await sleep(120);
  assert.deepEqual([blank.closed, Explorer.out, prefs()], [true, null, [true, false]], "the window is closed and forgotten");
  assert.ok(explorer.tab, "the tab is back");
  await read(explorer);
  assert.deepEqual([explorer.input.value, explorer.selectedID, main.Zotero_Tabs.selectedID === explorer.tab.id], ["balise", ids[1], true],
    "with the search and the note it was to take along");
  assert.equal(Zotero.errors.length, 1);
  assert.match(String(Zotero.errors[0].message), /did not load/);

  // A window that loads late finds nobody waiting, and is closed.
  let late = Services.ww.opened[0];
  late.window.closed = false;
  late.io.wrappedJSObject.loaded(late.window);
  assert.equal(late.window.closed, true);
  assert.equal(late.window.ZoteroNoteExplorer, undefined);

  // The reader closes the empty window before the wait is over, then asks for the explorer.
  Explorer.WINDOW_WAIT = 60000;
  await explorer.toWindow();
  blank = Services.ww.opened[1].window;
  blank.onunload = null;
  blank.close();
  explorer.open();
  assert.deepEqual([!!explorer.tab, Explorer.out, Services.ww.opened.length, prefs()], [true, null, 2, [true, false]],
    "no other window is asked for: the tab is used");
  await read(explorer);
  assert.equal(explorer.input.value, "balise");
  assert.equal(Zotero.errors.length, 2);
});

test("a window that Zotero was to bring back and that does not load becomes a tab", async () => {
  let app = bootstrap();
  app.Zotero.Prefs.set("noteExplorer.windowOpen", true);
  // The wait is cut short: the main window's clock is the one the plugin uses.
  let [main] = app.windows;
  main.setTimeout = (callback, delay) => setTimeout(callback, Math.min(delay, 40));
  await app.context.startup({ rootURI: "root/", version: "0.1.0" });
  app.share();
  let explorer = main.ZoteroNoteExplorer;
  assert.deepEqual([app.Services.ww.opened.length, explorer.tab], [1, null]);
  app.Services.ww.opened[0].window.onunload = null;
  await sleep(120);
  assert.equal(app.Services.ww.opened[0].window.closed, true);
  assert.equal(app.Zotero.Prefs.get("noteExplorer.windowOpen"), false, "it will not be asked for at the next start");
  assert.ok(explorer.tab);
  assert.equal(main.Zotero_Tabs.selectedID, "zotero-pane", "nobody asked for it: the tab is made without being gone to");
  assert.equal(app.Zotero.errors.length, 1);
});

test("a window in which no explorer can be made is given up for the tab", async () => {
  let { Zotero, Services, explorer, Explorer, ids } = await started();
  explorer.open();
  await read(explorer);
  explorer.select(ids[0], { now: true });
  await sleep(10);
  await explorer.toWindow();
  // The window loads, without Zotero's note editor: its script for custom elements is gone.
  let { window } = Services.ww.opened[0];
  window.document.createXULElement = tag => new FakeNode(window.document, tag);
  Services.ww.load();
  assert.deepEqual([window.closed, Explorer.out, window.ZoteroNoteExplorer, Zotero.Prefs.get("noteExplorer.windowOpen")], [true, null, undefined, false]);
  assert.ok(explorer.tab, "the explorer is back in its tab");
  await read(explorer);
  assert.equal(explorer.selectedID, ids[0]);
  assert.equal(Zotero.errors.length, 1);
  assert.match(String(Zotero.errors[0].message), /<note-editor>/);
  assert.equal(Zotero.Prefs.watchers.size > 0 && Zotero.Notifier.count === 2, true, "nothing of the window's explorer is left listening");
});

test("one of Zotero's scripts gone does not keep the window's own script from running", () => {
  let page = fs.readFileSync(path.join(ROOT, "content", "notes.xhtml"), "utf8");
  let script = /<script>([\s\S]*?)<\/script>/.exec(page)[1];
  // The script of the window, run with a Zotero that lacks some of the files it asks for.
  let run = missing => {
    let asked = [], said = [];
    let context = {
      console: { error: error => said.push(String(error)) },
      Services: {
        scriptloader: {
          loadSubScript(url) {
            asked.push(url);
            if (missing.includes(url)) throw new Error("no such file: " + url);
            if (url.endsWith("/include.js")) context.Zotero = { isMac: true };
          }
        }
      }
    };
    vm.runInNewContext(script, context);
    return { asked, said };
  };
  let all = run([]);
  assert.equal(all.asked.length, 8);
  assert.equal(all.asked.at(-1), "chrome://zotnv/content/notes.js");
  assert.equal(all.said.length, 0);
  for (let url of all.asked.slice(0, -1)) {
    let { asked, said } = run([url]);
    assert.equal(asked.at(-1), "chrome://zotnv/content/notes.js", url);
    assert.ok(asked.length >= 7 && said.length >= 1, url);
  }
  // Nothing at all of Zotero's: the plugin is told all the same.
  assert.equal(run(all.asked.slice(0, -1)).asked.at(-1), "chrome://zotnv/content/notes.js");
});

test("a tab that cannot be made leaves nothing behind, and the reader is told why, once", async () => {
  let { explorer, Zotero, tabs, scope, document } = setup({ notes: NOTES });
  let alerts = [];
  scope.Services.prompt.alert = (window, title, text) => alerts.push([title, text]);
  explorer.init();
  // A Zotero that no longer tells of the items put in collections: the notes cannot be followed.
  let register = Zotero.Notifier.registerObserver;
  Zotero.Notifier.registerObserver = function (ref, types, id) {
    if (types.includes("collection-item")) throw new Error("Invalid type 'collection-item'");
    return register.call(this, ref, types, id);
  };
  explorer.open();
  assert.equal(explorer.tab, null);
  assert.deepEqual(tabs._tabs.map(tab => tab.type), ["library"], "the tab that was begun is closed");
  assert.equal(document.documentElement.hasAttribute("znx-active"), false);
  assert.equal(Zotero.Notifier.count, 1, "only the tabs are listened to, as before");
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), false, "a tab that never was is not to be brought back");
  assert.deepEqual(alerts, [["ZotNV", "ZotNV n’a pas pu ouvrir son onglet : Invalid type 'collection-item'. "
    + "Si Zotero vient d’être mis à jour, cherchez une mise à jour de l’extension."]]);
  explorer.open();
  assert.equal(alerts.length, 1, "said once");
  assert.equal(Zotero.errors.length, 2, "logged each time");
  // Zotero answers again: the tab opens as usual.
  Zotero.Notifier.registerObserver = register;
  explorer.open();
  explorer.list.clientHeight = 600;
  await sleep(20);
  assert.ok(explorer.tab);
  assert.equal(titles(explorer).length, 4);
  assert.equal(Zotero.Prefs.get("noteExplorer.tabOpen"), true);

  // The editor that Zotero no longer provides is named to the reader as well.
  let other = setup({ notes: NOTES });
  other.scope.Services.prompt.alert = (window, title, text) => alerts.push([title, text]);
  let make = other.document.createXULElement;
  other.document.createXULElement = tag => (tag === "note-editor" ? new FakeNode(other.document, tag) : make(tag));
  other.explorer.init();
  other.explorer.open();
  assert.equal(alerts.at(-1)[1], "ZotNV ne peut pas fonctionner dans cette version de Zotero : il y manque <note-editor>. "
    + "Cherchez une mise à jour de l’extension.");
});

// ---- The list, the search and the note shown stay together --------------------

test("close spellings stay listed when a note changes, for as long as the search is the same", async () => {
  let { explorer, Zotero, ids } = await opened({ notes: [...NOTES, "<h1>Lectures d’été</h1><p>Deux bibliographies à rendre.</p>"] });
  let near = ["Bibliographie à compléter", "Lectures d’été"];
  type(explorer, "bibliografie");
  await sleep(220);
  assert.deepEqual([titles(explorer), explorer.count.textContent, explorer.fuzzy], [near, "≈ 2 sur 5", true]);
  // Nothing selected, and a note that has nothing to do with the search is saved: the list does not blink.
  explorer.list.scrollTop = 30;
  Zotero.editNote(ids[3], { note: "<h1>Liste de courses</h1><p>Pain, café, lait.</p>" });
  await sleep(10);
  assert.deepEqual([titles(explorer), explorer.count.textContent, explorer.fuzzy, explorer.list.scrollTop], [near, "≈ 2 sur 5", true, 30]);
  assert.equal(explorer.selectedID, null, "still no note opened on a guess");
  // One of them is opened and written in: each save is reported by Zotero.
  explorer.input.dispatchEvent(key("ArrowDown"));
  explorer.input.dispatchEvent(key("ArrowDown"));
  await sleep(120);
  assert.equal(selectedTitle(explorer), "Lectures d’été");
  Zotero.editNote(ids[4], { note: "<h1>Lectures d’été</h1><p>Deux bibliographies à rendre, et une préface.</p>" });
  await sleep(10);
  assert.deepEqual([titles(explorer), explorer.count.textContent, explorer.fuzzy], [near, "≈ 2 sur 5", true]);
  assert.deepEqual(rowOf(explorer, "Bibliographie à compléter").querySelector(".znx-title").querySelectorAll("mark").map(mark => mark.textContent),
    ["Bibliographie"], "and what was nearly matched stays marked");
  // The note shown is rewritten so that it holds nothing close any more: it stays listed, among the close ones.
  Zotero.editNote(ids[4], { note: "<h1>Lectures d’été</h1><p>Une préface.</p>" });
  await sleep(10);
  assert.deepEqual([titles(explorer).sort(), explorer.count.textContent, selectedTitle(explorer)],
    [[...near].sort(), "≈ 2 sur 5", "Lectures d’été"]);
  // Pinning sorts the list again, and changes nothing else.
  await explorer.togglePin(ids[1]);
  assert.deepEqual([titles(explorer).sort(), explorer.fuzzy], [[...near].sort(), true]);
  // A note now holds the word as typed: what was only close gives way to it.
  let exact = Zotero.addNote("<h1>Fautes relevées</h1><p>« bibliografie », deux fois.</p>");
  await sleep(10);
  assert.deepEqual([titles(explorer).sort(), explorer.count.textContent, explorer.fuzzy],
    [["Fautes relevées", "Lectures d’été"], "2 sur 6", false]);
  // It goes: the note being written is listed alone, as for any search that finds nothing else.
  Zotero.eraseNote(exact);
  await sleep(10);
  assert.deepEqual([titles(explorer), explorer.fuzzy], [["Lectures d’été"], false]);
  // Another search starts from what is typed, not from guesses.
  type(explorer, "bibliografie zzz");
  assert.deepEqual([titles(explorer), explorer.fuzzy], [[], false]);
  // Guesses switched off while they show: they go.
  type(explorer, "bibliografie");
  await sleep(220);
  assert.equal(explorer.fuzzy, true);
  Zotero.Prefs.set("noteExplorer.fuzzy", false);
  assert.deepEqual([titles(explorer), explorer.fuzzy], [[], false]);
  assert.equal(Zotero.errors.length, 0);
});

test("a note created from a search it does not pass is listed all the same", async () => {
  let { explorer, Zotero } = await opened({ notes: [{ note: NOTES[0], tags: ["lecture"] }, NOTES[1]] });
  // A tag only begun narrows the list, and is not given to the new note.
  type(explorer, "#lect Marées");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  assert.deepEqual(plain(created(Zotero, "Marées").tags), []);
  assert.deepEqual([titles(explorer), selectedTitle(explorer)], [["Marées"], "Marées"]);
  assert.equal(rowOf(explorer, "Marées").classList.contains("znx-selected"), true);
  assert.equal(explorer.editor.item.id, explorer.selectedID);
  await sleep(150);
  // So does a date that a note made today cannot have.
  type(explorer, "<2020 Écluses");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  assert.deepEqual([titles(explorer), selectedTitle(explorer)], [["Écluses"], "Écluses"]);
  // It stays listed while it is written in.
  Zotero.editNote(explorer.selectedID, { note: "<h1>Écluses</h1><p>Trois sas.</p>" });
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Écluses"]);
  assert.equal(Zotero.errors.length, 0);
});

test("the note shown comes back when the notes are read again, even if the search no longer finds it", async () => {
  let { explorer, Zotero, ids } = await opened({ notes: NOTES });
  let settled = async () => {
    await sleep(10);
    await read(explorer);
  };
  type(explorer, "carnet de bord");
  await sleep(120);
  assert.equal(selectedTitle(explorer), "Carnet de bord");
  // Given another title in the editor: it stays listed, as the note being written.
  Zotero.editNote(ids[0], { note: "<h1>Journal de mer</h1><p>Au soir.</p>" });
  await sleep(10);
  assert.deepEqual(titles(explorer), ["Journal de mer"]);
  // What the list covers is changed: the notes are read anew.
  choose(explorer, "children");
  await settled();
  assert.deepEqual([titles(explorer), selectedTitle(explorer), explorer.editor.item?.id], [["Journal de mer"], "Journal de mer", ids[0]]);
  assert.equal(explorer.root.getAttribute("data-note"), "shown");
  // Two settings changed one after the other, the second before the notes have been read.
  Zotero.Prefs.set("noteExplorer.children", false);
  Zotero.Prefs.set("noteExplorer.allLibraries", true);
  await settled();
  assert.deepEqual([titles(explorer), selectedTitle(explorer)], [["Journal de mer"], "Journal de mer"]);
  // A note that the notes read no longer include is not looked for.
  let child = Zotero.addNote("<h1>Fiche de lecture</h1>", { parentID: Zotero.addDocument("Atlas") });
  Zotero.Prefs.set("noteExplorer.children", true);
  await settled();
  type(explorer, "");
  explorer.select(child, { now: true });
  await sleep(10);
  Zotero.Prefs.set("noteExplorer.children", false);
  await settled();
  assert.equal(explorer.selectedID, null);
  assert.equal(Zotero.errors.length, 0);
});

test("the note shown follows the explorer into its window even if the search no longer finds it", async () => {
  let { Zotero, Services, explorer, ids } = await started();
  explorer.open();
  await read(explorer);
  type(explorer, "balise");
  await sleep(120);
  Zotero.editNote(ids[1], { note: "<h1>Bouée du chenal</h1><p>quatre secondes</p>" });
  await sleep(10);
  await explorer.toWindow();
  let outside = Services.ww.load().ZoteroNoteExplorer;
  await read(outside);
  assert.deepEqual([outside.input.value, [...outside.results].map(entry => entry.title), outside.selectedID, outside.editor.item?.id],
    ["balise", ["Bouée du chenal"], ids[1], ids[1]]);
  // A link followed is still what the list shows on the other side.
  Zotero.addNote("<h1>Feu -vert</h1><p>tribord</p>");
  Zotero.addNote("<h1>Feu</h1><p>rouge, bâbord</p>");
  await sleep(10);
  outside.followLink("Feu -vert");
  await sleep(10);
  let listed = [...outside.results].map(entry => entry.title);
  assert.deepEqual(listed, ["Feu -vert"]);
  await outside.toTab();
  await read(explorer);
  assert.deepEqual([explorer.input.value, [...explorer.results].map(entry => entry.title), explorer.store.notes.get(explorer.selectedID)?.title],
    ["Feu -vert", ["Feu -vert"], "Feu -vert"]);
  assert.equal(Zotero.errors.length, 0);
});

test("a [[link]] names a note by its title as written, whatever signs the title holds", async () => {
  let { explorer, Zotero } = await opened({
    notes: [
      "<h1>Sommaire</h1><p>Voir [[Projet -annulé]], [[Prix -50 %]], [[Notes #lecture]] et [[Le « mot » juste]].</p>",
      "<h1>Projet</h1><p>En cours.</p>", "<h1>Projet -annulé</h1><p>Rien.</p>", "<h1>Prix -50 %</h1><p>Soldes.</p>",
      { note: "<h1>Notes #lecture</h1><p>Fiches.</p>", tags: ["lecture"] }, "<h1>Le « mot » juste</h1><p>Flaubert.</p>",
      "<h1>Brouillon</h1><p>Le mot n’est pas juste.</p>"
    ]
  });
  for (let title of ["Projet -annulé", "Prix -50 %", "Notes #lecture", "Le « mot » juste"]) {
    explorer.followLink(title);
    assert.equal(explorer.input.value, title);
    assert.equal(selectedTitle(explorer), title, title);
    assert.deepEqual(titles(explorer), [title, "Sommaire"], "the note itself, then the note that names it");
  }
  // Typed by hand, the same text is read as a search again.
  type(explorer, "Projet -annulé ");
  assert.deepEqual(titles(explorer), ["Projet"]);
  // A link to a note that does not exist: Enter creates it under the very title, with no tag made of it.
  explorer.followLink("Marée -basse #lecture");
  assert.deepEqual([titles(explorer), explorer.selectedID, explorer.hint.hidden], [[], null, false]);
  assert.equal(explorer.emptyTitle.textContent, "Aucune note n’est intitulée « Marée -basse #lecture »");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  let row = created(Zotero, "Marée -basse");
  assert.deepEqual([row.note, plain(row.tags)], ["<h1>Marée -basse #lecture</h1>\n<p></p>", []]);
  await sleep(150);

  // The notes that link here: the link is looked for whole, quotation marks and all.
  type(explorer, "");
  let item = menu(explorer, rowOf(explorer, "Le « mot » juste"));
  await command(item("backlinks"));
  assert.deepEqual(titles(explorer), ["Sommaire"]);
  assert.equal(explorer.input.value, "\"[[Le « mot » juste]]\"");
  assert.equal(explorer.hint.hidden, true, "nothing to create under such a name");
  assert.equal(Zotero.errors.length, 0);
});

test("the collection chosen follows the collections that are added, moved, trashed or erased", async () => {
  let context = setup({
    notes: [{ note: NOTES[0], collections: [10] }, { note: NOTES[1], collections: [11] }, { note: NOTES[2], collections: [12] }, NOTES[3]]
  });
  let { Zotero, explorer, tabs } = context;
  Zotero.addCollection(10, { name: "Voyages" });
  Zotero.addCollection(12, { name: "Cuisine" });
  await start(context);
  let listed = async () => {
    await sleep(10);
    return titles(explorer).sort();
  };
  choose(explorer, "collection", "10");
  assert.deepEqual(await listed(), ["Carnet de bord"]);
  // A collection is made inside it, as a sync brings one with its notes.
  Zotero.addCollection(11, { name: "Mer", parentID: 10, notify: true });
  assert.deepEqual(await listed(), ["Bibliographie à compléter", "Carnet de bord"]);
  assert.equal(explorer.count.textContent, "2 notes");
  // Another is moved into that one, then out again.
  Zotero.addCollection(12, { name: "Cuisine", parentID: 11, notify: true });
  assert.deepEqual(await listed(), ["Bibliographie à compléter", "Carnet de bord", "L’œuvre et son double"]);
  click(explorer, "L’œuvre et son double");
  await sleep(10);
  Zotero.addCollection(12, { name: "Cuisine", notify: true });
  assert.deepEqual(await listed(), ["Bibliographie à compléter", "Carnet de bord"]);
  assert.equal(explorer.selectedID, null, "the note that left with its collection is no longer selected");
  // A collection inside it goes to the trash, comes back, and is deleted for good.
  Zotero.addCollection(11, { name: "Mer", parentID: 10, deleted: true, notify: true });
  assert.deepEqual(await listed(), ["Carnet de bord"]);
  Zotero.addCollection(11, { name: "Mer", parentID: 10, notify: true });
  assert.deepEqual(await listed(), ["Bibliographie à compléter", "Carnet de bord"]);
  Zotero.eraseCollection(11);
  assert.deepEqual(await listed(), ["Carnet de bord"]);
  // A collection that has nothing to do with the one chosen changes nothing, and nothing is searched again.
  let stamp = explorer.stamp;
  Zotero.addCollection(13, { name: "Ailleurs", notify: true });
  assert.equal(explorer.stamp, stamp);

  // The collection chosen goes to the trash itself: the list is no longer limited, and a new note is filed nowhere.
  click(explorer, "Carnet de bord");
  await sleep(10);
  Zotero.addCollection(10, { name: "Voyages", deleted: true, notify: true });
  assert.equal((await listed()).length, 4);
  assert.equal(Zotero.Prefs.get("noteExplorer.collectionID"), 0);
  assert.equal(selectedTitle(explorer), "Carnet de bord", "the note shown is still listed, and stays");
  type(explorer, "Escale");
  explorer.input.dispatchEvent(key("Enter"));
  await sleep(60);
  assert.deepEqual(plain(created(Zotero, "Escale").collections), []);
  await sleep(150);
  // Deleted for good while it is the one chosen: the same.
  type(explorer, "");
  choose(explorer, "collection", "12");
  assert.deepEqual(await listed(), ["L’œuvre et son double"]);
  Zotero.eraseCollection(12);
  assert.equal((await listed()).length, 5);
  assert.equal(Zotero.Prefs.get("noteExplorer.collectionID"), 0);

  // A closed tab no longer listens to the collections.
  tabs.close(explorer.tab.id);
  stamp = explorer.stamp;
  Zotero.addCollection(14, { name: "Plus tard", notify: true });
  assert.equal(explorer.stamp, stamp);
  assert.equal(Zotero.errors.length, 0);
});

test("a long note converted does not push the older conversions out of the file", async () => {
  let long = "<p># Long</p><p>" + "mot ".repeat(200) + "</p>";
  let { explorer, Zotero, scope } = await opened({ notes: ["<p># Court</p>", long, "<p>## Bref</p>", "<p>### Menu</p>"] });
  // Room for the short notes together, not for the long one.
  scope.NoteExplorer.HISTORY_LIMIT = { notes: 40, size: 400 };
  let stored = () => plain(JSON.parse(Zotero.files.get("/profile/note-explorer-conversions.json").text).conversions.map(entry => entry.before));
  let convert = async title => {
    await command(menu(explorer, rowOf(explorer, title))("convert"));
    await sleep(10);
  };
  await convert("# Court");
  assert.deepEqual(stored(), ["<p># Court</p>"]);
  // The long one is the most recent: it does not fit, and the one before it is still kept.
  await convert("# Long");
  assert.deepEqual(stored(), ["<p># Court</p>"]);
  // Nor does it hide the older ones from a later conversion: most recent first.
  await convert("## Bref");
  assert.deepEqual(stored(), ["<p>## Bref</p>", "<p># Court</p>"]);
  // The number of notes kept is still limited, the most recent first.
  scope.NoteExplorer.HISTORY_LIMIT = { notes: 2, size: 400 };
  await convert("### Menu");
  assert.deepEqual(stored(), ["<p>### Menu</p>", "<p>## Bref</p>"]);
  // In memory the long one can still be undone, for this session.
  assert.equal(explorer.canUndoConversion(created(Zotero, "mot mot").id), true);
  assert.equal(Zotero.errors.length, 0);
});

test("a conversion made before the file of conversions was read does not empty it", async () => {
  let first = await opened({ notes: ["<p># Hier</p>", "<p># Demain</p>"] });
  let { Zotero, ids } = first;
  await command(menu(first.explorer, rowOf(first.explorer, "# Hier"))("convert"));
  await sleep(10);
  let stored = () => plain(JSON.parse(Zotero.files.get("/profile/note-explorer-conversions.json").text).conversions.map(entry => entry.key));
  assert.deepEqual(stored(), ["KEY" + ids[0]]);

  // A new session, on a disk that takes its time to hand the file over.
  let window = createWindow(Zotero), scope = loadPlugin(Zotero);
  let readJSON = scope.IOUtils.readJSON;
  scope.IOUtils.readJSON = async path => {
    await sleep(40);
    return readJSON(path);
  };
  let explorer = new scope.NoteExplorer(window, "jar:file:///plugin.xpi!/", "0.4.0");
  await start({ explorer });
  assert.equal(explorer.conversions.size, 0, "the file is not read yet");
  await command(menu(explorer, rowOf(explorer, "# Demain"))("convert"));
  await sleep(100);
  assert.deepEqual(stored(), ["KEY" + ids[1], "KEY" + ids[0]], "yesterday's conversion is still in the file");
  assert.equal(explorer.conversions.size, 2);
  assert.equal(Zotero.errors.length, 0);
});

test("the conversions made before one that fails are written to the file", async () => {
  let { explorer, Zotero, ids } = await opened({ notes: ["<p># Un</p>", "<p># Deux</p>", "<p># Trois</p>"] });
  // The notes are converted in list order: the last one changed first. The second cannot be saved.
  Zotero.Items.get(ids[1]).save = async () => { throw new Error("database is locked"); };
  explorer.input.dispatchEvent(key("ArrowDown"));
  explorer.list.dispatchEvent(key("a", { metaKey: true }));
  await command(menu(explorer, rows(explorer)[0])("convert"));
  await sleep(20);
  assert.equal(Zotero.errors.length, 1);
  assert.equal(Zotero.rows.get(ids[2]).note, "<h1>Trois</h1>");
  assert.equal(Zotero.rows.get(ids[0]).note, "<p># Un</p>", "the notes after the one that failed are left as they were");
  let file = Zotero.files.get("/profile/note-explorer-conversions.json");
  assert.ok(file, "what was converted can be undone after a restart");
  assert.deepEqual(plain(JSON.parse(file.text).conversions.map(entry => entry.key)), ["KEY" + ids[2]]);
});

test("one note that cannot be written does not keep the others from being exported", async () => {
  let { explorer, Zotero, scope } = await opened({ notes: ["<h1>Un</h1><p>a</p>", "<h1>Deux</h1><p>b</p>", "<h1>Trois</h1><p>c</p>"] });
  explorer.pickFolder = async () => "/dossier";
  // A name that this disk refuses, whatever the reason.
  let writeUTF8 = scope.IOUtils.writeUTF8;
  scope.IOUtils.writeUTF8 = async (path, text) => {
    if (path.includes("Deux")) throw new Error("name not allowed");
    return writeUTF8(path, text);
  };
  choose(explorer, "export");
  await sleep(20);
  assert.deepEqual([...Zotero.files.keys()].filter(name => name.startsWith("/dossier/")).sort(), ["/dossier/Trois.md", "/dossier/Un.md"]);
  assert.equal(explorer.count.textContent, "Export incomplet : 2 sur 3 notes écrites");
  assert.equal(Zotero.errors.length, 1);
  // The same from the menu of the rows, and in English.
  explorer.strings = scope.NoteExplorerStrings.en;
  explorer.pickFolder = async () => "/autre";
  explorer.input.dispatchEvent(key("ArrowDown"));
  explorer.list.dispatchEvent(key("a", { metaKey: true }));
  await command(menu(explorer, rows(explorer)[0])("export"));
  await sleep(20);
  assert.deepEqual([...Zotero.files.keys()].filter(name => name.startsWith("/autre/")).sort(), ["/autre/Trois.md", "/autre/Un.md"]);
  assert.equal(explorer.count.textContent, "Export incomplete: 2 of 3 notes written");
  assert.equal(Zotero.errors.length, 2);
  // Nothing could be written at all: the export failed.
  Zotero.failWrites = true;
  choose(explorer, "export");
  await sleep(20);
  assert.equal(explorer.count.textContent, "The export failed");
  assert.equal(Zotero.errors.length, 5, "each note that failed is logged");
});

test("an export whose folder cannot be asked for says so, from the options menu too", async () => {
  let { explorer, Zotero } = await opened({ notes: NOTES });
  let unhandled = [];
  let listen = reason => unhandled.push(reason);
  process.on("unhandledRejection", listen);
  try {
    // Zotero's file picker gone, or changed.
    explorer.pickFolder = async () => { throw new Error("no file picker"); };
    choose(explorer, "export");
    await sleep(20);
    assert.equal(explorer.count.textContent, "L’export a échoué");
    assert.equal(Zotero.errors.length, 1);
    assert.equal(unhandled.length, 0);
    assert.equal([...Zotero.files.keys()].length, 0);
  }
  finally {
    process.off("unhandledRejection", listen);
  }
});

test("file names made from titles stay within what a file system takes, counted in bytes", () => {
  let { scope } = setup();
  let name = scope.NoteExplorer.fileName;
  let bytes = text => Buffer.byteLength(text, "utf8");
  // 255 bytes at most on most disks, with room left for a number and the extension.
  for (let title of ["😀".repeat(200), "é".repeat(200), "漢".repeat(200), "a".repeat(300), "漢a😀é".repeat(60)]) {
    let made = name(title);
    assert.ok(bytes(made + " 9999.md") <= 255, `${bytes(made)} bytes for ${title.slice(0, 4)}…`);
    assert.ok(Array.from(made).length <= 80);
    assert.ok(!made.includes("\ufffd") && title.startsWith(made), "cut between characters, not inside one");
  }
  assert.equal(name("a".repeat(300)), "a".repeat(80), "plain letters are cut by their number, as before");
  assert.equal(name("é".repeat(200)), "é".repeat(80));
  assert.equal(name("😀".repeat(200)), "😀".repeat(50));
});

test("a list sized in a wide window does not take the whole of a narrow one", async () => {
  // The width kept from a large screen; the window is now a small one.
  let { explorer, Zotero, scope } = await opened({ notes: NOTES, prefs: { listWidth: 1500, listHeight: 1200 } });
  // The size chosen is kept as it is, to be found again when there is room for it.
  assert.equal(explorer.listPane.style.flexBasis, "1500px");
  assert.equal(Zotero.Prefs.get("noteExplorer.listWidth"), 1500);
  // The sheet holds the pane within the bounds that the splitter keeps when dragged: at least the least width of
  // the list, and 240 pixels left to the note. Side by side these are widths, one above the other heights.
  let css = fs.readFileSync(path.join(ROOT, "explorer.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  let least = scope.NoteExplorer.MIN_LIST;
  let rule = (layout, side) => new RegExp(
    `#znx-root\\[data-layout="${layout}"\\] \\.znx-list-pane \\{\\s*min-${side}: ${least}px;\\s*max-${side}: calc\\(100% - 240px\\);\\s*\\}`);
  assert.match(css, rule("side", "width"));
  assert.match(css, rule("stack", "height"));
  assert.equal(explorer.root.getAttribute("data-layout"), "side");
  choose(explorer, "layout", "stack");
  assert.equal(explorer.root.getAttribute("data-layout"), "stack");
  assert.equal(explorer.listPane.style.flexBasis, "1200px");
});

test("the window stays if the main window goes while the note is saved on the way back to a tab", async () => {
  let { Zotero, Services, main, explorer, Explorer, context, ids } = await started();
  explorer.open();
  await read(explorer);
  explorer.select(ids[0], { now: true });
  await sleep(10);
  await explorer.toWindow();
  let notes = Services.ww.opened[0].window, outside = Services.ww.load().ZoteroNoteExplorer;
  await read(outside);
  type(outside, "houle");
  // Text not saved yet: it is saved before the move, and that takes a moment.
  outside.editor.frame.unsaved = "<p>neuf</p>";
  outside.editor.onSave = () => {
    outside.editor.frame.unsaved = null;
    setTimeout(() => Zotero.Notifier.trigger("modify", "item", [ids[0]]), 5);
  };
  let moving = outside.toTab();
  // Meanwhile the main window is closed: there is no tab to go back to.
  main.closed = true;
  context.onMainWindowUnload({ window: main });
  await moving;
  assert.equal(notes.closed, false, "the explorer is not left with neither tab nor window");
  assert.equal(Explorer.out?.controller, outside);
  assert.equal(outside.dead, false);
  assert.equal(outside.input.value, "houle");
  assert.equal(Zotero.Prefs.get("noteExplorer.windowOpen"), true);
  // It can still be asked back once there is a main window again.
  assert.equal(outside.moving, false);
  assert.equal(Zotero.errors.length, 0);
});

test("pins made in one window are not written over by the next pin made in another", async () => {
  let context = setup({ notes: NOTES });
  let { Zotero, scope, explorer, ids } = context;
  await start(context);
  // A second main window, with its own explorer and its own tab.
  let other = new scope.NoteExplorer(createWindow(Zotero), "jar:file:///plugin.xpi!/", "0.1.0");
  await start({ explorer: other });
  let pins = () => plain(JSON.parse(Zotero.Prefs.get("noteExplorer.pins") || "{}"));
  explorer.togglePin(ids[0]);
  await sleep(10);
  assert.deepEqual(pins(), { 1: ["KEY" + ids[0]] });
  // The other window shows the pin at once, at the head of its list.
  assert.equal(other.isPinned(ids[0]), true);
  assert.equal(titles(other)[0], "Carnet de bord");
  assert.equal(rowOf(other, "Carnet de bord").querySelector(".znx-pin").hidden, false);
  // And its own pin is added to the first, not written in its place.
  other.togglePin(ids[2]);
  await sleep(10);
  assert.deepEqual(pins(), { 1: ["KEY" + ids[0], "KEY" + ids[2]] });
  assert.equal(explorer.isPinned(ids[2]), true);
  // Unpinned there, unpinned here.
  other.togglePin(ids[0]);
  await sleep(10);
  assert.deepEqual(pins(), { 1: ["KEY" + ids[2]] });
  assert.equal(explorer.isPinned(ids[0]), false);
  assert.equal(titles(explorer)[0], "L’œuvre et son double");
  // A window's own write changes nothing more in it: the list is not sorted a second time.
  let stamp = explorer.stamp;
  explorer.togglePin(ids[1]);
  await sleep(10);
  assert.equal(explorer.stamp, stamp + 1);
  // A preference that no longer reads as pins is no pin at all, and no failure.
  Zotero.Prefs.set("noteExplorer.pins", "{pas du json");
  assert.equal(other.isPinned(ids[2]), false);
  assert.equal(Zotero.errors.length, 0);
});

test("the text sizes chosen in one window are those of the others, and of the tab the explorer comes back to", async () => {
  let context = setup({ notes: NOTES });
  let { Zotero, scope, explorer } = context;
  await start(context);
  let other = new scope.NoteExplorer(createWindow(Zotero), "jar:file:///plugin.xpi!/", "0.1.0");
  await start({ explorer: other });
  // A third window whose explorer has no tab open: it has nothing to draw, and still remembers.
  let idle = new scope.NoteExplorer(createWindow(Zotero), "jar:file:///plugin.xpi!/", "0.1.0");
  idle.init();
  explorer.setZoom("list", 130);
  explorer.setZoom("note", 150);
  explorer.saveZoom();
  assert.deepEqual(plain(other.zoom), { list: 130, note: 150 });
  assert.equal(other.root.style["--znx-zoom"], "1.3");
  assert.equal(other.editor.frame.browsingContext.textZoom, 1.5);
  assert.deepEqual(plain(idle.zoom), { list: 130, note: 150 });
  // The sizes are not written again by the window that only followed, now or once its own pause is over.
  let writes = Zotero.Prefs.writes.length;
  await sleep(450);
  assert.equal(Zotero.Prefs.writes.length, writes);
  // A size changed there afterwards starts from the one taken here, and comes back here.
  other.stepZoom(1);
  other.saveZoom();
  assert.deepEqual(plain(explorer.zoom), { list: 143, note: 165 });
  assert.deepEqual([Zotero.Prefs.get("noteExplorer.listZoom"), Zotero.Prefs.get("noteExplorer.noteZoom")], [143, 165]);
  // The tab opened later in the third window has the sizes of the moment, not those it started with.
  idle.open();
  idle.list.clientHeight = 600;
  await sleep(10);
  assert.equal(idle.root.style["--znx-zoom"], "1.43");
  // A value that is no size is the normal size.
  Zotero.Prefs.set("noteExplorer.listZoom", "grand");
  assert.equal(explorer.zoom.list, 100);
  assert.equal(Zotero.errors.length, 0);
});
