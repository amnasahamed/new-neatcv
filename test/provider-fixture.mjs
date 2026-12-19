// Preloaded only in the isolated test server. Never send the fixture to a real provider.
globalThis.fetch=async(url,options)=>{
  // Workers with NeatCV's compatibility date accept manual, not error.
  if(options.redirect!=='manual')throw TypeError('Unsupported redirect mode')
  const open=url.startsWith('https://api.openai.com/v1/')
  if(!open&&!url.startsWith('https://generativelanguage.googleapis.com/v1beta/'))throw Error('Unexpected destination')
  const credential=open?options.headers.Authorization:options.headers['x-goog-api-key']
  if(credential?.endsWith('test-redirect-key'))return new Response('',{status:302,headers:{Location:'https://redirect.invalid/'}})
  if(open?options.headers.Authorization!=='Bearer test-provider-key':options.headers['x-goog-api-key']!=='test-provider-key')return new Response('',{status:401})
  if(!options.body){
    if(open)return Response.json({data:['gpt-5.4-mini','gpt-rewriter','gpt-fallback','gpt-image-1','text-embedding-3','gpt-down'].map(id=>({id}))})
    const page=new URL(url).searchParams.get('pageToken')
    const entry=name=>({name:'models/'+name,supportedGenerationMethods:['generateContent']})
    return Response.json(page?{models:[entry('gemini-test')]}:{models:[entry('gemini-3.5-flash-lite'),entry('gemini-tts')],nextPageToken:'second'})
  }
  const payload=JSON.parse(options.body)
  if(payload.model==='gpt-down')return new Response('',{status:503})
  if(open?!payload.text.format.strict:!payload.generationConfig.responseJsonSchema)throw Error()
  const edit=(open?payload.text.format.schema:payload.generationConfig.responseJsonSchema).properties.edits
  if(edit&&!options.body.includes('Keep Experience untouched'))throw Error('Missing staff request')
  if(!edit&&!options.body.includes('Fictional source')&&!options.body.includes('application/pdf')&&!options.body.includes('Sample Candidate'))throw Error()
  const text=JSON.stringify(edit?{edits:[
    {index:0,text:'Shorter summary based on verified CV.',reason:'Makes the summary easier to scan.'},
    {index:1,text:'Alternative experience wording.',reason:'Optional suggestion to review.'}
  ],verify:''}:{name:'Sample Candidate',role:'Analyst',contact:'Test city',sections:[{title:'Skills',text:'Excel'}],verify:'Confirm dates'})
  return Response.json(open?{usage:{input_tokens:1000,input_tokens_details:{cached_tokens:100},output_tokens:200},output:[{content:[{type:'output_text',text}]}]}:{usageMetadata:{promptTokenCount:1000,totalTokenCount:1200},candidates:[{content:{parts:[{text}]}}]})
}
