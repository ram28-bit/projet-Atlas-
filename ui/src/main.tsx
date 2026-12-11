import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {LoaderCircle,Moon,Sun} from 'lucide-react';
import {api,fromDrop,fromGit,fromZip,isTest,localToolsAvailable,localFiles,makeProject,Project,samples} from './project';
import {AtlasMark,Landing} from './landing';
import Story from './story';
import './tokens.css';
import './style.css';
import './native-layout.css';
const paint=()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
const safeGet=(key:string)=>{try{return localStorage.getItem(key)}catch{return null}};
function App(){
 const [p,setP]=useState<Project|null>(null),[scan,setScan]=useState(''),[phase,setPhase]=useState(0),[error,setError]=useState('');
 const [dark,setDark]=useState((safeGet('atlas-theme')|| (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))==='dark');
 const run=useRef(0);const home=()=>{run.current++;setP(null);setScan('');setError('');window.scrollTo(0,0)};
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';document.querySelector('meta[name="theme-color"]')?.setAttribute('content',getComputedStyle(document.documentElement).getPropertyValue('--base').trim());try{localStorage.setItem('atlas-theme',dark?'dark':'light')}catch{}},[dark]);
 async function load(get:Function,sample?:typeof samples[number]){
  const id=++run.current;setError('');setP(null);setScan('Opening project…');setPhase(0);const progress=(s:string)=>{if(id===run.current)setScan(s)};
  try{
   const input=await get(progress);if(run.current!==id)return;progress('Building the map from '+input.files.length+' files…');setPhase(1);await paint();
   const project=makeProject(input,sample);
   if(localToolsAvailable){progress('Checking source and discovering tests…');setPhase(2);await paint();
    try{const report=await api('inspect',project.files);project.issues=sample?[...project.issues,...report.issues.filter(issue=>!project.issues.some(f=>f.file===issue.file&&f.issue===issue.issue))]:report.issues;
     const seen=new Set();const degree=f=>project.edges.filter(e=>e.from===f||e.to===f).length;project.algorithms=report.algorithms.filter(a=>!isTest(a.file)).sort((a,b)=>degree(b.file)-degree(a.file)).filter(a=>!seen.has(a.file)&&seen.add(a.file)).slice(0,5);
     if(!project.files.some(f=>f.path.endsWith('.py')))project.scanNote='Issue pattern checks cover Python source. JavaScript and TypeScript connections and complexity estimates are available when recognized.';
    }catch(e){project.scanNote='Partial results. '+e.message}
   }
   if(!localToolsAvailable)project.scanNote='Hosted explorer. File maps and source navigation run in your browser. Run Atlas locally for verified call graphs, source checks, and test execution.';
   if(id!==run.current)return;setP(project);setScan('');window.scrollTo(0,0);
  }catch(e){if(id===run.current){setError(e.message||'The scan could not finish. Choose a folder and try again.');setScan('')}}
 }
 function files(list:File[]){if(!list.length)return;load((progress)=>{if(list.length===1&&/\.zip$/i.test(list[0].name))return fromZip(list[0],progress);const root=list[0].webkitRelativePath.split('/')[0];return localFiles(list.map(file=>({file,path:file.webkitRelativePath.split('/').slice(1).join('/')||file.name})),root||list[0].name,progress)})}
 return <><a href="#content" className="skip">Skip to content</a><header className="top"><div className="top-inner"><button className="brand" onClick={home} aria-label="Project Atlas home"><AtlasMark/>Project Atlas</button><span className="brand-divider"/><span className="top-context">{p?p.name:'Explorer'}</span><div className="top-controls"><button className="theme" onClick={()=>setDark(!dark)} aria-label={'Switch to '+(dark?'light':'dark')+' mode'}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button></div></div></header>
 <div id="content">{p?<Story key={run.current} p={p} home={home}/>:scan?<main className="scan-screen"><div className="scan-box"><LoaderCircle className="spin"/><h1>Mapping your project</h1><p role="status">{scan}</p><progress value={phase+1} max={3}/><button className="text-button" onClick={home}>Cancel</button></div></main>:<Landing error={error} openSample={s=>load(()=>({name:s.name,files:s.files,paths:s.files.map(f=>f.path)}),s)} openLink={s=>load(progress=>fromGit(s,progress))} openFiles={files} drop={(items,files)=>load(progress=>fromDrop(items,files,progress))}/>}</div></>
}
createRoot(document.getElementById('root')!).render(<App/>);

