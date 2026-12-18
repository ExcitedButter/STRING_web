window.HarpSetup={"string":{"p0":[0.0,0.35445358702995283,0.045762703172834374],"p1":[0.0,0.3966323068636299,0.4114492501257374],"n":124,"tension":146.38705825416847,"mu":0.0013950179346412404,"sigma0":2.084868245975206,"sigma1":0.00427650990678866,"EI":0.00026663865523483707,"EA":3170.4953060028192},"step_s":0.002,"force_audio_rate_hz":48000,"courant":0.5,"contact":{"every":4,"stiffness":20000.0},"deflection_m":0.001,"verification_window_steps":10};
;
/* An interactive, pinned A4 string. Units in the integrators are metres and seconds.
   No remote calls, trained model or lookup table of errors. See resonance.py. */
(function(api){
'use strict';
function create(d){
  const vector=n=>new Float64Array(n);
  const {sin,cos,exp,sqrt,PI,round}=Math;
  const s=d.string,N=s.n,n=N-2,H=d.step_s,steps=d.verification_window_steps;
  const width=Math.hypot(...s.p1.map((x,i)=>x-s.p0[i]))/(N-1),inv=1/(width*width);
  const rate=d.force_audio_rate_hz,coarse=round(rate*H),samples=steps*coarse;
  const contact=d.contact;
  const limit=Math.min(width/sqrt(s.EA/s.mu),1/(2*inv*sqrt(s.EI/s.mu)),
     1/(4*s.sigma1*inv),2*sqrt(width*s.mu/contact.stiffness)/contact.every);
  const perSample=Math.max(1,Math.ceil(H/(coarse*d.courant*limit)));
  const split=perSample*coarse,h=H/split;
  if(split!==2016||N!==124||samples!==960||H!==.002||rate!==48000)throw Error('Unexpected A4 clock');
  const c2=s.tension/s.mu,k2=s.EI/s.mu,r0=2*s.sigma0,r1=2*s.sigma1;
  // Orthogonal basis for the *discrete* hinged string. The same mesh is
  // used for the backwards step, the analytic reference and the new solver.
  const basis=[],stiff=vector(n),loss=vector(n),frequency=vector(n);
  for(let j=0;j<n;j++){
    const a=PI*(j+1)/(N-1);
    const lambda=4*sin(.5*a)**2*inv;
    stiff[j]=(c2+k2*lambda)*lambda;
    loss[j]=r0+r1*lambda;
    frequency[j]=sqrt(stiff[j]-.25*loss[j]*loss[j]);
    const row=vector(N);
    for(let i=1;i<N-1;i++)row[i]=sqrt(2/(N-1))*sin(a*i);
    basis.push(row);
  }
  // Listen to transverse velocity at a fixed virtual pickup near the pin.
  // Fold the very same 21 velocity-first updates into a 2x2 transition for
  // one 48 kHz sample. Frequencies above the audible band are not folded in.
  function voice(initial,resolution){
  const h=H/resolution,perSample=resolution/coarse;
  const pickup=15,duration=2.5,channels=[];
  for(let j=0;j<n;j++){
    const a=1-h*h*stiff[j],b=h*(1-h*loss[j]),c=-h*stiff[j],d=1-h*loss[j];
    const hz=Math.acos((a+d)/(2*sqrt(a*d-b*c)))/(2*PI*h);
    if(hz>=18000)continue;
    const gain=hz<=12000?1:.5+.5*cos(PI*(hz-12000)/6000);
    let u=1,v=0,w=0,z=1;
    for(let t=0;t<perSample;t++){
      const l=a*u+b*w,r=a*v+b*z;
      w=c*u+d*w;z=c*v+d*z;u=l;v=r;
    }
    // Stop only when the modal envelope is below 1e-14 of its onset.
    const stop=Math.ceil(2*Math.log(1e-14)/(perSample*Math.log(a*d-b*c)));
    channels.push({j,u,v,w,z,stop,gain:gain*basis[j][pickup]});
  }
  function listen(initial){
    const signal=vector(round(rate*duration));
    for(const {j,u,v,w,z,stop,gain}of channels){
      let q=initial[j],vel=0;
      const end=Math.min(signal.length,stop);
      for(let t=0;t<end;t++){
        signal[t]+=gain*vel;
        const next=u*q+v*vel;vel=w*q+z*vel;q=next;
      }
    }
    // Taper only the last 80 ms. No added harmonics or recorded samples.
    const fade=round(.08*rate);
    for(let t=0;t<fade;t++)signal[signal.length-1-t]*=.5-.5*cos(PI*t/fade);
    let peak=0;
    for(const sample of signal)peak=Math.max(peak,Math.abs(sample));
    if(!(peak>0&&Number.isFinite(peak)))throw Error('Invalid A4 velocity');
    const gain=.34/peak;
    const pcm=Int16Array.from(signal,a=>round(32767*gain*a));
    return {pcm,gain,pickup,modes:channels.length};
  }
    return listen(initial);
  }
  function simulate(at){
    if(!Number.isInteger(at)||at<1||at>n)throw RangeError('Pick an interior node');
    const x=vector(N),v=vector(N),curv=vector(N),acc=vector(N);
    for(let i=1;i<N-1;i++)x[i]=d.deflection_m*Math.min(i/at,(N-1-i)/(N-1-at));
    const initial=vector(n);
    const old=vector((steps+1)*N),ref=vector(old.length);
    const exact=vector(samples+1),measured=vector(samples+1);
    const fine=vector((samples/4+1)*N);
    ref.set(x);old.set(x);fine.set(x);
    exact[0]=measured[0]=x[at]*1000;
    // Backward Euler is solved independently in every mode, once per 2 ms.
    // The exact damped sinusoid is only a reference and never drives a solver.
    for(let j=0;j<n;j++){
      const b=basis[j],K=stiff[j],R=loss[j],w=frequency[j];
      let q=0;
      for(let i=1;i<N-1;i++)q+=b[i]*x[i];
      initial[j]=q;
      let p=q,u=0;
      const divisor=1+H*R+H*H*K,alpha=R/2;
      for(let m=1;m<=samples;m++){
        const t=m/rate;
        const val=q*exp(-alpha*t)*(cos(w*t)+alpha/w*sin(w*t));
        exact[m]+=b[at]*val*1000;
        if(m%coarse)continue;
        u=(u-H*K*p)/divisor;
        p+=H*u;
        const from=m/coarse*N;
        for(let i=1;i<N-1;i++){
          old[from+i]+=p*b[i];
          ref[from+i]+=val*b[i];
        }
      }
    }
    // Integrate directly on the nodal grid. Read all velocities before
    // updating any node, and enforce zero displacement and curvature at pins.
    let oldSum=0,newSum=0;
    for(let m=1;m<=samples;m++){
      for(let t=0;t<perSample;t++){
        for(let i=1;i<N-1;i++)curv[i]=(x[i-1]-2*x[i]+x[i+1])*inv;
        for(let i=1;i<N-1;i++){
          const fourth=(curv[i-1]-2*curv[i]+curv[i+1])*inv;
          const lapv=(v[i-1]-2*v[i]+v[i+1])*inv;
          acc[i]=c2*curv[i]-k2*fourth-r0*v[i]+r1*lapv;
        }
        for(let i=1;i<N-1;i++){
          v[i]+=h*acc[i];
          x[i]+=h*v[i];
        }
      }
      measured[m]=x[at]*1000;
      if(m%4===0)fine.set(x,N*(m/4));
      if(m%coarse===0){
        const from=m/coarse*N;
        for(let i=1;i<N-1;i++){
          const key=from+i;
          oldSum+=(old[key]-ref[key])**2;
          newSum+=(x[i]-ref[key])**2;
        }
      }
    }
    const pairs=steps*n;
    if(!Number.isFinite(oldSum+newSum))throw Error('Non-finite displacement');
    // Quantisation applies to the displayed line only, after the RMS comparison.
    const pack=a=>Int16Array.from(a,y=>round(y*25e6));
    // Render the 48 kHz graph to the same six decimal places (mm) as the film.
    const plot=trace=>trace.map(a=>Number(a.toFixed(6)));
    // Show all five library decisions for the selected node. Keep the RMS comparison
    // in Float64, then pack only the visualization. The test times coincide exactly
    // with 24 subdivisions per 2 ms at each of the three intermediate resolutions.
    const levels=[1,504,504,1008,2016];
    const projected=vector(241*N);
    for(let j=0;j<n;j++){
      const alpha=.5*loss[j],w=frequency[j],amp=initial[j],row=basis[j];
      for(let k=0;k<=240;k++){
        const t=k*H/24;
        const val=amp*exp(-alpha*t)*(cos(w*t)+alpha/w*sin(w*t));
        for(let i=1;i<N-1;i++)projected[k*N+i]+=row[i]*val;
      }
    }
    const variants=[{steps:1,rms:1e6*sqrt(oldSum/pairs),trace:pack(old)}];
    for(let trial=1;trial<8;trial++){
      if(trial===4){
        variants.push({steps:split,rms:1e6*sqrt(newSum/pairs),trace:pack(fine)});
        continue;
      }
      if(trial>4&&variants[trial-1].rms<1.)break;
      if(trial>4)levels[trial]=2*levels[trial-1];
      const nstep=levels[trial],dt=H/nstep,stride=nstep/24;
      const chain=vector(241*N),speed=vector(N),b=vector(N);
      chain.set(ref.subarray(0,N));b.set(chain.subarray(0,N));
      if(trial===1){
        // Fully implicit update in the normal modes of the discrete string.
        for(let j=0;j<n;j++){
          const K=stiff[j],den=1+dt*loss[j]+dt*dt*K,weight=basis[j];
          let p=initial[j],u=0;
          for(let m=1;m<=steps*nstep;m++){
            u=(u-dt*K*p)/den;
            p+=dt*u;
            if(m%stride)continue;
            let offset=m/stride*N;
            for(let i=1;i<N-1;i++)chain[offset+i]+=p*weight[i];
          }
        }
      }else{
        for(let m=1;m<=steps*nstep;m++){
          for(let i=1;i<N-1;i++)curv[i]=(b[i-1]-2*b[i]+b[i+1])*inv;
          for(let i=1;i<N-1;i++){
            const bend=(curv[i-1]-2*curv[i]+curv[i+1])*inv;
            const dv=(speed[i-1]-2*speed[i]+speed[i+1])*inv;
            acc[i]=c2*curv[i]-k2*bend-r0*speed[i]+r1*dv;
          }
          for(let i=1;i<N-1;i++){speed[i]+=dt*acc[i];b[i]+=dt*speed[i]}
          if(!(m%stride))chain.set(b,m/stride*N);
        }
      }
      let sq=0;
      for(let k=1;k<=steps;k++)for(let i=1;i<N-1;i++){
        const a=chain[k*24*N+i],e=ref[k*N+i];
        sq+=(a-e)**2;
      }
      if(!Number.isFinite(sq))throw Error('Non-finite intermediate A4 trial');
      variants.push({steps:nstep,rms:1e6*sqrt(sq/pairs),trace:pack(chain)});
    }
    const reference=pack(projected);
    if(at===82){
      const expected=[385.221936,82.019671,3.332727,1.474719,.696196];
      for(let k=0;k<5;k++)if(Math.abs(variants[k].rms-expected[k])>.000001)throw Error('A4 reference mismatch');
    }

    const used=variants[variants.length-1].steps;
    return {variants,reference,audio:voice(initial,used),at,nodes:N,sub:used,step:H*1000,micro:H/used*1e6,rate,pairs,
      before:1e6*sqrt(oldSum/pairs),after:variants[variants.length-1].rms,
      q:25000,coarse:pack(old),wave:pack(fine),exact:plot(exact),measured:plot(measured)};
  }
  return simulate;
}
api.StringPluckEngine={create};
})(typeof window==='undefined'?module.exports:window);

