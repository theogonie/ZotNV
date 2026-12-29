<img src="icons/icon.svg" width="96" height="96" align="right" alt="Logo de ZotNV : une loupe sur des lignes d'écriture">

# ZotNV

*Anciennement « Note Explorer » : seul le nom change (NV comme Notational Velocity). L'extension se met à jour d'elle-même, et les réglages sont conservés.*

**Français** · [English](README.en.md)

Un explorateur de notes dans Zotero, à la manière de Notational Velocity et de nvALT : un seul champ pour chercher et pour créer, une liste filtrée à chaque frappe, et l'éditeur de notes de Zotero à côté.

![Démonstration animée : la saisie de « carnet » réduit la liste et ouvre la note ; « carnet phare » puis ↓ ouvre une note avec ses liens ; « # » propose les marqueurs et Tab écrit le premier ; un titre inconnu suivi de ↵ crée une note](docs/images/demo.gif)

Les captures de cette page montrent des notes fictives, dans un profil Zotero de test.

## Installation

Il faut Zotero 10 ou Zotero 11.

1. Télécharger le fichier `.xpi` de la dernière version depuis la page [Releases](https://github.com/theogonie/ZotNV/releases) du dépôt, ou le construire (voir [Développement](#développement)).
2. Dans Zotero : **Outils → Extensions**, roue dentée, **Install Plugin From File…**, puis choisir le fichier.

L'explorateur s'ouvre ensuite par **Outils → Explorateur de notes**, par le bouton en forme de note à droite de la barre d'onglets, ou par ⇧⌘E (Ctrl+Maj+E sous Windows et Linux).

**Mises à jour.** L'extension indique à Zotero où trouver la dernière version publiée sur GitHub : Zotero propose ensuite les nouvelles versions de lui-même, comme pour ses autres extensions.

**Installer une nouvelle version à la main.** Installer le nouveau fichier par-dessus l'ancien, sans cliquer **Remove** avant. Dans Zotero 10.0.11, retirer une extension puis l'installer de nouveau dans la même fenêtre des extensions la fait disparaître au redémarrage suivant : le retrait reste en attente, et Zotero l'applique à la version qui vient d'être installée. Après un **Remove**, cliquer **Undo** ou fermer la fenêtre des extensions avant d'installer.

Si une future version de Zotero ne fournit plus ce dont l'explorateur a besoin, l'extension l'annonce par un message au démarrage au lieu de s'ouvrir à moitié.

## Utilisation

L'explorateur est un onglet « Notes ». Il liste les notes indépendantes de la bibliothèque, c'est-à-dire celles qui ne sont rattachées à aucun document ; les notes rattachées s'ajoutent sur demande (voir [Ce que la liste couvre](#ce-que-la-liste-couvre)). Les notes de la corbeille n'y figurent pas.

Tout part du champ en haut :

- **Chercher** : la liste se réduit à chaque frappe aux notes qui contiennent tous les mots tapés, dans le titre, le texte ou les marqueurs. Les passages trouvés sont surlignés dans la liste et dans la note ouverte.
- **Ouvrir** : si un titre commence par le texte tapé, cette note est sélectionnée et affichée. ↵ place le curseur dans son texte.
- **Créer** : si aucune note n'est sélectionnée, ↵ crée une note dont le titre est le texte tapé, et place le curseur dessous.

![L'onglet Notes : la recherche « note » réduit la liste à cinq notes, dont une épinglée ; les passages trouvés sont surlignés dans la liste et dans la note ouverte](docs/images/explorer.png)

La note affichée est modifiable sur place ; c'est l'éditeur habituel de Zotero, avec ses marqueurs et ses connexes, et l'enregistrement est automatique. Une note en cours de modification reste dans la liste même si elle ne correspond plus à la recherche.

### Recherche

| Saisie | Résultat |
| --- | --- |
| `carnet bord` | notes contenant les deux mots, où qu'ils soient |
| `"carnet de bord"` | notes contenant l'expression exacte |
| `oeuvre`, `eckmuhl`, `l'ete` | trouvent aussi « œuvre », « Eckmühl », « l’été » : casse, accents et typographie sont ignorés |
| `carnet -brouillon` | notes contenant « carnet » mais pas « brouillon » |
| `marées \| phare`, `marées OU phare` | notes contenant l'un ou l'autre mot |
| `#lecture` | notes portant un marqueur qui contient « lecture » |
| `-#lecture` | notes sans un tel marqueur |
| `#"à lire"`, `-"mer calme"` | les guillemets servent aussi pour un marqueur ou une exclusion en plusieurs mots |
| `>2026-11`, `<2026-12-15`, `=2025` | notes datées depuis novembre 2026, avant le 15 décembre 2026, de l'année 2025 |
| `>7j`, `<2s` | notes datées des 7 derniers jours ; notes plus anciennes que 2 semaines |

Un mot est trouvé même au milieu d'un autre : `lecture` trouve « relecture », et `#lect` trouve le marqueur « relecture ». Les notes dont le titre correspond passent avant celles où seul le texte correspond.

![La recherche « #lecture carnet | marées » ne garde que les notes qui portent le marqueur « lecture » et contiennent « carnet » ou « marées »](docs/images/explorer-filtres.png)

Précisions :

- **Ou** : `|` s'écrit entre deux mots, avec ou sans espaces ; `OU` et `OR` s'écrivent en majuscules. `carnet marées | phare` cherche « carnet » avec « marées » ou « phare ».
- **Dates** : la date comparée est celle que la liste affiche, soit la date de modification, soit la date de création quand la liste est triée par date de création. Les durées s'écrivent avec `j` (jours), `s` (semaines), `m` (mois de 30 jours) ou `a` (années) ; `d`, `w` et `y` sont acceptés aussi.
- **Signes** : `-` et `#` ne comptent qu'au début d'un mot : `sous-titre` et `C#` se cherchent tels quels. Entre guillemets, tout est pris à la lettre : `"-5 %"` cherche ce texte. Un `#` ou un `-` seul en fin de saisie ne filtre encore rien.
- **Création** : les filtres ne font pas partie du titre d'une note créée par ↵. `#lecture Marées` crée la note « Marées », et lui donne le marqueur « lecture » s'il existe déjà sous ce nom exact.

**Marqueurs proposés.** Dès qu'un `#` est tapé, les marqueurs les plus utilisés s'affichent sous le champ, puis ceux qui contiennent les lettres tapées. Tab écrit le premier, un clic écrit celui qu'on choisit.

![Après « carnet # », six marqueurs sont proposés sous le champ ; le premier porte le signe de la touche Tab](docs/images/explorer-marqueurs.png)

**Orthographes proches.** Quand rien ne correspond à la saisie telle qu'elle est écrite, l'explorateur cherche les mots voisins : une lettre de trop, en moins, changée, ou deux lettres interverties. Le compteur affiche alors « ≈ 2 sur 17 » et aucune note n'est ouverte d'office. La tolérance est d'une faute pour un mot de 5 à 8 lettres, de deux au-delà ; la première lettre doit être juste, et les mots de moins de 5 lettres ne sont pas concernés. Dans une très grande bibliothèque (plus de 8 millions de caractères de notes), seuls les titres sont comparés de cette façon. Ce comportement se désactive dans les préférences.

![« bibliotheqes », mal orthographié, trouve tout de même deux notes contenant « bibliothèque »](docs/images/explorer-orthographe.png)

### Ce que la liste couvre

Le bouton ⋯ à droite du champ règle ce que la liste contient :

- **Inclure les notes rattachées aux documents** : les notes filles s'ajoutent à la liste, avec le titre de leur document après une flèche ↳. Chercher le titre du document trouve ses notes.
- **Bibliothèque** : une bibliothèque à la fois, ou **Toutes les bibliothèques** ensemble. Une bibliothèque de groupe en lecture seule peut être consultée, pas modifiée.
- **Collection** : limite la liste aux notes d'une collection, de ses sous-collections et des documents qui s'y trouvent. Ce choix n'est proposé que pour une bibliothèque seule.

Une note créée par ↵ est rangée dans la collection choisie, dans la bibliothèque choisie en dernier.

![Les notes de la collection « Voyages » : deux notes rattachées au document « Atlas des Pyrénées » et deux notes indépendantes](docs/images/explorer-notes-rattachees.png)

### Plusieurs notes à la fois

⌘-clic (Ctrl-clic) ajoute ou retire une note de la sélection, Maj-clic sélectionne jusqu'à la note cliquée. Au clavier, dans la liste : Maj+↑ ou ↓ étend la sélection, ⌘A sélectionne tout. Le clic droit propose alors, pour toutes les notes sélectionnées, d'épingler, de copier en Markdown, d'exporter, de convertir le Markdown ou de mettre à la corbeille ; ⌫ les met à la corbeille après une seule confirmation. Une note que la liste ne montre plus après une nouvelle recherche quitte la sélection : rien n'est épinglé, exporté, converti ou mis à la corbeille qui ne soit affiché.

![Quatre notes sélectionnées dans la liste ; à droite, le rappel des actions disponibles par clic droit](docs/images/explorer-selection.png)

### Liens entre notes

Écrire `[[Titre d'une note]]` dans une note en fait un lien, affiché en bleu. ⌘-clic (Ctrl-clic) sur le lien cherche ce titre : la note s'ouvre si elle existe, sinon ↵ la crée. Par clic droit sur une note, **Copier le lien [[…]] vers cette note** prépare le lien à coller ailleurs, et **Notes qui renvoient ici** liste les notes qui la citent.

![La note « Sommaire » ouverte : trois liens entre doubles crochets en bleu, et les mots cherchés surlignés dans le texte](docs/images/explorer-liens.png)

![« Notes qui renvoient ici » pour « Carnet de bord » : deux notes le citent, dont une rattachée à un document](docs/images/explorer-renvois.png)

Les liens et le surlignage ne sont qu'un affichage : rien n'est ajouté au contenu de la note.

### Raccourcis

| Touche | Action |
| --- | --- |
| ⇧⌘E | ouvrir l'explorateur ou y revenir |
| ⌘L | aller au champ de recherche, depuis la liste comme depuis l'éditeur |
| ↑ ↓ | parcourir la liste sans quitter le champ |
| ↵ | modifier la note sélectionnée, ou créer la note |
| Tab | écrire le marqueur proposé ; sinon passer du champ à l'éditeur, quand une note est sélectionnée |
| Échap | depuis l'éditeur : retour au champ ; dans le champ : effacer la recherche |
| Maj+↑ Maj+↓, ⌘A | dans la liste : étendre la sélection, tout sélectionner |
| Suppr ou ⌫ | dans la liste : mettre la sélection à la corbeille, après confirmation |
| ⌘-clic sur `[[…]]` | suivre un lien vers une autre note |
| ⌘ + molette | agrandir ou réduire le texte sous le pointeur |
| ⌘+ ⌘− | agrandir ou réduire le texte de la liste et de la note ensemble |
| ⌘0 | rétablir la taille normale du texte |

Sous Windows et Linux, Ctrl remplace ⌘.

### Taille du texte

⌘ (ou Ctrl) avec la molette, ou un pincement au trackpad, change la taille du texte qui se trouve sous le pointeur : celui de la liste et du champ de recherche, ou celui de la note. Les deux tailles sont indépendantes et mémorisées.

Au clavier, ⌘+ et ⌘− changent les deux tailles en même temps, de 10 % à chaque appui, quand l'onglet Notes est affiché. ⌘0, ou « Rétablir la taille du texte » dans le menu ⋯, revient à la taille normale.

Le panneau « Page de la note » (voir ci-dessous) a une rangée « Taille du texte » pour le texte de la note seule : − et +, du même pas que le clavier, et entre les deux la taille, sur laquelle un clic revient à 100 %.

![Texte agrandi : la liste à 120 % et la note à 150 %](docs/images/explorer-zoom.png)

Ce réglage est propre à l'explorateur : la taille de police des notes choisie dans Zotero ne change pas.

### Page de la note

Le bouton **Aa**, à droite du champ de recherche, ouvre le panneau « Page de la note » : il règle la page sur laquelle la note se lit et s'écrit. Chaque choix s'applique aussitôt et le panneau reste ouvert, pour en essayer plusieurs avec la note sous les yeux. Il se ferme par Échap, par un clic en dehors de lui ou par un second clic sur le bouton. Le menu ⋯ y mène aussi, par « Page de la note… ».

![Le panneau « Page de la note », ouvert sur une note dans le thème Sépia : thème, police, taille du texte, longueur des lignes, marges, interligne, paragraphes, barre de mise en forme](docs/images/explorer-panneau.png)

De haut en bas, le panneau montre :

- **Thème** : vingt-huit pastilles « Aa » en quatre rangées, chacune aux couleurs de son thème et soulignée de son accent : celui de Zotero et les thèmes clairs dans les deux premières, les thèmes sombres dans les deux autres. Celle qui est en vigueur est entourée, et son nom s'écrit à côté du titre. Le pointeur posé sur une pastille donne son nom et son contraste ;
- **Police** : une liste qui défile, chaque nom écrit dans sa police ;
- **Taille du texte** : − et +, et la taille entre les deux ;
- **Longueur des lignes**, **Marges**, **Interligne**, **Paragraphes** : une rangée de petits dessins par réglage, du plus serré au plus large. Le pointeur posé sur un dessin donne son nom ;
- **Barre de mise en forme** : Toujours, À la sélection, Masquée ;
- la case **Marqueurs et liens sous la note** ;
- la case **Aussi pour les autres notes de Zotero** ;
- **Rétablir la page**, qui revient aux réglages d'origine.

Au clavier, Tab passe d'un réglage au suivant et les flèches changent le choix dans une rangée ; parmi les thèmes, ↓ et ↑ passent aussi d'une rangée à l'autre.

| Réglage | Choix (en gras, celui d'origine) | Sans l'extension, Zotero donne |
| --- | --- | --- |
| Thème | **Celui de Zotero**, ou l'un des vingt-sept thèmes décrits plus bas | ses couleurs |
| Police | **Celle de Zotero**, ou une police de lecture installée sur l'ordinateur | sa police |
| Longueur des lignes | Courtes (environ 57 caractères), **Moyennes** (environ 70), Longues (environ 88), Toute la largeur | toute la largeur |
| Marges | Petites, **Moyennes**, Grandes, Très grandes | moyennes |
| Interligne | Serré (1,35), **Normal** (1,5), Aéré (1,7), Très aéré (1,9) | normal |
| Paragraphes | Rapprochés, **Normaux**, Espacés | normaux |
| Barre de mise en forme | **Toujours**, À la sélection, Masquée | toujours affichée |
| Marqueurs et liens sous la note | **affichés**, ou masqués | affichés |
| Aussi pour les autres notes de Zotero | cochée, ou **décochée** | sa propre page |

Un seul réglage d'origine s'écarte de Zotero : les lignes sont de longueur moyenne, en colonne au milieu du volet, au lieu de courir sur toute sa largeur. Les typographes tiennent 45 à 75 caractères par ligne pour confortables, et 66 pour l'idéal (R. Bringhurst, *The Elements of Typographic Style*). « Toute la largeur » redonne la page de Zotero ; « Rétablir la page » revient aux réglages d'origine.

![La même note dans le thème Papier, en lignes moyennes et interligne aéré](docs/images/explorer-page.png)

**Thèmes.** Un thème colore tout l'explorateur, et non la seule page de la note : la liste des notes, le champ de recherche, la barre de mise en forme de l'éditeur, le bloc des marqueurs et des liens sous la note et le panneau lui-même prennent ses couleurs (depuis la version 0.7.0 ; auparavant la liste et les barres gardaient le gris de Zotero à côté d'une page de couleur). Vingt-sept thèmes sont proposés, treize clairs et quatorze sombres ; « Celui de Zotero » rend à l'explorateur les couleurs de Zotero.

![Huit des thèmes. À gauche : Papier, Sépia, Solarized clair, Rose. À droite : Nord, Dracula, Ambre, Forêt](docs/images/explorer-themes.png)

Un thème tient en trois couleurs : le fond de la page, le texte et un accent. ZotNV en tire les autres :

- la liste et les barres sont d'un ton voisin de la page, un peu plus soutenu, ou de la couleur que la palette d'origine prévoit pour ses volets ;
- la note sélectionnée et les liens prennent l'accent, rapproché de la couleur du texte quand il le faut pour qu'un lien se lise sur la page (contraste de 4,5 pour 1 au moins) ;
- les dates, les extraits et les boutons sont écrits dans la couleur du texte fondue dans le fond, sans descendre sous 4,5 pour 1 ;
- le filet des citations et le surlignage des mots cherchés sont décrits plus bas.

Dans chaque thème, le texte a un contraste d'au moins 7 pour 1 sur la page, ce que les règles d'accessibilité demandent à leur niveau le plus strict, et d'au moins 6,5 pour 1 sur la liste. Les six pages des versions précédentes (Papier, Crème, Pêche, Gris, Nuit, Nuit chaude) gardent leurs couleurs, celles que [ZotEpub](https://github.com/theogonie/ZotEpub) propose pour les livres : un réglage déjà fait reste donc en vigueur, et s'étend à la liste.

| Thème | Fond | Texte | Accent | Contraste | D'où il vient |
| --- | --- | --- | --- | --- | --- |
| Blanc | `#FFFFFF` | `#1A1A1A` | `#4072E5` | 17,4 | le blanc de Zotero, sous un texte un peu adouci ; l'accent est le bleu de Zotero |
| Papier | `#FAF4E8` | `#121212` | `#A8502A` | 17,1 | le « sépia » de Readium CSS ; un fond clair mais pas blanc, comme le conseille la British Dyslexia Association |
| Sépia | `#F4ECD8` | `#5B4636` | `#8A5A2B` | 7,5 | le sépia du mode lecture de Firefox |
| Crème | `#FAFAC8` | `#000000` | `#7A6A00` | 19,6 | la paire lue avec les fixations les plus courtes par des lecteurs dyslexiques (Rello et Baeza-Yates, 2012) |
| Pêche | `#EDD1B0` | `#000000` | `#9A4A1F` | 14,3 | le fond lu le plus vite, parmi dix (Rello et Bigham, 2017) |
| Gris | `#D7D7DB` | `#15141A` | `#4A5A8C` | 12,8 | le gris du mode lecture de Firefox |
| Sauge | `#E8EFE3` | `#1D2A1E` | `#3F7A4E` | 12,8 | propre à ZotNV : un papier teinté de vert |
| Rose | `#F7E9EA` | `#2D1F23` | `#B4476A` | 13,4 | propre à ZotNV : un rose pâle |
| Aube | `#FAF4ED` | `#4B4768` | `#286983` | 8 | Rosé Pine Dawn, avec un texte plus foncé pour le contraste |
| Solarized clair | `#FDF6E3` | `#073642` | `#268BD2` | 12,1 | Solarized Light, avec un texte plus foncé (le ton « base02 » de la palette) |
| Gruvbox clair | `#FBF1C7` | `#3C3836` | `#AF3A03` | 10,2 | Gruvbox, dans sa version claire |
| Nord clair | `#ECEFF4` | `#2E3440` | `#5E81AC` | 10,8 | Nord : les tons « Snow Storm » en fond, « Polar Night » en texte |
| Latte | `#EFF1F5` | `#4C4F69` | `#8839EF` | 7,1 | Catppuccin Latte |
| ***Thèmes sombres*** | | | | | |
| Nuit | `#121212` | `#E0E0E0` | `#8AB4F8` | 14,2 | les couleurs du thème sombre de Material Design |
| Noir | `#000000` | `#D4D4D4` | `#0A84FF` | 14,2 | propre à ZotNV : un noir pur, pour les écrans OLED |
| Ardoise | `#282C34` | `#D7DAE0` | `#61AFEF` | 10 | One Dark, le thème de l'éditeur Atom, avec un texte plus clair |
| Café | `#2A211C` | `#E8D8C3` | `#D19A66` | 11,3 | propre à ZotNV : un brun sombre sous un texte crème |
| Ambre | `#1B1610` | `#F5C987` | `#FFB000` | 11,6 | propre à ZotNV : l'ambre des anciens écrans monochromes |
| Nuit chaude | `#282828` | `#EBDBB2` | `#FABD2F` | 10,7 | Gruvbox, dans sa version sombre |
| Prune | `#2B1F2E` | `#EADFEA` | `#D48CB3` | 12,1 | propre à ZotNV : un prune sombre |
| Nord | `#2E3440` | `#D8DEE9` | `#88C0D0` | 9,2 | Nord |
| Solarized sombre | `#002B36` | `#EEE8D5` | `#2AA198` | 12,3 | Solarized Dark, avec un texte plus clair (le ton « base2 » de la palette) |
| Dracula | `#282A36` | `#F8F8F2` | `#BD93F9` | 13,4 | Dracula |
| Tokyo Night | `#1A1B26` | `#C0CAF5` | `#7AA2F7` | 10,6 | Tokyo Night |
| Mocha | `#1E1E2E` | `#CDD6F4` | `#CBA6F7` | 11,3 | Catppuccin Mocha |
| Rosé Pine | `#191724` | `#E0DEF4` | `#EBBCBA` | 13,4 | Rosé Pine |
| Forêt | `#2D353B` | `#D3C6AA` | `#A7C080` | 7,4 | Everforest, dans sa version sombre |

Les palettes Solarized (Ethan Schoonover), Gruvbox (Pavel Pertsev), Nord (Arctic Ice Studio et Sven Greb), Dracula (Zeno Rocha et l'équipe Dracula), Catppuccin, Rosé Pine, Tokyo Night (enkia), Everforest (sainnhe) et One Dark (GitHub) sont publiées par leurs auteurs sous licence MIT. ZotNV n'en reprend que des couleurs, parfois retouchées pour le contraste comme l'indique le tableau ; il n'est lié à aucun de ces projets.

![Le thème Nord : la liste, les barres, la page et le bloc sous la note dans les mêmes tons](docs/images/explorer-theme-nord.png)

**Citations et mots cherchés.** Dans un thème, le filet des citations et le surlignage des mots cherchés sont tirés de ses couleurs.

- Le filet de Zotero est bleu clair (`#ADD8E6`) : presque invisible sur une page claire (contraste de 1,04 pour 1 sur Pêche, 1,4 sur Papier), très vif sur une page sombre (12 pour 1 sur Nuit). ZotNV le dessine dans l'accent du thème, assombri ou éclairci quand il le faut pour atteindre 3 pour 1, ce que les règles d'accessibilité demandent d'un dessin qui porte un sens.
- Les mots cherchés sont surlignés d'un orangé fondu dans le fond : il se détache de la page sans la trouer, et le texte y reste lisible (contraste de 5 pour 1 au moins sur les thèmes clairs, de 4,5 pour 1 au moins sur les sombres). Dans la liste, les mots cherchés portent le même orangé.

Avec « Celui de Zotero », le filet et le surlignage restent ceux d'origine. Le surlignage que vous posez vous-même dans une note avec l'outil de Zotero n'est pas changé : il fait partie de la note, et sa couleur, à demi transparente, se mêle déjà à celle de la page.

D'une note à l'autre, rien ne clignote. Zotero reconstruit son éditeur à chaque changement de note, et pendant cet instant il ne dessine rien : la note précédente reste donc à l'écran jusqu'à ce que la suivante soit dessinée (depuis la version 0.6.0 ; auparavant le volet se vidait un instant). Derrière, le fond de l'éditeur est celui de la page, et non du blanc.

**Police.** Outre celle de Zotero, le panneau propose les polices de lecture que l'ordinateur possède, classées par genre : avec empattements, sans empattements, à lisibilité renforcée, à chasse fixe. Chaque nom est écrit dans sa police.

- L'extension n'embarque aucune police. Elle part d'une sélection de polices adaptées à la lecture et à l'écriture à l'écran : celles que [ZotEpub](https://github.com/theogonie/ZotEpub) fournit pour les livres (Literata, Source Serif 4, Atkinson Hyperlegible Next, Luciole…), d'autres souvent installées exprès, puis celles que macOS, Windows et Linux apportent (Georgia, Palatino, Charter, Menlo…). Seules celles que l'ordinateur possède sont montrées, dix au plus par genre.
- Une autre police s'indique par son nom dans la préférence `extensions.zotero.noteExplorer.pageFont` ; le panneau la montre alors à part, en tête de liste.
- Le titre, les listes, les citations et les tableaux de la note la prennent ; un passage de code garde la police à chasse fixe de l'éditeur.

**Marqueurs et liens sous la note.** Décochée, cette case retire le bloc que Zotero place sous la note (marqueurs, bibliothèques et collections, connexes), et la note occupe toute la hauteur du volet. Rien n'est retiré de la note : ses marqueurs reviennent en recochant la case, et restent visibles dans la bibliothèque de Zotero.

![Une note dans une police à empattements, dans le thème Papier, sans le bloc des marqueurs et des liens](docs/images/explorer-page-police.png)

**Barre de mise en forme.** La barre d'outils que l'éditeur de Zotero place au-dessus de la note (styles, couleurs, liens, recherche) s'affiche selon l'un de ces trois choix :

- **Toujours** : comme dans Zotero.
- **À la sélection** : la barre ne prend plus de place. Elle apparaît par-dessus le haut de la note dès que du texte y est sélectionné, et s'efface quand il ne l'est plus. Elle reste aussi tant que le pointeur est dessus, que le clavier s'y trouve ou qu'un de ses menus est ouvert. Le haut de la page garde la hauteur de la barre, quelles que soient les marges : la première ligne n'est donc jamais recouverte. Plus bas dans une note longue, la barre recouvre le haut du texte affiché tant que dure la sélection.
- **Masquée** : la barre n'est plus affichée, et la note occupe sa place.

Sans la barre, les raccourcis de Zotero fonctionnent comme avant : ⌘B pour le gras, ⌘I pour l'italique, ⌘F pour chercher dans la note, dont la barre de recherche s'ouvre alors en haut de la note.

![Une note sans la barre de mise en forme : le texte commence en haut du volet](docs/images/explorer-sans-barre.png)

**Aussi pour les autres notes de Zotero.** Cochée, cette case donne la même page aux notes que Zotero affiche lui-même, hors de l'explorateur : la note du volet de droite dans la bibliothèque, une note ouverte dans son propre onglet ou dans une fenêtre à part, une note épinglée à côté d'un document en cours de lecture. Elle est décochée à l'origine.

- **Ce qui s'applique** : le thème, la police, la longueur des lignes, les marges, l'interligne et l'espacement des paragraphes. Le thème colore la page, la barre de mise en forme et le bloc des marqueurs sous la note ; le reste de la fenêtre garde les couleurs de Zotero.
- **Ce qui reste propre à l'explorateur** : le choix d'afficher ou non la barre de mise en forme et le bloc sous la note, et la taille du texte. Ailleurs, Zotero les montre comme d'habitude.
- **Dans un volet étroit** (moins de 560 px de large), les marges Grandes et Très grandes laissent la place aux petites, pour ne pas réduire la ligne à quelques mots.
- **Aussitôt, et sans rien garder** : un réglage changé dans le panneau s'applique à toutes les notes ouvertes. Case décochée, extension désactivée ou retirée, ces notes retrouvent la page de Zotero.
- « Rétablir la page » ne touche pas à cette case.

![Une note ouverte dans son propre onglet de Zotero, dans le thème Sépia et la police Palatino choisis dans ZotNV](docs/images/explorer-ailleurs.png)

![La même note dans le volet de droite de la bibliothèque : la page, la barre de mise en forme et le bloc des marqueurs prennent le thème, le reste de la fenêtre garde les couleurs de Zotero](docs/images/explorer-ailleurs-volet.png)

Sans cette case, les réglages de la page ne valent que pour la note ouverte dans l'explorateur. Dans tous les cas, le contenu des notes ne change pas : rien n'est écrit dans la note.

**Largeur de la colonne.** La longueur des lignes se compte en fois la taille du texte (26, 31 et 40), et non en caractères de la police : la colonne garde donc la même largeur d'une police à l'autre (434 px en lignes moyennes, pour un texte à 14 px), et s'élargit d'autant quand le texte est agrandi. Les polices de lecture y tiennent à peu près le même nombre de caractères ; une police à chasse fixe comme Menlo en tient un quart de moins.

Le panneau prend les couleurs du thème choisi ; sans thème, il suit celui de Zotero, clair ou sombre.

![Le panneau « Page de la note » dans le thème Dracula](docs/images/explorer-panneau-sombre.png)

### Options d'affichage

Le bouton ⋯ propose aussi :

- le tri par date de modification, par date de création ou par titre ;
- la disposition, liste à gauche ou liste en haut ;
- « Page de la note… », qui ouvre le même panneau que le bouton Aa : thème, police, taille du texte, longueur des lignes, marges, espacements, barre de mise en forme, et le bloc des marqueurs et des liens sous la note (voir [Page de la note](#page-de-la-note)) ;
- « Afficher les extraits » : décoché, la liste ne montre plus que les titres et les dates, comme la barre latérale de nvALT. La recherche porte toujours sur le texte ;
- « Afficher les dates » : décoché, la liste ne montre plus de date. Avec les extraits masqués aussi, il ne reste que les titres ;
- « Sortir dans une fenêtre » (voir [Fenêtre à part](#fenêtre-à-part)) ;
- « Exporter les notes listées en Markdown… » (voir [Export](#export-en-fichiers-markdown)).

La séparation entre la liste et l'éditeur se déplace à la souris.

![Liste de titres seuls, extraits masqués, avec deux notes épinglées en tête](docs/images/explorer-titres.png)

![Titres seuls, sans extraits ni dates, dans le thème Papier](docs/images/explorer-sans-dates.png)

![Disposition « liste en haut »](docs/images/explorer-liste-en-haut.png)

Sans thème choisi dans le panneau, l'explorateur suit le thème clair ou sombre de Zotero.

![L'explorateur en thème sombre](docs/images/explorer-sombre.png)

### Fenêtre à part

Le menu ⋯ → « Sortir dans une fenêtre » déplace l'explorateur de son onglet dans une fenêtre de Zotero à lui, à placer sur un autre écran ou à côté de la bibliothèque. « Remettre dans un onglet », au même endroit du menu, fait l'inverse.

![L'explorateur dans sa fenêtre, dans le thème Pêche : la recherche « phare » surligne ses mots dans la couleur de la page, et le filet de la citation prend l'accent du thème](docs/images/explorer-fenetre.png)

- **Ce qui suit** : la recherche en cours, la note ouverte, et ce qui venait d'y être tapé, enregistré avant le déplacement. Les réglages sont les mêmes des deux côtés.
- **Une seule fenêtre** : l'explorateur est soit dans son onglet, soit dans sa fenêtre. Tant que la fenêtre existe, le bouton de la barre d'onglets, l'entrée du menu Outils et le raccourci la ramènent au premier plan au lieu d'ouvrir un onglet.
- **Fermeture** : fermée par vous, elle ne revient pas, et l'explorateur se rouvre ensuite en onglet. Ouverte au moment de quitter Zotero, elle revient au démarrage suivant, à la taille et à la place où vous l'aviez laissée.
- **Bibliothèque** : « Afficher dans la bibliothèque » sélectionne la note dans la fenêtre principale de Zotero et la met au premier plan.

Si la fenêtre principale de Zotero est fermée, « Remettre dans un onglet » ne fait rien : il n'y a pas de barre d'onglets où revenir.

### Clic droit sur une note

- **Afficher dans la bibliothèque**, **Modifier dans une fenêtre séparée**, **Mettre à la corbeille…**
- **Épingler en tête de liste** : la note reste en haut de la liste quel que soit le tri, avec une épingle devant son titre. Dans une recherche, elle passe devant les notes de même rang, sans doubler celles dont le titre correspond mieux. « Ne plus épingler » la remet à sa place.
- **Copier le lien [[…]] vers cette note**, **Notes qui renvoient ici** : voir [Liens entre notes](#liens-entre-notes).
- **Copier en Markdown** : copie la note dans le presse-papiers, mise en forme traduite en Markdown (titres, gras, italique, listes, citations, tableaux, liens, code). Une note déjà rédigée en Markdown est copiée telle qu'elle a été tapée.
- **Exporter en fichiers Markdown…** : voir [Export](#export-en-fichiers-markdown).
- **Convertir le Markdown en texte mis en forme** : pour une note rédigée en Markdown brut, remplace les signes par la mise en forme de Zotero. Voir ci-dessous.

### Préférences

Le panneau **ZotNV** des réglages de Zotero réunit les réglages durables. Chacun s'applique aussitôt, sans redémarrer.

![Le panneau ZotNV des réglages de Zotero](docs/images/preferences.png)

- **Contenu de la liste** : notes rattachées, toutes les bibliothèques (les mêmes choix que dans le menu ⋯).
- **Recherche** : orthographes proches, surlignage des mots cherchés dans la note ouverte.
- **Notes épinglées** : par défaut, les épingles sont enregistrées sur cet ordinateur. En indiquant un marqueur, par exemple `épinglée`, épingler une note lui donne ce marqueur : les épingles suivent alors la synchronisation de Zotero, et toute note portant ce marqueur est épinglée. La date de modification de la note n'est pas changée.
- **Markdown** : conversion des images (voir ci-dessous).
- **Clavier** : la lettre du raccourci d'ouverture. Zotero se réserve A, C, F, G, I, K, L, N, O, R, S, X, Y et Z avec Maj et ⌘ ; une autre lettre, comme J, fonctionne.

### Notes rédigées en Markdown

L'éditeur de Zotero n'interprète pas le Markdown : une note tapée avec des `#`, des `**` et des `-` s'affiche telle quelle. « Convertir le Markdown en texte mis en forme » la transforme une fois pour toutes, pour une note ou pour toutes les notes sélectionnées :

| Markdown | Devient |
| --- | --- |
| `# Titre` à `###### Titre` | titres de niveau 1 à 6 |
| `**gras**`, `*italique*`, `~~barré~~`, `` `code` `` | gras, italique, barré, code |
| `[texte](https://…)`, adresse seule | lien |
| `- point`, `1. point`, avec retraits | listes à puces et numérotées, à plusieurs niveaux |
| `- [ ] à faire`, `- [x] fait` | points de liste précédés de ☐ ou ☑ |
| `> citation` | citation |
| lignes entre deux ```` ``` ```` | bloc de code |
| lignes `\| A \| B \|` avec leur ligne `\| --- \| --- \|` | tableau |
| `---` | ligne de séparation |
| `![texte](https://…)` | image, si l'option est cochée dans les préférences |

| Avant | Après |
| --- | --- |
| ![Une note tapée en Markdown : dièses, astérisques, tirets et barres verticales affichés tels quels](docs/images/markdown-avant.png) | ![La même note après conversion : titres, gras, liste à deux niveaux, citation et tableau](docs/images/markdown-apres.png) |

Seuls les paragraphes de texte simple sont convertis ; ce qui est déjà mis en forme, les citations de documents et les formules ne sont pas touchés, et une note sans Markdown reste inchangée.

**Images.** Par défaut, `![texte](adresse)` reste tel quel. Avec l'option « Convertir aussi ![texte](https://…) en images », chaque image JPEG ou PNG est téléchargée depuis son adresse et une copie est gardée dans la note, comme lors d'un collage dans Zotero. Une image qui ne répond pas, ou d'un autre format, reste écrite en Markdown.

**Annulation.** Tant que la note n'a pas été modifiée depuis, la même commande devient **Annuler la conversion du Markdown** et rend le texte d'origine, y compris après un redémarrage de Zotero. Les 40 dernières conversions sont ainsi gardées, dans le fichier `note-explorer-conversions.json` du profil Zotero.

### Export en fichiers Markdown

« Exporter en fichiers Markdown… » (clic droit, pour la sélection) et « Exporter les notes listées en Markdown… » (menu ⋯, pour toute la liste affichée) écrivent un fichier `.md` par note dans le dossier choisi. Chaque fichier porte le titre de la note, sans les caractères interdits dans un nom de fichier, et la date de modification de la note. Un fichier existant n'est jamais remplacé : le nouveau reçoit un numéro (`Carnet de bord 2.md`). Une note qui ne peut pas être écrite n'arrête pas les autres : le message indique alors combien l'ont été.

## Limites

- La recherche porte sur le texte des notes, leurs marqueurs et le titre de leur document ; le contenu des images et des annotations insérées n'est pas cherché.
- Le surlignage dans la note ouverte est abandonné pour une note de plus de 600 000 caractères.
- Le texte est affiché par l'éditeur de Zotero : une note rédigée en Markdown brut apparaît telle quelle tant qu'elle n'a pas été convertie, et un lien `[[…]]` ne se suit que par ⌘-clic.
- Un lien `[[…]]` désigne une note par son titre : renommer la note ne met pas à jour les liens qui la citent.
- L'export et « Copier en Markdown » ne reprennent ni les images enregistrées dans Zotero ni les marqueurs ; une citation de document est copiée sous forme de texte.
- Sans marqueur d'épingle indiqué dans les préférences, les épingles ne sont pas synchronisées.
- Un thème s'arrête à l'explorateur : la barre d'onglets et le reste de la fenêtre de Zotero, les menus (menu ⋯, clic droit sur une note), la barre de titre de la fenêtre à part et la case à cocher du panneau gardent les couleurs de Zotero ou du système. Un thème sombre va donc mieux avec le thème sombre de Zotero. Les longueurs de ligne annoncées ont été mesurées avec la police d'origine de Zotero et un texte français ; une autre police les décale, et une police à chasse fixe donne des lignes moyennes de 50 caractères.
- Une police choisie puis désinstallée laisse le texte dans une police du même genre ; un caractère qu'elle n'a pas est dessiné de la même façon.
- La fenêtre à part a ses menus Fichier, Édition et Fenêtre, ceux des fenêtres de note de Zotero ; elle n'a ni la barre d'onglets ni le menu Outils de la fenêtre principale.
- Testé avec Zotero 10.0.11 et Zotero 11.0 sous macOS, en français et en anglais. Windows, Linux et les autres versions de Zotero n'ont pas été essayés ; Zotero 9 refuse d'installer l'extension.
- L'extension s'appuie sur des éléments internes de Zotero (onglets, éditeur de notes) qu'une version future peut modifier. La suite de vérifications décrite ci-dessous sert à le détecter.

## Développement

Le plugin n'a aucune dépendance. Python 3 sert à construire le paquet, Node.js à lancer les tests.

```sh
node --test tests/*.test.cjs    # tests unitaires, sans Zotero
python3 scripts/build.py        # construit dist/ZotNV-<version>.xpi, updates.json et SHA256SUMS.txt
python3 tests/runtime/run.py    # vérifications dans un vrai Zotero
```

**Vérifications dans Zotero.** `tests/runtime/run.py` lance Zotero sans fenêtre sur un profil et un dossier de données créés pour l'occasion dans un dossier temporaire, y installe le paquet construit, exécute les scénarios de `tests/runtime/checks/` (installation, recherche, création, périmètre de la liste, sélection et Markdown, éditeur, préférences, page de la note, polices, couleurs et dates, fenêtre à part, panneau de la page et barre de mise en forme), puis quitte Zotero et supprime le profil. Votre bibliothèque n'est ni lue ni modifiée, et le profil de test n'a pas d'accès au réseau.

```sh
python3 tests/runtime/run.py --locale en-US     # dans une autre langue
python3 tests/runtime/run.py 02 05              # seulement certains scénarios
python3 tests/runtime/run.py --zotero /chemin/vers/zotero --keep
```

Le lanceur n'a été essayé que sous macOS. C'est le moyen le plus rapide de savoir si une nouvelle version de Zotero convient.

| Fichier | Rôle |
| --- | --- |
| `bootstrap.js` | démarrage et arrêt du plugin dans chaque fenêtre de Zotero |
| `explorer.js`, `explorer.css` | l'explorateur, dans son onglet ou dans sa fenêtre : champ, liste, éditeur, raccourcis, menus |
| `content/notes.xhtml`, `content/notes.js` | la fenêtre à part : une fenêtre de Zotero vide, avec ses menus, où l'explorateur s'installe |
| `search.js` | recherche, filtres, orthographes proches, classement, extraits et surlignage |
| `highlight.js` | surlignage et liens dans la note ouverte |
| `page.js` | page de la note ouverte : thèmes et couleurs qui en sont tirées, polices, longueur des lignes, marges, espacements, barre de mise en forme, bloc sous la note |
| `elsewhere.js` | la même page pour les autres éditeurs de note de Zotero : volet, onglet et fenêtre d'une note |
| `panel.js` | le panneau « Page de la note » : ses pastilles, sa liste de polices, ses rangées de dessins, son clavier |
| `markdown.js` | copie d'une note en Markdown, conversion du Markdown en texte mis en forme |
| `store.js` | copie en mémoire des notes, tenue à jour par les notifications de Zotero |
| `strings.js` | textes de l'interface, en français et en anglais |
| `prefs.js`, `prefs.xhtml`, `locale/` | valeurs par défaut, panneau de préférences et ses textes |
| `icons/` | le logo : le dessin (`icon.svg`) et les deux tailles que Zotero affiche dans la liste des extensions |
| `tests/runtime/` | vérifications dans un vrai Zotero |

Les notes sont lues une fois à l'ouverture de l'onglet, puis la recherche se fait en mémoire ; rien n'est écrit en dehors des notes elles-mêmes, des préférences du plugin et du fichier d'historique des conversions.

**Publier une version** : changer le numéro dans `manifest.json`, construire, puis créer sur GitHub une release nommée `v<version>` avec les trois fichiers de `dist/` : le `.xpi`, `updates.json` et `SHA256SUMS.txt`.

## Licence

[AGPL-3.0-or-later](LICENSE).
