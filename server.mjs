import {ai} from './ai.mjs'
import http from 'node:http'
import {readFileSync} from 'node:fs'
import {sourceFor,handle,identify,settings,local,core} from './orders.mjs'
import {authRoute} from './auth-routes.mjs'
import {oauthRoute} from './oauth-routes.mjs'
import {galleryPage,robots,sitemap,favicon} from './seo.mjs'
import {privacyPage,termsPage} from './legal.mjs'
import {chromium} from 'playwright-core'
import {render,paginate} from './studio/render.js'
import {documentSchema,cleanup,retrieve} from './drafts.mjs'

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
const gallery=read('index.html')
const ogImage=readFileSync(new URL('public/og-image.jpg',import.meta.url))
const css=read('Templates/Editor/01-Cobalt.html').split('<style>')[1].split('</style>')[0]
const files=new Map([['/create',read('studio/index.html')],['/create/',read('studio/index.html')],
  ['/studio/editor.js',read('studio/editor.js')],['/studio/render.js',read('studio/render.js')],
  ['/studio/app.css',read('studio/app.css')],['/studio/template.css',css]])
const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||3000)
if(host!=='127.0.0.1'&&!process.env.ADMIN_PASSWORD)throw Error('Set ADMIN_PASSWORD before enabling network access')
for(const path of ['/admin','/admin/','/jobs','/jobs/'])files.set(path,read('studio/admin.html'))
for(const file of ['admin.css','admin.js'])files.set('/studio/'+file,read('studio/'+file))
const aiPaths=['/api/ai-usage','/api/ai-config','/api/ai-status','/api/extract']
const endpoints=[...aiPaths,'/api/remove-source','/api/request','/api/orders','/api/order','/api/team','/api/settings','/api/job','/api/save-cv','/api/cv-versions','/api/cv-version','/api/backup','/api/restore','/api/access','/api/drafts']
await cleanup()
setInterval(()=>cleanup().catch(()=>console.warn('Inbox cleanup failed')),3600000).unref()
let printing=false
http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  const send=(status,body,type='text/plain;charset=utf-8')=>{
    res.writeHead(status,{'Content-Type':type})
    res.end(body)
  }
  if(local&&!['localhost','127.0.0.1'].includes(req.headers.host?.split(':')[0]))return send(403,'Local access only')
  const path=req.url.split('?')[0]
  const origin=(req.headers['x-forwarded-proto']==='https'?'https':'http')+'://'+(req.headers.host||host+':'+port)
  if(path==='/')return send(200,galleryPage(gallery,origin,settings()),'text/html;charset=utf-8')
  if(path==='/privacy')return send(200,privacyPage(origin,settings()),'text/html;charset=utf-8')
  if(path==='/terms')return send(200,termsPage(origin,settings()),'text/html;charset=utf-8')
  if(path==='/robots.txt')return send(200,robots(origin))
  if(path==='/sitemap.xml')return send(200,sitemap(origin),'application/xml;charset=utf-8')
  if(path==='/favicon.svg')return send(200,favicon,'image/svg+xml')
  if(path==='/og-image.jpg')return send(200,ogImage,'image/jpeg')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  if(path==='/mcp'||path.startsWith('/oauth/')||path.startsWith('/.well-known/')){
    const chunks=[]
    let size=0
    for await(const chunk of req){size+=chunk.length;if(size>2200000)return send(413,'Too large');chunks.push(chunk)}
    const url=new URL(req.url,origin)
    const request=new Request(url,{method:req.method,headers:Object.entries(req.headers).flatMap(([k,v])=>[v].flat().map(x=>[k,x])),
      body:['GET','HEAD','OPTIONS'].includes(req.method)?undefined:Buffer.concat(chunks)})
    const call=(user)=>(p,d)=>{try{return handle(p,d||{},user,req,(status,body)=>({status,body:String(body??'')}))}catch{return {status:400,body:'Check the details and try again.'}}}
    const response=await oauthRoute(core,request,{
      sessionUser:r=>identify({headers:{cookie:r.headers.get('cookie')}}),
      basicUser:r=>identify({headers:{authorization:r.headers.get('authorization')},socket:req.socket},true),
      mcpContext:user=>({call:call(user),submitDraft:d=>core.submitDraft(d,user)})})
    if(!response)return send(404,'Not found')
    res.writeHead(response.status,Object.fromEntries(response.headers))
    return res.end(Buffer.from(await response.arrayBuffer()))
  }
  if(path==='/login'||path.startsWith('/auth/')){
    const url=new URL(req.url,'http://'+(req.headers.host||'127.0.0.1'))
    const text=async()=>{let body='';for await(const chunk of req){body+=chunk;if(body.length>8192)break}return body}
    const result=await authRoute(core,{method:req.method,url,ip:req.socket.remoteAddress,secure:req.headers['x-forwarded-proto']==='https',headers:req.headers,socket:req.socket,text},process.env,read('studio/login.html'))
    if(result){res.writeHead(result.status,result.headers);return res.end(result.body)}
    return send(404,'Not found')
  }
  const user=identify(req,path.startsWith('/api/'))
  if(path!=='/api/request'&&(!user||(path.startsWith('/admin')&&user!=='admin'))){
    if(path.startsWith('/api/'))return send(401,'Sign-in required')
    res.writeHead(303,{Location:user?'/jobs':'/login?next='+encodeURIComponent(req.url)})
    return res.end()
  }
  if(files.has(path))return send(200,files.get(path),path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html;charset=utf-8')
  if(!endpoints.includes(path)&&!['/api/import','/api/pdf','/api/check'].includes(path))return send(404,'Not found')
  if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers['x-neatcv']!=='studio')return send(403,'Invalid request')
  let data
  try{
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){
      body+=chunk
      if(body.length>(path==='/api/restore'?60000000:path==='/api/request'||path==='/api/extract'?7100000:2200000))return send(413,'File too large')
    }
    data=JSON.parse(body)
    if(path==='/api/extract'&&data.orderSource){
      const original=sourceFor(data.orderSource,user)
      if(!original)return send(404,'Original CV unavailable or expired.')
      Object.assign(data,original)
    }
    if(aiPaths.includes(path))return await ai(path,data,user,send)
    if(endpoints.includes(path))return handle(path,data,user,req,send)
    if(path==='/api/import'){
      const body=core.openDraft(String(data.code||'').trim().toLowerCase())
      return send(200,body||JSON.stringify(await retrieve(data.code)),'application/json')
    }
    data=documentSchema.parse(data)
    if(path==='/api/check')return send(200,JSON.stringify(data),'application/json')
  }catch(err){if(endpoints.includes(path))return send(400,'Check the details and try again.');return send(400,path==='/api/import'?'Invalid or expired review code.':'Check the CV file, name and field lengths.')}
  if(printing)return send(429,'Another PDF is being created. Try again in a moment.')
  printing=true
  let browser
  try{
    browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'})
    const page=await browser.newPage({javaScriptEnabled:false})
    await page.setContent(render(data,css))
    if((await page.evaluate(paginate)).overflow)return send(422,'This CV exceeds its selected A4 page limit. Select 2 pages or shorten the text and adjust spacing.')
    const pdf=await page.pdf({format:'A4',preferCSSPageSize:true,printBackground:true})
    return send(200,pdf,'application/pdf')
  }catch{return send(503,'PDF export needs Chrome on the server. Use Print from the Files menu instead.')}
  finally{printing=false;await browser?.close()}
}).listen(port,host,()=>console.log('NeatCV Studio http://'+host+':'+port+'/create'))
