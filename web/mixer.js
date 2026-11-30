import {audioReader} from './audio.js';

export async function prepareReaders(doc,sources,tools,clock) {
  const readers=new Map();
  for(const c of doc.clips){
    if(!c.source||c.source.kind==='image'||c.volume===0||readers.has(c.source.key))continue;
    readers.set(c.source.key,await audioReader(sources.get(c.source.key),tools,clock));
  }
  return readers;
}
export async function mixAudio(readers,tools,active,timestamp,count){
  const samples=new Float32Array(count*2);
  for(let j=0;j<count;j+=128){
    const n=Math.min(128,count-j),t=timestamp+j*1e6/48000;
    const layers=active(t),tail=active(t+(n-1)*1e6/48000);
    for(const f of layers){
      const read=readers.get(f.source);if(!read)continue;
      const last=tail.find(k=>k.id===f.id)||f;
      if(!f.gain&&!last.gain)continue;
      const block=await read(f.time,n*Math.max(f.rate,last.rate)*1e6/48000);
      const offset=(f.time-block.start)*block.rate/1e6,start=Math.max(0,Math.floor(offset));
      const step=f.rate*block.rate/48000,acc=(last.rate-f.rate)*block.rate/48000/Math.max(1,n-1);
      for(let ch=0;ch<2;ch++){
        const input=block.planes[ch].subarray(start,start+Math.ceil(n*Math.max(step,step+n*acc))+3);
        tools.mix(input,samples.subarray(ch*count+j,ch*count+j+n),offset-start,step,acc,f.gain,last.gain);
      }
    }
  }
  return samples;
}
