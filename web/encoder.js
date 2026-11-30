import {openAac} from './aac.js';

// The caller waits for each batch before submitting another.
let video, audio, packets=[];
function collect(track,chunk,meta) {
  const data=new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  packets.push({track,time:chunk.timestamp,duration:chunk.duration,key:chunk.type==='key',data,
    config:meta?.decoderConfig?.description?new Uint8Array(meta.decoderConfig.description):null});
}
let failed;
self.onmessage=async ({data:m})=>{
  try {
    if(m.type==='open'){
      const v={codec:'avc1.420028',width:m.width,height:m.height,bitrate:m.bitrate,framerate:m.fps,latencyMode:'realtime',avc:{format:'avc'}};
      if(!self.VideoEncoder || !(await VideoEncoder.isConfigSupported(v)).supported) throw Error('H.264 encoding is unavailable at this resolution.');
      video=new VideoEncoder({output:(c,d)=>collect(1,c,d),error:e=>{failed=e}});video.configure(v);
      if(m.audio){
        audio=await openAac(packet=>packets.push({track:2,...packet}),error=>{failed=error});
      }
    }else if(m.type==='batch'){
      for(const item of m.items){
        video.encode(item.frame,{keyFrame:item.key});item.frame.close();
        if(item.samples)audio.encode(item.samples,item.timestamp);
      }
      // Keep the native audio encoder running between batches to avoid padding every batch.
      while(video.encodeQueueSize>2 || (audio?.encodeQueueSize||0)>2) await new Promise(r=>setTimeout(r,1));
    }else{
      await video.flush();if(audio)await audio.flush();video.close();audio?.close();
    }
    if(failed)throw failed;
    self.postMessage({packets},packets.map(p=>p.data.buffer));
    packets=[];
  }catch(e){self.postMessage({error:e.message});}
};
