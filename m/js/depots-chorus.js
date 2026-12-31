/* Dépôts des appels de fonds sur une plateforme : Chorus Pro (copropriétaires publics) ou Freedz (bailleurs, entreprises qui l'imposent à leurs fournisseurs).
   Document lu dans son PDF (édition du logiciel : « APF TRIMESTRIEL », « APF TRAVAUX » ou « DECOMPTE DE CHARGES », « Réf : NNNN-NNNN », récapitulatif en dernière page), valeurs à
   reporter sur le portail, dépôt noté (certificat de Chorus Pro relu, ou date saisie), suivi par trimestre. Trois genres (M.genreAppel) : l'appel trimestriel est attendu de chaque
   destinataire ; un appel travaux arrive à n'importe quel moment, il peut y en avoir plusieurs pour la même période : il ne remplace jamais ni l'appel trimestriel, ni un autre appel
   travaux ; un décompte de charges, un par exercice, est à déposer s'il reste une somme à payer, une fois les comptes approuvés en AG, jamais de lui-même s'il y a un trop appelé.
   Données : S.db.chorus = {
     destinataires: [{id, copro, compte (n° du copropriétaire, appris du premier appel lu), nom, plateforme: chorus | freedz, siret, code_service, engagement, marche,
                      consigne, attendre_debit (ne pas déposer tant qu'il n'y a rien à payer), dernier_depot (repris à la mise en place)}],
     appels: [{id, dest, copro, compte, trimestre, type, periode: {du, au}, numero, date_doc, total_ht, tva, total_ttc, solde (avant l'appel, négatif : créditeur),
               iban, engagement, objet et echeance (travaux), charges, tva_charges, provisions (décompte), empreinte (texte du PDF), a_verifier: [ce qui n'a pas été lu], fichier, taille, lu_le, chorus: {deposee_le, certificat, ecarts, fournisseur}}],
     a_classer: [{id, fichier, lu}] (appels lus dont le destinataire n'est pas connu), refus: [{id, fichier, motif}] (PDF du dossier qui ne peuvent pas être rangés), lus: {"nom du PDF|taille": date} (PDF du dossier déjà traités), lecture (M.DC_LECTURE du dernier passage),
     sans_appel: {"2027-T1|<destinataire>": date}, deja: {"2027-T1|<destinataire>": date} (déposé hors de K-BDD, sans son PDF ; avec le PDF : chorus.declare sur l'appel) }
   SIRET du cabinet (structure émettrice) : S.db.parametres.siret_cabinet.
   Un appel porte les mêmes champs qu'une facture (numero, date_doc, total_ttc, chorus) : les fonctions de js/conventions.js servent aux deux.
   Fonctions pures, testées (tests/depots-chorus.test.js) ; écran : js/vues-depots-chorus.js. Publié avec le mobile : aucun nom réel ici. */
