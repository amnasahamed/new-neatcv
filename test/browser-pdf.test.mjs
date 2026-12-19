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
  assert.equal((await browserPdf(long,options)).status,422)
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
