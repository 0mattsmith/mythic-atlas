/* D&D Map Builder - the painter in a thread of its own, so that the app stays smooth while a postcard is painted.
   A page opened from a folder may not start a worker from a file (Firefox) and a worker may not read one. So the painter's
   files hold their code as functions, and js/postcards.js hands a new worker the text of those functions and sends { id, brief, opts }. It answers { id, blob, soft: why the graphics card was not used } or { id, error }.
   The brief is plain data made by P.brief: the parts of the app that the painter asks about the world are stood in for here. */
'use strict';
(window.MA.PostcardParts = window.MA.PostcardParts || []).push((MA) => {
  // what a brief says about the world, in the form in which land.js and paint.js ask for it
  MA.PostcardKit.stand = (b) => {
    const s = b.seasons, n = s.grid; Object.assign(MA, b.data); MA.ThroughRoads = { frame: () => ({ k: b.k, toTown: (x, y) => [(x - b.stl.x) * b.k + b.town.W / 2, (y - b.stl.y) * b.k + b.town.H / 2], toCell: (x, y) => [(x - b.town.W / 2) / b.k + b.stl.x, (y - b.town.H / 2) / b.k + b.stl.y] }) };
    MA.Seasons = { of: () => s.now, townCover: () => s.town, townIced: () => s.iced, coverAt: (w, x, y) => (n ? n.v[Math.min(n.h - 1, Math.floor(y / n.d)) * n.w + Math.min(n.w - 1, Math.floor(x / n.d))] : 0) };
    MA.Water = { riverWidth: (l) => l.wide, holesOf: (p) => p.holes, townItems: () => (s.iced ? [1] : []) };
  };
});
window.MA.PostcardThread = (MA) => {
  self.onmessage = async (e) => {
    const { id, brief, opts } = e.data; try { MA.PostcardKit.stand(brief); const cv = await MA.PostcardKit.paint(brief.world, brief.stl, brief.town, Object.assign({ shot: brief.shot }, opts)); self.postMessage({ id, blob: await cv.convertToBlob({ type: 'image/jpeg', quality: 0.93 }), soft: MA.PostcardKit.soften, times: MA.PostcardKit.times }); } catch (x) { self.postMessage({ id, error: String((x && x.message) || x), stack: String((x && x.stack) || '') }); }
  };
  self.postMessage({ ready: typeof self.THREE === 'object' && !!new OffscreenCanvas(4, 4).getContext('2d') });
};
