(async function(){
  const root='https://raw.githubusercontent.com/0304mattidk-source/TV-Guide-TizenBrew/';
  const get=async path=>{
    const response=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(8500)});
    if(!response.ok)throw Error('HTTP '+response.status);
    return response;
  };
  let bundle, version;
  if(location.search!=='?test'){
    try{
      const meta=await (await get(root+'tv-updates/latest.json?v='+Math.floor(Date.now()/60000))).json();
      if(meta.format!==1||!/^[a-f0-9]{64}$/.test(meta.sha256))throw Error('Format');
      const bytes=await (await get(root+'tv-updates/'+meta.sha256+'.json')).arrayBuffer();
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      if(Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')!==meta.sha256)throw Error('Hash');
      bundle=JSON.parse(new TextDecoder().decode(bytes));version='Build '+meta.build;
    }catch(error){console.warn(error)}
  }
  if(!bundle){
    bundle=await (await fetch('fallback.json')).json();
    version='Build 71 · reserve';
  }
  document.body.innerHTML=bundle.markup.replace('src="sounds/ui-click.wav"','');
  const style=document.createElement('style');
  style.textContent=bundle.css+`
    .player-overlay{pointer-events:auto;background:radial-gradient(ellipse at 75% 20%,#2b536e,transparent 58%),linear-gradient(135deg,#0e162a,#252851)}
    #avPlayerObject{display:none}
    #demo{position:absolute;inset:0;display:grid;place-content:center;text-align:center;gap:20px}
    #demo strong{font-size:62px;letter-spacing:-2px}
    #demo span{color:#c1d9e8;font-size:22px}
    #demo small{font-size:22px}
  `;
  document.head.append(style);
  const el=id=>document.getElementById(id);
  el('uiSound').crossOrigin='anonymous';
  el('uiSound').src=root+'main/app/sounds/ui-click.wav';
  const demo=document.createElement('div');demo.id='demo';
  demo.innerHTML='<span>FORHÅNDSVISNING · INGEN LIVEVIDEO</span><strong></strong><span></span><small></small>';
  el('playerOverlay').prepend(demo);
  const tracks=[{type:'VIDEO',index:0,extra_info:'{"Width":1920,"Height":1080,"fps":25,"fourCC":"H264"}'},
    {type:'AUDIO',index:1,extra_info:'{"language":"Dansk"}'},{type:'AUDIO',index:2,extra_info:'{"language":"Engelsk"}'},
    {type:'TEXT',index:3}];
  let state='NONE',audio=1,position=599000;
  function paint(){
    demo.querySelector('strong').textContent=el('playerTitle').textContent;
    demo.querySelectorAll('span')[1].textContent=(state==='PAUSED'?'Pause':'Afspiller')+'  ·  ↑ Menu   ·   Esc Tilbage';
  }
  window.webapis={avplay:{
    getState:()=>state,open(){state='IDLE';audio=1;position=599000;paint()},close(){state='NONE'},stop(){state='IDLE'},
    prepareAsync(ok){state='READY';ok()},play(){state='PLAYING';paint()},pause(){state='PAUSED';paint()},
    setDisplayRect(){},getTotalTrackInfo:()=>tracks,getCurrentStreamInfo:()=>[tracks[0],tracks[audio]],
    setSilentSubtitle(off){demo.querySelector('small').textContent=off?'':'Sådan ser underteksterne ud i forhåndsvisningen.'},
    setSelectTrack(type,id){if(type==='AUDIO')audio=id},
    getStreamingProperty:key=>key==='GET_LIVE_DURATION'?'0|600000':'6000000',
    getCurrentTime:()=>position,seekTo(ms,done){position=ms;done()}
  }};
  window.tvVersion=version+' · Webpreview';
  document.addEventListener('keydown',e=>{
    if(e.key==='PageUp'||e.key==='PageDown'){
      e.preventDefault();e.stopImmediatePropagation();
      document.dispatchEvent(new KeyboardEvent('keydown',{key:e.key==='PageUp'?'ChannelUp':'ChannelDown',cancelable:true}));
    }
    if(e.key.startsWith('Arrow') && e.target.tagName!=='INPUT')e.preventDefault();
  },true);
  const script=document.createElement('script');
  script.textContent=bundle.js;
  document.head.append(script);
  if(window.parent!==window)parent.readyTV(version);
})().catch(err=>{document.body.textContent='TV Guide kunne ikke indlæses. Genindlæs siden. '+err.message});
