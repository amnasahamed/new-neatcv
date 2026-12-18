import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {createOrders} from './order-core.mjs'
const dir=process.env.NEATCV_DATA||join(homedir(),'.neatcv-data')
mkdirSync(dir,{recursive:true,mode:0o700})
const db=new DatabaseSync(join(dir,'orders.sqlite'))
db.exec('PRAGMA busy_timeout=5000')
function transaction(fn){
  db.exec('BEGIN IMMEDIATE')
  try{const result=fn();db.exec('COMMIT');return result}
  catch(error){db.exec('ROLLBACK');throw error}
}
export const core=createOrders(db,process.env,transaction)
export const {identify,local,sourceFor,settings,handle,purge,usageKey,recordUsage,usageReport}=core
export {dir as dataDir}
setInterval(purge,3600000).unref()
