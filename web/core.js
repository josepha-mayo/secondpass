(function (root) {
  "use strict";
  const total = (items, fn) => items.reduce((n, item) => n + fn(item), 0);
  const sumTarget = items => total(items, p => p.target ? p.mass : 0);
  function score(pieces, selected) {
    const chosen = pieces.filter(p => selected.has(p.id));
    const available = sumTarget(pieces);
    const recovered = sumTarget(chosen);
    const picked = total(chosen, p => p.mass);
    return { available, recovered, picked, residue: Math.max(0, available - recovered),
      nonTarget: Math.max(0, picked - recovered), purity: picked > 0 ? recovered / picked : null,
      count: chosen.length, residueRate: available > 0 ? Math.max(0, available - recovered) / available : null };
  }
  function recommend(pieces, fraction = .2) {
    return [...pieces].sort((a, b) => b.area * b.probability - a.area * a.probability ||
      a.id.localeCompare(b.id)).slice(0, Math.ceil(pieces.length * fraction)).map(p => p.id);
  }
  function compare(standard, assisted) {
    if (standard.residueRate === null || assisted.residueRate === null || standard.residueRate === 0) return null;
    return 100 * (1 - assisted.residueRate / standard.residueRate);
  }
  function shuffle(items, seed) {
    const out = [...items];
    let s = seed >>> 0;
    for (let i = out.length - 1; i > 0; i--) {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      const j = s % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function validateDataset(dataset) {
    return !!dataset && ["demo", "measured"].includes(dataset.kind) && typeof dataset.source === "string" &&
      Array.isArray(dataset.lots) && dataset.lots.length > 0 && dataset.lots.every(lot =>
        typeof lot.id === "string" && typeof lot.name === "string" && Array.isArray(lot.pieces) &&
        lot.pieces.length >= 24 && new Set(lot.pieces.map(p => p.id)).size === lot.pieces.length &&
        lot.pieces.every(p => typeof p.id === "string" && Number.isFinite(p.area) && p.area > 0 &&
          Number.isFinite(p.mass) && p.mass > 0 && Number.isFinite(p.probability) &&
          p.probability >= 0 && p.probability <= 1 && typeof p.target === "boolean"));
  }
  // The timer must not start on a broken image or sit forever at "preparing".
  // Some WebViews load the JPEG but defer decode() while a view is offscreen.
  function preparePhoto(image, src, verifyPixels, fallbackMs = 1800, limitMs = 8000) {
    return new Promise((resolve,reject)=>{
      let finished=false, fallbackAllowed=false, fallbackTimer, deadline;
      const dimensions=()=>image.complete && image.naturalWidth>0 && image.naturalHeight>0;
      const done=error=>{
        if (finished) return;
        finished=true;
        clearTimeout(fallbackTimer); clearTimeout(deadline);
        image.onload=null; image.onerror=null;
        if (error) reject(error); else resolve(image);
      };
      const verify=()=>{
        if (finished || !fallbackAllowed || !dimensions()) return;
        try {
          if (verifyPixels(image)!==true) throw Error("The photo did not rasterize.");
          done(null);
        } catch(error) { done(error); }
      };
      image.onload=verify;
      image.onerror=()=>done(Error("The photo could not load."));
      fallbackTimer=setTimeout(()=>{fallbackAllowed=true;verify();},fallbackMs);
      deadline=setTimeout(()=>done(Error("The photo did not become ready in time.")),limitMs);
      try {
        image.src=src;
        if (typeof image.decode==="function") {
          image.decode().then(
            ()=>done(dimensions()?null:Error("The photo has no visible dimensions.")),
            error=>done(error || Error("The photo could not decode.")));
        } else {
          fallbackAllowed=true; verify();
        }
      } catch(error) { done(error); }
    });
  }
  const exported = { sumTarget, score, recommend, compare, shuffle, validateDataset, preparePhoto };
  if (typeof module !== "undefined") module.exports = exported;
  else root.SecondPassCore = exported;
})(typeof globalThis === "undefined" ? this : globalThis);
