/* GRID FIGHTERS - runs the AI away from the page so the game never freezes. */
importScripts('ai.js');
self.onmessage = function (e) {
  self.postMessage({ id: e.data.id, result: GF.AI.handle(e.data.m) });
};
