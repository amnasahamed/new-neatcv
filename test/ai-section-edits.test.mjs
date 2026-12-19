import test from 'node:test'
import assert from 'node:assert/strict'
import {createAI} from '../ai-core.mjs'
const send=(status,body)=>({status,body})
const sections=[{title:'Summary',text:'A short CV summary'},{title:'Skills',text:'Spreadsheet modelling'}]
const input={action:'propose-section-edits',consent:true,sections,request:'Shorten Summary',description:'Copywriter requirements',target:'',name:'private-candidate',contact:'private-contact'}
const responseFor=(provider,result)=>{
  const text=JSON.stringify(result)
  return Response.json(provider==='OpenAI'?{output:[{content:[{type:'output_text',text}]}]}:
    {candidates:[{content:{parts:[{text}]}}]})
}
function service(provider,usageKey=()=> 'Draft fake'){
  return createAI({read:()=>({provider,key:'test-provider-key',model:'reader-model',rewrite:'writer-model'}),recordUsage:()=>{},usageKey})
}
for(const provider of ['OpenAI','Gemini']){
  test(provider+' suggests indexed section edits without sending header details',async()=>{
    const ai=service(provider)
    const res=await ai('/api/extract',{...input,provider},'staff',send,async(url,options)=>{
      assert.doesNotMatch(options.body,/private-candidate|private-contact/)
      assert.match(options.body,/Shorten Summary/)
      if(provider==='OpenAI')assert.equal(JSON.parse(options.body).model,'writer-model')
      else assert.match(url,/writer-model:generateContent$/)
      return responseFor(provider,{edits:[{index:0,text:'A concise summary.',reason:'Shortens the wording'},{index:1,text:sections[1].text,reason:'Unchanged'}],verify:''})
    })
    assert.equal(res.status,200)
    assert.deepEqual(JSON.parse(res.body),{edits:[{index:0,text:'A concise summary.',reason:'Shortens the wording'}],verify:'',models:['writer-model']})
  })
}
test('section edits require permission and assigned order access before provider calls',async()=>{
  const never=()=>assert.fail('Provider should not be called')
  assert.equal((await service('Gemini')('/api/extract',{...input,provider:'Gemini',consent:false},'staff',send,never)).status,400)
  assert.equal((await service('Gemini',()=>null)('/api/extract',{...input,provider:'Gemini'},'staff',send,never)).status,403)
})
test('section edits reject duplicate, unknown, or empty section updates',async()=>{
  const original={index:0,text:'A concise summary.',reason:'Shortens the wording'}
  for(const edits of [[original,original],[{...original,index:2}],[{...original,text:''}]]){
    const result=await service('OpenAI')('/api/extract',{...input,provider:'OpenAI'},'staff',send,async()=>responseFor('OpenAI',{edits,verify:''}))
    assert.equal(result.status,502)
  }
})
