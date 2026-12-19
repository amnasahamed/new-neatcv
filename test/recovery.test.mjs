import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createOrders} from '../order-core.mjs'
import {blank} from '../studio/render.js'

function studio(){
  const db=new DatabaseSync(':memory:')
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE')
    try{const value=fn();db.exec('COMMIT');return value}
    catch(err){db.exec('ROLLBACK');throw err}
  }
  const core=createOrders(db,{ADMIN_PASSWORD:'fictional-test'},transaction)
  const req={socket:{remoteAddress:'fictional'}}
  const api=(name,data={},user='admin')=>core.handle('/api/'+name,data,user,req,(status,text,type)=>({status,data:type==='application/json'?JSON.parse(text):text}))
  return {db,core,api}
}
const fakePhoto='data:image/jpeg;base64,/9j/2Q=='
function add(api,name,photo=fakePhoto,bytes=Buffer.from('Fictional old CV')){
  const contact={name,phone:'+910000000000',design:'Mint'}
  const {status,data:{id}}=api('request',{...contact,consent:true,upload:{kind:'txt',source:bytes.toString('base64')}},null)
  assert.equal(status,200)
  const cv={...blank(),...contact,photo}
  assert.equal(api('save-cv',{id,cv,cvRev:0}).status,200)
  assert.equal(api('save-cv',{id,cv:{...cv,role:'Entry level analyst'},cvRev:1}).status,200)
  return id
}
const call=(api,backup,expectedFingerprint)=>api('restore',{backup,expectedFingerprint,confirm:'RESTORE'})

test('backup v2 validates before replacement and round-trips multi-piece originals, revisions and portraits',()=>{
  const {api,core,db}=studio()
  api('settings',{phone:'',visible:['Mint'],requests:true,uploads:true})
  const original=Buffer.alloc(1050000,97)
  const id=add(api,'Fictional one',fakePhoto,original)
  const expired=add(api,'Fictional two')
  db.prepare('UPDATE uploads SET expires=? WHERE id=?').run(Date.now()-1,expired)
  const old=api('backup').data
  assert.equal(old.version,2)
  assert.deepEqual(old.uploads.map(x=>x.id),[id])
  assert.equal(old.snapshots.length,4)
  assert.equal(old.photos.length,1)
  assert.equal(api('restore',{action:'preview',backup:old}).data.uploads,1)
  assert.equal(api('restore',{backup:{...old,version:1},confirm:'RESTORE'}).status,400)
  assert.equal(api('restore',{backup:{...old,orders:[]},action:'preview'}).status,400)
  assert.equal(call(api,old,undefined).status,400)
  const newer=add(api,'Newer fictional order')
  const now=api('backup').data
  assert.equal(call(api,old,old.fingerprint).status,409)
  assert.equal(api('job',{id:newer}).status,200)
  assert.equal(call(api,old,now.fingerprint).status,200)
  assert.equal(api('job',{id:newer}).status,404)
  assert.equal(api('job',{id,}).data.cv.role,'Entry level analyst')
  assert.equal(api('job',{id:expired}).data.order.expires,undefined)
  assert.equal(core.sourceFor(expired,'admin'),undefined)
  assert.deepEqual(Buffer.from(core.sourceFor(id,'admin').source,'base64'),original)
  const versions=api('cv-versions',{id}).data.versions
  assert.equal(versions.length,2)
  assert.equal(api('cv-version',{id,snapshot:versions[0].id}).data.photo,fakePhoto)
  db.close()
})

test('erasure requires exact current confirmation, preserves unrelated data, and prevents same-studio JSON resurrection',()=>{
  const {api,core,db}=studio()
  api('settings',{phone:'',visible:['Mint'],requests:true,uploads:true})
  api('team',{action:'add',login:'reviewer',name:'Fictional reviewer'})
  const one=add(api,'Fictional remove')
  const keep=add(api,'Fictional keep')
  const old=api('backup').data
  const {order}=api('job',{id:one}).data
  const request={id:one,version:order.version,cvRev:order.cvRev,confirm:'ERASE '+one,action:'erase'}
  assert.equal(api('order',request,'reviewer').status,403)
  assert.equal(api('order',{...request,confirm:'ERASE '+keep}).status,400)
  assert.equal(api('order',{...request,cvRev:0}).status,409)
  const entry={cv:'#'+one,provider:'test',model:'test',task:'Extract',fallback:false,outcome:'ok',input:1,cached:0,output:2,cost:0}
  core.recordUsage(entry)
  assert.equal(api('order',request).data.erased,true)
  core.recordUsage(entry)
  assert.equal(api('job',{id:one}).status,404)
  assert.equal(core.sourceFor(one,'admin'),undefined)
  assert.equal(core.usageReport().total.attempts,0)
  assert.equal(api('job',{id:keep}).status,200)
  assert.equal(api('cv-versions',{id:keep}).data.versions.length,2)
  const current=api('backup').data
  assert.equal(current.orders.length,1)
  assert.equal(current.photos.length,1)
  assert.equal(current.uploads.length,1)
  assert.equal(api('restore',{action:'preview',backup:old}).status,409)
  assert.equal(call(api,old,current.fingerprint).status,409)
  const saved=api('job',{id:keep}).data.order
  assert.equal(api('order',{...request,id:keep,version:saved.version,cvRev:saved.cvRev,confirm:'ERASE '+keep}).status,200)
  assert.equal(api('backup').data.photos.length,0)
  db.close()
})

test('oversized export and restore fail closed with no record changes',()=>{
  const {api,db}=studio()
  api('settings',{phone:'',visible:['Mint'],requests:true,uploads:true})
  const id=add(api,'Fictional oversized fixture')
  const before=api('backup').data
  add(api,'Fictional large one',fakePhoto,Buffer.alloc(5242880,97))
  add(api,'Fictional large two',fakePhoto,Buffer.alloc(5242880,97))
  assert.equal(api('backup').status,413)
  assert.equal(call(api,before,before.fingerprint).status,413)
  assert.equal(api('job',{id}).status,200)
  assert.equal(api('orders').data.orders.length,3)
  db.close()
})
