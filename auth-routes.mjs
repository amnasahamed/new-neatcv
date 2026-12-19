import {randomBytes,createHash} from 'node:crypto'

// Sign-in page, password sign-in, Google sign-in (OpenID Connect with PKCE) and sign-out.
// Shared by the Node server and the Cloudflare Worker. Returns null for other paths.
const messages={
  invalid:'Incorrect username or password.',
  locked:'Too many attempts. Wait 15 minutes and try again.',
  google_unknown:'This Google account is not linked to the studio. Ask an admin to add your email in Team.',
  google_failed:'Google sign-in did not complete. Try again.',
  google_off:'Google sign-in is not set up yet.',
  signed_out:'You have signed out.'
}
const escape=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const b64url=buf=>Buffer.from(buf).toString('base64url')
export function safeNext(next,user){
  if(typeof next==='string'&&/^\/oauth\/authorize\?/.test(next))return next
  const path=typeof next==='string'&&/^\/(admin|jobs|create)(?:[/?#]|$)/.test(next)?next:''
  if(user==='admin')return path||'/admin'
  // The legacy shared staff login only has the studio, not orders.
  if(user==='staff')return path.startsWith('/create')?path:'/create'
  return path&&!path.startsWith('/admin')?path:'/jobs'
}
function cookie(name,value,maxAge,secure){
  return name+'='+encodeURIComponent(value)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+maxAge+(secure?'; Secure':'')
}
const redirect=(location,cookies=[])=>({status:303,headers:cookies.length?{Location:location,'Set-Cookie':cookies}:{Location:location},body:''})
export function googleEnabled(env){return !!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET)}

export async function authRoute(core,req,env,page){
  const {method,url,ip,secure}=req
  const path=url.pathname.replace(/\/$/,'')||'/'
  const google=googleEnabled(env)
  if(path==='/login'&&method==='GET'){
    const user=core.identify(req)
    if(user)return redirect(safeNext(url.searchParams.get('next'),user))
    const error=messages[url.searchParams.get('error')]||''
    const next=url.searchParams.get('next')||''
    const html=page.replace('{{NEXT}}',escape(next))
      .replace('{{MESSAGE}}',error?'<p class="message'+(url.searchParams.get('error')==='signed_out'?' ok':'')+'" role="alert">'+escape(error)+'</p>':'')
      .replace('{{GOOGLE}}',google?'<a class="google" href="/auth/google?next='+encodeURIComponent(next)+'"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>Sign in with Google</a><div class="or"><span>or use your username</span></div>':'')
    return {status:200,headers:{'Content-Type':'text/html;charset=utf-8'},body:html}
  }
  if(path==='/auth/status'&&method==='GET'){
    return {status:200,headers:{'Content-Type':'application/json'},body:JSON.stringify({google,callback:url.origin+'/auth/google/callback'})}
  }
  if(path==='/auth/login'&&method==='POST'){
    const form=new URLSearchParams(await req.text())
    const next=form.get('next')||''
    const result=core.signIn(form.get('username'),form.get('password'),ip)
    if(!result.user)return redirect('/login?error='+result.error+(next?'&next='+encodeURIComponent(next):''))
    const {token,maxAge}=core.createSession(result.user)
    return redirect(safeNext(next,result.user),[cookie('neatcv_session',token,maxAge,secure)])
  }
  if(path==='/auth/logout'&&method==='POST'){
    core.endSession(core.cookie(req,'neatcv_session'))
    return redirect('/login?error=signed_out',[cookie('neatcv_session','',0,secure)])
  }
  if(path==='/auth/google'&&method==='GET'){
    if(!google)return redirect('/login?error=google_off')
    const state=b64url(randomBytes(18)),verifier=b64url(randomBytes(32))
    const challenge=b64url(createHash('sha256').update(verifier).digest())
    const next=url.searchParams.get('next')||''
    const target=new URL('https://accounts.google.com/o/oauth2/v2/auth')
    for(const [k,v] of Object.entries({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:url.origin+'/auth/google/callback',response_type:'code',
      scope:'openid email',state,code_challenge:challenge,code_challenge_method:'S256',prompt:'select_account'}))target.searchParams.set(k,v)
    return redirect(target.href,[cookie('neatcv_oauth',JSON.stringify({state,verifier,next}),600,secure)])
  }
  if(path==='/auth/google/callback'&&method==='GET'){
    const clear=cookie('neatcv_oauth','',0,secure)
    const fail=error=>redirect('/login?error='+error,[clear])
    if(!google)return fail('google_off')
    let saved
    try{saved=JSON.parse(core.cookie(req,'neatcv_oauth')||'')}catch{return fail('google_failed')}
    const code=url.searchParams.get('code')
    if(!code||!saved?.state||url.searchParams.get('state')!==saved.state)return fail('google_failed')
    let claims
    try{
      const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,
          redirect_uri:url.origin+'/auth/google/callback',grant_type:'authorization_code',code_verifier:saved.verifier})})
      if(!response.ok)throw Error('token '+response.status)
      // The ID token comes straight from Google's token endpoint over TLS, so its claims are checked without a signature check.
      claims=JSON.parse(Buffer.from((await response.json()).id_token.split('.')[1],'base64url').toString())
    }catch(err){
      console.warn(JSON.stringify({event:'google_signin_failed',reason:String(err.message).slice(0,80)}))
      return fail('google_failed')
    }
    const valid=['https://accounts.google.com','accounts.google.com'].includes(claims.iss)&&claims.aud===env.GOOGLE_CLIENT_ID&&
      claims.exp*1000>Date.now()&&claims.email_verified===true&&typeof claims.email==='string'
    if(!valid)return fail('google_failed')
    const user=core.googleUser(claims.email)
    if(!user)return fail('google_unknown')
    const {token,maxAge}=core.createSession(user)
    return redirect(safeNext(saved.next,user),[clear,cookie('neatcv_session',token,maxAge,secure)])
  }
  return null
}
