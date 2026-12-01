"use strict";
(() => {
const $ = (s) => document.querySelector(s);
const main = $("#main");
let D, SEATS = [], SEATMODE = false, MAXSEAT = 0, ALL = false, CUR_M = "", CUR_G = "";
let LEG = 17, GOV = [];  // législature chargée ; gouvernements choisis (liste vide = tous)
const ERAS = [[14, "Hollande", "2012–2017"], [15, "Macron 1", "2017–2022"], [16, "Macron 2", "2022–2024"], [17, "Macron 2", "depuis 2024"]];
// Gouvernements (Premiers ministres) : début, fin (null = en cours)
const GOUVS = [
  ["Ayrault", "2012-05-16", "2014-03-31"], ["Valls", "2014-04-01", "2016-12-05"], ["Cazeneuve", "2016-12-06", "2017-05-14"],
  ["Philippe", "2017-05-15", "2020-07-02"], ["Castex", "2020-07-03", "2022-05-15"], ["Borne", "2022-05-16", "2024-01-08"],
  ["Attal", "2024-01-09", "2024-09-04"], ["Barnier", "2024-09-05", "2024-12-12"], ["Bayrou", "2024-12-13", "2025-09-09"],
  ["Lecornu", "2025-09-10", null],
];
let GSEL = null;      // groupes affichés dans la vue Mesure (null = tous)
let FACES = true;     // true : têtes + noms ; false : noms seuls
const groupOn = (gid) => !GSEL || GSEL.has(gid);
const vt = (s, i) => { const c = s.votes[i]; return c === "." || c === undefined ? undefined : c; };
function kindOf(s) {
  const t = s.titre.toLowerCase();
  if (/^(l'|le |les )?(sous-)?amendem/.test(t)) return "amendement";
  if (t.startsWith("la motion de censure")) return "motion";
  if (/suspension de séance|rappel au règlement|clôture|vérification|renvoi en commission|question préalable|motion de rejet|motion de renvoi|exception d'irrecevabilité|passage à la discussion|ordre du jour|réserve/.test(t)) return "procedure";
  if (t.startsWith("l'ensemble")) return "ensemble";
  if (/^(l'|les )articles?/.test(t)) return "article";
  return "autre";
}
const important = (s) => s.kind === "ensemble" || s.kind === "motion" || s.kind === "autre" || s.type === "SPS" || s.type === "MOC";
const inGov = (s) => !GOV.length || GOV.some((g) => s.date >= g[1] && (!g[2] || s.date <= g[2]));
const periodLabel = () => (GOV.length ? "gouvernement" + (GOV.length > 1 ? "s " : " ") + GOV.map((g) => g[0]).join(", ") : "toute la législature");
const visible = () => D.scrutins.filter((s) => inGov(s) && (ALL || important(s)));
function autoResume(s) {
  const auteur = (s.titre.match(/\bde (M\.|Mme) ([^,]+?)(?: et | à | après | avant | au | aux | sur |,|$)/) || [])[2];
  const issue = s.sort === "adopté" ? "adopté" : "rejeté";
  switch (s.kind) {
    case "amendement": return `Proposition de modification du texte${auteur ? ", déposée par " + auteur : ""}. Elle a été ${issue === "adopté" ? "adoptée" : "rejetée"}.`;
    case "article": return `Vote sur un article du texte. Il a été ${issue}.`;
    case "ensemble": return /résolution/.test(s.titre) ? `Vote final sur une prise de position de l'Assemblée, sans valeur de loi. Elle a été ${issue === "adopté" ? "adoptée" : "rejetée"}.` : `Vote final sur l'ensemble du texte. Il a été ${issue}.`;
    case "motion": return `Vote pouvant faire tomber le gouvernement (289 voix nécessaires). Motion ${issue === "adopté" ? "adoptée" : "rejetée"}.`;
    case "procedure": return `Vote sur l'organisation du débat. Il a été ${issue}.`;
    default: return `Vote ${issue}.`;
  }
}
const KIND = { amendement: "Amendement", article: "Article", ensemble: "Vote sur l'ensemble", motion: "Motion de censure", procedure: "Procédure", autre: "Autre vote" };
const LBL = { p: "Pour", c: "Contre", a: "Abstention" };
const CLS = { p: "pour", c: "contre", a: "abstention" };

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
const svg = (tag, attrs) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  return e;
};
const norm = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fmtDate = (d) => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const full = (d) => (d.prenom ? d.prenom + " " : "") + d.nom;
const gcode = (d) => D.groupes[d.groupe].code;
const gname = (gid) => D.groupes[gid].nom;

/* ---------- Hémicycle : positions fixes (gauche → droite, groupe par groupe) ---------- */
function layout(n) {
  const W = 1000, cx = 500, cy = 500, Rout = 470, Rin = 180;
  const rows = Math.max(3, Math.round(n / 58));
  const step = (Rout - Rin) / (rows - 1);
  const radii = Array.from({ length: rows }, (_, i) => Rin + i * step);
  const S = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.round((n * r) / S));
  counts[rows - 1] += n - counts.reduce((a, b) => a + b, 0);
  const pts = [];
  radii.forEach((r, ri) => {
    const c = counts[ri];
    for (let i = 0; i < c; i++) {
      const th = c === 1 ? Math.PI / 2 : Math.PI - (i / (c - 1)) * Math.PI;
      pts.push({ x: cx + r * Math.cos(th), y: cy - r * Math.sin(th), th, r });
    }
  });
  pts.sort((a, b) => b.th - a.th || a.r - b.r);
  const rad = Math.max(4, Math.min(step * 0.46, (Math.PI * Rin) / counts[0] * 0.46));
  return { pts, rad, W, H: 520 };
}

function hemicycle(votes, hlIdx) {
  const { pts, rad, W, H } = SEATS;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "hemi", role: "img",
    "aria-label": "Plan simplifié de l'hémicycle : chaque point est un siège" });
  const put = (p, i) => {
    const d = D.deputes[i];
    if (!p || !d) return;
    const v = votes && votes[i] !== "." ? votes[i] : null;
    const c = svg("circle", { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: rad.toFixed(1),
      class: (v ? CLS[v] : "absent") + (hlIdx === i ? " hl" : "") + (groupOn(d.groupe) ? "" : " dim") });
    const t = svg("title"); t.textContent = `${full(d)} (${gcode(d)}) — ${v ? LBL[v] : "n'a pas voté"}`;
    c.append(t); s.append(c);
  };
  if (SEATMODE) {
    // siège n°1 = extrême droite ; les emplacements sans député restent vides (pointillés)
    pts.forEach((p) => s.append(svg("circle", { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: (rad * 0.55).toFixed(1), class: "empty" })));
    D.deputes.forEach((d, i) => { if (d.siege) put(pts[MAXSEAT - d.siege], i); });
  } else pts.forEach((p, i) => put(p, i));
  return s;
}

/* ---------- Composants ---------- */
function photo(d, vote) {
  const img = h("img", { class: "ph " + (vote ? CLS[vote] : ""), src: d.photo, alt: full(d), loading: "lazy", width: 72, height: 90 });
  img.onerror = () => {
    // photo de la législature absente : on tente celle de la 17e, sinon cadre blanc vide
    if (!img.dataset.retry && /\/tribun\/(\d+)\//.test(img.src) && !/\/tribun\/17\//.test(img.src)) {
      img.dataset.retry = "1"; img.src = img.src.replace(/\/tribun\/\d+\//, "/tribun/17/"); return;
    }
    img.replaceWith(h("span", { class: "av", role: "img", "aria-label": full(d) }));
  };
  return img;
}
function depCard(i, vote) {
  const d = D.deputes[i];
  return h("a", { class: "dep", href: "#d=" + d.id, style: "text-decoration:none;color:inherit" },
    photo(d, vote), h("span", { class: "nm" }, full(d)), h("span", { class: "gp" }, gcode(d)));
}
function lazyList(title, idxs, cls, vote) {
  const det = h("details", { class: "grp" },
    h("summary", {}, h("i", { class: "dot " + cls }), title, h("span", { class: "count" }, idxs.length + " député" + (idxs.length > 1 ? "s" : ""))));
  let done = false;
  det.addEventListener("toggle", () => {
    if (!det.open || done) return;
    done = true;
    const grid = h("div", { class: "grid" });
    let k = 0;
    const more = h("button", { class: "lk", style: "margin:0 14px 12px", onclick: () => draw() }, "Afficher la suite…");
    const draw = () => {
      idxs.slice(k, k + 60).forEach((i) => grid.append(depCard(i, vote)));
      k += 60;
      more.hidden = k >= idxs.length;
    };
    draw();
    det.append(grid, more);
  });
  return det;
}

/* ---------- Vues ---------- */
function face(i) {
  const d = D.deputes[i];
  const known = !!d.prenom;
  return h("a", { class: "face", href: "#d=" + d.id, title: known ? full(d) : "Ancien député (" + d.id + ")" },
    photo(d), h("span", {}, known ? full(d) : "Ancien député"));
}

function nameList(idxs, cls, title) {
  const shown = idxs.filter((i) => groupOn(D.deputes[i].groupe));
  const groups = new Map();
  shown.forEach((i) => { const g = D.deputes[i].groupe; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); });
  const order = [...groups.keys()].sort((x, y) => D.ordreGroupes.indexOf(D.groupes[x].code) - D.ordreGroupes.indexOf(D.groupes[y].code));
  const body = h("div", { class: "body" });
  if (!shown.length) body.append(h("div", { class: "empty-col" }, "Aucun député"));
  order.forEach((g) => {
    const list = groups.get(g).sort((x, y) => norm(D.deputes[x].nom).localeCompare(norm(D.deputes[y].nom)));
    body.append(h("div", { class: "gb" },
      h("h4", {}, `${D.groupes[g].code} · ${list.length}`),
      FACES ? h("div", { class: "faces" }, list.map(face))
            : h("ul", {}, list.map((i) => h("li", {}, h("a", { href: "#d=" + D.deputes[i].id }, D.deputes[i].prenom ? full(D.deputes[i]) : "Ancien député (" + D.deputes[i].id + ")"))))));
  });
  const total = shown.length === idxs.length ? idxs.length : `${shown.length} / ${idxs.length}`;
  return h("section", { class: "vcol " + cls }, h("header", {}, h("span", {}, title), h("span", {}, total)), body);
}

function viewMesure(s) {
  const ids = { p: [], c: [], a: [] };
  for (let i = 0; i < s.votes.length; i++) { const v = s.votes[i]; if (v !== ".") ids[v].push(i); }
  const sy = s.synthese || {};
  const info = h("div", {},
    h("div", { class: "eyebrow" }, `${fmtDate(s.date)} · ${KIND[s.kind]} · n°${s.numero}`),
    h("h2", { class: "titre" }, s.titre.charAt(0).toUpperCase() + s.titre.slice(1)),
    h("p", { class: "resume" }, s.resume || autoResume(s)),
    h("p", { class: "result" }, h("strong", {}, s.sort === "adopté" ? "Adopté" : "Rejeté"),
      h("span", { class: "n pour" }, `Pour ${sy.pour ?? ids.p.length}`),
      h("span", { class: "n contre" }, `Contre ${sy.contre ?? ids.c.length}`),
      h("span", { class: "n abst" }, `Abstention ${sy.abstentions ?? ids.a.length}`)));
  const head = h("section", { class: "head" }, info, h("div", { class: "hemi-box" }, hemicycle(s.votes),
    h("div", { class: "hlegend" },
      h("span", {}, h("i", { class: "i-pour" }), "Pour"), h("span", {}, h("i", { class: "i-contre" }), "Contre"),
      h("span", {}, h("i", { class: "i-abst" }), "Abstention"), h("span", {}, h("i", { class: "i-none" }), "N'a pas voté"))));
  main.replaceChildren(head,
    h("div", { class: "vcols" },
      nameList(ids.p, "pour", "Pour"), nameList(ids.c, "contre", "Contre"), nameList(ids.a, "abstention", "Abstention")),
    h("p", { class: "foot" }, "Résumés générés automatiquement à partir des intitulés officiels ; ils ne remplacent pas le texte de la loi. Hémicycle : un point = un siège, blanc = n'a pas voté."));
}

function voteRow(s, v, showSummary = true) {
  return h("li", {},
    h("span", { class: "chip " + (v ? CLS[v] : "absent") }, v ? LBL[v] : "N'a pas voté"),
    h("button", { class: "lk", onclick: () => go("m=" + s.id) }, s.titre.charAt(0).toUpperCase() + s.titre.slice(1)),
    h("div", { class: "when" }, fmtDate(s.date) + (s.theme ? " · " + s.theme : "") + " · " + (s.sort === "adopté" ? "adopté" : "rejeté")),
    showSummary ? h("div", { class: "small muted" }, s.resume || autoResume(s)) : null);
}

function viewDepute(i, limit = 15) {
  const d = D.deputes[i];
  const list = h("ul", { class: "vl" });
  const VIS = visible();
  VIS.slice(0, limit).forEach((s) => list.append(voteRow(s, vt(s, i))));
  const more = VIS.length > limit
    ? h("button", { class: "lk", onclick: () => viewDepute(i, limit + 30) }, "Voir plus de scrutins") : null;
  const t = { p: 0, c: 0, a: 0, n: 0 };
  VIS.forEach((s) => t[vt(s, i) || "n"]++);
  main.replaceChildren(
    h("section", { class: "card" },
      h("div", { class: "hd" }, photo(d), h("div", {},
        h("h2", {}, full(d)),
        h("div", { class: "muted" }, gname(d.groupe) + (d.groupeActuel ? ` (aujourd'hui : ${d.groupeActuel})` : "")),
        d.departement ? h("div", { class: "muted small" }, `${d.departement}, circonscription ${d.circo}`) : null,
        h("div", { class: "small", style: "margin-top:6px" },
          `Sur ${VIS.length} scrutins${ALL ? "" : " importants"} : ${t.p} pour · ${t.c} contre · ${t.a} abstention · ${t.n} sans vote`)))),
    h("section", { class: "card" }, h("h3", {}, "Derniers votes"), list, more));
}

function viewGroupe(gid, limit = 30) {
  const g = D.groupes[gid];
  const members = D.deputes.map((d, i) => [d, i]).filter(([d]) => d.groupe === gid).map(([, i]) => i);
  const cols = { v: [], d: [] };
  let win = 0, lose = 0, abst = 0, nP = 0, nC = 0;
  visible().forEach((s) => {
    const n = { p: 0, c: 0, a: 0 };
    members.forEach((i) => { const v = vt(s, i); if (v) n[v]++; });
    const tot = n.p + n.c + n.a;
    if (!tot) return;
    const pos = n.p >= n.c && n.p >= n.a ? "p" : n.c >= n.a ? "c" : "a";
    const adopte = s.sort === "adopté";
    if (pos === "p") nP++; else if (pos === "c") nC++;
    if (pos === "a") { abst++; return; }  // abstention : ni victoire ni défaite
    const res = (pos === "p") === adopte ? "victoire" : "défaite";
    if (res === "victoire") win++; else lose++;
    cols[res === "victoire" ? "v" : "d"].push({ s, n, pos });
  });
  const item = ({ s, n, pos }) => h("li", { class: "gi" },
    h("div", { class: "d" }, `${fmtDate(s.date)} · ${s.sort === "adopté" ? "texte adopté" : "texte rejeté"}`),
    h("button", { class: "lk", onclick: () => go("m=" + s.id) }, s.titre.charAt(0).toUpperCase() + s.titre.slice(1)),
    h("div", { class: "d" }, `${n.p} pour · ${n.c} contre · ${n.a} abstention`, h("span", { class: "vd" }, pos === "p" ? "A voté pour" : "A voté contre")));
  const col = (key, cls, title) => {
    const list = cols[key];
    const ul = h("ul", { class: "gl" }, list.slice(0, limit).map(item));
    const more = list.length > limit ? h("button", { class: "lk more", onclick: () => viewGroupe(gid, limit + 30) }, `Voir plus (${list.length - limit})`) : null;
    return h("section", { class: "vcol " + cls }, h("header", {}, h("span", {}, title), h("span", {}, list.length)),
      h("div", { class: "body" }, list.length ? ul : h("div", { class: "empty-col" }, "Aucun vote"), more));
  };
  const pct = (v, t) => (t ? Math.round((v / t) * 100) : 0) + " %";
  const bar = (title, segs) => {
    const t = segs.reduce((x, [, v]) => x + v, 0);
    return h("div", { class: "gbar" }, h("h3", {}, title),
      h("div", { class: "track", role: "img", "aria-label": segs.map(([l, v]) => `${l} : ${v}`).join(", ") },
        ...segs.filter(([, v]) => v).map(([l, v, c]) => h("i", { style: `width:${(v / t) * 100}%;background:var(${c})`, title: `${l} : ${v}` }))),
      h("ul", { class: "key" }, ...segs.map(([l, v, c]) => h("li", {}, h("i", { style: `background:var(${c})` }), h("b", {}, v), ` ${l} (${pct(v, t)})`))));
  };
  const charts = (win + lose + abst)
    ? h("section", { class: "gcharts" },
        bar("Le groupe obtient-il gain de cause ?", [["victoires", win, "--win"], ["défaites", lose, "--lose"], ["abstentions", abst, "--abst"]]),
        bar("Comment vote le groupe ?", [["pour", nP, "--pour"], ["contre", nC, "--contre"], ["abstention", abst, "--abst"]]))
    : h("p", { class: "muted" }, "Aucun vote du groupe sur cette période.");
  const perGov = (g) => {
    let w = 0, l = 0, ab = 0;
    D.scrutins.filter((s) => (ALL || important(s)) && s.date >= g[1] && (!g[2] || s.date <= g[2])).forEach((s) => {
      const c = { p: 0, c: 0, a: 0 };
      members.forEach((i) => { const v = vt(s, i); if (v) c[v]++; });
      if (!(c.p + c.c + c.a)) return;
      const pos = c.p >= c.c && c.p >= c.a ? "p" : c.c >= c.a ? "c" : "a";
      if (pos === "a") ab++; else if ((pos === "p") === (s.sort === "adopté")) w++; else l++;
    });
    return [g[0], w, l, ab];
  };
  const byGov = GOV.length > 1
    ? h("section", { class: "gcharts one" }, h("h3", {}, "Gain de cause, gouvernement par gouvernement"),
        ...GOV.slice().sort((x, y) => x[1].localeCompare(y[1])).map(perGov).map(([nm, w, l, ab]) => {
          const t = w + l + ab || 1;
          return h("div", { class: "grow" }, h("span", { class: "gn" }, nm),
            h("div", { class: "track" }, ...[[w, "--win"], [l, "--lose"], [ab, "--abst"]].filter(([v]) => v).map(([v, c]) => h("i", { style: `width:${(v / t) * 100}%;background:var(${c})` }))),
            h("span", { class: "gv" }, `${w} victoires · ${l} défaites · ${ab} abst.`));
        }))
    : null;
  const detail = h("details", { class: "gdetail" }, h("summary", {}, "Voir le détail des victoires et défaites"),
    h("div", { class: "vcols two" }, col("v", "pour", "Victoires"), col("d", "contre", "Défaites")));
  const memb = h("section", { class: "membres" }, h("h3", {}, `Membres du groupe (${members.length})`),
    h("ul", {}, members.slice().sort((x, y) => norm(D.deputes[x].nom).localeCompare(norm(D.deputes[y].nom)))
      .map((i) => h("li", {}, h("a", { href: "#d=" + D.deputes[i].id }, full(D.deputes[i]))))));
  main.replaceChildren(
    h("section", { class: "ghead" }, h("div", { class: "eyebrow" }, "Groupe politique"), h("h2", { class: "titre" }, g.nom),
      h("p", { class: "result" }, h("strong", {}, `${g.code}`),
        h("span", { class: "n" }, `${members.length} députés`),
        h("span", { class: "n" }, `${win} victoires`), h("span", { class: "n" }, `${lose} défaites`), h("span", { class: "n small" }, `${abst} abstentions (non comptées)`),
        h("span", { class: "n small" }, (ALL ? "tous les scrutins" : "votes importants") + " · " + periodLabel())),
      h("p", { class: "note2" }, "Position du groupe = vote de la majorité de ses membres. Victoire : le groupe a voté pour un texte adopté ou contre un texte rejeté ; défaite : l'inverse.")),
    charts, byGov, detail, memb);
}

/* ---------- Navigation & filtres ---------- */
function setMode(m) {
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.mode === m));
  ["mesure", "depute", "groupe"].forEach((k) => ($("#f-" + k).hidden = k !== m));
}
function go(hash) { location.hash = hash; }
function route() {
  const [k, v] = (location.hash.slice(1) || "").split("=");
  if (k === "d") {
    const i = D.deputes.findIndex((d) => d.id === v);
    if (i >= 0) { setMode("depute"); return viewDepute(i); }
  } else if (k === "g" && D.groupes[v]) {
    setMode("groupe"); CUR_G = v; markActive("#list-groupe", v); return viewGroupe(v);
  }
  const s = D.scrutins.find((x) => x.id === v) || visible()[0];
  if (!s) { setMode("mesure"); return main.replaceChildren(h("p", { class: "muted", style: "padding:20px" }, "Aucun scrutin pour cette sélection.")); }
  setMode("mesure"); CUR_M = s.id; markActive("#list-mesure", s.id); viewMesure(s);
}

function markActive(sel, id) {
  document.querySelectorAll(sel + " button").forEach((b) => {
    const on = b.dataset.id === id;
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  });
  const el = document.querySelector(sel + " button.on");
  if (el) el.scrollIntoView({ block: "nearest" });
}

function fillMesures(q) {
  const nq = norm(q);
  const found = (nq ? D.scrutins.filter(inGov) : visible()).filter((s) => !nq || norm(s.titre).includes(nq));
  const ul = $("#list-mesure");
  ul.replaceChildren(...found.slice(0, 300).map((s) => h("li", {},
    h("button", { "data-id": s.id, onclick: () => go("m=" + s.id) },
      h("span", { class: "d" }, `${fmtDate(s.date)} · ${s.sort === "adopté" ? "adopté" : "rejeté"}`),
      h("span", { class: "t" }, s.titre.charAt(0).toUpperCase() + s.titre.slice(1)),
      ))));
  if (found.length > 300) ul.append(h("li", { class: "more" }, `… ${found.length - 300} autres : affinez avec le mot-clé`));
  if (!found.length) ul.append(h("li", { class: "more" }, "Aucun résultat"));
  markActive("#list-mesure", CUR_M);
}

const THEMES = [["eysee", "Foncé"], ["graphite", "Graphite"], ["clair", "Clair"]];
function initTheme() {
  let cur = "eysee";
  try { cur = localStorage.getItem("theme") || cur; } catch (e) {}
  if (!THEMES.some(([k]) => k === cur)) cur = "eysee";
  const apply = () => {
    document.documentElement.dataset.theme = cur;
    $("#theme").textContent = "Thème : " + THEMES.find(([k]) => k === cur)[1];
    try { localStorage.setItem("theme", cur); } catch (e) {}
  };
  $("#theme").addEventListener("click", () => { cur = THEMES[(THEMES.findIndex(([k]) => k === cur) + 1) % THEMES.length][0]; apply(); });
  apply();
}

function buildGroupFilter() {
  const gids = Object.keys(D.groupes).sort((x, y) => D.ordreGroupes.indexOf(D.groupes[x].code) - D.ordreGroupes.indexOf(D.groupes[y].code));
  const box = $("#gchips");
  box.replaceChildren();
  const refresh = refreshGroups;
  gids.forEach((gid) => box.append(h("button", { type: "button", "data-id": gid, "aria-pressed": "true", title: D.groupes[gid].nom, onclick: () => {
    const cur = GSEL ? new Set(GSEL) : new Set(gids);
    if (cur.has(gid)) cur.delete(gid); else cur.add(gid);
    GSEL = cur.size === gids.length ? null : cur;
    refresh();
  } }, D.groupes[gid].code)));
}
function refreshGroups() {
  $("#gchips").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(groupOn(b.dataset.id))));
  if (location.hash.startsWith("#g=") || location.hash.startsWith("#d=")) return;
  route();
}
function buildGov() {
  const dates = D.scrutins.map((s) => s.date).sort();
  const lo = dates[0], hi = dates[dates.length - 1];
  const list = GOUVS.filter(([, d, f]) => d <= hi && (!f || f >= lo));
  const box = $("#govs");
  const pick = (g) => {
    if (g === null) GOV = []; else GOV = GOV.includes(g) ? GOV.filter((x) => x !== g) : [...GOV, g];
    buildGov(); fillMesures($("#q-mesure").value);
    const hs = location.hash, cur = D.scrutins.find((s) => s.id === CUR_M);
    if (!hs.startsWith("#d=") && !hs.startsWith("#g=") && !(cur && inGov(cur))) {
      CUR_M = ""; try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }
    route();
  };
  box.replaceChildren(h("span", { class: "lbl" }, "Gouvernement"),
    h("button", { type: "button", "aria-pressed": String(!GOV.length), onclick: () => pick(null) }, "Tous"),
    ...list.map((g) => h("button", { type: "button", "aria-pressed": String(GOV.includes(g)), title: `${fmtDate(g[1])} → ${g[2] ? fmtDate(g[2]) : "en cours"}`, onclick: () => pick(g) }, g[0])));
}
function buildEras() {
  $("#eras").replaceChildren(...ERAS.map(([n, pres, per]) => h("button", { type: "button", "aria-pressed": String(n === LEG), onclick: () => switchLeg(n) },
    h("b", {}, pres), h("span", {}, `${n}e · ${per}`))));
}
async function switchLeg(n) {
  if (n === LEG && D) return;
  try { history.replaceState(null, "", n === 17 ? location.pathname : "?l=" + n); } catch (e) {}
  main.replaceChildren(h("p", { class: "muted", style: "padding:20px" }, "Chargement de la législature…"));
  try { await loadLeg(n); } catch (e) {
    try { history.replaceState(null, "", LEG === 17 ? location.pathname : "?l=" + LEG); } catch (e2) {}
    const b = $("#banner"); b.textContent = `${n}e législature : ${e.message}.`; b.hidden = false;
    buildEras(); route();
  }
}

