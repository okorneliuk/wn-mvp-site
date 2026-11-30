// Timestamps in context sample frames keep preview audio on the same clock as video.
class Playback extends AudioWorkletProcessor {
  constructor(){super();this.queue=[];this.port.onmessage=({data})=>this.queue.push(data);}
  process(_,outputs){
    const [left,right]=outputs[0];
    let offset=0;
    while(this.queue.length && offset<left.length){
      const {start,samples}=this.queue[0],n=samples.length/2;
      const index=currentFrame+offset-start;
      if(index>=n){this.queue.shift();continue}
      if(index<0){offset+=Math.min(-index,left.length-offset);continue}
      const length=Math.min(n-index,left.length-offset);
      left.set(samples.subarray(index,index+length),offset);
      right.set(samples.subarray(n+index,n+index+length),offset);
      offset+=length;
    }
    return true;
  }
}
registerProcessor('wn-playback',Playback);
