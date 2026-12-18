/* One motion study shared by the film and the paper. Time is a periodic fraction of one replay. */
(function(exports) {
'use strict';
const TAU=2*Math.PI,{cos,sin,sqrt,abs,atan2,PI,pow,exp}=Math;
const names=['Moduli space','Compactification','Holographic duality'];
const verbs=['Vary one parameter','Extract a rule','Compare pose and force'];
const accents=['#D6282C','#B5317F','#4457D8'],ink='#151923',grey='#4E5563';
const face='"Helvetica Neue",Helvetica,Arial,sans-serif';
const mix=(a,b,q)=>a+(b-a)*q, unit=x=>Math.min(1,Math.max(0,x)), ease=t=>unit(t)**2*(3-2*unit(t));
function hue(hex,b){const c=parseInt(hex.slice(1),16);return 'rgb('+[16,8,0].map(k=>Math.round(255-((255-((c>>k)&255))*unit(b)))).join(',')+')'}
function stroke(c,pts,col,w=2,dash=[],fill=null){
 c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
 if(fill){c.closePath();c.fillStyle=fill;c.fill()}
 if(w>0){c.lineWidth=w;c.strokeStyle=col;c.setLineDash(dash);c.stroke();if(dash.length)c.setLineDash([])}
}
function circle(c,x,y,r,bg,outline,w=1.75){
 c.beginPath();c.arc(x,y,r,0,TAU);
 if(bg){c.fillStyle=bg;c.fill()}if(outline){c.lineWidth=w;c.strokeStyle=outline;c.stroke()}
}
function words(c,s,x,y,size,weight,color,kerning=-.023,align='center'){
 c.textAlign=align;c.textBaseline='middle';c.font=String(weight)+' '+size+'px '+face;
 if('letterSpacing' in c)c.letterSpacing=(kerning*size)+'px';
 c.fillStyle=color;c.fillText(s,x,y)
}
function local(c,x,y,k,fn){c.save();c.translate(x,y);c.scale(k,k);fn();c.restore()}
function arrow(c,x,y,r,col,w){
 c.save();c.translate(x,y);c.rotate(r);stroke(c,[[-13,-8],[0,0],[-13,8]],col,w);c.restore()
}
function seq(n,f){return Array.from({length:n+1},(_,j)=>f(j/n,j))}
function prism(c,z,colors=accents){
 const g=c.createLinearGradient(...z);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
}
function project([x,y,z],rx,ry,rz,d=790){
 const y1=y*cos(rx)-z*sin(rx),z1=y*sin(rx)+z*cos(rx);
 const xp=x*cos(ry)+z1*sin(ry),zp=z1*cos(ry)-x*sin(ry);
 const k=d/(d-zp);
 return [(xp*cos(rz)-y1*sin(rz))*k,(xp*sin(rz)+y1*cos(rz))*k,zp]
}
/* A parametric wire surface in perspective. Draw opaque faces back-to-front and emphasize a cycle. */
function net(c,n,m,fn,col,reveal=1){
 const g=seq(n,i=>seq(m,j=>fn(i,j)));
 let quads=[];
 for(let i=0;i<n;i++)for(let j=0;j<m;j++){
  const p=[g[i][j],g[i+1][j],g[i+1][j+1],g[i][j+1]];
  const z=p.reduce((v,w)=>v+w[2],0)/4;
  const [u,v,w]=p,dx=v[0]-u[0],dy=v[1]-u[1],sx=w[0]-v[0],sy=w[1]-v[1];
  const a=Math.abs(dx*sy-dy*sx)/(Math.hypot(dx,dy)*Math.hypot(sx,sy)+.00001);
  quads.push({p,z,a,j,i})
 }
 quads.sort((a,b)=>a.z-b.z);
 for(const {p,z,a,j,i}of quads){
  const k=unit(.64+z/280);
  const tone=.55+.36*k;
  const paper=hue(col,.038+.112*(1-a)+.085*(1-k));
  stroke(c,p,hue(col,tone),1.47+reveal*.46,[],paper)
 }
}
function torus(c,t,q){
 const a=TAU*t;
 const c0=accents[0],major=109+6*sin(a),tube=40+12.5*sin(a*2-.3);
 const point=(u,v,offset=0)=>{
  const x=u*TAU+a,y=v*TAU+.75*sin(a);
  const r=major+(tube+offset)*cos(y);
  return project([r*cos(x),r*sin(x),(tube+offset)*sin(y)],.76+.087*cos(a),-.33+.23*sin(a),-.38,820)
 };
 net(c,34,16,point,c0,q);
 let hi=(.23+.09*sin(a*2));
 const curve=seq(64,x=>point(hi-t,x,1.6));
 stroke(c,curve,'#fff',7.5);stroke(c,curve,c0,4.5);
 const [x,y]=point(hi-t,t*3,1.6);
 circle(c,x,y,7.8,c0,'#fff',2.8)
}
function compact(c,t,q){
 const a=TAU*t;
 const col=accents[1];
 const fn=(u,v,add=0)=>{
  const c=v*TAU+.25*sin(a+u*3);
  const extent=13+73*(1-ease((u-.04-.065*cos(a*2))/.82));
  const r=extent+add;
  return project([(u-.5)*304,r*cos(c)+27*sin(u*TAU),r*sin(c)],.085,-.41+.052*sin(a),0,910)
 };
 net(c,20,16,fn,col,q);
 const lead=.5-.48*cos(2*a);
 const curve=seq(66,v=>fn(lead,v,2.5));
 stroke(c,curve,'#fff',7);stroke(c,curve,col,4.1);
 const [x,y]=fn(lead,t*4,2.5);
 circle(c,x,y,7.5,col,'#fff',2.4);
 stroke(c,seq(48,v=>fn(0,v,1.2)),col,2.8)
}
function hologram(c,t,q){
 const a=TAU*t,col=accents[2],r=130;
 const p=(ang,g=1)=>[r*g*cos(ang),r*g*sin(ang)];
 circle(c,0,0,r,'#f6f8ff',col,3.1);
 // A disk bounded by one ring. Each edge is a circle orthogonal to that boundary.
 c.save();c.beginPath();c.arc(0,0,r,0,TAU);c.clip();
 function arc(centre,du,col,w){
  const v=r/Math.cos(du);
  c.beginPath();c.arc(v*cos(centre),v*sin(centre),r*Math.tan(du),centre+PI/2+du,centre+PI*1.5-du);
  c.strokeStyle=col;c.lineWidth=w;c.stroke()
 }
 const off=-.16+.63*sin(a);
 for(let n of [6,12,24,48]){
  for(let i=0;i<n;i++){
   arc(off+TAU*(i+.5)/n,PI/n,hue(col,.77),n===6?2.4:1.8);
  }
 }
 for(let j=0;j<6;j++)arc(off+TAU*j/6,PI/3,hue(col,.56),1.8);
 const c0=a*2-.74;const [x,y]=p(c0,.343+.073*sin(a*2));
 for(let d of [-.58,0,.58]){
  const [u,v]=p(c0+d);c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x*.7+u*.27,y*.42+v*.65,u,v);c.strokeStyle=col;c.lineWidth=2.7;c.stroke()
 }
 c.restore();
 c.beginPath();c.arc(0,0,r,c0-.58,c0+.58);c.lineWidth=8.6;c.strokeStyle=col;c.stroke();
 circle(c,x,y,8.2,col,'#fff',2.6);
 for(let d of [-.58,.58])circle(c,...p(c0+d),6.1,col,'#fff',2.1);
}
function gauge(c,x,y,q){
 const tones=['#D6282C','#4457D8'];
 for(let j=0;j<2;j++){
  const Y=y+50*j,pt=x+184+(j===0?86:-62);
  const row=tones[j];
  words(c,j===0?'High':'Low',x+38,Y,30,500,grey,-.01,'right');
  stroke(c,[[x+66,Y],[x+321,Y]],'#d7dbe2',4);
  stroke(c,[[x+66,Y],[pt,Y]],row,4.2);
  const r=10+4*(j===0?1-q:q);
  circle(c,pt,Y,r,'white',row,3.3);circle(c,pt,Y,5,row);
 }
}
function force(c,x,y,observations,p){
 const series=[observations.high.right_support_N,observations.low.right_support_N];
 const area=[310,102],tones=['#D6282C','#4457D8'];
 // Draw the observed samples at their common times. The sweep reveals rather than interpolates readings.
 const X=k=>x+k*area[0]/19,Y=v=>y-area[1]*v/2.5;
 for(let f of [0,1.25,2.5])stroke(c,[[x,Y(f)],[x+area[0],Y(f)]],f?'#e1e4eb':'#b5bfce',1.8);
 stroke(c,[[x,Y(2.5)],[x,y]],'#b5bfce',1.7);
 const n=Math.round(unit(p)*19);
 for(let j=0;j<2;j++){
  const line=series[j].map((v,k)=>[X(k),Y(v)]);
  stroke(c,line,hue(tones[j],.31),3.8,j===0?[9,7]:[]);
  stroke(c,line.slice(0,n+1),tones[j],4.2,j===0?[10,7]:[]);
  for(let i=0;i<=n;i++)circle(c,...line[i],3.4,tones[j]);
  circle(c,...line[n],6,tones[j],'white',2.1);
  const yend=Y(series[j][19])+(j===1?-10:-2);
  words(c,series[j][19].toFixed(2)+' N',x+337,yend,27,600,hue(tones[j],.56+.44*ease((p-.2)/.8)),-.035,'left')
 }
 words(c,'0',x,y+26,23,400,grey,0);
 words(c,'475 ms',x+310,y+26,23,400,grey,-.015);
}
function rule(c,cx,y,alpha){
 words(c,'After a damping change,',cx,y,33,400,ink);
 words(c,'recheck the grip.',cx,y+47,34,600,ink);
 stroke(c,[[cx-132,y+70],[cx-132+264*alpha,y+70]],'#B5317F',3.2)
}
function cycle(c,t,observations,portrait=false){
 const W=portrait?760:1800,H=portrait?1440:872;
 const s=c.canvas.width/W;
 c.setTransform(s,0,0,s,0,0);
 c.clearRect(0,0,W,H);c.fillStyle='#fff';c.fillRect(0,0,W,H);
 c.lineCap='round';c.lineJoin='round';c.imageSmoothingEnabled=true;
 const at=t-Math.floor(t);
 const nodes=portrait?[[171,248],[171,701],[171,1151]]:[[311,248],[900,248],[1489,248]];
 
 // One return stroke joins the three drawings. The travelling point is driven by the same clock as the examples.
 const guide=new Path2D(portrait?
   'M171 248 L171 1151 C171 1370 45 1370 45 1184 L45 169 Q45 77 114 77 L171 77 L171 248 Z':
   'M311 248 L1489 248 C1675 248 1740 290 1740 414 L1740 633 C1740 742 1689 796 1568 796 L224 796 C109 796 60 736 60 631 L60 423 C60 302 118 248 311 248 Z');
 const gradient=prism(c,portrait?[0,209,0,1230]:[240,0,1550,0]);
 c.strokeStyle=gradient;c.globalAlpha=.68;c.lineWidth=3.4;c.stroke(guide);c.globalAlpha=1;
 if(!portrait){
  arrow(c,611,248,0,'#C62C5D',4.2);arrow(c,1190,248,0,'#803FAB',4.2);
  arrow(c,60,510,-PI/2,accents[0],3.7);arrow(c,1740,510,PI/2,accents[2],3.7);
  arrow(c,641,796,PI,'#c32c58',4.2);
  c.fillStyle='#fff';c.fillRect(732,759,336,76);
  words(c,'Revise and replay',900,795,34,600,ink);
 }else{
  for(let [x,y]of [[171,479],[171,924]])arrow(c,x,y,PI/2,'#b5317f',4.3);
  arrow(c,45,588,-PI/2,'#b5317f',3.9);
  circle(c,171,77,8,'#d6282c','#fff',2);
  words(c,'Revise and replay',472,1375,37,600,ink)
 }
 // Parameter illustration, candidate rule, comparison of two recorded holds.
 
 [torus,compact,hologram].forEach((fn,i)=>{
  const [x,y]=nodes[i];
  const k=portrait?.665:1;
  const glow=(.5+.5*cos(TAU*(at-(.13+i*.266))))**6;
  local(c,x,y+(portrait||i===1?0:10),k*(i===0?.92:1)*(.992+.032*glow),()=>fn(c,at,glow));
  const tx=portrait?502:x,ty=portrait?y-117:78;
  words(c,names[i],tx,ty,portrait?39:46,700,ink,-.032);
  words(c,verbs[i],tx,portrait?y-47:455,portrait?32:35,600,accents[i],-.025);
  if(i===0){
   words(c,'Same grasp, two damping gains',tx,portrait?y+9:538,portrait?26.5:29,400,grey,-.025);
   local(c,tx,portrait?y+77:615,portrait?.95:1,()=>gauge(c,-173,-25,.5-.5*cos(TAU*ease(at/.28))))
  }else if(i===1){
   local(c,tx,portrait?y+46:584,portrait?.92:1,()=>rule(c,0,0,ease((at-.305)/.171)*(1-ease((at-.955)/.045))));
  }else {
   words(c,'Right-hand support',tx,portrait?y+1:522,portrait?27:29,400,grey);
   local(c,tx,portrait?y+106:657,portrait?.91:1,()=>force(c,-204,0,observations,unit(.03+.97*ease((at-.56)/.23))*(1-ease((at-.953)/.047))))
  }
 });
 // Independent of the display refresh rate, so the MP4 and live drawing agree at every animation phase.
 const ds=portrait?'M171 248 L171 1151 C171 1370 45 1370 45 1184 L45 169 Q45 77 114 77 L171 77 L171 248':
   'M311 248 L1489 248 C1675 248 1740 290 1740 414 L1740 633 C1740 742 1689 796 1568 796 L224 796 C109 796 60 736 60 631 L60 423 C60 302 118 248 311 248';
 const path=paths[Number(portrait)]||(paths[Number(portrait)]=makePath(ds));
 const length=path.length,body=portrait?903:1178;
 const alpha=at<.55?body*at/.55:body+(length-body)*(at-.55)/.45;
 const {x,y}=path.obj.getPointAtLength(alpha);
 const t0=portrait?(y-245)/910:(x-311)/1178;
 const color=accents[t0<.25?0:t0<.75?1:2];
 const hidden=portrait?nodes.some(([nx,ny])=>Math.abs(x-nx)<95&&Math.abs(y-ny)<91):nodes.some(([nx,ny])=>Math.hypot(x-nx,y-ny)<146)||y>740&&x>725&&x<1076;
 if(!hidden){circle(c,x,y,10,color,'#fff',3)}
 c.setTransform(1,0,0,1,0,0)
}
const paths=[];
function makePath(d){const obj=document.createElementNS('http://www.w3.org/2000/svg','path');obj.setAttribute('d',d);return {obj,length:obj.getTotalLength()}}
exports.StringReplay={paint:cycle};
})(window)
