/* Progressive, timestamp-addressable film. Preserve native controls and keyboard use. */
(function(){
  "use strict";
  const qs=(root,sel)=>root.querySelector(sel);
  const all=(root,sel)=>Array.from(root.querySelectorAll(sel));
  const screen=document.getElementById("screen");
  const main=qs(screen,"video");
  const btn=document.getElementById("filmPlay");
  const jump=all(document,"[data-v19-time]");
  const alert=document.getElementById("filmError");
  const reduce=window.matchMedia("(prefers-reduced-motion: reduce)");
  const local=location.protocol==="file:";
  const tracks=JSON.parse(document.getElementById("fxTracks").textContent);
  const urls={};
  function trackURL(k){
    const row=tracks[k];
    if(!row)return "";
    if(!local&&row.href)return row.href;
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
  let target=0, fallback=0, jumpTo=null;
  function otherVideos(v){const tile=qs(document,".tp.on video");if(tile&&tile!==v&&!tile.paused)tile.pause()}
/* Keep the requested frame cued when the browser needs a gesture before playing sound. */
  function cueCover(){
    const cover=qs(screen,'.cover'),img=qs(cover,'img'),label=qs(btn,'span');
    const previews=JSON.parse(screen.getAttribute('data-chapter-stills'));
    const shots=[
      ['applications',3176,'Real-World Applications'],
      ['self-evolution',4472,'Self-evolution'],
      ['harp',4965,'From motion to sound'],
      ['agent',5565,'STRING Agent']
    ];
    const choice=shots.find(a=>Math.abs(a[1]-target*30)<.1);
    if(!choice||!main.paused)return;
    const [key,frame,title]=choice;
    img.src=previews[key];
    cover.setAttribute('aria-label',title);
    label.textContent='Play · '+title;
    screen.classList.add('chapter-cued');
    main.tabIndex=-1;
  }
  function clearCover(){
    if(!screen.classList.contains('chapter-cued'))return;
    screen.classList.remove('chapter-cued');
    main.tabIndex=0;
  }
  qs(screen,'.cover').addEventListener('click',()=>{
    if(screen.classList.contains('chapter-cued'))btn.click()
  });
  // Mobile WebKit may leave play() pending without a NotAllowedError.
  // Keep a chapter entry actionable until decoding has reached its requested time.
  function presentChapter(){
    if(main.paused||main.seeking||main.readyState<2||main.currentTime<target-.05)return;
    clearCover();
  }
  for(const e of ['playing','timeupdate','seeked'])main.addEventListener(e,presentChapter);
  function play(v){
    otherVideos(v);
    const p=v.play();
    if(p)p.catch(e=>{if(e.name==="NotAllowedError"){v.controls=true;if(v===main)cueCover()}})
  }
  function mark(){
    const now=main.currentTime+.06;
    const head=jump.filter(a=>a.classList.contains("fx-bookmark"));
    const active=head.filter(a=>Number(a.dataset.v19Time)<=now).pop();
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
    clearCover();
    alert.hidden=true;
    target=t;jumpTo=t;
    if(!screen.classList.contains("is-playing")){
      screen.classList.add("is-playing");
      main.tabIndex=0;
      main.preload="auto";
      main.src=screen.dataset.src;
    }
    if(scroll)document.getElementById("film").scrollIntoView({block:"start",behavior:reduce.matches?"instant":"smooth"});
    position();
    if(main.paused)cueCover();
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
  btn.addEventListener("click",()=>start(screen.classList.contains("chapter-cued")?target:0));
  jump.forEach(a=>a.addEventListener("click",()=>start(Number(a.dataset.v19Time),!a.classList.contains("fx-bookmark"))));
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
  const bar=qs(document,'.fx-chapters');
  bar.addEventListener('keydown',e=>onArrow(jump,e));
  document.addEventListener('stringdialog',e=>{if(e.detail&&!main.paused)main.pause()});
  window.stringV19Caption=caption;
  const param=new URL(location.href).searchParams.get("chapter");
  const names=['film','deployment','self-evolution','agent'];
  const index=names.indexOf(param==='applications'?'deployment':param);
  if(param==='harp')start(165.5,true);
  else if(index!==-1)start(Number(jump[index].dataset.v19Time),true);
})();
