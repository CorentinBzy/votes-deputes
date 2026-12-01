#!/usr/bin/env python3
"""
Convertit les scrutins publics de l'Assemblée nationale (open data XML)
en  docs/data.json  (pour le site)  et  votes_deputes.xlsx  (matrice colorée).

Usage :
  python3 scripts/build_data.py --scrutins data/scrutins [--acteurs data/acteurs] [--out docs] [--xlsx votes_deputes.xlsx]

--scrutins : dossier contenant les VTANR5L1xVnnn.xml (autant que vous voulez)
--acteurs  : (optionnel mais recommandé) dossier du jeu « Députés, acteurs et organes »
             (AMO10/AMO30 au format JSON ou XML, dézippé). Il apporte noms, groupes,
             couleurs, numéro de siège et photos.
"""
import argparse, glob, json, os, re, sys
import xml.etree.ElementTree as ET
from collections import defaultdict

NS = {"a": "http://schemas.assemblee-nationale.fr/referentiel"}
HERE = os.path.dirname(os.path.abspath(__file__))

# Ordre gauche -> droite de l'hémicycle (code court) + libellés/couleurs de repli.
ORDRE = ["GDR", "LFI", "ECO", "SOC", "RRDP", "LT", "LIOT", "DEM", "RE", "HOR", "AGIRENS", "LC", "UDI", "LR", "UDR", "RN", "NI"]
GROUPES_DEFAUT = {
    "GDR": ("Gauche démocrate et républicaine", "#c0392b"),
    "LFI": ("La France insoumise", "#cc2443"),
    "ECO": ("Écologiste", "#2e9e5b"),
    "SOC": ("Socialistes et apparentés", "#e8528a"),
    "LIOT": ("Libertés, indépendants, outre-mer et territoires", "#8e7cc3"),
    "DEM": ("Démocrate", "#f39c12"),
    "RE": ("Renaissance", "#f1c40f"),
    "HOR": ("Horizons", "#2aa7d8"),
    "LR": ("Les Républicains", "#2c5aa0"),
    "UDR": ("Union des droites pour la République", "#5b6c8f"),
    "RN": ("Rassemblement national", "#1f2d4d"),
    "NI": ("Non inscrits", "#8a8a8a"),
    "AGIRENS": ("Agir ensemble", "#4f9bd9"),
    "LC": ("Les Constructifs", "#6fa8dc"),
    "RRDP": ("Radical, républicain, démocrate et progressiste", "#d98c2b"),
    "LT": ("Libertés et territoires", "#8e7cc3"),
    "UDI": ("Union des démocrates et indépendants", "#4ab0d9"),
}
# Repli quand --acteurs est absent : identifiants de groupes de la 16e législature
# déduits de leur effectif. À VÉRIFIER (le jeu « organes » les remplace automatiquement).
ID_VERS_CODE_16 = {
    "PO800538": "RE", "PO800520": "RN", "PO800490": "LFI", "PO800508": "LR",
    "PO800484": "DEM", "PO800496": "SOC", "PO800514": "HOR", "PO800526": "ECO",
    "PO800502": "GDR", "PO800532": "LIOT", "PO793087": "NI",
}
APPLIQUER_MAP = False  # --mises-au-point pour les appliquer (les totaux ne collent alors plus au décompte officiel)
POSITIONS = ("pours", "contres", "abstentions", "nonVotants")
CODE_POS = {"pours": "pour", "contres": "contre", "abstentions": "abstention", "nonVotants": "absent"}


def txt(el, path, default=""):
    n = el.find(path)
    return (n.text or "").strip() if n is not None and n.text else default


def iter_scrutins(path):
    """Un fichier peut contenir un seul scrutin (législatures 16-17) ou tous (archives 14-15) : lecture en flux."""
    for _, el in ET.iterparse(path, events=("end",)):
        if el.tag.split("}")[-1] == "scrutin":
            yield el
            el.clear()


