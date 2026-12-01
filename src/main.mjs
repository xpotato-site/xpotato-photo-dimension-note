import {estimate,fromClient,known,nudge,show,toRecord,units} from './model.mjs';
const $=id=>document.getElementById(id);
const stage=$('stage'), image=$('image'), sizeText=$('load-status'), input=$('known'), unit=$('unit');
const removePhoto=$('remove-photo'), emptyLoadText=sizeText.textContent;
const pin=[...stage.querySelectorAll('[data-pin]')];
const select=[...document.querySelectorAll('[data-select]')];
const pointNames=['基準の始点','基準の終点','対象の始点','対象の終点'];
const state={points:Array(4).fill(null),size:null,active:0,cursor:{x:.5,y:.5},url:null,epoch:0};
let result,move=null,keyboard=false,lastUnit=unit.value,pendingUrl=null;
const next=()=>{const i=state.points.indexOf(null);return i===-1?null:i;};
const px=(p,k)=>100*p[k]+'%';
const unchanged=(el,txt)=>{if(el.textContent!==txt)el.textContent=txt;};
const message = {
  'missing-points':'基準線と対象線を2点ずつ指定してください。',
  'short-reference':'基準の2点が近すぎます。離して置き直してください。',
  'short-target':'対象の2点が近すぎます。離して置き直してください。',
  'invalid-length':'基準の実寸に0より大きい数値を入力してください。',
  range:'その数値は計算できる範囲を超えています。',
};

