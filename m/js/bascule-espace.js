/* Passage d'un espace à l'autre (Syndic ⇄ Gérance), le même sur le PC et sur le téléphone : « la goutte », choisie en décembre 2026.
   Le nouvel espace s'étale depuis le logo comme un liquide, en 0,7 s, bordé de sa couleur (--logo-barre : ciel côté Syndic, jaune côté Gérance).
   L'ancien écran est une photo prise par le navigateur (document.startViewTransition) ; le nouveau, déjà à jour dessous, est découvert par un contour animé.
   Sans cette fonction dans le navigateur, ou si l'appareil demande moins d'animations, le changement est immédiat, comme avant.
   K.bascule.image / images : dessin du contour (calcul pur, tests/bascule-espace.test.js). K.bascule.passer : change d'espace en jouant la transition. */
(function (K) {
  "use strict";
  const B = (K.bascule = {});
  B.DUREE = 700; // ms
  B.ATTENTE = 350; // ms au plus avant de lancer la goutte, même si la page n'a pas fini de se remplir
  const TOUR = Math.PI * 2, POINTS = 84, IMAGES = 30;
  /** Gouttes projetées devant le bord : angle (radians, depuis l'horizontale vers le bas), éloignement, grosseur. */
  const GOUTTES = [[0.12, 1.05, 0.75], [0.34, 1.7, 1.1], [0.58, 0.95, 0.6], [0.8, 1.5, 0.95], [1.02, 1.1, 0.7]];

  const borne = (x) => Math.min(1, Math.max(0, x)), n1 = (x) => Math.round(x * 10) / 10;
  const inout = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
  /** Contour fermé et arrondi : une courbe par point, d'un milieu au suivant (même nombre de courbes à chaque image, pour que le navigateur les enchaîne). */
  const contour = (p) => {
    const milieu = (a, b) => `${n1((a[0] + b[0]) / 2)} ${n1((a[1] + b[1]) / 2)}`;
    return `M${milieu(p[p.length - 1], p[0])}${p.map((q, i) => `Q${n1(q[0])} ${n1(q[1])} ${milieu(q, p[(i + 1) % p.length])}`).join("")}Z`;
  };
  const rond = (x, y, r, n = 8) => contour(Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TOUR) * r, y + Math.sin((i / n) * TOUR) * r]));

  /** Dessin à l'instant t (0 au clic, 1 à la fin), pour un écran de L × H pixels et un logo centré en (cx, cy) :
      page = zone où le nouvel espace est visible ; couleur = son liseré et les gouttes ; blanc = reflet fin entre les deux. */
  B.image = ({ L, H, cx, cy }, t) => {
    const loin = Math.hypot(Math.max(cx, L - cx), Math.max(cy, H - cy)) * 1.04, axe = Math.atan2(H - cy, L - cx), epais = Math.min(30, Math.hypot(L, H) * 0.0132);
    const r = loin * (0.18 * t + 0.82 * inout(t ** 0.84)), a = 0.17 * (1 - t) ** 0.75; // rayon ; ondulation, qui s'éteint : le contour final est un cercle qui couvre tout l'écran
    const bord = epais * Math.sin(Math.PI * Math.min(1, t * 0.88 + 0.08)) ** 0.6;
    const front = (o) => r * (1 + a * (0.4 * Math.sin(3 * o + 4.2 * t) + 0.3 * Math.sin(6 * o - 7 * t + 0.6) + 0.16 * Math.sin(11 * o + 9 * t) + 0.4 * Math.cos(2 * (o - axe))));
    const points = (part, sens = 1) => Array.from({ length: POINTS }, (_, i) => {
      const o = (sens * i * TOUR) / POINTS, d = Math.max(0, front(o) + (part < 0 ? part : bord * part * (1 + 0.55 * Math.sin(4 * o - 6 * t + 1.1))));
      return [cx + Math.cos(o) * d, cy + Math.sin(o) * d];
    });
    const dedans = contour(points(-1, -1)); // bord intérieur, parcouru à l'envers : il évide l'anneau, 1 px sous la page pour qu'aucun filet de l'ancien écran ne passe
    const gouttes = GOUTTES.map(([o, avance, gros], i) => {
      const d = front(o) + bord * (2.1 + 2.6 * avance * Math.sin(Math.PI * borne(t * 1.25)));
      return rond(cx + Math.cos(o) * d, cy + Math.sin(o) * d, Math.max(0.01, bord * gros * Math.sin(Math.PI * borne(t * 1.15 - 0.04 * i))));
    }).join("");
    return { page: contour(points(0)), couleur: contour(points(1)) + gouttes + dedans, blanc: contour(points(0.26)) + dedans };
  };
  /** Toutes les images de la transition, une liste par calque. */
  B.images = (ecran) => {
    const s = { page: [], couleur: [], blanc: [] };
    for (let i = 0; i <= IMAGES; i++) { const m = B.image(ecran, i / IMAGES); for (const k of Object.keys(s)) s[k].push(`path("${m[k]}")`); }
    return s;
  };

  if (typeof document === "undefined") return; // tests : seul le dessin sert

  // la goutte répond à un geste fait dans la page (logo, recherche, lien, clavier) : pas au glissement « retour » de l'iPhone, déjà animé, ni à une autre fenêtre
  let geste = -1e9, logoLe = -1e9, encours = null;
  B.geste = () => { geste = performance.now(); };
  for (const type of ["click", "keydown"]) document.addEventListener(type, B.geste, { capture: true, passive: true });
  /** Vrai si le logo vient déjà d'être touché : un double-clic ne fait changer d'espace qu'une fois. */
  B.dejaTouche = () => { const t = performance.now(), deja = t - logoLe < 600; if (!deja) logoLe = t; return deja; };
  const immobile = () => !document.startViewTransition || document.hidden || performance.now() - geste > 900 || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* Règles posées le temps de la transition : ni fondu ni mélange ; deux calques de couleur au-dessus des deux écrans, tout étant masqué tant que le contour n'est pas lancé. */
  const REGLES = `::view-transition-group(root), ::view-transition-image-pair(root), ::view-transition-old(root), ::view-transition-new(root) { animation: none; mix-blend-mode: normal; }
    ::view-transition-group(goutte-couleur), ::view-transition-group(goutte-blanc) { animation: none; width: 100%; height: 100%; transform: none; }
    ::view-transition-new(root), ::view-transition-group(goutte-couleur), ::view-transition-group(goutte-blanc) { clip-path: path("M0 0Z"); }
    ::view-transition-group(goutte-couleur) { background: var(--logo-barre, #9dc8e7); } ::view-transition-group(goutte-blanc) { background: #fff; }`;

  /** Affiche l'autre espace en jouant la goutte. logo : élément d'où elle part ; rendre : affiche la page demandée (promesse acceptée). */
  B.passer = (logo, rendre) => {
    if (immobile()) return rendre();
    if (encours) encours();
    const racine = document.documentElement, r = logo ? logo.getBoundingClientRect() : { left: 0, top: 0, width: 120, height: 60 };
    // au doigt, la zone photographiée comprend aussi les barres de Safari : la goutte couvre alors tout l'écran de l'appareil
    const doigt = window.matchMedia && matchMedia("(pointer: coarse)").matches;
    const images = B.images({ L: innerWidth, H: doigt ? Math.max(innerHeight, screen.height || 0) : innerHeight, cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
    const regles = document.createElement("style"); regles.textContent = REGLES;
    const calques = ["couleur", "blanc"].map((n) => { const c = document.createElement("i"); c.setAttribute("aria-hidden", "true"); c.style.cssText = `position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;view-transition-name:goutte-${n}`; return c; });
    let fini, vue = null;
    // pendant la transition, le navigateur ne montre que des photos de la page : un clic la termine aussitôt, puis s'applique à la page (un second clic sur le logo est ignoré)
    const zone = logo ? (logo.closest("button") || logo).getBoundingClientRect() : r;
    const clic = (e) => {
      if (!vue || e.target !== racine) return;
      const { clientX: x, clientY: y } = e; e.stopPropagation();
      if (x >= zone.left && x <= zone.right && y >= zone.top && y <= zone.bottom) return;
      vue.skipTransition();
      vue.finished.catch(() => {}).then(() => requestAnimationFrame(() => { const c = document.elementFromPoint(x, y); if (c) c.click(); }));
    };
    const nettoyer = () => { document.removeEventListener("click", clic, true); regles.remove(); calques.forEach((c) => c.remove()); if (encours === nettoyer) encours = null; };
    document.head.append(regles); document.body.append(...calques); document.addEventListener("click", clic, true); encours = nettoyer;
    vue = document.startViewTransition(() => {
      fini = Promise.resolve(rendre());
      return Promise.race([fini.catch(() => {}), new Promise((ok) => setTimeout(ok, B.ATTENTE))]);
    });
    vue.ready.then(() => {
      for (const [calque, liste] of [["new(root)", images.page], ["group(goutte-couleur)", images.couleur], ["group(goutte-blanc)", images.blanc]])
        racine.animate({ clipPath: liste }, { duration: B.DUREE, easing: "linear", fill: "both", pseudoElement: `::view-transition-${calque}` });
    }).catch(() => {}); // transition écourtée ou refusée : la nouvelle page est affichée, sans animation
    vue.finished.catch(() => {}).then(nettoyer);
    return vue.updateCallbackDone.then(() => fini);
  };
})(globalThis.K = globalThis.K || {});
