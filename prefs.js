// The default values of the plugin's preferences, which Zotero reads when the
// plugin starts. explorer.js reads and writes them as "noteExplorer.<name>";
// the settings pane (prefs.xhtml) is bound to some of them by their full name,
// and page.js knows what the "page…" ones may hold.

// How the list is shown: its order ("modified", "added" or "title"), beside
// the note ("side") or above it ("stack"), with or without excerpts and dates.
pref("extensions.zotero.noteExplorer.sort", "modified");
pref("extensions.zotero.noteExplorer.layout", "side");
pref("extensions.zotero.noteExplorer.previews", true);
pref("extensions.zotero.noteExplorer.dates", true);
// The text sizes of the list and of the note, in percent.
pref("extensions.zotero.noteExplorer.listZoom", 100);
pref("extensions.zotero.noteExplorer.noteZoom", 100);
// The page the open note is set on. An empty theme or font is Zotero's own.
// The toolbar is the formatting toolbar of Zotero's editor: "shown",
// "selection" (only while text is selected) or "hidden".
pref("extensions.zotero.noteExplorer.pageTheme", "");
pref("extensions.zotero.noteExplorer.pageFont", "");
pref("extensions.zotero.noteExplorer.pageWidth", "medium");
pref("extensions.zotero.noteExplorer.pageMargins", "medium");
pref("extensions.zotero.noteExplorer.pageLine", "normal");
pref("extensions.zotero.noteExplorer.pageParagraphs", "normal");
pref("extensions.zotero.noteExplorer.pageToolbar", "shown");
pref("extensions.zotero.noteExplorer.pageFooter", true);
// Whether the theme, the typeface, the line length, the margins and the
// spacing also dress Zotero's other note editors (elsewhere.js).
pref("extensions.zotero.noteExplorer.pageElsewhere", false);
// The size of the list in pixels: its width beside the note, its height above it.
pref("extensions.zotero.noteExplorer.listWidth", 320);
pref("extensions.zotero.noteExplorer.listHeight", 220);
// What the list covers. 0 stands for the user's own library, and for no
// collection in particular.
pref("extensions.zotero.noteExplorer.libraryID", 0);
pref("extensions.zotero.noteExplorer.allLibraries", false);
pref("extensions.zotero.noteExplorer.children", false);
pref("extensions.zotero.noteExplorer.collectionID", 0);
// Whether converting Markdown also fetches the images it names on the web.
pref("extensions.zotero.noteExplorer.convertImages", false);
// Searching: near spellings when nothing matches as typed, and the words of
// the search marked in the open note.
pref("extensions.zotero.noteExplorer.fuzzy", true);
pref("extensions.zotero.noteExplorer.highlight", true);
// The notes pinned on this computer, as JSON ({ libraryID: [key, …] }), and
// the tag that pins a note when one is given.
pref("extensions.zotero.noteExplorer.pins", "");
pref("extensions.zotero.noteExplorer.pinTag", "");
// What to bring back when Zotero starts: the tab, selected or not, or the
// window of its own.
pref("extensions.zotero.noteExplorer.tabOpen", false);
pref("extensions.zotero.noteExplorer.tabActive", false);
pref("extensions.zotero.noteExplorer.windowOpen", false);
// The letter that opens the explorer, with Shift and Cmd (Ctrl elsewhere).
pref("extensions.zotero.noteExplorer.shortcutKey", "E");
