<img src="icons/icon.svg" width="96" height="96" align="right" alt="ZotNV's logo: a magnifying glass over lines of writing">

# ZotNV

*Formerly "Note Explorer": only the name changes (NV as in Notational Velocity). The plugin updates itself and keeps its settings.*

[Français](README.md) · **English**

A note explorer inside Zotero, in the manner of Notational Velocity and nvALT: one field to search and to create, a list filtered at every keystroke, and Zotero's own note editor beside it.

![Animated demonstration: typing "carnet" narrows the list and opens the note; "carnet phare" then ↓ opens a note with its links; "#" offers the tags and Tab writes the first one; an unknown title followed by ↵ creates a note](docs/images/demo.gif)

The captures on this page show fictional notes in a test Zotero profile, with Zotero running in French. The interface is in English when Zotero runs in any other language than French.

## Install

Zotero 10 or Zotero 11 is required.

1. Download the `.xpi` file of the latest version from the repository's [Releases](https://github.com/theogonie/ZotNV/releases) page, or build it (see [Development](#development)).
2. In Zotero: **Tools → Plugins**, gear menu, **Install Plugin From File…**, then choose the file.

Open the explorer with **Tools → Note Explorer**, with the note-shaped button at the right of the tab bar, or with ⇧⌘E (Ctrl+Shift+E on Windows and Linux).

**Updates.** The plugin tells Zotero where the latest version published on GitHub is: Zotero then offers new versions by itself, as it does for its other plugins.

**Installing a new version by hand.** Install the new file over the old one, without clicking **Remove** first. In Zotero 10.0.11, removing a plugin and then installing it again in the same Plugins window makes it disappear at the next restart: the removal stays pending, and Zotero applies it to the version just installed. After a **Remove**, click **Undo** or close the Plugins window before installing.

If a future Zotero no longer provides what the explorer is built on, the plugin says so in a message at startup instead of opening half-working.

## Use

