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
    const shots=[["world-liquid",426,"Pouring liquid"],["surface-tension",546,"Jet cross-section and surface tension"],["world-air",686,"Air and a paper plane"],["world-cards",1124,"Shuffling cards"],["world-bread",1529,"Cutting bread"],["world-snow",1935,"Shaping snow"],["world-harp",2321,"Plucking the harp"],["applications",2813,"Real Application"],["thread",2996,"Fully autonomous suturing (simulated)"],["liquid",3410,"Pipetting"],["droplet",3467,"Droplet detachment"],["slide",3524,"Placing a glass slide"],["olympics",3636,"Olympics"],["crossover",3719,"Crossover"],["jump",3798,"Jump shot"],["layup",3882,"Layup"],["daily",3977,"Daily Life"],["shoelace",4061,"Tying a shoelace"],["self-evolution",4907,"Simulator Self-Evolution"],["solver",5257,"Checking the string endpoints"],["comparison",5657,"Simulation comparison"],["agent",5812,"STRING Agent"],["policy",5946,"Watch, Rehearse, Perform"],["watch",6067,"Watch · Extract hand motion"],["rehearse",6278,"Rehearse · Reconstruct the scene"],["schema",6528,"Physical schema"],["perform",7348,"Perform · 56-DoF actions"],["results",7723,"Results"],["rollout",8815,"Success on the Real Robot"],["numbers",9143,"Quantitative comparison"],["poses",9288,"Different starting poses"]];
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
  const frames=new Map([["world-liquid",426],["surface-tension",546],["world-air",686],["world-cards",1124],["world-bread",1529],["world-snow",1935],["world-harp",2321],["applications",2813],["thread",2996],["liquid",3410],["droplet",3467],["slide",3524],["olympics",3636],["crossover",3719],["jump",3798],["layup",3882],["daily",3977],["shoelace",4061],["self-evolution",4907],["solver",5257],["comparison",5657],["agent",5812],["policy",5946],["watch",6067],["rehearse",6278],["schema",6528],["perform",7348],["results",7723],["rollout",8815],["numbers",9143],["poses",9288],["film",0],["world",0],["weber",546],["water",426],["deployment",2813],["science",2996],["white-mouse",2996],["b12",2996],["b13",3410],["cell-culture",3410],["pipetting",3410],["liquid-drop",3467],["dye",3467],["mixing",3467],["inside",3467],["glass",3524],["microscope",3524],["cell-counting",3524],["count",3524],["basketball",3636],["jump-shot",3798],["dressing",3977],["shirt",3977],["cloth",3977],["laces",4061],["shoelaces",4061],["evolution",4907],["harp",2321],["audio",4907],["hand-motion",6067],["physical-schema",6528],["tasks",8815]]);
  if(frames.has(param))start(frames.get(param)/30,true);
})();
