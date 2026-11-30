// MP4/MOV metadata is small relative to mdat. Skip over mdat without reading it.
export async function movieHeader(file) {
  let recognized=false;
  for(let offset=0;offset+8<=file.size;){
    const view=new DataView(await file.slice(offset,offset+16).arrayBuffer());
    let size=view.getUint32(0),header=8;
    const type=String.fromCharCode(...new Uint8Array(view.buffer,4,4));
    if(size===1 && view.byteLength>=16){size=Number(view.getBigUint64(8));header=16;}
    if(size===0)size=file.size-offset;
    if(size<header||offset+size>file.size)break;
    if(type==='ftyp')recognized=true;
    if(type==='moov'){
      if(size>32*1024*1024)throw Error('Movie metadata exceeds the mobile memory limit.');
      return new Uint8Array(await file.slice(offset+header,offset+size).arrayBuffer());
    }
    offset+=size;
  }
  if(recognized)throw Error('Missing movie sample table.');
}

// Seek inside the sample's presentation interval to avoid rounding at boundaries.
export function frameTime(source,timeUs,duration){
  const times=source.frameStarts;
  if(!times?.length)return Math.max(0,Math.min(duration-0.000001,timeUs/1e6));
  let lo=0,hi=times.length;
  while(lo+1<hi){
    const mid=Math.floor((lo+hi)/2);
    if(times[mid]<=timeUs)lo=mid;else hi=mid;
  }
  const start=Math.max(0,times[lo]),end=Math.min(duration*1e6,times[lo+1]??duration*1e6);
  return Math.max(0,Math.min(duration-0.000001,(start+end)/2e6));
}