function syncRemoveButton(){removePhoto.hidden=removePhoto.disabled=state.url===null&&pendingUrl===null;}
function discardPending(){
  if(pendingUrl!==null)URL.revokeObjectURL(pendingUrl);
  pendingUrl=null;
  syncRemoveButton();
}
function drawLine(id,a,b) {
  const line=$(id);
  line.toggleAttribute('hidden',!a||!b);
  for(const [k,p] of [['x1',a],['y1',a],['x2',b],['y2',b]]){
    if(a&&b)line.setAttribute(k,1000*p[k[0]]);
    else line.removeAttribute(k);
  }
}
function placeStyle(el,p){el.style.left=px(p,'x');el.style.top=px(p,'y');}
function render() {
  const have=Boolean(state.size);
  syncRemoveButton();
  for(const name of ['stage','edit-guidance','controls']) $(name).hidden=!have;
  $('empty').hidden=have;
  stage.dataset.placing=String(have&&state.active!==null);
  for(let i=0;i<4;i++){
    const p=state.points[i]; pin[i].hidden=!p;
    if(p) placeStyle(pin[i],p);
    else {pin[i].style.left='';pin[i].style.top='';}
    select[i].setAttribute('aria-pressed',String(state.active===i));
    select[i].dataset.done=String(Boolean(p));
    select[i].setAttribute('aria-label',pointNames[i]+(p?'を置き直す':'を置く'));
  }
  drawLine('reference-line',state.points[0],state.points[1]);
  drawLine('target-line',state.points[2],state.points[3]);
  const cursor=$('cursor');
  cursor.hidden=!(have&&keyboard&&document.activeElement===stage&&state.active!==null);
  if(!cursor.hidden) placeStyle(cursor,state.cursor);
  else if(!have){cursor.style.left='';cursor.style.top='';}
  const guide=state.active===null?'4点を指定しました。点を動かして調整できます。':
    pointNames[state.active]+'を写真の上で指定してください。';
  unchanged($('instruction'),have?guide:'');
  result=have?estimate({...state,raw:input.value,unit:unit.value}):null;
  const ready=result?.state==='ready';
  for(const n of ['result-number','basis']) $(n).hidden=!ready;
  $('copy').disabled=!ready; $('save').disabled=!ready;
  $('clear-all').disabled=state.points.every(p=>p===null);
  for(const clear of document.querySelectorAll('[data-clear]')){
    const i=Number(clear.dataset.clear)*2;
    clear.disabled=!(state.points[i]||state.points[i+1]);
  }
  unchanged($('result-status'),ready?(result.caution?'短い線は点のずれの影響を受けやすくなります。':''):message[result?.state]??'');
  if(ready){
    $('result').value=show(result.result);
    $('result-unit').textContent=result.unit;
    $('ratio-text').textContent='基準 '+show(result.reference)+' px、対象 '+show(result.target)+' px。基準の実寸 ×（対象px ÷ 基準px）。';
  } else if(!have){
    $('result').value='';
    $('result-unit').textContent='';
    $('ratio-text').textContent='';
  }
}
function clearExport(){
  $('manual-label').hidden=true; $('manual').hidden=true; $('manual').value=''; $('export-status').textContent='';
}
function update(){clearExport();render();}
function resetPoints(){
  state.points.fill(null); state.active=0; state.cursor={x:.5,y:.5};update();
}
function put(p){
  if(!p||state.active===null)return;
  state.points[state.active]=p;state.active=next(); update();
}
function fileError(text){unchanged(sizeText,text);sizeText.dataset.kind='error';}
async function loadFile(file){
  const epoch=++state.epoch;
  discardPending();
  if(file.size>32*1024*1024){fileError('写真が大きすぎます（上限32 MB）。');return;}
  if(file.type==='image/svg+xml'||/\.svgz?$/i.test(file.name)){fileError('SVGではなくJPEGやPNGなどの写真を選んでください。');return;}
  try{
    const url=URL.createObjectURL(file);
    pendingUrl=url;
    syncRemoveButton();
    const probe=new Image();probe.src=url;
    unchanged(sizeText,'写真を読み込み中です。');sizeText.dataset.kind='';
    await probe.decode();
    if(epoch!==state.epoch)return;
    const width=probe.naturalWidth,height=probe.naturalHeight;
    if(!width||!height||width*height>80e6)throw Error('size');
    const old=state.url;
    image.width=width;image.height=height;image.src=url;
    state.size={width,height};state.url=url;pendingUrl=null;
    if(old)URL.revokeObjectURL(old);
    move=null;
    unchanged(sizeText,width+' × '+height+' px');sizeText.dataset.kind='';
    resetPoints();
  } catch(err){
    if(epoch!==state.epoch)return;
    fileError(err.message==='size'?'写真の画素数が多すぎます。小さな写真を選んでください。':
      'この写真を開けません。JPEGかPNGに変換して試してください。');
  } finally{
    if(epoch===state.epoch)discardPending();
  }
}
for(const [button,fileInput] of [['choose','file'],['capture','camera']]){
  $(button).addEventListener('click',()=>$(fileInput).click());
  $(fileInput).addEventListener('change',e=>{if(e.target.files[0])void loadFile(e.target.files[0]);e.target.value='';});
}
removePhoto.addEventListener('click',()=>{
  ++state.epoch;
  discardPending();
  move=null;keyboard=false;
  image.removeAttribute('src');
  image.removeAttribute('width');
  image.removeAttribute('height');
  if(state.url!==null)URL.revokeObjectURL(state.url);
  state.url=null;state.size=null;
  input.value='';unit.value='mm';lastUnit=unit.value;
  unchanged(sizeText,emptyLoadText);sizeText.dataset.kind='';
  resetPoints();
  $('choose').focus();
});
function pointAt(e){return fromClient(e.clientX,e.clientY,image.getBoundingClientRect());}
stage.addEventListener('click',e=>{if(!e.target.closest('[data-pin]')&&state.size){keyboard=false;put(pointAt(e));}});
const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
stage.addEventListener('focus',()=>{keyboard=true;render();});
stage.addEventListener('blur',()=>{keyboard=false;render();});
stage.addEventListener('keydown',e=>{
  if(e.target!==stage||state.active===null||!state.size)return;
  if(e.key==='Enter'||e.key===' '){e.preventDefault();put(state.cursor);}
  if(!Object.hasOwn(arrows,e.key))return;
  e.preventDefault();keyboard=true;
  const [dx,dy]=arrows[e.key],s=e.shiftKey?.05:.01;
  state.cursor=nudge(state.cursor,dx*s*state.size.width,dy*s*state.size.height,state.size);render();
});
for(let i=0;i<4;i++){
  const b=pin[i];
  b.addEventListener('pointerdown',e=>{
    if(e.button!==0||!state.points[i])return;
    b.setPointerCapture(e.pointerId);
    move={id:e.pointerId,i,x:e.clientX,y:e.clientY,point:{...state.points[i]}};
  });
  b.addEventListener('pointermove',e=>{
    if(move?.id!==e.pointerId||move.i!==i)return;
    const rect=image.getBoundingClientRect();
    state.points[i]=nudge(move.point,(e.clientX-move.x)*state.size.width/rect.width,
      (e.clientY-move.y)*state.size.height/rect.height,state.size);update();
  });
  const stop=e=>{if(move?.id===e.pointerId)move=null;};
  for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,stop);
  b.addEventListener('keydown',e=>{
    if(!Object.hasOwn(arrows,e.key)||!state.points[i])return;
    e.preventDefault();const [dx,dy]=arrows[e.key],s=e.shiftKey?10:1;
    state.points[i]=nudge(state.points[i],dx*s,dy*s,state.size);update();
  });
}
for(let i=0;i<4;i++){
  select[i].addEventListener('click',()=>{state.active=i;state.cursor=state.points[i]??{x:.5,y:.5};stage.focus({preventScroll:true});update();
    if(stage.getBoundingClientRect().top<0||stage.getBoundingClientRect().bottom>innerHeight)stage.scrollIntoView({block:'nearest'});
  });
}
for(const b of document.querySelectorAll('[data-clear]'))b.addEventListener('click',()=>{
  const start=Number(b.dataset.clear)*2;state.points[start]=null;state.points[start+1]=null;state.active=start;update();
});
$('clear-all').addEventListener('click',resetPoints);
input.addEventListener('input',update);
unit.addEventListener('change',()=>{
  const value=known(input.value);
  if(value!==null){
    const converted=value*units[lastUnit]/units[unit.value];
    if(Number.isFinite(converted)&&converted>0)input.value=String(Number(converted.toPrecision(15)));
    else unit.value=lastUnit;
  }
  lastUnit=unit.value;update();
});
$('copy').addEventListener('click',async()=>{
  if(result?.state!=='ready')return;
  const selected=result, text='写真からの参考寸法： 約 '+show(result.result)+' '+result.unit;
  try{await navigator.clipboard.writeText(text);if(result===selected)unchanged($('export-status'),'結果をコピーしました。');}
  catch{
    if(result!==selected)return;
    $('manual-label').hidden=false;$('manual').hidden=false;$('manual').value=text;$('manual').focus();$('manual').select();
    unchanged($('export-status'),'自動でコピーできませんでした。選択したテキストをコピーできます。');
  }
});
$('save').addEventListener('click',()=>{
  if(result?.state!=='ready')return;
  const blob=new Blob([JSON.stringify(toRecord(result,state),null,2)+'\n'],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='photo-dimension-note.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  unchanged($('export-status'),'写真を含まないJSONをダウンロードします。');
});
render();