;
/* The horizontal hot area follows the string on both layouts. Nodes 0 and 123
   are pinned. Releasing the pointer runs one local test at the new node. */
(function(api){
'use strict';
function attach(frame,setup,h){
  const create=api.StringPluckEngine.create;
  const model=create(setup),max=setup.string.n-2,base=api.HarpEvidence.test.at;
  const picker=document.createElement('div');
  picker.className='pluck-input';picker.tabIndex=0;picker.hidden=true;
  picker.setAttribute('role','slider');picker.setAttribute('aria-label','A4 pluck point');
  picker.setAttribute('aria-valuemin','1');picker.setAttribute('aria-valuemax',String(max));
  picker.setAttribute('aria-orientation','horizontal');
  picker.title='Pluck here or use the arrow keys to move the pick';
  frame.appendChild(picker);
  const status=document.createElement('span');
  status.className='pick-report';status.setAttribute('role','status');
  frame.appendChild(status);
  let worker=null,blob=null,disableWorker=false,drag=null,node=base,request=0,task=null;
  const clamp=x=>Math.max(1,Math.min(max,x));
  const position=e=>{
    const r=picker.getBoundingClientRect();
    return clamp(Math.round((e.clientX-r.left)/r.width*(max+1)));
  };
  function point(n){picker.style.setProperty('--pick',100*n/(max+1)+'%')}
  function current(n){
    point(n);node=n;
    picker.setAttribute('aria-valuenow',String(n));
    picker.setAttribute('aria-valuetext','Node '+n+' of '+max+', '+(100*n/(max+1)).toFixed(1)+' percent along the string');
  }
  function reset(){
    task=null;request++;drag=null;
    current(base);status.textContent='';
    picker.classList.remove('tracking','pending');picker.removeAttribute('aria-busy');
    api.StringHarp.setTrial(null);
  }
  function hide(value){
    if(value&&!picker.hidden&&document.activeElement===picker)frame.closest('#self-evolution').querySelector('[data-toggle]').focus({preventScroll:true});
    picker.hidden=value;
  }
  function free(){
    if(worker)worker.terminate();
    if(blob)URL.revokeObjectURL(blob);
    worker=null;blob=null;
  }
  function finish(event){
    const {id,result}=event.data;
    if(!task||task.id!==id||id!==request)return;
    if(result.at!==task.at||result.pairs!==1220||![2016,4032,8064,16128].includes(result.sub))throw Error('Mismatched A4 result');
    task=null;picker.classList.remove('pending','tracking');picker.removeAttribute('aria-busy');
    api.StringHarp.setTrial(result);
    const summary='Plucked at node '+result.at+'. RMS displacement error over 20 milliseconds falls from '+
      result.before.toFixed(2)+' to '+result.after.toFixed(2)+' micrometres after '+result.variants.length+' trials on the same 124-node grid.';
    status.textContent=summary;
    h.done(result,summary);
  }
  function fallback(){
    free();disableWorker=true;
    const latest=task;
    // Reading the site from local storage can disable workers. Keep the
    // numerical experiment available with exactly the same integrator.
    if(latest)setTimeout(()=>{
      if(task===latest)finish({data:{id:latest.id,result:model(latest.at)}});
    },0);
  }
  function run(at){
    current(at);
    h.start(at);task={id:++request,at};
    picker.classList.add('pending');picker.setAttribute('aria-busy','true');
    if(!worker&&!disableWorker&&typeof Worker==='function'){
      try{
        const code='"use strict";const solve=('+create.toString()+')('+JSON.stringify(setup)+');'+
          'self.onmessage=e=>self.postMessage({id:e.data.id,result:solve(e.data.at)});';
        blob=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
        worker=new Worker(blob);worker.onmessage=finish;
        worker.onerror=e=>{e.preventDefault();fallback()};
      }catch{fallback();return}
    }
    if(worker)worker.postMessage(task);else fallback();
  }
  picker.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary)return;
    drag=e.pointerId;picker.setPointerCapture(drag);
    picker.classList.add('tracking');point(position(e));
  });
  picker.addEventListener('pointermove',e=>{
    if(e.pointerId===drag||(drag==null&&e.pointerType==='mouse'&&!task)){
      point(position(e));picker.classList.add('tracking');
    }
  });
  picker.addEventListener('pointerleave',()=>{
    if(drag==null){point(node);picker.classList.remove('tracking')}
  });
  picker.addEventListener('lostpointercapture',e=>{
    if(e.pointerId===drag){drag=null;point(node);picker.classList.remove('tracking')}
  });
  picker.addEventListener('pointerup',e=>{
    if(e.pointerId!==drag)return;
    drag=null;picker.classList.remove('tracking');run(position(e));
  });
  // A synthesized, non-pointer click from assistive technology.
  picker.addEventListener('click',e=>{if(e.detail===0)run(node)});
  picker.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    const d=e.shiftKey?10:1;
    const moves={ArrowLeft:node-d,ArrowDown:node-d,ArrowRight:node+d,ArrowUp:node+d,
      Home:1,End:max,PageDown:node-10,PageUp:node+10,Enter:node,' ':node};
    if(!Object.hasOwn(moves,e.key))return;
    e.preventDefault();e.stopPropagation();
    run(clamp(moves[e.key]));
  });
  current(base);
  window.addEventListener('pagehide',()=>{free();if(task)fallback()});
  return {hide,reset,run};
}
api.StringPick={attach};
})(window);

