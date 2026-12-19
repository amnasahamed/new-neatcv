import {randomUUID,randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {designs,blank} from './studio/render.js'
import {documentSchema,fields} from './schema.mjs'

export function createOrders(db,{STAFF_PASSWORD,ADMIN_PASSWORD},transaction){
db.exec(`

 CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, info TEXT NOT NULL, cv TEXT);
 CREATE TABLE IF NOT EXISTS uploads(id INTEGER PRIMARY KEY, expires INTEGER, kind TEXT, source BLOB);
 CREATE TABLE IF NOT EXISTS erased_orders(id INTEGER NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(id,created));
 CREATE TABLE IF NOT EXISTS pieces(id INTEGER,part INTEGER,bytes BLOB,PRIMARY KEY(id,part));
 CREATE TABLE IF NOT EXISTS team(login TEXT PRIMARY KEY, name TEXT, secret TEXT, active INTEGER);
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, data TEXT);
 CREATE TABLE IF NOT EXISTS snapshots(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, at INTEGER, actor TEXT, label TEXT, photo TEXT, cv TEXT);
 CREATE INDEX IF NOT EXISTS snapshots_order ON snapshots(order_id,id);
 CREATE TABLE IF NOT EXISTS photos(hash TEXT PRIMARY KEY, data TEXT);
 CREATE TABLE IF NOT EXISTS team_profile(login TEXT PRIMARY KEY, email TEXT UNIQUE, last_seen INTEGER);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, login TEXT, created INTEGER, expires INTEGER);
 CREATE TABLE IF NOT EXISTS login_failures(id INTEGER PRIMARY KEY, ip TEXT, login TEXT, at INTEGER);
 CREATE TABLE IF NOT EXISTS admin_emails(email TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
 CREATE TABLE IF NOT EXISTS oauth_clients(id TEXT PRIMARY KEY, name TEXT, redirects TEXT, created INTEGER, used INTEGER);
 CREATE TABLE IF NOT EXISTS oauth_codes(code TEXT PRIMARY KEY, client TEXT, redirect TEXT, challenge TEXT, resource TEXT, login TEXT, expires INTEGER);
 CREATE TABLE IF NOT EXISTS drafts(code TEXT PRIMARY KEY, owner TEXT, created INTEGER, expires INTEGER, body TEXT);
 CREATE TABLE IF NOT EXISTS oauth_tokens(token TEXT PRIMARY KEY, kind TEXT, client TEXT, login TEXT, resource TEXT, expires INTEGER);
`)
// Confidential OAuth clients (client_secret_post/basic) store a secret hash; public clients leave it NULL.
if(!db.prepare("SELECT 1 FROM pragma_table_info('oauth_clients') WHERE name='secret'").get())db.exec('ALTER TABLE oauth_clients ADD COLUMN secret TEXT')
// Owner Google accounts that sign in as admin. Added once; admins can change the list later in Settings.
const DEFAULT_ADMIN_EMAILS=['amnasahmd@gmail.com','muhsinaov0@gmail.com']
if(!db.prepare("SELECT value FROM meta WHERE key='admin_emails_seeded'").get()){
  for(const email of DEFAULT_ADMIN_EMAILS)db.prepare('INSERT OR IGNORE INTO admin_emails VALUES(?)').run(email)
  db.prepare("INSERT INTO meta VALUES('admin_emails_seeded','1')").run()
}
// Changing ADMIN_PASSWORD signs out every admin session.
{
  const fingerprint=createHash('sha256').update('neatcv-admin:'+(ADMIN_PASSWORD||'')).digest('hex')
  const stored=db.prepare("SELECT value FROM meta WHERE key='admin_password'").get()
  if(stored?.value!==fingerprint){
    if(stored){
      db.prepare("DELETE FROM sessions WHERE login='admin'").run()
      db.prepare("DELETE FROM oauth_tokens WHERE login='admin'").run()
    }
    db.prepare("INSERT OR REPLACE INTO meta VALUES('admin_password',?)").run(fingerprint)
  }
}
const SESSION_DAYS=30,FAIL_WINDOW=15*60000,IP_LIMIT=10,LOGIN_LIMIT=30
const KEEP_SNAPSHOTS=25,SNAPSHOT_GAP=5*60000
const purge=()=>transaction(()=>{
  const now=Date.now()
  db.prepare('DELETE FROM pieces WHERE id IN (SELECT id FROM uploads WHERE expires<=?)').run(now)
  db.prepare('DELETE FROM uploads WHERE expires<=?').run(now)
  db.prepare('DELETE FROM photos WHERE hash NOT IN (SELECT photo FROM snapshots WHERE photo IS NOT NULL)').run()
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
  db.prepare('DELETE FROM oauth_codes WHERE expires<=?').run(now)
  db.prepare('DELETE FROM drafts WHERE expires<=?').run(now)
  db.prepare('DELETE FROM oauth_tokens WHERE expires<=?').run(now)
  db.prepare('DELETE FROM oauth_clients WHERE coalesce(used,created)<? AND id NOT IN (SELECT client FROM oauth_tokens)').run(now-30*86400000)
  db.prepare('DELETE FROM login_failures WHERE at<=?').run(now-4*FAIL_WINDOW)
})
purge()

const hash=s=>createHash('sha256').update(s).digest()

const local=!STAFF_PASSWORD&&!ADMIN_PASSWORD
// Password check shared by HTTP Basic (API clients such as MCP) and the sign-in page.
function checkPassword(login,password){
  const token=login+':'+password
  if(login==='admin'&&ADMIN_PASSWORD&&timingSafeEqual(hash(token),hash('admin:'+ADMIN_PASSWORD)))return login
  if(login==='staff'&&STAFF_PASSWORD&&timingSafeEqual(hash(token),hash('staff:'+STAFF_PASSWORD)))return login
  const row=db.prepare('SELECT secret FROM team WHERE login=? AND active=1').get(login)
  if(row&&timingSafeEqual(hash(token),Buffer.from(row.secret,'hex')))return login
}
// Lockout: at most 10 failed attempts per address and 30 per username every 15 minutes.
function locked(ip,login){
  const since=Date.now()-FAIL_WINDOW
  return db.prepare('SELECT COUNT(*) n FROM login_failures WHERE ip=? AND at>?').get(ip,since).n>=IP_LIMIT||
    db.prepare('SELECT COUNT(*) n FROM login_failures WHERE login=? AND at>?').get(login,since).n>=LOGIN_LIMIT
}
function signIn(login,password,ip){
  login=String(login||'').trim().toLowerCase().slice(0,40)
  if(locked(ip,login))return {error:'locked'}
  const user=checkPassword(login,String(password||''))
  if(!user){
    db.prepare('INSERT INTO login_failures(ip,login,at) VALUES(?,?,?)').run(ip,login,Date.now())
    return {error:'invalid'}
  }
  return {user}
}
function active(login){
  return login==='admin'||(login==='staff'&&!!STAFF_PASSWORD)||!!db.prepare('SELECT login FROM team WHERE login=? AND active=1').get(login)
}
function createSession(login){
  const token=randomBytes(32).toString('base64url'),now=Date.now()
  db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(token).toString('hex'),login,now,now+SESSION_DAYS*86400000)
  if(login!=='admin'&&login!=='staff')seen(login)
  return {token,maxAge:SESSION_DAYS*86400}
}
function endSession(token){if(token)db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token).toString('hex'))}
function cookie(req,name){
  for(const part of String(req.headers.cookie||'').split(';')){
    const i=part.indexOf('=')
    if(i>0&&part.slice(0,i).trim()===name)return decodeURIComponent(part.slice(i+1).trim())
  }
}
// Google sign-in: admin emails sign in as admin, other emails must belong to an active team member.
function googleUser(email){
  email=String(email).toLowerCase()
  if(db.prepare('SELECT email FROM admin_emails WHERE email=?').get(email))return 'admin'
  const row=db.prepare('SELECT t.login FROM team t JOIN team_profile p USING(login) WHERE p.email=? AND t.active=1').get(email)
  return row?.login
}
// Pages use the session cookie only. HTTP Basic is accepted for /api/ calls (for example the MCP tool),
// so a browser that cached old popup credentials cannot bypass Sign out or the sign-in page.
// OAuth 2.1 for the remote MCP connector: dynamic client registration, PKCE codes, rotating refresh tokens.
const tokenHash=t=>hash('oauth:'+t).toString('hex')
const oauth={
  clientCount:()=>db.prepare('SELECT COUNT(*) n FROM oauth_clients').get().n,
  register(name,redirects,confidential=false){
    const id='ncv_'+randomBytes(16).toString('hex'),now=Date.now()
    const secret=confidential?randomBytes(32).toString('base64url'):null
    db.prepare('INSERT INTO oauth_clients(id,name,redirects,created,used,secret) VALUES(?,?,?,?,NULL,?)').run(id,name,JSON.stringify(redirects),now,secret&&tokenHash(secret))
    return {id,created:now,secret}
  },
  client(id){
    const row=db.prepare('SELECT id,name,redirects,secret FROM oauth_clients WHERE id=?').get(String(id||''))
    return row&&{id:row.id,name:row.name,redirects:JSON.parse(row.redirects),confidential:!!row.secret}
  },
  // Public clients need no secret (PKCE protects them); confidential clients must present theirs.
  authenticate(id,secret){
    const row=db.prepare('SELECT secret FROM oauth_clients WHERE id=?').get(String(id||''))
    if(!row)return false
    if(!row.secret)return true
    const a=Buffer.from(row.secret),b=Buffer.from(tokenHash(String(secret||'')))
    return a.length===b.length&&timingSafeEqual(a,b)
  },
  issueCode({client,redirect,challenge,resource,login}){
    const code=randomBytes(32).toString('base64url')
    db.prepare('INSERT INTO oauth_codes VALUES(?,?,?,?,?,?,?)').run(tokenHash(code),client,redirect,challenge,resource,login,Date.now()+600000)
    return code
  },
  takeCode(code){
    return transaction(()=>{
      const key=tokenHash(String(code||''))
      const row=db.prepare('SELECT * FROM oauth_codes WHERE code=? AND expires>?').get(key,Date.now())
      db.prepare('DELETE FROM oauth_codes WHERE code=?').run(key)
      return row
    })
  },
  issueTokens(client,login,resource){
    const access=randomBytes(32).toString('base64url'),refresh=randomBytes(32).toString('base64url'),now=Date.now()
    db.prepare('INSERT INTO oauth_tokens VALUES(?,?,?,?,?,?)').run(tokenHash(access),'access',client,login,resource,now+3600000)
    db.prepare('INSERT INTO oauth_tokens VALUES(?,?,?,?,?,?)').run(tokenHash(refresh),'refresh',client,login,resource,now+30*86400000)
    db.prepare('UPDATE oauth_clients SET used=? WHERE id=?').run(now,client)
    return {access_token:access,token_type:'Bearer',expires_in:3600,refresh_token:refresh,scope:'neatcv'}
  },
  refresh(token,client){
    return transaction(()=>{
      const key=tokenHash(String(token||''))
      const row=db.prepare("SELECT * FROM oauth_tokens WHERE token=? AND kind='refresh' AND expires>?").get(key,Date.now())
      if(!row||row.client!==client||!active(row.login))return
      db.prepare('DELETE FROM oauth_tokens WHERE token=?').run(key)
      return oauth.issueTokens(client,row.login,row.resource)
    })
  },
  user(token,resource){
    const row=db.prepare("SELECT login,resource FROM oauth_tokens WHERE token=? AND kind='access' AND expires>?").get(tokenHash(String(token||'')),Date.now())
    if(row&&row.resource===resource&&active(row.login)){
      if(row.login!=='admin'&&row.login!=='staff')seen(row.login)
      return row.login
    }
  },
  revoke(token){db.prepare('DELETE FROM oauth_tokens WHERE token=?').run(tokenHash(String(token||'')))}
}
function identify(req,allowBasic=false){
  if(local)return 'admin'
  const session=cookie(req,'neatcv_session')
  if(session){
    const row=db.prepare('SELECT login FROM sessions WHERE token=? AND expires>?').get(hash(session).toString('hex'),Date.now())
    if(row&&active(row.login)){
      if(row.login!=='admin'&&row.login!=='staff')seen(row.login)
      return row.login
    }
  }
  const header=req.headers.authorization||''
  if(!allowBasic||!header.startsWith('Basic '))return
  const token=Buffer.from(header.slice(6),'base64').toString()
  const i=token.indexOf(':')
  const result=signIn(token.slice(0,i),token.slice(i+1),req.socket?.remoteAddress||'unknown')
  if(result.user&&result.user!=='admin'&&result.user!=='staff')seen(result.user)
  return result.user
}
function seen(login){
  const now=Date.now()
  db.prepare('INSERT INTO team_profile(login,last_seen) VALUES(?,?) ON CONFLICT(login) DO UPDATE SET last_seen=excluded.last_seen WHERE coalesce(last_seen,0)<?').run(login,now,now-3600000)
}
function settings(){
  const row=db.prepare('SELECT data FROM settings WHERE id=1').get()
  return row?JSON.parse(row.data):{phone:'',visible:designs,requests:true,uploads:false}
}
const phone=z.string().trim().regex(/^\+?[0-9]{7,15}$/)
const enquiry=z.object({name:z.string().trim().min(1).max(100),phone,design:z.enum(designs)})
const order=enquiry.extend({
  status:z.enum(['New','Awaiting details','In progress','Review','Delivered','Cancelled']),
  due:z.union([z.literal(''),z.iso.date()]),owner:z.string().max(50),
  notes:z.string().max(5000),payment:z.enum(['Pending','Paid','Refunded','Waived']),archived:z.boolean()
})
const rates=new Map()
let reset=Date.now()+600000
function create(data,source,actor){
  const now=Date.now()
  const info={status:'New',owner:'',due:'',notes:'',payment:'Pending',archived:false,...data,
    source,version:1,created:now,updated:now,history:[{at:now,actor,event:'Request created'}]}
  return Number(db.prepare('INSERT INTO orders(info) VALUES(?)').run(JSON.stringify(info)).lastInsertRowid)
}
function unpack(row){
  const item={id:row.id,...JSON.parse(row.info)}
  if(item.expires<=Date.now())delete item.expires
  return item
}
function sourceFor(id,user){
  const row=db.prepare('SELECT id,info FROM orders WHERE id=?').get(z.number().int().parse(id))
  if(!row||!user||user==='staff')return
  const item=unpack(row)
  if(user!=='admin'&&(item.owner!==user||item.archived))return
  const upload=db.prepare('SELECT kind,source FROM uploads WHERE id=? AND expires>?').get(id,Date.now())
  if(upload){
    const chunks=db.prepare('SELECT bytes FROM pieces WHERE id=? ORDER BY part').all(id)
    return {kind:upload.kind,source:Buffer.concat([Buffer.from(upload.source),...chunks.map(c=>Buffer.from(c.bytes))]).toString('base64')}
  }
}
// Version history: portraits are stored once by hash so repeated snapshots stay small.
function snapshot(id,cv,actor,label,now){
  const {photo,...rest}=cv
  let ref=null
  if(photo){
    ref=createHash('sha256').update(photo).digest('hex')
    db.prepare('INSERT OR IGNORE INTO photos VALUES(?,?)').run(ref,photo)
  }
  db.prepare('INSERT INTO snapshots(order_id,at,actor,label,photo,cv) VALUES(?,?,?,?,?,?)').run(id,now,actor,label,ref,JSON.stringify(rest))
  db.prepare('DELETE FROM snapshots WHERE order_id=? AND id NOT IN (SELECT id FROM snapshots WHERE order_id=? ORDER BY id DESC LIMIT ?)').run(id,id,KEEP_SNAPSHOTS)
}
function restoreSnapshot(row){
  const photo=row.photo?db.prepare('SELECT data FROM photos WHERE hash=?').get(row.photo)?.data||'':''
  return {...JSON.parse(row.cv),photo}
}
// A JSON export is intentionally bounded; do not create a file this studio cannot restore.
// Estimate before loading large blobs. The final serialized size is the authoritative check.
const BACKUP_LIMIT=12*1024*1024
const sumBytes=(table,cols,where='')=>db.prepare('SELECT COALESCE(SUM('+cols.map(c=>'COALESCE(length(CAST('+c+' AS BLOB)),0)').join('+')+'),0) n FROM '+table+where).get().n
const tooLarge='The studio is too large for the 12 MiB JSON backup. No file or restore was created. Use your administrator’s storage backup instead.'
const unavailable=(status,message)=>Object.assign(new Error(message),{backupStatus:status})
const digest=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex')
const uploadKinds=['pdf','docx','png','jpg','jpeg','txt']
function uploadBytes(source,id){
  return Buffer.concat([Buffer.from(source),...db.prepare('SELECT bytes FROM pieces WHERE id=? ORDER BY part').all(id).map(p=>Buffer.from(p.bytes))])
}
function insertUpload(id,expires,kind,bytes){
  db.prepare('INSERT INTO uploads VALUES(?,?,?,?)').run(id,expires,kind,bytes.subarray(0,1000000))
  for(let offset=1000000;offset<bytes.length;offset+=1000000){
    db.prepare('INSERT INTO pieces VALUES(?,?,?)').run(id,offset,bytes.subarray(offset,offset+1000000))
  }
}
function backup(){
  const now=Date.now()
  const live=' WHERE expires>'+now
  const originals=sumBytes('uploads',['source'],live)+sumBytes('pieces',['bytes'],' WHERE id IN (SELECT id FROM uploads'+live+')')
  const total=Math.ceil(originals*4/3)+sumBytes('orders',['info','cv'])+sumBytes('snapshots',['cv'])+sumBytes('photos',['data'],' WHERE hash IN (SELECT photo FROM snapshots)')
  if(total>=BACKUP_LIMIT)throw unavailable(413,tooLarge)
  const payload={format:'neatcv-backup',version:2,
    orders:db.prepare('SELECT id,info,cv FROM orders ORDER BY id').all().map(r=>({id:r.id,info:JSON.parse(r.info),cv:r.cv?JSON.parse(r.cv):null})),
    team:db.prepare('SELECT login,name,secret,active FROM team ORDER BY login').all(),
    profiles:db.prepare('SELECT login,email,last_seen FROM team_profile ORDER BY login').all(),
    settings:{...settings(),uploads:!!settings().uploads},
    adminEmails:db.prepare('SELECT email FROM admin_emails ORDER BY email').all().map(r=>r.email),
    usage:db.prepare('SELECT at,cv,provider,model,task,fallback,outcome,input,cached,output,cost FROM ai_usage ORDER BY id').all(),
    uploads:db.prepare('SELECT id,expires,kind,source FROM uploads WHERE expires>? ORDER BY id').all(now).map(u=>({id:u.id,expires:u.expires,kind:u.kind,source:uploadBytes(u.source,u.id).toString('base64')})),
    snapshots:db.prepare('SELECT id,order_id,at,actor,label,photo,cv FROM snapshots ORDER BY id').all().map(s=>({...s,cv:JSON.parse(s.cv)})),
    photos:db.prepare('SELECT hash,data FROM photos WHERE hash IN (SELECT photo FROM snapshots) ORDER BY hash').all()
  }
  const exported={...payload,created:new Date(now).toISOString(),fingerprint:digest(payload)}
  if(Buffer.byteLength(JSON.stringify(exported))+512>BACKUP_LIMIT)throw unavailable(413,tooLarge)
  return exported
}
const positive=z.number().int().positive()
const stamp=z.number().int().nonnegative()
const photoRef=z.string().regex(/^[0-9a-f]{64}$/)
const backupSchema=z.object({
  format:z.literal('neatcv-backup'),version:z.literal(2),
  orders:z.array(z.object({id:positive,info:order.extend({
    source:z.enum(['Manual','Gallery']),version:positive,created:stamp,updated:stamp,
    history:z.array(z.object({at:stamp,actor:z.string(),event:z.string()})),
    expires:stamp.optional(),cvRev:stamp.optional(),saved:stamp.optional()
  }),cv:documentSchema.nullable()})),
  team:z.array(z.object({login:z.string().regex(/^[a-z][a-z0-9_-]{2,29}$/),name:z.string().max(80),secret:photoRef,active:z.union([z.literal(0),z.literal(1)])})),
  profiles:z.array(z.object({login:z.string(),email:z.string().nullable(),last_seen:z.number().nullable()})),
  adminEmails:z.array(z.email()),
  settings:z.object({phone:z.union([phone,z.literal('')]),visible:z.array(z.enum(designs)).min(1).max(10),requests:z.boolean(),uploads:z.boolean()}),
  usage:z.array(z.object({at:z.number(),cv:z.string().nullable(),provider:z.string(),model:z.string(),task:z.string(),fallback:z.number(),outcome:z.string(),
    input:z.number().nullable(),cached:z.number().nullable(),output:z.number().nullable(),cost:z.number().nullable()})),
  uploads:z.array(z.object({id:positive,expires:stamp,kind:z.enum(uploadKinds),source:z.string().min(4).max(6990508)})),
  snapshots:z.array(z.object({id:positive,order_id:positive,at:stamp,actor:z.string().max(80),label:z.string().max(30),photo:photoRef.nullable(),cv:documentSchema.omit({photo:true})})),
  photos:z.array(z.object({hash:photoRef,data:documentSchema.shape.photo})),
  created:z.iso.datetime(),fingerprint:photoRef
})
function parseBackup(input){
  if(input?.format==='neatcv-backup'&&input.version===1)throw unavailable(400,'Version 1 backups omit originals and CV history and cannot replace the studio. Keep the file; ask your administrator about migration.')
  if(!input||Buffer.byteLength(JSON.stringify(input))+512>BACKUP_LIMIT)throw unavailable(413,tooLarge)
  const result=backupSchema.safeParse(input)
  if(!result.success)throw unavailable(400,'Use a complete version 2 NeatCV backup.')
  const b=result.data
  const {created,fingerprint,...payload}=input
  if(digest(payload)!==fingerprint)throw unavailable(400,'The backup does not match its original content. Choose the unmodified downloaded file.')
  const distinct=(xs,field)=>new Set(xs.map(x=>x[field])).size===xs.length
  const orders=new Set(b.orders.map(o=>o.id))
  const photos=new Set(b.photos.map(o=>o.hash))
  const usable=b.uploads.every(u=>{
    const bytes=Buffer.from(u.source,'base64')
    return orders.has(u.id)&&bytes.length>0&&bytes.length<=5242880&&bytes.toString('base64')===u.source
  })
  if(!distinct(b.orders,'id')||!distinct(b.uploads,'id')||!distinct(b.snapshots,'id')||!distinct(b.photos,'hash')||
    !distinct(b.team,'login')||!distinct(b.profiles,'login')||new Set(b.adminEmails).size!==b.adminEmails.length||
    !usable||!b.snapshots.every(s=>orders.has(s.order_id)&&(!s.photo||photos.has(s.photo)))||
    !b.photos.every(p=>p.data&&createHash('sha256').update(p.data).digest('hex')===p.hash)){
    throw unavailable(400,'The backup has missing, duplicate, or invalid records. Nothing was changed.')
  }
  return b
}
function restoreSummary(b){
  return {created:b.created,orders:b.orders.length,team:b.team.length,uploads:b.uploads.filter(u=>u.expires>Date.now()).length,snapshots:b.snapshots.length}
}
function checkErased(b){
  const erased=db.prepare('SELECT 1 FROM erased_orders WHERE id=? AND created=?')
  if(b.orders.some(o=>erased.get(o.id,o.info.created)))throw unavailable(409,'This backup contains an order erased in this studio. Use a newer backup that does not contain it.')
}
function restore(b,expectedFingerprint){
  return transaction(()=>{
    checkErased(b)
    if(backup().fingerprint!==expectedFingerprint)throw unavailable(409,'The studio changed after the safety copy was downloaded. Restart the restore to make a fresh copy.')
    const retained=b.uploads.filter(u=>u.expires>Date.now())
    const expiries=new Map(retained.map(u=>[u.id,u.expires]))
    for(const table of ['orders','team','team_profile','settings','ai_usage','snapshots','photos','pieces','uploads','admin_emails'])db.prepare('DELETE FROM '+table).run()
    for(const e of b.adminEmails)db.prepare('INSERT INTO admin_emails VALUES(?)').run(e)
    for(const o of b.orders)db.prepare('INSERT INTO orders(id,info,cv) VALUES(?,?,?)').run(o.id,JSON.stringify({...o.info,expires:expiries.get(o.id)}),o.cv?JSON.stringify(o.cv):null)
    for(const t of b.team)db.prepare('INSERT INTO team VALUES(?,?,?,?)').run(t.login,t.name,t.secret,t.active)
    for(const p of b.profiles)db.prepare('INSERT INTO team_profile VALUES(?,?,?)').run(p.login,p.email,p.last_seen)
    db.prepare('INSERT INTO settings VALUES(1,?)').run(JSON.stringify(b.settings))
    for(const u of b.usage)db.prepare('INSERT INTO ai_usage VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?)').run(u.at,u.cv,u.provider,u.model,u.task,u.fallback,u.outcome,u.input,u.cached,u.output,u.cost)
    for(const p of b.photos)db.prepare('INSERT INTO photos(hash,data) VALUES(?,?)').run(p.hash,p.data)
    for(const s of b.snapshots)db.prepare('INSERT INTO snapshots(id,order_id,at,actor,label,photo,cv) VALUES(?,?,?,?,?,?,?)').run(s.id,s.order_id,s.at,s.actor,s.label,s.photo,JSON.stringify(s.cv))
    for(const u of retained)insertUpload(u.id,u.expires,u.kind,Buffer.from(u.source,'base64'))
    db.prepare("DELETE FROM sessions WHERE login!='admin'").run()
    db.prepare("DELETE FROM oauth_tokens WHERE login!='admin'").run()
    db.prepare("DELETE FROM oauth_codes WHERE login!='admin'").run()
    return restoreSummary(b)
  })
}
// CV drafts prepared by an AI assistant (MCP prepare_cv). Kept 24 hours; listed to the
// person who made them (admins see all), and openable by anyone holding the code.
const DRAFT_LIFE=86400000
function submitDraft(data,owner){
  const body=JSON.stringify(documentSchema.parse({...blank(),...z.object(fields).parse(data)}))
  const code=randomBytes(8).toString('hex')
  db.prepare('INSERT INTO drafts VALUES(?,?,?,?,?)').run(code,owner||'',Date.now(),Date.now()+DRAFT_LIFE,body)
  return code
}
function openDraft(code){
  if(!/^[a-f0-9]{16}$/.test(String(code)))return null
  return db.prepare('SELECT body FROM drafts WHERE code=? AND expires>?').get(code,Date.now())?.body||null
}

