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
let hideBar, retry;
const classes = new Set();
const window = {
  webapis: { avplay: player },
  setTimeout(fn, delay) {
    if (delay === 2000 || delay === 4500) { retry = fn; return 3; }
    if (delay === 10000) { hideBar = fn; return 2; }
    assert.equal(delay, 20000);
    timer = fn;
    return 1;
  },
  clearTimeout(id) { if (id === 3) retry = null; if (id === 1) timer = null; if (id === 2) hideBar = null; }
};
const nodes = { app: { style: {} }, zoomMenu: { querySelectorAll: () => [] }, zoomValue: {} };
const doc = { getElementById: id => nodes[id], readyState: "loading", addEventListener() {}, documentElement: {} };
vm.runInNewContext(source.replace('  if (document.readyState', `
  state.sounds = false;
  updateClock = function () {};
  global.test = { groupCountry, seekLive, setZoom, updateNavSelection, parseChannelList, isVisibleChannel,
    filters(status, hide) { channelStatus = status; hideGeo = hide; },
    handleKey, state, soundTick, setAudio(ctx, buffer) { clickContext = ctx; clickBuffer = buffer; }, openPlayer: openPlayer, closePlayer: closePlayer, el: el };
  if (document.readyState`), {
  window, document: doc
});
const { openPlayer, closePlayer, el } = window.test;
Object.assign(el, {
  playerHint: {},
  subtitleToggle: {
    classList: { toggle(name, value) { el.subtitleToggle.hidden = value; } },
    focus() { doc.activeElement = this; }, blur() { doc.activeElement = null; },
    setAttribute(name, value) { this[name] = value; }
  },
  playerTitle: {}, playerLogo: {}, playerStatus: {},
  playerOverlay: { classList: { add(name) { classes.add(name); }, remove(name) { classes.delete(name); } }, setAttribute() {} },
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
assert.equal(hideBar, null);
calls[3].ok();
assert.equal(plays, 0);
open("E");
calls[4].ok();
assert.equal(plays, 1);
assert.ok(!classes.has("bar-hidden"));
hideBar();
assert.ok(classes.has("bar-hidden"));
assert.ok(!classes.has("hidden"));
window.test.handleKey({ key: "ArrowUp", preventDefault() {} });
assert.ok(!classes.has("bar-hidden"));
assert.equal(plays, 1);
assert.equal(el.playerStatus.textContent, "Live");
assert.equal(timer, null);
assert.equal(el.subtitleToggle.hidden, true);
const silent = [];
const selected = [];
player.setSilentSubtitle = value => silent.push(value);
player.setSelectTrack = (type, index) => selected.push([type, index]);
player.getTotalTrackInfo = () => [{ type: "AUDIO", index: 1 }, { type: "TEXT", index: 7 }];
const press = key => window.test.handleKey({ key, preventDefault() {} });
press("ArrowRight");
assert.equal(el.subtitleToggle.hidden, false);
assert.equal(el.subtitleToggle["aria-pressed"], "false");
press("Enter");
assert.deepEqual(selected, [["TEXT", 7]]);
assert.equal(silent.at(-1), false);
assert.equal(el.subtitleToggle["aria-pressed"], "true");
press("Enter");
assert.equal(silent.at(-1), true);
press("Enter");
hideBar();
assert.equal(doc.activeElement, null);
assert.equal(el.subtitleToggle["aria-pressed"], "true");
open("New channel");
calls.at(-1).ok();
assert.equal(silent.at(-1), true);
assert.equal(el.subtitleToggle["aria-pressed"], "false");
press("ArrowRight");
press("ArrowLeft");
assert.equal(doc.activeElement, null);
player.getTotalTrackInfo = () => [];
open("No subtitles");
calls.at(-1).ok();
assert.equal(el.subtitleToggle.hidden, true);
assert.equal(el.playerStatus.textContent, "Live");
console.log("Subtitle discovery, OK, auto-hide and channel reset passed");
player.prepareAsync = () => { throw Error("sync failure"); };
open("F");
assert.ok(!classes.has("bar-hidden"));
assert.equal(timer, null);
assert.match(el.playerStatus.textContent, /sync failure/);
console.log("AVPlay session tests passed");

const sample = {};
const played = [];
window.test.setAudio({
  state: "running",
  createBufferSource() {
    return { connect() {}, start() { played.push(this.buffer); } };
  }
}, sample);
window.test.state.sounds = true;
for (let key = 0; key < 12; key++) {
  window.test.soundTick();
  window.test.soundTick();
  await Promise.resolve();
}
window.test.state.sounds = false;
window.test.soundTick();
assert.equal(played.length, 12);
assert.ok(played.every(sound => sound === sample));
console.log("Repeated click and mute tests passed");

const api = window.test;
const url = "https://example.org/live.m3u8";
const [pinned, normal] = api.parseChannelList(
  ["Pinned|" + url, "#always", "Normal|" + url].join("\n"), { id: "musik" }
);
normal.origin = "us";
for (const [status, hide, expected] of [
  [{ state: "unknown" }, false, false], [{ state: "unknown" }, true, false],
  [{ state: "ok" }, true, true], [{ state: "geo" }, false, true], [{ state: "geo" }, true, false],
  [{ state: "dead", failures: 2 }, false, true],
  [{ state: "dead", failures: 3 }, false, false],
  [{ state: "restricted" }, true, true], [undefined, true, true]
]) {
  api.filters({ [url]: status }, hide);
  assert.equal(api.isVisibleChannel(pinned), true);
  assert.equal(api.isVisibleChannel(normal), expected);
}
api.filters({ [url]: { state:"geo" } }, true);
assert.equal(api.isVisibleChannel({ stream:url, origin:"dk" }), true);
assert.equal(api.isVisibleChannel({ geo:true, origin:"se" }), false);
assert.equal(api.isVisibleChannel({ geo:true, origin:"dk" }), true);
assert.equal(api.isVisibleChannel({ geo:true, origin:"se", always:true }), true);
console.log("Geo, missing status, failure threshold and #always tests passed");

el.settingsOverlay = { style: {} };
const rail = el.categoryRail = {
  scrollTop: 0, clientTop: 0, contains: () => false,
  querySelectorAll: () => tiles, querySelector: () => tiles.find(t => t.selected)
};
let scale;
rail.getBoundingClientRect = () => ({ top: 50, bottom: 50 + 300 * scale });
const tiles = Array.from({ length: 18 }, (_, i) => ({
  classList: { toggle(_, selected) { tiles[i].selected = selected; } },
  getAttribute: () => String(i), setAttribute() {}, removeAttribute() {},
  getBoundingClientRect() {
    const top = 50 + (72 * i - rail.scrollTop) * scale;
    return { top, bottom: top + 64 * scale };
  }
}));
for (const value of [null, "invalid", "100", "110", "125", "140", "150", "175"]) {
  api.setZoom(value);
  scale = (Number(value) || 125) / 100;
  assert.equal(nodes.app.style.transform, "scale(" + scale + ")");
  assert.ok(Math.abs(parseFloat(nodes.app.style.width) * scale - 100) < 0.001);
  assert.equal(el.settingsOverlay.style.transform, nodes.app.style.transform);
  for (const index of [0, 9, 17, 12, 3, 0]) {
    api.updateNavSelection(String(index));
    const rect = tiles[index].getBoundingClientRect();
    assert.ok(rect.top >= 50 && rect.bottom <= rail.getBoundingClientRect().bottom + 0.01);
  }
}
console.log("Zoom and category scrolling tests passed");

const sampleChannel = api.parseChannelList("A|https://one.test/a\n#backup https://two.test/b\n#always", {id:"dk"})[0];
assert.ok(sampleChannel.always);
let opened;
player.open = url => { opened=url; };
player.prepareAsync = (ok,fail) => fail("offline");
openPlayer(sampleChannel);
assert.equal(opened,sampleChannel.stream);
retry();
assert.equal(opened,"https://two.test/b");
retry();
assert.equal(retry,null);
player.getStreamingProperty = () => "5000|90000";
player.getCurrentTime = () => 18000;
let target;
player.seekTo = ms => {target=ms;};
api.seekLive(-30000);
assert.equal(target,5000);
api.seekLive(0);
assert.equal(target,88500);
const grouped = api.groupCountry([{name:"A",stream:"https://test/a",group:"news"},
  {name:"B",stream:"https://test/b",group:"news"},{name:"Bad",stream:"file:///bad"}],"se");
assert.equal(grouped.length,1);
assert.equal(grouped[0].channels.length,2);
assert.equal(grouped[0].name,"Nyheder");
console.log("Backup, retry limit, live window and country grouping passed");
