/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The panel that sets the page of the open note: its colours, its typeface,
 * the size of its text, the length of its lines, its margins, the space
 * between lines and between paragraphs, when the editor's toolbar shows, and
 * the tags and links under the note. It opens under the "Aa" button of the
 * explorer's bar, over the list and the note, and stays open while settings
 * are tried: the note follows each choice at once.
 *
 * There is one panel per tab, made by the explorer (explorer.js), which keeps
 * the settings and applies them. The panel only shows them and asks for
 * changes, through the explorer's setPage(), resetPage(), stepZoom() and
 * setZoom(); the explorer calls sync() whenever a setting changed, by
 * whatever means. What can be chosen comes from NotePage (page.js), the texts
 * from the explorer's t(), the look from explorer.css.
 *
 * The panel is made of HTML elements inside the explorer's own element, not
 * of a XUL <panel>: it is then drawn like the rest of the explorer, in a tab
 * as in a window of its own, and can be driven by the checks that run in a
 * Zotero without a window, where popups are not drawn. */
var NotePanel = class NotePanel {
  // The box the drawings of the segments are made in, in units of their own.
  static BOX = { width: 24, height: 16 };

  // A horizontal stroke, as path data: at that height, from one abscissa to
  // another, each rounded to a hundredth.
  static stroke(y, from, to) {
    let round = value => Math.round(value * 100) / 100;
    return `M${round(from)} ${round(y)}H${round(to)}`;
  }

  // What the segment of a choice shows, drawn in BOX: { path, page }. path
  // is the lines of text, as path data; page is true when the outline of a
  // sheet goes round them. null for a setting that has no drawing.
  //   width: three lines, longer from one choice to the next, as a column
  //     in the middle of the pane;
  //   margins: a sheet, and lines that keep further from its edges;
  //   line: three lines, further apart;
  //   paragraphs: two paragraphs of two lines, further apart.
  static drawing(name, value) {
    let { stroke } = NotePanel, middle = NotePanel.BOX.width / 2, centre = NotePanel.BOX.height / 2;
    let at = NotePage.CHOICES[name]?.indexOf(value) ?? -1;
    if (at < 0) return null;
    if (name === "width") {
      let half = [4, 6, 8.5, 11][at];
      return { path: [4, 8, 12].map(y => stroke(y, middle - half, middle + half)).join(""), page: false };
    }
    if (name === "margins") {
      // The sheet runs from 2.75 to 21.25: the lines stop short of it by so much.
      let inset = [1.75, 3.25, 5, 6.75][at];
      return { path: [5, 8, 11].map(y => stroke(y, 2.75 + inset, 21.25 - inset)).join(""), page: true };
    }
    if (name === "line") {
      let gap = [2.75, 3.75, 5, 6.25][at];
      return { path: [-1, 0, 1].map(step => stroke(centre + step * gap, 4, 20)).join(""), page: false };
    }
    if (name === "paragraphs") {
      // Within a paragraph the lines are 2.5 apart; the last line is short.
      let between = [3.25, 4.75, 6.5][at], top = centre - (5 + between) / 2;
      return {
        path: [[top, 20], [top + 2.5, 14], [top + 2.5 + between, 20], [top + 5 + between, 14]].map(([y, end]) => stroke(y, 4, end)).join(""),
        page: false
      };
    }
    return null;
  }

  // explorer: the NoteExplorer whose page is set. node is the panel itself
  // while it is open, null otherwise: it is made anew each time it opens, so
  // that it lists the typefaces the computer has at that moment.
  constructor(explorer) {
    this.explorer = explorer;
    this.node = null;
    // A click anywhere but in the panel or on its button closes it. The
    // listener is on the window's root, and catches clicks in the editor's
    // frame as well: its events come up through the window.
    this.onOutside = event => {
      let target = event.target;
      if (this.node?.contains(target) || this.explorer.pageButton?.contains(target)) return;
      this.close();
    };
  }

  // Whether the panel is open.
  get open() {
    return !!this.node;
  }

  // Opens the panel if it is closed, closes it if it is open. keyboard: see show().
  toggle(keyboard = true) {
    if (this.open) this.close();
    else this.show({ keyboard });
  }

  // Opens the panel under the bar, and puts the keyboard on the colours
  // chosen. Does nothing when it is open already.
  // keyboard: whether it was asked for with the keyboard, or by a means
  // that does not say (the menu). The ring that shows where the keyboard is
  // is then drawn at once; after a click of the mouse it waits for a key, as
  // everywhere else. Firefox must be told: left to itself it draws the ring
  // after any move made by a script, once a key has moved the keyboard in
  // the window.
  show({ keyboard = true } = {}) {
    let explorer = this.explorer;
    if (this.open || !explorer.tab) return;
    this.node = this.build();
    this.sync();
    explorer.body.append(this.node);
    explorer.pageButton.setAttribute("aria-expanded", "true");
    explorer.doc.documentElement.addEventListener("mousedown", this.onOutside, true);
    this.stops()[0]?.focus({ focusVisible: keyboard });
    this.reveal();
  }

  // Closes the panel. refocus: give the keyboard back to the button, as
  // after Escape. Does nothing when it is closed already.
  close(refocus = false) {
    if (!this.open) return;
    let explorer = this.explorer;
    explorer.doc.documentElement.removeEventListener("mousedown", this.onOutside, true);
    this.node.remove();
    this.node = this.groups = this.order = this.fontList = this.zoom = this.footer = this.elsewhere = this.reset = null;
    explorer.pageButton?.setAttribute("aria-expanded", "false");
    if (refocus) explorer.pageButton?.focus({ focusVisible: true });
  }

  // A text of the interface, by its key (see strings.js).
  t(key, values) {
    return this.explorer.t(key, values);
  }

  // An HTML element: see NoteExplorer.el().
  el(tag, attributes, children) {
    return this.explorer.el(tag, attributes, children);
  }

  // Makes the panel, top to bottom: the colours, the typefaces, the size of
  // the text, a row for each setting that has drawings, the toolbar, the
  // block under the note, and the way back to the defaults. Nothing is
  // marked as chosen yet: sync() does that.
  // groups: the radio groups, each named after its setting (data-setting).
  // order: what Tab stops at, in turn: a group, or a control.
  build() {
    this.groups = [];
    this.order = [];
    let title = (key, id) => this.el("div", { class: "znx-panel-title", id, text: this.t(key) });
    let section = (name, content) => this.el("div", { class: "znx-panel-section" }, [title("page." + name, "znx-panel-" + name), content]);

    // The themes: Zotero's own colours, then each theme as "Aa" in the colours
    // of its page, over a line in its accent. NotePage.ROW of them to a row.
    let tiles = this.group("theme", "znx-tiles", NotePage.CHOICES.theme.map(value => {
      let theme = NotePage.theme(value), name = this.t("page.theme." + (value || "none"));
      let tile = this.radio("theme", value, { class: "znx-tile", "aria-label": name, title: this.themeTitle(name, theme) }, ["Aa"]);
      // Zotero's own takes its look from the style sheet.
      if (theme) Object.assign(tile.style, { backgroundColor: theme.background, color: theme.foreground, borderBottomColor: theme.accent });
      return tile;
    }));
    // The name of the theme in force, beside the title: the tiles all read "Aa".
    this.themeName = this.el("div", { class: "znx-panel-value", "aria-hidden": "true" });

    // The typefaces: a list that scrolls, filled by fillFonts().
    this.fontList = this.group("font", "znx-fonts", []);
    this.fillFonts();

    // The size of the note's text: smaller, the size itself (which goes back
    // to the normal size), larger.
    let step = (direction, sign, key) => {
      let button = this.el("button", { class: "znx-step", type: "button", title: this.t(key), "aria-label": this.t(key) }, [sign]);
      button.addEventListener("click", () => this.explorer.stepZoom(direction, ["note"]));
      return button;
    };
    let value = this.el("button", { class: "znx-zoom-value", type: "button", title: this.t("page.zoom.reset") });
    value.addEventListener("click", () => this.explorer.setZoom("note", 100));
    this.zoom = { smaller: step(-1, "−", "page.zoom.smaller"), value, larger: step(1, "+", "page.zoom.larger") };
    this.order.push(this.zoom.smaller, value, this.zoom.larger);
    let stepper = this.el("div", { class: "znx-stepper", role: "group", "aria-labelledby": "znx-panel-zoom" }, [this.zoom.smaller, value, this.zoom.larger]);
    let rows = [this.el("div", { class: "znx-panel-row" }, [title("page.zoom", "znx-panel-zoom"), stepper])];

    // One row for each setting that has drawings: its name, then its choices.
    for (let name of ["width", "margins", "line", "paragraphs"]) {
      let segments = this.group(name, "znx-segments", NotePage.CHOICES[name].map(choice => {
        let label = this.t(`page.${name}.${choice}`);
        return this.radio(name, choice, { class: "znx-segment", "aria-label": label, title: label }, [this.picture(name, choice)]);
      }));
      rows.push(this.el("div", { class: "znx-panel-row" }, [title("page." + name, "znx-panel-" + name), segments]));
    }

    // The editor's toolbar: three words.
    let toolbar = this.group("toolbar", "znx-segments znx-words", NotePage.CHOICES.toolbar.map(choice =>
      this.radio("toolbar", choice, { class: "znx-segment" }, [this.t("page.toolbar." + choice)])));

    // The tags and links under the note.
    this.footer = this.el("input", { type: "checkbox", class: "znx-panel-box" });
    this.footer.addEventListener("change", () => this.explorer.setPage("footer", !!this.footer.checked));
    this.order.push(this.footer);
    let footer = this.el("label", { class: "znx-panel-check" }, [this.footer, this.el("span", { text: this.t("page.footer") })]);

    // The same page for Zotero's other note editors.
    this.elsewhere = this.el("input", { type: "checkbox", class: "znx-panel-box" });
    this.elsewhere.addEventListener("change", () => this.explorer.setElsewhere(!!this.elsewhere.checked));
    this.order.push(this.elsewhere);
    let elsewhere = this.el("label", { class: "znx-panel-check", title: this.t("page.elsewhere.title") },
      [this.elsewhere, this.el("span", { text: this.t("page.elsewhere") })]);

    this.reset = this.el("button", { class: "znx-panel-reset", type: "button" }, [this.t("page.reset")]);
    this.reset.addEventListener("click", () => this.explorer.resetPage());
    this.order.push(this.reset);

    // tabindex: a click on the panel itself, between two controls, keeps the keyboard in it.
    let node = this.el("div", { class: "znx-panel", role: "dialog", "aria-label": this.t("page"), tabindex: "-1" }, [
      this.el("div", { class: "znx-panel-section" }, [
        this.el("div", { class: "znx-panel-head" }, [title("page.theme", "znx-panel-theme"), this.themeName]), tiles
      ]),
      section("font", this.fontList), ...rows, section("toolbar", toolbar), footer, elsewhere,
      this.el("div", { class: "znx-panel-foot" }, [this.reset])
    ]);
    node.addEventListener("keydown", event => this.onKey(event));
    return node;
  }

  // A group of choices of which one holds: a setting of the page. The group
  // is named by the title that build() puts before it.
  group(name, className, radios) {
    let group = this.el("div", { class: className, role: "radiogroup", "data-setting": name, "aria-labelledby": "znx-panel-" + name }, radios);
    this.groups.push(group);
    this.order.push(group);
    return group;
  }

  // One choice of a setting: a button that sets it when clicked.
  radio(name, value, attributes, children) {
    let button = this.el("button", { type: "button", role: "radio", "data-value": value, "aria-checked": "false", tabindex: "-1", ...attributes }, children);
    button.addEventListener("click", () => this.explorer.setPage(name, value));
    return button;
  }

  // What a theme is called when the pointer rests on it: its name, and how
  // far apart its page and its text are. Zotero's own has only a name.
  themeTitle(name, theme) {
    if (!theme) return name;
    let ratio = Math.round(NotePage.contrast(theme.background, theme.foreground) * 10) / 10;
    let written;
    try { written = ratio.toLocaleString(Zotero.locale || undefined); }
    catch { written = String(ratio); }
    return this.t("page.theme.contrast", { name, ratio: written });
  }

  // The drawing of a choice (see drawing()), as an SVG element in the colour
  // of the text around it.
  picture(name, value) {
    let { width, height } = NotePanel.BOX, drawing = NotePanel.drawing(name, value);
    let make = (tag, attributes) => {
      let node = this.explorer.doc.createElementNS("http://www.w3.org/2000/svg", tag);
      for (let [key, text] of Object.entries(attributes)) node.setAttribute(key, text);
      return node;
    };
    let svg = make("svg", { class: "znx-drawing", viewBox: `0 0 ${width} ${height}`, width, height, "aria-hidden": "true" });
    // The sheet, fainter than the lines on it.
    if (drawing.page) svg.append(make("rect", { x: 2.75, y: 1.75, width: 18.5, height: 12.5, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-opacity": 0.45 }));
    svg.append(make("path", { d: drawing.path, fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round" }));
    return svg;
  }

  // Fills the list of typefaces: Zotero's own, the one in use when it is not
  // among those offered, then those the computer has, kind by kind, each
  // name in its own typeface. Called when the panel is made, and again when
  // a typeface that the list does not show comes into use.
  fillFonts() {
    let explorer = this.explorer, list = this.fontList;
    let choice = (value, label) => {
      let button = this.radio("font", value, { class: "znx-font" }, [this.el("span", { text: label })]);
      if (value) button.style.fontFamily = NotePage.stack(value);
      return button;
    };
    let rows = [choice("", this.t("page.font.none"))];
    let { groups, other } = NotePage.offered(explorer.families(), explorer.setting.font);
    // One typed in the settings, or no longer among the first of its kind.
    if (other) rows.push(choice(other, other));
    for (let { kind, names } of groups) {
      let label = this.t("page.font." + kind);
      rows.push(this.el("div", { class: "znx-font-group", role: "group", "aria-label": label }, [
        this.el("div", { class: "znx-font-kind", "aria-hidden": "true", text: label }), ...names.map(name => choice(name, name))
      ]));
    }
    list.replaceChildren(...rows);
  }

  // The choices of a group, in order.
  radios(group) {
    return [...group.querySelectorAll('[role="radio"]')];
  }

  // Marks what is in force: the choice of each setting, the size of the
  // text, the tick, and whether there is anything to reset. Called by the
  // explorer whenever a setting or the size changed, here or elsewhere.
  sync() {
    if (!this.open) return;
    let explorer = this.explorer, setting = explorer.setting, doc = explorer.doc;
    // A typeface the list does not show came into use: the list is made
    // again, and the keyboard stays in it if it was there.
    let font = NotePage.fold(setting.font);
    if (!this.radios(this.fontList).some(radio => NotePage.fold(radio.getAttribute("data-value")) === font)) {
      let inside = this.fontList.contains(doc.activeElement);
      this.fillFonts();
      if (inside) this.node.focus();
    }
    for (let group of this.groups) {
      let name = group.getAttribute("data-setting"), radios = this.radios(group);
      // Typefaces are compared as NotePage compares them: whatever the case.
      let same = value => (name === "font" ? NotePage.fold(value) === font : value === setting[name]);
      for (let radio of radios) {
        let checked = same(radio.getAttribute("data-value"));
        radio.setAttribute("aria-checked", String(checked));
        // Tab goes to the choice in force, the arrows to the others.
        radio.setAttribute("tabindex", checked ? "0" : "-1");
      }
    }
    this.themeName.textContent = this.t("page.theme." + (setting.theme || "none"));
    let size = explorer.zoom.note, limits = explorer.constructor.ZOOM;
    this.zoom.value.textContent = this.t("page.zoom.value", { n: size });
    this.enable(this.zoom.smaller, size > limits.min);
    this.enable(this.zoom.larger, size < limits.max);
    this.footer.checked = setting.footer;
    this.elsewhere.checked = explorer.elsewhere;
    this.enable(this.reset, NotePage.changed(setting));
  }

  // Makes a button usable or not. One that has the keyboard and stops being
  // usable hands it to the panel: a disabled button hears no key.
  enable(button, enabled) {
    if (!enabled && this.explorer.doc.activeElement === button) this.node.focus();
    button.disabled = !enabled;
  }

  // What Tab stops at, in order: the choice in force of each group, and the
  // other controls that can be used.
  stops() {
    return this.order.map(part => (part.getAttribute("role") === "radiogroup"
      ? this.radios(part).find(radio => radio.getAttribute("tabindex") === "0") ?? this.radios(part)[0]
      : part)).filter(part => part && !part.disabled);
  }

  // Brings the typeface in force into view in its list.
  reveal() {
    let chosen = this.radios(this.fontList).find(radio => radio.getAttribute("aria-checked") === "true");
    chosen?.scrollIntoView?.({ block: "nearest" });
  }

  // Keys in the panel. Tab and Shift-Tab go from one control to the next
  // and round again, without leaving the panel; within a group the arrows,
  // Home and End move to another choice, which is chosen at once, as radio
  // buttons do. Escape is the explorer's (see NoteExplorer.onRootKeyCapture()).
  onKey(event) {
    let target = event.target, key = event.key;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (key === "Tab") {
      let stops = this.stops();
      if (!stops.length) return;
      // From a choice that is not the one in force, as after a click: its group's place.
      let group = target?.closest?.('[role="radiogroup"]');
      let at = stops.findIndex(stop => stop === target || (group && group.contains(stop)));
      let next = at < 0 ? (event.shiftKey ? stops.length - 1 : 0) : (at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
      handled();
      // Moved by a key: the ring is drawn (see show()).
      stops[next].focus({ focusVisible: true });
      return;
    }
    if (event.shiftKey || target?.getAttribute?.("role") !== "radio") return;
    let group = target.closest('[role="radiogroup"]'), radios = this.radios(group), at = radios.indexOf(target);
    // Where text runs from right to left, so do the rows.
    let [back, forth] = Zotero.rtl ? ["ArrowRight", "ArrowLeft"] : ["ArrowLeft", "ArrowRight"];
    // The themes stand in rows: up and down move by a row, and stop at the first and the last.
    let row = group.getAttribute("data-setting") === "theme" ? NotePage.ROW : 1;
    let next = key === forth ? at + 1 : key === back ? at - 1
      : key === "ArrowDown" ? at + row : key === "ArrowUp" ? at - row
        : key === "Home" ? 0 : key === "End" ? radios.length - 1 : null;
    if (next === null) return;
    handled();
    if (row > 1 && (key === "ArrowDown" || key === "ArrowUp") && (next < 0 || next >= radios.length)) return;
    let radio = radios[(next + radios.length) % radios.length];
    this.explorer.setPage(group.getAttribute("data-setting"), radio.getAttribute("data-value"));
    radio.focus({ focusVisible: true });
    radio.scrollIntoView?.({ block: "nearest" });
  }
};
