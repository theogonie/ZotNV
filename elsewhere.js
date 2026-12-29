/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* global Zotero, Services, NotePage */
// The page of the explorer's note, for Zotero's other note editors: the one of
// the item pane, a note in a tab or in a window of its own, the notes beside
// a document being read. Off unless the preference "pageElsewhere" is set.
//
// Every note editor of Zotero is the element <note-editor>, which holds a
// frame, "#editor-view", that loads the same page (EDITOR below), and under
// it the box of the note's tags and related items. Dressing an editor is:
//   - the style sheet of the page (NotePage.css) in the frame's document;
//   - the theme's colours on the element itself, as the properties Zotero
//     draws with, for the box under the note.
// The explorer's own editor is left alone here: the explorer dresses it.
// The formatting toolbar and the box under the note stay as Zotero shows
// them: of the page's settings, only those of NAMES go elsewhere.

var NoteElsewhere = {
  // The page every note editor of Zotero loads in its frame.
  EDITOR: "resource://zotero/note-editor/editor.html",
  // The preference that turns this on, without its "noteExplorer." prefix.
  PREF: "pageElsewhere",
  // The settings of the page that are given to the other editors.
  NAMES: Object.freeze(["theme", "font", "width", "margins", "line", "paragraphs"]),
  // What is set on a dressed <note-editor> besides the theme's properties.
  OWN: Object.freeze(["color-scheme", "background-color", "color"]),
  // Under this width, in px, an editor is a pane beside something else (the
  // item pane, the notes beside a document): wide margins there would leave
  // a few words a line, and the small ones are used instead.
  NARROW: 560,

  running: false,
  // The editors dressed: { doc, host: WeakRef, uri, names } each. doc and
  // host are held weakly: an editor that Zotero lets go of is forgotten here.
  dressed: [],
  prefObservers: [],

  // Starts following the note editors: those open now, and each one made
  // later, which Firefox announces as its document is created.
  start() {
    if (this.running) return;
    this.running = true;
    this.dressed = [];
    Services.obs.addObserver(this, "document-element-inserted");
    let names = [this.PREF, ...this.NAMES.map(name => NotePage.pref(name))];
    this.prefObservers = names.map(name => Zotero.Prefs.registerObserver("noteExplorer." + name, () => this.refresh()));
    this.refresh();
  },

  // Stops, and gives every editor back as Zotero made it.
  stop() {
    if (!this.running) return;
    this.running = false;
    try { Services.obs.removeObserver(this, "document-element-inserted"); }
    catch {}
    for (let symbol of this.prefObservers) Zotero.Prefs.unregisterObserver(symbol);
    this.prefObservers = [];
    for (let entry of this.dressed) this.undress(entry);
    this.dressed = [];
  },

  enabled() {
    return Zotero.Prefs.get("noteExplorer." + this.PREF) === true;
  },

  // The page for the other editors: the settings of NAMES as they are kept,
  // the rest as Zotero has it.
  settings() {
    let kept = NotePage.settings(name => Zotero.Prefs.get("noteExplorer." + NotePage.pref(name)));
    let settings = { ...NotePage.DEFAULTS };
    for (let name of this.NAMES) settings[name] = kept[name];
    return settings;
  },

  // The style sheet of the page for an editor that is not the explorer's,
  // or "" when nothing departs from what Zotero does.
  sheet(settings) {
    let css = NotePage.css(settings);
    if (css && ["large", "larger"].includes(settings.margins)) {
      let [inline, block] = NotePage.MARGINS.small;
      css += `\n@media (max-width:${this.NARROW}px){#editor-container .editor .editor-core{`
        + `--editor-padding-inline:${inline}px!important;--editor-padding-block:${block}px!important}}`;
    }
    return css;
  },

  // Firefox announces every document made in this process; the editors'
  // are told by their address.
  observe(subject, topic) {
    if (topic !== "document-element-inserted" || !this.running) return;
    try {
      if (subject?.documentURI === this.EDITOR) this.dress(subject);
    }
    catch (error) {
      Zotero.logError(error);
    }
  },

  // The <note-editor> a frame's document belongs to, or null. The frame is
  // one of content: its window knows no frame element, and the element is
  // asked of its browsing context.
  host(doc) {
    try {
      let frame = doc?.defaultView?.browsingContext?.embedderElement || doc?.defaultView?.frameElement;
      return frame?.closest?.("note-editor") || null;
    }
    catch { return null; }
  },

  // Whether an editor is the explorer's own, in its tab or in its window.
  own(host) {
    return !!host?.closest?.("#znx-root");
  },

  // Dresses the editor a document belongs to, or brings its dress up to
  // date; undresses it when this is turned off, when the page is Zotero's
  // own throughout, or when the editor is the explorer's.
  dress(doc, host = this.host(doc)) {
    if (!doc?.defaultView || doc.documentURI !== this.EDITOR) return;
    let entry = this.dressed.find(one => one.doc.deref() === doc) || null;
    let settings = this.enabled() && host && !this.own(host) ? this.settings() : null;
    let css = settings ? this.sheet(settings) : "";
    let uri = css ? "data:text/css;charset=utf-8," + encodeURIComponent(css) : null;
    if (entry && entry.uri === uri && entry.host.deref() === host) return;
    if (entry) {
      this.undress(entry);
      this.dressed = this.dressed.filter(one => one !== entry);
    }
    // Another note shown in the same editor is a new document in the same
    // frame: what was put on the element for the one before goes first.
    for (let other of this.dressed.filter(one => one.host.deref() === host)) this.undress(other);
    this.dressed = this.dressed.filter(one => one.host.deref() !== host);
    if (!uri) return;
    let utils = doc.defaultView.windowUtils;
    utils.loadSheetUsingURIString(uri, utils.AUTHOR_SHEET);
    // The theme on the element itself, for what Zotero draws under the note.
    let names = [], theme = NotePage.theme(settings.theme);
    if (theme) {
      for (let [name, value] of NotePage.variables(theme)) {
        host.style.setProperty(name, value);
        names.push(name);
      }
      // Its ground and its text as well: a colour inherited from further
      // up was worked out with Zotero's own properties.
      let palette = NotePage.palette(theme);
      host.style.setProperty("color-scheme", palette.dark ? "dark" : "light");
      host.style.setProperty("background-color", palette.page);
      host.style.setProperty("color", palette.text);
      names.push(...this.OWN);
      host.setAttribute("data-znx-page", palette.dark ? "dark" : "light");
    }
    this.dressed.push({ doc: new WeakRef(doc), host: new WeakRef(host), uri, names });
  },

  // Takes the sheet out of an editor's frame and the theme off its element.
  undress(entry) {
    let doc = entry.doc.deref(), host = entry.host.deref();
    try {
      let utils = doc?.defaultView?.windowUtils;
      utils?.removeSheetUsingURIString(entry.uri, utils.AUTHOR_SHEET);
    }
    catch {
      // The frame reloaded or is gone, and the sheet with its document.
    }
    try {
      for (let name of entry.names) host?.style.removeProperty(name);
      host?.removeAttribute("data-znx-page");
    }
    catch {}
  },

  // Every note editor of every window, looked at again: after a setting
  // changed, and when this starts. Editors that are gone are forgotten.
  refresh() {
    if (!this.running) return;
    this.dressed = this.dressed.filter(entry => entry.doc.deref()?.defaultView && entry.host.deref());
    let seen = new Set();
    for (let window of Services.wm.getEnumerator(null)) {
      let hosts = [];
      try { hosts = [...window.document.querySelectorAll("note-editor")]; }
      catch {}
      for (let host of hosts) {
        try {
          let doc = host.querySelector("#editor-view")?.contentDocument;
          if (doc) { seen.add(doc); this.dress(doc, host); }
        }
        catch (error) {
          Zotero.logError(error);
        }
      }
    }
    // An editor that was dressed and is no longer in any window's document
    // (taken out of it, but kept): brought up to date all the same.
    for (let entry of [...this.dressed]) {
      let doc = entry.doc.deref();
      if (doc && !seen.has(doc)) this.dress(doc, entry.host.deref());
    }
  }
};
