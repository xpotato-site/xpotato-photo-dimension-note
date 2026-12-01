import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { fixture } from './fixture.mjs';

const base = new URL('../dist/photo-dimension-note/',import.meta.url);
const files = {'index.html':'text/html; charset=utf-8','style.css':'text/css; charset=utf-8','model.mjs':'text/javascript; charset=utf-8','main.mjs':'text/javascript; charset=utf-8'};
const server = createServer(async (req,res)=>{
  const name = req.url === '/photo-dimension-note/' ? 'index.html' : req.url.match(/^\/photo-dimension-note\/([a-z]+\.(mjs|css))$/)?.[1];
  if (!name || !Object.hasOwn(files,name)) {res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':files[name]}).end(await readFile(new URL(name,base)));
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const bin = process.env.PHOTO_BROWSER_BIN || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
await access(bin);
const profile = await mkdtemp(join(tmpdir(),'xpotato-photo-chromium-'));
const browser = spawn(bin,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions',
  '--disable-background-networking','--disable-component-update','--disable-sync','--no-proxy-server',
  '--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{
  windowsHide:true,stdio:'ignore',
});
let socket;
try {
  let port;
  for(let attempts=0;attempts<120&&!port;attempts++){
    if (browser.exitCode!==null) throw Error('Edge exited '+browser.exitCode);
    try {port = Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\s/)[0]);} catch {}
    if (!port) await wait(100);
  }
  assert.ok(port,'Edge must expose its local DevTools port');
  const pages = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const page = pages.find(t=>t.type==='page');
  assert.ok(page);
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await once(socket,'open');
  let id = 0;
  const pending = new Map();
  const errors=[], requests=[];
  socket.addEventListener('message',e=>{
    const m = JSON.parse(e.data);
    if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    if(m.method==='Network.requestWillBeSent') requests.push(m.params.request.url);
    if(m.id&&pending.has(m.id)){
      const {resolve,reject,timer}=pending.get(m.id); pending.delete(m.id); clearTimeout(timer);
      m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);
    }
  });
  function send(method,params={}){
    const n=++id;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(n);reject(Error('CDP timeout: '+method));},5000);
      pending.set(n,{resolve,reject,timer}); socket.send(JSON.stringify({id:n,method,params}));
    });
  }
  async function evaluate(expression){
    const r = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  }

  const selector = key=>'document.querySelector('+JSON.stringify(key)+')';
  const has = key=>evaluate('Boolean('+selector(key)+')');
  const click = key=>evaluate(selector(key)+'.click()');
  const val = key=>evaluate(selector(key)+'.value');
  const hidden = key=>evaluate(selector(key)+'.hidden');
  const read = key=>evaluate(selector(key)+'.textContent');
  const set = (key,value)=>{
    return evaluate('(()=>{const el='+selector(key)+';el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event(el.matches("select")?"change":"input",{bubbles:true}));})()');
  };
  async function waitUntil(expr, note) {
    for(let i=0;i<70;i++){if(await evaluate(expr))return;await wait(40);}
    assert.fail(note+': '+await evaluate('document.readyState')+', '+await read('#load-status'));
  }
  async function load(width,mobile,dark){
    await send('Emulation.setDeviceMetricsOverride',{width,height:825,deviceScaleFactor:1,mobile});
    await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:1});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:dark?'dark':'light'}]});
    const address='http://127.0.0.1:'+server.address().port+'/photo-dimension-note/';
    await send('Page.navigate',{url:address});
    await waitUntil('document.readyState==="complete" && Boolean(document.querySelector("#file"))','page ready');
  }
  async function selectFile(key,path) {
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:key});assert.ok(nodeId);
    await send('DOM.setFileInputFiles',{nodeId,files:[path]});
  }
  const rect=key=>evaluate('(()=>{const p='+selector(key)+'.getBoundingClientRect();return {x:p.x,y:p.y,w:p.width,h:p.height}})()');
  async function dot(fx,fy,touch) {
    const r=await rect('#image');const x=r.x+r.w*fx,y=r.y+r.h*fy;
    if(touch){
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else{
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
    }
  }
  async function mark(touch) {
    await evaluate('document.querySelector("#stage").scrollIntoView({block:"center"})');
    for(const [x,y] of [[.125,.2],[.625,.2],[.25,.75],[.5,.75]]) await dot(x,y,touch);
    assert.equal(await evaluate('document.querySelectorAll(".pin:not([hidden])").length'),4);
  }
  const source=join(profile,'synthetic-private-name.png'), portrait=join(profile,'synthetic-vertical.png');
  const invalid=join(profile,'invalid.png');
  await writeFile(source,fixture(800,400));await writeFile(portrait,fixture(360,720));
  await writeFile(invalid,'invalid image');
  await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
  await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
  for(const [width,touch,dark] of [[320,true,false],[375,true,true],[768,false,false],[1120,false,false]]){
    await load(width,touch,dark);
    assert.equal(await hidden('#stage'),true);
    assert.equal(await evaluate('document.querySelector("#camera").getAttribute("capture")'),'environment');
    await selectFile(touch?'#camera':'#file',source);
    await waitUntil('!document.querySelector("#stage").hidden','decode');
    assert.equal(await read('#load-status'),'800 × 400 px');
    const r=await rect('#image'),s=await rect('#stage');
    assert.ok(Math.abs(r.w/r.h-2)<.015,'not cropped');
    assert.deepEqual(r,s,'overlay covers only the displayed original whole image');
    await mark(touch);
    await set('#known','100');
    assert.ok(Math.abs(Number(await val('#result'))-50)<.55,'known 2:1 photo');
    assert.equal(await evaluate('document.querySelector("#save").disabled'),false);
    if(width===320){
      await evaluate('document.querySelector("#photo-title").scrollIntoView()');
      if(process.env.PHOTO_SHOT){
        const p=await send('Page.captureScreenshot',{format:'png'});
        await writeFile(process.env.PHOTO_SHOT,Buffer.from(p.data,'base64'));
      }
      const old=await val('#result');
      await send('Emulation.setDeviceMetricsOverride',{width:375,height:825,deviceScaleFactor:1,mobile:true});
      assert.equal(await val('#result'),old);
      await send('Emulation.setDeviceMetricsOverride',{width:320,height:825,deviceScaleFactor:1,mobile:true});
    }
    await set('#unit','cm');assert.equal(await val('#known'),'10');
    assert.ok(Math.abs(Number(await val('#result'))-5)<.06);
    await selectFile('#file',invalid);
    await waitUntil('document.querySelector("#load-status").dataset.kind==="error"','decode error');
    assert.ok(Math.abs(Number(await val('#result'))-5)<.06,'bad decode must retain current result');
    const original=await rect('#known');
    await set('#known','123456789012345678901234567890123456789012345678901234567890');
    const long=await rect('#known');
    assert.equal(original.w,long.w);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'long value layout');
    await set('#known','0');assert.equal(await hidden('#result-number'),true);
    await set('#known','10');await selectFile('#file',portrait);
    await waitUntil('document.querySelector("#load-status").textContent==="360 × 720 px"','portrait load');
    const tall=await rect('#image');
    assert.ok(Math.abs(tall.w/tall.h-.5)<.01,'portrait is not cropped');
    assert.deepEqual(tall,await rect('#stage'));
    assert.equal(await evaluate('document.querySelectorAll(".pin:not([hidden])").length'),0);
    await mark(touch);
    assert.ok(Math.abs(Number(await val('#result'))-5)<.13);
    if(width===1120){
      const before=Number(await val('#result'));
      await evaluate('document.querySelector(".pin-3").focus()');
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',modifiers:8,windowsVirtualKeyCode:39});
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
      assert.ok(Number(await val('#result'))>before,'point keyboard nudge');
      const pin=await rect('.pin-3'),x=pin.x+pin.w/2,y=pin.y+pin.h/2;
      const nudged=Number(await val('#result'));
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+20,y,button:'left',buttons:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+20,y,button:'left',clickCount:1});
      assert.ok(Number(await val('#result'))>nudged,'drag moves target length');
      await evaluate('Object.defineProperty(navigator,"clipboard",{value:{writeText:()=>Promise.reject(new Error("test clipboard denied"))}})');
      await click('#copy');
      await waitUntil('!document.querySelector("#manual").hidden','clipboard fallback');
      assert.match(await val('#manual'),/写真からの参考寸法/);
      await click('#save');
      const save=join(profile,'photo-dimension-note.json');let json;
      for(let j=0;j<40&&!json;j++){try{json=JSON.parse(await readFile(save,'utf8'));}catch{await wait(75);}}
      assert.equal(json?.status,'estimate');
      assert.deepEqual(json.shown_image_pixels,{width:360,height:720});
      assert.equal(json.target.unit,'cm');
      assert.doesNotMatch(JSON.stringify(json),/synthetic-|data:image|blob:|gps|exif/i);
    }
    await click('[data-clear="1"]');
    assert.equal(await evaluate('document.querySelectorAll(".pin:not([hidden])").length'),2);
    assert.equal(await hidden('#result-number'),true);
    await click('#clear-all');
    assert.equal(await evaluate('document.querySelectorAll(".pin:not([hidden])").length'),0);
    if(width===1120){
      await evaluate('document.querySelector("#stage").focus()');
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      assert.equal(await evaluate('document.querySelectorAll(".pin:not([hidden])").length'),1,'keyboard placement');
    }
    assert.equal(await evaluate('localStorage.length+sessionStorage.length'),0);
    console.log('Chromium '+width+'px: points, full landscape and portrait images, expected ratio, width, validation, no automatic storage');
  }

  await load(320,true,false);
  await evaluate('(()=>{const old=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){return old.call(this).then(()=>new Promise(resolve=>window.resumeDecode=resolve));}; window.restoreDecode=()=>HTMLImageElement.prototype.decode=old;})()');
  await selectFile('#camera',source);
  await waitUntil('typeof window.resumeDecode==="function" && !document.querySelector("#remove-photo").disabled','pending photo can be cancelled');
  await click('#remove-photo');
  await evaluate('window.restoreDecode(); window.resumeDecode();');
  assert.equal(await hidden('#stage'),true);
  assert.equal(await read('#load-status'),'');
  assert.equal(await evaluate('document.activeElement.id'),'choose');
  await selectFile('#file',source);
  await waitUntil('!document.querySelector("#stage").hidden','load after cancelled photo');
  await mark(true);
  await set('#known','10'); await set('#unit','cm');
  assert.equal(await hidden('#result-number'),false);
  const oldURL = await evaluate('document.querySelector("#image").getAttribute("src")');
  await click('#remove-photo');
  assert.equal(await hidden('#stage'),true);
  assert.equal(await hidden('#controls'),true);
  assert.equal(await val('#known'),'');
  assert.equal(await val('#unit'),'mm');
  assert.equal(await val('#result'),'');
  assert.equal(await read('#load-status'),'');
  assert.equal(await evaluate('document.querySelector("#image").hasAttribute("src") || document.querySelector("#image").hasAttribute("width")'),false);
  assert.equal(await evaluate('document.querySelector("#save").disabled && document.querySelector("#copy").disabled'),true);
  assert.equal(await evaluate('document.activeElement.id'),'choose');
  assert.match(oldURL,/^blob:/);
  console.log('Chromium privacy: explicit removal clears selected image and cancels pending decode');

  assert.deepEqual(errors,[],'no runtime exceptions');
  assert.ok(requests.some(url=>url.includes('/main.mjs')));
  assert.deepEqual(requests.filter(url=>!url.startsWith('http://127.0.0.1:')&&!url.startsWith('blob:http://127.0.0.1:')),[],'the page must not access external URLs');
} finally {
  socket?.close();
  if(browser.exitCode===null){
    browser.kill();
    await Promise.race([once(browser,'exit'),wait(3000)]);
  }
  server.close();
  await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:150}).catch(()=>{});
}