function handle(path,data,user,req,send){
  const json=obj=>send(200,JSON.stringify(obj),'application/json')
  const deny=()=>send(403,'Access denied.')
  const conflict=()=>send(409,'This order changed. Refresh before continuing. Save a local copy of any CV edits first.')
  const admin=user==='admin'
  if(path==='/api/drafts'||path==='/api/import'){
    if(!user)return deny()
    if(path==='/api/import'){
      const body=openDraft(String(data.code||'').trim().toLowerCase())
      return body?send(200,body,'application/json'):send(400,'Invalid or expired review code.')
    }
    if(data.action==='dismiss'){
      db.prepare('DELETE FROM drafts WHERE code=? AND (owner=? OR ?)').run(String(data.code),user,admin?1:0)
      return json({ok:true})
    }
    const rows=db.prepare("SELECT code,owner,created,json_extract(body,'$.name') name,json_extract(body,'$.role') role,json_extract(body,'$.design') design FROM drafts WHERE expires>? AND (owner=? OR ?) ORDER BY created DESC LIMIT 30").all(Date.now(),user,admin?1:0)
    return json({drafts:rows})
  }
  if(path==='/api/request'){
    if(Date.now()>=reset){rates.clear();reset=Date.now()+600000}
    const ip=req.socket.remoteAddress
    const count=rates.get(ip)||0
    if(count>=30)return send(429,'Too many requests. Please try again later.')
    rates.set(ip,count+1)
    const prefs=settings()
    const entry=enquiry.parse(data)
    if(!prefs.requests||!prefs.visible.includes(entry.design))return send(400,'This design is unavailable. Please refresh.')
    if(!data.upload)return json({id:create(entry,'Gallery','Customer')})
    if(!prefs.uploads||data.consent!==true)return send(400,'CV uploads unavailable. Refresh and try again.')
    const kind=z.enum(uploadKinds).parse(data.upload.kind)
    const bytes=Buffer.from(z.string().parse(data.upload.source),'base64')
    const valid=kind==='pdf'?bytes.subarray(0,5).toString()==='%PDF-':kind==='docx'?bytes.subarray(0,2).toString()==='PK':
      kind==='txt'?!bytes.includes(0):kind==='png'?bytes.subarray(1,4).toString()==='PNG':bytes[0]===255&&bytes[1]===216
    if(!valid||!bytes.length||bytes.length>5242880)return send(400,'Invalid CV. Use a supported file up to 5 MB.')
    const expires=Date.now()+7*86400000
    return transaction(()=>{
      const id=create({...entry,expires},'Gallery','Customer')
      insertUpload(id,expires,kind,bytes)
      return json({id})
    })
  }
  if(!admin&&(!user||user==='staff'))return deny()
  if(path==='/api/orders'){
    const rows=admin?db.prepare('SELECT id,info FROM orders ORDER BY id DESC').all():
      db.prepare("SELECT id,info FROM orders WHERE json_extract(info,'$.owner')=? AND json_extract(info,'$.archived')=0 ORDER BY id DESC").all(user)
    const team=db.prepare('SELECT t.login,t.name,t.active,p.email,p.last_seen lastSeen FROM team t LEFT JOIN team_profile p USING(login) ORDER BY t.name').all()
    return json({user,local,orders:rows.map(unpack),team:admin?team:team.filter(t=>t.login===user),settings:admin?settings():undefined,
      adminEmails:admin?db.prepare('SELECT email FROM admin_emails ORDER BY email').all().map(r=>r.email):undefined})
  }
  if(path==='/api/settings'&&admin){
    const prefs=z.object({phone:z.union([phone,z.literal('')]),visible:z.array(z.enum(designs)).min(1).max(10),requests:z.boolean(),uploads:z.boolean().default(false)}).parse(data)
    db.prepare('INSERT OR REPLACE INTO settings VALUES(1,?)').run(JSON.stringify(prefs))
    return json(prefs)
  }
  // Admin-only: team accounts, staff emails, admin emails, settings and backups.
  if(!admin&&['/api/team','/api/access','/api/settings','/api/backup','/api/restore'].includes(path))return deny()
  if(path==='/api/access'&&admin){
    const emails=z.array(z.email().max(200)).max(20).parse((data.emails||[]).map(e=>String(e).trim().toLowerCase()).filter(Boolean))
    transaction(()=>{
      db.prepare('DELETE FROM admin_emails').run()
      for(const e of new Set(emails))db.prepare('INSERT INTO admin_emails VALUES(?)').run(e)
    })
    return json({emails:[...new Set(emails)]})
  }
  if((path==='/api/backup'||path==='/api/restore')&&admin){
    try{
      if(path==='/api/backup')return json(backup())
      const b=parseBackup(data.backup)
      if(data.action==='preview'){
        checkErased(b)
        return json(restoreSummary(b))
      }
      if(data.confirm!=='RESTORE'||!photoRef.safeParse(data.expectedFingerprint).success)return send(400,'Confirmation and a fresh safety backup are required.')
      return json(restore(b,data.expectedFingerprint))
    }catch(err){
      if(err.backupStatus)return send(err.backupStatus,err.message)
      throw err
    }
  }
  if(path==='/api/team'&&admin){
    const login=z.string().regex(/^[a-z][a-z0-9_-]{2,29}$/).parse(data.login)
    if(['admin','staff'].includes(login))return send(400,'Choose another username.')
    const found=db.prepare('SELECT login FROM team WHERE login=?').get(login)
    const email=z.union([z.literal(''),z.email().max(200)]).default('').parse((data.email||'').trim().toLowerCase())
    const setEmail=()=>{
      if(email&&db.prepare('SELECT login FROM team_profile WHERE email=? AND login<>?').get(email,login))return false
      db.prepare('INSERT INTO team_profile(login,email) VALUES(?,?) ON CONFLICT(login) DO UPDATE SET email=excluded.email').run(login,email||null)
      return true
    }
    if(['toggle','reset','delete'].includes(data.action)&&found){
      db.prepare('DELETE FROM sessions WHERE login=?').run(login)
      db.prepare('DELETE FROM oauth_tokens WHERE login=?').run(login)
    }
    if(data.action==='toggle'&&found){
      db.prepare('UPDATE team SET active=1-active WHERE login=?').run(login)
      return json({})
    }
    if(data.action==='edit'&&found){
      const name=z.string().trim().min(1).max(80).parse(data.name)
      return transaction(()=>{
        if(!setEmail())return send(400,'Another team member already uses this email.')
        db.prepare('UPDATE team SET name=? WHERE login=?').run(name,login)
        return json({})
      })
    }
    if(data.action==='delete'&&found){
      const open=db.prepare("SELECT COUNT(*) n FROM orders WHERE json_extract(info,'$.owner')=? AND json_extract(info,'$.archived')=0 AND json_extract(info,'$.status') NOT IN ('Delivered','Cancelled')").get(login).n
      if(open)return send(400,'Reassign this person’s '+open+' open order'+(open===1?'':'s')+' first.')
      transaction(()=>{
        db.prepare('DELETE FROM team WHERE login=?').run(login)
        db.prepare('DELETE FROM team_profile WHERE login=?').run(login)
      })
      return json({})
    }
    const password=randomBytes(18).toString('base64url')
    const secret=hash(login+':'+password).toString('hex')
    if(data.action==='reset'&&found)db.prepare('UPDATE team SET secret=? WHERE login=?').run(secret,login)
    else if(data.action==='add'&&!found){
      const name=z.string().trim().min(1).max(80).parse(data.name)
      const added=transaction(()=>{
        if(!setEmail())return false
        db.prepare('INSERT INTO team VALUES(?,?,?,1)').run(login,name,secret)
        return true
      })
      if(!added)return send(400,'Another team member already uses this email.')
    }else return send(400,'Username unavailable.')
    return json({password})
  }
  if(path==='/api/order'&&admin&&!data.id){
    const fields=order.parse(data)
    if(fields.owner&&!db.prepare('SELECT login FROM team WHERE login=? AND active=1').get(fields.owner))return send(400,'Select an active team member.')
    return json({id:create(fields,'Manual',user)})
  }
  const id=z.number().int().positive().parse(data.id)
  const row=db.prepare('SELECT id,info FROM orders WHERE id=?').get(id)
  if(!row)return send(404,'Order unavailable.')
  const old=unpack(row)
  if(!admin&&(old.owner!==user||old.archived))return deny()
  if(path==='/api/order'&&data.action==='erase'){
    if(!admin)return deny()
    if(data.confirm!=='ERASE '+id)return send(400,'Confirm this exact order number.')
    if(data.version!==old.version||data.cvRev!==(old.cvRev||0))return conflict()
    return transaction(()=>{
      if(!db.prepare('DELETE FROM orders WHERE id=? AND info=?').run(id,row.info).changes)return conflict()
      db.prepare('INSERT OR IGNORE INTO erased_orders(id,created) VALUES(?,?)').run(id,old.created)
      db.prepare('DELETE FROM snapshots WHERE order_id=?').run(id)
      db.prepare('DELETE FROM photos WHERE NOT EXISTS(SELECT 1 FROM snapshots WHERE photo=photos.hash)').run()
      db.prepare('DELETE FROM pieces WHERE id=?').run(id)
      db.prepare('DELETE FROM uploads WHERE id=?').run(id)
      db.prepare('DELETE FROM ai_usage WHERE cv=?').run('#'+id)
      return json({id,erased:true})
    })
  }
  if(path==='/api/job'){
    const cv=JSON.parse(db.prepare('SELECT cv FROM orders WHERE id=?').get(id).cv)
    return json({order:{...old,cvRev:old.cvRev||0},cv,user})
  }
  if(path==='/api/cv-versions'){
    const list=db.prepare("SELECT id,at,actor,label,json_extract(cv,'$.name') name,json_extract(cv,'$.design') design FROM snapshots WHERE order_id=? ORDER BY id DESC").all(id)
    return json({versions:list})
  }
  if(path==='/api/cv-version'){
    const row=db.prepare('SELECT photo,cv FROM snapshots WHERE id=? AND order_id=?').get(z.number().int().positive().parse(data.snapshot),id)
    return row?json(restoreSnapshot(row)):send(404,'Version unavailable.')
  }
  const now=Date.now()
  if(path==='/api/save-cv'){
    // CV saves use their own revision so autosave does not clash with order edits in the admin drawer.
    if(data.cvRev!==(old.cvRev||0))return conflict()
    if(!admin&&['Delivered','Cancelled'].includes(old.status))return deny()
    const cv=documentSchema.parse(data.cv)
    if(Buffer.byteLength(JSON.stringify(cv))>1980000)return send(413,'CV is too large. Shorten the text or remove the portrait.')
    const auto=data.auto===true
    const info={...old,saved:now,cvRev:(old.cvRev||0)+1}
    const metadata=info.design!==cv.design||['New','Awaiting details'].includes(info.status)
    info.design=cv.design
    if(['New','Awaiting details'].includes(info.status))info.status='In progress'
    if(metadata)Object.assign(info,{version:old.version+1,updated:now})
    const latest=old.history[0]
    if(auto&&latest?.event==='CV autosaved'&&latest.actor===user)info.history=[{...latest,at:now},...old.history.slice(1)]
    else info.history=[{actor:user,event:auto?'CV autosaved':'CV saved · '+cv.design,at:now},...old.history].slice(0,100)
    return transaction(()=>{
      const result=db.prepare('UPDATE orders SET info=?,cv=? WHERE id=? AND info=?').run(JSON.stringify(info),JSON.stringify(cv),id,row.info)
      if(!result.changes)return conflict()
      const last=db.prepare('SELECT at FROM snapshots WHERE order_id=? ORDER BY id DESC LIMIT 1').get(id)
      if(!auto||!last||now-last.at>=SNAPSHOT_GAP)snapshot(id,cv,user,auto?'Autosave':'Saved',now)
      return json({id,version:info.version,cvRev:info.cvRev})
    })
  }
  if(data.version!==old.version)return conflict()
  const info={...old,updated:now,version:old.version+1}
  let event
  if(path==='/api/remove-source'&&admin){
    db.prepare('DELETE FROM pieces WHERE id=?').run(id)
    db.prepare('DELETE FROM uploads WHERE id=?').run(id)
    delete info.expires
    event='Original CV removed'
  }else if(path==='/api/order'){
    const fields=order.parse(data)
    if(!admin){
      if(!['New','Awaiting details','In progress','Review'].includes(fields.status)||['Delivered','Cancelled'].includes(old.status))return deny()
      Object.assign(info,{notes:fields.notes,status:fields.status})
    }else{
      if(fields.owner&&fields.owner!==old.owner&&!db.prepare('SELECT login FROM team WHERE login=? AND active=1').get(fields.owner))return send(400,'Select an active team member.')
      Object.assign(info,fields)
    }
    event=Object.keys(fields).filter(k=>old[k]!==info[k]).map(k=>{
      if(k==='archived')return info.archived?'Archived':'Restored'
      if(['name','phone','notes'].includes(k))return k+' updated'
      return k+' → '+(info[k]||'None')
    }).join(' · ')||'Order saved'
  }else return deny()
  if(!admin&&['Delivered','Cancelled'].includes(old.status))return deny()
  info.history=[{actor:user,event,at:now},...old.history].slice(0,100)
  const result=db.prepare('UPDATE orders SET info=? WHERE id=? AND info=?').run(JSON.stringify(info),id,row.info)
  if(!result.changes)return conflict()
  return json({id,version:info.version})
}