;

/* Render the user's own A4 trajectory. Every pose and error here comes from the local solver.
   The Clifford torus and contracting fibres visualize parameter choice and reduction. */
(function(api){
'use strict';
const PI=Math.PI,TAU=2*PI,{cos,sin,max,min,round,exp,sqrt,abs}=Math;
const ink='#131827',red='#c12952',plum='#ab228f',blue='#2649bb',navy='#251875',ok='#00735d',grey='#52607b',white='#fff';
let trial=null;
function setTrial(value){trial=value}
function line(c,xy,color,lw=2){
 if(!xy.length)return;
 c.strokeStyle=color;c.lineWidth=lw;c.beginPath();c.moveTo(xy[0][0],xy[0][1]);
 for(let i=1;i<xy.length;i++)c.lineTo(xy[i][0],xy[i][1]);c.stroke();
}
function disk(c,x,y,r,col){
 c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
}
function rect(c,x,y,w,h,r,fill){
 c.fillStyle=fill;c.beginPath();
 if(c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h);
 c.fill()
}
function gradient(c,x,y,w,h,colors){
 const p=c.createLinearGradient(x,y,x+w,y+h);colors.forEach((color,i)=>p.addColorStop(i/(colors.length-1),color));return p;
}
function text(c,msg,x,y,z,color=ink,maxWidth=1800,align='center',bold=630,math=false){
 c.font=math?'italic '+z+'px STIX, Georgia, serif':String(bold)+' '+z+'px "Helvetica Neue",Helvetica,Arial,sans-serif';
 c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.fillText(String(msg),x,y,maxWidth);
}
function arrow(c,x,y,x1,y1,col,r=12){
 const a=Math.atan2(y1-y,x1-x);
 line(c,[[x,y],[x1,y1]],col,3);
 line(c,[[x1-r*cos(a-.57),y1-r*sin(a-.57)],[x1,y1],[x1-r*cos(a+.57),y1-r*sin(a+.57)]],col,3);
}
function fade(a){a=min(1,max(0,a));return a*a*(3-2*a)}
function mix(a,b,u){return a+u*(b-a)}
function shadow(c,x,y,w){
 c.save();c.translate(x,y);c.scale(1,.09);
 const p=c.createRadialGradient(0,0,1,0,0,w);p.addColorStop(0,'#32336230');p.addColorStop(1,'#31398600');
 rect(c,-w,-w,2*w,2*w,0,p);c.restore();
}
const faces=[];
function surface(c,m,n,vertices,color,wire){
 faces.length=0;
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
  let k=j*(n+1)+i,p=vertices[k],q=vertices[k+1],v=vertices[k+n+2],u=vertices[k+n+1];
  faces.push([(p[2]+q[2]+u[2]+v[2])*.25,k]);
 }
 faces.sort((a,b)=>a[0]-b[0]);
 for(const [depth,k]of faces){
  const a=vertices[k],b=vertices[k+1],d=vertices[k+n+1],e=vertices[k+n+2];
  c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.lineTo(e[0],e[1]);c.lineTo(d[0],d[1]);c.closePath();
  const col=color(a,b,d,k,depth);c.fillStyle=col;c.fill();
  c.strokeStyle=col;c.lineWidth=1.45;c.stroke();
  if(wire!==false){
   c.strokeStyle=wire;c.lineWidth=1.15;c.beginPath();
   if(k%2===0){c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1])}
   if(k%(n+1)%2===0){c.moveTo(a[0],a[1]);c.lineTo(d[0],d[1])}
   c.stroke()
  }
 }
}
function torus(c,x,y,w,h,clock,r){
 const m=26,n=44,b=[],k1=.18*cos(clock*.7)+.17,k2=-.32+.14*sin(clock*.6);
 const ta=.75+.16*sin(clock*.34),ph=-.36+.19*cos(clock*.58);
 let X=9e5,Y=9e5,U=-9e5,V=-9e5,Z=-9e5,hi=0;
 for(let j=0;j<=m;j++){
  const t=j*TAU/m-.22*clock+.31*r,g=cos(t),l=sin(t);
  for(let i=0;i<=n;i++){
   const u=i*TAU/n+.34*clock+.15*r;
   const a=cos(u)*cos(k1)-l*sin(k1),d=cos(u)*sin(k1)+l*cos(k1);
   const b1=sin(u)*cos(k2)-g*sin(k2),a1=sin(u)*sin(k2)+g*cos(k2);
   const f=1/(Math.SQRT2-d),v=(cos(ta)*b1-sin(ta)*a1)*f;
   const z=(cos(ta)*a1+sin(ta)*b1)*f,p=a*f;
   const i0=p*cos(ph)-v*sin(ph),j0=p*sin(ph)+v*cos(ph);
   X=min(X,i0);Y=min(Y,j0);U=max(U,i0);V=max(V,j0);
   const focus=z+.25*cos(.7*clock)*i0+.19*sin(.4*clock)*j0;
   if(focus>Z){Z=focus;hi=b.length}
   b.push([i0,j0,z]);
  }
 }
 const scale=min(w/(U-X),h/(V-Y));
 for(const v of b){v[0]=x+scale*(v[0]-(X+U)/2);v[1]=y+scale*(v[1]-(Y+V)/2);v[2]*=scale}
 shadow(c,x,y+h*.5+5,w*.42);
 surface(c,m,n,b,(a,b,d,k,z)=>{
  const p=(a[0]-x)/w+.5,v=(a[1]-y)/h+.5;
  const x1=b[0]-a[0],y1=b[1]-a[1],z1=b[2]-a[2],x2=d[0]-a[0],y2=d[1]-a[1],z2=d[2]-a[2];
  const nx=y1*z2-y2*z1,ny=z1*x2-z2*x1,nz=x1*y2-x2*y1;
  const light=abs(.89*nz-.36*ny-.27*nx)/max(1,Math.hypot(nx,ny,nz));
  const lum=36+18*light+8*z/scale+17*light**10;
  return 'hsl('+round(373-33*p-24*v)+',76%,'+min(88,round(lum))+'%)';
 },'#fff0f28c');
 const mark=b[hi];disk(c,mark[0],mark[1],13,'#651139');disk(c,mark[0],mark[1],10,white);disk(c,mark[0],mark[1],6,red);
}
function curve(record,k,coarse=false){
 const stride=trial.nodes,s=coarse?10:240,t=max(0,min(s,s*k)),i=min(s-1,Math.floor(t));
 const a=new Array(stride);
 for(let j=0;j<stride;j++)a[j]=mix(record[i*stride+j],record[(i+1)*stride+j],t-i)/trial.q;
 return a
}
function string(c,points,x,y,dx,amp,frame,tick){
 const x0=x-dx/2,x1=x+dx/2;
 const v=points.map((q,i)=>[x0+i*dx/(points.length-1),y-amp*q]);
 const color=gradient(c,x0,y,dx,0,[red,plum,blue]);
 line(c,[[x0,y],[x1,y]],'#c4c8dd',1.7);
 const rad=(.05+.34*(1-fade((tick+2)/21)))*amp;
 const rings=[];
 for(let j=0;j<points.length;j+=5){
  const xx=v[j][0],yy=v[j][1],radius=rad*sqrt(max(0,sin(PI*j/(points.length-1))))+4;
  c.strokeStyle='#ae3fa965';c.lineWidth=1.6;
  c.beginPath();c.ellipse(xx,yy,radius*.39,radius,.16*sin(j/25+frame/24),0,TAU);c.stroke();
  rings.push([xx,yy,radius]);
 }
 for(let j=0;j<8;j++){
  line(c,rings.map(([xx,yy,rr])=>[xx+rr*.42*cos(j*.785+frame*.023),yy+rr*sin(j*.785+frame*.023)]),'#9b3da659',1.4);
 }
 line(c,v,'#511443',10);line(c,v,color,7.8);line(c,v.map(([x,y])=>[x,y-1.7]),'#ffe6e6',1.5);
 for(let j=2;j<points.length-2;j+=6)disk(c,v[j][0],v[j][1],2.1,white);
 for(const px of [x0,x1]){
   const metal=gradient(c,px-14,y-35,28,70,['#783a41','#f2b662','#fff2bb','#bb7634','#532a37']);
   rect(c,px-12,y-38,24,76,11,metal);disk(c,px,y,11,'#70344e');disk(c,px,y,6,white);
 }
 const pick=v[trial.at];
 if(tick<20){c.globalAlpha=1-tick/20;disk(c,pick[0],pick[1],18+tick*1.55,'#c129523d');c.globalAlpha=1}
 disk(c,pick[0],pick[1],15,plum);disk(c,pick[0],pick[1],10,white);disk(c,pick[0],pick[1],5,'#ee326e');
}
function plot(c,values,reference,x,y,dx,height,progress,frame){
 const n=28,m=54,all=[],c0=.125+.054*sin(frame/76);
 function project(t,x1,q){
   return [x+dx*((x1-.5)*.80+(t-.5)*c0),y+height*((t-.5)*.57-.241*q+(x1-.5)*.055),t+.09*q]
 }
 for(let j=0;j<=m;j++){
  const t=j/m,ref=curve(trial.reference,t);
  for(let i=0;i<=n;i++)all.push(project(t,i/n,ref[round(i*123/n)]));
 }
 shadow(c,x,y+.428*height,dx*.45);
 surface(c,m,n,all,(a,b,d,k,depth)=>{
  const z=(a[1]-y)/height,hot=min(1,abs(d[1]-a[1])/height*28);
  return 'hsl('+round(210+32*depth+14*z)+',76%,'+round(41+20*hot+6*(1-depth))+'%)';
 },'#ecfaff85');
 const ref=reference.map((q,j)=>project(progress,j/123,q)),predict=values.map((q,j)=>project(progress,j/123,q));
 line(c,predict,'#e1edfc',10);line(c,predict,navy,6);
 line(c,ref,'#fff6e6',4.3);c.setLineDash([10,7]);line(c,ref,'#df3552',4.3);c.setLineDash([]);
}
function paint(c,frame,mobile){
 const w=mobile?1080:1920,h=mobile?1620:1080;
 c.save();c.setTransform(c.canvas.width/w,0,0,c.canvas.height/h,0,0);
 c.lineCap='round';c.lineJoin='round';
 const bg=gradient(c,0,0,w,h,['#ffe7ee','#f6f4fc','#e8edff','#e3f8ff']);
 rect(c,0,0,w,h,0,bg);
 if(!trial){text(c,'Calculating the A4 motion…',w/2,h/2,mobile?44:56,blue);c.restore();return}
 const count=trial.variants.length;
 const r=min(count-1,Math.floor(frame/75)),tick=frame-75*r,
       t=min(1,max(0,(tick-4)/62)),run=trial.variants[r];
 const final=r===count-1&&tick>=49&&run.rms<1;
 const label=r<2?'Backward Euler':'Velocity first';
 const rule=r<2?'v′ = v + h a(x′, v′)':'v′ = v + h a(x, v)';
 const hs=(2000/run.steps).toLocaleString('en-US',{maximumFractionDigits:3})+' µs';
 const action=['Check the coarse step','Try 504 substeps','Update velocity first','Halve the time step','Halve the time step'][r]||'Refine this pluck again';
 const value=run.rms.toFixed(2)+' µm';
 const colors=[red,plum,blue];
 const names=['Moduli space','Compactification','Holographic duality'];
 const inked=gradient(c,48,25,730,0,[red,plum,blue]);
 text(c,'A4  ·  Pluck at node '+trial.at,42,67,mobile?51:61,inked,w*.65,'left',730);
 text(c,'Trial '+(r+1)+' / '+count,w-42,67,mobile?38:42,grey,w*.27,'right',580);
 const by=116,bh=mobile?113:122;
 rect(c,32,by,w-64,bh,22,'#ffffffc9');
 const keys=['Solid','Liquid','Gas','Audio'],xs=mobile?[151,388,605,851]:[246,699,1139,1600];
 for(let i=0;i<4;i++){
  const a=xs[i];
  if(i<3)text(c,keys[i],a,by+bh/2,mobile?40:43,ink);
  else{
   const x0=mobile?704:1324;
   rect(c,x0,by+5,w-x0-37,bh-10,17,final?'#d8f6eb':'#dfe6ff');
   text(c,'Audio',a,by+bh*.36,mobile?38:40,final?ok:blue);
   text(c,final?'Verified here':'Testing',a,by+bh*.72,mobile?28:30,final?ok:blue,240,'center',560);
  }
  if(i<3)arrow(c,(a+xs[i+1])/2-13,by+bh/2,(a+xs[i+1])/2+13,by+bh/2,'#838ba6',10);
 }
 const vals=curve(run.trace,t,r===0),ref=curve(trial.reference,t);
 const info=[label,rule,value+' RMS'];
 const detail=[run.steps.toLocaleString('en-US')+(run.steps>1?' substeps':' step')+' per 2 ms','h = '+hs,'Target  < 1 µm'];
 const resp=['Select solver and step','Fix the 124-node string','Check against exact modes'];
 const tone=final?ok:blue;
 if(!mobile){
   const xs=[319,960,1603];
   for(let j=0;j<3;j++){
      text(c,names[j],xs[j],310,45,ink,550);
      text(c,resp[j],xs[j],365,33,colors[j],543,'center',550);
      text(c,info[j],xs[j],734,43,j===2?tone:colors[j],526,'center',690,j===1);
      text(c,detail[j],xs[j],792,34,ink,524,'center',510);
   }
   torus(c,319,539,446,268,frame*.016,r);
   arrow(c,530,541,641,541,red);arrow(c,1280,541,1375,541,plum);
   string(c,vals,960,521,552,90,frame,tick);
   text(c,'Drag the pick or use ← and →',960,665,30,grey,545,'center',500);
   plot(c,vals,ref,1603,510,511,264,t,frame);
   text(c,'Model  /  Exact modes',1603,665,29,blue,451,'center',520);
 }else{
   text(c,names[0],697,322,45,ink,617);
   text(c,label,697,390,44,red,608);
   text(c,detail[0],697,452,38,ink,602,'center',500);
   torus(c,223,389,320,233,frame*.016,r);
   arrow(c,225,532,225,574,red);
   text(c,names[1],540,572,48,ink,596);
   text(c,'Drag the pick along the 124-node string',540,638,36,grey,931,'center',510);
   string(c,vals,540,787,880,100,frame,tick);
   text(c,rule,337,955,49,plum,590,'center',545,true);text(c,detail[1],821,955,41,plum,413);
   plot(c,vals,ref,256,1163,438,236,t,frame);
   text(c,'Model  /  Exact modes',256,1310,31,blue,428,'center',510);
   text(c,names[2],755,1080,43,ink,534);
   text(c,info[2],755,1162,49,tone,521);
   text(c,detail[2],755,1228,37,ink,511,'center',520);
 }
 const base=mobile?1375:862;
 text(c,final?'This pluck meets the target.':action,w*.5,base,mobile?41:42,final?ok:ink,w*.82,'center',600);
 const cols=mobile?(count>5?4:5):count;
 const cell=(w-92)/cols;
 const rh=mobile?(count>5?76:94):95;
 for(let i=0;i<count;i++){
   const v=trial.variants[i],x=46+(i%cols+.5)*cell,y=base+(mobile?83:112)+Math.floor(i/cols)*rh;
   const cl=i===r?tone:i<r?grey:'#a6b0c6';
   if(i===r)rect(c,x-cell*.46,y-rh*.45,cell*.92,rh*.87,19,final?'#c8f2e3':'#d5dffd');
   text(c,i<=r?v.rms.toFixed(2)+(mobile?'':' µm'):'—',x,y,mobile?36:37,cl,cell*.86);
 }
 if(!mobile)text(c,'RMS displacement error over 20 ms',960,1052,29,grey,1160,'center',480);
 else text(c,'RMS error (µm)  ·  20 ms per trial',540,1571+(count>5?18:0),31,grey,981,'center',500);
 c.restore();
}
api.HarpEvidence={test:{at:82}};
api.StringHarp={setTrial,paint};
})(window);


