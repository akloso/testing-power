import {cp,mkdir} from 'node:fs/promises';
await mkdir('public',{recursive:true});
for(const folder of ['cmaps','standard_fonts']) await cp('node_modules/pdfjs-dist/'+folder,'public/'+folder,{recursive:true});
await mkdir('public/licenses',{recursive:true});
for(const [label,path] of Object.entries({
  React:'react/LICENSE', ReactDOM:'react-dom/LICENSE', Lucide:'lucide-react/LICENSE',
  PDFLib:'pdf-lib/LICENSE.md', PDFjs:'pdfjs-dist/LICENSE', JSZip:'jszip/LICENSE.markdown',
  Manrope:'@fontsource-variable/manrope/LICENSE', NotoSans:'@fontsource/noto-sans/LICENSE',
  NotoDevanagari:'@fontsource/noto-sans-devanagari/LICENSE',
})) await cp('node_modules/'+path,'public/licenses/'+label+'.txt');
