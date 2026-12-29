/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The explorer itself: a search-or-create field, a live-filtered list of notes
 * and Zotero's own note editor, in a "Notes" tab of a main window or in a
 * window of its own. There is one controller per Zotero main window, made by
 * bootstrap.js, and one more for the window of its own while it is open.
 *
 * The controller reads the notes through NoteStore (store.js) and searches
 * them with NoteSearch (search.js). It leaves the marks in the open note to
 * NoteHighlighter (highlight.js), the look of its page to NotePage (page.js)
 * and the panel that sets it to NotePanel (panel.js), the conversions to
 * NoteMarkdown (markdown.js), and takes its texts from NoteExplorerStrings
 * (strings.js). explorer.css draws it.
 *
 * Much of this file leans on parts of Zotero that are not a public interface:
 * Zotero_Tabs, the <note-editor> element and the frame inside it, a few ids of
 * the main window. Each such place says so; missing() names what is tested
 * before the explorer starts. */
var NoteExplorer = class NoteExplorer {
  // Zotero_Tabs splits tab types on "-", so the type must not contain one.
  static TAB_TYPE = "noteexplorer";
  // Row heights at normal text size: with two lines of text, with one, without any.
  static ROW_HEIGHT = { side: 66, stack: 28, line: 28 };
  // The least width, or height, that the list can be given, in pixels. The
  // style sheet names the same number (.znx-list-pane in explorer.css).
  static MIN_LIST = 180;
  // The text sizes allowed, in percent of the normal size.
  static ZOOM = { min: 60, max: 300 };
  // How long the editor is given to take the keyboard, in milliseconds.
  static EDITOR_WAIT = 4000;
  // Above this many characters of notes, near matches are looked for in titles only.
  static NEAR_LIMIT = 8000000;
  // The conversions of Markdown that can be undone: note id → what the note
  // said before. Shared by the windows, and kept in the profile between sessions.
  static history = { entries: new Map(), loading: null, writing: Promise.resolve() };
  // What the file keeps at most: so many notes, and so many characters in all.
  static HISTORY_LIMIT = { notes: 40, size: 4000000 };

  // The file of Zotero's profile that keeps the conversions between sessions.
  static historyPath() {
    return PathUtils.join(PathUtils.profileDir, "note-explorer-conversions.json");
  }

  // Reads that file into history.entries, once for the whole of Zotero: later
  // calls return the same promise, which never rejects. The file names each
  // note by its library and key, which do not change from one session to the
  // next; a note that no longer exists is left out.
  static loadHistory() {
    let history = NoteExplorer.history;
    history.loading ??= (async () => {
      try {
        let path = NoteExplorer.historyPath();
        if (!await IOUtils.exists(path)) return;
        let stored = await IOUtils.readJSON(path);
        for (let entry of Array.isArray(stored?.conversions) ? stored.conversions : []) {
          if (!entry || typeof entry.before !== "string" || typeof entry.text !== "string") continue;
          let id = Zotero.Items.getIDFromLibraryAndKey(Number(entry.libraryID), String(entry.key));
          if (!id || history.entries.has(id)) continue;
          history.entries.set(id, {
            before: entry.before, text: entry.text, libraryID: Number(entry.libraryID), key: String(entry.key), at: Number(entry.at) || 0
          });
        }
      }
      catch (error) {
        Zotero.logError(error);
      }
    })();
    return history.loading;
  }

  // Writes the conversions to the file. The writes are chained, so that two
  // never run at once; the promise returned is that of this write, and never
  // rejects.
  // Only the most recent conversions go to the file, which stays small.
  static saveHistory() {
    let history = NoteExplorer.history, limit = NoteExplorer.HISTORY_LIMIT;
    history.writing = history.writing.then(async () => {
      // The file is read before it is written over. A conversion made while
      // it was still being read would otherwise leave in it nothing but
      // itself, and those of the sessions before would be lost.
      await NoteExplorer.loadHistory();
      let conversions = [], size = 0;
      for (let entry of [...history.entries.values()].sort((a, b) => b.at - a.at)) {
        if (conversions.length >= limit.notes) break;
        // A note too long for the room that is left is passed over, and the
        // older ones behind it still go in: one long note does not empty the
        // file of the others.
        let length = entry.before.length + entry.text.length;
        if (size + length > limit.size) continue;
        size += length;
        conversions.push({ libraryID: entry.libraryID, key: entry.key, at: entry.at, text: entry.text, before: entry.before });
      }
      let path = NoteExplorer.historyPath();
      await IOUtils.writeJSON(path, { version: 1, conversions }, { tmpPath: path + ".tmp" });
    }).catch(error => Zotero.logError(error));
    return history.writing;
  }

  // An image written by the conversion, and the kinds of image Zotero takes from the web.
  static WEB_IMAGE = /<img alt="([^"]*)" src="(https?:\/\/[^"]+)">/g;
  static IMAGE_TYPES = ["image/jpeg", "image/png"];

  // A file name for a note's title: no character a file system refuses.
  // Returns "note" when nothing is left of the title, or when what is left
  // is a name that Windows keeps for itself.
  static fileName(title) {
    let name = String(title ?? "").normalize("NFC").replace(/[\/\\:*?"<>|\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ").trim().replace(/^\.+/, "");
    // At most 80 characters, and 200 bytes once written in UTF-8: most file
    // systems take a name of 255 bytes, a character outside ASCII is two to
    // four of them, and the number and the extension are still to be added.
    // The name is cut between characters, never inside one.
    let kept = "", count = 0, bytes = 0;
    for (let character of name) {
      let code = character.codePointAt(0);
      bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
      if (++count > 80 || bytes > 200) break;
      kept += character;
    }
    name = kept.replace(/[. ]+$/, "");
    return !name || /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? "note" : name;
  }

  // ---- A window of its own ---------------------------------------------------
  // The explorer can leave its tab for a window of its own: one for the whole
  // of Zotero, whatever the number of main windows. `out` is that window once
  // asked for, and its explorer once it has loaded; `home` is what a new
  // explorer needs to know of the plugin, set when the plugin starts.
  static WINDOW_URL = "chrome://zotnv/content/notes.xhtml";
  // How long the window is given to load before it is given up, in milliseconds.
  static WINDOW_WAIT = 10000;
  static out = null;
  static home = null;
  // quitting: Zotero is on its way out and closing every window; set by
  // bootstrap.js.
  static quitting = false;
  // The reader has been told that the tab could not be made: see report().
  static reported = false;

  // Whether the window can be opened: not when Zotero refused it an address.
  static get canWindow() {
    return NoteExplorer.home?.windowed !== false;
  }

  // Opens the window, or brings it forward when it is there already.
  // launch: the search and the note to take up there. opener: the main
  // window that asks, whose clock times the wait and whose tab is gone back
  // to if the window does not load.
  // Returns the window, or null when it cannot be opened. The explorer is
  // not in it yet: the window's own script calls windowLoaded() when the
  // window is ready for it.
  static openWindow(launch = null, opener = null) {
    let out = NoteExplorer.out;
    if (out?.window && !out.window.closed) {
      out.window.focus();
      out.controller?.focusSearch(true);
      return out.window;
    }
    if (!NoteExplorer.home || !NoteExplorer.canWindow) return null;
    try {
      // What the window's own script calls once the window has loaded.
      let io = { loaded: window => NoteExplorer.windowLoaded(window), unloading: window => NoteExplorer.windowUnloading(window) };
      io.wrappedJSObject = io;
      let window = Services.ww.openWindow(null, NoteExplorer.WINDOW_URL, "zotnv-notes", "chrome,resizable,centerscreen,dialog=no", io);
      let out = NoteExplorer.out = { window, controller: null, launch, keep: false, opener, timer: null };
      // A window whose scripts do not run, in a Zotero that has changed,
      // never calls back: left alone, it would stay empty and come back at
      // every start. It is waited for a few seconds, and no longer.
      out.timer = opener?.setTimeout(() => {
        if (NoteExplorer.out === out && !out.controller) NoteExplorer.abandonWindow(new Error("ZotNV: the window of its own did not load"));
      }, NoteExplorer.WINDOW_WAIT) ?? null;
      return window;
    }
    catch (error) {
      Zotero.logError(error);
      NoteExplorer.out = null;
      return null;
    }
  }

  // Called by the window's script (content/notes.js) once the window has
  // loaded: the explorer is made in it. A window that nobody expects any
  // more, the plugin having stopped or the wait being over, is closed. One
  // in which no explorer can be made is given up for the tab.
  static windowLoaded(window) {
    let out = NoteExplorer.out;
    if (!out || out.window !== window || !NoteExplorer.home) {
      window.close();
      return;
    }
    out.opener?.clearTimeout(out.timer);
    try {
      let { rootURI, version } = NoteExplorer.home;
      let controller = out.controller = new NoteExplorer(window, rootURI, version, { detached: true, launch: out.launch });
      window.ZoteroNoteExplorer = controller;
      controller.init();
      out.launch = null;
    }
    catch (error) {
      NoteExplorer.abandonWindow(error);
    }
  }

  // Gives the window up: it did not load, or no explorer could be made in
  // it. The reason is logged, the window closed, and the preference cleared,
  // so that the window is not asked for again when Zotero next starts.
  // Returns what was kept of it ({ launch, opener, … }), or null when there
  // was no window; whoever calls shows the explorer somewhere else.
  static dropWindow(error) {
    let out = NoteExplorer.out;
    if (!out) return null;
    Zotero.logError(error);
    NoteExplorer.out = null;
    out.opener?.clearTimeout(out.timer);
    try { out.controller?.destroy(true); }
    catch (cleanupError) { Zotero.logError(cleanupError); }
    try {
      delete out.window.ZoteroNoteExplorer;
      if (!out.window.closed) out.window.close();
    }
    catch (cleanupError) { Zotero.logError(cleanupError); }
    Zotero.Prefs.set("noteExplorer.windowOpen", false);
    return out;
  }

  // Gives the window up, and has the explorer go back to its tab: in the
  // main window that asked for the window, or else in the one Zotero names.
  // The tab takes up the search and the note that the window was to take up,
  // and is only gone to when a reader had asked for the window.
  static abandonWindow(error) {
    let out = NoteExplorer.dropWindow(error);
    if (!out) return;
    let explorer = [out.opener, Zotero.getMainWindow?.()].map(window => window?.ZoteroNoteExplorer)
      .find(one => one && !one.dead && !one.detached);
    explorer?.open({ select: out.launch != null, launch: out.launch });
  }

  // The window is going: its explorer is taken down while the editor's frame
  // is still there to hand over what was being written.
  // Called by the window's script as the window unloads, and by
  // closeWindow() before it closes the window.
  static windowUnloading(window) {
    let out = NoteExplorer.out;
    if (!out || out.window !== window) return;
    NoteExplorer.out = null;
    out.opener?.clearTimeout(out.timer);
    try { out.controller?.destroy(true); }
    catch (error) { Zotero.logError(error); }
    try { delete window.ZoteroNoteExplorer; }
    catch {}
    // Closed by its reader: it is not to come back when Zotero next starts.
    // Zotero quitting, or the plugin stopping, closes it too, and then it is.
    let leaving = NoteExplorer.quitting || Services.startup?.shuttingDown === true;
    if (!out.keep && !leaving) Zotero.Prefs.set("noteExplorer.windowOpen", false);
  }

  // Closes the window, taking its explorer down first.
  // keep: the window is to come back with the plugin, as a tab would.
  static closeWindow(keep = false) {
    let out = NoteExplorer.out;
    if (!out) return;
    out.keep = keep;
    NoteExplorer.windowUnloading(out.window);
    try { out.window.close(); }
    catch (error) { Zotero.logError(error); }
  }

  // What this version of Zotero lacks of what the explorer needs, by name.
  // Asked by bootstrap.js before it makes an explorer: an empty list means
  // that the explorer can start. The <note-editor> element is tested later,
  // when the tab is made.
  static missing(window) {
    let tabs = window.Zotero_Tabs, lacking = [];
    let need = (name, ok) => {
      if (!ok) lacking.push(name);
    };
    need("Zotero_Tabs", !!tabs && ["add", "select", "close", "getState"].every(name => typeof tabs[name] === "function"));
    need("#zotero-tabs-toolbar", !!window.document.getElementById("zotero-tabs-toolbar"));
    need("Zotero.Notifier", typeof Zotero.Notifier?.registerObserver === "function");
    need("Zotero.DB", typeof Zotero.DB?.queryAsync === "function");
    need("Zotero.Items", typeof Zotero.Items?.getAsync === "function");
    return lacking;
  }

  // A text size brought within the sizes allowed; 100 for what is not a size.
  static clampZoom(value) {
    value = Number(value);
    if (!Number.isFinite(value) || value <= 0) return 100;
    return Math.max(NoteExplorer.ZOOM.min, Math.min(NoteExplorer.ZOOM.max, value));
  }

  // Zoom ratio for one wheel event. A trackpad pinch reaches the window as
  // ctrl+wheel with small pixel deltas; a wheel reports lines, or larger ones.
  static zoomFactor(deltaY, deltaMode, pinch) {
    let pixels = deltaMode === 1 ? deltaY * 20 : deltaMode === 2 ? deltaY * 400 : deltaY;
    let step = -pixels * (pinch && deltaMode === 0 ? 0.01 : 0.002);
    return Math.exp(Math.max(-0.25, Math.min(0.25, step)));
  }

  // window: a main window of Zotero, or the explorer's own window when
  // options.detached is true. rootURI and version: where the plugin's files
  // are, and its version. options.launch: the search and the note to take up
  // when the explorer is first shown. Only the preferences are read here:
  // nothing is added to the window before init().
  constructor(window, rootURI, version, options = {}) {
    this.window = window;
    this.doc = window.document;
    this.rootURI = rootURI;
    this.version = version;
    // In a window of its own instead of a tab of the main window; and what
    // to take up when the explorer is next shown: { query, selectedID }.
    this.detached = options.detached === true;
    this.launch = options.launch || null;
    // dead: destroy() has run. chrome: the elements added to the main window,
    // to be removed with the plugin. tab: { id, container } while the explorer
    // is shown, null while its tab is closed.
    this.dead = false;
    this.chrome = [];
    this.tab = null;
    let language = String(Zotero.locale || "en").slice(0, 2).toLowerCase();
    this.strings = NoteExplorerStrings[language] || NoteExplorerStrings.en;
    let sort = this.getPref("sort"), layout = this.getPref("layout");
    this.sort = ["modified", "added", "title"].includes(sort) ? sort : "modified";
    this.layout = layout === "stack" ? "stack" : "side";
    this.previews = this.getPref("previews") !== false;
    this.dates = this.getPref("dates") !== false;
    // Text sizes in percent, one for the list and one for the note.
    this.zoom = {
      list: Math.round(NoteExplorer.clampZoom(this.getPref("listZoom"))),
      note: Math.round(NoteExplorer.clampZoom(this.getPref("noteZoom")))
    };
    // Unrounded, so that the small steps of a pinch add up.
    this.zoomExact = { ...this.zoom };
    // How the open note is set on its page, and the style sheet that does it:
    // { doc, uri } once it is in the document of the editor's frame.
    this.setting = NotePage.settings(name => this.getPref(NotePage.pref(name)));
    this.pageSheet = null;
    this.sizes = {
      side: Math.max(NoteExplorer.MIN_LIST, Number(this.getPref("listWidth")) || 320),
      stack: Math.max(NoteExplorer.MIN_LIST, Number(this.getPref("listHeight")) || 220)
    };
    try { this.collator = new Intl.Collator(Zotero.locale, { numeric: true, sensitivity: "base" }); }
    catch { this.collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }); }
    // The notes pinned to the top of the list on this computer, as "libraryID/key".
    this.pinned = new Set();
    // With a pin tag, a pin is that tag on the note, and travels with the sync.
    this.pinTag = String(this.getPref("pinTag") || "").trim();
    this.pinTest = entry => this.isPinnedEntry(entry);
    this.compare = NoteSearch.comparator(this.sort, this.collator, this.pinTest);
    // What is listed: one library or all of them, with or without the notes
    // attached to a document, everywhere or in one collection.
    this.allLibraries = this.getPref("allLibraries") === true;
    this.children = this.getPref("children") === true;
    this.collectionID = 0;
    this.collectionSet = null;
    this.tolerant = this.getPref("fuzzy") !== false;
    this.highlight = this.getPref("highlight") !== false;
    // Notes whose Markdown was converted, with their text from before.
    this.conversions = NoteExplorer.history.entries;
    // The notes selected besides the one that is shown, and where a range starts.
    this.extra = new Set();
    this.anchorID = null;
    // The keys typed while the editor was taking the keyboard, to be handed to
    // it; null when none are being kept.
    this.held = null;
  }

  // The plugin's preferences are those under "extensions.zotero.noteExplorer.":
  // this reads one by the rest of its name.
  getPref(name) {
    return Zotero.Prefs.get("noteExplorer." + name);
  }

  // Writes one. Whoever observes that preference, this explorer included, is told.
  setPref(name, value) {
    Zotero.Prefs.set("noteExplorer." + name, value);
  }

  // The text of the interface kept under a key, in Zotero's language or else
  // in English, with each {name} replaced by values.name. A key that no
  // language defines comes back as it is.
  t(key, values = {}) {
    let text = this.strings[key] ?? NoteExplorerStrings.en[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match));
  }

  // An HTML element of the window. attributes.text is its text, not an
  // attribute; children are nodes or strings.
  el(tag, attributes = {}, children = []) {
    let node = this.doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
    for (let [name, value] of Object.entries(attributes)) {
      if (name === "text") node.textContent = value;
      else node.setAttribute(name, value);
    }
    node.append(...children);
    return node;
  }

  // One of Zotero's own icons. It is loaded by the window, not by the plugin's
  // stylesheet, which is not allowed to link to chrome:// images.
  icon(name) {
    return this.el("img", { class: "znx-img", src: `chrome://zotero/skin/16/universal/${name}.svg`, alt: "", draggable: "false" });
  }

  // A XUL element (a menu, a key, a toolbar button), which only Zotero's own
  // windows can hold.
  xul(tag, attributes = {}) {
    let node = this.doc.createXULElement(tag);
    for (let [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  // ---- Main window integration -------------------------------------------

  // Puts the explorer in its window. In a main window: its style sheet, its
  // shortcut, its button beside the tab bar and its entry in the Tools menu;
  // what Zotero_Tabs must know of the tab type; the observers; then the tab,
  // or the window, that was open when Zotero last stopped. Throws when the
  // window is not as expected; bootstrap.js then calls destroy(), which
  // removes whatever had been added.
  init() {
    if (this.detached) {
      this.initWindow();
      return;
    }
    let doc = this.doc, tabs = this.window.Zotero_Tabs;
    let toolbar = doc.getElementById("zotero-tabs-toolbar");
    if (!tabs || !toolbar) throw new Error("ZotNV: main window tabs unavailable");
    let type = NoteExplorer.TAB_TYPE;

    // A release-specific URL: Gecko keeps a stylesheet cached across updates.
    let style = this.el("link", { rel: "stylesheet", href: this.rootURI + "explorer.css?v=" + encodeURIComponent(this.version) });
    doc.documentElement.append(style);
    this.chrome.push(style);

    // The shortcut: a <key> of the window, in a <keyset> beside Zotero's own
    // ("mainKeyset" is the id of Zotero's; without it the window's root will do).
    let { letter, label } = this.shortcut();
    let keyset = this.keyset = this.xul("keyset", { id: "znx-keyset" });
    // A <key> only fires with an oncommand attribute present.
    let key = this.xul("key", { id: "znx-key-open", modifiers: "accel shift", key: letter, oncommand: "//" });
    key.addEventListener("command", () => this.open());
    keyset.append(key);
    (doc.getElementById("mainKeyset")?.parentNode || doc.documentElement).append(keyset);
    this.chrome.push(keyset);

    // The button, first in the toolbar at the right of the tab bar
    // ("zotero-tabs-toolbar", an id of Zotero's own, tested by missing()).
    let button = this.button = this.xul("toolbarbutton", {
      id: "znx-open", class: "zotero-tb-button", tabindex: "-1", image: "chrome://zotero/skin/20/universal/note.svg",
      tooltiptext: `${this.t("open")} (${label})`, "aria-label": this.t("open")
    });
    button.addEventListener("command", () => this.open());
    toolbar.insertBefore(button, toolbar.firstChild);
    this.chrome.push(button);

    // The entry at the top of the Tools menu. A Zotero that names its menu
    // otherwise does not get the entry, and nothing else changes.
    let popup = doc.getElementById("menu_ToolsPopup");
    if (popup) {
      let item = this.xul("menuitem", { id: "znx-menu-open", label: this.t("open"), key: "znx-key-open" });
      item.addEventListener("command", () => this.open());
      popup.insertBefore(item, popup.firstChild);
      this.chrome.push(item);
    }

    // What Zotero_Tabs asks of each type of tab, kept by name in its tabHooks:
    // how to give the keyboard back to the tab, what to restore of it and what
    // to call it. tabHooks is internal to Zotero 10 and is tested for: without
    // it the hooks are not set, and Zotero deals with the tab as it can.
    this.hooks = {
      refocus: async () => this.restoreFocus(),
      focusFirst: async () => this.focusSearch(),
      // Without these, Zotero would fail on a tab type it does not know.
      restoreState: async () => ({ itemID: null }),
      getTitle: async () => this.t("tabTitle")
    };
    if (tabs.tabHooks) {
      for (let [name, hook] of Object.entries(this.hooks)) (tabs.tabHooks[name] ||= {})[type] = hook;
    }

    // Keep this tab out of Zotero's saved session: restoring a session that
    // names a tab type whose plugin is disabled or removed fails, and takes
    // the tabs after it down with it. The plugin reopens its own tab instead.
    // getState() is replaced on this window's Zotero_Tabs, and put back by
    // destroy(). The replacement expects getState() to return an array of
    // tabs that each say their type. An answer of any other shape, in a
    // Zotero that describes its tabs otherwise, is handed back as it came:
    // failing here would keep Zotero from saving its own session.
    let original = tabs.getState;
    let filtered = function () {
      let state = original.apply(this, arguments);
      return Array.isArray(state) ? state.filter(tab => tab?.type !== type) : state;
    };
    tabs.getState = filtered;
    this.statePatch = { original, filtered };

    // Zotero's notifier tells of every tab added, selected or closed.
    this.tabObserverID = Zotero.Notifier.registerObserver({ notify: () => this.onTabEvent() }, ["tab"], "noteExplorerTabs");
    // Settings changed in the preferences, or in another window, apply at once.
    this.prefObservers = NoteExplorer.LIVE_PREFS.map(name =>
      Zotero.Prefs.registerObserver("noteExplorer." + name, () => this.onPrefChange(name)));
    // Zotero restores its own tabs; the explorer restores its own, or the
    // window it had been taken out into.
    if (this.getPref("windowOpen")) {
      // A second main window does not call forward a window that is there already.
      // A window that cannot be opened leaves the explorer in its tab.
      if (!NoteExplorer.out && !NoteExplorer.openWindow(null, this.window)) {
        this.setPref("windowOpen", false);
        this.open({ select: false });
      }
    }
    else if (this.getPref("tabOpen")) this.open({ select: !!this.getPref("tabActive") });
  }

  // In a window of its own there is no tab bar, button or menu to add to:
  // the window holds the explorer and nothing else.
  initWindow() {
    let style = this.el("link", { rel: "stylesheet", href: this.rootURI + "explorer.css?v=" + encodeURIComponent(this.version) });
    this.doc.documentElement.append(style);
    this.chrome.push(style);
    this.doc.title = this.t("tabTitle");
    this.prefObservers = NoteExplorer.LIVE_PREFS.map(name =>
      Zotero.Prefs.registerObserver("noteExplorer." + name, () => this.onPrefChange(name)));
    this.createTab(true);
    this.focusSearch(true);
  }

  // Takes the explorer out of its window: closes its tab, stops observing,
  // and removes what init() added to the main window. Does nothing the
  // second time, and copes with an init() that failed half-way.
  // windowClosing: the main window is going away, so leave it as it is.
  destroy(windowClosing = false) {
    if (this.dead) return;
    let tabs = this.window.Zotero_Tabs;
    if (this.tab) {
      if (windowClosing) this.teardownTab();
      else {
        // Closed by the plugin being disabled or updated, not by the user:
        // remember that the tab was open.
        this.keepOpenPref = true;
        try { tabs.close(this.tab.id); }
        catch (error) {
          Zotero.logError(error);
          this.teardownTab();
        }
      }
    }
    this.dead = true;
    if (this.tabObserverID) Zotero.Notifier.unregisterObserver(this.tabObserverID);
    for (let symbol of this.prefObservers || []) Zotero.Prefs.unregisterObserver(symbol);
    this.prefObservers = [];
    if (windowClosing) return;
    // The hooks and the patch are only taken back while they are still the
    // explorer's own: another plugin may have put its own over them since.
    if (tabs?.tabHooks) {
      for (let [name, hook] of Object.entries(this.hooks || {})) {
        if (tabs.tabHooks[name]?.[NoteExplorer.TAB_TYPE] === hook) delete tabs.tabHooks[name][NoteExplorer.TAB_TYPE];
      }
    }
    if (this.statePatch && tabs.getState === this.statePatch.filtered) tabs.getState = this.statePatch.original;
    for (let node of this.chrome) node.remove();
    this.chrome = [];
    this.doc.documentElement.removeAttribute("znx-active");
  }

  // The preferences observed for as long as the explorer lives: those of
  // the settings pane, and those that another window may change, by its
  // menu, its panel, a pin or a text size.
  static LIVE_PREFS = ["children", "allLibraries", "fuzzy", "highlight", "pinTag", "shortcutKey", "dates",
    "pageTheme", "pageFont", "pageWidth", "pageMargins", "pageLine", "pageParagraphs", "pageToolbar", "pageFooter", "pageElsewhere",
    "pins", "listZoom", "noteZoom"];

  // The letter of the shortcut, and the shortcut as it is written for the
  // reader: { letter, label }.
  shortcut() {
    let letter = String(this.getPref("shortcutKey") || "E").trim().slice(0, 1).toUpperCase() || "E";
    return { letter, label: Zotero.isMac ? "⇧⌘" + letter : "Ctrl+Shift+" + letter };
  }

  // One of LIVE_PREFS changed, in the settings pane, in another window or
  // here: take it up. A preference this explorer has just written comes back
  // through here as well, and finds nothing left to do.
  onPrefChange(name) {
    if (this.dead) return;
    let value = this.getPref(name);
    if (name === "children") this.setChildren(value === true);
    else if (NotePage.named(name)) {
      this.setting = NotePage.settings(setting => this.getPref(NotePage.pref(setting)));
      this.applyPage();
    }
    else if (name === "allLibraries") this.setAllLibraries(value === true);
    else if (name === "fuzzy") {
      this.tolerant = value !== false;
      if (!this.tab) return;
      this.stamp++;
      this.search(this.selectedID);
      this.paint();
    }
    else if (name === "highlight") {
      this.highlight = value !== false;
      this.marker?.schedule(0);
    }
    else if (name === "pinTag") {
      this.pinTag = String(value || "").trim();
      if (this.tab && this.store?.loaded) this.resort();
    }
    else if (name === "pins") {
      // A note pinned or unpinned in another window. The pins are one
      // preference, which each window writes whole: a window that kept to
      // its own set would, at its next pin, write over those made elsewhere.
      // A window's own write comes back here too, and changes nothing.
      let pinned = this.loadPins();
      if (pinned.size === this.pinned.size && [...pinned].every(pin => this.pinned.has(pin))) return;
      this.pinned = pinned;
      if (this.tab && this.store?.loaded) this.resort();
    }
    else if (name === "listZoom" || name === "noteZoom") {
      // A text size chosen in another window: it is taken here as well, as
      // the size to show and the one to start from at the next change. An
      // explorer without a tab remembers it for the tab it will make, which
      // is how the explorer comes back from its window with the sizes it had
      // there. The size that this window wrote itself is already its own.
      let region = name === "listZoom" ? "list" : "note";
      let size = Math.round(NoteExplorer.clampZoom(value));
      if (size === this.zoom[region]) return;
      if (this.tab) this.setZoom(region, size);
      else this.zoom[region] = this.zoomExact[region] = size;
    }
    else if (name === "dates") this.setDates(value !== false);
    else if (name === "pageElsewhere") this.panel?.sync();
    else if (name === "shortcutKey" && !this.detached) {
      let { letter, label } = this.shortcut();
      this.button.setAttribute("tooltiptext", `${this.t("open")} (${label})`);
      // A key that changes is only taken into account when its keyset is put
      // in the document again.
      let parent = this.keyset.parentNode;
      this.keyset.firstChild.setAttribute("key", letter);
      this.keyset.remove();
      parent?.append(this.keyset);
    }
  }

  // A tab was added, selected or closed somewhere.
  // Called through Zotero's notifier, for the tabs of every window. Also
  // remembers whether the explorer's tab is the selected one, for the next
  // start.
  onTabEvent() {
    if (this.dead) return;
    this.syncActive();
    if (!this.tab) return;
    let active = this.doc.documentElement.hasAttribute("znx-active");
    if (this.getPref("tabActive") !== active) this.setPref("tabActive", active);
  }

  // The context pane belongs to reader and note tabs; a stylesheet rule keyed
  // on this attribute keeps it away while the explorer is the selected tab.
  // In a window of its own there is no such pane: the list is only drawn
  // again.
  syncActive() {
    if (this.dead) return;
    if (this.detached) {
      if (this.tab) this.scheduleRender();
      return;
    }
    // selectedID is the id of the tab that Zotero_Tabs is showing.
    let active = !!this.tab && this.window.Zotero_Tabs.selectedID === this.tab.id;
    this.doc.documentElement.toggleAttribute("znx-active", active);
    if (active) this.scheduleRender();
    // The panel of the page does not wait, open, behind another tab.
    else this.panel?.close();
  }

  // Shows the explorer: goes to its tab, making it first if need be, or
  // brings its window forward. select: false makes the tab without going to
  // it. launch: the search and the note to take up in a tab that is made.
  // Never throws: a failure is logged, and the reader told of it once.
  open({ select = true, launch = null } = {}) {
    if (this.dead || this.detached) return;
    let out = NoteExplorer.out;
    if (out) {
      // Taken out into its own window: that window comes forward.
      if (out.controller || !out.window?.closed) {
        NoteExplorer.openWindow();
        return;
      }
      // A window that went before it had loaded never ran its script, and
      // told nobody: it is given up, and the tab is used.
      launch ??= NoteExplorer.dropWindow(new Error("ZotNV: the window of its own was closed before it loaded"))?.launch ?? null;
    }
    try {
      if (select && this.tab) this.lastFocus = "search";
      if (!this.tab) {
        this.launch = launch;
        this.createTab(select);
      }
      else if (select) this.window.Zotero_Tabs.select(this.tab.id);
      if (select) this.focusSearch(true);
    }
    catch (error) {
      this.report(error);
    }
  }

  // The tab could not be made. The reason is logged each time, and said to
  // the reader once for the whole of Zotero: a button that does nothing
  // explains nothing. An error made for the reader (forReader) is shown as it
  // is; any other is named in a sentence that says what to do about it.
  report(error) {
    Zotero.logError(error);
    if (NoteExplorer.reported) return;
    NoteExplorer.reported = true;
    let text = error?.forReader ? error.message : this.t("tabFailed", { error: String(error?.message ?? error) });
    try { Services.prompt.alert(this.window, "ZotNV", text); }
    catch (alertError) { Zotero.logError(alertError); }
  }

  // ---- Tab ------------------------------------------------------------------

  // Makes the tab and all that is in it, then starts reading the notes. In
  // the window of its own, the "tab" is the window's #znx-host element.
  // select: go to the tab at once. Throws, leaving nothing behind, when
  // Zotero will not make the tab or when its note editor is not the element
  // expected.
  createTab(select) {
    let id = "znx-tab-" + Zotero.Utilities.randomString(8);
    this.tab = { id, container: null };
    // The state of a tab, made new with each one. rows: the rows drawn, by
    // note id. results and positions: the notes listed, and the place of each.
    // query: the search as typed; shown: the search the list really shows,
    // which is another when near spellings were looked for. stamp: raised
    // whenever the rows must be written again.
    this.rows = new Map();
    this.results = [];
    this.positions = new Map();
    this.selectedID = null;
    this.extra = new Set();
    this.anchorID = null;
    this.reselect = null;
    this.tagCache = null;
    this.suggest = null;
    this.queryText = "";
    this.literal = null;
    this.query = this.shown = NoteSearch.parseQuery("");
    this.fuzzy = false;
    this.total = 0;
    this.stamp = 0;
    this.editorToken = 0;
    // The picture held over the editor while the note changes (see holdStill()).
    this.still = null;
    // The custom properties the theme has set on the root (see applyTheme()).
    this.themed = [];
    // The document in which the selection is watched for the editor's
    // toolbar, and the listener put there (see followSelection()).
    this.selectionWatch = null;
    this.lastFocus = "search";
    this.keepOpenPref = false;
    let tab = this.tab;
    // Nothing is left behind of a tab that could not be made.
    let giveUp = () => {
      this.tab = null;
      if (!this.detached) {
        try { this.window.Zotero_Tabs.close(id); }
        catch {}
      }
    };
    try {
      if (this.detached) {
        tab.container = this.doc.getElementById("znx-host");
        if (!tab.container) throw new Error("ZotNV: the window has no place for the explorer");
      }
      else {
        // Zotero_Tabs.add() gives back the element that the tab's content goes
        // in, and calls onClose when the tab is closed, by whatever means.
        let { container } = this.window.Zotero_Tabs.add({
          id, type: NoteExplorer.TAB_TYPE, title: this.t("tabTitle"), data: { icon: "note" }, select,
          onClose: () => this.onTabClosed(tab)
        });
        tab.container = container;
      }
      this.build();
      // A <note-editor> that Zotero did not make into its editor is a bare
      // element, with none of the editor's properties.
      if (!("mode" in this.editor)) {
        throw Object.assign(new Error(this.t("unsupported", { what: "<note-editor>" })), { forReader: true });
      }
    }
    catch (error) {
      giveUp();
      throw error;
    }
    try {
      // The library last chosen, or the user's own when that one is gone.
      let libraryID = Number(this.getPref("libraryID"));
      if (!this.libraries().some(library => library.libraryID === libraryID)) libraryID = Zotero.Libraries.userLibraryID;
      this.pinned = this.loadPins();
      this.collectionID = Number(this.getPref("collectionID")) || 0;
      NoteExplorer.loadHistory();
      this.setLibrary(libraryID);
      if (this.launch) this.resume(this.launch);
      this.launch = null;
    }
    catch (error) {
      // The tab was made, and what goes in it did not start (the notes
      // cannot be followed, say, in a Zotero that has changed): a tab that
      // shows nothing would be worse than no tab. What was built is let go
      // of, then the tab closed.
      try { this.teardownTab(); }
      catch (cleanupError) { Zotero.logError(cleanupError); }
      giveUp();
      throw error;
    }
    // Remembered once it is there: a tab that could not be made is not to be
    // brought back at each start.
    this.setPref(this.detached ? "windowOpen" : "tabOpen", true);
    this.syncActive();
  }

  // What the explorer is showing, to be taken up in its tab or in its
  // window: the text of the search, what it stands for when a link was
  // followed (literal), and the note shown.
  snapshot() {
    return { query: this.queryText || "", selectedID: this.selectedID ?? null, literal: this.literal || null };
  }

  // The search is typed again at once; the note is opened when the notes have
  // been read, which onStoreChange() does with `reselect`.
  resume({ query = "", selectedID = null, literal = null } = {}) {
    if (query) {
      this.input.value = query;
      this.setQuery(query, literal);
    }
    this.reselect = selectedID;
  }

  // Has the editor hand over what it still holds of the open note, and waits
  // until Zotero has been told of it; returns at once when it holds nothing.
  // Done while the editor's frame is whole, and before the note is opened
  // anywhere else: after a save Zotero's editor goes back to its frame, and
  // it fails on news of a note it is in the middle of opening.
  async handOver(limit = 2000) {
    let id = this.tab ? this.editor?.item?.id : null;
    if (id == null || this.unsaved(id) == null) return;
    // Resolves when Zotero's notifier reports the note, or after `limit`
    // milliseconds whatever happened; the observer is taken away either way.
    let told = new Promise(resolve => {
      let done = false, observer = null;
      let finish = () => {
        if (done) return;
        done = true;
        Zotero.Notifier.unregisterObserver(observer);
        resolve();
      };
      observer = Zotero.Notifier.registerObserver({ notify: (event, type, ids) => { if (ids.includes(id)) finish(); } }, ["item"], "noteExplorerHandOver");
      Zotero.Promise.delay(limit).then(finish);
    });
    // saveSync() is a method of Zotero's <note-editor>, not a public one.
    try { this.editor.saveSync(); }
    catch (error) { Zotero.logError(error); }
    await told;
    // What Zotero's editor does once it has saved.
    await Zotero.Promise.delay(50);
  }

  // Out of the tab, into a window of its own, with the same search and note.
  async toWindow() {
    if (this.detached || !this.tab || this.moving || !NoteExplorer.canWindow) return;
    this.moving = true;
    try {
      let launch = this.snapshot();
      await this.handOver();
      if (this.dead || !this.tab || NoteExplorer.out) return;
      this.setPref("windowOpen", true);
      try { this.window.Zotero_Tabs.close(this.tab.id); }
      catch (error) {
        Zotero.logError(error);
        this.teardownTab();
      }
      // A window that will not open: the explorer goes back where it was.
      if (!NoteExplorer.openWindow(launch, this.window) && !this.dead) {
        this.setPref("windowOpen", false);
        this.open({ select: true, launch });
      }
    }
    finally {
      this.moving = false;
    }
  }

  // Back from its window into a tab of the main window.
  async toTab() {
    if (!this.detached || this.moving) return;
    let main = Zotero.getMainWindow(), explorer = main?.ZoteroNoteExplorer;
    // No main window to go back to: the window stays.
    if (!explorer || explorer.dead || explorer.detached) return;
    this.moving = true;
    try {
      let launch = this.snapshot();
      await this.handOver();
      // Saving the note took a moment, and the main window may have been
      // closed meanwhile: with no tab to go back to, the window stays, as
      // above. It is only closed once the tab is sure to be made.
      if (explorer.dead || main.closed) return;
      NoteExplorer.closeWindow();
      explorer.open({ select: true, launch });
      main.focus();
    }
    finally {
      this.moving = false;
    }
  }

  // Called by Zotero_Tabs when the tab is closed: by the reader, by the
  // plugin stopping, by a move to the window, or with its main window.
  onTabClosed(tab) {
    if (this.tab !== tab) return;
    this.teardownTab();
    if (this.keepOpenPref) return;
    // Zotero also closes the tabs of a main window that is going away, and the
    // tab is then to come back with the window. A window on its way out runs no
    // more timers, so the tab is only forgotten when it alone was closed.
    this.window.setTimeout(() => {
      if (!this.dead && !this.tab && !this.window.closed) this.setPref("tabOpen", false);
    }, 0);
  }

  // Lets go of all that the tab held: timers, the editor, the store, the
  // rows. The explorer itself stays, and can make another tab.
  teardownTab() {
    if (!this.tab) return;
    this.window.clearTimeout(this.editorTimer);
    this.window.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.window.clearTimeout(this.noticeTimer);
    this.window.clearTimeout(this.fuzzyTimer);
    this.notice = null;
    this.releaseKeys(false);
    if (this.zoomTimer) this.saveZoom();
    this.marker?.destroy();
    this.marker = null;
    this.panel?.close();
    this.panel = null;
    this.dropStill();
    this.followSelection(null);
    this.clearPage();
    // Zotero removes the tab's content after this returns. The editor can only
    // hand over unsaved text, and shut down cleanly, while its frame is alive.
    try { this.editor?.destroy(); }
    catch (error) { Zotero.logError(error); }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.store?.destroy();
    this.store = null;
    // The notes themselves are let go of with the tab.
    this.rows.clear();
    this.results = [];
    this.positions = new Map();
    this.ordered = null;
    this.tab = null;
    this.syncActive();
  }

  // The libraries that can hold notes: all of them but the feeds.
  libraries() {
    return Zotero.Libraries.getAll().filter(library => library.libraryType !== "feed");
  }

  // Whether a note can be created: in the chosen library, which with all
  // libraries listed is the one last chosen.
  canEdit() {
    return !!Zotero.Libraries.get(this.libraryID)?.editable;
  }

  // Whether these notes can be changed: each in its own library.
  editable(ids) {
    return ids.length > 0 && ids.every(id => {
      let entry = this.store?.notes.get(id);
      return !!entry && !!Zotero.Libraries.get(entry.libraryID)?.editable;
    });
  }

  // Lists the notes of another library, and remembers the choice.
  setLibrary(libraryID) {
    this.libraryID = libraryID;
    this.setPref("libraryID", libraryID);
    this.reload();
  }

  // Read the notes again, for the libraries and the kinds of notes now wanted.
  // keep: come back to the selected note if it is still among the notes read.
  // The lists and the selection are emptied at once; they fill again when
  // the new store has read the notes and calls onStoreChange().
  reload({ keep = false } = {}) {
    this.store?.destroy();
    this.results = [];
    this.positions = new Map();
    this.ordered = null;
    this.bulk = null;
    this.tagCache = null;
    this.total = 0;
    this.collectionSet = this.collectionScope();
    this.loadFailed = false;
    // A second call before the notes of the first have been read finds no
    // note selected any more: the one to come back to is still the same.
    this.reselect = keep ? this.selectedID ?? this.reselect : null;
    this.selectedID = null;
    this.extra.clear();
    this.anchorID = null;
    this.window.clearTimeout(this.editorTimer);
    this.window.clearTimeout(this.fuzzyTimer);
    this.showSelected();
    let libraries = this.allLibraries ? this.libraries().map(library => library.libraryID) : [this.libraryID];
    let store = this.store = new NoteStore({ libraries, children: this.children }, change => {
      if (this.store === store) this.onStoreChange(change);
    });
    // The store has logged the failure; the tab says that it has no notes to show.
    store.load().catch(() => {
      if (this.store !== store) return;
      this.loadFailed = true;
      this.updateChrome();
    });
    this.paint();
  }

  // The chosen collection and those inside it, or null for everywhere. A
  // collection that is gone, or of another library, is forgotten.
  // Returns a set of collection ids. Collections.get() and getDescendents()
  // are Zotero's. The set is made again each time the notes are read anew,
  // and each time Zotero tells of a collection that changed (see rescope()).
  collectionScope() {
    if (!this.collectionID) return null;
    let collection = null;
    try { collection = !this.allLibraries && Zotero.Collections.get(this.collectionID); }
    catch (error) { Zotero.logError(error); }
    if (!collection || collection.deleted || collection.libraryID !== this.libraryID) {
      this.collectionID = 0;
      this.setPref("collectionID", 0);
      return null;
    }
    let inside = [];
    try { inside = collection.getDescendents(false, "collection").map(child => child.id); }
    catch (error) { Zotero.logError(error); }
    return new Set([collection.id, ...inside]);
  }

  // A collection was made, moved, put in the trash, restored or erased
  // while a collection limits the list: the collections inside the chosen one
  // may be others now, or the chosen one may be gone, and the list is then no
  // longer limited. Called through the store, for every change that Zotero's
  // notifier reports of a collection; most of them leave the set as it was,
  // and nothing is done.
  rescope() {
    if (!this.tab || !this.collectionSet) return;
    let before = this.collectionSet;
    let scope = this.collectionScope();
    if (scope && scope.size === before.size && [...scope].every(id => before.has(id))) return;
    this.collectionSet = scope;
    this.ordered = null;
    this.stamp++;
    let best = this.search(this.selectedID);
    // A note that left with its collection does not stay selected.
    if (this.selectedID != null && !this.positions.has(this.selectedID)) this.select(this.query.active ? best : null, { reveal: false, now: true });
    else this.paint(this.selectedID);
  }

  // Whether a note is in the chosen collection or in one inside it.
  inScope(entry) {
    return !this.collectionSet || entry.collections.some(id => this.collectionSet.has(id));
  }

  // List the notes attached to documents as well, or the standalone ones only.
  setChildren(children) {
    children = !!children;
    if (children === this.children) return;
    this.children = children;
    if (this.getPref("children") !== children) this.setPref("children", children);
    if (this.tab) this.reload({ keep: true });
  }

  // List the notes of every library, or those of the chosen one only.
  setAllLibraries(all) {
    all = !!all;
    if (all === this.allLibraries) return;
    this.allLibraries = all;
    if (this.getPref("allLibraries") !== all) this.setPref("allLibraries", all);
    if (this.tab) this.reload({ keep: true });
  }

  // Only the notes of one collection and of those inside it; 0 for all notes.
  setCollection(id) {
    id = Number(id) || 0;
    if (id === this.collectionID) return;
    this.collectionID = id;
    this.setPref("collectionID", id);
    this.collectionSet = this.collectionScope();
    this.ordered = null;
    this.stamp++;
    let best = this.search(this.selectedID);
    this.list.scrollTop = 0;
    // A note that is not in the collection does not stay selected.
    if (this.selectedID != null && !this.positions.has(this.selectedID)) this.select(this.query.active ? best : null, { reveal: false, now: true });
    else this.paint(this.selectedID);
  }

  // How many notes carry each tag, counted once for each state of the notes.
  tagCounts() {
    return this.tagCache ??= this.store.tagCounts();
  }

  // The #tag filters that name an existing tag in full: a new note is given them.
  namedTags() {
    if (!this.query.tags.length || !this.store?.loaded) return [];
    let names = new Map();
    for (let name of this.tagCounts().keys()) {
      let key = NoteSearch.fold(name).replace(/\s+/g, " ").trim();
      if (!names.has(key)) names.set(key, name);
    }
    return [...new Set(this.query.tags.map(tag => names.get(tag)).filter(Boolean))];
  }

  // Makes the content of the tab: the bar with the search field and its two
  // buttons, the tags offered under it, the list, the splitter, Zotero's note
  // editor and the pane that stands in for it when no note is shown; then the
  // two menus, the panel of the page and every listener. All of it goes with
  // the tab's container when the tab closes, the listeners included.
  build() {
    let root = this.root = this.el("div", {
      id: "znx-root", "data-layout": this.layout, "data-previews": String(this.previews), "data-dates": String(this.dates), "data-note": "none"
    });
    this.input = this.el("input", {
      class: "znx-query", type: "text", placeholder: this.t("placeholder"), "aria-label": this.t("placeholder"),
      spellcheck: "false", autocomplete: "off"
    });
    this.hint = this.el("span", { class: "znx-hint", text: this.t("createHint") });
    this.count = this.el("span", { class: "znx-count", role: "status" });
    this.clearButton = this.el("button", {
      class: "znx-icon znx-clear", type: "button", tabindex: "-1", title: this.t("clear"), "aria-label": this.t("clear")
    }, [this.icon("x-8")]);
    // "Aa": opens and closes the panel that sets the page of the note.
    this.pageButton = this.el("button", {
      class: "znx-icon znx-page-button", type: "button", title: this.t("page"), "aria-label": this.t("page"),
      "aria-haspopup": "dialog", "aria-expanded": "false"
    }, ["Aa"]);
    this.optionsButton = this.el("button", {
      class: "znx-icon znx-options", type: "button", title: this.t("options"), "aria-label": this.t("options"),
      "aria-haspopup": "menu"
    }, [this.icon("options")]);
    let bar = this.el("div", { class: "znx-bar" }, [
      this.el("div", { class: "znx-search" }, [this.icon("magnifier"), this.input, this.hint, this.count, this.clearButton]),
      this.pageButton, this.optionsButton
    ]);

    // The list holds one element as tall as all the rows together; the rows
    // in view are placed inside it (see render()).
    this.spacer = this.el("div", { class: "znx-spacer" });
    this.list = this.el("div", { class: "znx-list", tabindex: "0", role: "listbox", "aria-label": this.t("listLabel") }, [this.spacer]);
    this.listPane = this.el("div", { class: "znx-list-pane" }, [this.list]);
    this.splitter = this.el("div", { class: "znx-splitter", role: "separator" });
    // Zotero's own editor, a custom element of its windows.
    this.editor = this.xul("note-editor", { class: "znx-editor", flex: "1" });
    this.emptyTitle = this.el("div", { class: "znx-empty-title" });
    this.emptyText = this.el("div", { class: "znx-empty-text" });
    this.editorPane = this.el("div", { class: "znx-editor-pane" }, [
      this.editor, this.el("div", { class: "znx-empty" }, [this.emptyTitle, this.emptyText])
    ]);
    this.tagBar = this.el("div", { class: "znx-tags", role: "listbox", "aria-label": this.t("tagsLabel") });
    this.tagBar.hidden = true;
    // The list and the note; the panel of the page opens over them (see panel.js).
    this.body = this.el("div", { class: "znx-body" }, [this.listPane, this.splitter, this.editorPane]);
    root.append(bar, this.tagBar, this.body);
    this.panel = new NotePanel(this);

    // The ⋯ menu is filled anew each time it opens. The menu of a note keeps
    // its entries, which are named and enabled for the selection as it opens.
    this.optionsMenu = this.xul("menupopup", { id: "znx-options-menu" });
    this.optionsMenu.addEventListener("popupshowing", event => {
      if (event.target === this.optionsMenu) this.fillOptionsMenu();
    });
    this.optionsMenu.addEventListener("command", event => this.onOptionsCommand(event.target));
    this.rowMenu = this.xul("menupopup", { id: "znx-row-menu" });
    for (let [action, label] of [
      ["show", "showInLibrary"], ["window", "openInWindow"], [null], ["pin", "pin"], [null],
      ["link", "copyLink"], ["backlinks", "backlinks"], [null],
      ["copy", "copyMarkdown"], ["export", "exportMarkdown"], ["convert", "convertMarkdown"], [null], ["trash", "trash"]
    ]) {
      this.rowMenu.append(action
        ? this.xul("menuitem", { label: this.t(label), "data-action": action })
        : this.xul("menuseparator"));
    }
    this.rowMenu.addEventListener("popupshowing", () => {
      let ids = this.selectedIDs(), id = ids[0], many = ids.length > 1, editable = this.editable(ids);
      let item = action => this.rowMenu.querySelector(`[data-action="${action}"]`);
      let titled = !many && !!this.store?.notes.get(id)?.title;
      item("window").disabled = many;
      item("link").disabled = !titled;
      item("backlinks").disabled = !titled;
      item("trash").disabled = !editable;
      item("pin").setAttribute("label", this.t(ids.length && ids.every(one => this.isPinned(one)) ? "unpin" : "pin"));
      item("convert").setAttribute("label", this.t(!many && editable && this.canUndoConversion(id) ? "convertUndo" : "convertMarkdown"));
      item("convert").disabled = !editable;
    });
    this.rowMenu.addEventListener("command", event => this.onRowCommand(event.target.getAttribute("data-action")));
    let popups = this.xul("popupset");
    popups.append(this.optionsMenu, this.rowMenu);
    this.tab.container.append(root, popups);
    this.applySize();
    this.applyListZoom();
    this.applyNoteZoom();
    this.applyPage();
    // The editor's frame makes its document anew when it reloads, and the
    // page's style sheet goes with the old one.
    this.editor.addEventListener("load", () => this.applyPage(), true);

    this.input.addEventListener("input", () => {
      this.setQuery(this.input.value);
      this.updateSuggestions();
    });
    this.input.addEventListener("keydown", event => this.onQueryKey(event));
    // The tags offered depend on where the caret is.
    for (let type of ["keyup", "click", "focus"]) this.input.addEventListener(type, () => this.updateSuggestions());
    this.input.addEventListener("blur", () => this.updateSuggestions(false));
    this.tagBar.addEventListener("mousedown", event => {
      // The field keeps the keyboard.
      event.preventDefault();
      let chip = event.target?.closest?.(".znx-tag");
      if (chip) this.completeTag(chip._name);
    });
    this.clearButton.addEventListener("click", () => {
      this.clearQuery();
      this.focusSearch();
    });
    // A click made with the keyboard, Space or Enter on the button, counts no
    // press of the mouse: the panel then shows where the keyboard is at once.
    this.pageButton.addEventListener("click", event => this.panel.toggle(event.detail === 0));
    this.optionsButton.addEventListener("click", () => this.optionsMenu.openPopup(this.optionsButton, "after_end", 0, 0, false, false));
    this.list.addEventListener("scroll", () => this.scheduleRender(), { passive: true });
    this.list.addEventListener("mousedown", event => this.onListMouseDown(event));
    this.list.addEventListener("dblclick", event => {
      if (this.rowAt(event.target)) this.focusEditor();
    });
    this.list.addEventListener("keydown", event => this.onListKey(event));
    this.list.addEventListener("contextmenu", event => this.onListContext(event));
    this.splitter.addEventListener("pointerdown", event => this.onSplitterDown(event));
    // Not passive: zooming must be able to cancel the scrolling. Capturing:
    // the wheel also arrives from inside the editor's frame.
    root.addEventListener("wheel", event => this.onWheel(event), { capture: true, passive: false });
    root.addEventListener("keydown", event => this.onRootKeyCapture(event), true);
    root.addEventListener("keydown", event => this.onRootKey(event));
    // Where the keyboard is: the selection is coloured accordingly, and the
    // tab gives the keyboard back to the same place when it is returned to.
    root.addEventListener("focusin", () => {
      this.lastFocus = this.editorFocused() ? "editor" : "search";
      root.setAttribute("data-focus", this.lastFocus);
    });
    // A list that changes size shows more rows, or fewer.
    this.resizeObserver = new this.window.ResizeObserver(() => this.scheduleRender());
    this.resizeObserver.observe(this.list);
    this.marker = new NoteHighlighter(this);
  }

  // ---- Data -------------------------------------------------------------------

  // Searches the notes for the query and sets the results. keepID: a note
  // to keep listed even though it does not match. Returns the id of the note
  // whose title begins with the text typed, or null. When nothing matches, a
  // search for near spellings is set to follow; when the list was already
  // showing near spellings for this search, it goes on showing them.
  search(keepID) {
    let notes = this.store?.loaded ? this.store.notes : null;
    // The notes in list order, kept from one keystroke to the next.
    if (notes && (!this.ordered || (!this.collectionSet && this.ordered.length !== notes.size))) {
      let listed = Array.from(notes.values());
      this.ordered = (this.collectionSet ? listed.filter(entry => this.inScope(entry)) : listed).sort(this.compare);
    }
    this.total = notes ? this.ordered.length : 0;
    let { items, best } = NoteSearch.search(notes ? this.ordered : [], this.query, { keepID, sorted: true, sort: this.sort });
    this.window.clearTimeout(this.fuzzyTimer);
    // Whether the list was showing near spellings for this very search:
    // setQuery() says when the search is another.
    let near = this.fuzzy;
    this.shown = this.query;
    this.fuzzy = false;
    this.setResults(items);
    if (notes && this.tolerant && NoteSearch.tolerant(this.query)) {
      // The same search again, because a note was saved, pinned or sorted,
      // and still nothing holds what was typed: the near spellings stay, with
      // neither the pause nor the jump back to the top.
      if (near && !this.found(items, this.query, keepID)) this.listNear(keepID);
      // Nothing holds exactly what was typed: after a pause, look for what
      // nearly does, a slip of the fingers allowed.
      else if (!items.length) this.fuzzyTimer = this.window.setTimeout(() => this.searchNear(), 160);
    }
    return best;
  }

  // Whether any of these notes is listed for what the query asks, and not
  // only kept in the list (keepID) while it is written in.
  found(items, query, keepID) {
    let field = this.sort === "added" ? "added" : "modified";
    return items.some(entry => entry.id !== keepID || NoteSearch.tier(entry, query, field) >= 0);
  }

  // The notes listed, and the place of each in the list by id. A note that
  // the list no longer shows does not stay selected among several: nothing is
  // trashed, converted, exported or pinned that is not in sight.
  setResults(items) {
    this.results = items;
    this.positions = new Map(items.map((entry, index) => [entry.id, index]));
    let many = this.extra.size > 0;
    for (let id of this.extra) if (!this.positions.has(id)) this.extra.delete(id);
    // Down to one selected note again: it is shown.
    if (many && !this.extra.size) this.showSelected();
  }

  // Nothing matched as typed, and the pause is over: list the notes that
  // nearly match. The count then reads as approximate, and no note is
  // selected.
  searchNear() {
    if (!this.tab || !this.store?.loaded || !this.ordered || this.results.length) return;
    if (!this.listNear()) return;
    this.stamp++;
    this.list.scrollTop = 0;
    this.paint();
  }

  // Puts in the list the notes that nearly match the search, a slip of the
  // fingers allowed. keepID: as for search(). Returns false, leaving the
  // list as it is, when nothing nearly matches either.
  listNear(keepID = null) {
    let query = NoteSearch.tolerant(this.query);
    if (!query) return false;
    // In a very large library only the titles are compared, to stay quick.
    this.bulk ??= this.ordered.reduce((size, entry) => size + entry.haystack.length, 0);
    if (this.bulk > NoteExplorer.NEAR_LIMIT) query.fuzzy = "titles";
    let { items } = NoteSearch.search(this.ordered, query, { sorted: true, sort: this.sort, keepID });
    if (!this.found(items, query, keepID)) return false;
    this.shown = query;
    this.fuzzy = true;
    this.setResults(items);
    return true;
  }

  // The text of the search field changed, by whatever means: search, and
  // select as Notational Velocity does. query: what to search for when it
  // is not what the text reads as, a link being followed (see followLink());
  // it is kept in `literal`, and holds until the text changes again.
  setQuery(text, query = null) {
    if (!query && text === this.queryText) return;
    this.queryText = text;
    this.literal = query;
    this.query = query || NoteSearch.parseQuery(text);
    // Another search: what nearly matched the one before is not carried over.
    this.fuzzy = false;
    this.stamp++;
    // As in Notational Velocity: typing selects the note whose title starts
    // with the text, and no note at all when there is none (Enter creates it).
    let best = this.search(null);
    this.list.scrollTop = 0;
    this.select(best, { reveal: false });
    // However the text changed (typed, cleared, written by a link), the tags
    // offered are those of the text as it now stands.
    this.updateSuggestions(this.doc.activeElement === this.input);
  }

  // Empties the field and lists every note again.
  clearQuery() {
    this.input.value = "";
    this.setQuery("");
  }

  // Called by the store when the notes were read for the first time
  // (change.reset), and whenever notes were added or updated
  // (change.changed) or left (change.removed). The list is searched again
  // and the selection follows: the note chosen before a reload, or the
  // neighbour of a note that is gone. Called as well, with no note, when a
  // collection changed (change.collections).
  onStoreChange(change) {
    if (change.collections) {
      this.rescope();
      return;
    }
    // A note that is gone has no conversion left to undo.
    let forgotten = false;
    for (let id of change.removed || []) forgotten = this.conversions.delete(id) || forgotten;
    if (forgotten) NoteExplorer.saveHistory();
    if (!this.tab) return;
    this.bulk = null;
    this.tagCache = null;
    let many = this.extra.size > 0;
    for (let id of this.extra) if (!this.store.notes.has(id)) this.extra.delete(id);
    if (change.reset) {
      this.prunePins();
      this.collectionSet = this.collectionScope();
    }
    // After a first read the order is made anew by search(); otherwise only
    // the notes that changed are moved to their new places.
    if (change.reset || !this.ordered) this.ordered = null;
    else {
      let notes = this.store.notes;
      this.ordered = NoteSearch.reorder(this.ordered,
        change.changed.map(id => notes.get(id)).filter(entry => entry && this.inScope(entry)),
        change.changed.concat(change.removed), this.compare);
    }
    let before = this.positions.get(this.selectedID);
    let wasVisible = this.selectedVisible();
    // The note that was selected before the notes were read again, or that
    // the explorer was showing in its tab or its window before it moved. It
    // is kept listed as the selected note is, even if the search does not
    // find it: a note being written is not closed by a change of setting.
    let again = change.reset && this.selectedID == null ? this.reselect : null;
    let best = this.search(again ?? this.selectedID);
    if (change.reset && this.selectedID == null) {
      this.reselect = null;
      if (again != null && this.positions.has(again)) {
        this.select(again, { now: true });
        return;
      }
      if (best != null) {
        // Text typed while the notes were still loading.
        this.select(best, { reveal: false });
        return;
      }
    }
    if (this.selectedID != null && !this.positions.has(this.selectedID)) {
      // The selected note was trashed or deleted, or it left the collection
      // the list is limited to: move to its neighbour, and out of the editor,
      // so that typing does not carry on into another note.
      if (this.editorFocused()) this.focusSearch();
      let next = this.results[Math.min(before ?? 0, this.results.length - 1)];
      this.select(next ? next.id : null, { now: true });
      return;
    }
    // Down to one selected note again: it is shown.
    if (many && !this.extra.size) this.showSelected();
    this.paint(wasVisible ? this.selectedID : null);
    if (this.suggest) this.updateSuggestions();
  }

  // Orders the list by "modified", "added" or "title".
  setSort(sort) {
    this.sort = sort;
    this.setPref("sort", sort);
    this.compare = NoteSearch.comparator(sort, this.collator, this.pinTest);
    this.resort();
  }

  // The order of the list changed: sort it again, keeping the selected note in view.
  resort(revealID = this.selectedID) {
    this.ordered = null;
    this.stamp++;
    this.search(this.selectedID);
    this.paint(revealID);
  }

  // The list beside the note ("side") or above it ("stack").
  setLayout(layout) {
    this.relayout(() => {
      this.layout = layout;
      this.setPref("layout", layout);
      this.root.setAttribute("data-layout", layout);
      this.applySize();
    });
    this.paint(this.selectedID);
  }

  // With previews each note shows some of its text; without, the list is a
  // plain column of titles, as in Notational Velocity's sidebar.
  setPreviews(previews) {
    let visible = this.selectedVisible();
    this.relayout(() => {
      this.previews = previews;
      this.setPref("previews", previews);
      this.root.setAttribute("data-previews", String(previews));
    });
    this.stamp++;
    this.paint(visible ? this.selectedID : null);
  }

  // The date of each note, at the end of its line: some lists read better without.
  setDates(dates) {
    if (this.dates === dates) return;
    this.dates = dates;
    if (this.getPref("dates") !== dates) this.setPref("dates", dates);
    if (!this.tab) return;
    this.root.setAttribute("data-dates", String(dates));
    this.stamp++;
    this.paint();
  }

  // Change something that alters the height of the rows, keeping in place the
  // row that is `offset` pixels below the top of the list.
  relayout(change, offset = 0) {
    let position = (this.list.scrollTop + offset) / this.rowHeight;
    change();
    this.applyListZoom();
    this.list.scrollTop = Math.max(0, Math.round(position * this.rowHeight - offset));
  }

  // ---- Pinned notes -----------------------------------------------------------

  // Pins are kept on this computer, by item key: { libraryID: [key, …] }.
  readPins() {
    try {
      let stored = JSON.parse(this.getPref("pins") || "{}");
      return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
    }
    catch {
      return {};
    }
  }

  // The pins of the preference, as a set of "libraryID/key".
  loadPins() {
    let pinned = new Set();
    for (let [libraryID, keys] of Object.entries(this.readPins())) {
      if (Array.isArray(keys)) for (let key of keys) pinned.add(libraryID + "/" + key);
    }
    return pinned;
  }

  // Writes the pins back to the preference.
  savePins() {
    let stored = {};
    for (let pin of this.pinned) {
      let at = pin.indexOf("/");
      (stored[pin.slice(0, at)] ||= []).push(pin.slice(at + 1));
    }
    this.setPref("pins", JSON.stringify(stored));
  }

  // Pinned on this computer, or by carrying the pin tag.
  isPinnedEntry(entry) {
    return this.pinned.has(entry.pin) || (!!this.pinTag && entry.tags.includes(this.pinTag));
  }

  // The same, for a note known by its id.
  isPinned(id) {
    let entry = this.store?.notes.get(id);
    return !!entry && this.isPinnedEntry(entry);
  }

  // Pin these notes, or unpin them all when every one of them is pinned.
  togglePin(ids) {
    if (!Array.isArray(ids)) ids = [ids];
    ids = ids.filter(id => this.store?.notes.has(id));
    if (!ids.length) return undefined;
    return this.setPinned(ids, !ids.every(id => this.isPinned(id)));
  }

  // Pins or unpins these notes, then sorts the list again with the first of
  // them in view.
  async setPinned(ids, pinned) {
    let tagged = [];
    for (let id of ids) {
      let entry = this.store.notes.get(id);
      // With a pin tag, the pin is written on the note where the library allows.
      if (this.pinTag && this.editable([id])) {
        if (entry.tags.includes(this.pinTag) !== pinned) tagged.push(id);
        this.pinned.delete(entry.pin);
      }
      else if (pinned) this.pinned.add(entry.pin);
      else this.pinned.delete(entry.pin);
    }
    this.savePins();
    this.resort(ids[0]);
    // The list follows when Zotero reports the notes as changed.
    if (tagged.length) await this.tagNotes(tagged, this.pinTag, pinned);
  }

  // Add a tag to notes or take it off them, without touching their dates.
  async tagNotes(ids, tag, add) {
    try {
      await Zotero.DB.executeTransaction(async () => {
        for (let id of ids) {
          let item = await Zotero.Items.getAsync(id);
          if (!item) continue;
          // The tags of an item must have been read before they are changed.
          await Zotero.Items.loadDataTypes([item]);
          if (add) item.addTag(tag);
          else item.removeTag(tag);
          await item.save({ skipDateModifiedUpdate: true });
        }
      });
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  // Forget the pins of notes that no longer exist. A note in the trash keeps
  // its pin, for the day it is restored; so does a note that is not listed now.
  prunePins() {
    if (!this.pinned.size) return;
    let listed = new Set(Array.from(this.store.notes.values(), entry => entry.pin));
    let libraries = new Set(this.store.libraries.map(String));
    let gone = [...this.pinned].filter(pin => {
      let at = pin.indexOf("/"), libraryID = pin.slice(0, at);
      return libraries.has(libraryID) && !listed.has(pin) && !Zotero.Items.getIDFromLibraryAndKey(Number(libraryID), pin.slice(at + 1));
    });
    if (!gone.length) return;
    for (let pin of gone) this.pinned.delete(pin);
    this.savePins();
  }

  // ---- Text size --------------------------------------------------------------

  // Ctrl or Cmd with the wheel, or a pinch, changes the size of the text under
  // the pointer: the list's or the note's.
  onWheel(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.deltaY) return;
    let region = this.regionAt(event), offset = 0;
    if (region === "list" && event.target?.ownerDocument === this.doc) {
      offset = Math.max(0, Math.min(this.list.clientHeight, event.clientY - this.list.getBoundingClientRect().top));
    }
    let before = this.zoomExact[region];
    let value = before * NoteExplorer.zoomFactor(event.deltaY, event.deltaMode, event.ctrlKey);
    // A gesture that passes through the normal size stops there.
    if ((before - 100) * (value - 100) < 0) value = 100;
    this.setZoom(region, value, offset);
  }

  // One wheel gesture keeps the target it started on, so the pointer's
  // position decides, not the target.
  // Returns "list" or "note".
  regionAt(event) {
    let x = event.clientX, y = event.clientY;
    // The window the event comes from. Zotero 10's engine gives it as the
    // node's ownerGlobal; Zotero 11's no longer does, and there the node's
    // document names its window.
    let target = event.target;
    let view = target?.ownerGlobal ?? (target?.ownerDocument || target)?.defaultView;
    if (view && view !== this.window) {
      // From the editor's frame, whose coordinates start at its own corner.
      let frame = this.editor.querySelector("#editor-view")?.getBoundingClientRect();
      if (!frame) return "note";
      x += frame.left;
      y += frame.top;
    }
    let rect = this.editorPane.getBoundingClientRect();
    return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom ? "note" : "list";
  }

  // Sets the text size of the list or of the note ("list", "note"), in
  // percent. offset: how far the pointer is below the top of the list, so
  // that the row under it stays under it.
  setZoom(region, value, offset = 0) {
    value = this.zoomExact[region] = NoteExplorer.clampZoom(value);
    let rounded = Math.round(value);
    if (rounded === this.zoom[region]) return;
    if (region === "list") {
      this.relayout(() => { this.zoom.list = rounded; }, offset);
      this.paint();
    }
    else {
      this.zoom.note = rounded;
      this.applyNoteZoom();
      // The panel of the page shows the size of the note's text.
      this.panel?.sync();
    }
    // A gesture is many steps: remember the size once it has settled.
    this.window.clearTimeout(this.zoomTimer);
    this.zoomTimer = this.window.setTimeout(() => this.saveZoom(), 400);
  }

  // Back to the normal size, for the list and for the note.
  resetZoom() {
    this.setZoom("list", 100);
    this.setZoom("note", 100);
  }

  // One step, larger (direction above 0) or smaller, each size from where it
  // is: both together from the keyboard, the note's alone from the panel of
  // the page. A step that passes through the normal size stops there.
  stepZoom(direction, regions = ["list", "note"]) {
    for (let region of regions) {
      let before = this.zoomExact[region], value = direction > 0 ? before * 1.1 : before / 1.1;
      if ((before - 100) * (value - 100) < 0) value = 100;
      this.setZoom(region, value);
    }
  }

  // Writes both sizes to the preferences, now.
  saveZoom() {
    this.window.clearTimeout(this.zoomTimer);
    this.zoomTimer = null;
    for (let [name, value] of [["listZoom", this.zoom.list], ["noteZoom", this.zoom.note]]) {
      if (this.getPref(name) !== value) this.setPref(name, value);
    }
  }

  // The size of the list reaches the style sheet through two custom
  // properties of the root element.
  applyListZoom() {
    this.root.style.setProperty("--znx-zoom", String(this.zoom.list / 100));
    this.root.style.setProperty("--znx-row", this.rowHeight + "px");
    this.spacer.style.height = this.results.length * this.rowHeight + "px";
  }

  // The note is zoomed through the text zoom of the editor's frame, which
  // leaves the editor's toolbar at its size and Zotero's own setting alone.
  // "editor-view" is the id of the frame Zotero's editor draws the note in.
  applyNoteZoom() {
    try {
      let context = this.editor?.querySelector("#editor-view")?.browsingContext;
      if (context) context.textZoom = this.zoom.note / 100;
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  // The page's style sheet goes in the editor's frame alone: Zotero's other
  // note editors, and its own "note.css" setting, are left as they are.
  // Called when a setting changes, when a note is shown and when the
  // editor's frame loads a document. The sheet is put there through the
  // frame's windowUtils, an interface of Firefox's that only privileged
  // scripts such as this one can reach. The panel of the page, if it is
  // open, is brought up to date as well.
  applyPage() {
    if (this.dead || !this.tab) return;
    this.panel?.sync();
    try {
      // The frame's document, not its window: the window stays the same one
      // when the frame loads its page or reloads, and the sheets do not.
      let page = this.editor?.querySelector("#editor-view")?.contentDocument || null;
      let css = NotePage.css(this.setting);
      let uri = css ? "data:text/css;charset=utf-8," + encodeURIComponent(css) : null;
      this.applyTheme();
      // The tags, collections and related items under the note: a rule of the explorer's sheet hides them.
      if (this.setting.footer) this.root.removeAttribute("data-footer");
      else this.root.setAttribute("data-footer", "hidden");
      // A toolbar that shows over a selection needs the selection watched.
      this.followSelection(this.setting.toolbar === "selection" && page?.defaultView ? page : null);
      if (this.pageSheet && this.pageSheet.doc === page && this.pageSheet.uri === uri) return;
      this.clearPage();
      if (!page?.defaultView || !uri) return;
      let utils = page.defaultView.windowUtils;
      utils.loadSheetUsingURIString(uri, utils.AUTHOR_SHEET);
      this.pageSheet = { doc: page, uri };
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  // The data and the functions of the page (page.js), for whoever holds an
  // explorer and not the plugin's scope: the checks run inside Zotero do.
  get Page() {
    return NotePage;
  }

  // What gives the page to Zotero's other note editors (elsewhere.js), for the same.
  get Elsewhere() {
    return NoteElsewhere;
  }

  // The theme's colours on the explorer itself: the list, the bar of the
  // search field, the lines between the panes, the pane shown when no note
  // is, and what Zotero draws under a note (its tags and related items).
  // They are set on the root as the custom properties Zotero draws its
  // windows with (see NotePage.variables()), which the explorer's own sheet
  // uses throughout: with no theme they are taken off, and everything is
  // back in the colours of Zotero's theme. "data-page" says whether the
  // theme is dark or light, for what the sheet cannot work out from a colour.
  applyTheme() {
    let theme = NotePage.theme(this.setting.theme);
    let wanted = new Map(theme ? NotePage.variables(theme) : []);
    if (theme) {
      // The page itself, for the pane that stands in for a note.
      wanted.set("--znx-page-background", theme.background);
      wanted.set("--znx-page-foreground", theme.foreground);
    }
    for (let name of this.themed || []) {
      if (!wanted.has(name)) this.root.style.removeProperty(name);
    }
    for (let [name, value] of wanted) this.root.style.setProperty(name, value);
    this.themed = [...wanted.keys()];
    if (theme) this.root.setAttribute("data-page", NotePage.dark(theme) ? "dark" : "light");
    else this.root.removeAttribute("data-page");
  }

  // Takes the page's style sheet out of the editor's frame.
  clearPage() {
    let sheet = this.pageSheet;
    this.pageSheet = null;
    if (!sheet) return;
    try {
      let utils = sheet.doc.defaultView.windowUtils;
      utils.removeSheetUsingURIString(sheet.uri, utils.AUTHOR_SHEET);
    }
    catch {
      // The frame reloaded or is gone, and the sheet with its document.
    }
  }

  // Watches whether text is selected in a document, that of the editor's
  // frame, for a toolbar that only shows then (see NotePage.toolbarRules());
  // with null, or another document, stops watching the one before and takes
  // its mark away. The document stays the same from one note to the next,
  // while Zotero makes its editor anew inside it: it is another only when the
  // frame reloads, and applyPage() then calls here again.
  followSelection(page) {
    let watch = this.selectionWatch;
    if ((watch?.doc ?? null) === (page ?? null)) return;
    this.selectionWatch = null;
    if (watch) {
      try {
        watch.doc.removeEventListener("selectionchange", watch.handler);
        watch.doc.documentElement.removeAttribute("znx-selection");
      }
      catch {
        // The frame reloaded or is gone, and the listener with its document.
      }
    }
    if (!page) return;
    let handler = () => this.markSelection();
    page.addEventListener("selectionchange", handler);
    this.selectionWatch = { doc: page, handler };
    this.markSelection();
  }

  // Says, on the root of the editor's document, whether text of the note is
  // selected: the attribute "znx-selection", which a rule of the page's sheet
  // answers by showing the toolbar. The attribute is on Zotero's page, not in
  // the note: nothing of it is ever saved. ".primary-editor" is the element
  // Zotero's editor holds the text of the note in.
  markSelection() {
    let doc = this.selectionWatch?.doc;
    if (!doc) return;
    try {
      let selection = doc.defaultView?.getSelection?.();
      // Where the selection starts: a piece of text, or the element that holds it.
      let anchor = selection?.anchorNode, element = anchor?.nodeType === 1 ? anchor : anchor?.parentElement;
      let selected = !!selection && !selection.isCollapsed && !!element?.closest?.(".primary-editor");
      // A document being taken away, as Zotero makes its editor anew for
      // another note, has no element left to mark: seen once in Zotero 10.
      doc.documentElement?.toggleAttribute("znx-selection", selected);
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  // Changes one setting of the page (see NotePage.ALL), if the value is one
  // it can take, and keeps it in its preference.
  setPage(name, value) {
    value = NotePage.valid(name, value);
    if (value === undefined || this.setting[name] === value) return;
    this.setting = { ...this.setting, [name]: value };
    if (this.getPref(NotePage.pref(name)) !== value) this.setPref(NotePage.pref(name), value);
    this.applyPage();
  }

  // Whether the page also dresses Zotero's other note editors (see
  // elsewhere.js, which follows the preference).
  get elsewhere() {
    return this.getPref("pageElsewhere") === true;
  }

  setElsewhere(value) {
    if (this.elsewhere !== !!value) this.setPref("pageElsewhere", !!value);
    this.panel?.sync();
  }

  // Every setting of the page back to its default.
  resetPage() {
    for (let name of NotePage.ALL) this.setPage(name, NotePage.DEFAULTS[name]);
  }

  // The families of typefaces the computer has. Asked again after a minute:
  // a typeface may be installed while Zotero runs.
  families() {
    let now = Date.now();
    if (!this.fontFamilies || now - this.fontFamiliesAt > 60000) {
      this.fontFamiliesAt = now;
      try {
        // Firefox's list of the fonts installed, reached through the window.
        let { classes, interfaces } = this.window.Components;
        this.fontFamilies = classes["@mozilla.org/gfx/fontenumerator;1"].createInstance(interfaces.nsIFontEnumerator).EnumerateAllFonts();
      }
      catch (error) {
        Zotero.logError(error);
        this.fontFamilies = this.fontFamilies || [];
      }
    }
    return this.fontFamilies;
  }

  // The list takes the width, or the height, kept for the current layout.
  // The style sheet holds it within what the pane has room for.
  applySize() {
    this.listPane.style.flexBasis = this.sizes[this.layout] + "px";
  }

  // ---- List -------------------------------------------------------------------

  // The height of a row in pixels, for the layout and the text size in use.
  get rowHeight() {
    let base = NoteExplorer.ROW_HEIGHT[this.previews ? this.layout : "line"];
    return Math.max(12, Math.round(base * this.zoom.list / 100));
  }

  // Whether the row of the selected note is in view.
  selectedVisible() {
    let index = this.positions.get(this.selectedID);
    return index !== undefined && this.isVisible(index);
  }

  // Whether any part of the row at that place is in view.
  isVisible(index) {
    let top = index * this.rowHeight;
    return top + this.rowHeight > this.list.scrollTop && top < this.list.scrollTop + this.list.clientHeight;
  }

  // Scrolls the list just enough for a note's row to show whole.
  reveal(id) {
    let index = this.positions.get(id);
    if (index === undefined) return;
    let top = index * this.rowHeight, view = this.list.clientHeight;
    if (top < this.list.scrollTop) this.list.scrollTop = top;
    else if (top + this.rowHeight > this.list.scrollTop + view) this.list.scrollTop = top + this.rowHeight - view;
  }

  // Lay the list out again, optionally scrolling one note into view.
  paint(revealID = null) {
    if (!this.tab) return;
    this.spacer.style.height = this.results.length * this.rowHeight + "px";
    if (revealID != null) this.reveal(revealID);
    this.render();
    this.updateChrome();
    // The words marked in the open note follow the search.
    if (this.marked !== this.shown) {
      this.marked = this.shown;
      this.marker?.schedule();
    }
  }

  // Draw the rows at the next frame: scrolling and resizing ask many times
  // in a row, and once is enough.
  scheduleRender() {
    if (this.frame || !this.tab) return;
    this.frame = this.window.requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  // Only the rows in view exist; the spacer gives the scrollbar its range.
  // A row lives for as long as its note is in view, and only what changed
  // in it is touched: this runs at every scroll.
  render() {
    if (!this.tab) return;
    let rowHeight = this.rowHeight, count = this.results.length;
    this.spacer.style.height = count * rowHeight + "px";
    let top = this.list.scrollTop, height = this.list.clientHeight || 600;
    // The rows to draw: those in view, and three more at either end.
    let first = Math.max(0, Math.floor(top / rowHeight) - 3);
    let last = Math.min(count - 1, Math.ceil((top + height) / rowHeight) + 3);
    let wanted = new Set();
    for (let index = first; index <= last; index++) {
      let entry = this.results[index];
      wanted.add(entry.id);
      let row = this.rows.get(entry.id);
      if (!row) {
        row = this.createRow(entry.id);
        this.rows.set(entry.id, row);
        this.spacer.append(row);
      }
      if (row._entry !== entry || row._stamp !== this.stamp) this.fillRow(row, entry);
      if (row._index !== index) {
        row._index = index;
        row.setAttribute("aria-posinset", index + 1);
      }
      // The offset also changes with the layout, which changes the row height.
      let offset = index * rowHeight;
      if (row._offset !== offset) {
        row._offset = offset;
        row.style.transform = `translateY(${offset}px)`;
      }
      let selected = entry.id === this.selectedID || this.extra.has(entry.id);
      if (row._selected !== selected) {
        row._selected = selected;
        row.classList.toggle("znx-selected", selected);
        row.setAttribute("aria-selected", selected);
      }
      if (row._count !== count) {
        row._count = count;
        row.setAttribute("aria-setsize", count);
      }
    }
    for (let [id, row] of this.rows) {
      if (wanted.has(id)) continue;
      row.remove();
      this.rows.delete(id);
    }
  }

  // An empty row for a note. Its parts are kept on the element itself,
  // where fillRow() finds them.
  createRow(id) {
    let row = this.el("div", { class: "znx-row", role: "option", "data-id": id });
    row._title = this.el("span", { class: "znx-title" });
    row._pin = this.icon("pin");
    row._pin.classList.add("znx-pin");
    row._pin.hidden = true;
    // The document a note is attached to.
    row._parent = this.el("span", { class: "znx-parent" });
    row._parent.hidden = true;
    row._date = this.el("span", { class: "znx-date" });
    row._excerpt = this.el("span", { class: "znx-excerpt" });
    row.append(this.el("span", { class: "znx-head" }, [row._pin, row._title, row._parent]), row._date, row._excerpt);
    return row;
  }

  // Writes a note into its row: title, excerpt, date, document and pin,
  // with the words of the search marked.
  fillRow(row, entry) {
    let title = NoteSearch.title(entry, this.shown);
    row._title.classList.toggle("znx-untitled", !title.text);
    this.mark(row._title, title.text || this.t("untitled"), title.text ? title.ranges : []);
    if (this.previews) {
      let excerpt = NoteSearch.excerpt(entry, this.shown, 200);
      this.mark(row._excerpt, excerpt.text, excerpt.ranges);
    }
    else if (row._excerpt.firstChild) row._excerpt.textContent = "";
    row._date.textContent = this.dates ? this.formatDate(this.sort === "added" ? entry.added : entry.modified) : "";
    let parent = entry.parentID != null ? entry.parent || this.t("untitledParent") : "";
    if (parent) {
      this.mark(row._parent, parent, entry.parent && this.shown.terms.length
        ? NoteSearch.ranges(NoteSearch.foldMap(parent), this.shown.terms, 0, Infinity, !!this.shown.fuzzy) : []);
    }
    else if (row._parent.firstChild) row._parent.textContent = "";
    row._parent.hidden = !parent;
    let pinned = this.isPinnedEntry(entry);
    if (row._pinned !== pinned) {
      row._pinned = pinned;
      row._pin.hidden = !pinned;
      row.classList.toggle("znx-pinned", pinned);
    }
    row._entry = entry;
    row._stamp = this.stamp;
  }

  // Text with the matched ranges wrapped in <mark>; never parsed as markup.
  mark(node, text, ranges) {
    node.textContent = "";
    let at = 0;
    for (let [start, end] of ranges) {
      if (start > at) node.append(text.slice(at, start));
      node.append(this.el("mark", { text: text.slice(start, end) }));
      at = end;
    }
    if (at < text.length) node.append(text.slice(at));
  }

  // A date as the list shows it: the time for today, the day and month for
  // this year, the full date before that. time: epoch milliseconds.
  formatDate(time) {
    if (!time) return "";
    if (!this.dateFormats) {
      let make = options => {
        try { return new Intl.DateTimeFormat(Zotero.locale, options); }
        catch { return new Intl.DateTimeFormat(undefined, options); }
      };
      this.dateFormats = {
        time: make({ hour: "2-digit", minute: "2-digit" }),
        day: make({ day: "numeric", month: "short" }),
        full: make({ day: "2-digit", month: "2-digit", year: "numeric" })
      };
    }
    let date = new Date(time), now = new Date();
    if (date.toDateString() === now.toDateString()) return this.dateFormats.time.format(date);
    if (date.getFullYear() === now.getFullYear()) return this.dateFormats.day.format(date);
    return this.dateFormats.full.format(date);
  }

  // Brings up to date what surrounds the list: the count, the "new note"
  // hint in the field, and what the pane says when no note is shown.
  updateChrome() {
    let loaded = !!this.store?.loaded;
    let total = loaded ? this.total : 0, shown = this.results.length;
    let number = value => value.toLocaleString(Zotero.locale || undefined);
    // The count, or in its place a notice, the loading or its failure.
    this.count.textContent = this.notice ?? (!loaded
      ? this.t(this.loadFailed ? "loadError" : "loading")
      : this.query.active
        ? this.t(this.fuzzy ? "countNear" : "countFiltered", { m: number(shown), n: number(total) })
        : total === 1 ? this.t("countOne") : this.t("count", { n: number(total) }));
    this.clearButton.hidden = !this.queryText;
    // A new note is named after the text typed, less its #tag and -word filters.
    let title = this.query.title;
    let creatable = loaded && !!title && this.selectedID == null && this.canEdit();
    this.hint.hidden = !creatable;
    // What the pane says in the place of a note.
    if (this.extra.size) {
      this.emptyTitle.textContent = this.t("manyTitle", { n: number(this.extra.size + 1) });
      this.emptyText.textContent = this.t("manyText");
      return;
    }
    if (this.selectedID != null) return;
    if (!this.query.active) {
      this.emptyTitle.textContent = this.t("idleTitle");
      this.emptyText.textContent = this.t("idleText");
    }
    else if (creatable) {
      this.emptyTitle.textContent = this.t("createTitle", { q: NoteSearch.clip(title, 80) });
      this.emptyText.textContent = this.t("createText")
        + (shown ? "\n" + (shown === 1 ? this.t("browseOne") : this.t("browseText", { n: number(shown) })) : "");
    }
    else {
      this.emptyTitle.textContent = shown ? this.t("idleTitle") : this.t("noneTitle");
      this.emptyText.textContent = loaded && !this.canEdit() ? this.t("readOnlyText") : "";
    }
  }

  // ---- Selection and editor ------------------------------------------------

  // Makes one note the whole selection, or no note (null). reveal: scroll
  // the list to it.
  // now: show the note at once. Otherwise the editor follows after a short
  // pause, so typing and holding an arrow key do not reload it at every step.
  select(id, { reveal = true, now = false } = {}) {
    let many = this.extra.size > 0;
    this.extra.clear();
    this.anchorID = id;
    if (id !== this.selectedID || many) {
      this.selectedID = id;
      this.window.clearTimeout(this.editorTimer);
      if (now || id == null) this.showSelected();
      else this.editorTimer = this.window.setTimeout(() => this.showSelected(), 90);
    }
    this.paint(reveal ? id : null);
  }

  // Every selected note, in the order of the list. What the menu and the
  // keys do to the selection goes through here, and so never reaches a note
  // that the list does not show.
  selectedIDs() {
    if (this.selectedID == null) return [];
    let place = id => this.positions.get(id);
    return [this.selectedID, ...this.extra].filter(id => place(id) !== undefined).sort((a, b) => place(a) - place(b));
  }

  // Whether a note is selected, alone or among others.
  isSelected(id) {
    return id === this.selectedID || this.extra.has(id);
  }

  // The selection was changed by hand: the editor follows at once.
  selectionChanged(revealID = null) {
    this.window.clearTimeout(this.editorTimer);
    this.showSelected();
    this.paint(revealID);
  }

  // Cmd/Ctrl-click: add a note to the selection, or take it out.
  toggleSelect(id) {
    if (this.selectedID == null) return this.select(id, { now: true });
    if (id === this.selectedID) {
      if (!this.extra.size) return undefined;
      // Another selected note becomes the one arrows start from.
      let others = this.selectedIDs().filter(other => other !== id);
      this.selectedID = others[0];
      this.extra.delete(others[0]);
    }
    else if (!this.extra.delete(id)) {
      this.extra.add(this.selectedID);
      this.selectedID = id;
    }
    this.anchorID = this.selectedID;
    return this.selectionChanged();
  }

  // Shift-click, Shift-arrows: everything from where the range started to this note.
  selectRange(id) {
    let anchor = this.anchorID ?? this.selectedID;
    let from = this.positions.get(anchor), to = this.positions.get(id);
    if (from === undefined || to === undefined) return this.select(id, { now: true });
    this.extra = new Set(this.results.slice(Math.min(from, to), Math.max(from, to) + 1).map(entry => entry.id));
    this.extra.delete(id);
    this.selectedID = id;
    this.anchorID = anchor;
    return this.selectionChanged(id);
  }

  // Shift with a key that moves: the selection stretches from where it
  // started to the row that many places from the current one.
  extend(delta) {
    let index = this.positions.get(this.selectedID);
    if (index === undefined) return this.move(delta);
    let next = this.results[Math.max(0, Math.min(this.results.length - 1, index + delta))];
    return this.selectRange(next.id);
  }

  // Selects every note listed; the one that was shown stays the main one.
  selectAll() {
    if (!this.results.length) return;
    if (!this.positions.has(this.selectedID)) this.selectedID = this.results[0].id;
    this.extra = new Set(this.results.map(entry => entry.id));
    this.extra.delete(this.selectedID);
    this.anchorID = this.selectedID;
    this.selectionChanged();
  }

  // Moves the selection by that many rows, stopping at either end of the list.
  move(delta) {
    let count = this.results.length;
    if (!count) return;
    let index = this.positions.get(this.selectedID);
    if (index === undefined) {
      // Nothing selected yet: count from above the first note.
      if (delta < 0) return;
      index = Math.min(count - 1, delta - 1);
    }
    else index = Math.max(0, Math.min(count - 1, index + delta));
    this.select(this.results[index].id);
  }

  // How many rows Page Up and Page Down move by.
  get page() {
    return Math.max(1, Math.floor(this.list.clientHeight / this.rowHeight) - 1);
  }

  // Shows the selected note in the editor, or the pane that stands for no
  // note or for several. A call supersedes the one before it: a note that
  // took long to read is not shown over a later choice.
  async showSelected() {
    let token = ++this.editorToken, id = this.selectedID;
    if (id == null || this.extra.size) {
      // The editor keeps its last note behind the placeholder, hidden, and
      // must not keep the keyboard there.
      if (this.root && this.editorFocused()) this.focusSearch();
      this.dropStill();
      this.root?.setAttribute("data-note", id == null ? "none" : "many");
      return;
    }
    try {
      let item = await Zotero.Items.getAsync(id);
      // Zotero reads the items of a library when the library is first shown;
      // until then a note has no text to give the editor.
      if (item) await Zotero.Items.loadDataTypes([item]);
      if (this.dead || !this.tab || token !== this.editorToken || !item) return;
      // What is on the screen stays there until the new note is drawn.
      let still = await this.holdStill();
      if (this.dead || !this.tab || token !== this.editorToken) {
        this.dropStill(still);
        return;
      }
      // mode, viewMode and item are properties of Zotero's <note-editor>;
      // setting item is what loads the note.
      this.editor.mode = item.isEditable() ? "edit" : "view";
      this.editor.viewMode = "library";
      this.editor.item = item;
      this.applyNoteZoom();
      this.applyPage();
      this.root.setAttribute("data-note", "shown");
      this.marker?.noteChanged();
      this.releaseStill(still);
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  // Zotero takes its editor away and makes another for each note. Between the
  // two nothing of the note is drawn: a frame or two for a short note, longer
  // for a long one, and the reader sees the page blink. So the picture of the
  // editor as it is drawn now is laid over it, and taken away once the next
  // note is drawn underneath (see releaseStill()).
  // Returns what dropStill() and releaseStill() take, or null when there is
  // nothing to hold: no note on the screen, or a picture that cannot be taken.
  async holdStill() {
    this.dropStill();
    try {
      if (this.root.getAttribute("data-note") !== "shown") return null;
      let frame = this.editor.querySelector("#editor-view");
      // The element Zotero's editor draws the text of the note in.
      let text = frame?.contentDocument?.querySelector(".primary-editor");
      if (!text) return null;
      let box = frame.getBoundingClientRect(), pane = this.editorPane.getBoundingClientRect();
      // Whole pixels, so that the picture lies exactly on what it shows.
      let left = Math.round(box.left), top = Math.round(box.top);
      let width = Math.round(box.right) - left, height = Math.round(box.bottom) - top;
      if (width < 1 || height < 1) return null;
      let win = this.window, scale = win.devicePixelRatio || 1;
      // drawSnapshot() is Firefox's own way of taking a picture of a part of
      // a window; only privileged scripts such as this one can reach it.
      let bitmap = await win.browsingContext.currentWindowGlobal.drawSnapshot(new win.DOMRect(left, top, width, height), scale, "transparent");
      if (this.dead || !this.tab) return null;
      let canvas = this.el("canvas", { class: "znx-still", "aria-hidden": "true" });
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      bitmap.close?.();
      Object.assign(canvas.style, { left: left - Math.round(pane.left) + "px", top: top - Math.round(pane.top) + "px", width: width + "px", height: height + "px" });
      this.editorPane.append(canvas);
      this.still = { canvas, frame, text };
      return this.still;
    }
    catch (error) {
      // Without the picture the note changes as Zotero changes it.
      Zotero.logError(error);
      return null;
    }
  }

  // Takes the held picture away once the next note is drawn under it: when
  // the editor has made its text anew, and the window has been painted since.
  // If Zotero kept the same editor, nothing went away and the picture goes
  // at once; in any case it goes after a second.
  releaseStill(still) {
    if (!still || this.still !== still) return;
    let win = this.window, started = win.performance.now(), painted = 0;
    let step = () => {
      if (this.still !== still) return;
      let waited = win.performance.now() - started;
      let text = still.frame.contentDocument?.querySelector(".primary-editor");
      let fresh = text && text !== still.text;
      if (fresh) painted++;
      if ((fresh && painted > 2) || (text === still.text && waited > 150) || waited > 1000) this.dropStill(still);
      else win.requestAnimationFrame(step);
    };
    win.requestAnimationFrame(step);
  }

  // Takes a held picture away: the one given, or whichever is there.
  dropStill(still = this.still) {
    if (!still) return;
    still.canvas.remove();
    if (this.still === still) this.still = null;
  }

  // Keys typed in the editor reach this window with a target inside the
  // editor's frame, so the focused element is what tells where they came from.
  editorFocused() {
    return this.editor.contains(this.doc.activeElement);
  }

  // Puts the keyboard in the search field. selectAll: with its text
  // selected, ready to be typed over.
  focusSearch(selectAll = false) {
    if (!this.tab) return;
    this.lastFocus = "search";
    this.input.focus();
    if (selectAll) this.input.select();
  }

  // Called by Zotero_Tabs, through the hooks, when the tab is returned to:
  // the keyboard goes back where it was.
  restoreFocus() {
    if (!this.tab) return;
    if (this.lastFocus === "editor" && this.selectedID != null) this.focusEditor();
    else this.focusSearch();
  }

  // Whether the editor is showing this note, still the selected one.
  showing(id) {
    return !this.dead && !!this.tab && this.selectedID === id
      && this.root.getAttribute("data-note") === "shown" && this.editor.item?.id === id;
  }

  // Puts the keyboard in the note. end: with the caret after the last line.
  // What is typed meanwhile is kept, and written in the note once the editor
  // has the keyboard; if another note is chosen first, it is dropped.
  async focusEditor({ end = false } = {}) {
    let id = this.selectedID;
    if (id == null || !this.tab || this.extra.size) return;
    this.window.clearTimeout(this.editorTimer);
    this.holdKeys();
    try {
      await this.showSelected();
      if (!this.showing(id)) return;
      this.lastFocus = "editor";
      // focus() of Zotero's <note-editor> returns a promise, which resolves
      // when the editor has the keyboard.
      await this.within(this.editor.focus(), NoteExplorer.EDITOR_WAIT);
      if (!this.showing(id)) {
        // Another note was chosen meanwhile: the keyboard does not stay in this one.
        if (this.tab && this.editorFocused()) this.focusSearch();
        return;
      }
      if (end) await this.caretToEnd();
      this.releaseKeys(true);
    }
    catch (error) {
      Zotero.logError(error);
    }
    finally {
      this.releaseKeys(false);
    }
  }

  // A promise that must settle within a delay: an editor that is replaced
  // while it starts never answers.
  within(promise, delay) {
    let timer;
    let late = new Promise((resolve, reject) => {
      timer = this.window.setTimeout(() => reject(new Error("ZotNV: the note editor did not answer")), delay);
    });
    return Promise.race([promise, late]).finally(() => this.window.clearTimeout(timer));
  }

  // Between Enter and the moment the editor takes the keyboard, what is typed
  // is meant for the note: it is kept, then handed to the editor.
  holdKeys() {
    if (this.held) return;
    this.held = [];
    // Whatever becomes of the editor, the keyboard is given back.
    this.heldTimer = this.window.setTimeout(() => this.releaseKeys(false), 6000);
  }

  // Stops keeping keys. deliver: write those kept in the note, which must
  // have the keyboard by now.
  releaseKeys(deliver) {
    let held = this.held;
    if (!held) return;
    this.held = null;
    this.window.clearTimeout(this.heldTimer);
    if (!deliver || !held.length) return;
    try {
      // Written as typing would be, in the document of the editor's frame.
      this.editor.querySelector("#editor-view")?.contentDocument?.execCommand("insertText", false, held.join(""));
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  // Put the caret after the last block, ready to write under a new title.
  // The editor takes focus asynchronously and then restores its own caret
  // (the start of the note), so this waits until it has done so.
  async caretToEnd() {
    let frame = this.editor.querySelector("#editor-view");
    if (!frame) return;
    let pause = ms => new Promise(resolve => this.window.setTimeout(resolve, ms));
    await pause(60);
    for (let attempt = 0; attempt < 40 && this.tab; attempt++) {
      // ".ProseMirror" is the element in which Zotero's editor holds the text.
      let content = frame?.contentDocument?.querySelector(".ProseMirror");
      if (content && frame.contentDocument.activeElement === content) {
        // Inside the last block, not after it: text put after it would open a
        // paragraph of its own under the empty one.
        let last = content.lastElementChild || content;
        frame.contentWindow.getSelection().collapse(last, last.textContent ? last.childNodes.length : 0);
        // The editor takes note of the caret a moment later.
        await pause(30);
        return;
      }
      await pause(25);
    }
  }

  // Enter in the search field or the list: edit the selected note, or create
  // one titled with the search text when no note is selected.
  activate() {
    if (this.extra.size) return undefined;
    if (this.selectedID != null) return this.focusEditor();
    let title = this.query.title;
    if (title && this.store?.loaded && this.canEdit()) return this.createNote(title);
    return undefined;
  }

  // Creates a note of that title in the chosen library, selects it and puts
  // the caret under the title. A second call while the first is at work
  // does nothing.
  async createNote(title) {
    if (this.creating) return;
    this.creating = true;
    this.holdKeys();
    try {
      // The title is text: what would read as markup is escaped.
      let escaped = title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      let item = new Zotero.Item("note");
      item.libraryID = this.libraryID;
      item.setNote(`<h1>${escaped}</h1>\n<p></p>`);
      // Filed where the list is looking: in the collection shown, and with
      // the tags that the search names in full.
      if (this.collectionSet && this.collectionID) item.addToCollection(this.collectionID);
      for (let name of this.namedTags()) item.addTag(name);
      let id = await item.saveTx();
      await this.store?.refresh([id]);
      if (this.dead || !this.tab || !this.store?.notes.has(id)) return;
      // The search may hold a filter that the new note does not pass, a tag
      // only begun or a date: the note is listed all the same, as a note is
      // while it is written in.
      if (!this.positions.has(id)) this.search(id);
      this.select(id, { now: true });
      await this.focusEditor({ end: true });
    }
    catch (error) {
      Zotero.logError(error);
    }
    finally {
      this.creating = false;
      this.releaseKeys(false);
    }
  }

  // Moves the selected notes to the trash, after one confirmation.
  async trashSelected() {
    let ids = this.selectedIDs();
    if (!this.editable(ids)) return;
    let title = NoteSearch.clip(this.store.notes.get(ids[0])?.title || this.t("untitled"), 80);
    let text = ids.length > 1 ? this.t("trashManyText", { n: ids.length }) : this.t("trashText", { title });
    if (!this.confirm(this.t("trashTitle"), text)) return;
    try { await Zotero.Items.trashTx(ids); }
    catch (error) { Zotero.logError(error); }
  }

  // A yes-or-no question, in a dialog of the window.
  confirm(title, text) {
    return Services.prompt.confirm(this.window, title, text);
  }

  // ---- Markdown ---------------------------------------------------------------

  // A note and what it says now: text the editor has not saved yet counts.
  async noteNow(id) {
    let item = await Zotero.Items.getAsync(id);
    if (!item) return null;
    await Zotero.Items.loadDataTypes([item]);
    return { item, html: this.unsaved(id) ?? item.getNote() };
  }

  // What the editor holds of this note and has not saved yet, as HTML; null
  // when it holds nothing new, or shows another note. It is asked of the
  // editor's frame itself: getDataSync() is internal to Zotero's note
  // editor, and without it the saved text is all there is.
  unsaved(id) {
    if (!this.tab || this.editor.item?.id !== id) return null;
    try {
      let view = this.editor.querySelector("#editor-view")?.contentWindow;
      let data = (view?.wrappedJSObject ?? view)?.getDataSync?.(true);
      return typeof data?.html === "string" ? data.html : null;
    }
    catch (error) {
      Zotero.logError(error);
      return null;
    }
  }

  // Copies one note, or several, to the clipboard as Markdown.
  async copyMarkdown(ids) {
    let parts = [];
    for (let id of [].concat(ids)) {
      let note = await this.noteNow(id);
      if (note) parts.push(NoteMarkdown.fromNote(note.html));
    }
    if (!parts.length) return;
    // Several notes are parted by a rule.
    Zotero.Utilities.Internal.copyTextToClipboard(parts.length === 1 ? parts[0] : parts.map(text => text.trim()).join("\n\n---\n\n") + "\n");
    this.flash(parts.length === 1 ? this.t("copied") : this.t("copiedMany", { n: parts.length }));
  }

  // Turn the Markdown typed in notes into formatted text. The text from before
  // is kept, in the profile too, for "Undo Markdown Conversion".
  async convertMarkdown(ids) {
    ids = [].concat(ids).filter(id => this.editable([id]));
    if (!ids.length) return;
    let count = 0;
    try {
      for (let id of ids) if (await this.convertOne(id)) count++;
    }
    finally {
      // Written even when a note could not be converted: those converted
      // before it can then still be undone after Zotero is restarted.
      if (count) NoteExplorer.saveHistory();
    }
    this.flash(!count ? this.t("convertNone") : ids.length === 1 ? this.t("converted") : this.t("convertedMany", { n: count }));
  }

  // Converts one note. Returns whether the note was changed.
  async convertOne(id) {
    let note = await this.noteNow(id);
    if (!note) return false;
    let images = this.getPref("convertImages") === true;
    let start = this.unsaved(id) ?? note.item.getNote();
    let ready = NoteMarkdown.format(start, { images });
    let made = [];
    if (images && ready.changed) {
      let fetched = await this.importImages(note.item, ready.html);
      made = fetched.made;
      ready = { html: fetched.html, changed: fetched.html !== start };
    }
    let done = null;
    await Zotero.DB.executeTransaction(async () => {
      // Read once more inside the transaction, where no other save can slip in.
      let before = this.unsaved(id) ?? note.item.getNote(), html = ready.html;
      if (before !== start) {
        // The note changed meanwhile. Its images were fetched for a text that
        // is no longer there: nothing is written. Without images, it is
        // converted from what it says now.
        if (made.length) return;
        let again = NoteMarkdown.format(before);
        if (!again.changed) return;
        html = again.html;
      }
      else if (!ready.changed) return;
      note.item.setNote(html);
      await note.item.save();
      done = { before, text: NoteSearch.htmlToText(html), libraryID: note.item.libraryID, key: note.item.key, at: Date.now() };
    });
    if (done) this.conversions.set(id, done);
    else if (made.length) {
      try { await Zotero.Items.erase(made); }
      catch (error) { Zotero.logError(error); }
    }
    return !!done;
  }

  // The images that the conversion made out of Markdown point to the web, and
  // a note only shows the images Zotero holds. Each one is fetched and kept
  // with the note, as Zotero does for a pasted image; one that cannot be
  // fetched is put back as it was written.
  async importImages(item, html) {
    let made = [], out = "", at = 0;
    let writable = Zotero.Libraries.get(item.libraryID)?.filesEditable !== false;
    for (let match of html.matchAll(NoteExplorer.WEB_IMAGE)) {
      let [whole, alt, address] = match, key = null;
      try {
        if (writable) {
          let answer = await Zotero.HTTP.request("GET", NoteSearch.decode(address), { responseType: "blob", timeout: 20000 });
          let blob = answer.response;
          if (NoteExplorer.IMAGE_TYPES.includes(blob?.type)) {
            // What Zotero does with an image pasted in a note: a file attached to
            // the note, which the note names by its key.
            let attachment = await Zotero.Attachments.importEmbeddedImage({ blob, parentItemID: item.id });
            key = attachment.key;
            made.push(attachment.id);
          }
        }
      }
      catch (error) {
        // An address that does not answer is nothing unusual.
        Zotero.debug("ZotNV: image not fetched: " + error);
      }
      out += html.slice(at, match.index) + (key ? `<img alt="${alt}" data-attachment-key="${key}">` : `![${alt}](${address})`);
      at = match.index + whole.length;
    }
    return { html: out + html.slice(at), made };
  }

  // The conversion can be undone for as long as the note reads as it left it.
  canUndoConversion(id) {
    let done = this.conversions.get(id);
    if (!done) return false;
    try {
      let item = Zotero.Items.get(id);
      return !!item && NoteSearch.htmlToText(this.unsaved(id) ?? item.getNote()) === done.text;
    }
    catch {
      return false;
    }
  }

  // Gives a note back the text it had before its conversion.
  async undoConversion(id) {
    if (!this.editable([id]) || !this.canUndoConversion(id)) return;
    let { before } = this.conversions.get(id);
    let item = Zotero.Items.get(id);
    await Zotero.DB.executeTransaction(async () => {
      item.setNote(before);
      await item.save();
    });
    this.conversions.delete(id);
    NoteExplorer.saveHistory();
    this.flash(this.t("convertUndone"));
  }

  // Write notes as Markdown files, one each, in a folder that is asked for.
  // A file that exists is never replaced: the new one takes a number.
  // A note that cannot be read or written is logged and does not keep the
  // others from being exported; the message then says how many were written.
  // Never rejects: the ⋯ menu calls it without waiting for it.
  async exportMarkdown(ids) {
    ids = [].concat(ids).filter(id => this.store?.notes.has(id));
    if (!ids.length) return;
    let used = new Set(), count = 0, failed = 0;
    try {
      // The folder is asked of a module of Zotero's (see pickFolder()), which
      // a later Zotero may no longer have: this is then an export that failed.
      let folder = await this.pickFolder(this.t("exportTitle"));
      if (!folder) return;
      for (let id of ids) {
        try {
          let note = await this.noteNow(id), entry = this.store?.notes.get(id);
          if (!note || !entry) continue;
          let base = NoteExplorer.fileName(entry.title || this.t("untitled")), name;
          // The first name that neither this export nor the folder has used.
          for (let number = 1; ; number++) {
            name = (number === 1 ? base : `${base} ${number}`) + ".md";
            if (!used.has(name.toLowerCase()) && !await IOUtils.exists(PathUtils.join(folder, name))) break;
          }
          used.add(name.toLowerCase());
          let path = PathUtils.join(folder, name);
          await IOUtils.writeUTF8(path, NoteMarkdown.fromNote(note.html));
          // The file is dated as the note is.
          if (entry.modified) await IOUtils.setModificationTime(path, entry.modified).catch(() => {});
          count++;
        }
        catch (error) {
          Zotero.logError(error);
          failed++;
        }
      }
    }
    catch (error) {
      Zotero.logError(error);
      failed++;
    }
    if (!failed) this.flash(count === 1 ? this.t("exportedOne") : this.t("exported", { n: count }));
    else this.flash(count ? this.t("exportedSome", { n: count, total: count + failed }) : this.t("exportError"));
  }

  // Asks for a folder with Zotero's own file picker, a module of Zotero's
  // that is loaded by its address. Returns the folder's path, or null.
  async pickFolder(title) {
    let { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    let picker = new FilePicker();
    picker.init(this.window, title, picker.modeGetFolder);
    return (await picker.show()) === picker.returnOK ? picker.file : null;
  }

  // ---- Links between notes ----------------------------------------------------

  // [[Title]] in a note names another note. Following it searches for that
  // title: the note opens if there is one, and Enter creates it if there is none.
  // The title is asked for as it is written, not read as a search: it may
  // hold what the field takes for a filter ("-word", "#tag", a date).
  followLink(title) {
    if (!this.tab || !title) return;
    this.input.value = title;
    this.setQuery(title, NoteSearch.phraseQuery(title, title));
    // The note that was found is shown without the pause that typing is given.
    if (this.selectedID != null) {
      this.window.clearTimeout(this.editorTimer);
      this.showSelected();
    }
    this.focusSearch();
  }

  // Copies the [[link]] that names this note.
  copyLink(id) {
    let title = this.store?.notes.get(id)?.title;
    if (!title) return;
    Zotero.Utilities.Internal.copyTextToClipboard(`[[${title}]]`);
    this.flash(this.t("linkCopied"));
  }

  // The notes that hold a [[link]] to this one. The field shows the link as
  // a quoted phrase; what is looked for is the link itself, whole, whatever
  // quotation marks or signs the title holds.
  showBacklinks(id) {
    let title = this.store?.notes.get(id)?.title;
    if (!title) return;
    let text = `"[[${title.replace(/"/g, " ")}]]"`;
    this.input.value = text;
    this.setQuery(text, NoteSearch.phraseQuery(`[[${title}]]`));
    this.focusSearch();
  }

  // ---- Tags offered while typing ----------------------------------------------

  // The tags that complete the #tag under the caret, under the search field.
  // focused: false when the field loses the keyboard, and the tags go.
  updateSuggestions(focused = true) {
    if (!this.tab) return;
    let token = null;
    if (focused && this.store?.loaded) token = NoteSearch.tagAt(this.input.value, this.input.selectionStart ?? this.input.value.length);
    let names = token ? NoteSearch.suggestTags(this.tagCounts(), token.value) : [];
    this.suggest = names.length ? { token, names } : null;
    let key = names.join("\n");
    if (key === (this.tagBar._key ?? "")) return;
    this.tagBar._key = key;
    this.tagBar.textContent = "";
    names.forEach((name, index) => {
      let chip = this.el("button", { class: "znx-tag", type: "button", tabindex: "-1", role: "option" }, [
        this.el("span", { text: "#" + name })
      ]);
      chip._name = name;
      // Tab writes the first one out.
      if (!index) chip.append(this.el("kbd", { text: "⇥" }));
      this.tagBar.append(chip);
    });
    this.tagBar.hidden = !names.length;
  }

  // Writes a tag out in full in place of the one being typed.
  completeTag(name) {
    if (!this.suggest || name == null) return;
    let { text, caret } = NoteSearch.completeTag(this.input.value, this.suggest.token, name);
    this.input.value = text;
    try { this.input.setSelectionRange(caret, caret); }
    catch {}
    this.setQuery(text);
    this.updateSuggestions();
  }

  // A short message in the place of the note count.
  flash(text) {
    if (!this.tab) return;
    this.notice = text;
    this.window.clearTimeout(this.noticeTimer);
    this.noticeTimer = this.window.setTimeout(() => {
      this.notice = null;
      if (this.tab) this.updateChrome();
    }, 3500);
    this.updateChrome();
  }

  // ---- Events -----------------------------------------------------------------

  // Keys in the search field. The arrows move through the list without
  // leaving the field; Enter edits or creates; Escape empties the field.
  onQueryKey(event) {
    if (event.isComposing) return;
    let handled = true;
    switch (event.key) {
      case "ArrowDown": this.move(1); break;
      case "ArrowUp": this.move(-1); break;
      case "PageDown": this.move(this.page); break;
      case "PageUp": this.move(-this.page); break;
      case "Enter": this.activate(); break;
      case "Escape":
        if (this.queryText) this.clearQuery();
        break;
      // Tab writes the tag offered; failing one, it goes to the selected note.
      case "Tab":
        if (!event.shiftKey && this.suggest) this.completeTag(this.suggest.names[0]);
        else if (event.shiftKey || this.selectedID == null || this.extra.size) handled = false;
        else this.focusEditor();
        break;
      default: handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  // Keys in the list.
  onListKey(event) {
    let accel = Zotero.isMac ? event.metaKey : event.ctrlKey;
    let handled = true;
    // With Shift the keys that move extend the selection.
    let go = delta => (event.shiftKey ? this.extend(delta) : this.move(delta));
    switch (event.key) {
      case "ArrowDown": go(1); break;
      case "ArrowUp": go(-1); break;
      case "PageDown": go(this.page); break;
      case "PageUp": go(-this.page); break;
      case "Home": go(-this.results.length); break;
      case "End": go(this.results.length); break;
      case "Enter": this.activate(); break;
      case "Delete":
      case "Backspace": this.trashSelected(); break;
      case "Escape": this.focusSearch(true); break;
      default:
        handled = false;
        if (accel && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "a") {
          handled = true;
          this.selectAll();
        }
        // Typing over the list continues in the search field.
        else if (event.key.length === 1 && !accel && !event.ctrlKey && !event.altKey) this.focusSearch();
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  // Keys anywhere in the explorer, seen before any other handler: Escape
  // while the panel of the page is open, the keys typed ahead of the editor,
  // then the shortcuts that hold everywhere.
  onRootKeyCapture(event) {
    // Escape closes the panel, wherever the keyboard is, and does nothing
    // else: the keyboard goes back to the button that opened it.
    if (event.key === "Escape" && this.panel?.open) {
      event.preventDefault();
      event.stopPropagation();
      this.panel.close(true);
      return;
    }
    if (this.held && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey
      && (event.key.length === 1 || event.key === "Backspace" || event.key === "Enter")) {
      // Typed ahead of the editor: kept for the note. Shortcuts and the keys
      // that move about act as usual, below and in their own handlers.
      if (event.key.length === 1) this.held.push(event.key);
      else if (event.key === "Backspace") this.held.pop();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    let accel = Zotero.isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!accel || event.altKey) return;
    let key = event.key.toLowerCase(), code = event.code;
    // Cmd/Ctrl with + or −, and with 0: the text size, as in a browser. The
    // digit is tested by its key as well, for the keyboards that shift it.
    let step = key === "+" || key === "=" || code === "NumpadAdd" ? 1
      : key === "-" || key === "_" || code === "NumpadSubtract" ? -1
        : key === "0" || code === "Digit0" || code === "Numpad0" ? 0 : null;
    if (step !== null) {
      event.preventDefault();
      event.stopPropagation();
      if (step) this.stepZoom(step);
      else this.resetZoom();
      return;
    }
    if (event.shiftKey) return;
    // Cmd/Ctrl-L goes to the search field from anywhere, as in Notational
    // Velocity; Cmd/Ctrl-F does too, except in the editor, which has its own find.
    if (key === "l" || (key === "f" && !this.editorFocused())) {
      event.preventDefault();
      event.stopPropagation();
      this.focusSearch(true);
    }
  }

  // Escape in a note's text returns to the search field. Zotero's editor
  // answers the key itself by moving focus to its toolbar, so the event arrives
  // already handled; Escape in one of the editor's popups is left to the popup.
  onRootKey(event) {
    if (event.key !== "Escape" || !this.editorFocused()) return;
    if (event.defaultPrevented && !event.target?.classList?.contains("ProseMirror")) return;
    event.preventDefault();
    this.focusSearch(true);
  }

  // The id of the note whose row holds an element, or null.
  rowAt(target) {
    let row = target?.closest?.(".znx-row");
    return row ? Number(row.getAttribute("data-id")) : null;
  }

  // A click selects: alone, with Shift up to the row, with Cmd or Ctrl one
  // row more or less.
  onListMouseDown(event) {
    let id = this.rowAt(event.target);
    if (id == null || event.button !== 0) return;
    let accel = Zotero.isMac ? event.metaKey : event.ctrlKey;
    if (event.shiftKey) this.selectRange(id);
    else if (accel) this.toggleSelect(id);
    else this.select(id, { now: true });
  }

  // A right-click on a row opens the menu of the selection.
  onListContext(event) {
    let id = this.rowAt(event.target);
    if (id == null) return;
    event.preventDefault();
    // A click on one of several selected notes is about all of them.
    if (!this.isSelected(id)) this.select(id, { now: true });
    this.rowMenu.openPopupAtScreen(event.screenX, event.screenY, true);
  }

  // A command of that menu, carried out for every selected note.
  async onRowCommand(action) {
    let ids = this.selectedIDs(), id = ids[0], many = ids.length > 1;
    if (id == null) return;
    try {
      if (action === "show") {
        // The library is in the main window, which the explorer may have left.
        let main = this.detached ? Zotero.getMainWindow() : this.window;
        if (!main?.ZoteroPane) return;
        // "zotero-pane" is the id Zotero gives the tab of its library, and
        // ZoteroPane the object that drives the library.
        main.Zotero_Tabs.select("zotero-pane");
        await main.ZoteroPane.selectItems(ids);
        if (this.detached) main.focus();
      }
      // Zotero's own window for one note.
      else if (action === "window") await Zotero.Notes.open(id, null, { openInWindow: true });
      else if (action === "pin") await this.togglePin(ids);
      else if (action === "link") this.copyLink(id);
      else if (action === "backlinks") this.showBacklinks(id);
      else if (action === "copy") await this.copyMarkdown(ids);
      else if (action === "export") await this.exportMarkdown(ids);
      else if (action === "convert") await (!many && this.canUndoConversion(id) ? this.undoConversion(id) : this.convertMarkdown(ids));
      else if (action === "trash") await this.trashSelected();
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  // Fills the ⋯ menu for the state of the moment: order, layout, what the
  // list covers, the way to the panel of the page, export, text size, tab or
  // window.
  fillOptionsMenu() {
    let menu = this.optionsMenu;
    menu.replaceChildren();
    // A choice among several (radio) and a setting that is on or off (check).
    // Each entry names its setting in data-group, which onOptionsCommand() reads.
    let radio = (group, value, label, checked, target = menu) => {
      let item = this.xul("menuitem", { type: "radio", name: "znx-" + group, label, "data-group": group, "data-value": value });
      if (checked) item.setAttribute("checked", "true");
      target.append(item);
    };
    let check = (group, label, checked) => {
      let item = this.xul("menuitem", { type: "checkbox", label, "data-group": group });
      if (checked) item.setAttribute("checked", "true");
      menu.append(item);
    };
    for (let [value, label] of [["modified", "sortModified"], ["added", "sortAdded"], ["title", "sortTitle"]]) {
      radio("sort", value, this.t(label), this.sort === value);
    }
    menu.append(this.xul("menuseparator"));
    for (let [value, label] of [["side", "layoutSide"], ["stack", "layoutStack"]]) {
      radio("layout", value, this.t(label), this.layout === value);
    }
    check("previews", this.t("previews"), this.previews);
    check("dates", this.t("dates"), this.dates);
    menu.append(this.xul("menuseparator"));
    check("children", this.t("children"), this.children);
    let libraries = this.libraries();
    if (libraries.length > 1) {
      menu.append(this.xul("menuseparator"));
      for (let library of libraries) {
        radio("library", library.libraryID, library.name, !this.allLibraries && library.libraryID === this.libraryID);
      }
      radio("library", "all", this.t("allLibraries"), this.allLibraries);
    }
    // The collections of the chosen library, each indented by its depth.
    let collections = [];
    if (!this.allLibraries) {
      try { collections = Zotero.Collections.getByLibrary(this.libraryID, true) || []; }
      catch (error) { Zotero.logError(error); }
    }
    if (collections.length) {
      let current = this.collectionSet ? collections.find(collection => collection.id === this.collectionID) : null;
      let sub = this.xul("menu", { label: current ? this.t("collectionNamed", { name: current.name }) : this.t("collection") });
      let popup = this.xul("menupopup");
      radio("collection", 0, this.t("allCollections"), !current, popup);
      popup.append(this.xul("menuseparator"));
      for (let collection of collections) {
        radio("collection", collection.id, "\u2003".repeat(collection.level || 0) + collection.name, collection.id === current?.id, popup);
      }
      sub.append(popup);
      menu.append(this.xul("menuseparator"), sub);
    }
    menu.append(this.xul("menuseparator"), this.xul("menuitem", { label: this.t("pageOpen"), "data-group": "pagePanel" }), this.xul("menuseparator"));
    let exportAll = this.xul("menuitem", { label: this.t("exportListed"), "data-group": "export" });
    if (!this.results.length) exportAll.setAttribute("disabled", "true");
    menu.append(exportAll);
    let zoomed = this.zoom.list !== 100 || this.zoom.note !== 100;
    let reset = this.xul("menuitem", {
      label: zoomed ? this.t("zoomResetAt", { list: this.zoom.list, note: this.zoom.note }) : this.t("zoomReset"),
      "data-group": "zoom"
    });
    if (!zoomed) reset.setAttribute("disabled", "true");
    menu.append(reset);
    // Out into a window of its own, or back into its tab.
    if (this.detached || NoteExplorer.canWindow) {
      menu.append(this.xul("menuseparator"), this.xul("menuitem", { label: this.t(this.detached ? "toTab" : "toWindow"), "data-group": "window" }));
    }
  }

  // A choice in the ⋯ menu: data-group names the setting, data-value the
  // value chosen.
  onOptionsCommand(item) {
    let group = item.getAttribute("data-group"), value = item.getAttribute("data-value");
    if (group === "sort" && value !== this.sort) this.setSort(value);
    else if (group === "layout" && value !== this.layout) this.setLayout(value);
    else if (group === "previews") this.setPreviews(!this.previews);
    else if (group === "dates") this.setDates(!this.dates);
    else if (group === "window") (this.detached ? this.toTab() : this.toWindow());
    else if (group === "zoom") this.resetZoom();
    else if (group === "pagePanel") this.panel?.show();
    else if (group === "children") this.setChildren(!this.children);
    else if (group === "collection") this.setCollection(value);
    else if (group === "export") this.exportMarkdown(this.results.map(entry => entry.id));
    else if (group === "library" && value === "all") this.setAllLibraries(true);
    // Another library: the search starts afresh there.
    else if (group === "library" && (this.allLibraries || Number(value) !== this.libraryID)) {
      this.clearQuery();
      this.allLibraries = false;
      if (this.getPref("allLibraries") !== false) this.setPref("allLibraries", false);
      this.setLibrary(Number(value));
    }
  }

  // Dragging the line between the list and the note resizes the list; the
  // size is kept in its preference when the drag ends.
  onSplitterDown(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    let layout = this.layout, side = layout === "side";
    let direction = side && Zotero.rtl ? -1 : 1;
    let start = side ? event.clientX : event.clientY;
    let pane = this.listPane.getBoundingClientRect(), body = this.listPane.parentNode.getBoundingClientRect();
    let initial = side ? pane.width : pane.height;
    // The list keeps at least MIN_LIST pixels, and leaves the note 240.
    let limit = Math.max(NoteExplorer.MIN_LIST, (side ? body.width : body.height) - 240);
    let splitter = this.splitter, pointer = event.pointerId;
    let move = moved => {
      let delta = ((side ? moved.clientX : moved.clientY) - start) * direction;
      this.sizes[layout] = Math.round(Math.max(NoteExplorer.MIN_LIST, Math.min(limit, initial + delta)));
      this.applySize();
      this.scheduleRender();
    };
    let stop = () => {
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", stop);
      splitter.removeEventListener("pointercancel", stop);
      try { splitter.releasePointerCapture(pointer); }
      catch {}
      this.root.classList.remove("znx-dragging");
      this.setPref(side ? "listWidth" : "listHeight", this.sizes[layout]);
    };
    // The editor is a frame: without capture it would swallow the drag.
    this.root.classList.add("znx-dragging");
    try { splitter.setPointerCapture(pointer); }
    catch {}
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", stop);
    splitter.addEventListener("pointercancel", stop);
  }
};
