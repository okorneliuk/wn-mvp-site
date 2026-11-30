export function database() {
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open('wn-editor',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('documents');
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
}
export async function readDraft(db) {
  return new Promise((resolve,reject)=>{
    const r=db.transaction('documents').objectStore('documents').get('current');
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
export function writeDraft(db,doc) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('documents','readwrite');
    tx.objectStore('documents').put(doc,'current');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
}
export function pick(accept,multiple,onFiles) {
  const input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=multiple;
  input.onchange=()=>onFiles(Array.from(input.files));input.click();
}
export function save(blob,name) {
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export async function fingerprint(file) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Open the editor over HTTPS, or use localhost on this device, to import media.');
  }
  const block=65536;
  const bytes=await new Blob([file.slice(0,block),file.slice(Math.max(block,file.size-block)),String(file.size)]).arrayBuffer();
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
}
export function ready(el,event) {
  return new Promise((resolve,reject)=>{
    const finish=err=>{clearTimeout(timer);el.removeEventListener(event,onReady);el.removeEventListener('error',onError);err?reject(err):resolve()};
    const onReady=()=>finish(),onError=()=>finish(Error('This browser could not decode the selected file.'));
    const timer=setTimeout(()=>finish(Error('Timed out reading a media frame.')),20000);
    el.addEventListener(event,onReady,{once:true});el.addEventListener('error',onError,{once:true});
  });
}
export async function openSource(file) {
  const key=await fingerprint(file),url=URL.createObjectURL(file);
  const kind=file.type.startsWith('image/')?'image':file.type.startsWith('audio/')||/\.(m4a|wav|mp3)$/i.test(file.name)?'audio':'video';
  try{
    const el=document.createElement(kind==='image'?'img':kind);
    el.preload='auto';el.playsInline=true;el.muted=true;
    const loaded=ready(el,kind==='image'?'load':'loadeddata');el.src=url;await loaded;
    const duration=kind==='image'?3e6:Math.round(el.duration*1e6);
    if(!Number.isSafeInteger(duration)||duration<=0) throw Error('This file has no readable duration.');
    return {file,url,el,meta:{key,kind,name:file.name,duration}};
  }catch(e){URL.revokeObjectURL(url);throw e}
}
