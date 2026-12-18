import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const page = fs.readFileSync('app/index.html','utf8');
const test = async function () {
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const q = sel => document.querySelector(sel);
  const check = (val,msg) => { if (!val) throw Error(msg); };
  const key = (key,type='keydown') => document.dispatchEvent(new KeyboardEvent(type,{key,cancelable:true}));
  try {
    await wait(600);
    check(window.tvStarted, 'app startup');
    check(q('.country-tile').textContent.includes('Danmark'), 'DK');
    q('.country-tile').click();
    q('#options button:nth-of-type(2)').click();
    await wait(100);
    check(q('.country-tile').textContent.includes('Sverige'),'Switch country');
    check(q('.channel-name').textContent==='Test SE','Swedish channel');
    check(document.querySelectorAll('.channel-row').length===2,'US music');
    q('#musicSwitch').click();
    check(document.querySelectorAll('.channel-row').length===1,'Hide US music');
    q('#musicSwitch').click();
    q('.channel-row').focus();
    key('Enter');
    await wait(800);
    key('Enter','keyup');
    check(q('.category-name').textContent==='Favoritter','Long press');
    q('.channel-row').click();
    key('ArrowUp');
    check(q('#options').textContent.includes('Lydspor'),'Player menu');
    key('Escape');
    key('ChannelUp');
    check(q('#playerTitle').textContent==='Music','Channel up');
    key('Escape');
    check(document.querySelector('[data-category="recent"]'),'Recent channels');
    document.body.dataset.test='passed';
  } catch(e) { document.body.dataset.failure=String(e); }
};
const mock = function () {
  window.webapis={avplay:{getState(){return "PLAYING";},stop(){},close(){},open(){},
    prepareAsync(ok){ok();},setDisplayRect(){},play(){}}};
  window.fetch = async function(url) {
    const data = {
      'categories.json':[{id:'danske',name:'Dansk',path:'dk.txt'},{id:'musik',name:'Musik',path:'music.txt'}],
      'dk.txt':'Test DK|https://example.org/dk','music.txt':'Music|https://example.org/music',
      'countries.json':['se'],'se.json':[{name:'Test SE',group:'news',stream:'https://example.org/se'}],
      'epg.json':{schemaVersion:1,programsByChannel:{},channels:[]}
    }[url.split('/').pop()] || {};
    return {ok:true,text:async()=>typeof data==='string'?data:JSON.stringify(data),json:async()=>data};
  };
};
const path=resolve('dist/ui-test.html');
fs.writeFileSync(path,page.replace('<head>', '<head><base href="'+pathToFileURL(resolve('app'))+'/">')
  .replace('<script type="text/javascript" src="$WEBAPIS/webapis/webapis.js"></script>', '<script>('+mock+')()</script>')
  .replace('</body>', '<script>('+test+')()</script></body>'));
const run=spawnSync('google-chrome',['--headless','--disable-gpu','--disable-background-networking','--allow-file-access-from-files','--virtual-time-budget=4000','--dump-dom',pathToFileURL(path).href+'#local'],{encoding:'utf8',timeout:45000});
assert.ok(run.stdout?.includes('data-test="passed"'),run.stdout?.match(/<body[^>]*>/)?.[0] || run.stderr?.slice(-500) || String(run.error));
console.log('Browser navigation passed');
