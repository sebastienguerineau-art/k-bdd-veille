/* Conventions d'occupation à indemnité indexée (process « convention » d'une copro) : l'occupant d'une partie commune doit chaque année, d'avance,
   indemnité de départ × indice INSEE du coût de la construction (ICC) du trimestre de référence de l'année précédente ÷ indice de départ,
   arrondie à l'euro inférieur. Facture au 1er janvier au nom de la copro, à déposer sur Chorus Pro (occupant public), puis règlement.
   Données : réglages dans le process de la copro {type: "convention", nom, destinataire: [lignes], siret, objet, debut, base, trimestre_base, indice_base,
   facturee_jusqua, code_service, siret_fournisseur (le cabinet : structure choisie au dépôt), mail, iban, avant: [{numero, date, annees, total, deposee_le,
   engagement, fournisseur}] (factures d'avant K-BDD)} ;
   factures dans S.db.factures (factures manuelles) avec leur suivi {convention: {nom, annees}, engagement, chorus: {deposee_le, fournisseur}, reglee_le} ;
   indices S.db.icc = {valeurs (INSEE), saisis, lu_le}. Le n° d'engagement est donné par l'occupant public pour chaque facture : jamais repris d'office.
   Fonctions pures, testées (tests/conventions.test.js) ; écran : js/vues-conventions.js. Publié avec le mobile : aucun nom d'occupant ici. */
