import {paginate,render} from '../studio/render.js'
import {fitPdfBoxes,pageEdges} from './pdf-boxes.mjs'

// Keep Browser Run orchestration independently testable with a real Chromium session.
export async function browserPdf(cv,{binding,css,launch,send,logger=console,bleed=false}){
  let browser,phase='binding'
  try{
    if(!binding)throw new Error('Browser binding missing')
    phase='launch'
    browser=await launch(binding)
    phase='load'
    const page=await browser.newPage()
    await page.setContent(render(cv,css))
    phase='pagination'
    if((await page.evaluate(paginate)).overflow)return send(422,'This CV exceeds its selected A4 page limit. Choose Automatic or shorten the content.')
    const edges=await page.evaluate(pageEdges)
    phase='pdf'
    const bytes=await page.pdf({format:'A4',preferCSSPageSize:true,printBackground:true})
    phase='page-boxes'
    return send(200,await fitPdfBoxes(bytes,edges,bleed),'application/pdf')
  }catch{
    // Log the stage, never the CV, rendered HTML, or an exception payload.
    logger.warn(JSON.stringify({event:'pdf_export_failed',phase}))
    return send(503,bleed?'Print-shop PDF is temporarily unavailable. Try again in a moment.':'PDF download is temporarily unavailable. You can still use Print CV and choose Save as PDF.')
  }finally{await browser?.close().catch(()=>{})}
}
