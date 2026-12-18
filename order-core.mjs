import {randomUUID,randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {designs} from './studio/render.js'
import {documentSchema} from './schema.mjs'

export function createOrders(db,{STAFF_PASSWORD,ADMIN_PASSWORD},transaction){
db.exec(`

 CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, info TEXT NOT NULL, cv TEXT);
 CREATE TABLE IF NOT EXISTS uploads(id INTEGER PRIMARY KEY, expires INTEGER, kind TEXT, source BLOB);
 CREATE TABLE IF NOT EXISTS pieces(id INTEGER,part INTEGER,bytes BLOB,PRIMARY KEY(id,part));
 CREATE TABLE IF NOT EXISTS team(login TEXT PRIMARY KEY, name TEXT, secret TEXT, active INTEGER);
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, data TEXT);
`)
const purge=()=>transaction(()=>{
  const now=Date.now()
  db.prepare('DELETE FROM pieces WHERE id IN (SELECT id FROM uploads WHERE expires<=?)').run(now)
  db.prepare('DELETE FROM uploads WHERE expires<=?').run(now)
})
purge()

const hash=s=>createHash('sha256').update(s).digest()

const local=!STAFF_PASSWORD&&!ADMIN_PASSWORD
function identify(req){
  if(local)return 'admin'
  const token=Buffer.from((req.headers.authorization||'').slice(6),'base64').toString()
  const login=token.split(':')[0]
  if(login==='admin'&&ADMIN_PASSWORD&&timingSafeEqual(hash(token),hash('admin:'+ADMIN_PASSWORD)))return login
  if(login==='staff'&&STAFF_PASSWORD&&timingSafeEqual(hash(token),hash('staff:'+STAFF_PASSWORD)))return login
  const row=db.prepare('SELECT secret FROM team WHERE login=? AND active=1').get(login)
  if(row&&timingSafeEqual(hash(token),Buffer.from(row.secret,'hex')))return login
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
function handle(path,data,user,req,send){
  const json=obj=>send(200,JSON.stringify(obj),'application/json')
  const deny=()=>send(403,'Access denied.')
  const conflict=()=>send(409,'This order changed. Refresh before continuing. Save a local copy of any CV edits first.')
  const admin=user==='admin'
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
    const kind=z.enum(['pdf','docx','png','jpg','jpeg','txt']).parse(data.upload.kind)
    const bytes=Buffer.from(z.string().parse(data.upload.source),'base64')
    const valid=kind==='pdf'?bytes.subarray(0,5).toString()==='%PDF-':kind==='docx'?bytes.subarray(0,2).toString()==='PK':
      kind==='txt'?!bytes.includes(0):kind==='png'?bytes.subarray(1,4).toString()==='PNG':bytes[0]===255&&bytes[1]===216
    if(!valid||!bytes.length||bytes.length>5242880)return send(400,'Invalid CV. Use a supported file up to 5 MB.')
    const expires=Date.now()+7*86400000
    return transaction(()=>{
      const id=create({...entry,expires},'Gallery','Customer')
      db.prepare('INSERT INTO uploads VALUES(?,?,?,?)').run(id,expires,kind,bytes.subarray(0,1000000))
      for(let offset=1000000;offset<bytes.length;offset+=1000000){
        db.prepare('INSERT INTO pieces VALUES(?,?,?)').run(id,offset,bytes.subarray(offset,offset+1000000))
      }
      return json({id})
    })
  }
  if(!admin&&(!user||user==='staff'))return deny()
  if(path==='/api/orders'){
    const rows=admin?db.prepare('SELECT id,info FROM orders ORDER BY id DESC').all():
      db.prepare("SELECT id,info FROM orders WHERE json_extract(info,'$.owner')=? AND json_extract(info,'$.archived')=0 ORDER BY id DESC").all(user)
    const team=db.prepare('SELECT login,name,active FROM team ORDER BY name').all()
    return json({user,local,orders:rows.map(unpack),team:admin?team:team.filter(t=>t.login===user),settings:admin?settings():undefined})
  }
  if(path==='/api/settings'&&admin){
    const prefs=z.object({phone:z.union([phone,z.literal('')]),visible:z.array(z.enum(designs)).min(1).max(10),requests:z.boolean(),uploads:z.boolean().default(false)}).parse(data)
    db.prepare('INSERT OR REPLACE INTO settings VALUES(1,?)').run(JSON.stringify(prefs))
    return json(prefs)
  }
  if(path==='/api/team'&&admin){
    const login=z.string().regex(/^[a-z][a-z0-9_-]{2,29}$/).parse(data.login)
    if(['admin','staff'].includes(login))return send(400,'Choose another username.')
    const found=db.prepare('SELECT login FROM team WHERE login=?').get(login)
    if(data.action==='toggle'&&found){
      db.prepare('UPDATE team SET active=1-active WHERE login=?').run(login)
      return json({})
    }
    const password=randomBytes(18).toString('base64url')
    const secret=hash(login+':'+password).toString('hex')
    if(data.action==='reset'&&found)db.prepare('UPDATE team SET secret=? WHERE login=?').run(secret,login)
    else if(data.action==='add'&&!found){
      db.prepare('INSERT INTO team VALUES(?,?,?,1)').run(login,z.string().trim().min(1).max(80).parse(data.name),secret)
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
  if(path==='/api/job'){
    const cv=JSON.parse(db.prepare('SELECT cv FROM orders WHERE id=?').get(id).cv)
    return json({order:old,cv,user})
  }
  if(data.version!==old.version)return conflict()
  const now=Date.now()
  const info={...old,updated:now,version:old.version+1}
  let event
  let cv
  if(path==='/api/remove-source'&&admin){
    db.prepare('DELETE FROM pieces WHERE id=?').run(id)
    db.prepare('DELETE FROM uploads WHERE id=?').run(id)
    delete info.expires
    event='Original CV removed'
  }else if(path==='/api/save-cv'){
    cv=documentSchema.parse(data.cv)
    if(Buffer.byteLength(JSON.stringify(cv))>1980000)return send(413,'CV is too large. Shorten the text or remove the portrait.')
    info.design=cv.design
    info.saved=now
    if(['New','Awaiting details'].includes(info.status))info.status='In progress'
    event='CV saved · '+cv.design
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
  const result=db.prepare('UPDATE orders SET info=?,cv=coalesce(?,cv) WHERE id=? AND info=?').run(JSON.stringify(info),cv?JSON.stringify(cv):null,id,row.info)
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

return {identify,local,sourceFor,settings,handle,purge,usageKey,recordUsage,usageReport}
}
