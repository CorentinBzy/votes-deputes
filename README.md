# Votes des députés

Site statique (aucun serveur) qui montre comment chaque député a voté lors des **scrutins publics** de l'Assemblée nationale :
accueil = dernier scrutin (résumé simple, hémicycle simplifié, listes déroulantes pour / contre / abstention avec photos),
filtres à gauche par **mesure**, **député** et **parti**.

## Contenu
- `docs/` : le site (index.html, app.js, style.css, data.json)
- `scripts/fetch_data.py` : télécharge les données officielles (à lancer chez vous)
- `scripts/build_data.py` : transforme les données en `docs/data.json` + Excel coloré
- `data/resumes.json` : résumés rédigés à la main (clé = identifiant du scrutin). Les scrutins sans résumé reçoivent une explication générée automatiquement à partir de leur intitulé.
- `votes_deputes.xlsx` : matrice députés × scrutins (bleu pour, rouge contre, gris abstention, vide absent)

## Mettre à jour avec TOUTES les données (sur votre ordinateur, Python 3 + `pip install openpyxl`)
    python3 scripts/fetch_data.py --legislature 17
    python3 scripts/build_data.py --scrutins data/scrutins --acteurs data/acteurs --liste-csv liste_deputes_excel.csv --out docs
Si le téléchargement échoue, téléchargez à la main les ZIP « Scrutins » (XML) et « Députés, acteurs et organes » (JSON)
sur https://data.assemblee-nationale.fr, dézippez dans `data/scrutins` et `data/acteurs`, puis lancez la 2e commande.

Données déjà téléchargées à la main ? Mettez les XML de scrutins dans `data/scrutins/` et dézippez le fichier AMO40 (JSON) dans `data/acteurs/`.
Optionnel : `--liste-csv liste_deputes_excel.csv` ajoute prénoms, départements, circonscriptions pour les députés actuels.

Pour voir le site en local : `cd docs && python3 -m http.server`, puis http://localhost:8000

## Mettre le site en ligne gratuitement (GitHub Pages)
1. Créez un compte sur https://github.com.
2. Cliquez sur **New repository**, nom : `votes-deputes`, visibilité **Public**, **Create repository**.
3. Sur la page du dépôt : **uploading an existing file**, glissez tout le contenu de ce dossier, puis **Commit changes**.
4. **Settings → Pages → Build and deployment** : Source = *Deploy from a branch*, Branch = `main`, dossier = `/docs`, **Save**.
5. Après ~1 minute, le site est sur `https://VOTRE-PSEUDO.github.io/votes-deputes/`.
Pour mettre à jour : relancez les 2 commandes ci-dessus puis ré-importez `docs/data.json` dans le dépôt.

## Limites connues
- Hémicycle : plan **simplifié**. Les numéros de siège officiels (`placeHemicycle`, 1 = extrême droite) donnent l'ordre des sièges de la droite vers la gauche, mais la forme exacte des travées n'est pas reproduite. Les sièges sont ceux de la législature en cours : pour des scrutins plus anciens, les anciens députés n'ont pas de siège.
- Les mises au point de vote (corrections après coup) ne sont pas appliquées par défaut afin que les totaux restent identiques aux décomptes officiels (`--mises-au-point` pour les appliquer).
- Résumés : générés à partir des intitulés officiels (et non du contenu des textes) ; à relire pour la neutralité.
- Par défaut le site montre les votes sur l'ensemble des textes et les motions ; la case à cocher à gauche ajoute les 3700+ amendements et votes de procédure.
- Les anciens députés (remplacés ou démissionnaires) n'ont ni nom, ni siège dans le jeu de données « députés actifs ».
- Photos : liens vers le site de l'Assemblée ; initiales affichées si l'image est introuvable.
