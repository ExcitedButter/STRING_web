/* Progressive, timestamp-addressable film. Preserve native controls and keyboard use. */
(function(){
  "use strict";
  const qs=(root,sel)=>root.querySelector(sel);
  const all=(root,sel)=>Array.from(root.querySelectorAll(sel));
  const screen=document.getElementById("screen");
  const main=qs(screen,"video");
  const btn=document.getElementById("filmPlay");
  const jump=all(document,"[data-v17-time]");
  const alert=document.getElementById("filmError");
  const reduce=window.matchMedia("(prefers-reduced-motion: reduce)");
  const local=location.protocol==="file:";
  const tracks=JSON.parse(document.getElementById("fxTracks").textContent);
  const urls={};
  function trackURL(k){
    const row=tracks[k];
    if(!row)return "";
    if(!local)return row.href;
    if(!urls[k])urls[k]=URL.createObjectURL(new Blob([row.vtt],{type:"text/vtt"}));
    return urls[k]
  }
  function caption(v,key){
    const old=all(v,'track');
    if(old.length===2 && old[0].dataset.which===key && old[1].dataset.which===key+'-zh')return;
    const selected=old.find(t=>t.track.mode==='showing');
    old.forEach(t=>{t.track.mode='disabled';t.remove()});
    for(const [k,lang,name] of [[key,'en','English'],[key+'-zh','zh-Hans','简体中文']]){
      const t=document.createElement("track");
      t.kind="captions";t.srclang=lang;t.label=name;
      t.dataset.which=k;t.src=trackURL(k);
      v.append(t);
      if(old.length){
        // Configure both tracks while attached. A no-op disabled assignment leaves
        // the other language eligible for the browser's automatic track selection.
        const enabled=selected&&selected.srclang===lang;
        if(!enabled)t.track.mode="hidden";
        t.track.mode=enabled?"showing":"disabled";
      }
    }
  }
  caption(main,"feature");
  const reels=all(document,".fx-stage");
  let target=0, fallback=0, jumpTo=null;
  function otherVideos(v){[main,...reels.map(e=>qs(e,"video"))].forEach(q=>{if(q!==v&&!q.paused)q.pause()})}
  function play(v){
    otherVideos(v);
    const p=v.play();
    if(p)p.catch(e=>{if(e.name==="NotAllowedError")v.controls=true})
  }
  function mark(){
    const now=main.currentTime+.06;
    const head=jump.filter(a=>a.classList.contains("fx-bookmark"));
    const active=head.filter(a=>Number(a.dataset.v17Time)<=now).pop();
    head.forEach(a=>{if(a===active)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current")})
  }
  function position(){
    if(jumpTo!==null&&main.readyState>0){
      const t=jumpTo;jumpTo=null;
      if(Math.abs(main.currentTime-t)>.019)main.currentTime=t;
    }
    mark()
  }
  function start(t=0,scroll=false){
    alert.hidden=true;
    target=t;jumpTo=t;
    if(!screen.classList.contains("is-playing")){
      screen.classList.add("is-playing");
      main.tabIndex=0;
      main.src=screen.dataset.src;
    }
    if(scroll)document.getElementById("film").scrollIntoView({block:"start",behavior:reduce.matches?"instant":"smooth"});
    position();
    play(main);
    if(!scroll)main.focus({preventScroll:true})
  }
  main.addEventListener("loadedmetadata",position);
  main.addEventListener("timeupdate",mark);
  main.addEventListener("playing",()=>{alert.hidden=true;otherVideos(main)});
  main.addEventListener("error",async()=>{
    if(!main.hasAttribute("src"))return;
    if(!fallback&&!local){
      fallback=1;alert.hidden=false;alert.textContent="Opening a full copy for this browser…";
      try{
        const r=await fetch(screen.dataset.src);
        if(!r.ok)throw Error(r.status);
        const blob=await r.blob();
        jumpTo=main.currentTime||target;
        main.src=URL.createObjectURL(blob);
        play(main);return
      }catch(e){}
    }
    alert.textContent="Playback was interrupted. The MP4 link above opens the film directly.";
    alert.hidden=false
  });
  btn.addEventListener("click",()=>start());
  jump.forEach(a=>a.addEventListener("click",()=>start(Number(a.dataset.v17Time),!a.classList.contains("fx-bookmark"))));
  function onArrow(group,e){
    const i=group.indexOf(e.target);
    if(i<0)return;
    let j=i;
    if(e.key==="ArrowRight")j=(i+1)%group.length;
    else if(e.key==="ArrowLeft")j=(i+group.length-1)%group.length;
    else if(e.key==="Home")j=0;
    else if(e.key==="End")j=group.length-1;
    else return;
    e.preventDefault();group[j].focus({preventScroll:true});group[j].click()
  }
  function initReel(panel){
    const v=qs(panel,"video"),buttons=all(panel,"[data-shot]");
    let last=buttons[0],errorTries=0;
    let rev=0,manual=false,didAuto=false;
    const group=qs(panel,".fx-navigator");
    const msg=qs(panel,".fx-fault");
    const update=(b,explicit)=>{
      const d=b.dataset;
      errorTries=0;msg.hidden=true;
      const same=b===last;
      if(!same||!v.getAttribute("src")){
        rev++;
        caption(v,d.shot);
        v.poster=d.poster;v.src=d.movie;
        v.setAttribute("aria-label",d.title+" · "+d.kind);
        v.load();
      }else if(explicit)v.currentTime=0;
      last=b;
      buttons.forEach(node=>node.setAttribute("aria-pressed",String(node===b)));
      qs(panel,".fx-kicker").textContent=d.kind;
      qs(panel,".fx-head").textContent=d.title;
      qs(panel,".fx-body").textContent=d.story;
      qs(panel,".fx-note").textContent=d.scope;
      const link=qs(panel,".fx-browse");
      link.dataset.v17Time=d.start;
      link.textContent="Watch in the film · "+d.stamp;
      if(explicit){manual=true;play(v)}
    };
    buttons.forEach(b=>b.addEventListener("click",()=>update(b,true)));
    group.addEventListener("keydown",e=>onArrow(buttons,e));
    v.addEventListener("play",()=>{otherVideos(v)});
    v.addEventListener("error",async()=>{
      const my=rev;
      if(!v.hasAttribute("src"))return;
      if(!errorTries&&!local){
        errorTries++;
        try{
          const r=await fetch(last.dataset.movie);
          if(!r.ok)throw Error(r.status);
          const b=await r.blob();if(my!==rev)return;
          v.src=URL.createObjectURL(b);
          play(v);return
        }catch(e){}
      }
      msg.hidden=false;msg.href=last.dataset.movie
    });
    update(last,false);
    if("IntersectionObserver" in window){
      new IntersectionObserver(rows=>{
        const r=rows[0];
        if(!r.isIntersecting){
          if(!document.fullscreenElement&&!v.paused)v.pause()
        }else if(r.intersectionRatio>.56&&!reduce.matches&&main.paused&&!didAuto&&!manual&&!document.hidden){
          didAuto=true;play(v)
        }
      },{threshold:[0,.57]}).observe(v)
    }
  }
  reels.forEach(initReel);
  document.querySelectorAll(".fx-browse").forEach(b=>{if(!jump.includes(b))b.addEventListener("click",()=>start(Number(b.dataset.v17Time),true))});
  document.querySelectorAll(".fx-manual").forEach(p=>p.addEventListener("keydown",e=>onArrow(all(p,"button"),e)));
  window.stringV17Caption=caption;
  const param=new URL(location.href).searchParams.get("chapter");
  if(param&&["film","deployment","self-evolution","agent"].includes(param)){
    const n=["film","deployment","self-evolution","agent"].indexOf(param);
    start([0,3176/30,156,223.7][n],true)
  }
})();