def parse_scrutin(root):
    type_vote = txt(root, "{*}typeVote/{*}codeTypeVote")
    votes = {}  # acteurRef -> (position, groupe organeRef)
    groupes = {}
    for g in root.findall(".//{*}ventilationVotes/{*}organe/{*}groupes/{*}groupe"):
        oid = txt(g, "{*}organeRef")
        groupes[oid] = {"membres": int(txt(g, "{*}nombreMembresGroupe", "0") or 0),
                        "position": txt(g, "{*}vote/{*}positionMajoritaire")}
        nom = g.find("{*}vote/{*}decompteNominatif")
        if nom is None:
            continue
        for pos in POSITIONS:
            blk = nom.find("{*}" + pos)
            if blk is None:
                continue
            for v in blk.findall("{*}votant"):
                ref = txt(v, "{*}acteurRef")
                if ref:
                    votes[ref] = (CODE_POS[pos], oid)
    # Mises au point : corrections publiées après le vote, elles priment.
    mp = root.find("{*}miseAuPoint")
    if mp is not None and APPLIQUER_MAP:
        for pos in POSITIONS:
            blk = mp.find("{*}" + pos)
            if blk is None:
                continue
            for v in blk.findall("{*}votant"):
                ref = txt(v, "{*}acteurRef")
                if ref:
                    old_grp = votes.get(ref, (None, ""))[1]
                    votes[ref] = (CODE_POS[pos], old_grp)
    dec = root.find("{*}syntheseVote/{*}decompte")
    synth = {k: int(txt(dec, "{*}" + k, "0") or 0) for k in
             ("votants", "suffragesExprimes", "nonVotants", "pour", "contre", "abstentions")} if dec is not None else {}
    return {
        "id": txt(root, "{*}uid"),
        "numero": int(txt(root, "{*}numero", "0") or 0),
        "date": txt(root, "{*}dateScrutin"),
        "legislature": txt(root, "{*}legislature"),
        "type": type_vote,
        "sort": txt(root, "{*}sort/{*}code"),
        "titre": re.sub(r"\s+", " ", txt(root, "{*}titre")),
        "demandeur": re.sub(r"\s+", " ", txt(root, "{*}demandeur/{*}texte")),
        "synthese": synth,
        "groupes": groupes,
    }, votes


