#!/usr/bin/env node
// Build offline-friendly gallery artwork from the same PDF renderer as the app.
// Prerequisites: npm ci, Google Chrome and Poppler (pdfinfo, pdftotext, pdftoppm).
// Usage: node scripts/generate-gallery-previews.mjs [--out DIR]
// Optional: NEATCV_CHROME=/path/to/chrome. With --check, verify only the source hash.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { blank, designs, paginate, render } from '../studio/render.js'
import { portraitSvg, sampleAt } from './gallery-samples.mjs'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const css = read('Templates/Editor/01-Cobalt.html').split('<style>')[1].split('</style>')[0]
const sourceHash = createHash('sha256')
  .update(read('studio/render.js')).update('\0').update(css).update('\0')
  .update(read('scripts/gallery-samples.mjs')).update('\0').update(read('scripts/generate-gallery-previews.mjs'))
  .digest('hex')
const indexPath = fileURLToPath(new URL('index.html',root))
const index = read('index.html')
const stamp = '// gallery-source-sha256: '
const assetLine = /^const IMAGES=.*$/m
const stampLine = /^\/\/ gallery-source-sha256: [a-f0-9]+\n/m
if (!assetLine.test(index)) throw new Error('Could not find the embedded gallery preview block')
const args = process.argv.slice(2)
if (args.includes('--check')) {
  const line = index.match(stampLine)?.[0]?.trim()
  if (line !== stamp+sourceHash) throw new Error('Gallery images are stale; run node scripts/generate-gallery-previews.mjs')
  console.log('Gallery renderer, CSS and fictional profiles match the current asset stamp.')
  process.exit(0)
}
const outputIndex = args.indexOf('--out')
if (outputIndex !== -1 && !args[outputIndex+1]) throw new Error('--out requires a directory')
const persistent = outputIndex !== -1
const out = persistent ? resolve(args[outputIndex+1]) : mkdtempSync(join(tmpdir(),'neatcv-gallery-previews-'))
mkdirSync(out,{recursive:true})
const { chromium } = await import('playwright-core')
const browser = await chromium.launch(process.env.NEATCV_CHROME ? { executablePath:process.env.NEATCV_CHROME, args:['--no-sandbox'] } : { channel:'chrome' })
const rendered = []
try {
  const page = await browser.newPage({ viewport:{ width:794,height:1123 } })
  const portrait = async index => {
    await page.setContent('<style>body{margin:0}</style>'+portraitSvg(index))
    const bytes = await page.locator('svg').screenshot({ type:'png' })
    return 'data:image/png;base64,'+bytes.toString('base64')
  }
  for(const [i,design] of designs.entries()){
    const sample = sampleAt(i)
    const cv = { ...blank(),...sample,design,photo:i<5?'':await portrait(i-5) }
    await page.setContent(render(cv,css))
    await page.evaluate(() => document.fonts.ready)
    if ((await page.evaluate(paginate)).overflow) throw new Error(design+' is too long for the studio one-page limit')
    const stem=join(out,design.toLowerCase())
    const pdf=stem+'.pdf'
    await page.pdf({ path:pdf, format:'A4',preferCSSPageSize:true,printBackground:true })
    const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'})
    if(!/^Pages:\s+1\s*$/m.test(info)) throw new Error(design+' gallery preview did not fit on one A4 page')
    const text=execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ')
    for(const token of [sample.name,sample.role,'Summary','Projects','Experience','Education','Skills','example.test']){
      if(!text.toLowerCase().includes(token.toLowerCase())) throw new Error(design+' preview is missing '+token)
    }
    execFileSync('pdftoppm',['-jpeg','-singlefile','-scale-to','1440','-jpegopt','quality=75',pdf,stem])
    const jpeg=readFileSync(stem+'.jpg')
    if (jpeg.length>110000) throw new Error(design+' preview exceeds the per-image 110 KB budget')
    rendered.push(jpeg.toString('base64'))
    console.log(design+': A4, selectable text checked, '+Math.round(jpeg.length/1024)+' KiB')
  }
  const names=JSON.stringify(designs),roles=JSON.stringify(designs.map((_,i)=>sampleAt(i).role))
  const block=`const IMAGES=${JSON.stringify(rendered)}, NAMES=${names}, ROLES=${roles};`
  writeFileSync(indexPath,index.replace(stampLine,'').replace(assetLine,() => stamp+sourceHash+'\n'+block))
  if (persistent) writeFileSync(join(out,'gallery-data.js'),stamp+sourceHash+'\n'+block+'\n')
} finally {
  await browser.close()
  if (!persistent) rmSync(out,{recursive:true,force:true})
}
