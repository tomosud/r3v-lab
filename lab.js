'use strict';
const $=s=>document.querySelector(s), canvas=$('canvas'), gl=canvas.getContext('webgl2');
function fail(msg){$('#error').textContent=msg;throw Error(msg)}
if(!gl)fail('WebGL 2 が必要です。ブラウザのハードウェアアクセラレーションを確認してください。');
let p=gl.createProgram();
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
uniform vec3 eye;
uniform highp sampler2D paths;
uniform highp usampler2D tiles;
uniform bool binned,glass;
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
   ivec2 tile=ivec2(gl_FragCoord.xy/32.);
   int row=tile.x+tile.y*int(ceil(size.x/32.));
   int total=binned?int(texelFetch(tiles,ivec2(0,row),0).r):count;
   if(mode!=1)for(int j=0;j<total;j++){
     int i=binned?int(texelFetch(tiles,ivec2(j+1,row),0).r):j;
     vec4 src=texelFetch(paths,ivec2(0,i),0);
     vec3 u=texelFetch(paths,ivec2(1,i),0).xyz,q=eye-src.xyz,n=cross(v,u);
     vec3 flux=texelFetch(paths,ivec2(2,i),0).xyz;
     float vz=dot(v,u),z=dot(q,u);
     vec2 ends=(vec2(0.,src.w)-z)/(abs(vz)<1e-7?1e-7:vz);
     float t0=max(start,min(ends.x,ends.y)),t1=min(end,max(ends.x,ends.y));
     if(t1<=t0)continue;
     float sn=max(length(n),.00001);
     float D=dot(q,n/sn);
     float d=sqrt(D*D+w*w);
     if(d>=R)continue;
     float center=-dot(cross(q,u),n/sn);
     float h=sqrt(R*R-d*d);
     float x0=max(t0*sn-center,-h),x1=min(t1*sn-center,h);
     if(x1<=x0)continue;
     delta+=flux*(F(x1,d)-F(x0,d))/sn;
     beam+=flux*exp(-.5*D*D/(w*w))*.19947114/(w*sn)*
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
 if(glass && mode==0){
   vec3 c=eye+vec3(.22,0,0);
   float r=length(cross(c,v))/.43;
   light+=vec3(.22,.66,1.)*(.48*exp(-abs(r-1.)*170.)+.06*pow(min(r,1.),6.)*step(r,1.));
 }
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
const laser=p,ior=$('#ior'),bounce=$('#bounce'),bin=$('#bin');
const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
let times={},pending=[],epoch=0;
function report(){
 $('#times').textContent='ms · '+(timer?'GPU / CPU':'CPU送信')+'\n'+Object.entries(times).map(([k,v])=>k+' '+(v===0?'0.00':v<.01?'<.01':v.toFixed(2))).join('\n');
}
function poll(){
 const bad=gl.getParameter(timer.GPU_DISJOINT_EXT);
 pending=pending.filter(({q,k,id})=>{
   if(!bad&&!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))return true;
   if(!bad&&id===epoch)times[k]=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
   gl.deleteQuery(q);return false;
 });
 report();if(pending.length)requestAnimationFrame(poll);
}
function measure(k,fn){
 if(!timer){const t=performance.now();fn();times[k]=performance.now()-t;return}
 if(pending.length>=12){fn();return}
 const q=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,q);fn();gl.endQuery(timer.TIME_ELAPSED_EXT);
 if(!pending.length)requestAnimationFrame(poll);
 pending.push({q,k,id:epoch});
}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const add=(a,b,t)=>a.map((x,i)=>x+b[i]*t);
const scaleVec=(a,t)=>a.map(x=>x*t);
let rays=[],radius;
function segment(a,u,len,col){rays.push([...a,len,...u,0,...col,0])}
function sphere(){
 const center=[-.22,0,0],r=.43;
 function trace(a,u,inside,col,left){
   const q=add(a,center,-1),b=dot(q,u),disc=b*b-dot(q,q)+r*r;
   const len=disc<0?-1:-b+(inside?1:-1)*Math.sqrt(disc);
   if(len<.00001){segment(a,u,4,col);return}
   segment(a,u,len,col);
   const hit=add(a,u,len),N=scaleVec(add(hit,center,-1),(inside?-1:1)/r);
   const eta=inside?+ior.value:1/ior.value,c=-dot(N,u),k=1-eta*eta*(1-c*c);
   const ct=Math.sqrt(Math.max(k,0));
   const F=k<0?1:.5*(((eta*c-ct)/(eta*c+ct))**2+((eta*ct-c)/(eta*ct+c))**2);
   if(F<1)trace(hit,add(scaleVec(u,eta),N,eta*c-ct),!inside,scaleVec(col,1-F),left);
   if(left && F*Math.max(...col)>.00001)trace(hit,add(u,N,2*c),inside,scaleVec(col,F),left-1);
 }
 for(let i=-11;i<=11;i++){
   const t=i/11;
   trace([-1,.414*t,0],[1,0,0],false,[.15+.85*Math.max(0,t),.65,1-.94*Math.max(0,t)],+bounce.value);
 }
}
function texture(unit){
 const obj=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,obj);
 for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.NEAREST);
 return obj;
}
const pathTex=texture(1),tileTex=texture(2);
let binKey="",binAvg;
function bins(){
 const t=performance.now(),W=canvas.width,H=canvas.height,nx=Math.ceil(W/32),ny=Math.ceil(H/32);
 const key=[W,H,yaw,pitch].join(',');
 if(binKey===key){times['CPU 分割']=0;return binAvg}
 binKey=key;
 const stride=rays.length+1,data=new Uint16Array(nx*ny*stride);
 const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);

 const zoom=2.5*Math.min(H,W*.68);
 let entries=0;
 rays.forEach((ray,id)=>{
   const a=ray.slice(0,3),u=ray.slice(4,7),L=ray[3],steps=Math.ceil(L/.12);
   for(let i=0;i<steps;i++){
     const d=L*(i+.5)/steps,X=a[0]+d*u[0],Y=a[1]+d*u[1],Z=a[2]+d*u[2];
     if(Math.max(Math.abs(X),Math.abs(Y),Math.abs(Z))>1+radius+.061)continue;
     const r=radius+L/(2*steps),z=4-(X*sy+Z*cy)*cp-Y*sp;
     const vx=(X*cy-Z*sy)/z,vy=(Y*cp-(X*sy+Z*cy)*sp)/z;
     const cx=W/2+zoom*vx,cy0=H/2+zoom*vy;
     const dx=zoom*r*(1+Math.abs(vx))/(z-r),dy=zoom*r*(1+Math.abs(vy))/(z-r);
     const x0=Math.max(0,Math.floor((cx-dx)/32)),x1=Math.min(nx-1,Math.floor((cx+dx)/32));
     const y0=Math.max(0,Math.floor((cy0-dy)/32)),y1=Math.min(ny-1,Math.floor((cy0+dy)/32));
     for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
       const k=(x+y*nx)*stride;
       if(data[k]&&data[k+data[k]]===id)continue;
       data[k+(++data[k])]=id;entries++;
     }
   }
 });
 gl.activeTexture(gl.TEXTURE2);
 gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.R16UI,stride,nx*ny,0,gl.RED_INTEGER,gl.UNSIGNED_SHORT,data);
 times['CPU 分割']=performance.now()-t;
 return binAvg=entries/(nx*ny);
}
function build(){
 const n=+res.value,R=radius=6/n,kind=scene.selectedIndex,count=kind===2?1:21;
 p=laser;gl.useProgram(p);gl.activeTexture(gl.TEXTURE0);
 const data=new Float32Array(n*n*n*3);
 binKey="";rays=[];let t=performance.now();
 if(kind===3)sphere();else
 for(let i=0;i<count;i++){
   const t=count===1?0:i/10-1,angle=t*3;
   const y=kind===1?.27*Math.cos(angle):.18*t**3,z=kind===1?.27*Math.sin(angle):.08*t;
   const dy=kind===1?-.54*Math.sin(angle):-.58*t+.16*t**3-.14,dz=kind===1?.54*Math.cos(angle):.21*t;
   const l=Math.hypot(1,dy,dz),ax=1/l,ay=dy/l,az=dz/l;
   const col=kind===2?[.1,.75,1]:[.015+Math.exp(-7*(t-.78)**2),.015+.74*Math.exp(-6*(t+.12)**2),.01+Math.exp(-5*(t+.66)**2)];

   segment([-3*ax,y-3*ay,z-3*az],[ax,ay,az],6,col);
 }
 gl.activeTexture(gl.TEXTURE1);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,3,rays.length,0,gl.RGBA,gl.FLOAT,new Float32Array(rays.flat()));
 gl.uniform1i(loc('paths'),1);gl.uniform1i(loc('tiles'),2);
 gl.activeTexture(gl.TEXTURE0);
 times['CPU 光路']=performance.now()-t;t=performance.now();
 for(const ray of rays){
   const [x,y,z,len,ax,ay,az]=ray,col=ray.slice(8,11);
   let k=0;
   for(let c=0;c<n;c++)for(let b=0;b<n;b++)for(let a=0;a<n;a++){
     const X=(2*a+1)/n-1-x,Y=(2*b+1)/n-1-y,Z=(2*c+1)/n-1-z;
     const along=X*ax+Y*ay+Z*az; if(along<0||along>len){k+=3;continue}
     const h2=X*X+Y*Y+Z*Z-along*along+w*w,u=h2/(R*R);
     const K=u<1?(3.75-5*u+2.25*u*u)/R:1/Math.sqrt(h2);
     data[k++]+=K*col[0];data[k++]+=K*col[1];data[k++]+=K*col[2];
   }
 }
 gl.texImage3D(gl.TEXTURE_3D,0,gl.RGB16F,n,n,n,0,gl.RGB,gl.FLOAT,data);

 times['CPU 格子']=performance.now()-t;
 gl.uniform1i(loc('count'),rays.length);
 gl.uniform1f(loc('R'),R);gl.uniform1f(loc('w'),w);gl.uniform1f(loc('gain'),1);
 gl.uniform1i(loc('glass'),kind===3);
 draw();
}
function resize(){
 const scale=Math.min(devicePixelRatio,1280/canvas.clientWidth,2,1000/canvas.clientHeight);
 const W=Math.round(canvas.clientWidth*scale),H=Math.round(canvas.clientHeight*scale);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 gl.viewport(0,0,W,H);
}
function binsEnabled(){return bin.checked && mode!==1}
function draw(){
 if(water()){renderWater();return}
 resize();
 const avg=binsEnabled()?bins():rays.length;
 if(!binsEnabled())delete times['CPU 分割'];
 gl.uniform1i(loc('binned'),binsEnabled());
 $('#stats').textContent=mode===1?res.value+'³':avg.toFixed(1)+' / '+rays.length+' 本・'+res.value+'³';
 gl.uniform2f(loc('size'),canvas.width,canvas.height);
 gl.uniform3f(loc('eye'),4*Math.sin(yaw)*Math.cos(pitch),4*Math.sin(pitch),4*Math.cos(yaw)*Math.cos(pitch));
 gl.uniform1i(loc('mode'),mode);
 const single=scene.selectedIndex===2;
 gl.uniform1f(loc('fog'),fog.value*(single?.00064:.000022));
 gl.uniform1f(loc('power'),power.value*(single?.00075:.00019));
 for(const el of [fog,power,res])el.parentElement.querySelector('output').value=el.value+(el===res?'³':'%');
 buttons.forEach((b,i)=>b.classList.toggle('active',mode===i));
 measure('霧描画',()=>gl.drawArrays(gl.TRIANGLES,0,3)); report();
}

