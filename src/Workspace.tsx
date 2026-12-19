import {useEffect,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import {openPDF,renderPage} from './renderer';
import './workspace.css';

type Page={page:number;rotation:number;key:number};
type Output={name:string;bytes:Uint8Array;type:string};
type Mark={x:number;y:number;w:number;h:number;page:number;text:string;color:string;size:number;kind:string;dataUrl?:string;points?:{x:number;y:number}[]};
const images:Record<string,string>={'jpg-to-pdf':'image/jpeg','png-to-pdf':'image/png','webp-to-pdf':'image/webp'};
const pageTools=new Set(['extract-pages','remove-pages','rotate-pdf','duplicate-pages','pdf-to-jpg','pdf-to-png','split-pdf','crop-pdf','resize-pdf']);
const orderTools=new Set(['organize-pdf']);
const markTools=new Set(['sign-pdf','annotate-pdf']);
const mimeExt:Record<string,string>={'image/jpeg':'.jpg,.jpeg','image/png':'.png','image/webp':'.webp'};
const urlOf=(bytes:Uint8Array,type:string)=>URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type}));
function move<T,>(a:T[],i:number,j:number){const b=[...a];if(i<0||j<0||i>=b.length||j>=b.length)return b;const [v]=b.splice(i,1);b.splice(j,0,v);return b;}
function save(name:string,bytes:Uint8Array,type:string){const url=urlOf(bytes,type);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function size(bytes:number){return bytes>=1048576?(bytes/1048576).toFixed(2)+' MB':(bytes/1024).toFixed(1)+' KB';}
function Preview({doc,num,scale,rotation=0}:{doc:Awaited<ReturnType<typeof openPDF>>;num:number;scale:number;rotation?:number}){
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{let active=true;let observer:IntersectionObserver|undefined;
    const el=ref.current;if(!el)return;
    const paint=()=>{void renderPage(doc,num,scale).then(canvas=>{if(active){canvas.style.transform='rotate('+rotation+'deg)';el.replaceChildren(canvas);}}).catch(()=>{if(active)el.textContent='Preview unavailable';});};
    if(typeof IntersectionObserver==='undefined')paint();else {observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer?.disconnect();paint();}},{rootMargin:'150px'});observer.observe(el);}
    return()=>{active=false;observer?.disconnect();el.replaceChildren();};
  },[doc,num,scale,rotation]);
  return <div ref={ref} className="pf-preview" aria-label={'Preview of page '+num}/>;
}
function ImageThumb({file}:{file:File}) {
  const [url,setUrl]=useState('');
  useEffect(()=>{const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u);},[file]);
  return url?<img className="pf-file-thumb" src={url} alt="" loading="lazy"/>:null;
}
function PDFThumb({file}:{file:File}) {
  const box=useRef<HTMLDivElement>(null);
  const [pages,setPages]=useState(0);
  useEffect(()=>{
    const el=box.current;if(!el)return;
    let active=true;let loading:Awaited<ReturnType<typeof openPDF>>|undefined;
    setPages(0);
    async function paint(){
      try {
        loading=await openPDF(new Uint8Array(await file.arrayBuffer()));
        if(!active)return;
        setPages(loading.numPages);
        const canvas=await renderPage(loading,1,.10);
        if(active)el?.replaceChildren(canvas);
      }catch{if(active&&el)el.textContent='No preview';}
      finally {if(loading)void loading.loadingTask.destroy().catch(()=>{});}
    }
    if(typeof IntersectionObserver==='undefined'){void paint();return()=>{active=false;};}
    const o=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){o.disconnect();void paint();}});
    o.observe(el);
    return()=>{active=false;o.disconnect();el.replaceChildren();};
  },[file]);
  return <div className="pf-file-pdf"><div ref={box} className="pf-file-preview" aria-label="First page preview"/>{pages>0&&<small>{pages} {pages===1?'page':'pages'}</small>}</div>;
}
export default function Workspace({id}:{id:string}){
  const [files,setFiles]=useState<File[]>([]),[notices,setNotices]=useState(''),[error,setError]=useState(''),[drag,setDrag]=useState(false);
  const [doc,setDoc]=useState<Awaited<ReturnType<typeof openPDF>>|null>(null),[page,setPage]=useState(1),[zoom,setZoom]=useState(1),[order,setOrder]=useState<Page[]>([]),[selected,setSelected]=useState<number[]>([]);
  const [opts,setOpts]=useState<Record<string,any>>({}),[marks,setMarks]=useState<Mark[]>([]);
  const [outputs,setOutputs]=useState<Output[]>([]),[busy,setBusy]=useState(false),[progress,setProgress]=useState<number|null>(null),[archiveBusy,setArchiveBusy]=useState(false),[previewBusy,setPreviewBusy]=useState(false),[resultName,setResultName]=useState('');
  const input=useRef<HTMLInputElement>(null),drawing=useRef<HTMLCanvasElement>(null),pointer=useRef<{x:number;y:number}|null>(null),stroke=useRef<{x:number;y:number}[]>([]),pageKey=useRef(0),transfer=useRef(-1);
  const imageType=images[id],isText=id==='text-to-pdf',multiple=id==='merge-pdf'||!!imageType,visual=markTools.has(id)||id==='crop-pdf',showPages=orderTools.has(id)||pageTools.has(id)||visual;
  const first=files[0];
  function field(key:string,val:unknown){setOpts(o=>({...o,[key]:val}));setOutputs([]);}
  useEffect(()=>{if(!first||imageType||isText){setDoc(null);setOrder([]);return;}let active=true;let pdf:Awaited<ReturnType<typeof openPDF>>|undefined;
    setDoc(null);setPreviewBusy(true);setPage(1);setSelected([]);setOrder([]);setMarks([]);setOpts(o=>({...o,pages:undefined}));
    void first.arrayBuffer().then(b=>openPDF(new Uint8Array(b))).then(d=>{pdf=d;if(!active){void d.loadingTask.destroy();return;}setDoc(d);setOrder(Array.from({length:d.numPages},(_,n)=>({page:n+1,rotation:0,key:pageKey.current++})));}).catch(e=>{if(active)setError(/password/i.test(String(e))?'This document is password-protected. Choose an unprotected copy.':'This PDF could not be read. It may be incomplete or corrupted.');}).finally(()=>{if(active)setPreviewBusy(false);});return()=>{active=false;if(pdf)void pdf.loadingTask.destroy();};
  },[first,imageType,isText]);
  function upload(items:FileList|File[]){setError('');setOutputs([]);const list=Array.from(items),next=multiple?[...files]:[];const warnings:string[]=[];
    for(const f of list){const ext=f.name.split('.').pop()?.toLowerCase();const valid=imageType?mimeExt[imageType].split(',').includes('.'+ext):ext==='pdf';if(!valid){warnings.push(f.name+': wrong file format');continue;}if(!f.size||f.size>125*1024*1024){warnings.push(f.name+': empty file or exceeds the 125 MB browser safety limit');continue;}if(next.some(a=>a.name===f.name&&a.size===f.size&&a.lastModified===f.lastModified)){warnings.push(f.name+': duplicate skipped');continue;}next.push(f);if(!multiple)break;}
    if(next.length)setFiles(next);setNotices(warnings.join('. '));if(input.current)input.current.value='';
  }
  function choose(n:number){const add=selected.includes(n)?selected.filter(p=>p!==n):[...selected,n].sort((a,b)=>a-b);setSelected(add);field('pages',add.join(','));setPage(n);}
  const txt=(label:string,key:string,placeholder?:string,def='')=><label>{label}<input value={opts[key]??def} placeholder={placeholder} onChange={e=>field(key,e.target.value)}/></label>;
  const number=(label:string,key:string,def:number,min:number,max:number,step=1)=><label>{label}<input type="number" min={min} max={max} step={step} value={opts[key]??def} onChange={e=>field(key,e.target.valueAsNumber)}/></label>;
  const select=(label:string,key:string,values:[string,string][],def=values[0][0])=><label>{label}<select value={opts[key]??def} onChange={e=>field(key,e.target.value)}>{values.map(([val,name])=><option value={val} key={val}>{name}</option>)}</select></label>;
  const color=(label:string,key='color')=><label>{label}<input type="color" value={opts[key]??'#145841'} onChange={e=>field(key,e.target.value)}/></label>;
  const sizes:[string,string][]=[['A4','A4'],['A3','A3'],['Letter','US Letter'],['custom','Custom']];
  function pos(e:ReactPointerEvent<HTMLElement>){const r=e.currentTarget.getBoundingClientRect();return {x:Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))};}
  function start(e:ReactPointerEvent<HTMLDivElement>){if(!visual||e.button!==0)return;const p=pos(e);pointer.current=p;stroke.current=[p];e.currentTarget.setPointerCapture(e.pointerId);}
  function end(e:ReactPointerEvent<HTMLDivElement>){const p=pointer.current;if(!p)return;pointer.current=null;const q=pos(e),x=Math.min(p.x,q.x),y=Math.min(p.y,q.y),w=Math.max(.015,Math.abs(q.x-p.x)),h=Math.max(.015,Math.abs(q.y-p.y));
    if(id==='crop-pdf'){setOpts(o=>({...o,crop:{x,y,w,h,width:w,height:h},x,y,width:w,height:h}));return;}
    const kind=id==='sign-pdf'?'signature':opts.kind??'text';
    const mark={x,y,w:w===.015?.24:w,h:h===.015?.08:h,page,text:opts.markText??'',color:opts.color??'#145841',size:opts.fontSize??18,kind,dataUrl:id==='sign-pdf'&&opts.signType!=='type'?opts.signature:undefined,points:[...stroke.current,q]};
    setMarks(prev=>[...prev,mark]);setOutputs([]);
  }
  async function run(e:React.FormEvent){e.preventDefault();setError('');setOutputs([]);setProgress(null);setBusy(true);try{const {runTool}=await import('./engine');const config={...opts,rotation:Number(opts.rotation??90),position:id==='page-numbers'?(opts.placement??'bottom-center'):opts.position??(doc?doc.numPages+1:1),crop:opts.crop??{x:0,y:0,width:1,height:1},order,annotations:marks.map(m=>({...m,width:m.w,height:m.h,kind:m.kind==='signature'?(m.dataUrl?'image':'text'):m.kind,image:m.dataUrl}))};const result=await runTool(id,files,config,n=>setProgress(Math.min(100,n)));if(!result.length||result.some(x=>!x.bytes.length))throw new Error('No output was generated.');setOutputs(result);setResultName(result[0].name);}catch(err){const message=err instanceof Error?err.message:'The document could not be processed.';setError(message.length<260?message:'The document could not be processed. Try a smaller or different file.');}finally{setBusy(false);}}
  async function archive(){setArchiveBusy(true);try{const {default:JSZip}=await import('jszip');const z=new JSZip();outputs.forEach((o,i)=>z.file(outputs.some((b,j)=>j<i&&b.name===o.name)?(i+1)+'-'+o.name:o.name,o.bytes));save('paperflow-results.zip',await z.generateAsync({type:'uint8array'}),'application/zip');}catch{setError('Could not create a ZIP. Download the files individually.');}finally{setArchiveBusy(false);}}
  return <form className="pf-workspace" onSubmit={run} aria-label="PDF tool workspace">
    {!isText&&<div className={'pf-drop'+(drag?' is-drag':'')} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);if(!busy)upload(e.dataTransfer.files);}}>
      <div className="pf-drop-symbol" aria-hidden="true">↑</div><strong>{files.length?'Add or replace files':'Drop '+(imageType?'images':'PDF files')+' here'}</strong>
      <span>Files stay on this device.</span><button className="pf-primary" type="button" disabled={busy} onClick={()=>input.current?.click()}>{files.length?(multiple?'Add files':'Replace file'):'Choose '+(multiple?'files':'file')}</button>
      <input hidden ref={input} type="file" accept={imageType?(imageType+','+mimeExt[imageType]):'.pdf,application/pdf'} multiple={multiple} onChange={e=>{if(e.target.files)upload(e.target.files);}}/>
    </div>}
    {notices&&<p role="status">{notices}</p>}
    {files.length>0&&<ol className="pf-filelist">{files.map((f,i)=><li key={f.name+'-'+i} draggable={multiple&&!busy} onDragStart={()=>{transfer.current=i;}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();setFiles(a=>move(a,transfer.current,i));transfer.current=-1;setOutputs([]);}}>
      <div className="pf-file-ident">{imageType&&<ImageThumb file={f}/>} {id==='merge-pdf'&&<PDFThumb file={f}/>}<div><strong>{f.name}</strong><small>{size(f.size)}{i===0&&doc?' · '+doc.numPages+' pages':''}</small></div></div><div className="pf-row-actions">{multiple&&<><button type="button" aria-label={'Move '+f.name+' up'} disabled={!i||busy} onClick={()=>{setFiles(a=>move(a,i,i-1));setOutputs([]);}}>↑</button><button type="button" aria-label={'Move '+f.name+' down'} disabled={i===files.length-1||busy} onClick={()=>{setFiles(a=>move(a,i,i+1));setOutputs([]);}}>↓</button></>}<button type="button" disabled={busy} onClick={()=>{setFiles(a=>a.filter((_,j)=>j!==i));setOutputs([]);setError('');}} aria-label={'Remove '+f.name}>Remove</button></div>
    </li>)}</ol>}
    {previewBusy&&<p role="status">Opening PDF preview…</p>}
    {doc&&showPages&&<section className="pf-pages" aria-label="Page workspace">
      <div className="pf-workbar"><strong>Viewing page {page} of {doc.numPages}</strong><div className="pf-row-actions">{pageTools.has(id)&&<><button type="button" onClick={()=>{const p=Array.from({length:doc.numPages},(_,n)=>n+1);setSelected(p);field('pages',p.join(','));}}>Select all</button><button type="button" onClick={()=>{setSelected([]);field('pages','');}}>Clear selection</button></>}<button type="button" disabled={zoom<=.6} onClick={()=>setZoom(z=>z-.2)} aria-label="Zoom out">−</button><span>{Math.round(zoom*100)}%</span><button type="button" disabled={zoom>=1.8} onClick={()=>setZoom(z=>z+.2)} aria-label="Zoom in">+</button></div></div>
      <div className="pf-editor"><div className="pf-thumbs">{order.map((p,i)=><article key={p.key} draggable={orderTools.has(id)} onDragStart={()=>{transfer.current=i;}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();setOrder(a=>move(a,transfer.current,i));transfer.current=-1;setOutputs([]);}}>
        <button type="button" aria-pressed={pageTools.has(id)?selected.includes(p.page):page===p.page} onClick={()=>pageTools.has(id)?choose(p.page):setPage(p.page)}><Preview doc={doc} num={p.page} scale={.18} rotation={p.rotation}/><span>Page {p.page}</span></button>
        {orderTools.has(id)&&<div className="pf-row-actions"><button type="button" aria-label={'Move page '+p.page+' earlier'} disabled={!i} onClick={()=>setOrder(a=>move(a,i,i-1))}>↑</button><button type="button" aria-label={'Move page '+p.page+' later'} disabled={i===order.length-1} onClick={()=>setOrder(a=>move(a,i,i+1))}>↓</button><button type="button" aria-label={'Rotate page '+p.page} onClick={()=>setOrder(a=>a.map((v,j)=>j===i?{...v,rotation:(v.rotation+90)%360}:v))}>↻</button><button type="button" aria-label={'Duplicate page '+p.page} onClick={()=>setOrder(a=>[...a.slice(0,i+1),{...p,key:pageKey.current++},...a.slice(i+1)])}>+</button><button type="button" aria-label={'Remove page '+p.page} disabled={order.length<=1} onClick={()=>setOrder(a=>a.filter((_,j)=>j!==i))}>×</button></div>}
      </article>)}</div>
      <div className="pf-sheet-scroll"><div className={'pf-sheet'+(visual?' is-visual':'')} onPointerDown={start} onPointerMove={e=>{if(pointer.current)stroke.current.push(pos(e));}} onPointerUp={end} onPointerCancel={()=>{pointer.current=null;}}>
        <Preview doc={doc} num={page} scale={zoom*.8}/>{id==='crop-pdf'&&opts.crop&&<i className="pf-crop" style={{left:opts.crop.x*100+'%',top:opts.crop.y*100+'%',width:(opts.crop.w??opts.crop.width)*100+'%',height:(opts.crop.h??opts.crop.height)*100+'%'}}/>}
        {marks.filter(m=>m.page===page).map((m,i)=>m.kind==='draw'&&m.points?.length?<svg key={i} className="pf-drawing" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><polyline points={m.points.map(p=>p.x*1000+','+p.y*1000).join(' ')} fill="none" stroke={m.color} strokeWidth="3"/></svg>:<span key={i} className={'pf-mark '+m.kind} style={{left:m.x*100+'%',top:m.y*100+'%',width:m.w*100+'%',height:m.h*100+'%',color:m.color}}>{m.dataUrl?<img src={m.dataUrl} alt="Placed signature"/>:m.kind==='highlight'||m.kind==='rect'?'':m.text}</span>)}
      </div></div></div>
    </section>}
    {!['merge-pdf','organize-pdf','reverse-pages','pdf-to-text','pdf-information'].includes(id)&&<fieldset className="pf-options" disabled={busy}><legend>Tool settings</legend>
      {isText&&<label>Text to put in your PDF<textarea required rows={8} value={opts.text??''} onChange={e=>field('text',e.target.value)}/></label>}
      {pageTools.has(id)&&id!=='crop-pdf'&&<>{txt('Page numbers or ranges','pages','e.g. 1, 3–5')}<small>Use commas between pages or ranges. You can also pick pages above.</small></>}
      {id==='split-pdf'&&<>{select('Split method','mode',[['ranges','Page ranges'],['individual','One file per page'],['interval','Groups of equal size']])}{opts.mode==='interval'&&number('Pages per file','interval',2,1,1000)}</>}
      {id==='rotate-pdf'&&select('Rotation','rotation',[['90','90° clockwise'],['180','180°'],['270','90° counterclockwise']])}
      {['duplicate-pages','blank-pages'].includes(id)&&<>{number('Insert before page (last page + 1 appends)','position',doc?doc.numPages+1:1,1,(doc?.numPages??1)+1)}{number('Number of copies or blank pages','count',1,1,100)}</>}
      {id==='resize-pdf'||imageType||id==='blank-pages'||isText ? <>{select('Page size','preset',sizes.map(([k,v])=>[k.toLowerCase(),v]))}{opts.preset==='custom'&&<>{number('Width (pt)','width',595,36,4000)}{number('Height (pt)','height',842,36,4000)}</>}{!!imageType&&<>{select('Orientation','orientation',[['portrait','Portrait'],['landscape','Landscape']])}{number('Margin (pt)','margin',24,0,144)}</>}</>:null}
      {['pdf-to-jpg','pdf-to-png','compress-pdf'].includes(id)&&<>{id==='compress-pdf'&&<>{select('Compression method','mode',[['preserve','Preserve searchable text and structure'],['raster','Rasterize (may lose text, links and vectors)']])}<small>Preserve mode may not make some PDFs smaller.</small></>}{(id!=='compress-pdf'||opts.mode==='raster')&&number('Resolution scale','scale',1.5,.5,3,.25)}{(id==='pdf-to-jpg'||opts.mode==='raster')&&number('Image quality (0.1–1)','quality',.75,.1,1,.05)}</>}
      {id==='crop-pdf'&&<><p>Drag a rectangle on the preview. The same relative crop applies across the selected pages.</p>{(['x','y','width','height'] as const).map((k,i)=><label key={k}>{['Left','Top','Width','Height'][i]} (0–1)<input type="number" step=".01" min={0} max={1} value={opts.crop?.[k]??(i<2?0:1)} onChange={e=>{const v=e.target.valueAsNumber;setOpts(o=>({...o,crop:{x:0,y:0,width:1,height:1,...o.crop,[k]:v,[k==='width'?'w':k==='height'?'h':k]:v}}));setOutputs([]);}}/></label>)}{txt('Optional page ranges','pages','Leave blank for all pages')}</>}
      {id==='watermark-pdf'&&<>{txt('Watermark text','text','e.g. DRAFT')}{number('Text size','size',32,8,120)}{color('Text color')}{number('Opacity','opacity',.25,.05,1,.05)}<label>Or select a PNG/JPG watermark<input type="file" accept="image/png,image/jpeg" onChange={e=>{const f=e.target.files?.[0];if(f){field('image',f);}}}/></label></>}
      {id==='page-numbers'&&<>{number('Start numbering at','start',1,0,999)}{select('Numbering style','style',[['plain','1, 2, 3'],['page','Page 1'],['total','1 / total']])}{select('Position','placement',[['bottom-center','Bottom center'],['bottom-left','Bottom left'],['bottom-right','Bottom right'],['top-center','Top center']])}</>}
      {id==='edit-metadata'&&<>{txt('Title','title')}{txt('Author','author')}{txt('Subject','subject')}{txt('Keywords (comma-separated)','keywords')}</>}
      {visual&&id!=='crop-pdf'&&<><p>Choose your settings, then click or drag on the PDF to place the mark.</p>
        {id==='annotate-pdf'&&select('Annotation type','kind',[['text','Text'],['highlight','Highlight'],['rect','Rectangle'],['draw','Freehand']])}
        {id==='sign-pdf'&&select('Signature type','signType',[['type','Type'],['draw','Draw'],['upload','Upload image']])}
        {(id==='annotate-pdf'&&(!opts.kind||opts.kind==='text')||id==='sign-pdf'&&(!opts.signType||opts.signType==='type'))&&txt(id==='sign-pdf'?'Signature text':'Annotation text','markText')}
        {id==='sign-pdf'&&opts.signType==='upload'&&<label>Signature image<input type="file" accept="image/png,image/jpeg" onChange={e=>{const f=e.target.files?.[0];if(f){const r=new FileReader();r.onload=()=>field('signature',String(r.result));r.readAsDataURL(f);}}}/></label>}
        {id==='sign-pdf'&&opts.signType==='draw'&&<><canvas ref={drawing} width={400} height={120} className="pf-sign-pad" aria-label="Draw signature" onPointerDown={e=>{const c=e.currentTarget,r=c.getBoundingClientRect(),x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;const ctx=c.getContext('2d');if(!ctx)return;ctx.beginPath();ctx.moveTo(x,y);ctx.strokeStyle=opts.color??'#145841';ctx.lineWidth=2;c.setPointerCapture(e.pointerId);}} onPointerMove={e=>{const c=e.currentTarget;if(!c.hasPointerCapture(e.pointerId)||!e.buttons)return;const r=c.getBoundingClientRect(),ctx=c.getContext('2d');ctx?.lineTo((e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height);ctx?.stroke();}} onPointerUp={e=>field('signature',e.currentTarget.toDataURL('image/png'))}/><button type="button" onClick={()=>{drawing.current?.getContext('2d')?.clearRect(0,0,400,120);field('signature','');}}>Clear sketch</button></>}
        {color('Mark color')}{number('Text size','fontSize',18,8,120)}<button type="button" disabled={!marks.length} onClick={()=>{setMarks(a=>a.slice(0,-1));setOutputs([]);}}>Undo last mark</button>
        <div className="pf-place-controls">{number('Placement X (%)','placeX',10,0,95)}{number('Placement Y (%)','placeY',15,0,95)}{number('Width (%)','placeW',30,1,100)}{number('Height (%)','placeH',12,1,100)}<button type="button" onClick={()=>{setMarks(a=>[...a,{x:(opts.placeX??10)/100,y:(opts.placeY??15)/100,w:(opts.placeW??30)/100,h:(opts.placeH??12)/100,page,text:opts.markText??'',color:opts.color??'#145841',size:opts.fontSize??18,kind:id==='sign-pdf'?'signature':opts.kind??'text',dataUrl:id==='sign-pdf'&&opts.signType!=='type'?opts.signature:undefined}]);setOutputs([]);}}>Place on current page</button></div>
      </>}
    </fieldset>}
    {error&&<p className="pf-error" role="alert">{error}</p>}
    <div className="pf-process"><button className="pf-primary" type="submit" disabled={busy||previewBusy||(!isText&&!files.length)||(!imageType&&!isText&&!doc)||(markTools.has(id)&&!marks.length)}>{busy?'Processing…':id==='pdf-information'?'Inspect PDF':'Process '+(isText?'text':'files')}</button><span>Private processing on your device</span></div>
    {busy&&<div role="status"><progress max={100} value={progress??undefined}/><span>{progress===null?'Working…':Math.round(progress)+'%'}</span></div>}
    {!!outputs.length&&<section className="pf-results" aria-label="Results" aria-live="polite"><h2>{id==='pdf-information'?'PDF information':'Your output is ready'}</h2>
      {id==='pdf-information'&&<pre>{new TextDecoder().decode(outputs[0].bytes)}</pre>}
      {id==='compress-pdf'&&first&&<><p>Method: {opts.mode==='raster'?'Raster compression. Searchable text, links and vector detail may be lost.':'Structure-preserving optimization.'}</p><p>Original: {size(first.size)} · Output: {size(outputs[0].bytes.length)} · {outputs[0].bytes.length<first.size?((1-outputs[0].bytes.length/first.size)*100).toFixed(1)+'% smaller':'Not smaller; keep the original if size is your priority.'}</p></>}
      {outputs.length===1&&<label>Download filename<input value={resultName} onChange={e=>setResultName(e.target.value)}/></label>}
      <ul>{outputs.map((o,i)=><li key={i}><span>{o.name} · {size(o.bytes.length)}</span><button type="button" onClick={()=>save((outputs.length===1&&resultName.trim()?resultName:o.name).replace(/[\\/:*?"<>|]/g,'_'),o.bytes,o.type)}>Download</button></li>)}</ul>
      {outputs.length>1&&<button className="pf-primary" type="button" disabled={archiveBusy} onClick={()=>void archive()}>{archiveBusy?'Making ZIP…':'Download all as ZIP'}</button>}<button type="button" onClick={()=>{setFiles([]);setOpts({});setMarks([]);setDoc(null);setError('');setOutputs([]);setNotices('');}}>Start over</button>
    </section>}
  </form>;
}
