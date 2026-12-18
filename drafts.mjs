import {z} from 'zod'
import {randomBytes} from 'node:crypto'
import {mkdir,writeFile,readFile,readdir,stat,unlink} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {designs,blank} from './studio/render.js'

import {fields,documentSchema} from './schema.mjs'
export {fields,documentSchema}
const folder=process.env.NEATCV_INBOX||join(homedir(),'.neatcv-inbox')
const lifetime=24*60*60*1000
const valid=/^[a-f0-9]{16}$/
export async function cleanup(){
  await mkdir(folder,{recursive:true,mode:0o700})
  for(const id of await readdir(folder)){
    if(!valid.test(id))continue
    const path=join(folder,id)
    const info=await stat(path).catch(()=>null)
    if(info&&Date.now()-info.mtimeMs>=lifetime)await unlink(path).catch(()=>{})
  }
}
export async function submit(data){
  if(process.env.NEATCV_URL){
    const url=new URL(process.env.NEATCV_URL)
    if(url.protocol!=='https:'||!process.env.NEATCV_AUTH)throw Error('Configure HTTPS and NEATCV_AUTH for hosted drafts.')
    const response=await fetch(new URL('/api/submit',url),{method:'POST',redirect:'error',
      headers:{'Content-Type':'application/json','X-NeatCV':'studio',Authorization:'Basic '+Buffer.from(process.env.NEATCV_AUTH).toString('base64')},
      body:JSON.stringify(z.object(fields).parse(data))})
    if(!response.ok)throw Error('Hosted draft submission failed ('+response.status+')')
    return (await response.json()).code
  }
  await cleanup()
  const id=randomBytes(8).toString('hex')
  const draft=documentSchema.parse({...blank(),...z.object(fields).parse(data)})
  await writeFile(join(folder,id),JSON.stringify(draft),{mode:0o600,flag:'wx'})
  return id
}
export async function retrieve(id){
  if(!valid.test(id))throw Error('Invalid code')
  const path=join(folder,id)
  if(Date.now()-(await stat(path)).mtimeMs>=lifetime)throw Error('Expired')
  return documentSchema.parse(JSON.parse(await readFile(path,'utf8')))
}