(function (K) {
  "use strict";
  const U = K.U, S = K.S, M = K.M;

  M.DC_AVANCE = 20;      // jours : les appels d'un trimestre sont édités avant son premier jour
  M.DC_RAPPEL = 7;       // jours : rappel dans Ma journée avant le premier jour du trimestre
  M.DC_AG = 184;         // jours : l'AG approuve les comptes dans les six mois de la clôture ; passé ce délai, un reste dû est rappelé même si sa date n'est pas notée
  M.DC_LECTURE = 2;      // version de la lecture des PDF ; 2 : décomptes de charges et titre des travaux reconnus. Le dossier est relu une fois quand elle augmente (M.aReprendre)
  M.DC_NUMERO_MAX = 20;  // caractères : limite des deux plateformes pour un n° de facture
  M.DC_DOSSIER = "appels-chorus"; M.DC_PDF = "pdf"; M.DC_CERTIFICATS = "certificats"; // K-BDD-Factures › appels-chorus › pdf (écrit par le flux Power Automate) et certificats
  M.PLATEFORMES = { chorus: { nom: "Chorus Pro", url: "https://chorus-pro.gouv.fr" }, freedz: { nom: "Freedz", url: "https://freedz.neovacom.fr/" } };
  const lire = (k) => (S.db.chorus || {})[k] || [];
  const base = () => { const x = (S.db.chorus = S.db.chorus || {}); for (const k of ["destinataires", "appels", "a_classer", "refus"]) x[k] = x[k] || []; for (const k of ["lus", "sans_appel", "deja"]) x[k] = x[k] || {}; return x; };
  const chiffres = (s) => String(s || "").replace(/\D/g, ""), egal = (a, b) => Math.abs((a || 0) - (b || 0)) < 0.005, depose = (a) => !!(a.chorus || {}).deposee_le;
  const parCopro = (a, b) => a.copro.localeCompare(b.copro) || String(a.compte || "").localeCompare(String(b.compte || ""));
  M.plateformeDe = (d) => (d && M.PLATEFORMES[d.plateforme] ? d.plateforme : "chorus");
  M.nomPlateforme = (d) => M.PLATEFORMES[M.plateformeDe(d)].nom;
  const nomsPlateformes = (l) => [...new Set(l.map(M.nomPlateforme))].sort().join(" et ");
  /** SIRET du cabinet, structure émettrice (Paramètres › Factures ; à défaut, celui d'une convention d'occupation). */
  M.siretCabinet = () => chiffres(S.param("siret_cabinet")) || chiffres((M.conventions().map((x) => x.p.siret_fournisseur).find(Boolean)) || "");

  // ------------------------------------------------------------------ trimestres
  M.trimestreDe = (iso) => `${iso.slice(0, 4)}-T${Math.ceil(Number(iso.slice(5, 7)) / 3)}`;
  M.debutTrimestre = (t) => `${t.slice(0, 4)}-${String((Number(t.slice(6)) - 1) * 3 + 1).padStart(2, "0")}-01`;
  /** Trimestre à traiter : celui dont les appels sont en cours d'édition (le suivant dès 20 jours avant son début). */
  M.trimestreChorus = (aujourdhui = U.aujourdhui()) => M.trimestreDe(U.decalerJours(aujourdhui, M.DC_AVANCE));

  // ------------------------------------------------------------------ destinataires
  /** Destinataires des copros gérées, par copro. */
  M.destinatairesChorus = (dans = () => true) => lire("destinataires").filter((d) => { const c = S.copro(d.copro); return c && !c.perdue && c.actif !== false && dans(c); }).sort(parCopro);
  M.tousDestinatairesChorus = () => lire("destinataires").slice().sort(parCopro);
  M.destinataireChorus = (id) => lire("destinataires").find((d) => String(d.id) === String(id)) || null;
  /** Saisie contrôlée : liste de textes, vide si le destinataire peut être enregistré. Freedz cherche aussi un client par son nom : SIRET facultatif. */
  M.erreursDestinataire = (d) => {
    const siret = chiffres(d.siret), compte = Number(chiffres(d.compte)), autre = compte && lire("destinataires").some((x) => String(x.id) !== String(d.id) && x.copro === d.copro && Number(x.compte) === compte);
    return [!S.copro(d.copro) ? "copropriété inconnue" : "", !String(d.nom || "").trim() ? "nom" : "", autre ? "ce copropriétaire est déjà dans la liste" : "",
      siret ? (M.siretValide(siret) ? "" : "SIRET (14 chiffres, clé fausse)") : M.plateformeDe(d) === "chorus" ? "SIRET" : "",
      siret === M.SIRET_ETAT && !String(d.code_service || "").trim() ? "code service (obligatoire pour un service de l'État)" : ""].filter(Boolean);
  };
  M.enregistrerDestinataire = (d) => {
    const x = { copro: String(d.copro || ""), compte: chiffres(d.compte) ? chiffres(d.compte).padStart(4, "0").slice(-4) : "", nom: U.compacter(d.nom), plateforme: M.plateformeDe(d), siret: chiffres(d.siret),
      code_service: U.compacter(d.code_service), engagement: U.compacter(d.engagement), marche: U.compacter(d.marche), consigne: U.compacter(d.consigne), attendre_debit: !!d.attendre_debit };
    const e = d.id !== undefined && d.id !== "" ? M.destinataireChorus(d.id) : null;
    if (e) return Object.assign(e, x);
    const n = { id: S.nouvelId(), ...x }; base().destinataires.push(n); return n;
  };
  /** Retire un destinataire ; ses appels restent dans l'historique. */
  M.supprimerDestinataire = (id) => { const b = base(); b.destinataires = b.destinataires.filter((d) => String(d.id) !== String(id)); };

  // ------------------------------------------------------------------ appel de fonds lu dans son PDF
  const RE_REF = /\bR[ée]f\s*:\s*(\d{4})\s?-\s?(\d{4})(?!\d)/gi, RE_NOMBRE = /(?<!\d)-?(?:\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)[.,]\d{2}(?!\d)/g;
  /** Montants d'un texte, « 22773.42 » (appels du logiciel) comme « 22 773,42 ». */
  const montants = (t) => (String(t || "").match(RE_NOMBRE) || []).map((x) => Number(x.replace(/[^\d-]/g, "")) / 100);
  /** Lignes d'une page, de haut en bas (blocs à la même hauteur, à 3 points près), blocs séparés par deux espaces : un montant n'est jamais recollé au voisin. */
  const lignesPage = (items) => {
    const l = [];
    for (const it of (items || []).filter((i) => String(i.s || "").trim()).sort((a, b) => b.y - a.y || a.x - b.x)) { const d = l[l.length - 1]; if (d && Math.abs(d.y - it.y) <= 3) d.items.push(it); else l.push({ y: it.y, items: [it] }); }
    return l.map((x) => x.items.sort((a, b) => a.x - b.x).map((i) => String(i.s).trim()).join("  "));
  };
  const premier = (liste, re) => { for (const t of liste) { const m = t.match(re); if (m) return m; } return null; };
  const iso = (j, m, a) => `${a}-${m}-${j}`;
  /** Genre d'un document : trimestriel (le seul attendu à l'avance), travaux (ou exceptionnel), decompte (décompte de charges d'un exercice). */
  M.genreAppel = (x) => { const t = (x && x.type) || ""; return /^D[ÉE]COMPTE/i.test(t) ? "decompte" : /TRAVAUX|EXCEPTION/i.test(t) ? "travaux" : "trimestriel"; };
  M.appelTravaux = (x) => M.genreAppel(x) === "travaux";
  M.decompteCharges = (x) => M.genreAppel(x) === "decompte";
  const rang = (x) => ["trimestriel", "travaux", "decompte"].indexOf(M.genreAppel(x));
  M.libelleAppel = (x) => ["appel trimestriel", "appel travaux", "décompte de charges"][rang(x)];
  /** Ce sur quoi porte un document : les travaux et leur résolution, ou l'exercice du décompte ; "" pour un appel trimestriel. */
  M.objetAppel = (x) => (M.decompteCharges(x) ? (x.periode ? `exercice du ${U.jjmmaaaa(x.periode.du)} au ${U.jjmmaaaa(x.periode.au)}` : "") : (x && x.objet) || "");
  /** Nom d'une liste de documents : [singulier, pluriel] (null : appel trimestriel attendu). */
  M.nomDocuments = (l) => { const n = l.filter(M.decompteCharges).length; return n && n === l.length ? ["décompte de charges", "décomptes de charges"] : n ? ["document", "documents"] : ["appel de fonds", "appels de fonds"]; };
  /** Empreinte courte d'un texte : le même PDF reçu deux fois se reconnaît, même si deux appels travaux ont la même période. */
  const empreinte = (t) => { let x = 2166136261; for (let i = 0; i < t.length; i++) x = Math.imul(x ^ t.charCodeAt(i), 16777619); return (x >>> 0).toString(36); };
  /** Objet d'un appel travaux : les lignes juste au-dessus de sa référence, dans la même colonne (« APF RAVALEMENT », « Résolution n°12 », « AG du 12/05/2026 »). */
  const objetTravaux = (page, type) => {
    const textes = (page || []).filter((i) => String(i.s || "").trim()), ref = textes.find((i) => /^\s*R[ée]f\s*:/i.test(i.s)), l = [];
    if (!ref) return "";
    const colonne = textes.filter((i) => i.y >= ref.y && Math.abs(i.x - ref.x) <= 4).sort((a, b) => b.y - a.y);
    for (let i = colonne.indexOf(ref) - 1; i >= 0 && colonne[i].y - colonne[i + 1].y <= 13; i--) l.unshift(U.compacter(colonne[i].s));
    return l.filter((t) => U.normaliser(t) !== U.normaliser(type)).map((t) => t.replace(/^APF\s+/i, "").replace(/^R[ée]solution/i, "résolution")).filter(Boolean).join(", ").slice(0, 200);
  };
  /** Décompte de charges d'un exercice : total des charges et sa TVA, provisions appelées, total_ttc = solde (positif : reste à payer ; négatif : trop appelé). La TVA du solde n'est pas imprimée. */
  const lireDecompte = (refs, type, lignes, montant, page) => {
    const charges = montant(/\bTotal\s+des\s+charges\s+sur\b/i), provisions = montant(/\bTotal\s+des\s+provisions\s+appel[ée]es\b/i), k = lignes.findIndex((t) => /\bTotal\s+des\s+charges\s+sur\b/i.test(t)), kp = lignes.findIndex((t) => /\bTotal\s+des\s+provisions\s+appel/i.test(t));
    const tva = k < 0 ? [] : montants((lignes[k + 1] || "").split(/Dont\s+TVA/i).pop()), solde = charges === null || provisions === null ? null : U.arrondi(charges - Math.abs(provisions)), imprime = kp < 0 ? [] : montants(lignes[kp + 1]);
    const d = premier(lignes, /,\s*le\s+(\d{2})\/(\d{2})\/(\d{4})/i), p = premier(lignes, /\bdu\s+(\d{2})\/(\d{2})\/(\d{4})\s+au\s+(\d{2})\/(\d{2})\/(\d{4})/i);
    const adresse = (page || []).filter((i) => String(i.s || "").trim() && i.x > 250 && i.y > 600 && i.y < 700).sort((a, b) => b.y - a.y)[0]; // bloc adresse : première ligne, le nom du copropriétaire
    const r = { refs, copro: refs[0].slice(0, 4), compte: refs[0].slice(5), nom: adresse ? U.compacter(adresse.s) : "", date_doc: d ? iso(d[1], d[2], d[3]) : "", type, periode: p ? { du: iso(p[1], p[2], p[3]), au: iso(p[4], p[5], p[6]) } : null, reference: "",
      total_ht: null, tva: null, total_ttc: solde, charges, tva_charges: tva.length ? tva[0] : null, provisions: provisions === null ? null : Math.abs(provisions), solde: null, iban: "", chorus: lignes.some((t) => /\bCHORUS\b/i.test(t)), echeance: "", objet: "", empreinte: empreinte(lignes.join("\n")) };
    r.a_verifier = [!r.date_doc ? "date" : "", solde === null || (solde && !egal(Math.abs(imprime[0] || 0), Math.abs(solde))) ? "solde" : "", solde > 0 ? "HT et TVA" : ""].filter(Boolean);
    return r;
  };
  /** Texte d'un PDF (pages : [[{s, x, y}]], items de pdf.js) -> appel lu, ou null si ce n'en est pas un. refs : toutes les références trouvées (un PDF par copropriétaire attendu).
      Montants : premier nombre après « Appel HT », « TVA/Appel », « Appel TTC » (plus à droite, l'état du compte est sur les mêmes lignes). */
  M.lireAppelChorus = (pages) => {
    const lignes = (pages || []).flatMap(lignesPage), blocs = (pages || []).flat().map((i) => String(i.s || "").trim()).filter(Boolean);
    const refs = [...new Set(lignes.flatMap((t) => [...t.matchAll(RE_REF)].map((m) => `${m[1]}-${m[2]}`)))];
    const montant = (re) => { for (const t of lignes) { const m = t.match(re), x = m ? montants(t.slice(m.index + m[0].length)) : []; if (x.length) return x[0]; } return null; };
    const type = blocs.find((t) => /^APF\b/i.test(t) && t.length <= 80) || blocs.find((t) => /^APPELS?\b(?!\s+(?:HT|TTC)\b)/i.test(t) && !/\d/.test(t) && t.length <= 60) || "", ttc = montant(/\bAppel\s+TTC\b/i) ?? montant(/\bMontant\s+de\s+(?:l['’]|votre\s+)appel\b/i);
    if (!refs.length) return null;
    const dec = blocs.find((t) => /^D[ÉE]COMPTE\s+DE\s+CHARGES\b/i.test(t) && t.length <= 80);
    if (dec) return lireDecompte(refs, U.compacter(dec).toUpperCase(), lignes, montant, (pages || [])[0]);
    if (ttc === null && !type) return null;
    const tva = montant(/\bTVA\s*\/\s*Appel\b/i), ht = montant(/\bAppel\s+HT\b/i) ?? (ttc === null ? null : ttc - (tva || 0)), credit = montant(/\bSOLDE\s+CR[ÉE]DITEUR\b/i), debit = montant(/\bSOLDE\s+D[ÉE]BITEUR\b/i);
    const d = premier(lignes, /,\s*le\s+(\d{2})\/(\d{2})\/(\d{4})/i), p = premier(lignes, /\bdu\s+(\d{2})\/(\d{2})\/(\d{4})\s+au\s+(\d{2})\/(\d{2})\/(\d{4})/i), papillon = premier(lignes, /(?<!\d)(\d{4}-\d{4}-\d{2}\/\d{2}\/\d{4})(?!\d)/);
    const nom = premier(blocs, /^Copropri[ée]taire\s*:\s*(.+)$/i) || premier(blocs, /^R[ée]f\s*:\s*\d{4}\s?-\s?\d{4}\s*\/\s*(.+)$/i), iban = premier(lignes, /\bIBAN\s*:?\s*(FR\d{2}(?:\s?[0-9A-Z]{4}){5}\s?[0-9A-Z]{3})(?![0-9A-Z])/i);
    const r = { refs, copro: refs[0].slice(0, 4), compte: refs[0].slice(5), nom: nom ? U.compacter(nom[1]) : "", date_doc: d ? iso(d[1], d[2], d[3]) : "", type: U.compacter(type).toUpperCase(),
      periode: p ? { du: iso(p[1], p[2], p[3]), au: iso(p[4], p[5], p[6]) } : null, reference: papillon && papillon[1].startsWith(refs[0]) ? papillon[1] : "", total_ht: ht === null ? null : U.arrondi(ht), tva: ttc === null ? null : tva || 0, total_ttc: ttc,
      solde: credit !== null ? -credit || 0 : debit, iban: iban ? iban[1].replace(/\s/g, "").toUpperCase() : "", chorus: lignes.some((t) => /\bCHORUS\b/i.test(t)) };
    r.echeance = r.reference ? iso(...r.reference.slice(10).split("/")) : p && r.periode.du === r.periode.au ? r.periode.du : ""; r.objet = M.appelTravaux(r) ? objetTravaux((pages || [])[0], type) : ""; r.empreinte = empreinte(lignes.join("\n"));
    r.a_verifier = [!r.date_doc ? "date" : "", ttc === null ? "montants" : tva === null || !egal(ht + tva, ttc) ? "HT et TVA" : ""].filter(Boolean);
    return r;
  };
  /** Trimestre d'un appel lu : celui de sa période, sinon de son échéance, sinon de sa date (20 jours d'avance). Un décompte porte sur un exercice passé : sa date seule. */
  M.trimestreAppel = (lu, aujourdhui = U.aujourdhui()) => (lu.periode && !M.decompteCharges(lu) ? M.trimestreDe(lu.periode.du) : lu.echeance ? M.trimestreDe(lu.echeance) : M.trimestreChorus(lu.date_doc || aujourdhui));

  const mots = (s) => U.normaliser(s).split(/[^A-Z0-9]+/).filter((m) => m.length >= 3);
  /** Destinataire d'un appel : même référence ; sinon le seul de sa copro dont le n° de copropriétaire n'est pas encore connu, si l'appel porte « CHORUS » ou un mot de son nom. */
  M.destinataireAppel = (lu) => {
    const l = lire("destinataires").filter((d) => d.copro === lu.copro), exact = l.find((d) => d.compte && d.compte === lu.compte), libres = l.filter((d) => !d.compte), d = libres.length === 1 ? libres[0] : null;
    return exact || (d && ((lu.chorus && M.plateformeDe(d) === "chorus") || mots(d.nom).some((m) => mots(lu.nom).includes(m))) ? d : null);
  };
  /** N° de facture proposé, unique pour le cabinet, 20 caractères au plus. Appel trimestriel : la référence imprimée sur son papillon, « 9001-0006-01/01/2027 » (« 9001-0006-01012027-2 » s'il est pris).
      Travaux et décompte n'en ont pas : « 9001-0006-T150227 » (échéance), « 9001-0006-D310326 » (fin de l'exercice) ; jamais le n° de l'appel trimestriel, que la plateforme refuserait en double. */
  M.numeroAppel = (lu, sauf = null) => {
    const genre = M.genreAppel(lu), [a, m, j] = ((genre === "decompte" ? lu.periode && lu.periode.au : lu.echeance || (lu.periode && lu.periode.du)) || lu.date_doc || U.aujourdhui()).split("-"), ref = `${lu.copro}-${lu.compte}`;
    const suite = genre === "trimestriel" ? `${j}${m}${a}` : `${genre === "travaux" ? "T" : "D"}${j}${m}${a.slice(2)}`;
    const pris = new Set([...lire("appels").filter((x) => x !== sauf), ...(S.db.factures || [])].map((x) => U.normaliser(x.numero)));
    let n = genre !== "trimestriel" ? `${ref}-${suite}` : lu.reference || `${ref}-${j}/${m}/${a}`; for (let k = 2; pris.has(U.normaliser(n)); k++) n = `${ref}-${suite}-${k}`;
    return n;
  };
  const cleAppel = (x) => [x.copro, x.compte, x.type, (x.periode && x.periode.du) || x.date_doc].join("|");
  /** Le même PDF, déjà lu (à défaut d'empreinte : même date et même montant). */
  const memePdf = (a, lu) => (a.empreinte && lu.empreinte ? a.empreinte === lu.empreinte : egal(a.total_ttc, lu.total_ttc) && a.date_doc === lu.date_doc);
  /** Range un appel lu : {etat, a, d} ; etat : nouveau | maj (appel trimestriel ou décompte réédité, pas encore déposé : valeurs du dernier PDF) | connu | inconnu (destinataire à choisir : gardé
      dans a_classer). Appel travaux : connu si c'est le même PDF, sinon nouveau. fichier : nom du PDF dans le dossier des appels ("" s'il n'y est pas). */
  M.rangerAppel = (lu, fichier = "", aujourdhui = U.aujourdhui(), dest = M.destinataireAppel(lu)) => {
    const b = base(), cle = cleAppel(lu), travaux = M.appelTravaux(lu);
    if (!dest) { b.a_classer = b.a_classer.filter((x) => cleAppel(x.lu) !== cle || (travaux && !memePdf(x.lu, lu))); b.a_classer.push({ id: S.nouvelId(), fichier, lu }); return { etat: "inconnu", a: null, d: null }; }
    if (!dest.compte) dest.compte = lu.compte;
    const { type, periode, echeance, objet, empreinte: texte, total_ht, tva, total_ttc, solde, iban, a_verifier, charges, tva_charges, provisions } = lu, decompte = M.decompteCharges(lu);
    const lus = { trimestre: M.trimestreAppel(lu, aujourdhui), type, periode, echeance, objet, empreinte: texte, date_doc: lu.date_doc || aujourdhui, total_ht, tva, total_ttc, solde, iban, a_verifier, fichier, ...(decompte ? { charges, tva_charges, provisions } : {}) };
    const memes = b.appels.filter((a) => String(a.dest) === String(dest.id) && cleAppel(a) === cle), ouvert = travaux ? null : memes.find((a) => !depose(a));
    const connu = travaux ? memes.find((a) => memePdf(a, lus)) : memes.find((a) => egal(a.total_ttc, total_ttc) && (a.date_doc === lus.date_doc || !ouvert)) || (ouvert && lus.date_doc < ouvert.date_doc ? ouvert : null);
    if (connu) { if (fichier && !connu.fichier) connu.fichier = fichier; if (memePdf(connu, lus)) Object.assign(connu, { objet, echeance }); return { etat: "connu", a: connu, d: dest }; }
    if (ouvert) { Object.assign(ouvert, lus); return { etat: "maj", a: ouvert, d: dest }; }
    const a = { id: S.nouvelId(), dest: dest.id, copro: lu.copro, compte: lu.compte, numero: M.numeroAppel(lu), engagement: dest.engagement || "", ...lus, lu_le: aujourdhui };
    b.appels.push(a);
    if (travaux || decompte) return { etat: "nouveau", a, d: dest };
    delete b.sans_appel[`${a.trimestre}|${dest.id}`];
    const deja = b.deja[`${a.trimestre}|${dest.id}`]; if (deja && a.date_doc <= deja) M.declarerDepose(a, deja); // appel trimestriel déjà déclaré déposé : son PDF arrive après coup
    return { etat: "nouveau", a, d: dest };
  };
  /** Au chargement de la base : appels travaux lus avant la 1.507, numérotés comme l'appel trimestriel du même jour (n° que la plateforme refuserait en double) ; nombre d'appels renumérotés. */
  M.reprendreNumerosAppels = () => lire("appels").filter((a) => {
    const n = String(a.numero || ""), ref = `${a.copro}-${a.compte}-`;
    if (!M.appelTravaux(a) || depose(a) || !n.startsWith(ref) || !/^(\d{2}\/\d{2}\/\d{4}|\d{8}-\d+)$/.test(n.slice(ref.length))) return false;
    a.numero = M.numeroAppel(a, a); return true;
  }).length;
  /** Appels en attente d'un destinataire, reclassés après l'ajout ou la modification d'un destinataire : nombre d'appels rangés. */
  M.classerAppels = (aujourdhui = U.aujourdhui()) => {
    const b = base(), ok = b.a_classer.filter((x) => M.destinataireAppel(x.lu));
    b.a_classer = b.a_classer.filter((x) => !ok.includes(x)); ok.forEach((x) => M.rangerAppel(x.lu, x.fichier, aujourdhui));
    return ok.length;
  };
  M.appelsAClasser = () => lire("a_classer");
  M.ignorerAppel = (id) => { const b = base(); b.a_classer = b.a_classer.filter((x) => String(x.id) !== String(id)); };
  /** PDF du dossier : clé (nom et taille : le même nom réécrit par un nouveau mail est relu), déjà traité ou non. */
  M.clePdf = (f) => `${f.name}|${f.size}`;
  M.pdfDejaLu = (cle) => !!((S.db.chorus || {}).lus || {})[cle];
  M.noterPdfLu = (cle, le = U.aujourdhui()) => { base().lus[cle] = le; };
  /** Dossier lu par une version de K-BDD qui ne reconnaissait pas tous les documents : à relire une fois. */
  M.dossierARelire = () => { const x = S.db.chorus || {}; return Object.keys(x.lus || {}).length > 0 && (x.lecture || 1) < M.DC_LECTURE; };
  M.noterDossierLu = () => { base().lecture = M.DC_LECTURE; };
  /** Document d'un PDF déjà traité par l'ancienne lecture, à reprendre : décompte de charges (jamais reconnu avant), ou appel travaux toujours dans le suivi (son titre et son échéance manquent).
      Les autres ont pu être écartés ou supprimés par l'utilisateur : ils ne reviennent pas. */
  M.aReprendre = (lu) => M.decompteCharges(lu) || (M.appelTravaux(lu) && [...lire("appels"), ...lire("a_classer").map((x) => x.lu)].some((a) => cleAppel(a) === cleAppel(lu) && memePdf(a, lu)));
  /** PDF effacé du dossier : le même, reçu de nouveau, sera relu. */
  M.oublierPdf = (nom) => { const s = base().lus; for (const k of Object.keys(s)) if (k.startsWith(`${nom}|`)) delete s[k]; };
  /** Un autre appel se sert de ce PDF (même nom réécrit par un nouveau mail) : ne pas l'effacer avec le premier. */
  M.pdfUtilise = (nom) => [...lire("appels"), ...lire("a_classer")].some((x) => x.fichier === nom);
  /** PDF du dossier qui ne peut pas être rangé (appels de plusieurs copropriétaires, certificat sans appel) : signalé jusqu'à ce qu'il soit écarté. */
  M.refuserPdf = (fichier, motif) => { const b = base(); b.refus = [...b.refus.filter((x) => x.fichier !== fichier), { id: S.nouvelId(), fichier, motif }]; };
  M.pdfRefuses = () => lire("refus");
  M.ecarterRefus = (id) => { const b = base(); b.refus = b.refus.filter((x) => String(x.id) !== String(id)); };
  M.appelChorus = (id) => lire("appels").find((a) => String(a.id) === String(id)) || null;
  M.supprimerAppel = (id) => { const b = base(); b.appels = b.appels.filter((a) => String(a.id) !== String(id)); };
  /** Valeurs corrigées à la main : liste d'erreurs (rien n'est changé), vide si c'est enregistré. */
  M.corrigerAppel = (a, x) => {
    const numero = U.compacter(x.numero), autre = [...lire("appels").filter((y) => y !== a), ...(S.db.factures || [])].some((y) => U.normaliser(y.numero) === U.normaliser(numero));
    const dec = M.decompteCharges(a), sansTva = dec && x.total_ht === undefined && x.tva === undefined, nombres = sansTva ? [x.total_ttc] : [x.total_ht, x.tva, x.total_ttc]; // décompte : solde négatif admis, HT et TVA facultatifs (pas imprimés)
    const err = [!numero ? "n° de facture" : numero.length > M.DC_NUMERO_MAX ? `n° de facture : ${M.DC_NUMERO_MAX} caractères au plus` : /[^\w +/-]/.test(numero) ? "n° de facture : lettres sans accent, chiffres, espace, - _ + / seulement" : autre ? "n° de facture déjà utilisé" : "",
      !/^\d{4}-\d{2}-\d{2}$/.test(x.date_doc || "") ? "date" : "", nombres.some((v) => typeof v !== "number" || Number.isNaN(v)) || !(dec || x.total_ttc > 0) ? "montants" : !sansTva && !egal(x.total_ht + x.tva, x.total_ttc) ? "montants : HT + TVA ne fait pas le TTC" : ""].filter(Boolean);
    if (!err.length) Object.assign(a, { numero, date_doc: x.date_doc, total_ht: sansTva ? null : x.total_ht, tva: sansTva ? null : x.tva, total_ttc: x.total_ttc, engagement: U.compacter(x.engagement), a_verifier: sansTva && x.total_ttc > 0 ? ["HT et TVA"] : [] });
    return err;
  };

  // ------------------------------------------------------------------ état, dépôt
  /** Ce que doit le copropriétaire une fois l'appel compté, d'après la source la plus récente : {le, solde, source: appel | balance} ou null (zéro ou moins : rien à payer).
      Une balance arrêtée avant le début de la période ne contient pas encore l'appel : il y est ajouté. Le solde d'un décompte n'est comptabilisé qu'après l'AG : toujours ajouté. */
  M.soldeApresAppel = (a) => {
    const b = M.soldeBalance ? M.soldeBalance(`${a.copro}-${a.compte}`) : null, du = M.decompteCharges(a) ? "9999" : (a.periode && a.periode.du) || a.date_doc, ttc = a.total_ttc || 0;
    return [typeof a.solde === "number" ? { le: a.date_doc, solde: U.arrondi(a.solde + ttc), source: "appel" } : null, b ? { le: b.date, solde: U.arrondi(b.date >= du ? b.solde : b.solde + ttc), source: "balance" } : null]
      .filter(Boolean).sort((x, y) => y.le.localeCompare(x.le))[0] || null;
  };
  /** Décompte en faveur du copropriétaire : s'il se dépose, c'est un avoir, montants positifs. */
  M.avoirAppel = (a) => M.decompteCharges(a) && typeof a.total_ttc === "number" && a.total_ttc < 0;
  const enPositif = (a) => (M.avoirAppel(a) ? { ...a, total_ttc: -a.total_ttc, total_ht: a.total_ht === null ? null : -a.total_ht, tva: a.tva === null ? null : -a.tva } : a);
  /** Assemblée qui approuve les comptes de l'exercice d'un décompte, notée dans la page Après AG : sa date, ou "". */
  M.agDecompte = (a) => { const c = S.copro(a.copro); return (c && a.periode && M.agCopro(c, new K.E.Exercice(a.periode.du, a.periode.au).libelle).date) || ""; };
  /** Reste dû d'un décompte : porté au compte après l'AG seulement ; date de l'AG pas encore notée (ou à venir), et moins de six mois depuis la clôture. */
  const avantAg = (a, aujourdhui) => { const ag = M.agDecompte(a); return ag ? ag > aujourdhui : !!a.periode && aujourdhui <= U.decalerJours(a.periode.au, M.DC_AG); };
  /** État d'un appel : attendre (rien à payer : décompte sans reste dû, ou compte créditeur d'un destinataire qui le demande) | apres_ag (décompte : reste dû, comptes pas encore approuvés) | a_deposer | deposee. */
  M.etatAppel = (a, aujourdhui = U.aujourdhui()) => {
    if (depose(a)) return "deposee";
    if (M.decompteCharges(a) && typeof a.total_ttc === "number" && a.total_ttc < 0.005) return "attendre";
    const d = M.destinataireChorus(a.dest), s = d && d.attendre_debit ? M.soldeApresAppel(a) : null;
    return s && s.solde < 0.005 ? "attendre" : M.decompteCharges(a) && typeof a.total_ttc === "number" && avantAg(a, aujourdhui) ? "apres_ag" : "a_deposer";
  };
  const convention = (d) => ({ siret: d.siret, siret_fournisseur: M.siretCabinet(), code_service: d.code_service, destinataire: [d.nom] });
  /** Valeurs à choisir ou à vérifier sur le portail, dans l'ordre de ses écrans : [[libellé, valeur, aide]]. iban : compte de la copro (Chorus Pro). */
  M.champsAppel = (doc, d, iban) => {
    const a = enPositif(doc), avoir = M.avoirAppel(doc), chorus = M.plateformeDe(d) === "chorus", l = chorus ? M.champsChorus(convention(d), a, iban) : [
      ["Destinataire", d.siret || d.nom, d.siret ? d.nom : "à chercher par son nom"], ["Code service", d.code_service, ""], ["N° de facture", a.numero, ""], ["Date de la facture", U.jjmmaaaa(a.date_doc), ""],
      ["N° d'engagement", a.engagement, ""], ["N° de marché", d.marche, ""], ["Montant HT", U.nombre(a.total_ht, 2), ""], ["TVA", U.nombre(a.tva || 0, 2), ""], ["Montant TTC", U.nombre(a.total_ttc, 2), ""]].filter((x) => x[1]);
    const connus = a.total_ht === null ? l.filter((x) => !["Montant HT", "TVA"].includes(x[0])) : l; // décompte : la TVA du solde n'est pas imprimée
    if (avoir) connus.splice(connus.findIndex((x) => /^N° de (la )?facture$/.test(x[0])), 0, ["Type de facture", "Avoir", "le n° de la facture d'origine est demandé : celui d'un appel de cet exercice"], ...(chorus ? [["Mode de règlement", "Report", "la somme sera déduite d'un prochain appel"]] : []));
    return connus;
  };
  /** Certificat de dépôt de Chorus Pro comparé à l'appel : [écarts en clair]. */
  M.ecartsAppel = (cert, a, d) => M.ecartsCertificat(M.avoirAppel(a) && cert.montant ? { ...cert, montant: Math.abs(cert.montant) } : cert, enPositif(a), convention(d));
  /** Appel d'un certificat de dépôt : par son n°, sinon le seul appel pas encore déposé du même SIRET et du même montant (n° changé sur le portail) ; null. */
  M.appelDuCertificat = (cert) => {
    const l = lire("appels"), n = l.find((a) => U.normaliser(a.numero) === U.normaliser(cert.numero));
    if (n) return n;
    const m = l.filter((a) => (!depose(a) || a.chorus.declare) && egal(Math.abs(a.total_ttc), Math.abs(cert.montant)) && (M.destinataireChorus(a.dest) || {}).siret === cert.destinataire);
    return m.length === 1 ? m[0] : null;
  };
  /** Note le dépôt d'un appel d'après son certificat : {a, ecarts} ; null si aucun appel ne correspond. */
  M.deposerAvecCertificat = (cert) => {
    const a = M.appelDuCertificat(cert), d = a && M.destinataireChorus(a.dest);
    if (!a) return null;
    a.numero = cert.numero || a.numero; if (cert.engagement && !a.engagement) a.engagement = cert.engagement;
    const ecarts = d ? M.ecartsAppel(cert, a, d) : [];
    M.noterDepotChorus(a, cert.date, ecarts, cert.fournisseur);
    return { a, ecarts };
  };
  const noter = (quoi, t, id, oui, le) => { const s = base()[quoi], k = `${t}|${id}`; if (oui) s[k] = le; else delete s[k]; };
  M.noterSansAppel = (t, id, oui, le = U.aujourdhui()) => noter("sans_appel", t, id, oui, le);
  /** Dépôt fait hors de K-BDD : pour un destinataire dont le PDF n'est pas là, ou sur un appel lu. le : date à laquelle il est noté. */
  M.noterDejaDepose = (t, id, oui, le = U.aujourdhui()) => noter("deja", t, id, oui, le);
  M.declarerDepose = (a, le = U.aujourdhui()) => { M.noterDepotChorus(a, le); a.chorus.declare = true; return a; };

  // ------------------------------------------------------------------ suivi d'un trimestre, rappels, calendrier (PC et téléphone)
  /** Autres appels travaux d'un appel travaux : même destinataire, même période. */
  M.autresTravaux = (a) => (M.appelTravaux(a) ? lire("appels").filter((x) => x !== a && M.appelTravaux(x) && String(x.dest) === String(a.dest) && cleAppel(x) === cleAppel(a)) : []);
  /** Premier trimestre suivi dans K-BDD : avant lui, les appels trimestriels ont été déposés sans elle, ils ne sont pas attendus. */
  M.debutChorus = (aujourdhui = U.aujourdhui()) => [M.trimestreChorus(aujourdhui), ...lire("appels").filter((a) => !rang(a)).map((a) => a.trimestre),
    ...["deja", "sans_appel"].flatMap((q) => Object.keys((S.db.chorus || {})[q] || {}).map((k) => k.slice(0, 7)))].sort()[0];
  const ligneDe = (a, aujourdhui) => ({ d: M.destinataireChorus(a.dest), c: S.copro(a.copro), a, etat: M.etatAppel(a, aujourdhui) });
  /** Trimestre : [{d, c, a (appel ou null), etat}] ; pour chaque destinataire, son appel trimestriel (a null tant que son PDF n'est pas lu : attendu | sans_appel | deja, déposé hors de K-BDD),
      puis ses appels travaux et ses décomptes. Un destinataire retiré garde ses appels. */
  M.suiviChorus = (t, dans = () => true, aujourdhui = U.aujourdhui()) => {
    const debut = M.debutChorus(aujourdhui), dests = M.destinatairesChorus(dans), appels = lire("appels").filter((a) => a.trimestre === t && (!S.copro(a.copro) || dans(S.copro(a.copro)))), connus = new Set(dests.map((d) => String(d.id)));
    const note = (quoi, d) => ((S.db.chorus || {})[quoi] || {})[`${t}|${d.id}`];
    return [...dests.flatMap((d) => {
      const l = appels.filter((a) => String(a.dest) === String(d.id)).sort((x, y) => rang(x) - rang(y) || x.date_doc.localeCompare(y.date_doc));
      return [...(t < debut || l.some((a) => !rang(a)) ? [] : [{ d, c: S.copro(d.copro), a: null, etat: note("deja", d) ? "deja" : note("sans_appel", d) ? "sans_appel" : "attendu" }]), ...l.map((a) => ligneDe(a, aujourdhui))];
    }), ...appels.filter((a) => !connus.has(String(a.dest))).map((a) => ligneDe(a, aujourdhui))];
  };
  const RESTE = ["attendu", "a_deposer"];
  /** Appels d'un trimestre pas encore notés déposés (y compris ceux qui attendent un solde à payer, sauf un décompte sans reste dû) ; tout noter comme déjà déposé : leur nombre. */
  M.resteTrimestre = (t, dans = () => true, aujourdhui = U.aujourdhui()) => M.suiviChorus(t, dans, aujourdhui).filter((l) => l.d && (RESTE.includes(l.etat) || (l.etat === "attendre" && !M.decompteCharges(l.a))));
  M.toutDejaDepose = (t, le = U.aujourdhui(), dans = () => true) => { const l = M.resteTrimestre(t, dans, le); l.forEach((x) => (x.a ? M.declarerDepose(x.a, le) : M.noterDejaDepose(t, x.d.id, true, le))); return l.length; };
  /** Appels lus d'un autre trimestre, pas encore déposés : oubliés d'un trimestre précédent, travaux dont l'échéance est plus loin, décompte dont les comptes viennent d'être approuvés. Mêmes lignes que M.suiviChorus. */
  M.autresTrimestres = (t, dans = () => true, aujourdhui = U.aujourdhui()) => lire("appels").filter((a) => { const c = S.copro(a.copro); return a.trimestre !== t && c && !c.perdue && dans(c) && M.destinataireChorus(a.dest) && M.etatAppel(a, aujourdhui) === "a_deposer"; })
    .sort((a, b) => a.trimestre.localeCompare(b.trimestre) || parCopro(a, b)).map((a) => ligneDe(a, aujourdhui));
  const pluriel = (n, un, des) => `${n} ${n > 1 ? des : un}`;
  /** Rappels de Ma journée : PDF refusés, appels reçus dont le destinataire manque ; puis un seul rappel pour le trimestre : appels déjà reçus, et tous les autres
      à partir de 7 jours avant son début, jusqu'au dernier dépôt. [{niveau, titre, detail, action, trimestre}] */
  M.rappelsChorus = (aujourdhui = U.aujourdhui(), dans = () => true) => {
    const inconnus = M.appelsAClasser().filter((x) => { const c = S.copro(x.lu.copro); return c && !c.perdue && dans(c); });
    const refus = M.pdfRefuses(), manque = [...(refus.length ? [{ niveau: "attention", trimestre: "", action: "Voir", titre: `${pluriel(refus.length, "PDF d'appel de fonds", "PDF d'appels de fonds")} à vérifier`, detail: `${refus[0].fichier} : ${refus[0].motif}` }] : []),
      ...(inconnus.length ? [{ niveau: "attention", trimestre: "", action: "Compléter", titre: `${pluriel(inconnus.length, ...M.nomDocuments(inconnus.map((x) => x.lu)))} sans destinataire connu`,
      detail: `${inconnus.slice(0, 4).map((x) => `${x.lu.refs[0]}${x.lu.nom ? ` ${x.lu.nom}` : ""}`).join(", ")}${inconnus.length > 4 ? "…" : ""} : à ajouter pour préparer le dépôt` }] : [])];
    const t = M.trimestreChorus(aujourdhui), ouvert = aujourdhui >= U.decalerJours(M.debutTrimestre(t), -M.DC_RAPPEL), autres = M.autresTrimestres(t, dans, aujourdhui);
    const reste = M.suiviChorus(t, dans, aujourdhui).filter((l) => l.d && (ouvert ? RESTE : ["a_deposer"]).includes(l.etat)), tous = [...autres, ...reste], n = tous.length, attendus = reste.filter((l) => l.etat === "attendu").length;
    if (!n) return manque;
    const copros = [...new Set(tous.map((l) => l.d.copro))], travaux = tous.filter((l) => M.appelTravaux(l.a)).length, decomptes = tous.filter((l) => M.decompteCharges(l.a)).length, seuls = !reste.length && new Set(autres.map((l) => l.a.trimestre)).size === 1 ? autres[0].a.trimestre : "";
    return [...manque, { niveau: "attention", trimestre: seuls || t, action: "Déposer", titre: `${nomsPlateformes(tous.map((l) => l.d))} : ${pluriel(n, ...M.nomDocuments(tous.map((l) => l.a)))} à déposer`,
      detail: `${M.libelleTrimestre(seuls || t)}${autres.length && !seuls ? `, dont ${autres.length} d'un autre trimestre` : ""}${travaux ? `, ${pluriel(travaux, "appel travaux", "appels travaux")}` : ""}${decomptes && decomptes < n ? `, ${pluriel(decomptes, "décompte de charges", "décomptes de charges")}` : ""}${attendus && attendus < n ? `, ${pluriel(attendus, "PDF pas encore reçu", "PDF pas encore reçus")}` : ""} · ${copros.length > 1 ? "copros" : "copro"} ${copros.slice(0, 8).join(", ")}${copros.length > 8 ? "…" : ""}` }];
  };
  /** Calendrier : premier jour de chaque trimestre (échéance du cabinet, sans copro) ; faite quand les appels trimestriels sont déposés. */
  M.evenementsChorus = (aujourdhui = U.aujourdhui(), dans = () => true) => {
    const l = M.destinatairesChorus(dans), an = Number(aujourdhui.slice(0, 4)), noms = nomsPlateformes(l), debut = M.debutChorus(aujourdhui);
    if (!l.length) return [];
    return [an - 1, an, an + 1].flatMap((y) => [1, 2, 3, 4].map((q) => `${y}-T${q}`)).filter((t) => t >= debut).map((t) => {
      const date = M.debutTrimestre(t), faite = M.suiviChorus(t, dans, aujourdhui).every((x) => rang(x.a) > 0 || !RESTE.includes(x.etat));
      return { date, type: "chorus", titre: `Appels de fonds à déposer sur ${noms} (${l.length})`, detail: M.libelleTrimestre(t), statut: faite ? "faite" : date > aujourdhui ? "a_venir" : t === M.trimestreDe(aujourdhui) ? "a_faire" : "passee", lien: `#/depots-chorus?t=${t}` };
    });
  };
  /** Dernier dépôt d'un destinataire : dans K-BDD, sinon la date reprise à la mise en place. */
  M.dernierDepotChorus = (d) => [...lire("appels").filter((a) => String(a.dest) === String(d.id)).map((a) => (a.chorus || {}).deposee_le), ...Object.entries((S.db.chorus || {}).deja || {}).filter(([k]) => k.endsWith(`|${d.id}`)).map(([, le]) => le)]
    .filter(Boolean).sort().pop() || d.dernier_depot || "";

  // ------------------------------------------------------------------ destinataires livrés avec un ZIP (js/amorce.js, jamais dans le dépôt)
  /** {siret_cabinet, destinataires} ajoutés une seule fois, sans toucher à ce qui existe ; renvoie les copros complétées. */
  M.reprendreChorus = (x, le = U.aujourdhui()) => {
    if (!x || typeof x !== "object") return [];
    const deja = (S.db.amorces = S.db.amorces || {});
    if (M.siretValide(x.siret_cabinet) && !deja["chorus|siret"]) { deja["chorus|siret"] = le; if (!S.db.parametres.siret_cabinet) S.db.parametres.siret_cabinet = chiffres(x.siret_cabinet); }
    return (Array.isArray(x.destinataires) ? x.destinataires : []).filter((d) => {
      const cle = `chorus|${d && d.copro}|${d && d.siret}|${(d && d.compte) || ""}`;
      if (!d || !S.copro(d.copro) || deja[cle]) return false;
      deja[cle] = le;
      if (lire("destinataires").some((e) => e.copro === d.copro && e.siret === chiffres(d.siret) && (!d.compte || !e.compte || e.compte === d.compte))) return false;
      Object.assign(M.enregistrerDestinataire({ ...d, id: undefined }), d.dernier_depot ? { dernier_depot: d.dernier_depot } : {});
      return true;
    }).map((d) => d.copro);
  };
})(globalThis.K = globalThis.K || {});
