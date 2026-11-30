// Canvas uploads remain browser-owned throughout composition.
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {alpha:false, preserveDrawingBuffer:true});
    if (!gl) throw Error('WebGL2 is required for video preview on this device.');
    this.gl = gl;
    const shader = (type, source) => {
      const result = gl.createShader(type);
      gl.shaderSource(result, source);
      gl.compileShader(result);
      if (!gl.getShaderParameter(result,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(result));
      return result;
    };
    const vertex = shader(gl.VERTEX_SHADER,`#version 300 es
      uniform vec2 size,center,res;uniform float angle;out vec2 uv;
      void main(){vec2 p=vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1));uv=p;
      vec2 q=(p-.5)*size;float c=cos(angle),s=sin(angle);
      vec2 pixel=center+vec2(c*q.x-s*q.y,s*q.x+c*q.y);
      gl_Position=vec4((pixel/res*2.-1.)*vec2(1.,-1.),0.,1.);}`);
    const fragment = shader(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;in vec2 uv;out vec4 pixel;uniform sampler2D tex;
      uniform vec4 grade;uniform float opacity;
      void main(){vec4 c=texture(tex,uv);vec3 rgb=(c.rgb*exp2(grade.x)-.5)*grade.y+.5;
      rgb=mix(vec3(dot(rgb,vec3(.2126,.7152,.0722))),rgb,grade.z);
      rgb+=grade.w*vec3(.22,0.,-.22);pixel=vec4(rgb,c.a*opacity);}`);
    this.program = gl.createProgram();
    for (const s of [vertex, fragment]) gl.attachShader(this.program,s);
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(this.program));
    gl.useProgram(this.program);
    this.uniform = Object.fromEntries(['size','center','res','angle','opacity','grade'].map(k=>[k,gl.getUniformLocation(this.program,k)]));
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D,key,value);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    this.text = document.createElement('canvas');
  }
  label(frame,width,height) {
    const font = Math.max(8,Math.round(height*frame.font_size));
    const lines = frame.title.split('\n');
    const ctx = this.text.getContext('2d');
    ctx.font = '600 '+font+'px sans-serif';
    this.text.width=Math.max(1,Math.ceil(Math.min(width*2,Math.max(...lines.slice(0,100).map(l=>ctx.measureText(l).width))+8)));
    this.text.height=Math.min(height*2,Math.ceil(font*1.35*lines.length));
    ctx.font='600 '+font+'px sans-serif';ctx.textBaseline='top';ctx.textAlign='center';ctx.fillStyle=frame.color;
    lines.slice(0,100).forEach((line,i)=>ctx.fillText(line,this.text.width/2,i*font*1.35));
    return this.text;
  }
  draw(frames,sourceFor) {
    const {gl,uniform:u,canvas}=this;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clearColor(.022,.026,.032,1);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.res,canvas.width,canvas.height);
    for(const f of frames) {
      if(f.kind==='audio') continue;
      const src=f.kind==='text'?this.label(f,canvas.width,canvas.height):sourceFor(f);
      if(!src || (src.readyState!==undefined && src.readyState<2)) continue;
      const w=src.videoWidth||src.naturalWidth||src.width,h=src.videoHeight||src.naturalHeight||src.height;
      if(!w||!h) continue;
      const scale=f.pose.scale*(f.kind==='text'?1:(f.fill?Math.max:Math.min)(canvas.width/w,canvas.height/h));
      gl.uniform2f(u.size,w*scale,h*scale);gl.uniform2f(u.center,canvas.width*f.pose.x,canvas.height*f.pose.y);
      gl.uniform1f(u.angle,f.pose.rotation*Math.PI/180);gl.uniform1f(u.opacity,f.pose.opacity);
      gl.uniform4f(u.grade,f.exposure,f.contrast,f.saturation,f.warmth);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  }
}
