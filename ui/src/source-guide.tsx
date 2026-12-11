import React,{useEffect,useMemo,useState} from 'react';
import {ArrowRight} from 'lucide-react';
import {basename,FileDoc,Project,role} from './project';
import './source-guide.css';

type LineNote={kind:'connection'|'logic'|'issue'|'plain';title:string;description:string;targets:string[]};
function logicNote(text:string,path:string):LineNote|null{
 const line=text.trim();
 if(!line)return null;
 const heading=line.match(/^#{1,6}\s+(.+)/);
 if (heading) return {kind:'logic',title:'Document section: '+heading[1],description:'This heading introduces the explanation below it.',targets:[]};
 const named=line.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(def|class|function)\s+([\w]+)/)||line.match(/^(?:export\s+)?(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/);
 if (named){const name=named[2]||named[1];return {kind:'logic',title:'Defines '+name,description:'This line starts '+name+'. Read the following lines to see its inputs, decisions, calls, and result.',targets:[]};}
 if (/^(?:if|elif|else if|switch|case|try|catch|except)\b/.test(line)) return {kind:'logic',title:'Decision or error handling',description:'This checks or handles: '+line.slice(0,100),targets:[]};
 if (/^(?:for|while)\b|\.forEach\s*\(/.test(line)) return {kind:'logic',title:'Repeated work',description:'This line repeats work over items. It can affect the time complexity shown below.',targets:[]};
 if (/\b(?:return|yield)\b/.test(line)) return {kind:'logic',title:'Result',description:'This returns '+line.replace(/^.*?\b(?:return|yield)\b\s*/, '').replace(/[;{]\s*$/,'').slice(0,100)+' to the caller or screen.',targets:[]};
 if (/\b(?:await|fetch|request|post|get|put|delete)\b/.test(line) && /\.(?:js|jsx|ts|tsx|py)$/.test(path)) return {kind:'logic',title:'Work or request',description:'This runs or waits for: '+line.slice(0,100)+'. Its result is used by the following code.',targets:[]};
 if (/^(?:import\b|from\b|.*require\s*\()/.test(line)) return {kind:'logic',title:'Import',description:'This brings in code from outside this file: '+line.slice(0,100)+'. Resolved project links are labeled as connections.',targets:[]};
 if (/^["']?[^"']+["']?\s*:/.test(line) && /\.(?:json|ya?ml)$/.test(path)) return {kind:'logic',title:'Setting',description:'This sets a value used by the project.',targets:[]};
 return null;
}
function connectionDescription(text:string,targets:string[]){
 const names=targets.map(basename).join(', ');
 if (/\b(?:import|from|require)\b/.test(text)) return 'This import uses code from '+names+'. Select Open to read that file and follow the same logic.';
 if (/\bfetch\s*\(|\b(?:get|post|put|delete)\s*\(/i.test(text)) return 'This request reaches code in '+names+'. Select Open to see how the request is handled.';
 return 'This call reaches code in '+names+'. Select Open to continue following the work.';
}
export default function SourceGuide({file,p,onChoose}:{file:FileDoc;p:Project;onChoose:(path:string)=>void}){
 const [active,setActive]=useState<number|null>(null);
 useEffect(()=>setActive(null),[file.path]);
 const lines=useMemo(()=>{
  const edges=new Map<number,string[]>();
  for(const edge of p.edges.filter(edge=>edge.from===file.path&&edge.line)) edges.set(edge.line!,[...edges.get(edge.line!)||[],edge.to]);
  const issues=new Map(p.issues.filter(issue=>issue.file===file.path&&issue.line).map(issue=>[issue.line!,issue]));
  return file.text.split('\n').map((text,index)=>{
   const number=index+1,targets=edges.get(number)||[],issue=issues.get(number);
   let note:LineNote;
   if(issue) note={kind:'issue',title:issue.issue,description:issue.reason+' Suggested fix: '+issue.fix,targets};
   else if(targets.length) note={kind:'connection',title:'Connects to '+targets.map(basename).join(', '),description:connectionDescription(text,targets),targets};
   else note=logicNote(text,file.path)||{kind:'plain',title:'Source line',description:'Read this line with the surrounding code to understand its role.',targets:[]};
   return {number,text,note};
  });
 },[file,p.edges,p.issues]);
 const highlighted=lines.filter(line=>line.note.kind!=='plain');
 const current=lines.find(line=>line.number===active)||highlighted.find(line=>line.note.kind==='connection')||highlighted[0]||lines[0];
 return <details className="source-preview"><summary>Read this file's source with highlights</summary><div className="source-intro"><p><strong>{basename(file.path)}</strong> — {role(file)}</p><div className="source-legend"><span className="legend-connection">Connection</span><span className="legend-logic">Logic</span><span className="legend-issue">Issue</span></div></div><div className="source-guide"><div className="source-lines" aria-label={'Highlighted source for '+file.path}>{lines.map(line=>{const marked=line.note.kind!=='plain';const content=<><span className="source-number">{line.number}</span><code>{line.text||' '}</code>{marked&&<span className="source-tag">{line.note.kind}</span>}</>;return marked?<button type="button" key={line.number} className={'source-line is-'+line.note.kind+(current?.number===line.number?' selected':'')} onClick={()=>setActive(line.number)} aria-label={'Line '+line.number+', '+line.note.title+': '+line.text}>{content}</button>:<div key={line.number} className="source-line">{content}</div>})}</div><aside className="source-explanation" aria-live="polite"><small>Line {current?.number||1}</small><h4>{current?.note.title||'Source'}</h4><p>{current?.note.description||'Read the file to understand its behavior.'}</p>{current?.note.targets.map(path=><button key={path} onClick={()=>onChoose(path)}>Open {basename(path)} <ArrowRight size={14}/></button>)}{highlighted.length===0&&<p>No imports, functions, or control flow were identified in this file. The full source remains visible.</p>}</aside></div></details>
}
