export const clamp = n => Math.min(1,Math.max(0,n));
export const units = {mm:1,cm:10,m:1000};
export const indexes = {reference:[0,1],target:[2,3]};
const bool = n => Number.isFinite(n) && n > 0;
export function fromClient(x,y,rect) {
  if(!bool(rect.width)||!bool(rect.height)||![x,y,rect.left,rect.top].every(Number.isFinite)) return null;
  return {x:clamp((x-rect.left)/rect.width),y:clamp((y-rect.top)/rect.height)};
}
export function nudge(point, dx,dy, size) {
  return {x:clamp(point.x+dx/size.width),y:clamp(point.y+dy/size.height)};
}
export function distance(a,b,{width,height}) {
  if(!a||!b||!bool(width)||!bool(height)) return null;
  return Math.hypot((a.x-b.x)*width,(a.y-b.y)*height);
}
export function known(raw) {
  const s = raw.trim().normalize('NFKC');
  if(!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return null;
  const n=Number(s);
  return bool(n)?n:null;
}
export function estimate({points,size,raw,unit}) {
  if(!size) return {state:'no-photo'};
  const reference=distance(points[0],points[1],size);
  const target=distance(points[2],points[3],size);
  if(reference===null||target===null) return {state:'missing-points'};
  if(reference<1) return {state:'short-reference'};
  if(target<1) return {state:'short-target'};
  const value=known(raw);
  if(value===null||!Object.hasOwn(units,unit)) return {state:'invalid-length'};
  const ratio=target/reference;
  const result=value*ratio;
  const referenceMm=value*units[unit], resultMm=result*units[unit];
  if(!bool(referenceMm)||!bool(resultMm)) return {state:'range'};
  return {state:'ready',value,unit,reference,target,ratio,result,referenceMm,resultMm,
    caution:Math.min(reference,target)<20};
}
export function toRecord(metrics,{points,size}) {
  if(metrics.state!=='ready') throw Error('result required');
  return {
    version:1, method:'single-plane-pixel-ratio', status:'estimate',
    shown_image_pixels:{width:size.width,height:size.height}, coordinate_origin:'top-left',
    reference:{length:metrics.value,unit:metrics.unit,pixels:metrics.reference,
      points:points.slice(0,2).map(p=>({x:p.x,y:p.y}))},
    target:{estimate:metrics.result,unit:metrics.unit,pixels:metrics.target,
      points:points.slice(2,4).map(p=>({x:p.x,y:p.y}))},
    ratio:metrics.ratio,
    limitations:'No lens/perspective correction. Coordinates are normalized against the displayed original orientation. No image is included.',
  };
}
const nf=new Intl.NumberFormat('ja-JP',{maximumSignificantDigits:3});
export const show=n=>n>=1e6||n<1e-3?n.toExponential(2):nf.format(n);