function program(v,f){
 p=gl.createProgram();shader(gl.VERTEX_SHADER,v);shader(gl.FRAGMENT_SHADER,f);
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))fail(gl.getProgramInfoLog(p));
 return p;
}
const waves=`
precision highp float;
uniform float time,amp,depth;
vec3 wave(vec2 x,vec2 k,float a,float phase){
 k*=1.04719755;
 float t=dot(x,k)-sqrt(9.81*length(k))*time+phase;
 return a*vec3(sin(t),k*cos(t));
}
vec3 sea(vec2 x){
 return amp*(wave(x,vec2(3,1),.072,1.)+wave(x,vec2(-1,4),.047,2.)+
 wave(x,vec2(5,-3),.03,3.)+wave(x,vec2(2,7),.019,0.)+
 wave(x,vec2(-7,4),.014,4.)+wave(x,vec2(-4,-8),.011,1.)+
 wave(x,vec2(9,5),.008,5.)+wave(x,vec2(-11,3),.005,2.));
}
`;
const project=program(waves+`
uniform int layers,mesh;
out vec2 before,after;
flat out vec2 cell;
void main(){
 int i=gl_InstanceID;
 cell=vec2(i%4,i/4);
 before=(vec2(gl_VertexID%(mesh+1),gl_VertexID/(mesh+1))/float(mesh)-.5)*10.;
 vec3 s=sea(before);
 vec3 ray=refract(vec3(0,-1,0),normalize(vec3(-s.y,1,-s.z)),1./1.333);
 float h=depth*(layers==1?1.:float(i)/15.);
 vec2 q=before+ray.xz*((h+s.x)/-ray.y);
 after=q;
 gl_Position=vec4(2.*(cell+q/6.+.5)/(layers==1?1.:4.)-1.,0,1);
}`,`
precision highp float;
in vec2 before,after;
flat in vec2 cell;
uniform float tileSize;
out vec4 col;
float area(vec2 x){return abs(determinant(mat2(dFdx(x),dFdy(x))));}
void main(){
 float density=area(before)/max(area(after),1e-10);
 if(any(notEqual(floor(gl_FragCoord.xy/tileSize),cell)))discard;
 col=vec4(density/15.);
}`);
const under=program(waves+`
void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1);}
`,waves+`
uniform sampler2D atlas,bed;
uniform vec2 size,angle;
uniform float mist;
uniform int mode;
out vec4 col;
float sliceAt(vec2 uv,float i){
 vec2 tile=vec2(mod(i,4.),floor(i*.25));
 return 15.*texture(atlas,(tile+clamp(fract(uv),.00261,.99739))*.25).r;
}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*size)/size.y;
 vec3 v=normalize(vec3(uv,.83));
 float a=angle.y;
 v.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*v.yz;
 v.xz=mat2(cos(angle.x),sin(angle.x),-sin(angle.x),cos(angle.x))*v.xz;
 if(mode==1)v=normalize(vec3(uv.x,-.85,uv.y));
 vec3 eye=vec3(0,depth*.68,0);
 float dist=min(18.,(v.y>0.?depth-eye.y:-eye.y)/(abs(v.y)<.0001?.0001:v.y));
 vec3 hit=eye+dist*v;
 vec3 water=vec3(.012,.17,.24),light=water;
 if(v.y<0.){
   vec2 q=hit.xz;
   float flux=15.*texture(bed,q/6.+.5).r;
   vec2 edge=abs(fract(q*1.4)-.5);
   float seam=smoothstep(.476,.498,max(edge.x,edge.y));
   light=vec3(.24,.72,.74)*(.12+.55*flux)*(1.-.29*seam);
 }else{
   vec3 s=sea(hit.xz);
   vec3 N=normalize(vec3(-s.y,1,-s.z));
   float sky=smoothstep(.62,.72,dot(v,N));
   light=mix(water,vec3(.34,.82,1.1),sky)+vec3(3.)*pow(max(0.,dot(v,N)),48.);
 }
 vec3 extinction=vec3(.37,.16,.115);
 light=mix(water,light,exp(-dist*extinction)*(1.-smoothstep(8.,18.,dist)));
 float sum=0.;
 if(mode!=1)for(int j=0;j<36;j++){
   float t=(float(j)+.5)*dist/36.;
   vec3 pt=eye+t*v;
   float z=clamp(15.*(1.-pt.y/depth),0.,14.999);
   vec2 q=pt.xz/6.+.5;
   float flux=mix(sliceAt(q,floor(z)),sliceAt(q,floor(z)+1.),fract(z));
   sum+=max(0.,flux-.93)*exp(-t*.32)*(1.-smoothstep(8.,18.,t));
 }
 if(mode==2)light=water*.25;
 light+=vec3(.19,.76,1.)*sum*dist/36.*mist;
 col=vec4(pow(1.-exp(-light),vec3(.55)),1);
}`);
const fb=gl.createFramebuffer();
function target(unit){
 const tex=texture(unit);
 for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
 gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,768,768);
 return tex;
}
const atlas=target(3),bed=target(4);
function mesh(n){
 const buffer=gl.createBuffer(),indices=[];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const a=x+y*(n+1),b=a+n+1;
   indices.push(a,b,a+1,b,b+1,a+1);
 }
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffer);
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
 return {buffer,n};
}
const coarse=mesh(88),fine=mesh(208);
const water=()=>scene.selectedIndex===4;
let time=0,last=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,frame=0;
function renderWater(){
 resize();
 const setup=prog=>{
   p=prog;gl.useProgram(p);
   gl.uniform1f(loc('time'),time);gl.uniform1f(loc('amp'),power.value/90);
   gl.uniform1f(loc('depth'),res.value/12);
 };
 setup(project);
 gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
 gl.viewport(0,0,768,768);
 function focus(tex,layers,{buffer,n}){
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
   gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform1i(loc('layers'),layers);
   gl.uniform1i(loc('mesh'),n);gl.uniform1f(loc('tileSize'),layers===1?768:192);
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffer);
   gl.drawElementsInstanced(gl.TRIANGLES,6*n*n,gl.UNSIGNED_SHORT,0,layers);
 }
 if(mode!==1)measure('水中集光',()=>focus(atlas,16,coarse));else delete times['水中集光'];
 if(mode!==2)measure('底面集光',()=>focus(bed,1,fine));else delete times['底面集光'];
 gl.disable(gl.BLEND);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 gl.viewport(0,0,canvas.width,canvas.height);
 setup(under);
 gl.uniform1i(loc('atlas'),3);gl.uniform1i(loc('bed'),4);
 gl.uniform2f(loc('angle'),yaw,pitch);gl.uniform2f(loc('size'),canvas.width,canvas.height);
 gl.uniform1i(loc('mode'),mode);gl.uniform1f(loc('mist'),fog.value*.006);
 measure('合成',()=>gl.drawArrays(gl.TRIANGLES,0,3));
 report();
}
function tick(now){
 if(!water()||paused)return;
 if(now-last>=32){time+=Math.min(.08,(now-last)*.001);last=now;renderWater()}
 frame=requestAnimationFrame(tick);
}
function controls(){
 const wet=water(),glass=scene.selectedIndex===3;
 $('#pause').hidden=!wet;$('#pause').textContent=paused?'再生':'一時停止';
 $('#binLabel').hidden=wet;
 $('#bounceLabel').hidden=$('#iorLabel').hidden=!glass;
 for(const el of [ior,bounce])el.nextElementSibling.value=el.value;
 const names=wet?['水中の散乱','波の高さ','水深']:['霧の散乱','ビームの強さ','格子の解像度'];
 [fog,power,res].forEach((el,i)=>{
   const label=el.previousElementSibling;
   label.firstChild.nodeValue=names[i]+' ';
   label.querySelector('output').value=i!==2?el.value+'%':wet?(el.value/12).toFixed(2)+' m':el.value+'³';
 });
 buttons.forEach((b,i)=>{
   b.hidden=wet&&i===3;b.textContent=(wet?['合成','底面','光の筋']:['合成','格子のみ','補正差分','ビーム'])[i]||'';
   b.classList.toggle('active',mode===i);
 });
 if(wet)$('#stats').textContent='水面屈折 · '+(mode===1?'底面': '16 層');
}
function start(){
 cancelAnimationFrame(frame);epoch++;times={};mode=0;yaw=.14;pitch=water()?.38:.13;
 controls();
 if(water()){renderWater();last=performance.now();frame=requestAnimationFrame(tick)}else build();
}
buttons.forEach((b,i)=>b.onclick=()=>{mode=i;epoch++;times=water()?{}:times;controls();draw()});
scene.onchange=start;
for(const el of [res,ior,bounce])el.oninput=()=>{controls();water()?draw():build()};
bin.onchange=draw;
fog.oninput=power.oninput=()=>{controls();draw()};
window.onresize=draw;
$('#pause').onclick=()=>{
 paused=!paused;controls();cancelAnimationFrame(frame);last=performance.now();frame=requestAnimationFrame(tick);
};
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
canvas.onpointermove=e=>{
 if(!canvas.hasPointerCapture(e.pointerId))return;
 yaw-=e.movementX*.008;pitch=Math.max(-1.4,Math.min(1.4,pitch+e.movementY*.008));draw();
};
$('#reset').onclick=()=>{
 for(const el of [power,fog,res,ior,bounce])el.value=el.defaultValue;
 bin.checked=true;time=0;start();
};
start();
