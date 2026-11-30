#!/usr/bin/env python3
"""Télécharge et décompresse les données ouvertes de l'Assemblée nationale pour une législature.
    python3 scripts/fetch_data.py --legislature 15
Crée data/L15/scrutins/, data/L15/acteurs/ et (si disponible) data/L15/acteurs2/.
Les données ouvertes de scrutins commencent à la 14e législature (2012).
"""
import argparse, io, os, urllib.request, zipfile

base = "https://data.assemblee-nationale.fr/static/openData/repository"
# législature -> (scrutins, acteurs principaux, acteurs complémentaires facultatifs)
SOURCES = {
    "14": (f"{base}/14/loi/scrutins/Scrutins_XIV.xml.zip",
           f"{base}/14/amo/deputes_senateurs_ministres_legislatures_XIV/AMO20_dep_sen_min_tous_mandats_et_organes_XIV.json.zip", None),
    "15": (f"{base}/15/loi/scrutins/Scrutins_XV.xml.zip",
           f"{base}/15/amo/deputes_senateurs_ministres_legislature/AMO20_dep_sen_min_tous_mandats_et_organes_XV.json.zip", None),
    "16": (f"{base}/16/loi/scrutins/Scrutins.xml.zip",
           f"{base}/16/amo/tous_acteurs_mandats_organes_xi_legislature/AMO30_tous_acteurs_tous_mandats_tous_organes_historique.json.zip",
           f"{base}/16/amo/deputes_senateurs_ministres_legislature/AMO20_dep_sen_min_tous_mandats_et_organes.json.zip"),
    "17": (f"{base}/17/loi/scrutins/Scrutins.xml.zip",
           f"{base}/17/amo/deputes_actifs_mandats_actifs_organes_divises/AMO40_deputes_actifs_mandats_actifs_organes_divises.json.zip",
           f"{base}/17/amo/deputes_senateurs_ministres_legislature/AMO20_dep_sen_min_tous_mandats_et_organes.json.zip"),
}


def get(url, dest, optional=False):
    print("Téléchargement", url)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "votes-deputes/1.0"})
        data = urllib.request.urlopen(req, timeout=600).read()
        os.makedirs(dest, exist_ok=True)
        zipfile.ZipFile(io.BytesIO(data)).extractall(dest)
        print("  ->", dest)
    except Exception as e:
        if not optional:
            raise
        print("  (source facultative indisponible, ignorée :", e, ")")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--legislature", default="17")
    ap.add_argument("--url-scrutins")
    ap.add_argument("--url-acteurs")
    a = ap.parse_args()
    L = a.legislature
    sc, ac, ac2 = SOURCES[L]
    root = f"data/L{L}"
    get(a.url_scrutins or sc, f"{root}/scrutins")
    get(a.url_acteurs or ac, f"{root}/acteurs")
    if ac2:
        get(ac2, f"{root}/acteurs2", optional=True)
