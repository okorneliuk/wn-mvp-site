import {bindExportDialog} from './export-dialog.js';
import {movieHeader,frameTime} from './movie.js';
import {bindTimeline} from './timeline.js';
import {thumbnail} from './thumbnails.js';
import {Renderer} from './render.js';
import {pick,save,openSource,ready} from './local.js';
import {prepareReaders,mixAudio} from './mixer.js';
import {exportMovie} from './export.js';
import {bindAppUpdate} from './app-update.js';

const sources=new Map(),instances=new Map();
let exportDialog,evaluate,notify,tools,renderer,doc={version:1,ratio:'9:16',clips:[]};
let time=0,playing=false,baseline=0,clock,raf=0,abort,session=0,audioNode,workletLoaded,lastMovie;
let applyAppUpdate, projectChanged=false, fileOperations=0;
const message=m=>notify('notice',String(m));
const active=t=>JSON.parse(evaluate(t));
const total=()=>Number(document.querySelector('#scrub')?.max||0);
const dimensions=(base)=>{const [w,h]=doc.ratio.split(':').map(Number);return w<h?[base,2*Math.round(base*h/w/2)]:[2*Math.round(base*w/h/2),base]};
function setSize(base){const [w,h]=dimensions(base);renderer.canvas.width=w;renderer.canvas.height=h;}
function stop(){
  session++;audioNode?.disconnect();audioNode?.port.close();audioNode=null;
  cancelAnimationFrame(raf);if(playing){playing=false;notify('playing','false');}
  for(const x of instances.values())x.el.pause?.();
}
function getInstance(f){
  const s=sources.get(f.source);if(!s)return null;
  if(s.meta.kind==='image')return s.el;
  let x=instances.get(f.id);
  if(!x||x.key!==f.source){
    x?.el.pause();
    const el=s.el.cloneNode();el.playsInline=true;el.muted=false;
    el.addEventListener('seeked',()=>{if(!playing&&!abort)paint()});
    el.addEventListener('loadeddata',()=>{if(!playing&&!abort)paint()});
    x={key:f.source,el};instances.set(f.id,x);
  }
  return x.el;
}
function paint(){
  const frames=active(time);const seen=new Set();
  for(const f of frames){
    if(!f.source)continue;seen.add(f.id);
    const el=getInstance(f);if(!el?.pause||f.kind==='audio')continue;
    const target=playing?f.time/1e6:frameTime(sources.get(f.source),f.time,el.duration);
    if(!Number.isFinite(target))continue;
    if(!el.seeking && Math.abs(el.currentTime-target)>(playing?.10:.0001))el.currentTime=target;
    el.muted=true;
    el.playbackRate=Math.max(.1,Math.min(8,f.rate));el.preservesPitch=false;
    if(playing&&el.paused)el.play().catch(e=>{if(playing&&e.name!=='AbortError'){stop();message(e.message)}});
  }
  for(const [id,x] of instances){if(!seen.has(id)){x.el.pause();x.el.removeAttribute('src');x.el.load();instances.delete(id);}}
  renderer.draw(frames,f=>getInstance(f));
}
async function play(){
  const token=++session;
  const readers=await prepareReaders(doc,sources,tools,clock);
  if(token!==session)return;
  let startTime=time;
  if(readers.size && [...readers.values()].some(Boolean)){
    workletLoaded??=clock.audioWorklet.addModule(new URL('./playback-worklet.js',import.meta.url));
    await workletLoaded;
    let cursor=startTime;
    const next=async()=>{
      const n=Math.min(4096,Math.ceil((total()-cursor)*48000/1e6));
      if(n<=0)return null;
      const t=cursor;const samples=await mixAudio(readers,tools,active,t,n);
      cursor+=n*1e6/48000;return {t,samples};
    };
    const first=await next();if(token!==session)return;
    const node=new AudioWorkletNode(clock,'wn-playback',{numberOfInputs:0,outputChannelCount:[2]});
    audioNode=node;node.connect(clock.destination);
    baseline=clock.currentTime+0.08-startTime/1e6;
    const post=block=>{if(block)node.port.postMessage({start:Math.round((baseline+block.t/1e6)*48000),samples:block.samples},[block.samples.buffer]);};
    post(first);
    const fill=async()=>{
      while(token===session&&cursor<total()){
        if(baseline+cursor/1e6-clock.currentTime>0.35){await new Promise(r=>setTimeout(r,40));continue;}
        const block=await next();if(token===session)post(block);
      }
    };
    fill().catch(e=>{if(token===session){stop();message(e.message)}});
  }else baseline=clock.currentTime-startTime/1e6;
  playing=true;notify('playing','true');tick();
}
function tick(){
  if(!playing)return;
  time=Math.min(total(),Math.max(0,Math.round((clock.currentTime-baseline)*1e6)));
  document.querySelector('#scrub').value=time;document.querySelector('#clock').textContent=(time/1e6).toFixed(2)+' s';notify('clock',String(time));
  paint();if(time>=total())stop();else raf=requestAnimationFrame(tick);
}
function decorate(){
  for(const clip of document.querySelectorAll('.clip[data-key]')){
    const url=sources.get(clip.dataset.key)?.thumbnail;
    clip.style.backgroundImage=url?'linear-gradient(90deg,#25372bcc,transparent), url('+url+')':'';
  }
}
async function importFiles(files,relink){
  stop();let count=0;
  for(const file of files){
    message('Opening '+file.name+'…');
    const s=await openSource(file);const {key}=s.meta;
    if(relink&&!doc.clips.some(c=>c.source?.key===key)){URL.revokeObjectURL(s.url);continue;}
    if(sources.has(key))URL.revokeObjectURL(s.url);
    else{
      if(s.meta.kind==='video'){
        const header=await movieHeader(file);
        if(header)s.frameStarts=tools.video_starts(header);
      }
      sources.set(key,s);clock??=new AudioContext({sampleRate:48000});
      thumbnail(s,tools,clock).then(url=>{s.thumbnail=url;decorate()}).catch(()=>{});
    }
    if(!relink)notify('import',JSON.stringify(s.meta));count++;
  }
  exportDialog.refresh();paint();if(relink)message(count+' matching original(s) relinked.');
}
export function initialize(engine,evalFn,eventFn){
  tools=engine;evaluate=evalFn;notify=eventFn;
  exportDialog=bindExportDialog(renderExport,
    () => [...new Set(doc.clips.filter(c => c.source && !sources.has(c.source.key)).map(c => c.source.name))],
    () => action('relink'));
  try{renderer=new Renderer(document.querySelector('#preview'));setSize(360);paint()}catch(e){message(e.message)}
  bindTimeline({documentState:()=>doc,canEdit:()=>!abort,
    onSeek:t=>notify('seek',String(t)),
    onPosition:(id,t)=>notify('drag',JSON.stringify([id,'at',t/1e6])),
    onTrim:(id,k,t)=>notify('drag',JSON.stringify([id,k,t/1e6])),
    onTransform:(x,y)=>notify('move',JSON.stringify([x,y]))});
  applyAppUpdate=bindAppUpdate({
    available: ready=>notify('appUpdate',String(ready)),
    notice: message,
    prepare: ()=>{
      if(abort||fileOperations){message('Finish the current operation before updating.');return false;}
      return !projectChanged || window.confirm('Updating reopens WN Studio with a blank timeline. Cancel and save your project if you need to keep it. Update now?');
    },
    reload: ()=>{
      stop();
      window.removeEventListener('beforeunload',confirmLeave);
      window.location.reload();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();abort?.abort();}});
}
function confirmLeave(event){
  event.preventDefault();
  event.returnValue=true;
}
export function update(json,t,changed){
  if(changed&&!projectChanged){projectChanged=true;window.addEventListener('beforeunload',confirmLeave);}
  stop();doc=JSON.parse(json);time=t;requestAnimationFrame(decorate);
  if(renderer){setSize(360);paint();}
}
function withFileOperation(operation){
  return async files=>{
    fileOperations++;
    try{await operation(files);}catch(e){message(e.message);}finally{fileOperations--;}
  };
}
export function action(name){
  const run=async()=>{
    if(name==='cancel'){abort?.abort();return;}
    if(abort)return;
    if(name==='appUpdate'){await applyAppUpdate?.();return;}
    if(name==='media'||name==='relink'){
      pick('video/*,audio/*,image/*,.mov,.m4a',true,withFileOperation(files=>importFiles(files,name==='relink')));
      return;
    }
    if(name==='open'){
      pick('.json,.wnproj,.vn',false,withFileOperation(async ([file])=>{
        if(!file)return;
        if(/\.vn$/i.test(file.name))throw Error('VN import requires a verified project format. Open a WN project or import the original media.');
        if(file.size>8e6)throw Error('Project file exceeds 8 MB.');
        notify('load',await file.text());
      }));
      return;
    }
    if(name==='share'){
      if(!lastMovie)throw Error('Export a video first.');
      const movie=lastMovie;
      if(movie.sharing)return;
      try {
        movie.sharing=navigator.share({files:[movie.file]});
        await movie.sharing;
      } finally {
        movie.sharing=null;
      }
      return;
    }
    if(name==='save'){save(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),'edit.wnproj');return;}
    if(!renderer||!doc.clips.length)throw Error('Add a clip before playback or export.');
    if(name==='export'){
      stop();
      const sourceName=doc.clips.find(c=>c.source)?.source.name;
      await exportDialog.open((sourceName?.replace(/\.[^.]+$/,'')||'wn')+'-edit.mp4');
      return;
    }
    const missing=doc.clips.find(c=>c.source&&!sources.has(c.source.key));if(missing)throw Error('Relink the original for '+missing.title+'.');
    clock??=new AudioContext({sampleRate:48000});await clock.resume();
    if(name==='play'){
      if(playing){stop();return;}if(time>=total())time=0;
      await play();return;
    }
  };run().catch(e=>message(e.name==='AbortError'?'Export cancelled.':e.message));
}

