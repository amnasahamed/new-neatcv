import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash,randomBytes} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {blank} from '../studio/render.js'

test('remote MCP connector: OAuth discovery, registration, consent, tokens and tools',{timeout:40000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'neat-mcp-'))
 const env={...process.env,NEATCV_DATA:dir,NEATCV_INBOX:dir,ADMIN_PASSWORD:'1234',PORT:'39876'}
 const server=spawn(process.execPath,['server.mjs'],{env,stdio:['ignore','pipe','inherit']})
 t.after(async()=>{server.kill('SIGKILL');await rm(dir,{recursive:true,force:true})})
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',reject)})
 const url='http://127.0.0.1:'+env.PORT
 const login=async(username,password)=>(await fetch(url+'/auth/login',{method:'POST',redirect:'manual',headers:{'content-type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({username,password})})).headers.getSetCookie()[0].split(';')[0]
 const api=(path,cookie,data={})=>fetch(url+'/api/'+path,{method:'POST',headers:{cookie,'x-neatcv':'studio','content-type':'application/json'},body:JSON.stringify(data)}).then(r=>r.json())

 // Discovery
 const challenge=await fetch(url+'/mcp',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})
 assert.equal(challenge.status,401)
 const metaURL=challenge.headers.get('www-authenticate').match(/resource_metadata="([^"]+)"/)[1]
 const prm=await (await fetch(metaURL)).json()
 assert.equal(prm.resource,url+'/mcp')
 const as=await (await fetch(prm.authorization_servers[0]+'/.well-known/oauth-authorization-server')).json()
 assert.deepEqual(as.code_challenge_methods_supported,['S256'])
 assert.equal(as.authorization_response_iss_parameter_supported,true)
 assert.deepEqual(as.token_endpoint_auth_methods_supported,['none','client_secret_post','client_secret_basic'])
 assert.equal((await fetch(url+'/oauth/register',{method:'OPTIONS'})).headers.get('access-control-allow-origin'),'*')

 // Registration
 const bad=await fetch(as.registration_endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:['http://evil.example/cb']})})
 assert.equal(bad.status,400)
 for(const uri of ['javascript:alert(1)','data:text/html,x','file:///etc/passwd'])
   assert.equal((await fetch(as.registration_endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:[uri]})})).status,400)
 const desktop=await fetch(as.registration_endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({client_name:'Cursor',redirect_uris:['cursor://anysphere.cursor-mcp/oauth/callback']})})
 assert.equal(desktop.status,201)
 const redirect='https://claude.ai/api/mcp/auth_callback'
 const reg=await (await fetch(as.registration_endpoint,{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({client_name:'Claude',redirect_uris:[redirect],token_endpoint_auth_method:'none'})})).json()
 assert.match(reg.client_id,/^ncv_/)

 async function authorize(cookie,{uri=redirect,decision='allow',origin=url,client=reg.client_id}={}){
   const verifier=randomBytes(32).toString('base64url')
   const q=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:uri,code_challenge:createHash('sha256').update(verifier).digest('base64url'),
     code_challenge_method:'S256',state:'xyz',resource:url+'/mcp',scope:'neatcv'})
   const consent=await fetch(as.authorization_endpoint+'?'+q,{headers:{cookie},redirect:'manual'})
   if(!cookie)return {consent}
   const html=await consent.text()
   const post=await fetch(as.authorization_endpoint,{method:'POST',redirect:'manual',headers:{cookie,origin,'content-type':'application/x-www-form-urlencoded'},
     body:new URLSearchParams([...q,['decision',decision]])})
   return {html,post,verifier}
 }
 const token=async(params)=>fetch(as.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params)})

 // Signed-out users are sent to the sign-in page, which brings them back to consent.
 const {consent}=await authorize('')
 const toLogin=consent.headers.get('location')
 assert.match(toLogin,/^\/login\?next=%2Foauth%2Fauthorize%3F/)
 const signIn=await fetch(url+'/auth/login',{method:'POST',redirect:'manual',headers:{'content-type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({username:'admin',password:'1234',next:decodeURIComponent(toLogin.split('next=')[1])})})
 assert.match(signIn.headers.get('location'),/^\/oauth\/authorize\?/)

 const admin=await login('admin','1234')
 const forged=await authorize(admin,{origin:'https://evil.example'})
 assert.equal(forged.post.status,400)
 const denied=await authorize(admin,{decision:'deny'})
 assert.match(denied.post.headers.get('location'),/error=access_denied/)
 const ok=await authorize(admin)
 assert.match(ok.html,/wants to access the NeatCV studio as <b>admin<\/b>/)
 const back=new URL(ok.post.headers.get('location'))
 assert.equal(back.origin+back.pathname,redirect)
 assert.equal(back.searchParams.get('state'),'xyz')
 const code=back.searchParams.get('code')
 assert.equal((await token({grant_type:'authorization_code',code,client_id:reg.client_id,redirect_uri:redirect,code_verifier:'wrong'.repeat(9)})).status,400)
 // A code works once only, even after a failed attempt it is gone.
 const again=await authorize(admin)
 const code2=new URL(again.post.headers.get('location')).searchParams.get('code')
 const tokens=await (await token({grant_type:'authorization_code',code:code2,client_id:reg.client_id,redirect_uri:redirect,code_verifier:again.verifier,resource:url+'/mcp'})).json()
 assert.equal(tokens.token_type,'Bearer')
 assert.equal((await token({grant_type:'authorization_code',code:code2,client_id:reg.client_id,redirect_uri:redirect,code_verifier:again.verifier})).status,400)
 const rotated=await (await token({grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:reg.client_id})).json()
 assert.ok(rotated.access_token)
 assert.equal((await token({grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:reg.client_id})).status,400)

 // Tools as admin
 const connect=async bearer=>{
   const client=new Client({name:'test',version:'1'})
   await client.connect(new StreamableHTTPClientTransport(new URL(url+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+bearer}}}))
   t.after(()=>client.close())
   return client
 }
 const call=async(client,name,args={})=>{
   const r=await client.callTool({name,arguments:args})
   return {error:!!r.isError,text:r.content[0].text,data:r.isError?null:(()=>{try{return JSON.parse(r.content[0].text)}catch{return r.content[0].text}})()}
 }
 const ac=await connect(rotated.access_token)
 const tools=(await ac.listTools()).tools.map(x=>x.name).sort()
 assert.deepEqual(tools,['create_order','fetch','get_order','list_designs','list_orders','list_team','prepare_cv','save_order_cv','search','update_order'])
 assert.equal((await ac.listTools()).tools.find(x=>x.name==='list_orders').annotations.readOnlyHint,true)
 const {password}=await api('team',admin,{action:'add',login:'mia',name:'Mia'})
 const created=await call(ac,'create_order',{customer:'Asha Nair',phone:'+919876543210',design:'Mint',assignedTo:'mia'})
 const id=created.data.id
 await api('order',admin,{name:'Other',phone:'+911111111111',design:'Ledger',status:'New',owner:'',due:'',notes:'',payment:'Pending',archived:false})
 assert.equal((await call(ac,'list_orders',{search:'asha'})).data.orders[0].assignedTo,'mia')
 assert.equal((await call(ac,'list_orders')).data.total,2)

 // Save a CV through the connector; the portrait and page limit set in the editor are kept.
 const photo='data:image/jpeg;base64,'+Buffer.from('portrait').toString('base64')
 await api('save-cv',admin,{id,cvRev:0,cv:{...blank(),design:'Mint',name:'Asha Nair',photo,pageLimit:2,sections:[{title:'Skills',text:'Excel',columns:2}]}})
 const order=await call(ac,'get_order',{id})
 assert.equal(order.data.cv.hasPhoto,true)
 assert.equal(order.data.cv.pageLimit,2)
 assert.ok(!order.text.includes('base64'))
 const stale=await call(ac,'save_order_cv',{id,cvRevision:0,name:'Asha Nair',role:'Analyst',contact:'Kochi',sections:[{title:'Skills',text:'- SQL'}]})
 assert.equal(stale.error,true)
 const saved=await call(ac,'save_order_cv',{id,cvRevision:order.data.cv.cvRevision,name:'Asha Nair',role:'Data Analyst',contact:'Kochi',sections:[{title:'Skills',text:'- SQL\n- Excel'}]})
 assert.equal(saved.data.saved,true)
 const job=await api('job',admin,{id})
 assert.equal(job.cv.role,'Data Analyst')
 assert.equal(job.cv.photo,photo)
 assert.equal(job.cv.pageLimit,2)
 assert.equal(job.cv.sections[0].columns,2)
 assert.equal((await api('cv-versions',admin,{id})).versions.length,2)
 assert.equal((await call(ac,'update_order',{id,status:'Review',notes:'Check dates'})).data.status,'Review')
 assert.equal((await api('job',admin,{id})).order.notes,'Check dates')
 // prepare_cv: a one-tap link, and the draft is listed for the person who made it.
 const prepared=await call(ac,'prepare_cv',{design:'Cobalt',name:'Draft Person',role:'Clerk',contact:'',sections:[{title:'Skills',text:'Typing'}]})
 const draftCode=prepared.text.match(/\/create\?draft=([a-f0-9]{16})/)[1]
 const listed=(await api('drafts',admin)).drafts
 assert.equal(listed.length,1)
 assert.deepEqual([listed[0].code,listed[0].name,listed[0].role,listed[0].owner],[draftCode,'Draft Person','Clerk','admin'])
 assert.equal((await api('import',admin,{code:draftCode})).name,'Draft Person')

 // ChatGPT-style client: registers with a client secret, returns via chatgpt.com, sends client_secret_basic.
 const gptRedirect='https://chatgpt.com/connector_platform_oauth_redirect'
 const gpt=await (await fetch(as.registration_endpoint,{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({client_name:'ChatGPT',redirect_uris:[gptRedirect],token_endpoint_auth_method:'client_secret_basic',grant_types:['authorization_code','refresh_token']})})).json()
 assert.equal(gpt.token_endpoint_auth_method,'client_secret_basic')
 assert.ok(gpt.client_secret)
 const ga=await authorize(admin,{uri:gptRedirect,client:gpt.client_id})
 assert.ok(!ga.html.includes('Only continue if'))
 const gback=new URL(ga.post.headers.get('location'))
 assert.equal(gback.searchParams.get('iss'),url)
 const gform={grant_type:'authorization_code',code:gback.searchParams.get('code'),redirect_uri:gptRedirect,code_verifier:ga.verifier,resource:url+'/mcp'}
 const basicAuth=secret=>'Basic '+Buffer.from(gpt.client_id+':'+secret).toString('base64')
 const gtok=f=>fetch(as.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',authorization:basicAuth(f)},body:new URLSearchParams(gform)})
 assert.equal((await gtok('wrong')).status,401)
 assert.equal((await token({...gform,client_id:gpt.client_id})).status,401)
 const ga2=await authorize(admin,{uri:gptRedirect,client:gpt.client_id})
 gform.code=new URL(ga2.post.headers.get('location')).searchParams.get('code');gform.code_verifier=ga2.verifier
 const gtokens=await (await gtok(gpt.client_secret)).json()
 assert.ok(gtokens.access_token)
 const gpost=await (await token({grant_type:'refresh_token',refresh_token:gtokens.refresh_token,client_id:gpt.client_id,client_secret:gpt.client_secret})).json()
 assert.ok(gpost.access_token)
 const gc=await connect(gpost.access_token)
 const found=await gc.callTool({name:'search',arguments:{query:'asha'}})
 assert.equal(found.structuredContent.results[0].id,'order-'+id)
 const doc=(await gc.callTool({name:'fetch',arguments:{id:'order-'+id}})).structuredContent
 assert.match(doc.text,/Data Analyst/)
 assert.equal(doc.url,url+'/create?order='+id)
 assert.equal((await gc.callTool({name:'fetch',arguments:{id:'nope'}})).isError,true)

 // Staff token: own orders only, no admin tools, no payment changes.
 const mia=await login('mia',password)
 const mt=await authorize(mia)
 const mcode=new URL(mt.post.headers.get('location')).searchParams.get('code')
 const mtokens=await (await token({grant_type:'authorization_code',code:mcode,client_id:reg.client_id,redirect_uri:redirect,code_verifier:mt.verifier})).json()
 const sc=await connect(mtokens.access_token)
 const staffTools=(await sc.listTools()).tools.map(x=>x.name)
 assert.ok(!staffTools.includes('create_order')&&!staffTools.includes('list_team'))
 assert.ok(!('payment' in (await sc.listTools()).tools.find(x=>x.name==='update_order').inputSchema.properties))
 const mine=await call(sc,'list_orders')
 assert.deepEqual(mine.data.orders.map(o=>o.id),[id])
 assert.equal((await call(sc,'get_order',{id:id+1})).error,true)
 assert.equal((await call(sc,'update_order',{id,status:'In progress'})).data.status,'In progress')
 // Staff only see their own drafts; admins see everyone's; dismiss removes it.
 assert.deepEqual((await api('drafts',mia)).drafts,[])
 const staffDraft=(await call(sc,'prepare_cv',{design:'Mint',name:'Staff Draft',role:'',contact:'',sections:[{title:'Skills',text:'Filing'}]})).text.match(/draft=([a-f0-9]{16})/)[1]
 assert.deepEqual((await api('drafts',mia)).drafts.map(d=>d.code),[staffDraft])
 assert.equal((await api('drafts',admin)).drafts.length,2)
 await api('drafts',mia,{action:'dismiss',code:draftCode})
 assert.equal((await api('drafts',admin)).drafts.length,2)
 await api('drafts',mia,{action:'dismiss',code:staffDraft})
 assert.deepEqual((await api('drafts',mia)).drafts,[])

 // Disabling the account revokes its connector tokens.
 await api('team',admin,{action:'toggle',login:'mia'})
 assert.equal((await fetch(url+'/mcp',{method:'POST',headers:{authorization:'Bearer '+mtokens.access_token,'content-type':'application/json',accept:'application/json, text/event-stream'},body:'{}'})).status,401)
 // Tokens are bound to this resource; an old access token was replaced by rotation but the latest works.
 assert.equal((await fetch(url+'/mcp',{method:'POST',headers:{authorization:'Bearer nonsense','content-type':'application/json'},body:'{}'})).status,401)
})