async function loadLeg(n) {
  const r = await fetch(`data/L${n}.json`);
  if (!r.ok) throw new Error(r.status === 404 ? "ces données ne sont pas encore générées (la mise à jour automatique les ajoutera)" : "erreur " + r.status);
  D = await r.json(); LEG = n; GSEL = null; GOV = []; CUR_M = "";
  $("#q-mesure").value = ""; $("#q-depute").value = ""; $("#res-depute").replaceChildren();
  MAXSEAT = Math.max(0, ...D.deputes.map((d) => d.siege || 0));
  SEATMODE = D.deputes.filter((d) => d.siege).length >= D.deputes.length / 2;
  D.scrutins.forEach((s) => (s.kind = kindOf(s)));
  SEATS = layout(SEATMODE ? MAXSEAT : D.deputes.length);
  $("#meta").textContent = `${D.legislature}e législature · ${D.scrutins.length} scrutins publics · ${D.deputes.length} députés · données du ${D.genere}`;
  $("#credits").textContent = "Scrutins publics de l'Assemblée nationale · " + $("#meta").textContent;
  const warn = [];
  if (!D.donneesReference) warn.push("Mode démonstration : les noms et photos des députés ne sont pas encore chargés (identifiants affichés à la place) et les noms de groupes sont déduits de leur effectif.");
  else if (D.nomsManquants) warn.push(`${D.nomsManquants} anciens députés (remplacés ou démissionnaires) n'ont pas de nom dans les données chargées : leur identifiant PA… est affiché à la place.`);
  const b = $("#banner"); b.textContent = warn.join(" "); b.hidden = !warn.length;
  buildEras(); buildGov(); buildGroupFilter(); fillMesures("");
  const gids = Object.entries(D.groupes).sort(([, a], [, b2]) => D.ordreGroupes.indexOf(a.code) - D.ordreGroupes.indexOf(b2.code)).map(([id]) => id);
  CUR_G = gids[0];
  $("#list-groupe").replaceChildren(...gids.map((id) => h("li", {},
    h("button", { "data-id": id, onclick: () => go("g=" + id) }, h("span", { class: "t" }, D.groupes[id].nom), h("span", { class: "r" }, D.groupes[id].code)))));
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  setMode("mesure");
  route();
}

