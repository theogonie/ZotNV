/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* global Zotero, Services, Cc, Ci */
// The entry points that Zotero calls in a plugin: startup() and shutdown()
// when the plugin starts and stops, onMainWindowLoad() and
// onMainWindowUnload() for each main window. This file loads the plugin's
// other scripts and gives every main window its explorer (explorer.js),
// which the window keeps as window.ZoteroNoteExplorer.

// What the plugin's scripts define (NoteExplorer, NoteSearch, NoteStore and
// the others), along with what they need of Zotero. null while the plugin is
// stopped: whatever was waiting then gives up.
var scope;
// What registering the address chrome://zotnv/ gave back, to take the address
// away with; null when Zotero refused it.
var chromeHandle = null;
// Zotero is quitting: the window the explorer was taken out into is closed
// with the others, and is to come back when Zotero next starts.
var quitObserver = { observe() { if (scope?.NoteExplorer) scope.NoteExplorer.quitting = true; } };

// Called by Zotero when the plugin starts: with Zotero, or when the plugin is
// installed, enabled or updated. id: the plugin's id; rootURI: the address of
// its files, ending with a slash; version: the one in manifest.json. The main
// windows open at that moment are given their explorer here, and the promise
// returned resolves once they have it.
async function startup({ id, rootURI, version }) {
  // The window the explorer can be taken out into is a window of Zotero, and
  // needs an address of the kind Zotero's own windows have. A Zotero that
  // will not give one keeps the explorer in its tab.
  try {
    chromeHandle = Cc["@mozilla.org/addons/addon-manager-startup;1"].getService(Ci.amIAddonManagerStartup)
      .registerChrome(Services.io.newURI(rootURI + "manifest.json"), [["content", "zotnv", "content/"]]);
  }
  catch (error) {
    chromeHandle = null;
    Zotero.logError(error);
  }
  // Each script defines one name in `scope`, where the others find it when
  // they run.
  scope = { Zotero, Services, rootURI, version };
  for (let file of ["strings.js", "search.js", "markdown.js", "store.js", "highlight.js", "page.js", "elsewhere.js", "panel.js", "explorer.js"]) {
    Services.scriptloader.loadSubScript(rootURI + file, scope);
  }
  // What an explorer made later, for the window of its own, needs to know.
  scope.NoteExplorer.home = { rootURI, version, windowed: !!chromeHandle };
  scope.NoteExplorer.quitting = false;
  Services.obs.addObserver(quitObserver, "quit-application-granted");
  // The page of the note for Zotero's other note editors, when the user asked for it.
  try { scope.NoteElsewhere.start(); }
  catch (error) { Zotero.logError(error); }
  // The plugin's pane in Zotero's settings, drawn from prefs.xhtml.
  // Zotero takes the pane away itself when the plugin stops.
  try {
    Zotero.PreferencePanes?.register({
      pluginID: id, src: rootURI + "prefs.xhtml", label: "ZotNV", image: "chrome://zotero/skin/20/universal/note.svg"
    });
  }
  catch (error) {
    Zotero.logError(error);
  }
  // Zotero announces the main windows that open from now on; those already
  // open are dealt with here.
  for (let window of Zotero.getMainWindows()) await onMainWindowLoad({ window });
}

// This Zotero lacks something the explorer is built on: say so, once, in
// place of failing in ways nobody could make sense of.
// lacking: the names of what is missing, as NoteExplorer.missing() gives
// them. The message is logged for each window, and shown in a dialog once.
function reportUnsupported(window, lacking) {
  let language = String(Zotero.locale || "en").slice(0, 2).toLowerCase();
  let strings = scope.NoteExplorerStrings[language] || scope.NoteExplorerStrings.en;
  let message = strings.unsupported.replace("{what}", lacking.join(", "));
  Zotero.logError(new Error(message));
  if (scope.reported) return;
  scope.reported = true;
  try { Services.prompt.alert(window, "ZotNV", message); }
  catch (error) { Zotero.logError(error); }
}

// A main window opened later is announced before it has drawn its tab bar,
// and a tab added then is left without content.
// Waits, ten seconds at most, for the tab bar to hold a first tab.
// "tab-bar-container" and the class "tab" are Zotero's own names. Returns
// false when the window closed meanwhile or no tab ever came; a Zotero
// without that element is not waited for.
async function tabBarReady(window) {
  for (let tries = 0; tries < 400; tries++) {
    if (window.closed) return false;
    let bar = window.document.getElementById("tab-bar-container");
    if (!bar || bar.querySelector(".tab")) return true;
    await Zotero.Promise.delay(25);
  }
  return false;
}

// Called by Zotero for each main window that opens, and by startup() for
// those already open: makes the window's explorer, once the window is ready
// for it. Everything is tested again after the waits, during which the
// plugin may have stopped, the window closed, or another call got there
// first. An explorer that fails to start is taken down again.
async function onMainWindowLoad({ window }) {
  // A promise of Zotero's, which resolves once its interface has loaded.
  await window.Zotero?.uiReadyPromise;
  if (!await tabBarReady(window)) return;
  if (!scope || window.closed || window.ZoteroNoteExplorer) return;
  let lacking = scope.NoteExplorer.missing(window);
  if (lacking.length) {
    reportUnsupported(window, lacking);
    return;
  }
  try {
    let controller = new scope.NoteExplorer(window, scope.rootURI, scope.version);
    window.ZoteroNoteExplorer = controller;
    controller.init();
  }
  catch (error) {
    Zotero.logError(error);
    try { window.ZoteroNoteExplorer?.destroy(); }
    catch (cleanupError) { Zotero.logError(cleanupError); }
    finally { delete window.ZoteroNoteExplorer; }
  }
}

// Called by Zotero when a main window closes. What the explorer added to the
// window is left there: it goes with the window.
function onMainWindowUnload({ window }) {
  window.ZoteroNoteExplorer?.destroy(true);
  delete window.ZoteroNoteExplorer;
}

// Called by Zotero when the plugin stops: disabled, removed, updated, or
// Zotero quitting (reason 2; data is not used). Except in that last case,
// undoes what startup() and the explorers did, in every window, so that
// nothing of this version is left for the next.
function shutdown(data, reason) {
  // Zotero is quitting: the windows are going away, and the session it saves
  // on the way out must still be filtered by the explorer.
  if (reason === 2 /* APP_SHUTDOWN */) return;
  try { Services.obs.removeObserver(quitObserver, "quit-application-granted"); }
  catch {}
  // Zotero's other note editors are given back as Zotero made them.
  try { scope?.NoteElsewhere?.stop(); }
  catch (error) { Zotero.logError(error); }
  // The window the explorer was taken out into goes with the plugin, and
  // comes back with it, as its tab does.
  try { scope?.NoteExplorer?.closeWindow(true); }
  catch (error) { Zotero.logError(error); }
  for (let window of Zotero.getMainWindows()) {
    window.ZoteroNoteExplorer?.destroy();
    delete window.ZoteroNoteExplorer;
  }
  // The scripts are let go of, and the address of the window with them.
  if (scope?.NoteExplorer) scope.NoteExplorer.home = null;
  scope = null;
  chromeHandle?.destruct();
  chromeHandle = null;
}

// Zotero calls these as well; there is nothing to do.
function install() {}
function uninstall() {}
