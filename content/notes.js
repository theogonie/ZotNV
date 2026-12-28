/* SPDX-License-Identifier: AGPL-3.0-or-later */
// The script of the window the explorer lives in when it is taken out of its
// tab. The explorer is made by the plugin, which is only told here when the
// window is ready for it and when the window goes.
(function () {
  // What NoteExplorer.openWindow() (explorer.js) handed to the window: an
  // object with loaded() and unloading(). null in a window that anything
  // else opened, which then stays empty.
  let io = window.arguments?.[0]?.wrappedJSObject || null;
  window.addEventListener("load", () => {
    try { io?.loaded(window); }
    catch (error) { Zotero.logError(error); }
  }, { once: true });
  // While the window is still whole: the editor hands over what was being
  // written, and can only do so while its frame is there.
  window.addEventListener("unload", () => {
    try { io?.unloading(window); }
    catch (error) { Zotero.logError(error); }
  }, { once: true });
})();
