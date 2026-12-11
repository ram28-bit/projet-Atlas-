function localRequestError(error) {
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) {
    return 'Cannot reach the local Project Atlas server. Run npm start in the project folder, then retry.';
  }
  return error.message;
}
const verifiedPanel=document.createElement('section');
verifiedPanel.className='content-section insight-card';
const heading=textNode('h2','Trace the source code');
const hint=textNode('p','Analyze JavaScript and TypeScript with the local language server. Each step links a source location to its resolved definition.');
const run=textNode('button','Build verified graph','button primary');
const output=document.createElement('div');
output.setAttribute('aria-live','polite');
verifiedPanel.append(heading,hint,run,output);
document.querySelector('.map-layout').before(verifiedPanel);
run.onclick=async()=>{
  const files=state.files;
  run.disabled=true;
  output.textContent='Resolving imports, function calls and signatures…';
  try {
    const response=await fetch('/api/graph',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({files})});
    if(!response.headers.get('content-type')?.includes('application/json')) throw Error('Start the local edition with npm start to use the language server.');
    const graph=await response.json();
    if(!response.ok) throw Error(graph.error);
    if(files!==state.files)return;
    output.replaceChildren(textNode('p',graph.edges.length+' resolved relationships · '+graph.unresolved.length+' unresolved references'));
    const slide=textNode('article','','step');
    let index=0;
    function draw(){
      const e=graph.edges[index];
      const from=e.from.name==='(module)'?e.from.file:e.from.name;
      const variant=graph.variants?.[index]||0;
      const verb=e.kind==='calls'?[' calls ',' asks this function to do some work: '][variant]:[' imports from ',' uses code from '][variant];
      slide.replaceChildren(textNode('small','Step '+(index+1)+' of '+graph.edges.length),textNode('h3',from+verb+(e.to.name||e.to.file)),textNode('p',e.at.file+':'+e.at.line+' → '+e.to.file+':'+e.to.line));
      const source=files.find(f=>f.path===e.at.file);
      slide.append(textNode('pre',source?.text.split('\n')[e.at.line-1]?.trim()||''));
      for(const [label,delta] of [['Previous',-1],['Next',1]]){
        const button=textNode('button',label,'button');button.disabled=!graph.edges[index+delta];
        button.onclick=()=>{index+=delta;draw();};slide.append(button);
      }
    }
    if(graph.edges.length){draw();output.append(slide);}
    const calls = graph.edges.filter(edge => edge.kind === 'calls');
    const symbolKey = ref => JSON.stringify([ref.file, ref.line, ref.column]);
    const outgoing = new Map();
    for (const edge of calls) {
      const key = symbolKey(edge.from);
      if (!outgoing.has(key)) outgoing.set(key, []);
      outgoing.get(key).push(edge);
    }
    const chains = [];
    function follow(edge, labels, visited) {
      if (chains.length >= 100) return;
      const key = symbolKey(edge.to);
      const next = [...labels, edge.to.name+' ('+edge.to.file+':'+edge.to.line+')'];
      const children = outgoing.get(key) || [];
      if (visited.has(key) || !children.length || next.length >= 12) {
        chains.push(next.join(' → ')+(visited.has(key)?' · recursive call':''));
        return;
      }
      const seen = new Set(visited).add(key);
      for (const child of children) follow(child, next, seen);
    }
    for (const edge of calls.filter(e => e.from.name === '(module)')) {
      follow(edge, [edge.at.file+':'+edge.at.line], new Set());
    }
    for(const [title,lines] of [
      ['Call chains from module code',chains],
      ['Directed graph',graph.edges.map(e=>e.from.file+' / '+e.from.name+' → '+e.kind+' → '+e.to.file+(e.to.name?' / '+e.to.name:'')+' (line '+e.at.line+')')],
      ['Entry points and registration candidates',graph.entries.map(e=>e.file+':'+e.line+' · '+e.kind+' · '+e.name)],
      ['Function signatures',graph.types.map(e=>e.file+':'+e.line+' '+e.signature.replace(/```\w*/g,'').trim())],
      ['Unresolved references',graph.unresolved.map(e=>e.file+':'+e.line+' · '+e.name)],
      ['Parser diagnostics',graph.diagnostics.map(e=>e.file+' · '+e.message)]
    ]){const details=document.createElement('details');details.append(textNode('summary',title+' ('+lines.length+')'));for(const line of lines)details.append(textNode('p',line));output.append(details);}
  }catch(error){if(files===state.files)output.textContent=localRequestError(error);}finally{run.disabled=false;}
};
