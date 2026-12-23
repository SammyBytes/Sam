// bun drive.ts <script.json> <outPrefix> [width height]: real mouse and keys against the prototype.
const [file, out, W = "1440", H = "860"] = process.argv.slice(2);
const port = 9400 + Math.floor(Math.random() * 500);
const proc = Bun.spawn(["chromium","--headless=new","--no-sandbox","--disable-gpu",`--remote-debugging-port=${port}`,`--window-size=${W},${H}`,...(process.env.REDUCED ? ["--force-prefers-reduced-motion"] : []),`--user-data-dir=${process.env.PROFILE_DIR ?? "/tmp/sam-proto"}-${port}`,"about:blank"],{stdout:"ignore",stderr:"ignore"});
let ws: WebSocket|undefined;
for (let i=0;i<60;i++){ try{ const t:any=await (await fetch(`http://localhost:${port}/json`)).json(); const page=t.find((x:any)=>x.type==="page"); if(page){ws=new WebSocket(page.webSocketDebuggerUrl);break;} }catch{} await Bun.sleep(150); }
await new Promise(r=>ws!.addEventListener("open",r));
let id=0; const pending=new Map<number,(v:any)=>void>(); const errors:string[]=[];
ws!.addEventListener("message",e=>{const m=JSON.parse(String(e.data)); if(m.method==="Runtime.exceptionThrown") errors.push((m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text).split("\n")[0]); if(m.method==="Runtime.consoleAPICalled"&&["error","warning"].includes(m.params.type)) errors.push(String(m.params.args[0]?.description??m.params.args[0]?.value).split("\n")[0]); const done=pending.get(m.id); if(typeof done==="function"){pending.delete(m.id); done(m.result);}});
const send=(method:string,params:any={})=>new Promise<any>(r=>{const i=++id;pending.set(i,r);ws!.send(JSON.stringify({id:i,method,params}));});
const run=async(expression:string)=>(await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true})).result.value;
await send("Runtime.enable"); await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride",{width:+W,height:+H,deviceScaleFactor:1,mobile:false});
await send("Page.navigate",{url:process.env.URL??"http://localhost:1430"}); await Bun.sleep(1800);
// the selector travels as an argument, never as part of the code that runs
const root=(await send("Runtime.evaluate",{expression:"document"})).result.objectId;
const at=async(sel:string)=>JSON.parse((await send("Runtime.callFunctionOn",{objectId:root,returnByValue:true,arguments:[{value:sel}],functionDeclaration:'function(s){const e=this.querySelector(s); if(!e) return "null"; const r=e.getBoundingClientRect(); return JSON.stringify([r.x+r.width/2,r.y+r.height/2])}'})).result.value);
const mouse=(type:string,x:number,y:number,buttons=0)=>send("Input.dispatchMouseEvent",{type,x,y,button:type==="mouseMoved"&&!buttons?"none":"left",buttons,clickCount:1});
const CODES:Record<string,number>={Enter:13,Escape:27,Tab:9,Delete:46,Backspace:8,ArrowRight:39,ArrowLeft:37,ArrowDown:40,ArrowUp:38};
let n=0;
for (const [op,a,b] of await Bun.file(file).json()) {
  if (op==="click"||op==="hover") { const p=Array.isArray(a)?a:await at(a); if(!p){errors.push("missing "+a); continue;} await mouse("mouseMoved",p[0],p[1]); if(op==="click"){await mouse("mousePressed",p[0],p[1],1); await mouse("mouseReleased",p[0],p[1]);} }
  else if (op==="drag") { const s=await at(a), t=Array.isArray(b)?b:await at(b); if(!s||!t){errors.push("missing drag "+a); continue;} await mouse("mouseMoved",s[0],s[1]); await mouse("mousePressed",s[0],s[1],1); for(let i=1;i<=10;i++){await mouse("mouseMoved",s[0]+(t[0]-s[0])*i/10,s[1]+(t[1]-s[1])*i/10,1); await Bun.sleep(16);} await mouse("mouseReleased",t[0],t[1]); }
  else if (op==="type") await send("Input.insertText",{text:a});
  else if (op==="key") { const mods=b??0; const code=CODES[a]??a.toUpperCase().charCodeAt(0); const text=a.length===1&&!mods?a:a==="Enter"?"\r":undefined; await send("Input.dispatchKeyEvent",{type:text?"keyDown":"rawKeyDown",key:a,windowsVirtualKeyCode:code,modifiers:mods,...(text?{text}:{})}); await send("Input.dispatchKeyEvent",{type:"keyUp",key:a,windowsVirtualKeyCode:code,modifiers:mods}); }
  else if (op==="wait") await Bun.sleep(a);
  else if (op==="eval") console.log(await run(a));
  else if (op==="shot") await Bun.write(`${out}-${a??++n}.png`,Buffer.from((await send("Page.captureScreenshot",{format:"png"})).data,"base64"));
  await Bun.sleep(140);
}
console.log("errors:", JSON.stringify(errors.slice(0,6)));
proc.kill();