(function (K) {
  "use strict";
  const U = K.U, S = K.S, M = K.M;

  M.CONVENTION = "convention";
  M.PROCESS[M.CONVENTION] = { libelle: "Convention d'occupation : indemnité indexée à facturer" };
  M.CV_ANNONCE = 7;        // jours : rappel avant le 1er janvier, retard après
  M.CV_DELAI_REGLEMENT = 30; // jours après le dépôt sur Chorus Pro : règlement à vérifier
  const ecart = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);
  const an = (iso) => Number(String(iso || "").slice(0, 4)) || 0;

  // ------------------------------------------------------------------ indice du coût de la construction (INSEE, série 000008630)
  M.ICC_SERIE = "000008630";
  /** Valeurs publiées du 2e trimestre (année : indice), relevées à l'INSEE le 30/12/2026 ; les suivantes sont lues à l'INSEE (M.lireIccInsee) ou saisies. */
  const ICC_T2 = { 2008: 1562, 2009: 1498, 2010: 1517, 2011: 1593, 2012: 1666, 2013: 1637, 2014: 1621, 2015: 1614, 2016: 1622, 2017: 1664, 2018: 1699,
    2019: 1746, 2020: 1753, 2021: 1821, 2022: 1966, 2023: 2123, 2024: 2205, 2025: 2086, 2026: 2103 };
  const RE_TRIMESTRE = /^(\d{4})-T([1-4])$/;
  /** « 2026-T2 » -> « 2e trimestre 2026 ». */
  M.libelleTrimestre = (t) => { const m = String(t || "").match(RE_TRIMESTRE); return m ? `${m[2] === "1" ? "1er" : `${m[2]}e`} trimestre ${m[1]}` : ""; };
  /** Réponse XML de l'INSEE (base de données macroéconomiques) -> {"2026-T2": 2103…} ; valeurs définitives seulement. */
  M.lireIccInsee = (xml) => {
    const res = {};
    for (const m of String(xml || "").matchAll(/<Obs\s([^>]*)\/?>/g)) {
      const a = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]])), t = String(a.TIME_PERIOD || "").match(/^(\d{4})-Q([1-4])$/), v = Number(a.OBS_VALUE);
      if (t && v > 0 && (!a.OBS_QUAL || a.OBS_QUAL === "DEF")) res[`${t[1]}-T${t[2]}`] = v;
    }
    return res;
  };
  const icc = () => (S.db.icc = S.db.icc && typeof S.db.icc === "object" ? S.db.icc : {});
  /** Indice d'un trimestre (« 2026-T2 ») : lu à l'INSEE, sinon saisi, sinon valeur connue de l'application ; null s'il manque. */
  M.indiceIcc = (t) => { const x = S.db.icc || {}, m = String(t || "").match(RE_TRIMESTRE); return (x.valeurs || {})[t] || (x.saisis || {})[t] || (m && m[2] === "2" && ICC_T2[m[1]]) || null; };
  M.sourceIcc = (t) => { const x = S.db.icc || {}; return (x.valeurs || {})[t] ? "insee" : (x.saisis || {})[t] ? "saisi" : M.indiceIcc(t) ? "connu" : ""; };
  /** Garde les indices lus à l'INSEE ; renvoie {nouveaux: [trimestres], corriges: [{t, avant, apres}]} (une valeur saisie différente est remplacée). */
  M.noterIcc = (valeurs, le = U.aujourdhui()) => {
    const x = icc(), nouveaux = [], corriges = [];
    for (const [t, v] of Object.entries(valeurs || {})) { const avant = M.indiceIcc(t); if (!avant) nouveaux.push(t); else if (avant !== v) corriges.push({ t, avant, apres: v }); }
    x.valeurs = { ...(x.valeurs || {}), ...valeurs }; x.lu_le = le;
    for (const t of Object.keys(x.saisis || {})) if (x.valeurs[t]) delete x.saisis[t];
    return { nouveaux: nouveaux.sort(), corriges };
  };
  M.saisirIcc = (t, v) => { const x = icc(); x.saisis = x.saisis || {}; if (v > 0) x.saisis[t] = v; else delete x.saisis[t]; };

  // ------------------------------------------------------------------ convention d'une copro
  M.conventionCopro = (c) => (c && (c.process || []).find((p) => p.type === M.CONVENTION)) || null;
  M.nomConvention = (p) => String((p && p.nom) || "").trim() || "Convention d'occupation";
  /** Conventions du portefeuille : [{c, p}]. */
  M.conventions = (dans = () => true) => S.copros().filter((c) => !c.perdue && dans(c)).map((c) => ({ c, p: M.conventionCopro(c) })).filter((x) => x.p);
  /** SIRET : 14 chiffres, clé de Luhn (La Poste, 356 000 000 : somme des chiffres multiple de 5). */
  M.siretValide = (s) => {
    const n = String(s || "").replace(/\D/g, "");
    if (n.length !== 14 || /^0+$/.test(n)) return false;
    if (n.startsWith("356000000") && [...n].reduce((t, d) => t + Number(d), 0) % 5 === 0) return true;
    return [...n].reduce((t, d, i) => { const v = Number(d) * (i % 2 ? 1 : 2); return t + (v > 9 ? v - 9 : v); }, 0) % 10 === 0;
  };
  /** « 732 829 320 00074 » */
  M.siretLisible = (s) => String(s || "").replace(/\D/g, "").replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4");
  /** Réglages manquants ou faux : liste de textes, vide si la convention peut être facturée. */
  M.erreursConvention = (p) => {
    const err = [];
    if (!(p.destinataire || []).filter(Boolean).length) err.push("nom et adresse de l'occupant");
    if (!M.siretValide(p.siret)) err.push(p.siret ? "SIRET de l'occupant (14 chiffres, clé fausse)" : "SIRET de l'occupant");
    if (!(Number(p.base) > 0)) err.push("indemnité initiale");
    if (!RE_TRIMESTRE.test(p.trimestre_base || "")) err.push("trimestre de l'indice initial");
    if (!(Number(p.indice_base) > 0)) err.push("valeur de l'indice initial");
    if (p.siret_fournisseur && !M.siretValide(p.siret_fournisseur)) err.push("votre SIRET (14 chiffres, clé fausse)");
    return err;
  };

  /** Indemnité d'une année : {annee, trimestre, indice, exact, montant (euro inférieur), evolution (sur un an)} ; montant null si l'indice n'est pas connu. */
  M.indemniteConvention = (p, annee) => {
    const trimestre = `${annee - 1}-${String(p.trimestre_base || "2008-T2").slice(5)}`, indice = M.indiceIcc(trimestre), base = Number(p.base), depart = Number(p.indice_base);
    const calcul = (i) => (i && base > 0 && depart > 0 ? (base * i) / depart : null), exact = calcul(indice), prec = M.indiceIcc(`${annee - 2}-${trimestre.slice(5)}`);
    // arrondi au millionième d'abord : 499,9999999 dû au calcul en binaire vaut 500
    return { annee, trimestre, indice, exact, montant: exact === null ? null : Math.floor(Math.round(exact * 1e6) / 1e6), evolution: indice && prec ? indice / prec - 1 : null };
  };
  /** « 500,00 € × 2 103 ÷ 1 562 = 673,18 € » */
  M.calculConvention = (p, l) => (l.exact === null ? "" : `${U.euro(p.base)} × ${U.nombre(l.indice, 0)} ÷ ${U.nombre(p.indice_base, 0)} = ${U.euro(l.exact)}`);

  /** Factures de la convention, de la plus ancienne à la plus récente. */
  M.facturesConvention = (c) => (S.db.factures || []).filter((f) => f.convention && f.copro === c.numero).sort((a, b) => String(a.date_doc).localeCompare(String(b.date_doc)) || (a.sequence || 0) - (b.sequence || 0));
  /** État d'une facture : a_deposer (sur Chorus Pro) | deposee | non_reglee (déposée depuis plus de 30 jours) | reglee. */
  M.etatFactureConvention = (f, aujourdhui = U.aujourdhui()) => {
    if (f.reglee_le) return "reglee";
    const le = (f.chorus || {}).deposee_le;
    return !le ? "a_deposer" : ecart(aujourdhui, le) > M.CV_DELAI_REGLEMENT ? "non_reglee" : "deposee";
  };
  /** Où en est une convention : {c, p, factures, ouvertes (pas encore réglées), prochaine}.
      prochaine = {annees, lignes, total, echeance, manquants (trimestres sans indice), etat} : toutes les années échues pas encore facturées, sinon la suivante.
      etat : attente_indice (pas encore publié) | indice (publié, à relever) | a_venir | a_faire (à partir de 7 jours avant le 1er janvier) | en_retard. */
  M.suiviConvention = (c, aujourdhui = U.aujourdhui()) => {
    const p = M.conventionCopro(c), factures = M.facturesConvention(c), annees = [], cette = an(aujourdhui);
    const derniere = Math.max(Number(p.facturee_jusqua) || 0, ...factures.flatMap((f) => f.convention.annees || []), 0) || cette - 1;
    for (let a = derniere + 1; a <= cette || !annees.length; a++) annees.push(a);
    const lignes = annees.map((a) => M.indemniteConvention(p, a)), manquants = lignes.filter((l) => !l.indice).map((l) => l.trimestre), echeance = `${annees[0]}-01-01`, j = ecart(aujourdhui, echeance);
    // indice du 2e trimestre publié vers le 25 septembre (le trimestre + 3 mois environ) : à relever à partir du mois suivant
    const parution = (t) => { const [, y, q] = t.match(RE_TRIMESTRE), m = Number(q) * 3 + 4; return `${m > 12 ? Number(y) + 1 : y}-${String(m > 12 ? m - 12 : m).padStart(2, "0")}-01`; };
    const etat = manquants.length ? (manquants.some((t) => aujourdhui >= parution(t)) ? "indice" : "attente_indice") : j > M.CV_ANNONCE ? "en_retard" : j >= -M.CV_ANNONCE ? "a_faire" : "a_venir";
    return { c, p, factures, ouvertes: factures.filter((f) => !f.reglee_le), derniere,
      prochaine: { annees, lignes, total: manquants.length ? null : lignes.reduce((t, l) => t + l.montant, 0), echeance, manquants, etat } };
  };
  /** Tableau des années, de la plus récente à la première : {…indemnité, facture, avant (facturée avant K-BDD), prochaine}. */
  M.anneesConvention = (c, aujourdhui = U.aujourdhui()) => {
    const s = M.suiviConvention(c, aujourdhui), debut = an(s.p.debut) ? an(s.p.debut) + 1 : Number(s.p.facturee_jusqua) || s.prochaine.annees[0], res = [];
    for (let a = s.prochaine.annees[s.prochaine.annees.length - 1]; a >= Math.min(debut, s.prochaine.annees[0]); a--) {
      const facture = s.factures.find((f) => (f.convention.annees || []).includes(a)) || null;
      res.push({ ...M.indemniteConvention(s.p, a), facture, avant: !facture && a <= (Number(s.p.facturee_jusqua) || 0), ancienne: (s.p.avant || []).find((f) => (f.annees || []).includes(a)) || null, prochaine: s.prochaine.annees.includes(a) });
    }
    return res;
  };

  // ------------------------------------------------------------------ facture
  /** « 2027 », « 2026 et 2027 », « 2025, 2026 et 2027 » */
  M.listeAnnees = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}`);
  const LIGNE_ENGAGEMENT = "N° d'engagement : ";
  /** Facture manuelle au nom de la copro pour les années demandées (même numérotation et même historique que les autres). « SIRET client » et
      « engagement » sont les mots que Chorus Pro reconnaît dans le PDF. */
  M.factureConvention = (c, p, annees, date, engagement = "") => ({
    copro: c.numero, type_doc: "FACTURE", sequence: null, date_doc: date || `${annees[0]}-01-01`, ref_destinataire: "", manuel: true,
    destinataire: [...(p.destinataire || []).filter(Boolean), `SIRET client : ${String(p.siret || "").replace(/\D/g, "")}`,
      ...(p.code_service ? [`Code service : ${p.code_service}`] : []), ...(engagement ? [`${LIGNE_ENGAGEMENT}${engagement}`] : [])], ...(engagement ? { engagement } : {}),
    objet: p.objet || M.nomConvention(p), taux_tva: 0,
    lignes: annees.map((a) => { const l = M.indemniteConvention(p, a); return { designation: `Indemnité annuelle pour l'année ${a} - indice INSEE du coût de la construction, ${M.libelleTrimestre(l.trimestre)} : ${l.indice}`, pu: l.montant, qte: 1 }; }),
    note: `Pour référence : indemnité initiale ${U.euro(p.base)}, indice initial (${M.libelleTrimestre(p.trimestre_base)}) ${p.indice_base}.`,
    convention: { nom: M.nomConvention(p), annees: annees.slice() },
  });
  /** N° d'engagement reçu après coup : noté sur la facture (à la place du précédent), "" pour l'enlever. */
  M.majEngagement = (f, engagement) => {
    const e = String(engagement || "").trim();
    f.destinataire = [...(f.destinataire || []).filter((l) => !l.startsWith(LIGNE_ENGAGEMENT)), ...(e ? [`${LIGNE_ENGAGEMENT}${e}`] : [])];
    if (e) f.engagement = e; else delete f.engagement;
    return f;
  };
  /** N° d'engagement d'une facture : celui imprimé dans le bloc du destinataire (il a pu être corrigé dans Facture manuelle), sinon celui du certificat de dépôt ;
      appel de fonds (js/depots-chorus.js, sans bloc destinataire) : son champ engagement. */
  M.engagementFacture = (f) => { const l = (f.destinataire || []).find((x) => x.startsWith(LIGNE_ENGAGEMENT)); return l ? l.slice(LIGNE_ENGAGEMENT.length).trim() : !f.destinataire || (f.chorus || {}).deposee_le ? f.engagement || "" : ""; };
  /** Dernier n° d'engagement utilisé : {engagement, numero (de la facture), date} ou null ; sauf : facture à ne pas compter. */
  M.dernierEngagement = (c, sauf = null) => {
    const p = M.conventionCopro(c) || {}, l = [...(p.avant || []).map((f) => ({ engagement: f.engagement, numero: f.numero, date: f.date })),
      ...M.facturesConvention(c).filter((f) => f !== sauf).map((f) => ({ engagement: M.engagementFacture(f), numero: f.numero, date: f.date_doc }))].filter((x) => x.engagement);
    return l.sort((a, b) => String(a.date).localeCompare(String(b.date))).pop() || null;
  };
  /** SIRET sous lequel la dernière facture a été déposée sur Chorus Pro (certificat de dépôt, ou facture d'avant K-BDD) ; "" s'il n'est pas connu. */
  M.dernierFournisseur = (c) => {
    const p = M.conventionCopro(c) || {}, l = [...(p.avant || []).map((f) => ({ s: f.fournisseur, date: f.deposee_le || f.date })),
      ...M.facturesConvention(c).map((f) => ({ s: (f.chorus || {}).fournisseur, date: (f.chorus || {}).deposee_le }))].filter((x) => x.s);
    return (l.sort((a, b) => String(a.date).localeCompare(String(b.date))).pop() || {}).s || "";
  };
  /** Le cabinet dépose sous un autre SIRET que la dernière fois : l'ancien, sinon "" (occupant à prévenir : son engagement est lié au SIRET du fournisseur). */
  M.ancienFournisseur = (c) => { const p = M.conventionCopro(c) || {}, avant = M.dernierFournisseur(c); return p.siret_fournisseur && avant && avant !== p.siret_fournisseur ? avant : ""; };
  /** Mail à l'occupant : demande du n° d'engagement de la facture à venir ; annonce le nouveau SIRET du cabinet, s'il a changé depuis le dernier dépôt. */
  M.mailEngagement = (c, p, { annees, total }, dernier = M.dernierEngagement(c)) => {
    const ancien = M.ancienFournisseur(c), iban = U.ribVersIban(M.ribCopro(c)), net = (x) => String(x || "").replace(/\s/g, ""), memeCompte = iban && p.iban && net(iban) === net(p.iban);
    return { a: p.mail || "", objet: `${M.nomConvention(p)} - facture ${M.listeAnnees(annees)} : n° d'engagement`, corps: ["Bonjour,", "", `Nous allons déposer sur Chorus Pro la facture de l'indemnité d'occupation ${M.listeAnnees(annees)} due à la copropriété ${c.nom} (${p.objet || M.nomConvention(p)}), d'un montant de ${U.euro(total)}.`, "",
      `Pourriez-vous nous communiquer le n° d'engagement à indiquer${dernier ? ` (celui de la facture précédente était ${dernier.engagement})` : ""} ?`, "",
      ...(ancien ? [`Notre SIRET a changé : la facture sera déposée sous le ${M.siretLisible(p.siret_fournisseur)}, et non plus sous le ${M.siretLisible(ancien)}. Merci d'en tenir compte pour l'engagement.${memeCompte ? ` Le compte à créditer ne change pas : c'est celui de la copropriété (IBAN ${iban}).` : ""}`, ""] : []),
      "Merci d'avance."].join("\n") };
  };
  /** Écart entre une facture et l'indemnité calculée avec les indices connus (facture modifiée à la main, indice corrigé) ; 0 si tout concorde. */
  M.ecartFactureConvention = (p, f) => {
    const l = (f.convention.annees || []).map((a) => M.indemniteConvention(p, a));
    return l.some((x) => x.montant === null) ? 0 : U.arrondi((f.total_ht || 0) - l.reduce((t, x) => t + x.montant, 0), 2);
  };
  M.SIRET_ETAT = "11000201100044"; // unique dans Chorus Pro pour tous les services de l'État ; un établissement public a le sien
  /** Champs à choisir ou à vérifier au dépôt sur Chorus Pro, dans l'ordre de ses écrans : [[libellé, valeur, aide]]. f : facture enregistrée ; iban : compte de
      la copro imprimé. Références bancaires : Chorus Pro propose d'office le compte enregistré sur la structure du cabinet, s'il n'y en a qu'un. */
  M.champsChorus = (p, f, iban) => [
    ["Cadre de facturation", "A1", "dépôt par un fournisseur d'une facture"],
    ...(p.siret_fournisseur ? [["SIRET de votre structure", String(p.siret_fournisseur).replace(/\D/g, ""), "à choisir dans la liste"]] : []),
    ["N° de la facture", f.numero, ""],
    ["Date de la facture", U.jjmmaaaa(f.date_doc), ""],
    ...(M.engagementFacture(f) ? [["N° d'engagement", M.engagementFacture(f), ""]] : []),
    ["Service de l'État ?", String(p.siret || "").replace(/\D/g, "") === M.SIRET_ETAT ? "Oui" : "Non", ""],
    ["SIRET du destinataire", String(p.siret || "").replace(/\D/g, ""), (p.destinataire || [])[0] || ""],
    ...(p.code_service ? [["Code service", p.code_service, ""]] : []),
    ["Références bancaires", iban, "compte de la copro, jamais celui du cabinet ; à laisser vide s'il n'est pas proposé"],
    ["Montant HT", U.nombre(f.total_ht, 2), ""],
    ["TVA", U.nombre(f.tva || 0, 2), f.tva ? "détail par taux exigé, sauf type « Exonéré » ou « Sans TVA »" : "type de TVA : « Sans TVA »"],
    ["Montant à payer (TTC)", U.nombre(f.total_ttc, 2), ""],
  ].filter((x) => x[1]);

  // ------------------------------------------------------------------ dépôt et règlement
  /** Dépôt noté (ecarts : liste des écarts du certificat, vide s'il concorde ; absente si la date est saisie à la main ; fournisseur : SIRET du déposant),
      ou annulé si « le » est vide. */
  M.noterDepotChorus = (f, le, ecarts = null, fournisseur = "") => {
    if (le) f.chorus = { deposee_le: le, ...(ecarts ? { certificat: true, ...(ecarts.length ? { ecarts } : {}) } : {}), ...(fournisseur ? { fournisseur } : {}) }; else delete f.chorus;
    return f;
  };
  /** Certificat de dépôt de Chorus Pro (texte du PDF) -> {date, numero, fournisseur, destinataire, montant, engagement} ; null si ce n'en est pas un. */
  M.lireCertificatChorus = (texte) => {
    const t = String(texte || "").replace(/\s+/g, " "), lu = (re, k = 1) => ((t.match(re) || [])[k] || "").trim(), d = t.match(/Certificat de d[ée]p[ôo]t du (\d{2})\/(\d{2})\/(\d{4})/i);
    if (!d) return null;
    return { date: `${d[3]}-${d[2]}-${d[1]}`, numero: lu(/(?:facture|avoir) n\s?°\s?(.+?) [ée]mise? par/i), fournisseur: lu(/[ée]mise? par (\d{14})/i), destinataire: lu(/[àa] destination de (\d{14})/i),
      montant: U.nombreFr(lu(/d['’]un montant de ([\d ]+(?:[.,]\d+)?) ?EUR/i)), engagement: lu(/L['’]engagement (\S+) est associ/i) };
  };
  /** Certificat comparé à la facture : [écarts en clair], vide si tout concorde. */
  M.ecartsCertificat = (cert, f, p) => [
    U.normaliser(cert.numero) !== U.normaliser(f.numero) ? `facture n° ${cert.numero || "?"} au lieu de ${f.numero}` : "",
    cert.montant !== null && Math.abs(cert.montant - f.total_ttc) >= 0.005 ? `montant de ${U.euro(cert.montant)} au lieu de ${U.euro(f.total_ttc)}` : "",
    cert.destinataire && cert.destinataire !== String(p.siret || "").replace(/\D/g, "") ? `destinataire ${cert.destinataire} au lieu de ${p.siret}` : "",
    cert.fournisseur && p.siret_fournisseur && cert.fournisseur !== p.siret_fournisseur ? `déposée sous le SIRET ${M.siretLisible(cert.fournisseur)} au lieu du ${M.siretLisible(p.siret_fournisseur)}` : "",
    M.engagementFacture(f) && cert.engagement && cert.engagement !== M.engagementFacture(f) ? `engagement ${cert.engagement} au lieu de ${M.engagementFacture(f)}` : ""].filter(Boolean);
  /** Réponse de l'annuaire des entreprises (API publique, répertoire SIRENE) -> {siret, nom, ouvert, ferme_le} ; null si le SIRET n'y est pas. */
  M.lireEtatSiret = (json, siret) => {
    const n = String(siret || "").replace(/\D/g, "");
    for (const r of (json && json.results) || []) {
      const e = [...(r.matching_etablissements || []), r.siege].find((x) => x && x.siret === n);
      if (e) return { siret: n, nom: String(r.nom_complet || "").replace(/^(.+) \(\1\)$/, "$1"), ouvert: e.etat_administratif === "A" && r.etat_administratif !== "C", ferme_le: e.date_fermeture || r.date_fermeture || "" };
    }
    return null;
  };
  M.noterReglementConvention = (f, le) => { if (le) f.reglee_le = le; else delete f.reglee_le; return f; };
  /** Virement reçu sur le compte de la copro, du montant de la facture, à partir de sa date : le premier, ou null. credits : M.creditsVirements. */
  M.reglementConvention = (f, credits, pris = []) => (credits || []).filter((v) => v.copro === f.copro && Math.abs(v.montant - f.total_ttc) < 0.005 && !pris.includes(v.cle)
    && v.date >= ((f.chorus || {}).deposee_le && f.chorus.deposee_le < f.date_doc ? f.chorus.deposee_le : f.date_doc)).sort((a, b) => a.date.localeCompare(b.date))[0] || null;

  // ------------------------------------------------------------------ rappels, calendrier (PC et téléphone)
  /** Rappels Ma journée : facture à établir, indice à relever, dépôt à faire, règlement en retard : [{niveau, titre, detail, copro, action}]. */
  M.rappelsConventions = (aujourdhui = U.aujourdhui(), dans = () => true) => M.conventions(dans).flatMap(({ c, p }) => {
    const s = M.suiviConvention(c, aujourdhui), n = s.prochaine, nom = M.nomConvention(p), res = [], ajout = (niveau, titre, detail, action) => res.push({ niveau, titre: `${nom} : ${titre}`, detail: `${c.numero} ${c.nom} · ${detail}`, copro: c.numero, action });
    if (n.etat === "a_faire" || n.etat === "en_retard") ajout(n.etat === "en_retard" ? "alerte" : "attention", `facture ${M.listeAnnees(n.annees)} à établir`, `${U.euro(n.total)} au ${U.jjmmaaaa(n.echeance)}, à déposer sur Chorus Pro`, "Facturer");
    if (n.etat === "indice") ajout("info", `indice du ${M.libelleTrimestre(n.manquants[0])} à relever`, "publié par l'INSEE : il donne l'indemnité de l'année suivante", "Relever");
    for (const f of s.ouvertes) {
      const e = M.etatFactureConvention(f, aujourdhui);
      if (e === "a_deposer") ajout("attention", `facture ${f.numero} à déposer sur Chorus Pro`, `${U.euro(f.total_ttc)}, du ${U.jjmmaaaa(f.date_doc)}`, "Déposer");
      if (e === "non_reglee") ajout("attention", `facture ${f.numero} pas encore réglée`, `${U.euro(f.total_ttc)}, déposée le ${U.jjmmaaaa(f.chorus.deposee_le)} (${ecart(aujourdhui, f.chorus.deposee_le)} jours)`, "Voir");
    }
    return res;
  });
  /** Échéances du calendrier : la facture de chaque 1er janvier (de l'année dernière à l'année suivante). */
  M.evenementsConventions = (aujourdhui = U.aujourdhui(), dans = () => true) => M.conventions(dans).flatMap(({ c, p }) => {
    const s = M.suiviConvention(c, aujourdhui), cette = an(aujourdhui), nom = M.nomConvention(p);
    return [cette - 1, cette, cette + 1, cette + 2].filter((a) => a > (Number(p.facturee_jusqua) || 0) - 2 && a > an(p.debut)).map((a) => {
      const l = M.indemniteConvention(p, a), faite = a <= s.derniere, date = `${a}-01-01`;
      return { copro: c.numero, nom: c.nom, comptable: c.comptable || "", date, type: "convention", titre: `${nom} : facture ${a}`, detail: `${l.montant === null ? "" : `${U.euro(l.montant)} · `}à déposer sur Chorus Pro`,
        statut: faite ? "faite" : date <= aujourdhui ? "a_faire" : "a_venir", lien: `#/convention?copro=${encodeURIComponent(c.numero)}` };
    });
  });

  // ------------------------------------------------------------------ conventions livrées avec un ZIP (js/amorce.js, jamais dans le dépôt)
  /** Ajoute une seule fois les conventions livrées aux copros concernées (sans toucher à une convention existante) ; renvoie les copros complétées. */
  M.reprendreConventions = (liste, le = U.aujourdhui()) => (Array.isArray(liste) ? liste : []).filter((x) => {
    const c = x && S.copro(x.copro), deja = (S.db.amorces = S.db.amorces || {}), cle = `convention|${x && x.copro}`;
    if (!c || deja[cle]) return false;
    deja[cle] = le;
    if (M.conventionCopro(c)) return false;
    const { copro, ...reglages } = x;
    c.process = [...(c.process || []), { type: M.CONVENTION, ...reglages, cree_le: le }];
    return true;
  }).map((x) => x.copro);
  /** Corrections livrées avec un ZIP : [{copro, champ, de, vers}], appliquées une seule fois et seulement si le réglage vaut encore « de » (une valeur changée
      par l'utilisateur est gardée). SIRET du cabinet : l'ancien reste noté sur la dernière facture d'avant K-BDD. Renvoie celles qui ont changé quelque chose. */
  M.corrigerConventions = (liste, le = U.aujourdhui()) => (Array.isArray(liste) ? liste : []).filter((x) => {
    const p = x && M.conventionCopro(S.copro(x.copro)), deja = (S.db.amorces = S.db.amorces || {}), cle = `correction|${x && x.copro}|${x && x.champ}|${x && x.vers}`;
    if (!p || deja[cle]) return false;
    deja[cle] = le;
    if (String(p[x.champ] || "") !== String(x.de)) return false;
    p[x.champ] = x.vers;
    const f = (p.avant || [])[(p.avant || []).length - 1];
    if (x.champ === "siret_fournisseur" && f && f.deposee_le && !f.fournisseur) f.fournisseur = x.de;
    return true;
  });
})(globalThis.K = globalThis.K || {});