def loadj(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def first(x):
    return x[0] if isinstance(x, list) and x else x


def load_acteurs(folder):
    """Lit le jeu AMO (JSON ou XML). Renvoie (acteurs, organes)."""
    acteurs, organes = {}, {}
    # --- JSON ---
    for p in glob.glob(os.path.join(folder, "**", "PA*.json"), recursive=True):
        a = loadj(p).get("acteur", {})
        uid = a.get("uid", {}).get("#text") if isinstance(a.get("uid"), dict) else a.get("uid")
        ident = a.get("etatCivil", {}).get("ident", {})
        mandats = a.get("mandats", {}).get("mandat", [])
        mandats = mandats if isinstance(mandats, list) else [mandats]
        acteurs[uid] = {"prenom": ident.get("prenom", ""), "nom": ident.get("nom", ""),
                        "mandats": [{
                            "type": m.get("typeOrgane"),
                            "organe": (m.get("organes") or {}).get("organeRef"),
                            "debut": m.get("dateDebut"), "fin": m.get("dateFin"),
                            "place": (m.get("mandature") or {}).get("placeHemicycle"),
                            "leg": m.get("legislature"),
                            "dep": ((m.get("election") or {}).get("lieu") or {}).get("departement"),
                            "circo": ((m.get("election") or {}).get("lieu") or {}).get("numCirco"),
                        } for m in mandats]}
    for p in glob.glob(os.path.join(folder, "**", "PO*.json"), recursive=True):
        o = loadj(p).get("organe", {})
        uid = o.get("uid")
        organes[uid] = {"type": o.get("codeType"), "libelle": o.get("libelle"),
                        "abrev": o.get("libelleAbrege") or o.get("libelleAbrev"),
                        "couleur": o.get("couleurAssociee")}
    if acteurs:
        return acteurs, organes
    # --- XML ---
    for p in glob.glob(os.path.join(folder, "**", "PA*.xml"), recursive=True):
        r = ET.parse(p).getroot()
        ns = {"a": r.tag.split("}")[0].strip("{")}
        uid = txt_ns(r, "a:uid", ns)
        acteurs[uid] = {"prenom": txt_ns(r, ".//a:ident/a:prenom", ns), "nom": txt_ns(r, ".//a:ident/a:nom", ns),
                        "mandats": [{"type": txt_ns(m, "a:typeOrgane", ns), "organe": txt_ns(m, "a:organes/a:organeRef", ns),
                                     "debut": txt_ns(m, "a:dateDebut", ns), "fin": txt_ns(m, "a:dateFin", ns),
                                     "place": txt_ns(m, "a:mandature/a:placeHemicycle", ns)}
                                    for m in r.findall(".//a:mandats/a:mandat", ns)]}
    for p in glob.glob(os.path.join(folder, "**", "PO*.xml"), recursive=True):
        r = ET.parse(p).getroot()
        ns = {"a": r.tag.split("}")[0].strip("{")}
        organes[txt_ns(r, "a:uid", ns)] = {"type": txt_ns(r, "a:codeType", ns), "libelle": txt_ns(r, "a:libelle", ns),
                                           "abrev": txt_ns(r, "a:libelleAbrege", ns), "couleur": txt_ns(r, "a:couleurAssociee", ns)}
    return acteurs, organes


def txt_ns(el, path, ns):
    n = el.find(path, ns)
    return (n.text or "").strip() if n is not None and n.text else ""


def code_groupe(abrev, libelle):
    s = (abrev or "").upper().replace(" ", "")
    table = {"GDR": "GDR", "LFI": "LFI", "LFI-NFP": "LFI", "LFI-NUPES": "LFI", "ECOLO": "ECO", "ECO": "ECO", "ECOS": "ECO",
             "SOC": "SOC", "LIOT": "LIOT", "DEM": "DEM", "MODEM": "DEM", "RE": "RE", "EPR": "RE", "EC": "RE",
             "HOR": "HOR", "LR": "LR", "DR": "LR", "RN": "RN", "NI": "NI", "UDR": "UDR", "DROITE": "LR", "LAREM": "RE", "GDR-NUPES": "GDR", "ECOLO-NUPES": "ECO",
             "LFI-NUPES": "LFI", "LFI-NFP": "LFI", "ECOS": "ECO", "NG": "SOC", "NUPES": "LFI",
             "SRC": "SOC", "FI": "LFI", "UMP": "LR", "LREM": "RE", "UAI": "UDI", "UDI-I": "UDI", "UDI-AGIR": "UDI", "AGIR": "UDI",
             "UDI-AGIR-LT": "UDI", "LT": "LT", "RRDP": "RRDP", "UDI": "UDI", "ECOLO": "ECO"}
    return table.get(s, s or "NI")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scrutins", required=True)
    ap.add_argument("--acteurs", nargs="+", help="un ou plusieurs dossiers AMO ; le premier a priorité, les dossiers absents sont ignorés")
    ap.add_argument("--out", default="docs")
    ap.add_argument("--xlsx", default=None, help="fichier Excel à écrire (facultatif)")
    ap.add_argument("--name", default="data", help="nom du fichier JSON produit (sans .json)")
    ap.add_argument("--resumes", default=os.path.join(HERE, "..", "data", "resumes.json"))
    ap.add_argument("--liste-csv", help="CSV « liste des députés » (identifiant;Prénom;Nom;Région;Département;Circonscription;Profession;Groupe…)")
    ap.add_argument("--mises-au-point", action="store_true", help="appliquer les corrections de vote publiées après coup")
    args = ap.parse_args()
    global APPLIQUER_MAP
    APPLIQUER_MAP = args.mises_au_point

    scrutins, votes_par_scrutin = [], {}
    for p in sorted(glob.glob(os.path.join(args.scrutins, "**", "*.xml"), recursive=True)):
        for el in iter_scrutins(p):
            s, v = parse_scrutin(el)
            if s["id"] in votes_par_scrutin:
                continue
            scrutins.append(s)
            votes_par_scrutin[s["id"]] = v
    scrutins = [s for s in scrutins if s["id"]]
    if not scrutins:
        raise SystemExit("Aucun scrutin lisible dans " + args.scrutins + " : format inattendu, rien n'est écrit.")
    scrutins.sort(key=lambda s: (s["date"], s["numero"]), reverse=True)  # plus récent d'abord

    acteurs, organes = ({}, {})
    liste = {}
    if args.liste_csv:
        import csv
        raw = open(args.liste_csv, "rb").read()
        try: txt_csv = raw.decode("utf-8-sig")
        except UnicodeDecodeError: txt_csv = raw.decode("latin-1")
        for r in csv.DictReader(txt_csv.splitlines(), delimiter=";"):
            liste["PA" + r["identifiant"].strip()] = r
        print(f"liste CSV: {len(liste)} députés")
    if args.acteurs:
        for folder in args.acteurs:
            if not os.path.isdir(folder):
                print(f"  (dossier ignoré : {folder})")
                continue
            a2, o2 = load_acteurs(folder)
            for k, v in a2.items():
                acteurs.setdefault(k, v)
            for k, v in o2.items():
                organes.setdefault(k, v)
        print(f"acteurs: {len(acteurs)}, organes: {len(organes)}")

    # --- groupe de chaque député : celui déclaré dans ses votes (le plus fréquent)
    cnt = defaultdict(lambda: defaultdict(int))
    for sid, v in votes_par_scrutin.items():
        for ref, (_, g) in v.items():
            if g:
                cnt[ref][g] += 1
    groupe_depute = {ref: max(c, key=c.get) for ref, c in cnt.items()}

    # --- métadonnées de groupes
    gids = sorted({g for c in cnt.values() for g in c} | {g for s in scrutins for g in s["groupes"]})
    groupes_meta = {}
    for gid in gids:
        if gid in organes:
            o = organes[gid]
            code = code_groupe(o["abrev"], o["libelle"])
            col = o["couleur"]
            col = ("#" + col.lstrip("#")) if col and re.fullmatch(r"#?[0-9A-Fa-f]{6}", col.strip()) else GROUPES_DEFAUT.get(code, ("", "#888"))[1]
            groupes_meta[gid] = {"code": code, "nom": o["libelle"] or code, "couleur": col, "verifie": True}
        else:
            code = ID_VERS_CODE_16.get(gid, "NI")
            nom, col = GROUPES_DEFAUT[code]
            groupes_meta[gid] = {"code": code, "nom": nom, "couleur": col, "verifie": False}
    # Un même groupe peut exister sous plusieurs identifiants (ancien/nouveau) : on fusionne par code.
    eff = defaultdict(int)
    for g in groupe_depute.values():
        eff[g] += 1
    canon = {}
    for gid, m in groupes_meta.items():
        same = [x for x, mm in groupes_meta.items() if mm["code"] == m["code"]]
        canon[gid] = max(same, key=lambda x: eff[x])
    groupe_depute = {r: canon.get(g, g) for r, g in groupe_depute.items()}
    used = set(groupe_depute.values())
    groupes_meta = {gid: m for gid, m in groupes_meta.items() if gid in used}
    rang = lambda gid: ORDRE.index(groupes_meta[gid]["code"]) if groupes_meta[gid]["code"] in ORDRE else 99

    # --- députés
    refs = list(groupe_depute)
    def place(ref):
        a = acteurs.get(ref)
        m = cur_mandat(ref)
        if m and m.get("place") and str(m["place"]).isdigit():
            return int(m["place"])
        return 10**6
    def cur_mandat(ref):
        a = acteurs.get(ref)
        ms = [m for m in (a["mandats"] if a else []) if m["type"] == "ASSEMBLEE"]
        return next((m for m in ms if not m.get("fin")), ms[-1] if ms else None)
    def nom(ref):
        a = acteurs.get(ref)
        return (a["nom"], a["prenom"]) if a else (ref, "")
    refs.sort(key=lambda r: (rang(groupe_depute[r]), place(r), nom(r)))
    LEG = scrutins[0]["legislature"] if scrutins else "16"
    deputes = []
    for i, r in enumerate(refs):
        n, p = nom(r)
        L = liste.get(r)
        cm = cur_mandat(r)
        if L and r not in acteurs:
            n, p = L["Nom"], L["Prénom"]
        num = re.sub(r"\D", "", r)
        deputes.append({
            "id": r, "nom": n, "prenom": p,
            "groupe": groupe_depute[r], "siege": place(r) if place(r) < 10**6 else None,
            "photo": f"https://www2.assemblee-nationale.fr/static/tribun/{LEG}/photos/{num}.jpg",
            "departement": (L["Département"] if L else (cm or {}).get("dep") or "") or "", "circo": (L["Numéro de circonscription"] if L else (cm or {}).get("circo") or "") or "",
            "groupeActuel": L["Groupe politique (abrégé)"] if L else "",
            "ordre": i,
        })
    idx = {d["id"]: i for i, d in enumerate(deputes)}

    # --- résumés vulgarisés (à relire !)
    resumes = {}
    if os.path.exists(args.resumes):
        resumes = loadj(args.resumes)

    out_sc = []
    for s in scrutins:
        v = votes_par_scrutin[s["id"]]
        arr = ["."] * len(deputes)  # une lettre par député : p pour, c contre, a abstention, . n'a pas voté
        for r, (pos, _) in v.items():
            if r in idx and pos != "absent":
                arr[idx[r]] = {"pour": "p", "contre": "c", "abstention": "a"}[pos]
        votes = "".join(arr)
        # contrôle de cohérence avec le décompte officiel
        tot = defaultdict(int)
        for pos, _ in v.values():
            tot[pos] += 1
        res = resumes.get(s["id"], {})
        out_sc.append({**{k: s[k] for k in ("id", "numero", "date", "type", "sort", "titre", "demandeur", "synthese")},
                       **({"resume": res["resume"], "theme": res.get("theme", "")} if res else {}),
                       "votes": votes})
        sy = s["synthese"]
        if sy and (tot["pour"] != sy.get("pour") or tot["contre"] != sy.get("contre") or tot["abstention"] != sy.get("abstentions")):
            print(f"  ⚠ {s['id']}: nominatif p/c/a = {tot['pour']}/{tot['contre']}/{tot['abstention']} vs officiel "
                  f"{sy.get('pour')}/{sy.get('contre')}/{sy.get('abstentions')} (mises au point incluses)")

    data = {"legislature": scrutins[0]["legislature"] if scrutins else "",
            "genere": __import__("datetime").date.today().isoformat(),
            "ordreGroupes": ORDRE, "groupes": groupes_meta, "deputes": deputes, "scrutins": out_sc,
            "donneesReference": bool(acteurs) or bool(liste),
            "nomsManquants": sum(1 for d in deputes if not d["prenom"])}
    os.makedirs(args.out, exist_ok=True)
    # Ne change la date de génération que si les données ont réellement changé (évite des mises à jour inutiles).
    prev_path = os.path.join(args.out, args.name + ".json")
    if os.path.exists(prev_path):
        try:
            prev = loadj(prev_path)
            if {k: v for k, v in prev.items() if k != "genere"} == {k: v for k, v in data.items() if k != "genere"}:
                data["genere"] = prev.get("genere", data["genere"])
        except Exception:
            pass
    with open(prev_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(deputes)} députés, {len(out_sc)} scrutins -> {prev_path}")
    if args.xlsx:
        write_xlsx(args.xlsx, data)


def write_xlsx(path, data):
    from openpyxl import Workbook
    from openpyxl.styles import PatternFill, Alignment, Font
    from openpyxl.utils import get_column_letter
    fills = {"p": PatternFill("solid", fgColor="2F6FDE"), "c": PatternFill("solid", fgColor="D93025"),
             "a": PatternFill("solid", fgColor="9AA0A6")}
    wb = Workbook(); ws = wb.active; ws.title = "Votes"
    ws.cell(1, 1, "Député (gauche → droite)").font = Font(bold=True)
    ws.cell(1, 2, "Groupe").font = Font(bold=True)
    for j, s in enumerate(data["scrutins"], start=3):
        c = ws.cell(1, j, f"n°{s['numero']} – {s['date']} – {s['titre'][:120]}")
        c.alignment = Alignment(wrap_text=True, vertical="top", text_rotation=90)
        ws.column_dimensions[get_column_letter(j)].width = 4
    ws.row_dimensions[1].height = 220
    for i, d in enumerate(data["deputes"], start=2):
        ws.cell(i, 1, f"{d['prenom']} {d['nom']}".strip())
        ws.cell(i, 2, data["groupes"][d["groupe"]]["code"])
        for j, s in enumerate(data["scrutins"], start=3):
            code = s["votes"][d["ordre"]]
            if code in fills:
                ws.cell(i, j).fill = fills[code]
    ws.column_dimensions["A"].width = 32; ws.column_dimensions["B"].width = 8
    ws.freeze_panes = "C2"
    leg = wb.create_sheet("Légende")
    for r, (t, k) in enumerate([("Pour", "p"), ("Contre", "c"), ("Abstention", "a")], start=1):
        leg.cell(r, 1, t).fill = fills[k]
    leg.cell(4, 1, "Case vide = absent / n'a pas pris part au vote")
    wb.save(path)
    print("Excel ->", path)


if __name__ == "__main__":
    main()
