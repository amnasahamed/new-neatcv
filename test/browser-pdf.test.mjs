import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {browserPdf} from '../cloud/pdf.mjs'
import {blank} from '../studio/render.js'

const css=readFileSync(new URL('../Templates/Editor/01-Cobalt.html',import.meta.url),'utf8').split('<style>')[1].split('</style>')[0]
const cv={...blank(),name:'Sample Candidate',role:'Junior Analyst',sections:[{title:'Education',text:'BSc in Statistics'}]}
const send=(status,body,type)=>new Response(body,{status,headers:{'Content-Type':type||'text/plain'}})
const pageCount=buffer=>(Buffer.from(buffer).toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length

test('hosted export adapter creates a PDF and honors its selected A4 page count', {timeout:60000}, async()=>{
  const binding={}
  const options={binding,css,async launch(value){assert.equal(value,binding);return chromium.launch({channel:'chrome'})},send}
  const one=await browserPdf(cv,options)
  assert.equal(one.status,200)
  assert.equal(one.headers.get('content-type'),'application/pdf')
  const bytes=await one.arrayBuffer()
  assert.equal(Buffer.from(bytes).subarray(0,4).toString(),'%PDF')
  assert.equal(pageCount(bytes),1)
  const long={...cv,sections:[{title:'Relevant experience',text:Array.from({length:43},(_,i)=>'- Item '+(i+1)+' with a short transferable skill.').join('\n')}]}
  assert.equal((await browserPdf({...long,pageLimit:1},options)).status,422)
  const two=await browserPdf({...long,pageLimit:2},options)
  assert.equal(two.status,200)
  assert.equal(pageCount(await two.arrayBuffer()),2)
})
test('unavailable Browser Run sends a safe fallback and a diagnostic phase',async()=>{
  const events=[]
  const res=await browserPdf(cv,{binding:{},css,async launch(){throw Error('Do not log candidate or provider details')},send,logger:{warn(v){events.push(JSON.parse(v))}}})
  assert.equal(res.status,503)
  assert.match(await res.text(),/Save as PDF/)
  assert.deepEqual(events,[{event:'pdf_export_failed',phase:'launch'}])
})

test('smart pagination keeps headings with entries and preserves text over multiple A4 pages',{timeout:60000},async()=>{
  const {render,paginate}=await import('../studio/render.js')
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const page=await browser.newPage()
    const bullets=Array.from({length:96},(_,i)=>'- Uniquebullet'+(i+1)+' with one transferable skill.')
    const paragraph=Array.from({length:740},(_,i)=>'term'+(i+1)).join(' ')
    const sample={...cv,pageLimit:0,sections:[
      {title:'Experience',text:['# First role','@ 2025',...bullets].join('\n')},
      {title:'Projects',text:'# Senior project\n@ 2026\n'+paragraph},
      {title:'Skills',text:'- Spreadsheet modelling\n- Meeting facilitation'}
    ]}
    await page.setContent(render(sample,css))
    const fit=await page.evaluate(paginate)
    assert.equal(fit.overflow,false)
    assert.ok(fit.pages>=3&&fit.pages<=6)
    const layout=await page.evaluate(()=>[...document.querySelectorAll('main')].map(sheet=>({
      header:sheet.querySelector('.page-number')?.textContent,
      width:sheet.getBoundingClientRect().width,height:sheet.getBoundingClientRect().height,
      bullets:[...sheet.querySelectorAll('li')].map(li=>li.textContent),
      entryAnchored:[...sheet.querySelectorAll('h3')].every(h=>h.nextElementSibling?.matches('.meta')&&h.nextElementSibling.nextElementSibling),
      text:[...sheet.querySelectorAll('section')].map(section=>section.textContent).join(' ')
    })))
    assert.ok(layout.every(p=>Math.abs(p.width-210*96/25.4)<.03&&Math.abs(p.height-297*96/25.4)<.03&&p.entryAnchored))
    assert.deepEqual(layout.slice(1).map(p=>p.header),layout.slice(1).map((_,i)=>(i+2)+' / '+fit.pages))
    assert.deepEqual(layout.flatMap(p=>p.bullets).slice(0,96),bullets.map(l=>l.slice(2)))
    assert.deepEqual(layout.flatMap(p=>p.text.match(/term\d+/g)||[]),paragraph.split(' '))
    assert.equal((await page.evaluate(paginate)).pages,fit.pages)
  }finally{await browser.close()}
})

