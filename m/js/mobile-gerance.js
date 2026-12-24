/* K-BDD mobile, espace Gérance (adresses #/g/…) : consultation seule.
   Tout vient du résumé calculé sur le PC et rangé dans la sauvegarde (S.db.gerance.mobile, js/gerance-mobile.js) : mêmes chiffres que les pages du PC,
   aucun calcul de gérance refait ici. Les statuts et explications saisis sur le PC (comptes d'attente, mois d'honoraires) se lisent dans la même sauvegarde.
   K.mobileGerance(outils) est appelé par js/mobile.js, qui garde l'en-tête, les onglets et le chargement de la base. */
(function (K) {
  "use strict";
  K.mobileGerance = (O) => {
    const { U, S } = K, { h, $, $$, memo, pastille, ligne, section, svg, afficher, bandeauBase, jourLong, prioHtml, lienBase } = O;
    const nb = (n) => Number(n || 0).toLocaleString("fr-FR"), euro = (v) => U.euro(v), euro0 = (v) => `${nb(Math.round(v))}\u00a0€`;
    const pct = (v, d = 1) => `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
    const pl = (n, s, p) => `${nb(n)} ${n > 1 ? p || `${s}s` : s}`;
    const date = (d) => (d ? U.jjmmaaaa(d) : "");
    const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
    const mois = (d) => (d ? `${MOIS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : "");
    const jours = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
    const PAR_PAGE = 60;

    // ------------------------------------------------------------------ données : résumé décodé, gardé tant que la base n'est pas rechargée
    const objets = (t) => (t ? t.l.map((r) => Object.fromEntries(t.c.map((c, i) => [c, r[i]]))) : []);
    const preparer = (R) => {
      const F = objets(R.F).map((f, i) => {
        const md = (f.m != null && R.mandats[f.m]) || [null, "", ""], adr = (f.a != null && R.adresses[f.a]) || "", type = (f.t != null && R.types[f.t]) || "";
        return { ...f, i, md, prop: md[1], num: md[0], g: md[2], adr, type, cherche: U.normaliser(`${f.nom} ${f.x} ${f.ref} ${adr} ${md[1]} ${md[0] ?? ""}`) };
      });
      const vide = (f) => (f.et === "V" ? 1 : f.et === "J" ? 2 : 0); // liste : les locataires par nom, puis les lots vacants, puis les lots jamais loués
      return { ...R, F, tries: F.slice().sort((a, b) => vide(a) - vide(b) || (vide(a) ? a.ref.localeCompare(b.ref) : 0) || a.i - b.i), parId: Object.fromEntries(F.map((f) => [String(f.id), f])), banque: R.rb ? objets(R.rb.L) : [], comptes: R.ca ? objets(R.ca.C) : [], lignes: R.ca ? objets(R.ca.L) : [], groupes: R.ca ? objets(R.ca.E) : [],
        reguls: objets(R.rg).map((x) => ({ ...x, f: F[x.i] })), delaisDg: objets(R.delais), moisHo: R.ho ? objets(R.ho.mois) : [] };
    };
    let lu = { cle: null, D: null };
    const donnees = () => {
      const m = (S.db.gerance || {}).mobile || null, cle = m ? `${m.fait_le}|${m.v}` : "";
      if (lu.cle !== cle) {
        lu = { cle, D: null };
        if (m && m.json) try { lu.D = preparer(JSON.parse(m.json)); } catch (e) { console.warn("Résumé de la gérance illisible :", e); }
      }
      return lu.D;
    };
    const nomGest = (D, c) => (D.gest.find((x) => x[0] === c) || [c, c ? `Gestionnaire ${c}` : "Non attribué"])[1];
    /** Gestionnaire choisi sur ce téléphone (« » : tout le service), s'il figure dans les données. */
    const gest = (D) => { const g = memo.get("gerance.gest") || ""; return D.gest.some((x) => x[0] === g) ? g : ""; };
    const du = (D, L) => { const g = gest(D); return g ? L.filter((x) => x.g === g) : L; };
    const chiffres = (D) => D.par[gest(D)] || {};
    const etat = (D, f) => D.lib.etats[f.et] || ["neutre", ""];
    const notesAttente = () => (S.db.gerance || {}).notes_attente || {};
    /** Mois d'honoraires avec l'explication saisie sur le PC (elle peut être plus récente que le résumé). */
    const moisHonos = (D) => { const n = (S.db.gerance || {}).notes_honoraires || {}; return D.moisHo.map((m) => ({ ...m, note: n[m.m] || "", st: m.st === "expliquer" && n[m.m] ? "justifie" : m.st })); };

    // ------------------------------------------------------------------ éléments communs
    const choixGest = (D) => `<label class="m-pf"><span>Gestionnaire</span><select id="m-gest"><option value="">Tout le service</option>${D.gest.map(([c, n]) => `<option value="${h(c)}" ${c === gest(D) ? "selected" : ""}>${h(n)}</option>`).join("")}</select></label>`;
    /** Rappel du filtre sur les pages qui n'ont pas la liste de choix. */
    const filtreActif = (D) => (gest(D) ? `<div class="m-filtres"><button type="button" class="m-puce actif" data-gest-tous>${h(nomGest(D, gest(D)))} ✕</button></div>` : "");
    /** Fil des pages traversées : une fiche ramène à la liste d'où l'on vient (impayés, dépôts, mandat…), à la même hauteur et avec le même nombre de lignes. */
    const DETAIL = ["fiche", "mandat", "compte"], NOMS = { "": "Synthèse", locataires: "Locataires et lots", impayes: "Impayés", controles: "Contrôles", banque: "Rapprochements", attente: "Comptes d'attente", caf: "Bordereaux CAF", depots: "Dépôts de garantie", reguls: "Régularisations", honoraires: "Honoraires", portefeuille: "Portefeuille", fiche: "Fiche", mandat: "Mandat", compte: "Compte" };
    let fil = [], aRetrouver = null;
    const suivre = (r) => {
      const lien = location.hash, dernier = fil[fil.length - 1], i = fil.findIndex((x) => x.lien === lien);
      if (dernier && dernier.lien !== lien) Object.assign(dernier, { y: window.scrollY, n: suite ? suite.n : 0 });
      aRetrouver = i >= 0 && i < fil.length - 1 ? fil[i] : null;
      if (r.page === "locataires" && i < 0 && !(dernier && dernier.page === "locataires")) recherche = "";
      const etape = { lien, page: r.page, arg: r.arg, nom: NOMS[r.page] || "Synthèse" }, meme = dernier && DETAIL.includes(r.page) && dernier.page === r.page && dernier.arg === r.arg;
      if (i >= 0) fil = fil.slice(0, i + 1); else fil = [...(DETAIL.includes(r.page) ? (meme ? fil.slice(0, -1) : fil) : []), etape]; // un filtre de la même fiche n'est pas une étape
    };
    const retourFil = (lien = "#/g/locataires", nom = "Locataires et lots") => { const p = fil[fil.length - 2]; return p ? retour(p.lien, h(p.nom)) : retour(lien, nom); };
    const segments = (L, actif) => `<div class="m-segment" role="tablist">${L.map(([k, l, lien]) => `<a href="${lien}" class="${k === actif ? "actif" : ""}" role="tab" aria-selected="${k === actif}">${l}</a>`).join("")}</div>`;
    const retour = (lien, l) => `<a class="m-retour" href="${lien}">← ${l}</a>`;
    const sansRequetes = '<p class="m-muted">Cette partie attend les requêtes du portefeuille : sur le PC, Gérance › Portefeuille donne la marche à suivre.</p>';
    const absent = (nom) => `<p class="m-muted">L'extraction ${nom} n'était pas dans le dossier au dernier passage de K-BDD sur le PC.</p>`;
    const lienFiche = (f) => `#/g/fiche/${encodeURIComponent(f.id)}`;
    const lot = (f) => `Lot ${h(f.ref)}${f.type ? ` · ${h(f.type)}` : ""}`;
    /** Liste longue : 60 lignes, puis « Afficher la suite » (les suivantes sont ajoutées sans redessiner la page). */
    let suite = null;
    const liste = (L, html, vide) => {
      suite = L.length > PAR_PAGE ? { L, html, n: PAR_PAGE } : null;
      return L.length ? `<ul class="m-liste" id="mg-liste">${L.slice(0, PAR_PAGE).map(html).join("")}</ul>${suite ? `<button type="button" class="m-bouton" id="mg-suite">Afficher la suite (${nb(L.length - PAR_PAGE)})</button>` : ""}` : vide;
    };
    const rien = (t) => `<p class="m-vide-ok">✓ ${t}</p>`;

    // ------------------------------------------------------------------ accueil
    const priorites = (D) => {
      const g = gest(D), p = chiffres(D), s = D.seuils, L = [], plus = (niveau, titre, detail, lien) => L.push({ niveau, titre, detail, lien });
      if (p.pf && p.pf.dossiers) plus("alerte", `${pl(p.pf.dossiers, "dossier")} d'impayés`, `${euro0(p.pf.du)} dus${p.pf.partis ? ` · dont ${pl(p.pf.partis, "parti")}` : ""}`, "#/g/impayes");
      if (p.dg && p.dg.retN) plus("alerte", `${pl(p.dg.retN, "dépôt")} de garantie à rendre, en retard`, `${euro0(p.dg.ret)} · plus de ${s.dgJ2} jours après le départ`, "#/g/depots");
      if (p.rb && p.rb.old) plus("alerte", `${pl(p.rb.old, "écriture")} de banque à justifier`, `non pointée${p.rb.old > 1 ? "s" : ""} depuis plus de ${s.rbJ2} jours`, "#/g/banque?f=anciennes");
      if (!g && D.rb && D.rb.etat === "manque") plus("alerte", `Relevé de ${mois(D.rb.date)} pas encore rapproché`, "dans SPI", "#/g/banque");
      const dq = desequilibres(D);
      if (dq.length) plus("alerte", "Lignes justifiées qui ne se compensent pas", dq.length > 1 ? `dans ${nb(dq.length)} comptes d'attente` : `${dq[0].c.num} ${dq[0].c.aux || dq[0].c.lib} : ${signe(dq[0].mt)}`, dq.length > 1 ? "#/g/attente" : lienCause(dq[0].c));
      if (p.ca && p.ca.old) plus("alerte", `${pl(p.ca.old, "compte")} d'attente à apurer`, `solde de plus de ${s.caJ2} jours`, "#/g/attente");
      if (!g && D.ho && D.ho.tard) plus("alerte", "Honoraires : reversement attendu", D.ho.last ? `le dernier date de ${pl(D.ho.lastAge, "jour")}` : "aucun reversement connu", "#/g/honoraires");
      if (p.rg && p.rg.ret + p.rg.pre) plus("attention", `${pl(p.rg.ret + p.rg.pre, "régularisation")} de charges en retard`, p.rg.pre ? `dont ${nb(p.rg.pre)} de plus de 3 ans` : "", "#/g/reguls?f=retard");
      if (p.dg && p.dg.ano) plus("attention", `${pl(p.dg.ano, "anomalie")} sur les dépôts de garantie`, "comptes débiteurs, incomplets, écarts", "#/g/depots?f=anomalies");
      const ae = g ? [] : moisHonos(D).filter((m) => m.st === "expliquer");
      if (ae.length) plus("attention", `${pl(ae.length, "mois", "mois")} d'honoraires à expliquer`, ae.slice(0, 3).map((m) => mois(m.m)).join(", "), "#/g/honoraires");
      if (p.dg && p.dg.arN) plus("info", `${pl(p.dg.arN, "dépôt")} de garantie à rendre`, `${euro0(p.dg.ar)}, encore dans le délai`, "#/g/depots?f=arestituer");
      if (p.pf && p.pf.prevus) plus("info", `${pl(p.pf.prevus, "départ prévu", "départs prévus")}`, "préavis reçus", "#/g/locataires?f=departs");
      const ordre = { alerte: 0, attention: 1, info: 2 };
      return L.map((x, i) => [x, i]).sort((a, b) => ordre[a[0].niveau] - ordre[b[0].niveau] || a[1] - b[1]).map((x) => x[0]);
    };
    const tuile = (v, l, lien, cls = "") => `<a class="m-tuile ${cls}" href="${lien}"><b${String(v).length > 7 ? ' class="long"' : ""}>${v}</b><span>${l}</span></a>`;
    const fraicheur = (D) => {
      const r = D.ecritures ? jours(D.ecritures, D.reference) : 0;
      return `<p class="m-sous">Extraction du ${date(D.reference)}${r > 0 ? ` · écritures au ${date(D.ecritures)}` : ""}</p>
        ${r > 3 ? `<p class="m-note">Les écritures de SPI s'arrêtent ${pl(r, "jour")} avant l'extraction : les règlements reçus depuis ne sont pas encore déduits des impayés.</p>` : ""}`;
    };
    const vueAccueil = (D) => {
      const p = chiffres(D), prio = priorites(D), pf = p.pf;
      const T = pf ? [tuile(nb(pf.lots), `lots gérés${pf.occupation == null ? "" : ` · ${pct(pf.occupation)} loués`}`, "#/g/locataires"), tuile(euro0(pf.loyers), "loyers par mois, hors charges", "#/g/portefeuille"),
        ...(pf.dossiers == null ? [] : [tuile(nb(pf.dossiers), "dossiers d'impayés", "#/g/impayes", pf.dossiers ? "alerte" : "ok")]), tuile(nb(pf.vacants), `lot${pf.vacants > 1 ? "s" : ""} vacant${pf.vacants > 1 ? "s" : ""}${pf.perdu ? ` · ${euro0(pf.perdu)} par mois` : ""}`, "#/g/locataires?f=vacants", pf.vacants ? "info" : "ok"),
        ...(pf.hono == null ? [] : [tuile(euro0(pf.hono), `honoraires de gestion${D.ho ? ` ${h(D.ho.ex)}` : ""}`, "#/g/portefeuille")])] : [];
      if (p.dg) T.push(tuile(euro0(p.dg.held), "dépôts de garantie détenus", "#/g/depots?f=arestituer"));
      if (p.rg && T.length < 6) T.push(tuile(nb(p.rg.af), "régularisations à faire", "#/g/reguls"));
      if (p.ca && T.length < 6) T.push(tuile(nb(p.ca.nl), "lignes d'attente à justifier", "#/g/attente"));
      return `${bandeauBase()}<p class="m-jour">${h(jourLong())}</p><h1 class="m-h1">Synthèse</h1>${fraicheur(D)}${choixGest(D)}
        ${prio.length ? `<ul class="m-prios">${prio.map(prioHtml).join("")}</ul>` : rien("Rien d'urgent dans la gérance.")}
        <h2 class="m-h2">Chiffres clés</h2><div class="m-tuiles">${T.join("")}</div>${lienBase()}`;
    };

    // ------------------------------------------------------------------ locataires et lots
    const FILTRES = { departs: ["Départs", (f) => f.et === "D"], vacants: ["Vacants", (f) => f.et === "V" || f.et === "J"], partis: ["Partis", (f) => f.et === "S"] };
    let recherche = "";
    const ligneFiche = (f) => {
      const vacant = f.et === "V" || f.et === "J", D = donnees(), [cls, lib] = etat(D, f);
      return `<li><a href="${lienFiche(f)}"><span class="m-txt"><b>${vacant ? `${h(f.type || "Lot")} ${f.et === "J" ? "jamais loué" : "vacant"}` : h(f.nom || f.x)}</b><small>Lot ${h(f.ref)}${f.adr ? ` · ${h(f.adr)}` : ` · ${h(f.prop)}`}</small></span>
        <span class="m-montant">${f.du != null ? `<b class="m-du">${euro(f.du)}</b>` : f.loy != null ? `<b>${euro(f.loy)}</b>` : ""}${f.et === "P" ? (f.dos ? pastille("alerte", "impayé") : "") : pastille(cls, f.et === "D" && f.fp ? `part le ${date(f.fp).slice(0, 5)}` : f.et === "V" && f.fp ? `vacant ${date(f.fp).slice(3)}` : h(lib))}</span></a></li>`;
    };
    const selection = (D, params) => { const k = FILTRES[params.f] ? params.f : "", q = U.normaliser(recherche).trim(), mots = q ? q.split(/\s+/) : []; return du(D, D.tries).filter((f) => (!k || FILTRES[k][1](f)) && mots.every((m) => f.cherche.includes(m))); };
    const listeFiches = (D, params) => { const L = selection(D, params); return `<p class="m-sous" id="mg-nb">${pl(L.length, recherche ? "résultat" : "fiche")}</p>${liste(L, ligneFiche, '<p class="m-muted">Aucune fiche ne correspond.</p>')}`; };
    const vueLocataires = (D, params) => {
      const k = FILTRES[params.f] ? params.f : "", L = du(D, D.F);
      return `<h1 class="m-h1">Locataires et lots</h1><input type="search" id="mg-cherche" class="m-cherche" placeholder="Nom, lot, adresse, propriétaire, mandat…" aria-label="Chercher un locataire ou un lot" autocomplete="off" value="${h(recherche)}">
        <div class="m-filtres">${Object.entries(FILTRES).map(([c, [l, f]]) => `<a class="m-puce ${c === k ? "actif" : ""}" href="#/g/locataires${c === k ? "" : `?f=${c}`}">${l} (${nb(L.filter(f).length)})${c === k ? " ✕" : ""}</a>`).join("")}</div>${filtreActif(D)}
        <div id="mg-resultats">${listeFiches(D, params)}</div>`;
    };
    const vueFiche = (D, id) => {
      const f = D.parId[id];
      if (!f) return `${retourFil()}<p class="m-muted">Fiche introuvable dans la base chargée.</p>`;
      const vacant = f.et === "V" || f.et === "J", [cls, lib] = etat(D, f), R = D.reguls.filter((x) => x.f === f), dettes = D.dettes[f.id], dg = f.de ? D.lib.dg[f.de] : null;
      const bail = vacant ? `${ligne("Dernier locataire", h(f.nom))}${ligne("Vacant depuis le", f.et === "V" ? date(f.fp) : "")}${ligne("Reloué le", date(f.e))}${ligne("Dernier loyer", f.loy == null ? "" : `${euro(f.loy)} par mois`)}`
        : `${ligne("Entrée", date(f.e))}${ligne("Loyer hors charges", f.loy == null ? "" : `${euro(f.loy)} par mois`)}${ligne("Terme du bail", date(f.fb))}${ligne("Préavis reçu le", date(f.pr))}${ligne(f.et === "S" ? "Parti le" : "Fin de préavis", date(f.fp))}${ligne("Garantie de loyers", f.gli ? "active" : "")}`;
      const dette = f.du == null ? "" : `${ligne(`Dû au ${date(D.ecritures || D.reference)}`, `<span class="m-du">${euro(f.du)}</span>`)}${ligne("En mois de loyer", f.loy ? (f.du / f.loy).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "")}${ligne("Plus ancien impayé", mois(f.dep))}
        ${ligne("Dernier règlement", date(f.reg))}${ligne("Relance dans SPI", f.rel ? `niveau ${h(f.rel)}` : "aucune")}${ligne("Contentieux", f.ct ? pastille("info", "ouvert") : "non")}
        ${dettes ? `<p class="m-muted">Échéances encore dues</p><ul class="m-liste compacte">${dettes.map(([m, r]) => `<li><span class="m-txt"><b>${h(mois(m))}</b></span><b>${euro(r)}</b></li>`).join("")}</ul>` : ""}`;
      const depot = !dg || (f.dp == null && f.dh == null && f.de === "sans") ? "" : `${ligne("État", pastille(dg[0], h(dg[1])))}${ligne("Prévu au bail", f.dp == null ? "" : euro(f.dp))}${ligne("Détenu", f.dh == null ? euro(0) : euro(f.dh))}${ligne(["restitue", "hors"].includes(f.de) ? "Rendu en" : "Depuis le départ", f.et === "S" && f.dj != null ? pl(f.dj, "jour") : "")}`;
      const regul = R.length ? `<ul class="m-liste compacte">${R.map((x) => `<li><span class="m-txt"><b>${h(x.ex)}</b><small>${euro(x.prov)} de provisions${x.chg ? ` · ${euro(x.chg)} de charges saisies` : ""}</small></span>${pastille(D.lib.rg[x.st][0], h(D.lib.rg[x.st][1]))}</li>`).join("")}</ul>` : "";
      return `${retourFil()}<h1 class="m-h1">${vacant ? `Lot ${h(f.ref)}` : h(f.nom || f.x)}</h1>
        <p class="m-sous">${vacant ? h(f.type) : `${h(f.x)} · ${lot(f)}`} ${pastille(cls, h(lib))}</p>
        ${f.adr ? `<a class="m-adresse" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.adr)}" target="_blank" rel="noopener">📍 ${h(f.adr)}</a>` : ""}
        ${section("Impayé", dette, true, f.dos ? ' <span class="m-n alerte">dossier</span>' : "")}
        ${section(vacant ? "Location" : "Bail", bail, true)}
        ${section("Dépôt de garantie", depot, ["alerte", "retard"].includes(dg && dg[0]))}
        ${section("Régularisations à faire", regul, false, R.length ? ` <span class="m-n ${R.some((x) => D.lib.rg[x.st][0] === "alerte") ? "alerte" : ""}">${R.length}</span>` : "")}
        ${section("Lot et mandat", `${ligne("Lot", lot(f))}${ligne("Surface", f.s ? `${nb(f.s)} m²` : "")}${ligne("DPE", f.c ? `classe ${h(f.c)}` : "")}${ligne("Propriétaire", h(f.prop))}${ligne("Mandat", h(f.num ?? ""))}${ligne("Gestionnaire", h(nomGest(D, f.g)))}
          ${f.num == null ? "" : `<a class="m-bouton" href="#/g/mandat/${encodeURIComponent(f.num)}">Les lots de ce mandat →</a>`}`, vacant)}`;
    };
    const vueMandat = (D, num) => {
      const L = D.F.filter((f) => String(f.num) === String(num));
      if (!L.length) return `${retourFil()}<p class="m-muted">Mandat introuvable dans la base chargée.</p>`;
      const m = L[0].md, geres = L.filter((f) => f.pf), loues = geres.filter((f) => f.et === "P" || f.et === "D"), dus = L.filter((f) => f.du != null);
      return `${retourFil()}<h1 class="m-h1">${h(m[1] || "Mandat")}</h1><p class="m-sous">Mandat ${h(num)} · ${h(nomGest(D, m[2]))}</p>
        <div class="m-carte">${geres.length ? `${ligne("Lots gérés", geres.length === loues.length ? (geres.length > 1 ? `${nb(geres.length)}, tous loués` : "1, loué") : `${nb(geres.length)}, dont ${nb(loues.length)} loué${loues.length > 1 ? "s" : ""}`)}${ligne("Loyers par mois", euro(loues.reduce((a, f) => a + (f.loy || 0), 0)))}` : ligne("Locataires", nb(L.length))}
          ${m[3] == null ? "" : `${ligne(`Honoraires de gestion${D.ho ? ` ${h(D.ho.ex)}` : ""}`, euro(m[3]))}${ligne("Part des loyers", m[4] == null ? "" : pct(m[4]))}${ligne("Autres honoraires", m[5] ? euro(m[5]) : "")}`}${ligne("Impayés", dus.length ? `<span class="m-du">${euro(dus.reduce((a, f) => a + f.du, 0))}</span>` : "")}</div>
        <h2 class="m-h2">Lots et locataires</h2>${liste(L.slice().sort((a, b) => a.ref.localeCompare(b.ref)), ligneFiche, "")}`;
    };

    // ------------------------------------------------------------------ impayés
    const vueImpayes = (D, params) => {
      const p = chiffres(D);
      if (!p.pf || p.pf.dossiers == null) return `<h1 class="m-h1">Impayés</h1>${sansRequetes}`;
      const retards = params.f === "retards", L = du(D, D.F).filter((f) => (retards ? f.du != null && !f.dos : f.dos)).sort((a, b) => b.du - a.du);
      return `<h1 class="m-h1">Impayés</h1>${segments([["", `Dossiers (${nb(p.pf.dossiers)})`, "#/g/impayes"], ["retards", `Retards (${nb(p.pf.retards)})`, "#/g/impayes?f=retards"]], retards ? "retards" : "")}
        <p class="m-sous">${euro(L.reduce((a, f) => a + f.du, 0))} dus${retards ? " · retards du mois et petites dettes" : ` · au moins ${pl(D.seuils.pfMois, "mois", "mois")} de loyer depuis plus de ${nb(D.seuils.pfJours)} jours`}</p>
        ${filtreActif(D)}${liste(L, (f) => `<li><a href="${lienFiche(f)}"><span class="m-txt"><b>${h(f.nom || f.x)}</b><small>Lot ${h(f.ref)} · ${h(f.prop)}</small><small>${f.dep ? `depuis ${mois(f.dep)}` : ""}${f.loy ? ` · ${(f.du / f.loy).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} mois de loyer` : ""}${f.rel ? ` · relance ${h(f.rel)}` : ""}</small></span>
          <span class="m-montant"><b class="m-du">${euro(f.du)}</b>${f.ct ? pastille("info", "contentieux") : f.et === "S" ? pastille("neutre", "parti") : ""}</span></a></li>`, rien(retards ? "Aucun retard." : "Aucun dossier d'impayé."))}`;
    };

    // ------------------------------------------------------------------ contrôles
    const vueControles = (D) => {
      const p = chiffres(D), g = gest(D), R = (S.db.gerance || {}).releves || {}, prod = Object.keys(R.produits || {}).sort(), der = prod.length ? R.produits[prod[prod.length - 1]] : null;
      const carte = (titre, detail, lien, cls, etiquette) => `<a class="m-lien-carte mg-controle" href="${lien}"><span class="m-txt"><b>${titre}</b><small>${detail}</small></span>${pastille(cls, etiquette)}</a>`;
      const C = [];
      if (p.rb) C.push(carte("Rapprochements bancaires", `${pl(p.rb.n, "écriture non pointée", "écritures non pointées")} au ${date(D.rb.date)}`, "#/g/banque", p.rb.old ? "alerte" : "ok", p.rb.old ? `${nb(p.rb.old)} à justifier` : "✓ rien d'ancien"));
      if (p.ca) C.push(carte("Comptes d'attente", `${pl(p.ca.n, "compte")} à solder · ${pl(p.ca.nl, "ligne")} à justifier${desequilibres(D).length ? " · <span class=\"m-du\">justifiées à revoir</span>" : ""}`, "#/g/attente", p.ca.old ? "alerte" : p.ca.nl ? "retard" : "ok", p.ca.old ? `${nb(p.ca.old)} à apurer` : p.ca.nl ? "à justifier" : "✓ soldés"));
      const caf = !g && bilanCaf();
      if (caf) C.push(carte("Bordereaux CAF", `${pl(caf.bordereaux, "bordereau lu", "bordereaux lus")}, le dernier du ${date(caf.dernier)}`, "#/g/caf", caf.ecarts ? "alerte" : caf.completer ? "retard" : caf.valider ? "info" : "ok", caf.ecarts ? pl(caf.ecarts, "écart") : caf.completer ? `${nb(caf.completer)} à compléter` : caf.valider ? `${nb(caf.valider)} à valider` : "✓ à jour"));
      if (p.dg) C.push(carte("Dépôts de garantie", `${euro0(p.dg.held)} détenus${p.dg.moy == null ? "" : ` · rendus en ${pl(p.dg.moy, "jour")} en moyenne`}`, "#/g/depots", p.dg.retN ? "alerte" : p.dg.ano ? "retard" : "ok", p.dg.retN ? `${nb(p.dg.retN)} en retard` : p.dg.ano ? pl(p.dg.ano, "anomalie") : "✓ à jour"));
      if (p.rg) C.push(carte("Régularisations de charges", `${nb(p.rg.af)} à faire${p.rg.taux == null ? "" : ` · ${nb(p.rg.taux)} % faites pour ${p.rg.y1}`}`, "#/g/reguls", p.rg.ret + p.rg.pre ? "alerte" : p.rg.af ? "retard" : "ok", p.rg.ret + p.rg.pre ? `${nb(p.rg.ret + p.rg.pre)} en retard` : p.rg.af ? "à faire" : "✓ à jour"));
      if (D.ho && !g) { const ae = moisHonos(D).filter((m) => m.st === "expliquer").length; C.push(carte(`Honoraires ${h(D.ho.ex)}`, `${euro0(D.ho.net)} facturés · ${euro0(D.ho.rev)} reversés`, "#/g/honoraires", D.ho.tard ? "alerte" : ae ? "retard" : "ok", D.ho.tard ? "reversement attendu" : ae ? `${nb(ae)} mois à expliquer` : "✓ à jour")); }
      const releves = !g && der ? `<div class="m-carte"><b>Relevés banque</b><p class="m-muted">Dernier relevé produit : ${h(mois(`${prod[prod.length - 1]}-01`))}, ${der.concorde ? "conforme au relevé de la banque" : der.saisi == null ? "solde du relevé non saisi" : `écart de ${euro(der.ecart)}`}.</p></div>` : "";
      return `<h1 class="m-h1">Contrôles</h1>${fraicheur(D)}${choixGest(D)}<div class="mg-controles">${C.join("")}</div>${releves}${g && D.ho ? `<p class="m-aide">Honoraires, relevés banque${bilanCaf() ? " et bordereaux CAF" : ""} sont suivis pour tout le service.</p>` : ""}
        ${D.absents.filter((x) => !["lots", "mandats", "impayes"].includes(x)).length ? '<p class="m-aide">Un contrôle manque : son extraction n\'était pas dans le dossier au dernier passage de K-BDD sur le PC.</p>' : ""}`;
    };
    const vueBanque = (D, params) => {
      if (!D.rb) return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Banque</h1>${absent("de la banque")}`;
      const r = D.rb, tout = du(D, D.banque), vieux = params.f === "anciennes", L = vieux ? tout.filter((x) => x.age > D.seuils.rbJ2) : tout, nV = tout.filter((x) => x.age > D.seuils.rbJ2).length;
      const ETAT = { ok: "ok", alerte: "alerte", neutre: "neutre" };
      return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Rapprochements</h1><p class="m-sous">Situation au ${date(r.date)}</p>
        ${gest(D) ? "" : `<div class="m-carte">${ligne("Solde comptable", euro(r.solde))}${ligne(`Encaissements non pointés (${nb(r.nD)})`, euro(-r.deb))}${ligne(`Décaissements non pointés (${nb(r.nC)})`, euro(r.cre))}${ligne("Solde banque reconstitué", euro(r.banque))}
          ${ligne("Relevé SPI", r.ecart == null ? pastille(r.etat === "manque" ? "alerte" : "neutre", r.etat === "manque" ? "pas encore rapproché" : "à venir") : Math.abs(r.ecart) < 0.005 ? pastille("ok", "✓ écart nul") : `<span class="m-du">écart de ${euro(r.ecart)}</span>`)}</div>`}
        ${segments([["", `Toutes (${nb(tout.length)})`, "#/g/banque"], ["anciennes", `Plus de ${D.seuils.rbJ2} jours (${nb(nV)})`, "#/g/banque?f=anciennes"]], vieux ? "anciennes" : "")}${filtreActif(D)}
        ${liste(L, (x) => `<li class="mg-ecr"><span class="m-txt"><b>${h(x.lib)}</b><small>${date(x.o || x.d)} · ${pl(x.age, "jour")}${x.jou ? ` · ${h(x.jou)}` : ""}${x.m ? ` · mandat ${h(x.m)}` : ""}</small>${x.tiers ? `<small>${h(x.tiers)}</small>` : ""}</span>
          <span class="m-montant"><b class="${x.age > D.seuils.rbJ2 ? "m-du" : ""}">${euro(x.mt)}</b></span></li>`, rien("Aucune écriture à cet endroit."))}
        ${gest(D) ? "" : section("Relevés des derniers mois", `<ul class="m-liste compacte">${r.evo.slice().reverse().map(([f, n, a, k, t]) => `<li><span class="m-txt"><b>${h(mois(f))}</b><small>${pl(n, "non pointée", "non pointées")}, ${euro0(a)}</small></span>${pastille(ETAT[k] || "neutre", h(k === "ok" ? "juste" : k === "alerte" ? (/écart/.test(t) ? "écart" : "manque") : "à venir"))}</li>`).join("")}</ul>`)}`;
    };
    /** Comptes d'attente affichés : ceux qui ont des lignes du gestionnaire choisi ; L : ses lignes à justifier. Statut et explication d'une ligne : saisis sur le PC. */
    const comptesAttente = (D) => { const g = gest(D); return D.comptes.map((c, i) => ({ ...c, i, L: D.lignes.filter((l) => l.i === i && (!g || l.g === g)) })).filter((c) => !g || c.L.length).sort((a, b) => Math.abs(b.solde) - Math.abs(a.solde)); };
    const noteLigne = (k) => notesAttente()[k] || {}, noteCompte = (c) => noteLigne(`C:${c.cle}`).t || ""; // clé d'un compte : G.caCleCompte
    const statutLigne = (D, l) => D.lib.ca.find((x) => x[0] === (noteLigne(l.k).s || "")) || D.lib.ca[0];
    const somme = (L) => Math.round(L.reduce((a, l) => a + l.mt, 0) * 100) / 100, signe = (v) => `${v > 0 ? "+" : ""}${euro(v)}`;
    const lienCause = (c) => `#/g/compte/${encodeURIComponent(c.cle)}?f=cause`;
    /** Lots d'un compte : ses lignes justifiées qui portent la même lettre, donnée sur le PC (js/gerance-lots.js). « Justifiée » veut dire que les lignes se compensent : un lot dont la somme (mt)
        n'est pas nulle est à revoir ; mot : ce qui lui manque. a et b, ses deux côtés : versement global et imputations pour les aides au logement, sinon crédits et débits.
        Un lot est montré en entier, même si ses lignes sont à plusieurs gestionnaires. */
    const lotsCompte = (D, c, tous = false) => {
      const g = tous ? "" : gest(D), M = new Map();
      D.lignes.forEach((l) => { const n = l.i === c.i ? noteLigne(l.k) : {}; if (n.s !== "ok") return; const x = n.l || ""; if (!M.has(x)) M.set(x, []); M.get(x).push(l); });
      return [...M].map(([code, L]) => {
        const mt = somme(L), caf = !!c.caf && (mt >= 0 || L.some((l) => l.v)), a = L.filter((l) => (caf ? l.v : l.mt < 0)), b = L.filter((l) => !a.includes(l));
        const mot = !mt ? "" : !a.length ? (caf ? "versement absent" : "aucun crédit") : !b.length ? (caf ? "imputations absentes" : "aucun débit") : caf && mt > 0 ? `${euro(mt)} en trop` : `manque ${euro(Math.abs(mt))}`;
        return { code, L, mt, caf, a, b, mot, t: L.map((l) => noteLigne(l.k).t).find(Boolean) || "" };
      }).filter((x) => !g || x.L.some((l) => l.g === g)).sort((x, y) => !!y.mt - !!x.mt || x.code.length - y.code.length || x.code.localeCompare(y.code));
    };
    /** Comptes dont des lignes justifiées ne se compensent pas : [{c, X, mt}], les plus gros écarts d'abord. */
    const desequilibres = (D, tous = false) => (tous ? D.comptes.map((c, i) => ({ ...c, i })) : comptesAttente(D)).map((c) => ({ c, X: lotsCompte(D, c, tous).filter((x) => x.mt) })).filter((x) => x.X.length)
      .map((x) => ({ ...x, mt: Math.round(x.X.reduce((a, o) => a + o.mt, 0) * 100) / 100 })).sort((x, y) => Math.abs(y.mt) - Math.abs(x.mt));
    /** Alerte d'un compte : ce qui ne se compense pas, et le chemin vers les lignes en cause. */
    const alerteLots = ({ c, X, mt }, nommer = false) => { const n = X.reduce((a, x) => a + x.L.length, 0); return `<a class="m-note mg-alerte" href="${lienCause(c)}"><b>⚠ ${nommer ? `${h(c.num)} : des` : "Des"} lignes justifiées ne se compensent pas</b>
      <span>${signe(mt)} · ${X.length > 1 ? `${nb(X.length)} lots à revoir` : `${X[0].code ? `lot ${h(X[0].code)}, ` : ""}${X[0].mot}`}. <i>Voir ${n > 1 ? `les ${nb(n)} lignes` : "la ligne"} →</i></span></a>`; };
    /** Lignes qui vont ensemble dans un compte (groupes à somme nulle, js/gerance-groupes.js), à valider sur le PC. Un groupe écarté, ou dont une ligne est déjà justifiée,
        n'est pas montré (les lignes justifiées se lisent par lot), sauf s'il apporte à un lot ouvert ce qui lui manque (complete). */
    const groupesCompte = (D, c) => {
      const g = gest(D), refus = (S.db.gerance && S.db.gerance.groupes_ecartes) || {}, ouvertes = new Set(lotsCompte(D, c, true).filter((x) => x.mt).flatMap((x) => x.L.map((l) => l.k)));
      return D.groupes.filter((x) => x.i === c.i).map((x) => ({ ...x, L: x.l.map((r) => D.lignes[r]) })).map((x) => { const J = x.L.filter((l) => noteLigne(l.k).s === "ok"); return { ...x, J, complete: J.length > 0 && J.length < x.L.length && J.every((l) => ouvertes.has(l.k)) }; })
        .filter((x) => (!x.J.length || x.complete) && !refus[x.L.map((l) => String(l.k)).sort().join(" ")] && (!g || x.L.some((l) => l.g === g))).sort((a, b) => b.complete - a.complete || b.sur - a.sur);
    };
    const enLignes = (X) => X.reduce((a, x) => a + x.L.length, 0), aValider = (D, c) => enLignes(groupesCompte(D, c));
    const pastilleSolde = (D, c) => (c.depuis ? pastille(c.age > D.seuils.caJ2 ? "alerte" : c.age > D.seuils.caJ1 ? "retard" : "neutre", pl(c.age, "jour")) : "");
    const vueAttente = (D) => {
      if (!D.ca) return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Comptes d'attente</h1>${absent("des comptes d'attente")}`;
      const C = comptesAttente(D), faux = new Map(desequilibres(D).map((x) => [x.c.cle, x.mt]));
      return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Comptes d'attente</h1><p class="m-sous">Situation au ${date(D.reference)} · ${pl(C.reduce((a, c) => a + c.L.length, 0), "ligne")} à justifier</p>${filtreActif(D)}
        ${liste(C, (c) => `<li><a href="#/g/compte/${encodeURIComponent(c.cle)}"><span class="m-txt"><b>${h(c.num)} · ${h(c.aux || c.lib)}</b><small>${pl(c.L.length, "ligne")} à justifier${aValider(D, c) ? ` · ${nb(aValider(D, c))} vont ensemble` : ""}</small>${faux.has(c.cle) ? `<small class="m-du">⚠ justifiées : ${signe(faux.get(c.cle))}</small>` : ""}${noteCompte(c) ? `<small class="mg-note">${h(noteCompte(c))}</small>` : ""}</span>
          <span class="m-montant"><b>${euro(c.solde)}</b>${pastilleSolde(D, c)}</span></a></li>`, rien("Tous les comptes sont soldés."))}`;
    };
    /** Pointage des bordereaux CAF : bilan du PC (S.db.gerance.caf.bilan), tous gestionnaires confondus. La validation se fait sur le PC. */
    const bilanCaf = () => ((S.db.gerance || {}).caf || {}).bilan || null;
    const vueCaf = (D) => {
      const b = bilanCaf(), tete = `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Bordereaux CAF</h1>${D.ca ? desequilibres(D, true).filter((x) => x.c.caf).map((x) => alerteLots(x, true)).join("") : ""}`;
      if (!b) return `${tete}<p class="m-muted">Aucun pointage dans la base chargée : déposez les bordereaux sur le PC, page Bordereaux CAF.</p>`;
      const compte = (n, cls) => (n ? pastille(cls, nb(n)) : pastille("ok", "✓ aucun"));
      return `${tete}<p class="m-sous">Pointage sur l'extraction du ${date(b.reference)}, tous gestionnaires</p>
        <div class="m-carte">${ligne("Dernier bordereau lu", date(b.dernier))}${ligne("Justes, à valider sur le PC", compte(b.valider, "info"))}${ligne("À compléter", compte(b.completer, "retard"))}${ligne("Écarts", compte(b.ecarts, "alerte"))}${b.revus ? ligne("Validés, à revoir sur le PC", pastille("retard", nb(b.revus))) : ""}${ligne("Écritures sans bordereau", b.reste ? `${nb(b.reste)} · ${euro(b.resteMt)}` : pastille("ok", "✓ aucune"))}</div>
        ${section("À voir", liste(b.voir || [], ([d, total, cls, lib, t, L]) => `<li class="mg-ecr"><span class="m-txt"><b>${date(d)}</b><small class="mg-note">${h(String(t).replace(/ (€|;)/g, "\u00a0$1"))}</small>${L ? `<small>À chercher parmi : ${L.map(([x, v]) => `${h(x)} (${euro(v)})`).join(", ")}</small>` : ""}</span><span class="m-montant"><b>${total == null ? "" : euro(total)}</b>${pastille(cls, h(lib))}</span></li>`, rien("Chaque bordereau a son virement et ses imputations.")), true)}`;
    };
    // ---- un compte : ses lignes à justifier, par statut, avec une recherche quand il y en a beaucoup
    let chercheCompte = { cle: "", q: "" };
    const lignesCompte = (D, c, f) => { const mots = U.normaliser(chercheCompte.q).trim().split(/\s+/).filter(Boolean); return c.L.filter((l) => (!f || (noteLigne(l.k).s || "rien") === f)
      && (!mots.length || ((t) => mots.every((m) => t.includes(m)))(U.normaliser(`${l.lib} ${l.tiers} ${l.m || ""} ${date(l.d)} ${euro(l.mt)} ${euro(l.mt).replace(/[\s\u00a0\u202f]/g, "")} ${noteLigne(l.k).t || ""}`)))); };
    const ecriture = (l, dessous = "", etat = "") => `<li class="mg-ecr"><span class="m-txt"><b>${h(l.lib)}</b><small>${date(l.d)}${l.m ? ` · mandat ${h(l.m)}` : ""}${l.tiers ? ` · ${h(l.tiers)}` : ""}</small>${dessous}</span><span class="m-montant"><b>${euro(l.mt)}</b>${etat}</span></li>`;
    const listeGroupes = (D, c) => {
      const X = groupesCompte(D, c);
      return `<p class="m-sous">${X.length ? `${pl(X.length, "groupe")} dont la somme est nulle, à valider sur le PC.` : "Aucun groupe à valider dans ce compte."}</p>${X.map((x) => { const J = x.L.map((l) => l.d).sort();
        return section(`<span>${h(x.titre)}</span>`, `<p class="m-sous">${pl(x.L.length, "ligne")} · ${J[0] === J[J.length - 1] ? `le ${date(J[0])}` : `du ${date(J[0])} au ${date(J[J.length - 1])}`}</p><ul class="m-liste">${x.L.map((l) => ecriture(l)).join("")}</ul>`, false,
          ` ${x.complete ? pastille("info", "contrepartie trouvée") : x.sur ? pastille("info", "à valider") : pastille("retard", "à vérifier")}`); }).join("")}`;
    };
    /** Lignes justifiées, lot par lot : ceux qui ne se compensent pas d'abord, dépliés. */
    const titreLot = (t) => { const x = (/^Bordereau /.test(t) ? t.split(" : ")[0] : t).replace(/(\d) (?=\d{3}\b)|\s(?=€)/g, "$1\u00a0"); return x.length > 70 ? `${x.slice(0, 69)}…` : x; };
    const listeLots = (D, c, ouvertsSeuls) => {
      const X = lotsCompte(D, c).filter((x) => !ouvertsSeuls || x.mt), cote = (nom, L) => `${nom} <b>${L.length ? euro(somme(L)) : "aucun"}</b>${L.length > 1 ? ` (${nb(L.length)})` : ""}`;
      return X.length ? X.map((x) => section(`<span>${x.code ? `Lot ${h(x.code)}` : "Lignes justifiées"}${x.t ? ` · ${h(titreLot(x.t))}` : ""}</span>`, `<p class="m-sous">${cote(x.caf ? "Versement global" : "Crédits", x.a)} · ${cote(x.caf ? "Imputations" : "Débits", x.b)}</p>
        <ul class="m-liste">${x.L.map((l) => ecriture(l)).join("")}</ul>`, !!x.mt, ` ${x.mt ? pastille("alerte", x.mot) : pastille("ok", "✓ se compense")}`)).join("") : rien(ouvertsSeuls ? "Les lignes justifiées se compensent." : "Aucune ligne justifiée.");
    };
    const listeLignes = (D, c, f) => { const q = chercheCompte.q.trim(); if (!q && (f === "ok" || f === "cause")) return listeLots(D, c, f === "cause");
      const X = lotsCompte(D, c, true), faux = new Set(X.filter((x) => x.mt).flatMap((x) => x.L.map((l) => l.k))), L = lignesCompte(D, c, f === "cause" ? "ok" : f).filter((l) => f !== "cause" || faux.has(l.k));
      return `${q || f ? `<p class="m-sous">${pl(L.length, "ligne")} · ${euro(somme(L))}</p>` : ""}${liste(L, (l) => { const [, lib, cls] = statutLigne(D, l), { t, s, l: lot } = noteLigne(l.k); return ecriture(l, t ? `<small class="mg-note">${h(t)}</small>` : "", pastille(faux.has(l.k) ? "alerte" : cls, `${faux.has(l.k) ? "⚠ " : ""}${h(lib)}${s === "ok" && lot ? ` · ${h(lot)}` : ""}`)); },
      q || f ? '<p class="m-muted">Aucune ligne ne correspond.</p>' : rien("Aucune ligne à justifier."))}`; };
    const vueCompte = (D, params, cle) => {
      const c = D.ca && comptesAttente(D).find((x) => String(x.cle) === String(cle)), vers = () => retourFil("#/g/attente", "Comptes d'attente");
      if (!c) return `${vers()}<p class="m-muted">Compte introuvable dans la base chargée${gest(D) ? ", ou sans ligne pour ce gestionnaire" : ""}.</p>${filtreActif(D)}`;
      if (chercheCompte.cle !== c.cle) chercheCompte = { cle: c.cle, q: "" };
      const nb2 = {}; c.L.forEach((l) => { const x = noteLigne(l.k).s || "rien"; nb2[x] = (nb2[x] || 0) + 1; });
      // reste à justifier (G.caReste) et contrôle des lots, comme dans la fenêtre du PC
      const faites = c.L.filter((l) => noteLigne(l.k).s === "ok"), reste = c.L.length - faites.length, aFaire = somme(c.L.filter((l) => !faites.includes(l))), lots = lotsCompte(D, c), faux = desequilibres(D).find((x) => x.c.cle === c.cle);
      if (faux || params.f === "cause") nb2.cause = faux ? faux.X.reduce((a, x) => a + x.L.length, 0) : 0;
      const ens = enLignes(groupesCompte(D, c)); if (ens) nb2.ens = ens;
      const S2 = [["rien", "Sans suivi"], ...D.lib.ca.filter((x) => x[0]).map((x) => [x[0], x[1]]), ["cause", "⚠ Ne se compensent pas"], ["ens", "Vont ensemble"]].filter(([k]) => nb2[k] || k === params.f), ici = `#/g/compte/${encodeURIComponent(c.cle)}`;
      return `${vers()}<h1 class="m-h1">${h(c.num)} <small>${h(c.aux || c.lib)}</small></h1><p class="m-sous">Situation au ${date(D.reference)}</p>${filtreActif(D)}
        <div class="m-carte">${ligne("Solde", euro(c.solde))}${ligne("Constitué depuis le", c.depuis ? `${date(c.depuis)} ${pastilleSolde(D, c)}` : "")}${ligne("À justifier", `${pl(c.L.length, "ligne")} · ${euro(somme(c.L))}`)}${faites.length ? `${ligne("Reste à justifier", `${reste ? pl(reste, "ligne") : "aucune ligne"} · ${euro(aFaire)}${!faux && reste && !gest(D) && Math.abs(aFaire - c.solde) < 0.005 ? "<small>soit tout le solde</small>" : ""}`)}${ligne("Justifiées", faux ? `<span class="m-du">${signe(faux.mt)}</span> ${pastille("alerte", "⚠ à revoir")}` : pastille("ok", `✓ ${lots.length > 1 ? `${nb(lots.length)} lots se compensent` : "se compensent"}`))}` : ""}${noteCompte(c) ? `<p class="mg-note mg-note-compte">${h(noteCompte(c))}</p>` : ""}</div>${faux && params.f !== "cause" ? alerteLots(faux) : ""}
        ${S2.length > 1 || params.f ? `<div class="m-filtres">${S2.map(([k, l]) => `<a class="m-puce ${k === "cause" ? "faux " : ""}${k === params.f ? "actif" : ""}" href="${ici}${k === params.f ? "" : `?f=${k}`}">${h(l)} (${nb(nb2[k] || 0)})${k === params.f ? " ✕" : ""}</a>`).join("")}</div>` : ""}
        ${c.L.length > 12 && params.f !== "ens" ? `<input type="search" id="mg-cherche-compte" class="m-cherche" placeholder="Libellé, tiers, mandat, montant…" aria-label="Chercher dans les lignes du compte" autocomplete="off" value="${h(chercheCompte.q)}">` : ""}
        <div id="mg-lignes">${params.f === "ens" ? listeGroupes(D, c) : listeLignes(D, c, params.f || "")}</div>`;
    };
    const DG = { retard: ["Retard", ["retard"]], arestituer: ["À rendre", ["arest", "proche"]], anomalies: ["Anomalies", ["debiteur", "incomplet", "sup", "partiel"]] };
    const vueDepots = (D, params) => {
      const p = chiffres(D).dg;
      if (!p) return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Dépôts de garantie</h1>${absent("des baux")}`;
      const k = DG[params.f] ? params.f : "retard", F = du(D, D.F), de = (c) => F.filter((f) => DG[c][1].includes(f.de)), L = de(k).sort((a, b) => (b.dj || 0) - (a.dj || 0)), delais = D.delaisDg.filter((x) => x.moy != null && (!gest(D) || x.g === gest(D)));
      return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Dépôts de garantie</h1><p class="m-sous">${pl(p.nHeld, "dépôt")} détenus · ${euro(p.held)}</p>
        ${segments(Object.entries(DG).map(([c, [l]]) => [c, `${l} (${nb(de(c).length)})`, `#/g/depots?f=${c}`]), k)}${filtreActif(D)}
        ${liste(L, (f) => `<li><a href="${lienFiche(f)}"><span class="m-txt"><b>${h(f.nom || f.x)}</b><small>Lot ${h(f.ref)} · ${h(f.prop)}</small><small>${f.et === "S" ? `parti le ${date(f.fp)}${f.dj != null ? ` · ${pl(f.dj, "jour")}` : ""}` : `prévu ${euro(f.dp || 0)}`}</small></span>
          <span class="m-montant"><b>${euro(f.dh || 0)}</b>${pastille(D.lib.dg[f.de][0], h(D.lib.dg[f.de][1].replace("Restitution en retard", "en retard").replace("À restituer : délai proche", "délai proche").replace("À restituer", "à rendre")))}</span></a></li>`, rien("Aucun dépôt dans ce cas."))}
        ${section("Délais de restitution sur 12 mois", delais.length ? `<ul class="m-liste compacte">${delais.sort((a, b) => b.moy - a.moy).map((x) => `<li><span class="m-txt"><b>${h(nomGest(D, x.g))}</b><small>${pl(x.n, "restitution")} · ${nb(x.j1)} en ${D.seuils.dgJ1} jours, ${nb(x.j2)} en ${D.seuils.dgJ2}</small></span><b class="${x.moy > D.seuils.dgJ2 ? "m-du" : ""}">${pl(x.moy, "jour")}</b></li>`).join("")}</ul>` : "")}`;
    };
    const RG = { retard: ["En retard", (x) => x.st === "retard" || x.st === "prescr"], averif: ["À vérifier", (x) => x.st === "averif"], "": ["Toutes", () => true] };
    const vueReguls = (D, params) => {
      const p = chiffres(D).rg;
      if (!p) return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Régularisations</h1>${absent("des charges")}`;
      const k = RG[params.f] ? params.f || "" : "", g = gest(D), tout = g ? D.reguls.filter((x) => x.f.g === g) : D.reguls, L = tout.filter(RG[k][1]), par = new Map();
      L.forEach((x) => { if (!par.has(x.f)) par.set(x.f, []); par.get(x.f).push(x); });
      return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Régularisations</h1><p class="m-sous">${nb(p.af)} à faire · ${euro0(p.afM)} de provisions${p.taux == null ? "" : ` · ${nb(p.taux)} % faites pour ${p.y1}`}</p>
        ${segments(Object.entries(RG).map(([c, [l, f]]) => [c, `${l} (${nb(tout.filter(f).length)})`, `#/g/reguls${c ? `?f=${c}` : ""}`]), k)}${filtreActif(D)}
        ${liste([...par.entries()], ([f, X]) => `<li><a href="${lienFiche(f)}"><span class="m-txt"><b>${h(f.nom || f.x)}</b><small>Lot ${h(f.ref)} · ${h(f.prop)}</small><small>${X.slice(0, 4).map((x) => h(x.ex)).join(", ")}${X.length > 4 ? "…" : ""} · ${euro0(X.reduce((a, x) => a + x.prov, 0))}</small></span>
          <span class="m-montant">${pastille(D.lib.rg[X[0].st][0], h(D.lib.rg[X[0].st][1]))}${f.et === "S" ? "<small>parti</small>" : ""}</span></a></li>`, rien("Aucune régularisation dans ce cas."))}`;
    };
    const vueHonoraires = (D) => {
      if (!D.ho) return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Honoraires</h1>${absent("des honoraires")}`;
      const o = D.ho, M = moisHonos(D);
      return `${retour("#/g/controles", "Contrôles")}<h1 class="m-h1">Honoraires</h1><p class="m-sous">Exercice ${h(o.ex)} · tout le service</p>
        <div class="m-carte">${ligne("Facturés (net)", euro(o.net))}${ligne("dont locataires", euro(o.factL))}${ligne("Reversés au cabinet", euro(o.rev))}${ligne("Reste à reverser", euro(o.resteNow))}
          ${ligne("Dernier reversement", o.last ? `${date(o.last)} ${pastille(o.tard ? "alerte" : "ok", `il y a ${pl(o.lastAge, "jour")}`)}` : pastille("alerte", "aucun"))}${o.debit ? ligne("Reversé en trop", pl(o.debit, "compte")) : ""}</div>
        ${section("Par nature", `<ul class="m-liste compacte">${o.nat.map(([fam, net, rev, , hors]) => `<li><span class="m-txt"><b>${h(fam)}</b><small>reversé ${euro(rev)}${hors ? " · hors cabinet" : ""}</small></span><b>${euro(net)}</b></li>`).join("")}</ul>`, true)}
        ${section("Mois par mois", `<ul class="m-liste compacte">${M.map((m) => `<li><span class="m-txt"><b>${h(mois(m.m))}</b><small>facturé ${euro0(m.net)} · reversé ${euro0(m.rev)}${m.vir ? ` le ${date(m.vir)}` : ""}</small>${m.note ? `<small class="mg-note">${h(m.note)}</small>` : ""}</span>
          <span class="m-montant">${Math.abs(m.ecart) >= 0.005 ? `<b>${euro(m.ecart)}</b>` : ""}${pastille(...(D.lib.ho[m.st] || ["neutre", ""]))}</span></li>`).join("")}</ul>`, true, M.some((m) => m.st === "expliquer") ? ` <span class="m-n">${M.filter((m) => m.st === "expliquer").length}</span>` : "")}`;
    };

    // ------------------------------------------------------------------ portefeuille par gestionnaire
    const vuePortefeuille = (D) => {
      if (!D.par[""].pf) return `<h1 class="m-h1">Portefeuille</h1>${sansRequetes}`;
      const T = D.par[""].pf, ex = D.ho ? h(D.ho.ex) : "", sans = D.F.filter((f) => f.pf && !f.g).length;
      const bloc = (nom, o, c) => `<div class="m-carte mg-gest ${c === null ? "total" : ""}"><h2>${h(nom)}</h2>
        ${ligne("Lots gérés", `${nb(o.lots)}<small>${nb(o.loues)} loués${o.occupation == null ? "" : ` · ${pct(o.occupation)}`}</small>`)}${ligne("Loyers par mois", `${euro0(o.loyers)}<small>${o.loyerMoyen == null ? "" : `${euro0(o.loyerMoyen)} par lot loué`}</small>`)}
        ${o.hono == null ? "" : ligne(`Honoraires${ex ? `<small>${ex}</small>` : ""}`, `${euro0(o.hono)}<small>${[o.taux == null ? "" : `${pct(o.taux)} des loyers`, o.honoLot == null ? "" : `${euro0(o.honoLot)}/lot`].filter(Boolean).join(" · ")}</small>`)}
        ${o.dossiers == null ? "" : ligne("Impayés", `${c !== null && o.duMois != null && T.duMois && o.duMois > 1.3 * T.duMois ? `<span class="m-du">${pl(o.dossiers, "dossier")}</span>` : pl(o.dossiers, "dossier")}<small>${o.dossiers ? `${euro0(o.du)}${o.duMois == null ? "" : ` · ${pct(o.duMois, 0)} d'un mois de loyers`}` : "aucun impayé"}</small>`)}
        ${ligne("Lots vacants", `${nb(o.vacants)}<small>${o.vacants ? `${euro0(o.perdu)} perdus par mois` : "tout est loué"}</small>`)}${o.entrees == null ? "" : ligne("Entrées / sorties<small>12 mois</small>", `+${nb(o.entrees)} / −${nb(o.sorties)}<small>${pl(o.prevus, "départ prévu", "départs prévus")}</small>`)}
        ${c ? `<button type="button" class="m-bouton" data-voir-gest="${h(c)}">Voir son portefeuille →</button>` : ""}</div>`;
      return `<h1 class="m-h1">Portefeuille</h1>${fraicheur(D)}${bloc("Tout le service", T, null)}${D.gest.filter(([c]) => D.par[c] && D.par[c].pf && (D.par[c].pf.lots || D.par[c].pf.dossiers)).map(([c, n]) => bloc(n, D.par[c].pf, c)).join("")}
        ${sans ? `<p class="m-aide">Le total du service compte aussi ${pl(sans, "lot")} sans gestionnaire dans SPI.</p>` : ""}<p class="m-aide">En rouge : impayés nettement au-dessus de la moyenne du service.</p>`;
    };

    const VUES = { "": vueAccueil, locataires: vueLocataires, fiche: (D, p, arg) => vueFiche(D, arg), mandat: (D, p, arg) => vueMandat(D, arg), impayes: vueImpayes, controles: vueControles, banque: vueBanque, attente: vueAttente, caf: vueCaf, compte: vueCompte, depots: vueDepots, reguls: vueReguls, honoraires: vueHonoraires, portefeuille: vuePortefeuille };
    const ICONES = {
      accueil: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>'), locataires: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>'),
      impayes: svg('<path d="M18 7a7 7 0 1 0 0 10"/><path d="M4 10.5h9M4 13.5h8"/>'), controles: svg('<path d="M4 6h10M4 12h10M4 18h6"/><path d="m16 16 2 2 4-4.5"/>'), portefeuille: svg('<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6M2 21h20"/>'),
    };
    return {
      onglets: [["", "Accueil", ICONES.accueil], ["locataires", "Locataires", ICONES.locataires], ["impayes", "Impayés", ICONES.impayes], ["controles", "Contrôles", ICONES.controles], ["portefeuille", "Portefeuille", ICONES.portefeuille]],
      actif: { fiche: "locataires", mandat: "locataires", banque: "controles", attente: "controles", caf: "controles", compte: "controles", depots: "controles", reguls: "controles", honoraires: "controles" },
      /** Contenu de la page r = {page, arg, params} ; sans résumé dans la sauvegarde, dit quoi faire. */
      afficher: (r) => {
        suivre(r); suite = null;
        const D = donnees();
        if (!D) return `${bandeauBase()}<h1 class="m-h1">Gérance</h1><div class="m-carte"><p>La gérance n'est pas dans la sauvegarde chargée.</p>
          <p class="m-aide">Sur le PC, ouvrez K-BDD (version 1.467 ou plus récente) avec le dossier BASE DE DONNÉES relié : il ajoute tout seul le résumé de la gérance à la sauvegarde. Rechargez ensuite la base ici, avec la pastille en haut à droite.</p></div>${lienBase()}`;
        return (VUES[r.page] || vueAccueil)(D, r.params, r.arg);
      },
      brancher: (r) => {
        const g = $("#m-gest"), D = donnees();
        if (g) g.addEventListener("change", () => { memo.set("gerance.gest", g.value || null); afficher(); });
        $$("[data-gest-tous]").forEach((b) => b.addEventListener("click", () => { memo.set("gerance.gest", null); afficher(); }));
        $$("[data-voir-gest]").forEach((b) => b.addEventListener("click", () => { memo.set("gerance.gest", b.dataset.voirGest); location.hash = "#/g"; }));
        const brancherSuite = () => { const b = $("#mg-suite"); if (b) b.addEventListener("click", () => {
          const s = suite, html = s.L.slice(s.n, s.n + PAR_PAGE).map(s.html).join(""); s.n += PAR_PAGE; $("#mg-liste").insertAdjacentHTML("beforeend", html);
          if (s.n >= s.L.length) b.remove(); else b.textContent = `Afficher la suite (${nb(s.L.length - s.n)})`;
        }); };
        brancherSuite();
        if (aRetrouver) { while (suite && $("#mg-suite") && suite.n < aRetrouver.n) $("#mg-suite").click(); window.scrollTo(0, aRetrouver.y || 0); }
        const q = $("#mg-cherche");
        if (q) q.addEventListener("input", () => { recherche = q.value; $("#mg-resultats").innerHTML = listeFiches(D, r.params); brancherSuite(); });
        const qc = $("#mg-cherche-compte");
        if (qc) qc.addEventListener("input", () => { chercheCompte.q = qc.value; const c = comptesAttente(D).find((x) => String(x.cle) === r.arg); if (c) { $("#mg-lignes").innerHTML = listeLignes(D, c, r.params.f || ""); brancherSuite(); } });
      },
    };
  };
})(globalThis.K = globalThis.K || {});
