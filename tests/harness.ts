import { PDFDocument, StandardFonts } from 'pdf-lib'
import { runTool } from '../src/engine'
import { openPDF } from '../src/renderer'

async function pdf(names=['ALPHA','BRAVO','CHARLIE']) {
  const d=await PDFDocument.create()
  const font=await d.embedFont(StandardFonts.Helvetica)
  const canvas=document.createElement('canvas')
  canvas.width=700; canvas.height=500
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#9386af';ctx.fillRect(0,0,700,500)
  const img=await d.embedPng(canvas.toDataURL())
  names.forEach((name,i)=>{
    const p=d.addPage([300+i*24,400-i*40])
    p.drawImage(img,{x:40,y:120,width:180,height:130})
    p.drawText(name,{x:42,y:42,size:22,font})
  })
  const field=d.getForm().createTextField('Sample field')
  field.addToPage(d.getPages()[0],{x:35,y:80,width:140,height:18})
  d.setTitle('Fixture original');d.setAuthor('Fixture author')
  return new File([new Uint8Array(await d.save())],'mixed.pdf',{type:'application/pdf'})
}
async function image(type:string) {
  const c=document.createElement('canvas');c.width=48;c.height=32
  const x=c.getContext('2d')!;x.fillStyle='#d99';x.fillRect(0,0,48,32)
  x.fillStyle='#143';x.fillRect(8,8,16,12)
  const blob=await new Promise<Blob>((ok,fail)=>c.toBlob(b=>b?ok(b):fail(new Error('encode')),type))
  return new File([blob], 'fixture.'+type.split('/')[1], {type})
}
async function inspect(bytes:Uint8Array) {
  const src=bytes.slice()
  const doc=await openPDF(src)
  try {
    const pages=[]
    for(let i=1;i<=doc.numPages;i++) {
      const p=await doc.getPage(i)
      const text=(await p.getTextContent()).items.map(t=>'str' in t?t.str:'').join(' ')
      pages.push({text,rotation:p.rotate,view:p.view})
    }
    const meta=await doc.getMetadata()
    return {pages,info:meta.info}
  } finally {await doc.loadingTask.destroy()}
}
async function execute(id:string,options:Record<string,unknown>,kind='pdf') {
  const input=kind==='pdf'?[await pdf()]:kind==='merge'?[await pdf(['ALPHA']),await pdf(['BRAVO','CHARLIE'])]:kind==='none'?[]:kind==='corrupt'?[new File(['%PDF broken'],'corrupt.pdf',{type:'application/pdf'})]:[await image(kind)]
  const result=await runTool(id,input,options,()=>{})
  return await Promise.all(result.map(async ({name,bytes,type})=>{
    const safeBytes=new Uint8Array(bytes)
    const header=new TextDecoder().decode(safeBytes.slice(0,6))
    if(header.startsWith('%PDF'))return {name,type,size:safeBytes.length,inputSize:input[0]?.size,...await inspect(safeBytes)}
    if(type==='image/jpeg'||type==='image/png'){
      const bitmap=await createImageBitmap(new Blob([safeBytes],{type}))
      const width=bitmap.width,height=bitmap.height;bitmap.close()
      return {name,type,size:safeBytes.length,width,height}
    }
    return {name,type,size:safeBytes.length,text:new TextDecoder().decode(safeBytes)}
  }))
}
Object.assign(window,{paperflowQA:{execute,fixture:async()=>[...new Uint8Array(await (await pdf()).arrayBuffer())]}})
