/* Passage d'un espace à l'autre (Syndic ⇄ Gérance), le même sur le PC et sur le téléphone : « le quai », choisi le 31/12/2026.
   Les deux espaces sont côte à côte, le Syndic à gauche, la Gérance à droite : la page glisse, et le menu glisse avec elle, dans son propre cadre (rien n'apparaît en fondu).
   Le nouvel espace recouvre l'ancien, qui recule d'un tiers. Le logo ne bouge pas : sa barre change de couleur et de mot en glissant elle aussi.
   Une seule loi pour toutes les fenêtres (même durée, même courbe) : page, menu, textes et barre du logo avancent du même pas.
   L'ancien écran est une photo prise par le navigateur (document.startViewTransition) ; le nouveau est déjà à jour et vivant.
   Sans cette fonction dans le navigateur, ou si l'appareil demande moins d'animations, le changement est immédiat, comme avant.
   K.bascule.regles : les règles du passage (calcul pur, tests/bascule-espace.test.js). K.bascule.passer : change d'espace en jouant la transition. */
(function (K) {
  "use strict";
  const B = (K.bascule = {});
  B.DUREE = { pc: 480, tel: 420 }; // ms
  B.ATTENTE = 350; // ms au plus avant de lancer le passage, même si la page n'a pas fini de se remplir
  B.RECUL = 34; // % : l'ancien espace recule d'un tiers pendant que le nouveau le recouvre
  const COURBE = "cubic-bezier(.16, .84, .3, 1)", OMBRE = 55; // px : ombre portée par le nouvel espace sur l'ancien

  /** Un calque par fenêtre du passage. ou : l'élément ; ancien, neuf : ce que font la photo de l'ancien espace et le nouveau (mouvements ci-dessous).
      Menu : même mouvement que la page. Encart du logo, en-tête du téléphone : immobiles, repeints au passage du bord. Barre et textes : l'un pousse l'autre dans son cadre. */
  const CALQUES_PC = [
    { nom: "menu", ou: "#nav", ancien: "recule", neuf: "arrive" },
    { nom: "carte", ou: "#nav .marque", ancien: "recouvre", neuf: "decouvre" },
    { nom: "logo", ou: "#nav .logo-k", ancien: "recouvre", neuf: "decouvre" },
    { nom: "barre", ou: "#nav .logo-barre", ancien: "pousse", neuf: "arrive" },
    { nom: "texte", ou: "#nav .marque .appli", ancien: "pousse", neuf: "arrive" },
  ];
  const CALQUES_TEL = [
    { nom: "tete", ou: ".m-tete", ancien: "recouvre", neuf: "decouvre" },
    { nom: "nom", ou: "#m-espace-nom", ancien: "pousse", neuf: "arrive" },
    { nom: "onglets", ou: ".m-onglets", ancien: "recule-net", neuf: "arrive" }, // barre translucide : l'ancienne est coupée au bord de la nouvelle
  ];
  /** Restent en place, au-dessus de tout : bandeaux du haut (lecture seule, enregistrement refusé, sauvegarde plus récente), messages. */
  const FIXES = [["bandeau", "#lecture-seule"], ["erreur", "#erreur-enregistrement"], ["recente", "#sauvegarde-plus-recente"], ["messages", "#toasts"]];
  /** Enfoncés par le clic, ils reviennent à leur taille comme un ressort. */
  const RESSORT = ["logo", "barre"];

  /** Règles posées le temps du passage. vers : espace d'arrivée ("gerance" arrive par la droite, "syndic" par la gauche) ;
      bord : bord gauche de la page en px (le menu du PC est devant elle), 0 quand elle prend toute la largeur (téléphone, fenêtre étroite). */
  B.regles = ({ vers, bord }) => {
    const s = vers === "gerance" ? 1 : -1, calques = [...(bord ? CALQUES_PC : []), ...CALQUES_TEL], page = `(100% - ${bord}px)`;
    /** Découpe : p % cachés à gauche (cote = 1) ou à droite (cote = -1) ; les ombres du haut et du bas restent. */
    const coupe = (cote, p) => `clip-path: inset(-34px ${cote < 0 ? p : 0}% -34px ${cote > 0 ? p : 0}%)`, va = (x) => `transform: translateX(${x})`, joue = (nom) => `animation: quai-${nom} ${bord ? B.DUREE.pc : B.DUREE.tel}ms ${COURBE} both`;
    return `
    @keyframes quai-page-arrive { from { ${va(`calc(${s} * ${page})`)}; } }
    @keyframes quai-page-recule { to { ${va(`calc(${(-s * B.RECUL) / 100} * ${page})`)}; filter: brightness(.9); } }
    @keyframes quai-arrive { from { ${va(`${100 * s}%`)}; } }
    @keyframes quai-recule { to { ${va(`${-B.RECUL * s}%`)}; filter: brightness(.9); } }
    @keyframes quai-recule-net { from { ${coupe(-s, 0)}; } to { ${va(`${-B.RECUL * s}%`)}; ${coupe(-s, 100 - B.RECUL)}; filter: brightness(.9); } }
    @keyframes quai-pousse { to { ${va(`${-100 * s}%`)}; } }
    @keyframes quai-decouvre { from { ${coupe(s, 100)}; } to { ${coupe(s, 0)}; } }
    @keyframes quai-recouvre { from { ${coupe(-s, 0)}; } to { ${coupe(-s, 100)}; } }
    @keyframes quai-ombre { from { ${va(`calc(${s} * (100vw - ${bord}px))`)}; opacity: 1; } to { ${va("0px")}; opacity: 0; } }

    ${[["ombre", ".quai-ombre"], ...calques.map((c) => [c.nom, c.ou]), ...FIXES].map(([nom, ou]) => `${ou} { view-transition-name: quai-${nom}; }`).join("\n    ")}
    #nav .marque .appli { margin-left: -13px; margin-right: -13px; padding: 0 13px; } #nav .marque-espace::after { opacity: 0; transition: none; } /* textes coupés au bord de l'encart ; « ⇄ » revient ensuite */

    ::view-transition-old(*), ::view-transition-new(*), ${["root", ...[...calques.map((c) => c.nom), ...FIXES.map((f) => f[0])].filter((n) => !RESSORT.includes(n)).map((n) => `quai-${n}`)].map((n) => `::view-transition-group(${n})`).join(", ")} { animation: none; mix-blend-mode: normal; }
    ${RESSORT.map((n) => `::view-transition-group(quai-${n})`).join(", ")} { animation-duration: .45s; animation-timing-function: cubic-bezier(.34, 1.56, .64, 1); }
    ::view-transition-new(root) { clip-path: inset(0 0 0 ${bord}px); ${joue("page-arrive")}; }
    ::view-transition-old(root) { ${joue("page-recule")}; }
    ${calques.map((c) => `::view-transition-new(quai-${c.nom}) { ${joue(c.neuf)}; } ::view-transition-old(quai-${c.nom}) { ${joue(c.ancien)}; }`).join("\n    ")}
    ::view-transition-group(quai-ombre) { ${s > 0 ? `left: ${bord - OMBRE}px` : "left: 100%"}; top: 0; width: ${OMBRE}px; height: 100%; background: linear-gradient(${s > 0 ? 270 : 90}deg, rgba(18, 21, 66, .22), rgba(18, 21, 66, .08) 45%, transparent); ${joue("ombre")}; }
    ${FIXES.map(([nom]) => `::view-transition-old(quai-${nom})`).join(", ")} { display: none; }

    ::view-transition-group(quai-menu), ::view-transition-group(quai-barre), ::view-transition-group(quai-texte), ::view-transition-group(quai-nom) { overflow: clip; }
    ::view-transition-group(quai-menu) { border-radius: 0 21px 21px 0; box-shadow: 8px 0 34px -21px rgba(27, 30, 85, .6); } ::view-transition-new(quai-menu) { box-shadow: 0 0 34px rgba(8, 10, 40, .5); }
    ::view-transition-group(quai-onglets) { backdrop-filter: blur(21px) saturate(1.3); }`;
  };

  if (typeof document === "undefined") return; // tests : seules les règles servent

  // le passage répond à un geste fait dans la page (logo, recherche, lien, clavier) : pas au glissement « retour » de l'iPhone, déjà animé, ni à une autre fenêtre
  let geste = -1e9, logoLe = -1e9, encours = null;
  B.geste = () => { geste = performance.now(); };
  for (const type of ["click", "keydown"]) document.addEventListener(type, B.geste, { capture: true, passive: true });
  /** Vrai si le logo vient déjà d'être touché : un double-clic ne fait changer d'espace qu'une fois. */
  B.dejaTouche = () => { const t = performance.now(), deja = t - logoLe < 600; if (!deja) logoLe = t; return deja; };
  const immobile = () => !document.startViewTransition || document.hidden || performance.now() - geste > 900 || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  /** Affiche l'autre espace en jouant le passage. logo : bouton qui fait changer d'espace ; rendre : affiche la page demandée (promesse acceptée). */
  B.passer = (logo, rendre) => {
    if (immobile()) return rendre();
    if (encours) encours();
    const racine = document.documentElement, menu = document.getElementById("nav"), large = menu ? menu.offsetWidth : 0;
    const bord = large && large < innerWidth / 2 ? large - 21 : 0; // la page passe sous les coins arrondis du menu
    const regles = document.createElement("style"); regles.textContent = B.regles({ vers: racine.dataset.espace === "gerance" ? "syndic" : "gerance", bord });
    const ombre = document.createElement("i"); ombre.className = "quai-ombre"; ombre.setAttribute("aria-hidden", "true"); ombre.style.cssText = "position:fixed;left:0;top:0;z-index:1;width:1px;height:1px;pointer-events:none"; // dessinée par sa règle
    let fini, vue = null;
    // pendant la transition, le navigateur ne montre que des photos de la page : un clic la termine aussitôt, puis s'applique à la page (un second clic sur le logo est ignoré)
    const zone = logo ? (logo.closest("button") || logo).getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0 };
    const clic = (e) => {
      if (!vue || e.target !== racine) return;
      const { clientX: x, clientY: y } = e; e.stopPropagation();
      if (x >= zone.left && x <= zone.right && y >= zone.top && y <= zone.bottom) return;
      vue.skipTransition();
      vue.finished.catch(() => {}).then(() => requestAnimationFrame(() => { const c = document.elementFromPoint(x, y); if (c) c.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 1, clientX: x, clientY: y })); }));
    };
    const nettoyer = () => { document.removeEventListener("click", clic, true); regles.remove(); ombre.remove(); if (encours === nettoyer) encours = null; };
    document.head.append(regles); document.body.append(ombre); document.addEventListener("click", clic, true); encours = nettoyer;
    vue = document.startViewTransition(() => {
      fini = Promise.resolve(rendre());
      return Promise.race([fini.catch(() => {}), new Promise((ok) => setTimeout(ok, B.ATTENTE))]);
    });
    vue.ready.catch(() => {}); // transition écourtée ou refusée : la nouvelle page est affichée, sans animation
    vue.finished.catch(() => {}).then(nettoyer);
    return vue.updateCallbackDone.then(() => fini);
  };
})(globalThis.K = globalThis.K || {});
