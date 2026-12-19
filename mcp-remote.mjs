import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import {z} from 'zod'
import {designs} from './studio/render.js'
import {fields} from './schema.mjs'

// Remote MCP connector. Every tool goes through the studio's own order handler,
// so a staff member's connector sees and changes only what they can in the web app.
const STATUSES=['New','Awaiting details','In progress','Review','Delivered','Cancelled']
const PAYMENTS=['Pending','Paid','Refunded','Waived']
const FORMAT='Each section has a title and multiline text. Start a line with "# " for a subheading, "@ " for dates and "- " for a bullet.'

export function buildServer({call,user,submitDraft,origin}){
  const admin=user==='admin'
  const server=new McpServer({name:'neatcv',version:'2.0.0'},{instructions:
    'NeatCV studio: CV orders and CV documents. Signed in as '+(admin?'an admin':'staff member "'+user+'"')+'. '+
    'Use only facts the customer supplied; never invent qualifications, employers, dates or results. Saved CVs keep a version history that staff can restore in the editor.'})
  // Objects also go out as structuredContent, which ChatGPT and newer clients read directly.
  const text=value=>typeof value==='string'?{content:[{type:'text',text:value}]}:
    {content:[{type:'text',text:JSON.stringify(value,null,2)}],structuredContent:Array.isArray(value)?{items:value}:value}
  const fail=message=>({content:[{type:'text',text:message}],isError:true})
  async function api(path,data){
    const {status,body}=await call(path,data)
    if(status===200)return {ok:true,data:JSON.parse(body)}
    const message=status===409?'This order changed since it was read. Read it again, then retry.':status===403||status===401?'Not allowed for this account.':status===404?'Order not found or not available to this account.':String(body||'Request failed')
    return {ok:false,message}
  }
  const summary=o=>({id:o.id,customer:o.name,phone:o.phone,design:o.design,status:o.status,assignedTo:o.owner||null,due:o.due||null,
    payment:admin?o.payment:undefined,source:o.source,archived:o.archived,cvSaved:!!o.saved,updated:new Date(o.updated).toISOString(),
    attachedCvUntil:o.expires?new Date(o.expires).toISOString():undefined})
  const plainCv=(cv,order)=>cv?{design:cv.design,name:cv.name,role:cv.role,contact:cv.contact,sections:cv.sections,hasPhoto:!!cv.photo,
    photoFreeVersion:cv.portal,textSize:cv.size,spacing:cv.spacing,compactMode:cv.compactMode??'manual',pageLimit:cv.pageLimit??1,cvRevision:order.cvRev||0}:null
  const editor=id=>origin+'/create?order='+id
  const read={readOnlyHint:true,destructiveHint:false,openWorldHint:false}

  server.registerTool('list_designs',{title:'List CV designs',description:'List the NeatCV CV designs and whether each has a portrait.',annotations:read},
    async()=>text(designs.map((d,i)=>({design:d,photo:i<5?'photo-free':'portrait, with a photo-free version'}))))

  server.registerTool('list_orders',{title:'List orders',annotations:read,
    description:admin?'List CV orders, newest first. Filter by status, assignee or search text (name, phone or order number).':'List the CV orders assigned to you, newest first.',
    inputSchema:{status:z.enum(STATUSES).optional(),search:z.string().max(100).optional().describe('Name, phone or order number'),
      assignedTo:z.string().max(50).optional().describe('Staff username, or "unassigned"'),includeArchived:z.boolean().default(false),
      limit:z.number().int().min(1).max(100).default(25)}},
    async({status,search,assignedTo,includeArchived,limit})=>{
      const r=await api('/api/orders')
      if(!r.ok)return fail(r.message)
      const term=(search||'').toLowerCase().replace(/^#/,'')
      const rows=r.data.orders.filter(o=>(includeArchived||!o.archived)&&(!status||o.status===status)&&
        (!assignedTo||(assignedTo==='unassigned'?!o.owner:o.owner===assignedTo))&&
        (!term||String(o.id)===term||(o.name+' '+o.phone).toLowerCase().includes(term)))
      return text({total:rows.length,orders:rows.slice(0,limit).map(summary)})
    })

  server.registerTool('get_order',{title:'Get order',annotations:read,
    description:'Get one order: customer, status, notes, recent activity and the saved CV text (portrait omitted).',
    inputSchema:{id:z.number().int().positive()}},
    async({id})=>{
      const r=await api('/api/job',{id})
      if(!r.ok)return fail(r.message)
      const o=r.data.order
      return text({...summary(o),notes:o.notes,activity:o.history.slice(0,15).map(h=>({at:new Date(h.at).toISOString(),by:h.actor,event:h.event})),
        cv:plainCv(r.data.cv,o),editorLink:editor(id)})
    })

  // Standard search/fetch pair (the shape ChatGPT deep research and company knowledge use).
  server.registerTool('search',{title:'Search orders',annotations:read,
    description:'Search CV orders by customer name, phone or order number. Returns ids to pass to fetch.',
    inputSchema:{query:z.string().max(200).describe('Name, phone or order number')}},
    async({query})=>{
      const r=await api('/api/orders')
      if(!r.ok)return fail(r.message)
      const words=String(query).toLowerCase().replace(/#/g,'').split(/\s+/).filter(Boolean)
      const rows=r.data.orders.filter(o=>!o.archived||words.length).filter(o=>words.every(w=>String(o.id)===w||(o.name+' '+o.phone+' '+o.design+' '+o.status).toLowerCase().includes(w)))
      return text({results:rows.slice(0,20).map(o=>({id:'order-'+o.id,title:'#'+o.id+' '+o.name+' · '+o.status,url:editor(o.id)}))})
    })
  server.registerTool('fetch',{title:'Fetch order',annotations:read,
    description:'Fetch the full text of an order and its CV by id from search (for example "order-12").',
    inputSchema:{id:z.string().max(40)}},
    async({id})=>{
      const n=Number(String(id).replace(/^order-/,''))
      if(!Number.isInteger(n)||n<1)return fail('Unknown id. Use an id from search.')
      const r=await api('/api/job',{id:n})
      if(!r.ok)return fail(r.message)
      const o=r.data.order,cv=r.data.cv
      const body=['Order #'+n+' · '+o.name+' · '+o.phone,'Status: '+o.status+(o.owner?' · Assigned to '+o.owner:'')+(o.due?' · Due '+o.due:''),
        o.notes?'Notes: '+o.notes:'',cv?['','CV ('+cv.design+')',cv.name,cv.role,cv.contact,...cv.sections.map(x=>'\n'+x.title+'\n'+x.text)].join('\n'):'No CV saved yet.'].filter(Boolean).join('\n')
      return text({id:'order-'+n,title:'#'+n+' '+o.name,text:body,url:editor(n),metadata:{status:o.status,design:o.design,assignedTo:o.owner||null}})
    })

  if(admin)server.registerTool('list_team',{title:'List team',annotations:read,description:'List staff accounts with their open order counts.'},
    async()=>{
      const r=await api('/api/orders')
      if(!r.ok)return fail(r.message)
      return text(r.data.team.map(t=>({username:t.login,name:t.name,email:t.email||null,active:!!t.active,
        openOrders:r.data.orders.filter(o=>o.owner===t.login&&!o.archived&&!['Delivered','Cancelled'].includes(o.status)).length})))
    })

  server.registerTool('save_order_cv',{title:'Save CV to order',
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    description:'Write the CV for an order. Replaces name, role, contact and all sections; keeps the portrait and layout. '+FORMAT+
      ' The previous version stays in the editor\'s History. Read the order first and pass its cvRevision.',
    inputSchema:{id:z.number().int().positive(),cvRevision:z.number().int().min(0).describe('cvRevision from get_order'),
      design:z.enum(designs).optional(),name:fields.name.trim().min(1),role:fields.role,contact:fields.contact,sections:fields.sections}},
    async({id,cvRevision,design,name,role,contact,sections})=>{
      const job=await api('/api/job',{id})
      if(!job.ok)return fail(job.message)
      const order=job.data.order
      if(cvRevision!==(order.cvRev||0))return fail('The CV changed since it was read (now revision '+(order.cvRev||0)+'). Read it again, then retry.')
      const current=job.data.cv||{photo:'',portal:false,spacing:5,size:10.5}
      const normalize=section=>section.title.trim().toLowerCase()
      const revised=sections.map((section,i)=>{
        if(section.columns!==undefined)return section
        const same=current.sections?.[i]
        const matches=current.sections?.filter(s=>normalize(s)===normalize(section))||[]
        const previous=same&&normalize(same)===normalize(section)?same:matches.length===1?matches[0]:null
        return previous?.columns?{...section,columns:previous.columns}:section
      })
      const cv={design:design||current.design||order.design,name,role,contact,sections:revised,photo:current.photo||'',portal:!!current.portal,
        spacing:current.spacing??5,size:current.size??10.5,compactMode:current.compactMode??'manual',pageLimit:current.pageLimit??1,...(current.draftId?{draftId:current.draftId}:{})}
      const r=await api('/api/save-cv',{id,cvRev:cvRevision,cv})
      if(!r.ok)return fail(r.message)
      return text({saved:true,id,cvRevision:r.data.cvRev,editorLink:editor(id),note:'Open the editor link to check the page fits and export the PDF.'})
    })

  server.registerTool('update_order',{title:'Update order',
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    description:admin?'Change an order\'s status, notes, assignee, due date, payment status or archive flag. Only the fields you pass change.':
      'Change the status or internal notes of an order assigned to you. Only the fields you pass change.',
    inputSchema:{id:z.number().int().positive(),status:z.enum(STATUSES).optional(),notes:z.string().max(5000).optional(),
      ...(admin?{assignedTo:z.string().max(50).optional().describe('Staff username, or "" to unassign'),
        due:z.union([z.literal(''),z.iso.date()]).optional(),payment:z.enum(PAYMENTS).optional(),archived:z.boolean().optional()}:{})}},
    async({id,assignedTo,...changes})=>{
      const job=await api('/api/job',{id})
      if(!job.ok)return fail(job.message)
      const o=job.data.order
      const next={id,version:o.version,name:o.name,phone:o.phone,design:o.design,status:o.status,owner:o.owner,due:o.due,notes:o.notes,payment:o.payment,archived:o.archived}
      for(const [k,v] of Object.entries(changes))if(v!==undefined)next[k]=v
      if(assignedTo!==undefined)next.owner=assignedTo
      const r=await api('/api/order',next)
      if(!r.ok)return fail(r.message)
      return text({updated:true,id,status:next.status})
    })

  if(admin)server.registerTool('create_order',{title:'Create order',
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    description:'Create a new order, for example from a WhatsApp enquiry.',
    inputSchema:{customer:z.string().trim().min(1).max(100),phone:z.string().trim().regex(/^\+?[0-9]{7,15}$/).describe('With country code, digits only, e.g. +919876543210'),
      design:z.enum(designs),notes:z.string().max(5000).default(''),assignedTo:z.string().max(50).default(''),due:z.union([z.literal(''),z.iso.date()]).default('')}},
    async({customer,phone,design,notes,assignedTo,due})=>{
      const r=await api('/api/order',{name:customer,phone,design,status:'New',owner:assignedTo,due,notes,payment:'Pending',archived:false})
      if(!r.ok)return fail(r.message)
      return text({created:true,id:r.data.id,editorLink:editor(r.data.id)})
    })

  server.registerTool('prepare_cv',{title:'Prepare a CV draft',
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    description:'Create a standalone CV draft (not tied to an order) for staff to review in the NeatCV editor. It appears straight away under "From AI" in the studio for the signed-in person, and the returned link opens it in one tap. Valid 24 hours. To fill an existing order instead, use save_order_cv. '+FORMAT,
    inputSchema:{...fields,name:fields.name.trim().min(1)}},
    async data=>{
      const code=await submitDraft(data)
      return text('Draft ready for review: '+origin+'/create?draft='+code+'\nShare this link with the user: it opens the draft in the NeatCV editor. It is also listed under "From AI" in the studio for 24 hours.')
    })
  return server
}

// Stateless Streamable HTTP: a fresh server and transport for every request.
export async function handleMcp(request,context){
  const server=buildServer(context)
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
  await server.connect(transport)
  return transport.handleRequest(request)
}
