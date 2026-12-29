/* The page for Zotero's other note editors (elsewhere.js): which editors are dressed, with what, and how all of it
   is taken away again. The editors here are made by hand: an element, its frame, the document the frame loads. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createZotero, loadPlugin } = require("./helpers.cjs");

const EDITOR = "resource://zotero/note-editor/editor.html";
const css = uri => decodeURIComponent(uri.replace("data:text/css;charset=utf-8,", ""));

// A Zotero with the plugin's scripts, one window, and what makes a note editor in it.
function setup(prefs = {}) {
  let Zotero = createZotero();
  for (let [name, value] of Object.entries(prefs)) Zotero.Prefs.set("noteExplorer." + name, value);
  let scope = loadPlugin(Zotero), hosts = [];
  scope.Services.wm.windows.push({ document: { querySelectorAll: selector => (selector === "note-editor" ? hosts : []) } });
  // An editor: the element, and load(), which gives its frame a new document, as a note shown in it does.
  let editor = ({ own = false, shown = true } = {}) => {
    let frame = { contentDocument: null, closest: selector => (selector === "note-editor" ? host : null) };
    let host = {
      own, frame, attributes: new Map(), properties: new Map(),
      style: {
        setProperty: (name, value) => host.properties.set(name, String(value)),
        removeProperty: name => host.properties.delete(name)
      },
      setAttribute: (name, value) => host.attributes.set(name, String(value)),
      removeAttribute: name => host.attributes.delete(name),
      closest: selector => (selector === "#znx-root" && own ? {} : null),
      querySelector: selector => (selector === "#editor-view" ? frame : null),
      load(address = EDITOR) {
        let sheets = [];
        let doc = {
          documentURI: address, sheets,
          defaultView: {
            browsingContext: { embedderElement: frame },
            windowUtils: {
              AUTHOR_SHEET: 2,
              loadSheetUsingURIString: uri => sheets.push(uri),
              removeSheetUsingURIString: uri => { sheets.splice(sheets.indexOf(uri), 1); }
            }
          }
        };
        frame.contentDocument = doc;
        return doc;
      }
    };
    if (shown) hosts.push(host);
    host.load();
    return host;
  };
  let announce = doc => scope.Services.obs.topics.get("document-element-inserted")?.observe(doc, "document-element-inserted");
  return { Zotero, scope, Elsewhere: scope.NoteElsewhere, Page: scope.NotePage, editor, announce, hosts };
}

test("off unless asked for: nothing is watched for nothing, and no editor is touched", () => {
  let { Zotero, Elsewhere, editor } = setup({ pageTheme: "nord", pageFont: "Georgia" });
  let host = editor();
  Elsewhere.start();
  assert.deepEqual(host.frame.contentDocument.sheets, []);
  assert.equal(host.properties.size, 0);
  assert.equal(host.attributes.size, 0);
  Elsewhere.stop();
  assert.equal(Zotero.errors.length, 0);
});

test("turned on, the editors already open are dressed: the page in the frame, the theme on the element", () => {
  let { Zotero, Elsewhere, Page, editor } = setup({ pageTheme: "nord", pageFont: "Georgia", pageWidth: "narrow", pageElsewhere: true });
  let host = editor();
  Elsewhere.start();
  let sheets = host.frame.contentDocument.sheets;
  assert.equal(sheets.length, 1);
  assert.match(css(sheets[0]), /Georgia/);
  assert.equal(css(sheets[0]), Page.css({ ...Page.DEFAULTS, theme: "nord", font: "Georgia", width: "narrow" }));
  let palette = Page.palette(Page.theme("nord"));
  assert.equal(host.properties.get("--color-background"), palette.page);
  assert.equal(host.properties.get("--fill-primary"), palette.text);
  assert.equal(host.properties.get("color-scheme"), "dark");
  assert.equal(host.properties.get("background-color"), palette.page);
  assert.equal(host.properties.get("color"), palette.text);
  assert.equal(host.attributes.get("data-znx-page"), "dark");
  assert.equal(Zotero.errors.length, 0);
});

test("the toolbar, the box under the note and the size of the text stay as Zotero has them", () => {
  let { Elsewhere, Page, editor } = setup({ pageFont: "Georgia", pageToolbar: "hidden", pageFooter: false, pageElsewhere: true });
  let host = editor();
  Elsewhere.start();
  let sheet = css(host.frame.contentDocument.sheets[0]);
  assert.equal(sheet, Page.css({ ...Page.DEFAULTS, font: "Georgia" }));
  assert.notEqual(sheet, Page.css({ ...Page.DEFAULTS, font: "Georgia", toolbar: "hidden" }), "the explorer's own sheet differs");
  assert.deepEqual([...Elsewhere.NAMES], ["theme", "font", "width", "margins", "line", "paragraphs"]);
  // No theme: nothing on the element.
  assert.equal(host.properties.size, 0);
  assert.equal(host.attributes.size, 0);
});

test("the explorer's own editor is left to the explorer; a page of Zotero's own throughout adds nothing", () => {
  let { Elsewhere, editor, Zotero } = setup({ pageTheme: "peach", pageWidth: "full", pageElsewhere: true });
  let own = editor({ own: true }), other = editor();
  Elsewhere.start();
  assert.deepEqual(own.frame.contentDocument.sheets, []);
  assert.equal(own.properties.size, 0);
  assert.equal(other.frame.contentDocument.sheets.length, 1);
  // Every setting back to Zotero's: the sheet and the colours go.
  Zotero.Prefs.set("noteExplorer.pageTheme", "");
  assert.deepEqual(other.frame.contentDocument.sheets, []);
  assert.equal(other.properties.size, 0);
  assert.equal(other.attributes.size, 0);
  // The length of the lines alone, which is the page's default: a column in the middle, in Zotero's colours.
  Zotero.Prefs.set("noteExplorer.pageWidth", "medium");
  assert.equal(other.frame.contentDocument.sheets.length, 1);
  assert.match(css(other.frame.contentDocument.sheets[0]), /--editor-max-inner-width/);
  assert.equal(other.properties.size, 0);
  assert.deepEqual(own.frame.contentDocument.sheets, []);
});

test("wide margins give way to the small ones in a narrow pane, and only wide ones do", () => {
  let { Zotero, Elsewhere, Page, editor } = setup({ pageMargins: "larger", pageElsewhere: true });
  let host = editor();
  Elsewhere.start();
  let sheet = () => css(host.frame.contentDocument.sheets[0]);
  let [inline, block] = Page.MARGINS.small;
  assert.ok(sheet().startsWith(Page.css({ ...Page.DEFAULTS, margins: "larger" })));
  assert.ok(sheet().includes(`@media (max-width:${Elsewhere.NARROW}px)`));
  assert.ok(sheet().endsWith(`{--editor-padding-inline:${inline}px!important;--editor-padding-block:${block}px!important}}`));
  Zotero.Prefs.set("noteExplorer.pageMargins", "large");
  assert.ok(sheet().includes("@media"));
  for (let margins of ["small", "medium"]) {
    Zotero.Prefs.set("noteExplorer.pageMargins", margins);
    assert.equal(sheet(), Page.css({ ...Page.DEFAULTS, margins }), margins);
  }
});

test("a setting that changes replaces the dress: one sheet at a time, the colours of the theme in force", () => {
  let { Zotero, Elsewhere, Page, editor } = setup({ pageTheme: "nord", pageElsewhere: true });
  let host = editor();
  Elsewhere.start();
  let first = host.frame.contentDocument.sheets[0];
  Zotero.Prefs.set("noteExplorer.pageTheme", "peach");
  let sheets = host.frame.contentDocument.sheets;
  assert.equal(sheets.length, 1);
  assert.notEqual(sheets[0], first);
  assert.equal(host.properties.get("color-scheme"), "light");
  assert.equal(host.properties.get("--color-background"), Page.palette(Page.theme("peach")).page);
  assert.equal(host.attributes.get("data-znx-page"), "light");
  // A typeface alone: the sheet stays, the colours go back to Zotero's.
  Zotero.Prefs.set("noteExplorer.pageFont", "Georgia");
  Zotero.Prefs.set("noteExplorer.pageTheme", "");
  assert.equal(host.frame.contentDocument.sheets.length, 1);
  assert.match(css(host.frame.contentDocument.sheets[0]), /Georgia/);
  assert.equal(host.properties.size, 0);
  // A setting of the explorer alone changes nothing here.
  let kept = host.frame.contentDocument.sheets[0];
  Zotero.Prefs.set("noteExplorer.pageToolbar", "selection");
  Zotero.Prefs.set("noteExplorer.pageFooter", false);
  assert.equal(host.frame.contentDocument.sheets[0], kept);
  assert.equal(Zotero.errors.length, 0);
});

test("an editor made later is dressed as its document is announced, whatever window it is in", () => {
  let { Zotero, Elsewhere, editor, announce } = setup({ pageTheme: "sepia", pageElsewhere: true });
  Elsewhere.start();
  // Not in any window's document yet when its frame loads.
  let host = editor({ shown: false });
  assert.deepEqual(host.frame.contentDocument.sheets, []);
  announce(host.frame.contentDocument);
  assert.equal(host.frame.contentDocument.sheets.length, 1);
  assert.equal(host.attributes.get("data-znx-page"), "light");
  // Announced twice, dressed once.
  announce(host.frame.contentDocument);
  assert.equal(host.frame.contentDocument.sheets.length, 1);
  // Another note in the same editor: a new document in the same frame.
  let old = host.frame.contentDocument, fresh = host.load();
  announce(fresh);
  assert.equal(fresh.sheets.length, 1);
  assert.equal(old.sheets.length, 0, "the document left behind is given back");
  assert.equal(host.attributes.get("data-znx-page"), "light");
  // Other documents are none of its business: another page, a frame outside a note editor.
  let page = editor({ shown: false }).load("resource://zotero/reader/reader.html");
  announce(page);
  assert.deepEqual(page.sheets, []);
  let stray = editor({ shown: false });
  stray.frame.closest = () => null;
  announce(stray.frame.contentDocument);
  assert.deepEqual(stray.frame.contentDocument.sheets, []);
  // The explorer's own, announced like the others.
  let own = editor({ own: true, shown: false });
  announce(own.frame.contentDocument);
  assert.deepEqual(own.frame.contentDocument.sheets, []);
  assert.equal(Zotero.errors.length, 0);
});

test("turned off, or the plugin stopping: every editor is given back, and nothing is listened to any more", () => {
  let { Zotero, scope, Elsewhere, editor, announce } = setup({ pageTheme: "nord", pageFont: "Georgia", pageElsewhere: true });
  let first = editor(), second = editor();
  Elsewhere.start();
  assert.equal(first.frame.contentDocument.sheets.length, 1);
  assert.equal(second.frame.contentDocument.sheets.length, 1);
  Zotero.Prefs.set("noteExplorer.pageElsewhere", false);
  for (let host of [first, second]) {
    assert.deepEqual(host.frame.contentDocument.sheets, []);
    assert.equal(host.properties.size, 0);
    assert.equal(host.attributes.size, 0);
  }
  // Off, a new editor is left alone; on again, all are dressed.
  let third = editor();
  announce(third.frame.contentDocument);
  assert.deepEqual(third.frame.contentDocument.sheets, []);
  Zotero.Prefs.set("noteExplorer.pageElsewhere", true);
  for (let host of [first, second, third]) assert.equal(host.frame.contentDocument.sheets.length, 1);
  let watchers = Zotero.Prefs.watchers.size;
  assert.ok(watchers >= 7, "the switch and the six settings are followed");
  Elsewhere.stop();
  for (let host of [first, second, third]) {
    assert.deepEqual(host.frame.contentDocument.sheets, []);
    assert.equal(host.properties.size, 0);
    assert.equal(host.attributes.size, 0);
  }
  assert.equal(scope.Services.obs.topics.has("document-element-inserted"), false);
  assert.equal(Zotero.Prefs.watchers.size, watchers - 7);
  // Stopped: a change of setting or a new document does nothing.
  Zotero.Prefs.set("noteExplorer.pageTheme", "peach");
  assert.deepEqual(first.frame.contentDocument.sheets, []);
  Elsewhere.stop();
  assert.equal(Zotero.errors.length, 0);
});

test("an editor whose frame is gone, or that refuses the sheet, stops nothing", () => {
  let { Zotero, Elsewhere, editor } = setup({ pageTheme: "nord", pageElsewhere: true });
  let gone = editor(), refusing = editor(), fine = editor();
  refusing.frame.contentDocument.defaultView.windowUtils.loadSheetUsingURIString = () => { throw new Error("refused"); };
  Elsewhere.start();
  assert.equal(fine.frame.contentDocument.sheets.length, 1, "the editors after the one that refused are dressed");
  assert.equal(Zotero.errors.length, 1, "the refusal is logged");
  assert.equal(refusing.properties.size, 0, "and the element is not coloured without its page");
  // The window of an editor closes: its document has no window left.
  gone.frame.contentDocument.defaultView = null;
  Zotero.Prefs.set("noteExplorer.pageTheme", "peach");
  assert.equal(fine.attributes.get("data-znx-page"), "light");
  Elsewhere.stop();
  assert.equal(fine.properties.size, 0);
  assert.equal(Zotero.errors.length, 2, "the editor that refuses is the only one heard of");
});