The explorer is a "Notes" tab. It lists the standalone notes of the library, that is, those attached to no item; attached notes are added on request (see [What the list covers](#what-the-list-covers)). Notes in the trash are not listed.

Everything starts from the field at the top:

- **Search**: at every keystroke the list narrows to the notes that hold all the words typed, in their title, text or tags. Matches are highlighted in the list and in the open note.
- **Open**: if a title starts with the text typed, that note is selected and shown. ↵ puts the caret in its text.
- **Create**: if no note is selected, ↵ creates a note whose title is the text typed, and puts the caret below it.

![The Notes tab: searching for "note" narrows the list to five notes, one of them pinned; the matches are highlighted in the list and in the open note](docs/images/explorer.png)

The note shown can be edited in place; it is Zotero's usual editor, with its tags and related items, and it saves by itself. A note being edited stays in the list even when it no longer matches the search.

### Search

| Typed | Result |
| --- | --- |
| `carnet bord` | notes holding both words, wherever they are |
| `"carnet de bord"` | notes holding the exact phrase |
| `oeuvre`, `eckmuhl`, `l'ete` | also find "œuvre", "Eckmühl", "l’été": case, accents and typography are ignored |
| `carnet -brouillon` | notes holding "carnet" but not "brouillon" |
| `marées \| phare`, `marées OR phare` | notes holding either word |
| `#lecture` | notes with a tag that contains "lecture" |
| `-#lecture` | notes without such a tag |
| `#"à lire"`, `-"mer calme"` | quotation marks also serve for a tag or an exclusion of several words |
| `>2026-11`, `<2026-12-15`, `=2025` | notes dated since November 2026, before 15 December 2026, in the year 2025 |
| `>7d`, `<2w` | notes dated in the last 7 days; notes older than 2 weeks |

A word is found even inside another: `lecture` finds "relecture", and `#lect` finds the tag "relecture". Notes whose title matches come before those where only the text matches.

![The search "#lecture carnet | marées" keeps only the notes tagged "lecture" that hold "carnet" or "marées"](docs/images/explorer-filtres.png)

Details:

- **Or**: `|` goes between two words, with or without spaces; `OR` and `OU` are written in capitals. `carnet marées | phare` looks for "carnet" with "marées" or "phare".
- **Dates**: the date compared is the one the list shows, the date modified, or the date created when the list is sorted by date created. Durations are written with `d` (days), `w` (weeks), `m` (months of 30 days) or `y` (years); the French `j`, `s` and `a` are accepted too.
- **Signs**: `-` and `#` only count at the start of a word: `sous-titre` and `C#` are searched as written. Between quotation marks everything is taken literally: `"-5 %"` looks for that text. A `#` or a `-` alone at the end of the text filters nothing yet.
- **Creation**: filters are not part of the title of a note created with ↵. `#lecture Marées` creates the note "Marées", and gives it the tag "lecture" if a tag of that exact name already exists.

**Tags offered.** As soon as a `#` is typed, the most used tags appear under the field, then those that contain the letters typed. Tab writes the first one, a click writes the one chosen.

![After "carnet #", six tags are offered under the field; the first carries the sign of the Tab key](docs/images/explorer-marqueurs.png)

**Close spellings.** When nothing matches the text as written, the explorer looks for neighbouring words: one letter too many, missing or changed, or two letters swapped. The counter then reads "≈ 2 of 17" and no note is opened by itself. One slip is forgiven in a word of 5 to 8 letters, two beyond that; the first letter must be right, and words of fewer than 5 letters are not concerned. In a very large library (more than 8 million characters of notes), only titles are compared this way. This can be switched off in the preferences.

!["bibliotheqes", misspelt, still finds two notes holding "bibliothèque"](docs/images/explorer-orthographe.png)

### What the list covers

The ⋯ button at the right of the field sets what the list holds:

- **Include Notes Attached to Documents**: child notes join the list, with the title of their item after an arrow ↳. Searching for the item's title finds its notes.
- **Library**: one library at a time, or **All Libraries** together. A read-only group library can be read, not changed.
- **Collection**: limits the list to the notes of a collection, of its subcollections and of the items filed there. This choice is only offered for a single library.

A note created with ↵ is filed in the collection chosen, in the library chosen last.

![The notes of the collection "Voyages": two notes attached to the item "Atlas des Pyrénées" and two standalone notes](docs/images/explorer-notes-rattachees.png)

### Several notes at once

⌘-click (Ctrl-click) adds a note to the selection or takes it out, Shift-click selects up to the note clicked. With the keyboard, in the list: Shift+↑ or ↓ extends the selection, ⌘A selects everything. The right-click menu then offers, for all the selected notes, to pin, copy as Markdown, export, convert Markdown or move to the trash; ⌫ moves them to the trash after a single confirmation. A note that the list no longer shows after a new search leaves the selection: nothing is pinned, exported, converted or moved to the trash that is not in sight.

![Four notes selected in the list; on the right, a reminder of the actions offered by a right click](docs/images/explorer-selection.png)

### Links between notes

Writing `[[Title of a note]]` in a note makes it a link, shown in blue. ⌘-click (Ctrl-click) on the link searches for that title: the note opens if it exists, otherwise ↵ creates it. From the right-click menu of a note, **Copy [[Link]] to This Note** prepares the link to paste elsewhere, and **Notes Linking Here** lists the notes that mention it.

![The note "Sommaire" open: three links between double brackets in blue, and the searched words highlighted in the text](docs/images/explorer-liens.png)

!["Notes Linking Here" for "Carnet de bord": two notes mention it, one of them attached to an item](docs/images/explorer-renvois.png)

Links and highlights are display only: nothing is added to the content of the note.

### Shortcuts

| Key | Action |
| --- | --- |
| ⇧⌘E | open the explorer or come back to it |
| ⌘L | go to the search field, from the list as from the editor |
| ↑ ↓ | move through the list without leaving the field |
| ↵ | edit the selected note, or create the note |
| Tab | write the tag offered; otherwise go from the field to the editor, when a note is selected |
| Esc | from the editor: back to the field; in the field: clear the search |
| Shift+↑ Shift+↓, ⌘A | in the list: extend the selection, select everything |
| Delete or ⌫ | in the list: move the selection to the trash, after confirmation |
| ⌘-click on `[[…]]` | follow a link to another note |
| ⌘ + wheel | enlarge or reduce the text under the pointer |
| ⌘+ ⌘− | enlarge or reduce the text of the list and of the note together |
| ⌘0 | restore the normal text size |

On Windows and Linux, Ctrl replaces ⌘.

### Text size

⌘ (or Ctrl) with the wheel, or a pinch on a trackpad, changes the size of the text under the pointer: that of the list and search field, or that of the note. The two sizes are independent and remembered.

With the keyboard, ⌘+ and ⌘− change both sizes at once, by 10% at each press, while the Notes tab is shown. ⌘0, or "Reset Text Size" in the ⋯ menu, restores the normal size.

The "Note Page" panel (see below) has a "Text Size" row for the text of the note alone: − and +, by the same step as the keyboard, and between them the size, on which a click goes back to 100%.

![Enlarged text: the list at 120% and the note at 150%](docs/images/explorer-zoom.png)

This setting belongs to the explorer: the note font size chosen in Zotero does not change.

### Note page

The **Aa** button, at the right of the search field, opens the "Note Page" panel: it sets the page the note is read and written on. Each choice applies at once and the panel stays open, so that several can be tried with the note in sight. It closes with Esc, with a click outside it or with a second click on the button. The ⋯ menu leads to it as well, through "Note Page…".

![The "Note Page" panel, open over a note in the Sepia theme: theme, typeface, text size, line length, margins, line spacing, paragraphs, formatting toolbar](docs/images/explorer-panneau.png)

From top to bottom, the panel shows:

- **Theme**: twenty-eight "Aa" tiles in four rows, each in the colours of its theme and underlined with its accent: Zotero's own and the light themes in the first two, the dark themes in the other two. The one in force is ringed, and its name is written beside the title. The pointer resting on a tile gives its name and its contrast;
- **Typeface**: a list that scrolls, each name written in its own typeface;
- **Text Size**: − and +, and the size between them;
- **Line Length**, **Margins**, **Line Spacing**, **Paragraphs**: a row of small drawings for each setting, from the tightest to the widest. The pointer resting on a drawing gives its name;
- **Formatting Toolbar**: Always, On Selection, Hidden;
- the **Tags and Links Under the Note** tick box;
- the **Also for Zotero's Other Notes** tick box;
- **Reset the Page**, which returns to the starting values.

With the keyboard, Tab goes from one setting to the next and the arrows change the choice within a row; among the themes, ↓ and ↑ also go from one row to the next.

| Setting | Choices (in bold, the one you start with) | Without the plugin, Zotero gives |
| --- | --- | --- |
| Theme | **Zotero's Own**, or one of the twenty-seven themes described below | its colours |
| Typeface | **Zotero's Own**, or a reading typeface installed on the computer | its typeface |
| Line Length | Short (about 57 characters), **Medium** (about 70), Long (about 88), Whole Width | the whole width |
| Margins | Small, **Medium**, Large, Very Large | medium |
| Line Spacing | Tight (1.35), **Normal** (1.5), Open (1.7), Very Open (1.9) | normal |
| Paragraphs | Close Together, **Normal**, Spaced Out | normal |
| Formatting Toolbar | **Always**, On Selection, Hidden | always shown |
| Tags and Links Under the Note | **shown**, or hidden | shown |
| Also for Zotero's Other Notes | ticked, or **unticked** | its own page |

Only one starting value departs from Zotero: lines are of medium length, in a column in the middle of the pane, instead of running across its whole width. Typographers hold 45 to 75 characters a line to be comfortable, and 66 the ideal (R. Bringhurst, *The Elements of Typographic Style*). "Whole Width" gives Zotero's page back; "Reset the Page" returns to the starting values.

![The same note in the Paper theme, with medium lines and open line spacing](docs/images/explorer-page.png)

**Themes.** A theme colours the whole explorer, not the page of the note alone: the list of notes, the search field, the editor's formatting toolbar, the block of tags and links under the note and the panel itself take its colours (since version 0.7.0; before, the list and the bars kept Zotero's grey beside a coloured page). Twenty-seven themes are offered, thirteen light and fourteen dark; "Zotero's Own" gives the explorer back Zotero's colours.

![Eight of the themes. On the left: Paper, Sepia, Solarized Light, Blush. On the right: Nord, Dracula, Amber, Forest](docs/images/explorer-themes.png)

A theme is three colours: the background of the page, the text and an accent. ZotNV makes the others from them:

- the list and the bars are a tone close to the page, slightly stronger, or the colour the original palette means for its side panes;
- the selected note and the links take the accent, brought toward the colour of the text where needed for a link to be read on the page (a contrast of at least 4.5 to 1);
- the dates, the excerpts and the buttons are written in the colour of the text blended into the background, never under 4.5 to 1;
- the bar of a quotation and the highlight of the words looked for are described below.

In every theme the text has a contrast of at least 7 to 1 on the page, which the accessibility guidelines ask for their strictest level, and of at least 6.5 to 1 on the list. The six pages of earlier versions (Paper, Cream, Peach, Grey, Night, Warm Night) keep their colours, those [ZotEpub](https://github.com/theogonie/ZotEpub) offers for books: a setting already made therefore stays in force, and now reaches the list.

| Theme | Background | Text | Accent | Contrast | Where it comes from |
| --- | --- | --- | --- | --- | --- |
| White | `#FFFFFF` | `#1A1A1A` | `#4072E5` | 17.4 | Zotero's white, under slightly softened text; the accent is Zotero's blue |
| Paper | `#FAF4E8` | `#121212` | `#A8502A` | 17.1 | the "sepia" of Readium CSS; a light background that is not white, as the British Dyslexia Association advises |
| Sepia | `#F4ECD8` | `#5B4636` | `#8A5A2B` | 7.5 | the sepia of Firefox's reader view |
| Cream | `#FAFAC8` | `#000000` | `#7A6A00` | 19.6 | the pair read with the shortest fixations by dyslexic readers (Rello and Baeza-Yates, 2012) |
| Peach | `#EDD1B0` | `#000000` | `#9A4A1F` | 14.3 | the background read fastest, out of ten (Rello and Bigham, 2017) |
| Grey | `#D7D7DB` | `#15141A` | `#4A5A8C` | 12.8 | the grey of Firefox's reader view |
| Sage | `#E8EFE3` | `#1D2A1E` | `#3F7A4E` | 12.8 | ZotNV's own: a paper tinted with green |
| Blush | `#F7E9EA` | `#2D1F23` | `#B4476A` | 13.4 | ZotNV's own: a pale pink |
| Dawn | `#FAF4ED` | `#4B4768` | `#286983` | 8 | Rosé Pine Dawn, with darker text for the contrast |
| Solarized Light | `#FDF6E3` | `#073642` | `#268BD2` | 12.1 | Solarized Light, with darker text (the palette's "base02") |
| Gruvbox Light | `#FBF1C7` | `#3C3836` | `#AF3A03` | 10.2 | Gruvbox, in its light version |
| Nord Light | `#ECEFF4` | `#2E3440` | `#5E81AC` | 10.8 | Nord: the "Snow Storm" tones as background, "Polar Night" as text |
| Latte | `#EFF1F5` | `#4C4F69` | `#8839EF` | 7.1 | Catppuccin Latte |
| ***Dark themes*** | | | | | |
| Night | `#121212` | `#E0E0E0` | `#8AB4F8` | 14.2 | the colours of Material Design's dark theme |
| Black | `#000000` | `#D4D4D4` | `#0A84FF` | 14.2 | ZotNV's own: a pure black, for OLED screens |
| Slate | `#282C34` | `#D7DAE0` | `#61AFEF` | 10 | One Dark, the theme of the Atom editor, with lighter text |
| Coffee | `#2A211C` | `#E8D8C3` | `#D19A66` | 11.3 | ZotNV's own: a dark brown under cream text |
| Amber | `#1B1610` | `#F5C987` | `#FFB000` | 11.6 | ZotNV's own: the amber of old monochrome screens |
| Warm Night | `#282828` | `#EBDBB2` | `#FABD2F` | 10.7 | Gruvbox, in its dark version |
| Plum | `#2B1F2E` | `#EADFEA` | `#D48CB3` | 12.1 | ZotNV's own: a dark plum |
| Nord | `#2E3440` | `#D8DEE9` | `#88C0D0` | 9.2 | Nord |
| Solarized Dark | `#002B36` | `#EEE8D5` | `#2AA198` | 12.3 | Solarized Dark, with lighter text (the palette's "base2") |
| Dracula | `#282A36` | `#F8F8F2` | `#BD93F9` | 13.4 | Dracula |
| Tokyo Night | `#1A1B26` | `#C0CAF5` | `#7AA2F7` | 10.6 | Tokyo Night |
| Mocha | `#1E1E2E` | `#CDD6F4` | `#CBA6F7` | 11.3 | Catppuccin Mocha |
| Rosé Pine | `#191724` | `#E0DEF4` | `#EBBCBA` | 13.4 | Rosé Pine |
| Forest | `#2D353B` | `#D3C6AA` | `#A7C080` | 7.4 | Everforest, in its dark version |

The Solarized (Ethan Schoonover), Gruvbox (Pavel Pertsev), Nord (Arctic Ice Studio and Sven Greb), Dracula (Zeno Rocha and the Dracula team), Catppuccin, Rosé Pine, Tokyo Night (enkia), Everforest (sainnhe) and One Dark (GitHub) palettes are published by their authors under the MIT licence. ZotNV takes colours from them and nothing else, sometimes adjusted for contrast as the table says; it is not affiliated with any of these projects.

![The Nord theme: the list, the bars, the page and the block under the note in the same tones](docs/images/explorer-theme-nord.png)

**Quotations and words looked for.** In a theme, the bar of a quotation and the highlight of the words looked for are made from its colours.

- Zotero's bar is light blue (`#ADD8E6`): almost invisible on a light page (a contrast of 1.04 to 1 on Peach, 1.4 on Paper), very bright on a dark one (12 to 1 on Night). ZotNV draws it in the theme's accent, darkened or lightened where needed to reach 3 to 1, which the accessibility guidelines ask of a drawing that carries a meaning.
- The words looked for are highlighted in an orange blended into the background: it stands out from the page without punching a hole in it, and the text stays easy to read on it (a contrast of at least 5 to 1 on the light themes, of at least 4.5 to 1 on the dark ones). In the list, the words looked for carry the same orange.

With "Zotero's Own", the bar and the highlight stay as they were. The highlighting you put in a note yourself with Zotero's tool is not changed: it is part of the note, and its colour, half transparent, already blends with that of the page.

From one note to the next, nothing blinks. Zotero rebuilds its editor each time the note changes, and for that instant it draws nothing: so the previous note stays on the screen until the next one is drawn (since version 0.6.0; before that the pane went empty for an instant). Behind it, the editor's background is the page's, and not white.

**Typeface.** Besides Zotero's own, the panel offers the reading typefaces the computer has, sorted by kind: with serifs, without serifs, easier to make out, of a single width. Each name is written in its own typeface.

- The plugin ships no typeface. It starts from a selection of typefaces suited to reading and writing on a screen: those [ZotEpub](https://github.com/theogonie/ZotEpub) provides for books (Literata, Source Serif 4, Atkinson Hyperlegible Next, Luciole…), others often installed on purpose, then those macOS, Windows and Linux bring (Georgia, Palatino, Charter, Menlo…). Only those the computer has are shown, ten of a kind at most.
- Another typeface can be named in the preference `extensions.zotero.noteExplorer.pageFont`; the panel then shows it apart, at the head of the list.
- The title, lists, quotations and tables of the note take it; a passage of code keeps the editor's monospaced typeface.

**Tags and Links Under the Note.** Unticked, this box removes the block Zotero puts under the note (tags, libraries and collections, related), and the note takes the whole height of the pane. Nothing is taken off the note: its tags come back when the box is ticked again, and stay visible in Zotero's library.

![A note in a typeface with serifs, in the Paper theme, without the block of tags and links](docs/images/explorer-page-police.png)

**Formatting Toolbar.** The toolbar Zotero's editor puts above the note (styles, colours, links, search) is shown in one of three ways:

- **Always**: as in Zotero.
- **On Selection**: the toolbar takes no room any more. It appears over the top of the note as soon as text is selected in it, and fades away when none is. It also stays while the pointer is on it, while the keyboard is in it or while one of its menus is open. The top of the page keeps the height of the toolbar, whatever the margins: the first line is therefore never covered. Further down a long note, the toolbar covers the top of the text in view for as long as the selection lasts.
- **Hidden**: the toolbar is not displayed, and the note takes its room.

Without the toolbar, Zotero's shortcuts work as before: ⌘B for bold, ⌘I for italics, ⌘F to search in the note, whose search bar then opens at the top of the note.

![A note without the formatting toolbar: the text starts at the top of the pane](docs/images/explorer-sans-barre.png)

**Also for Zotero's Other Notes.** Ticked, this box gives the same page to the notes Zotero shows itself, outside the explorer: the note of the right-hand pane in the library, a note open in a tab or a window of its own, a note pinned beside a document being read. It is unticked to start with.

- **What applies**: the theme, the typeface, the line length, the margins, the line spacing and the space between paragraphs. The theme colours the page, the formatting toolbar and the block of tags under the note; the rest of the window keeps Zotero's colours.
- **What stays the explorer's own**: whether the formatting toolbar and the block under the note are shown, and the size of the text. Elsewhere Zotero shows them as usual.
- **In a narrow pane** (less than 560 px wide), the Large and Larger margins give way to the small ones, so that a line is not reduced to a few words.
- **At once, and nothing kept**: a setting changed in the panel applies to every open note. With the box unticked, or the plugin disabled or removed, these notes are back on Zotero's page.
- "Reset the Page" leaves this box alone.

![A note open in a Zotero tab of its own, in the Sepia theme and the Palatino typeface chosen in ZotNV](docs/images/explorer-ailleurs.png)

![The same note in the right-hand pane of the library: the page, the formatting toolbar and the block of tags take the theme, the rest of the window keeps Zotero's colours](docs/images/explorer-ailleurs-volet.png)

Without this box, the settings of the page only hold for the note open in the explorer. In every case the content of notes does not change: nothing is written in the note.

**Width of the column.** The line length is counted in times the size of the text (26, 31 and 40), not in characters of the typeface: the column therefore keeps the same width from one typeface to another (434 px with medium lines, for a text of 14 px), and widens to match when the text is made larger. Reading typefaces fit about the same number of characters in it; a fixed-width typeface such as Menlo fits a quarter fewer.

The panel takes the colours of the theme chosen; with none, it follows Zotero's theme, light or dark.

![The "Note Page" panel in the Dracula theme](docs/images/explorer-panneau-sombre.png)

### Display options

The ⋯ button also offers:

- sorting by date modified, by date created or by title;
- the layout, list on the left or list on top;
- "Note Page…", which opens the same panel as the Aa button: theme, typeface, text size, line length, margins, spacing, formatting toolbar, and the block of tags and links under the note (see [Note page](#note-page));
- "Show Note Previews": unticked, the list shows only titles and dates, like nvALT's sidebar. The search still covers the text;
- "Show Dates": unticked, the list shows no date. With the previews hidden as well, only the titles are left;
- "Move to a Window of Its Own" (see [A window of its own](#a-window-of-its-own));
- "Export Listed Notes as Markdown…" (see [Export](#export-to-markdown-files)).

The divider between the list and the editor can be dragged.

![A list of titles only, previews hidden, with two pinned notes at the top](docs/images/explorer-titres.png)

![Titles alone, with neither previews nor dates, in the Paper theme](docs/images/explorer-sans-dates.png)

!["List on top" layout](docs/images/explorer-liste-en-haut.png)

With no theme chosen in the panel, the explorer follows Zotero's light or dark theme.

![The explorer in the dark theme](docs/images/explorer-sombre.png)

### A window of its own

The ⋯ menu → "Move to a Window of Its Own" takes the explorer out of its tab into a window of Zotero of its own, to put on another screen or beside the library. "Move Back into a Tab", at the same place in the menu, does the reverse.

![The explorer in its window, in the Peach theme: the search for "phare" highlights its words in the page's colour, and the bar of the quotation takes the theme's accent](docs/images/explorer-fenetre.png)

- **What comes along**: the search under way, the note open, and what had just been typed in it, saved before the move. The settings are the same on both sides.
- **One window only**: the explorer is either in its tab or in its window. While the window exists, the button of the tab bar, the entry of the Tools menu and the shortcut bring it forward instead of opening a tab.
- **Closing**: closed by you, it does not come back, and the explorer then opens as a tab again. Open when Zotero quits, it comes back at the next start, at the size and place you left it.
- **Library**: "Show in Library" selects the note in Zotero's main window and brings that window forward.

If Zotero's main window is closed, "Move Back into a Tab" does nothing: there is no tab bar to go back to.

### Right click on a note

- **Show in Library**, **Edit in a Separate Window**, **Move to Trash…**
- **Pin to Top**: the note stays at the top of the list whatever the order, with a pin before its title. In a search it comes before the notes of the same rank, without overtaking those whose title matches better. "Unpin" puts it back in its place.
- **Copy [[Link]] to This Note**, **Notes Linking Here**: see [Links between notes](#links-between-notes).
- **Copy as Markdown**: copies the note to the clipboard, its formatting translated into Markdown (headings, bold, italics, lists, quotes, tables, links, code). A note already written in Markdown is copied as it was typed.
- **Export as Markdown Files…**: see [Export](#export-to-markdown-files).
- **Convert Markdown to Formatted Text**: for a note written in raw Markdown, replaces the signs with Zotero's formatting. See below.

### Preferences

The **ZotNV** pane of Zotero's settings gathers the lasting settings. Each applies at once, without a restart.

![The ZotNV pane of Zotero's settings](docs/images/preferences.png)

- **What the list shows**: attached notes, all libraries (the same choices as in the ⋯ menu).
- **Search**: close spellings, highlighting of the searched words in the open note.
- **Pinned notes**: by default, pins are stored on this computer. With a tag named there, for example `pinned`, pinning a note gives it that tag: pins then follow Zotero's sync, and every note with that tag is pinned. The note's date modified is not changed.
- **Markdown**: conversion of images (see below).
- **Keyboard**: the letter of the shortcut that opens the explorer. Zotero keeps A, C, F, G, I, K, L, N, O, R, S, X, Y and Z for itself with Shift and ⌘; another letter, such as J, works.

### Notes written in Markdown

Zotero's editor does not interpret Markdown: a note typed with `#`, `**` and `-` is shown as it is. "Convert Markdown to Formatted Text" transforms it once and for all, for one note or for all the selected notes:

| Markdown | Becomes |
| --- | --- |
| `# Heading` to `###### Heading` | headings of level 1 to 6 |
| `**bold**`, `*italic*`, `~~struck~~`, `` `code` `` | bold, italic, strikethrough, code |
| `[text](https://…)`, a bare address | link |
| `- item`, `1. item`, with indents | bulleted and numbered lists, at several levels |
| `- [ ] to do`, `- [x] done` | list items preceded by ☐ or ☑ |
| `> quote` | block quote |
| lines between two ```` ``` ```` | code block |
| lines `\| A \| B \|` with their `\| --- \| --- \|` line | table |
| `---` | horizontal rule |
| `![text](https://…)` | image, if the option is ticked in the preferences |

| Before | After |
| --- | --- |
| ![A note typed in Markdown: hashes, asterisks, dashes and vertical bars shown as they are](docs/images/markdown-avant.png) | ![The same note after conversion: headings, bold, a two-level list, a quote and a table](docs/images/markdown-apres.png) |

Only paragraphs of plain text are converted; what is already formatted, citations of items and formulas are left alone, and a note without Markdown stays unchanged.

**Images.** By default, `![text](address)` stays as it is. With the option "Also convert ![text](https://…) into images", each JPEG or PNG image is downloaded from its address and a copy is kept in the note, as when pasting into Zotero. An image that does not answer, or of another format, stays written in Markdown.

**Undo.** As long as the note has not been changed since, the same command becomes **Undo Markdown Conversion** and gives the original text back, even after Zotero has been restarted. The last 40 conversions are kept this way, in the file `note-explorer-conversions.json` of the Zotero profile.

### Export to Markdown files

"Export as Markdown Files…" (right click, for the selection) and "Export Listed Notes as Markdown…" (⋯ menu, for the whole list shown) write one `.md` file per note in the folder chosen. Each file is named after the note's title, without the characters a file name cannot hold, and carries the note's date modified. An existing file is never replaced: the new one gets a number (`Carnet de bord 2.md`). A note that cannot be written does not stop the others: the message then says how many were.

## Limits

- The search covers the text of notes, their tags and the title of their item; the content of images and of inserted annotations is not searched.
- Highlighting in the open note is given up for a note of more than 600,000 characters.
- The text is shown by Zotero's editor: a note written in raw Markdown appears as it is until it is converted, and a `[[…]]` link is only followed with ⌘-click.
- A `[[…]]` link names a note by its title: renaming the note does not update the links that mention it.
- Export and "Copy as Markdown" carry neither the images stored in Zotero nor the tags; a citation of an item is copied as text.
- Without a pin tag named in the preferences, pins are not synced.
- A theme stops at the explorer: the tab bar and the rest of Zotero's window, the menus (the ⋯ menu, a right click on a note), the title bar of the explorer's own window and the checkbox of the panel keep Zotero's colours or the system's. A dark theme therefore goes better with Zotero's dark theme. The line lengths given were measured with Zotero's own typeface and a French text; another typeface shifts them, and a monospaced one gives medium lines of 50 characters.
- A typeface chosen and later uninstalled leaves the text in a typeface of the same kind; a character it lacks is drawn the same way.
- The window of its own has its File, Edit and Window menus, those of Zotero's note windows; it has neither the tab bar nor the Tools menu of the main window.
- Tested with Zotero 10.0.11 and Zotero 11.0 on macOS, in French and in English. Windows, Linux and other versions of Zotero have not been tried; Zotero 9 refuses to install the plugin.
- The plugin relies on internal parts of Zotero (tabs, note editor) that a future version may change. The checks described below are there to detect it.

## Development

The plugin has no dependency. Python 3 builds the package, Node.js runs the tests.

```sh
node --test tests/*.test.cjs    # unit tests, without Zotero
python3 scripts/build.py        # builds dist/ZotNV-<version>.xpi, updates.json and SHA256SUMS.txt
python3 tests/runtime/run.py    # checks inside a real Zotero
```

**Checks inside Zotero.** `tests/runtime/run.py` starts Zotero without a window on a profile and a data directory made for the occasion in a temporary folder, installs the built package there, runs the scenarios of `tests/runtime/checks/` (install, search, creation, scope of the list, selection and Markdown, editor, preferences, note page, typefaces, colours and dates, window of its own, panel of the page and formatting toolbar), then quits Zotero and deletes the profile. Your library is neither read nor changed, and the test profile has no network access.

```sh
python3 tests/runtime/run.py --locale en-US     # in another language
python3 tests/runtime/run.py 02 05              # only some scenarios
python3 tests/runtime/run.py --zotero /path/to/zotero --keep
```

The runner has only been tried on macOS. It is the quickest way to know whether a new version of Zotero suits the plugin.

| File | Role |
| --- | --- |
| `bootstrap.js` | starting and stopping the plugin in each Zotero window |
| `explorer.js`, `explorer.css` | the explorer, in its tab or in its window: field, list, editor, shortcuts, menus |
| `content/notes.xhtml`, `content/notes.js` | the window of its own: an empty window of Zotero, with its menus, where the explorer settles |
| `search.js` | search, filters, close spellings, ranking, excerpts and highlights |
| `highlight.js` | highlights and links in the open note |
| `page.js` | page of the open note: themes and the colours made from them, typefaces, line length, margins, spacing, formatting toolbar, block under the note |
| `elsewhere.js` | the same page for Zotero's other note editors: the pane, the tab and the window of a note |
| `panel.js` | the "Note Page" panel: its tiles, its list of typefaces, its rows of drawings, its keyboard |
| `markdown.js` | copying a note as Markdown, converting Markdown to formatted text |
| `store.js` | in-memory copy of the notes, kept up to date by Zotero's notifications |
| `strings.js` | interface texts, in French and in English |
| `prefs.js`, `prefs.xhtml`, `locale/` | default values, preference pane and its texts |
| `icons/` | the logo: the drawing (`icon.svg`) and the two sizes Zotero shows in its list of plugins |
| `tests/runtime/` | checks inside a real Zotero |

Notes are read once when the tab opens, then the search runs in memory; nothing is written apart from the notes themselves, the plugin's preferences and the conversion history file.

**Publishing a version**: change the number in `manifest.json`, build, then create a GitHub release named `v<version>` with the three files of `dist/`: the `.xpi`, `updates.json` and `SHA256SUMS.txt`.

## Licence

[AGPL-3.0-or-later](LICENSE).
