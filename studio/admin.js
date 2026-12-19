import {designs,colours} from './render.js'
const $=id=>document.getElementById(id)
const states=['New','Awaiting details','In progress','Review','Delivered','Cancelled']
const payments=['Pending','Paid','Refunded','Waived']
const form=$('edit'),field=k=>form.elements.namedItem(k)
let orders=[],team=[],admin=false,archive=false,current,rows=[],prefs,metric='',timer
function msg(s){
  $('notice').textContent=s
  $('notice').hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>$('notice').hidden=true,4000)
}
async function api(action,data={}){
  const res=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-NeatCV':'studio'},body:JSON.stringify(data)})
  if(!res.ok)throw Error(await res.text())
  return res.json()
}
window.onunhandledrejection=e=>alert(e.reason.message)
function el(tag,text,cls){
  const n=document.createElement(tag)
  if(text!==undefined)n.textContent=text
  if(cls)n.className=cls
  return n
}
function button(text,fn){
  const b=el('button',text)
  b.type='button'
  b.onclick=fn
  return b
}
function opts(select,items){
  select.replaceChildren(...items.map(x=>Array.isArray(x)?new Option(x[1],x[0]):new Option(x,x)))
}
const who=login=>login?team.find(t=>t.login===login)?.name||login+' (removed)':'Unassigned'
const done=o=>['Delivered','Cancelled'].includes(o.status)
const date=d=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
const dayKey=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const late=o=>!done(o)&&o.due&&o.due<dayKey()
const dueLabel=o=>!o.due?'No due date':!done(o)&&o.due===dayKey()?'Due today':date(o.due+'T12:00')
const initials=name=>(name||'?').trim().split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toUpperCase()
function clearFilters(){
  metric=''
  for(const key of ['filter','owner','search'])$(key).value=''
  draw()
  $('search').focus()
}
const filters={'Open':o=>!done(o),'Unassigned':o=>!o.owner&&!done(o),'Overdue':late,'In review':o=>o.status==='Review','Delivered':o=>o.status==='Delivered'}
function draw(){
  const pool=orders.filter(o=>o.archived===archive)
  $('metrics').replaceChildren()
  for(const label of [ 'Open',admin?'Unassigned':'In review','Overdue','Delivered']){
    const b=button('',()=>{metric=metric===label?'':label;$('filter').value='';draw()})
    b.append(el('span',label),el('strong',pool.filter(filters[label]).length))
    b.setAttribute('aria-pressed',metric===label)
    $('metrics').append(b)
  }
  const term=$('search').value.trim().toLowerCase()
  rows=pool.filter(o=>(!metric||filters[metric](o))&&(!$('filter').value||o.status===$('filter').value)&&
    (!$('owner').value||o.owner===$('owner').value)&&('#'+o.id+' '+o.name+' '+o.phone+' '+o.design+' '+who(o.owner)).toLowerCase().includes(term))
  if($('sort').value==='newest'||archive)rows.sort((a,b)=>Number(b.id)-Number(a.id))
  else rows.sort((a,b)=>Number(done(a))-Number(done(b))||(a.due||'9999').localeCompare(b.due||'9999')||Number(b.id)-Number(a.id))
  $('queueTitle').textContent=archive?'Archived orders':admin?'Order queue':'Your queue'
  $('total').textContent=rows.length===pool.length
    ?rows.length+' '+(archive?'archived ':'')+'order'+(rows.length===1?'':'s')
    :rows.length+' of '+pool.length+' orders'
  $('archive').textContent=archive?'Back to orders':'View archive'
  $('csv').disabled=!rows.length
  const list=$('list')
  list.replaceChildren()
  if(!rows.length){
    const empty=el('div',undefined,'empty')
    const glyph=el('div',pool.length?'⌕':archive?'↶':'□','spark')
    glyph.setAttribute('aria-hidden','true')
    empty.append(glyph,el('h2',pool.length?'No matching orders':archive?'Archive is empty':admin?'Ready for your first order':'You’re all caught up'),
      el('p',pool.length?'Try a different search or reset the filters.':archive?'Archived orders will appear here.':admin?'Callback requests appear here. Use New order for WhatsApp enquiries.':'Orders assigned to you will appear here.'))
    if(pool.length)empty.append(button('Reset filters',clearFilters))
    if(admin&&!pool.length&&!archive){
      const add=button('Add an order',()=>edit())
      add.className='primary'
      empty.append(add)
    }
    list.append(empty)
    return
  }
  const header=el('div',undefined,'entry labels')
  header.setAttribute('aria-hidden','true')
  for(const title of ['Customer','Design','Assigned to','Due date','Status',''])header.append(el('span',title))
  list.append(header)
  for(const o of rows){
    const b=button('',()=>edit(o))
    b.className='entry'
    if(late(o))b.classList.add('is-overdue')
    const name=el('span',undefined,'customer')
    const av=el('span',initials(o.name),'avatar')
    av.setAttribute('aria-hidden','true')
    const copy=el('span',undefined,'customer-copy')
    copy.append(el('strong',o.name),el('small','#'+o.id+' · '+o.source+(o.expires?' · CV attached':'')))
    name.append(av,copy)
    const design=el('span',o.design,'design-cell')
    design.dataset.label='Design'
    const owner=el('span',who(o.owner),'owner-cell')
    owner.dataset.label='Assigned to'
    const due=el('span',dueLabel(o),'due-cell')
    due.dataset.label=late(o)?'Overdue':'Due date'
    if(late(o))due.classList.add('late')
    else if(dueLabel(o)==='Due today')due.classList.add('today')
    const arrow=el('span','›','arrow')
    arrow.setAttribute('aria-hidden','true')
    b.append(name,design,owner,due,el('span',o.status,'badge s'+states.indexOf(o.status)),arrow)
    list.append(b)
  }
}
function edit(o){
  current=o||{name:'',phone:'',design:designs[0],status:'New',owner:'',due:'',notes:'',payment:'Pending',archived:false}
  const locked=!admin&&done(current)
  $('orderTitle').textContent=o?'Order #'+o.id:'New order'
  $('drawerNote').textContent=o?o.status+' · '+dueLabel(o):'Start with the customer’s contact and design preference.'
  opts(field('owner'),[['','Unassigned'],...team.filter(t=>t.active||t.login===current.owner).map(t=>[t.login,t.name])])
  opts(field('status'),admin||locked?states:states.slice(0,4))
  for(const k of ['name','phone','design','status','owner','due','notes','payment']){
    field(k).value=current[k]
    field(k).disabled=locked||(!admin&&!['status','notes'].includes(k))
  }
  $('payLabel').hidden=!admin
  $('save').textContent=admin?'Save order':'Save changes'
  $('save').hidden=locked
  $('open').hidden=!o||locked
  $('open').textContent=o?.saved?'Open CV ↗':'Create CV ↗'
  $('archiveOrder').hidden=!o||!admin
  $('eraseOrder').hidden=!o||!admin
  $('archiveOrder').textContent=o?.archived?'Restore order':'Archive order'
  $('contact').replaceChildren()
  $('orderUsage').replaceChildren()
  if(admin&&o){
    const usage=report.cvs.find(c=>c.cv==='#'+o.id)
    if(usage)$('orderUsage').append(el('h3','AI usage'),el('p',usageLine(usage)))
  }
  $('sourceInfo').replaceChildren()
  if(o?.expires){
    $('sourceInfo').append(el('p','Old CV attached until '+date(o.expires)+'. Open the editor and select Import to review it.'))
    if(admin)$('sourceInfo').append(button('Remove attachment',async()=>{
      if(!confirm('Permanently remove the original CV?'))return
      const result=await api('remove-source',{id:o.id,version:o.version})
      o.version=result.version
      delete o.expires
      $('orderUsage').replaceChildren()
  if(admin&&o){
    const usage=report.cvs.find(c=>c.cv==='#'+o.id)
    if(usage)$('orderUsage').append(el('h3','AI usage'),el('p',usageLine(usage)))
  }
  $('sourceInfo').replaceChildren()
      await load()
    }))
  }
  $('history').replaceChildren()
  if(o){
    for(const [text,url] of [['Call','tel:'+o.phone],['WhatsApp ↗','https://wa.me/'+o.phone.replace('+','')]]){
      const a=el('a',text)
      a.href=url
      a.target='_blank'
      a.rel='noreferrer'
      $('contact').append(a)
    }
    $('history').append(el('h3','Activity'))
    for(const h of o.history){
      const p=el('p',h.event)
      p.append(el('small',h.actor+' · '+new Date(h.at).toLocaleString()))
      $('history').append(p)
    }
  }
  $('drawer').showModal()
  $('drawer').scrollTop=0
}
async function save(open=false,toggle=false){
  if(!form.reportValidity())return
  const values={...current,...Object.fromEntries(new FormData(form))}
  values.phone=values.phone.replace(/[ ()-]/g,'')
  if(!/^\+?\d{7,15}$/.test(values.phone))return alert('Enter a phone number with country code.')
  if(toggle)values.archived=!current.archived
  const id=current.id
  if(!id||Object.keys(values).some(k=>values[k]!==current[k])){
    if($('save').disabled)return
    $('save').disabled=true
    try{await api('order',values)}finally{$('save').disabled=false}
  }
  if(open){location.href='/create?order='+id;return}
  $('drawer').close()
  await load()
  msg(toggle?'Archive updated':'Order saved')
}
form.onsubmit=e=>{e.preventDefault();save()}
$('open').onclick=()=>save(true)
$('archiveOrder').onclick=()=>save(false,true)
let eraseTarget
$('eraseOrder').onclick=()=>{
  eraseTarget=current
  $('eraseSummary').textContent='#'+eraseTarget.id+' · '+eraseTarget.name
  $('eraseLabel').textContent='Type ERASE '+eraseTarget.id+' to confirm'
  $('eraseConfirm').value=''
  $('eraseSubmit').disabled=true
  $('eraseStatus').textContent=''
  $('eraseDialog').showModal()
}
$('eraseConfirm').oninput=()=>{$('eraseSubmit').disabled=$('eraseConfirm').value!=='ERASE '+eraseTarget?.id}
$('eraseForm').onsubmit=async e=>{
  e.preventDefault()
  if(!$('eraseDialog').open||$('eraseSubmit').disabled||!eraseTarget)return
  const {id,version,cvRev}=eraseTarget
  $('eraseSubmit').disabled=true
  $('eraseStatus').textContent='Erasing the selected order…'
  try{
    await api('order',{action:'erase',id,version,cvRev:cvRev||0,confirm:$('eraseConfirm').value})
    $('eraseDialog').close()
    $('drawer').close()
    msg('Order #'+id+' erased from the live studio')
    await load()
  }catch(err){$('eraseStatus').textContent=err.message}
}

