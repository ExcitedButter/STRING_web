/* A single canvas advances from the String Theory analogy to one reproducible pluck. */
(function(exports) {
 'use strict';
 const turn=493,span=1093;
 function paint(c,f,series,tall) {
   const t=((f%span)+span)%span;
   const {width,height}=c.canvas;
   const cycle=n=>exports.StringReplay.paint(c,n/turn,series,tall);
   const note=n=>exports.StringHarp.paint(c,n,tall);
   if(t<turn) { cycle(t);return; }
   if(t<turn+17) {
     cycle(turn-1);
     const x=(width+.4*width)*(.5-.5*Math.cos(Math.PI*(t-turn+1)/17))-.2*width;
     c.save();c.resetTransform();c.beginPath();
     c.moveTo(0,0);c.lineTo(x+.13*width,0);c.lineTo(x-.13*width,height);c.lineTo(0,height);c.clip();
     note(t-turn);c.restore();
   } else if(t<span-15)note(t-turn);
   else{
     note(t-turn);
     const x=width+width*.18-(width+.36*width)*(.5-.5*Math.cos(Math.PI*(span-t)/15));
     c.save();c.resetTransform();c.beginPath();
     c.moveTo(0,0);c.lineTo(x+.12*width,0);c.lineTo(x-.12*width,height);c.lineTo(0,height);c.clip();
     cycle(t-span);c.restore();
   }
 }
 exports.StringSequence={paint,turn,span}
})(window);
