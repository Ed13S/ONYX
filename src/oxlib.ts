/** Runtime injected into every simulation: turns stray LaTeX into real symbols, and draws circuits correctly by construction. */
export const OX_LIB = String.raw`(function(){
var G={alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',theta:'θ',lambda:'λ',mu:'μ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',phi:'φ',omega:'ω',Omega:'Ω',Delta:'Δ',Sigma:'Σ',Phi:'Φ',times:'×',cdot:'·',pm:'±',approx:'≈',neq:'≠',leq:'≤',geq:'≥',infty:'∞',rightarrow:'→',to:'→',degree:'°',sqrt:'√',propto:'∝',deg:'°',ohm:'Ω'};
var SUP={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻','+':'⁺'},SUB={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉'};
function map(t,m){return t.split('').map(function(c){return m[c]||c}).join('')}
function clean(s){
 if(typeof s!=='string'||!/\\[A-Za-z]|\$|\^[-{]?\d|_\{?\d/.test(s))return s;
 s=s.replace(/\\(?:text|mathrm|mathbf|operatorname|mathit)\{([^{}]*)\}/g,'$1').replace(/\\[,;: !]/g,' ');
 for(var i=0;i<4;i++)s=s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g,function(m,a,b){return(/[+\-\s]/.test(a)?'('+a+')':a)+'/'+(/[+\-\s]/.test(b)?'('+b+')':b)});
 s=s.replace(/\\([A-Za-z]+)/g,function(m,k){return G[k]||m});
 s=s.replace(/\^\{?(-?\d+)\}?/g,function(m,d){return map(d,SUP)}).replace(/_\{?(\d+)\}?/g,function(m,d){return map(d,SUB)});
 return s.replace(/\$/g,'').replace(/\{([^{}]*)\}/g,'$1');
}
var P=CanvasRenderingContext2D.prototype;['fillText','strokeText','measureText'].forEach(function(n){var o=P[n];P[n]=function(t){arguments[0]=clean(String(t));return o.apply(this,arguments)}});
function walk(n){if(n.nodeType===3){var c=clean(n.nodeValue);if(c!==n.nodeValue)n.nodeValue=c}else if(n.nodeType===1&&!/^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName))for(var k=n.firstChild;k;k=k.nextSibling)walk(k)}
function start(){walk(document.body);new MutationObserver(function(ms){ms.forEach(function(m){if(m.type==='characterData')walk(m.target);else m.addedNodes.forEach(walk)})}).observe(document.body,{childList:true,subtree:true,characterData:true})}
if(document.body)start();else addEventListener('DOMContentLoaded',start);

/* ---- OX.loop: a circuit loop whose parts sit ON the wire, with charge flowing through them ---- */
function loop(g,o){
 var x=o.x,y=o.y,w=o.w,h=o.h,L=2*(w+h),parts=(o.parts||[]).map(function(p){var s=p.side||'top',q=p.pos==null?.5:p.pos,m=Math.max(46,Math.min(Math.min(w,h)/2-8,q*0));
  var off=s==='top'?q*w:s==='right'?w+q*h:s==='bottom'?w+h+q*w:2*w+h+q*h;return Object.assign({},p,{s:off,half:(p.size||64)/2})});
 function pt(s){s=((s%L)+L)%L;if(s<w)return[x+s,y];s-=w;if(s<h)return[x+w,y+s];s-=h;if(s<w)return[x+w-s,y+h];s-=w;return[x,y+h-s]}
 var cx=x+w/2,cy=y+h/2;
 /* wire intervals = whole loop minus the gaps */
 var gaps=parts.map(function(p){return[p.s-p.half,p.s+p.half]}).sort(function(a,b){return a[0]-b[0]});
 var t=o.t||0,flow=o.flow==null?0:o.flow,col=o.wire||'#8b93a7';
 g.save();g.lineWidth=o.lineWidth||3;g.lineCap='round';g.lineJoin='round';g.strokeStyle=col;
 function inGap(s){s=((s%L)+L)%L;return parts.some(function(p){var d=Math.abs(((s-p.s+L*1.5)%L)-L/2);return d<p.half})}
 var step=3,run=false;g.beginPath();
 for(var s=0;s<=L+0.01;s+=step){var gp=inGap(s),q=pt(s);if(gp){run=false}else if(!run){g.moveTo(q[0],q[1]);run=true}else g.lineTo(q[0],q[1])}
 g.stroke();
 /* corners need to join: redraw corner points explicitly */
 /* charge carriers */
 var sp=o.spacing||26,n=Math.floor(L/sp),off=((flow*t)%sp+sp)%sp;g.fillStyle=o.charge||'#4cc2ff';
 for(var k=0;k<n;k++){var ss=k*sp+off;if(inGap(ss))continue;var c=pt(ss);g.beginPath();g.arc(c[0],c[1],o.dot||3.2,0,7);g.fill()}
 g.restore();
 /* parts */
 parts.forEach(function(p){var a=pt(p.s),b1=pt(p.s-1),b2=pt(p.s+1),ang=Math.atan2(b2[1]-b1[1],b2[0]-b1[0]);
  g.save();g.translate(a[0],a[1]);g.rotate(ang);g.lineWidth=o.lineWidth||3;g.lineCap='round';g.strokeStyle=col;g.fillStyle=col;
  var H=p.half,st=p.state||{};drawPart(g,p.type,H,st,p);g.restore();
  if(p.label){var dx=a[0]-cx,dy=a[1]-cy,m=Math.hypot(dx,dy)||1,tx=a[0]+dx/m*(p.side==='left'||p.side==='right'?H+16:34),ty=a[1]+dy/m*(p.side==='top'||p.side==='bottom'?34:12);
   g.save();g.font=(o.font||'600 13px system-ui');g.fillStyle=o.text||'#ececef';g.textAlign='center';g.textBaseline='middle';
   if(p.side==='left')g.textAlign='right';if(p.side==='right')g.textAlign='left';
   String(p.label).split('\n').forEach(function(ln,i,arr){g.fillText(ln,tx+(p.side==='left'?-6:p.side==='right'?6:0),ty+(i-(arr.length-1)/2)*16)});g.restore()}
 });
 return{point:pt,length:L}
}
function drawPart(g,type,H,st,p){
 var line=function(a,b,c,d){g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke()};
 if(type==='battery'||type==='cell'){var n=st.cells||1,gap=9,tot=(n*2-1)*gap/2;line(-H,0,-tot-2,0);line(tot+2,0,H,0);
  for(var i=0;i<n*2;i++){var px=-tot+i*gap/2*1,lg=i%2===1;px=-tot+i*gap;if(i>=n*2)break;g.lineWidth=lg?3:5;line(px,lg?-7:-14,px,lg?7:14)}g.lineWidth=3;
  g.fillStyle='#ff6b6b';g.font='700 13px system-ui';g.textAlign='center';g.fillText('+',tot+9,-14);g.fillStyle='#4cc2ff';g.fillText('−',-tot-9,-14);return}
 if(type==='resistor'){var N=6,w=2*(H-8)/N;line(-H,0,-H+8,0);g.beginPath();g.moveTo(-H+8,0);for(var i=0;i<N;i++)g.lineTo(-H+8+w*(i+.5),i%2?9:-9);g.lineTo(H-8,0);g.stroke();line(H-8,0,H,0);return}
 if(type==='bulb'||type==='lamp'){var b=Math.max(0,Math.min(1,st.brightness==null?(st.on?1:0):st.brightness)),r=15;
  if(b>0){var gr=g.createRadialGradient(0,0,2,0,0,r+26*b);gr.addColorStop(0,'rgba(255,221,94,'+(.35+.6*b)+')');gr.addColorStop(1,'rgba(255,221,94,0)');g.fillStyle=gr;g.beginPath();g.arc(0,0,r+26*b,0,7);g.fill()}
  line(-H,0,-r,0);line(r,0,H,0);g.fillStyle=b>0?'rgba(255,225,110,'+(.25+.6*b)+')':'transparent';g.beginPath();g.arc(0,0,r,0,7);if(b>0)g.fill();g.stroke();
  var d=r*.68;line(-d,-d,d,d);line(-d,d,d,-d);return}
 if(type==='switch'){var cl=!!st.closed;line(-H,0,-16,0);line(16,0,H,0);g.beginPath();g.arc(-16,0,3.5,0,7);g.fill();g.beginPath();g.arc(16,0,3.5,0,7);g.fill();
  if(cl)line(-16,0,16,0);else line(-16,0,12,-18);return}
 if(type==='led'){var b2=Math.max(0,Math.min(1,st.brightness||0)),col=st.color||'#ff5555';line(-H,0,-9,0);line(9,0,H,0);
  if(b2>0){var gr2=g.createRadialGradient(0,0,2,0,0,34);gr2.addColorStop(0,col);gr2.addColorStop(1,'rgba(0,0,0,0)');g.save();g.globalAlpha=.7*b2;g.fillStyle=gr2;g.beginPath();g.arc(0,0,34,0,7);g.fill();g.restore()}
  g.beginPath();g.moveTo(-9,-12);g.lineTo(-9,12);g.lineTo(9,0);g.closePath();g.fillStyle=b2>0?col:'transparent';if(b2>0)g.fill();g.stroke();line(9,-12,9,12);return}
 if(type==='capacitor'){line(-H,0,-5,0);line(5,0,H,0);line(-5,-14,-5,14);line(5,-14,5,14);return}
 if(type==='ammeter'||type==='voltmeter'){var r2=16;line(-H,0,-r2,0);line(r2,0,H,0);g.beginPath();g.arc(0,0,r2,0,7);g.stroke();g.font='700 15px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText(type==='ammeter'?'A':'V',0,1);return}
 line(-H,0,H,0);
}
window.OX={clean:clean,loop:loop};
})();`
