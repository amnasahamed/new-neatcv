// Search and social metadata for the public gallery, built for the address the site is served from.
export const DESCRIPTION='Explore 10 professional CV designs for freshers and first jobs, with optional photos on selected layouts. The NeatCV team personalises your CV with your details and experience.'
export const FAQ=[
  ['How does NeatCV work?','Pick a CV design you like, then request a callback or message us on WhatsApp. Share your details or your existing CV, and our team edits the design for you.'],
  ['Do I need to write my CV myself?','No. Send your details or an old CV and the NeatCV team prepares the text in your chosen design.'],
  ['Can I get a CV without a photo?','Yes. Five designs are photo-free, and every design with a photo also has a photo-free version for employers who ask for one.'],
  ['Can my CV run to two pages?','Our gallery shows one-page A4 samples. If your relevant experience needs more space, the studio can export a two-page CV.'],
  ['What happens to the CV I upload?','Uploaded CVs are used only to prepare your new CV and are deleted after 7 days.']
]
const DESIGNS=[['Cobalt','Software Developer'],['Ledger','Software Developer'],['Mint','Data Analyst'],['Meridian','Mechanical Engineer'],['Plum','HR Assistant'],
  ['Harbour','Sales Associate'],['Grove','Front Office Associate'],['Rosewood','Primary School Teacher'],['Indigo','Digital Marketing Assistant'],['Copper','Customer Support Associate']]
const attr=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';')
export function seoHead(origin,settings={}){
  const url=origin+'/',image=origin+'/og-image.jpg',title='NeatCV — Professional CV designs, personalised for you'
  const visible=new Set(settings.visible||DESIGNS.map(d=>d[0]))
  const org={'@type':'Organization','@id':url+'#org',name:'NeatCV',url,logo:origin+'/favicon.svg'}
  if(settings.phone)org.contactPoint={'@type':'ContactPoint',telephone:settings.phone,contactType:'customer service'}
  const graph=[
    org,
    {'@type':'WebSite','@id':url+'#site',url,name:'NeatCV',publisher:{'@id':url+'#org'}},
    {'@type':'Service','@id':url+'#service',name:'CV design and writing',serviceType:'CV writing service',provider:{'@id':url+'#org'},url,description:DESCRIPTION,
      hasOfferCatalog:{'@type':'OfferCatalog',name:'CV designs',itemListElement:DESIGNS.filter(d=>visible.has(d[0])).map(d=>({'@type':'Offer',
        itemOffered:{'@type':'Service',name:d[0]+' CV design',description:'One-page A4 sample'+(DESIGNS.indexOf(d)<5?' without a photo':' with an optional photo')+', shown as a sample '+d[1]+' CV.'}}))}},
    {'@type':'FAQPage','@id':url+'#faq',mainEntity:FAQ.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))}
  ]
  return [
    '<link rel="canonical" href="'+attr(url)+'">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="NeatCV">',
    '<meta property="og:title" content="'+attr(title)+'">',
    '<meta property="og:description" content="'+attr(DESCRIPTION)+'">',
    '<meta property="og:url" content="'+attr(url)+'">',
    '<meta property="og:image" content="'+attr(image)+'">',
    '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="NeatCV sample CV designs">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="'+attr(title)+'">',
    '<meta name="twitter:description" content="'+attr(DESCRIPTION)+'">',
    '<meta name="twitter:image" content="'+attr(image)+'">',
    '<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':graph}).replace(/</g,'\\u003c')+'</script>'
  ].join('\n')
}
export function robots(origin){
  return 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /jobs\nDisallow: /create\nDisallow: /login\nDisallow: /auth/\nDisallow: /api/\n\nSitemap: '+origin+'/sitemap.xml\n'
}
export function sitemap(origin){
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n'+
    '<url><loc>'+origin+'/</loc><changefreq>weekly</changefreq><priority>1.0</priority><image:image><image:loc>'+origin+'/og-image.jpg</image:loc></image:image></url>\n'+
    '<url><loc>'+origin+'/privacy</loc><priority>0.3</priority></url>\n<url><loc>'+origin+'/terms</loc><priority>0.3</priority></url>\n</urlset>\n'
}
export const favicon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect x="3" y="5" width="22" height="28" rx="5" transform="rotate(-12 14 19)" fill="#b6a6ff"/><rect x="10" y="2" width="23" height="29" rx="5" fill="#6743e9"/><path stroke="white" stroke-width="2.4" d="M16 10h11M16 16h11M16 22h6"/></svg>'
// The gallery page with metadata for this address. Pages stay usable offline because the placeholder is only a comment.
export function galleryPage(html,origin,settings){
  return html.replace('const CONFIG=null','const CONFIG='+JSON.stringify(settings)).replace('<!--SEO-->',seoHead(origin,settings))
}
