import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
let engine: Promise<typeof import('pdfjs-dist')> | undefined;
export async function openPDF(data:Uint8Array) {
  const lib = await (engine ??= import('pdfjs-dist'));
  lib.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = lib.getDocument({data:data.slice(),enableXfa:false,useWasm:false, docBaseUrl:undefined, cMapUrl:import.meta.env.BASE_URL+'cmaps/',cMapPacked:true,standardFontDataUrl:import.meta.env.BASE_URL+'standard_fonts/'});
  task.onPassword = () => { void task.destroy(); };
  try {
    return await task.promise;
  } catch(error) {
    if(data.length && new TextDecoder().decode(data.slice(0,1024)).includes('%PDF-') && /password|destroyed/i.test(String(error))) {
      throw new Error('This PDF is password-protected. Choose a copy you are authorized to open without a password.',{cause:error});
    }
    throw error;
  }
}
export async function renderPage(doc:PDFDocumentProxy,pageNo:number,scale:number) {
  const page=await doc.getPage(pageNo);
  const natural=page.getViewport({scale:1});
  const safe=Math.min(scale,4096/Math.max(natural.width,natural.height),Math.sqrt(12000000/(natural.width*natural.height)));
  const viewport=page.getViewport({scale:safe});
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.ceil(viewport.width)); canvas.height=Math.max(1,Math.ceil(viewport.height));
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx) throw new Error('This browser could not allocate a preview canvas.');
  await page.render({canvas,canvasContext:ctx,viewport}).promise;
  return canvas;
}
