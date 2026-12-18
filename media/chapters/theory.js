/* A parametric 3D sketchbook. Every line is projected from coordinates in space. */
(function(){
 "use strict";
 const host=document.getElementById("stringSketch");if(!host)return;
 const $=s=>host.querySelector(s),controls=[...host.querySelectorAll(".fx-manual button")];
 const can=$("canvas"),g=can.getContext("2d",{alpha:true});if(!g)return;
 const input=$("input"),out=$("output"),pause=$(".fx-icon");
 const steps=[
  {name:"Moduli space",label:"Circle radius",symbol:"R",start:60,
   physics:"Moduli are parameters that distinguish possible geometries. Vary the radius of one circular direction on this torus. Its circumference changes continuously.",
   use:"A model also has choices we can vary. Keep the initial state fixed, change a physical parameter and compare the replay.",
   alt:"A torus with one luminous ring. The slider changes the radius of the torus tube."},
  {name:"Compactification",label:"Radius / length",symbol:"R/L",start:34,
   physics:"Identify the coordinate y with y + 2πR. A path around that direction comes back to its starting point. At scales much larger than R, the circle can be hard to resolve.",
   use:"Reduce a long trace to a candidate rule. Keep its scope attached, including the contacts and loads that made the rule useful.",
   alt:"A tubular surface with a closed circular direction. The slider changes its radius relative to its length."},
  {name:"Holographic duality",label:"Angular separation",symbol:"Δφ",start:64,
   physics:"In the AdS/CFT correspondence, a gravitational theory in the bulk has a description on its boundary. The arcs here connect boundary points through the interior.",
   use:"Read one event two ways. Follow the rope in the scene, then check whether the measured support forces tell the same story.",
   alt:"A ball with arcs through its interior, joining pairs of points on the surface. Adjust the angular separation of the endpoints."},
  {name:"The recursive loop",label:"Replay stage",symbol:"",start:0,
   physics:"A replay begins with a question. When can the hands leave the rope? Each revision changes the plan and leaves a new trace to check.",
   use:"The final run is evidence for a scoped rule. A new object or a different load gives the agent a reason to test it again.",
   alt:"Four nodes on a braided loop stand for simulate, observe, revise and replay. Tap a node or use the slider. Press Enter on the diagram to advance."}
 ];
 const evidence=["40 Hz samples","2.025 s","1 joint","0 / 12,000"];
 const filmFrames=[[4899],[5117],[5335],[5553,5771,5882,5990]];
 const filmLink=$(".fx-sketch-film"),targets=[];
 const verbs=["Simulate","Observe","Revise","Replay"];
 const cases=["Start each placement from the same saved state. Compare the hand contacts with the support provided by the table.","The first sample without left-hand contact is at 2.025 s. In a lower placement the left little finger touches the table for 73 steps.","Keep the lower placement. Change only the command to the base joint of the left little finger.","The finger stays clear of the table for all 12,000 steps. The table takes more load. The right hand still supports 1.13 N at the last sample."];
 const pi=Math.PI,tau=2*pi,{sin,cos,sqrt,pow,round,max,min}=Math;
 const reduce=matchMedia("(prefers-reduced-motion: reduce)");
 let tab=0,val=60,phase=0,spin=0,tilt=0,away=0,drag=null,hold=reduce.matches,vis=false,last=0,raf=0,dirty=true,rc=0;
 let paths=[],points=[],tags=[],ctxScale=1;
 const C=["#86caff","#88f8ef","#ffe4a1","#ffb584","#bfadff","#e9fbff","#889bf2"];
 const stars=[];let seed=431;function ran(){seed=seed*16807%2147483647;return seed/2147483647}
 for(let k=0;k<218;k++)stars.push([ran()*1080-540,ran()*900-450,ran()*230,.4+ran()*1.7]);
 function range(){
  if(tab===0)return .065+val*.00225;
  if(tab===1)return .008+val*.0021;
  if(tab===2)return 18+val*1.34;
  return val
 }
 function speak(){
  const label=tab===3?verbs[val]:steps[tab].symbol+" = "+(tab===2?round(range())+"°":range().toFixed(3));
  out.value=label;input.setAttribute("aria-valuetext",label);
  if(tab===3)$(".fx-bridge .fx-body").textContent=cases[val];
  if(tab===3)$(".fx-bridge .fx-kicker").textContent="A rope handoff  ·  "+(val+1)+" / 4";
  const sec=filmFrames[tab][tab===3?val:0]/30;
  filmLink.dataset.v17Time=sec.toFixed(6);
  const pad=n=>String(n).padStart(2,"0");
  filmLink.textContent="Watch in the film · "+pad(Math.floor(Math.round(sec)/60))+":"+pad(Math.round(sec)%60)
 }
 function choose(i){
  tab=i;val=steps[tab].start;spin=tilt=0;phase=0;away=0;
  controls.forEach((b,n)=>b.setAttribute("aria-pressed",String(i===n)));
  const s=steps[i];
  $(".fx-huge").textContent=s.name;$(".fx-real").textContent=s.physics;
  $(".fx-bridge .fx-body").textContent=s.use;
  $(".fx-copy>.fx-kicker").textContent=i===3?"Self-evolution":"Inspired by String Theory";
  $(".fx-bridge .fx-kicker").textContent=i===3?"A rope handoff":"In STRING World";
  can.setAttribute("aria-label",s.alt+" Drag to rotate.");
  input.setAttribute("aria-label",s.label);
  input.max=tab===3?3:100;input.value=val;
  speak();wake()
 }
 function camera(ax,ay,az,scale) {
  const co=cos(ax),so=sin(ax),cy=cos(ay),sy=sin(ay),cz=cos(az),sz=sin(az);
  return function(x,y,z){
   const Y=co*y-so*z,Z=so*y+co*z,X=cy*x+sy*Z,d=cy*Z-sy*x;
   const f=scale/(1-d*.092);
   return [(cz*X-sz*Y)*f,(sz*X+cz*Y)*f,d]
  }
 }
 function line(fn,n,color,width=1.4,alpha=1,glow=false){
  const step=10;let p=fn(0),arr=[p];
  for(let j=1;j<=n;j++){
   const q=fn(j/n);arr.push(q);
   if(j===n||j%step===0){
    const z=(arr[0][2]+q[2])*.5;
    paths.push([z,arr,color,width,alpha,glow]);arr=[q]
   }
   p=q
  }
 }
 function node(p,w,c,halo=0){points.push([p[2],p,w,c,halo])}
 function tag(p,label,c=5){tags.push([p,label,c])}
 function torus(t){
  const M=camera(.88+tilt+.16*cos(t*.77),-.23+spin+.14*sin(t*.66),-.45,416);
  const R=.607,r=range();
  const T=(u,v)=>M((R+r*cos(v))*cos(u),(R+r*cos(v))*sin(u),r*sin(v));
  for(let j=0;j<32;j++){
   const v=tau*j/32;
   line(f=>T(f*tau,v),126,j%3===0?1:0,j%4===0?2.1:1.32,.58)
  }
  for(let j=0;j<58;j++)line(f=>T(tau*j/58,tau*f),64,j%2?0:4,1.23,.59);
  for(let j=0;j<4;j++)line(f=>T(f*tau,tau*(f*3-.19*t)+j*.12),182,j===0?2:3,2,.97,j===0);
  const u=1.03+.43*sin(.45*t);
  line(f=>T(u,f*tau),92,2,4.8,.98,true);
  const center=M(R*cos(u),R*sin(u),0);
  const point=T(u,t*.73);
  line(f=>M((R+f*r*cos(t*.73))*cos(u),(R+f*r*cos(t*.73))*sin(u),f*r*sin(t*.73)),12,5,2.9,.99);
  node(center,6,5,13);node(point,9,2,32);
  for(let i=0;i<9;i++)node(T(i*2.4+.32*t,i*4-.61*t),2.7,5,9)
 }
 function circle(t){
  const R=2*range(),M=camera(.27+tilt,.57+spin,-.42,420);
  const tube=(x,u)=>M(x,R*cos(u),R*sin(u));
  for(let j=0;j<24;j++)line(f=>tube(f*2-1,j*tau/24),34,j%4===0?1:0,1.4,.7);
  for(let j=0;j<=31;j++)line(f=>tube(-1+j*2/31,tau*f),65,j%2?6:1,1.56,.77);
  [-1,1].forEach(x=>line(f=>tube(x,tau*f),86,5,3,.98,true));
  for(let j=0;j<3;j++)line(f=>tube(f*2-1,tau*(f*3.4-t*.15)+j*.081),284,j===0?3:2,2.07,.98,j===0);
  const x=.37+.32*sin(1.01*t);
  line(f=>tube(x,tau*f),95,2,4,.95,true);
  node(tube(x,tau*.40*t),9,5,32);
  for(let j=0;j<9;j++)node(tube(-1+2*j/9,tau*(j/9*3.4-t*.15)),3,2,7)
 }
 function ball(t){
  const M=camera(-.27+tilt,spin+.20*t,-.14,355);
  const B=(a,b)=>M(sin(a)*cos(b),cos(a),sin(a)*sin(b));
  for(let j=1;j<19;j++)line(f=>B(pi*j/19,tau*f),118,j%3===0?1:0,1.3,.48);
  for(let j=0;j<20;j++)line(f=>B(tau*f,pi*j/20),115,j%4===0?1:0,1.45,.54);
  const a=range()*pi/360,ca=cos(a),s=Math.tan(a);
  function arc(i,f){
   const h=(i-6)*.36,u=.45+i*.56;
   const w=(2*f-1)*(pi*.5-a);
   const ox=1/ca-s*cos(w),oy=s*sin(w);
   return M(cos(h)*ox-sin(h)*cos(u)*oy,sin(u)*oy,sin(h)*ox+cos(h)*cos(u)*oy)
  }
  for(let j=0;j<14;j++){
   const c=j===5?2:j%3===0?3:1;
   line(f=>arc(j,f),80,c,j===5?4.8:2.04,j===5?1:.84,j===5);
   node(arc(j,0),j===5?9:4,c,9);node(arc(j,1),j===5?9:4,c,9);
   node(arc(j,(1-cos(.83*t+j*1.56))*.5),j===5?8:3.5,5,j===5?26:7)
  }
 }
 function loop(t){
  const M=camera(.23+tilt+.09*sin(.4*t),spin+.12*sin(.34*t),-.08,386);
  const L=(u,v)=>{
   const r=.746+.080*cos(4*u+.48*t+v)+.047*sin(2*u-v);
   return M(r*sin(u),-r*cos(u),.096*sin(4*u+.48*t+v)+.104*cos(2*u))
  };
  for(let j=0;j<36;j++){
   const v=tau*j/36;
   line(f=>L(tau*f,v),248,j<9?3:j<17?4:j<25?0:1,2.6,.70,j%15===0)
  }
  for(let j=0;j<64;j++)line(f=>L(tau*j/64,tau*f),40,0,1,.32);
  for(let j=0;j<4;j++){
   const p=L(pi*j/2,.5);
   targets[j]=p;
   node(p,j===val?17:8,j===val?2:5,j===val?50:21);
   if(j===val)tag([0,-21,0],verbs[j],2)
  }
  node(L(.70*t,.6),10,5,37);
  for(let j=0;j<16;j++)node(L(.70*t-.016*j,.6),6.8-j/2.65,1,3)
 }
 function paint(t){
  const W=can.width,H=can.height;
  const S=min(W/1000,H/886);
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);g.setTransform(S,0,0,S,W/2,H/2);
  g.fillStyle="#a3d7ff";
  for(const [x,y,z,w] of stars){
   g.globalAlpha=.25+.19*cos(t*.7+z);
   g.beginPath();g.arc(x+z*.045*sin(.13*t),y+z*.024*cos(.23*t),w,0,tau);g.fill()
  }
  paths.length=points.length=tags.length=0;
  [torus,circle,ball,loop][tab](t);
  paths.sort((a,b)=>a[0]-b[0]);g.lineCap="round";g.lineJoin="round";
  for(const [z,arr,c,w,a,glow] of paths){
   const light=min(1,.67+z*.39);
   g.beginPath();g.moveTo(arr[0][0],arr[0][1]);
   for(let i=1;i<arr.length;i++)g.lineTo(arr[i][0],arr[i][1]);
   g.strokeStyle=C[c];
   if(glow){g.lineWidth=w+17;g.globalAlpha=.065;g.stroke();g.lineWidth=w+6;g.globalAlpha=.13;g.stroke()}
   g.lineWidth=max(1,w*(1+z*.13));g.globalAlpha=a*(glow?.99:light);g.stroke()
  }
  for(const [z,p,w,c,h] of points){
   const [x,y]=p;
   g.globalAlpha=min(1,.85+z*.35);
   if(h){
    const glow=g.createRadialGradient(x,y,0,x,y,h);
    glow.addColorStop(0,C[c]);glow.addColorStop(.24,C[c]+"8c");glow.addColorStop(1,C[c]+"00");
    g.fillStyle=glow;g.fillRect(x-h,y-h,h*2,h*2)
   }
   g.fillStyle=C[c];g.beginPath();g.arc(x,y,w,0,tau);g.fill()
  }
  g.globalAlpha=1;g.textAlign="center";g.textBaseline="middle";
  for(const [p,tag,c] of tags){
   const veil=g.createRadialGradient(0,0,50,0,0,202);
   veil.addColorStop(0,"#061327f0");veil.addColorStop(.45,"#061327b0");veil.addColorStop(1,"#06132700");
   g.fillStyle=veil;g.fillRect(-210,-210,420,420);
   g.font="500 63px Georgia,serif";g.fillStyle=C[c];g.fillText(tag,p[0],p[1]);
   g.font="500 37px ui-monospace,monospace";g.fillStyle="#b7ebfc";g.fillText(evidence[val],0,50)
  }
 }
 function draw(ms){
  raf=0;if(!vis||document.hidden)return;
  if(dirty||ms-last>40){
   if(!hold&&!drag)phase+=min(.073,max(0,(ms-last)*.001));
   last=ms;dirty=false;paint(phase)
  }
  if(!hold&&!drag)raf=requestAnimationFrame(draw)
 }
 function wake(){dirty=true;if(vis&&!raf)raf=requestAnimationFrame(draw)}
 function size(){
  const scale=min(2.4,devicePixelRatio||1);
  can.width=max(2,round(can.clientWidth*scale));can.height=max(2,round(can.clientHeight*scale));wake()
 }
 function setPause(v){hold=v;pause.setAttribute("aria-pressed",String(hold));pause.setAttribute("aria-label",hold?"Animate the diagram":"Pause the diagram");wake()}
 controls.forEach((b,i)=>b.addEventListener("click",()=>choose(i)));
 input.addEventListener("input",()=>{val=Number(input.value);speak();wake()});
 pause.addEventListener("click",()=>setPause(!hold));
 can.addEventListener("pointerdown",e=>{if(e.button!==0)return;can.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,spin,tilt]});
 can.addEventListener("pointermove",e=>{if(!drag)return;spin=drag[2]+(e.clientX-drag[0])*.009;tilt=max(-1.4,min(1.4,drag[3]+(e.clientY-drag[1])*.007));wake()});
 function step(j){val=j;input.value=j;speak();wake()}
 can.addEventListener("pointerup",e=>{
  if(tab!==3||!drag||Math.hypot(e.clientX-drag[0],e.clientY-drag[1])>8)return;
  const r=can.getBoundingClientRect(),k=min(r.width/1000,r.height/886);
  const x=(e.clientX-r.left-r.width/2)/k,y=(e.clientY-r.top-r.height/2)/k;
  const near=targets.map(([a,b],i)=>[i,Math.hypot(a-x,b-y)]).sort((a,b)=>a[1]-b[1])[0];
  if(near&&near[1]*k<=max(24,58*k))step(near[0]);
  else if(Math.hypot(x,y)<160)step((val+1)%4)
 });
 function up(){drag=null;wake()}
 can.addEventListener("lostpointercapture",up);can.addEventListener("pointercancel",up);
 can.addEventListener("keydown",e=>{
  if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();spin+=e.key==="ArrowLeft"?-.18:.18;wake()}
  if(tab===3&&(e.key==="Enter"||e.key===" ")){e.preventDefault();step((val+1)%4)}
  if(e.key==="Home"){e.preventDefault();spin=tilt=0;wake()}
 });
 document.addEventListener("visibilitychange",wake);
 if(reduce.addEventListener)reduce.addEventListener("change",()=>setPause(reduce.matches));
 if("IntersectionObserver" in window)new IntersectionObserver(e=>{vis=e[0].isIntersecting;if(vis){size();wake()}}).observe(can);else vis=true;
 if("ResizeObserver" in window)new ResizeObserver(size).observe(can);else window.addEventListener("resize",size);
 size();choose(0);setPause(hold)
})();
