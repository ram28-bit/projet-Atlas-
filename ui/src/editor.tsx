import React,{useEffect,useRef} from 'react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/languages/definitions/javascript/register.js';
import 'monaco-editor/languages/definitions/typescript/register.js';
import 'monaco-editor/languages/definitions/python/register.js';
import Worker from 'monaco-editor/editor/editor.worker?worker';
(self as any).MonacoEnvironment={getWorker:()=>new Worker()};
export default function SourceEditor({text,path,line,dark}:{text:string;path:string;line:number;dark:boolean}){
 const el=useRef<HTMLDivElement>(null);
 useEffect(()=>{const model=monaco.editor.createModel(text,path.endsWith('.py')?'python':/\.[cm]?tsx?$/.test(path)?'typescript':/\.jsx?$/.test(path)?'javascript':'plaintext');const instance=monaco.editor.create(el.current!,{model,theme:dark?'vs-dark':'vs',readOnly:true,automaticLayout:true,minimap:{enabled:false},fontSize:13,lineNumbersMinChars:2,scrollBeyondLastLine:false,wordWrap:'on',folding:false,overviewRulerLanes:0,tabFocusMode:true,ariaLabel:'Source of '+path});instance.revealLineInCenter(line);instance.createDecorationsCollection([{range:new monaco.Range(line,1,line,1),options:{isWholeLine:true,className:'source-highlight'}}]);return()=>{instance.dispose();model.dispose()}},[text,path,line,dark]);
 return <div ref={el} className="editor-host"/>
}