db.exec(`CREATE TABLE IF NOT EXISTS ai_usage(
 id INTEGER PRIMARY KEY, at INTEGER, cv TEXT, provider TEXT, model TEXT, task TEXT, fallback INTEGER,
 outcome TEXT, input INTEGER, cached INTEGER, output INTEGER, cost REAL
)`)
function usageKey(data,user){
  const id=data.orderSource||data.orderId
  if(!id)return 'Draft '+z.string().uuid().parse(data.draftId||randomUUID())
  const row=db.prepare('SELECT id,info FROM orders WHERE id=?').get(z.number().int().positive().parse(id))
  if(!row||user==='staff')return
  const item=unpack(row)
  if(user==='admin'||(item.owner===user&&!item.archived&&!['Delivered','Cancelled'].includes(item.status)))return '#'+id
}
function recordUsage({cv,provider,model,task,fallback,outcome,input,cached,output,cost}){
  if(typeof cv==='string'&&cv.startsWith('#')&&!db.prepare('SELECT 1 FROM orders WHERE id=?').get(Number(cv.slice(1))))return
  db.prepare('INSERT INTO ai_usage VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?)')
    .run(Date.now(),cv,provider,model,task,Number(fallback),outcome,input,cached,output,cost)
}
function usageReport(){
  const totals=`COUNT(*) attempts, SUM(fallback) retries, SUM(outcome!='ok') failures,
    COALESCE(SUM(input),0) input,COALESCE(SUM(output),0) output,
    COALESCE(SUM(cost),0) cost,COUNT(*)-COUNT(cost) missing, MAX(at) last`
  return {
    total:db.prepare('SELECT '+totals+' FROM ai_usage').get(),
    cvs:db.prepare('SELECT cv,'+totals+' FROM ai_usage GROUP BY cv ORDER BY last DESC').all(),
    models:db.prepare('SELECT provider,model,task,'+totals+' FROM ai_usage GROUP BY provider,model,task ORDER BY last DESC').all()
  }
}

return {submitDraft,openDraft,identify,local,sourceFor,settings,handle,purge,usageKey,recordUsage,usageReport,backup,signIn,createSession,endSession,cookie,googleUser,oauth}
}
