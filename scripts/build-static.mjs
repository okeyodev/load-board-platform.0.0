import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root=path.resolve(fileURLToPath(new URL("..",import.meta.url)));
const output=path.join(root,"dist");
const staging=path.join(root,`.dist-stage-${process.pid}`);
const apiBase=(process.env.LOADBOARD_API_BASE||"/api/v1").replace(/\/+$/,"");
const eventsUrl=process.env.LOADBOARD_REALTIME_EVENTS_URL||"";
const transport=(process.env.LOADBOARD_REALTIME_TRANSPORT||"websocket").toLowerCase();
const pollingMs=Number(process.env.LOADBOARD_REALTIME_POLLING_MS||30000);

function fail(message){
  throw new Error(message);
}

if(existsSync(output))fail("dist/ already exists. Move or remove that specific build output before rebuilding.");
if(process.env.LOADBOARD_USE_MOCK==="true")fail("Production builds must not enable mock mode.");
if(apiBase.startsWith("//")||!apiBase)fail("LOADBOARD_API_BASE must be a same-origin path or an HTTPS URL.");
if(!apiBase.startsWith("/")){
  let url;
  try{url=new URL(apiBase);}catch{fail("LOADBOARD_API_BASE is not a valid URL.");}
  if(url.protocol!=="https:"||url.username||url.password)fail("An absolute LOADBOARD_API_BASE must use HTTPS and contain no credentials.");
}
if(eventsUrl&&(!eventsUrl.startsWith("/")||eventsUrl.startsWith("//")))
  fail("LOADBOARD_REALTIME_EVENTS_URL must be an approved same-origin path.");
if(!["websocket","sse"].includes(transport))fail("LOADBOARD_REALTIME_TRANSPORT must be websocket or sse.");
if(!Number.isInteger(pollingMs)||pollingMs<5000||pollingMs>300000)
  fail("LOADBOARD_REALTIME_POLLING_MS must be between 5000 and 300000.");

const runtimeConfig={
  apiBase,
  useMock:false,
  mockLatencyMs:0,
  realtime:{transport,eventsUrl,fallbackPollingMs:pollingMs},
};
const roots=[
  "assets","auth","components","css","customer","driver","js","management","operations","public",
];
const rootFiles=["index.html"];

function shouldCopy(source){
  const relative=path.relative(root,source).split(path.sep).join("/");
  return relative!=="js/core/mock-adapter.js"
    &&relative!=="js/auth/login-mock.js"
    &&relative!=="js/data/mock"
    &&!relative.startsWith("js/data/mock/");
}

function collectHtml(directory){
  const files=[];
  for(const entry of readdirSync(directory,{withFileTypes:true})){
    const fullPath=path.join(directory,entry.name);
    if(entry.isDirectory())files.push(...collectHtml(fullPath));
    else if(entry.isFile()&&entry.name.toLowerCase().endsWith(".html"))files.push(fullPath);
  }
  return files;
}

function removeMarkedElements(html,attribute){
  const opening=new RegExp(`<([a-z][a-z0-9:-]*)\\b(?=[^>]*\\b${attribute}(?:\\s|=|>))[^>]*>`,"gi");
  const ranges=[];
  let match;
  while((match=opening.exec(html))){
    const tag=match[1];
    const tokens=new RegExp(`<\\/?${tag}\\b[^>]*>`,"gi");
    tokens.lastIndex=match.index;
    let depth=0;
    let token;
    while((token=tokens.exec(html))){
      if(token[0].startsWith("</"))depth--;
      else if(!token[0].endsWith("/>"))depth++;
      if(depth===0){ranges.push([match.index,tokens.lastIndex]);opening.lastIndex=tokens.lastIndex;break;}
    }
  }
  for(const [start,end] of ranges.reverse())html=html.slice(0,start)+html.slice(end);
  return html;
}

function stripMockOnlyMarkup(html){
  return removeMarkedElements(removeMarkedElements(html,"data-mock-note"),"data-mock-only");
}

try{
  mkdirSync(staging);
  for(const file of rootFiles)cpSync(path.join(root,file),path.join(staging,file));
  for(const directory of roots){
    cpSync(path.join(root,directory),path.join(staging,directory),{
      recursive:true,
      filter:shouldCopy,
    });
  }

  const runtimePath=path.join(staging,"js","core","runtime-config.js");
  writeFileSync(runtimePath,`export const RUNTIME_CONFIG = Object.freeze(${JSON.stringify(runtimeConfig,null,2)});\n`,"utf8");
  for(const file of collectHtml(staging)){
    writeFileSync(file,stripMockOnlyMarkup(readFileSync(file,"utf8")),"utf8");
  }

  for(const pathToOmit of [
    "js/core/mock-adapter.js",
    "js/auth/login-mock.js",
    "js/data/mock",
  ]){
    if(existsSync(path.join(staging,pathToOmit)))fail(`Production output unexpectedly includes ${pathToOmit}.`);
  }
  renameSync(staging,output);
  console.log(`Production static build written to ${path.relative(root,output)}.`);
}catch(error){
  if(existsSync(staging))rmSync(staging,{recursive:true,force:true});
  throw error;
}