test('digital PDF uses exact A4; print-shop PDF adds 3 mm on every edge',{timeout:60000},async()=>{
  const {PDFDocument}=await import('pdf-lib')
  const options={binding:true,css,launch:()=>chromium.launch({channel:'chrome'}),send}
  const close=(actual,expected)=>assert.ok(Math.abs(actual-expected*72/25.4)<.015,actual+' != '+expected+' mm')
  for(const bleed of [false,true]){
    const r=await browserPdf({...cv,design:'Harbour',pageLimit:0},{...options,bleed})
    assert.equal(r.status,200)
    const pdf=await PDFDocument.load(await r.arrayBuffer())
    assert.equal(pdf.getPageCount(),1)
    const p=pdf.getPage(0)
    const trim=p.getTrimBox(),media=p.getMediaBox(),box=p.getBleedBox()
    close(trim.width,210);close(trim.height,297)
    close(media.width,bleed?216:210);close(media.height,bleed?303:297)
    close(trim.x-box.x,bleed?3:0);close(trim.y-box.y,bleed?3:0)
    close(box.width,bleed?216:210);close(box.height,bleed?303:297)
  }
})

test('Auto compacts only to fit a better page count, while Off and Manual stay predictable',{timeout:60000},async()=>{
  const {render,paginate}=await import('../studio/render.js')
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const page=await browser.newPage()
    const result=async(sample)=>{
      await page.setContent(render(sample,css))
      const fit=await page.evaluate(paginate)
      const size=await page.locator('main').first().evaluate(el=>getComputedStyle(el).getPropertyValue('--size').trim())
      return {...fit,size}
    }
    assert.deepEqual(await result({...cv,compactMode:'auto'}),{pages:1,overflow:false,compact:false,size:'11.5pt'})
    assert.equal((await result({...cv,compactMode:'off',size:9,spacing:2})).size,'11.5pt')
    assert.equal((await result({...cv,compactMode:'manual',size:10,spacing:3})).size,'10pt')
    let helped=false
    for(let count=35;count<44&&!helped;count++){
      const sample={...cv,pageLimit:1,sections:[{title:'Experience',text:Array.from({length:count},(_,i)=>'- Example '+i+' balanced with enough detail.').join('\n')}]}
      const off=await result({...sample,compactMode:'off'})
      const auto=await result({...sample,compactMode:'auto'})
      if(off.overflow&&!auto.overflow){assert.equal(auto.compact,true);assert.equal(auto.size,off.size);helped=true}
    }
    assert.equal(helped,true)
  }finally{await browser.close()}
})

test('document sections can mix column counts and keep them across A4 pages',{timeout:60000},async()=>{
  const {render,paginate}=await import('../studio/render.js')
  const {documentSchema}=await import('../schema.mjs')
  const sections=[
    {title:'Skills',columns:3,text:Array.from({length:9},(_,i)=>'- Skill token '+(i+1)).join('\n')},
    {title:'Experience',columns:2,text:Array.from({length:125},(_,i)=>'- ExperienceToken'+(i+1)+' with a detailed but fictional outcome').join('\n')},
    {title:'Education',text:'BSc Statistics'}
  ]
  const sample={...cv,compactMode:'off',pageLimit:0,sections}
  assert.equal(documentSchema.parse(sample).sections[0].columns,3)
  assert.equal(documentSchema.safeParse({...sample,sections:[{...sections[0],columns:4}]}).success,false)
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const page=await browser.newPage()
    await page.setContent(render(sample,css))
    const fit=await page.evaluate(paginate)
    assert.equal(fit.overflow,false)
    assert.ok(fit.pages>=2)
    const evidence=await page.evaluate(()=>({
      skills:[...document.querySelectorAll('section[data-order="0"] li')].map(li=>Math.round(li.getBoundingClientRect().left)),
      headings:[...document.querySelectorAll('section[data-order="1"] > h2')].map(h=>h.textContent),
      experience:[...document.querySelectorAll('section[data-order="1"]')].map(s=>{
        const body=s.querySelector('.section-columns')
        return {columns:getComputedStyle(body).columnCount,text:[...body.querySelectorAll('li')].map(li=>li.textContent)}
      }),
      education:document.querySelector('section[data-order="2"] .section-columns')
    }))
    assert.equal(new Set(evidence.skills).size,3)
    assert.ok(evidence.headings.some(t=>t.includes('continued')))
    assert.ok(evidence.experience.every(p=>p.columns==='2'))
    assert.equal(evidence.education,null)
    assert.deepEqual(evidence.experience.flatMap(p=>p.text),sections[1].text.split('\n').map(s=>s.slice(2)))
    await page.setContent(render({...sample,design:'Grove',sections:[sections[0],sections[2]]},css))
    await page.evaluate(paginate)
    assert.equal(await page.locator('aside .section-columns').count(),0)
    assert.equal(await page.locator('article .section-columns').count(),1)
  }finally{await browser.close()}
  const r=await browserPdf(sample,{binding:true,css,launch:()=>chromium.launch({channel:'chrome'}),send})
  assert.equal(r.status,200)
  assert.ok(pageCount(await r.arrayBuffer())>=2)
})
