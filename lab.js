'use strict';
const $=s=>document.querySelector(s), canvas=$('canvas'), gl=canvas.getContext('webgl2');
function fail(msg){$('#error').textContent=msg;throw Error(msg)}
if(!gl)fail('WebGL 2 が必要です。ブラウザのハードウェアアクセラレーションを確認してください。');
const p=gl.createProgram();
function shader(type,src){
  const s=gl.createShader(type);
  gl.shaderSource(s,'#version 300 es\n'+src);
  gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))fail(gl.getShaderInfoLog(s));
  gl.attachShader(p,s);
}
shader(gl.VERTEX_SHADER,`
void main(){
 vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(v*2.-1.,0,1);
}`);
shader(gl.FRAGMENT_SHADER,`
precision highp float;
uniform highp sampler3D grid;
uniform vec3 origin[21],axis[21],rgb[21],eye;
uniform vec2 size;
uniform float R,w,fog,power,gain;
uniform int count,mode;
out vec4 color;

// Primitive of 1/h - K for a uniform medium.
float F(float x,float d){
 float e=d*d/(R*R),y=x*x/(R*R);
 return asinh(x/d)-x/R*(3.75-5.*(e+y/3.)+2.25*(e*e+2.*e*y/3.+y*y/5.));
}
float erf(float x){
 float t=1./(1.+.3275911*abs(x));
 return sign(x)*(1.-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*exp(-x*x));
}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*size)/min(size.y,size.x*.68);
 vec3 f=normalize(-eye),right=normalize(cross(f,vec3(0,1,0)));
 vec3 v=normalize(2.5*f+right*uv.x+cross(right,f)*uv.y);
 vec3 a=(-1.-eye)/v,b=(1.-eye)/v,lo=min(a,b),hi=max(a,b);
 float start=max(max(lo.x,lo.y),lo.z),end=min(min(hi.x,hi.y),hi.z);
 vec3 base=vec3(0),delta=vec3(0),beam=vec3(0);
 if(end>start){
   if(mode<=1){
     float dt=(end-start)/36.;
     for(int j=0;j<=36;j++){
       float c=j==0||j==36?1.:(j%3==0?2.:3.);
       base+=c*texture(grid,.5+.5*(eye+v*(start+float(j)*dt))).rgb;
     }
     base*=dt*.375*gain;
   }
   if(mode!=1)for(int i=0;i<21;i++){
     if(i>=count)break;
     vec3 u=axis[i],q=eye-origin[i],n=cross(v,u);
     float sn=max(length(n),.00001);
     float D=dot(q,n/sn);
     float d=sqrt(D*D+w*w);
     if(d>=R)continue;
     float center=-dot(cross(q,u),n/sn);
     float h=sqrt(R*R-d*d);
     float x0=max(start*sn-center,-h),x1=min(end*sn-center,h);
     if(x1<=x0)continue;
     delta+=rgb[i]*(F(x1,d)-F(x0,d))/sn;
     beam+=rgb[i]*exp(-.5*D*D/(w*w))*.19947114/(w*sn)*
       (erf(.70710678*x1/w)-erf(.70710678*x0/w));
   }
 }
 vec3 light=fog*(base+delta)+power*beam;
 if(mode==1)light=fog*base;
 if(mode==2){
   float s=dot(delta,vec3(.333));
   light=abs(s)*1.3*(s>0.?vec3(.1,.84,1):vec3(1,.12,.05));
 }
 if(mode==3)light=power*beam;
 color=vec4(pow(1.-exp(-max(light,vec3(0))),vec3(.55))+vec3(.016,.023,.042),1);
}`);
gl.linkProgram(p);
if(!gl.getProgramParameter(p,gl.LINK_STATUS))fail(gl.getProgramInfoLog(p));
gl.useProgram(p);
gl.bindVertexArray(gl.createVertexArray());
const loc=k=>gl.getUniformLocation(p,k);
gl.bindTexture(gl.TEXTURE_3D,gl.createTexture());
for(const key of ['S','T','R'])gl.texParameteri(gl.TEXTURE_3D,gl['TEXTURE_WRAP_'+key],gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
const scene=$('#scene'),res=$('#res'),fog=$('#fog'),power=$('#power'),buttons=[...document.querySelectorAll('#modes button')];
let yaw=.14,pitch=.13,mode=0;
const w=.004;
function build(){
 const n=+res.value,R=6/n,kind=scene.selectedIndex,count=kind===2?1:21;
 const origins=[],axes=[],colors=[],data=new Float32Array(n*n*n*3);
 for(let i=0;i<count;i++){
   const t=count===1?0:i/10-1,angle=t*3;
   const y=kind===1?.27*Math.cos(angle):.18*t**3,z=kind===1?.27*Math.sin(angle):.08*t;
   const dy=kind===1?-.54*Math.sin(angle):-.58*t+.16*t**3-.14,dz=kind===1?.54*Math.cos(angle):.21*t;
   const l=Math.hypot(1,dy,dz),ax=1/l,ay=dy/l,az=dz/l;
   const col=kind===2?[.1,.75,1]:[.015+Math.exp(-7*(t-.78)**2),.015+.74*Math.exp(-6*(t+.12)**2),.01+Math.exp(-5*(t+.66)**2)];
   origins.push(0,y,z);axes.push(ax,ay,az);colors.push(...col);
   let k=0;
   for(let c=0;c<n;c++)for(let b=0;b<n;b++)for(let a=0;a<n;a++){
     const X=(2*a+1)/n-1,Y=(2*b+1)/n-1-y,Z=(2*c+1)/n-1-z;
     const h2=X*X+Y*Y+Z*Z-(X*ax+Y*ay+Z*az)**2+w*w,u=h2/(R*R);
     const K=u<1?(3.75-5*u+2.25*u*u)/R:1/Math.sqrt(h2);
     for(let j=0;j<3;j++)data[k++]+=K*col[j];
   }
 }
 gl.texImage3D(gl.TEXTURE_3D,0,gl.RGB16F,n,n,n,0,gl.RGB,gl.FLOAT,data);
 for(const [key,values] of Object.entries({origin:origins,axis:axes,rgb:colors}))gl.uniform3fv(loc(key),values);
 gl.uniform1i(loc('count'),count);
 gl.uniform1f(loc('R'),R);gl.uniform1f(loc('w'),w);gl.uniform1f(loc('gain'),1);
 $('#stats').textContent=count+' beams  /  '+n+'³ voxels';
 draw();
}
function draw(){
 const scale=Math.min(devicePixelRatio,1400/canvas.clientWidth,2);
 canvas.width=Math.round(canvas.clientWidth*scale);canvas.height=Math.round(canvas.clientHeight*scale);
 gl.viewport(0,0,canvas.width,canvas.height);
 gl.uniform2f(loc('size'),canvas.width,canvas.height);
 gl.uniform3f(loc('eye'),4*Math.sin(yaw)*Math.cos(pitch),4*Math.sin(pitch),4*Math.cos(yaw)*Math.cos(pitch));
 gl.uniform1i(loc('mode'),mode);
 const single=scene.selectedIndex===2;
 gl.uniform1f(loc('fog'),fog.value*(single?.00064:.000022));
 gl.uniform1f(loc('power'),power.value*(single?.00075:.00019));
 for(const el of [fog,power,res])el.parentElement.querySelector('output').value=el.value+(el===res?'³':'%');
 buttons.forEach((b,i)=>b.classList.toggle('active',mode===i));
 gl.drawArrays(gl.TRIANGLES,0,3);
}
buttons.forEach((b,i)=>b.onclick=()=>{mode=i;draw()});
scene.onchange=res.oninput=build;
power.oninput=fog.oninput=window.onresize=draw;
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
canvas.onpointermove=e=>{
 if(!canvas.hasPointerCapture(e.pointerId))return;
 yaw-=e.movementX*.008;pitch=Math.max(-1.4,Math.min(1.4,pitch+e.movementY*.008));draw();
};
$('#reset').onclick=()=>{
 yaw=.14;pitch=.13;mode=scene.selectedIndex=0;
 for(const el of [power,fog,res])el.value=el.defaultValue;
 build();
};
build();
