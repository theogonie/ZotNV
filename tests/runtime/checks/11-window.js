// The explorer leaves its tab for a window of its own and comes back, with its search and its note; what was being
// written is kept on the way; the window goes and returns with the plugin.
errors();
await clear();
let french = String(Zotero.locale).startsWith("fr");
let Explorer = x.constructor;
let pref = name => Zotero.Prefs.get("noteExplorer." + name);
let para = "<p>" + "Le sémaphore répétait les signaux du large, et le guetteur les inscrivait au registre. ".repeat(5) + "</p>";
let first = await note("<h1>Registre du sémaphore</h1>" + para + "<blockquote>" + para + "</blockquote>");
let second = await note("<h1>Signaux du large</h1><p>Trois pavillons hissés ce matin, et un quatrième à midi.</p>");
await until(() => x.store.notes.has(first) && x.store.notes.has(second), 8000);
let notesWindows = () => [...Services.wm.getEnumerator("zotnv:notes")];
let tabsOfExplorer = () => win.Zotero_Tabs._tabs.filter(tab => tab.type === Explorer.TAB_TYPE).length;
// The explorer of the window, once its notes are read.
let outside = async () => {
  await until(() => Explorer.out?.controller?.store?.loaded, 15000);
  await sleep(300);
  return Explorer.out?.controller || null;
};
let shown = async (explorer, id) => {
  await until(() => explorer.root?.getAttribute("data-note") === "shown" && explorer.editor.item?.id === id
    && explorer.editor.querySelector("#editor-view")?.contentDocument?.querySelector(".primary-editor > p"), 10000);
  await sleep(300);
};

await search("sémaphore");
x.select(first, { now: true });
await shown(x, first);
Zotero.Prefs.set("noteExplorer.pageTheme", "paper");
same("at first the explorer is in its tab, and no window of its own exists", [tabsOfExplorer(), notesWindows().length, pref("tabOpen"), pref("windowOpen")], [1, 0, true, false]);
x.fillOptionsMenu();
let entry = x.optionsMenu.lastElementChild;
same("the options menu ends with the way out", [entry.getAttribute("label"), entry.getAttribute("data-group")], [french ? "Sortir dans une fenêtre" : "Move to a Window of Its Own", "window"]);

// Out.
x.onOptionsCommand(entry);
await until(() => Explorer.out, 5000);
let w = await outside(), nw = Explorer.out?.window;
check("choosing it opens a window of Zotero that holds the explorer", !!w && !!nw && !nw.closed && w.detached === true && nw.ZoteroNoteExplorer === w);
await sleep(100);
same("the tab is gone, and Zotero remembers which of the two is open", [tabsOfExplorer(), x.tab, notesWindows().length, pref("tabOpen"), pref("windowOpen")], [0, null, 1, false, true]);
same("the window is named as the tab was, and has the menus of a window of Zotero",
  [nw.document.title, [...nw.document.querySelectorAll("menubar > menu")].map(menu => menu.getAttribute("label"))],
  [french ? "Notes" : "Notes", french ? ["Fichier", "Édition", "Fenêtre"] : ["File", "Edit", "Window"]]);
await shown(w, first);
same("the search and the open note came along", [w.queryText, w.input.value, w.results.map(one => one.title), w.selectedID === first, w.editor.item?.id === first],
  ["sémaphore", "sémaphore", ["Registre du sémaphore"], true, true]);
let frame = explorer => explorer.editor.querySelector("#editor-view");
same("the note is in Zotero's own editor, ready to be written in, on the page chosen",
  ["mode" in w.editor, w.editor.mode, nw.getComputedStyle(frame(w).contentDocument.querySelector(".editor-core")).backgroundColor], [true, "edit", "rgb(250, 244, 232)"]);
let box = w.root.getBoundingClientRect();
// Where the menus are drawn in the window (Windows, Linux, and a windowless Zotero 11), they take their height from it.
let menus = nw.document.querySelector("menubar").getBoundingClientRect().height;
check("the explorer fills its window", Math.abs(box.width - nw.innerWidth) < 2 && Math.abs(box.height + menus - nw.innerHeight) < 2 && box.height > 300 && menus < 40, [box.width, box.height, menus, nw.innerWidth, nw.innerHeight]);

// The window works as the tab did.
w.input.focus();
w.input.value = "large";
w.input.dispatchEvent(new nw.InputEvent("input", { bubbles: true, inputType: "insertText" }));
await sleep(100);
same("typing in its field searches", w.results.map(one => one.title).sort(), ["Registre du sémaphore", "Signaux du large"]);
w.clearQuery();
w.select(second, { now: true });
await shown(w, second);
x.open();
await sleep(200);
same("the button and the shortcut of the main window bring it forward, and open no second explorer", [tabsOfExplorer(), x.tab, notesWindows().length], [0, null, 1]);
await w.onRowCommand("show");
await until(() => win.ZoteroPane.getSelectedItems()[0]?.id === second, 5000);
same("a note can still be shown in the library, in the main window", [win.ZoteroPane.getSelectedItems().map(item => item.id), win.Zotero_Tabs.selectedID], [[second], "zotero-pane"]);
// A setting changed anywhere reaches the window at once.
Zotero.Prefs.set("noteExplorer.dates", false);
await sleep(150);
same("a setting changed elsewhere reaches the window", w.root.getAttribute("data-dates"), "false");
Zotero.Prefs.clear("noteExplorer.dates");

