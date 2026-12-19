export const designs=['Cobalt','Ledger','Mint','Meridian','Plum','Harbour','Grove','Rosewood','Indigo','Copper']
export const colours=['#184ab0','#242322','#046152','#993c19','#743659','#17447d','#0c635c','#853b36','#48399b','#90441f']
export const defaults=['Summary','Experience','Education','Skills','Projects','Languages']
export const automaticPageCap=6
export const pageCap=cv=>cv.pageLimit===0?automaticPageCap:cv.pageLimit===2?2:1
export const blank=()=>({design:designs[0],name:'',role:'',contact:'',photo:'',portal:false,spacing:5,size:11.5,pageLimit:0,compactMode:'auto',sections:defaults.map(title=>({title,text:''}))})
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const attribute=s=>escape(s).replaceAll('"','&quot;')
function sectionLines(text){
  const output=[]
  let bullets=[]
  const flush=()=>{
    if(bullets.length){output.push('<ul>'+bullets.join('')+'</ul>');bullets=[]}
  }
  for(const line of text.split('\n')){
    const s=escape(line.trim())
    if(!s)continue
    if(/^[-•*] /.test(s)){bullets.push('<li>'+s.slice(2)+'</li>');continue}
    flush()
    if(s.startsWith('# '))output.push('<h3>'+s.slice(2)+'</h3>')
    else if(s.startsWith('@ '))output.push('<p class="meta">'+s.slice(2)+'</p>')
    else output.push('<p>'+s+'</p>')
  }
  flush()
  return output.join('')
}
const documentCSS=`
body{background:white;overflow-wrap:anywhere;-webkit-text-size-adjust:100%}
main{margin:0;min-height:297mm;height:297mm;box-sizing:border-box}
header small{white-space:pre-wrap}
.a7 aside{left:11mm;width:46mm}
.a6 header{padding-top:12mm}
.a8 header{padding-top:12mm}
.a6 header img+div,.a10 header img+div{padding-right:34mm}
.a9 header:not(:has(img)){padding-left:0}
.split{grid-template-columns:minmax(0,1.95fr) minmax(0,1fr)}
.a10 section{min-height:12mm}
main ul{list-style:disc;margin:0;padding:0}
.section-columns{column-gap:6mm;column-fill:balance}
.section-columns.cols-2{column-count:2}
.section-columns.cols-3{column-count:3}
.section-columns :is(h3,li,.meta){break-inside:avoid}
.section-columns :is(h3,.meta){break-after:avoid}
.section-columns p{orphans:2;widows:2}
main.compact-auto{--gap:3.5mm!important}
main.compact-auto p:not(.meta),main.compact-auto li{margin-top:3px}
.hint{height:42px;background:linear-gradient(#e7e9ef 7px,transparent 7px) 0 4px/100% 17px;width:88%}
main.paged.a7{padding-left:16mm;background:white;border-left:4mm solid var(--c)}
main.paged.a7 header{display:flex;gap:7mm;align-items:center}
main.paged.a7 header img{height:25mm;width:25mm;flex-shrink:0}
main.paged .flow{display:block}
main.paged .flow section{min-width:0}
main.paged .continuation-head{min-height:0;margin:0 0 5mm;padding:0 0 3mm;background:none;color:var(--c);border-bottom:1px solid var(--c);display:flex;justify-content:space-between;align-items:baseline;gap:8mm}
main.paged .continuation-head b{font-size:1.1em;line-height:1.2}
main.paged .continuation-head small{white-space:nowrap}
main.paged .continuation-head + .flow section:first-child{margin-top:0}
main.paged .flow .continued{opacity:.93}
main.paged .flow .continued small{font-weight:400;text-transform:none;letter-spacing:0}
@media screen{.cv-preview main+main{margin-top:9mm}}
@media print{main{min-height:296.8mm;height:296.8mm}main+main{break-before:page}}
`
export function render(cv,css,guide=false){
  let n=designs.indexOf(cv.design)+1
  if(cv.portal && n>5)n-=5
  const img=n>5&&cv.photo?'<img alt="" src="'+attribute(cv.photo)+'">':''
  const field=(v,hint)=>escape(v.trim()||(guide?hint:''))
  const header='<header>'+(n===7?'':img)+'<div><h1>'+field(cv.name,'Full name')+'</h1><strong>'+field(cv.role,'Job title')+'</strong><small>'+field(cv.contact,'City  |  Phone  |  Email')+'</small></div></header>'
  const side=[6,7,9].includes(n)
  let main='',aside=''
  for(const [i,section] of cv.sections.entries()){
    if(!section.text.trim()&&!guide)continue
    const lines=sectionLines(section.text)||'<div class="hint"></div>'
    const columns=section.columns===2||section.columns===3?section.columns:1
    const content=columns===1?lines:'<div class="section-columns cols-'+columns+'">'+lines+'</div>'
    const html='<section data-order="'+i+'"'+(columns===1?'':' data-columns="'+columns+'"')+'>'+(section.title.trim()?'<h2>'+escape(section.title)+'</h2>':'')+content+'</section>'
    // The template sidebar is sized for a single readable column.
    if(side && columns===1 && /skills|languages|tools|interests|certifications|contact/i.test(section.title))aside+=html
    else main+=html
  }
  if(side&&(aside||n===7))main='<div class="'+(n===7?'':'split')+'"><article>'+main+'</article><aside>'+(n===7?img:'')+aside+'</aside></div>'
  const mode=['auto','off'].includes(cv.compactMode)?cv.compactMode:'manual'
  const spacing=mode==='manual'?cv.spacing:5
  const size=mode==='manual'?cv.size:11.5
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+field(cv.name,'CV preview')+'</title><style>'+css+documentCSS+
    '</style></head><body><main class="a'+n+'" data-limit="'+pageCap(cv)+'" data-compact="'+mode+'" style="--gap:'+spacing+'mm;--size:'+size+'pt">'+header+main+'</main></body></html>'
}

