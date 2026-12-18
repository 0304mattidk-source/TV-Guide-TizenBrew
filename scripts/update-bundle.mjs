import fs from 'node:fs';
import { createHash } from 'node:crypto';
const read = file => fs.readFileSync('app/'+file, 'utf8');
const build = Number(process.env.GITHUB_RUN_NUMBER || 1);
const markup = read('index.html').split('<body>')[1].split('<script src="js/boot.js">')[0];
if (!markup.includes('id="app"') || /<script/i.test(markup)) throw Error('Unexpected markup');
const bundle = JSON.stringify({
  markup, css: read('styles.css'), js: read('js/epg.js')+'\n;\n'+read('js/app.js')
});
const sha256 = createHash('sha256').update(bundle).digest('hex');
fs.mkdirSync('dist/feed',{recursive:true});
fs.writeFileSync('dist/feed/'+sha256+'.json',bundle);
fs.writeFileSync('dist/feed/latest.json',JSON.stringify({format:1, build, sha256}));