// Written in the window, then back into the tab at once: nothing is lost.
// Its own keyboard: the one of the other checks types in the main window.
let typing = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
typing.beginInputTransactionForTests(nw);
await w.focusEditor({ end: true });
await sleep(300);
for (let character of " Ajout") {
  let event = new nw.KeyboardEvent("", { key: character, code: character === " " ? "Space" : "Key" + character.toUpperCase(), keyCode: character.toUpperCase().charCodeAt(0) });
  typing.keydown(event);
  typing.keyup(event);
}
await sleep(60);
check("text can be typed in the note", frame(w).contentDocument.querySelector(".primary-editor").textContent.includes("Ajout"));
w.fillOptionsMenu();
let back = w.optionsMenu.lastElementChild;
same("in the window the same entry leads back", [back.getAttribute("label"), back.getAttribute("data-group")], [french ? "Remettre dans un onglet" : "Move Back into a Tab", "window"]);
w.onOptionsCommand(back);
await until(() => x.tab && x.store?.loaded && !Explorer.out, 15000);
await shown(x, second);
same("back in its tab: one tab, no window, and Zotero remembers it", [tabsOfExplorer(), notesWindows().length, nw.closed, Explorer.out, pref("tabOpen"), pref("windowOpen")], [1, 0, true, null, true, false]);
same("with the note that was open", [x.selectedID === second, x.editor.item?.id === second], [true, true]);
check("and what had just been typed is in the note", html(second).includes("Ajout") && frame(x).contentDocument.querySelector(".primary-editor").textContent.includes("Ajout"), html(second).slice(-80));
same("the tab is the selected one", win.Zotero_Tabs.selectedID, x.tab.id);

// Closed by its reader: it does not come back, and the explorer opens as a tab again.
await x.toWindow();
w = await outside();
nw = Explorer.out.window;
await shown(w, second);
nw.close();
await until(() => !Explorer.out && notesWindows().length === 0, 5000);
await sleep(100);
same("a window closed by its reader is gone for good: no tab, no window, nothing to restore", [tabsOfExplorer(), notesWindows().length, pref("tabOpen"), pref("windowOpen"), w.dead], [0, 0, false, false, true]);
x.open();
await until(() => x.tab && x.store?.loaded, 15000);
same("and the explorer opens in its tab again", [tabsOfExplorer(), notesWindows().length, pref("tabOpen")], [1, 0, true]);

// Zotero quitting closes every window: this one is to come back at the next start.
// (The flag is what Zotero's own notice of quitting sets; nothing is told to quit here.)
await x.toWindow();
w = await outside();
nw = Explorer.out.window;
await shown(w, second);
Explorer.quitting = true;
nw.close();
await until(() => !Explorer.out && notesWindows().length === 0, 5000);
Explorer.quitting = false;
await sleep(100);
same("a window closed because Zotero quits is kept for the next start", [tabsOfExplorer(), notesWindows().length, pref("windowOpen")], [0, 0, true]);
// What the next start does: the window, with nothing asked of the reader.
Explorer.openWindow();
w = await outside();
nw = Explorer.out.window;
same("and asked for again, the window opens with the explorer in it", [notesWindows().length, tabsOfExplorer(), w?.detached, !!w?.store?.loaded], [1, 0, true, true]);

// The plugin stopped while the window is open: the window goes, and comes back when the plugin starts again.
const { AddonManager: Addons } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
let addon = await Addons.getAddonByID(PLUGIN_ID);
await addon.disable();
await until(() => !win.ZoteroNoteExplorer && nw.closed && notesWindows().length === 0, 8000);
same("when the plugin is stopped its window closes, to come back with it", [nw.closed, notesWindows().length, !!win.ZoteroNoteExplorer, pref("windowOpen")], [true, 0, false, true]);
await addon.enable();
await until(() => win.ZoteroNoteExplorer && win.ZoteroNoteExplorer.constructor.out?.controller?.store?.loaded, 20000);
let again = win.ZoteroNoteExplorer, Again = again.constructor;
same("when it starts again the window is back, and no tab with it", [notesWindows().length, win.Zotero_Tabs._tabs.filter(tab => tab.type === Again.TAB_TYPE).length, Again.out.controller.detached, pref("windowOpen")], [1, 0, true, true]);
// Left as the other checks found it: in its tab.
await Again.out.controller.toTab();
await until(() => again.tab && again.store?.loaded && !Again.out, 15000);
same("and it goes back into its tab", [notesWindows().length, pref("tabOpen"), pref("windowOpen")], [0, true, false]);
Zotero.Prefs.clear("noteExplorer.pageTheme");
for (let id of [first, second]) await Zotero.Items.erase(id);
await sleep(400);
again.clearQuery();
same("no error was logged", errors(), []);
return results;
