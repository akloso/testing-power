import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage, type PDFFont } from 'pdf-lib'
import { openPDF, renderPage } from './renderer'

type Options = Record<string, any>
type Output = {name:string;bytes:Uint8Array;type:string}
const encoder = new TextEncoder()
const num = (x:unknown, d:number, min:number, max:number) => x === '' || x == null || !Number.isFinite(Number(x)) ? d : Math.max(min,Math.min(max,Number(x)))
function pages(input:unknown,total:number, fallback=true):number[] {
  if (input == null || input === '' || (Array.isArray(input) && !input.length && fallback)) {
    if (!fallback) throw Error('Select at least one page.')
    return Array.from({length:total},(_,i)=>i+1)
  }
  const segments = Array.isArray(input) ? input.map(String) : String(input).split(',')
  const result:number[] = []
  for(const segment of segments){
    const m=/^(\d+)(?:\s*-\s*(\d+))?$/.exec(segment.trim())
    if(!m) throw Error('Enter page numbers or ranges, for example 1, 3–5.'.replace('–','-'))
    const a=+m[1], b=m[2]?+m[2]:a
    if(a<1||b>total||a>b) throw Error(`Use page numbers between 1 and ${total}, in ascending order within each range.`)
    for(let i=a;i<=b;i++) if(!result.includes(i)) result.push(i)
  }
  if (!result.length) throw Error('Select at least one page.')
  return result
}
const nonempty = (value:unknown,label:string) => {const s=String(value??'').trim();if(!s) throw Error(`Enter ${label}.`);return s}
const output=(name:string,bytes:Uint8Array,type='application/pdf'):Output=>({name,bytes,type})
const load = async (bytes:Uint8Array) => {
  try {return await PDFDocument.load(bytes,{updateMetadata:false})}
  catch(error){throw Error(/encrypted|password/i.test(String(error))?'This PDF is password-protected. Use an unprotected copy.':'This PDF could not be opened. Check that it is a valid, supported PDF.', {cause:error})}
}
const array=async(file:Blob)=>new Uint8Array(await file.arrayBuffer())
const safeName=(name:string)=> name.replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*]/g,'_').split('').map(c=>c.charCodeAt(0)<32?'_':c).join('').slice(0,100)||'document'
const canvasBlob=(canvas:HTMLCanvasElement,type:string,quality?:number)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('The browser could not encode the image.')),type,quality))
const release=(c:HTMLCanvasElement)=>{c.width=0;c.height=0}
const size=(o:Options, fallback:[number,number]=[595.28,841.89]):[number,number]=>{
 const preset:Record<string,[number,number]>={a4:[595.28,841.89],a3:[841.89,1190.55],letter:[612,792]}
 const s=preset[String(o.preset??'').toLowerCase()]??fallback
 const w=num(o.width,s[0],36,6000),h=num(o.height,s[1],36,6000)
 return o.orientation==='landscape' ? [Math.max(w,h),Math.min(w,h)] : [w,h]
}
const color=(v:unknown)=>{const h=/^#?([a-f0-9]{6})$/i.exec(String(v??''))?.[1]??'182b25'; return rgb(...[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255) as [number,number,number])}
function location(page:PDFPage,x:number,y:number) {
 const b=page.getCropBox(), r=((page.getRotation().angle%360)+360)%360;
 if(r===90)return {x:b.x+y*b.width,y:b.y+x*b.height}
 if(r===180)return {x:b.x+(1-x)*b.width,y:b.y+y*b.height}
 if(r===270)return {x:b.x+(1-y)*b.width,y:b.y+(1-x)*b.height}
 return {x:b.x+x*b.width,y:b.y+(1-y)*b.height}
}
async function image(doc:PDFDocument,blob:Blob) {
 const b=await array(blob)
 if(b[0]===255&&b[1]===216)return doc.embedJpg(b)
 if(b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)return doc.embedPng(b)
 let bitmap:ImageBitmap
 try {bitmap=await createImageBitmap(blob)} catch {throw Error('This image could not be decoded. Try a valid JPG, PNG or WebP file.')}
 const c=document.createElement('canvas')
 try {if(bitmap.width*bitmap.height>32_000_000)throw Error('This image is too large to convert safely.')
 c.width=bitmap.width;c.height=bitmap.height;c.getContext('2d')!.drawImage(bitmap,0,0)
 return await doc.embedPng(await array(await canvasBlob(c,'image/png')))
 }finally{bitmap.close();release(c)}
}
async function textFonts(doc:PDFDocument,text:string) {
 const base=await doc.embedFont(StandardFonts.Helvetica)
 const fonts:PDFFont[]=[base]
 const covered=new Set(base.getCharacterSet())
 const missing=new Set(Array.from(text).filter(c=>c!=='\n'&&c!=='\r'&&c!=='\t').map(c=>c.codePointAt(0)!).filter(n=>!covered.has(n)))
 if(missing.size){
   const kit=(await import('@pdf-lib/fontkit')).default;doc.registerFontkit(kit)
   const assets=[
    [0x100,0x2ff,()=>import('@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff2?url')],
    [0x370,0x3ff,()=>import('@fontsource/noto-sans/files/noto-sans-greek-400-normal.woff2?url')],
    [0x400,0x52f,()=>import('@fontsource/noto-sans/files/noto-sans-cyrillic-400-normal.woff2?url')],
    [0x900,0x97f,()=>import('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff2?url')],
   ] as const
   for(const [first,last,url] of assets) if([...missing].some(n=>n>=first&&n<=last)){
    const res=await fetch((await url()).default);if(!res.ok)throw Error('The PDF font could not be loaded.')
    const font=await doc.embedFont(await res.arrayBuffer());fonts.push(font);font.getCharacterSet().forEach(x=>missing.delete(x))
   }
   if(missing.size)throw Error('Some characters are not supported. Text to PDF supports common Latin, Greek, Cyrillic and Devanagari characters, but not all Unicode or emoji.')
 }
 const sets=fonts.map(f=>new Set(f.getCharacterSet()))
 function runs(txt:string){
  const group:{f:PDFFont;s:string}[]=[]
  for(const c of txt){
   const k=sets.findIndex(s=>s.has(c.codePointAt(0)!))
   const f=fonts[Math.max(0,k)],last=group.at(-1)
   if(last?.f===f)last.s+=c
   else group.push({f,s:c})
  }
  return group
 }
 return runs
}
export async function runTool(id:string, files:File[], o:Options, progress:(n:number)=>void):Promise<Output[]> {
 if(id!=='text-to-pdf'&&!files.length)throw Error('Choose a file first.')
 if(files.some(f=>!f.size))throw Error('Remove empty files before processing.')
 if(files.reduce((s,f)=>s+f.size,0)>125*1024*1024)throw Error('This selection exceeds the 125 MB browser safety limit. Try fewer or smaller files.')
 const base=safeName(files[0]?.name??'paperflow.pdf')
 const save=async(doc:PDFDocument,name:string)=>output(name,await doc.save({useObjectStreams:true}))
 const copy=async(doc:PDFDocument,n:number[])=>{const d=await PDFDocument.create();(await d.copyPages(doc,n.map(i=>i-1))).forEach(p=>d.addPage(p));return d}
 const tick=(i:number,n:number)=>progress(Math.round(100*i/n))
 if(id==='merge-pdf'){
  if(files.length<2)throw Error('Choose at least two PDF files.')
  const d=await PDFDocument.create()
  for(const [i,f] of files.entries()){const from=await load(await array(f));(await d.copyPages(from,from.getPageIndices())).forEach(p=>d.addPage(p));tick(i+1,files.length)}
  return[await save(d,'merged.pdf')]
 }
 if(['jpg-to-pdf','png-to-pdf','webp-to-pdf'].includes(id)){
  const d=await PDFDocument.create()
  for(const [i,f] of files.entries()){
   const b=await array(f.slice(0,12)); const ok=id==='jpg-to-pdf'?b[0]===255&&b[1]===216:id==='png-to-pdf'?b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71:String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'
   if(!ok)throw Error(`Choose valid ${id.split('-')[0].toUpperCase()} images.`)
   const im=await image(d,f); const [w,h]=size(o); const p=d.addPage([w,h]); const m=num(o.margin,20,0,Math.min(w,h)/3); const scale=Math.min((w-2*m)/im.width,(h-2*m)/im.height); const dw=im.width*scale,dh=im.height*scale
   p.drawImage(im,{x:(w-dw)/2,y:(h-dh)/2,width:dw,height:dh}); tick(i+1,files.length)
  }
  return[await save(d,base+'-images.pdf')]
 }
 if(id==='text-to-pdf'){
  const s=nonempty(o.text,'text'); if(s.length>300_000)throw Error('Use no more than 300,000 characters at once.')
  const d=await PDFDocument.create(), runs=await textFonts(d,s), [w,h]=size(o), fs=num(o.size,12,7,36), m=num(o.margin,42,12,Math.min(w,h)/4)
  let p=d.addPage([w,h]), y=h-m
  const width=(line:string)=>runs(line).reduce((n,r)=>n+r.f.widthOfTextAtSize(r.s,fs),0)
  const write=(line:string)=>{if(y<m){p=d.addPage([w,h]);y=h-m}let x=m;for(const r of runs(line)){p.drawText(r.s,{x,y,size:fs,font:r.f});x+=r.f.widthOfTextAtSize(r.s,fs)} y-=fs*1.4}
  try{
   for(const para of s.replace(/\t/g,'    ').replace(/\r/g,'').split('\n')){
    let line=''
    for(const word of para.split(/( +)/)){
     if(line&&width(line+word)>w-2*m){write(line.trimEnd());line=''}
     if(width(word)>w-2*m){for(const char of word){if(line&&width(line+char)>w-2*m){write(line);line=''}line+=char}}
     else line+=word
    }
    write(line)
   }
  }catch(e){if(/cannot encode/i.test(String(e)))throw Error('The built-in font cannot export some characters in this text.', {cause:e});throw e}
  return[await save(d,'paperflow-text.pdf')]
 }
 const bytes=await array(files[0])
 if(['pdf-to-jpg','pdf-to-png','pdf-to-text','compress-pdf'].includes(id)){
  const pdf=await openPDF(bytes.slice())
  try{
   const list=pages(o.pages,pdf.numPages)
   if(id==='pdf-to-text'){
    const content:string[]=[]
    for(const [i,n] of list.entries()){
      const p=await pdf.getPage(n), t=await p.getTextContent()
      content.push(t.items.map(j=>'str' in j?j.str+(j.hasEOL?'\n':' '):'').join('').trim());p.cleanup();tick(i+1,list.length)
    }
    if(!content.some(Boolean))throw Error('No embedded text was found. Scanned PDFs require OCR.')
    return[output(base+'.txt',encoder.encode(content.join('\n\n\f\n\n')),'text/plain')]
   }
   if(id==='compress-pdf'&&o.mode!=='raster'){
    const doc=await load(bytes), out=await save(doc,base+'-compressed.pdf')
    return out.bytes.length<bytes.length?[out]:[output(base+'.pdf',bytes)]
   }
   const result:Output[]=[], d=id==='compress-pdf'?await PDFDocument.create():null
   if(d) list.splice(0,list.length,...pages('',pdf.numPages))
   const mime=id==='pdf-to-png'?'image/png':'image/jpeg'
   let produced=0
   for(const [i,n] of list.entries()){
    const p=await pdf.getPage(n);const v=p.getViewport({scale:1})
    const scale=Math.min(num(o.scale,d?1.15:1.6,0.3,3),Math.sqrt(12_000_000/Math.max(1,v.width*v.height)))
    const c=await renderPage(pdf,n,scale)
    try {
     const encoded=await array(await canvasBlob(c,mime,num(o.quality,d?0.68:0.85,0.1,1)))
     produced+=encoded.length;if(produced>125*1024*1024)throw Error('Output is too large for a single browser session. Try fewer pages or lower resolution.')
     if(d){const im=await d.embedJpg(encoded);d.addPage([v.width,v.height]).drawImage(im,{x:0,y:0,width:v.width,height:v.height})}
     else result.push(output(`${base}-page-${n}.${id==='pdf-to-png'?'png':'jpg'}`,encoded,mime))
    }finally{release(c);p.cleanup()}
    tick(i+1,list.length)
   }
   if(d){const out=await save(d,base+'-compressed.pdf');return out.bytes.length<bytes.length?[out]:[output(base+'.pdf',bytes)]}
   return result
  }finally{await pdf.loadingTask.destroy()}
 }
 const doc=await load(bytes), total=doc.getPageCount()
 if(!total)throw Error('This PDF contains no pages.')
 const selected=()=>pages(o.pages,total)
 const required=()=>pages(o.pages,total,false)
 let d=doc
 switch(id){
  case 'split-pdf':{
   const every=Math.floor(num(o.interval,1,1,total));const groups=o.mode==='ranges'||(o.mode==null&&o.pages)?String(o.pages??'').split(',').map(s=>pages(nonempty(s,'page ranges'),total,false)):o.mode==='interval'?Array.from({length:Math.ceil(total/every)},(_,i)=>Array.from({length:Math.min(every,total-i*every)},(_,j)=>i*every+j+1)):pages('',total).map(n=>[n])
   if(groups.length>250)throw Error('Split up to 250 outputs at a time. Use a larger interval.')
   const outputs:Output[]=[];for(const [i,g] of groups.entries()){outputs.push(await save(await copy(doc,g),`${base}-part-${i+1}.pdf`));tick(i+1,groups.length)};return outputs
  }
  case 'extract-pages': d=await copy(doc,required());break
  case 'remove-pages':{const remove=new Set(required()); const list=pages('',total).filter(i=>!remove.has(i));if(!list.length)throw Error('Keep at least one page.');d=await copy(doc,list);break}
  case 'reverse-pages': d=await copy(doc,pages('',total).reverse());break
  case 'organize-pdf':{
   const seq=Array.isArray(o.order)?o.order:pages('',total)
   if(!seq.length||seq.length>2000)throw Error('Keep at least one page and no more than 2,000 pages.')
   const list=seq.map(x=>Number(typeof x==='object'?x.page:x))
   if(list.some(i=>!Number.isInteger(i)||i<1||i>total))throw Error('The page order contains an invalid page.')
   d=await copy(doc,list);d.getPages().forEach((p,i)=>{if(typeof seq[i]==='object')p.setRotation(degrees(p.getRotation().angle+Math.round(num(seq[i].rotation,0,-360,360)/90)*90))});break
  }
  case 'rotate-pdf': for(const n of selected()){const p=doc.getPage(n-1);p.setRotation(degrees(p.getRotation().angle+Math.round(num(o.rotation,90,-360,360)/90)*90))}break
  case 'duplicate-pages':{const list=pages('',total);list.splice(Math.floor(num(o.position,total+1,1,total+1))-1,0,...required());d=await copy(doc,list);break}
  case 'blank-pages':{const pos=Math.floor(num(o.position,total+1,1,total+1))-1;const count=Math.floor(num(o.count,1,1,100));for(let i=0;i<count;i++)doc.insertPage(pos+i,size(o));break}
  case 'crop-pdf':{
   const c=o.crop??{}, x=num(c.x,.05,0,1),y=num(c.y,.05,0,1),w=num(c.width,.9,0,1),h=num(c.height,.9,0,1)
   if(w<=0||h<=0||x+w>1.000001||y+h>1.000001)throw Error('Keep a nonempty crop rectangle inside the page.')
   for(const n of selected()){const p=doc.getPage(n-1),a=location(p,x,y),b=location(p,x+w,y+h);p.setCropBox(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.abs(a.x-b.x),Math.abs(a.y-b.y))};break
  }
  case 'resize-pdf':{
   const [w,h]=size(o);for(const n of selected()){const p=doc.getPage(n-1), old=p.getMediaBox();const sx=w/old.width,sy=h/old.height;p.scale(sx,sy);const newbox=p.getMediaBox();p.setMediaBox(newbox.x,newbox.y,w,h)}
   break
  }
  case 'edit-metadata':{
   if(o.title!==undefined)doc.setTitle(String(o.title));if(o.author!==undefined)doc.setAuthor(String(o.author));if(o.subject!==undefined)doc.setSubject(String(o.subject));if(o.keywords!==undefined)doc.setKeywords(String(o.keywords).split(',').map(x=>x.trim()));break
  }
  case 'pdf-information':{
   const content=[`Filename: ${files[0].name}`,`Size: ${bytes.length} bytes`,`Pages: ${total}`,`Title: ${doc.getTitle()??'—'}`,`Author: ${doc.getAuthor()??'—'}`,`Subject: ${doc.getSubject()??'—'}`,`Keywords: ${doc.getKeywords()??'—'}`,...doc.getPages().map((p,i)=>`Page ${i+1}: ${p.getWidth().toFixed(2)} × ${p.getHeight().toFixed(2)} pt; rotation ${p.getRotation().angle}°`)].join('\n')
   return[output(base+'-information.txt',encoder.encode(content),'text/plain')]
  }
  case 'watermark-pdf':case 'page-numbers':case 'sign-pdf':case 'annotate-pdf':{
   const font=await doc.embedFont(id==='sign-pdf'?StandardFonts.TimesRomanItalic:StandardFonts.Helvetica)
   if(id==='sign-pdf'||id==='annotate-pdf'){
    const marks=o.annotations
    if(!Array.isArray(marks)||!marks.length)throw Error('Place at least one signature or annotation on the page.')
    for(const m of marks){
     const p=doc.getPage(pages([m.page??1],total,false)[0]-1), x=num(m.x,.25,0,1), y=num(m.y,.5,0,1), a=location(p,x,y), c=color(m.color), fs=num(m.size,20,6,100), angle=p.getRotation().angle
     const w=num(m.width,.20,.001,1),h=num(m.height,.07,.001,1), b=location(p,Math.min(1,x+w),Math.min(1,y+h))
     if(m.kind==='image'){
      let blob:Blob
      if(m.image instanceof Blob)blob=m.image
      else if(/^data:image\/(?:png|jpeg|webp);base64,/i.test(String(m.image))){const raw=atob(String(m.image).split(',')[1]);blob=new Blob([Uint8Array.from(raw,x=>x.charCodeAt(0))]);}
      else throw Error('Choose a JPG, PNG or WebP signature image.')
      const im=await image(doc,blob); const b0=location(p,x,Math.min(1,y+h)); const wr=Math.abs(angle%180)===90?p.getCropBox().height:p.getCropBox().width; const hr=Math.abs(angle%180)===90?p.getCropBox().width:p.getCropBox().height;
      p.drawImage(im,{...b0,width:w*wr,height:h*hr,rotate:degrees(angle)})
     }else if(m.kind==='highlight'||m.kind==='rect'){
      p.drawRectangle({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y),...(m.kind==='highlight'?{color:c,opacity:.25}:{borderColor:c,borderWidth:1.5})})
     }else if(m.kind==='draw'){
      if(!Array.isArray(m.points)||m.points.length<2)throw Error('Draw a continuous mark before exporting.')
      for(let i=1;i<Math.min(10000,m.points.length);i++){const pt=(x:any)=>location(p,num(x.x??x[0],0,0,1),num(x.y??x[1],0,0,1));p.drawLine({start:pt(m.points[i-1]),end:pt(m.points[i]),thickness:num(m.thickness,2,.5,12),color:c})}
     }else {const label=nonempty(m.text,'annotation text');p.drawText(label,{...a,font,size:fs,color:c,rotate:degrees(angle)})}
    }
   }else{
    const list=selected()
    for(const [i,n] of list.entries()){
     const p=doc.getPage(n-1),angle=p.getRotation().angle,b=p.getCropBox(), vw=Math.abs(angle%180)===90?b.height:b.width;
     const fs=num(o.size,id==='page-numbers'?11:34,6,120)
     const k=Math.floor(num(o.start,1,0,100000))+i
     const label=id==='watermark-pdf'?String(o.text??'').trim():o.style==='total'?k+' / '+list.length:o.style==='page'?'Page '+k:String(k)
     const pos=String(o.position??'bottom-center')
     const y=num(o.y,id==='watermark-pdf'?.5:pos.startsWith('top')?.05:.95,0,1)
     const dx=id==='watermark-pdf'?0:pos.endsWith('left')?.05:pos.endsWith('right')?.95:0.5
     if(id==='watermark-pdf'&&o.image){const im=await image(doc,o.image); const w=vw*.35, h=w*im.height/im.width; const pt=location(p,num(o.x,.325,0,1),y); p.drawImage(im,{...pt,width:w,height:h,rotate:degrees(angle),opacity:num(o.opacity,.3,.05,1)});continue}
     const width=font.widthOfTextAtSize(nonempty(label,'watermark text'),fs)/vw
     const x=num(o.x,id==='watermark-pdf'?Math.max(.03,(1-width)/2):Math.max(.02,dx-width*(pos.endsWith('left')?0:pos.endsWith('right')?1:.5)),0,1)
     p.drawText(label,{...location(p,x,y),font,size:fs,color:color(o.color),opacity:num(o.opacity,id==='watermark-pdf'?.25:1,.05,1),rotate:degrees(angle+num(o.angle,0,-180,180))})
    }
   }
   break
  }
  default:throw Error('This tool is not available.')
 }
 progress(90)
 return[await save(d,`${base}-${id.replace(/-pdf$/,'')}.pdf`)]
}
