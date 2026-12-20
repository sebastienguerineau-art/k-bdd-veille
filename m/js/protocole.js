/* Protocoles d'accord d'échéancier (copropriétaire débiteur, module Relances) : montant en lettres, échéancier, données du protocole
   pré-remplies depuis K-BDD (copro, syndic, débiteur, lots, relances, IBAN de la copro), suivi des échéances et rappels.
   Repris du module « protocole-echeancier » (calculs et règles inchangés) ; le document Word est construit par js/protocole-docx.js.
   Fonctions pures, testées (tests/protocole.test.js). */
(function (K) {
  "use strict";
  const U = K.U, S = K.S, M = K.M;

  // ------------------------------------------------------------------ montant en toutes lettres (orthographe traditionnelle)
  const UNITES = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
    "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
  const DIZAINES = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];
  const moinsDeCent = (n) => {
    if (n < 20) return UNITES[n];
    const d = Math.floor(n / 10), u = n % 10;
    if (d === 7 || d === 9) {
      if (d === 7 && u === 1) return "soixante et onze";
      return `${d === 7 ? "soixante" : "quatre-vingt"}-${UNITES[10 + u]}`;
    }
    if (d === 8) return u === 0 ? "quatre-vingts" : `quatre-vingt-${UNITES[u]}`;
    if (u === 0) return DIZAINES[d];
    if (u === 1) return `${DIZAINES[d]} et un`;
    return `${DIZAINES[d]}-${UNITES[u]}`;
  };
  const moinsDeMille = (n, finale = true) => {
    const c = Math.floor(n / 100), r = n % 100;
    let s = "";
    if (c === 1) s = "cent";
    else if (c > 1) s = `${UNITES[c]} cent${r === 0 && finale ? "s" : ""}`;
    if (r > 0) {
      let t = moinsDeCent(r);
      if (!finale && t === "quatre-vingts") t = "quatre-vingt";
      s = s ? `${s} ${t}` : t;
    }
    return s;
  };
  /** 3472 -> « trois mille quatre cent soixante-douze ». */
  M.entierEnLettres = (n) => {
    n = Math.floor(Math.abs(n));
    if (n === 0) return "zéro";
    const parts = [], milliards = Math.floor(n / 1e9), millions = Math.floor((n % 1e9) / 1e6), milliers = Math.floor((n % 1e6) / 1e3), reste = n % 1e3;
    if (milliards) parts.push(`${moinsDeMille(milliards)} milliard${milliards > 1 ? "s" : ""}`);
    if (millions) parts.push(`${moinsDeMille(millions)} million${millions > 1 ? "s" : ""}`);
    if (milliers) parts.push(milliers === 1 ? "mille" : `${moinsDeMille(milliers, false)} mille`);
    if (reste) parts.push(moinsDeMille(reste));
    return parts.join(" ");
  };
  /** 3472.55 -> « trois mille quatre cent soixante-douze euros et cinquante-cinq centimes ». */
  M.montantEnLettres = (montant) => {
    const cts = Math.round(Number(montant) * 100), euros = Math.floor(cts / 100), centimes = cts % 100;
    const de = euros >= 1e6 && euros % 1e6 === 0 ? "d’" : "";
    let s = `${M.entierEnLettres(euros)} ${de}euro${euros > 1 ? "s" : ""}`;
    if (centimes) s += ` et ${M.entierEnLettres(centimes)} centime${centimes > 1 ? "s" : ""}`;
    return s;
  };

  // ------------------------------------------------------------------ échéancier
  /** Même jour n mois plus tard, ramené au dernier jour du mois si besoin (31/01 -> 28 ou 29/02). */
  M.ajouterMoisIso = (iso, n) => {
    const [y, m, d] = iso.split("-").map(Number);
    const cible = new Date(Date.UTC(y, m - 1 + n, 1));
    const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
    cible.setUTCDate(Math.min(d, dernier));
    return cible.toISOString().slice(0, 10);
  };
  /** Mensualités égales arrondies au centime inférieur, la dernière absorbe le reliquat : {mensualite, derniere, lignes: [{numero, date, montant, soldeApres}]}. */
  M.calculerEcheancier = (total, nbMensualites, premiereEcheance) => {
    const totalCts = Math.round(Number(total) * 100), n = Math.max(1, Math.floor(nbMensualites));
    const mensualiteCts = Math.floor(totalCts / n), derniereCts = totalCts - mensualiteCts * (n - 1);
    const lignes = [];
    let solde = totalCts;
    for (let i = 0; i < n; i++) {
      const montant = i === n - 1 ? derniereCts : mensualiteCts;
      solde -= montant;
      lignes.push({ numero: i + 1, date: premiereEcheance ? M.ajouterMoisIso(premiereEcheance, i) : null, montant: montant / 100, soldeApres: solde / 100 });
    }
    return { mensualite: mensualiteCts / 100, derniere: derniereCts / 100, lignes };
  };
  const nombre = (v) => (v === undefined || v === null || String(v).trim() === "" ? null : Number(String(v).replace(/\s/g, "").replace(",", ".")));
  /** Total dû d'après les montants du protocole (principal + frais + intérêts) ; null sans principal. */
  M.totalProtocole = (d) => {
    const m = (d && d.montants) || {}, p = nombre(m.principal);
    return p === null ? null : Math.round((p + (nombre(m.frais) || 0) + (nombre(m.interets) || 0)) * 100) / 100;
  };

  // ------------------------------------------------------------------ pré-remplissage depuis K-BDD
  /** Mentions légales du cabinet (Paramètres, lignes du pied de facture) -> champs du syndic : {raisonSociale, forme, capital, siege, rcsVille, siren, cartePro}. */
  M.syndicDepuisMentions = (lignes) => {
    const t = (lignes || []).join(" \n ");
    const res = {};
    const l1 = t.match(/\b(SAS|SASU|SARL|SA|EURL|SNC|SCI)\s+(.+?)\s+au\s+capital\s+de\s+([\d\s.,]+?)\s*(?:€|euros?)\s*[-–,]?\s*([^\n]*)/i);
    if (l1) { res.forme = l1[1].toUpperCase(); res.raisonSociale = l1[2].trim(); res.capital = l1[3].trim(); if (l1[4].trim()) res.siege = l1[4].trim(); }
    const rcs = t.match(/RCS (?:de |d')?\s*([A-Za-zÀ-ÿ' -]+?)\s*(?:[-–,]|\bsous\b|\bSIREN\b|$)/i);
    if (rcs) res.rcsVille = rcs[1].trim();
    const siren = t.match(/SIREN\s*(?:n°\s*)?([\d ]{9,11}\d)/i);
    if (siren) res.siren = siren[1].replace(/\s+/g, " ").trim();
    const carte = t.match(/carte professionnelle\s*n°\s*([A-Z0-9][A-Z0-9 ]*?)(?=\s+(?:délivrée|delivree)|\s*[-–,\n]|$)/i);
    if (carte) res.cartePro = carte[1].trim();
    return res;
  };
  /** Première ligne du catalogue (« M. et Mme MARTIN Paul », « MME DUPONT Anne », « SCI DU PARC ») -> débiteurs [{civilite, nom, prenom}]. */
  M.decouperDebiteurs = (ligne) => {
    const civ = (x) => (/^(M\.?|MR\.?|MONSIEUR)$/i.test(x) ? "M." : /^(MME|MADAME|MLLE|MADEMOISELLE)$/i.test(x) ? "Mme" : "");
    const t = U.compacter(ligne || "");
    const couple = t.match(/^(M\.?|MR\.?|MONSIEUR)\s+(?:ET|OU|&)\s+(MME|MADAME)\s+(.+)$/i);
    if (couple) { const p = M.decouperPersonne(couple[3]); return [{ civilite: "M.", nom: p.nom, prenom: p.prenom }, { civilite: "Mme", nom: p.nom, prenom: "" }]; }
    const un = t.match(/^(M\.?|MR\.?|MONSIEUR|MME|MADAME|MLLE|MADEMOISELLE)\s+(.+)$/i);
    if (un) { const p = M.decouperPersonne(un[2]); return [{ civilite: civ(un[1]), nom: p.nom || un[2], prenom: p.prenom }]; }
    return t ? [{ civilite: "", nom: t, prenom: "", ...(M.estPersonneMorale(t) ? { representant: { civilite: "", nom: "", prenom: "", qualite: "gérant" } } : {}) }] : [];
  };
  /** Dénomination d'une personne morale (SCI, SARL, SAS, société, association…) ? */
  M.estPersonneMorale = (t) => /\b(S\.?\s?C\.?\s?I\.?|S\.?A\.?R\.?L\.?|S\.?A\.?S\.?U?|EURL|SNC|SOCI[EÉ]T[EÉ]|ASSOCIATION|GFA|SCPI|OPH|HLM|COMMUNE|MAIRIE)(?=\W|$)/i.test(String(t || ""));
  /** « 12, 45 et 46 » */
  const enumerer = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}` : l.join(""));
  /** Données du protocole pour un débiteur des relances (clé « 9234-0018 »), d'après K-BDD ; les champs inconnus restent vides (surlignés dans le Word). */
  M.donneesProtocole = (cle, aujourdhui = U.aujourdhui()) => {
    const r = M.refCopro ? M.refCopro(cle) : null, copro = r ? r.copro : String(cle).slice(0, 4), compte = r ? r.compte : String(cle).slice(5);
    const c = S.copro(copro) || { numero: copro };
    // dernière campagne de relances où figure le débiteur : solde (frais compris) et frais, date de la dernière mise en demeure
    const camps = M.campagnesRelance ? M.campagnesRelance() : [];
    const avec = camps.filter((x) => (x.GLOBAL && x.GLOBAL[cle]) || (x.RAR && x.RAR[cle]));
    const camp = avec[avec.length - 1], g = camp && camp.GLOBAL && camp.GLOBAL[cle], rar = camp && camp.RAR && camp.RAR[cle];
    const meds = camps.filter((x) => x.RAR && x.RAR[cle]).map((x) => x.date);
    const bal = M.soldeBalance ? M.soldeBalance(cle) : null, balRecente = !!(bal && camp && bal.date > camp.date);
    const solde = balRecente ? bal.solde : g ? g.solde : rar ? rar.solde + (rar.frais || 0) : null, frais = g && g.frais ? g.frais : rar ? rar.frais || 0 : 0;
    // débiteur : catalogue (nom, adresse), sinon nom des relances
    const cat = ((S.db.catalogue || {})[copro] || []).find((x) => x.numero === compte);
    const ligne1 = cat ? cat.lignes[0] : (g || rar || {}).nom || "";
    const adresse = cat ? cat.lignes.slice(1).join(", ") : "";
    const debiteurs = M.decouperDebiteurs(ligne1).map((d) => ({ ...d, adresse }));
    // lots : feuille de présence
    const fp = (((S.db.lots || {})[copro] || {}).coproprietaires || []).find((x) => x.numero === compte);
    const lots = fp ? enumerer([...new Set(fp.lots.map((l) => String(l.lot)))]) : "";
    // syndic : mentions légales + gestionnaire de la copro
    const gest = c.gestionnaire ? (S.personnes("gestionnaire").find((p) => p.prenom === c.gestionnaire) || { prenom: c.gestionnaire, nom: "" }) : null;
    const ra = M.rattachementRegistre ? M.rattachementRegistre(c) : null;
    const rnc = c.immatriculation && c.immatriculation !== "aucune" ? c.immatriculation : ra && ra.r ? ra.r.numero_immatriculation : "";
    const rap = M.rapprochementCopro ? M.rapprochementCopro(c) : null;
    return {
      copropriete: { nom: c.nom ? c.nom.replace(/\s*\(fictif\)\s*$/i, "") : "", adresse: [c.adresse, [c.code_postal, c.ville].filter(Boolean).join(" ")].filter(Boolean).join(", "), rnc },
      syndic: { ...M.syndicDepuisMentions(S.param("sas_lignes")), ...(S.param("protocole_syndic") || {}), signataire: gest ? `${gest.prenom} ${gest.nom || ""}`.trim() : "", fonction: gest ? "gestionnaire de copropriété" : "" },
      debiteurs, lots,
      dateArrete: balRecente ? bal.date : camp ? camp.date : "", dateMiseEnDemeure: meds[meds.length - 1] || "",
      montants: { principal: solde === null ? "" : Math.round((solde - frais) * 100) / 100, frais, interets: 0 },
      procedure: { type: "aucune" },
      echeancier: { nbMensualites: 12, premiereEcheance: "" },
      paiement: { mode: "virement", iban: rap && rap.rib ? U.ribVersIban(rap.rib) : "", reference: `${copro}-${compte}` },
      interets: "A", remiseAG: null,
      signature: { lieu: S.param("ville_facture") || "", date: aujourdhui },
      delaiMiseEnDemeureJours: 30, inclureNotice: false, signatureElectronique: false,
    };
  };

  // ------------------------------------------------------------------ protocoles en base et suivi
  M.DELAI_POINTAGE_ECHEANCE = 5;   // jours après l'échéance avant le rappel « paiement à vérifier »
  M.protocoles = () => (S.db.protocoles = S.db.protocoles || []);
  M.protocolesDe = (cle) => M.protocoles().filter((p) => p.cle === cle).sort((a, b) => String(b.cree_le).localeCompare(String(a.cree_le)));
  /** Protocole en cours (ou en défaut) d'un débiteur, ou null. */
  M.protocoleActif = (cle) => M.protocolesDe(cle).find((p) => p.statut === "en_cours" || p.statut === "defaut") || null;
  /** Enregistre un protocole signé (ou envoyé à la signature) : échéances calculées, statut « en_cours ». */
  M.creerProtocole = (donnees, le = U.aujourdhui(), cleDebiteur = "") => {
    const total = M.totalProtocole(donnees), ech = (donnees && donnees.echeancier) || {};
    const calc = total !== null && Number(ech.nbMensualites) && ech.premiereEcheance ? M.calculerEcheancier(total, Number(ech.nbMensualites), ech.premiereEcheance) : null;
    const ref = String(cleDebiteur || (donnees.paiement || {}).reference || "");
    const p = { id: S.nouvelId(), cle: ref, copro: ref.slice(0, 4), cree_le: le, total, donnees: JSON.parse(JSON.stringify(donnees)),
      echeances: calc ? calc.lignes.map((l) => ({ numero: l.numero, date: l.date, montant: l.montant, statut: "", le: "" })) : [], statut: "en_cours", defaut_le: "", fin_le: "" };
    M.protocoles().push(p);
    return p;
  };
  /** Pointage d'une échéance : « payee », « impayee » ou "" (à vérifier). Impayée -> protocole en défaut ; toutes payées -> terminé. */
  M.pointerEcheance = (p, numero, statut, le = U.aujourdhui()) => {
    const e = p.echeances.find((x) => x.numero === numero);
    if (!e) return p;
    e.statut = statut; e.le = statut ? le : "";
    if (statut === "impayee" && p.statut === "en_cours") { p.statut = "defaut"; p.defaut_le = le; }
    if (p.statut === "defaut" && !p.echeances.some((x) => x.statut === "impayee")) { p.statut = "en_cours"; p.defaut_le = ""; }
    if (p.echeances.length && p.echeances.every((x) => x.statut === "payee")) { p.statut = "termine"; p.fin_le = le; }
    else if (p.statut === "termine") { p.statut = "en_cours"; p.fin_le = ""; }
    return p;
  };
  /** Fin anticipée : « caduc » (déchéance du terme prononcée) ou « annule ». */
  M.cloreProtocole = (p, statut, le = U.aujourdhui()) => { p.statut = statut; p.fin_le = le; return p; };
  /** État d'un protocole : {payees, montant_paye, restant, prochaine, echues: [échéances arrivées, non pointées, encore dans le délai de paiement],
      a_verifier: [échéances non pointées dont le délai de paiement est passé], impayees}. */
  M.etatProtocole = (p, aujourdhui = U.aujourdhui()) => {
    const payees = p.echeances.filter((e) => e.statut === "payee"), montant = payees.reduce((t, e) => t + e.montant, 0);
    const limite = (e) => { const d = new Date(`${e.date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + M.DELAI_POINTAGE_ECHEANCE); return d.toISOString().slice(0, 10); };
    return { payees: payees.length, montant_paye: Math.round(montant * 100) / 100, restant: Math.round(((p.total || 0) - montant) * 100) / 100,
      prochaine: p.echeances.find((e) => !e.statut && e.date >= aujourdhui) || null,
      a_verifier: p.echeances.filter((e) => !e.statut && e.date && limite(e) <= aujourdhui),
      echues: p.echeances.filter((e) => !e.statut && e.date && e.date <= aujourdhui && limite(e) > aujourdhui), limite_pointage: (e) => limite(e), impayees: p.echeances.filter((e) => e.statut === "impayee") };
  };
  /** Tous les protocoles, pour la page « Protocoles » : en cours et en défaut d'abord (prochaine échéance la plus proche), puis les autres du plus récent au plus ancien. */
  M.listeProtocoles = (aujourdhui = U.aujourdhui(), dans = () => true) => {
    const ordre = { defaut: 0, en_cours: 1 };
    return M.protocoles().filter((p) => dans(p)).map((p) => {
      const e = M.etatProtocole(p, aujourdhui);
      return { p, cle: p.cle, copro: p.copro, nom: ((p.donnees.debiteurs || [])[0] || {}).nom || "", total: p.total || 0, statut: p.statut,
        payees: e.payees, nb: p.echeances.length, restant: e.restant, prochaine: e.prochaine, a_pointer: e.a_verifier.length + e.echues.length };
    }).sort((a, b) => ((ordre[a.statut] ?? 2) - (ordre[b.statut] ?? 2))
      || ((ordre[a.statut] ?? 2) < 2 ? String((a.prochaine || {}).date || "9999").localeCompare(String((b.prochaine || {}).date || "9999")) : String(b.p.cree_le).localeCompare(String(a.p.cree_le))));
  };
  /** Rappels du suivi (Ma journée) : échéances passées à pointer, protocoles en défaut (mise en demeure, puis déchéance après le délai). */
  M.rappelsProtocoles = (aujourdhui = U.aujourdhui(), dans = () => true) => {
    const res = [];
    for (const p of M.protocoles().filter((x) => (x.statut === "en_cours" || x.statut === "defaut") && dans(x))) {
      const e = M.etatProtocole(p, aujourdhui), nom = ((p.donnees.debiteurs || [])[0] || {}).nom || "";
      if (p.statut === "defaut") {
        const delai = Number(p.donnees.delaiMiseEnDemeureJours) || 30, d = new Date(`${p.defaut_le}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + delai);
        const echu = d.toISOString().slice(0, 10) <= aujourdhui;
        res.push({ niveau: "alerte", p, type: echu ? "decheance" : "defaut",
          titre: `Protocole ${p.cle} ${nom} non respecté`, detail: echu ? `mise en demeure sans effet depuis ${delai} jours : déchéance du terme possible (art. 7)` : `échéance impayée : mise en demeure en recommandé (${delai} jours avant déchéance du terme)` });
      } else if (e.a_verifier.length) {
        res.push({ niveau: "attention", p, type: "pointer", titre: `Protocole ${p.cle} ${nom} : ${e.a_verifier.length} échéance(s) à vérifier`,
          detail: `${e.a_verifier.map((x) => `${U.jjmmaaaa(x.date)} (${U.euro(x.montant)})`).join(", ")} : payée ou non ?` });
      } else if (e.echues.length) {
        // dès le jour de l'échéance : paiement attendu, à pointer quand il apparaît (rappel renforcé après le délai de paiement)
        const x = e.echues[0];
        res.push({ niveau: "info", p, type: "echeance", titre: `Protocole ${p.cle} ${nom} : échéance du ${U.jjmmaaaa(x.date)} (${U.euro(x.montant)})`,
          detail: `paiement attendu : pointez-la dès qu'il arrive (sinon rappel le ${U.jjmmaaaa(e.limite_pointage(x))})` });
      }
    }
    return res;
  };
  /** Ordre proposé des pièces du PDF à signer : le protocole d'abord, puis les annexes dans l'ordre de leur numéro, puis les autres par nom. */
  M.ordrePiecesSignature = (pieces) => {
    // pièce : {nom, protocole?: corps du protocole, annexe?: n° d'annexe (ex. tableau d'échéancier extrait du PDF du protocole : 2)}
    const numNom = (n) => { const m = String(n).match(/annexe\s*(?:n[°o]\s*)?(\d+)/i); return m ? Number(m[1]) : 0; };
    const num = (x) => x.annexe || numNom(x.nom);
    const rang = (x) => (x.protocole || (!x.annexe && /protocole/i.test(x.nom) && !/annexe/i.test(x.nom)) ? 0 : num(x) ? 1 : 2);
    return pieces.slice().sort((a, b) => rang(a) - rang(b) || num(a) - num(b) || String(a.nom).localeCompare(String(b.nom), "fr", { numeric: true }));
  };
  /** Page de l'annexe 2 (tableau d'échéancier) dans le texte d'un PDF du protocole ([[{s}]] par page) : index de la page, ou -1. */
  M.pageAnnexeEcheancier = (pages) => (pages || []).findIndex((items) => /Annexe\s*2\s*[–-]\s*Tableau/i.test((items || []).map((i) => i.s).join(" ").replace(/\s+/g, " ")));
  /** Nom de fichier : Protocole_echeancier_<copro>_<NOM>_<date>.docx */
  M.nomFichierProtocole = (d = {}) => {
    const slug = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const nom = ((d.debiteurs || [])[0] || {}).nom, date = (d.signature || {}).date || U.aujourdhui();
    return ["Protocole_echeancier", slug((d.copropriete || {}).nom), slug(nom).toUpperCase(), date].filter(Boolean).join("_") + ".docx";
  };
})(globalThis.K = globalThis.K || {});
