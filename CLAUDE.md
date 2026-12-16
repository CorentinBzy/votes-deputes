# Votes des députés

Site statique qui montre comment chaque député a voté aux scrutins publics de l'Assemblée nationale (hémicycle, listes pour / contre / abstention avec photos, filtres par mesure, député et parti). Projet de Corentin, interface en français.
En ligne : https://corentinbzy.github.io/votes-deputes/ (GitHub Pages, dossier `docs/`).

- `docs/` : le site (`index.html`, `app.js`, `style.css`, `data/`). Après une modification de `style.css` ou `app.js`, incrémenter le `?v=` dans `index.html` pour éviter le cache.
- `scripts/fetch_data.py` et `scripts/build_data.py` : téléchargent les données officielles (data.assemblee-nationale.fr) et reconstruisent `docs/data/` + `votes_deputes.xlsx`.
- `data/resumes.json` : résumés vulgarisés écrits à la main (clé = identifiant du scrutin).
- `.github/workflows/maj-donnees.yml` : mise à jour automatique toutes les 3 heures ; publie seulement s'il y a de nouveaux votes. Ne pas modifier `docs/data/` à la main ; récupérer les derniers commits du robot avant de pousser.
- Bouton maison en haut à gauche → `/` (menu « Mes applis », dépôt `CorentinBzy/corentinbzy.github.io`).
