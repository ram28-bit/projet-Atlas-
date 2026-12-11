import React,{useRef,useState} from 'react';
import {ArrowRight,ChevronRight,FolderOpen,File,Route,CloudSun,ListTodo,Link2} from 'lucide-react';
import {samples,localToolsAvailable} from './project';
export function AtlasMark(){return <svg viewBox="0 0 38 38" width="36" height="36" aria-hidden="true"><rect width="38" height="38" rx="10" fill="var(--action)"/><g stroke="var(--action-text)" strokeWidth="1.8" strokeLinejoin="round" fill="none"><path d="m7 11 8-3 8 4 8-3v18l-8 3-8-4-8 3z"/><path d="M15 8v18m8-14v18" opacity=".65"/><path d="m10 22 6-7 6 6 6-6" strokeWidth="2"/><circle cx="28" cy="15" r="1.7" fill="var(--action-text)"/></g></svg>}
export function Landing({openSample,openLink,openFiles,drop,error}:{openSample:Function;openLink:Function;openFiles:Function;drop:Function;error:string}){
 const folder=useRef<HTMLInputElement>(null),file=useRef<HTMLInputElement>(null);const [link,setLink]=useState(''),[drag,setDrag]=useState(false);
 const icons=[ListTodo,CloudSun,Route];
 return <main className="landing"><section className="hero"><div className="hero-content"><h1>Open a project</h1><p>Follow the code from one file to the next.</p>
 <div className={'import-box '+(drag?'dragging':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDrag(false)}} onDrop={e=>{e.preventDefault();setDrag(false);drop([...e.dataTransfer.items],[...e.dataTransfer.files])}}>
 <form className="link-form" onSubmit={e=>{e.preventDefault();openLink(link.trim())}}><Link2 size={20}/><input inputMode="url" autoCapitalize="none" spellCheck={false} aria-label="Public GitHub repository link" value={link} onChange={e=>setLink(e.target.value)} placeholder="Paste a GitHub repository link"/><button className="primary">Explore <ArrowRight size={16}/></button></form>
 <div className="import-options">
   <button onClick={()=>folder.current?.click()}><FolderOpen size={19}/>Choose a folder<ChevronRight size={16}/></button>
   <button onClick={()=>file.current?.click()}><File size={19}/>Choose files or a ZIP<ChevronRight size={16}/></button>
 </div>
 <input hidden ref={folder} type="file" multiple {...{webkitdirectory:''}} onChange={e=>{openFiles([...e.target.files!]);e.target.value=''}}/><input hidden ref={file} type="file" multiple onChange={e=>{openFiles([...e.target.files!]);e.target.value=''}}/>
 </div>{error&&<p role="alert" className="danger">{error}</p>}</div></section>
 {!localToolsAvailable&&<p className="journey-hint" style={{marginTop:18}}>Maps and source navigation run here. For verified call graphs, source checks, and test execution, <a href="https://github.com/ram28-bit/projet-Atlas-#quick-start">run Atlas locally</a>.</p>}
 <section className="sample-area" aria-labelledby="sample-title">
   <h2 id="sample-title">Sample projects</h2>
   <div className="project-list">{samples.map((sample,index)=>{
     const Icon=icons[index];
     return <button className="project-row" key={sample.id} onClick={()=>openSample(sample)}>
       <span className="sample-symbol"><Icon size={22}/></span>
       <span className="project-label"><strong>{sample.title}</strong><span>{sample.desc}</span><small>{sample.stack}</small></span>
       <ChevronRight className="row-chevron" size={17}/>
     </button>
   })}</div>
 </section></main>
}