/* One 30p reel contains the equation library, all three ideas and the A4 checks.
   The optional pluck tool computes a separate user-selected experiment locally. */
(function () {
  'use strict';
  const area=document.getElementById('self-evolution');
  const stage=area.querySelector('figure'),canvas=stage.querySelector('canvas');
  const film=stage.querySelector('video'),ctx=canvas.getContext('2d',{alpha:false});
  const bar=area.querySelector('.case-parts'),toggle=bar.querySelector('[data-toggle]');
  const tabs=Array.from(bar.querySelectorAll('[data-part]'));
  const tryIt=bar.querySelector('[data-playtest]'),listen=bar.querySelector('[data-hear]');
  const line=area.querySelector('.hx .st'),title=line.textContent,alt=canvas.getAttribute('aria-label');
  const sample=bar.querySelector('audio'),main=document.getElementById('fullFilm');
  const seek=bar.querySelector('input'),scrub=bar.querySelector('.study-seek');
  if(!ctx||!window.StringHarp||!window.StringPick)return;
  const query=new URL(location.href).searchParams,calm=matchMedia('(prefers-reduced-motion: reduce)');
  const study=query.get('study')==='harp'||query.get('chapter')==='harp';
  const given=Number(query.get('pick')),node=Number.isInteger(given)&&given>0&&given<123?given:null;
  const base=HarpEvidence.test.at,hz=30,turn=493,last=1092,startTest=0;
  let endTest=374;
  let paused=calm.matches,visible=!window.IntersectionObserver,inDialog=false;
  let mode='reel',tall=null,picking=false,elapsed=0,prior=0,raf=0;
  let trial=null,audioURL=null,target=null,attempt=0,awaiting=false,drag=false,watchdog=0;
  let endCard=calm.matches,previous=-1,activePart='';
  const summary=document.createElement('img');
  summary.className='harp-summary';summary.alt='';summary.hidden=true;
  summary.setAttribute('aria-hidden','true');stage.appendChild(summary);
  const src=()=>tall?'phone':'wide';
  function listenUI(){
    const test=mode==='test',on=test?!sample.paused:!film.paused&&!film.muted;
    listen.setAttribute('aria-pressed',String(on));
    listen.querySelector('span').textContent=on?(test?'Stop':'Mute'):(test?'Hear it':'Hear A4');
    listen.title=on?(test?'Stop the simulated string':'Mute the harp'):
      test?'Hear the selected string at normal speed':'Replay the A4 pluck and compare all five simulations';
    listen.setAttribute('aria-label',listen.title);
    toggle.setAttribute('aria-label',paused?'Play animation':'Pause animation');
    stage.classList.toggle('still',paused);
  }
  function clearTrial(){
    picker.reset();sample.pause();sample.removeAttribute('src');
    if(audioURL)URL.revokeObjectURL(audioURL);
    trial=audioURL=null;
    delete canvas.dataset.before;delete canvas.dataset.after;delete canvas.dataset.node;
  }
  function sound(take){
    // Signed PCM from the local single-string solver.
    const pcm=take.audio.pcm,bytes=pcm.length*2,buffer=new ArrayBuffer(44+bytes);
    const view=new DataView(buffer),u16=(p,v)=>view.setUint16(p,v,true),u32=(p,v)=>view.setUint32(p,v,true);
    function text(i,string){for(let j=0;j<string.length;j++)view.setUint8(i+j,string.charCodeAt(j))}
    text(0,'RIFF');u32(4,36+bytes);text(8,'WAVEfmt ');u32(16,16);
    u16(20,1);u16(22,1);u32(24,take.rate);u32(28,2*take.rate);
    u16(32,2);u16(34,16);text(36,'data');u32(40,bytes);
    for(let i=0;i<pcm.length;i++)u16(44+i*2,pcm[i]);
    return URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
  }

  const picker=StringPick.attach(stage,HarpSetup,{
    start(){
      if(audioURL){sample.pause();sample.removeAttribute('src');URL.revokeObjectURL(audioURL)}
      trial=audioURL=null;picking=paused=true;listen.disabled=toggle.disabled=true;
      line.textContent='Checking this pluck against the exact modes of the same string.';
      refresh();
    },
    done(value,description){
      if(mode!=='test')return;
      picking=false;trial=value;endTest=value.variants.length*75-1;audioURL=sound(trial);sample.src=audioURL;
      toggle.disabled=listen.disabled=false;
      elapsed=calm.matches?endTest:startTest;paused=calm.matches;prior=0;previous=-1;
      canvas.dataset.rounds=String(trial.variants.length);canvas.dataset.steps=String(trial.sub);
      canvas.dataset.errors=trial.variants.map(q=>q.rms.toFixed(6)).join(',');
      canvas.dataset.node=trial.at;canvas.dataset.before=trial.before.toFixed(6);canvas.dataset.after=trial.after.toFixed(6);
      canvas.setAttribute('aria-label',description);
      line.textContent='Node '+trial.at+' of 122. Tap the string or use the arrow keys to move the pick.';
      paint();refresh();
    }
  });
  const enlarge=bar.querySelector('[data-expand]');
  const focusRoot=document.documentElement;
  let enlarged=false,anchor=0,disabled=[];
  function setFocus(active){
    if(active===enlarged)return;
    enlarged=active;
    if(active){
      anchor=scrollY;
      // Keep the player in place. Moving a running video into a different
      // element can reload it and discard the current comparison.
      for(let item=area;item&&item!==document.body;item=item.parentElement){
        for(const s of item.parentElement.children){
          if(s!==item&&s instanceof HTMLElement&&!s.inert&&!s.matches('script,style,link,template')){
            disabled.push(s);s.inert=true;
          }
        }
      }
      area.setAttribute('role','dialog');area.setAttribute('aria-modal','true');
      area.setAttribute('aria-label','Self-evolution');
    }else{
      for(const s of disabled)s.inert=false;
      disabled=[];
      area.removeAttribute('role');area.removeAttribute('aria-modal');area.removeAttribute('aria-label');
      area.style.removeProperty('--stage-width');
    }
    focusRoot.classList.toggle('string-focus',active);
    area.classList.toggle('focus-stage',active);
    enlarge.title=active?'Exit full screen':'Full screen';
    enlarge.setAttribute('aria-label',enlarge.title);
    enlarge.setAttribute('aria-pressed',String(active));
    resize();
    enlarge.focus({preventScroll:true});
    if(!active){
      window.scrollTo({top:anchor,behavior:'instant'});frameStudy();
      // If a rotation changed the page layout, return to the same study.
      const box=bar.getBoundingClientRect();
      if(box.bottom<0||box.top>innerHeight)bar.scrollIntoView({block:'end',behavior:'instant'});
    }
  }
  function exitFocus(){
    if(document.fullscreenElement===area&&document.exitFullscreen){
      document.exitFullscreen().catch(()=>{if(!document.fullscreenElement)setFocus(false)});
    }else setFocus(false);
  }
  function fullChanged(){
    if(document.fullscreenElement===area)setFocus(true);
    else if(enlarged)setFocus(false);
  }
  enlarge.addEventListener('click',()=>{
    if(enlarged){exitFocus();return}
    // Inline expansion also works on mobile browsers without element fullscreen.
    if(document.fullscreenEnabled&&area.requestFullscreen){
      area.requestFullscreen().then(fullChanged,()=>setFocus(true));
    }else setFocus(true);
  });
  document.addEventListener('fullscreenchange',fullChanged);
  document.addEventListener('keydown',e=>{
    if(enlarged&&e.key==='Escape'){e.preventDefault();exitFocus()}
  });
  window.addEventListener('pagehide',()=>{if(enlarged)setFocus(false)});

  function panelTop(){
    const menu=document.querySelector('header.top .subnav');
    return Math.max(0,menu?.getBoundingClientRect().bottom||0,document.querySelector('header.top')?.getBoundingClientRect().bottom||0)+11;
  }
  function fitToWindow(portrait){
    if(enlarged)return;
    const box=area.getBoundingClientRect(),scale=box.width/(area.offsetWidth||box.width)||1;
    const old=bar.getBoundingClientRect().height;
    const height=innerHeight-panelTop()-Math.max(old,portrait?70:74)-34;
    const width=Math.floor(Math.min(area.clientWidth,Math.max(portrait?260:470,height*(portrait?2/3:16/9)/scale)));
    if(width>10&&area.style.getPropertyValue('--inline-study')!==width+'px')area.style.setProperty('--inline-study',width+'px');
  }
  function frameStudy(){
    if(enlarged)return;
    requestAnimationFrame(()=>{
      if(enlarged)return;
      const a=stage.getBoundingClientRect(),b=bar.getBoundingClientRect(),start=panelTop();
      const avail=innerHeight-start-16,total=b.bottom-a.top;
      if(a.top<start-1||b.bottom>innerHeight-8){
        const delta=a.top-start-Math.max(0,(avail-total)*.35);
        if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:'instant'});
      }
    });
  }
  bar.addEventListener('click',e=>{if(!e.target.closest('[data-expand]'))frameStudy()});
  stage.addEventListener('pointerdown',e=>{if(!e.target.closest('.pluck-input'))frameStudy()});

  function resize(){
    const available=area.getBoundingClientRect().width;
    const portrait=available<720&&(innerWidth<=innerHeight||available<480);
    const isTest=mode==='test';
    fitToWindow(portrait);
    if(enlarged){
      const rules=getComputedStyle(area);
      const width=area.clientWidth-parseFloat(rules.paddingLeft)-parseFloat(rules.paddingRight);
      const height=area.clientHeight-parseFloat(rules.paddingTop)-parseFloat(rules.paddingBottom)-bar.offsetHeight;
      area.style.setProperty('--stage-width',Math.floor(Math.min(width,Math.max(1,height)*(portrait?2/3:16/9)))+'px');
    }
    const change=tall!==portrait;tall=portrait;
    stage.classList.toggle('tall',tall);
    if(change&&mode==='reel'){
      if(!film.seeking&&film.readyState>=2&&target===null)elapsed=film.currentTime*hz;
      if(tall!==null&&target===null)target=elapsed/hz;
      prior=0;refresh();
    }
    if(isTest){
      const w=tall?1080:1920,h=tall?1620:1080;
      const ratio=Math.min(2,Math.max(1,stage.getBoundingClientRect().width*(devicePixelRatio||1)/w));
      const W=Math.round(w*ratio),H=Math.round(W*h/w);
      if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;previous=-1}
      paint();
    }
  }
  function paint(){
    const test=mode==='test';
    const frame=Math.min(last,Math.max(0,Math.floor(elapsed+.002)));
    if(frame===previous)return;
    previous=frame;
    const part=test?'test':frame>=turn?'harp':'loop';
    if(activePart!==part){
      activePart=part;canvas.dataset.page=part;
      tabs.forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.part===part)));
      tryIt.setAttribute('aria-pressed',String(test));
    }
    canvas.dataset.frame=String(test?turn+frame:frame);
    if(test){StringHarp.paint(ctx,frame,!!tall);return}
    if(!drag)seek.value=String(frame);
    seek.setAttribute('aria-valuetext',(frame/hz).toFixed(1)+' of 36.4 seconds');
    seek.style.setProperty('--progress',(frame/last*100).toFixed(3)+'%');
    const tab=tabs[part==='loop'?0:1];
    tab.style.setProperty('--played',(100*(part==='loop'?frame/(turn-1):(frame-turn)/(last-turn))).toFixed(2)+'%');
  }
  function show(){
    const prop=src();
    const path=film.dataset[prop];
    const still=film.dataset[prop+(endCard?'Final':'Start')];
    if(film.getAttribute('poster')!==still)film.poster=still;
    if(endCard&&summary.getAttribute('src')!==still)summary.src=still;
    summary.hidden=!endCard;
    if(endCard)return;
    if(film.getAttribute('src')!==path){
      attempt++;awaiting=false;watchdog=0;
      if(target===null)target=elapsed/hz;
      film.preload='auto';film.src=path;
    }
    position();
  }
  function position(){
    if(target===null||film.readyState<1||mode!=='reel')return;
    const t=target;target=null;
    if(Math.abs(film.currentTime-t)>.012)film.currentTime=t;
  }
  function wanted(){return visible&&!document.hidden&&!inDialog&&!paused&&!picking&&!drag}
  function fallback(){
    if(mode!=='reel')return;
    runTest(base);
    stage.querySelector('.pick-report').textContent='The video is unavailable. The interactive string solver is ready.';
  }
  function play(){
    if(awaiting||!film.paused)return;
    const n=attempt;awaiting=true;
    const result=film.play();
    if(!result){awaiting=false;return}
    result.then(()=>{if(n===attempt){awaiting=false;listenUI()}}).catch(e=>{
      if(n!==attempt)return;
      awaiting=false;if(e.name==='AbortError')return;
      if(e.name==='NotSupportedError'){fallback();return}
      paused=true;refresh();
    });
  }
  function refresh(){
    if(raf)cancelAnimationFrame(raf);
    raf=prior=0;
    const run=wanted();
    if(mode==='reel'&&(visible||enlarged)&&!document.hidden)show();
    if(mode==='reel'&&run)play();
    else {
      if(awaiting){attempt++;awaiting=false}
      if(!film.paused)film.pause();
    }
    if(!visible||document.hidden||inDialog||mode!=='test'){if(!sample.paused)sample.pause()}
    if(run)raf=requestAnimationFrame(tick);
    paint();listenUI();
  }
  function tick(t){
    if(!wanted())return;
    if(mode==='reel'){
      if(target===null&&!film.seeking&&film.readyState>1)elapsed=film.currentTime*hz;
    }else{
      if(!sample.paused)elapsed=Math.min(endTest,endTest-74+sample.currentTime*hz);
      else if(prior)elapsed+=Math.min(.12,(t-prior)/1000)*hz;
      if(elapsed>=endTest){elapsed=endTest;paused=true;paint();refresh();return}
    }
    prior=t;paint();raf=requestAnimationFrame(tick);
  }
  function reset(modeName){
    attempt++;awaiting=picking=false;watchdog=0;target=null;
    if(mode==='test')clearTrial();
    if(!film.paused)film.pause();
    mode=modeName;prior=0;previous=-1;endCard=false;summary.hidden=true;drag=false;
    const test=mode==='test';stage.classList.toggle('previewing',!test);
    film.hidden=test;canvas.hidden=!test;scrub.hidden=test;picker.hide(!test);
    toggle.disabled=listen.disabled=false;
    canvas.setAttribute('aria-label',test?bar.dataset.explain:alt);
    line.textContent=title;
    film.muted=true;
    if(!test)canvas.dataset.node=String(base);
  }
  function reel(frame,withAudio=false,still=false){
    reset('reel');paused=!!still;endCard=!!still;
    elapsed=still?1064:frame;target=elapsed/hz;
    film.muted=!withAudio;
    if(withAudio&&main&&!main.paused)main.pause();
    resize();refresh();
  }
  function runTest(at){
    reset('test');paused=true;
    elapsed=endTest;canvas.dataset.node=String(at);
    resize();paint();picker.run(at);
  }
  function action(){
    if(picking)return;
    if(paused&&mode==='test'&&elapsed>=endTest){elapsed=startTest;previous=-1}
    if(paused&&mode==='reel'&&(endCard||elapsed>=last-1)){elapsed=0;target=0;previous=-1}
    if(!paused&&mode==='test')sample.pause();
    endCard=false;paused=!paused;refresh();
  }
  for(const key of ['loadedmetadata','loadeddata'])film.addEventListener(key,position);
  for(const key of ['play','pause','ended'])sample.addEventListener(key,listenUI);
  for(const key of ['playing','pause'])film.addEventListener(key,listenUI);
  film.addEventListener('playing',()=>{
    if(watchdog||film.currentTime>=1/hz)return;
    const n=attempt;watchdog=1;
    setTimeout(()=>{
      if(n!==attempt||mode!=='reel'||!wanted()||film.paused||film.currentTime>=1/hz||film.readyState!==2)return;
      ++attempt;awaiting=false;film.load();play();
    },1500);
  });
  film.addEventListener('seeked',()=>{
    if(mode==='reel'&&target===null&&!drag){elapsed=film.currentTime*hz;paint()}
  });
  film.addEventListener('ended',()=>{
    if(mode!=='reel'||!film.ended)return;
    if(calm.matches){paused=true;endCard=true;elapsed=1064;refresh()}
    else reel(0);
  });
  film.addEventListener('error',()=>{if(film.error)fallback()});
  for(const el of [toggle,canvas,film])el.addEventListener('click',action);
  for(const tab of tabs)tab.addEventListener('click',()=>reel(tab.dataset.part==='harp'?turn:0,!film.muted));
  tryIt.addEventListener('click',()=>{
    runTest(base);
    stage.querySelector('.pluck-input').focus({preventScroll:true});
  });
  seek.addEventListener('pointerdown',()=>{drag=true;refresh()});
  function drop(){if(drag){drag=false;refresh()}}
  for(const name of ['pointerup','pointercancel','change','blur','lostpointercapture'])seek.addEventListener(name,drop);
  window.addEventListener('pointerup',drop);
  seek.addEventListener('input',()=>{
    endCard=false;elapsed=Number(seek.value);target=elapsed/hz;previous=-1;
    if(visible)show();paint();
  });
  listen.addEventListener('click',()=>{
    if(picking)return;
    if(main&&!main.paused)main.pause();
    if(mode==='test'){
      if(!sample.paused){sample.pause();return}
      if(!trial)return;
      elapsed=calm.matches?endTest:endTest-74;paused=calm.matches;prior=0;
      sample.currentTime=0;paint();refresh();
      const result=sample.play();
      if(result)result.catch(err=>{if(err.name!=='AbortError')listen.querySelector('span').textContent='No audio'});
    }else if(!film.muted&&!film.paused){film.muted=true;listenUI()}
    else reel(turn,true);
  });
  if(main)main.addEventListener('play',()=>{sample.pause();film.muted=true;listenUI()});
  function motion(){
    if(mode==='test'&&trial){paused=calm.matches;elapsed=paused?endTest:startTest;paint();refresh()}
    else reel(study?turn:0,false,calm.matches);
  }
  if(calm.addEventListener)calm.addEventListener('change',motion);else calm.addListener(motion);
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('stringdialog',event=>{inDialog=!!event.detail;refresh()});
  if('ResizeObserver'in window)new ResizeObserver(resize).observe(area);
  window.addEventListener('resize',resize);
  if('IntersectionObserver'in window){
    new IntersectionObserver(entries=>{
      visible=entries[entries.length-1].isIntersecting;refresh();
    }).observe(stage);
  }
  stage.classList.add('drawn');bar.hidden=false;
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(resize);
  if(study)setTimeout(frameStudy,900);
  if(study&&node)runTest(node);else reel(study?turn:0,false,calm.matches);
})();


