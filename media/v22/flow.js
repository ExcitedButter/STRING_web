(() => {
  'use strict';
  const fig=document.querySelector('#schema figure.ps-flow');
  if(!fig)return;
  const find=sel=>fig.querySelector(sel), clip=find('video');
  const data=JSON.parse(find('[data-schema-evidence]').textContent);
  const timeline=[0,168,349,530,679,824,996];
  const rows=[...fig.querySelectorAll('.ps-link')];
  const paths=[...fig.querySelectorAll('.ps-arcs path.ps-base')];
  const fork=find('path.ps-travel'), pin=find('.ps-arcs circle');
  const action=find('.ps-caption'), code=find('pre'), toggle=find('.ps-toggle'), target=find('.ps-target');
  const heads=[...fig.querySelectorAll('.ps-labels span')];
  const calm=matchMedia('(prefers-reduced-motion:reduce)');
  const block=x=>Math.max(0,Math.min(1,x)),hermite=x=>{x=block(x);return x*x*(3-2*x)};
  const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const ink=(part,full)=>{
    let out='',i=0;
    for(let m of full.matchAll(/"[^"]*"|[0-9]+(?:\.[0-9]+)?|.+?(?="|[0-9]|$)/g)){
      const at=m.index,end=Math.min(part.length,at+m[0].length);
      if(at>=part.length)break;
      const chunk=esc(part.slice(at,end));
      let tag=m[0][0]==='"'?(full[at+m[0].length]===':'?'em':'b'):/^[0-9]/.test(m[0])?'i':null;
      out+=tag?'<'+tag+'>'+chunk+'</'+tag+'>':chunk;
      i=end;
    }
    return out+esc(part.slice(i));
  };
  let active=-1, lastPos=-100, progress=-1, readers=[], working=false,raf=0, userPaused=false;
  const style=(el,k,v)=>el.style.setProperty(k,v);
  function load(i){
    const d=data[i],snow=i===5;
    active=i;progress=-1;lastPos=-100;
    fig.dataset.active=d.slug;
    style(fig,'--active',d.color);style(fig,'--light',d.light);
    action.textContent=d.caption;
    find('.ps-title span').textContent=snow?'Schema transfer':'Schema record';
    find('.ps-record strong').textContent=d.title;
    find('.ps-record p').textContent=d.insight;
    target.textContent=snow?'Make a snowball':'Cut and serve bread';
    target.setAttribute('aria-label',snow?'Return to cutting bread':'See how the schema transfers to snow');
    heads[1].textContent=snow?'New event':'Event';
    for(const [j,row] of rows.entries()){
      const live=snow||j===i;
      row.toggleAttribute('data-active',live);
      row.setAttribute('aria-pressed',String(!snow&&j===i));
      row.children[1].textContent=snow?data[j].snow:data[j].event;
      const color=snow?d.color:data[j].color;
      style(row,'--trace',color);
      row.querySelectorAll('span').forEach(n=>{n.classList.remove('ps-live');style(n,'--draw',0)});
      paths[j].style.stroke=snow?d.color:'';
      paths[j].style.opacity=snow?'.6':'';
    }
    fork.setAttribute('d',paths[snow?2:i].getAttribute('d'));
    code.replaceChildren();
    readers=d.lines.map(line=>{
      const span=document.createElement('span');
      span.textContent='\u00a0'; code.append(span);
      const prefix=line.includes(': ')?line.indexOf(': ')+2:line.match(/^\s*/)[0].length;
      const units=Math.max(4,line.length-prefix);
      return {line,span,shown:-1,prefix,units};
    });
    code.setAttribute('aria-label',d.lines.join('\n'));
  }
  function paint(){
    const fr=clip.currentTime*22;
    let i=0;
    while(i<5&&fr>=timeline[i+1]-.001)i++;
    if(active!==i)load(i);
    const t=block((fr-timeline[i])/(timeline[i+1]-timeline[i]));
    const reduced=calm.matches;
    const full=clip.paused||reduced||clip.ended;
    const a=full?1:t;
    const d=data[i];
    const cursor=Math.round(a*275);
    if(cursor===progress)return;
    progress=cursor;
    for(const [j,row] of rows.entries())if(i===5||j===i){
      const t0=a-(i===5?.053*j:0);
      [...row.children].forEach((el,k)=>{
        const v=hermite((t0-[0,.139,.421][k])/.12);
        el.classList.toggle('ps-live',!k||v>.44);
        if(k)style(el,'--draw',v.toFixed(3));
      });
    }
    const merge=hermite((a-(i===5?.701:.584))/.17);
    style(fig,'--merge',1-merge);
    const point=fork.getPointAtLength(fork.getTotalLength()*merge);
    pin.setAttribute('cx',point.x);pin.setAttribute('cy',point.y);
    pin.style.opacity=String(merge>.013&&merge<.995);
    target.classList.toggle('joined',merge>.9);
    const bytes=readers.reduce((a,r)=>a+r.units+1,0);
    const pos=Math.floor(bytes*block((a-.065)/.685));
    if(pos===lastPos)return;
    lastPos=pos;let j=0;
    for(const row of readers){
      const len=row.line.length;
      const remaining=pos-j;
      const amount=Math.max(row.prefix,Math.min(row.prefix+remaining,len));
      const current=remaining>=0&&remaining<=row.units&&pos<bytes;
      if(row.shown!==amount||row.current!==current){
        row.span.innerHTML=ink(row.line.slice(0,amount),row.line)||'&nbsp;';
        row.span.classList.toggle('ps-pending',remaining<0);
        row.span.classList.toggle('current',current);
        row.span.classList.toggle('writing',current);
        if(current)style(row.span,'--caret',(amount*.951+.12)+'ch');
        row.shown=amount;row.current=current;
      }
      j+=row.units+1;
    }
  }
  function loop(){
    raf=0;paint();
    if(!clip.paused&&!clip.ended&&!document.hidden)raf=requestAnimationFrame(loop);
  }
  function sync(){
    if(raf)cancelAnimationFrame(raf);
    working=!clip.paused;
    toggle.setAttribute('aria-label',working?'Pause demonstration':'Play demonstration');
    toggle.classList.toggle('playing',working);
    loop();
  }
  function resume(){
    userPaused=false;
    if(!clip.getAttribute('src'))clip.src=clip.dataset.src;
    clip.play().catch(()=>sync());
  }
  function goTo(i){
    const play=!clip.paused;
    if(!clip.getAttribute('src'))clip.src=clip.dataset.src;
    function go(){
      clip.currentTime=(timeline[i]+(play?0:(timeline[i+1]-timeline[i])*.8))/22;
      if(play)resume();sync();
    }
    if(clip.readyState>0)go();else clip.addEventListener('loadedmetadata',go,{once:true});
  }
  for(const [j,row] of rows.entries())row.addEventListener('click',()=>goTo(j));
  target.addEventListener('click',()=>goTo(active===5?0:5));
  toggle.addEventListener('click',()=>{if(clip.paused)resume();else{userPaused=true;clip.pause();}});
  clip.addEventListener('play',()=>{if(userPaused)clip.pause();sync()});
  for(const name of ['seeking','loadedmetadata','pause','ended','seeked','timeupdate'])clip.addEventListener(name,()=>{if(name!=='timeupdate'||!raf)sync()});
  document.addEventListener('visibilitychange',sync);
  clip.controls=false;
  sync();
})();
