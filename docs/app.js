"use strict";
(() => {
const $ = (s) => document.querySelector(s);
const main = $("#main");
let D, SEATS = [], SEATMODE = false, MAXSEAT = 0, ALL = false, CUR_M = "", CUR_G = "";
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
const visible = () => D.scrutins.filter((s) => ALL || important(s));
function autoResume(s) {
  const t = s.titre.replace(/\.$/, "");
  const txt = (t.match(/((?:projet|proposition) de (?:loi|résolution)[^()]*?)(?: \(|$)/) || [])[1];
  const auteur = (t.match(/\bde (M\.|Mme) ([^,]+?)(?: et | à | après | avant | au | aux | sur |,|$)/) || [])[2];
  const issue = s.sort === "adopté" ? "adopté" : "rejeté";
  const ctx = txt ? ` Texte concerné : « ${txt.trim()} ».` : "";
  const AMD = "Un amendement est une proposition de modification d'un texte de loi en cours d'examen.";
  switch (s.kind) {
    case "amendement": return `${AMD}${auteur ? " Celui-ci a été déposé par " + auteur + "." : ""}${ctx} Il a été ${issue}.`;
    case "article": return `Vote sur un article du texte, c'est-à-dire sur une partie précise de la loi.${ctx} Il a été ${issue}.`;
    case "ensemble": return /résolution/.test(t)
      ? `Vote final sur une proposition de résolution : une prise de position de l'Assemblée, sans valeur de loi.${ctx} Elle a été ${issue}.`
      : `Vote final sur l'ensemble du texte.${ctx} Le texte a été ${issue}. ${s.sort === "adopté" ? "Un texte adopté continue son parcours (Sénat, promulgation…)." : ""}`;
    case "motion": return "Une motion de censure est un vote qui peut faire tomber le gouvernement. Elle ne passe que si au moins 289 députés (majorité absolue) la votent. Elle a été " + issue + ".";
    case "procedure": return `Vote sur une question de procédure (organisation du débat).${ctx} Il a été ${issue}.`;
    default: return `Vote ${issue}.${ctx}`;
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
  const rad = Math.max(4, Math.min(step * 0.4, (Math.PI * Rin) / counts[0] * 0.4));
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
      class: (v ? CLS[v] : "absent") + (hlIdx === i ? " hl" : "") });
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
  img.onerror = () => img.replaceWith(h("span", { class: "av", "aria-label": full(d) }, d.prenom ? d.prenom[0] + d.nom[0] : d.nom.replace(/^PA/, "").slice(-3)));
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
function nameList(idxs, cls, title) {
  const groups = new Map();
  idxs.forEach((i) => { const g = D.deputes[i].groupe; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); });
  const order = [...groups.keys()].sort((x, y) => D.ordreGroupes.indexOf(D.groupes[x].code) - D.ordreGroupes.indexOf(D.groupes[y].code));
  const body = h("div", { class: "body" });
  if (!idxs.length) body.append(h("div", { class: "empty-col" }, "Aucun député"));
  order.forEach((g) => {
    const list = groups.get(g).sort((x, y) => norm(D.deputes[x].nom).localeCompare(norm(D.deputes[y].nom)));
    body.append(h("div", { class: "gb" },
      h("h4", {}, `${D.groupes[g].code} · ${list.length}`),
      h("ul", {}, list.map((i) => h("li", {}, h("a", { href: "#d=" + D.deputes[i].id }, full(D.deputes[i])))))));
  });
  return h("section", { class: "vcol " + cls }, h("header", {}, h("span", {}, title), h("span", {}, idxs.length)), body);
}

function viewMesure(s) {
  const ids = { p: [], c: [], a: [] };
  for (let i = 0; i < s.votes.length; i++) { const v = s.votes[i]; if (v !== ".") ids[v].push(i); }
  const sy = s.synthese || {};
  const head = h("section", { class: "head" },
    h("div", { class: "eyebrow" }, `Scrutin n°${s.numero} · ${fmtDate(s.date)}` + (s.theme ? " · " + s.theme : "") + " · " + KIND[s.kind]),
    h("h2", { class: "titre" }, s.titre.charAt(0).toUpperCase() + s.titre.slice(1)),
    h("p", { class: "resume" }, s.resume || autoResume(s)),
    h("p", { class: "note" }, s.resume ? "Explication simplifiée rédigée à partir de l'intitulé officiel ; elle ne remplace pas le texte de la loi." : "Explication générée automatiquement à partir de l'intitulé officiel ; elle ne remplace pas le texte de la loi."),
    h("p", { class: "result" }, h("strong", {}, s.sort === "adopté" ? "Adopté" : "Rejeté"),
      ` — pour ${sy.pour ?? ids.p.length} · contre ${sy.contre ?? ids.c.length} · abstention ${sy.abstentions ?? ids.a.length}`));
  const hemi = h("section", { class: "hemi-box" }, h("h3", {}, "Vue d'ensemble de l'hémicycle"), hemicycle(s.votes),
    h("p", {}, SEATMODE ? "Un point = un siège (gauche → droite). Blanc : n'a pas voté." : "Un point = un député, groupes de gauche à droite. Blanc : n'a pas voté."));
  main.replaceChildren(head,
    h("div", { class: "vcols" },
      nameList(ids.p, "pour", "Pour"), nameList(ids.c, "contre", "Contre"), nameList(ids.a, "abstention", "Abstention")),
    hemi);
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

function viewGroupe(gid, limit = 10) {
  const g = D.groupes[gid];
  const members = D.deputes.map((d, i) => [d, i]).filter(([d]) => d.groupe === gid).map(([, i]) => i);
  const list = h("ul", { class: "vl" });
  const VIS = visible();
  VIS.slice(0, limit).forEach((s) => {
    const c = { p: 0, c: 0, a: 0 };
    members.forEach((i) => { const v = vt(s, i); if (v) c[v]++; });
    const tot = members.length || 1;
    const li = voteRow(s, null);
    li.firstChild.replaceWith(h("span", { class: "chip", style: "background:" + g.couleur }, g.code));
    li.append(h("div", { class: "small", style: "margin-top:4px" },
      `${c.p} pour · ${c.c} contre · ${c.a} abstention · ${members.length - c.p - c.c - c.a} sans vote`),
      h("div", { class: "bar", "aria-hidden": "true" },
        h("i", { style: `width:${(c.p / tot) * 100}%;background:var(--pour)` }),
        h("i", { style: `width:${(c.c / tot) * 100}%;background:var(--contre)` }),
        h("i", { style: `width:${(c.a / tot) * 100}%;background:var(--abst)` })));
    list.append(li);
  });
  const more = VIS.length > limit ? h("button", { class: "lk", onclick: () => viewGroupe(gid, limit + 20) }, "Voir plus de scrutins") : null;
  const hl = h("details", { class: "grp" }, h("summary", {}, "Membres du groupe", h("span", { class: "count" }, members.length)));
  let built = false;
  hl.addEventListener("toggle", () => {
    if (!hl.open || built) return; built = true;
    hl.append(h("div", { class: "grid" }, members.map((i) => depCard(i))));
  });
  main.replaceChildren(
    h("section", { class: "card" },
      h("h2", {}, h("i", { class: "dot", style: "background:" + g.couleur }), g.nom),
      h("div", { class: "muted small" }, `${members.length} député(e)s dans les données chargées` + (g.verifie ? "" : " · nom du groupe déduit (voir bandeau)"))),
    h("section", { class: "card" }, h("h3", {}, "Derniers votes du groupe"), list, more),
    h("section", { class: "card" }, hl));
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
  const found = (nq ? D.scrutins : visible()).filter((s) => !nq || norm(s.titre).includes(nq));
  const ul = $("#list-mesure");
  ul.replaceChildren(...found.slice(0, 300).map((s) => h("li", {},
    h("button", { "data-id": s.id, onclick: () => go("m=" + s.id) },
      h("span", { class: "d" }, `${fmtDate(s.date)} · n°${s.numero}`),
      h("span", { class: "t" }, s.titre.charAt(0).toUpperCase() + s.titre.slice(1)),
      h("span", { class: "r" }, (s.sort === "adopté" ? "Adopté" : "Rejeté") + (s.synthese ? ` · ${s.synthese.pour} pour, ${s.synthese.contre} contre` : ""))))));
  if (found.length > 300) ul.append(h("li", { class: "more" }, `… ${found.length - 300} autres : affinez avec le mot-clé`));
  if (!found.length) ul.append(h("li", { class: "more" }, "Aucun résultat"));
  markActive("#list-mesure", CUR_M);
}

async function init() {
  D = await (await fetch("data.json")).json();
  MAXSEAT = Math.max(0, ...D.deputes.map((d) => d.siege || 0));
  SEATMODE = D.deputes.filter((d) => d.siege).length >= D.deputes.length / 2;
  D.scrutins.forEach((s) => (s.kind = kindOf(s)));
  SEATS = layout(SEATMODE ? MAXSEAT : D.deputes.length);
  $("#meta").textContent = `${D.legislature}e législature · ${D.scrutins.length} scrutins publics · ${D.deputes.length} députés · données du ${D.genere}`;
  const warn = [];
  if (!D.donneesReference) warn.push("Mode démonstration : les noms et photos des députés ne sont pas encore chargés (identifiants affichés à la place) et les noms de groupes sont déduits de leur effectif.");
  else if (D.nomsManquants) warn.push(`${D.nomsManquants} anciens députés (remplacés ou démissionnaires) n'ont pas de nom dans les données chargées : leur identifiant PA… est affiché à la place.`);
  if (warn.length) { const b = $("#banner"); b.textContent = warn.join(" "); b.hidden = false; }

  fillMesures("");
  $("#q-mesure").addEventListener("input", (e) => fillMesures(e.target.value));

  $("#all").addEventListener("change", (e) => { ALL = e.target.checked; fillMesures($("#q-mesure").value); route(); });
  const gids = Object.entries(D.groupes).sort(([, a], [, b]) => D.ordreGroupes.indexOf(a.code) - D.ordreGroupes.indexOf(b.code)).map(([id]) => id);
  CUR_G = gids[0];
  $("#list-groupe").replaceChildren(...gids.map((id) => h("li", {},
    h("button", { "data-id": id, onclick: () => go("g=" + id) }, h("span", { class: "t" }, D.groupes[id].nom), h("span", { class: "r" }, D.groupes[id].code)))));

  $("#q-depute").addEventListener("input", (e) => {
    const q = norm(e.target.value), ul = $("#res-depute");
    ul.replaceChildren();
    if (q.length < 2) return;
    D.deputes.filter((d) => norm(full(d) + " " + d.id).includes(q)).slice(0, 40).forEach((d) =>
      ul.append(h("li", {}, h("button", { onclick: () => go("d=" + d.id) }, h("span", {}, full(d)), h("span", { class: "muted small" }, gcode(d))))));
  });

  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    const m = b.dataset.mode; setMode(m);
    if (m === "mesure") go("m=" + (CUR_M || visible()[0].id));
    if (m === "groupe") go("g=" + CUR_G);
    if (m === "depute") { main.replaceChildren(h("section", { class: "card" }, h("p", { class: "muted" }, "Tapez un nom dans le filtre de gauche."))); $("#q-depute").focus(); }
  }));

  window.addEventListener("hashchange", route);
  route();
}
init().catch((e) => { main.textContent = "Impossible de charger data.json : " + e.message; });
})();
