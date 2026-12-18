// Run against an isolated local cf dev session with test-only .dev.vars.
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import assert from 'node:assert/strict'
import {blank} from '../studio/render.js'
const {ADMIN_PASSWORD}=parseEnv(readFileSync('.dev.vars','utf8'))
const root='http://127.0.0.1:5173'
const auth='Basic '+Buffer.from('admin:'+ADMIN_PASSWORD).toString('base64')
async function post(route,data={},user=auth){
  const res=await fetch(root+'/api/'+route,{method:'POST',headers:{authorization:user,'x-neatcv':'studio','content-type':'application/json'},body:JSON.stringify(data)})
  const body=await res.text()
  assert.equal(res.status,200,route+' '+body.slice(0,150))
  return JSON.parse(body)
}
assert.equal((await fetch(root+'/admin',{redirect:'manual'})).status,303)
const prefs=(await post('orders')).settings
const sample={name:'Simulated Candidate',phone:'1234567890',design:'Mint'}
const cv={...blank(),design:'Mint',name:sample.name,sections:[{title:'Skills',text:'Testing'}]}
try{
  await post('settings',{...prefs,visible:['Mint'],uploads:true,requests:true})
  assert.match(await (await fetch(root)).text(),/const CONFIG=.*"visible":\["Mint"\]/)
  const {id}=await post('request',{...sample,upload:{kind:'txt',source:Buffer.alloc(3000000,65).toString('base64')},consent:true},'')
  const {order}=await post('job',{id})
  assert.equal(order.name,sample.name)
  assert.equal(order.id,id)
  const login='test'+Date.now()
  const {password}=await post('team',{action:'add',login,name:'Test staff'})
  const staff='Basic '+Buffer.from(login+':'+password).toString('base64')
  const assigned=await post('order',{...order,owner:login})
  await post('save-cv',{id,cvRev:0,cv},staff)
  const saved=await post('job',{id})
  assert.deepEqual(saved.cv,cv)
  await post('remove-source',{id,version:saved.order.version})
  await post('team',{action:'toggle',login})
  const {code}=await post('submit',cv)
  assert.deepEqual(await post('import',{code}),cv)
  await post('ai-status')
  await post('ai-usage')
  console.log('Cloudflare order, assignment, upload, CV and MCP checks passed')
}finally{await post('settings',prefs)}
