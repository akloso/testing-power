import { expect,test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {PDFDocument} from 'pdf-lib'

const cases: [string,Record<string,unknown>,string,number][]=[
 ['merge-pdf',{},'merge',3],
 ['split-pdf',{mode:'individual'},'pdf',1],
 ['extract-pages',{pages:[1,3]},'pdf',2],
 ['remove-pages',{pages:[2]},'pdf',2],
 ['organize-pdf',{order:[3,1,2]},'pdf',3],
 ['rotate-pdf',{pages:[2],rotation:90},'pdf',3],
 ['reverse-pages',{},'pdf',3],
 ['duplicate-pages',{pages:[2],position:1},'pdf',4],
 ['crop-pdf',{crop:{x:.1,y:.1,width:.75,height:.75}},'pdf',3],
 ['resize-pdf',{preset:'a4'},'pdf',3],
 ['jpg-to-pdf',{},'image/jpeg',1],
 ['png-to-pdf',{},'image/png',1],
 ['pdf-to-jpg',{pages:[1,2],scale:1},'pdf',0],
 ['pdf-to-png',{pages:[1,2],scale:1},'pdf',0],
 ['text-to-pdf',{text:'PaperFlow café QA'},'none',1],
 ['pdf-to-text',{},'pdf',0],
 ['webp-to-pdf',{},'image/webp',1],
 ['watermark-pdf',{text:'QA WATERMARK'},'pdf',3],
 ['page-numbers',{start:7},'pdf',3],
 ['sign-pdf',{text:'QA SIGNATURE',annotations:[{kind:'text',page:1,text:'QA SIGNATURE',x:.25,y:.25,width:.3,height:.1,size:17}]},'pdf',3],
 ['annotate-pdf',{annotations:[{kind:'text',page:1,text:'QA NOTE',x:.3,y:.3,width:.3,height:.1,size:17}]},'pdf',3],
 ['blank-pages',{position:2,count:2},'pdf',5],
 ['edit-metadata',{title:'New title',author:'New author',subject:'New subject',keywords:'QA testing'},'pdf',3],
 ['compress-pdf',{mode:'preserve'},'pdf',3],
 ['pdf-information',{},'pdf',0],
]

for(const [id,options,kind,count] of cases) {
  test(`engine · ${id} produces readable output`,async ({page,baseURL})=>{
    test.skip(!!process.env.PAPERFLOW_NO_SERVER,'Development-only engine harness')
    await page.goto('tests/harness.html')
    await page.waitForFunction(()=>!!(window as any).paperflowQA)
    const external:string[]=[]
    page.on('request',request=>{if(/^https?:/.test(request.url())&&(new URL(request.url()).origin!==new URL(baseURL!).origin||!['GET','HEAD'].includes(request.method())||!!request.postData()))external.push(request.url())})
    const r=await page.evaluate(async ([id,options,kind])=>(window as any).paperflowQA.execute(id,options,kind),[id,options,kind])
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((file:any)=>file.size>0)).toBe(true)
    expect(external,'Processing must not use external HTTP endpoints').toEqual([])
    if(count) expect(r[0].pages).toHaveLength(count)
    const texts=r[0].pages?.map((p:any)=>p.text)
    if(id==='merge-pdf') expect(texts).toEqual(expect.arrayContaining([expect.stringContaining('ALPHA'),expect.stringContaining('BRAVO')]))
    if(id==='split-pdf') expect(r).toHaveLength(3)
    if(id==='remove-pages'||id==='extract-pages') expect(texts.join(' ')).not.toContain('BRAVO')
    if(id==='organize-pdf'||id==='reverse-pages') expect(texts[0]).toContain('CHARLIE')
    if(id==='rotate-pdf') expect(r[0].pages[1].rotation).toBe(90)
    if(id==='crop-pdf') expect(r[0].pages[0].view[0]).toBeGreaterThan(0)
    if(id==='resize-pdf') expect(r[0].pages[0].view[2]).toBeCloseTo(595.28,0)
    if(id==='pdf-to-text') expect(r[0].text).toContain('ALPHA')
    if(id==='pdf-to-jpg'||id==='pdf-to-png') {
      expect(r).toHaveLength(2)
      expect(r[0].width).toBeGreaterThan(10)
    }
    if(id==='text-to-pdf') expect(texts[0]).toContain('PaperFlow café QA')
    if(id==='watermark-pdf') expect(texts.join(' ')).toContain('QA WATERMARK')
    if(id==='annotate-pdf') expect(texts[0]).toContain('QA NOTE')
    if(id==='page-numbers') expect(texts[0]).toContain('7')
    if(id==='edit-metadata') expect(r[0].info.Title).toBe('New title')
    if(id==='compress-pdf') expect(texts[0]).toContain('ALPHA')
    if(id==='pdf-information') expect(r[0].text).toContain('Fixture original')
  })
}

