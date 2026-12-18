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
    return {audio:listen(initial),at,nodes:N,sub:split,step:H*1000,micro:h*1e6,rate,pairs,
      before:1e6*sqrt(oldSum/pairs),after:1e6*sqrt(newSum/pairs),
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
    if(value&&!picker.hidden&&document.activeElement===picker)frame.querySelector('button').focus({preventScroll:true});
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
    if(result.at!==task.at||result.pairs!==1220||result.sub!==2016)throw Error('Mismatched A4 result');
    task=null;picker.classList.remove('pending','tracking');picker.removeAttribute('aria-busy');
    api.StringHarp.setTrial(result);
    const summary='Plucked at node '+result.at+'. RMS displacement error over 20 milliseconds falls from '+
      result.before.toFixed(2)+' to '+result.after.toFixed(2)+' micrometres against the exact modes on the same 124-node grid.';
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
/* One timebase for screen, keyboard, reduced motion and the exported movie. */
(function(){
  "use strict";
  const frame=document.querySelector('#self-evolution .schemafig');
  const canvas=frame.querySelector('canvas'),button=frame.querySelector('button');
  const c=canvas.getContext('2d',{alpha:false});
  if (!c||!window.StringReplay||!window.StringHarp||!window.StringSequence) return;
  const area=frame.closest('#self-evolution');
  const parts=area.querySelector('.case-parts'),jump=Array.from(parts.querySelectorAll('[data-part]'));
  const sample=parts.querySelector('audio'),listen=parts.querySelector('[data-hear]');
  const t=area.querySelector('.st')||area.querySelector('p'),title=t.textContent;
  const alt=canvas.getAttribute('aria-label'),away=parts.dataset.explain;
  const query=new URL(location.href).searchParams;
  const requested=query.get('study')==='harp'||query.get('chapter')==='harp';
  const series=JSON.parse(document.getElementById('rope-observations').textContent);
  const calm=matchMedia('(prefers-reduced-motion: reduce)');
  const poster=407,frames=window.StringSequence.span,turn=window.StringSequence.turn,hz=30;
  // An explicit "Harp pluck" entry skips the wipe from the previous drawing.
  // When listening, the decoded clip is the clock, even after a delayed first paint.
  const noteStart=turn+17,soundStart=turn+364;
  let paused=calm.matches,elapsed=requested?(calm.matches?turn+568:noteStart):paused?poster:0,prior=0,last=-1,raf=0,lastPart=-1;
  let visible=!('IntersectionObserver' in window),inDialog=false,tall=false;
  let custom=null,picking=false;
  const original=window.HarpEvidence.test.at;
  const fullSound=sample.getAttribute('src'),archiveTitle=listen.title;
  let generated=null;
  function changeSound(trial){
    if(!generated&&!trial)return;
    if(!sample.paused)sample.pause();
    const previous=generated;
    generated=null;
    if(trial){
      // A local PCM file for this particular pluck. The full-instrument
      // recording is restored only after the experiment has been reset.
      const pcm=trial.audio.pcm,bytes=2*pcm.length;
      const buffer=new ArrayBuffer(44+bytes),view=new DataView(buffer);
      const u16=(p,v)=>view.setUint16(p,v,true),u32=(p,v)=>view.setUint32(p,v,true);
      const text=(p,s)=>{for(let i=0;i<s.length;i++)view.setUint8(p+i,s.charCodeAt(i))};
      text(0,'RIFF');u32(4,36+bytes);text(8,'WAVEfmt ');u32(16,16);
      u16(20,1);u16(22,1);u32(24,trial.rate);u32(28,2*trial.rate);
      u16(32,2);u16(34,16);text(36,'data');u32(40,bytes);
      for(let i=0;i<pcm.length;i++)u16(44+2*i,pcm[i]);
      generated=URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
    }
    sample.setAttribute('src',generated||fullSound);
    sample.load();
    if(previous)URL.revokeObjectURL(previous);
    listen.title=trial?'This simulated string at normal speed. Pluck node '+trial.at+'.':archiveTitle;
    echo();
  }
  function revealTrial(){
    // Keep the comparison and sound control together after an explicit pluck.
    // An ordinary visit never moves the reader down the page.
    if(!custom||document.hidden||inDialog)return;
    const r=frame.getBoundingClientRect(),strip=parts.getBoundingClientRect();
    const y=strip.bottom+8-innerHeight;
    if(y>1&&r.top<innerHeight&&r.bottom>0)
      window.scrollBy({top:Math.ceil(y),behavior:calm.matches?'instant':'smooth'});
  }
  const picker=window.StringPick.attach(frame,window.HarpSetup,{
    start(){
      if(!sample.paused)sample.pause();
      picking=true;listen.disabled=true;paused=true;prior=0;refresh();
    },
    done(trial,summary){
      picking=false;custom=trial;changeSound(trial);listen.disabled=false;
      last=-1;prior=0;
      paused=calm.matches;
      elapsed=turn+(paused?568:365);
      canvas.setAttribute('aria-label',summary);
      canvas.dataset.node=trial.at;
      canvas.dataset.before=trial.before.toFixed(6);
      canvas.dataset.after=trial.after.toFixed(6);
      t.textContent='Plucked at node '+trial.at+'. The agent runs 2,016 vibration steps per 2 ms.';
      paint(elapsed);refresh();
      requestAnimationFrame(revealTrial);
    }
  });
  function resetPick(){
    if(!custom&&!picking)return;
    picker.reset();custom=null;picking=false;
    changeSound(null);listen.disabled=false;
    last=-1;lastPart=-1;
    delete canvas.dataset.before;delete canvas.dataset.after;
    canvas.dataset.node=original;
  }
  function paint(n){
    if (n===last) return;
    if(n<turn)resetPick();
    last=n;
    window.StringSequence.paint(c,n,series,tall);
    const part=Number(n>=turn);
    if(lastPart!==part){
      lastPart=part;
      canvas.dataset.page=part?'harp':'loop';
      canvas.setAttribute('aria-label',part?away:alt);
      picker.hide(!part);
      if(part)canvas.dataset.node=original;
      else delete canvas.dataset.node;
      jump.forEach((link,j)=>link.setAttribute('aria-pressed',String(j===part)));
      t.textContent=part?parts.dataset.line:title;
      parts.classList.toggle('harp',!!part);
    }
    jump[part].style.setProperty('--played',(100*(part?(n-turn)/(frames-turn):n/turn)).toFixed(2)+'%');
    canvas.dataset.frame=n;
  }
  function resize(){
    tall=area.getBoundingClientRect().width<720;
    frame.classList.toggle('tall',tall);
    const width=frame.getBoundingClientRect().width;
    const w=tall?760:1800,h=tall?1440:872;
    const scale=Math.max(1,Math.min(2,width*(devicePixelRatio||1)/w));
    const a=Math.round(scale*w),b=Math.round(a*h/w);
    if (canvas.width!==a||canvas.height!==b) {
      canvas.width=a;canvas.height=b;last=-1;
    }
    paint(Math.floor(elapsed));
  }
  function soundHead(){
    if (paused||sample.paused||sample.ended) return false;
    elapsed=soundStart+sample.currentTime*hz;
    return true;
  }
  function followSound(){
    if(!soundHead())return;
    prior=0;
    paint(Math.floor(elapsed));
  }
  function animate(t){
    if(!soundHead()&&prior)elapsed=(elapsed+Math.max(0,t-prior)*hz/1000)%frames;
    if(custom&&elapsed>=turn+568&&prior&&Number(canvas.dataset.frame)<turn+568){
      elapsed=turn+568;paused=true;prior=0;raf=0;
      paint(elapsed);refresh();return;
    }
    prior=t;
    paint(Math.floor(elapsed));
    raf=requestAnimationFrame(animate);
  }
  function refresh(){
    const running=visible&&!document.hidden&&!inDialog&&!paused;
    if (!running&&raf) {cancelAnimationFrame(raf);raf=prior=0}
    if (running&&!raf) raf=requestAnimationFrame(animate);
    button.setAttribute('aria-label',paused?'Play animation':'Pause animation');
    button.hidden=false;
    parts.hidden=false;
    if((!visible||document.hidden||inDialog)&&!sample.paused)sample.pause();
    frame.classList.toggle('still',paused);
  }
  function toggle(){
    if(picking)return;
    if(custom&&paused&&elapsed>=turn+568){elapsed=turn+365;prior=0;paint(elapsed)}
    paused=!paused; if(paused&&!sample.paused)sample.pause();
    refresh();
  }
  function change(e){
    resetPick();paused=e.matches;
    if (paused){sample.pause();elapsed=requested?turn+568:poster;paint(elapsed)}
    refresh();
  }
  function choose(index,hear=false){
    resetPick();
    if(!hear&&!sample.paused)sample.pause();
    paused=calm.matches;
    elapsed=index===0?(paused?poster:0):(paused?turn+568:hear?soundStart:noteStart);
    prior=0;paint(elapsed);refresh();
  }
  for(const [index,entry] of jump.entries())entry.addEventListener('click',()=>choose(index));
  function echo(){
    listen.setAttribute('aria-pressed',String(!sample.paused));
    const label=custom?'Hear this single string at normal speed':'Hear the full harp simulation at normal speed';
    listen.setAttribute('aria-label',sample.paused?label:'Stop the A4 sample');
    listen.querySelector('span').textContent=sample.paused?(custom?'Hear string':'Hear A4'):(custom?'Stop':'Stop A4');
  }
  for(const key of ['playing','timeupdate'])sample.addEventListener(key,followSound);
  sample.addEventListener('play',echo);sample.addEventListener('pause',echo);
  listen.addEventListener('click',()=>{
    if(!sample.paused){sample.pause();return}
    sample.currentTime=0;
    if(custom){
      paused=calm.matches;prior=0;
      elapsed=paused?turn+568:soundStart;
      paint(elapsed);refresh();
    }else choose(1,true);
    const result=sample.play();
    if(result)result.then(followSound).catch(e=>{
      if(e.name==='AbortError')return;
      listen.querySelector('span').textContent='Audio unavailable';
    });
  });
  echo();
  button.addEventListener('click',toggle);
  canvas.addEventListener('click',toggle);
  if (calm.addEventListener) calm.addEventListener('change',change);
  else calm.addListener(change);
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('stringdialog',e=>{inDialog=!!e.detail;refresh()});
  if('ResizeObserver' in window)new ResizeObserver(resize).observe(area);
  else window.addEventListener('resize',resize);
  if('IntersectionObserver' in window){
    new IntersectionObserver(rows=>{visible=rows[rows.length-1].isIntersecting;refresh()},{threshold:0}).observe(frame);
  }
  resize();frame.classList.add('drawn');refresh();
  const startNode=Number(query.get('pick'));
  if(query.get('study')==='harp'&&Number.isInteger(startNode)&&startNode>0&&startNode<123){
    picker.run(startNode);
    if(document.readyState!=='complete')
      window.addEventListener('load',()=>requestAnimationFrame(revealTrial),{once:true});
  }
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
