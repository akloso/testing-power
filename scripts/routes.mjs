import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tools} from '../src/tools.ts';
const origin='https://akloso.github.io/testing-power/';
const html=await readFile('dist/app/index.html','utf8');
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const info=[
 ['about','About PaperFlow','About the free browser workspace and its open-source dependencies.'],
 ['privacy','Privacy','How PaperFlow handles documents, browser memory, and website requests.'],
 ['terms','Terms of use','Guidelines for working with PDFs and checking your outputs.'],
 ['faq','Frequently asked questions','Answers about local PDF processing, limits, and accounts.'],
];
const routes=[['','Free, private PDF tools','Merge, split, convert, and edit PDFs in your browser. No account or document uploads.'],...tools,...info];
const all=tools.map(([id,title])=>'<li><a href="'+origin+id+'/">'+escape(title)+'</a></li>').join('');
function page(id,title,desc,missing=false){
  const url=origin+(id?id+'/':'');
  let meta='<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' blob: data:; font-src \'self\'; connect-src \'self\'; worker-src \'self\' blob:; object-src \'none\'; base-uri \'self\'; form-action \'none\'"><meta property="og:type" content="website"><meta property="og:title" content="'+escape(title)+' | PaperFlow"><meta property="og:description" content="'+escape(desc)+'"><meta name="twitter:card" content="summary">';
  meta+=missing?'<meta name="robots" content="noindex">':'<link rel="canonical" href="'+url+'"><meta property="og:url" content="'+url+'">';
  const content='<main><h1>'+escape(title)+'</h1><p>'+escape(desc)+'</p><noscript><p>Enable JavaScript to process documents locally.</p></noscript>'+(id?'<a href="'+origin+'">All PDF tools</a>':'<ul>'+all+'</ul>')+'</main>';
  return html.replace(/<title>.*?<\/title>/,'<title>'+escape(title)+' | PaperFlow</title>').replace(/<meta name="description" content="[^"]*">/,'<meta name="description" content="'+escape(desc)+'">').replace('<!--PAPERFLOW_META-->',()=>meta).replace('<!--PAPERFLOW_CONTENT-->',()=>content);
}
for(const entry of routes){
 const [id,title,third,fourth]=entry;
 if(id)await mkdir('dist/'+id,{recursive:true});
 await writeFile('dist/'+(id?id+'/':'')+'index.html',page(id,title,fourth??third));
}
await writeFile('dist/404.html',page('404','Page not found','Return to the PaperFlow tool directory.',true));
await writeFile('dist/.nojekyll','');
await writeFile('dist/robots.txt','User-agent: *\nAllow: /\nSitemap: '+origin+'sitemap.xml\n');
await writeFile('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+routes.map(([id])=>'<url><loc>'+origin+(id?id+'/':'')+'</loc></url>').join('')+'</urlset>');

await rm('dist/app',{recursive:true});
