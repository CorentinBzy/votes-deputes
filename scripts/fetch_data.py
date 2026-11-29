#!/usr/bin/env python3
"""Télécharge et décompresse les données ouvertes de l'Assemblée nationale.
À lancer sur VOTRE ordinateur (internet normal) :
    python3 scripts/fetch_data.py --legislature 16
Crée data/scrutins/ (tous les scrutins XML) et data/acteurs/ (députés + groupes).
Si une adresse a changé, retrouvez la bonne sur https://data.assemblee-nationale.fr
(rubriques « Scrutins » et « Députés, acteurs et organes ») et passez-la avec --url-scrutins / --url-acteurs.
"""
import argparse, io, os, urllib.request, zipfile

ap = argparse.ArgumentParser()
ap.add_argument("--legislature", default="16")
ap.add_argument("--url-scrutins")
ap.add_argument("--url-acteurs")
a = ap.parse_args()
L = a.legislature
base = "https://data.assemblee-nationale.fr/static/openData/repository"
urls = {
    "data/scrutins": a.url_scrutins or f"{base}/{L}/loi/scrutins/Scrutins.xml.zip",
    "data/acteurs": a.url_acteurs or (
        f"{base}/{L}/amo/tous_acteurs_mandats_organes_xi_legislature/AMO30_tous_acteurs_tous_mandats_tous_organes_historique.json.zip"
        if L == "16" else
        f"{base}/{L}/amo/deputes_actifs_mandats_actifs_organes_divises/AMO40_deputes_actifs_mandats_actifs_organes_divises.json.zip"),
}
# Source complémentaire (facultative) : tous les acteurs de la législature, anciens députés compris,
# pour retrouver le nom de ceux qui ont quitté l'Assemblée en cours de mandat.
optional = {
    "data/acteurs2": f"{base}/{L}/amo/deputes_senateurs_ministres_legislature/AMO20_dep_sen_min_tous_mandats_et_organes.json.zip",
}
for dest, url in list(urls.items()) + list(optional.items()):
    print("Téléchargement", url)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "votes-deputes/1.0"})
        data = urllib.request.urlopen(req, timeout=300).read()
        os.makedirs(dest, exist_ok=True)
        zipfile.ZipFile(io.BytesIO(data)).extractall(dest)
        print("  ->", dest)
    except Exception as e:
        if dest in optional:
            print("  (source facultative indisponible, ignorée :", e, ")")
        else:
            raise
