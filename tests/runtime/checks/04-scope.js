// What the list covers: attached notes, a collection, every library.
errors();
await clear();
let before = x.store.notes.size;
x.setChildren(true);
await until(() => x.store.loaded && byTitle("Fiche de lecture"), 5000);
let child = byTitle("Fiche de lecture");
same("attached notes are listed with their document", child && [child.parent, x.store.notes.size], ["Atlas des Pyrénées", before + 1]);
same("and are found by the title of that document", await search("pyrenees"), ["Fiche de lecture"]);
await clear();
let voyages = Zotero.Collections.getByLibrary(Zotero.Libraries.userLibraryID, true).find(collection => collection.name === "Voyages");
x.setCollection(voyages.id);
await sleep(100);
same("a collection keeps its notes and those of its documents", titles().slice().sort(), ["Carnet de bord", "Fiche de lecture"]);
await search("Escale");
key("Enter");
await until(() => byTitle("Escale") && x.editorFocused(), 8000);
let filed = byTitle("Escale");
same("a note created there is filed there", filed && Zotero.Items.get(filed.id).getCollections(), [voyages.id]);
await clear();
x.setCollection(0);
x.setChildren(false);
await until(() => x.store.loaded && !byTitle("Fiche de lecture"), 5000);
same("both settings are undone", x.store.notes.size, before + 1);
x.setAllLibraries(true);
await until(() => x.store.loaded, 5000);
await sleep(100);
same("every library can be listed at once", [x.store.notes.size, x.allLibraries], [before + 1, true]);
x.setAllLibraries(false);
await until(() => x.store.loaded, 5000);
await sleep(100);
// What Zotero changes elsewhere shows up by itself.
let item = Zotero.Items.get(filed.id);
item.setNote("<h1>Escale à Sète</h1><p>Retour au port.</p>");
await item.saveTx();
await until(() => byTitle("Escale à Sète"), 4000);
check("a note changed elsewhere in Zotero is updated in the list", !!byTitle("Escale à Sète") && !byTitle("Escale"));

// ---- The collection chosen follows what happens to Zotero's collections ----
const library = Zotero.Libraries.userLibraryID;
const collectionNamed = async (name, parentID) => {
  let collection = new Zotero.Collection();
  collection.libraryID = library;
  collection.name = name;
  if (parentID) collection.parentID = parentID;
  await collection.saveTx();
  return collection;
};
const noteIn = async (title, collection) => {
  let note = new Zotero.Item("note");
  note.libraryID = library;
  note.setNote(`<p>${title}</p>`);
  note.addToCollection(collection.id);
  await note.saveTx();
  return note;
};
await clear();
let ports = await collectionNamed("Ports");
let quai = await noteIn("Quai des brumes", ports);
x.setCollection(ports.id);
await until(() => titles().length === 1 && titles()[0] === "Quai des brumes", 5000);
same("the list is limited to the collection chosen", titles(), ["Quai des brumes"]);
// A collection made inside the chosen one, then a note filed there.
let rade = await collectionNamed("Rade", ports.id);
let phare = await noteIn("Phare du large", rade);
await until(() => titles().includes("Phare du large"), 5000);
same("a collection added inside it brings its notes", titles().slice().sort(), ["Phare du large", "Quai des brumes"]);
rade.parentID = false;
await rade.saveTx();
await until(() => !titles().includes("Phare du large"), 5000);
same("moved out of it, that collection takes them away", titles(), ["Quai des brumes"]);
// The chosen collection goes to the trash: the list covers the library again, and the choice is forgotten.
ports.deleted = true;
await ports.saveTx();
await until(() => x.collectionID === 0 && titles().includes("Carnet de bord"), 5000);
same("the chosen collection put in the trash gives the whole library back", [x.collectionID, Number(x.getPref("collectionID")) || 0,
  titles().includes("Carnet de bord"), titles().includes("Quai des brumes")], [0, 0, true, true]);
// Nothing of this is left for the checks that follow.
await Zotero.DB.executeTransaction(async () => {
  for (let object of [quai, phare, rade, ports]) await object.erase();
});
await until(() => !titles().includes("Quai des brumes") && !titles().includes("Phare du large"), 5000);
same("no error was logged", errors(), []);
return results;
