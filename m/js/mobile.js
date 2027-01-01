/* K-BDD mobile : consultation en lecture seule sur téléphone.
   La base est chargée depuis la sauvegarde OneDrive (« K-BDD - sauvegarde.json », choisie dans les fichiers du téléphone)
   et gardée dans ce navigateur ; rien n'est modifié ni renvoyé. Les calculs sont ceux de l'application (metier, registre…).
   Deux espaces, comme sur le PC : Syndic (ce fichier) et Gérance (js/mobile-gerance.js), l'appui sur le logo de l'en-tête passe de l'un à l'autre. */
(function (K) {
  "use strict";
  const U = K.U, S = K.S, M = K.M;
  const h = U.echapper;
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const VEILLE = "../veille/veille-donnees.js"; // même site que la page
  const memo = {
    get: (k) => { try { return JSON.parse(localStorage.getItem("kbdd.m." + k)); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem("kbdd.m." + k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
  };
  const base = () => memo.get("base") || null; // {fichier, fichier_du, base_du, charge_le}
  const vide = () => !Object.keys(S.db.copros).length;

  // ------------------------------------------------------------------ portefeuille
  const pfValide = (p) => !!p && S.db.personnes.some((x) => `${x.role}:${x.prenom}` === p);
  /** Comme sur le PC : choix mémorisé, sinon portefeuille par défaut des paramètres, sinon le comptable par défaut du PC. */
  const portefeuille = () => {
    const p = memo.get("portefeuille");
    if (p === "*") return "";
    if (pfValide(p)) return p;
    const d = S.param("portefeuille_defaut");
    if (d === "*") return "";
    if (pfValide(d)) return d;
    return "";
  };
  const optionsPortefeuille = () => {
    const pf = portefeuille(), roles = { comptable: "Comptable", gestionnaire: "Gestionnaire", assistante: "Assistante" };
    return `<option value="" ${pf ? "" : "selected"}>Tout le cabinet</option>${S.db.personnes.filter((p) => roles[p.role]).sort((a, b) => a.role.localeCompare(b.role) || a.prenom.localeCompare(b.prenom))
      .map((p) => `<option value="${h(`${p.role}:${p.prenom}`)}" ${pf === `${p.role}:${p.prenom}` ? "selected" : ""}>${roles[p.role]} · ${h(p.prenom)}</option>`).join("")}`;
  };
  const coprosPf = () => S.copros().filter((c) => c.actif && M.dansPortefeuille(c, portefeuille()));

  // ------------------------------------------------------------------ petits éléments
  const pastille = (cls, t) => `<span class="m-pastille ${cls}">${t}</span>`;
  const ligne = (l, v) => (v === "" || v === null || v === undefined ? "" : `<div class="m-ligne"><span>${l}</span><b>${v}</b></div>`);
  const section = (titre, corps, ouvert = false, badge = "") => (corps ? `<details class="m-section" ${ouvert ? "open" : ""}><summary>${titre}${badge}</summary><div class="m-corps">${corps}</div></details>` : "");
  const lienCopro = (c) => `#/copro/${encodeURIComponent(c.numero)}`;

  /* Choix de la sauvegarde. Sans type de fichier, l'iPhone affiche d'abord un menu (photos, appareil photo, fichiers) ; avec des types qui ne sont ni photo
     ni vidéo, la liste des fichiers s'ouvre directement. « octet-stream » vaut pour n'importe quel fichier : « .json » seul grisait la sauvegarde dans OneDrive. */
  const TYPES_SAUVEGARDE = "application/octet-stream,application/json,text/plain";
  const CHOIX_SAUVEGARDE = `<input type="file" data-charger-base accept="${TYPES_SAUVEGARDE}" hidden>`;

  // ------------------------------------------------------------------ accueil
  const JOURS_BASE_ANCIENNE = 2;
  /** Âge de la base chargée en jours (date de la sauvegarde), null si inconnu. */
  const ageBase = () => { const b = base(), t = b && b.base_du ? Date.parse(b.base_du) : NaN; return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / 864e5); };
  const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const jourLong = () => { const a = U.aujourdhui(); return `${JOURS[new Date(`${a}T12:00:00`).getDay()]} ${Number(a.slice(8, 10))} ${U.MOIS[Number(a.slice(5, 7)) - 1]}`; };
  const ordreNiveau = { alerte: 0, attention: 1, info: 2 };
  /** Points du jour, comme la Ma journée du PC (calculs partagés), en lecture seule : ce qui se traite sur le PC est signalé « sur le PC ». */
  const prioritesMobile = (pf, n) => {
    const auj = U.aujourdhui(), dans = (x) => { const c = S.copro(x.copro); return !c || M.dansPortefeuille(c, pf); }, p = [];
    const med = M.medASuivre(pf);
    if (med && med.a_relancer) p.push({ niveau: "alerte", titre: `${med.a_relancer} mise(s) en demeure à relancer`, detail: "envoyées depuis plus de 30 jours sans baisse du solde", lien: "#/relances?f=relancer" });
    if (M.rappelsProtocoles) M.rappelsProtocoles(auj, dans).forEach((r) => p.push({ niveau: r.niveau, titre: r.titre, detail: r.detail, lien: r.p ? `#/copro/${encodeURIComponent(r.p.copro)}` : "#/relances?vue=protocoles" }));
    if (M.rappelsEtatsDates) M.rappelsEtatsDates(auj, (e) => dans(e)).forEach((r) => p.push({ niveau: r.niveau, titre: r.titre, detail: r.detail, lien: r.x && r.x.e ? `#/copro/${encodeURIComponent(r.x.e.copro)}` : "#/agenda" }));
    if (M.rappelsConventions) M.rappelsConventions(auj, (c) => M.dansPortefeuille(c, pf)).forEach((r) => p.push({ niveau: r.niveau, titre: r.titre, detail: r.detail, lien: `#/copro/${encodeURIComponent(r.copro)}` }));
    if (M.rappelsChorus) M.rappelsChorus(auj, (c) => M.dansPortefeuille(c, pf)).forEach((r) => p.push({ niveau: r.niveau, titre: r.titre, detail: r.detail, pc: true }));
    if (M.echeancesJournee) M.echeancesJournee(auj, pf).forEach((x) => p.push({ niveau: x.retard ? "attention" : "info",
      titre: `${x.retard ? `Échéance du ${U.jjmmaaaa(x.date)}` : "Aujourd'hui"} : ${x.copro ? `${x.copro} · ` : ""}${x.titre}`, detail: x.detail || "", lien: x.copro ? `#/copro/${encodeURIComponent(x.copro)}` : "#/agenda" }));
    const rg = M.rappelBalanceGenerale && M.rappelBalanceGenerale(auj);
    if (rg) p.push({ niveau: "attention", titre: "Balance générale à importer", detail: `échéance du ${U.jjmmaaaa(rg.echeance)}${rg.derniere ? ` · dernier import le ${U.jjmmaaaa(rg.derniere)}` : ""}`, pc: true });
    const re = M.rappelEdfTrimestre && M.rappelEdfTrimestre();
    if (re) p.push({ niveau: "attention", titre: `Consos EDF à télécharger (fin ${re.trimestre})`, detail: "export des factures EDF", pc: true });
    if (n.registre) p.push({ niveau: "attention", titre: `Registre : ${n.registre} copro(s) à mettre à jour`, detail: "mise à jour annuelle, mandat ou copro perdue", lien: "#/copros?f=registre" });
    if (n.aFaire) p.push({ niveau: "info", titre: `${n.aFaire} synthèse(s) à faire`, detail: "dernier exercice clos", lien: "#/copros?f=synthese" });
    return p.sort((a, b) => ordreNiveau[a.niveau] - ordreNiveau[b.niveau]);
  };
  const ICONE_NIVEAU = { alerte: "!", attention: "!", info: "i" };
  const prioHtml = (x) => { const t = x.lien ? "a" : "div"; return `<li><${t} class="m-prio ${x.niveau}"${x.lien ? ` href="${x.lien}"` : ""}><i aria-hidden="true">${ICONE_NIVEAU[x.niveau]}</i>
      <span class="m-txt"><b>${h(x.titre)}</b>${x.detail ? `<small>${h(x.detail)}</small>` : ""}</span>${x.pc ? pastille("neutre", "sur le PC") : ""}</${t}></li>`; };
  /** Bandeau « base ancienne » en haut des deux accueils. */
  const bandeauBase = () => {
    const age = ageBase();
    return age !== null && age > JOURS_BASE_ANCIENNE ? `<div class="m-base-ancienne"><div><b>Base du ${h(new Date(base().base_du).toLocaleDateString("fr-FR"))}</b>
        <span>il y a ${age} jours : rechargez la dernière sauvegarde OneDrive</span></div>
        <label class="m-bouton primaire">Recharger${CHOIX_SAUVEGARDE}</label></div>` : "";
  };
  const lienBase = () => `<a class="m-lien-carte m-lien-base" href="#/base"><span class="m-txt"><b>Base sur ce téléphone</b><small>${base() && base().charge_le ? `chargée le ${h(String(base().charge_le).slice(0, 16))} · ` : ""}détails, effacement</small></span><span aria-hidden="true">→</span></a>`;
  const vueAccueil = () => {
    const pf = portefeuille(), actives = coprosPf();
    const suivi = M.suiviSyntheses(pf), aFaire = suivi.filter((l) => l.statut !== "envoyee");
    const todos = suivi.flatMap((l) => l.todos_ouvertes.map((t) => ({ l, t })));
    const rappros = M.listeCopros().filter((c) => c.actif && M.dansPortefeuille(c, pf) && ["retard", "alerte"].includes(c.rappro_statut));
    const med = M.medASuivre(pf);
    const numeros = new Set(actives.map((c) => c.numero));
    const impayes = S.db.impayes.filter((i) => numeros.has(i.copro) && !["Régularisé", "Traité"].includes(i.statut)).length
      + (S.db.incidents_bq || []).filter((i) => numeros.has(i.copro) && !["Régularisé", "Traité"].includes(i.statut)).length;
    const registre = M.registreCopros().length ? actives.map((c) => ({ c, k: M.controleRegistre(c) })).filter((x) => x.k && x.k.statut === "alerte") : [];
    const prio = prioritesMobile(pf, { aFaire: aFaire.length, registre: registre.length });
    const tuile = (n, l, lien, cls = "") => `<a class="m-tuile ${n ? cls : "ok"}" href="${lien}"><b>${n}</b><span>${l}</span></a>`;
    const auj = U.aujourdhui(), fin = U.decalerJours(auj, 30), proche = U.decalerJours(auj, 3);
    const ev = M.calendrier(auj.slice(0, 7), 2, pf).filter((e) => e.date >= auj && e.date <= fin && e.statut !== "faite").sort((a, b) => a.date.localeCompare(b.date));
    return `${bandeauBase()}
      <p class="m-jour">${h(jourLong())}</p>
      <h1 class="m-h1">Ma journée</h1>
      <label class="m-pf"><span>Portefeuille</span><select id="m-pf">${optionsPortefeuille()}</select></label>
      ${prio.length ? `<ul class="m-prios">${prio.map(prioHtml).join("")}</ul>` : '<p class="m-vide-ok">✓ Rien d\'urgent aujourd\'hui.</p>'}
      <h2 class="m-h2">Chiffres clés</h2>
      <div class="m-tuiles">
        ${tuile(aFaire.length, "synthèses à faire", "#/copros?f=synthese", "info")}
        ${tuile(med ? med.a_relancer : 0, "mises en demeure à relancer", "#/relances?f=relancer", "alerte")}
        ${tuile(todos.length, "tâches ouvertes", "#/taches", "info")}
        ${tuile(rappros.length, "rappros en retard", "#/copros?f=rappro", "alerte")}
        ${tuile(registre.length, "registre à mettre à jour", "#/copros?f=registre", "alerte")}
        ${tuile(impayes, "impayés CIC à traiter", "#/copros?f=impayes", "alerte")}
      </div>
      <h2 class="m-h2">Prochaines échéances <a class="m-h2-lien" href="#/agenda">Agenda →</a></h2>
      ${ev.length ? `<ul class="m-liste">${ev.slice(0, 8).map((e) => evenement(e, auj, proche)).join("")}</ul>` : '<p class="m-muted">Aucune échéance dans les 30 prochains jours.</p>'}
      <a class="m-lien-carte" href="#/veille"><span class="m-txt"><b>Veille juridique</b><small>collecte du jour et presse sur vos copros</small></span><span aria-hidden="true">→</span></a>
      ${lienBase()}`;
  };
  const evenement = (e, auj = U.aujourdhui(), proche = U.decalerJours(auj, 3)) => `<li><a href="${e.copro ? `#/copro/${encodeURIComponent(e.copro)}` : "#/agenda"}"><span class="m-date ${e.date <= auj ? "urgent" : e.date <= proche ? "proche" : ""}">${U.jjmmaaaa(e.date).slice(0, 5)}</span>
      <span class="m-txt"><b>${e.copro ? `${h(e.copro)} ` : ""}${h(e.titre)}</b>${e.nom ? `<small>${h(e.nom)}</small>` : e.detail ? `<small>${h(e.detail)}</small>` : ""}</span>
      ${e.statut === "a_faire" ? pastille("retard", "à faire") : ""}</a></li>`;

  // ------------------------------------------------------------------ relances : mises en demeure et protocoles (lecture seule)
  // dossier de protection juridique (pj.js n'est pas chargé sur le téléphone)
  if (!M.dossierPJ) M.dossierPJ = (cle) => (((S.db.relances || {}).suivi || {})[cle] || {}).pj || null;
  const LIB_RECOUVREMENT = { pj: "protection juridique", protocole: "protocole", contentieux: "contentieux", echeancier: "échéancier" };
  const ETAT_PROTOCOLE = { en_cours: ["info", "en cours"], defaut: ["alerte", "échéance impayée"], termine: ["ok", "terminé"] };
  const vueRelances = (params) => {
    const pf = portefeuille(), protocoles = params.vue === "protocoles";
    const seg = `<div class="m-segment" role="tablist"><a href="#/relances" class="${protocoles ? "" : "actif"}" role="tab" aria-selected="${!protocoles}">Mises en demeure</a>
      <a href="#/relances?vue=protocoles" class="${protocoles ? "actif" : ""}" role="tab" aria-selected="${protocoles}">Protocoles</a></div>`;
    if (protocoles) {
      const l = M.listeProtocoles ? M.listeProtocoles(U.aujourdhui(), (p) => { const c = S.copro(p.copro); return !c || M.dansPortefeuille(c, pf); }) : [];
      return `<h1 class="m-h1">Relances</h1>${seg}${l.length ? `<ul class="m-liste">${l.map((x) => { const [cls, lib] = ETAT_PROTOCOLE[x.statut] || ["neutre", x.statut || "—"];
        return `<li><a href="#/copro/${encodeURIComponent(x.copro)}"><span class="m-num">${h(x.copro)}</span><span class="m-txt"><b>${h(x.nom || x.cle)}</b>
          <small>${x.payees} / ${x.nb} échéances payées · reste ${U.euro(x.restant)}${x.prochaine ? ` · prochaine le ${U.jjmmaaaa(x.prochaine.date)}` : ""}</small></span>${pastille(cls, lib)}</a></li>`; }).join("")}</ul>`
        : '<p class="m-muted">Aucun protocole d\'accord dans la base chargée.</p>'}`;
    }
    const med = M.medASuivre(pf);
    if (!med || !med.meds.length) return `<h1 class="m-h1">Relances</h1>${seg}<p class="m-muted">${med ? "Aucune mise en demeure en cours." : "Aucune campagne de relance dans la base chargée."}</p>`;
    const relancer = params.f === "relancer";
    return `<h1 class="m-h1">Relances</h1>${seg}
      <p class="m-sous">Campagne du ${U.jjmmaaaa(med.date)} · ${med.med} mise(s) en demeure · ${U.euro(med.solde_med)}</p>
      <input type="search" id="m-cherche-med" class="m-cherche" placeholder="Copro, copropriétaire…" autocomplete="off">
      <div class="m-filtres"><a class="m-puce ${relancer ? "actif" : ""}" href="${relancer ? "#/relances" : "#/relances?f=relancer"}">${relancer ? `à relancer (${med.a_relancer}) ✕` : `à relancer seulement (${med.a_relancer})`}</a></div>
      <ul class="m-liste" id="m-med">${med.meds.filter((l) => !relancer || l.a_relancer).map((l) => `<li data-texte="${h(U.normaliser(`${l.copro} ${l.nom} ${l.immeuble || ""}`))}">
        <a href="#/copro/${encodeURIComponent(l.copro)}"><span class="m-num">${h(l.copro)}</span><span class="m-txt"><b>${h(l.nom)}</b>
          <small>MED du ${U.jjmmaaaa(l.derniere_med)}${l.nb_med > 1 ? ` (${l.nb_med}e)` : ""} · il y a ${l.delai_med}&nbsp;j${l.note ? ` · ${h(l.note)}` : ""}</small></span>
          <span class="m-montant"><b>${U.euro(l.solde)}</b>${l.a_relancer ? pastille("alerte", "à relancer") : l.recouvrement ? pastille("info", LIB_RECOUVREMENT[l.recouvrement] || l.recouvrement) : ""}</span></a></li>`).join("") || '<li class="m-muted">Aucune mise en demeure à relancer.</li>'}</ul>`;
  };
  const brancherRelances = () => {
    const champ = $("#m-cherche-med");
    if (champ) champ.addEventListener("input", () => { const q = U.normaliser(champ.value); $$("#m-med li[data-texte]").forEach((li) => { li.hidden = !!q && !li.dataset.texte.includes(q); }); });
  };

  // ------------------------------------------------------------------ liste des copros (recherche, filtres de l'accueil)
  const FILTRES = { synthese: "synthèse à faire", registre: "registre à mettre à jour", rappro: "rappro en retard", impayes: "impayés à traiter" };
  /** Compte cherché par son RIB ou son IBAN (collé tel quel, ou quelques chiffres) : sa ligne, qui mène à la copro ; sinon ce qui ne va pas (clé fausse, compte proche, compte d'un débiteur). « » si ce n'est pas un numéro de compte. */
  const comptesCherches = (q, coproTrouvee) => {
    if (!M.chercherComptes) return "";
    const lu = M.lireRechercheCompte(q); if (lu.type !== "numero" || (lu.numero.length < 6 && coproTrouvee)) return "";
    const r = M.chercherComptes(q), d = M.direRecherche(r), L = [...r.lignes, ...r.proches], T = r.lignes.length ? [] : M.titulairesDuCompte(r.numero), MAX = 20;
    const numero = (x, { de = 0, a = 0 }) => { let t = "", i = 0; for (const ch of M.espacerIban(x.iban) || x.rib) { const n = ch !== " ", dans = n && i >= de && i < a; t += dans ? `<mark>${ch}</mark>` : h(ch); if (n) i++; } return t.replace(/<\/mark><mark>/g, "").replace(/<\/mark> <mark>/g, " "); };
    const qui = (t) => `<p class="m-note">Compte de <b>${h(t.nom || "?")}</b>${t.vers.slice(0, 3).map((v) => `<br>${h(v.quoi)} ${U.euro(v.montant)}${v.copro ? `, copro <a href="#/copro/${h(v.copro)}">${h(v.copro)}</a>` : ""} le ${U.jjmmaaaa(v.date)}`).join("")}</p>`;
    return `${d && d.ton !== "ok" && !(T.length && !r.proches.length) ? `<p class="m-note ${d.ton === "retard" ? "m-note-retard" : ""}">${h(d.texte)}</p>` : ""}${T.map(qui).join("")}
      ${L.length ? `<ul class="m-liste m-comptes">${L.slice(0, MAX).map((l) => { const x = l.x, corps = `<span class="m-num">${h(x.copro || "—")}</span><span class="m-txt"><b>${h(x.nom || x.libelle || M.NATURES_COMPTE[x.nature])}</b><small>${h([x.nom !== M.NATURES_COMPTE[x.nature] && M.NATURES_COMPTE[x.nature], x.nature === "courant" || x.nature === "livret" || !x.nom ? "" : x.libelle, l.texte].filter(Boolean).join(" · "))}</small><small class="m-iban">${numero(x, l)}</small></span>`;
        return `<li>${x.base ? `<a href="#/copro/${encodeURIComponent(x.copro)}">${corps}</a>` : `<span class="m-rang">${corps}</span>`}</li>`; }).join("")}</ul>${L.length > MAX ? `<p class="m-muted">${L.length - MAX} autre(s) compte(s) : tapez plus de chiffres.</p>` : ""}` : ""}`;
  };
  const vueCopros = (params) => {
    const f = FILTRES[params.f] ? params.f : "", pf = portefeuille();
    let liste = params.tout ? S.copros() : coprosPf();
    if (f === "synthese") { const s = new Set(M.suiviSyntheses(pf).filter((l) => l.statut !== "envoyee").map((l) => l.copro.numero)); liste = liste.filter((c) => s.has(c.numero)); }
    if (f === "registre") liste = liste.filter((c) => { const k = M.controleRegistre(c); return k && k.statut === "alerte"; });
    if (f === "rappro") { const s = new Set(M.listeCopros().filter((c) => ["retard", "alerte"].includes(c.rappro_statut)).map((c) => c.numero)); liste = liste.filter((c) => s.has(c.numero)); }
    if (f === "impayes") liste = liste.filter((c) => S.db.impayes.some((i) => i.copro === c.numero && !["Régularisé", "Traité"].includes(i.statut)) || (S.db.incidents_bq || []).some((i) => i.copro === c.numero && !["Régularisé", "Traité"].includes(i.statut)));
    return `<h1 class="m-h1">Copros${f ? ` <small class="m-muted">${h(FILTRES[f])}</small>` : ""}</h1>
      <input type="search" id="m-cherche" class="m-cherche" placeholder="N°, nom, adresse, RIB ou IBAN…" aria-label="Chercher une copro, un RIB ou un IBAN" autocomplete="off" value="${h(params.q || "")}">
      <div id="m-comptes" aria-live="polite"></div>
      <div class="m-filtres">${f ? `<a class="m-puce actif" href="#/copros">${h(FILTRES[f])} ✕</a>` : ""}
        <a class="m-puce ${params.tout ? "actif" : ""}" href="${params.tout ? "#/copros" : "#/copros?tout=1"}">${params.tout ? "toutes les copros ✕" : "toutes les copros (actives ou non)"}</a></div>
      <ul class="m-liste" id="m-copros">${liste.map((c) => `<li data-texte="${h(U.normaliser(`${c.numero} ${c.nom} ${c.adresse} ${c.ville}`))}"><a href="${lienCopro(c)}">
        <span class="m-num">${h(c.numero)}</span><span class="m-txt"><b>${h(c.nom)}</b><small>${h([c.adresse, c.ville].filter(Boolean).join(", "))}</small></span>
        ${c.actif ? "" : pastille("neutre", c.perdue ? "perdue" : "inactive")}</a></li>`).join("") || '<li class="m-muted">Aucune copro.</li>'}</ul>`;
  };
  const brancherCopros = () => {
    const champ = $("#m-cherche");
    const filtrer = () => {
      const q = U.normaliser(champ.value); let vues = 0;
      $$("#m-copros li[data-texte]").forEach((li) => { li.hidden = !!q && !li.dataset.texte.includes(q); if (!li.hidden) vues++; });
      const comptes = q ? comptesCherches(champ.value, vues > 0) : ""; $("#m-comptes").innerHTML = comptes; $("#m-copros").hidden = $(".m-filtres").hidden = !!comptes && !vues;
    };
    champ.addEventListener("input", filtrer); filtrer();
  };

  // ------------------------------------------------------------------ fiche copro
  const tel = (s) => String(s || "").replace(/(\+?\d[\d .]{8,}\d)/g, (m) => `<a href="tel:${m.replace(/[ .]/g, "")}">${m}</a>`)
    .replace(/([\w.+-]+@[\w-]+\.[\w.-]+)/g, '<a href="mailto:$1">$1</a>');
  const vueCopro = (numero) => {
    const c = S.copro(numero);
    if (!c) return '<p class="m-muted">Copro introuvable.</p>';
    const adresse = [c.adresse, [c.code_postal, c.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const ht = M.honosHt(c.honos_ttc), un = M.honosParUnite(c.honos_ttc, c.quantite);
    // synthèse et tâches du dernier exercice clos
    const e = M.etatSynthese(c), STATUT = { a_faire: ["retard", "à faire"], en_cours: ["info", "fiche sauvegardée"], envoyee: ["ok", "mail préparé"] };
    const synthese = `${ligne("Exercice", `${h(e.exercice.libelle)} ${pastille(...STATUT[e.statut])}`)}${e.manquants.length ? ligne("Extractions", `${e.manquants.map((m) => m.role).join(" + ")} manquante(s)`) : ""}
      ${e.todos_ouvertes.length ? `<ul class="m-puces">${e.todos_ouvertes.map((t) => `<li>☐ ${h(t.texte)}</li>`).join("")}</ul>` : '<p class="m-muted">Aucune tâche ouverte.</p>'}`;
    // mandat
    const m = c.mandat || {}, fin = M.finMandat(m), ctl = M.controleMandat(c, K.E.exerciceClos(c.exercice || "01/01 au 31/12"), null);
    const mandat = fin || m.debut ? `${ligne("Mandat", `${m.debut ? `du ${U.jjmmaaaa(m.debut)} ` : ""}${fin ? `au ${U.jjmmaaaa(fin)}` : ""}`)}
      ${fin ? ligne("État", ctl.expire ? pastille("alerte", "expiré") : ctl.a_renouveler ? pastille("retard", "à renouveler à la prochaine AG") : pastille("ok", "en cours")) : ""}
      ${m.revision_pct !== "" && m.revision_pct !== undefined && m.revision_pct !== null ? ligne("Révision", `${U.nombre(Number(m.revision_pct), 1)} % par an`) : ""}${m.modalites ? `<p class="m-note">${h(m.modalites)}</p>` : ""}` : '<p class="m-muted">Non renseigné.</p>';
    // registre
    const k = M.registreCopros().length ? M.controleRegistre(c) : null;
    const MAJ = { a_jour: ["ok", "à jour"], a_faire: ["info", "à faire après l'AG"], en_retard: ["retard", "en retard"], perdue: ["neutre", "copro perdue"] };
    const registre = !k ? "" : k.statut === "ignoree" ? '<p class="m-muted">Hors registre.</p>' : !k.r ? '<p class="m-muted">Pas encore rattachée au registre (à faire sur le PC).</p>'
      : `${ligne("Immatriculation", h(k.r.numero_immatriculation))}${ligne("Mise à jour", `${U.jjmmaaaa(k.r.date_derniere_maj)} ${pastille(...MAJ[k.maj.statut])}`)}
        ${ligne("Échéance", U.jjmmaaaa(k.maj.echeance))}${ligne("Fin de mandat", U.jjmmaaaa(k.r.date_fin_dernier_mandat))}
        ${k.alertes.length ? `<ul class="m-puces">${k.alertes.map((a) => `<li class="m-${a.niveau}">${h(a.texte)}</li>`).join("")}</ul>` : ""}`;
    // banque et impayés
    const r = M.rapprochementCopro(c), st = r ? M.statutRapproLigne(r) : "absent";
    const numeros = (brut) => { const x = M.coordonneesCompte(brut); return [["IBAN", x.iban && M.espacerIban(x.iban)], ["RIB", x.rib]].filter(([, t]) => t).map(([nom, t]) => `<button type="button" class="m-numero" data-m-copier="${h(t)}" data-nom="${nom}"><small>${nom}</small><i>Copier</i><span>${h(t)}</span></button>`).join(""); };
    const cleR = r ? M.cleRib(r.rib) : "", autresComptes = M.comptesDeCopro(c.numero).filter((x) => x.cle !== cleR).map((x) => `<p class="m-muted m-compte"><b>${h(M.NATURES_COMPTE[x.nature])}</b>${x.origine === "fiche" ? " · noté dans la fiche" : x.origine === "releve" ? " · rattaché à la main" : x.rapproche ? ` · relevé du ${U.jjmmaaaa(x.rapproche)}` : ""}</p>${numeros(x.iban || x.rib)}`).join("");
    const banque = (r ? `${ligne("Compte", h(r.libelle))}${ligne("Dernier relevé", `${U.jjmmaaaa(r.date_releve) || "—"} ${pastille(st === "ok" ? "ok" : "retard", st === "ok" ? "à jour" : "en retard")}`)}
      ${ligne("Solde relevé", U.euro(r.solde_releve))}${r.ecart ? ligne("Écart", U.euro(r.ecart)) : ""}${numeros(r.rib)}` : '<p class="m-muted">Aucun compte courant dans le dernier contrôle rappro.</p>') + autresComptes;
    const ouverts = (l) => !["Régularisé", "Traité"].includes(l.statut);
    const imp = S.db.impayes.filter((i) => i.copro === c.numero && ouverts(i)), inc = (S.db.incidents_bq || []).filter((i) => i.copro === c.numero && ouverts(i));
    const impayes = imp.length + inc.length ? `<ul class="m-liste compacte">${[...imp.map((i) => ({ d: i.date_impaye, t: i.debiteur || "N/A", m: i.montant, s: i.statut })),
      ...inc.map((i) => ({ d: i.date, t: `${i.type || "Incident"} · ${i.contrepartie || "N/A"}`, m: i.montant, s: i.statut }))]
      .map((x) => `<li><span class="m-date">${U.jjmmaaaa(x.d).slice(0, 5)}</span><span class="m-txt"><b>${h(x.t)}</b><small>${h(x.s)}</small></span><b>${U.euro(x.m)}</b></li>`).join("")}</ul>` : "";
    // copropriétaires
    // énergie : points de livraison EDF (clé, consommations des deux dernières années, puissance) et sous-compteurs (dernier relevé, conso, contrôle compta)
    const energie = (() => {
      let pdl = [];
      try { pdl = M.pdlCopro ? M.pdlCopro(c).pdl : []; } catch (e) { pdl = []; }
      const sc = (c.sous_compteurs || []);
      if (!pdl.length && !sc.length) return "";
      const kwh = (v) => (v === null || v === undefined ? "—" : `${U.nombre(v, 0)} kWh`);
      const blocPdl = pdl.map((p) => {
        const ans = Object.keys(p.annees || {}).sort().slice(-2).reverse();
        const ct = M.contratPdl ? M.contratPdl(p.rae) : null;
        const puissance = ct && ct.ps ? `${U.nombre(ct.ps, 0)} kVA${ct.pm ? ` · max ${U.nombre(ct.pm, 0)} kVA (${U.nombre(ct.taux * 100, 0)} %)` : ""}` : "";
        return `<li><span class="m-txt"><b>${h(p.site || "Point de livraison")}</b><small>PDL ${h(U.pdlAbime(p.rae) ? "à compléter sur le PC" : p.rae)} · clé ${h(p.cle || "à choisir")}</small>
          ${ans.map((a) => `<small>${a} : ${kwh(p.annees[a].kwh)} · ${U.euro(p.annees[a].ttc)}</small>`).join("")}${puissance ? `<small>Puissance : ${puissance}</small>` : ""}</span></li>`;
      }).join("");
      let ctl = null;
      try { ctl = sc.length && M.controleSousCompteurs ? M.controleSousCompteurs(c, K.E.exerciceClos(c.exercice || "01/01 au 31/12")) : null; } catch (e) { ctl = null; }
      const blocSc = sc.map((x) => {
        const d = M.dernierReleve(x), l = ctl && ctl.lignes.find((y) => y.x.id === x.id), [niv, lib] = l ? M.STATUTS_SC_DECRET[l.statut] || ["neutre", l.statut] : ["neutre", ""];
        const unite = M.uniteSc ? M.uniteSc(x) : "kWh";
        return `<li><span class="m-txt"><b>${h(x.nom)}</b><small>${h([M.typeSc(x) === "eau" ? "eau" : "électricité", x.emplacement].filter(Boolean).join(" · "))}</small>
          <small>${d ? `dernier relevé : ${U.nombre(d.index, 0)} le ${U.jjmmaaaa(d.date) || "?"} (exercice ${h(d.exercice)})` : "jamais relevé"}</small>
          ${l && l.conso !== null && l.conso !== undefined ? `<small>conso ${h(ctl.exercice)} : ${U.nombre(l.conso, 0)} ${h(unite)}${l.montant ? ` · ${U.euro(l.montant)}` : ""}</small>` : ""}
          ${lib ? `<small class="m-sc-statut">${pastille(niv === "ok" ? "ok" : niv === "alerte" ? "alerte" : niv === "retard" ? "retard" : "neutre", h(lib))}</small>` : ""}</span></li>`;
      }).join("");
      return `${pdl.length ? `<p class="m-muted">Points de livraison EDF (${pdl.length})</p><ul class="m-liste compacte">${blocPdl}</ul>` : ""}
        ${sc.length ? `<p class="m-muted">Sous-compteurs (${sc.length})${ctl ? ` · contrôle avec la compta ${h(ctl.exercice)}` : ""}</p><ul class="m-liste compacte">${blocSc}</ul>
          <a class="m-bouton" href="#/releves">Relever les sous-compteurs →</a>` : ""}`;
    })();
    // échéances de la copro (4 prochains mois)
    const auj = U.aujourdhui();
    const evc = M.calendrier(auj.slice(0, 7), 5, "", auj).filter((x) => x.copro === c.numero && x.date >= auj && x.statut !== "faite").sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
    const echeances = evc.length ? `<ul class="m-liste compacte">${evc.map((x) => `<li><span class="m-date">${U.jjmmaaaa(x.date).slice(0, 5)}</span><span class="m-txt"><b>${h(x.titre)}</b>${x.detail ? `<small>${h(x.detail)}</small>` : ""}</span></li>`).join("")}</ul>` : "";
    // bilan de la dernière balance : avance, fonds travaux, livret, comptes d'attente
    let bl = null; try { bl = M.bilanCopro(c); } catch (err) { bl = null; }
    const LIVRET = { ok: ["ok", "= 105"], a_verser: ["retard", "à verser"], excedent: ["info", "en trop"] };
    const bilan = bl ? `${ligne("Balance du", U.jjmmaaaa(bl.date))}${ligne("Avance de trésorerie (103)", U.euro(bl.avance))}
      ${bl.fonds_travaux !== null && bl.fonds_travaux !== undefined ? ligne("Fonds travaux (105)", U.euro(bl.fonds_travaux)) : ""}
      ${bl.livret_ft ? ligne("Livret (502100)", `${U.euro(bl.livret_ft.reel)} ${pastille(...(LIVRET[bl.livret_ft.statut] || ["neutre", ""]))}${bl.livret_ft.statut === "a_verser" ? `<br><small>${U.euro(bl.livret_ft.ecart)} à verser</small>` : ""}`) : ""}
      ${bl.a_justifier.length ? `<p class="m-muted">Comptes d'attente à justifier (${bl.a_justifier.length})</p><ul class="m-liste compacte">${bl.a_justifier.map((x) => `<li><span class="m-txt"><b>${h(x.compte)}</b><small>${h(x.libelle || "")}</small></span><b>${U.euro(x.solde)}</b></li>`).join("")}</ul>`
        : ligne("Comptes d'attente", bl.attente.length ? "✓ tous justifiés" : "aucun solde")}` : "";
    // débiteurs mis en demeure de la copro
    const medC = ((M.medASuivre("") || { meds: [] }).meds || []).filter((l) => l.copro === c.numero);
    const debiteurs = medC.length ? `<ul class="m-liste compacte">${medC.map((l) => `<li><span class="m-txt"><b>${h(l.nom)}</b><small>MED du ${U.jjmmaaaa(l.derniere_med)} · il y a ${l.delai_med}&nbsp;j${l.note ? ` · ${h(l.note)}` : ""}</small></span>
      <span class="m-montant"><b>${U.euro(l.solde)}</b>${l.a_relancer ? pastille("alerte", "à relancer") : l.recouvrement ? pastille("info", LIB_RECOUVREMENT[l.recouvrement] || l.recouvrement) : ""}</span></li>`).join("")}</ul>` : "";
    // états datés en cours et protocoles
    const ed = M.suiviEtatsDates ? M.suiviEtatsDates(auj, (x) => x.copro === c.numero).filter((x) => x.statut !== "envoye") : [];
    const ETAT_ED = { en_retard: ["alerte", "en retard"], a_preparer: ["retard", "à préparer"], a_venir: ["info", "à venir"], signature_passee: ["retard", "signature passée"] };
    const etatsDates = ed.length ? `<ul class="m-liste compacte">${ed.map((x) => `<li><span class="m-txt"><b>${h(x.e.lots ? `Lot ${x.e.lots}` : "État daté")}${x.e.vendeur ? ` · ${h(x.e.vendeur)}` : ""}</b>
      <small>signature le ${U.jjmmaaaa(x.e.date_signature)} · à préparer pour le ${U.jjmmaaaa(x.echeance)}</small></span>${pastille(...(ETAT_ED[x.statut] || ["neutre", x.statut || ""]))}</li>`).join("")}</ul>` : "";
    const prC = M.listeProtocoles ? M.listeProtocoles(auj, (p) => p.copro === c.numero) : [];
    const protocolesC = prC.length ? `<ul class="m-liste compacte">${prC.map((x) => { const [cls, lib] = ETAT_PROTOCOLE[x.statut] || ["neutre", x.statut || "—"];
      return `<li><span class="m-txt"><b>${h(x.nom || x.cle)}</b><small>${x.payees} / ${x.nb} payées · reste ${U.euro(x.restant)}${x.prochaine ? ` · prochaine le ${U.jjmmaaaa(x.prochaine.date)}` : ""}</small></span>${pastille(cls, lib)}</li>`; }).join("")}</ul>` : "";
    // convention d'occupation : indemnité à venir, factures, dépôt et règlement (la facture se prépare sur le PC)
    const pConv = M.conventionCopro ? M.conventionCopro(c) : null, sc2 = pConv && !M.erreursConvention(pConv).length ? M.suiviConvention(c, auj) : null;
    const ETAT_CV = { a_deposer: ["retard", "à déposer"], deposee: ["info", "règlement attendu"], non_reglee: ["alerte", "pas réglée"], reglee: ["ok", "réglée"] };
    const convention = sc2 ? `${ligne(`Indemnité ${M.listeAnnees(sc2.prochaine.annees)}`, sc2.prochaine.total === null ? `indice du ${M.libelleTrimestre(sc2.prochaine.manquants[0])} attendu` : `<b>${U.euro(sc2.prochaine.total)}</b> ${["a_faire", "en_retard"].includes(sc2.prochaine.etat) ? pastille(sc2.prochaine.etat === "en_retard" ? "alerte" : "retard", "facture à établir") : ""}`)}
      ${sc2.prochaine.total === null ? "" : ligne("Calcul", sc2.prochaine.lignes.map((l) => `<small>${h(M.calculConvention(pConv, l))}</small>`).join("<br>"))}
      ${sc2.factures.length ? `<ul class="m-liste compacte">${sc2.factures.slice(-3).reverse().map((f) => `<li><span class="m-txt"><b>${h(f.numero)}</b><small>${M.listeAnnees(f.convention.annees)} · ${U.euro(f.total_ttc)}${f.reglee_le ? ` · réglée le ${U.jjmmaaaa(f.reglee_le)}` : (f.chorus || {}).deposee_le ? ` · déposée le ${U.jjmmaaaa(f.chorus.deposee_le)}` : ""}</small></span>${pastille(...ETAT_CV[M.etatFactureConvention(f, auj)])}</li>`).join("")}</ul>` : ligne("Déjà facturée", `jusqu'à ${sc2.derniere}`)}
      <p class="m-muted">La facture et son dépôt se préparent sur le PC.</p>` : "";
    // documents à déposer sur Chorus Pro et sur Freedz : une rubrique par plateforme, état du trimestre et du précédent (le dépôt se fait sur le PC)
    const ETAT_DC = { attendu: ["neutre", "appel attendu"], a_deposer: ["retard", "à déposer"], attendre: ["info", "rien à payer"], apres_ag: ["info", "après l'AG"], deposee: ["ok", "déposé"], deja: ["ok", "déjà déposé"], sans_appel: ["neutre", "pas d'appel"] };
    const lignesDc = (l) => `<ul class="m-liste compacte">${l.map(({ d, a, etat }) => { const x = (a && a.chorus) || {}, detail = !a ? ["appel trimestriel"]
      : [M.genreAppel(a) === "trimestriel" ? "" : `${M.libelleAppel(a)}${M.appelTravaux(a) && a.echeance ? `, échéance ${U.jjmmaaaa(a.echeance)}` : ""}`, M.objetAppel(a), a.numero, x.deposee_le ? `${x.declare ? "déjà déposé, noté" : "déposé"} le ${U.jjmmaaaa(x.deposee_le)}` : ""];
      return `<li><span class="m-txt"><b>${h(d.nom)}</b><small>${h(detail.filter(Boolean).join(" · "))}</small></span>
        <span class="m-montant">${a ? `<b>${U.euro(a.total_ttc)}</b>` : ""}${pastille(...(etat === "a_deposer" && a && M.avoirAppel(a) ? ["retard", "à déposer en avoir"] : ETAT_DC[etat] || ["neutre", ""]))}</span></li>`; }).join("")}</ul>`;
    const depots = Object.entries(M.PLATEFORMES || {}).map(([pf, { titre }]) => {
      const ici = (x) => x.numero === c.numero, t = M.trimestreChorus(auj), parTrimestre = new Map();
      if (!M.destinatairesChorus(ici, pf).length) return "";
      for (const q of [t, M.trimestreDe(U.decalerJours(M.debutTrimestre(t), -1))]) parTrimestre.set(q, M.suiviChorus(q, ici, auj, pf).filter((l) => l.d && (q === t || l.a || l.etat === "deja")));
      const autres = M.autresTrimestres(t, ici, auj, pf).filter((l) => !parTrimestre.has(l.a.trimestre)); // travaux dont l'échéance est plus loin
      for (const l of autres) parTrimestre.set(l.a.trimestre, [...(parTrimestre.get(l.a.trimestre) || []), l]);
      const groupes = [...parTrimestre].filter(([, l]) => l.length);
      return section(titre, groupes.map(([q, l]) => `<p class="m-muted">${M.libelleTrimestre(q)}</p>${lignesDc(l)}`).join(""), groupes.some(([, l]) => l.some((x) => x.etat === "a_deposer")));
    }).join("");
    const nbEnergie = ((M.pdlCopro ? (() => { try { return M.pdlCopro(c).pdl.length; } catch (e) { return 0; } })() : 0) + (c.sous_compteurs || []).length);
    const contacts = S.db.contacts.filter((x) => x.copro === c.numero);
    const copros = contacts.length ? `<input type="search" class="m-cherche petit" id="m-cherche-cp" placeholder="Chercher un copropriétaire…">
      <ul class="m-liste compacte" id="m-cp">${contacts.map((x) => `<li data-texte="${h(U.normaliser(`${x.nom} ${x.code}`))}"><span class="m-txt"><b>${h(x.nom)}</b><small>${tel(h(x.coordonnees))}</small></span></li>`).join("")}</ul>` : "";
    return `<a class="m-retour" href="#/copros">← Copros</a>
      <h1 class="m-h1"><span class="m-num">${h(c.numero)}</span> ${h(c.nom)}</h1>
      <p class="m-sous">${h([c.type, c.comptable && `comptable ${c.comptable}`, c.gestionnaire && `gestionnaire ${c.gestionnaire}`].filter(Boolean).join(" · "))}
        ${c.actif ? "" : pastille("neutre", c.perdue ? "perdue" : "inactive")}</p>
      ${adresse ? `<a class="m-adresse" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}" target="_blank" rel="noopener">📍 ${h(adresse)}</a>` : ""}
      ${c.notes ? `<p class="m-note">${h(c.notes).replace(/\n/g, "<br>")}</p>` : ""}
      ${section("Informations", `${ligne("Exercice", h(c.exercice))}${ligne("Assistante", h(M.assistanteCopro(c)))}${ligne("Lots", c.quantite ? `${U.nombre(c.quantite, 0)} ${c.lots_surface === "SURFACE" ? "m²" : "lots"}` : "")}
        ${ligne("Honoraires", c.honos_ttc ? `${U.euro(c.honos_ttc)} TTC` : "")}${ligne("", ht !== null && c.honos_ttc ? `${U.euro(ht)} HT${un !== null ? ` · ${U.nombre(un)} € HT / ${c.lots_surface === "SURFACE" ? "m²" : "lot"}` : ""}` : "")}
        ${c.decret_tertiaire ? ligne("Décret tertiaire", "soumise") : ""}`, true)}
      ${section(`Synthèse ${h(e.exercice.libelle)}`, synthese, e.todos_ouvertes.length > 0, e.todos_ouvertes.length ? ` <span class="m-n">${e.todos_ouvertes.length}</span>` : "")}
      ${section("Prochaines échéances", echeances, evc.length > 0 && evc[0].date <= U.decalerJours(auj, 15), evc.length ? ` <span class="m-n">${evc.length}</span>` : "")}
      ${section(bl ? `Bilan · balance du ${U.jjmmaaaa(bl.date)}` : "Bilan", bilan, false, bl && bl.a_justifier.length ? ` <span class="m-n alerte">${bl.a_justifier.length}</span>` : "")}
      ${section("Débiteurs mis en demeure", debiteurs, false, medC.length ? ` <span class="m-n ${medC.some((l) => l.a_relancer) ? "alerte" : ""}">${medC.length}</span>` : "")}
      ${section("États datés en cours", etatsDates, ed.some((x) => x.statut === "en_retard"), ed.length ? ` <span class="m-n">${ed.length}</span>` : "")}
      ${section("Protocoles d'accord", protocolesC, false, prC.length ? ` <span class="m-n">${prC.length}</span>` : "")}
      ${section(h(M.nomConvention ? M.nomConvention(pConv) : ""), convention, !!sc2 && (sc2.ouvertes.length > 0 || ["a_faire", "en_retard"].includes(sc2.prochaine.etat)))}
      ${depots}
      ${section("Mandat de syndic", mandat, ctl.a_renouveler || ctl.expire)}
      ${section("Registre des copropriétés", registre, k && k.statut === "alerte", k && k.statut === "alerte" ? ' <span class="m-n alerte">!</span>' : "")}
      ${section("Banque", banque, st !== "ok")}
      ${section("Énergie", energie, false, nbEnergie ? ` <span class="m-n">${nbEnergie}</span>` : "")}
      ${section("Impayés CIC", impayes, false, imp.length + inc.length ? ` <span class="m-n alerte">${imp.length + inc.length}</span>` : "")}
      ${section(`Copropriétaires (${contacts.length})`, copros)}`;
  };
  const brancherCopro = () => {
    $$("[data-m-copier]").forEach((b) => b.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(b.dataset.mCopier); message(`${b.dataset.nom} copié : ${b.dataset.mCopier}`); } catch (e) { message("Copie impossible : gardez le doigt sur le numéro pour le sélectionner.", true); }
    }));
    const champ = $("#m-cherche-cp");
    if (champ) champ.addEventListener("input", () => { const q = U.normaliser(champ.value); $$("#m-cp li").forEach((li) => { li.hidden = !!q && !li.dataset.texte.includes(q); }); });
  };

  // ------------------------------------------------------------------ tâches ouvertes
  const vueTaches = () => {
    const suivi = M.suiviSyntheses(portefeuille()).filter((l) => l.todos_ouvertes.length);
    return `<h1 class="m-h1">Tâches ouvertes</h1>${suivi.length ? suivi.map((l) => `<a class="m-carte m-carte-lien" href="${lienCopro(l.copro)}"><b>${h(l.copro.numero)} ${h(l.copro.nom)}</b>
      <small class="m-muted"> · synthèse ${h(l.exercice.libelle)}</small><ul class="m-puces">${l.todos_ouvertes.map((t) => `<li>☐ ${h(t.texte)}</li>`).join("")}</ul></a>`).join("")
      : '<p class="m-muted">Aucune tâche ouverte.</p>'}`;
  };

  // ------------------------------------------------------------------ agenda
  const vueAgenda = () => {
    const f = ["copros", "cabinet"].includes(route().params.f) ? route().params.f : "";
    const auj = U.aujourdhui(), proche = U.decalerJours(auj, 3), ev = M.calendrier(auj.slice(0, 7), 4, portefeuille()).filter((e) => e.date >= auj && (!f || (f === "copros" ? !!e.copro : !e.copro))).sort((a, b) => a.date.localeCompare(b.date));
    const mois = [...new Set(ev.map((e) => e.mois))];
    const puces = `<div class="m-segment">${[["", "Tout"], ["copros", "Copros"], ["cabinet", "Cabinet"]].map(([k, l]) => `<a href="#/agenda${k ? `?f=${k}` : ""}" class="${f === k ? "actif" : ""}">${l}</a>`).join("")}</div>`;
    const nomMois = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    return `<h1 class="m-h1">Agenda</h1>${puces}${mois.map((m) => `<h2 class="m-h2">${h(nomMois(m))}</h2><ul class="m-liste">${ev.filter((e) => e.mois === m).map((e) => evenement(e, auj, proche)).join("")}</ul>`).join("") || '<p class="m-muted">Aucune échéance.</p>'}`;
  };

  // ------------------------------------------------------------------ veille juridique (collecte publique du jour)
  let veille = null;
  const vueVeille = () => {
    const d = veille || globalThis.K_VEILLE;
    if (!d) { chargerVeille(); return '<h1 class="m-h1">Veille juridique</h1><p class="m-muted">Chargement de la collecte du jour…</p>'; }
    const lu = memo.get("veille.lu") || {};
    const articles = (d.articles || []).map((a) => ({ ...a, ...K.V.classer(a) })).filter((a) => !K.V.sourceExclue(a) && !K.V.grandPublic(a) && a.domaine)
      .sort((a, b) => (b.date || b.trouve_le || "").localeCompare(a.date || a.trouve_le || "")).slice(0, 60);
    const lien = (a) => [a.url, a.lien].find((x) => /^https?:\/\//i.test(String(x || ""))) || "#";
    // presse sur vos copros (adresses du registre trouvées dans Google Actualités, à vérifier) : 30 derniers jours
    const depuis = U.decalerJours(U.aujourdhui(), -30), coproDe = (immat) => (immat ? S.copros().find((c) => c.immatriculation === immat) : null);
    const presse = (d.articles || []).filter((a) => (a.copros || []).length && (a.date || a.trouve_le || "") >= depuis).sort((a, b) => (b.date || b.trouve_le || "").localeCompare(a.date || a.trouve_le || ""));
    const badges = (a) => (a.copros || []).map((x) => { const c = coproDe(x.immat); return `<span class="m-pastille alerte">🏢 ${h(c ? `${c.numero} ${c.nom}` : x.nom || x.adresse || "copro")}</span>`; }).join(" ");
    return `<h1 class="m-h1">Veille juridique</h1><p class="m-sous">Collecte du ${U.jjmmaaaa((d.maj_le || "").slice(0, 10))} · ${articles.length} articles récents</p>
      ${presse.length ? `<h2 class="m-h2">Vos copros dans la presse</h2><ul class="m-liste">${presse.slice(0, 10).map((a) => `<li class="${lu[a.id] ? "lu" : ""}"><a href="${h(lien(a))}" target="_blank" rel="noopener" data-veille="${h(a.id)}">
        <span class="m-txt"><b>${h(a.titre)}</b><small>${badges(a)}</small><small>${h(a.source || "")} · ${U.jjmmaaaa(a.date || a.trouve_le)} · à vérifier</small></span></a></li>`).join("")}</ul><h2 class="m-h2">Dernières actualités</h2>` : ""}
      <ul class="m-liste">${articles.map((a) => `<li class="${lu[a.id] ? "lu" : ""}"><a href="${h(lien(a))}" target="_blank" rel="noopener" data-veille="${h(a.id)}">
        <span class="m-txt"><b>${h(a.titre)}</b><small>${h(a.source || "")} · ${U.jjmmaaaa(a.date || a.trouve_le)}${a.domaine === "syndic" ? " · copro" : ""}</small></span>
        ${a.prioritaire ? pastille("retard", "prioritaire") : ""}</a></li>`).join("")}</ul>`;
  };
  const chargerVeille = async () => {
    try {
      const t = await (await fetch(VEILLE + "?t=" + Date.now(), { cache: "no-store" })).text();
      veille = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      if (location.hash.startsWith("#/veille")) afficher();
    } catch (e) { veille = globalThis.K_VEILLE || { articles: [] }; }
  };

  // ------------------------------------------------------------------ base : chargement depuis OneDrive, effacement
  const vueBase = () => {
    const b = base(), g = (S.db.gerance || {}).mobile;
    return `<h1 class="m-h1">Base</h1>
      ${b ? `<div class="m-carte">${ligne("Fichier", h(b.fichier))}${ligne("Sauvegarde du", h(b.fichier_du))}${ligne("Chargée le", h(b.charge_le))}${ligne("Copros", Object.keys(S.db.copros).length)}${ligne("Gérance", g ? `extraction du ${U.jjmmaaaa(g.reference)}` : "absente de cette sauvegarde")}</div>` : ""}
      <label class="m-bouton primaire">${b ? "Recharger depuis OneDrive" : "Charger la base depuis OneDrive"}${CHOIX_SAUVEGARDE}</label>
      <p class="m-aide">Touchez <b>K-BDD - sauvegarde.json</b> dans «&nbsp;Récents&nbsp;». Sinon : «&nbsp;Explorer&nbsp;» › OneDrive › BASE DE DONNÉES (sur Android : menu ☰ › OneDrive).</p>
      ${section("La sauvegarde n'apparaît pas ?", `<p class="m-aide"><b>OneDrive n'est pas dans la liste.</b> Ouvrez l'application Fichiers de l'iPhone, touchez «&nbsp;Explorer&nbsp;», puis ⋯ › «&nbsp;Modifier&nbsp;», et activez OneDrive.</p>
        <p class="m-aide"><b>OneDrive n'y revient pas.</b> Dans l'application OneDrive, touchez ⋯ à côté de la sauvegarde, puis «&nbsp;Partager&nbsp;» › «&nbsp;Enregistrer dans Fichiers&nbsp;». Elle apparaît ensuite dans «&nbsp;Récents&nbsp;».</p>
        <p class="m-aide"><b>La sauvegarde est grisée.</b> Choisissez-la sans filtre :</p>
        <label class="m-bouton">Choisir sans filtre<input type="file" data-charger-base hidden></label>`)}
      <p class="m-aide">Pour recharger depuis n'importe quelle page : touchez la pastille « base du … » en haut à droite.</p>
      <p class="m-aide">Consultation seule : rien n'est modifié ni envoyé. La base reste dans ce téléphone jusqu'à son effacement.</p>
      ${b ? '<button class="m-bouton danger" id="m-effacer">Effacer la base de ce téléphone</button>' : ""}`;
  };
  /** Lecture du fichier de sauvegarde choisi. Depuis l'en-tête, la page affichée est simplement remise à jour ; ailleurs, retour à l'accueil. */
  const chargerFichier = async (e, { surPlace = false } = {}) => {
    const f = e.target.files[0];
    e.target.value = ""; // le même fichier pourra être choisi de nouveau (sauvegarde mise à jour sous le même nom)
    if (!f) return;
    try {
      const texte = await f.text(), d = JSON.parse(texte);
      S.restaurer(texte);
      memo.set("base", { fichier: f.name, fichier_du: new Date(f.lastModified).toLocaleString("fr-FR"), base_du: d.modifie_le || "", charge_le: new Date().toLocaleString("fr-FR") });
      const g = ((S.db.gerance || {}).mobile || {}).reference;
      message(`Base chargée : ${Object.keys(S.db.copros).length} copros${g ? `, gérance au ${U.jjmmaaaa(g)}` : ""}.`);
      const accueil = ACCUEIL_ESPACE[route().espace];
      if (surPlace || (location.hash || "#/") === accueil) afficher(); else location.hash = accueil;
    } catch (err) { message(`Fichier illisible : ${err.message}`, true); }
  };
  /** Choix du fichier de sauvegarde dans la page (page Base, bandeau « base ancienne », accueil sans base). */
  const brancherChargement = () => $$("[data-charger-base]").forEach((x) => { x.addEventListener("change", (e) => chargerFichier(e)); x.addEventListener("cancel", aiderChoix); });
  /** Liste refermée sans rien choisir : la sauvegarde y est peut-être absente ou grisée, l'aide est à un toucher (déjà ouverte sur la page Base). */
  const aiderChoix = () => {
    if (route().page === "base") { const aide = $("#m-page .m-section"); aide.open = true; aide.scrollIntoView({ block: "nearest" }); return; }
    message("La sauvegarde n'apparaît pas ?", false, { lien: "#/base?aide", libelle: "Voir l'aide" });
  };
  /** Pastille de l'en-tête : branchée une seule fois (l'en-tête n'est jamais redessiné). */
  const brancherTete = () => {
    const chip = $("#m-base"), fichier = $("#m-base-fichier");
    $("#m-espace").addEventListener("click", basculerEspace);
    fichier.accept = TYPES_SAUVEGARDE;
    fichier.addEventListener("change", (e) => chargerFichier(e, { surPlace: true }));
    fichier.addEventListener("cancel", aiderChoix);
    chip.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fichier.click(); } });
  };
  const brancherBase = (params) => {
    if ("aide" in params) aiderChoix();
    const b = $("#m-effacer");
    if (b) b.addEventListener("click", async () => {
      if (!confirm("Effacer la base K-BDD de ce téléphone ?")) return;
      S.db = S.baseVide(); S.sauver(true); memo.set("base", null);
      message("Base effacée de ce téléphone."); afficher();
    });
  };

  // ------------------------------------------------------------------ relevés des sous-compteurs (saisis ici, envoyés par fichier dans OneDrive)
  /* Brouillons gardés dans ce téléphone (IndexedDB : les photos dépassent la place de localStorage) jusqu'à l'envoi.
     Clé : « copro|id du sous-compteur ». */
  const idbReleves = () => new Promise((ok, ko) => { const r = indexedDB.open("kbdd-releves", 1); r.onupgradeneeded = () => r.result.createObjectStore("releves"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  const lireBrouillons = async () => { const d = await idbReleves(); return new Promise((ok) => { const t = d.transaction("releves").objectStore("releves").get("tous"); t.onsuccess = () => ok(t.result || {}); t.onerror = () => ok({}); }); };
  const ecrireBrouillons = async (v) => { const d = await idbReleves(); return new Promise((ok, ko) => { const t = d.transaction("releves", "readwrite"); t.objectStore("releves").put(v, "tous"); t.oncomplete = ok; t.onerror = () => ko(t.error); }); };
  let brouillons = {};
  const coprosAvecSc = () => S.copros().filter((c) => c.actif && (c.sous_compteurs || []).length);
  const nombre = (v) => { const n = U.nombreFr(v); return n === null ? null : n; };
  /** Conso de l'an dernier (deux derniers relevés) pour repérer une conso anormale. */
  const consoPrecedente = (x) => {
    const fin = (e) => (String(e).match(/\d{4}/g) || [""]).pop();
    const ex = Object.keys(x.releves || {}).sort((a, b) => fin(b).localeCompare(fin(a)));
    if (ex.length < 2) return null;
    const a = x.releves[ex[0]], b = x.releves[ex[1]];
    return a.ancien_final !== undefined ? a.ancien_final - b.index + a.index : a.index - b.index;
  };
  const alertesReleve = (x, b) => {
    const d = M.dernierReleve(x), i = nombre(b.index), af = b.remplace ? nombre(b.ancien_final) : null, res = [];
    if (b.index !== "" && b.index !== undefined && i === null) res.push("index invalide");
    if (d && i !== null) {
      const conso = af !== null ? af - d.index + i : i - d.index, an = consoPrecedente(x);
      if (conso < 0) res.push(`index inférieur au dernier relevé (${U.nombre(d.index, 0)}) : compteur remplacé ?`);
      else if (an && conso > 2 * an) res.push(`conso ${U.nombre(conso, 0)} ${M.uniteSc(x)} : plus du double de l'an dernier (${U.nombre(an, 0)})`);
    }
    return res;
  };
  /** Conso du relevé saisi (depuis le dernier relevé connu), ou null. */
  const consoSaisie = (x, b) => {
    const d = M.dernierReleve(x), i = nombre(b.index), af = b.remplace ? nombre(b.ancien_final) : null;
    return d && i !== null ? (af !== null ? af - d.index + i : i - d.index) : null;
  };
  const infoConso = (x, b) => { const k = consoSaisie(x, b); return k === null || k < 0 ? "" : `+ ${U.nombre(k, 0)} ${M.uniteSc(x)}`; };
  const saisi = (b) => b.index !== "" && b.index !== undefined && !b.envoye_le;
  /** Clôture à relever d'une copro (la plus proche d'aujourd'hui, comme à l'intégration sur le PC) et sous-compteurs sans relevé pour elle. */
  const aRelever = (c) => {
    const { exo } = M.exercicePourReleve(c, U.aujourdhui());
    return { exo, manquants: c.sous_compteurs.filter((x) => !(x.releves || {})[exo.libelle]) };
  };
  const vueReleves = () => {
    const toutes = coprosAvecSc(), dansPf = toutes.filter((c) => M.dansPortefeuille(c, portefeuille()));
    const candidates = (dansPf.length ? dansPf : toutes).map((c) => ({ c, ...aRelever(c) }))
      .sort((a, b) => (b.manquants.length > 0) - (a.manquants.length > 0) || a.exo.fin.localeCompare(b.exo.fin) || a.c.numero.localeCompare(b.c.numero));
    const choix = memo.get("releves.copro"), tous = memo.get("releves.tous") === true;
    const sel = candidates.find((k) => k.c.numero === choix) || candidates.find((k) => k.manquants.length) || candidates[0];
    const liste = sel ? [sel.c] : [], prets = Object.values(brouillons).filter(saisi), envoyes = Object.values(brouillons).filter((b) => b.envoye_le);
    const encours = (c, x) => { const b = brouillons[`${c.numero}|${x.id}`]; return b && (saisi(b) || b.envoye_le); };
    const montrer = sel ? sel.c.sous_compteurs.filter((x) => tous || sel.manquants.includes(x) || encours(sel.c, x)) : [];
    const total = sel ? sel.manquants.length : 0, faits = sel ? sel.manquants.filter((x) => encours(sel.c, x)).length : 0;
    const option = (k) => `<option value="${h(k.c.numero)}" ${k === sel ? "selected" : ""}>${h(k.c.numero)} ${h(k.c.nom)} · ${k.manquants.length ? `${k.manquants.length} à relever` : "à jour"}</option>`;
    const carte = (c, x) => {
      const cle = `${c.numero}|${x.id}`, b = brouillons[cle] || {}, d = M.dernierReleve(x), al = alertesReleve(x, b), date = b.date || U.aujourdhui();
      const deja = sel && !sel.manquants.includes(x);
      return `<div class="m-releve ${b.envoye_le ? "envoye" : saisi(b) ? "fait" : ""} ${deja ? "deja" : ""}" data-releve="${h(cle)}">
        ${deja ? `<div class="mr-deja">déjà relevé pour cette clôture</div>` : ""}
        <div class="mr-tete"><div class="mr-nom"><b><span class="mr-type">${M.TYPES_SOUS_COMPTEUR[M.typeSc(x)].icone}</span> ${h(x.nom)}</b>${x.emplacement ? `<small>${h(x.emplacement)}</small>` : ""}</div>
          <div class="mr-prec">${d ? `<small>dernier</small><b>${U.nombre(d.index, 0)}</b><small>${U.jjmmaaaa(d.date) || h(d.exercice)}</small>` : "<small>aucun relevé</small>"}</div></div>
        <div class="mr-saisie"><input type="text" inputmode="decimal" data-r="index" value="${h(b.index ?? "")}" placeholder="Nouvel index" aria-label="Nouvel index">
          <label class="mr-photo" title="Photo du compteur">${b.photo ? `<img src="${b.photo}" alt="Photo du compteur">` : "📷"}<input type="file" accept="image/*" capture="environment" data-r="photo" hidden></label></div>
        <div class="mr-infos"><span class="mr-conso">${infoConso(x, b)}</span>
          <label class="mr-date">le <span>${U.jjmmaaaa(date)}</span> ✎<input type="date" data-r="date" value="${h(date)}" aria-label="Date du relevé"></label>
          <label class="mr-lien"><input type="checkbox" data-r="remplace" ${b.remplace ? "checked" : ""}>${b.remplace ? "remplacé ✓" : "remplacé ?"}</label></div>
        ${b.remplace ? `<input type="text" inputmode="decimal" class="mr-af" data-r="ancien_final" value="${h(b.ancien_final ?? "")}" placeholder="Index final de l'ancien compteur">` : ""}
        <ul class="m-puces">${al.map((a) => `<li class="m-alerte">⚠ ${h(a)}</li>`).join("")}</ul>
        ${b.envoye_le ? `<div class="mr-envoye">envoyé le ${h(b.envoye_le)}</div>` : ""}</div>`;
    };
    if (!sel) return '<h1 class="m-h1">Relevés</h1><p class="m-muted">Aucun sous-compteur dans la base chargée.</p>';
    const cachés = sel.c.sous_compteurs.length - montrer.length;
    return `<div class="mr-entete"><h1 class="m-h1">Relevés</h1><span class="mr-compte" id="mr-compte">${faits} / ${total} saisi${faits > 1 ? "s" : ""}</span></div>
      <label class="m-pf"><select id="mr-copro" aria-label="Copro">${candidates.map(option).join("")}</select></label>
      <p class="mr-cloture">Clôture du <b>${U.jjmmaaaa(sel.exo.fin)}</b> (exercice ${h(sel.exo.libelle)})</p>
      <button type="button" class="m-bouton mr-partager" id="mr-partager"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>
        Faire relever par quelqu'un</button>
      ${liste.map((c) => montrer.map((x) => carte(c, x)).join("")).join("")}
      ${!montrer.length ? `<p class="m-vide-ok">✓ Tous les sous-compteurs sont relevés pour cette clôture.</p>` : ""}
      ${cachés || tous ? `<button class="m-bouton" id="mr-tous">${tous ? "Masquer les déjà relevés" : `Voir aussi les déjà relevés (${cachés})`}</button>` : ""}
      ${prets.some((b) => b.copro !== sel.c.numero) ? `<p class="m-aide">D'autres copros ont aussi des relevés saisis : ils partiront avec le même envoi.</p>` : ""}
      <p class="m-aide">Gardés sur ce téléphone, même sans réseau. « Envoyer » crée un fichier à ranger dans OneDrive › BASE DE DONNÉES › RESSOURCES › RELEVÉS ; le PC les intègre après validation.</p>
      ${envoyes.length ? `<button class="m-bouton" id="m-vider">Effacer les ${envoyes.length} relevé${envoyes.length > 1 ? "s" : ""} déjà envoyé${envoyes.length > 1 ? "s" : ""}</button>` : ""}
      <button class="mr-envoyer" id="m-envoyer" ${prets.length ? "" : "hidden"}>Envoyer ${prets.length} relevé${prets.length > 1 ? "s" : ""}</button>`;
  };
  /** Photo réduite (1280 px, JPEG) : environ 200 Ko. */
  const reduirePhoto = (fichier) => new Promise((ok, ko) => {
    const img = new Image(), url = URL.createObjectURL(fichier);
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      ok(cv.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => ko(new Error("Photo illisible."));
    img.src = url;
  });
  const brancherReleves = () => {
    $$("[data-releve]").forEach((carte) => {
      const cle = carte.dataset.releve, [copro, id] = cle.split("|");
      const maj = async (champs, reafficher) => {
        const x = (S.copro(copro).sous_compteurs || []).find((y) => String(y.id) === id);
        brouillons[cle] = { ...(brouillons[cle] || { date: U.aujourdhui() }), copro, sous_compteur: x.id, nom: x.nom, ...champs, envoye_le: "" };
        await ecrireBrouillons(brouillons);
        if (reafficher) return afficher();
        // carte mise à jour sans réafficher (le clavier reste ouvert) : conso, alertes, date, état
        const b = brouillons[cle], al = alertesReleve(x, b);
        $(".mr-conso", carte).textContent = infoConso(x, b);
        $(".m-puces", carte).innerHTML = al.map((a) => `<li class="m-alerte">⚠ ${h(a)}</li>`).join("");
        $(".mr-date span", carte).textContent = U.jjmmaaaa(b.date || U.aujourdhui());
        carte.classList.toggle("fait", saisi(b));
        majBoutonEnvoi();
      };
      $$("[data-r]", carte).forEach((ch) => ch.addEventListener("change", async () => {
        const k = ch.dataset.r;
        if (k === "photo") { if (!ch.files[0]) return; try { await maj({ photo: await reduirePhoto(ch.files[0]) }, true); } catch (e) { message(e.message, true); } return; }
        if (k === "remplace") return maj({ remplace: ch.checked }, true);
        await maj({ [k]: ch.value.trim() }, false);
      }));
    });
    const partage = $("#mr-partager");
    // lien préparé dès l'affichage : le partage de l'iPhone doit s'ouvrir aussitôt après le toucher
    const lienPartage = (async () => {
      const c = S.copro($("#mr-copro").value), [role, prenom] = String(portefeuille()).split(":");
      const moi = (S.db.personnes || []).find((p) => p.role === role && p.prenom === prenom);
      return `${new URL("releve.html", location.href).href.split("#")[0]}#${await M.encoderReleveCourt(M.releveExterne(c, moi ? String(moi.emails || "").split(/[;,]/)[0].trim() : ""))}`;
    })();
    let urlPrete = "";
    lienPartage.then((u) => { urlPrete = u; }, () => {});
    if (partage) partage.addEventListener("click", async () => {
      const c = S.copro($("#mr-copro").value), url = urlPrete || (await lienPartage);
      const texte = `Peux-tu relever les sous-compteurs de la copropriété ${c.numero} ${c.nom} ? Ouvre ce lien, saisis chaque index avec une photo, puis « Envoyer » et renvoie-moi le fichier.`;
      try {
        if (navigator.share) await navigator.share({ title: `Relevé des sous-compteurs ${c.numero}`, text: texte, url });
        else { await navigator.clipboard.writeText(`${texte}\n${url}`); message("Lien copié : collez-le dans un message."); }
      } catch (e) { if (e.name !== "AbortError") message(`Partage impossible : ${e.message}`, true); }
    });
    const copro = $("#mr-copro");
    if (copro) copro.addEventListener("change", () => { memo.set("releves.copro", copro.value); afficher(); });
    const tous = $("#mr-tous");
    if (tous) tous.addEventListener("click", () => { memo.set("releves.tous", memo.get("releves.tous") !== true); afficher(); });
    const envoi = $("#m-envoyer");
    if (envoi) envoi.addEventListener("click", envoyerReleves);
    const vider = $("#m-vider");
    if (vider) vider.addEventListener("click", async () => {
      if (!confirm("Effacer de ce téléphone les relevés déjà envoyés ?")) return;
      for (const [k, b] of Object.entries(brouillons)) if (b.envoye_le) delete brouillons[k];
      await ecrireBrouillons(brouillons); afficher();
    });
  };
  const majBoutonEnvoi = () => {
    const n = Object.values(brouillons).filter(saisi).length, bt = $("#m-envoyer"), cpt = $("#mr-compte");
    if (bt) { bt.hidden = !n; bt.textContent = `Envoyer ${n} relevé${n > 1 ? "s" : ""}`; }
    if (cpt) { const f = $$(".m-releve.fait, .m-releve.envoye").filter((c) => !c.classList.contains("deja")).length; cpt.textContent = cpt.textContent.replace(/^\d+/, f).replace(/saisis?$/, f > 1 ? "saisis" : "saisi"); }
  };
  /** Fichier de relevés : partagé (iPhone : « Enregistrer dans Fichiers » › OneDrive › BASE DE DONNÉES › RESSOURCES › RELEVÉS), sinon téléchargé. */
  const envoyerReleves = async () => {
    const prets = Object.entries(brouillons).filter(([, b]) => b.index !== "" && b.index !== undefined && !b.envoye_le);
    if (!prets.length) return;
    const maintenant = new Date(), horo = maintenant.toISOString().slice(0, 16).replace("T", " ").replace(":", "h");
    const d = { type: M.TYPE_FICHIER_RELEVES, version: 1, cree_le: maintenant.toISOString(), releves: prets.map(([, b]) => ({
      copro: b.copro, sous_compteur: b.sous_compteur, nom: b.nom, date: b.date || U.aujourdhui(), index: b.index,
      ...(b.remplace && b.ancien_final ? { ancien_final: b.ancien_final } : {}), ...(b.photo ? { photo: b.photo } : {}) })) };
    const nom = `Relevés sous-compteurs ${horo}.json`, fichier = new File([JSON.stringify(d)], nom, { type: "application/json" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [fichier] })) await navigator.share({ files: [fichier], title: nom });
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(fichier); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    } catch (e) { if (e.name === "AbortError") return message("Envoi annulé : les relevés restent sur ce téléphone."); return message(`Envoi impossible : ${e.message}`, true); }
    const le = maintenant.toLocaleString("fr-FR").slice(0, 16);
    for (const [k] of prets) brouillons[k].envoye_le = le;
    await ecrireBrouillons(brouillons);
    message(`${prets.length} relevé(s) envoyé(s). Rangez le fichier dans OneDrive › BASE DE DONNÉES › RESSOURCES › RELEVÉS.`);
    afficher();
  };

  // ------------------------------------------------------------------ routeur
  /* icônes au trait (24 × 24, couleur du texte) */
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONES = {
    accueil: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>'),
    copros: svg('<rect x="4" y="3" width="11" height="18" rx="1.5"/><path d="M15 9h4a1 1 0 0 1 1 1v11"/><path d="M8 7h3M8 11h3M8 15h3M3 21h18"/>'),
    agenda: svg('<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M7.5 14h2M11 14h2M14.5 14h2M7.5 17.5h2M11 17.5h2"/>'),
    releves: svg('<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="M12 13.5 15.5 9"/><circle cx="12" cy="14" r="1.6"/><path d="M8 21h8"/>'),
    base: svg('<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1 .5 7.97"/><path d="M12 11v9M9 17l3 3 3-3"/>'),
    relances: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>'),
  };
  const ONGLETS = [["", "Accueil", ICONES.accueil], ["copros", "Copros", ICONES.copros], ["relances", "Relances", ICONES.relances], ["agenda", "Agenda", ICONES.agenda], ["releves", "Relevés", ICONES.releves]];
  const ACTIF = { copro: "copros", taches: "", veille: "" }; // page affichée -> onglet mis en valeur (la base s'ouvre depuis l'en-tête)
  /** Adresse : #/<page>/<arg>?… côté syndic, #/g/<page>/<arg>?… côté gérance (la page Base, commune, garde l'espace affiché). */
  const route = () => {
    const [chemin, q] = (location.hash.slice(2) || "").split("?"), parts = chemin.split("/"), gerance = parts[0] === "g";
    const [page, arg] = gerance ? parts.slice(1) : parts;
    return { espace: gerance || (page === "base" && memo.get("espace") === "gerance") ? "gerance" : "syndic", gerance, page: page || "", arg: decodeURIComponent(arg || ""), params: Object.fromEntries(new URLSearchParams(q || "")) };
  };
  // ------------------------------------------------------------------ espaces Syndic et Gérance : bascule par le logo de l'en-tête, comme sur le PC
  const NOMS_ESPACE = { syndic: "Syndic", gerance: "Gérance" }, ACCUEIL_ESPACE = { syndic: "#/", gerance: "#/g" };
  /** Passe à l'autre espace, sur la dernière page qui y a été vue. */
  const basculerEspace = () => {
    if (K.bascule.dejaTouche()) return;
    const vers = route().espace === "gerance" ? "syndic" : "gerance";
    memo.set("espace", vers); location.hash = memo.get(`espace.page.${vers}`) || ACCUEIL_ESPACE[vers];
  };
  /** Couleurs, logo (barre bleue ou jaune, css/mobile.css) et nom de l'espace affiché ; l'espace et sa dernière page sont retenus sur ce téléphone. */
  const majEspace = (r) => {
    const autre = NOMS_ESPACE[r.espace === "gerance" ? "syndic" : "gerance"], bouton = $("#m-espace"), theme = $('meta[name="theme-color"]');
    document.documentElement.dataset.espace = r.espace;
    if (theme) theme.setAttribute("content", r.espace === "gerance" ? "#0e1e5e" : "#292d77");
    $("#m-espace-nom").textContent = NOMS_ESPACE[r.espace];
    bouton.title = `Espace ${NOMS_ESPACE[r.espace]} : passer à l'espace ${autre}`; bouton.setAttribute("aria-label", bouton.title);
    memo.set("espace", r.espace); if (r.page !== "base") memo.set(`espace.page.${r.espace}`, location.hash || ACCUEIL_ESPACE[r.espace]);
  };
  /** Message bref en haut de l'écran. `suite` : { lien, libelle }, le message entier se touche alors pour aller à cette page. */
  const message = (t, erreur, suite) => {
    $$(".m-toast-lien").forEach((x) => x.remove()); // une proposition d'aide ne reste pas sous le message suivant
    const m = document.createElement(suite ? "a" : "div"); m.className = `m-toast ${erreur ? "erreur" : ""}${suite ? "m-toast-lien" : ""}`; m.textContent = t;
    if (suite) { m.href = suite.lien; const b = document.createElement("b"); b.textContent = suite.libelle; m.append(" ", b); m.addEventListener("click", () => m.remove()); }
    document.body.appendChild(m); setTimeout(() => m.remove(), erreur || suite ? 8000 : 3500);
  };
  const afficher = () => {
    const r = route(), page = $("#m-page"), b = base();
    majEspace(r);
    const chip = $("#m-base"), date = b && !vide() ? (b.base_du ? new Date(b.base_du).toLocaleString("fr-FR") : b.fichier_du).slice(0, 16) : "";
    $("#m-base-txt").innerHTML = date ? `<span class="m-large">base du </span>${h(date)}` : "charger la base";
    chip.setAttribute("aria-label", date ? `Base du ${date} : recharger depuis OneDrive` : "Charger la base depuis OneDrive");
    chip.classList.toggle("actif", r.page === "base");
    const O = r.espace === "gerance" && GER ? { onglets: GER.onglets, actif: GER.actif, racine: "#/g" } : { onglets: ONGLETS, actif: ACTIF, racine: "#" };
    const ouvert = r.page in O.actif ? O.actif[r.page] : r.page;
    $("#m-onglets").innerHTML = O.onglets.map(([k, l, i]) => `<a href="${k || r.espace !== "gerance" ? `${O.racine}/${k}` : O.racine}" class="${ouvert === k ? "actif" : ""}"${ouvert === k ? ' aria-current="page"' : ""}><span>${i}</span>${l}</a>`).join("");
    if (vide() && !["base", "veille"].includes(r.page)) {
      page.innerHTML = `<div class="m-accueil-vide"><h1 class="m-h1">Bienvenue</h1><p>Chargez la sauvegarde OneDrive de K-BDD pour consulter vos copros sur ce téléphone.</p>
        <label class="m-bouton primaire">Charger la base depuis OneDrive${CHOIX_SAUVEGARDE}</label>
        <p class="m-aide">Dans la liste qui s'ouvre : «&nbsp;Explorer&nbsp;» › OneDrive › BASE DE DONNÉES › <b>K-BDD - sauvegarde.json</b>. Ensuite, la pastille en haut à droite ouvre directement cette liste.</p></div>`;
      brancherChargement();
      return;
    }
    if (r.gerance && GER) {
      page.innerHTML = GER.afficher(r); window.scrollTo(0, 0); GER.brancher(r); brancherChargement();
      return;
    }
    const vues = { "": vueAccueil, copros: () => vueCopros(r.params), copro: () => vueCopro(r.arg), relances: () => vueRelances(r.params), taches: vueTaches, agenda: vueAgenda, releves: vueReleves, veille: vueVeille, base: vueBase };
    page.innerHTML = (vues[r.page] || vueAccueil)();
    window.scrollTo(0, 0);
    if (r.page === "copros") brancherCopros();
    if (r.page === "copro") brancherCopro();
    if (r.page === "relances") brancherRelances();
    if (r.page === "base") brancherBase(r.params);
    brancherChargement();
    if (r.page === "releves") brancherReleves();
    const pf = $("#m-pf");
    if (pf) pf.addEventListener("change", () => { memo.set("portefeuille", pf.value || "*"); afficher(); });
    $$("[data-veille]").forEach((a) => a.addEventListener("click", () => { const lu = memo.get("veille.lu") || {}; lu[a.dataset.veille] = 1; memo.set("veille.lu", lu); a.closest("li").classList.add("lu"); }));
  };

  // espace Gérance (js/mobile-gerance.js) : ses pages, ses onglets
  const GER = K.mobileGerance ? K.mobileGerance({ h, $, $$, memo, pastille, ligne, section, svg, afficher: () => afficher(), bandeauBase, jourLong, prioHtml, lienBase }) : null;

  (async () => {
    // sans adresse (appli relancée) : accueil de l'espace ouvert en dernier ; logo et couleurs de l'espace posés tout de suite, avant la lecture de la base
    if (!location.hash.replace(/^#\/?$/, "") && memo.get("espace") === "gerance") history.replaceState(null, "", ACCUEIL_ESPACE.gerance);
    majEspace(route());
    await S.charger();
    try { brouillons = await lireBrouillons(); } catch (e) { brouillons = {}; }
    S.dossier = null; // jamais d'écriture dans un dossier depuis le téléphone
    brancherTete();
    window.addEventListener("hashchange", () => (route().espace !== document.documentElement.dataset.espace ? K.bascule.passer($("#m-espace .m-k"), afficher) : afficher())); // d'un espace à l'autre : la page et les onglets glissent, comme sur le PC
    afficher();
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.register("sw-mobile.js").then((r) => r.update()).catch(() => {});
      // nouvelle version installée : rechargement une fois pour l'afficher tout de suite
      let recharge = false; const deja = !!navigator.serviceWorker.controller; // pas de rechargement à la toute première installation
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (deja && !recharge) { recharge = true; location.reload(); } });
    }
  })();
})(globalThis.K = globalThis.K || {});