$('new').onclick=()=>edit()
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close())
$('archive').onclick=()=>{archive=!archive;metric='';draw()}
$('filter').onchange=()=>{metric='';draw()}
$('owner').onchange=$('sort').onchange=$('search').oninput=draw
$('refresh').onclick=async()=>{
  $('refresh').disabled=true
  try{await load();msg('Orders refreshed')}finally{$('refresh').disabled=false}
}
$('csv').onclick=()=>{
  const keys=['id','name','phone','design','owner','due','status','payment','source']
  const quote=v=>'"'+(/^[\s=+@-]/.test(v)?"'":'')+String(v).replaceAll('"','""')+'"'
  const a=el('a')
  a.href=URL.createObjectURL(new Blob([[keys.join(','),...rows.map(o=>keys.map(k=>quote(o[k])).join(','))].join('\r\n')],{type:'text/csv'}))
  a.download='neatcv-orders.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function insights(){
  $('insights').replaceChildren()
  for(const [title,key,values] of [['Design requests','design',designs],['Order status','status',states],['Payment status','payment',payments],['Order source','source',['Manual','Gallery']]]){
    const panel=el('div',undefined,'panel pad')
    panel.append(el('h2',title),el('p','All time · includes archived orders'))
    for(const v of values){
      const count=orders.filter(o=>o[key]===v).length
      const line=el('div',undefined,'row')
      line.append(el('span',v),el('b',count))
      const bar=el('progress')
      bar.max=orders.length||1
      bar.value=count
      panel.append(line,bar)
    }
    $('insights').append(panel)
  }
}
async function account(action,login,name,email){
  if(['reset','toggle'].includes(action)&&!confirm((action==='reset'?'Replace the password for ':'Change account access for ')+login+'?'))return
  const result=await api('team',{action,login,name,email})
  await load()
  $('member').reset()
  if(result.password){
    $('secret').textContent='Username   '+login+'\nPassword   '+result.password
    $('credential').showModal()
  }
}
$('member').onsubmit=e=>{
  e.preventDefault()
  const {name,login,email}=Object.fromEntries(new FormData(e.target))
  account('add',login,name,email)
}
let editing
function editMember(t){
  editing=t
  $('memberTitle').textContent='Edit '+t.login
  $('memberName').value=t.name
  $('memberEmail').value=t.email||''
  const open=orders.filter(o=>o.owner===t.login&&!done(o)&&!o.archived).length
  $('memberDelete').disabled=!!open
  $('memberOpen').textContent=open?'Reassign their '+open+' open order'+(open===1?'':'s')+' before deleting this account.':'Deleting removes this login. Past orders keep their history.'
  $('memberDialog').showModal()
}
$('memberForm').onsubmit=async e=>{
  e.preventDefault()
  await account('edit',editing.login,$('memberName').value,$('memberEmail').value)
  $('memberDialog').close()
  msg('Team member updated')
}
$('memberDelete').onclick=async()=>{
  if(!confirm('Delete the account '+editing.login+'? This cannot be undone.'))return
  await account('delete',editing.login)
  $('memberDialog').close()
  msg('Account deleted')
}
function manage(){
  $('people').replaceChildren()
  if(!team.length)$('people').append(el('p','No staff accounts yet.'))
  for(const t of team){
    const box=el('div',undefined,'person')
    const n=orders.filter(o=>o.owner===t.login&&!done(o)&&!o.archived).length
    const seen=t.lastSeen?'Last signed in '+date(t.lastSeen):'Never signed in'
    box.append(el('b',t.name),el('small',t.login+(t.email?' · '+t.email:'')+' · '+n+' open · '+(t.active?'Active':'Disabled')+' · '+seen),
      button('Edit',()=>editMember(t)),button('Reset password',()=>account('reset',t.login)),button(t.active?'Disable':'Enable',()=>account('toggle',t.login)))
    $('people').append(box)
  }
  $('phone').value=prefs.phone
  $('requests').checked=prefs.requests
  $('uploads').checked=!!prefs.uploads
  $('visible').replaceChildren()
  designs.forEach((d,i)=>{
    const label=el('label',undefined,'check')
    const input=el('input')
    input.type='checkbox'
    input.checked=prefs.visible.includes(d)
    input.value=d
    input.style.accentColor=colours[i]
    label.append(input,d)
    $('visible').append(label)
  })
}
$('prefs').onsubmit=async e=>{
  e.preventDefault()
  const visible=[...$('visible').querySelectorAll(':checked')].map(x=>x.value)
  if(!visible.length)return alert('Keep at least one design visible.')
  prefs=await api('settings',{visible,phone:$('phone').value.replace(/[ ()-]/g,''),requests:$('requests').checked,uploads:$('uploads').checked})
  msg('Gallery settings saved')
}
// Backups
function saveFile(name,text){
  const a=el('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  a.download=name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
async function downloadBackup(prefix='neatcv-backup'){
  const data=await api('backup')
  saveFile(prefix+'-'+new Date().toISOString().slice(0,16).replace(/[T:]/g,'-')+'.json',JSON.stringify(data))
  return data
}
$('backup').onclick=async()=>{
  $('backup').disabled=true
  try{await downloadBackup();$('backupStatus').textContent='Backup download started.'}
  catch(err){$('backupStatus').textContent=err.message}
  finally{$('backup').disabled=false}
}
$('restoreFile').onclick=()=>$('backupFile').click()
let restoringFile,safetyFingerprint
function readyRestore(){
  $('restoreSubmit').disabled=!(safetyFingerprint&&$('restoreSaved').checked&&$('restoreConfirm').value==='RESTORE')
}
$('backupFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  $('backupStatus').textContent='Checking restore file…'
  $('restoreFile').disabled=true
  try{
    if(file.size>12*1024*1024)throw Error('The file exceeds the 12 MiB JSON restore limit.')
    let data
    try{data=JSON.parse(await file.text())}catch{throw Error('This is not a readable JSON backup.')}
    const preview=await api('restore',{action:'preview',backup:data})
    restoringFile=data
    safetyFingerprint=''
    $('restoreForm').reset()
    $('restoreSaved').disabled=true
    $('restoreStatus').textContent=''
    $('restoreDownload').disabled=false
    $('restoreSummary').textContent=new Date(preview.created).toLocaleString()+' · '+preview.orders+' orders · '+preview.team+' staff accounts · '+preview.uploads+' unexpired originals · '+preview.snapshots+' CV versions'
    $('backupStatus').textContent=''
    readyRestore()
    $('restoreDialog').showModal()
  }catch(err){$('backupStatus').textContent=err.message}
  finally{$('restoreFile').disabled=false}
}
$('restoreDownload').onclick=async()=>{
  $('restoreDownload').disabled=true
  try{
    const backup=await downloadBackup('neatcv-before-restore')
    safetyFingerprint=backup.fingerprint
    $('restoreSaved').checked=false
    $('restoreSaved').disabled=false
    $('restoreStatus').textContent='Download started. Confirm once you’ve saved the file.'
    readyRestore()
  }catch(err){$('restoreStatus').textContent=err.message}
  finally{$('restoreDownload').disabled=false}
}
$('restoreSaved').onchange=$('restoreConfirm').oninput=readyRestore
$('restoreForm').onsubmit=async e=>{
  e.preventDefault()
  if(!$('restoreDialog').open||$('restoreSubmit').disabled||!restoringFile)return
  $('restoreSubmit').disabled=true
  $('restoreDownload').disabled=true
  $('restoreStatus').textContent='Replacing studio records…'
  try{
    const result=await api('restore',{backup:restoringFile,confirm:'RESTORE',expectedFingerprint:safetyFingerprint})
    $('restoreDialog').close()
    $('backupStatus').textContent='Restored '+result.orders+' orders, '+result.uploads+' original files and '+result.snapshots+' CV versions.'
    await load()
  }catch(err){
    safetyFingerprint=''
    $('restoreSaved').checked=false
    $('restoreSaved').disabled=true
    $('restoreStatus').textContent=err.message
  }finally{$('restoreDownload').disabled=false;readyRestore()}
}
$('restoreDialog').addEventListener('close',()=>{restoringFile=null;safetyFingerprint=''})
async function googleStatus(){
  try{
    const s=await (await fetch('/auth/status')).json()
    $('googleStatus').textContent=s.google?'Active. The sign-in page shows a Sign in with Google button.':'Not set up yet. Add the GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets to turn it on. Authorised redirect URI: '+s.callback
  }catch{$('googleStatus').textContent=''}
}
$('googleForm').onsubmit=async e=>{
  e.preventDefault()
  const result=await api('access',{emails:$('adminEmails').value.split(/[\s,;]+/).filter(Boolean)})
  $('adminEmails').value=result.emails.join('\n')
  msg('Admin emails saved')
}
async function pitrStatus(){
  try{await api('pitr',{action:'status'})}catch{return}
  $('pitrPanel').hidden=false
  const now=new Date(),local=d=>new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
  $('pitrTime').max=local(now)
  $('pitrTime').min=local(new Date(now-30*86400000))
  const undo=localStorage.getItem('neatcv.undo')
  $('pitrUndo').hidden=!undo
  if(undo)$('pitrNote').textContent='Last restore: '+new Date(Number(localStorage.getItem('neatcv.undoAt'))).toLocaleString()+'. Undo returns the data to how it was just before that restore.'
}
async function rewind(payload,done){
  const result=await api('pitr',payload)
  localStorage.setItem('neatcv.undo',result.undo)
  localStorage.setItem('neatcv.undoAt',Date.now())
  $('pitrNote').textContent='Restoring… the page reloads in a few seconds.'
  setTimeout(()=>location.reload(),4000)
  msg(done)
}
$('pitrRestore').onclick=async()=>{
  const at=new Date($('pitrTime').value).getTime()
  if(!at)return alert('Choose a date and time.')
  if(prompt('Rewind ALL studio data to '+new Date(at).toLocaleString()+'?\nChanges made after that time will disappear. Previously erased records can come back; reapply erasures before reopening the studio.\n\nType RESTORE to continue.')!=='RESTORE')return
  await rewind({action:'restore',at},'Restore started')
}
$('pitrUndo').onclick=async()=>{
  if(!confirm('Undo the last restore and return to the data from just before it? Reapply any customer erasures after restoring.'))return
  const bookmark=localStorage.getItem('neatcv.undo')
  await rewind({action:'undo',bookmark},'Undo started')
  localStorage.removeItem('neatcv.undo')
}
function tab(){
  const key=admin&&['team','insights','settings'].includes(location.hash.slice(1))?location.hash.slice(1):'orders'
  for(const b of $('tabs').children){
    const selected=b.dataset.tab===key
    b.setAttribute('aria-pressed',selected)
    $(b.dataset.tab).hidden=!selected
    if(selected){
      $('heading').textContent=admin?b.textContent:'My orders'
      $('viewDescription').textContent=admin?{
        orders:'Keep every CV request moving, from first enquiry to delivery.',
        insights:'See which designs customers request and how orders are progressing.',
        team:'Set up staff access and see who has work assigned.',
        settings:'Manage the gallery, AI connections, and workspace access.'
      }[key]:'Review your assignments, update progress, and open the CV editor.'
      document.title='NeatCV · '+$('heading').textContent
    }
    b.onclick=()=>location.hash=b.dataset.tab
  }
  $('new').hidden=!admin||key!=='orders'
}
window.onhashchange=()=>{
  tab()
  if(admin&&location.hash==='#settings'&&!loaded&&savedConfig?.provider&&!$('apiKey').value)discover()
  if(admin&&location.hash==='#insights')loadUsage()
}
async function load(){
  const data=await api('orders')
  orders=data.orders
  team=data.team
  admin=data.user==='admin'
  prefs=data.settings
  if(admin)$('adminEmails').value=(data.adminEmails||[]).join('\n')
  $('identity').textContent=admin?(data.local?'Local admin':'Admin workspace'):who(data.user)
  for(const id of ['tabs','owner','archive','csv'])$(id).hidden=!admin
  const owner=$('owner').value
  opts($('owner'),[['','All staff'],...team.map(t=>[t.login,t.name])])
  $('owner').value=owner
  if(admin){
    $('access').textContent=data.local?'Local mode gives this computer admin access. Set ADMIN_PASSWORD and restart before sharing access.':'Individual staff sign in at /jobs with accounts created in Team.'
    insights()
    manage()
    await loadUsage()
    if(!savedConfig){await aiStatus();await pitrStatus();await googleStatus()}
  }
  draw()
  tab()
}
opts(field('design'),designs)
opts(field('payment'),payments)
opts($('filter'),[['','All statuses'],...states])
let savedConfig,report,serial=0,wait,loaded=false,prices={},defaults={}
const selectors=['model','rewrite','fallback']
const amount=n=>'$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6})
function usageLine(x){
  const tokens=(x.input+x.output).toLocaleString()
  const cost=x.missing===x.attempts?'Cost unavailable':amount(x.cost)+' estimated'
  return tokens+' tokens · '+cost+(x.missing?' · '+x.missing+' unpriced':'')
}
async function loadUsage(){
  report=await api('ai-usage')
  const panel=el('div',undefined,'panel pad usage')
  panel.id='usage'
  panel.append(el('h2','AI usage'),el('p','All time · estimated USD based on saved rates. Missing rates or unreported tokens leave some calls unpriced.'))
  const total=report.total
  if(!total.attempts)panel.append(el('strong','No AI requests yet'))
  else{
    panel.append(el('strong',usageLine(total)),el('p',total.attempts+' attempts · '+total.retries+' fallback attempts · '+total.failures+' failed'))
    for(const [title,records] of [['By CV',report.cvs],['By model and task',report.models]]){
      const group=el('details')
      group.append(el('summary',title+' ('+records.length+')'))
      for(const r of records){
        const line=el('div',undefined,'usageRow')
        const cv=r.cv?.startsWith('Draft ')?r.cv.slice(0,14):r.cv
        const order=orders.find(o=>'#'+o.id===r.cv)
        line.append(el('b',cv?cv+(order?' · '+order.name:''):r.provider+' · '+r.model+' · '+r.task),
          el('small',usageLine(r)),el('small',r.input.toLocaleString()+' input · '+r.output.toLocaleString()+' output · '+r.attempts+' attempts · '+r.retries+' retries · '+date(r.last)))
        group.append(line)
      }
      panel.append(group)
    }
  }
  $('usage')?.remove()
  $('insights').prepend(panel)
}
function selected(){return [...new Set(selectors.map(id=>$(id).value).filter(Boolean))]}
function rates(){
  const ids=selected()
  $('rates').replaceChildren()
  let missing=0
  for(const id of ids){
    const row=el('div',undefined,'price')
    const values=prices[id]??defaults[id]??['','','']
    if(values.some(v=>v===''))missing++
    row.append(el('b',id))
    const fields=['Input','Cached input','Output'].map((name,i)=>{
      const label=el('label',name),box=el('input')
      Object.assign(box,{type:'number',min:0,max:100000,step:'any',value:values[i],placeholder:'Unset',inputMode:'decimal'})
      box.oninput=()=>{
        prices[id]=fields.map(f=>f.value===''?'':Number(f.value))
        const count=selected().filter(k=>!(prices[k]??defaults[k])||(prices[k]??defaults[k]).some(v=>v==='')).length
        $('rateBox').querySelector('summary').textContent='Cost estimates · USD per million tokens'+(count?' ('+count+' missing)':'')
      }
      label.append(box)
      row.append(label)
      return box
    })
    $('rates').append(row)
  }
  $('rateBox').hidden=!ids.length
  $('rateBox').querySelector('summary').textContent='Cost estimates · USD per million tokens'+(missing?' ('+missing+' missing)':'')
  $('calls').textContent=!ids.length?'':$('model').value===$('rewrite').value?'Import and tailor in one call. Fallback retries may add cost.':'Importing and tailoring together uses two calls. Rewriting an existing CV uses one. Fallback retries may add cost.'
}
function fallbackOptions(){
  const old=$('fallback').value
  const available=Array.from($('model').options,o=>o.value).filter(id=>id&&id!==$('model').value&&id!==$('rewrite').value)
  opts($('fallback'),[['','Off'],...available])
  if(available.includes(old))$('fallback').value=old
  $('fallback').disabled=!available.length
  rates()
}
function resetModels(){
  loaded=false
  for(const id of selectors){
    opts($(id),[['','Waiting for models']])
    $(id).disabled=true
  }
  $('saveAI').disabled=true
  rates()
}
function suggest(list,saved){
  return [saved,'gpt-5.4-mini','gemini-3.5-flash-lite','gemini-3.5-flash'].find(id=>list.includes(id))||''
}
async function discover(){
  clearTimeout(wait)
  const ticket=++serial
  const provider=$('provider').value,key=$('apiKey').value.trim()
  const same=savedConfig?.provider===provider
  const previous=loaded?selectors.map(id=>$(id).value):same?[savedConfig.model,savedConfig.rewrite,savedConfig.fallback]:[]
  resetModels()
  if(!key&&!same){$('discovery').textContent='Paste a key to load available models automatically.';return}
  if((provider==='Gemini'&&key.startsWith('sk-'))||(provider==='OpenAI'&&key.startsWith('AIza'))){$('discovery').textContent='This key appears to belong to the other provider. Check your selection.';return}
  if(key&&key.length<12){$('discovery').textContent='Enter the complete API key.';return}
  $('discovery').textContent='Loading models from '+provider+'…'
  try{
    const result=await api('ai-config',{action:'list',provider,key})
    if(ticket!==serial)return
    defaults=result.defaults
    for(const [i,id] of ['model','rewrite'].entries()){
      opts($(id),[['','Choose a model'],...result.models])
      $(id).value=suggest(result.models,previous[i])
      $(id).disabled=false
    }
    fallbackOptions()
    if(previous[2]&&Array.from($('fallback').options).some(o=>o.value===previous[2]))$('fallback').value=previous[2]
    rates()
    loaded=true
    $('saveAI').disabled=false
    $('discovery').textContent=result.models.length+' models available'+(previous.some(id=>id&&!result.models.includes(id))?' · Some previous selections are unavailable. Review before saving.':'')
  }catch(err){if(ticket===serial)$('discovery').textContent=err.message}
}
async function aiStatus(){
  savedConfig=await api('ai-status')
  const c=savedConfig
  $('providerStatus').textContent=c.provider?'Active · '+c.provider+' · '+c.model+(c.model!==c.rewrite?' / '+c.rewrite:''):'No AI service connected.'
  $('provider').value=c.provider||'OpenAI'
  $('testKey').disabled=$('clearKey').disabled=!c.provider
  setProvider()
}
function setProvider(){
  serial++
  clearTimeout(wait)
  const same=savedConfig?.provider===$('provider').value
  prices=same?{...savedConfig.rates}:{}
  $('apiKey').value=''
  $('apiKey').placeholder=same?'Using saved key · paste to replace':'Paste a provider key'
  resetModels()
  $('discovery').textContent=same?'Saved connection':'Paste a key to load models automatically.'
  if(same&&location.hash==='#settings')discover()
}
$('provider').onchange=setProvider
$('apiKey').oninput=()=>{
  serial++
  clearTimeout(wait)
  resetModels()
  $('discovery').textContent='Waiting for key…'
  wait=setTimeout(discover,550)
}
$('fetchModels').onclick=discover
$('model').onchange=$('rewrite').onchange=fallbackOptions
$('fallback').onchange=rates
$('providerForm').onsubmit=async e=>{
  e.preventDefault()
  if(!loaded||$('saveAI').disabled)return
  const chosen={}
  for(const id of selected()){
    const values=prices[id]??defaults[id]
    if(!values||values.every(v=>v===''))continue
    if(values.some(v=>v==='')){
      $('rateBox').open=true
      return msg('Complete all three rates or leave the row empty.')
    }
    chosen[id]=values
  }
  const payload={action:'save',provider:$('provider').value,key:$('apiKey').value.trim(),model:$('model').value,rewrite:$('rewrite').value,fallback:$('fallback').value,rates:chosen}
  const ticket=++serial
  $('saveAI').disabled=true
  try{
    const c=await api('ai-config',payload)
    if(ticket!==serial)return
    savedConfig=c
    $('apiKey').value=''
    $('apiKey').placeholder='Using saved key · paste to replace'
    $('testKey').disabled=$('clearKey').disabled=false
    $('providerStatus').textContent='Active · '+c.provider+' · '+c.model+(c.model!==c.rewrite?' / '+c.rewrite:'')
    $('discovery').textContent='Connection and model choices saved.'
    rates()
    msg('AI settings saved')
  }catch(err){$('discovery').textContent=err.message}
  finally{if(ticket===serial)$('saveAI').disabled=false}
}
$('testKey').onclick=async()=>{await api('ai-config',{action:'test'});msg('Saved models are listed for this key')}
$('clearKey').onclick=async()=>{
  if(confirm('Remove the saved connection for all staff?')){
    await api('ai-config',{action:'clear'})
    await aiStatus()
  }
}
await load()
