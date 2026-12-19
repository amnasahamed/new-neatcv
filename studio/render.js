export const designs=['Cobalt','Ledger','Mint','Meridian','Plum','Harbour','Grove','Rosewood','Indigo','Copper']
export const colours=['#184ab0','#242322','#046152','#993c19','#743659','#17447d','#0c635c','#853b36','#48399b','#90441f']
export const defaults=['Summary','Experience','Education','Skills','Projects','Languages']
export const blank=()=>({design:designs[0],name:'',role:'',contact:'',photo:'',portal:false,spacing:5,size:11.5,pageLimit:1,sections:defaults.map(title=>({title,text:''}))})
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
main{margin:0;min-height:296.8mm;height:296.8mm;box-sizing:border-box}
header small{white-space:pre-wrap}
.a6 header img+div,.a10 header img+div{padding-right:34mm}
.a9 header:not(:has(img)){padding-left:0}
.split{grid-template-columns:minmax(0,1.95fr) minmax(0,1fr)}
.a10 section{min-height:12mm}
main ul{list-style:disc;margin:0;padding:0}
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
@media print{main+main{break-before:page}}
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
    const lines=sectionLines(section.text)
    const html='<section data-order="'+i+'">'+(section.title.trim()?'<h2>'+escape(section.title)+'</h2>':'')+(lines||'<div class="hint"></div>')+'</section>'
    if(side && /skills|languages|tools|interests|certifications|contact/i.test(section.title))aside+=html
    else main+=html
  }
  if(side&&(aside||n===7))main='<div class="'+(n===7?'':'split')+'"><article>'+main+'</article><aside>'+(n===7?img:'')+aside+'</aside></div>'
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+field(cv.name,'CV preview')+'</title><style>'+css+documentCSS+
    '</style></head><body><main class="a'+n+'" data-limit="'+(cv.pageLimit===2?2:1)+'" style="--gap:'+cv.spacing+'mm;--size:'+cv.size+'pt">'+header+main+'</main></body></html>'
}

// Runs in both the studio iframe and print browser. Keep this function self-contained
// so Playwright and Browser Run can evaluate exactly the same pagination code.
export function paginate(doc=document){
  const first=doc.querySelector('main')
  function fits(page){
    const box=page.getBoundingClientRect(),style=doc.defaultView.getComputedStyle(page)
    const bottom=box.bottom-parseFloat(style.paddingBottom)
    return page.scrollWidth<=page.clientWidth+2&&
      [...page.querySelectorAll('aside,h1,h2,h3,img,li,p,small,strong,header')].every(el=>{
        const rect=el.getBoundingClientRect()
        return rect.bottom<=bottom+1&&rect.right<=box.right+1&&rect.left>=box.left-1
      })
  }
  const existing=Array.from(doc.querySelectorAll('main'))
  if(existing.length>1||first?.classList.contains('paged'))return {pages:existing.length,overflow:existing.some(page=>!fits(page))||first.dataset.overfull==='yes'}
  if(!first)return {pages:0,overflow:true}
  if(fits(first))return {pages:1,overflow:false}
  if(first.dataset.limit!=='2')return {pages:1,overflow:true}
  const header=first.querySelector('header')
  const name=header.querySelector('h1').textContent
  const sections=[...first.querySelectorAll('section')].sort((a,b)=>Number(a.dataset.order)-Number(b.dataset.order))
  const picture=first.querySelector('aside > img')
  if(picture)header.prepend(picture)
  first.classList.add('paged')
  const makeFlow=()=>Object.assign(doc.createElement('div'),{className:'flow'})
  let page=first, flow=makeFlow()
  first.replaceChildren(header,flow)
  let pages=1,over=false
  function next(){
    if(pages===2)return false
    const second=first.cloneNode(false)
    const heading=Object.assign(doc.createElement('header'),{className:'continuation-head'})
    heading.append(Object.assign(doc.createElement('b'),{textContent:name}), Object.assign(doc.createElement('small'),{textContent:'2 / 2'}))
    flow=makeFlow()
    second.append(heading,flow)
    first.after(second)
    page=second
    pages=2
    return true
  }
  // Group entries with their dates and first detail rather than orphaning a
  // subheading at the bottom. Subsequent bullets can still flow individually.
  function units(source){
    const output=[]
    let carry=[]
    for(const node of [...source.children]){
      if(node.matches('h3,.meta')){carry.push(node);continue}
      if(node.tagName==='UL'){
        for(const li of [...node.children]){
          output.push([...carry,li]);carry=[]
        }
      }else{output.push([...carry,node]);carry=[]}
    }
    if(carry.length)output.push(carry)
    return output
  }
  function start(title,continued){
    const section=doc.createElement('section')
    if(title){
      const h=title.cloneNode(true)
      if(continued){h.classList.add('continued');h.append(Object.assign(doc.createElement('small'),{textContent:' · continued'}))}
      section.append(h)
    }
    flow.append(section)
    return section
  }
  function add(section,group){
    for(const item of group){
      const node=item.cloneNode(true)
      if(item.tagName==='LI'){
        let list=section.lastElementChild
        if(list?.tagName!=='UL'){list=doc.createElement('ul');section.append(list)}
        list.append(node)
      }else section.append(node)
    }
  }
  for(const source of sections){
    const title=source.querySelector(':scope > h2')
    if(title)title.remove()
    let target=start(title,false), placed=0
    for(const group of units(source)){
      const before=target.cloneNode(true)
      add(target,group)
      if(fits(page)){placed++;continue}
      // Beyond the allowed count, retain visible content for review but block
      // export. We never silently crop or scale the customer's document.
      if(pages===2){over=true;continue}
      if(placed)target.replaceWith(before)
      else target.remove()
      if(!next()){over=true;break}
      target=start(title,placed>0)
      add(target,group)
      placed++
      if(!fits(page))over=true
    }
  }
  over=over||[...doc.querySelectorAll('main')].some(p=>!fits(p))
  first.dataset.overfull=over?'yes':'no'
  return {pages,overflow:over}
}
