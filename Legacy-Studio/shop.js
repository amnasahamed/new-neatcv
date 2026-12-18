const numbers=/*NUMBERS*/[], price=499
$('#app').innerHTML=`<main id="shop"><nav><strong>neat<i>cv.</i></strong><small>CV writing + design &nbsp; <b>₹${price}</b></small></nav>
<div id="intro"><b>Pick your CV. We’ll write it.</b><p>ATS-friendly layout · One-page PDF · ₹${price}</p><small>Send your details. We tailor the CV to your target role.</small></div>
<div id="stage"><button id="close" aria-label="Close preview">✕</button><div id="frame" role="button" tabindex="0" aria-label="Toggle full screen"></div></div>
<footer><div class="bar"><button id="prev" aria-label="Previous">←</button><div id="label" aria-live="polite"></div><button id="next" aria-label="Next">→</button></div>
<button class="cta">Get this CV on WhatsApp · ₹${price} ↗</button><small>Swipe ↔ to browse · Tap to enlarge · Swipe ↕ to enquire</small></footer></main>
<dialog><b>WhatsApp preview</b><p style="margin:16px 0;line-height:1.5"></p><small>Sales number pending. No message was sent.</small><form method="dialog"><button class="cta" style="margin-top:20px">Back to designs</button></form></dialog>`
function go(d){idx=(idx+d+6)%6;$('#frame').innerHTML=paper(idx,samples[idx]);$('#label').innerHTML='<b>'+code(idx)+'</b><div class="dots">'+styles.map((s,i)=>'<i class="'+(i===idx?'on':'')+'"></i>').join('')+'</div>';fit();if(d&&!matchMedia('(prefers-reduced-motion: reduce)').matches)$('#frame').animate([{transform:'translateX('+d*45+'px)',opacity:.35},{}],{duration:220})}
function zoom(){$('#shop').classList.toggle('zoom');fit()}
function order(){let msg='Hi NeatCV! I’d like the ₹'+price+' CV writing and design service. I chose '+code(idx)+'. What details do you need from me?'
if(!numbers.length){$('dialog p').textContent=msg;$('dialog').showModal();return}
let n=numbers[Math.floor(Math.random()*numbers.length)]
try{n=sessionStorage.rep&&numbers.includes(sessionStorage.rep)?sessionStorage.rep:n;sessionStorage.rep=n}catch{}
location.href='https://wa.me/'+n+'?text='+encodeURIComponent(msg)}
$('#prev').onclick=()=>go(-1);$('#next').onclick=()=>go(1);$('.cta').onclick=order;$('#close').onclick=zoom
let start
$('#shop').onpointerdown=e=>{if(e.target.closest('button')||!e.isPrimary)return;start=e;$('#shop').setPointerCapture(e.pointerId)}
$('#shop').onpointercancel=()=>start=null
$('#shop').onpointerup=e=>{if(!start||start.pointerId!==e.pointerId)return;let dx=e.clientX-start.clientX,dy=e.clientY-start.clientY,x=Math.abs(dx),y=Math.abs(dy),tap=start.target.closest('#frame');start=null;if(x>44&&x>y*1.3)go(dx>0?-1:1);else if(y>85&&y>x*1.6)order();else if(x+y<12&&tap)zoom()}
onkeydown=e=>{if($('dialog').open)return;if(e.key==='ArrowRight')go(1);if(e.key==='ArrowLeft')go(-1);if(e.key==='Escape'&&$('.zoom')||e.key==='Enter'&&e.target===$('#frame'))zoom()}
go(0)