(function(){
  for (const v of document.querySelectorAll('#deployment .shot video')) {
    if (v.dataset.still) continue;
    v.parentElement.style.background='center / cover no-repeat url("'+v.poster+'")';
    const shown=()=>{v.classList.add('ready');v.parentElement.style.backgroundImage='none'};
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(shown);
    else if (v.readyState>=2) shown();
    else v.addEventListener('loadeddata',shown,{once:true});
  }
})();

/* Keep the real-world rate legible even when a row is enlarged. */
(function(){
  const root=document.getElementById('qualitative');
  const switches=Array.from(root.querySelectorAll('button[data-speed]'));
  const rows=Array.from(root.querySelectorAll('article.sync'));
  const text=root.querySelector('.screen-time');
  const fmt=n=>String(Number(n.toFixed(1)));
  function change(rate){
    for(const button of switches)button.setAttribute('aria-pressed',String(Number(button.dataset.speed)===rate));
    text.textContent='Each 30 s clip plays in '+fmt(30/rate)+' s.';
    for(const r of rows){
      const videos=r.querySelectorAll('video');
      for(const v of videos){v.defaultPlaybackRate=rate;v.playbackRate=rate}
      const stat=r.querySelector('.real-rate');
      stat.querySelector('b').textContent=rate+'×';
      const ratio=Number(r.dataset.duration)/30*rate;
      const tip='Autonomous robot. '+rate+'× clip playback. Average task time divided by screen time is '+fmt(ratio)+'×.';
      stat.title=tip;
      stat.setAttribute('aria-label',tip);
      r.querySelector('.time-scale').textContent=fmt(ratio)+'×';
    }
  }
  for(const button of switches)button.addEventListener('click',()=>change(Number(button.dataset.speed)));
  change(1);
  const modal=document.getElementById('hand-study');
  const trigger=document.querySelector('[data-open-hands]');
  const film=modal.querySelector('video');
  let active=false;
  function signal(value){
    if(value===active)return;
    active=value;
    document.documentElement.classList.toggle('hand-open',value);
    document.dispatchEvent(new CustomEvent('stringdialog',{detail:value}));
  }
  trigger.addEventListener('click',()=>{
    if(!modal.showModal){location.assign(film.dataset.file);return}
    signal(true);
    modal.showModal();
    if(!film.getAttribute('src'))film.src=film.dataset.file;
    if(film.ended)film.currentTime=0;
    const req=film.play();if(req)req.catch(()=>{});
  });
  modal.querySelector('button').addEventListener('click',()=>modal.close());
  modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
  modal.addEventListener('close',()=>{
    film.pause();signal(false);
    trigger.focus({preventScroll:true});
  });
})();
