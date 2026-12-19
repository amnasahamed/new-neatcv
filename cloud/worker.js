import {DurableObject} from 'cloudflare:workers'
import {Buffer} from 'node:buffer'
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
import puppeteer from '@cloudflare/puppeteer'
import {z} from 'zod'
import {createAI} from '../ai-core.mjs'
import {createOrders} from '../order-core.mjs'
import {authRoute} from '../auth-routes.mjs'
import {oauthRoute} from '../oauth-routes.mjs'
import {galleryPage,robots,sitemap,favicon} from '../seo.mjs'
import {privacyPage,termsPage} from '../legal.mjs'
import loginPage from '../studio/login.html?raw'
import {fields,documentSchema} from '../schema.mjs'
import {blank,render,overflow} from '../studio/render.js'
import template from '../Templates/Editor/01-Cobalt.html?raw'
import editor from '../studio/index.html?raw'
import admin from '../studio/admin.html?raw'
import editorJS from '../studio/editor.js?raw'
import adminJS from '../studio/admin.js?raw'
import renderJS from '../studio/render.js?raw'
import appCSS from '../studio/app.css?raw'
import adminCSS from '../studio/admin.css?raw'

const css=template.split('<style>')[1].split('</style>')[0]
const files=new Map([
  ['/admin',admin],['/jobs',admin],['/create',editor],
  ['/studio/admin.js',adminJS],['/studio/editor.js',editorJS],['/studio/render.js',renderJS],
  ['/studio/app.css',appCSS],['/studio/admin.css',adminCSS],['/studio/template.css',css]
])
function send(status,body,type='text/plain;charset=utf-8',extra={}){
  return new Response(body,{status,headers:{'Content-Type':type,'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY','Cache-Control':'no-store','Referrer-Policy':'no-referrer',...extra}})
}
const json=data=>send(200,JSON.stringify(data),'application/json')

