$('#app').innerHTML=`<div id="desk"><aside><strong>neat<i>cv.</i> Studio</strong>
<div class="actions"><select>${styles.map((s,i)=>'<option value="'+i+'">'+code(i)+'</option>').join('')}</select><button id="sample">Load sample</button><button id="clear">Clear</button></div>
<button class="cta">Print / Save PDF</button><div class="actions"><button id="save">Save work file</button><button id="load">Open work file</button></div>
<small>Work files contain personal data. Keep them private. Changes stay in this tab until saved.</small><input style="display:none" type=file accept=".json">
<section></section></aside><section id="proof"><div id="warn"></div><div id="frame"></div></section></div>`
function draw(){$('#frame').innerHTML=paper(idx,cv);let p=$('.paper'),over=p.scrollHeight>1122||p.scrollWidth>794;$('#warn').textContent=over?'Content exceeds A4. Shorten the text before printing.':'';$('.cta').disabled=over;$('#prints').innerHTML=over?'':p.outerHTML;fit()}
function fill(){$('select').value=idx;$('aside section').innerHTML=fields.map((f,i)=>'<label for="f'+i+'">'+f+'</label>'+(i===7?'<small>Role / Employer / Dates on one line, then one bullet per line. Separate jobs with a blank line.</small>':'')+'<textarea id="f'+i+'" rows="'+(i<5?1:i===7?13:3)+'"></textarea>').join('');document.querySelectorAll('textarea').forEach((t,i)=>{t.value=cv[i];t.oninput=()=>{cv[i]=t.value;draw()}});draw()}
$('select').onchange=e=>{idx=+e.target.value;draw()}
$('#sample').onclick=()=>{if(confirm('Replace current details with the sample?')){cv=samples[idx].slice();fill()}}
$('#clear').onclick=()=>{if(confirm('Clear all details?')){cv=fields.map(()=>'');fill()}}
$('.cta').onclick=()=>{document.title=cv[0]+' CV';print()}
$('#save').onclick=()=>{let a=document.createElement('a');a.download=cv[0]+'.json';a.href=URL.createObjectURL(new Blob([JSON.stringify({idx,cv})],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
$('#load').onclick=()=>$('input').click()
$('input').onchange=async e=>{try{let o=JSON.parse(await e.target.files[0].text());if(!Number.isInteger(o.idx)||!styles[o.idx]||!Array.isArray(o.cv)||o.cv.length!==10||!o.cv.every(t=>typeof t==='string'))throw Error();if(confirm('Replace current details with this file?')){idx=o.idx;cv=o.cv;fill()}}catch{alert('Invalid work file')}e.target.value=''}
fill()
