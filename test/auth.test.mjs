import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('sign-in page, sessions, lockout, sign-out and Google sign-in', {timeout:30000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'neat-auth-'))
 // Fake Google token endpoint: the code is the email Google would return.
 const fixture=join(dir,'google-fixture.mjs')
 await writeFile(fixture,`globalThis.fetch=async(url,options)=>{
  if(url!=='https://oauth2.googleapis.com/token')throw Error('Unexpected destination')
  const form=new URLSearchParams(options.body)
  if(form.get('client_secret')!=='test-secret'||!form.get('code_verifier'))return new Response('',{status:400})
  const claims={iss:'https://accounts.google.com',aud:'test-client',exp:Date.now()/1000+60,email:form.get('code'),email_verified:true}
  return Response.json({id_token:'x.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.y'})
 }`)
 const env={...process.env,NEATCV_DATA:dir,NEATCV_INBOX:dir,ADMIN_PASSWORD:'1234',PORT:'39874',GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret'}
 const server=spawn(process.execPath,['--import',fixture,'server.mjs'],{env,stdio:['ignore','pipe','inherit']})
 t.after(async()=>{server.kill('SIGKILL');await rm(dir,{recursive:true,force:true})})
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',reject)})
 const url='http://127.0.0.1:'+env.PORT
 const get=(path,cookie='')=>fetch(url+path,{redirect:'manual',headers:{cookie}})
 const login=(username,password,next='')=>fetch(url+'/auth/login',{method:'POST',redirect:'manual',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({username,password,next})})
 const session=res=>res.headers.getSetCookie().find(c=>c.startsWith('neatcv_session='))?.split(';')[0]
 const api=(path,cookie,data={})=>fetch(url+'/api/'+path,{method:'POST',headers:{cookie,'x-neatcv':'studio','content-type':'application/json'},body:JSON.stringify(data)})

 const gate=await get('/admin')
 assert.equal(gate.status,303)
 assert.equal(gate.headers.get('location'),'/login?next=%2Fadmin')
 assert.equal((await api('orders','')).status,401)
 assert.equal((await api('orders','')).headers.get('www-authenticate'),null)
 const page=await (await get('/login?next=/admin')).text()
 assert.match(page,/Sign in with Google/)
 assert.match(page,/value="\/admin"/)

 const bad=await login('admin','0000')
 assert.equal(bad.headers.get('location'),'/login?error=invalid')
 const ok=await login('admin','1234','/admin')
 assert.equal(ok.headers.get('location'),'/admin')
 const cookie=session(ok)
 assert.match(ok.headers.getSetCookie().join(),/HttpOnly; SameSite=Lax/)
 assert.equal((await get('/admin',cookie)).status,200)
 assert.equal((await api('orders',cookie)).status,200)
 assert.equal((await get('/login',cookie)).headers.get('location'),'/admin')
 const cachedBasic={redirect:'manual',headers:{authorization:'Basic '+Buffer.from('admin:1234').toString('base64')}}
 assert.equal((await fetch(url+'/admin',cachedBasic)).headers.get('location'),'/login?next=%2Fadmin')
 assert.equal((await fetch(url+'/login',cachedBasic)).status,200)

 // Google: staff email and admin email both sign in; unknown accounts are refused.
 const {password}=await (await api('team',cookie,{action:'add',login:'gstaff',name:'Google Staff',email:'Staff@Example.com'})).json()
 assert.equal((await api('access',cookie,{emails:['owner@example.com','not an email']})).status,400)
 assert.deepEqual((await (await api('orders',cookie)).json()).adminEmails,['amnasahmd@gmail.com','muhsinaov0@gmail.com'])
 assert.deepEqual(await (await api('access',cookie,{emails:['Owner@example.com']})).json(),{emails:['owner@example.com']})
 // Only an admin can add staff; staff cannot add accounts or change admin emails.
 const staffAdd=await api('team',session(await login('gstaff',password)),{action:'add',login:'sneaky',name:'Sneaky',email:'sneaky@example.com'})
 assert.equal(staffAdd.status,403)
 async function google(email,next=''){
   const start=await get('/auth/google?next='+encodeURIComponent(next))
   const target=new URL(start.headers.get('location'))
   assert.equal(target.origin+target.pathname,'https://accounts.google.com/o/oauth2/v2/auth')
   assert.equal(target.searchParams.get('code_challenge_method'),'S256')
   assert.equal(target.searchParams.get('redirect_uri'),url+'/auth/google/callback')
   const oauth=start.headers.getSetCookie()[0].split(';')[0]
   return get('/auth/google/callback?state='+target.searchParams.get('state')+'&code='+encodeURIComponent(email),oauth)
 }
 const staffGoogle=await google('staff@example.com','/admin')
 assert.equal(staffGoogle.headers.get('location'),'/jobs')
 const staffCookie=session(staffGoogle)
 assert.equal((await (await api('orders',staffCookie)).json()).user,'gstaff')
 assert.equal((await get('/admin',staffCookie)).headers.get('location'),'/jobs')
 const ownerGoogle=await google('owner@example.com')
 assert.equal(ownerGoogle.headers.get('location'),'/admin')
 assert.equal((await (await api('orders',session(ownerGoogle))).json()).user,'admin')
 assert.equal((await google('stranger@example.com')).headers.get('location'),'/login?error=google_unknown')
 const forged=await get('/auth/google/callback?state=wrong&code=owner%40example.com','neatcv_oauth='+encodeURIComponent(JSON.stringify({state:'right',verifier:'v'})))
 assert.equal(forged.headers.get('location'),'/login?error=google_failed')

 // Disabling an account ends its sessions; password reset does too.
 await api('team',cookie,{action:'toggle',login:'gstaff'})
 assert.equal((await api('orders',staffCookie)).status,401)
 assert.equal((await google('staff@example.com')).headers.get('location'),'/login?error=google_unknown')

 // Sign-out ends the session.
 const out=await fetch(url+'/auth/logout',{method:'POST',redirect:'manual',headers:{cookie}})
 assert.equal(out.headers.get('location'),'/login?error=signed_out')
 assert.equal((await api('orders',cookie)).status,401)

 // Lockout after 10 failures from one address, for the form and for HTTP Basic.
 for(let i=0;i<9;i++)await login('admin','9999')
 assert.equal((await login('admin','1234')).headers.get('location'),'/login?error=locked')
 const basic=await fetch(url+'/api/orders',{method:'POST',headers:{authorization:'Basic '+Buffer.from('admin:1234').toString('base64'),'x-neatcv':'studio','content-type':'application/json'},body:'{}'})
 assert.equal(basic.status,401)
 assert.ok(password)
})

test('changing ADMIN_PASSWORD signs out admin sessions only',async()=>{
 const {DatabaseSync}=await import('node:sqlite')
 const {createOrders}=await import('../order-core.mjs')
 const db=new DatabaseSync(':memory:')
 const tx=fn=>fn()
 const req=token=>({headers:{cookie:'neatcv_session='+token},socket:{remoteAddress:'x'}})
 const first=createOrders(db,{ADMIN_PASSWORD:'1234'},tx)
 const admin=first.createSession('admin').token
 db.prepare("INSERT INTO team VALUES('worker','Worker','00',1)").run()
 const staff=first.createSession('worker').token
 assert.equal(createOrders(db,{ADMIN_PASSWORD:'1234'},tx).identify(req(admin)),'admin')
 const changed=createOrders(db,{ADMIN_PASSWORD:'a-much-longer-password'},tx)
 assert.equal(changed.identify(req(admin)),undefined)
 assert.equal(changed.identify(req(staff)),'worker')
})
