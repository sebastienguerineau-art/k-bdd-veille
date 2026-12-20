/* Charte Marée : reflet qui suit le curseur sur les boutons (variables --x / --y lues par css/maree.css) et goutte au clic.
   Rien ne bouge si Windows demande de réduire les animations. */
(function () {
  "use strict";
  const BOUTONS = ".btn, .m-bouton, .mr-envoyer"; // application PC et version mobile
  const calme = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.addEventListener("pointermove", (e) => {
    const b = e.target && e.target.closest && e.target.closest(BOUTONS);
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty("--x", `${Math.round(e.clientX - r.left)}px`);
    b.style.setProperty("--y", `${Math.round(e.clientY - r.top)}px`);
  }, { passive: true });
  document.addEventListener("pointerdown", (e) => {
    const b = e.target && e.target.closest && e.target.closest(BOUTONS);
    if (!b || b.disabled || calme()) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height), g = document.createElement("span");
    g.className = "goutte"; g.setAttribute("aria-hidden", "true");
    g.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.appendChild(g);
    setTimeout(() => g.remove(), 750);
  });
})();
