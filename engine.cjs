const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { pathToFileURL, fileURLToPath } = require('node:url');
const rpc = require('vscode-jsonrpc/node');
const Parser = require('tree-sitter');
const grammars = require('tree-sitter-typescript');
const js = require('tree-sitter-javascript');
const supported = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const callable = new Set(['method_definition','function_declaration','function_expression','arrow_function','generator_function_declaration']);
const field = (node, key) => node.childForFieldName(key);
const position = point => ({line:point.row, character:point.column});
const contains = (node, p) => (node.startPosition.row < p.line || node.startPosition.row === p.line && node.startPosition.column <= p.character) && (node.endPosition.row > p.line || node.endPosition.row === p.line && node.endPosition.column > p.character);
function symbol(node, file) {
  const name = field(node,'name') || field(node.parent,'name');
  return {file, name:name?.text || '(callback)', line:node.startPosition.row+1, column:node.startPosition.column+1};
}
async function analyze(files) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'atlas-'));
  let child, connection;
  try {
    const docs = new Map(), diagnostics = [], edges = [], entries = [], types = [], unresolved = [];
    for (const {path:file,text} of files) {
      if (!supported.test(file)) continue;
      if (!file || /(^|\/)(?:\.{1,2}|node_modules)(\/|$)|[\\:\0]/.test(file) || path.isAbsolute(file) || docs.has(file)) throw Error('Invalid or duplicate file path');
      const dest = path.join(root,file);
      await fs.mkdir(path.dirname(dest),{recursive:true});
      await fs.writeFile(dest,text);
      const parser = new Parser();
      parser.setLanguage(/\.tsx$/i.test(file)?grammars.tsx:/\.[cm]?ts$/i.test(file)?grammars.typescript:js);
      const tree = parser.parse(text);
      if (tree.rootNode.hasError) diagnostics.push({file,message:'Syntax error. Edges involving this file are omitted.'});
      docs.set(file,{tree,text,uri:pathToFileURL(dest).href});
    }
    if (!docs.size) throw Error('Choose a project containing JavaScript or TypeScript.');
    await fs.writeFile(path.join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{allowJs:true,checkJs:true,noEmit:true,moduleResolution:'Bundler',module:'ESNext',jsx:'preserve',types:[]},include:['**/*']}));
    child = spawn(process.execPath,[require.resolve('typescript-language-server/lib/cli.mjs'),'--stdio'],{cwd:root,stdio:['pipe','pipe','ignore']});
    connection = rpc.createMessageConnection(new rpc.StreamMessageReader(child.stdout),new rpc.StreamMessageWriter(child.stdin));
    connection.onRequest('workspace/configuration',p=>p.items.map(()=>({})));
    connection.listen();
    const request = async (method,params) => {
      let timer;
      try { return await Promise.race([connection.sendRequest(method,params),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Language server timed out')),20000);})]); }
      finally { clearTimeout(timer); }
    };
    await request('initialize',{processId:process.pid,rootUri:pathToFileURL(root).href,capabilities:{},initializationOptions:{tsserver:{path:require.resolve('typescript/lib/tsserver.js')}}});
    await connection.sendNotification('initialized',{});
    for (const [file,doc] of docs) {
      const languageId = /tsx$/.test(file)?'typescriptreact':/jsx$/.test(file)?'javascriptreact':/ts$/.test(file)?'typescript':'javascript';
      await connection.sendNotification('textDocument/didOpen',{textDocument:{uri:doc.uri,languageId,version:1,text:doc.text}});
    }
    for (const [file,doc] of docs) {
      if (doc.tree.rootNode.hasError) continue;
      const rootNode=doc.tree.rootNode;
      const functions=rootNode.descendantsOfType([...callable]);
      for (const fn of functions) {
        const name=field(fn,'name') || field(fn.parent,'name');
        if (!name) continue;
        const hover=await request('textDocument/hover',{textDocument:{uri:doc.uri},position:position(name.startPosition)});
        const content=hover?.contents;
        if(content) types.push({...symbol(fn,file),signature:typeof content==='string'?content:content.value || (Array.isArray(content)?content.map(c=>c.value||c).join('\n'):'')});
      }
      for (const node of rootNode.descendantsOfType(['call_expression','import_statement','export_statement'])) {
        const module=field(node,'source'), callee=field(node,'function');
        if (!module && !callee) continue;
        const at={file,line:node.startPosition.row+1,column:node.startPosition.column+1};
        if(callee && /\b(addEventListener|on)\s*$|^(app|router)\.(get|post|put|patch|delete)$/.test(callee.text)) entries.push({...at,kind:'Registration candidate',name:node.text.split('\n')[0].slice(0,120)});
        const token=module || field(callee,'property') || callee;
        const p=position(token.startPosition);
        if(module) p.character++;
        const found=await request('textDocument/definition',{textDocument:{uri:doc.uri},position:p});
        const locations=Array.isArray(found)?found:found?[found]:[];
        let target;
        if(locations.length===1 && locations[0].uri?.startsWith('file:')) {
          const loc=locations[0], dest=path.relative(root,fileURLToPath(loc.uri));
          const other=docs.get(dest);
          if(other && !other.tree.rootNode.hasError) {
            if(module) target={file:dest,line:loc.range.start.line+1};
            else {
              const fn=other.tree.rootNode.descendantsOfType([...callable]).find(f=>{
                const name=field(f,'name') || field(f.parent,'name');
                return name && contains(name,loc.range.start);
              });
              if(fn) target=symbol(fn,dest);
            }
          }
        }
        const isDomListener = callee && token.text === 'addEventListener' &&
          locations.some(loc => loc.uri?.endsWith('/typescript/lib/lib.dom.d.ts'));
        if (isDomListener) {
          const args = field(node, 'arguments')?.namedChildren || [];
          const [event, handler] = args;
          if (event?.type === 'string' && handler) {
            let handlerTarget;
            if (callable.has(handler.type)) {
              handlerTarget = symbol(handler, file);
            } else if (handler.type === 'identifier') {
              const definitions = await request('textDocument/definition', {
                textDocument: {uri: doc.uri}, position: position(handler.startPosition)
              });
              if (definitions?.length === 1 && definitions[0].uri.startsWith('file:')) {
                const definition = definitions[0];
                const handlerFile = path.relative(root, fileURLToPath(definition.uri));
                const parsed = docs.get(handlerFile)?.tree.rootNode;
                if (parsed && !parsed.hasError) {
                  const fn = parsed.descendantsOfType([...callable]).find(f => {
                    const name = field(f, 'name') || field(f.parent, 'name');
                    return name && contains(name, definition.range.start);
                  });
                  if (fn) handlerTarget = symbol(fn, handlerFile);
                }
              }
            }
            if (handlerTarget) {
              entries.push({...at, kind:'DOM event handler', name:event.text+' → '+handlerTarget.name, handler:handlerTarget});
            }
          }
        }
        if(!target) { unresolved.push({...at,name:token.text}); continue; }
        let owner=node.parent;
        while(owner && !callable.has(owner.type)) owner=owner.parent;
        edges.push({kind:module?'imports':'calls',from:owner?symbol(owner,file):{file,name:'(module)'},to:target,at});
        if(!module && !owner && target.name==='main') entries.push({...at,kind:'Top-level main call',name:callee.text});
      }
    }
    return {format:'atlas-graph-v1',files:[...docs.keys()],edges,entries,types,unresolved,diagnostics};
  } finally { connection?.dispose(); child?.kill(); await fs.rm(root,{recursive:true,force:true}); }
}
module.exports={analyze,supported};
