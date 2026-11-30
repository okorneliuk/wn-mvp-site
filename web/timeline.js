// Pointer gestures emit a single document change on release so Undo restores the full drag.
export function bindTimeline({documentState,onTrim,onPosition,onSeek,onTransform,canEdit}){
  const scroll=document.querySelector('.track-scroll');
  const fingers=new Map();let pinch,drag,zoom=1,suppress=false;
  const distance=()=>{const [a,b]=[...fingers.values()];return Math.abs(a-b)};
  function resize(value){zoom=Math.max(1,Math.min(12,value));scroll.style.setProperty('--zoom',zoom);}
  const times=()=>Number(document.querySelector('#scrub').max);
  function snap(t,width){
    const tolerance=times()*7/width,anchors=[0,times(),Number(document.querySelector('#scrub').value)];
    for(const el of scroll.querySelectorAll('.clip')){
      const left=parseFloat(el.style.left)*times()/100;
      anchors.push(left,left+parseFloat(el.style.width)*times()/100);
    }
    const nearest=anchors.reduce((a,b)=>Math.abs(a-t)<Math.abs(b-t)?a:b);
    return Math.abs(nearest-t)<=tolerance?nearest:t;
  }
  scroll.addEventListener('pointerdown',e=>{
    if(!canEdit())return;
    fingers.set(e.pointerId,e.clientX);
    if(fingers.size===2){pinch={distance:distance()||1,zoom};drag=null;scroll.setPointerCapture(e.pointerId);return;}
    const el=e.target.closest('.clip');
    if(!el){const rail=e.target.closest('.rail');if(rail){const r=rail.getBoundingClientRect();onSeek(Math.round(snap(times()*(e.clientX-r.left)/r.width,r.width)));}return;}
    const r=el.getBoundingClientRect(),c=documentState().clips.find(c=>c.id===Number(el.dataset.id));
    const side=e.clientX-r.left<Math.min(12,r.width/3)?'in':r.right-e.clientX<Math.min(12,r.width/3)?'out':'move';
    drag={id:e.pointerId,x:e.clientX,c,side,width:el.parentNode.clientWidth,at:parseFloat(el.style.left)*times()/100};
    el.setPointerCapture(e.pointerId);
  });
  scroll.addEventListener('pointermove',e=>{
    if(fingers.has(e.pointerId))fingers.set(e.pointerId,e.clientX);
    if(pinch&&fingers.size===2)resize(pinch.zoom*distance()/pinch.distance);
  });
  scroll.addEventListener('pointerup',e=>{
    fingers.delete(e.pointerId);if(pinch){pinch=null;drag=null;return;}
    if(drag?.id!==e.pointerId)return;
    const {x,c,side,width,at}=drag;drag=null;
    if(Math.abs(e.clientX-x)<5)return;
    const d=(e.clientX-x)*times()/width;
    suppress=true;setTimeout(()=>{suppress=false},0);
    if(side==='move'){if(c.lane)onPosition(c.id,Math.max(0,snap(at+d,width)));return;}
    const edge=side==='in'?at:at+c.end-c.start;
    onTrim(c.id,side,Math.max(0,Math.round((side==='in'?c.start:c.end)+snap(edge+d,width)-edge)));
  });
  scroll.addEventListener('pointercancel',e=>{fingers.delete(e.pointerId);drag=null;pinch=null;});
  scroll.addEventListener('click',e=>{if(suppress){e.preventDefault();e.stopImmediatePropagation();}},true);
  scroll.addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();resize(zoom*Math.exp(-e.deltaY*.01));}},{passive:false});
  const canvas=document.querySelector('#preview');let origin;
  canvas.addEventListener('pointerdown',e=>{if(!canEdit())return;origin={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointerup',e=>{if(!origin)return;onTransform((e.clientX-origin.x)/canvas.clientWidth,(e.clientY-origin.y)/canvas.clientHeight);origin=null;});
  canvas.addEventListener('pointercancel',()=>{origin=null});
}
