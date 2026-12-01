import {copyFile,mkdir} from 'node:fs/promises';
const dir=new URL('./dist/photo-dimension-note/',import.meta.url);
await mkdir(dir,{recursive:true});
for(const f of ['index.html','style.css','main.mjs','model.mjs']) await copyFile(new URL('./src/'+f,import.meta.url),new URL(f,dir));
console.log('dist/photo-dimension-note: 4 files copied');
