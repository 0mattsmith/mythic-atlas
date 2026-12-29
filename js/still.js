/* D&D Map Builder - keeping the app quick.
   Drawing asks where the rivers run many thousands of times. While one picture is drawn nothing on the map changes, so here
   every drawing step is wrapped in W.still (js/water-places.js): the rivers are checked once per step instead of every time.
   Loads last, so that it goes round everything the other files add to these functions. */
'use strict';
(function (MA) {
  const W = MA.Water; if (!W || !W.still) return;
  const still = (o, names, worldOf) => { for (const k of names) { const base = o && o[k]; if (typeof base !== 'function') continue; o[k] = function (...a) { const w = worldOf.call(this, a); return w && !W.isStill(w) ? W.still(w, () => base.apply(this, a)) : base.apply(this, a); }; } };
  const own = function () { return this.world; };
  still(MA.WorldEditor.prototype, ['render', 'renderOverlay', 'exportCanvas', 'hitTest', 'hit'], own);
  still(MA.WorldRenderer.prototype, ['renderBase', 'renderSymbols', 'renderRegion', 'paintTile', 'preview'], own);
  still(MA.TownEditor.prototype, ['render', 'renderOverlay', 'hitTest', 'hit'], () => MA.app && MA.app.world);
  still(W, ['mouths', 'corners', 'rocks', 'shoreRocks'], (a) => a[0]);
})(window.MA);
