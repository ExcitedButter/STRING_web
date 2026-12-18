/* One 20 second camera, with two runs starting from the same A4 string shape.
   Both remap 20 simulation milliseconds. The ten coarse dots are measured states.
   No time warping is used inside the trace or displacement data. */
(function(exports) {
'use strict';
const ink='#151923',note='#4f5766',soft='#c5ccd7',guide='#e0e4e9',
      brick='#d52c3f',plum='#ad317f',blue='#4055cf',slate='#626e82';
const font='"Helvetica Neue",Helvetica,Arial,sans-serif';
const {sin,cos,PI,round,floor,min,max,abs,pow}=Math;
const bases=[['Solids & shells','solid'],['Fracture & flow','liquid'],['Air dynamics','gas'],['Shell–air coupling','couple']];
const clip=x=>max(0,min(1,x)),mix=(a,b,u)=>a+(b-a)*u;
function ease(u){u=clip(u);return u*u*(3-2*u)}
const fade=(t,a,b)=>ease((t-a)/(b-a));
const timing={base:72,stop:174,new:371,end:527,still:558};
function points(x){return Array.from({length:x},(_,i)=>i)}
function color(c,x,w){
  const g=c.createLinearGradient(x,0,x+w,0);
  g.addColorStop(0,'#D6282C');g.addColorStop(.47,'#B5317F');g.addColorStop(1,'#4457D8');return g;
}
function words(c,text,x,y,size,weight=500,fill=ink,align='left',spacing=-.019) {
  c.fillStyle=fill;c.font=weight+' '+size+'px '+font;
  c.textAlign=align;c.textBaseline='middle';c.letterSpacing=size*spacing+'px';
  c.fillText(text,x,y);
}
function dot(c,x,y,r,fill,edge=null,lw=2){
  c.beginPath();c.arc(x,y,r,0,2*PI);c.fillStyle=fill;c.fill();
  if(edge){c.strokeStyle=edge;c.lineWidth=lw;c.stroke()}
}
function stroke(c,xy,brush,thick=2,dash=[]){
  c.beginPath();c.moveTo(xy[0][0],xy[0][1]);
  for(let i=1;i<xy.length;i++)c.lineTo(xy[i][0],xy[i][1]);
  c.setLineDash(dash);c.strokeStyle=brush;c.lineWidth=thick;c.stroke();if(dash.length)c.setLineDash([]);
}
function along(c,x,y,width,brush=guide,h=2) {stroke(c,[[x,y],[x+width,y]],brush,h)}
function fadeAt(c,a,fn,dy=0){
  if(a<=0)return;
  c.save();c.globalAlpha*=a;c.translate(0,dy*(1-a));fn();c.restore()
}
const paths={};
let data=null,forms,glyphs,coarse,wave;
function unpack(s) {
  const b=atob(s),buf=new Int16Array(b.length/2);
  for(let i=0;i<buf.length;i++)buf[i]=b.charCodeAt(i*2)|(b.charCodeAt(i*2+1)<<8);
  return buf;
}
function init(){
  if(data)return;
  const d=exports.HarpEvidence;if(!d)throw Error('Missing A4 evidence');
  data=d.test;forms=d.math.forms;glyphs=d.math.glyphs;
  coarse=unpack(data.coarse);wave=unpack(data.wave);
  if(coarse.length!==11*data.nodes||wave.length!==241*data.nodes||data.exact.length!==961||data.measured.length!==961)throw Error('Wrong pluck grid');
  for(const [k,v]of Object.entries(glyphs))paths[k]=new Path2D(v[4]);
}
/* Reveal the actual typeset outline of each glyph in mathematical reading order. */
function equation(c,k,x,y,em,paint=ink,p=1,align='left'){
  if(p<=0)return;
  const f=forms[k],scale=em/100;
  const start=x-(align==='left'?0:align==='center'?.5:1)*scale*f.w;
  c.save();
  c.translate(start,y);c.scale(scale,scale);c.translate(-f.left,-f.top-f.h*.5);
  c.fillStyle=paint;
  const edge=f.left+p*(f.w+22);
  for(const g of f.items){
    if(p<1&&g.lo>edge)continue;
    const fadeIn=p<1?ease((edge-g.lo)/min(23,g.hi-g.lo+1)):1;
    c.save();
    if(p<1&&edge<g.hi+18){
      c.beginPath();c.rect(g.lo-1,f.top-22,max(0,edge-g.lo+2),f.h+44);c.clip();
      c.globalAlpha*=fadeIn;c.translate(0,(1-fadeIn)*7);
    }
    if(g.g){c.translate(g.x,g.y);c.scale(g.z,g.z);c.fill(paths[g.g])}
    else c.fillRect(...g.bar);
    c.restore();
  }
  c.restore();
  if(p>.015&&p<.995){
    const dest=start+p*(f.w+22)*scale;
    c.save();c.translate(dest,y+em*.5);c.rotate(.6);
    stroke(c,[[0,-27],[0,-7]],ink,5);
    stroke(c,[[0,-7],[0,-3]],plum,3);
    dot(c,0,1,3,plum);c.restore();
  }
}
function solvers(c,f,mobile) {
  const thin=mobile?1.7:2.2;
  if(!mobile){
    words(c,'Existing',62,60,29,600,note);words(c,'solvers',62,97,29,600,note);
    stroke(c,[[214,37],[214,124]],soft,thin);
  }
  for(let i=0;i<4;i++){
    const a=fade(f,3+i*4,15+i*4);
    const x=mobile?(i%2===0?196:565):408+i*381;
    const y=mobile?(i<2?45:174):50;
    if(mobile&&i===0){
      stroke(c,[[380,22],[380,245]],guide,thin);
      along(c,36,134,688,guide,thin);
    } else if(!mobile&&i)stroke(c,[[x-190,37],[x-190,124]],guide,thin);
    fadeAt(c,a,()=>{
      words(c,bases[i][0],x,y,mobile?28:33,635,ink,'center');
      equation(c,bases[i][1],x,y+(mobile?52:54),mobile?39:42,ink,1,'center');
    },6)
  }
  along(c,mobile?34:60,mobile?266:165,mobile?692:1680,soft,thin)
}
function sign(c,x,y,progress,k=1){
  c.save();c.translate(x,y);c.scale(k,k);
  c.rotate(PI*.5*(1-progress));c.globalAlpha*=progress;
  stroke(c,[[-15,0],[15,0]],plum,5.4);
  stroke(c,[[0,-15],[0,15]],plum,5.4);
  c.restore();
}
function formula(c,f,mobile){
  const x=mobile?43:64,head=mobile?310:231;
  const p=fade(f,185,208),tone=color(c,x,x+515);
  const step=mobile?363:300;
  words(c,'Scale separation',x,head,mobile?39:45,690);
  words(c,'Global step',x,step,mobile?31:33,500,note);
  equation(c,'old',x+(mobile?235:250),step-2,mobile?52:57);
  const top=mobile?435:393;
  const rate=mobile?519:481,velocity=mobile?613:578,position=mobile?695:674;
  if(p<1)fadeAt(c,1-p,()=>{
    const p0=fade(f,27,55),p1=fade(f,116,139);
    const x0=x+7,dx=(mobile?600:592)/10;
    fadeAt(c,p0,()=>{
      const y=top+(mobile?39:32);
      stroke(c,[[x0,y],[x0+dx*10,y]],soft,2);
      for(let i=0;i<=10;i++){
        const x1=x0+dx*i;
        stroke(c,[[x1,y-14],[x1,y+14]],ink,3);
        if(i%2===0)words(c,i===10?'20 ms':String(i*2),x1,y+43,27,500,note,'center');
      }
      const j=floor(10*clip((f-timing.base)/(timing.stop-timing.base))+1e-8);
      if(f>timing.base)dot(c,x0+dx*j,y,7,brick);
      words(c,'One vibration takes 2.27 ms.',x,velocity-2,mobile?35:38,570,ink);
    },8);
    fadeAt(c,p1,()=>{
      words(c,'The coarse step damps the note.',x,position-12,mobile?33:36,600,brick);
    },12);
  });
  fadeAt(c,p,()=>{
    sign(c,x+18,top,p,mobile?.93:1);
    words(c,'Vibration and audio',x+55,top,mobile?40:44,695,tone);
    words(c,'Agent update',mobile?714:741,top+2,mobile?25:27,570,plum,'right');
  },12);
  // A new clock, then the velocity-first update from the vibrating string solver.
  equation(c,'rate',x+55,rate,mobile?56:62,plum,clip((f-206)/47));
  equation(c,'velocity',x+55,velocity,mobile?58:66,blue,clip((f-254)/47));
  equation(c,'position',x+55,position,mobile?58:66,blue,clip((f-303)/36));
}
function legend(c,x,y,text,paint,style,small,opacity=1){
  if(opacity===0)return;
  fadeAt(c,opacity,()=>{
    const w=small?33:45;
    stroke(c,[[x,y],[x+w,y]],paint,style===0?3:style===1?2.25:4.3,style===0?[8,7]:[]);
    if(style===1)dot(c,x+w/2,y,5.5,'white',paint,2.7);
    words(c,text,x+w+10,y,small?24:27,540,style===0?note:paint);
  });
}
function instrument(c,f,mobile) {
  const nx=data.nodes;
  const left=mobile?40:877,right=mobile?713:1724;
  const y0=mobile?798:230;
  const before=f<337;
  const go=before?timing.base:timing.new,end=before?timing.stop:timing.end;
  const hand=before?fade(f,34,68):fade(f,337,368);
  const progress=clip((f-go)/(end-go)),elapsed=20*progress;
  const result=fade(f,345,369);
  const col=before?brick:blue;
  const axis=mobile?930:348,amplitude=mobile?65:68;
  const x0=left+9,x1=right-8,span=x1-x0,pick=x0+span*data.at/(nx-1);
  words(c,'Harp string',left,y0,mobile?36:40,660);
  words(c,'A4  ·  440 Hz',left+(mobile?212:242),y0+1,mobile?30:33,535,note);
  const ms=before?2*floor(progress*10+1e-8):elapsed;
  words(c,ms.toFixed(2)+' ms',right,y0+1,mobile?27:30,560,col,'right',-.01);
  const index=before?min(10,floor(progress*10+1e-8)):min(240,round(progress*240));
  const samples=before?coarse:wave;
  const line=[];
  for(let i=0;i<nx;i++)line.push([x0+span*i/(nx-1),axis-amplitude*samples[index*nx+i]/data.q*hand]);
  stroke(c,[[x0-8,axis],[x1+8,axis]],soft,2,[6,9]);
  for(const a of [x0,x1]){
    stroke(c,[[a,axis-18],[a,axis+18]],ink,5);
    dot(c,a,axis,6,'#fff',ink,3)
  }
  stroke(c,line,col,4.9);
  for(let j=5;j<nx-1;j+=7)dot(c,...line[j],2.6,col);
  dot(c,...line[data.at],7,'#fff',col,3.8);
  const pickVisible=fade(f,before?25:334,before?42:347)*(1-fade(f,go+1,go+11));
  if(pickVisible>0){
    c.save();c.globalAlpha*=pickVisible;
    const v=fade(f,go-2,go+10);c.translate(pick-16+v*65,axis+14-amplitude*hand-v*44);
    c.rotate(-.3+v*.7);
    c.beginPath();c.moveTo(10,-3);c.bezierCurveTo(24,4,28,29,24,43);
    c.bezierCurveTo(20,54,-13,53,-21,43);c.bezierCurveTo(-29,33,-2,5,10,-3);
    c.fillStyle=ink;c.fill();c.restore()
  }
  // The axes have one fixed scale across both plays.
  const y=mobile?1024:448,x=left+58,width=right-x-8;
  legend(c,left,y,'Exact modes',slate,0,mobile);
  legend(c,left+(mobile?237:292),y,'Global step',brick,1,mobile);
  legend(c,left+(mobile?473:580),y,'Substeps',blue,2,mobile,result);
  const middle=mobile?1140:575,scale=mobile?67:77;
  for(const v of [1,0,-1]){
    const l=middle-scale*v;
    along(c,x,l,width,v?guide:soft,1.7);
    words(c,v===1?'1':v===0?'0':'−1',x-20,l,mobile?24:25,480,note,'right');
  }
  for(let a=0;a<=20;a+=5) {
    const tx=x+a*width/20;
    stroke(c,[[tx,middle-scale],[tx,middle+scale]],guide,1.4);
    words(c,a<20?String(a):'20 ms',tx,middle+scale+38,mobile?24:26,480,note,a===20?'right':'center')
  }
  c.save();c.translate(x-55,middle);c.rotate(-PI/2);words(c,'mm',0,0,22,460,note,'center');c.restore();
  const P=(p,y)=>[x+width*p,middle-scale*y];
  const reference=points(961).map(i=>P(i/960,data.exact[i]));
  stroke(c,reference,slate,2.8,[7,7]);
  if(f>=timing.base){
    const upto=before?floor(progress*10+1e-8):10;
    const samples=points(upto+1).map(i=>P(i/10,coarse[i*nx+data.at]/data.q));
    stroke(c,samples,brick,2.8);
    for(const pos of samples)dot(c,...pos,5.1,'white',brick,2.7)
  }
  if(!before&&f>=go){
    const upto=round(progress*960);
    const fine=points(upto+1).map(i=>P(i/960,data.measured[i]));
    // A narrow underprint keeps the reference visible alongside the updated trace.
    stroke(c,reference,'#bbc2d1',8,[6,9]);stroke(c,fine,blue,3.9);
    for(let i=0;i<=upto;i+=48)dot(c,...reference[i],4.8,'white',slate,2.35);
    dot(c,...fine[upto],5.7,blue);
  }
  if(progress>0&&progress<1){
    const u=x+width*ms/20;
    stroke(c,[[u,middle-scale-5],[u,middle+scale+5]],col,1.85);
  }
}
function error(c,f,mobile){
  const old=fade(f,166,182),now=fade(f,520,544);
  const y=mobile?1302:741;along(c,mobile?35:60,y,mobile?690:1680,soft,2.1);
  if(mobile){
    words(c,'RMS error vs. exact modes  ·  20 ms',380,y+35,27,590,ink,'center');
  }else{
    words(c,'Displacement error',65,y+45,36,665,ink);
    words(c,'RMS vs. exact modes over 20 ms',65,y+89,28,475,note);
  }
  const mid=mobile?380:1172,base=mobile?y+89:y+68;
  const size=mobile?43:61;
  fadeAt(c,old,()=>{
    words(c,data.before.toFixed(2)+' μm',mid-(mobile?62:110),base,size,650,brick,'right',-.042);
  },10);
  const move=fade(f,497,520),span=mobile?35:64;
  if(move>0){
    const v=span*(2*move-1);
    stroke(c,[[mid-span,base],[mid+v,base]],slate,mobile?3:4);
    stroke(c,[[mid+v-14,base-12],[mid+v,base],[mid+v-14,base+12]],slate,mobile?3:4);
  }
  fadeAt(c,now,()=>{
    words(c,data.after.toFixed(2)+' μm',mid+(mobile?62:110),base,size,680,blue,'left',-.042);
  },10);
  const seen=fade(f,542,566),delta=mobile?62:110,ww=mobile?163:235;
  if(seen>0) {
    const line=points(36).map(i=>[mid+delta+ww*seen*i/35,base+size*.66+sin(i*PI/35)*4]);
    stroke(c,line,blue,mobile?2.8:4.6);
  }
}
function paint(c,frame,mobile=false){
  init();
  const w=mobile?760:1800,h=mobile?1440:872;
  c.save();c.setTransform(c.canvas.width/w,0,0,c.canvas.height/h,0,0);
  c.lineCap='round';c.lineJoin='round';
  c.fillStyle='white';c.fillRect(0,0,w,h);
  solvers(c,frame,mobile);
  if(mobile)along(c,34,746,692,guide,2);
  else stroke(c,[[800,206],[800,699]],guide,2.2);
  fadeAt(c,fade(frame,9,32),()=>formula(c,frame,mobile),9);
  fadeAt(c,fade(frame,12,35),()=>instrument(c,frame,mobile),9);
  fadeAt(c,fade(frame,16,38),()=>error(c,frame,mobile));
  c.restore();
}
function setTrial(trial){
  init();
  data=trial||exports.HarpEvidence.test;
  coarse=trial?trial.coarse:unpack(data.coarse);
  wave=trial?trial.wave:unpack(data.wave);
}
exports.StringHarp={paint,timing,setTrial};
})(window);