test('corrupt PDF rejects without output',async({page})=>{
  test.skip(!!process.env.PAPERFLOW_NO_SERVER)
  await page.goto('tests/harness.html')
  await page.waitForFunction(()=>!!(window as any).paperflowQA)
  const failed=await page.evaluate(async()=>{try{await (window as any).paperflowQA.execute('rotate-pdf',{},'corrupt');return false}catch{return true}})
  expect(failed).toBeTruthy()
})

for(const width of [320,390,768,1440]) test(`homepage layout and keyboard at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:820})
  await page.goto('./')
  await expect(page.getByRole('heading',{level:1})).toBeVisible()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(()=>document.activeElement?.tagName)).not.toBe('BODY')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1)
  await expect(page.getByRole('link',{name:/merge pdf/i}).first()).toBeVisible()
})

for(const [id] of cases) test(`direct route · ${id} responds and reloads`,async({page})=>{
  const r=await page.goto(id+'/')
  expect(r?.ok()).toBeTruthy()
  await expect(page.getByRole('heading',{level:1})).toBeVisible()
  if(process.env.PAPERFLOW_NO_SERVER)   await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href',new RegExp('/'+id+'/?$'))
  await page.reload()
  await expect(page.locator(id==='text-to-pdf'?'textarea':'input[type="file"]').first()).toBeAttached()
})

test('merge workspace uploads, reorders and downloads a real PDF without network upload',async({page,baseURL})=>{
  const first=await PDFDocument.create()
  first.addPage([300,400]).drawText('FIRST DOCUMENT')
  const second=await PDFDocument.create()
  second.addPage([320,420]).drawText('SECOND DOCUMENT')
  await page.goto('merge-pdf/')
  const sends:string[]=[]
  page.on('request',r=>{
    if(/^https?:/.test(r.url())&&(new URL(r.url()).origin!==new URL(baseURL!).origin||!['GET','HEAD'].includes(r.method())||r.postData())) sends.push(r.url())
  })
  await page.locator('input[type=file]').setInputFiles([{name:'fixture-a.pdf',mimeType:'application/pdf',buffer:Buffer.from(await first.save())},{name:'fixture-b.pdf',mimeType:'application/pdf',buffer:Buffer.from(await second.save())}])
  await expect(page.getByText('fixture-b.pdf',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Move fixture-b.pdf up'}).click()
  const submit=page.locator('form[aria-label="PDF tool workspace"] button[type=submit]')
  await submit.click()
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:/download/i}).first().click()
  const result=await download
  expect(result.suggestedFilename()).toMatch(/\.pdf$/)
  const stream=await result.createReadStream()
  const parts:Buffer[]=[]
  for await(const part of stream!)parts.push(Buffer.from(part))
  const downloaded=Buffer.concat(parts)
  expect(downloaded.subarray(0,5).toString()).toBe('%PDF-')
  const output=await PDFDocument.load(downloaded)
  expect(output.getPages().map(p=>p.getWidth())).toEqual([320,300])
  expect(sends).toHaveLength(0)
})

test('lossy compression reports a real output and never enlarges the input',async({page})=>{
  test.skip(!!process.env.PAPERFLOW_NO_SERVER)
  await page.goto('tests/harness.html')
  await page.waitForFunction(()=>!!(window as any).paperflowQA)
  const [output]=await page.evaluate(async()=>(window as any).paperflowQA.execute('compress-pdf',{mode:'raster',quality:.3,scale:.7}))
  expect(output.pages).toHaveLength(3)
  expect(output.size).toBeLessThanOrEqual(output.inputSize)
  if(output.size<output.inputSize)expect(output.pages[0].text).not.toContain('ALPHA')
})

test('interval and custom range split preserve selected document order',async({page})=>{
  test.skip(!!process.env.PAPERFLOW_NO_SERVER)
  await page.goto('tests/harness.html')
  await page.waitForFunction(()=>!!(window as any).paperflowQA)
  const [interval,ranges]=await page.evaluate(async()=>{
    const execute=(window as any).paperflowQA.execute
    return [await execute('split-pdf',{mode:'interval',interval:2}),await execute('split-pdf',{mode:'ranges',pages:'2-3,1'})]
  })
  expect(interval.map((o:any)=>o.pages.length)).toEqual([2,1])
  expect(ranges.map((o:any)=>o.pages.length)).toEqual([2,1])
  expect(ranges[0].pages[0].text).toContain('BRAVO')
  expect(ranges[1].pages[0].text).toContain('ALPHA')
})

for(const path of ['./','merge-pdf/']) test(`automated WCAG A/AA scan · ${path}`,async({page})=>{
  await page.goto(path)
  await expect(page.getByRole('heading',{level:1})).toBeVisible()
  const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()
  expect(results.violations.map(({id,nodes})=>({id,targets:nodes.map(n=>n.target)}))).toEqual([])
})
