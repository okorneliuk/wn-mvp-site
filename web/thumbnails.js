import {audioReader} from './audio.js';

export async function thumbnail(source,tools,clock){
  let dir;
  const key=source.meta.key+'.png';
  try{
    dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('wn-thumbnails',{create:true});
    const cached=await (await dir.getFileHandle(key)).getFile();
    return URL.createObjectURL(cached);
  }catch{/* The cache can be empty, unavailable or evicted. */}
  const canvas=document.createElement('canvas');canvas.width=120;canvas.height=40;
  const ctx=canvas.getContext('2d');
  if(source.meta.kind==='audio'){
    const reader=await audioReader(source,tools,clock);if(!reader)return null;
    const {planes}=await reader(0,300000);
    ctx.fillStyle='#99dabc';
    for(let x=0;x<120;x++){
      const first=Math.floor(x*planes[0].length/120),end=Math.floor((x+1)*planes[0].length/120);
      let peak=0;for(let i=first;i<end;i++)peak=Math.max(peak,Math.abs(planes[0][i]));
      const height=Math.max(1,peak*38);ctx.fillRect(x,(40-height)/2,1,height);
    }
  }else{
    const el=source.el;
    const w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight;
    canvas.width=Math.max(1,Math.round(40*w/h));ctx.drawImage(el,0,0,canvas.width,40);
  }
  const blob=await new Promise(r=>canvas.toBlob(r));
  if(!blob)return null;
  try{
    const handle=await dir.getFileHandle(key,{create:true}),out=await handle.createWritable();
    await out.write(blob);await out.close();
  }catch{/* Keep the session thumbnail when disk space is unavailable. */}
  return URL.createObjectURL(blob);
}
