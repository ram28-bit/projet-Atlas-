import samples from './samples.json';
import {basename,category,imports,isCode,isTest,MAX_BYTES,MAX_FILES,resolveImport,role} from './source.js';
export {samples,basename,category,isTest,role};
export const localToolsAvailable = import.meta.env.VITE_ATLAS_HOSTED !== 'true';
export type FileDoc = {path:string;text:string};
export type Edge = {from:string;to:string;label:string;line?:number;toLine?:number};
export type Finding = {file:string;line?:number;issue:string;reason:string;fix:string;before?:string;after?:string;proof?:string;severity?:string;target?:string};
export type Result = {file:string;name:string;status:string;expected?:string;got?:string;reason?:string};
export type Project = {name:string;files:FileDoc[];edges:Edge[];entry:string;flow:string[];steps:string[];output:string;sample?:typeof samples[number];issues:Finding[];algorithms:any[];results:Result[];total:number;paths:string[];partial:string;scanNote:string};
type Input = {name:string;files:FileDoc[];paths:string[];omitted?:boolean};
type Progress = (label:string)=>void;
export async function api(endpoint:string,files:FileDoc[]){
  const response = await fetch('/api/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({files})});
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Start the local Project Atlas server to use this tool.');
  const data = await response.json();
  if(!response.ok) throw Error(data.error || 'The local analyzer could not finish.');
  return data;
}
const fileScore=(p:string)=> (/(^|\/)(main|app|index|server|dashboard)\./i.test(p)?8:0)+(isTest(p)?5:0)+(/readme\.md$/i.test(p)?3:0);
function choose<T extends {path:string;size?:number}>(entries:T[]){
  return entries.filter(e=>isCode(e.path) && (e.size??0)<=MAX_BYTES).sort((a,b)=>fileScore(b.path)-fileScore(a.path)||a.path.localeCompare(b.path)).slice(0,MAX_FILES);
}
export async function localFiles(entries:{path:string;file:File}[],name:string,progress:Progress):Promise<Input>{
  progress('Reading '+entries.length+' files…');
  const files=await Promise.all(choose(entries.map(e=>({...e,size:e.file.size}))).map(async e=>({path:e.path,text:await e.file.text()})));
  return {name,files,paths:entries.map(e=>e.path)};
}
export async function fromZip(file:File,progress:Progress):Promise<Input>{
  if(file.size>64*1024*1024)throw Error('Choose a ZIP smaller than 64 MB, or choose the project folder.');
  progress('Opening '+file.name+'…');
  const {Unzip,UnzipInflate}=await import('fflate');
  const files:FileDoc[]=[], paths:string[]=[];
  const decoder=new TextDecoder();
  const unzip=new Unzip(entry=>{
    if(entry.name.endsWith('/') || /(?:^|\/)\.\.(?:\/|$)|^\/|[\\:\0]/.test(entry.name))return;
    if(paths.length>=30000)throw Error('This archive is too large. Choose a project subfolder.');
    paths.push(entry.name);
    if(files.length>=MAX_FILES || !isCode(entry.name) || (entry.originalSize??0)>MAX_BYTES)return;
    const chunks:Uint8Array[]=[];let size=0;
    entry.ondata=(err,bytes,last)=>{
      if(err)throw err;
      size+=bytes.length;
      if(size>MAX_BYTES){chunks.length=0;entry.terminate();return}
      chunks.push(bytes);
      if(last){const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length}files.push({path:entry.name,text:decoder.decode(data)})}
    };entry.start();
  });
  unzip.register(UnzipInflate);
  const bytes=new Uint8Array(await file.arrayBuffer());for(let i=0;i<bytes.length;i+=4096)unzip.push(bytes.subarray(i,i+4096),i+4096>=bytes.length);
  const prefix=paths[0]?.split('/')[0]+'/';
  const strip=paths.length>0&&paths.every(p=>p.startsWith(prefix));
  return {name:strip?prefix.slice(0,-1):file.name.replace(/\.zip$/i,''),files:files.map(f=>({...f,path:strip?f.path.slice(prefix.length):f.path})),paths:paths.map(p=>strip?p.slice(prefix.length):p)};
}
export async function fromDrop(items:DataTransferItem[],fallback:File[],progress:Progress):Promise<Input>{
  const roots=items.map(i=>i.webkitGetAsEntry?.()).filter(Boolean);
  if(!roots.length || roots.every(r=>r.isFile)){
    if(fallback.length===1 && /\.zip$/i.test(fallback[0].name))return fromZip(fallback[0],progress);
    return localFiles(fallback.map(file=>({path:file.name,file})),fallback[0]?.name||'Project',progress);
  }
  const entries:{path:string;file:File}[]=[];
  async function visit(entry:FileSystemEntry,path:string){
    if(/^(node_modules|\.git|vendor|dist|build|__pycache__)$/.test(entry.name))return;
    if(entry.isFile){const file=await new Promise<File>((ok,fail)=>(entry as FileSystemFileEntry).file(ok,fail));entries.push({file,path});return}
    const reader=(entry as FileSystemDirectoryEntry).createReader();let batch;
    do{batch=await new Promise<FileSystemEntry[]>((ok,fail)=>reader.readEntries(ok,fail));for(const child of batch)await visit(child,path?path+'/'+child.name:child.name)}while(batch.length);
  }
  for(const entry of roots)await visit(entry,roots.length===1?'':entry.name);
  return localFiles(entries,roots[0].name,progress);
}
export async function fromGit(raw:string,progress:Progress):Promise<Input>{
  let url:URL;try{url=new URL(/^github\.com\//i.test(raw)?'https://'+raw:raw)}catch{throw Error('Enter a GitHub link such as https://github.com/owner/project.')}
  const parts=url.pathname.replace(/\/$/,'').slice(1).split('/');
  if(url.hostname!=='github.com'||parts.length!==2||parts.some(p=>!/^[-\w.]+$/.test(p)))throw Error('Paste the main page of a public GitHub repository.');
  const root='https://api.github.com/repos/'+parts[0]+'/'+parts[1].replace(/\.git$/,'');
  async function json(url:string){const r=await fetch(url);if(!r.ok)throw Error(r.status===404?'Repository not found. Check the link or upload a folder.':'GitHub returned '+r.status+'. Try again or upload a folder.');return r.json()}
  progress('Reading the repository tree…');
  const repo=await json(root);const tree=await json(root+'/git/trees/'+encodeURIComponent(repo.default_branch)+'?recursive=1');
  const items=tree.tree.filter(e=>e.type==='blob');const selected=choose(items) as {path:string;sha:string}[];const files:FileDoc[]=[];
  for(let i=0;i<selected.length;i+=8){progress('Reading files '+(i+1)+'–'+Math.min(selected.length,i+8)+' of '+selected.length+'…');
    const batch=await Promise.allSettled(selected.slice(i,i+8).map(async item=>{
      const r=await fetch(root+'/git/blobs/'+item.sha,{headers:{Accept:'application/vnd.github.raw+json'}});if(!r.ok)throw Error();return {path:item.path,text:await r.text()};
    }));for(const r of batch)if(r.status==='fulfilled')files.push(r.value);
  }
  if(selected.length&&!files.length)throw Error('GitHub could not deliver the files. Try uploading the folder.');
  return {name:repo.name,files,paths:items.map(e=>e.path),omitted:tree.truncated};
}
export function makeProject(input:Input,sample?:typeof samples[number]):Project {
  const {files,name,paths}=input;if(!files.length)throw Error('No supported source files were found. Choose a folder with source code or explore a sample.');
  const known=new Set(files.map(f=>f.path));const edges:Edge[]=[];
  for(const f of files)for(const spec of imports(f.text,f.path)){
    const to=resolveImport(f.path,spec,known);
    if(to && to!==f.path&&!edges.some(e=>e.from===f.path&&e.to===to))edges.push({from:f.path,to,label:'imports',line:f.text.split('\n').findIndex(l=>l.includes(spec))+1});
  }
  if(sample?.id==='todo')edges.push({from:'src/api.js',to:'server/routes/todos.js',label:'POST /todos',line:2,toLine:26});
  const entry=sample?.flow[0]||[...files].sort((a,b)=>fileScore(b.path)-fileScore(a.path)).find(f=>!isTest(f.path)&&category(f)!=='support')?.path||files[0].path;
  const flow=[entry];while(flow.length<8){const next=edges.find(e=>e.from===flow.at(-1)&&!flow.includes(e.to));if(!next)break;flow.push(next.to)}
  const readme=files.find(f=>/^(?:.*\/)?readme\.md$/i.test(f.path));
  const about=readme?.text.split('\n').find(l=>/^[\w]/.test(l.trim()) && l.length>20);
  const eligible=paths.filter(isCode).length;
  return {name,files,paths,edges,entry,flow:sample?.flow||flow,steps:sample?.steps||[],output:sample?.output||about?.slice(0,280)||'Open the entry file to see what the project produces.',sample,issues:sample?.findings||[],algorithms:[],results:sample?.tests||[],total:paths.length,partial:files.length<eligible||input.omitted?'Partial map. Loaded '+files.length+' of '+eligible+' supported paths'+(input.omitted?' from a truncated directory listing.':'.'):'',scanNote:''};
}
export function parseTests(output:string):Result[]{
  const rows:Result[]=[];
  for(const m of output.matchAll(/^(.+?\.py)::(.+?)\s+(PASSED|FAILED|SKIPPED|ERROR|XFAIL|XPASS)(?=\s|$)/gm)) rows.push({file:m[1],name:m[2],status:({PASSED:'Passed',FAILED:'Failed',SKIPPED:'Skipped',ERROR:'Error',XFAIL:'Expected failure',XPASS:'Unexpected pass'})[m[3]]});
  for(const m of output.matchAll(/^(?:ok|not ok) \d+ - (.+?)(\s+# SKIP.*)?$/gm)) rows.push({file:'Node test runner',name:m[1],status:m[2]?'Skipped':m[0].startsWith('not')?'Failed':'Passed'});
  for(const m of output.matchAll(/^([✔✖﹣]) (.+?) \([\d.]+ms\)/gm)) rows.push({file:'Node test runner',name:m[2],status:m[1]==='✔'?'Passed':m[1]==='✖'?'Failed':'Skipped'});
  return rows;
}