async function renderExport(settings) {
  if (abort) return;
  stop();
  abort = new AbortController();
  notify('busy','true');
  let dispose, download;
  try {
    if (settings.includeAudio) clock ??= new AudioContext({sampleRate:48000});
    const result = await exportMovie({
      tools, active, sources, doc, clock, settings,
      dimensions: dimensions(settings.size), duration: total(), signal: abort.signal,
      progress: n => document.querySelector('#export-status').textContent = 'Exporting '+n+'%'
    });
    dispose = result.dispose;
    const filename = settings.destination?.name || settings.filename;
    const file = navigator.canShare && new File([result.movie],filename,{type:'video/mp4'});
    const shareable = file && navigator.canShare({files:[file]});
    if (!settings.destination) {
      abort.signal.throwIfAborted();
      download = save(result.movie,filename);
    }
    if (lastMovie?.dispose) void Promise.allSettled([lastMovie.download,lastMovie.sharing]).then(lastMovie.dispose);
    lastMovie = shareable ? {file, dispose, download} : null;
    if (shareable) dispose = null;
    notify('shareable',String(!!shareable));
    message(settings.destination ? 'Saved '+filename : 'Download started for '+filename);
  } catch (e) {
    if (e.name==='QuotaExceededError') message('Export ran out of storage. Free some space or lower the video bitrate and try again.');
    else message(e.name==='AbortError' ? 'Export cancelled.' : 'Export failed. '+(e.message||e));
  } finally {
    if (dispose) {
      if (download) void download.then(dispose);
      else await dispose();
    }
    abort=null;
    notify('busy','false');
    document.querySelector('#export-status').textContent='';
    paint();
  }
}
