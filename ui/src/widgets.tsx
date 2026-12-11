import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import {ArrowRight,Check,ChevronRight,FileCode2,Search,X,TriangleAlert,CircleCheck,CornerDownLeft,Play,SquareTerminal} from 'lucide-react';
import {basename,category,FileDoc,Finding,isTest,Project,Result,role} from './project';
const Editor=lazy(()=>import('./editor'));
export function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
 const el=useRef<HTMLDialogElement>(null);useEffect(()=>{const d=el.current!;d.showModal();return()=>d.close()},[]);return <dialog ref={el} className="modal" aria-label={title} onCancel={close} onClick={e=>{if(e.target===el.current)close()}}><div className="dialog-inner"><div className="panel-title"><h2>{title}</h2><button className="icon-btn" aria-label="Close dialog" onClick={close}><X size={18}/></button></div>{children}</div></dialog>
}
export function Inspector({p,path,line=1,dark,onChoose,close}:{p:Project;path:string;line?:number;dark:boolean;onChoose:(p:string,l?:number)=>void;close:()=>void}){
 const file=p.files.find(f=>f.path===path);if(!file)return null;
 const outgoing=p.edges.filter(e=>e.from===path),incoming=p.edges.filter(e=>e.to===path);
 const readme=/readme/i.test(path)?file.text.split('\n').filter(l=>l.trim()&&!l.startsWith('#')).slice(0,4).join(' '):'';
 return <Modal title="File inspector" close={close}><div className="inspector-heading"><FileCode2/><div><h3>{basename(path)}</h3><code>{path}</code></div></div><p>{readme||role(file)}</p>{[['Connected to',outgoing,'to'],['Used by',incoming,'from']].map(([label,links,key]:any)=><div className="inspector-links" key={label}><strong>{label}</strong>{links.length?links.slice(0,30).map((e,i)=><button key={i} onClick={()=>onChoose(e[key],key==='to'?e.toLine:e.line)}>{basename(e[key])} <ChevronRight size={12}/></button>):<small>No connection found in the loaded files.</small>}</div>)}<Suspense fallback={<pre>{file.text.split('\n').slice(line-1,line+5).join('\n')}</pre>}><Editor text={file.text} path={path} line={line||1} dark={dark}/></Suspense></Modal>
}
export function Command({p,close,inspect,jump}:{p:Project|null;close:()=>void;inspect:(p:string)=>void;jump:(c:number)=>void}){
 const [q,setQ]=useState('');const commands=['Map','Flow','Health','Tests','Upgrade','Learn'];const words=q.toLowerCase().split(/\W+/).filter(w=>w.length>2&&!['what','does','this','the','where','how','about','project','which','file','are'].includes(w));const ranked=(p?.files||[]).map(f=>({f,score:words.reduce((v,w)=>v+(f.path.toLowerCase().includes(w)?5:f.text.toLowerCase().includes(w)?1:0),0)})).filter(r=>r.score||!words.length).sort((a,b)=>b.score-a.score).slice(0,8);
 return <Modal title="Ask about this project" close={close}><div className="search-field"><Search size={18}/><input autoFocus placeholder="Find a file, function, or chapter…" value={q} onChange={e=>setQ(e.target.value)}/></div>{!p?<p>Open a project to search its files and chapters.</p>:<><div className="command-list">{commands.map((c,i)=>(!q||q.toLowerCase().includes(c.toLowerCase())||c.toLowerCase().includes(q.toLowerCase()))&&<button key={c} onClick={()=>{close();jump(i)}}>{c}<ArrowRight size={15}/></button>)}{ranked.map(({f})=><button key={f.path} onClick={()=>{close();inspect(f.path)}}><span>{f.path}<small>{role(f)}</small></span><ChevronRight size={15}/></button>)}</div>{q&&!ranked.length&&<p>No source matched those words. Try a file or function name.</p>}</>}</Modal>
}
export function Diff({before,after}:{before:string;after:string}){return <div className="diff"><div><strong>Current</strong><pre>{before}</pre></div><div><strong>Proposed</strong><pre>{after}</pre></div></div>}
export function FindingCard({item,p,inspect}:{item:Finding;p:Project;inspect:(p:string,l?:number)=>void}){
 const before=item.before||p.files.find(f=>f.path===item.file)?.text.split('\n')[(item.line||1)-1];
 return <article className="finding"><div className="badges"><span className="warning"><TriangleAlert size={14}/>{item.severity||'Review'}</span><small>{item.proof||'Suspected'}</small></div><h3>{item.issue}</h3><button className="source-link" onClick={()=>inspect(item.file,item.line)}>{item.file}{item.line?' · line '+item.line:''}</button><h4>Why it matters</h4><p>{item.reason}</p><h4>Suggested fix</h4><p>{item.fix}</p>{item.target&&<code>{item.target}</code>}{item.after&&<Diff before={before} after={item.after}/>}</article>
}
export function TestRows({results,issues,fix}:{results:Result[];issues:Finding[];fix:(r:Result)=>void}){
 return <div className="test-rows">{results.map((r,i)=>{
 const failed=['Failed','Error','Unexpected pass'].includes(r.status);const finding=issues.find(f=>f.file===r.file&&f.issue.includes(r.name.split('::').at(-1)))||issues.find(f=>f.file===r.file);
 return <details key={i}><summary><span className={'test-symbol '+(failed?'fail':r.status==='Passed'?'pass':'')}>{failed?'×':r.status==='Passed'?'✓':'–'}</span><span>{r.name}<small>{r.status}</small></span><ChevronRight size={14}/></summary><div className="test-detail"><code>{r.file}</code>{failed&&<><p>{r.reason||finding?.reason||'The runner reported a failure. Open the test output for the assertion and traceback.'}</p>{(r.expected||r.got)&&<div className="expected"><span>Expected <b>{r.expected}</b></span><span>Got <b>{r.got}</b></span></div>}<button className="secondary" onClick={()=>fix(r)}>Fix it <ArrowRight size={14}/></button></>}</div></details>})}</div>
}
export function suggest(p:Project,request:string){
 const q=request.toLowerCase(),sample=p.sample;
 if(sample?.id==='todo'&&/empty|title|valid|reject/.test(q)){const f=p.issues[0];return {file:f.file,before:f.before,after:f.after,why:f.fix,affected:[f.file,'tests/todos.test.js'],benchmark:''}}
 if(sample?.id==='path'&&/queue|speed|search|optim/.test(q))return {file:'src/search.ts',before:'while (queue.length) {\n  const current = queue.shift()!;',after:'let head = 0;\nwhile (head < queue.length) {\n  const current = queue[head++];',why:'Read the next place by index. The queue can keep its existing items in place.',affected:['src/search.ts','src/main.ts'],benchmark:'queue'};
 if(sample?.id==='weather'&&/memory|average|list|stream/.test(q))return {file:'weather/station.py',before:'values = [celsius(item) for item in readings]\nreturn sum(values) / len(values) if values else None',after:'count = len(readings)\nreturn sum(celsius(x) for x in readings) / count if count else None',why:'Add each temperature as it is converted. This saves the extra list and keeps the average the same.',affected:['weather/station.py','tests/test_station.py'],benchmark:'memory'};
 const words=q.split(/\W+/).filter(w=>w.length>2&&!['add','new','the','feature'].includes(w));
 const docs=p.files.filter(f=>!isTest(f.path)&&category(f)!=='support');const scored=docs.map(f=>({f,score:words.reduce((v,w)=>v+(f.path.toLowerCase().includes(w)?5:f.text.toLowerCase().includes(w)?2:0),0)+(/login|auth|sign in/.test(q)&&/route|api|server/i.test(f.path)?2:0)})).sort((a,b)=>b.score-a.score);
 const file=scored[0]?.f||p.files.find(f=>f.path===p.entry)!;
 const neighbors=p.edges.filter(e=>e.from===file.path||e.to===file.path).map(e=>e.from===file.path?e.to:e.from);
 const line=file.text.split('\n').find(l=>/function|def |class |const |import /.test(l))||file.text.split('\n')[0];const prefix=file.path.endsWith('.py')?'#':'//';
 return {file:file.path,before:line,after:prefix+' TODO: '+request.replace(/[\r\n]/g,' ')+'\n'+line,why:'Start by defining the expected behavior in a test. This planning note marks a possible edit location.',affected:[...new Set([file.path,...neighbors])].slice(0,5),benchmark:''};
}
export function Benchmark({kind}:{kind:string}){
 const [result,setResult]=useState<{a:number;b:number;unit:string}|null>(null);useEffect(()=>setResult(null),[kind]);
 function run(){
 if(kind==='memory'){const readings=Array.from({length:10000},(_,i)=>i%100);const values=readings.map(v=>(v-32)*5/9);const sum=values.reduce((a,b)=>a+b,0);let streamed=0;for(const value of readings)streamed+=(value-32)*5/9;if(streamed===sum)setResult({a:values.length,b:0,unit:'extra list items'});return}
 const time=(indexed:boolean)=>{const queue=Array.from({length:30000},(_,i)=>i);let checksum=0;const start=performance.now();if(indexed){for(let head=0;head<queue.length;head++)checksum+=queue[head]}else{while(queue.length)checksum+=queue.shift()!}return {elapsed:performance.now()-start,checksum}};
 const before=time(false),after=time(true);if(before.checksum===after.checksum)setResult({a:before.elapsed,b:after.elapsed,unit:'ms'});
 }
 return <div className="benchmark"><h4>{kind==='queue'?'Queue benchmark':'Memory comparison'}</h4><p>{kind==='queue'?'Drain 30,000 queue entries in this browser.':'Average 10,000 readings and count the extra list entries.'}</p><button className="secondary" onClick={run}><Play size={14}/>{result?'Run again':'Compare versions'}</button>{result&&['Current','Proposed'].map((l,i)=>{const v=i?result.b:result.a;return <div className="bench-row" key={l}><span>{l}</span><i style={{width:(60*v/Math.max(result.a,result.b,1))+'%'}}/><b>{Number(v.toFixed(2))} {result.unit}</b></div>})}</div>
}

