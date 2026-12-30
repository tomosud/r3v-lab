import {trace,planes,center,rad,bk7} from './optics.js';
const vertex=`#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.,0,1);}`;
const common=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
uniform sampler2D paths,source,cache;
uniform usampler2D offsets,links;
uniform int count,N;
uniform float w,R,fog;
out vec4 result;
const float pi=3.14159265;
float sq(float a){return a*a;}
vec3 texel(sampler2D tex,ivec3 p){
 p=clamp(p,ivec3(0),ivec3(N-1));
 return texelFetch(tex,ivec2(p.x,p.y+p.z*N),0).rgb;
}
float K(float d){
 float u=sq(d/R);
 return d<R?(3.75-5.*u+2.25*u*u)/R:1./d;
}
`;
const deposit=common+`
void main(){
 ivec2 h=ivec2(gl_FragCoord.xy);
 vec3 p=(vec3(h.x,h.y%N,h.y/N)+.5)*2./float(N)-1.;
 vec3 light=vec3(0);
 for(int i=0;i<count;i++){
   vec4 a=texelFetch(paths,ivec2(0,i),0),b=texelFetch(paths,ivec2(1,i),0);
   vec3 q=p-a.xyz;
   float z=dot(q,b.xyz),d=sqrt(max(0.,dot(q,q)-z*z)+w*w);
   float theta=atan(a.w-z,d)+atan(z,d);
   light+=texelFetch(paths,ivec2(2,i),0).rgb*(K(d)*theta/pi*exp(-fog*(d+clamp(z,0.,a.w)))*b.w);
 }
 result=vec4(light,1.);
}`;
const bounce=common+`
void main(){
 ivec2 h=ivec2(gl_FragCoord.xy);
 ivec3 p=ivec3(h.x,h.y%N,h.y/N);
 vec3 light=vec3(0);
 for(int i=0;i<3;i++){
   ivec3 v=ivec3(0);v[i]=1;
   light+=texel(cache,p+v)+texel(cache,p-v);
 }
 result=vec4(texel(source,p)+light*(.65*(1.-exp(-fog*1.6))/6.),1.);
}`;
const image=common+`
uniform vec3 C,eye,ior;
uniform vec4 plane[5];
uniform float rad,zoom,exposure;
uniform vec2 dim;
uniform bool split;
uniform int depth;
vec3 field(vec3 p){
 vec3 a=(p*.5+.5)*float(N)-.5;
 ivec3 k=ivec3(floor(a));vec3 f=fract(a);
 vec3 val=vec3(0.);
 for(int i=0;i<8;i++){
   ivec3 j=ivec3(i&1,(i>>1)&1,i>>2);
   vec3 u=mix(1.-f,f,vec3(j));
   val+=texel(cache,k+j)*u.x*u.y*u.z;
 }
 return val;
}
float erf(float x){
 float t=1./(1.+.3275911*abs(x));
 return sign(x)*(1.-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*exp(-x*x));
}
vec2 F(float x,float d){
 float e=sq(d/R),y=sq(x/R),u=e+y;
 return vec2(asinh(x/d)-x/R*(3.75-5.*(e+y/3.)+2.25*(e*e+2.*e*y/3.+y*y/5.)),
 sqrt(d*d+x*x)-R*u*(1.875-1.25*u+.375*u*u));
}
float weight(float x,float d,float z,float c,float L,float sn,float bias){
 float h=length(vec2(d,x)),t=z+c*x/sn;
 return (atan(L-t,h)+atan(t,h))/pi*exp(-fog*(h+clamp(t,0.,L)+x/sn+bias));
}
vec3 line(int i,vec3 o,vec3 v,float t0,float t1,float width,float L){
 vec4 a=texelFetch(paths,ivec2(0,i),0),b=texelFetch(paths,ivec2(1,i),0);
 vec3 q=o-a.xyz,u=b.xyz,n=cross(v,u);
 float sn=max(length(n),.000001);
 n/=sn;
 float D=dot(n,q);
 if(abs(D)>R)return vec3(0);
 float c=dot(u,v),z=dot(q,u),s=-dot(cross(q,u),n)/sn;
 float d=sqrt(D*D+w*w);
 float h=sqrt(max(0.,R*R-d*d));
 // The block of the closest point owns this integral.
 float nearest=clamp(s,0.,L);
 float axial=z+nearest*c;
 if(axial<0.)nearest=clamp(-dot(q,v),0.,L);
 if(axial>a.w)nearest=clamp(a.w*c-dot(q,v),0.,L);
 if(nearest<t0||(nearest>=t1&&t1<L))return vec3(0);
 vec3 delta=q+v*nearest-u*clamp(z+c*nearest,0.,a.w);
 if(dot(delta,delta)>R*R)return vec3(0);
 float x0=max(-h,-s*sn),x1=min(h,(L-s)*sn);
 if(x0>=x1)return vec3(0);
 float zc=z+c*s,ref=clamp(s,0.,L);
 float dx=x1-x0;
 float scatter=0.;
 for(int k=0;k<3;k++){
   float l=x0+dx*float(k)/3.,r=l+dx/3.;
   float fl=weight(l,d,zc,c,a.w,sn,s-ref),fr=weight(r,d,zc,c,a.w,sn,s-ref);
   float slope=(fr-fl)/(r-l);
   scatter+=dot(vec2(fl-slope*l,slope),F(r,d)-F(l,d));
 }
 float direct=0.;
 vec2 e=(vec2(0,a.w)-z)/(abs(c)<1e-7?1e-7:c);
 float l=max(x0,(min(e.x,e.y)-s)*sn),r=min(x1,(max(e.x,e.y)-s)*sn);
 if(r>l){
   vec3 da=texelFetch(paths,ivec2(3,i),0).xyz,db=texelFetch(paths,ivec2(4,i),0).xyz;
   float gap=abs(dot(mix(da,db,clamp(zc/a.w,0.,1.)),n));
   float m=.70710678/width;
   float radial=gap<.0001?exp(-.5*sq(D/width))*.39894228/width:
        .5*(erf((D+gap*.5)*m)-erf((D-gap*.5)*m))/gap;
   direct=radial*.5*(erf(r*m)-erf(l*m))*exp(-fog*clamp(zc,0.,a.w));
 }
 vec3 flux=texelFetch(paths,ivec2(2,i),0).rgb;
 return flux*b.w*exp(-fog*ref)*(.052*scatter*fog+.095*direct)/sn;
}
vec3 volume(vec3 o,vec3 v,float L,float width){
 vec3 val=vec3(0);
 float dt=L/18.;
 for(int i=0;i<=18;i++){
   float t=float(i)*dt;
   val+=field(o+t*v)*exp(-fog*t)*(i==0||i==18?1.:(i%3==0?2.:3.));
 }
 val*=dt*.375*.052*fog;
 if(!split){
   for(int i=0;i<count;i++)val+=line(i,o,v,0.,L,width,L);
 }else{
   // Traverse only blocks pierced by the current camera segment.
   const int B=12;
   vec3 dv=sign(v+1e-15)*max(abs(v),vec3(1e-8));
   ivec3 cell=clamp(ivec3((o+1.)*6.),ivec3(0),ivec3(B-1)),stepI=ivec3(sign(dv));
   vec3 inc=1./(6.*abs(dv)),nextT=((vec3(cell)+step(vec3(0.),dv))/6.-1.-o)/dv;
   float lo=0.;
   for(int k=0;k<37;k++){
     float hi=min(L,min(nextT.x,min(nextT.y,nextT.z)));
     uvec2 range=texelFetch(offsets,ivec2(cell.x,cell.y+cell.z*B),0).xy;
     for(uint j=range.x;j<range.y;j++){
       int i=int(texelFetch(links,ivec2(j%1024u,j/1024u),0).r);
       val+=line(i,o,v,lo,hi,width,L);
     }
     if(hi>=L)break;
     int ax=nextT.x<=hi?0:(nextT.y<=hi?1:2);
     nextT[ax]+=inc[ax];cell[ax]+=stepI[ax];
     if(cell[ax]<0||cell[ax]>=B)break;
     lo=hi;
   }
 }
 return max(vec3(0.),val);
}
float hit(vec3 o,vec3 v,int inside,out int obj,out vec3 normal){
 vec3 wall=(sign(v)-o)/(v+1e-12);
 float len=min(wall.x,min(wall.y,wall.z));
 obj=0;normal=-sign(v)*step(wall,vec3(len));
 vec3 q=o-C;
 float b=dot(q,v),D=b*b-dot(q,q)+rad*rad;
 if(D>0.){
   float s=-b+(inside==1?1.:-1.)*sqrt(D);
   if(s>.00001&&s<len){len=s;obj=1;normal=normalize(q+s*v);}
 }
 float lo=-1e5,hi=1e5;vec3 nearN=vec3(0),farN=vec3(0);
 for(int i=0;i<5;i++){
   vec3 n=plane[i].xyz;
   float k=dot(n,v),t=(plane[i].w-dot(n,o))/(k+1e-12);
   if(k<0.&&t>lo){lo=t;nearN=n;}
   if(k>=0.&&t<hi){hi=t;farN=n;}
 }
 float t=inside==2?hi:lo;
 if(lo<hi&&t>.00001&&t<len){len=t;obj=2;normal=inside==2?farN:nearN;}
 if(inside!=0)normal=-normal;
 return len;
}
vec3 room(vec3 p,vec3 n){
 vec2 uv=abs(n.y)>.5?p.xz:(abs(n.x)>.5?p.zy:p.xy);
 vec2 f=abs(fract(uv*4.)-.5);
 float strip=smoothstep(.47,.5,max(f.x,f.y));
 vec3 base=vec3(.036,.039,.046)*(.75+.25*strip+.45*uv.y);
 if(n.y<-.5)base+=vec3(.9,.94,1.)*(1.-smoothstep(.055,.095,abs(abs(uv.x)-.62)));
 if(abs(n.x)>.5)base+=vec3(.35,.42,.58)*(1.-smoothstep(.01,.03,abs(uv.y-.56)));
 if(n.z>.5)base+=vec3(.16,.24,.33)*exp(-sq((uv.y+.31)/.055));
 return base+.08*field(p);
}
struct Ray{vec3 o;vec3 v;vec3 gain;int medium;int level;};
vec3 camera(vec3 v,float width){
 vec3 edge=(-sign(v)-eye)/(v+1e-12);
 float t=max(edge.x,max(edge.y,edge.z));
 vec3 o=eye+v*(t+.0001);
 if(any(greaterThan(abs(o),vec3(1.))))return vec3(.008,.012,.023);
 vec3 frontNormal;int front;
 float dist=hit(o,v,0,front,frontNormal);
 vec3 sum=volume(o,v,dist,width);
 if(front==0)return sum+exp(-fog*dist)*room(o+dist*v,frontNormal);
 for(int channel=0;channel<3;channel++){
 float index=ior[channel];
 vec3 mask=vec3(0);mask[channel]=1.;
 Ray stack[12];int top=1;
 stack[0]=Ray(o,v,mask,0,0);
 for(int stepNo=0;stepNo<64;stepNo++){
   if(top==0)break;
   Ray r=stack[--top];vec3 n;int obj;
   float L=hit(r.o,r.v,r.medium,obj,n);
   vec3 p=r.o+L*r.v;
   if(stepNo>0)sum+=r.gain*volume(r.o,r.v,L,width)*(r.medium==0?1.:.22);
   vec3 gain=r.gain*exp(-L*(r.medium==0?vec3(fog):vec3(.17,.11,.08)));
   if(obj==0){sum+=gain*room(p,n);continue;}
   if(r.level>=depth+4)continue;
   float eta=r.medium==0?1./index:index;
   vec3 tr=refract(r.v,n,eta);
   float c=-dot(n,r.v),ct=-dot(n,tr);
   float F=ct<=0.?1.:.5*(sq((eta*c-ct)/(eta*c+ct))+sq((eta*ct-c)/(eta*ct+c)));
   if(F*length(gain)>.001&&top<10)
     stack[top++]=Ray(p,reflect(r.v,n),gain*F,r.medium,r.level+1);
   if((1.-F)*length(gain)>.001)
     stack[top++]=Ray(p,tr,gain*(1.-F),r.medium==0?obj:0,r.level+1);
 }
 }
 return sum;
}
void main(){
 vec3 f=normalize(-eye),x=normalize(cross(f,vec3(0,1,0))),y=cross(x,f);
 vec2 uv=(gl_FragCoord.xy-.5*dim)/min(dim.x,dim.y*1.9);
 vec3 v=normalize(zoom*f+uv.x*x+uv.y*y);
 float width=sqrt(w*w+sq(1.2/(zoom*min(dim.x,dim.y*1.9))));
 vec3 light=camera(v,width);
 result=vec4(pow(1.-exp(-light*exposure),vec3(.52)),1.);
}`;
export function init(timing){
 const $=s=>document.querySelector('#glass '+s),canvas=$('canvas'),gl=canvas.getContext('webgl2',{antialias:false,alpha:false});
 if(!gl||!gl.getExtension('EXT_color_buffer_float'))throw Error('WebGL 2 と浮動小数点バッファが必要です');
 const timer=timing(gl,$('.meter'));
 function program(src){
   const p=gl.createProgram();
   for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,src]]){
     const sh=gl.createShader(type);gl.shaderSource(sh,code);gl.compileShader(sh);gl.attachShader(p,sh);
     if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
   }
   gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
   return p;
 }
 const fill=program(deposit),scatter=program(bounce),display=program(image);
 const target=gl.createFramebuffer(),textures=Array.from({length:6},()=>gl.createTexture());
 function bind(i,tex=textures[i]){
   gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex);
   for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
 }
 const S={},controls=[],defaults=[
  ['dispersion','分散倍率',0,14,.1,8],['angle','入射角 °',12,37,.5,23],['samples','波長数',8,64,1,24],
  ['bounces','反射上限',0,8,1,3],['width','光束半径',.001,.015,.0005,.004],
  ['fog','散乱係数',.01,1.5,.01,.61],['N','格子解像度',24,64,8,40],['exposure','露出',.1,4,.05,1.2]
 ];
 let lastChange,dirty=true,scheduled=false,yaw,pitch,zoom,split=true,cacheTex,count;
 function preview(){
   clearTimeout(lastChange);lastChange=setTimeout(()=>{lastChange=0;request()},180);
   request();
 }
 function request(){
   if(scheduled)return;scheduled=true;
   requestAnimationFrame(()=>{scheduled=false;if(!canvas.clientWidth)return;draw()});
 }
 for(const [name,title,min,max,step,value] of defaults){
   const el=document.createElement('label');el.innerHTML=title+'<input type="range"><output></output>';
   const input=el.querySelector('input');Object.assign(input,{min,max,step,value});
   function set(x){input.value=x;S[name]=+input.value;el.lastChild.value=input.value}
   input.oninput=()=>{set(input.value);if(name!=='exposure')dirty=true;request()};
   controls.push(()=>set(value));$('.controls').append(el);
 }
 function reset(){
   yaw=-.19;pitch=.78;zoom=1.37;controls.forEach(fn=>fn());dirty=true;request();
 }
 function use(p){
   gl.useProgram(p);const u=k=>gl.getUniformLocation(p,k);
   ['paths','offsets','links','source','cache'].forEach((k,i)=>gl.uniform1i(u(k),i));
   gl.uniform1i(u('N'),S.N);gl.uniform1i(u('count'),count);
   gl.uniform1f(u('w'),S.width);gl.uniform1f(u('R'),6/S.N);gl.uniform1f(u('fog'),S.fog);
   return u;
 }
 function build(){
   let t=performance.now();
   const rays=trace(S),data=[],B=12,blocks=Array.from({length:B**3},()=>[]);
   count=rays.length;timer.cpu('光路',t);t=performance.now();
   rays.forEach((b,index)=>{
     const diff=k=>b[k].map((_,i)=>((b.next||b)[k][i]-(b.prev||b)[k][i])/(b.next&&b.prev?2:1));
     data.push(...b.o,b.t,...b.v,b.inside?.4:1,...b.flux,0,...diff('o'),0,...diff('stop'),0);
     const r=6/S.N,limit=(r+Math.sqrt(3)/B)**2;
     const min=b.o.map((x,i)=>Math.max(0,Math.floor((1+Math.min(x,b.stop[i])-r)*B/2)));
     const max=b.o.map((x,i)=>Math.min(B-1,Math.floor((1+Math.max(x,b.stop[i])+r)*B/2)));
     for(let z=min[2];z<=max[2];z++)for(let y=min[1];y<=max[1];y++)for(let x=min[0];x<=max[0];x++){
       const a=(2*x+1)/B-1-b.o[0],c=(2*y+1)/B-1-b.o[1],d=(2*z+1)/B-1-b.o[2];
       const h=Math.min(b.t,Math.max(0,a*b.v[0]+c*b.v[1]+d*b.v[2]));
       if((a-h*b.v[0])**2+(c-h*b.v[1])**2+(d-h*b.v[2])**2<=limit)blocks[x+B*(y+B*z)].push(index);
     }
   });
   const packed=[],offset=[];
   for(const ids of blocks){offset.push(packed.length,packed.length+ids.length);packed.push(...ids)}
   packed.length=Math.ceil(packed.length/1024)*1024;
   gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
   bind(0);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,5,count,0,gl.RGBA,gl.FLOAT,new Float32Array(data));
   bind(1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32UI,B,B*B,0,gl.RG_INTEGER,gl.UNSIGNED_INT,new Uint32Array(offset));
   bind(2);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32UI,1024,packed.length/1024,0,gl.RED_INTEGER,gl.UNSIGNED_INT,new Uint32Array(packed));
   timer.cpu('3D分割',t);
   const n=S.N;
   for(let i=3;i<6;i++){bind(i);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,n,n*n,0,gl.RGBA,gl.HALF_FLOAT,null)}
   gl.bindFramebuffer(gl.FRAMEBUFFER,target);gl.viewport(0,0,n,n*n);
   function pass(dst){
     gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[dst],0);
     gl.drawArrays(gl.TRIANGLES,0,3);
   }
   use(fill);timer('格子',()=>pass(3));
   use(scatter);cacheTex=textures[3];
   timer('多重散乱',()=>{
     for(let j=0;j<16;j++){bind(4,cacheTex);pass(4+j%2);cacheTex=textures[4+j%2]}
   });
   bind(4,cacheTex);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
   $('#count').textContent=S.samples+' 波長 · '+count+' 光線区間 · 12³ ブロック';
   dirty=false;
 }
 function draw(){
   const scale=Math.min(devicePixelRatio,(lastChange?420:1000)/canvas.clientWidth);
   canvas.width=Math.round(canvas.clientWidth*scale);canvas.height=Math.round(canvas.clientHeight*scale);
   if(dirty)build();
   const u=use(display);gl.viewport(0,0,canvas.width,canvas.height);
   gl.uniform3fv(u('C'),center);gl.uniform1f(u('rad'),rad);gl.uniform4fv(u('plane'),planes.flat());
   gl.uniform2f(u('dim'),canvas.width,canvas.height);gl.uniform1f(u('zoom'),zoom);
   gl.uniform1i(u('depth'),S.bounces);gl.uniform1i(u('split'),split);gl.uniform1f(u('exposure'),S.exposure);
   gl.uniform3fv(u('ior'),[620,550,455].map(x=>bk7(550)+S.dispersion*(bk7(x)-bk7(550))));
   gl.uniform3f(u('eye'),3.65*Math.sin(yaw)*Math.cos(pitch),3.65*Math.sin(pitch),3.65*Math.cos(yaw)*Math.cos(pitch));
   timer('視線追跡',()=>gl.drawArrays(gl.TRIANGLES,0,3));
 }
 canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
 canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){yaw-=e.movementX*.007;pitch=Math.max(-1.55,Math.min(1.55,pitch+e.movementY*.007));preview()}};
 canvas.onwheel=e=>{e.preventDefault();zoom=Math.min(5,Math.max(.7,zoom*Math.exp(-e.deltaY*.001)));preview()};
 $('#split').onclick=()=>{split=!split;$('#split').textContent='空間分割 '+(split?'ON':'OFF');request()};
 $('#reset').onclick=reset;$('#full').onclick=()=>$('.view').requestFullscreen();
 window.addEventListener('resize',request);reset();return request;
}

