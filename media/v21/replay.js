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

/* The String Theory drawing and the solver film share a clock. The local
   pluck experiment is opt-in, and can be run even without a video decoder. */
(function(){
  "use strict";
  const area=document.getElementById('self-evolution');
  const stage=area.querySelector('figure'),canvas=stage.querySelector('canvas');
  const film=stage.querySelector('video'),ctx=canvas.getContext('2d',{alpha:false});
  const bar=area.querySelector('.case-parts'),toggle=bar.querySelector('[data-toggle]');
  const tabs=Array.from(bar.querySelectorAll('[data-part]'));
  const tryIt=bar.querySelector('[data-playtest]'),listen=bar.querySelector('[data-hear]');
  const line=area.querySelector('.hx .st'),title=line.textContent,alt=canvas.getAttribute('aria-label');
  const sample=bar.querySelector('audio'),main=document.getElementById('fullFilm');
  if(!ctx||!window.StringSequence||!window.StringHarp||!window.StringPick)return;
  const query=new URL(location.href).searchParams,calm=matchMedia('(prefers-reduced-motion: reduce)');
  const study=query.get('study')==='harp'||query.get('chapter')==='harp';
  const given=Number(query.get('pick')),node=Number.isInteger(given)&&given>0&&given<123?given:null;
  const start=study&&node?'test':study?'harp':'loop';
  const series=JSON.parse(document.getElementById('rope-observations').textContent);
  const {turn,span}=StringSequence,hz=30,lastStudy=575,endTest=568,startTest=365;
  const length=span-turn;
  const base=HarpEvidence.test.at;
  // The compositor may retain a stale texture after a seek in a paused video.
  // Reduced motion therefore uses the exact terminal frame as a still.
  const terminal=document.createElement('img');
  terminal.className='harp-summary';terminal.hidden=true;terminal.alt='';
  terminal.setAttribute('aria-hidden','true');stage.appendChild(terminal);
  let mode='',tall=null,paused=calm.matches,visible=!('IntersectionObserver'in window),inDialog=false;
  let elapsed=0,prior=0,raf=0,previous=-1,transition=false,clockAt=null;
  let audioURL=null,trial=null,picking=false,blocked=false,version=0,startPlay=false;
  function listenUI(){
    const test=mode==='test';
    const audible=test?!sample.paused:mode==='harp'&&!film.muted&&!film.paused;
    listen.setAttribute('aria-pressed',String(audible));
    listen.querySelector('span').textContent=audible?(test?'Stop':'Mute'):(test?'Hear it':'Hear A4');
    listen.title=audible?(test?'Stop the simulated string':'Mute the harp'):
      test?'Hear the selected string at normal speed':'Replay the harp and compare five simulated plucks at the same gain';
    listen.setAttribute('aria-label',listen.title);
  }
  function discard(){
    sample.pause();
    if(audioURL){
      sample.removeAttribute('src');sample.load();URL.revokeObjectURL(audioURL);audioURL=null;
    }
    trial=null;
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
      discard();picking=true;paused=true;listen.disabled=true;toggle.disabled=true;
      line.textContent='Testing the same pluck with two vibration solvers.';
      refresh();
    },
    done(value,summary){
      picking=false;trial=value;audioURL=sound(trial);sample.src=audioURL;
      toggle.disabled=listen.disabled=false;
      elapsed=calm.matches?endTest:startTest;paused=calm.matches;prior=0;previous=-1;
      canvas.dataset.node=trial.at;canvas.dataset.before=trial.before.toFixed(6);canvas.dataset.after=trial.after.toFixed(6);
      canvas.setAttribute('aria-label',summary);
      line.textContent='Node '+trial.at+' of 122. Tap the string or use the arrow keys to move the pick.';
      paint();refresh();
    }
  });
  function progress(n){
    const f=Math.min(length-1,Math.max(0,Math.floor(n)));
    canvas.dataset.frame=String(mode==='loop'?Math.min(turn-1,f):turn+f);
    const tab=tabs[mode==='loop'?0:1];
    tab.style.setProperty('--played',(100*f/((mode==='loop'?turn:length)-1)).toFixed(2)+'%');
  }
  function paint(){
    const n=Math.floor(elapsed);
    if(n===previous)return;
    previous=n;progress(n);
    if(mode==='harp'){
      let clip='';
      if(transition&&(n<15||n>length-16)){
        // Reveal from the same diagonal edge as the feature cut.
        const entry=n<15,u=entry?(n+1)/15:(length-n)/15;
        const x=144*(.5-.5*Math.cos(Math.PI*u))-22;
        clip='polygon(0 0,'+(x+15)+'% 0,'+(x-15)+'% 100%,0 100%)';
        if(!entry)StringSequence.paint(ctx,0,series,tall);
      }
      film.style.clipPath=clip;
    }else if(mode)StringSequence.paint(ctx,mode==='test'?turn+n:n,series,tall);
  }
  function wanted(){return mode!==''&&visible&&!document.hidden&&!inDialog&&!paused&&!picking}
  function mark(){
    toggle.setAttribute('aria-label',paused?'Play animation':'Pause animation');
    stage.classList.toggle('still',paused);listenUI();
  }
  function stopFrames(){
    if(raf)cancelAnimationFrame(raf);
    prior=raf=0;
  }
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
      window.scrollTo({top:anchor,behavior:'instant'});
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
  function resize(){
    const available=area.getBoundingClientRect().width;
    const portrait=available<720&&(innerWidth<=innerHeight||available<480);
    if(enlarged){
      const rules=getComputedStyle(area);
      const width=area.clientWidth-parseFloat(rules.paddingLeft)-parseFloat(rules.paddingRight);
      const height=area.clientHeight-parseFloat(rules.paddingTop)-parseFloat(rules.paddingBottom)-bar.offsetHeight;
      const fit=Math.min(width,Math.max(1,height)*(portrait?760/1440:16/9));
      area.style.setProperty('--stage-width',Math.floor(fit)+'px');
    }
    const change=tall!==portrait;tall=portrait;
    stage.classList.toggle('tall',tall);
    const w=tall?760:1800,h=tall?1440:872;
    const ratio=Math.min(2,Math.max(1,stage.getBoundingClientRect().width*(devicePixelRatio||1)/w));
    const W=Math.round(w*ratio),H=Math.round(W*h/w);
    if(canvas.width!==W||canvas.height!==H){
      canvas.width=W;canvas.height=H;previous=-1;
      if(mode==='harp')StringSequence.paint(ctx,turn-1,series,tall);
    }
    if(change&&mode==='harp'){
      if(!film.seeking&&film.readyState>=2)elapsed=Math.min(length-1,film.currentTime*hz);
      clockAt=elapsed/hz;refresh();
    }
    if(mode)paint();
  }
  function position(){
    if(clockAt===null||film.readyState<1||mode!=='harp')return;
    const time=clockAt;clockAt=null;
    // A new stream can be a fraction of a frame into playback at loadedmetadata.
    // Avoid seeking it back to its own first frame while the decoder starts.
    if(time===0&&film.currentTime<1/hz)return;
    if(Math.abs(film.currentTime-time)>.012)film.currentTime=time;
  }
  function selectSource(){
    const data=film.dataset;
    const next=tall?data.phone:data.wide;
    const frame=elapsed>length-35?'Final':'Start';
    const poster=data[(tall?'phone':'wide')+frame];
    if(film.getAttribute('poster')!==poster)film.poster=poster;
    if(!terminal.hidden){
      const still=data[tall?'phoneFinal':'wideFinal'];
      if(terminal.getAttribute('src')!==still)terminal.src=still;
    }
    if(film.getAttribute('src')!==next){
      version++;startPlay=false;retried=false;
      film.pause();
      film.setAttribute('src',next);
      film.preload='auto';film.load();
    }
    position();
  }
  function fallback(){
    if(mode!=='harp')return;
    // A blocked or unsupported codec cannot disable the numerical model.
    blocked=true;enter('test');
    const note=stage.querySelector('.pick-report');
    if(note)note.textContent='Video unavailable. The interactive string solver is ready.';
  }
  // On a cold start WebKit can emit playing followed immediately by waiting,
  // with just the first frame available. Retry that start at most once.
  let retried=false;
  function watchFirstFrame(){
    if(retried||film.currentTime>=1/hz||!film.muted)return;
    const started=version;
    setTimeout(()=>{
      if(started!==version||mode!=='harp'||!wanted()||retried)return;
      if(film.paused||film.seeking||film.ended||!film.muted||film.error)return;
      if(film.readyState!==2||film.currentTime>=1/hz)return;
      retried=true;
      version++;startPlay=false;
      film.load();
      startMovie();
    },1300);
  }
  film.addEventListener('playing',watchFirstFrame);
  function startMovie(){
    if(startPlay||!film.paused)return;
    const issued=version;
    startPlay=true;
    const promise=film.play();
    if(!promise){startPlay=false;return}
    promise.then(()=>{if(issued===version){startPlay=false;listenUI()}}).catch(err=>{
      if(issued!==version)return;
      startPlay=false;
      if(err.name==='AbortError')return;
      if(err.name==='NotSupportedError'){fallback();return}
      paused=true;refresh();
    });
  }
  function refresh(){
    const running=wanted();
    if(mode==='harp'&&visible&&!document.hidden&&!inDialog)selectSource();
    if(mode==='harp'&&running){
      startMovie();
    }else if(!film.paused||startPlay){
      version++;startPlay=false;film.pause();
    }
    if(!running){
      stopFrames();sample.pause();
      if(!visible||document.hidden||inDialog)film.muted=true;
    }else if(!raf)raf=requestAnimationFrame(tick);
    mark();
  }
  function tick(time){
    raf=0;
    if(!wanted())return;
    if(mode==='harp'){
      if(clockAt===null&&!film.seeking&&film.readyState>=2)elapsed=Math.min(length-1,film.currentTime*hz);
    }else{
      if(mode==='test'&&!sample.paused)elapsed=startTest+sample.currentTime*hz;
      else if(prior)elapsed+=Math.max(0,time-prior)*hz/1000;
      if(mode==='loop'&&elapsed>=turn){
        if(blocked){elapsed=0;previous=-1}
        else{enter('harp',{auto:true});return}
      }
      if(mode==='test'&&elapsed>=endTest){
        elapsed=endTest;paused=true;paint();refresh();return;
      }
    }
    prior=time;paint();raf=requestAnimationFrame(tick);
  }
  function enter(next,opts={}){
    if(next==='harp'&&blocked&&!opts.auto)blocked=false;
    if(mode==='test'){
      picker.reset();discard();picking=false;
      delete canvas.dataset.before;delete canvas.dataset.after;
    }
    version++;startPlay=false;retried=false;
    toggle.disabled=listen.disabled=false;
    stopFrames();film.pause();film.muted=!opts.sound;
    film.style.clipPath='';clockAt=null;
    const was=mode;mode=next;previous=-1;
    const harp=mode==='harp',test=mode==='test';
    transition=!!opts.auto&&!calm.matches;
    paused=!opts.sound&&!opts.auto&&calm.matches;
    canvas.dataset.page=mode;
    picker.hide(!test);
    film.hidden=!harp;terminal.hidden=!(harp&&paused);
    stage.classList.toggle('previewing',harp);
    tabs.forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.part===mode)));
    tryIt.setAttribute('aria-pressed',String(test));
    canvas.setAttribute('aria-label',mode==='loop'?alt:bar.dataset.explain);
    if(test||harp)canvas.dataset.node=String(base);else delete canvas.dataset.node;
    if(test){
      elapsed=endTest;paint();picker.run(opts.node||base);
      return;
    }
    line.textContent=harp?bar.dataset.line:title;
    elapsed=paused?(harp?lastStudy:407):0;
    if(harp){
      if(was!=='loop'||transition)StringSequence.paint(ctx,turn-1,series,tall);
      clockAt=elapsed/hz;
    }
    paint();refresh();
  }
  function action(){
    if(picking)return;
    if(paused&&mode==='test'&&elapsed>=endTest){elapsed=startTest;previous=-1}
    if(paused&&mode==='harp'&&elapsed>=lastStudy){elapsed=0;clockAt=0;previous=-1;position()}
    paused=!paused;prior=0;terminal.hidden=true;
    refresh();
  }
  film.addEventListener('loadedmetadata',position);
  film.addEventListener('loadeddata',position);
  film.addEventListener('playing',listenUI);
  film.addEventListener('pause',listenUI);
  film.addEventListener('seeked',()=>{
    if(mode==='harp'&&clockAt===null){elapsed=Math.min(length-1,film.currentTime*hz);paint()}
  });
  film.addEventListener('ended',()=>{
    if(mode==='harp'&&film.ended)enter('loop',{auto:!calm.matches})
  });
  film.addEventListener('error',()=>{if(film.error)fallback()});
  for(const element of [toggle,canvas,film])element.addEventListener('click',action);
  tabs.forEach(tab=>tab.addEventListener('click',()=>enter(tab.dataset.part)));
  tryIt.addEventListener('click',()=>{
    enter('test');
    stage.querySelector('.pluck-input').focus({preventScroll:true});
  });
  for(const key of ['play','pause','ended'])sample.addEventListener(key,listenUI);
  listen.addEventListener('click',()=>{
    if(picking)return;
    if(main&&!main.paused)main.pause();
    if(mode==='test'){
      if(!sample.paused){sample.pause();return}
      if(!trial)return;
      elapsed=calm.matches?endTest:startTest;paused=calm.matches;prior=0;
      sample.currentTime=0;paint();refresh();
      const result=sample.play();
      if(result)result.catch(err=>{if(err.name!=='AbortError')listen.querySelector('span').textContent='No audio'});
      return;
    }
    if(mode==='harp'&&!film.muted&&!film.paused){film.muted=true;listenUI();return}
    enter('harp',{sound:true});
  });
  if(main)main.addEventListener('play',()=>{sample.pause();film.muted=true;listenUI()});
  function motion(){
    if(mode==='test'&&trial){
      paused=calm.matches;elapsed=paused?endTest:startTest;paint();refresh();
    }else enter(study?'harp':'loop');
  }
  if(calm.addEventListener)calm.addEventListener('change',motion);else calm.addListener(motion);
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('stringdialog',event=>{inDialog=!!event.detail;refresh()});
  if('ResizeObserver'in window)new ResizeObserver(resize).observe(area);
  window.addEventListener('resize',resize);
  if('IntersectionObserver'in window){
    new IntersectionObserver(entries=>{
      visible=entries[entries.length-1].isIntersecting;refresh();
    },{threshold:0}).observe(stage);
  }
  stage.classList.add('drawn');bar.hidden=false;
  resize();enter(start,{node});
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
