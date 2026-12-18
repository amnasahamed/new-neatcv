import {readFileSync,writeFileSync,renameSync,existsSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {createAI} from './ai-core.mjs'
import {dataDir,recordUsage,usageReport,usageKey} from './orders.mjs'


const file=join(dataDir,'provider.enc')
const keyFile=join(dataDir,'provider.key')
function save(config){
  if(!existsSync(keyFile))writeFileSync(keyFile,randomBytes(32),{flag:'wx',mode:0o600})
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',readFileSync(keyFile),iv)
  const bytes=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()])
  writeFileSync(file+'.tmp',Buffer.concat([iv,cipher.getAuthTag(),bytes]),{mode:0o600})
  renameSync(file+'.tmp',file)
}
function read(){
  if(!existsSync(file))return null
  const bytes=readFileSync(file)
  const d=createDecipheriv('aes-256-gcm',readFileSync(keyFile),bytes.subarray(0,12))
  d.setAuthTag(bytes.subarray(12,28))
  return JSON.parse(Buffer.concat([d.update(bytes.subarray(28)),d.final()]))
}
export const ai=createAI({save,read,clear:()=>rmSync(file,{force:true}),recordUsage,usageKey,usageReport})