async function init() {
  initTheme();
  const q = parseInt(new URLSearchParams(location.search).get("l"), 10);
  const start = ERAS.some(([n]) => n === q) ? q : 17;
  await loadLeg(start);
  $("#q-mesure").addEventListener("input", (e) => fillMesures(e.target.value));
  $("#all").addEventListener("change", (e) => { ALL = e.target.checked; fillMesures($("#q-mesure").value); route(); });
  $("#g-all").addEventListener("click", () => { GSEL = null; refreshGroups(); });
  $("#g-none").addEventListener("click", () => { GSEL = new Set(); refreshGroups(); });
  document.querySelectorAll("#seg button").forEach((b) => b.addEventListener("click", () => {
    FACES = b.dataset.view === "faces";
    document.querySelectorAll("#seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    refreshGroups();
  }));
  $("#q-depute").addEventListener("input", (e) => {
    const q = norm(e.target.value), ul = $("#res-depute");
    ul.replaceChildren();
    if (q.length < 2) return;
    D.deputes.filter((d) => norm(full(d) + " " + d.id).includes(q)).slice(0, 40).forEach((d) =>
      ul.append(h("li", {}, h("button", { onclick: () => go("d=" + d.id) }, h("span", {}, full(d)), h("span", { class: "muted small" }, gcode(d))))));
  });
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    const m = b.dataset.mode; setMode(m);
    if (m === "mesure") { const f = visible()[0]; if (f) go("m=" + (CUR_M || f.id)); }
    if (m === "groupe") go("g=" + CUR_G);
    if (m === "depute") { main.replaceChildren(h("section", { class: "card" }, h("p", { class: "muted" }, "Tapez un nom dans le filtre de gauche."))); $("#q-depute").focus(); }
  }));
  window.addEventListener("hashchange", route);
}
init().catch((e) => { main.textContent = "Impossible de charger les données : " + e.message; });
})();
