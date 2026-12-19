import {PDFDocument,rgb} from 'pdf-lib'

const mm=72/25.4
const width=210*mm,height=297*mm,bleedSize=3*mm
const color=hex=>rgb(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255))

// Keep the document at 100% scale. Chromium's media dimensions are rounded
// slightly; use exact PDF page boxes and add bleed outside the A4 trim only.
export async function fitPdfBoxes(bytes,pages,bleed=false){
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false})
  if(pdf.getPageCount()!==pages.length)throw Error('Unexpected PDF page count')
  pdf.getPages().forEach((page,i)=>{
    const raw=page.getMediaBox()
    const x=raw.x,y=raw.y+raw.height-height
    const b=bleed?bleedSize:0
    page.setMediaBox(x-b,y-b,width+b*2,height+b*2)
    page.setCropBox(x-b,y-b,width+b*2,height+b*2)
    page.setTrimBox(x,y,width,height)
    page.setBleedBox(x-b,y-b,width+b*2,height+b*2)
    if(!b)return
    const {design,sidebar,headerEnd}=pages[i]
    const overlap=.5 // prevent a hairline at the trim in raster previews
    const rect=(x,y,w,h,c)=>page.drawRectangle({x,y,width:w,height:h,color:color(c)})
    // These are the only edge-touching treatments in the shared template.
    const left=design===5?['#743659',4]:design===7?(sidebar?['#104f4c',65]:['#0c635c',4]):null
    const top=design===1?['#184ab0',0]:design===10?['#a95830',0]:
      headerEnd&&({3:['#def3eb',headerEnd],6:['#142f55',headerEnd],8:['#faf0e9',headerEnd]})[design]
    if(left){
      const [c,band]=left
      rect(x-b,y,b+overlap,height,c)
      rect(x-b,y-b,b+band*mm,b+overlap,c)
      rect(x-b,y+height-overlap,b+band*mm,b+overlap,c)
    }
    if(top){
      const [c,depth]=top, depthPt=depth*.75
      rect(x-b,y+height-overlap,width+2*b,b+overlap,c)
      if(depthPt){
        rect(x-b,y+height-depthPt,b+overlap,depthPt,c)
        rect(x+width-overlap,y+height-depthPt,b+overlap,depthPt,c)
      }
    }
  })
  return pdf.save({useObjectStreams:false})
}

// Runs in Chromium. Header bounds are measured in CSS pixels before printing.
export function pageEdges(){
  return [...document.querySelectorAll('main')].map(sheet=>{
    const design=Number([...sheet.classList].find(c=>/^a\d+$/.test(c))?.slice(1))
    const header=sheet.querySelector(':scope > header:not(.continuation-head)')
    const headerEnd=header&&[3,6,8].includes(design)?Math.max(0,header.getBoundingClientRect().bottom-sheet.getBoundingClientRect().top):0
    return {design,headerEnd,sidebar:design===7&&!sheet.classList.contains('paged')}
  })
}
