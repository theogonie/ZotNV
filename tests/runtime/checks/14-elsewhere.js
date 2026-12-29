// The page for Zotero's other note editors (elsewhere.js): off unless asked for; then the note of the item pane, a
// note in a tab of its own and a note in its window take the theme, the typeface and the margins; the
// explorer's own note is left to the explorer; turned off, or the plugin stopped, every editor is Zotero's again.
errors();
await clear();
let size = [win.outerWidth, win.outerHeight];
win.resizeTo(1500, 900);
await sleep(300);
let Page = x.Page, Elsewhere = x.Elsewhere, Explorer = x.constructor;
let para = "<p>" + "Le canot de la station sortait par tous les temps, et le patron notait chaque sortie au crayon. ".repeat(4) + "</p>";
let first = await note("<h1>Sorties du canot</h1>" + para + "<blockquote>" + para + "</blockquote>", { tags: ["station"] });
let second = await note("<h1>Rôle d’équipage</h1>" + para);
await until(() => x.store.notes.has(first) && x.store.notes.has(second), 8000);
let style = (node, name) => node.ownerDocument.defaultView.getComputedStyle(node).getPropertyValue(name);
let rgb = colour => "rgb(" + [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16)).join(", ") + ")";
let pref = (name, value) => Zotero.Prefs.set("noteExplorer." + name, value);
let page = host => host.querySelector("#editor-view")?.contentDocument;
// Zotero's editors that show a note and are not the explorer's, in every window, their text drawn.
let editors = id => {
  let found = [];
  for (let w of Services.wm.getEnumerator(null)) {
    for (let host of w.document.querySelectorAll("note-editor")) {
      if (host.closest("#znx-root") || host.item?.id !== id || !page(host)?.querySelector(".primary-editor")) continue;
      found.push(host);
    }
  }
  return found;
};
// How an editor is drawn: its text, its typeface, its toolbar, the element's ground, the text under the note, its mark.
let look = host => {
  let d = page(host), text = d.querySelector(".primary-editor");
  return [style(text, "color"), style(text, "font-family").split(",")[0].replace(/"/g, ""), style(d.querySelector(".toolbar"), "background-color"),
    style(host, "background-color"), style(host.querySelector("#links-container"), "color"), host.getAttribute("data-znx-page")];
};
let wanted = (theme, font) => {
  let palette = Page.palette(Page.theme(theme));
  return [rgb(palette.text), font, rgb(palette.bar), rgb(palette.page), rgb(palette.text), palette.dark ? "dark" : "light"];
};
let padding = host => style(page(host).querySelector(".editor-core"), "--editor-padding-inline").trim();
// What this puts on an editor's element, among what the element holds: Zotero sets the height of a note's tab there.
let left = host => [...host.style].filter(name => /^--(?:color|material|fill|accent)-|^color|^background/.test(name));
let dressed = async (host, mark) => { await until(() => host.getAttribute("data-znx-page") === mark, 4000).catch(() => {}); await sleep(200); };

// The note of the item pane, in the library.
pref("pageTheme", "nord");
pref("pageFont", "Georgia");
win.Zotero_Tabs.select("zotero-pane");
await win.ZoteroPane.selectItem(first);
await until(() => editors(first).length === 1, 8000);
await sleep(600);
let pane = editors(first)[0];
let own = look(pane), ownPadding = padding(pane);
same("the preference is off as the plugin comes, and nothing is on Zotero's editor", [Zotero.Prefs.get("noteExplorer.pageElsewhere"), own[5], own[1] === "Georgia", left(pane).length, Elsewhere.dressed.length],
  [false, null, false, 0, 0]);

// Asked for, as the box of the panel does.
x.setElsewhere(true);
await dressed(pane, "dark");
same("asked for, the note of the item pane takes the theme and the typeface, the text under it as well", look(pane), wanted("nord", "Georgia"));
check("its frame holds the page's sheet, and the toolbar is shown as Zotero shows it",
  style(page(pane).querySelector(".primary-editor"), "caret-color") === rgb(Page.palette(Page.theme("nord")).text)
  && style(page(pane).querySelector(".toolbar"), "display") !== "none", { toolbar: style(page(pane).querySelector(".toolbar"), "display") });

// Another note in the pane: Zotero loads its editor anew, and the page is there again.
await win.ZoteroPane.selectItem(second);
await until(() => editors(second).length === 1, 8000);
let paneAfter = editors(second)[0];
await dressed(paneAfter, "dark");
same("another note chosen in the pane is drawn the same", look(paneAfter), wanted("nord", "Georgia"));

// A theme and a typeface changed in the explorer's panel (its preferences) are followed.
pref("pageTheme", "peach");
pref("pageFont", "Palatino");
await dressed(paneAfter, "light");
same("a theme and a typeface that change are followed", look(paneAfter), wanted("peach", "Palatino"));

// Wide margins: the small ones in a pane this narrow, the wide ones where there is room.
pref("pageMargins", "larger");
await sleep(400);
let narrow = page(paneAfter).documentElement.clientWidth;
same("in a narrow pane the widest margins give way to the small ones", [narrow < Elsewhere.NARROW, padding(paneAfter)], [true, Page.MARGINS.small[0] + "px"]);

// A note in a tab of its own, in a Zotero that has such tabs: 10.0.11 and 11 do.
let tabbed = typeof Zotero.Notes.open === "function";
if (tabbed) {
  await Zotero.Notes.open(first, null, {});
  await until(() => editors(first).some(host => doc.contains(host)), 8000);
  let host = editors(first).find(one => doc.contains(one));
  await dressed(host, "light");
  same("a note in a tab of its own is drawn the same, with the wide margins it has room for",
    [look(host), page(host).documentElement.clientWidth >= Elsewhere.NARROW, padding(host)], [wanted("peach", "Palatino"), true, Page.MARGINS.larger[0] + "px"]);
  let tab = win.Zotero_Tabs._tabs.find(one => one.type === "note");
  win.Zotero_Tabs.close(tab.id);
  await until(() => !win.Zotero_Tabs._tabs.some(one => one.type === "note"), 5000);
}
pref("pageMargins", "medium");

// A note in a window of its own.
win.Zotero_Tabs.select("zotero-pane");
// With tabs for notes, Zotero makes it a main window whose only tab is the note; without, a window for the note alone.
// The note that had no tab: Zotero shows the tab of one that has, in place of a window.
let opening = null;
if (tabbed) Zotero.Notes.open(second, null, { openInWindow: true }).catch(error => { opening = String(error); });
else win.ZoteroPane.openNoteWindow(second);
await until(() => editors(second).some(host => !doc.contains(host)), 30000);
let windowed = editors(second).find(host => !doc.contains(host)), noteWindow = windowed?.ownerDocument.defaultView;
check("the note opens in a window of its own", !!windowed, {
  opening, windows: [...Services.wm.getEnumerator(null)].map(w => [w.location.href.split("/").pop(), w.document === doc,
    [...w.document.querySelectorAll("note-editor")].map(host => [host.item?.id ?? null, !!page(host)?.querySelector(".primary-editor"), !!host.closest("#znx-root")])])
});
// Without it the rest has nothing to look at: what was found so far is reported.
if (!windowed) return results;
await dressed(windowed, "light");
same("a note in a window of its own is drawn the same", look(windowed), wanted("peach", "Palatino"));

// The explorer's own note is the explorer's business: with its toolbar hidden there, the others keep theirs.
x.setPage("toolbar", "hidden");
win.Zotero_Tabs.select(x.tab.id);
x.select(second, { now: true });
await until(() => x.root.getAttribute("data-note") === "shown" && page(x.editor)?.querySelector(".primary-editor"), 8000);
await sleep(400);
same("the explorer's own note is left to the explorer: nothing of this is on it, and its toolbar is hidden there alone",
  [x.editor.hasAttribute("data-znx-page"), Elsewhere.dressed.some(entry => entry.host.deref() === x.editor), style(page(x.editor).querySelector(".toolbar"), "display"),
    style(page(windowed).querySelector(".toolbar"), "display") !== "none"], [false, false, "none", true]);
x.setPage("toolbar", "shown");

// The box of the panel says so, and turns it off.
if (!x.panel.open) x.pageButton.click();
await until(() => x.panel.open, 3000);
let boxes = [...x.panel.node.querySelectorAll(".znx-panel-box")];
let label = boxes[1]?.closest("label")?.textContent;
let ticked = boxes[1]?.checked;
boxes[1].click();
await until(() => !windowed.hasAttribute("data-znx-page"), 4000).catch(() => {});
await sleep(300);
same("the second box of the panel is ticked while it is on; unticked, the preference is off",
  [boxes.length, label === Explorer.strings?.[Zotero.locale.startsWith("fr") ? "fr" : "en"]?.["page.elsewhere"] || label, ticked, boxes[1].checked, Zotero.Prefs.get("noteExplorer.pageElsewhere")],
  [2, label, true, false, false]);
check("its label is the one written for it", /autres notes de Zotero|Zotero's Other Notes/.test(label), { label });
x.panel.close?.();
win.Zotero_Tabs.select("zotero-pane");
await win.ZoteroPane.selectItem(first);
await until(() => editors(first).some(host => doc.contains(host)), 8000);
await sleep(600);
let paneOff = editors(first).find(host => doc.contains(host));
same("turned off, the editors are Zotero's again: the pane, the window, nothing kept",
  [look(paneOff), padding(paneOff), look(windowed)[1] === "Palatino", windowed.getAttribute("data-znx-page"), left(windowed).length, left(paneOff).length, Elsewhere.dressed.length],
  [own, ownPadding, false, null, 0, 0, 0]);

// On again, then the plugin stopped: everything is given back; started again, it is on as the preference says.
pref("pageElsewhere", true);
await dressed(paneOff, "light");
await dressed(windowed, "light");
same("on again from its preference, both are dressed", [look(paneOff), look(windowed)], [wanted("peach", "Palatino"), wanted("peach", "Palatino")]);
const { AddonManager: Addons } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
let addon = await Addons.getAddonByID(PLUGIN_ID);
await addon.disable();
await until(() => !win.ZoteroNoteExplorer && !windowed.hasAttribute("data-znx-page"), 8000).catch(() => {});
await sleep(300);
same("the plugin stopped, Zotero's editors are as Zotero made them",
  [!!win.ZoteroNoteExplorer, look(paneOff), look(windowed)[1] === "Palatino", windowed.getAttribute("data-znx-page"), left(windowed).length, left(paneOff).length],
  [false, own, false, null, 0, 0]);
await addon.enable();
await until(() => win.ZoteroNoteExplorer?.store?.loaded, 20000);
let again = win.ZoteroNoteExplorer;
await dressed(windowed, "light");
same("started again with the preference on, the editors open are dressed at once", [look(paneOff), look(windowed)], [wanted("peach", "Palatino"), wanted("peach", "Palatino")]);

// Left as the other checks found it.
noteWindow.close();
for (let name of ["pageElsewhere", "pageTheme", "pageFont", "pageMargins", "pageToolbar"]) Zotero.Prefs.clear("noteExplorer." + name);
await sleep(300);
same("with the preference cleared nothing is left on the pane's editor", [paneOff.getAttribute("data-znx-page"), left(paneOff).length, again.Elsewhere.dressed.length], [null, 0, 0]);
win.Zotero_Tabs.select(again.tab.id);
for (let id of [first, second]) await Zotero.Items.erase(id);
await sleep(400);
again.clearQuery();
win.resizeTo(...size);
// Zotero logs this itself each time a note's tab or window closes, with or without the plugin's page on it.
let own11 = /nsIControllers\.removeController.*editorInstance\.js/;
same("no error was logged, but Zotero's own as a note's tab and window close", errors().filter(line => !own11.test(line)), []);
return results;
