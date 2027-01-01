/* Comptes bancaires connus de K-BDD : lire un RIB ou un IBAN, dire à qui est un compte, en faire la liste et y chercher
   (Banque CIC › Liste des comptes, recherche Ctrl K, fiche copro ; téléphone : page Copros et fiche).
   Sources : CONTROLE RAPPRO (comptes mouvementés en compta), livrets fonds travaux notés dans les fiches, comptes rattachés à la main depuis un relevé, à une copro ou au
   cabinet (js/comptes-virements.js), et comptes vus dans les fichiers de la banque (PC seulement ; les relevés mensuels laissent leurs soldes dans la base).
   Fonctions pures, testées (tests/liste-comptes.test.js) ; écran : js/vues-liste-comptes.js. Le téléphone charge ce fichier sans les autres fichiers de la banque. */
(function (K) {
  "use strict";
  const U = K.U, S = K.S, M = K.M;
  const chiffres = (x) => String(x || "").replace(/\D/g, ""), compact = (x) => String(x || "").replace(/\s/g, "").toUpperCase(), serrer = (x) => U.sansAccents(String(x || "")).toUpperCase().replace(/[^0-9A-Z]/g, "");

  // ------------------------------------------------------------------ RIB et IBAN
  /** IBAN valide (format et clé mod 97). */
  M.ibanValide = (iban) => {
    const x = compact(iban);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(x)) return false;
    let reste = 0;
    for (const ch of (x.slice(4) + x.slice(0, 4)).split("").map((c) => parseInt(c, 36).toString()).join("")) reste = (reste * 10 + Number(ch)) % 97;
    return reste === 1;
  };
  /** IBAN saisi à la main (espaces, minuscules) ou RIB « banque guichet compte clé » : IBAN compact, "" si vide, null si invalide. */
  M.lireIbanSaisi = (brut) => {
    const s = compact(brut).replace(/[-.]/g, "");
    if (!s) return "";
    if (/^[A-Z]{2}\d{2}/.test(s)) return M.ibanValide(s) ? s : null;
    const iban = /^\d{10}[0-9A-Z]{11}\d{2}$/.test(s) && U.ribVersIban ? compact(U.ribVersIban(s)) : "";
    return iban && M.ibanValide(iban) ? iban : null;
  };
  /** IBAN par groupes de quatre, comme sur un relevé. */
  M.espacerIban = (iban) => compact(iban).replace(/(.{4})/g, "$1 ").trim();
  /** IBAN français -> RIB du contrôle rappro (« banque-guichet-compte+clé »). */
  M.ribDeIban = (iban) => { const m = String(iban || "").replace(/\s/g, "").match(/^FR\d{2}(\d{5})(\d{5})([0-9A-Z]{11})(\d{2})$/i); return m ? `${m[1]}-${m[2]}-${m[3]}${m[4]}` : ""; };
  /** Clé d'un compte, depuis un IBAN ou un RIB : 21 premiers chiffres du RIB (banque, guichet, compte) ; « » s'il est illisible. */
  M.cleRib = (x) => { const s = String(x || "").trim(), c = chiffres(/^FR/i.test(s) ? M.ribDeIban(s) : s).slice(0, 21); return c.length === 21 ? c : ""; };
  /** Clé RIB (deux chiffres) calculée pour un compte : banque, guichet et n° de compte, 21 caractères ; une lettre du n° (banque postale) vaut un chiffre : A, J = 1, B, K, S = 2… */
  const valeur = (c) => (/\d/.test(c) ? c : String(c < "S" ? ((c.charCodeAt(0) - 65) % 9) + 1 : c.charCodeAt(0) - 81));
  M.cleRibCalculee = (cle) => { const s = [...String(cle).toUpperCase()].map(valeur).join(""); return String(97 - ((89 * Number(s.slice(0, 5)) + 15 * Number(s.slice(5, 10)) + 3 * Number(s.slice(10, 21))) % 97)).padStart(2, "0"); };
  /** RIB écrit comme dans le CONTROLE RAPPRO : « 30047-10000-0000000002199 » (n° de compte suivi de la clé). */
  M.ribLisible = (cle) => `${cle.slice(0, 5)}-${cle.slice(5, 10)}-${cle.slice(10, 21)}${M.cleRibCalculee(cle)}`;
  /** Écart entre deux comptes de la même banque (21 chiffres) : {type, positions} ; null s'ils diffèrent trop pour être confondus.
      guichet : même n° ailleurs ; inversion : deux chiffres voisins échangés ; suite : seuls les deux derniers chiffres changent (comptes d'un même titulaire) ; chiffres : un ou deux chiffres. */
  M.ecartRib = (a, b) => {
    const P = []; for (let i = 0; i < 21; i++) if (a[i] !== b[i]) P.push(i);
    if (!P.length || P[0] < 5) return null;
    if (P.every((i) => i < 10)) return { type: "guichet", positions: P };
    if (P.length > 2) return null;
    if (P.length === 2 && P[1] === P[0] + 1 && a[P[0]] === b[P[1]] && a[P[1]] === b[P[0]]) return { type: "inversion", positions: P };
    return { type: P[0] >= 19 ? "suite" : "chiffres", positions: P };
  };
  /** Coordonnées d'un compte d'après son RIB ou son IBAN, écrits avec ou sans séparateurs : {rib, iban (compact), ecrite (clé fausse dans le texte lu, sinon « »)} ; iban « » si ce n'est pas un RIB. */
  const coordonnees = (brut) => {
    const s = serrer(brut), b = /^FR\d{2}\d{10}[0-9A-Z]{11}\d{2}$/.test(s) ? s.slice(4) : s;
    if (!/^\d{10}[0-9A-Z]{11}(\d{2})?$/.test(b)) return { rib: String(brut || "").trim(), iban: "", ecrite: "" };
    const cle = M.cleRibCalculee(b.slice(0, 21)), rib = `${b.slice(0, 5)}-${b.slice(5, 10)}-${b.slice(10, 21)}${cle}`;
    return { rib, iban: compact(U.ribVersIban(rib)), ecrite: b.length === 23 && b.slice(21) !== cle ? b.slice(21) : "" };
  };
  M.coordonneesCompte = coordonnees;

  // ------------------------------------------------------------------ à qui est un compte
  /** Livrets fonds travaux notés dans les fiches (IBAN saisi, ou rattaché depuis un relevé) : Map « 21 premiers chiffres du RIB » -> n° de copro. */
  let cacheLivrets = null, cacheLogiciel = null, cacheComptes = null;
  M.livretsNotes = () => {
    const L = Object.values(S.db.copros || {}).filter((c) => c.iban_fonds_travaux), cle = L.map((c) => `${c.numero}${c.iban_fonds_travaux}`).join("|");
    if (!cacheLivrets || cacheLivrets.cle !== cle) cacheLivrets = { cle, map: new Map(L.map((c) => [chiffres(M.ribDeIban(c.iban_fonds_travaux)).slice(0, 21), c.numero]).filter(([k]) => k.length === 21)) };
    return cacheLivrets.map;
  };
  /** Copro de chaque compte du CONTROLE RAPPRO, avec la même détection que la page Rapprochement BQ : compte principal et fonds travaux
      rattachés à chaque copro (fiche de la copro, n° dans le libellé…), sinon n° de copro n'importe où dans le libellé.
      Renvoie une Map « 21 premiers chiffres du RIB » -> {copro, libelle, role : « courant » ou « livret » s'il est le compte principal ou le livret retenu pour la copro}
      (recalculée quand les rapprochements ou les copros changent). */
  M.comptesLogiciel = () => {
    const lignes = S.db.rapprochements || [], copros = S.copros(), livrets = M.livretsNotes(), cle = `${S.db.rappro_importe_le}|${lignes.length}|${copros.map((c) => `${c.numero}~${c.compte_bancaire || ""}~${c.compte_fonds_travaux || ""}`).join("|")}`;
    if (cacheLogiciel && cacheLogiciel.lignes === lignes && cacheLogiciel.livrets === livrets && cacheLogiciel.cle === cle) return cacheLogiciel.map;
    const numeros = new Set(copros.map((c) => c.numero)), parId = new Map(), poser = (r, copro, role) => { if (r && !parId.has(r.id)) parId.set(r.id, { copro, role }); };
    for (const c of copros) {
      poser(M.rapprochementCopro ? M.rapprochementCopro(c, lignes, numeros) : null, c.numero, "courant");
      poser(M.rapprochementFondsTravaux ? M.rapprochementFondsTravaux(c, lignes, numeros) : null, c.numero, "livret");
    }
    const map = new Map();
    for (const r of lignes) {
      const k = chiffres(r.rib).slice(0, 21), x = parId.get(r.id);
      if (k.length === 21 && !map.has(k)) map.set(k, { libelle: r.libelle || "", copro: (x || {}).copro || r.copro || U.extraireNumeroCopro(r.libelle, numeros) || "", role: (x || {}).role || "" });
    }
    cacheLogiciel = { lignes, livrets, cle, map };
    return map;
  };
  /** Comptes rattachés à la main : {clé: {copro, nom, le}}, ou {clé: {copro: "", cabinet: true, nom, le}} pour un compte du cabinet lui-même. */
  M.comptesRattaches = () => (S.db.comptes_rattaches = S.db.comptes_rattaches || {});
  M.NOM_CABINET = "Compte cabinet";
  /** Compte du cabinet, pas d'une copro : il n'est plus « sans copro ». Un livret noté dans une fiche est d'abord à détacher. Renvoie l'enregistrement, ou null. */
  M.rattacherCabinet = (compte, le = U.aujourdhui()) => { const k = M.cleRib(compte); return !k || M.livretsNotes().has(k) ? null : (M.comptesRattaches()[k] = { copro: "", cabinet: true, nom: M.NOM_CABINET, le }); };
  /** Compte à identifier : ni copro, ni cabinet. */
  M.sansCopro = (c) => !c.copro && !c.cabinet;
  /** Comptes du CONTROLE RAPPRO, complétés par les livrets notés dans les fiches et par les comptes rattachés à la main depuis un relevé (js/comptes-virements.js) : ils l'emportent,
      et valent pour un compte absent du CONTROLE RAPPRO. */
  M.comptesRappro = () => {
    const auto = M.comptesLogiciel(), livrets = M.livretsNotes(), main = S.db.comptes_rattaches || {}, cle = JSON.stringify(main);
    if (cacheComptes && cacheComptes.auto === auto && cacheComptes.livrets === livrets && cacheComptes.cle === cle) return cacheComptes.map;
    const map = new Map(auto), libelle = (k) => (map.get(k) || {}).libelle || "";
    livrets.forEach((copro, k) => map.set(k, { libelle: libelle(k), copro, livret: true }));
    for (const [k, x] of Object.entries(main)) if (!livrets.has(k)) map.set(k, { libelle: libelle(k), copro: x.copro, nom: x.nom || "", manuel: x.le || true, ...(x.cabinet ? { cabinet: true } : {}) });
    cacheComptes = { auto, livrets, cle, map };
    return map;
  };
  /** Compte d'un relevé, d'après son RIB : libellé du CONTROLE RAPPRO, copro, et s'il est rattaché à la main (manuel : date ; nom : celui de la copro si elle n'est pas dans K-BDD ; cabinet),
      ou noté dans la fiche de la copro comme son livret fonds travaux (livret). connus : comptes lus une fois pour tout un fichier. */
  M.compteDuRib = (rib, connus = M.comptesRappro()) => {
    const x = rib ? connus.get(chiffres(rib).slice(0, 21)) : null;
    return { rib, libelle: x ? x.libelle : "", copro: x ? x.copro : "", ...(x && x.manuel ? { manuel: x.manuel, nom: x.nom } : {}), ...(x && x.cabinet ? { cabinet: true } : {}), ...(x && x.livret ? { livret: true } : {}) };
  };
  M.compteVirement = (iban) => M.compteDuRib(M.ribDeIban(iban));
  /** Solde en banque le plus récent d'un compte : relevé rapproché (CONTROLE RAPPRO) ou relevé mensuel CIC. {solde, date, source} ou null. */
  M.soldeBanqueRecent = (r) => {
    if (!r) return null;
    const rappro = r.solde_releve !== null && r.solde_releve !== undefined && r.solde_releve !== "" ? { solde: Number(r.solde_releve), date: r.date_releve || "", source: "relevé rapproché" } : null;
    const m = (S.db.soldes_cic || {})[chiffres(r.rib).slice(0, 21)], cic = m ? { solde: m.solde, date: m.date, source: "relevé mensuel CIC" } : null;
    if (!rappro) return cic;
    if (!cic) return rappro;
    return cic.date > rappro.date ? cic : rappro;
  };

  // ------------------------------------------------------------------ liste
  /** Nature d'un compte, dans l'ordre de la liste pour une même copro. */
  M.NATURES_COMPTE = { courant: "Compte courant", livret: "Livret fonds travaux", autre: "Autre compte", commun: "Compte commun", cabinet: M.NOM_CABINET, "": "Sans copro" };
  /** Libellé du CONTROLE RAPPRO qui commence par un n° de copro : « 9210 - SDC LES CEDRES » -> [, 9210, LES CEDRES]. */
  const LIBELLE_COPRO = /^\s*(\d{4})(?!\d)\s*[-–:]?\s*(?:SDC\s+)?(.*)$/i;
  /** Tous les comptes connus : [{cle, rib, iban (compact, « » si le RIB est illisible), ecrite (clé fausse dans le logiciel), copro, nom, base (copro de K-BDD), perdue, comptable, nature (M.NATURES_COMPTE),
      libelle, autres (autres libellés du même RIB), origine : logiciel | fiche | releve | banque, le (rattaché à la main), rapproche (date du dernier relevé rapproché), solde: {solde, date, source} | null, vu}].
      banque : comptes des fichiers de la banque (M.comptesBanque), facultatif : il ajoute ceux que K-BDD ne connaît pas et les soldes plus récents. */
  M.listeComptes = (banque = null) => {
    const connus = M.comptesRappro(), copros = M.coprosConnues ? M.coprosConnues() : new Map(), L = new Map();
    const poser = (k, brut, plus) => {
      const x = connus.get(k) || {}, duLibelle = String(plus.libelle || "").match(LIBELLE_COPRO), copro = x.cabinet ? "" : x.copro || (duLibelle && !x.copro ? duLibelle[1] : ""), c = S.copro(copro), autre = copros.get(copro) || {};
      const commun = !!copro && copro === M.COMPTE_COMMUN, principal = x.role || "";
      const nature = x.cabinet ? "cabinet" : commun ? "commun" : !copro ? "" : x.livret || principal === "livret" || M.estCompteFondsTravaux(plus.libelle) ? "livret" : principal === "courant" ? "courant"
        : plus.origine === "logiciel" ? (c ? "autre" : "courant") : [...L.values()].some((y) => y.copro === copro && y.nature === "courant") ? "autre" : "courant"; // compte rattaché à la main : le compte courant, si la copro n'en a pas d'autre
      const l = { cle: k, ...coordonnees(brut), copro, nom: x.cabinet ? M.NOM_CABINET : commun ? "Compte commun" : (c && c.nom) || autre.nom || x.nom || (duLibelle ? U.compacter(duLibelle[2]) : ""), base: !!c, perdue: ((c && c.perdue) || {}).le || "", comptable: (c && c.comptable) || autre.comptable || "",
        nature, libelle: "", autres: [], origine: "", le: typeof x.manuel === "string" ? x.manuel : "", rapproche: "", solde: null, vu: "", ...plus };
      L.set(k, l); return l;
    };
    // comptes du logiciel : un par RIB, avec son relevé le plus récent et ses autres libellés
    for (const r of S.db.rapprochements || []) {
      const k = M.cleRib(r.rib) || serrer(r.rib); if (!k) continue;
      const vu = L.get(k), plus = { libelle: r.libelle || "", origine: "logiciel", rapproche: r.date_releve || "", solde: M.soldeBanqueRecent(r) };
      if (!vu) { poser(k, r.rib, plus); continue; }
      if (U.normaliser(vu.libelle) !== U.normaliser(r.libelle)) vu.autres.push(r.libelle || "");
      if (plus.rapproche > vu.rapproche) Object.assign(vu, { rapproche: plus.rapproche, solde: plus.solde });
    }
    const cic = (k) => { const m = (S.db.soldes_cic || {})[k]; return m ? { solde: m.solde, date: m.date, source: "relevé mensuel CIC" } : null; };
    M.livretsNotes().forEach((n, k) => { if (!L.has(k)) poser(k, S.copro(n).iban_fonds_travaux, { origine: "fiche", solde: cic(k) }); });
    Object.keys(S.db.comptes_rattaches || {}).forEach((k) => { if (!L.has(k)) poser(k, k, { origine: "releve", solde: cic(k) }); });
    Object.keys(S.db.soldes_cic || {}).forEach((k) => { if (!L.has(k) && M.cleRib(k)) poser(k, k, { origine: "banque", solde: cic(k) }); });
    if (banque) banque.forEach((b, k) => {
      const l = L.get(k) || poser(k, b.iban || k, { origine: "banque", solde: cic(k) }), s = (b.soldes || [])[0];
      l.vu = b.au || ""; if (s && (!l.solde || s.date > l.solde.date)) l.solde = { solde: s.solde, date: s.date, source: "relevé mensuel CIC" };
    });
    const rang = Object.keys(M.NATURES_COMPTE), groupe = (x) => (x.nature === "" ? 2 : x.nature === "cabinet" || x.nature === "commun" ? 1 : 0);
    return [...L.values()].sort((a, b) => groupe(a) - groupe(b) || a.copro.localeCompare(b.copro) || rang.indexOf(a.nature) - rang.indexOf(b.nature) || a.cle.localeCompare(b.cle));
  };
  /** Comptes d'une copro (compte courant d'abord). */
  M.comptesDeCopro = (numero, L = M.listeComptes()) => L.filter((x) => x.copro === String(numero));

  // ------------------------------------------------------------------ recherche
  const LONGUEUR_IBAN = { MC: 27, IT: 27, DE: 22, GB: 22, BE: 16, ES: 24, LU: 20, NL: 18, PT: 25, CH: 21, IE: 22, AT: 20 };
  /** Ce qui est cherché : {type: « tout » | « numero » | « mots », numero (RIB, IBAN ou morceau, sans séparateurs), mots}.
      Le texte peut être collé tel quel : « IBAN : FR.. … BIC : … », « Banque … Guichet … Compte … Clé … », espaces, tirets, points. */
  M.lireRechercheCompte = (q) => {
    const brut = U.normaliser(q), serre = serrer(q); if (!serre) return { type: "tout", numero: "", mots: [] };
    const fr = serre.match(/FR\d{12}[0-9A-Z]{11}\d{2}/); if (fr) return { type: "numero", numero: fr[0], mots: [] };
    for (const m of serre.matchAll(/(?=([A-Z]{2})\d{2})/g)) { const n = LONGUEUR_IBAN[m[1]], x = n ? serre.slice(m.index, m.index + n) : ""; if (n && x.length === n && M.ibanValide(x)) return { type: "numero", numero: x, mots: [] }; }
    const nu = serrer(brut.replace(/N\s*[°º]/g, " ").replace(/\b(?:IBAN|RIB|BIC|BBAN|CODE|BANQUE|GUICHET|COMPTE|NUMERO|CLE|DE|DU|LE|LA)\b/g, " "));
    if (/^FR\d/.test(nu) || (/^\d{4,}/.test(nu) && nu.replace(/\d/g, "").length <= 1)) return { type: "numero", numero: nu, mots: [] };
    return { type: "mots", numero: "", mots: brut.split(/[^A-Z0-9]+/).filter(Boolean) };
  };
  /** a s'obtient en retirant un chiffre de b : rang de ce chiffre, sinon -1. */
  const unDeMoins = (a, b) => { if (a.length !== b.length - 1) return -1; let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(i) === b.slice(i + 1) ? i : -1; };
  const DIRE_ECART = { guichet: "même n° de compte dans un autre guichet", inversion: "deux chiffres inversés", suite: "seuls les deux derniers chiffres changent", chiffres: "" };
  /** Comptes qui répondent à une recherche : {type, numero, mots, lignes: [{x, de, a (chiffres trouvés, ou clé qui diffère : rangs dans l'IBAN), note}], complet (RIB ou IBAN entier), valide (ses clés sont justes),
      proches: [{x, texte, sur (la clé tapée est bien la sienne)}] quand aucun compte ne porte ce numéro}. */
  M.chercherComptes = (q, L = M.listeComptes()) => {
    const r = { ...M.lireRechercheCompte(q), lignes: [], complet: false, valide: true, proches: [] };
    if (r.type === "tout") { r.lignes = L.map((x) => ({ x })); return r; }
    if (r.type === "mots") {
      r.lignes = L.filter((x) => { const t = U.normaliser(`${x.copro} ${x.nom} ${x.libelle} ${x.autres.join(" ")} ${M.NATURES_COMPTE[x.nature]} ${x.comptable}`); return r.mots.every((m) => t.includes(m) || (/^\d{4,}$/.test(m) && `${x.iban} ${serrer(x.rib)}`.includes(m))); }).map((x) => ({ x }));
      return r;
    }
    const n = r.numero, fr = /^FR/.test(n), b = fr ? n.slice(4) : n;
    r.complet = /^[A-Z]{2}\d{2}/.test(n) ? n.length === (fr ? 27 : LONGUEUR_IBAN[n.slice(0, 2)]) : n.length === 23;
    r.valide = !r.complet || (M.ibanValide(fr || !/^\d/.test(n) ? n : compact(U.ribVersIban(n))) && (!/^\d{10}[0-9A-Z]{11}\d{2}$/.test(b) || b.slice(21) === M.cleRibCalculee(b.slice(0, 21))));
    const deCopro = [];
    for (const x of L) {
      if (n.length === 4 && x.copro === n) { deCopro.push({ x }); continue; }
      const I = x.iban, i = I ? I.indexOf(n) : -1;
      if (i >= 0) { r.lignes.push({ x, de: i, a: i + n.length }); continue; }
      if (!I) { if (serrer(x.rib).includes(n)) r.lignes.push({ x }); continue; }
      const j = fr && b.length >= 5 ? I.indexOf(b, 4) : -1; // la clé de l'IBAN est fausse, le RIB est bon
      if (j === 4) { r.lignes.push({ x, de: 2, a: 4, note: `L'IBAN de ce compte commence par ${I.slice(0, 4)}, pas ${n.slice(0, 4)}.` }); continue; }
      if (b.length === 23 && I.slice(4, 25) === b.slice(0, 21)) r.lignes.push({ x, de: 25, a: 27, note: `La clé de son RIB est ${I.slice(25)}, pas ${b.slice(21)}.` });
    }
    r.lignes = [...deCopro, ...r.lignes];
    if (!r.lignes.length && b.length >= 20 && b.length <= 24 && /^\d{10}/.test(b)) {
      for (const x of L) {
        if (!x.iban) continue;
        const R = x.iban.slice(4), e = [21, 23].includes(b.length) ? M.ecartRib(b.slice(0, 21), R.slice(0, 21)) : null, cible = b.length <= 21 ? R.slice(0, 21) : R, moins = e ? -1 : unDeMoins(b, cible), plus = e || moins >= 0 ? -1 : unDeMoins(cible, b);
        if (e) r.proches.push({ x, rang: e.type === "guichet" ? 2 : e.positions.length, texte: DIRE_ECART[e.type] || (e.positions.length > 1 ? "deux chiffres diffèrent" : "un chiffre diffère"), sur: b.length === 23 && b.slice(21) === R.slice(21), de: 4 + e.positions[0], a: 5 + e.positions[e.positions.length - 1] });
        else if (moins >= 0) r.proches.push({ x, rang: 0, texte: "il manque un chiffre", sur: b.length === 22, de: 4 + moins, a: 5 + moins });
        else if (plus >= 0) r.proches.push({ x, rang: 0, texte: "un chiffre en trop", sur: b.length === 24, de: 4, a: 4 });
      }
      r.proches = r.proches.sort((p, s) => s.sur - p.sur || p.rang - s.rang || p.x.copro.localeCompare(s.x.copro)).slice(0, 5);
    }
    return r;
  };
  /** Ce qu'est un compte, en quelques mots : « Compte courant de 9001 LES TILLEULS ». */
  M.direCompte = (x) => (x.nature === "cabinet" ? "Compte du cabinet" : x.nature === "commun" ? `Compte commun (${x.copro})` : !x.copro ? `Compte sans copro${x.libelle ? ` : « ${x.libelle} »` : ""}` : `${M.NATURES_COMPTE[x.nature]} de ${x.copro}${x.nom ? ` ${x.nom}` : ""}`);
  /** Réponse en toutes lettres à une recherche par numéro : {ton: « ok » | « retard » | « neutre », texte} ; null quand la liste parle d'elle-même (plusieurs comptes, morceau de numéro, nom). */
  M.direRecherche = (r) => {
    if (r.type !== "numero") return null;
    const [l] = r.lignes, mot = /^[A-Z]{2}\d{2}/.test(r.numero) ? "Cet IBAN" : "Ce RIB", p = r.proches.length, suite = p > 1 ? " Voici les comptes les plus proches." : " Voici le compte le plus proche.";
    if (l) return r.lignes.length > 1 || (!r.complet && !l.note) ? null : { ton: l.note ? "retard" : "ok", texte: `${M.direCompte(l.x)}.${l.note ? ` ${l.note}` : ""}` };
    if (!r.complet) return { ton: "neutre", texte: p ? `Aucun compte n'a exactement ce numéro.${suite}` : "Aucun compte ne contient ces chiffres." };
    if (!r.valide) return { ton: "retard", texte: `${mot} est faux : sa clé ne correspond pas à son numéro.${p ? ` Un chiffre a sans doute été mal recopié.${suite}` : " Aucun compte connu ne s'en approche."}` };
    return { ton: "neutre", texte: `${mot} n'est celui d'aucun compte connu de K-BDD.${p ? suite : ""}` };
  };
  /** Titulaires d'un compte cherché par son n° (8 chiffres au moins) parmi ceux qui ont payé ou reçu : virements des fichiers de la banque (facultatifs), impayés, incidents de paiement.
      [{iban, nom, vers: [{copro, nature, n, date, montant, quoi: « a payé » | « a reçu » | « impayé » | texte de l'incident}]}], les plus récents d'abord. */
  M.titulairesDuCompte = (numero, banque = null, connus = M.comptesRappro()) => {
    const n = serrer(numero), G = new Map(); if (n.length < 8) return [];
    const noter = (iban, nom, copro, cabinet, quoi, date, montant) => {
      if (!iban.includes(n)) return;
      const t = G.get(iban) || { iban, nom: "", vers: new Map() }, k = `${copro || (cabinet ? "cabinet" : "")}|${quoi}`, v = t.vers.get(k) || { copro, cabinet: !!cabinet, n: 0, date: "", montant: 0, quoi };
      v.n++; if (!v.date || date > v.date) Object.assign(v, { date, montant });
      if (nom && (!t.nom || date >= (t.le || ""))) Object.assign(t, { nom: U.compacter(nom), le: date });
      t.vers.set(k, v); G.set(iban, t);
    };
    if (banque) banque.forEach((b, k) => { const c = connus.get(k) || {}; for (const l of b.virements || []) if (l.iban_tiers) noter(compact(l.iban_tiers), l.tiers, c.copro || "", c.cabinet, l.sens === "debit" ? "a reçu" : "a payé", l.date || l.valeur || "", Number(l.montant || 0)); });
    for (const i of S.db.impayes || []) if (i.iban_debiteur) noter(compact(i.iban_debiteur), i.debiteur, i.copro || "", false, "impayé", i.date_impaye || "", Number(i.montant || 0));
    for (const i of S.db.incidents_bq || []) if (i.iban_contrepartie) noter(compact(i.iban_contrepartie), i.contrepartie, i.copro || "", false, i.type || "incident", i.date || "", Number(i.montant || 0));
    return [...G.values()].map((t) => ({ iban: t.iban, nom: t.nom, vers: [...t.vers.values()].sort((a, b) => b.date.localeCompare(a.date)) })).sort((a, b) => b.vers[0].date.localeCompare(a.vers[0].date)).slice(0, 10);
  };
})(globalThis.K = globalThis.K || {});
