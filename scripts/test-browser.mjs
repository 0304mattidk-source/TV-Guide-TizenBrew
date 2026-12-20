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
    check(q("#settingsButton").textContent === "Indstillinger", "Settings label");
    check(q(".country-chevron").offsetWidth > 0, "Country arrow");
    if (window.expectedUpdate) check(window.tvVersion.includes('Automatisk'), 'update activation');
    if (!window.expectedUpdate) {
      check(q('.country-tile').textContent.includes('Danmark'), 'DK');
      check(!window.requests.includes('se.json'), 'no foreign list on DK startup');
      q('.country-tile').click();
      check(q('#options .flag-se'), 'Swedish flag');
      q('#options button:nth-of-type(2)').click();
      await wait(100);
    } else {
      check(!window.requests.includes('categories.json') && !window.requests.includes('dk.txt'), 'no Danish list on Swedish startup');
    }
    check(!window.requests.includes('kanaler.txt') && !window.requests.includes('us.json'),'no US preload');
    check(q('.country-tile').textContent.includes('Sverige'),'Switch country');
    check(q('.channel-name').textContent==='Test SE','Swedish channel');
    check(q('.program-title')?.textContent==='Nyheder SE','Swedish EPG');
    check(!window.requests.includes('epg-music.json') && !window.requests.includes('epg-us.json'),'no US EPG preload');
    if (window.expectedUpdate) check(!window.requests.includes('epg-dk.json'),'no DK EPG preload');
    check(q('.country-tile .flag-se') && q('#homeCountry .flag-dk'),'different home and selected flag');
    check(document.querySelectorAll('.channel-row').length===2,'SE with geo channel');
    q('#settingsButton').click();
    q('#geoToggle').click();
    check(document.querySelectorAll('.channel-row').length===1,'Hide foreign geo');
    q('#homeCountry').click();
    q('#options .flag-se').parentNode.click();
    check(document.querySelectorAll('.channel-row').length===2,'Allow home geo');
    check(localStorage.getItem('tv-home-country')==='se','saved home');
    q('#homeCountry').click();
    q('#options .flag-dk').parentNode.click();
    q('#musicSwitch').click();
    await wait(100);
    check(document.querySelectorAll('.channel-row').length===2,'US music opt-in');
    check(document.body.textContent.includes('Koncert USA'),'US music guide');
    q('#musicSwitch').click();
    check(document.querySelectorAll('.channel-row').length===1,'Hide US music');
    q('#musicSwitch').click();
    await wait(100);
    key('Escape');
    q('.channel-row').focus();
    key('Enter');
    await wait(800);
    key('Enter','keyup');
    check(q('.category-name').textContent==='Favoritter','Long press');
    q('.channel-row').click();
    key('ArrowUp');
    check(q('#options').textContent.includes('Lydspor'),'Player menu');
    check(q("#options button:nth-of-type(4)").textContent==="Undertekster · Fra","Subtitle menu");
    key("ArrowDown"); key("ArrowDown"); key("ArrowDown"); key("Enter");
    check(window.silent===false,"Enable subtitles");
    key("ArrowUp");
    check(q("#options button:nth-of-type(4)").textContent==="Undertekster · Til","Subtitle status");
    key('Escape');
    key('ChannelUp');
    check(q('#playerTitle').textContent==='Music','Channel up');
    key('Escape');
    check(document.querySelector('[data-category="recent"]'),'Recent channels');
    document.body.dataset.test='passed';
  } catch(e) { document.body.dataset.failure=String(e); }
};
const mock = function () {
  window.requests = [];
  localStorage.clear();
  if (window.expectedUpdate) localStorage.setItem('tv-country','se');
  window.webapis={avplay:{getState(){return "PLAYING";},stop(){},close(){},open(){},
    getTotalTrackInfo(){return [{type:"TEXT",index:3}]},setSilentSubtitle(value){window.silent=value},prepareAsync(ok){ok();},setDisplayRect(){},play(){}}};
  window.fetch = async function(url) {
    if (url.endsWith('latest.json')) return {ok:true,json:async()=>window.expectedUpdate};
    if (window.expectedUpdate && url.includes(window.expectedUpdate.sha256)) {
      return {ok:true,arrayBuffer:async()=>Uint8Array.from(atob(window.feed), ch=>ch.charCodeAt(0)).buffer};
    }
    window.requests.push(url.split('/').pop());
    const data = {
      'categories.json':[{id:'danske',name:'Dansk',path:'dk.txt'},{id:'musik',name:'Musik',path:'music.txt'}],
      'dk.txt':'Test DK|https://example.org/dk','kanaler.txt':'Music|https://example.org/music||music.us',
      'countries.json':['se'],'se.json':[{name:'Test SE',epgId:'test.se',group:'news',stream:'https://example.org/se'},{name:'SE restricted',group:'news',stream:'https://example.org/geo',geo:true}],
      'epg-se.json':{schemaVersion:2,updatedAt:Date.now(),until:Date.now()+32400000,programsByChannel:{'test.se':[[Date.now()-60000,Date.now()+60000,'Nyheder SE']]}},
      'epg-music.json':{schemaVersion:2,updatedAt:Date.now(),until:Date.now()+32400000,programsByChannel:{'music.us':[[Date.now()-60000,Date.now()+60000,'Koncert USA']]}},
      'epg.json':{schemaVersion:1,programsByChannel:{},channels:[]}
    }[url.split('/').pop()] || {};
    return {ok:true,text:async()=>typeof data==='string'?data:JSON.stringify(data),json:async()=>data};
  };
};
for (const online of [false,true]) {
const path=resolve('dist/ui-test.html');
const meta=JSON.parse(fs.readFileSync('dist/feed/latest.json'));
const feed=fs.readFileSync('dist/feed/'+meta.sha256+'.json').toString('base64');
const inject=online?'window.expectedUpdate='+JSON.stringify(meta)+';window.feed="'+feed+'";':'';
fs.writeFileSync(path,page.replace('<head>', '<head><base href="'+pathToFileURL(resolve('app'))+'/">')
  .replace('<script type="text/javascript" src="$WEBAPIS/webapis/webapis.js"></script>', '<script>'+inject+'('+mock+')()</script>')
  .replace('</body>', '<script>('+test+')()</script></body>'));
const run=spawnSync('google-chrome',['--headless','--disable-gpu','--disable-background-networking','--allow-file-access-from-files','--virtual-time-budget=4000','--dump-dom',pathToFileURL(path).href+(online?'':'#local')],{encoding:'utf8',timeout:45000});
assert.ok(run.stdout?.includes('data-test="passed"'),run.stdout?.match(/<body[^>]*>/)?.[0] || run.stderr?.slice(-500) || String(run.error));
console.log('Browser navigation passed',online?'updated':'installed');
}
