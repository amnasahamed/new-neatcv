import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
const local=process.argv.includes('--local')
const path=local?'.dev.vars':'cloudflare.secrets.json'
const secrets={ADMIN_PASSWORD:randomBytes(24).toString('hex'),DATA_KEY:randomBytes(32).toString('hex')}
const contents=local?Object.entries(secrets).map(([k,v])=>k+'='+v).join('\n'):JSON.stringify(secrets,null,2)
try{
  writeFileSync(path,contents+'\n',{flag:'wx',mode:0o600})
  console.log('Created '+path+'. Store a private backup and keep it out of source control.')
}catch(e){
  if(e.code!=='EEXIST')throw e
  console.log(path+' already exists. No secrets were changed.')
}
