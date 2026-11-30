import {movieHeader} from './movie.js';
function preceding(times,time) {
  let a=0,b=times.length-1;
  while(a+1<b){const m=(a+b)>>1;if(times[m]<=time)a=m;else b=m;}
  return a;
}
export async function audioReader(source,tools,context) {
  const moov=await movieHeader(source.file);
  if(moov){
    const ix=JSON.parse(tools.audio_index(moov));
    if(!ix)return null;
    const cfg={codec:'mp4a.40.2',sampleRate:ix.rate,numberOfChannels:ix.channels,description:new Uint8Array(ix.config)};
    if(!globalThis.AudioDecoder||!(await AudioDecoder.isConfigSupported(cfg)).supported)throw Error('AAC decoding is unavailable for '+source.meta.name);
    let cache;
    return async(time,extent)=>{
      if(cache && time>=cache.start && time+extent<=cache.end)return cache;
      const first=preceding(ix.times,time*ix.scale/1e6+ix.media_start);
      const last=Math.min(ix.sizes.length,preceding(ix.times,(time+Math.max(extent,650000))*ix.scale/1e6+ix.media_start)+2);
      const channels=[[],[]];let length=0,rate=cfg.sampleRate,error;
      const decoder=new AudioDecoder({error:e=>{error=e},output:data=>{
        try{rate=data.sampleRate;for(let ch=0;ch<2;ch++){
          const plane=new Float32Array(data.numberOfFrames);data.copyTo(plane,{planeIndex:Math.min(ch,data.numberOfChannels-1),format:'f32-planar'});channels[ch].push(plane);
        }length+=data.numberOfFrames;}finally{data.close()}
      }});
      decoder.configure(cfg);
      try{
        for(let i=Math.max(0,first-1);i<last;i++){
          const data=await source.file.slice(ix.offsets[i],ix.offsets[i]+ix.sizes[i]).arrayBuffer();
          decoder.decode(new EncodedAudioChunk({type:'key',timestamp:Math.round(ix.times[i]*1e6/ix.scale),data}));
        }await decoder.flush();if(error)throw error;
      }finally{if(decoder.state!=='closed')decoder.close()}
      const start=(ix.times[Math.max(0,first-1)]-ix.media_start)*1e6/ix.scale;
      cache={start,end:start+length*1e6/rate,rate,planes:channels.map(parts=>{const out=new Float32Array(length);let i=0;for(const part of parts){out.set(part,i);i+=part.length}return out})};
      return cache;
    };
  }
  if(source.file.size>32e6||source.meta.duration>600e6)throw Error('Use AAC in MP4/M4A for large audio files.');
  const buffer=await context.decodeAudioData(await source.file.arrayBuffer());
  return async()=>({start:0,rate:buffer.sampleRate,planes:[buffer.getChannelData(0),buffer.getChannelData(Math.min(1,buffer.numberOfChannels-1))]});
}
