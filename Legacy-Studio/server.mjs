import http from 'node:http'
import {readFileSync} from 'node:fs'
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
import {writeFileSync} from 'node:fs'
process.chdir(import.meta.dirname)
const read=f=>readFileSync(f,'utf8')
if(process.argv.includes('--setup')){
let accounts={},list=[]
for(let i=1;i<=4;i++){let user='staff'+i,password=randomBytes(15).toString('base64url'),salt=randomBytes(16).toString('hex');accounts[user]=[salt,scryptSync(password,salt,32).toString('hex')];list.push([user,password])}
writeFileSync('private.json',JSON.stringify(accounts),{mode:0o600,flag:'wx'});console.table(list);process.exit()
}
const numbers=(process.env.WHATSAPP||'').split(',').map(s=>s.trim()).filter(Boolean)
if(numbers.some(n=>!/^91[6-9]\d{9}$/.test(n)))throw Error('Use Indian numbers with 91 prefix')
const render=file=>read('base').replace('/*DATA*/',()=>read('data.js')).replace('/*SCRIPT*/',()=>read(file).replace('/*NUMBERS*/[]',JSON.stringify(numbers)))
const shop=render('shop.js'),editor=render('editor.js')
if(process.argv.includes('--build')){writeFileSync('NeatCV.html',shop);writeFileSync('Studio.html',editor);process.exit()}
const users=JSON.parse(read('private.json'))
http.createServer((req,res)=>{
res.setHeader('Content-Type','text/html;charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY')
if(req.url==='/')return res.end(shop)
if(req.url!='/staff'){res.writeHead(404);return res.end()}
const [u,p]=Buffer.from((req.headers.authorization||'').slice(6),'base64').toString().split(':')
if(p&&Object.hasOwn(users,u)&&timingSafeEqual(scryptSync(p,users[u][0],32),Buffer.from(users[u][1],'hex')))return res.end(editor)
res.writeHead(401,{'WWW-Authenticate':'Basic realm="NeatCV"'});res.end('Staff login required')
}).listen(Number(process.env.PORT||3000),'127.0.0.1')
