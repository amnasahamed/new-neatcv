import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {FAQ,DESCRIPTION} from '../seo.mjs'

test('gallery metadata, structured data, robots and sitemap',{timeout:20000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'neat-seo-'))
 const env={...process.env,NEATCV_DATA:dir,NEATCV_INBOX:dir,ADMIN_PASSWORD:'1234',PORT:'39875'}
 const server=spawn(process.execPath,['server.mjs'],{env,stdio:['ignore','pipe','inherit']})
 t.after(async()=>{server.kill('SIGKILL');await rm(dir,{recursive:true,force:true})})
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',reject)})
 const url='http://127.0.0.1:'+env.PORT
 const res=await fetch(url+'/')
 assert.equal(res.headers.get('x-robots-tag'),null)
 const page=await res.text()
 assert.ok(!page.includes('<!--SEO-->'))
 assert.ok(page.includes('<meta name="description" content="'+DESCRIPTION+'">'))
 assert.ok(page.includes('<link rel="canonical" href="'+url+'/">'))
 assert.ok(page.includes('<meta property="og:image" content="'+url+'/og-image.jpg">'))
 const ld=JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])
 const types=ld['@graph'].map(n=>n['@type'])
 assert.deepEqual(types,['Organization','WebSite','Service','FAQPage'])
 assert.equal(ld['@graph'][2].hasOfferCatalog.itemListElement.length,10)
 // Every FAQ answer in structured data must be visible on the page.
 for(const [q,a] of FAQ){
   assert.ok(page.includes('<summary>'+q.replace(/'/g,'&#x27;')+'</summary>')||page.includes('<summary>'+q+'</summary>'),q)
   assert.ok(page.includes(a.replace(/'/g,'&#x27;'))||page.includes(a),a)
 }
 assert.equal((await page.match(/<h1/g)).length,1)
 const robots=await (await fetch(url+'/robots.txt')).text()
 assert.match(robots,/Disallow: \/admin/)
 assert.match(robots,new RegExp('Sitemap: '+url+'/sitemap.xml'))
 assert.match(await (await fetch(url+'/sitemap.xml')).text(),new RegExp('<loc>'+url+'/</loc>'))
 const image=await fetch(url+'/og-image.jpg')
 assert.equal(image.headers.get('content-type'),'image/jpeg')
 assert.ok((await image.arrayBuffer()).byteLength>10000)
 assert.match(await (await fetch(url+'/favicon.svg')).text(),/<svg/)
 assert.match(page,/href="\/privacy">Privacy Policy/)
 assert.match(page,/href="\/terms">Terms of Service/)
 for(const [path,title] of [['/privacy','Privacy Policy'],['/terms','Terms of Service']]){
   const legal=await fetch(url+path)
   assert.equal(legal.status,200)
   assert.equal(legal.headers.get('x-robots-tag'),null)
   assert.match(await legal.text(),new RegExp('<h1>'+title+'</h1>'))
 }
 assert.match(await (await fetch(url+'/sitemap.xml')).text(),/\/privacy<\/loc>/)
 for(const path of ['/login','/admin','/create']){
   assert.equal((await fetch(url+path,{redirect:'manual'})).headers.get('x-robots-tag'),'noindex, nofollow',path)
 }
})
