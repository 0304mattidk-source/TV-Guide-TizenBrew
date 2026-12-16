import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../app/js/app.js", import.meta.url), "utf8");
let listener, timer, plays = 0, closes = 0;
const calls = [];
const player = {
  getState: () => "IDLE", close() { closes++; }, open() {}, setDisplayRect() {},
  setListener(value) { listener = value; },
  prepareAsync(ok, fail) { calls.push({ ok, fail, listener }); },
  play() { plays++; }
};
const window = {
  webapis: { avplay: player },
  setTimeout(fn) { timer = fn; return 1; },
  clearTimeout(id) { if (id === 1) timer = null; }
};
vm.runInNewContext(source.replace('  if (document.readyState', `
  state.sounds = false;
  global.test = { openPlayer: openPlayer, closePlayer: closePlayer, el: el };
  if (document.readyState`), {
  window, document: { readyState: "loading", addEventListener() {}, documentElement: {} }
});
const { openPlayer, closePlayer, el } = window.test;
Object.assign(el, {
  playerTitle: {}, playerLogo: {}, playerStatus: {},
  playerOverlay: { classList: { add() {}, remove() {} }, setAttribute() {} },
  sections: { querySelectorAll: () => [] }
});
const open = name => openPlayer({ name, stream: "https://example.org/live.m3u8" });
open("A");
open("B");
const pending = timer;
calls[0].fail(0);
calls[0].ok();
calls[0].listener.onstreamcompleted();
assert.equal(timer, pending);
assert.equal(plays, 0);
listener.onevent("PLAYER_MSG_HTTP_ERROR_CODE", 403);
listener.onerrormsg("NETWORK", '{"detail_info":"denied"}');
listener.onerror(0);
calls[1].fail(0);
listener.onbufferingcomplete();
assert.match(el.playerStatus.textContent, /403.*denied.*onerror: AVPlay-kode 0.*prepareAsync: AVPlay-kode 0/);
assert.equal(timer, null);
open("C");
const before = closes;
timer();
assert.equal(closes, before + 1);
calls[2].ok();
assert.equal(plays, 0);
open("D");
closePlayer();
calls[3].ok();
assert.equal(plays, 0);
open("E");
calls[4].ok();
assert.equal(plays, 1);
assert.equal(el.playerStatus.textContent, "Live");
assert.equal(timer, null);
player.prepareAsync = () => { throw Error("sync failure"); };
open("F");
assert.equal(timer, null);
assert.match(el.playerStatus.textContent, /sync failure/);
console.log("AVPlay session tests passed");
