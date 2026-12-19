import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {chromium} from 'playwright-core'
import {blank,designs,render} from '../studio/render.js'

test('text is escaped and portal layout omits portrait',()=>{
 const html=render({...blank(),name:'<script>',design:'Copper',portal:true,photo:'data:image/jpeg;base64,AAA'},'')
 assert.ok(html.includes('&lt;script&gt;')&&html.includes('class="a5"')&&!html.includes('<img'))
})
async function signIn(page,url,username,password){
 await page.goto(url+'/login')
 await page.fill('[name=username]',username)
 await page.fill('[name=password]',password)
 await Promise.all([page.waitForURL(u=>!u.pathname.startsWith('/login')),page.click('form button')])
}
test('staff, MCP, mobile review, private drafts and PDF', {timeout:90000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'neat-test-'))
 const env={...process.env,NEATCV_INBOX:dir,NEATCV_DATA:dir,STAFF_PASSWORD:'testing',PORT:'39872'}
 const server=spawn(process.execPath,['server.mjs'],{env,stdio:['ignore','pipe','inherit']})
 t.after(async()=>{server.kill('SIGKILL');await rm(dir,{recursive:true,force:true})})
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',reject)})
 const url='http://127.0.0.1:'+env.PORT
 assert.equal((await fetch(url+'/create',{redirect:'manual'})).status,303)
 assert.equal((await fetch(url)).status,200)
 const client=new Client({name:'test',version:'1'})
 await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs'],env:{NEATCV_INBOX:dir}}))
 t.after(()=>client.close())
 const tools=await client.listTools()
 assert.equal(tools.tools.length,2)
 const result=await client.callTool({name:'prepare_cv',arguments:{design:'Harbour',name:'Sample Author',role:'Writer',contact:'Test city',sections:[{title:'Experience',text:'# Author\n@ 2024\n- Wrote a book'},{title:'Skills',text:'Editing'}]}})
 const code=result.content[0].text.match(/[a-f0-9]{16}/)[0]
 const browser=await chromium.launch({channel:'chrome'})
 t.after(()=>browser.close())
 const p=await (await browser.newContext({viewport:{width:375,height:667},isMobile:true,hasTouch:true})).newPage()
 await signIn(p,url,'staff','testing')
 p.setDefaultTimeout(6000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.evaluate(()=>localStorage.setItem('neatcv.staff.v1',JSON.stringify({name:'Different candidate'})))
 await p.goto(url+'/create')
 await p.waitForFunction(()=>localStorage.getItem('neatcv.staff.v1')===null)
 await p.tap('#ai')
 await p.tap('#import details:last-of-type summary')
 await p.fill('#code',code)
 await p.tap('#load')
 await p.waitForSelector('#accept')
 assert.match(await p.innerText('#summary'),/Sample Author/)
 assert.equal(await p.inputValue('#name'),'')
 await p.tap('#accept')
 await p.locator('#sections summary').last().click()
 await p.locator('.formats button').last().click()
 assert.equal(await p.locator('details textarea').last().inputValue(),'- Editing')
 await p.check('#portal')
 assert.equal(await p.locator('#preview-panel').isVisible(),true)
 await p.frameLocator('iframe').locator('.a1 li').first().waitFor()
 const followed=await p.locator('details textarea').last().evaluate(async field=>{
   field.focus()
   // The preview must update during continuous typing, not just at the end.
   const frame=document.querySelector('iframe')
   let updatedWhileTyping=false
   for(let i=1;i<=12;i++){
     field.value='- Editing live '+i
     field.dispatchEvent(new Event('input',{bubbles:true}))
     await new Promise(resolve=>setTimeout(resolve,35))
     if(i<12&&frame.contentDocument?.body.textContent.includes('Editing live '))updatedWhileTyping=true
   }
   return {updatedWhileTyping,keptFocus:document.activeElement===field}
 })
 assert.deepEqual(followed,{updatedWhileTyping:true,keptFocus:true})
 await p.frameLocator('iframe').getByText('Editing live 12',{exact:true}).waitFor()
 assert.equal(await p.locator('#editor').isVisible(),true)
 await p.tap('#expandPreview')
 assert.equal(await p.locator('#editor').isVisible(),false)
 await p.frameLocator('iframe').getByText('Editing live 12',{exact:true}).waitFor()
 await p.tap('#edit')
 assert.equal(await p.locator('#preview-panel').isVisible(),true)
 assert.equal(await p.evaluate(()=>Object.values(localStorage).some(v=>v.includes('Sample Author'))),false)
 p.once('dialog',d=>d.accept())
 await p.reload()
 await p.waitForFunction(()=>document.querySelector('#design').options.length===10)
 assert.equal(await p.inputValue('#name'),'')
 await p.tap('#ai')
 await p.tap('#import details:last-of-type summary')
 await p.fill('#code',code)
 await p.tap('#load')
 await p.tap('#accept')
 await p.setViewportSize({width:1280,height:840})
 for(const design of designs){
   await p.selectOption('#design',design)
   for(const portal of designs.indexOf(design)>=5?[true,false]:[false]){
     if(designs.indexOf(design)>=5)await p.setChecked('#portal',portal)
     const number=designs.indexOf(design)+1-(portal?5:0)
     await p.frameLocator('iframe').locator('.a'+number+' li').first().waitFor()
   }
 }
 await p.selectOption('#design','Cobalt')
 const pdf=p.waitForEvent('download')
 await p.click('#export')
 assert.match((await pdf).suggestedFilename(),/Cobalt.pdf/)
 if(await p.locator('#expandPreview').isVisible())await p.tap('#expandPreview')
 await p.tap('#layout')
 await p.selectOption('#compactMode','manual')
 assert.equal(await p.locator('#size').isVisible(),true)
 await p.selectOption('#compactMode','off')
 assert.equal(await p.locator('#size').isVisible(),false)
 await p.selectOption('#compactMode','auto')
 assert.equal(await p.locator('#size').isVisible(),false)
 await p.getByRole('button',{name:'Done',exact:true}).click()
 await p.tap('#files')
 const printShop=p.waitForEvent('download')
 await p.tap('#exportBleed')
 assert.match((await printShop).suggestedFilename(),/A4-print-bleed\.pdf$/)

 await p.route('**/api/pdf',route=>route.fulfill({status:503,body:'Browser service unavailable'}))
 await p.click('#export')
 await p.waitForSelector('#pdfFallback[open]')
 assert.equal(await p.getByRole('button',{name:'Open print dialog'}).isVisible(),true)
 await p.locator('#pdfFallback .close').click()
 await p.unroute('**/api/pdf')
 const response=await p.request.post(url+'/api/pdf',{headers:{'x-neatcv':'studio'},data:{...blank(),pageLimit:1,name:'Test',sections:[{title:'Long',text:'Line\n'.repeat(120)}]}})
 assert.equal(response.status(),422)
 const dense={...blank(),pageLimit:1,name:'Sample Candidate',role:'Junior Analyst',sections:[{title:'Relevant experience',text:Array.from({length:43},(_,i)=>'- Item '+(i+1)+' with a short transferable skill.').join('\n')}]}
 const one=await p.request.post(url+'/api/pdf',{headers:{'x-neatcv':'studio'},data:dense})
 assert.equal(one.status(),422)
 const two=await p.request.post(url+'/api/pdf',{headers:{'x-neatcv':'studio'},data:{...dense,pageLimit:2}})
 assert.equal(two.status(),200)
 assert.equal(((await two.body()).toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,2)
 assert.deepEqual(errors,[])
})