// Runs in both the studio iframe and print browser. Keep this function self-contained
// so Playwright and Browser Run can evaluate exactly the same pagination code.
export function paginate(doc=document){
  const original=doc.querySelector('main')
  if(!original)return {pages:0,overflow:true,compact:false}
  if(original.dataset.layoutDone==='yes')return {
    pages:doc.querySelectorAll('main').length,
    overflow:original.dataset.overfull==='yes',
    compact:original.classList.contains('compact-auto')
  }
  const tryAuto=original.dataset.compact==='auto'
  const replacement=tryAuto?original.cloneNode(true):null
  let result=layout()
  if(tryAuto&&(result.pages>1||result.overflow)){
    const standard=[...doc.querySelectorAll('main')]
    standard[0].before(replacement)
    standard.forEach(sheet=>sheet.remove())
    replacement.classList.add('compact-auto')
    const compact=layout()
    if(!compact.overflow&&(result.overflow||compact.pages<result.pages))result=compact
    else{
      const trial=[...doc.querySelectorAll('main')]
      trial[0].before(...standard)
      trial.forEach(sheet=>sheet.remove())
    }
  }
  const selected=doc.querySelector('main')
  selected.dataset.layoutDone='yes'
  selected.dataset.overfull=result.overflow?'yes':'no'
  return {...result,compact:selected.classList.contains('compact-auto')}

  function layout(){
  const first=doc.querySelector('main')
  if(!first)return {pages:0,overflow:true}
  const limit=Math.min(6,Math.max(1,Number(first.dataset.limit)||1))
  const pxPerMm=96/25.4
  function fits(page){
    const box=page.getBoundingClientRect(),style=doc.defaultView.getComputedStyle(page)
    // Leave a modest rounding allowance for fractional CSS pixels in the print engine.
    const bottom=box.bottom-parseFloat(style.paddingBottom)-1
    if(page.scrollWidth>page.clientWidth+1)return false
    const flow=page.querySelector(':scope > .flow')
    if(flow&&flow.getBoundingClientRect().bottom>bottom)return false
    return [...page.querySelectorAll('aside,section,h1,h2,h3,img,li,p,small,strong,header')].every(el=>{
      const rect=el.getBoundingClientRect()
      return rect.bottom<=bottom&&rect.right<=box.right+1&&rect.left>=box.left-1
    })
  }
  const existing=[...doc.querySelectorAll('main')]
  if(first.classList.contains('paged'))return {pages:existing.length,overflow:first.dataset.overfull==='yes'||existing.some(page=>!fits(page))}
  if(fits(first))return {pages:1,overflow:false}
  if(limit===1)return {pages:1,overflow:true}
  const header=first.querySelector('header')
  const name=header.querySelector('h1').textContent
  const sections=[...first.querySelectorAll('section')].sort((a,b)=>Number(a.dataset.order)-Number(b.dataset.order))
  const picture=first.querySelector('aside > img')
  if(picture)header.prepend(picture)
  const makeFlow=()=>Object.assign(doc.createElement('div'),{className:'flow'})
  first.classList.add('paged')
  let page=first,flow=makeFlow(),pages=1,overflow=false
  first.replaceChildren(header,flow)
  function next(){
    if(pages===limit)return false
    const sheet=first.cloneNode(false)
    const heading=Object.assign(doc.createElement('header'),{className:'continuation-head'})
    const counter=Object.assign(doc.createElement('small'),{className:'page-number'})
    heading.append(Object.assign(doc.createElement('b'),{textContent:name}),counter)
    flow=makeFlow()
    sheet.append(heading,flow)
    page.after(sheet)
    page=sheet
    pages++
    return true
  }
  function units(source){
    const groups=[]
    let carry=[]
    for(const node of [...(source.querySelector(':scope > .section-columns')||source).children]){
      if(node.matches('h3,.meta')){carry.push(node);continue}
      for(const item of node.tagName==='UL'?[...node.children]:[node]){
        groups.push([...carry,item]);carry=[]
      }
    }
    if(carry.length)groups.push(carry)
    return groups
  }
  function start(title,continued,order,columns){
    const section=doc.createElement('section')
    section.dataset.order=order
    if(title){
      const h=title.cloneNode(true)
      if(continued){h.classList.add('continued');h.append(Object.assign(doc.createElement('small'),{textContent:' · continued'}))}
      section.append(h)
    }
    if(columns==='2'||columns==='3'){
      section.dataset.columns=columns
      section.append(Object.assign(doc.createElement('div'),{className:'section-columns cols-'+columns}))
    }
    flow.append(section)
    return section
  }
  function add(section,group){
    const container=section.querySelector(':scope > .section-columns')||section
    const added=[]
    for(const item of group){
      const node=item.cloneNode(true)
      if(item.tagName==='LI'){
        let list=container.lastElementChild
        if(list?.tagName!=='UL'){list=doc.createElement('ul');container.append(list);added.push(list)}
        list.append(node)
      }else container.append(node)
      added.push(node)
    }
    return {node:added.at(-1),undo:()=>added.reverse().forEach(node=>node.remove())}
  }
  function split(section,group){
    const tail=group.at(-1)
    if(!tail?.matches('p:not(.meta),li'))return null
    const text=tail.textContent
    // Split unusually long prose without rewriting, resizing or dropping words.
    const boundaries=[...text.matchAll(/\s+/g)].map(m=>m.index)
    if(!boundaries.length)return null
    const insertion=add(section,group)
    let left=0,right=boundaries.length-1,cut=0
    while(left<=right){
      const mid=(left+right)>>1
      insertion.node.textContent=text.slice(0,boundaries[mid])
      if(fits(page)){cut=boundaries[mid];left=mid+1}else right=mid-1
    }
    if(!cut||text.slice(0,cut).trim().length<24){insertion.undo();return null}
    insertion.node.textContent=text.slice(0,cut)
    const remainder=tail.cloneNode(false)
    remainder.textContent=text.slice(cut).trimStart()
    return [remainder]
  }
  for(const source of sections){
    const order=source.dataset.order
    const title=source.querySelector(':scope > h2')
    if(title)title.remove()
    const groups=units(source)
    if(!groups.length)continue
    const hasPrior=flow.childElementCount>0
    let target=start(title,false,order,source.dataset.columns), placed=0, placedHere=0
    // Move a compact section as a whole if it would otherwise be split.
    if(!overflow&&hasPrior&&pages<limit&&groups.length<=6){
      const inserted=groups.map(group=>add(target,group))
      if(fits(page))continue
      const small=target.getBoundingClientRect().height<=42*pxPerMm
      for(const insertion of inserted.reverse())insertion.undo()
      if(small){target.remove();next();target=start(title,false,order,source.dataset.columns)}
    }
    for(let group of groups){
      for(;;){
        const insert=add(target,group)
        if(overflow||fits(page)){placed++;placedHere++;break}
        if(pages===limit){overflow=true;break}
        insert.undo()
        if(!placedHere&&flow.childElementCount===1){
          // New sheets should not be blank. Long prose that cannot fit on
          // an otherwise empty page can continue at a word boundary.
          const rest=split(target,group)
          if(rest){placed++;group=rest}
          else if(page!==first){add(target,group);overflow=true;break}
          else target.remove()
        }else if(!placedHere)target.remove()
        const continued=placed>0
        next()
        target=start(title,continued,order,source.dataset.columns)
        placedHere=0
      }
    }
  }
  const sheets=[...doc.querySelectorAll('main')]
  for(const [i,sheet] of sheets.entries()){
    const number=sheet.querySelector('.page-number')
    if(number)number.textContent=(i+1)+' / '+pages
  }
  overflow=overflow||sheets.some(sheet=>!fits(sheet))
  first.dataset.overfull=overflow?'yes':'no'
  return {pages,overflow}
  }
}
