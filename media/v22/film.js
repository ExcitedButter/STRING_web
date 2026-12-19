/* Progressive, timestamp-addressable film. Preserve native controls and keyboard use. */
(function(){
  "use strict";
  const qs=(root,sel)=>root.querySelector(sel);
  const all=(root,sel)=>Array.from(root.querySelectorAll(sel));
  const screen=document.getElementById("screen");
  const main=qs(screen,"video");
  const btn=document.getElementById("filmPlay");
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
    const shots=[["world-liquid",426,"Pouring liquid"],["surface-tension",546,"Jet cross-section and surface tension"],["world-air",686,"Air and a paper plane"],["world-cards",1124,"Shuffling cards"],["world-bread",1529,"Cutting bread"],["world-snow",1935,"Shaping snow"],["world-harp",2321,"Plucking the harp"],["applications",2813,"Real Application"],["thread",2960,"Simulated suturing"],["liquid",3345,"Pipetting"],["droplet",3474,"Droplet detachment"],["inside",3567,"Surface waves"],["slide",3735,"Placing a glass slide"],["basketball",3890,"Basketball"],["dressing",4105,"Putting on a T-shirt"],["shoelace",4268,"Tying a shoelace"],["self-evolution",4507,"Self-evolution"],["solver",4857,"Acoustic boundary test"],["comparison",5257,"Simulation comparison"],["agent",5412,"STRING Agent"],["policy",5546,"Watch, Rehearse, Perform"],["watch",5667,"Extract hand motion"],["rehearse",5878,"Rehearse"],["schema",6128,"Physical schema"],["perform",6948,"Perform"],["results",7323,"Results"],["rollout",7935,"Ten autonomous rollouts"],["numbers",8263,"Quantitative comparison"],["poses",8408,"Different starting poses"]];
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
  function position(){
    if(jumpTo!==null&&main.readyState>0){
      const t=jumpTo;jumpTo=null;
      if(Math.abs(main.currentTime-t)>.019)main.currentTime=t;
    }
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
    alert.textContent="Playback was interrupted. ";
    const retry=document.createElement("button");
    retry.type="button";
    retry.textContent="Try again";
    retry.addEventListener("click",()=>{
      const at=main.currentTime||target;
      fallback=0;
      main.src=screen.dataset.src;
      start(at);
    },{once:true});
    alert.append(retry);
    alert.hidden=false
  });
  btn.addEventListener("click",()=>start(screen.classList.contains("chapter-cued")?target:0));
  document.addEventListener('stringdialog',e=>{if(e.detail&&!main.paused)main.pause()});
  window.stringV19Caption=caption;
  const param=new URL(location.href).searchParams.get("chapter");
  // Honor existing time links independently of the layout below the player.
  const frames=new Map([["world-liquid",426],["surface-tension",546],["world-air",686],["world-cards",1124],["world-bread",1529],["world-snow",1935],["world-harp",2321],["applications",2813],["thread",2960],["liquid",3345],["droplet",3474],["inside",3567],["slide",3735],["basketball",3890],["dressing",4105],["shoelace",4268],["self-evolution",4507],["solver",4857],["comparison",5257],["agent",5412],["policy",5546],["watch",5667],["rehearse",5878],["schema",6128],["perform",6948],["results",7323],["rollout",7935],["numbers",8263],["poses",8408],["film",0],["world",0],["weber",546],["water",426],["deployment",2813],["science",2960],["white-mouse",2960],["b12",2960],["b13",3345],["cell-culture",3345],["pipetting",3345],["liquid-drop",3474],["dye",3567],["mixing",3567],["glass",3735],["microscope",3735],["cell-counting",3735],["count",3735],["olympics",3890],["daily",4105],["laces",4268],["shoelaces",4268],["shirt",4105],["cloth",4105],["evolution",4507],["harp",2321],["audio",4857],["hand-motion",5667],["physical-schema",6128],["tasks",7935]]);
  if(frames.has(param))start(frames.get(param)/30,true);
})();
