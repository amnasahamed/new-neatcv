export const designs=['Cobalt','Ledger','Mint','Meridian','Plum','Harbour','Grove','Rosewood','Indigo','Copper']
export const colours=['#184ab0','#242322','#046152','#993c19','#743659','#17447d','#0c635c','#853b36','#48399b','#90441f']
export const defaults=['Summary','Experience','Education','Skills','Projects','Languages']
export const blank=()=>({design:designs[0],name:'',role:'',contact:'',photo:'',portal:false,spacing:5,size:11.5,sections:defaults.map(title=>({title,text:''}))})
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function render(cv,css,guide=false){
  let n=designs.indexOf(cv.design)+1
  if(cv.portal && n>5)n-=5
  const img=n>5&&cv.photo?'<img alt="" src="'+cv.photo+'">':''
  const field=(v,hint)=>escape(v.trim()||(guide?hint:''))
  const header='<header>'+(n===7?'':img)+'<div><h1>'+field(cv.name,'Full name')+'</h1><strong>'+field(cv.role,'Job title')+'</strong><small>'+field(cv.contact,'City  |  Phone  |  Email')+'</small></div></header>'
  const side=[6,7,9].includes(n)
  let main='',aside=''
  for(const section of cv.sections){
    if(!section.text.trim()&&!guide)continue
    const lines=section.text.split('\n').map(line=>{
      const s=escape(line.trim())
      if(!s)return ''
      if(s.startsWith('# '))return '<h3>'+s.slice(2)+'</h3>'
      if(s.startsWith('@ '))return '<p class="meta">'+s.slice(2)+'</p>'
      if(/^[-•*] /.test(s))return '<li>'+s.slice(2)+'</li>'
      return '<p>'+s+'</p>'
    }).join('')
    const html='<section>'+(section.title.trim()?'<h2>'+escape(section.title)+'</h2>':'')+(lines||'<div class="hint"></div>')+'</section>'
    if(side && /skills|languages|tools|interests|certifications|contact/i.test(section.title))aside+=html
    else main+=html
  }
  if(side&&(aside||n===7))main='<div class="'+(n===7?'':'split')+'"><article>'+main+'</article><aside>'+(n===7?img:'')+aside+'</aside></div>'
  return '<!doctype html><meta charset="utf-8"><style>'+css+
    'body{background:white;overflow-wrap:anywhere;-webkit-text-size-adjust:100%}main{margin:0}header small{white-space:pre-wrap}.a6 header img+div,.a10 header img+div{padding-right:34mm}.a9 header:not(:has(img)){padding-left:0}.split{grid-template-columns:minmax(0,1.95fr) minmax(0,1fr)}.a10 section{min-height:12mm}.hint{height:42px;background:linear-gradient(#e7e9ef 7px,transparent 7px) 0 4px/100% 17px;width:88%}'+
    '</style><main class="a'+n+'" style="--gap:'+cv.spacing+'mm;--size:'+cv.size+'pt">'+header+main+'</main>'
}
export function overflow(doc=document){
  const page=doc.querySelector('main')
  return page.offsetHeight>1123||page.scrollWidth>page.clientWidth+1||
    [...page.querySelectorAll('aside,h2,img,li,p,h3,small,strong,h1')].some(el=>{
      const box=el.getBoundingClientRect()
      return box.bottom>1122||box.right>795||box.left<0
    })
}