// Expose the same small synchronous SQL interface as the local Node service.
function database(sql){
  return {
    exec:statement=>sql.exec(statement),
    prepare(statement){
      const query=(args)=>sql.exec(statement,...args.map(a=>Buffer.isBuffer(a)?new Uint8Array(a).buffer:a))
      return {
        get:(...args)=>query(args).toArray()[0],
        all:(...args)=>query(args).toArray(),
        run(...args){
          const cursor=query(args)
          return {changes:cursor.rowsWritten,get lastInsertRowid(){return sql.exec('SELECT last_insert_rowid() id').one().id}}
        }
      }
    }
  }
}
function credentials(sql,key){
  sql.exec('CREATE TABLE IF NOT EXISTS secrets(id INTEGER PRIMARY KEY, value TEXT)')
  return {
    save(config){
      const iv=randomBytes(12)
      const cipher=createCipheriv('aes-256-gcm',key,iv)
      const body=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()])
      sql.exec('INSERT OR REPLACE INTO secrets VALUES(1,?)',Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64'))
    },
    read(){
      const row=sql.exec('SELECT value FROM secrets WHERE id=1').toArray()[0]
      if(!row)return null
      const bytes=Buffer.from(row.value,'base64')
      const d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
      d.setAuthTag(bytes.subarray(12,28))
      return JSON.parse(Buffer.concat([d.update(bytes.subarray(28)),d.final()]).toString())
    },
    clear(){sql.exec('DELETE FROM secrets')}
  }
}
async function readJSON(req,limit){
  const reader=req.body?.getReader()
  if(!reader)throw Error()
  const chunks=[]
  let size=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    size+=value.length
    if(size>limit){await reader.cancel();throw Error()}
    chunks.push(value)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
async function pdf(cv,binding){
  let browser
  try{
    browser=await puppeteer.launch(binding)
    const page=await browser.newPage()
    await page.setContent(render(cv,css))
    if(await page.evaluate(overflow))return send(422,'Content exceeds A4. Reduce spacing or shorten the text.')
    const bytes=await page.pdf({format:'A4',preferCSSPageSize:true,printBackground:true})
    return send(200,bytes,'application/pdf')
  }catch{return send(503,'Browser service unavailable. Use Files → Print CV instead.')}
  finally{await browser?.close().catch(()=>{})}
}
export class Studio extends DurableObject {
  constructor(ctx,env){
    super(ctx,env)
    const {sql}=ctx.storage
    this.sql=sql
    this.orders=createOrders(database(sql),{ADMIN_PASSWORD:env.ADMIN_PASSWORD},fn=>ctx.storage.transactionSync(fn))
    this.ai=createAI({...this.orders,...credentials(sql,Buffer.from(env.DATA_KEY,'hex'))})
    sql.exec('CREATE TABLE IF NOT EXISTS inbox(code TEXT PRIMARY KEY,expires INTEGER,body TEXT)')
    ctx.blockConcurrencyWhile(async()=>{
      if(await ctx.storage.getAlarm()===null)await ctx.storage.setAlarm(Date.now()+3600000)
    })
  }
  async alarm(){
    this.orders.purge()
    this.sql.exec('DELETE FROM inbox WHERE expires<=?',Date.now())
    await this.ctx.storage.setAlarm(Date.now()+3600000)
  }
  gallerySettings(){return this.orders.settings()}
  submitDraft(data,owner){return this.orders.submitDraft(data,owner)}
  callAPI(path,data,user,client){
    try{return this.orders.handle(path,data||{},user,client,(status,body)=>({status,body:String(body??'')}))}
    catch{return {status:400,body:'Check the details and try again.'}}
  }
  async fetch(req){
    const path=new URL(req.url).pathname.replace(/\/$/,'')||'/'
    const client={headers:{authorization:req.headers.get('Authorization'),cookie:req.headers.get('Cookie')},socket:{remoteAddress:req.headers.get('CF-Connecting-IP')||'local'}}
    const connector=await oauthRoute(this.orders,req,{
      sessionUser:r=>this.orders.identify({headers:{cookie:r.headers.get('Cookie')}}),
      basicUser:r=>this.orders.identify({headers:{authorization:r.headers.get('Authorization')},socket:client.socket},true),
      mcpContext:user=>({call:(p,d)=>this.callAPI(p,d,user,client),submitDraft:async d=>this.submitDraft(d,user)})
    })
    if(connector)return connector
    if(path==='/login'||path.startsWith('/auth/')){
      const url=new URL(req.url)
      const result=await authRoute(this.orders,{...client,method:req.method,url,ip:client.socket.remoteAddress,secure:url.protocol==='https:',text:()=>req.text()},this.env,loginPage)
      if(!result)return send(404,'Not found')
      const headers=new Headers({'Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
      for(const [k,v] of Object.entries(result.headers))for(const item of [v].flat())headers.append(k,item)
      return new Response(result.body||null,{status:result.status,headers})
    }
    const user=this.orders.identify(client,path.startsWith('/api/'))
    if(path!=='/api/request'&&(!user||(path==='/admin'&&user!=='admin'))){
      if(path.startsWith('/api/'))return send(401,'Sign-in required')
      const url=new URL(req.url)
      return send(303,'',undefined,{Location:user?'/jobs':'/login?next='+encodeURIComponent(url.pathname+url.search)})
    }
    if(files.has(path))return send(200,files.get(path),path.endsWith('.js')?'text/javascript;charset=utf-8':path.endsWith('.css')?'text/css':'text/html;charset=utf-8')
    if(!path.startsWith('/api/'))return send(404,'Not found')
    if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json'||req.headers.get('X-NeatCV')!=='studio')return send(403,'Invalid request')
    try{
      const data=await readJSON(req,path==='/api/restore'?60000000:['/api/request','/api/extract'].includes(path)?7100000:2200000)
      if(path==='/api/submit')return json({code:this.submitDraft(data,user)})
      if(path==='/api/import'){
        // Drafts made before drafts moved into the shared core still live in the old inbox table.
        const code=String(data.code||'').trim().toLowerCase()
        const body=this.orders.openDraft(code)||this.sql.exec('SELECT body FROM inbox WHERE code=? AND expires>?',code,Date.now()).toArray()[0]?.body
        return body?send(200,body,'application/json'):send(400,'Invalid or expired review code.')
      }
      if(path==='/api/pitr'){
        // Cloudflare keeps 30 days of point-in-time history for SQLite Durable Objects.
        if(user!=='admin')return send(403,'Admin access required.')
        if(data.action==='status')return json({available:true,days:30})
        let bookmark
        if(data.action==='restore'){
          const at=z.number().int().parse(data.at)
          if(at>Date.now()||at<Date.now()-30*86400000)return send(400,'Choose a time within the last 30 days.')
          bookmark=await this.ctx.storage.getBookmarkForTime(at)
        }else if(data.action==='undo')bookmark=z.string().regex(/^[0-9a-f-]{20,120}$/).parse(data.bookmark)
        else return send(400,'Unknown action.')
        const undo=await this.ctx.storage.onNextSessionRestoreBookmark(bookmark)
        setTimeout(()=>this.ctx.abort('Restoring to an earlier point in time'),100)
        return json({undo})
      }
      if(path==='/api/check')return json(documentSchema.parse(data))
      if(path==='/api/pdf')return await pdf(documentSchema.parse(data),this.env.BROWSER)
      if(path==='/api/extract'&&data.orderSource){
        const source=this.orders.sourceFor(data.orderSource,user)
        if(!source)return send(404,'Original CV unavailable or expired.')
        Object.assign(data,source)
      }
      if(['/api/ai-usage','/api/ai-config','/api/ai-status','/api/extract'].includes(path))return await this.ai(path,data,user,send)
      return this.orders.handle(path,data,user,client,send)
    }catch(err){
      if(!(err instanceof z.ZodError))console.warn(JSON.stringify({event:'request_failed',kind:err.name}))
      return send(400,'Check the details and try again.')
    }
  }
}
export default {
  async fetch(request,env,ctx){
    if(!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<4)return send(503,'Studio setup incomplete: ADMIN_PASSWORD must be at least 4 characters.')
    if(!(/^[0-9a-f]{64}$/i.test(env.DATA_KEY||'')))return send(503,'Studio setup incomplete: DATA_KEY must be 64 hex characters (0-9, a-f).')
    const url=new URL(request.url),path=url.pathname
    const cache={'Cache-Control':'public, max-age=3600'}
    if(path==='/favicon.ico')return Response.redirect(url.origin+'/favicon.svg',301)
    if(path==='/favicon.svg')return send(200,favicon,'image/svg+xml',cache)
    if(path==='/robots.txt')return send(200,robots(url.origin),'text/plain;charset=utf-8',cache)
    if(path==='/sitemap.xml')return send(200,sitemap(url.origin),'application/xml;charset=utf-8',cache)
    if(path==='/og-image.jpg'){
      const image=await env.ASSETS.fetch(request)
      return new Response(image.body,{status:image.status,headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400'}})
    }
    const studio=ctx.exports.Studio.getByName('neatcv')
    if(path==='/privacy'||path==='/terms'){
      const settings=await studio.gallerySettings()
      return send(200,(path==='/privacy'?privacyPage:termsPage)(url.origin,settings),'text/html;charset=utf-8',{'Cache-Control':'public, max-age=300'})
    }
    if(path==='/'||path==='/index.html'){
      if(path==='/index.html')return Response.redirect(url.origin+'/',301)
      const [asset,settings]=await Promise.all([env.ASSETS.fetch(new URL('/',request.url)),studio.gallerySettings()])
      if(!asset.ok)return send(503,'Gallery unavailable.')
      return send(200,galleryPage(await asset.text(),url.origin,settings),'text/html;charset=utf-8',{'Cache-Control':'public, max-age=300'})
    }
    // Staff and admin pages are kept out of search results.
    const response=await studio.fetch(request)
    const headers=new Headers(response.headers)
    headers.set('X-Robots-Tag','noindex, nofollow')
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers})
  }
}
