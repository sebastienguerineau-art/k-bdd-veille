/* États datés (vente d'un lot) : demande du notaire avec la date de signature prévue, date à laquelle préparer l'état daté
   (un délai avant la signature, réglable), suivi jusqu'à l'envoi au notaire, rappels dans Ma journée et le calendrier.
   Données : S.db.etats_dates = [{id, copro, lots, vendeur, notaire, notaire_mail, date_signature, recu_le, note, envoye_le, cree_le}].
   Fonctions pures, testées (tests/etats-dates.test.js). */
(function (K) {
  "use strict";
  const U = K.U, S = K.S, M = K.M;

  M.ETAT_DATE_DELAI_DEFAUT = 15; // jours avant la signature pour préparer l'état daté
  M.ETAT_DATE_PREVENIR = 7;      // rappel « bientôt » : jours avant la date de préparation
  M.delaiEtatDate = () => { const v = S.param("etat_date_delai"), n = v === "" || v === null || v === undefined ? NaN : Number(v); return Number.isFinite(n) && n >= 0 && n <= 120 ? Math.round(n) : M.ETAT_DATE_DELAI_DEFAUT; };
  const jours = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const ecart = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);
  const liste = () => (S.db.etats_dates = S.db.etats_dates || []);
  M.etatsDates = () => liste();

  /** Date à laquelle préparer l'état daté : signature − délai, jamais avant la réception de la demande. */
  M.echeanceEtatDate = (e, delai = M.delaiEtatDate()) => {
    if (!e.date_signature) return "";
    const d = jours(e.date_signature, -delai);
    return e.recu_le && d < e.recu_le ? e.recu_le : d;
  };
  /** Statut : envoye | signature_passee (vente passée sans envoi noté) | en_retard | a_faire (date de préparation dans les 7 jours) | a_venir. */
  M.statutEtatDate = (e, aujourdhui = U.aujourdhui(), delai = M.delaiEtatDate()) => {
    if (e.envoye_le) return "envoye";
    if (e.date_signature && e.date_signature < aujourdhui) return "signature_passee";
    const ech = M.echeanceEtatDate(e, delai);
    if (ech && ech < aujourdhui) return "en_retard";
    if (ech && ecart(ech, aujourdhui) <= M.ETAT_DATE_PREVENIR) return "a_faire";
    return "a_venir";
  };
  M.STATUTS_ETAT_DATE = { en_retard: "en retard", a_faire: "à préparer", a_venir: "à venir", signature_passee: "signature passée", envoye: "envoyé" };

  /** Contrôle d'une saisie : liste des erreurs (vide si correcte). */
  M.erreursEtatDate = (d) => {
    const err = [];
    if (!d.copro || !S.copro(d.copro)) err.push("copro à choisir dans la liste");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date_signature || "")) err.push("date de signature à renseigner");
    if (d.notaire_mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.notaire_mail)) err.push("adresse mail du notaire invalide");
    return err;
  };
  const champs = (d) => ({ copro: String(d.copro || "").trim(), lots: U.compacter(d.lots || ""), vendeur: U.compacter(d.vendeur || ""), notaire: U.compacter(d.notaire || ""),
    notaire_mail: String(d.notaire_mail || "").trim(), date_signature: d.date_signature || "", recu_le: d.recu_le || "", note: String(d.note || "").trim(), mail: d.mail || null });
  M.ajouterEtatDate = (d) => {
    const x = champs(d), err = M.erreursEtatDate(x);
    if (err.length) throw new Error(`État daté non enregistré : ${err.join(", ")}.`);
    const e = { id: `ED${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, ...x, recu_le: x.recu_le || U.aujourdhui(), envoye_le: "", cree_le: U.aujourdhui() };
    liste().push(e);
    return e;
  };
  M.majEtatDate = (id, d) => {
    const e = liste().find((x) => x.id === id);
    if (!e) throw new Error("État daté introuvable.");
    const x = { ...e, ...champs({ ...e, ...d }) }, err = M.erreursEtatDate(x);
    if (err.length) throw new Error(`Modification non enregistrée : ${err.join(", ")}.`);
    if ("envoye_le" in d) x.envoye_le = d.envoye_le || "";
    Object.assign(e, x);
    return e;
  };
  M.supprimerEtatDate = (id) => { S.db.etats_dates = liste().filter((x) => x.id !== id); };

  /** États datés avec copro, échéance, statut et jours restants, triés par date de préparation. */
  M.suiviEtatsDates = (aujourdhui = U.aujourdhui(), dans = () => true) => liste().filter(dans).map((e) => {
    const echeance = M.echeanceEtatDate(e), statut = M.statutEtatDate(e, aujourdhui);
    return { e, c: S.copro(e.copro), echeance, statut, jours: echeance ? ecart(echeance, aujourdhui) : null, jours_signature: e.date_signature ? ecart(e.date_signature, aujourdhui) : null };
  }).sort((a, b) => (a.statut === "envoye") - (b.statut === "envoye") || (a.echeance || "9").localeCompare(b.echeance || "9") || a.e.copro.localeCompare(b.e.copro));

  /** Rappels Ma journée : états datés en retard, à préparer dans les 7 jours, ou dont la signature est passée sans envoi noté. */
  M.rappelsEtatsDates = (aujourdhui = U.aujourdhui(), dans = () => true) => M.suiviEtatsDates(aujourdhui, dans)
    .filter((x) => ["en_retard", "a_faire", "signature_passee"].includes(x.statut)).map((x) => {
      const qui = `${x.e.copro}${x.e.lots ? ` lot ${x.e.lots}` : ""}${x.e.vendeur ? ` (${x.e.vendeur})` : ""}`;
      const sig = `signature le ${U.jjmmaaaa(x.e.date_signature)}${x.e.notaire ? ` chez ${x.e.notaire}` : ""}`;
      if (x.statut === "signature_passee") return { niveau: "attention", x, titre: `État daté ${qui} : signature passée`, detail: `${sig} : envoi au notaire non noté` };
      if (x.statut === "en_retard") return { niveau: "alerte", x, titre: `État daté ${qui} à préparer (en retard)`, detail: `prévu pour le ${U.jjmmaaaa(x.echeance)} · ${sig}` };
      return { niveau: x.jours <= 2 ? "alerte" : "attention", x, titre: `État daté ${qui} à préparer ${x.jours <= 0 ? "aujourd'hui" : `d'ici le ${U.jjmmaaaa(x.echeance)}`}`, detail: sig };
    });

  // ------------------------------------------------------------------ mail du notaire (.eml) : lecture, pré-remplissage, réponse
  const decodeur = (cs) => { try { return new TextDecoder(String(cs || "utf-8").toLowerCase().replace(/^(latin-?1|iso8859-1)$/, "iso-8859-1")); } catch (e) { return new TextDecoder("utf-8"); } };
  const octetsBinaires = (t) => Uint8Array.from(String(t), (c) => c.charCodeAt(0) & 255);
  const base64 = (t) => { try { return octetsBinaires(atob(String(t).replace(/[^A-Za-z0-9+/=]/g, ""))); } catch (e) { return new Uint8Array(0); } };
  const qp = (t, entete = false) => {
    const x = (entete ? String(t).replace(/_/g, " ") : String(t).replace(/=\r?\n/g, ""));
    const o = []; for (let i = 0; i < x.length; i++) { if (x[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(x.substr(i + 1, 2))) { o.push(parseInt(x.substr(i + 1, 2), 16)); i += 2; } else o.push(x.charCodeAt(i) & 255); }
    return Uint8Array.from(o);
  };
  /** En-tête encodé (=?UTF-8?B?…?= / =?iso-8859-1?Q?…?=) en texte. */
  M.decoderEntete = (v) => String(v || "").replace(/\?=\s+=\?/g, "?==?").replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (m, cs, enc, t) => decodeur(cs).decode(/b/i.test(enc) ? base64(t) : qp(t, true)));
  const entetes = (bloc) => {
    const h = {};
    for (const l of String(bloc).replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) { const m = l.match(/^([\w-]+):\s*(.*)$/); if (m && !(m[1].toLowerCase() in h)) h[m[1].toLowerCase()] = m[2]; }
    return h;
  };
  const decouper = (brut) => { const i = brut.search(/\r?\n\r?\n/); return i < 0 ? [brut, ""] : [brut.slice(0, i), brut.slice(i).replace(/^\r?\n\r?\n/, "")]; };
  const texteHtml = (html) => String(html).replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)));
  M.mime = { decodeur, base64, qp, entetes, decouper, octetsBinaires, texteHtml }; // aussi pour la signature des mails (js/signature-mail.js)
  /** Corps texte d'une partie MIME (texte brut de préférence, sinon HTML converti) ; parcourt les parties multiples. */
  const corpsPartie = (h, corps) => {
    const type = (h["content-type"] || "text/plain").toLowerCase(), bord = (h["content-type"] || "").match(/boundary="?([^";]+)"?/i);
    if (/^multipart\//.test(type) && bord) {
      const parties = corps.split(`--${bord[1]}`).slice(1).filter((x) => !/^--/.test(x)).map((x) => { const [eh, c] = decouper(x.replace(/^\r?\n/, "")); return { h: entetes(eh), c }; });
      const lus = parties.map((x) => ({ type: (x.h["content-type"] || "text/plain").toLowerCase(), piece: /attachment/i.test(x.h["content-disposition"] || ""), texte: corpsPartie(x.h, x.c) })).filter((x) => !x.piece && x.texte);
      return (lus.find((x) => /^text\/plain/.test(x.type)) || lus.find((x) => x.texte) || { texte: "" }).texte;
    }
    if (!/^text\//.test(type)) return "";
    const enc = (h["content-transfer-encoding"] || "").toLowerCase(), cs = (type.match(/charset="?([^";\s]+)"?/) || [])[1] || "utf-8";
    const octets = enc === "base64" ? base64(corps) : enc === "quoted-printable" ? qp(corps) : octetsBinaires(corps);
    const t = decodeur(cs).decode(octets);
    return /^text\/html/.test(type) ? texteHtml(t) : t;
  };
  /** Mail .eml (texte brut, lu en « binaire » latin-1) : {de_nom, de_mail, objet, date, message_id, references, corps}. */
  M.lireEml = (brut) => {
    const [eh, corps] = decouper(String(brut));
    const h = entetes(eh);
    if (!h.from && !h.subject) throw new Error("Ce fichier n'est pas un mail (.eml).");
    const de = M.decoderEntete(h.from || ""), mail = (de.match(/<([^>]+)>/) || de.match(/([^\s<>"]+@[^\s<>"]+)/) || [])[1] || "";
    const nom = de.replace(/<[^>]*>/, "").replace(/"/g, "").trim().replace(/^[^\s@]+@[^\s@]+$/, "");
    const d = h.date ? new Date(h.date) : null;
    return { de_nom: nom, de_mail: mail, objet: M.decoderEntete(h.subject || "").trim(), date: d && !isNaN(d) ? d.toISOString().slice(0, 10) : "",
      message_id: (h["message-id"] || "").trim(), references: (h.references || "").trim(), corps: corpsPartie(h, corps).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim() };
  };
  const MOIS_FR = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
  const sansAccent = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "");
  /** Dates d'un texte (jj/mm/aaaa, jj.mm.aa, « 15 janvier 2027 ») avec leur position. */
  const datesTexte = (t) => {
    const res = [], x = sansAccent(t).toLowerCase();
    for (const m of x.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/g)) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; res.push({ iso: `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, i: m.index }); }
    for (const m of x.matchAll(new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MOIS_FR.join("|")})\\s+(\\d{4})\\b`, "g"))) res.push({ iso: `${m[3]}-${String(MOIS_FR.indexOf(m[2]) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`, i: m.index });
    return res.filter((d) => !isNaN(Date.parse(`${d.iso}T12:00:00Z`))).sort((a, b) => a.i - b.i);
  };
  /** Pré-remplissage d'un état daté depuis le mail du notaire : copro (n° ou nom), lots, vendeur, date de signature, notaire. À vérifier. */
  M.analyserDemandeEtatDate = (mail, copros = S.copros()) => {
    const texte = `${mail.objet}\n${mail.corps}`, norm = sansAccent(texte).toUpperCase();
    // copro : n° à 4 chiffres connu, sinon nom de copro présent dans le texte (le plus long)
    const nums = [...texte.matchAll(/\b(\d{4})\b/g)].map((m) => m[1]);
    let copro = copros.find((c) => nums.includes(c.numero));
    if (!copro) { // nom : tous ses mots significatifs présents dans le mail (sans articles, « résidence », « fictif »…) ; le nom le plus long l'emporte
      const VIDES = new Set(["LE", "LA", "LES", "DU", "DE", "DES", "D", "L", "ET", "AU", "AUX", "SDC", "RESIDENCE", "RES", "IMMEUBLE", "COPROPRIETE", "FICTIF"]);
      const motsTexte = new Set(norm.split(/[^A-Z0-9]+/));
      const sig = (c) => sansAccent(c.nom || "").toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length >= 3 && !VIDES.has(w));
      copro = copros.map((c) => ({ c, m: sig(c) })).filter((x) => x.m.length && x.m.some((w) => w.length >= 4) && x.m.every((w) => motsTexte.has(w)))
        .sort((a, b) => b.m.join("").length - a.m.join("").length).map((x) => x.c)[0];
    }
    const lots = (texte.match(/\blots?\s*(?:n[°o]s?\.?\s*)?:?\s*((?:\d+[A-Z]?(?:\s*(?:,|et|&|\/|-)\s*)?)+)/i) || [])[1] || "";
    const vendeur = ((texte.match(/\b(?:[Vv]endeu(?:r|rs|se|ses)|[Cc][ée]dants?)\s*:?\s*(?:M\.|Mme|Monsieur|Madame|Mr|Mlle|les consorts|la soci[ée]t[ée])?\s*([A-ZÀ-Ý][A-Za-zÀ-ÿ' -]{2,60}?)(?:\s*[,;.\n(]|\s+(?:et|au profit|à|a)\b|$)/) || [])[1] || "").trim()
      // repli : objet « Vente VENDEUR / ACQUÉREUR » (ou « VENDEUR - ACQUÉREUR »)
      || ((mail.objet.match(/\bvente\s*:?\s*([A-ZÀ-Ý][A-ZÀ-Ý' -]{1,40}?)\s*(?:\/|-|à)\s*[A-ZÀ-Ý]/i) || [])[1] || "").trim();
    // date de signature : date future la plus proche des mots « signature », « réitération », « acte authentique », « vente »
    const ds = datesTexte(texte).filter((d) => d.iso >= (mail.date || "2000-01-01")), cles = [...sansAccent(texte).toLowerCase().matchAll(/signature|reiteration|acte authentique|signer|vente/g)].map((m) => m.index);
    const proche = (d) => Math.min(...cles.map((i) => Math.abs(i - d.i)), 1e9);
    const sig = ds.length ? ds.slice().sort((a, b) => proche(a) - proche(b))[0] : null;
    return { copro: copro ? copro.numero : "", lots: U.compacter(lots).replace(/\s*(,|et|&)\s*$/, ""), vendeur, date_signature: sig && proche(sig) < 200 ? sig.iso : "",
      notaire: mail.de_nom, notaire_mail: mail.de_mail, recu_le: mail.date || U.aujourdhui(),
      mail: { objet: mail.objet, de: mail.de_mail, date: mail.date, message_id: mail.message_id, references: mail.references } };
  };
  M.REPONSE_ETAT_DATE_DEFAUT = "Maître,\n\nNous accusons réception de votre demande d'état daté concernant {objet_vente}.\n\nCompte tenu de la signature prévue le {date_signature}, nous vous ferons parvenir l'état daté au plus tard le {date_envoi}.\n\nNous restons à votre disposition pour tout complément.";
  /** Réponse au notaire (accusé de réception) : {a, objet, corps, entetes} ; texte modifiable dans Paramètres (variables entre accolades). */
  M.reponseEtatDate = (e) => {
    const c = S.copro(e.copro), objetVente = [e.lots ? `le${/[,&]|\bet\b/.test(e.lots) ? "s lots" : " lot"} ${e.lots}` : "la vente", c ? `de la copropriété ${c.nom}${c.adresse ? ` (${c.adresse}${c.ville ? `, ${c.ville}` : ""})` : ""}` : "", e.vendeur ? `(vendeur : ${e.vendeur})` : ""].filter(Boolean).join(" ");
    const val = { objet_vente: objetVente, date_signature: U.jjmmaaaa(e.date_signature), date_envoi: U.jjmmaaaa(M.echeanceEtatDate(e)), copro: c ? `${c.numero} ${c.nom}` : e.copro, lots: e.lots || "", vendeur: e.vendeur || "", notaire: e.notaire || "" };
    const corps = String(S.param("reponse_etat_date") || M.REPONSE_ETAT_DATE_DEFAUT).replace(/\{(\w+)\}/g, (x, k) => (k in val ? val[k] : x));
    const m = e.mail || {};
    return { a: e.notaire_mail || "", objet: m.objet ? `RE: ${m.objet.replace(/^(RE|TR|FW|FWD)\s*:\s*/i, "")}` : `État daté - ${c ? `${c.numero} ${c.nom}` : e.copro}${e.lots ? ` - lot ${e.lots}` : ""}`,
      corps, entetes: m.message_id ? { "In-Reply-To": m.message_id, References: `${m.references ? `${m.references} ` : ""}${m.message_id}` } : {} };
  };

  /** Événements du calendrier : date de préparation et date de signature des états datés non envoyés. */
  M.evenementsEtatsDates = (aujourdhui = U.aujourdhui(), dans = () => true) => M.suiviEtatsDates(aujourdhui, dans).flatMap((x) => {
    const base = { copro: x.e.copro, nom: x.c ? x.c.nom : "", comptable: x.c ? x.c.comptable || "" : "", lien: "#/etats-dates" }, qui = `${x.e.lots ? `lot ${x.e.lots}` : ""}${x.e.vendeur ? ` ${x.e.vendeur}` : ""}`.trim();
    const fait = x.statut === "envoye";
    return [
      ...(x.echeance ? [{ ...base, date: x.echeance, type: "etat_date", titre: "État daté à préparer", detail: `${qui ? `${qui} · ` : ""}signature le ${U.jjmmaaaa(x.e.date_signature)}`, statut: fait ? "faite" : x.echeance < aujourdhui ? "a_faire" : "a_venir" }] : []),
      { ...base, date: x.e.date_signature, type: "etat_date", titre: "Signature de la vente", detail: `${qui ? `${qui} · ` : ""}${x.e.notaire || "notaire"}`, statut: fait ? "faite" : x.e.date_signature < aujourdhui ? "passee" : "a_venir" },
    ];
  });
})(globalThis.K = globalThis.K || {});
