/* N° de compteur EDF (PDL ou RAE, PCE pour le gaz : 14 chiffres) arrondis par Excel.
   Un export des factures ouvert puis enregistré dans Excel perd la fin de ces n° : « 30001234567890 » devient « 3,00012E+13 », un arrondi
   commun à des dizaines de compteurs d'immeubles différents. Un n° arrondi n'identifie donc rien à lui seul : il est complété d'après le compte
   de facturation (intact dans le fichier) et les n° déjà connus de ce compte (factures, synthèses EDF, contrats ICS). À défaut, le compteur garde
   un n° provisoire propre à son compte (« 3.00012E+13@310000001 »), à compléter à la main ou par un export complet : le fichier d'EDF tel quel,
   ou enregistré par Excel en classeur .xlsx (la cellule garde le n° entier ; seul l'enregistrement en CSV écrit l'arrondi affiché). */
(function (K) {
  "use strict";
  const U = K.U, S = K.S, M = K.M;
  const { sansZeros, pdlAbime } = U;
  /** Ce que l'export dit du site : nom, adresse, segment, offre, code FTA, tarif d'acheminement, compteur (rangés une fois par n° de compteur). */
  const SITE = ["s", "a", "seg", "of", "fta", "ta", "cpt"];

  /** Les 6 premiers chiffres gardés par Excel, à partir d'un n° complet, arrondi ou provisoire ; "" si ce n'est pas un nombre. */
  const arrondi = (r) => { const n = Number(String(r || "").split("@")[0].replace(",", ".")); return Number.isFinite(n) && n > 0 ? n.toPrecision(6) : ""; };
  const provisoire = (r, compte) => `${arrondi(r).toUpperCase()}@${sansZeros(compte)}`;
  const energie = (e) => (e === "G" ? "G" : "E");

  /** N° de compteur à afficher : jamais l'arrondi d'Excel. */
  M.libellePdl = (r) => (pdlAbime(r) ? "n° à compléter" : String(r || ""));
  /** Début de message : « PDL 30001234567890 », ou « Compteur au n° incomplet ». */
  M.nomPdl = (r) => (pdlAbime(r) ? "Compteur au n° incomplet" : `PDL ${r || ""}`);
  /** Premiers chiffres sûrs d'un n° arrondi (« 3.00012E+13 » : entre 30001150000000 et 30001250000000 → « 30001 »). */
  M.debutPdl = (r) => {
    const m = arrondi(r).match(/^(\d)\.(\d{5})e\+(\d+)$/);
    if (!m) return "";
    const n = Number(m[1] + m[2]), pas = 10 ** (Number(m[3]) - 6), [bas, haut] = [(n * 10 - 5) * pas, (n * 10 + 5) * pas - 1].map((x) => String(x).padStart(14, "0"));
    let i = 0;
    while (i < bas.length && bas[i] === haut[i]) i++;
    return bas.slice(0, i);
  };

  /** N° complets connus, rangés par « compte|énergie|arrondi » : lignes de factures, synthèses EDF, contrats ICS, comptes rattachés et n° saisis à la main. */
  const pdlConnus = (...factures) => {
    const res = new Map();
    const noter = (compte, r, e) => {
      if (!r || pdlAbime(r)) return;
      const a = arrondi(r), z = sansZeros(compte);
      if (!a || !z) return;
      const cle = `${z}|${energie(e)}|${a}`;
      if (!res.has(cle)) res.set(cle, new Set());
      res.get(cle).add(r);
    };
    for (const l of factures) for (const x of l) noter(x.c, x.r, x.e);
    const syntheses = Object.entries(S.db.edf_conso || {}).filter(([a]) => (S.db.edf_agreges || {})[a] !== "factures EDF").map(([, l]) => l); // les autres années sont calculées d'après ces mêmes factures
    for (const l of [...syntheses, ...Object.values(S.db.edf_periodes || {}).map((p) => p.lignes)]) for (const x of l || []) noter(x.compte_facturation, x.rae, "E");
    for (const x of (S.db.contrats_ics || {}).liste || []) noter(x.contrat, x.pdl, x.energie === "Gaz" ? "G" : "E");
    for (const k of S.db.edf_comptes || []) for (const r of [k.pdl_ics, ...(k.pdl_saisis || [])]) noter(k.compte, r, k.energie === "Gaz" ? "G" : "E");
    return res;
  };

  /** Réunit les factures de la base et celles d'un export, sans rien écrire : n° arrondis complétés, et une seule ligne par facture et par compteur
      (l'export passé par Excel redonne les mêmes factures avec un n° arrondi, parfois un compte sans son zéro de tête : elles étaient comptées deux fois).
      Renvoie {lignes, neuves (absentes de la base), traduction : « compte|arrondi » → n° complet ou provisoire}. */
  M.reunirFacturesEdf = (base, nouvelles = []) => {
    const connus = pdlConnus(base, nouvelles), traduction = new Map();
    const sites = new Map(); // dernière facture de chaque n° complet : son site et son contrat
    for (const l of [base, nouvelles]) for (const x of l) if (x.r && !pdlAbime(x.r)) { const s = sites.get(x.r); if (!s || x.df >= s.df) sites.set(x.r, x); }
    const memeLigne = (x) => `${sansZeros(x.n)}|${x.du}|${x.au}|${sansZeros(x.c)}|${x.k}|${x.t}`;
    let parLigne = null;
    /** Plusieurs compteurs d'un même compte ont le même arrondi : la même ligne de facture déjà connue, sinon le même site. */
    const departager = (x, candidats) => {
      if (!parLigne) { parLigne = new Map(); for (const l of [base, nouvelles]) for (const y of l) if (!pdlAbime(y.r)) parLigne.set(memeLigne(y), y.r); }
      const deja = parLigne.get(memeLigne(x));
      if (deja && candidats.includes(deja)) return deja;
      const nom = (y) => U.normaliser(`${(y || {}).s || ""} ${(y || {}).a || ""}`), ici = nom(x), meme = ici ? candidats.filter((r) => nom(sites.get(r)) === ici) : [];
      if (meme.length === 1) return meme[0];
      const saisis = candidats.filter((r) => S.db.edf_comptes.some((k) => sansZeros(k.compte) === sansZeros(x.c) && (k.pdl_saisis || []).includes(r)));
      return saisis.length === 1 ? saisis[0] : "";
    };
    /** rang : la ligne au n° complet passe avant celle au n° arrondi, et l'export avant la base. */
    const lire = (x, neuve) => {
      if (!pdlAbime(x.r)) return { x, neuve, rang: neuve ? 0 : 1 };
      const z = sansZeros(x.c), a = arrondi(x.r), liste = [...(connus.get(`${z}|${energie(x.e)}|${a}`) || [])];
      const sitePropre = neuve || String(x.r).includes("@"); // dans la base, le site d'un n° arrondi est celui d'un autre immeuble (un seul site par n°)
      const y = { ...x, r: (liste.length < 2 ? liste[0] : departager(sitePropre ? x : { ...x, s: "", a: "" }, liste)) || provisoire(x.r, z) };
      if (!sitePropre) { const s = sites.get(y.r) || {}; for (const k of SITE) y[k] = s[k] || ""; }
      traduction.set(`${z}|${a}`, y.r);
      return { x: y, neuve, rang: neuve ? 2 : 3 };
    };
    const groupes = new Map();
    for (const [l, neuve] of [[base, false], [nouvelles, true]]) for (const x0 of l) {
      const y = lire(x0, neuve), x = y.x, cle = `${sansZeros(x.n)}|${x.r}|${x.du}|${x.au}|${sansZeros(x.c)}`, g = groupes.get(cle);
      if (g) g.push(y); else groupes.set(cle, [y]);
    }
    const lignes = [], neuves = [];
    for (const g of groupes.values()) {
      const rang = Math.min(...g.map((y) => y.rang)), vus = new Set(), ajoutee = g.every((y) => y.neuve);
      for (const y of g) {
        const montants = `${y.x.k}|${y.x.t}`;
        if (y.rang !== rang || vus.has(montants)) continue; // même facture, même compteur, même période : lue deux fois
        vus.add(montants); lignes.push(y.x);
        if (ajoutee) neuves.push(y.x);
      }
    }
    return { lignes, neuves, traduction };
  };

  /** Endroits d'une copro où un n° de compteur est choisi : sous-compteurs, process photovoltaïque et bornes. [[objet, champ]] */
  const choixPdl = (c) => [...((c || {}).sous_compteurs || []).map((x) => [x, "pdl"]), ...((c || {}).process || []).flatMap((p) => [[p, "pdl_conso"], ...(p.comptes || []).map((x) => [x, "pdl"])])];
  /** Remplace un n° de compteur dans les réglages d'une copro (clé de répartition, compte de charge, choix ci-dessus), sans écraser ceux du nouveau n°. */
  const remplacerPdl = (numero, ancien, nouveaux) => {
    const o = (S.db.operat || {})[numero] || {};
    for (const champ of ["cle_pdl", "compte_pdl"]) {
      if (!o[champ] || o[champ][ancien] === undefined) continue;
      for (const r of nouveaux) if (!o[champ][r]) o[champ][r] = o[champ][ancien];
      delete o[champ][ancien];
    }
    if (nouveaux.length === 1) for (const [x, champ] of choixPdl(S.copro(numero))) if (x[champ] === ancien) x[champ] = nouveaux[0];
  };
  /** Réglages rangés sous un n° arrondi ou provisoire : repris sous le n° complété. */
  M.reprendreReglagesPdl = (traduction) => {
    if (!traduction.size) return;
    const comptes = {};
    for (const k of S.db.edf_comptes || []) (comptes[k.copro] = comptes[k.copro] || []).push(sansZeros(k.compte));
    for (const numero of new Set([...Object.keys(S.db.operat || {}), ...Object.keys(S.db.copros || {})])) {
      const o = (S.db.operat || {})[numero] || {};
      for (const ancien of new Set([...Object.keys(o.cle_pdl || {}), ...Object.keys(o.compte_pdl || {}), ...choixPdl(S.copro(numero)).map(([x, champ]) => x[champ])].filter(pdlAbime))) {
        const z = String(ancien).split("@")[1], a = arrondi(ancien); // provisoire : un seul compte ; arrondi brut : l'un des comptes de la copro
        const l = [...new Set((z ? [z] : comptes[numero] || []).map((c) => traduction.get(`${c}|${a}`)).filter((r) => r && r !== ancien))];
        if (l.length) remplacerPdl(numero, ancien, l);
      }
    }
  };
  /** N° saisi à la main puis démenti (par l'utilisateur, ou par un export au n° complet) : factures et réglages reprennent le n° provisoire du compte. */
  M.lignesSansPdlSaisi = (lignes, compte, saisi) => {
    const z = sansZeros(compte);
    for (const k of S.db.edf_comptes) if (sansZeros(k.compte) === z && k.pdl_saisis) { k.pdl_saisis = k.pdl_saisis.filter((r) => r !== saisi); remplacerPdl(k.copro, saisi, [provisoire(saisi, z)]); }
    return lignes.map((x) => (x.r === saisi && sansZeros(x.c) === z ? { ...x, r: provisoire(saisi, z) } : x));
  };
  /** N° saisis à la main que l'export contredit : il donne pour ce compte un autre n° complet, de mêmes premiers chiffres. [{compte, saisi}] */
  M.pdlSaisisDementis = (nouvelles) => {
    const saisis = S.db.edf_comptes.filter((k) => (k.pdl_saisis || []).length);
    if (!saisis.length) return [];
    const lus = {};
    for (const x of nouvelles) if (x.r && !pdlAbime(x.r)) (lus[sansZeros(x.c)] = lus[sansZeros(x.c)] || new Set()).add(x.r);
    return saisis.flatMap((k) => { const l = [...(lus[sansZeros(k.compte)] || [])]; return k.pdl_saisis.filter((r) => !l.includes(r) && l.some((y) => arrondi(y) === arrondi(r))).map((saisi) => ({ compte: k.compte, saisi })); });
  };
  /** Un n° saisi à la main peut-il compléter ce n° arrondi ? Renvoie le n° à 14 chiffres, ou lève l'erreur à afficher. */
  M.verifierPdlSaisi = (ancien, saisi) => {
    const r = String(saisi || "").replace(/\D/g, "");
    if (r.length !== 14) throw new Error(`Un n° de compteur EDF a 14 chiffres (${r.length} saisi${r.length > 1 ? "s" : ""}).`);
    if (arrondi(r) !== arrondi(ancien)) throw new Error(`Ce n'est pas le n° de ce compteur : dans l'export EDF, il commence par ${M.debutPdl(ancien)}.`);
    return r;
  };
})(globalThis.K = globalThis.K || {});
