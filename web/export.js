import {frameTime} from './movie.js';
import {Renderer} from './render.js';
import {ready} from './local.js';
import {prepareReaders,mixAudio} from './mixer.js';

function encoder(signal){
  const worker=new Worker(new URL('./encoder.js',import.meta.url),{type:'module'});
  let rejectPending;
  const cancel=()=>{worker.terminate();rejectPending?.(new DOMException('Cancelled','AbortError'));};
  signal.addEventListener('abort',cancel,{once:true});
  return {call:(data,transfer=[])=>new Promise((resolve,reject)=>{
    signal.throwIfAborted();rejectPending=reject;
    worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.packets);
    worker.onerror=e=>reject(Error(e.message));
    worker.postMessage(data,transfer);
  }),close:()=>{worker.terminate();signal.removeEventListener('abort',cancel)}};
}
export async function exportMovie({tools,active,sources,doc,clock,dimensions,duration,signal,progress,settings}){
  const {fps,bitrate,includeAudio,destination}=settings;
  const [width,height]=dimensions,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const render=new Renderer(canvas),media=new Map();
  const enc=encoder(signal);
  const chunks=[];let videoConfig,audioConfig,sequence=0,writer,file,root,retain=false;
  const filename='wn-export-'+crypto.randomUUID()+'.tmp';
  async function store(packets){
    for(const p of packets){
      if(p.config){if(p.track===1)videoConfig=p.config;else audioConfig=p.config;}
      const prefix=tools.mp4_fragment(++sequence,p.track,Math.max(0,p.time),p.duration||(p.track===1?Math.round(1e6/fps):21333),p.key,p.data.length);
      if(writer){await writer.write(prefix);await writer.write(p.data);}
      else chunks.push(prefix,p.data);
    }
  }
  try{
    const readers=includeAudio?await prepareReaders(doc,sources,tools,clock):new Map();
    const audio=[...readers.values()].some(Boolean);
    await enc.call({type:'open',width,height,audio,fps,bitrate});
    if(destination){
      writer=await destination.createWritable();
      await writer.write(new Uint8Array(4096));
    }else if(navigator.storage?.getDirectory){
      root=await navigator.storage.getDirectory();file=await root.getFileHandle(filename,{create:true});
      if(file.createWritable){writer=await file.createWritable();await writer.write(new Uint8Array(4096));}
    }
    const frames=Math.ceil(duration*fps/1e6);
    for(let first=0;first<frames;first+=4){
      const items=[],transfer=[];
      for(let i=first;i<Math.min(frames,first+4);i++){
        signal.throwIfAborted();const timestamp=Math.round(i*1e6/fps),end=Math.min(duration,Math.round((i+1)*1e6/fps));
        const scene=active(timestamp);
        const visible=new Set(scene.map(f=>f.id));
        for(const [id,el] of media){
          if(!visible.has(id)){
            if(el.tagName==='VIDEO'){el.removeAttribute('src');el.load();}
            media.delete(id);
          }
        }
        for(const f of scene){
          if(f.kind==='image'){media.set(f.id,sources.get(f.source).el);continue;}
          if(f.kind!=='video')continue;
          let el=media.get(f.id);
          if(!el){
            el=document.createElement('video');el.preload='auto';el.muted=true;el.playsInline=true;
            media.set(f.id,el);
            const loaded=ready(el,'loadeddata');el.src=sources.get(f.source).url;await loaded;
          }
          const target=frameTime(sources.get(f.source),f.time,el.duration);
          if(Math.abs(el.currentTime-target)>0.000001){
            const sought=ready(el,'seeked');el.currentTime=target;await sought;
          }
        }
        render.draw(scene,f=>media.get(f.id));
        let samples;
        if(audio){
          const count=Math.max(1,Math.round((end-timestamp)*48000/1e6));
          samples=await mixAudio(readers,tools,active,timestamp,count);
        }
        const frame=new VideoFrame(canvas,{timestamp,duration:end-timestamp});
        items.push({frame,samples,timestamp,key:i%(fps*2)===0});transfer.push(frame);if(samples)transfer.push(samples.buffer);
      }
      await store(await enc.call({type:'batch',items},transfer));progress(Math.floor(100*Math.min(first+4,frames)/frames));
    }
    await store(await enc.call({type:'finish'}));
    if(!videoConfig)throw Error('Video encoder did not supply AVC configuration.');
    if(audio&&!audioConfig)audioConfig=new Uint8Array([0x11,0x90]);
    const header=tools.mp4_init(width,height,videoConfig,audioConfig||new Uint8Array(),duration);
    if(writer){
      const padding=new Uint8Array(4096-header.length);
      new DataView(padding.buffer).setUint32(0,padding.length);
      padding.set([102,114,101,101],4);
      await writer.seek(0);await writer.write(header);await writer.write(padding);
      signal.throwIfAborted();
      await writer.close();writer=null;
      if(destination)return destination.getFile();
      const result=await file.getFile();retain=true;
      setTimeout(()=>root.removeEntry(filename).catch(()=>{}),120000);
      return result;
    }
    return new Blob([header,...chunks],{type:'video/mp4'});
  }finally{
    enc.close();for(const el of media.values())if(el.tagName==='VIDEO'){el.removeAttribute('src');el.load();}
    await writer?.abort().catch(()=>{});if(file&&!retain)await root.removeEntry(filename).catch(()=>{});
    render.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
