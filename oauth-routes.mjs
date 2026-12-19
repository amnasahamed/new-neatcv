import {createHash} from 'node:crypto'
import {handleMcp} from './mcp-remote.mjs'

// Remote MCP endpoint plus the OAuth 2.1 authorization server it needs (RFC 9728, 8414, 7591, PKCE).
// Works with Web Request/Response in both the Worker and the Node server.
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Expose-Headers':'WWW-Authenticate, Mcp-Session-Id','Access-Control-Max-Age':'86400'}
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...cors,...extra}})
const escape=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const MAX_CLIENTS=500

function loopback(uri){
  try{const u=new URL(uri);return u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)}catch{return false}
}
function allowedRedirect(uri){
  try{
    const u=new URL(uri)
    return !u.hash&&(u.protocol==='https:'||loopback(uri))
  }catch{return false}
}
// Exact match, except loopback redirects may use any port (RFC 8252).
function matches(registered,uri){
  if(registered.includes(uri))return true
  if(!loopback(uri))return false
  const want=new URL(uri)
  return registered.some(r=>{
    if(!loopback(r))return false
    const u=new URL(r)
    return u.hostname===want.hostname&&u.pathname===want.pathname&&u.search===want.search
  })
}
function page(title,body){
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${title} · NeatCV</title><style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#17132a;background:#f7f5fc}
main{width:min(100%,440px);background:#fff;border-radius:24px;padding:32px 28px;box-shadow:0 24px 60px #3b2a8a1f}
h1{font-size:23px;margin:0 0 12px}p{color:#4b4660}.app{font-weight:700;color:#17132a}.host{font-family:ui-monospace,monospace;font-size:14px;background:#f2effa;padding:2px 6px;border-radius:6px}
ul{padding-left:20px;color:#4b4660}.row{display:flex;gap:10px;margin-top:22px}
button{flex:1;padding:13px;border-radius:999px;font:600 16px system-ui;cursor:pointer;border:1.5px solid #ddd8ec;background:#fff}
button.allow{background:#6743e9;border-color:#6743e9;color:#fff}.warn{background:#fff7e6;color:#7a4b00;border-radius:12px;padding:10px 14px;font-size:14px}
</style></head><body><main>${body}</main></body></html>`,{status:title==='Error'?400:200,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'}})
}
const s256=v=>createHash('sha256').update(v).digest('base64url')

export async function oauthRoute(core,request,{sessionUser,basicUser,mcpContext}){
  const url=new URL(request.url),path=url.pathname,origin=url.origin
  const resource=origin+'/mcp',method=request.method
  const handled=path==='/mcp'||path.startsWith('/oauth/')||path.startsWith('/.well-known/oauth-')||path==='/.well-known/openid-configuration'
  if(!handled)return null
  if(method==='OPTIONS')return new Response(null,{status:204,headers:cors})

  if(path==='/.well-known/oauth-protected-resource'||path==='/.well-known/oauth-protected-resource/mcp'){
    return json({resource,authorization_servers:[origin],scopes_supported:['neatcv','offline_access'],bearer_methods_supported:['header'],resource_name:'NeatCV Studio'})
  }
  if(path==='/.well-known/oauth-authorization-server'||path==='/.well-known/openid-configuration'){
    return json({issuer:origin,authorization_endpoint:origin+'/oauth/authorize',token_endpoint:origin+'/oauth/token',registration_endpoint:origin+'/oauth/register',
      revocation_endpoint:origin+'/oauth/revoke',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
      code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],revocation_endpoint_auth_methods_supported:['none'],
      scopes_supported:['neatcv','offline_access']})
  }

  if(path==='/oauth/register'&&method==='POST'){
    let body
    try{body=await request.json()}catch{return json({error:'invalid_client_metadata',error_description:'Send JSON.'},400)}
    const redirects=Array.isArray(body.redirect_uris)?body.redirect_uris.map(String):[]
    if(!redirects.length||redirects.length>10||!redirects.every(allowedRedirect))
      return json({error:'invalid_redirect_uri',error_description:'Use https redirect URIs, or http on localhost.'},400)
    if(body.token_endpoint_auth_method&&body.token_endpoint_auth_method!=='none')
      return json({error:'invalid_client_metadata',error_description:'Only public clients (token_endpoint_auth_method "none") are supported.'},400)
    if(core.oauth.clientCount()>=MAX_CLIENTS)return json({error:'temporarily_unavailable',error_description:'Too many registered clients.'},503)
    const name=String(body.client_name||'MCP client').slice(0,80)
    const {id,created}=core.oauth.register(name,redirects)
    return json({client_id:id,client_id_issued_at:Math.floor(created/1000),client_name:name,redirect_uris:redirects,
      grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},201)
  }

  if(path==='/oauth/authorize'){
    const params=method==='POST'?new URLSearchParams(await request.text()):url.searchParams
    const client=core.oauth.client(params.get('client_id'))
    const redirect=params.get('redirect_uri')||''
    if(!client)return page('Error','<h1>Unknown application</h1><p>This connector is not registered. Remove it in your AI app and add it again.</p>')
    if(!matches(client.redirects,redirect))return page('Error','<h1>Invalid redirect</h1><p>The application asked to return to an address it did not register.</p>')
    const back=(query)=>{
      const target=new URL(redirect)
      for(const [k,v] of Object.entries({...query,state:params.get('state'),iss:origin}))if(v!=null)target.searchParams.set(k,v)
      return new Response(null,{status:303,headers:{Location:target.href,'Cache-Control':'no-store'}})
    }
    if(params.get('response_type')!=='code')return back({error:'unsupported_response_type'})
    if(params.get('code_challenge_method')!=='S256'||!/^[A-Za-z0-9_-]{43,128}$/.test(params.get('code_challenge')||''))
      return back({error:'invalid_request',error_description:'PKCE with S256 is required.'})
    const wanted=(params.get('resource')||resource).replace(/\/$/,'')
    if(wanted!==resource&&wanted!==origin)return back({error:'invalid_target'})
    const user=sessionUser(request)
    if(!user){
      const next='/oauth/authorize?'+params.toString()
      return new Response(null,{status:303,headers:{Location:'/login?next='+encodeURIComponent(next),'Cache-Control':'no-store'}})
    }
    if(method==='POST'){
      // Cross-site form posts are refused: the request must come from this site.
      if(request.headers.get('Origin')!==origin)return page('Error','<h1>Request blocked</h1><p>Open the connection again from your AI app.</p>')
      if(params.get('decision')!=='allow')return back({error:'access_denied'})
      return back({code:core.oauth.issueCode({client:client.id,redirect,challenge:params.get('code_challenge'),resource,login:user})})
    }
    const hidden=[...params].map(([k,v])=>'<input type="hidden" name="'+escape(k)+'" value="'+escape(v)+'">').join('')
    const host=new URL(redirect).host
    const known=['claude.ai','claude.com'].includes(host)||loopback(redirect)
    return page('Connect',`<h1>Connect to NeatCV</h1>
<p><span class="app">${escape(client.name)}</span> wants to access the NeatCV studio as <b>${escape(user)}</b>.</p>
<p>It will return to <span class="host">${escape(host)}</span>.</p>${known?'':'<p class="warn">Only continue if you just added this connector yourself.</p>'}
<ul><li>Read ${user==='admin'?'all orders, customer details and CVs':'your assigned orders and their CVs'}</li><li>Update order status and notes, and save CVs</li>${user==='admin'?'<li>Create orders and see team members</li>':''}</ul>
<form method="post" action="/oauth/authorize">${hidden}<div class="row"><button name="decision" value="deny">Cancel</button><button class="allow" name="decision" value="allow">Allow</button></div></form>`)
  }

  if(path==='/oauth/token'&&method==='POST'){
    const form=new URLSearchParams(await request.text())
    const clientId=form.get('client_id')
    if(!core.oauth.client(clientId))return json({error:'invalid_client'},401)
    const target=(form.get('resource')||resource).replace(/\/$/,'')
    if(target!==resource&&target!==origin)return json({error:'invalid_target'},400)
    if(form.get('grant_type')==='authorization_code'){
      const code=core.oauth.takeCode(form.get('code'))
      if(!code||code.client!==clientId||code.redirect!==form.get('redirect_uri')||s256(form.get('code_verifier')||'')!==code.challenge)return json({error:'invalid_grant'},400)
      return json(core.oauth.issueTokens(clientId,code.login,resource))
    }
    if(form.get('grant_type')==='refresh_token'){
      const tokens=core.oauth.refresh(form.get('refresh_token'),clientId)
      return tokens?json(tokens):json({error:'invalid_grant'},400)
    }
    return json({error:'unsupported_grant_type'},400)
  }
  if(path==='/oauth/revoke'&&method==='POST'){
    core.oauth.revoke(new URLSearchParams(await request.text()).get('token'))
    return json({})
  }

  if(path==='/mcp'){
    const header=request.headers.get('Authorization')||''
    const user=header.startsWith('Bearer ')?core.oauth.user(header.slice(7),resource):basicUser(request)
    if(!user)return json({error:'invalid_token',error_description:'Sign in to NeatCV to use this connector.'},401,
      {'WWW-Authenticate':'Bearer resource_metadata="'+origin+'/.well-known/oauth-protected-resource/mcp", scope="neatcv"'})
    if(method!=='POST')return json({error:'method_not_allowed'},405,{Allow:'POST, OPTIONS'})
    const response=await handleMcp(request,{...mcpContext(user),user,origin})
    const headers=new Headers(response.headers)
    for(const [k,v] of Object.entries(cors))headers.set(k,v)
    return new Response(response.body,{status:response.status,headers})
  }
  return json({error:'not_found'},404)
}
