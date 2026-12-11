import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ReactFlow,ReactFlowProvider,Background,Handle,Position,MarkerType,useReactFlow} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './graph-theme.css';
import ELK from 'elkjs/lib/elk.bundled.js';
import {ArrowLeft,Braces,FileCode2,Folder,FolderTree,Layers,Minus,Plus,Scan,Monitor,Server,BookOpen} from 'lucide-react';
import {basename,category,role,Project} from './project';
const elk=new ELK();
const wideMap=()=>matchMedia("(min-width:681px) and (max-width:1199px)").matches;
type GraphItem={id:string;name:string;purpose:string;kind:string;sector?:string;status?:string;start?:boolean;line?:number};
function AtlasNode({data}:{data:any}){
 const Icon=({folder:Folder,frontend:Monitor,backend:Server,support:BookOpen,function:Braces})[data.kind]||FileCode2;
 return <button className={'atlas-node kind-'+data.kind+' sector-'+(data.sector||data.kind)+' '+(data.active?'current ':'')+(data.dim?'dim':'')} aria-label={data.name+', '+data.purpose} onClick={data.activate} onKeyDown={data.keyboard}><Handle type="target" position={data.horizontal?Position.Left:Position.Top}/><span className="node-name"><Icon size={16}/>{data.name}</span><small>{data.purpose}</small>{(data.start||data.status)&&<span className={'node-status '+(data.status==='Finding'?'warn':'')}>{data.start?'⚑ Start here':data.status==='Finding'?'△ Finding':data.status==='Understood'?'✓ Understood':data.status}</span>}<Handle type="source" position={data.horizontal?Position.Right:Position.Bottom}/></button>
}
const types={atlas:AtlasNode};
const groupTitles={frontend:'Frontend',backend:'Backend',support:'Supporting files'};
function DirectoryCanvas({paths,choose}:{paths:string[];choose:(s:string)=>void}){
 const ref=useRef<HTMLCanvasElement>(null),[page,setPage]=useState(0),[index,setIndex]=useState(0);
 const batch=paths.slice(page*1000,page*1000+1000);
 useEffect(() => {
   const canvas = ref.current;
   const context = canvas?.getContext('2d');
   if (!canvas || !context) return;
   function draw() {
     const palette = getComputedStyle(canvas!);
     const selected = palette.getPropertyValue('--ink').trim();
     const normal = palette.getPropertyValue('--atlas').trim();
     context!.clearRect(0, 0, canvas!.width, canvas!.height);
     paths.slice(page * 1000, (page + 1) * 1000).forEach((_, i) => {
       context!.fillStyle = i === index ? selected : normal;
       const size = i === index ? 11 : 8;
       context!.fillRect((i % 50) * 12 + 1, Math.floor(i / 50) * 12 + 1, size, size);
     });
   }
   draw();
   const observer = new MutationObserver(draw);
   observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
   return () => observer.disconnect();
 }, [paths, page, index]);
 return <div className="inventory"><p>Directory index · {paths.length} paths</p><canvas aria-label="File index. Use arrow keys to select a path." tabIndex={0} ref={ref} width="600" height="242" onKeyDown={e=>{const d={ArrowRight:1,ArrowLeft:-1,ArrowDown:50,ArrowUp:-50}[e.key];if(d){e.preventDefault();setIndex(Math.max(0,Math.min(batch.length-1,index+d)))}}} onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();setIndex(Math.min(batch.length-1,Math.floor((e.clientY-rect.top)/rect.height*242/12)*50+Math.floor((e.clientX-rect.left)/rect.width*600/12)))}}/><p>{batch[index]}</p><button onClick={()=>choose(batch[index])}>Inspect indexed path</button> <button disabled={!page} onClick={()=>{setIndex(0);setPage(page-1)}}>Previous group</button> <button disabled={(page+1)*1000>=paths.length} onClick={()=>{setIndex(0);setPage(page+1)}}>Next group</button></div>
}
function MapBody({p,highlight,inspect,mastery,mode}:{p:Project;highlight:string[];inspect:(p:string,line?:number)=>void;mastery:string[];mode:string}){
 const rf=useReactFlow();const [group,setGroup]=useState(''),[folder,setFolder]=useState<string|null>(null),[file,setFile]=useState(''),[all,setAll]=useState(false),[inventory,setInventory]=useState(false),[indexNote,setIndexNote]=useState('');
 const groupLabel=(id:string)=>id==='backend'&&!p.files.some(f=>category(f)==='frontend')?'Core logic':groupTitles[id];
 const reset=()=>{setGroup('');setFolder(null);setFile('');setAll(false);setInventory(false)};
 useEffect(()=>{reset()},[p.name,mode]);
 const {items,edges}=useMemo(()=>{
   let items:GraphItem[]=[],edges:{from:string;to:string;label:string}[]=[];
   const fileItem=(f)=>({id:f.path,name:basename(f.path),kind:'file',sector:category(f),purpose:role(f),start:f.path===p.entry,status:p.issues.some(i=>i.file===f.path)?'Finding':mastery.includes(f.path)?'Understood':''});
   if(file){const doc=p.files.find(f=>f.path===file);const names=[...(doc?.text||'').matchAll(/^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:def|class|function)\s+(\w+)/gm)];items=[fileItem(doc),...names.slice(0,10).map((m,i)=>({id:'symbol:'+i,name:m[1],kind:'function',purpose:'Definition in '+basename(file),line:doc.text.slice(0,m.index).split('\n').length}))];edges=items.slice(1).map(i=>({from:file,to:i.id,label:'defines'}))}
   else if(all){items=p.files.map(fileItem);edges=p.edges.filter(e=>p.files.some(f=>f.path===e.from)&&p.files.some(f=>f.path===e.to))}
   else if(group&&folder===null){const files=p.files.filter(f=>category(f)===group);const folders=[...new Set(files.map(f=>f.path.split('/').slice(0,-1).join('/')||'.'))];items=folders.map(id=>({id,name:id,kind:'folder',sector:group,purpose:files.filter(f=>(f.path.split('/').slice(0,-1).join('/')||'.')===id).length+' files'}))}
   else if(group){items=p.files.filter(f=>category(f)===group&&(f.path.split('/').slice(0,-1).join('/')||'.')===folder).map(fileItem)}
   else if(p.files.length===1){items=p.files.map(fileItem)}
   else{items=Object.keys(groupTitles).filter(id=>p.files.some(f=>category(f)===id)).map(id=>({id,name:groupLabel(id),kind:id,sector:id,purpose:p.files.filter(f=>category(f)===id).length+' '+(p.files.filter(f=>category(f)===id).length===1?'file':'files')}));const pairs=new Set<string>();edges=p.edges.map(e=>({from:category(p.files.find(f=>f.path===e.from)!),to:category(p.files.find(f=>f.path===e.to)!),label:'connects to'})).filter(e=>{if(e.from===e.to)return false;const key=e.from+'>'+e.to;if(pairs.has(key))return false;pairs.add(key);return true})}
   return {items,edges:edges.filter(e=>e.from!==e.to)};
 },[p,highlight.join('|'),mode,mastery.join('|'),group,folder,file,all]);
 const [positions,setPositions]=useState<Record<string,{x:number;y:number}>>({});const signature=items.map(i=>i.id).join('|')+edges.map(e=>e.from+'>'+e.to).join('|');
 useEffect(()=>{let stale=false;elk.layout({id:'atlas',layoutOptions:{'elk.algorithm':'layered','elk.direction':wideMap()?'RIGHT':'DOWN','elk.spacing.nodeNode':'36','elk.layered.spacing.nodeNodeBetweenLayers':'82','elk.aspectRatio':'1.4'},children:items.map(i=>({id:i.id,width:166,height:82})),edges:edges.map((e,i)=>({id:'edge'+i,sources:[e.from],targets:[e.to]}))}).then(g=>{if(!stale)setPositions(Object.fromEntries(g.children.map(n=>[n.id,{x:n.x!,y:n.y!}])))});return()=>{stale=true}},[signature]);
 useEffect(()=>{const frame=requestAnimationFrame(()=>rf.fitView({padding:.15,maxZoom:1.15,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:280}));return()=>cancelAnimationFrame(frame)},[positions]);
 function activate(item:GraphItem){if(item.kind==='folder')setFolder(item.id);else if(item.id in groupTitles){setGroup(item.id);setAll(false)}else if(item.kind==='function')inspect(file,item.line);else inspect(item.id)}
 function key(e:React.KeyboardEvent,i:number){if(!e.key.startsWith('Arrow'))return;e.preventDefault();const links=edges.filter(v=>v.from===items[i].id||v.to===items[i].id);const nextIds=links.map(v=>v.from===items[i].id?v.to:v.from);const forward=e.key==='ArrowRight'||e.key==='ArrowDown';const next=nextIds[forward?0:nextIds.length-1]||items[(i+(forward?1:items.length-1))%items.length].id;document.querySelector<HTMLButtonElement>('[data-id="'+CSS.escape(next)+'"] .atlas-node')?.focus()}
 const chosen=(all||group?highlight:[]).filter(h=>items.some(i=>i.id===h));const nodes=items.map((item,i)=>({id:item.id,type:'atlas',position:positions[item.id]||{x:(i%3)*190,y:Math.floor(i/3)*116},data:{...item,horizontal:wideMap(),active:chosen.includes(item.id),dim:chosen.length>0&&!chosen.includes(item.id),activate:()=>activate(item),keyboard:e=>key(e,i)}}));
 const overview=!all&&!group&&!file;
 const links=edges.map((e,i)=>({id:'e'+i,source:e.from,target:e.to,label:overview?undefined:e.label,animated:!overview&&chosen.includes(e.from)&&chosen.includes(e.to),markerEnd:{type:MarkerType.ArrowClosed},labelStyle:{fontSize:12,fill:'var(--ink)'},labelBgStyle:{fill:'var(--paper)'}}));
 function semanticZoom(){const path=highlight.find(id=>p.files.some(f=>f.path===id))||items.find(i=>i.kind==='file')?.id;if(file){inspect(file);return}if(path){setFile(path)}else if(!group&&!all)setGroup(category(p.files.find(f=>f.path===p.entry)!))}
 return <div className="map-view"><div className="map-tools"><button aria-pressed={!all&&!group&&!file} onClick={reset}><Layers size={15}/>Overview</button><button aria-pressed={all} onClick={()=>{setAll(true);setGroup('');setFolder(null);setFile('')}}>Files</button>{p.total>=1000&&<button onClick={()=>setInventory(!inventory)}>Directory index</button>}</div>
 {group&&<div className="map-breadcrumb">{folder!==null?<button onClick={()=>{setFolder(null);setFile('')}}>{groupLabel(group)} / {folder}</button>:groupLabel(group)}{file&&<button onClick={()=>setFile('')}> / {basename(file)} ×</button>}</div>}
 {inventory?<><DirectoryCanvas paths={p.paths} choose={s=>p.files.some(f=>f.path===s)?inspect(s):setIndexNote(s+' is outside the source scan.')}/>{indexNote}</>:<ReactFlow nodes={nodes} edges={links} nodeTypes={types} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} fitView minZoom={.12} maxZoom={2.2} zoomOnScroll={false} preventScrolling={false} zoomOnDoubleClick={false} onlyRenderVisibleElements proOptions={{hideAttribution:true}}><Background gap={19} size={1} color="var(--dots)"/></ReactFlow>}
 <div className="map-bottom"><button onClick={semanticZoom}><Plus size={15}/>More detail</button><button aria-label="Zoom out" onClick={()=>rf.zoomOut()}><Minus size={16}/></button><button aria-label="Zoom in" onClick={()=>rf.zoomIn()}><Plus size={16}/></button><button aria-label="Fit map to view" onClick={()=>rf.fitView({padding:.15})}><Scan size={16}/></button></div><p className="sr-only">{items.map(i=>i.name).join(', ')}. {edges.map(e=>e.from+' '+e.label+' '+e.to).join('. ')}</p></div>
}
export default function AtlasGraph(props:React.ComponentProps<typeof MapBody>){return <ReactFlowProvider><MapBody {...props}/></ReactFlowProvider>}

