// Public privacy policy and terms of service, written from how the studio actually handles data.
const UPDATED='19 December 2026'
const escape=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
function contact(settings){
  const phone=settings?.phone
  return phone?'Contact us on WhatsApp or by phone at <a href="https://wa.me/'+escape(phone.replace('+',''))+'">'+escape(phone)+'</a>.':
    'Contact us through the WhatsApp or callback options on <a href="/">our website</a>.'
}
function page(title,description,origin,body){
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · NeatCV</title><meta name="description" content="${description}">
<link rel="canonical" href="${origin}${title==='Privacy Policy'?'/privacy':'/terms'}"><link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>
body{margin:0;background:#fcfbf8;color:#201e2c;font:17px/1.65 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{width:min(90%,760px);margin:0 auto;padding:40px 0 64px}
.logo{display:inline-flex;align-items:center;gap:8px;font-weight:800;font-size:22px;letter-spacing:-.02em;color:inherit;text-decoration:none}
.logo svg{width:32px;height:32px}.logo span{color:#6743e9}
h1{font-size:40px;letter-spacing:-.03em;line-height:1.15;margin:36px 0 6px}
h2{font-size:22px;margin:36px 0 8px}
.updated{color:#6c6977;margin:0 0 28px}
a{color:#6743e9}li{margin:6px 0}
footer{margin-top:48px;padding-top:20px;border-top:1px solid #eae8e3;font-size:14px;color:#6c6977;display:flex;gap:18px;flex-wrap:wrap}
</style></head><body><main>
<a class="logo" href="/"><svg viewBox="0 0 36 36" aria-hidden="true"><rect x="3" y="5" width="22" height="28" rx="5" transform="rotate(-12 14 19)" fill="#b6a6ff"/><rect x="10" y="2" width="23" height="29" rx="5" fill="#6743e9"/><path stroke="white" stroke-width="2.4" d="M16 10h11M16 16h11M16 22h6"/></svg>neat<span>cv.</span></a>
<h1>${title}</h1><p class="updated">Last updated ${UPDATED}</p>
${body}
<footer><a href="/">CV designs</a><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a></footer>
</main></body></html>`
}
export function privacyPage(origin,settings){
  return page('Privacy Policy','How NeatCV collects, uses and protects your personal information.',origin,`
<p>NeatCV ("we", "us") prepares personalised CVs. This policy explains what personal information we collect through this website and our studio tools, why we use it and the choices you have.</p>
<h2>Information we collect</h2>
<ul>
<li><b>Callback requests:</b> your name, phone number and the CV design you chose.</li>
<li><b>An old CV, if you choose to upload one:</b> the file and the information in it. Please leave out sensitive identity numbers.</li>
<li><b>Details you share with us</b> by WhatsApp, phone or message to prepare your CV, such as your education, work history, skills and contact details, and a photo if you choose a design with a portrait.</li>
<li><b>Saved designs:</b> designs you mark with the heart are stored only in your own browser, not on our servers.</li>
<li><b>Staff accounts:</b> for our team members, their name, username, Google email address if they use Google sign-in, and the time they last signed in.</li>
</ul>
<h2>How we use it</h2>
<ul>
<li>To contact you about your CV request and to prepare, edit and deliver your CV.</li>
<li>To keep a record of orders, including their status, payment status and edit history.</li>
<li>To let our team sign in securely to the studio.</li>
</ul>
<p>We do not sell your personal information, and we do not use it for advertising. This website does not use advertising or analytics trackers.</p>
<h2>AI processing</h2>
<p>To speed up CV preparation, our team may use an AI service, OpenAI or Google Gemini, to read an old CV or to tailor wording for a job. When you upload a CV, you are asked for permission first, and our team confirms permission before any processing. The AI provider handles this content under its own data policies.</p>
<p>Our team may also use an AI assistant, such as Claude by Anthropic or ChatGPT by OpenAI, connected to our studio to help manage orders and draft CVs. Only signed-in team members can connect one, and it can see only what that team member can see. Order details and CV content shared with the assistant are handled under the assistant provider's data policies.</p>
<h2>Service providers</h2>
<ul>
<li><b>Cloudflare</b> hosts this website and stores order data.</li>
<li><b>OpenAI or Google</b> process CV content only when AI processing is used as described above.</li>
<li><b>Anthropic</b> (Claude), <b>OpenAI</b> (ChatGPT) or another AI assistant our team connects may process order and CV details our team works on with it.</li>
<li><b>Google</b> provides optional sign-in for our team members. It shares only their email address with us.</li>
<li><b>WhatsApp</b> (Meta) handles any messages you send us there, under its own terms.</li>
</ul>
<h2>Cookies and storage</h2>
<p>Visitors browsing our CV designs do not receive cookies. Your saved designs stay in your browser's local storage. Team members who sign in receive a secure session cookie, which is needed for sign-in.</p>
<h2>How long we keep information</h2>
<ul>
<li>Uploaded CV files are deleted automatically after 7 days, or sooner if our team removes them.</li>
<li>Order records and prepared CVs are kept so that we can deliver and revise your CV, until you ask us to delete them.</li>
<li>Our hosting keeps recovery copies of stored data for up to 30 days. Deletion from the active studio does not immediately remove those copies. We apply deletion requests again if a recovery brings the information back.</li>
<li>Copies exported from the studio and information shared with providers are handled separately under our retention process and the providers’ data policies.</li>
</ul>
<h2>Security</h2>
<p>Our website uses HTTPS. The studio is available only to signed-in team members, and access to orders is limited to the people working on them. No method of storage or transfer is completely secure, but we take reasonable steps to protect your information.</p>
<h2>Your choices and rights</h2>
<p>You can ask us to show you, correct or delete the personal information we hold about you, or to stop using it. ${contact(settings)}</p>
<h2>Children</h2>
<p>Our service is meant for job seekers. If you are under 18, please ask a parent or guardian before sending us your information.</p>
<h2>Changes to this policy</h2>
<p>We may update this policy. The date at the top shows the latest version.</p>`)
}
export function termsPage(origin,settings){
  return page('Terms of Service','The terms for using the NeatCV website and CV design service.',origin,`
<p>These terms apply to the NeatCV website and our CV design service. By using the website or requesting a CV, you agree to them.</p>
<h2>Our service</h2>
<p>You choose a CV design and share your details with us. Our team prepares your CV in that design. The sample CVs shown on this website use fictional people and details.</p>
<h2>Your information</h2>
<ul>
<li>You are responsible for making sure the information you give us is true, accurate and yours to share.</li>
<li>Check your finished CV carefully, including names, dates, contact details and claims, before you use it.</li>
<li>Do not ask us to include false or misleading information.</li>
</ul>
<h2>Prices and payment</h2>
<p>We confirm the price with you before we start work. Payment terms, including any refunds, are agreed with you directly.</p>
<h2>No guarantee of results</h2>
<p>A well-presented CV can help your application, but we cannot guarantee interviews, job offers or any score from an applicant tracking system. Each employer decides how it reviews applications.</p>
<h2>Ownership</h2>
<p>You own the personal content in your CV. You may use your finished CV for your own job applications. The NeatCV designs, templates and website remain ours, and you may not resell them or use them to offer a CV service.</p>
<h2>Acceptable use</h2>
<p>Do not misuse this website, for example by sending unlawful content, uploading harmful files, or trying to access the staff studio without permission.</p>
<h2>Liability</h2>
<p>We provide the service with reasonable care and skill. To the extent the law allows, we are not responsible for indirect losses, such as a missed job opportunity. Nothing in these terms limits rights you have under consumer law.</p>
<h2>Privacy</h2>
<p>Our <a href="/privacy">Privacy Policy</a> explains how we handle your personal information.</p>
<h2>Changes</h2>
<p>We may update these terms. The date at the top shows the latest version.</p>
<h2>Contact</h2>
<p>${contact(settings)}</p>`)
}
