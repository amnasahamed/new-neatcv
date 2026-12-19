import {designs,colours,blank,render,paginate,pageCap} from './render.js'
const $=id=>document.getElementById(id)
const css=await (await fetch('/studio/template.css')).text()
const frame=document.querySelector('iframe')
try{localStorage.removeItem('neatcv.staff.v1')}catch{}
let standaloneDirty=false, latestFit={pages:1,overflow:false}
function draftKey(){
  if(crypto.randomUUID)return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]&15)|64
  bytes[8]=(bytes[8]&63)|128
  return Array.from(bytes,(n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('')
}
let draftId=draftKey()
const orderId=Number(new URLSearchParams(location.search).get('order'))
let cvRev,dirty=false,revision=0,saving=false,queued=false,stopped=false,autoTimer
let cv=blank(),pending,zoomed=false,timer
function announceSave(message,state='idle'){
  const status=$('status')
  status.textContent=message
  status.dataset.state=state
}
async function api(action,data={}){
  const response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-NeatCV':'studio'},body:JSON.stringify(data)})
  if(!response.ok)throw Object.assign(Error(await response.text()),{status:response.status})
  return action==='pdf'||action==='pdf-bleed'?response.blob():response.json()
}
function download(blob,ext,suffix=''){
  const a=document.createElement('a')
  a.download=(cv.name.trim()||'Draft')+' - '+cv.design+suffix+'.'+ext
  a.href=URL.createObjectURL(blob)
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function store(){
  if(orderId){
    revision++
    dirty=true
    if(stopped)return
    announceSave('Unsaved changes · #'+orderId,'pending')
    clearTimeout(autoTimer)
    autoTimer=setTimeout(()=>persist(true),2500)
    return
  }
  standaloneDirty=true
  announceSave('Private draft · Not saved','pending')
}
const narrowPreview=matchMedia('(max-width: 820px)')
const compactPreview=()=>narrowPreview.matches&&!document.body.classList.contains('preview')
let proofSection=null,editScroll=0
const editor=$('editor'),surface=$('surface')
function focusProof(){
  if(!compactPreview()||proofSection===null)return
  const doc=frame.contentDocument
  const target=proofSection==='header'?doc?.querySelector('main header'):
    doc?.querySelector('section[data-order="'+proofSection+'"],h2[data-preview-section="'+proofSection+'"]')
  if(!target)return
  const ratio=frame.getBoundingClientRect().width/794
  surface.scrollTop=Math.max(0,target.getBoundingClientRect().top*ratio-5)
}
editor.addEventListener('focusin',e=>{
  if(!e.target.matches('input:not([type="file"]),textarea'))return
  const section=e.target.closest('#sections > details')
  proofSection=section?[...$('sections').children].indexOf(section):'header'
  focusProof()
})
const visualViewport=window.visualViewport
function fitKeyboard(){
  const editing=!!document.activeElement?.matches('#editor input:not([type="file"]),#editor textarea')
  const shortened=editing&&narrowPreview.matches&&visualViewport&&visualViewport.scale<1.05&&window.innerHeight-visualViewport.height>80
  document.body.style.setProperty('--visible-editor-height',shortened?Math.floor(visualViewport.height)+'px':'')
  document.body.classList.toggle('keyboard-compact',!!shortened)
}
visualViewport?.addEventListener('resize',fitKeyboard)
window.addEventListener('resize',fitKeyboard)
editor.addEventListener('focusin',fitKeyboard)
editor.addEventListener('focusout',()=>requestAnimationFrame(fitKeyboard))
function scale(){
  const w=$('surface').clientWidth
  if(!w)return
  const ratio=compactPreview()?Math.min(.62,(w-16)/794):zoomed?1:Math.min(1,(w-32)/794,Math.max(.42,($('surface').clientHeight-38)/1123))
  frame.style.transform='scale('+ratio+')'
  $('sheet').style.width=794*ratio+'px'
  $('sheet').style.height=frame.offsetHeight*ratio+'px'
}
new ResizeObserver(scale).observe($('surface'))
function preview(){
  clearTimeout(timer)
  timer=0
  const guide=!cv.name&&!cv.role&&!cv.contact&&!cv.sections.some(s=>s.text.trim())
  frame.onload=()=>{
    const doc=frame.contentDocument
    if(!doc.querySelector('main'))return
    frame.style.height='1123px'
    for(const section of doc.querySelectorAll('section[data-order]')){
      const heading=section.querySelector('h2')
      if(heading)heading.dataset.previewSection=section.dataset.order
    }
    latestFit=paginate(doc)
    doc.documentElement.classList.add('cv-preview')
    const limit=pageCap(cv)
    const extra=latestFit.overflow&&!guide
    frame.style.height=Math.max(1123,doc.documentElement.scrollHeight)+'px'
    const label=guide?'Sample layout':extra?'Over '+limit+' A4 '+(limit===1?'page':'pages'):'A4 · '+latestFit.pages+' '+(latestFit.pages===1?'page':'pages')+(latestFit.compact?' · Auto compact':'')
    for(const el of [$('fit'),$('check')]){
      if(el.textContent!==label)el.textContent=label
      el.classList.toggle('warn',extra)
    }
    $('fitAdvice').textContent=extra?(limit<6?'Choose Automatic to let the CV flow, or shorten the content.':'This draft exceeds the automatic page limit, or a block cannot fit. Shorten long fields or split long entries.'):'A4 · 14 mm top/bottom and 16 mm side text margins on standard layouts. Use Files for the print-shop PDF.'
    $('compact').hidden=!(extra&&cv.compactMode!=='auto')
    scale()
    focusProof()
  }
  frame.srcdoc=render(cv,css,guide)
}
function change(){
  store()
  // Rate-limit live rendering without waiting for the user to stop typing.
  if(!timer)timer=setTimeout(preview,75)
}
function tab(show){
  if(show)editScroll=editor.scrollTop
  document.body.classList.toggle('preview',show)
  $('edit').setAttribute('aria-pressed',!show)
  $('view').setAttribute('aria-pressed',show)
  fitKeyboard()
  preview()
  if(!show)requestAnimationFrame(()=>{editor.scrollTop=editScroll})
}
$('edit').onclick=()=>tab(false)
$('view').onclick=()=>tab(true)
$('expandPreview').onclick=()=>{tab(true);$('view').focus({preventScroll:true})}
$('zoom').onclick=()=>{
  zoomed=!zoomed
  $('zoom').textContent=zoomed?'Fit page':'Zoom in'
  $('zoom').setAttribute('aria-pressed',zoomed)
  $('surface').scrollTo({top:0,left:0})
  scale()
}
function style(){
  $('manualLayout').hidden=(cv.compactMode??'manual')!=='manual'
  const index=designs.indexOf(cv.design)
  $('swatch').style.color=colours[index]
  $('portrait').hidden=index<5
  $('upload').hidden=cv.portal
  $('choose').textContent=cv.photo?'Change portrait':'Add portrait'
  $('remove').hidden=!cv.photo
  $('pt').textContent=cv.size+' pt'
  $('mm').textContent=cv.spacing+' mm'
}
for(const d of designs)$('design').add(new Option(d,d))
const controls=['name','role','contact','design','portal','size','spacing','pageLimit','compactMode']
controls.forEach(k=>$(k).oninput=e=>{
  cv[k]=k==='portal'?e.target.checked:k==='pageLimit'?Number(e.target.value):e.target.type==='range'?e.target.valueAsNumber:e.target.value
  style()
  change()
})
$('compact').onclick=()=>{cv.compactMode='auto';$('compactMode').value='auto';style();change()}
function sections(open=-1){
  $('sections').replaceChildren()
  cv.sections.forEach((item,i)=>{
    const block=document.createElement('details')
    block.open=i===open
    block.innerHTML='<summary><small></small><span></span></summary><div><input aria-label="Section title" placeholder="Section title" maxlength="100"><label class="section-layout">Columns<select aria-label="Section columns"><option value="1">1 column</option><option value="2">2 columns</option><option value="3">3 columns</option></select></label><div class="row formats"><button>Heading</button><button>Dates</button><button>• Bullet</button></div><textarea aria-label="Section content" maxlength="12000" placeholder="Add details here…"></textarea><div class="row"><button aria-label="Move up">↑</button><button aria-label="Move down">↓</button><button>Remove</button></div></div>'
    const title=block.querySelector('input'),text=block.querySelector('textarea')
    const columns=block.querySelector('select')
    title.value=item.title
    text.value=item.text
    columns.value=item.columns??1
    columns.onchange=()=>{
      if(columns.value==='1')delete item.columns
      else item.columns=Number(columns.value)
      label()
      change()
    }
    function label(){
      block.querySelector('span').textContent=item.title||'Untitled'
      const filled=Boolean(item.text.trim())
      block.dataset.filled=filled
      block.querySelector('small').textContent=(item.columns>1?item.columns+' col · ':'')+(filled?'Included':'Empty')
    }
    label()
    title.oninput=text.oninput=()=>{
      item.title=title.value
      item.text=text.value
      label()
      change()
    }
    block.querySelectorAll('.formats button').forEach((button,index)=>{
      button.onclick=()=>{
        const prefix=['# ','@ ','- '][index]
        const start=text.value.lastIndexOf('\n',text.selectionStart-1)+1
        const end=text.value.indexOf('\n',text.selectionEnd)
        const stop=end<0?text.value.length:end
        const lines=text.value.slice(start,stop).split('\n')
        const remove=lines.every(line=>line.startsWith(prefix))
        const result=lines.map(line=>(remove?'':prefix)+line.replace(/^[#@•*-] /,'')).join('\n')
        if(text.value.length+result.length-(stop-start)>text.maxLength)return
        text.setRangeText(result,start,stop,'end')
        text.focus()
        text.oninput()
      }
    })
    const [up,down,remove]=block.querySelectorAll('.row:last-child button')
    up.disabled=i===0
    down.disabled=i===cv.sections.length-1
    remove.disabled=cv.sections.length===1
    function move(j){
      cv.sections.splice(i,1)
      if(j>=0)cv.sections.splice(j,0,item)
      sections(j)
      change()
    }
    up.onclick=()=>move(i-1)
    down.onclick=()=>move(i+1)
    remove.onclick=()=>{if(!item.text||confirm('Remove this section?'))move(-1)}
    $('sections').append(block)
  })
}
$('add').onclick=$('addLast').onclick=()=>{
  if(cv.sections.length>=30)return alert('Maximum 30 sections.')
  cv.sections.push({title:'',text:''})
  sections(cv.sections.length-1)
  $('sections').lastChild.querySelector('input').focus()
  change()
}
function fill(){
  controls.forEach(k=>{if(k==='portal')$(k).checked=cv[k];else $(k).value=k==='pageLimit'?(cv.pageLimit??1):k==='compactMode'?(cv.compactMode??'manual'):cv[k]})
  style()
  sections()
  tab(false)
  document.querySelector('article').scrollTop=0
}
$('choose').onclick=()=>$('photo').click()
$('remove').onclick=()=>{cv.photo='';style();change()}
$('photo').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    const bitmap=await createImageBitmap(file)
    const c=document.createElement('canvas'),w=bitmap.width,h=bitmap.height,s=Math.min(w,h)
    c.width=c.height=512
    c.getContext('2d').drawImage(bitmap,(w-s)/2,(h-s)/2,s,s,0,0,512,512)
    bitmap.close()
    cv.photo=c.toDataURL('image/jpeg',.9)
    style()
    change()
  }catch{alert('Please choose a JPEG or PNG portrait.')}
}
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close())
$('files').onclick=()=>$('menu').showModal()
$('layout').onclick=()=>$('settings').showModal()
// Drafts an AI assistant (Claude, ChatGPT…) prepared through the NeatCV connector (prepare_cv) for this person.
let drafts=[]
const ago=t=>{const m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?m+' min ago':Math.round(m/60)+' h ago'}
async function loadDrafts(){
  try{drafts=(await api('drafts')).drafts}catch{drafts=[]}
  $('draftCount').hidden=!drafts.length
  $('draftCount').textContent=drafts.length
  const list=$('draftList')
  list.replaceChildren()
  if(!drafts.length){
    const p=document.createElement('p');p.className='empty'
    p.textContent='No AI drafts in the last 24 hours.'
    list.append(p);$('connect').open=true;return
  }
  for(const d of drafts){
    const b=document.createElement('button');b.type='button';b.className='draft'
    const t=document.createElement('b');t.textContent=d.name||'Untitled draft'
    const m=document.createElement('small');m.textContent=[d.role,d.design,ago(d.created)].filter(Boolean).join(' · ')
    const go=document.createElement('span');go.textContent='Review →'
    b.append(t,m,go)
    b.onclick=()=>openDraft(d.code)
    list.append(b)
  }
}
async function openDraft(code){
  try{review({...await api('import',{code}),fromDraft:code})}
  catch(err){alert(err.message);loadDrafts()}
}
$('mcpUrl').textContent=location.origin+'/mcp'
$('copyMcp').onclick=async()=>{
  try{await navigator.clipboard.writeText(location.origin+'/mcp');$('copyMcp').textContent='Copied ✓'}
  catch{getSelection().selectAllChildren($('mcpUrl'))}
  setTimeout(()=>$('copyMcp').textContent='Copy link',2000)
}
document.querySelectorAll('.apps button').forEach(tab=>tab.onclick=()=>{
  document.querySelectorAll('.apps button').forEach(t=>t.setAttribute('aria-selected',String(t===tab)))
  document.querySelectorAll('[data-steps]').forEach(ol=>ol.hidden=ol.dataset.steps!==tab.dataset.app)
})
if(/ChatGPT|OpenAI/i.test(document.referrer))document.querySelector('[data-app=chatgpt]').click()
$('ai').onclick=()=>{$('connect').open=false;loadDrafts();$('import').showModal()}
addEventListener('focus',loadDrafts)
loadDrafts()
{
  const code=new URLSearchParams(location.search).get('draft')
  if(code){
    const url=new URL(location.href);url.searchParams.delete('draft');history.replaceState(null,'',url)
    if(/^[a-f0-9]{16}$/.test(code))openDraft(code)
  }
}
$('reset').onclick=()=>{
  if(!confirm('Clear the current draft on this device? Save an editable file first if needed.'))return
  cv=blank()
  draftId=draftKey()
  $('menu').close()
  fill()
  if(orderId)store();else{standaloneDirty=false;announceSave('New private draft')}
}
$('save').onclick=()=>{
  download(new Blob([JSON.stringify({...cv,draftId},null,2)],{type:'application/json'}),'json')
  if(!orderId){standaloneDirty=false;announceSave('Editable copy downloaded','saved')}
  $('menu').close()
}
$('open').onclick=()=>$('file').click()
function review(data){
  pending=data
  document.querySelector('dialog[open]')?.close()
  $('summary').textContent=[data.design,data.name,data.role,data.contact,...data.sections.map(s=>s.title+'\n'+s.text)].join('\n\n')
  $('review').showModal()
}
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    if(file.size>4000000)throw Error()
    review(await api('check',JSON.parse(await file.text())))
  }catch{alert('Could not open this file. Choose a NeatCV Studio JSON draft.')}
}
$('load').onclick=async()=>{
  try{review(await api('import',{code:$('code').value.trim().toLowerCase()}))}
  catch(err){alert(err.message)}
}
$('accept').onclick=()=>{
  const {fromDraft,...data}=pending
  if(fromDraft)api('drafts',{action:'dismiss',code:fromDraft}).then(loadDrafts,()=>{})
  draftId=data.draftId||draftKey()
  cv=data
  pending=null
  $('review').close()
  $('code').value=''
  fill()
  store()
}
function ready(){
  if(!cv.name.trim()||!cv.sections.some(s=>s.text.trim())){
    alert('Enter a name and at least one CV section before exporting.')
    return false
  }
  if(designs.indexOf(cv.design)>=5&&!cv.portal&&!cv.photo)return confirm('No portrait added. Continue without a photo?')
  return true
}
function printCV(){
  frame.addEventListener('load',()=>{
    if(latestFit.overflow){$('settings').showModal();return}
    frame.contentWindow.print()
  },{once:true})
  tab(true)
}
$('print').onclick=()=>{$('menu').close();if(ready())printCV()}
$('fallbackPrint').onclick=()=>{$('pdfFallback').close();printCV()}
async function exportPdf(bleed=false){
  if(!ready())return
  const button=$(bleed?'exportBleed':'export')
  const original=button.innerHTML
  button.disabled=true
  button.textContent='Preparing…'
  try{download(await api(bleed?'pdf-bleed':'pdf',cv),'pdf',bleed?'-A4-print-bleed':'')}
  catch(err){
    if(!bleed&&(err.status===503||err.status===429))$('pdfFallback').showModal()
    else alert(err.message)
  }
  finally{button.disabled=false;button.innerHTML=original}
}
$('export').onclick=()=>exportPdf()
$('exportBleed').onclick=()=>{$('menu').close();exportPdf(true)}
// Order autosave: one request at a time, the latest edits are sent when it finishes.
async function persist(auto){
  if(!orderId||(auto&&(stopped||!dirty)))return
  clearTimeout(autoTimer)
  if(saving){queued=true;return}
  saving=true
  const before=revision
  announceSave('Saving… · #'+orderId,'pending')
  try{
    const result=await api('save-cv',{id:orderId,cvRev,cv,auto})
    cvRev=result.cvRev
    stopped=false
    if(before===revision){
      dirty=false
      announceSave((auto?'All changes saved':'Saved to order')+' · #'+orderId+' · '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),'saved')
    }
  }catch(err){
    if([403,409].includes(err.status)){
      stopped=true
      announceSave('Autosave paused · #'+orderId,'warning')
      alert(err.status===409?'This CV was changed in another window or by a colleague. Your edits are still here. Use Files → Save editable file, then reload the page.':err.message)
    }else{
      announceSave('Offline · retrying… · #'+orderId,'warning')
      if(auto)autoTimer=setTimeout(()=>persist(true),10000)
      else alert(err.message)
    }
  }finally{
    saving=false
    if(queued||(dirty&&revision!==before&&!stopped)){queued=false;clearTimeout(autoTimer);autoTimer=setTimeout(()=>persist(true),800)}
  }
}
async function versions(){
  $('versionList').replaceChildren()
  $('versionNote').textContent='Loading…'
  $('history').showModal()
  try{
    const {versions:list}=await api('cv-versions',{id:orderId})
    $('versionNote').textContent=list.length?'Restoring puts an older version in the editor. It is saved automatically, and the current version stays in this list.':'No saved versions yet. Versions are kept when you save and every few minutes while you edit.'
    for(const v of list){
      const row=document.createElement('div'),info=document.createElement('span'),go=document.createElement('button')
      row.className='version'
      info.textContent=new Date(v.at).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' · '+v.label+' · '+v.actor+'\n'+(v.name||'Untitled')+' · '+v.design
      go.textContent='Restore'
      go.onclick=async()=>{
        if(!confirm('Replace the editor contents with this version?'))return
        try{
          const restored=await api('cv-version',{id:orderId,snapshot:v.id})
          cv=await api('check',restored)
          $('history').close()
          fill()
          store()
        }catch(err){alert(err.message)}
      }
      row.append(info,go)
      $('versionList').append(row)
    }
  }catch(err){$('versionNote').textContent=err.message}
}
if(orderId){
  try{
    const job=await api('job',{id:orderId})
    cvRev=job.order.cvRev
    if(job.order.expires){
      $('mode').add(new Option('Use the customer’s uploaded CV','order'),0)
      $('mode').value='order'
      $('extractLabel').textContent='Import attached CV'
    }
    cv=job.cv||{...blank(),name:job.order.name}
    cv.design=job.order.design
    $('jobbar').hidden=false
    $('back').href=job.user==='admin'?'/admin':'/jobs'
    announceSave('Order #'+orderId)
    $('reset').hidden=true
    $('sync').onclick=async()=>{
      $('sync').disabled=true
      stopped=false
      try{await persist(false)}finally{$('sync').disabled=false}
    }
    $('versions').onclick=versions
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&dirty)persist(true)})
    window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})
  }catch(err){document.body.textContent='Unable to open order. '+err.message;throw err}
}else{
  announceSave('Private draft · This tab only')
  window.addEventListener('beforeunload',e=>{if(standaloneDirty){e.preventDefault();e.returnValue=''}})
}
window.addEventListener('pagehide',e=>{
  if(!e.persisted)return
  // Don’t keep either an order or a standalone CV visible in the browser Back cache.
  document.body.hidden=true
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
fill()

let aiProvider=''
async function openSource(current){
  if($('runAI').disabled)return alert('An AI request is still processing. Wait for it to finish before starting another.')
  if(current)$('mode').value='current'
  else if($('mode').value==='current')$('mode').value=$('mode').querySelector('option[value="order"]')?'order':'file'
  aiProvider=''
  $('consent').checked=false
  $('sourceTitle').textContent=current?'Rewrite a CV with AI':'Import or tailor a CV'
  $('sourceDialog').showModal()
  $('sourceForm').hidden=true
  $('connected').textContent='Checking AI connection…'
  $('consent').checked=false
  $('aiError').textContent=''
  try{
    const {provider,model,rewrite}=await api('ai-status')
    if(!provider){
      $('connected').textContent='Ask your administrator to connect OpenAI or Gemini in Admin → Settings. You can also use From AI to review drafts Claude or ChatGPT prepared.'
      return
    }
    aiProvider=provider
    $('connected').textContent=provider+' · '+model+(rewrite!==model?' (read) · '+rewrite+' (rewrite)':'')
    $('sourceForm').hidden=false
    $('mode').onchange()
  }catch(err){$('connected').textContent=err.message}
}
$('extract').onclick=()=>openSource(false)
$('rewriteCV').onclick=()=>openSource(true)
$('mode').onchange=()=>{
  const mode=$('mode').value
  $('fileLabel').hidden=mode!=='file'
  $('pasteLabel').hidden=mode!=='paste'
  $('original').required=mode==='file'
  $('paste').required=mode==='paste'
  const current=mode==='current'
  $('changeRequestLabel').hidden=!current
  $('sourceHelp').textContent=current?'Describe the requested change, or add a target role or job description. Review the suggestions before applying them.':
    'Leave both fields blank to extract the original details. Add a role or job description to tailor the wording.'
  $('consentLabel').textContent='I have permission to send '+(current?'CV section text and request details':'this CV and job details')+' to '+aiProvider+' for processing.'
  $('runAI').textContent=current?'Suggest section edits':'Extract and review'
}
function editable(parent,label,value,rows=0,max=12000){
  const wrap=document.createElement('label')
  wrap.textContent=label
  const input=document.createElement(rows?'textarea':'input')
  if(rows)input.rows=rows
  input.maxLength=max
  input.value=value
  wrap.append(input)
  parent.append(wrap)
  return input
}
function verify(data){
  $('usedModels').textContent='Processed with '+data.models.join(' → ')+(orderId?'':' · Draft '+draftId.slice(0,8))
  const inputs=$('inputs')
  inputs.replaceChildren()
  $('questions').textContent=data.verify?'Check with the candidate\n'+data.verify:''
  const name=editable(inputs,'Full name',data.name,0,160)
  const role=editable(inputs,'Job title',data.role,0,240)
  const contact=editable(inputs,'City, phone, email and links',data.contact,2,600)
  const sections=data.sections.map((section,i)=>{
    const box=document.createElement('fieldset'),legend=document.createElement('legend')
    legend.textContent='Section '+(i+1)
    box.append(legend)
    inputs.append(box)
    return {title:editable(box,'Heading',section.title,0,100),text:editable(box,'Details',section.text,5)}
  })
  $('verified').onsubmit=e=>{
    e.preventDefault()
    cv={...cv,name:name.value,role:role.value,contact:contact.value,sections:sections.map(s=>({title:s.title.value,text:s.text.value}))}
    $('verify').close()
    $('sourceForm').reset()
    fill()
    store()
  }
  $('sourceDialog').close()
  $('verify').showModal()
  $('verify').scrollTop=0
}
const sectionText=()=>cv.sections.map(({title,text})=>({title,text}))
function reviewSectionEdits(data,snapshot){
  const list=$('sectionChanges'),form=$('sectionEdits'),apply=$('applySectionEdits')
  list.replaceChildren()
  $('sectionConflict').textContent=''
  $('sectionModels').textContent='Suggested by '+data.models.join(' → ')
  $('sectionNotes').textContent=data.verify||''
  const proposals=data.edits.map(edit=>{
    const original=snapshot.sections[edit.index]
    const box=document.createElement('fieldset'),legend=document.createElement('legend')
    legend.textContent=original.title||'Section '+(edit.index+1)
    const label=document.createElement('label'),selected=document.createElement('input')
    label.className='check'
    selected.type='checkbox'
    selected.checked=true
    label.append(selected,' Apply this section')
    const reason=document.createElement('p')
    reason.className='hint'
    reason.textContent=edit.reason
    const grid=document.createElement('div')
    grid.className='change-grid'
    editable(grid,'Original wording',original.text,5).readOnly=true
    const replacement=editable(grid,'Proposed wording',edit.text,5)
    box.append(legend,label,reason,grid)
    list.append(box)
    selected.onchange=replacement.oninput=()=>sync()
    return {index:edit.index,selected,replacement}
  })
  function sync(){
    apply.disabled=!proposals.some(p=>p.selected.checked)
      ||proposals.some(p=>p.selected.checked&&!p.replacement.value.trim())
  }
  sync()
  if(!proposals.length){
    const empty=document.createElement('p')
    empty.textContent='No section edits were suggested. Your CV is unchanged.'
    list.append(empty)
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(apply.disabled)return
    if(snapshot.draftId!==draftId||JSON.stringify(snapshot.sections)!==JSON.stringify(sectionText())){
      $('sectionConflict').textContent='The CV changed after these suggestions were generated. Close this review and run the request again.'
      return
    }
    const changes=new Map(proposals.filter(p=>p.selected.checked).map(p=>[p.index,p.replacement.value]))
    cv.sections=cv.sections.map((section,index)=>changes.has(index)?{...section,text:changes.get(index)}:section)
    $('sectionReview').close()
    $('sourceForm').reset()
    fill()
    store()
  }
  $('sourceDialog').close()
  $('sectionReview').showModal()
  $('sectionReview').scrollTop=0
}
$('sectionReview').addEventListener('close',()=>{
  $('sectionChanges').replaceChildren()
  $('sectionNotes').textContent=''
  $('sectionConflict').textContent=''
  $('sectionEdits').onsubmit=null
})
$('sourceForm').onsubmit=async e=>{
  e.preventDefault()
  const mode=$('mode').value,button=$('runAI')
  const target=$('target').value.trim(),description=$('description').value.trim()
  button.disabled=true
  $('aiError').textContent=mode==='current'?'Assessing which sections need changes…':'Preparing your draft…'
  try{
    if(mode==='current'){
      const request=$('changeRequest').value.trim()
      if(!target&&!description&&!request)throw Error('Describe the requested change or add a target role.')
      if(!cv.sections.some(s=>s.text.trim()))throw Error('First add details to the CV.')
      const snapshot={draftId,sections:sectionText()}
      const result=await api('extract',{action:'propose-section-edits',...snapshot,orderId,target,description,request,consent:$('consent').checked,provider:aiProvider})
      if($('sourceDialog').open)reviewSectionEdits(result,snapshot)
      return
    }
    let kind='text',source
    if(mode==='file'){
      const file=$('original').files[0]
      if(!file||file.size>5*1024*1024)throw Error('Choose a file up to 5 MB.')
      kind=file.name.split('.').pop().toLowerCase()
      if(!['pdf','docx','txt','jpg','jpeg','png'].includes(kind))throw Error('Choose a supported file type.')
      source=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=()=>reject(Error('Unable to read this file.'))
        reader.readAsDataURL(file)
      })
    }else if(mode==='order')source='attached'
    else if(mode==='paste')source=$('paste').value.trim()
    if(!source)throw Error('The source is empty.')
    const data=await api('extract',{draftId,orderId,orderSource:mode==='order'?orderId:null,consent:$('consent').checked,kind,source,target,description,provider:aiProvider})
    if($('sourceDialog').open)verify(data)
  }catch(err){$('aiError').textContent=err.message}
  finally{button.disabled=false}
}
