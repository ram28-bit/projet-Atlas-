const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {analyze} = require('./engine.cjs');
const port = Number(process.env.PORT || 4177);
const assets = new Map([['/',['atlas/index.html','text/html']],['/classic',['index.html','text/html']],['/styles.css',['styles.css','text/css']],['/app.js',['app.js','text/javascript']],['/verified.js',['verified.js','text/javascript']]]);
const assetTypes = {js:'text/javascript', css:'text/css', ttf:'font/ttf', woff2:'font/woff2', svg:'image/svg+xml'};
let busy = false;
http.createServer(async (req,res)=>{
  const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  const bundle = /^\/atlas\/assets\/([\w.-]+)\.(js|css|ttf|woff2|svg)$/.exec(req.url);
  if(req.method==='GET' && (assets.has(req.url) || bundle)){
    const [file,type]=assets.get(req.url) || [req.url.slice(1),assetTypes[bundle[2]]];
    try {
      const body=await fs.readFile(path.join(__dirname,'dist',file));
      res.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff'});
      return res.end(body);
    } catch { return reply(404,{error:'Frontend asset unavailable. Run npm run build.'}); }
  }
  if(req.method!=='POST' || !['/api/graph','/api/inspect','/api/tests'].includes(req.url)) return reply(404,{error:'Unknown resource'});
  if(req.headers.host!=='127.0.0.1:'+port || (req.headers.origin && req.headers.origin!=='http://127.0.0.1:'+port) || req.headers['content-type']!=='application/json') return reply(403,{error:'Use the local Project Atlas page.'});
  if(busy) return reply(429,{error:'Another analysis is in progress.'});
  busy=true;
  try {
    let chunks=[],size=0;
    for await(const chunk of req){ size+=chunk.length;if(size>12_000_000) throw Error('Project exceeds the local upload limit');chunks.push(chunk); }
    const {files}=JSON.parse(Buffer.concat(chunks).toString());
    if(!Array.isArray(files)||files.length>80||files.some(f=>!f||typeof f.path!=='string'||typeof f.text!=='string'||f.text.length>110000)) throw Error('Invalid project files');
    if(req.url==='/api/inspect') return reply(200,await require('./quality.cjs').inspect(files));
    if(req.url==='/api/tests') return reply(200,await require('./quality.cjs').tests(files));
    const graph=await analyze(files);
    // Narration receives only graph facts. It selects a teaching phrase for each edge.
    // File names, symbols, and evidence are inserted deterministically by the viewer.
    if(process.env.ATLAS_OLLAMA_MODEL && graph.edges.length){
      const facts=graph.edges.slice(0,40).map(({kind,from,to},id)=>({id,kind,from,to}));
      try {
        const response=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(20000),body:JSON.stringify({model:process.env.ATLAS_OLLAMA_MODEL,stream:false,format:'json',prompt:'For each supplied graph edge select a beginner wording. Return JSON {"variants":[0 or 1 for each edge in order]}. For calls, 0 means calls and 1 means asks this function to do some work. For imports, 0 means imports from and 1 means uses code from. Facts: '+JSON.stringify(facts)})});
        const variants=JSON.parse((await response.json()).response).variants;
        if(Array.isArray(variants)&&variants.length===facts.length&&variants.every(v=>v===0||v===1)) graph.variants=variants;
      } catch { /* The same evidence has a deterministic default narration. */ }
    }
    reply(200,graph);
  } catch(error){reply(400,{error:error.message});}
  finally{busy=false;}
}).listen(port,'127.0.0.1',()=>console.log('Project Atlas: http://127.0.0.1:'+port));
