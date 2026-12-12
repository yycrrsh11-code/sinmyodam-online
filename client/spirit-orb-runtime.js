/* Shipped Spirit Orb VFX package; original modules concatenated in documented order. */
/* POPO FX v0.3 — standalone visual timeline; all time values in ms. */
(function(root){
'use strict';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const finite=(x,name)=>{if(!Number.isFinite(x))throw new TypeError(name);return x};
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=Object.freeze({linear:t=>t,inQuad:t=>t*t,outQuad:t=>1-(1-t)**2,inCubic:t=>t**3,outCubic:t=>1-(1-t)**3,smooth:t=>t*t*(3-2*t)});
const layers=Object.freeze(['ground','behind','world','front','overlay']);
const copyPoint=(p={})=>Object.freeze({x:finite(p.x??0,'x'),y:finite(p.y??0,'y'),z:finite(p.z??0,'z')});
function track(keys,t,fallback=0){if(!keys?.length)return fallback;if(t<=keys[0].t)return keys[0].v;for(let i=1;i<keys.length;i++){const b=keys[i],a=keys[i-1];if(t<=b.t)return lerp(a.v,b.v,(ease[b.ease]??ease.linear)(clamp((t-a.t)/(b.t-a.t))));}return keys.at(-1).v;}
// Advanced clips can mix individual images and arbitrary atlas rectangles.
// Playback rate changes animation time only, not the lifetime of the effect.
const compiledAnimations=new WeakMap();
const blendSurfaces=new WeakMap();
const spriteGlowCache=new Map(),spriteGlowIds=new WeakMap(),SPRITE_GLOW_BUDGET=8*1024*1024,SPRITE_GLOW_LIMIT=48;
let spriteGlowBytes=0,spriteGlowSerial=0;
function spriteGlowTexture(part,options){if(!part?.im||!options||typeof options.color!=='string'||!options.color)return null;const Surface=root.OffscreenCanvas??root.document?.createElement?.bind(root.document);if(!Surface)return null;let imageId=spriteGlowIds.get(part.im);if(!imageId)spriteGlowIds.set(part.im,imageId=++spriteGlowSerial);const radius=Math.max(1,Math.min(96,Math.round((options.radius??14)*part.w/part.dw*2)/2)),pad=Math.ceil(radius*3),width=Math.ceil(part.w+pad*2),height=Math.ceil(part.h+pad*2),bytes=width*height*4;if(bytes>SPRITE_GLOW_BUDGET/2)return null;const key=`${imageId}|${part.sx},${part.sy},${part.w},${part.h}|${options.color}|${radius}`,cached=spriteGlowCache.get(key);if(cached){spriteGlowCache.delete(key);spriteGlowCache.set(key,cached);return cached;}let mask,canvas;try{mask=root.OffscreenCanvas?new root.OffscreenCanvas(width,height):Surface('canvas');canvas=root.OffscreenCanvas?new root.OffscreenCanvas(width,height):Surface('canvas');if(!mask||!canvas)return null;if(!root.OffscreenCanvas){mask.width=canvas.width=width;mask.height=canvas.height=height;}const m=mask.getContext('2d'),g=canvas.getContext('2d');if(!m||!g||!('filter'in g))return null;m.drawImage(part.im,part.sx,part.sy,part.w,part.h,pad,pad,part.w,part.h);m.globalCompositeOperation='source-in';m.fillStyle=options.color;m.fillRect(0,0,width,height);g.filter=`blur(${radius}px)`;g.drawImage(mask,0,0);g.filter='none';}catch{return null;}const value={canvas,pad,width,height,bytes};spriteGlowCache.set(key,value);spriteGlowBytes+=bytes;while(spriteGlowCache.size>SPRITE_GLOW_LIMIT||spriteGlowBytes>SPRITE_GLOW_BUDGET){const oldest=spriteGlowCache.keys().next().value,entry=spriteGlowCache.get(oldest);spriteGlowCache.delete(oldest);spriteGlowBytes-=entry.bytes;}return value;}
function compileAnimation(a){
 if(!a||!Array.isArray(a.frames)||!a.frames.length)throw new TypeError('animation.frames');
 const mode=a.mode??'once',rate=a.rate??1,hold=a.holdLast??true,blendMs=a.blendMs??0;
 if(!['once','loop','pingpong'].includes(mode)||!Number.isFinite(rate)||rate<=0||typeof hold!=='boolean'||!Number.isFinite(blendMs)||blendMs<0)throw new RangeError('animation settings');
 const frames=a.frames.map((f,i)=>{
  if(typeof f.image!=='string'||!f.image||!Number.isFinite(f.ms)||f.ms<=0)throw new TypeError('animation frame '+i);
  if(f.rect!==undefined&&(!Array.isArray(f.rect)||f.rect.length!==4||!f.rect.every(Number.isInteger)||f.rect[0]<0||f.rect[1]<0||f.rect[2]<=0||f.rect[3]<=0))throw new RangeError('frame rect');
  for(const k of ['anchorX','anchorY','offsetX','offsetY','width','height'])if(f[k]!==undefined&&(!Number.isFinite(f[k])||(['width','height'].includes(k)&&f[k]<=0)))throw new RangeError(k);
  return {...f,index:i};
 });
 if(frames.some(f=>blendMs>=f.ms))throw new RangeError('animation blendMs must be shorter than each frame');
 const sequence=Array.from(frames.keys());if(a.reverse===true)sequence.reverse();
 if(mode==='pingpong'&&sequence.length>2)sequence.push(...sequence.slice(1,-1).reverse());
 let total=0;const ends=sequence.map(i=>total+=frames[i].ms);if(!Number.isFinite(total))throw new RangeError('animation duration');
 const repeats=a.repeats??(mode==='once'?1:Infinity);if((repeats!==Infinity&&(!Number.isInteger(repeats)||repeats<1))||(mode==='once'&&repeats!==1))throw new RangeError('repeats');
 return {frames,sequence,ends,total,rate,repeats,hold,mode,blendMs};
}
function animationPair(clip,age){let a=compiledAnimations.get(clip);if(!a){a=compileAnimation(clip.animation);compiledAnimations.set(clip,a);}const t=Math.max(0,finite(age,'animation age'))*a.rate;if(!Number.isFinite(t))throw new RangeError('animation time');if(!a.blendMs||a.sequence.length<2||t>=a.total*a.repeats)return {current:animationFrame(clip,age),next:null,blend:0};const local=t%a.total;let lo=0,hi=a.ends.length-1;while(lo<hi){const mid=(lo+hi)>>>1;if(local<a.ends[mid])hi=mid;else lo=mid+1;}const previous=lo?a.ends[lo-1]:0,frameAge=local-previous,idx=a.sequence[lo],last=lo===a.sequence.length-1;if(last&&a.mode==='once')return {current:a.frames[idx],next:null,blend:0};const nextIdx=a.sequence[(lo+1)%a.sequence.length],frameMs=a.frames[idx].ms,blend=clamp((frameAge-(frameMs-a.blendMs))/a.blendMs);return {current:a.frames[idx],next:a.frames[nextIdx],blend};}
function animationFrame(clip,age){
 let a=compiledAnimations.get(clip);if(!a){a=compileAnimation(clip.animation);compiledAnimations.set(clip,a);}
 const t=Math.max(0,finite(age,'animation age'))*a.rate;
 if(!Number.isFinite(t))throw new RangeError('animation time');
 if(t>=a.total*a.repeats){return a.hold?a.frames[a.sequence.at(-1)]:null;}
 const local=t%a.total;let lo=0,hi=a.ends.length-1;while(lo<hi){const mid=(lo+hi)>>>1;if(local<a.ends[mid])hi=mid;else lo=mid+1;}return a.frames[a.sequence[lo]];
}
function spriteFrame(clip,age){if(clip.animation)return animationFrame(clip,age);const f=clip.frames,cols=clip.cols,rows=clip.rows;if(!Number.isInteger(f)||f<1||!Number.isInteger(cols)||cols<1||!Number.isInteger(rows)||rows<1||f>cols*rows)throw new RangeError('invalid atlas');const p=clamp(age/clip.duration);const i=Math.min(f-1,Math.floor(p*f));return {index:i,col:i%cols,row:Math.floor(i/cols)};}
function position(clip,ctx,u){const a=ctx[clip.from??'target'],b=ctx[clip.to??clip.from??'target'];const q=(ease[clip.moveEase]??ease.linear)(u);return {x:lerp(a.x,b.x,q)+track(clip.x,u),y:lerp(a.y,b.y,q)+track(clip.y,u),z:lerp(a.z,b.z,q)+track(clip.z,u)};}
function validateMaterialTrack(value,name,min,max){if(Number.isFinite(value)){if(value<min||value>max)throw new RangeError(name);return;}if(!Array.isArray(value)||!value.length)throw new TypeError(name);let last=-1;for(const key of value){if(!Number.isFinite(key.t)||key.t<0||key.t>1||key.t<=last||!Number.isFinite(key.v)||key.v<min||key.v>max||(key.ease!==undefined&&!ease[key.ease]))throw new RangeError(name+' keyframe');last=key.t;}}
function normalize(def){if(!def||!Array.isArray(def.clips)||!def.clips.length)throw new TypeError('clips required');const clips=def.clips.map((raw,i)=>{const c=structuredClone(raw);c.at=finite(c.at??0,'at');c.duration=finite(c.duration,'duration');if(c.at<0||c.duration<=0)throw new RangeError('clip time');c.layer=c.layer??'world';if(!layers.includes(c.layer))throw new RangeError('layer');if(typeof c.type!=='string')throw new TypeError('type');for(const k of ['from','to'])if(c[k]!=null&&!['origin','target'].includes(c[k]))throw new RangeError(k);for(const k of ['x','y','z','alpha','scale','rotation'])if(c[k]!=null){if(!Array.isArray(c[k])||!c[k].length)throw new TypeError(k);let last=-1;for(const v of c[k]){if(!Number.isFinite(v.t)||v.t<0||v.t>1||v.t<=last||!Number.isFinite(v.v))throw new RangeError(k+' keyframe');last=v.t;}}if(c.type==='sprite'){spriteFrame(c,0);if((!c.animation&&typeof c.image!=='string')||!Number.isFinite(c.size)||c.size<=0)throw new TypeError('sprite image/size');if(c.glow!=null){const g=c.glow;if(!g||typeof g!=='object'||Array.isArray(g)||typeof g.color!=='string'||!g.color)throw new TypeError('sprite glow');if(g.radius!==undefined&&(!Number.isFinite(g.radius)||g.radius<0||g.radius>64))throw new RangeError('sprite glow radius');if(g.intensity!==undefined&&(!Number.isFinite(g.intensity)||g.intensity<0||g.intensity>1))throw new RangeError('sprite glow intensity');if(g.blend!==undefined&&!['source-over','lighter','screen'].includes(g.blend))throw new RangeError('sprite glow blend');}if(c.material!==undefined){const m=c.material;if(!m||typeof m!=='object'||Array.isArray(m))throw new TypeError('sprite material');for(const k of ['tint','edgeColor'])if(m[k]!==undefined&&(typeof m[k]!=='string'||!m[k]))throw new TypeError('material '+k);for(const [k,min,max] of [['saturation',0,2],['brightness',0,4],['contrast',0,2],['dissolve',0,1]])if(m[k]!==undefined)validateMaterialTrack(m[k],'material '+k,min,max);if(m.edgeWidth!==undefined&&(!Number.isFinite(m.edgeWidth)||m.edgeWidth<0||m.edgeWidth>.5))throw new RangeError('material edgeWidth');if(m.seed!==undefined&&(!Number.isInteger(m.seed)||m.seed<0||m.seed>4294967295))throw new RangeError('material seed');}}c.order=i;return c;});const cues=(def.cues??[]).map((c,i)=>{if(!Number.isFinite(c.at)||c.at<0||typeof c.name!=='string')throw new TypeError('cue');return {...structuredClone(c),order:i};}).sort((a,b)=>a.at-b.at||a.order-b.order);const duration=Math.max(...clips.map(c=>c.at+c.duration),...cues.map(c=>c.at)),byLayer=Object.fromEntries(layers.map(layer=>[layer,clips.filter(c=>c.layer===layer)])),activeLayers=layers.filter(layer=>byLayer[layer].length);return {clips,cues,duration,byLayer,activeLayers};}
class Engine{
 constructor({maxActive=128,onCue=()=>{},onError=()=>{},diagnostics=false,clock=null}={}){if(!Number.isInteger(maxActive)||maxActive<1)throw new RangeError('maxActive');if(clock!==null&&typeof clock!=='function')throw new TypeError('clock');this.maxActive=maxActive;this.onCue=onCue;this.onError=onError;this.diagnostics=!!diagnostics;this.clock=clock??(()=>root.performance?.now?.()??Date.now());this.defs=new Map();this.active=new Map();this.layerActive=new Map(layers.map(layer=>[layer,new Set()]));this.events=new Map();this.renderers=new Map();this.validators=new Map();this.time=0;this.serial=0;this.dropped=0;this.renderMetrics={drawCalls:0,samples:0,rendered:0,rendererCalls:0,batches:0,errors:0,totalMs:0,maxMs:0,recentMs:[],layers:Object.create(null),types:Object.create(null)};}
 register(id,definition){if(typeof id!=='string'||!id)throw new TypeError('id');const def=normalize(definition);for(const c of def.clips)this.validators.get(c.type)?.(c);this.defs.set(id,def);return this;}
 validator(type,validate){if(typeof validate!=='function')throw new TypeError('validate');this.validators.set(type,validate);return this;}
 renderer(type,draw){if(typeof type!=='string'||!type)throw new TypeError('renderer type');if(typeof draw==='function'){this.renderers.set(type,{draw});return this;}if(!draw||typeof draw!=='object'||(typeof draw.draw!=='function'&&typeof draw.drawBatch!=='function'))throw new TypeError('renderer must provide draw or drawBatch');this.renderers.set(type,draw);return this;}
 play(id,{origin,target=origin,scope='world',eventId=null}={}){const def=this.defs.get(id);if(!def)throw new Error('unknown effect: '+id);if(eventId!=null&&eventId===eventId&&scope===scope){const byEvent=this.events.get(scope),existing=byEvent?.get(eventId);if(existing!==undefined&&this.active.has(existing))return existing;}if(this.active.size>=this.maxActive){this.dropped++;return null;}const handle=++this.serial;const e={handle,id,def,start:this.time,context:{origin:copyPoint(origin),target:copyPoint(target)},scope,eventId,nextCue:0};this.active.set(handle,e);for(const layer of def.activeLayers)this.layerActive.get(layer).add(handle);if(eventId!=null&&eventId===eventId&&scope===scope){let byEvent=this.events.get(scope);if(!byEvent)this.events.set(scope,byEvent=new Map());byEvent.set(eventId,handle);}this.dispatch(e,0);return handle;}
 dispatch(e,age){while(this.active.has(e.handle)&&e.nextCue<e.def.cues.length&&e.def.cues[e.nextCue].at<=age){const c=e.def.cues[e.nextCue++];try{this.onCue({handle:e.handle,id:e.id,scope:e.scope,eventId:e.eventId,name:c.name,at:c.at,lateMs:Math.max(0,age-c.at),data:structuredClone(c.data),visualOnly:true});}catch(err){this.onError(err);}}}
 update(now){finite(now,'time');if(now<this.time)throw new RangeError('time cannot reverse');this.time=now;for(const e of [...this.active.values()]){if(!this.active.has(e.handle))continue;const age=now-e.start;this.dispatch(e,age);if(age>=e.def.duration)this._remove(e.handle);}}
 _remove(handle){const e=this.active.get(handle);if(!e)return false;this.active.delete(handle);for(const layer of e.def.activeLayers)this.layerActive.get(layer).delete(handle);if(e.eventId!=null&&e.eventId===e.eventId&&e.scope===e.scope){const byEvent=this.events.get(e.scope);if(byEvent?.get(e.eventId)===handle){byEvent.delete(e.eventId);if(!byEvent.size)this.events.delete(e.scope);}}return true;}
 cancel(handle){return this._remove(handle);}
 clear(scope){if(scope===undefined){this.active.clear();for(const set of this.layerActive.values())set.clear();this.events.clear();return;}for(const [h,e] of [...this.active])if(e.scope===scope)this._remove(h);}
 _eachSample(layer,view,visit){if(!layers.includes(layer))throw new RangeError('layer');let count=0;for(const handle of this.layerActive.get(layer)){const e=this.active.get(handle);if(!e)continue;const age=this.time-e.start;for(const c of e.def.byLayer[layer]){if(age<c.at||age>=c.at+c.duration)continue;const elapsed=age-c.at,u=elapsed/c.duration,p=position(c,e.context,u),x=p.x,y=p.y,z=p.z,alpha=clamp(track(c.alpha,u,1)),scale=Math.max(0,track(c.scale,u,1)),screenY=y-z;if(alpha===0||scale===0)continue;if(view&&layer!=='overlay'&&c.bounds!=null){const r=c.bounds*scale;if(x+r<view.left||x-r>view.right||screenY+r<view.top||screenY-r>view.bottom)continue;}visit({handle:e.handle,clip:c,elapsed,u,x,y,z,screenY,alpha,scale,rotation:track(c.rotation,u),origin:e.context.origin,target:e.context.target});count++;}}return count;}
 sample(layer,view=null){const list=[];this._eachSample(layer,view,item=>list.push(item));return list;}
 draw(ctx,layer,view=null,typeFilter=null,rendererOverrides=null){if(typeFilter!==null&&typeof typeFilter!=='function')throw new TypeError('typeFilter');if(rendererOverrides!==null&&(!rendererOverrides||typeof rendererOverrides!=='object'))throw new TypeError('rendererOverrides');let drawn=0,batch=[],batchRenderer=null,samples=0,calls=0,batches=0,errors=0;const typeSamples=Object.create(null),started=this.diagnostics?this.clock():0;const flush=()=>{if(!batch.length)return;const items=batch;batch=[];const renderer=batchRenderer;batchRenderer=null;batches++;calls++;ctx.save?.();try{const result=renderer.drawBatch(ctx,items,layer);if(typeof result==='number'){if(!Number.isInteger(result)||result<0||result>items.length)throw new TypeError('drawBatch must return an integer count within the batch size');drawn+=result;}else if(result!==false)drawn+=items.length;}catch(err){errors++;this.onError(err);}finally{ctx.restore?.();}};this._eachSample(layer,view,item=>{if(typeFilter&&!typeFilter(item.clip.type,item))return;samples++;typeSamples[item.clip.type]=(typeSamples[item.clip.type]??0)+1;const renderer=rendererOverrides?.[item.clip.type]??this.renderers.get(item.clip.type);if(!renderer){flush();return;}if(renderer.drawBatch){if(batchRenderer&&batchRenderer!==renderer)flush();batchRenderer=renderer;batch.push(item);return;}flush();calls++;ctx.save?.();try{if(renderer.draw(ctx,item)!==false)drawn++;}catch(err){errors++;this.onError(err);}finally{ctx.restore?.();}});flush();if(this.diagnostics){const elapsed=Math.max(0,this.clock()-started),m=this.renderMetrics,layerStats=m.layers[layer]??(m.layers[layer]={drawCalls:0,samples:0,rendered:0,rendererCalls:0,batches:0,errors:0,totalMs:0,maxMs:0,recentMs:[]});m.drawCalls++;m.samples+=samples;m.rendered+=drawn;m.rendererCalls+=calls;m.batches+=batches;m.errors+=errors;m.totalMs+=elapsed;m.maxMs=Math.max(m.maxMs,elapsed);m.recentMs.push(elapsed);if(m.recentMs.length>120)m.recentMs.shift();Object.assign(layerStats,{drawCalls:layerStats.drawCalls+1,samples:layerStats.samples+samples,rendered:layerStats.rendered+drawn,rendererCalls:layerStats.rendererCalls+calls,batches:layerStats.batches+batches,errors:layerStats.errors+errors,totalMs:layerStats.totalMs+elapsed,maxMs:Math.max(layerStats.maxMs,elapsed)});layerStats.recentMs.push(elapsed);if(layerStats.recentMs.length>120)layerStats.recentMs.shift();for(const [type,n] of Object.entries(typeSamples)){const t=m.types[type]??(m.types[type]={samples:0});t.samples+=n;}}return drawn;}
 setDiagnostics(enabled=true){this.diagnostics=!!enabled;return this;}
 resetDiagnostics(){this.renderMetrics={drawCalls:0,samples:0,rendered:0,rendererCalls:0,batches:0,errors:0,totalMs:0,maxMs:0,recentMs:[],layers:Object.create(null),types:Object.create(null)};return this;}
 _profileSnapshot(m){const percentile=a=>{if(!a.length)return 0;const sorted=[...a].sort((x,y)=>x-y);return sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*.95)-1)];};const layerEntries=Object.entries(m.layers).map(([k,v])=>[k,{drawCalls:v.drawCalls,samples:v.samples,rendered:v.rendered,rendererCalls:v.rendererCalls,batches:v.batches,errors:v.errors,totalMs:v.totalMs,maxMs:v.maxMs,avgMs:v.drawCalls?v.totalMs/v.drawCalls:0,p95Ms:percentile(v.recentMs)}]);return {enabled:this.diagnostics,drawCalls:m.drawCalls,samples:m.samples,rendered:m.rendered,rendererCalls:m.rendererCalls,batches:m.batches,errors:m.errors,totalMs:m.totalMs,maxMs:m.maxMs,avgMs:m.drawCalls?m.totalMs/m.drawCalls:0,p95Ms:percentile(m.recentMs),layers:Object.fromEntries(layerEntries),types:Object.fromEntries(Object.entries(m.types).map(([k,v])=>[k,{...v}]))};}
 stats(){return {active:this.active.size,activeByLayer:Object.fromEntries(layers.map(layer=>[layer,this.layerActive.get(layer).size])),registered:this.defs.size,dropped:this.dropped,render:this._profileSnapshot(this.renderMetrics)};}
}
function spriteRenderer(resolveImage){return (ctx,s)=>{
 const c=s.clip,pair=c.animation?animationPair(c,s.elapsed):{current:spriteFrame(c,s.elapsed),next:null,blend:0};if(!pair.current)return false;
 ctx.translate(s.x,s.screenY);ctx.rotate(s.rotation*Math.PI/180);ctx.globalCompositeOperation=c.blend??'source-over';const baseAlpha=ctx.globalAlpha*s.alpha;
 function part(f){const im=resolveImage(c.animation?f.image:c.image),iw=im?.naturalWidth??im?.width,ih=im?.naturalHeight??im?.height;if(!iw||!ih)return null;let sx,sy,w,h;if(c.animation){[sx,sy,w,h]=f.rect??[0,0,iw,ih];}else{w=iw/c.cols;h=ih/c.rows;sx=f.col*w;sy=f.row*h;}if(sx+w>iw||sy+h>ih)throw new RangeError('frame outside image');const dw=(f.width??c.size)*s.scale,dh=(f.height??(f.width??c.size)*h/w)*s.scale;return {im,sx,sy,w,h,dw,dh,dx:-dw*(f.anchorX??c.anchorX??.5)+(f.offsetX??0)*s.scale,dy:-dh*(f.anchorY??c.anchorY??.5)+(f.offsetY??0)*s.scale};}
 function drawGlow(q,g,alpha){if(!q||!g||alpha<=0||(g.radius??14)<=0||(g.intensity??.7)<=0)return;const texture=spriteGlowTexture(q,g),blend=g.blend??'lighter',intensity=g.intensity??.7,sx=q.dw/q.w,sy=q.dh/q.h;ctx.save();try{if(c.flipX||c.flipY)ctx.scale(c.flipX?-1:1,c.flipY?-1:1);ctx.globalCompositeOperation=blend;ctx.globalAlpha=alpha*intensity;if(texture)ctx.drawImage(texture.canvas,q.dx-texture.pad*sx,q.dy-texture.pad*sy,q.dw*texture.width/q.w,q.dh*texture.height/q.h);else{ctx.shadowColor=g.color;ctx.shadowBlur=g.radius??14;ctx.drawImage(q.im,q.sx,q.sy,q.w,q.h,q.dx,q.dy,q.dw,q.dh);}}finally{ctx.restore();}}
 function drawDirect(f,opacity){if(!f||opacity<=0)return false;const q=part(f);if(!q)return false;if(c.glow)drawGlow(q,c.glow,baseAlpha*opacity);ctx.globalAlpha=baseAlpha*opacity;if(c.flipX||c.flipY){ctx.save();ctx.scale(c.flipX?-1:1,c.flipY?-1:1);ctx.drawImage(q.im,q.sx,q.sy,q.w,q.h,q.dx,q.dy,q.dw,q.dh);ctx.restore();}else ctx.drawImage(q.im,q.sx,q.sy,q.w,q.h,q.dx,q.dy,q.dw,q.dh);return true;}
 if(pair.next&&pair.blend>0){const a=part(pair.current),b=part(pair.next);if(a&&b){if(c.glow){drawGlow(a,c.glow,baseAlpha*(1-pair.blend));drawGlow(b,c.glow,baseAlpha*pair.blend);}const left=Math.min(a.dx,b.dx),top=Math.min(a.dy,b.dy),right=Math.max(a.dx+a.dw,b.dx+b.dw),bottom=Math.max(a.dy+a.dh,b.dy+b.dh),width=Math.max(1,Math.ceil(right-left)),height=Math.max(1,Math.ceil(bottom-top));let sx=1,sy=1;try{const m=ctx.getTransform?.();if(m){sx=Math.hypot(m.a,m.b)||1;sy=Math.hypot(m.c,m.d)||1;}}catch{}let entry=blendSurfaces.get(ctx);if(!entry){const Surface=root.OffscreenCanvas??root.document?.createElement?.bind(root.document);if(!Surface)return drawDirect(pair.current,1);entry={canvas:root.OffscreenCanvas?new root.OffscreenCanvas(1,1):Surface('canvas'),ctx:null,width:0,height:0};if(!entry.canvas)return drawDirect(pair.current,1);blendSurfaces.set(ctx,entry);}const pw=Math.max(1,Math.ceil(width*sx)),ph=Math.max(1,Math.ceil(height*sy));if(entry.width!==pw||entry.height!==ph){entry.canvas.width=pw;entry.canvas.height=ph;entry.ctx=entry.canvas.getContext('2d');entry.width=pw;entry.height=ph;}const bctx=entry.ctx;bctx.setTransform(1,0,0,1,0,0);bctx.clearRect(0,0,pw,ph);bctx.save();bctx.scale(sx,sy);if(c.flipX){bctx.translate(width,0);bctx.scale(-1,1);}if(c.flipY){bctx.translate(0,height);bctx.scale(1,-1);}bctx.globalCompositeOperation='source-over';bctx.globalAlpha=1-pair.blend;bctx.drawImage(a.im,a.sx,a.sy,a.w,a.h,a.dx-left,a.dy-top,a.dw,a.dh);bctx.globalCompositeOperation='lighter';bctx.globalAlpha=pair.blend;bctx.drawImage(b.im,b.sx,b.sy,b.w,b.h,b.dx-left,b.dy-top,b.dw,b.dh);bctx.restore();ctx.globalAlpha=baseAlpha;ctx.drawImage(entry.canvas,0,0,pw,ph,left,top,width,height);return true;}}
 return drawDirect(pair.current,1);
};}
const api=Object.freeze({Engine,track,spriteFrame,spriteRenderer,animationFrame,animationPair,layers,ease});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PopoFX=api;
})(globalThis);

;
/* POPO FX v0.3 — deterministic, time-based particles. World units, ms, velocity units/sec. */
(function(root){'use strict';
const core=typeof module!=='undefined'&&module.exports?require('./popofx-core.js'):root.PopoFX;
const {track}=core, TAU=Math.PI*2, LIMIT=2048, UINT32_RANGE=4294967296;
const cache=new WeakMap();
const smokeTextures=new Map(),SMOKE_SIZE=128,SMOKE_CACHE_LIMIT=32;
function smokeTexture(color){let texture=smokeTextures.get(color);if(texture){smokeTextures.delete(color);smokeTextures.set(color,texture);return texture;}const Surface=root.OffscreenCanvas??root.document?.createElement?.bind(root.document);if(!Surface)return null;texture=root.OffscreenCanvas?new root.OffscreenCanvas(SMOKE_SIZE,SMOKE_SIZE):Surface('canvas');if(!texture)return null;if(!root.OffscreenCanvas){texture.width=SMOKE_SIZE;texture.height=SMOKE_SIZE;}const ctx=texture.getContext?.('2d');if(!ctx)return null;const radius=SMOKE_SIZE/2,g=ctx.createRadialGradient(radius,radius,0,radius,radius,radius);g.addColorStop(0,color);g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(0,0,SMOKE_SIZE,SMOKE_SIZE);smokeTextures.set(color,texture);while(smokeTextures.size>SMOKE_CACHE_LIMIT)smokeTextures.delete(smokeTextures.keys().next().value);return texture;}
function num(x,lo,hi,label){if(!Number.isFinite(x)||x<lo||x>hi)throw new RangeError(label);return x;}
function range(x,def,lo,hi,label){const a=x??def,b=Array.isArray(a)?a:[a,a];if(b.length!==2||b[0]>b[1])throw new RangeError(label);return b.map(v=>num(v,lo,hi,label));}
function curve(k,def,label){const a=k??def;if(!Array.isArray(a)||!a.length)throw new TypeError(label);let last=-1;return a.map(p=>{num(p.t,0,1,label);num(p.v,0,label==='alpha'?1:100,label);if(p.t<=last)throw new RangeError(label);last=p.t;return {...p};});}
function compile(c){const p=c.particles??{};const duration=num(c.duration,1,600000,'duration'),emitMs=num(p.emitMs??0,0,duration,'emitMs');const burst=num(p.burst??0,0,LIMIT,'burst'),rate=num(p.rate??0,0,LIMIT,'rate');if(!Number.isInteger(burst))throw new RangeError('burst');const total=burst+Math.floor(emitMs*rate/1000);if(!total||total>LIMIT)throw new RangeError('particle count');const life=range(p.life,[300,600],1,60000,'life');if(emitMs+life[1]>duration)throw new RangeError('duration must include emission and lifetime');const shape=p.shape??'circle';if(!['circle','spark','shard','smoke','sprite'].includes(shape))throw new RangeError('shape');if(shape==='sprite'&&(typeof p.image!=='string'||!p.image))throw new TypeError('image');const colors=p.colors??['#ffb54a','#fff4b0'];if(!Array.isArray(colors)||!colors.length||colors.some(v=>typeof v!=='string'||!v))throw new TypeError('colors');const seed=num(p.seed??0,0,4294967295,'seed');if(!Number.isInteger(seed))throw new RangeError('seed');const blend=p.blend??'source-over';if(!['source-over','lighter','screen','multiply'].includes(blend))throw new RangeError('blend');const bounce=num(p.bounce??0,0,.95,'bounce'),friction=num(p.friction??.72,0,1,'friction'),gravity=num(p.gravity??0,-10000,10000,'gravity');if(bounce>0&&(p.floor!==true||gravity<=0))throw new RangeError('bounce requires floor:true and positive gravity');const cacheSlots=Math.min(total,burst+Math.ceil(rate*life[1]/1000)+1);return {emitMs,burst,rate,total,cacheSlots,life,shape,colors:[...colors],seed,blend,image:p.image,speed:range(p.speed,[30,100],0,10000,'speed'),angle:range(p.angle,[0,360],-3600,3600,'angle'),rise:range(p.rise,[0,0],-10000,10000,'rise'),size:range(p.size,[3,8],.1,2048,'size'),spread:range(p.spread,[0,0],0,2048,'spread'),spin:range(p.spin,[0,0],-10000,10000,'spin'),gravity,windX:num(p.windX??0,-10000,10000,'windX'),windY:num(p.windY??0,-10000,10000,'windY'),floor:p.floor===true,bounce,friction,alpha:curve(p.alpha,[{t:0,v:1},{t:1,v:0}],'alpha'),scale:curve(p.scale,[{t:0,v:1},{t:1,v:.25}],'scale'),instances:new WeakMap()};}
function get(c){let p=cache.get(c);if(!p){p=compile(c);cache.set(c,p);}return p;}
function rng(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^a>>>15,1|a);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296;};}
const between=(r,a)=>a[0]+(a[1]-a[0])*r();
function particleInstance(s,p){const key=s.origin&&typeof s.origin==='object'?s.origin:s;let instance=p.instances.get(key);if(!instance){instance={values:new Uint32Array(p.cacheSlots*10),indices:new Int32Array(p.cacheSlots).fill(-1)};p.instances.set(key,instance);}return instance;}
function traitsFor(s,p,i){const instance=particleInstance(s,p),slot=i%p.cacheSlots,base=slot*10;if(instance.indices[slot]!==i){const r=rng(p.seed^Math.imul(s.handle,0x9e3779b1)^Math.imul(s.clip.order??0,0x85ebca6b)^Math.imul(i+1,0xc2b2ae35));for(let j=0;j<10;j++)instance.values[base+j]=Math.floor(r()*UINT32_RANGE);instance.indices[slot]=i;}return {traits:instance.values,base};}
function birthPosition(s,born){const c=s.clip,q=born/c.duration,a=s[c.from??'target'],b=s[c.to??c.from??'target'],m=(core.ease[c.moveEase]??core.ease.linear)(q);return {x:a.x+(b.x-a.x)*m+track(c.x,q),y:a.y+(b.y-a.y)*m+track(c.y,q),z:a.z+(b.z-a.z)*m+track(c.z,q)};}
// Initial data is computed once per emitter. The WebGL vertex shader evaluates motion at render time.
function gpuPlan(s,{quality=1,limit=LIMIT}={}){const p=get(s.clip);num(quality,0,1,'quality');num(limit,0,16384,'limit');if(!Number.isInteger(limit))throw new RangeError('limit');if(!quality||!limit||p.bounce>0||p.alpha.length>8||p.scale.length>8||(p.rate>0&&p.total>256))return null;
 const records=[],stride=Math.ceil(1/quality);for(let i=0;i<p.total&&records.length<limit;i+=stride){const born=i<p.burst?0:(i-p.burst+1)*1000/p.rate,{traits:r,base}=traitsFor(s,p,i),f=k=>r[base+k]/UINT32_RANGE,life=p.life[0]+(p.life[1]-p.life[0])*f(0),angle=(p.angle[0]+(p.angle[1]-p.angle[0])*f(1))*Math.PI/180,speed=p.speed[0]+(p.speed[1]-p.speed[0])*f(2),rise=p.rise[0]+(p.rise[1]-p.rise[0])*f(3),radius=p.spread[0]+(p.spread[1]-p.spread[0])*f(4),theta=f(5)*TAU,size=p.size[0]+(p.size[1]-p.size[0])*f(6),spin=(p.spin[0]+(p.spin[1]-p.spin[0])*f(7))*Math.PI/180,at=birthPosition(s,born);
  records.push({index:i,born,life,x:at.x+radius*Math.cos(theta),y:at.y+radius*Math.sin(theta),z:at.z,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,vz:rise,size,rotation:f(8)*TAU,spin,color:p.colors[Math.floor(f(9)*p.colors.length)]});}
 return {records,shape:p.shape,image:p.image,blend:p.blend,gravity:p.gravity,windX:p.windX,windY:p.windY,floor:p.floor,alpha:p.alpha,scale:p.scale,maxLife:p.life[1]};}
function ballistic(z0,vz,g,t,{floor=false,bounce=0,friction=.72,vx=0,vy=0,windX=0,windY=0}={}){let z=z0,rx=0,ry=0,dx=vx,dy=vy,left=t,bounces=0;for(let n=0;n<9&&left>1e-7;n++){if(!floor||g<=0||bounce<=0){rx+=dx*left+.5*windX*left*left;ry+=dy*left+.5*windY*left*left;z+=vz*left-.5*g*left*left;if(floor)z=Math.max(0,z);return {z,rx,ry,bounces};}const disc=vz*vz+2*g*z,hit=(vz+Math.sqrt(Math.max(0,disc)))/g;if(!Number.isFinite(hit)||hit>=left){rx+=dx*left+.5*windX*left*left;ry+=dy*left+.5*windY*left*left;z=Math.max(0,z+vz*left-.5*g*left*left);return {z,rx,ry,bounces};}rx+=dx*hit+.5*windX*hit*hit;ry+=dy*hit+.5*windY*hit*hit;left-=hit;vz=-Math.sqrt(Math.max(0,disc))*bounce;dx=(dx+windX*hit)*friction;dy=(dy+windY*hit)*friction;z=0;bounces++;if(Math.abs(vz)<1){return {z:0,rx,ry,bounces};}}return {z:Math.max(0,z),rx,ry,bounces};}
function sampleInto(s,{quality=1,limit=LIMIT}={},out){const c=s.clip,p=get(c);num(quality,0,1,'quality');num(limit,0,LIMIT,'limit');if(!Number.isInteger(limit))throw new RangeError('limit');if(!limit||!quality||s.elapsed<0||s.elapsed>=c.duration)return 0;
 let count=0;const stride=Math.ceil(1/quality),end=Math.min(p.total,p.burst+Math.floor(s.elapsed*p.rate/1000));const start=s.elapsed>=p.life[1]?Math.max(p.burst,p.burst+Math.floor((s.elapsed-p.life[1])*p.rate/1000)):0;
 for(let i=Math.ceil(start/stride)*stride;i<end&&count<limit;i+=stride){const born=i<p.burst?0:(i-p.burst+1)*1000/p.rate;const age=s.elapsed-born;if(age<0)continue;const {traits,base}=traitsFor(s,p,i),life=p.life[0]+(p.life[1]-p.life[0])*traits[base]/UINT32_RANGE;if(age>=life)continue;const t=age/1000,u=age/life,angle=(p.angle[0]+(p.angle[1]-p.angle[0])*traits[base+1]/UINT32_RANGE)*Math.PI/180,speed=p.speed[0]+(p.speed[1]-p.speed[0])*traits[base+2]/UINT32_RANGE,rise=p.rise[0]+(p.rise[1]-p.rise[0])*traits[base+3]/UINT32_RANGE,radius=p.spread[0]+(p.spread[1]-p.spread[0])*traits[base+4]/UINT32_RANGE,theta=traits[base+5]/UINT32_RANGE*TAU,size=(p.size[0]+(p.size[1]-p.size[0])*traits[base+6]/UINT32_RANGE)*track(p.scale,u,1)*s.scale,spin=p.spin[0]+(p.spin[1]-p.spin[0])*traits[base+7]/UINT32_RANGE,rot=traits[base+8]/UINT32_RANGE*TAU+spin*t*Math.PI/180,color=p.colors[Math.floor(traits[base+9]/UINT32_RANGE*p.colors.length)];
 // Use the emitter position at birth, not at current time, so moving emitters leave a trail.
 const at=birthPosition(s,born),vx=Math.cos(angle)*speed,vy=Math.sin(angle)*speed,motion=ballistic(at.z,rise,p.gravity,t,{floor:p.floor,bounce:p.bounce,friction:p.friction,vx,vy,windX:p.windX,windY:p.windY});
 const alpha=track(p.alpha,u,1)*s.alpha;if(size<=0||alpha<=0)continue;const item=out[count]??(out[count]={});item.index=i;item.x=at.x+radius*Math.cos(theta)+motion.rx;item.y=at.y+radius*Math.sin(theta)+motion.ry;item.z=motion.z;item.size=size;item.alpha=alpha;item.rotation=rot;item.color=color;item.shape=p.shape;item.image=p.image;item.blend=p.blend;item.bounces=motion.bounces;count++;}return count;}
function sample(s,options){const out=[];out.length=sampleInto(s,options,out);return out;}
function install(engine,{maxPerFrame=768,quality=1,resolveImage=()=>null}={}){num(maxPerFrame,1,16384,'maxPerFrame');if(!Number.isInteger(maxPerFrame))throw new RangeError('maxPerFrame');num(quality,0,1,'quality');let used=0,stamp=null;const state={beginFrame(){used=0;stamp=engine.time;},setQuality(q){quality=num(q,0,1,'quality');},stats(){return {drawn:used,maxPerFrame,quality};}};
 const pool=[];engine.validator('particles',get);engine.renderer('particles',{drawBatch(ctx,samples){if(stamp!==engine.time)state.beginFrame();const baseAlpha=ctx.globalAlpha;let rendered=0;for(const s of samples){const count=sampleInto(s,{quality,limit:Math.min(LIMIT,maxPerFrame-used)},pool);let drawn=0;for(let i=0;i<count;i++){const p=pool[i],x=p.x,y=p.y-p.z,r=p.size/2;const im=p.shape==='sprite'?resolveImage(p.image):null;if(p.shape==='sprite'&&!(im?.naturalWidth??im?.width))continue;ctx.globalAlpha=baseAlpha*p.alpha;ctx.globalCompositeOperation=p.blend;ctx.fillStyle=p.color;if(p.shape==='sprite'){const w=im.naturalWidth??im.width,h=im.naturalHeight??im.height;ctx.save();try{ctx.translate(x,y);ctx.rotate(p.rotation);ctx.drawImage(im,-r,-r*h/w,p.size,p.size*h/w);}finally{ctx.restore();}}else if(p.shape==='spark'||p.shape==='shard'){const co=Math.cos(p.rotation),si=Math.sin(p.rotation),side=r*.4;ctx.beginPath();ctx.moveTo(x+r*si,y-r*co);ctx.lineTo(x+side*co,y+side*si);ctx.lineTo(x-r*si,y+r*co);ctx.lineTo(x-side*co,y-side*si);ctx.closePath();ctx.fill();}else if(p.shape==='smoke'){const texture=smokeTexture(p.color);if(texture)ctx.drawImage(texture,x-r,y-r,p.size,p.size);else{const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,p.color);g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,p.size,p.size);}}else{ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();}drawn++;used++;}if(drawn)rendered++;}return rendered;}});return state;}
const api=Object.freeze({compile,sample,sampleInto,gpuPlan,install,ballistic});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PopoFXParticles=api;
})(globalThis);

;
/* POPO FX v0.4 — analytic, time-based trails. No frame history or gameplay changes. */
(function(root){'use strict';
const core=typeof module!=='undefined'&&module.exports?require('./popofx-core.js'):root.PopoFX;
const {track,ease}=core, cache=new WeakMap(), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function num(x,min,max,k){if(!Number.isFinite(x)||x<min||x>max)throw new RangeError(k);return x;}
function compile(c){const p=c.trail??{};const duration=num(c.duration,1,600000,'duration'),travel=num(p.travelMs??duration,1,duration,'travelMs'),tail=num(p.tailMs??200,1,10000,'tailMs'),step=num(p.stepMs??16,1,10000,'stepMs');if(travel+tail>duration)throw new RangeError('duration must include tail drain');if(c.bounds!=null)throw new RangeError('head-only bounds unsafe for trails');const mode=p.mode??'ribbon',blend=p.blend??'source-over';if(!['ribbon','ghost'].includes(mode)||!['source-over','lighter','screen','multiply'].includes(blend))throw new RangeError('mode/blend');if(mode==='ghost'&&(typeof p.image!=='string'||!p.image))throw new TypeError('image');const max=num(p.maxSamples??64,2,256,'maxSamples');if(!Number.isInteger(max))throw new RangeError('maxSamples');const color=p.color??'#ffb45a',coreColor=p.coreColor??null;if(typeof color!=='string'||!color||coreColor!==null&&(typeof coreColor!=='string'||!coreColor))throw new TypeError('color');return {travel,tail,step,mode,blend,max,color,coreColor,glow:num(p.glow??.16,0,1,'glow'),image:p.image,width:num(p.width??20,.1,4096,'width'),opacity:num(p.opacity??.8,0,1,'opacity'),fadePower:num(p.fadePower??1,.1,8,'fadePower'),taper:num(p.taper??.8,0,1,'taper'),rotate:p.rotate!==false,angle:num(p.angleOffset??0,-3600,3600,'angleOffset')*Math.PI/180};}
function get(c){let p=cache.get(c);if(!p){p=compile(c);cache.set(c,p);}return p;}
function point(s,t,p=get(s.clip)){const c=s.clip,u=clamp(t/p.travel,0,1),q=(ease[c.moveEase]??ease.linear)(u),a=s[c.from??'target'],b=s[c.to??c.from??'target'];const x=a.x+(b.x-a.x)*q+track(c.x,u),y=a.y+(b.y-a.y)*q+track(c.y,u),z=a.z+(b.z-a.z)*q+track(c.z,u);return {x,y,z,screenY:y-z};}
function sample(s,{quality=1,limit=256,path=point}={}){const p=get(s.clip);num(quality,0,1,'quality');num(limit,0,256,'limit');if(!Number.isInteger(limit))throw new RangeError('limit');const cap=Math.min(p.max,limit),t=s.elapsed;if(!quality||cap<2||t<=0||t>=p.travel+p.tail)return [];const lo=Math.max(0,t-p.tail),hi=Math.min(t,p.travel);if(hi<=lo)return [];const n=Math.min(cap,Math.max(2,Math.ceil((hi-lo)/(p.step/quality))+1)),out=[];for(let i=0;i<n;i++){const time=lo+(hi-lo)*i/(n-1),pt=path(s,time,p),before=path(s,Math.max(0,time-1),p),after=path(s,Math.min(p.travel,time+1),p),age=clamp((t-time)/p.tail,0,1),fade=(1-age)**p.fadePower;out.push({...pt,time,angle:p.rotate?Math.atan2(after.screenY-before.screenY,after.x-before.x)+p.angle:p.angle,alpha:p.opacity*fade*s.alpha,width:p.width*(1-p.taper*age)*s.scale});}return out;}
function install(engine,{maxPerFrame=512,quality=1,resolveImage=()=>null,type='trail',path=point,validate=get}={}){num(maxPerFrame,2,16384,'maxPerFrame');if(!Number.isInteger(maxPerFrame))throw new RangeError('maxPerFrame');num(quality,0,1,'quality');let used=0,stamp=null;const state={beginFrame(){used=0;stamp=engine.time;},setQuality(q){quality=num(q,0,1,'quality');},stats(){return {used,maxPerFrame,quality};}};engine.validator(type,validate);engine.renderer(type,(ctx,s)=>{if(stamp!==engine.time)state.beginFrame();const p=get(s.clip),points=sample(s,{quality,limit:Math.min(256,maxPerFrame-used),path});if(points.length<2)return false;const im=p.mode==='ghost'?resolveImage(p.image):null,w=im?.naturalWidth??im?.width,h=im?.naturalHeight??im?.height;if(p.mode==='ghost'&&(!w||!h))return false;const base=ctx.globalAlpha;ctx.globalCompositeOperation=p.blend;let drawn=0;if(p.mode==='ghost'){for(const a of points){if(a.alpha<=0||a.width<=0)continue;ctx.save();try{ctx.globalAlpha=base*a.alpha;ctx.translate(a.x,a.screenY);ctx.rotate(a.angle);ctx.drawImage(im,-a.width/2,-a.width*h/w/2,a.width,a.width*h/w);drawn++;}finally{ctx.restore();}}}else{ctx.lineCap='round';for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(a.x===b.x&&a.screenY===b.screenY)continue;const alpha=base*(a.alpha+b.alpha)/2,width=(a.width+b.width)/2;if(alpha<=0||width<=0)continue;ctx.beginPath();ctx.moveTo(a.x,a.screenY);ctx.lineTo(b.x,b.screenY);if(p.coreColor){ctx.strokeStyle=p.color;ctx.globalAlpha=alpha*p.glow;ctx.lineWidth=width*2.8;ctx.stroke();ctx.strokeStyle=p.coreColor;ctx.globalAlpha=alpha*.82;ctx.lineWidth=Math.max(.6,width*.38);ctx.stroke();}else{ctx.strokeStyle=p.color;ctx.globalAlpha=alpha;ctx.lineWidth=width;ctx.stroke();}drawn++;}}used+=points.length;return drawn>0;});return state;}
const api=Object.freeze({compile,point,sample,install});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PopoFXTrails=api;
})(globalThis);

;
/* POPO FX v0.5 — visual-only projectile trajectories, shadow and impact cue. */
(function(root){'use strict';
const core=typeof module!=='undefined'&&module.exports?require('./popofx-core.js'):root.PopoFX;
const trails=typeof module!=='undefined'&&module.exports?require('./popofx-trails.js'):root.PopoFXTrails;
const {ease,track,spriteRenderer,spriteFrame}=core,cache=new WeakMap();
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
function num(v,a,b,k){if(!Number.isFinite(v)||v<a||v>b)throw new RangeError(k);return v;}
function compile(c){const p=c.projectile??{}, mode=p.mode??'linear',travel=num(p.travelMs??c.duration,1,c.duration,'travelMs');
 if(!['linear','arc','fall','guided'].includes(mode))throw new RangeError('mode');
 if(c.bounds!=null)throw new RangeError('projectile bounds must use projected trajectory');
 const motion=p.ease??(mode==='fall'?'inQuad':'linear');if(!Object.hasOwn(ease,motion))throw new RangeError('ease');
 const startHeight=num(p.startHeight??(mode==='fall'?400:0),0,100000,'startHeight'),arcHeight=num(p.arcHeight??(mode==='arc'?150:0),0,100000,'arcHeight');
 const shadow=p.shadow??{};
 return {mode,travel,motion,startHeight,arcHeight,curve:num(p.curve??0,-100000,100000,'curve'),startX:num(p.startX??0,-100000,100000,'startX'),startY:num(p.startY??0,-100000,100000,'startY'),rotate:p.rotate!==false,angle:num(p.angleOffset??0,-3600,3600,'angleOffset'),shadow:{radius:num(shadow.radius??22,.1,4096,'shadow radius'),ratio:num(shadow.ratio??.5,.05,1,'shadow ratio'),opacity:num(shadow.opacity??.4,0,1,'shadow opacity'),heightScale:num(shadow.heightScale??180,1,100000,'shadow heightScale')}};
}
function get(c){let p=cache.get(c);if(!p){p=compile(c);cache.set(c,p);}return p;}
// targetAt must be a pure time-indexed visual target lookup. No gameplay or collision query.
function point(s,t,targetAt){const c=s.clip,p=get(c),u=clamp(t/p.travel),q=ease[p.motion](u),a=s[c.from??'origin'],fallback=s[c.to??'target'];let b=fallback;
 if(p.mode==='guided'&&targetAt){const v=targetAt(s.handle,clamp(t,0,p.travel),fallback);if(v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z??0))b={x:v.x,y:v.y,z:v.z??0};}
 const dx=fallback.x-a.x,dy=fallback.y-a.y,len=Math.hypot(dx,dy)||1,curve=4*q*(1-q)*p.curve;
 const x=lerp(a.x+p.startX,b.x,q)-dy/len*curve+track(c.x,u),y=lerp(a.y+p.startY,b.y,q)+dx/len*curve+track(c.y,u);
 const z=Math.max(0,lerp(a.z+p.startHeight,b.z,q)+4*q*(1-q)*p.arcHeight+track(c.z,u));return {x,y,z,screenY:y-z};}
function pose(s,t,targetAt){const p=get(s.clip),a=point(s,t,targetAt),prev=point(s,Math.max(0,t-1),targetAt),next=point(s,Math.min(p.travel,t+1),targetAt);const dx=next.x-prev.x,dy=next.screenY-prev.screenY;return {...a,rotation:p.angle+(p.rotate&&(dx||dy)?Math.atan2(dy,dx)*180/Math.PI:0)};}
function shadowPose(s,t,targetAt){const p=get(s.clip).shadow,a=point(s,t,targetAt),k=1+a.z/p.heightScale;return {x:a.x,y:a.y,rx:p.radius*s.scale*Math.min(2,Math.sqrt(k)),ry:p.radius*p.ratio*s.scale*Math.min(2,Math.sqrt(k)),alpha:p.opacity*s.alpha/k};}
function install(engine,{resolveImage=()=>null,targetAt,maxTrailSamples=512,quality=1}={}){const drawSprite=spriteRenderer(resolveImage);
 engine.validator('projectile',c=>{const p=get(c);if(c.duration!==p.travel)throw new RangeError('projectile duration must match travel');if(!Number.isFinite(c.size)||c.size<=0||(!c.animation&&(typeof c.image!=='string'||!c.image)))throw new TypeError('projectile sprite');spriteFrame(c,0);});
 engine.renderer('projectile',(ctx,s)=>drawSprite(ctx,{...s,...pose(s,s.elapsed,targetAt)}));
 engine.validator('projectileShadow',c=>{const p=get(c);if(c.layer!=='ground'||c.duration!==p.travel)throw new RangeError('shadow layer/duration');});
 engine.renderer('projectileShadow',(ctx,s)=>{const a=shadowPose(s,s.elapsed,targetAt);if(a.alpha<=0)return false;ctx.globalAlpha*=a.alpha;ctx.fillStyle='#15121a';ctx.beginPath();ctx.ellipse(a.x,a.y,a.rx,a.ry,0,0,2*Math.PI);ctx.fill();return true;});
 return trails.install(engine,{type:'projectileTrail',path:(s,t)=>point(s,t,targetAt),validate:c=>{const p=get(c),tr=trails.compile(c);if(p.travel!==tr.travel)throw new RangeError('trail/projectile travel mismatch');},resolveImage,maxPerFrame:maxTrailSamples,quality});
}
// A single definition builder shares the exact trajectory for head, shadow and tail.
function definition({at=0,travelMs=800,projectile={},sprite={},trail={},shadow=true,impactName='impact',impactData=null,from='origin',to='target'}={}){
 const p={...projectile,travelMs};const common={at,from,to,projectile:p};for(const k of ['x','y','z'])if(sprite[k]!=null)common[k]=sprite[k];const clips=[];
 if(shadow)clips.push({...common,type:'projectileShadow',layer:'ground',duration:travelMs});
 if(trail!==false){const tailMs=trail.tailMs??200;clips.push({...common,type:'projectileTrail',layer:'behind',duration:travelMs+tailMs,trail:{...trail,tailMs,travelMs}});}
 clips.push({...sprite,...common,type:'projectile',layer:'front',duration:travelMs});
 return {clips,cues:[{at:at+travelMs,name:impactName,data:impactData}]};
}
const api=Object.freeze({compile,point,pose,shadowPose,install,definition});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PopoFXProjectiles=api;
})(globalThis);

;
/* POPO FX v0.6 — visual-only Canvas2D lights, ground waves and optional flash. */
(function(root){'use strict';
const core=typeof module!=='undefined'&&module.exports?require('./popofx-core.js'):root.PopoFX;
const {ease}=core,cache=new WeakMap();
const glowTextures=new Map(),GLOW_TEXTURE_SIZE=256,GLOW_CACHE_LIMIT=32;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,u)=>a+(b-a)*u;
function num(v,a,b,k){if(!Number.isFinite(v)||v<a||v>b)throw new RangeError(k);return v;}
function color(v){if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))throw new RangeError('color must be #RRGGBB');return v;}
function rgba(hex,a){return `rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${clamp(a)})`;}
function glowTexture(hex){let canvas=glowTextures.get(hex);if(canvas){glowTextures.delete(hex);glowTextures.set(hex,canvas);return canvas;}const Surface=root.OffscreenCanvas??root.document?.createElement?.bind(root.document);if(!Surface)return null;canvas=root.OffscreenCanvas?new root.OffscreenCanvas(GLOW_TEXTURE_SIZE,GLOW_TEXTURE_SIZE):Surface('canvas');if(!canvas)return null;if(!root.OffscreenCanvas){canvas.width=GLOW_TEXTURE_SIZE;canvas.height=GLOW_TEXTURE_SIZE;}const ctx=canvas.getContext('2d');if(!ctx)return null;const r=GLOW_TEXTURE_SIZE/2,g=ctx.createRadialGradient(r,r,0,r,r,r);g.addColorStop(0,rgba(hex,1));g.addColorStop(.35,rgba(hex,.52));g.addColorStop(1,rgba(hex,0));ctx.fillStyle=g;ctx.fillRect(0,0,GLOW_TEXTURE_SIZE,GLOW_TEXTURE_SIZE);glowTextures.set(hex,canvas);while(glowTextures.size>GLOW_CACHE_LIMIT)glowTextures.delete(glowTextures.keys().next().value);return canvas;}
function compile(c){const k=c.lighting??{},type=c.type;
 if(!['glow','shockwave','flash'].includes(type))throw new RangeError('lighting type');
 if(type==='flash'&&c.layer!=='overlay')throw new RangeError('flash requires overlay');
 if(type==='shockwave'&&c.layer!=='ground')throw new RangeError('shockwave requires ground');
 const tint=color(k.color??(type==='shockwave'?'#ffc874':'#fff0c0'));
 const motion=k.ease??'outQuad';if(!Object.hasOwn(ease,motion))throw new RangeError('lighting ease');
 const start=num(k.startRadius??(type==='shockwave'?8:80),0,4096,'startRadius'),end=num(k.endRadius??(type==='shockwave'?180:80),0,4096,'endRadius');
 const width=num(k.width??5,.1,256,'width'),ratio=num(k.ratio??(type==='shockwave'?.48:1),.05,1,'ratio');
 const strength=num(k.strength??(type==='flash'?.16:.65),0,1,'strength');
 const attack=num(k.attack??(type==='flash'?.12:.15),0,1,'attack');
 if(type==='flash'&&strength>.25)throw new RangeError('flash strength above safety cap');
 return {type,tint,motion,start,end,width,ratio,strength,attack,fill:num(k.fill??.12,0,1,'fill'),blend:k.blend??(type==='shockwave'?'source-over':'lighter')};
}
function get(c){let p=cache.get(c);if(!p){p=compile(c);if(!['source-over','lighter','screen'].includes(p.blend))throw new RangeError('blend');cache.set(c,p);}return p;}
function envelope(u,attack){u=clamp(u);return u<attack?u/attack:attack===1?1:(1-u)/(1-attack);}
function pose(s){const p=get(s.clip),u=clamp(s.u),q=ease[p.motion](u);return {x:s.x,y:p.type==='shockwave'?s.y:s.screenY,radius:lerp(p.start,p.end,q)*s.scale,ratio:p.ratio,width:p.width*s.scale*(1-.6*q),alpha:p.strength*s.alpha*envelope(u,p.attack),color:p.tint,fill:p.fill,blend:p.blend};}
function install(engine,{flashEnabled=true,flashStrength=1,quality=1,maxLights=32}={}){
 num(flashStrength,0,1,'flashStrength');num(quality,0,1,'quality');if(!Number.isInteger(maxLights)||maxLights<1)throw new RangeError('maxLights');
 let stamp=-1,used=0,flashed=false;function reset(){if(stamp!==engine.time){stamp=engine.time;used=0;flashed=false;}}
 function validate(c){const p=get(c);if(c.type==='glow')c.bounds=Math.max(p.start,p.end)+p.width;else delete c.bounds;if(c.type==='shockwave'&&(c.z?.some(k=>k.v!==0)))throw new RangeError('shockwave cannot have height track');}
 for(const type of ['glow','shockwave','flash'])engine.validator(type,validate);
 engine.renderer('glow',(ctx,s)=>{reset();const a=pose(s);if(!quality||a.radius<=0||a.alpha<=0||used>=maxLights)return false;used++;ctx.translate(a.x,a.y);ctx.scale(1,a.ratio);ctx.globalCompositeOperation=a.blend;ctx.globalAlpha*=a.alpha*quality;const texture=glowTexture(a.color);if(texture)ctx.drawImage(texture,-a.radius,-a.radius,a.radius*2,a.radius*2);else{const g=ctx.createRadialGradient(0,0,0,0,0,a.radius);g.addColorStop(0,rgba(a.color,1));g.addColorStop(.35,rgba(a.color,.52));g.addColorStop(1,rgba(a.color,0));ctx.fillStyle=g;ctx.fillRect(-a.radius,-a.radius,a.radius*2,a.radius*2);}return true;});
 engine.renderer('shockwave',(ctx,s)=>{reset();const a=pose(s);if(a.radius<=0||a.alpha<=0||used>=maxLights)return false;used++;ctx.globalCompositeOperation=a.blend;ctx.globalAlpha*=a.alpha;ctx.beginPath();ctx.ellipse(a.x,a.y,a.radius,a.radius*a.ratio,0,0,Math.PI*2);if(a.fill&&quality){ctx.fillStyle=rgba(a.color,a.fill*quality);ctx.fill();}ctx.strokeStyle=a.color;ctx.lineWidth=a.width;ctx.stroke();return true;});
 // One bounded overlay per engine timestamp; no accumulation across simultaneous skills.
 engine.renderer('flash',(ctx,s)=>{reset();const a=pose(s);if(!flashEnabled||!flashStrength||flashed||a.alpha<=0||!ctx.canvas?.width||!ctx.canvas?.height)return false;flashed=true;ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='source-over';ctx.globalAlpha=Math.min(.25,a.alpha*flashStrength*ctx.globalAlpha);ctx.fillStyle=a.color;ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);return true;});
 return {setQuality(q){quality=num(q,0,1,'quality');return this;},stats(){reset();return {used,flashed,maxLights,quality};}};
}
function impact({at=0,radius=180,color='#ffc874',flash=true}={}){return {clips:[
 {type:'glow',layer:'front',at,duration:360,lighting:{color,startRadius:radius*.36,endRadius:radius*.95,attack:.05,strength:.8}},
 {type:'shockwave',layer:'ground',at,duration:650,lighting:{color,startRadius:8,endRadius:radius,attack:.04,width:7,strength:.9}},
 ...(flash?[{type:'flash',layer:'overlay',at,duration:180,lighting:{color:'#fff1db',strength:.16,attack:.08}}]:[])]};}
const api=Object.freeze({compile,pose,envelope,install,impact});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PopoFXLighting=api;
})(globalThis);

;
/* POPO FX v0.7 — presentation-only camera and entity hit reactions. */
(function(root){'use strict';
const cache=new WeakMap();
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function num(x,a,b,k){if(!Number.isFinite(x)||x<a||x>b)throw new RangeError(k);return x;}
function compile(c){const r=c.reaction??{};if(!['cameraShake','hitReaction'].includes(c.type)||c.layer!=='overlay')throw new RangeError('reaction type/layer');
 const camera=c.type==='cameraShake';
 return {amplitude:num(r.amplitude??(camera?6:3),0,48,'amplitude'),frequency:num(r.frequency??18,1,60,'frequency'),angle:num(r.angle??0,-360,360,'angle')*Math.PI/180,directional:num(r.directional??.65,0,1,'directional'),falloff:num(r.falloff??2,.1,8,'falloff'),radius:num(r.radius??550,1,100000,'radius'),holdMs:num(r.holdMs??0,0,Math.min(c.duration,100),'holdMs'),squash:num(r.squash??0,0,.15,'squash'),tint:num(r.tint??0,0,.5,'tint')};}
function get(c){let r=cache.get(c);if(!r){r=compile(c);cache.set(c,r);}return r;}
function vectorCap(x,y,cap){const d=Math.hypot(x,y);return d>cap&&d>0?{x:x*cap/d,y:y*cap/d}:{x,y};}
function pose(s,nowMs=0){const r=get(s.clip),t=Math.max(0,nowMs)/1000,u=clamp(s.u),envelope=(1-u)**r.falloff,phase=2*Math.PI*r.frequency*t;
 const axial=Math.cos(phase),cross=Math.sin(phase*1.37)* (1-r.directional),a=r.amplitude*envelope*s.alpha*s.scale;
 return {x:a*(Math.cos(r.angle)*axial-Math.sin(r.angle)*cross),y:a*(Math.sin(r.angle)*axial+Math.cos(r.angle)*cross),squash:r.squash*envelope,tint:r.tint*envelope,holdMs:r.holdMs,held:s.elapsed<r.holdMs,holdAge:Math.min(s.elapsed,r.holdMs)};}
function install(engine,{cameraStrength=1,hitStrength=1,holdEnabled=true,maxCamera=12,maxHit=7}={}){
 num(cameraStrength,0,1,'cameraStrength');num(hitStrength,0,1,'hitStrength');num(maxCamera,0,48,'maxCamera');num(maxHit,0,48,'maxHit');
 for(const t of ['cameraShake','hitReaction'])engine.validator(t,c=>{get(c);delete c.bounds;});
 const bindings=new Map();let settings={cameraStrength,hitStrength,holdEnabled};
 function clean(){for(const h of bindings.keys())if(!engine.active.has(h))bindings.delete(h);}
 function samples(type,scope){clean();return engine.sample('overlay').filter(s=>s.clip.type===type&&(scope===undefined||engine.active.get(s.handle)?.scope===scope));}
 function bind(handle,targetId){clean();if(!engine.active.has(handle))return false;if((typeof targetId!=='string'||!targetId)&&!(typeof targetId==='number'&&Number.isFinite(targetId)))throw new TypeError('targetId');bindings.set(handle,targetId);return true;}
 function camera({scope,focus,timeMs=engine.time}={}){num(timeMs,0,Number.MAX_SAFE_INTEGER,'timeMs');let x=0,y=0;for(const s of samples('cameraShake',scope)){const p=pose(s,timeMs-engine.active.get(s.handle).start-s.clip.at),r=get(s.clip),dist=focus?Math.hypot(s.x-focus.x,s.y-focus.y):0,weight=clamp(1-dist/r.radius);x+=p.x*weight;y+=p.y*weight;}return vectorCap(x*settings.cameraStrength,y*settings.cameraStrength,maxCamera);}
 function hit(targetId,{scope}={}){let x=0,y=0,squash=0,tint=0,holdAge=0,held=false;for(const s of samples('hitReaction',scope)){if(!bindings.has(s.handle)||bindings.get(s.handle)!==targetId)continue;const p=pose(s);x+=p.x;y+=p.y;squash=Math.max(squash,p.squash);tint=Math.max(tint,p.tint);if(settings.holdEnabled&&p.held){held=true;holdAge=Math.max(holdAge,p.holdAge);}}
 const v=vectorCap(x*settings.hitStrength,y*settings.hitStrength,maxHit);return {...v,scaleX:1+squash*settings.hitStrength,scaleY:1-squash*settings.hitStrength,tint:tint*settings.hitStrength,held,holdAge};}
 // Call with the entity's presentation animation clock, not the simulation clock.
 function visualTime(targetId,animationMs,opts){num(animationMs,0,Number.MAX_SAFE_INTEGER,'animationMs');return Math.max(0,animationMs-hit(targetId,opts).holdAge);}
 function configure(next={}){const n={...settings,...next};num(n.cameraStrength,0,1,'cameraStrength');num(n.hitStrength,0,1,'hitStrength');if(typeof n.holdEnabled!=='boolean')throw new TypeError('holdEnabled');settings=n;}
 return {bind,camera,hit,visualTime,configure,stats(){clean();return {bindings:bindings.size};}};
}
function impact({at=0,strength='heavy',angle=0}={}){const presets={light:{cam:0,hit:2,duration:130,hold:0},medium:{cam:3,hit:4,duration:220,hold:25},heavy:{cam:9,hit:6,duration:420,hold:50}};if(!Object.hasOwn(presets,strength))throw new RangeError('strength');const p=presets[strength];return {clips:[...(p.cam?[{type:'cameraShake',layer:'overlay',at,duration:p.duration,reaction:{amplitude:p.cam,angle,frequency:16}}]:[]),{type:'hitReaction',layer:'overlay',at,duration:p.duration,reaction:{amplitude:p.hit,angle,frequency:22,holdMs:p.hold}}]};}
const api=Object.freeze({compile,pose,install,impact});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PopoFXReactions=api;
})(globalThis);

;
/* POPO FX v0.8 — data-driven composition and standalone runtime. */
(function(root){'use strict';
const load=(file,global)=>typeof module!=='undefined'&&module.exports?require(file):root[global];
const C=load('./popofx-core.js','PopoFX'), P=load('./popofx-particles.js','PopoFXParticles'), T=load('./popofx-trails.js','PopoFXTrails'), J=load('./popofx-projectiles.js','PopoFXProjectiles'), L=load('./popofx-lighting.js','PopoFXLighting'), R=load('./popofx-reactions.js','PopoFXReactions');
const time=(v,k)=>{if(!Number.isFinite(v)||v<0)throw new RangeError(k);return v;};
// Every part uses a local timeline. Named markers make impact effects share one clock.
function compose({markers={},parts=[]}={}){
 if(!Array.isArray(parts)||!parts.length)throw new TypeError('parts required');
 for(const [k,v] of Object.entries(markers))time(v,k);
 const clips=[],cues=[];
 for(const part of parts){const base=typeof part.at==='string'?(Object.hasOwn(markers,part.at)?markers[part.at]:NaN):part.at??0;
  const offset=time(base,'marker')+time(part.delay??0,'delay');const def=part.definition;
  if(!def||!Array.isArray(def.clips))throw new TypeError('part definition');
  for(const c of def.clips)clips.push({...structuredClone(c),at:offset+time(c.at??0,'clip at')});
  for(const c of def.cues??[])cues.push({...structuredClone(c),at:offset+time(c.at,'cue at')});
 }
 if(!clips.length)throw new TypeError('clips required');return {clips,cues};
}
function variant(def,{size=1,speed=1,duration=1,density=1,playback=1,colors=null,color=null,seedOffset=0}={}){
 const factor=(v,k,min=.05,max=20)=>{if(!Number.isFinite(v)||v<min||v>max)throw new RangeError(k);return v;};
 factor(size,'size');factor(speed,'speed');factor(duration,'duration');factor(density,'density',0,20);factor(playback,'playback');if(!Number.isInteger(seedOffset)||Math.abs(seedOffset)>4294967295)throw new RangeError('seedOffset');
 const palette=colors==null?(color==null?null:[color]):colors;if(palette!==null&&(!Array.isArray(palette)||!palette.length||palette.some(c=>typeof c!=='string'||!c)))throw new TypeError('colors');
 if(!def||!Array.isArray(def.clips))throw new TypeError('effect definition required');const out=structuredClone(def);
 for(const c of out.clips){c.at*=duration;c.duration*=duration;if(c.size!==undefined)c.size*=size;if(c.glow?.radius!==undefined)c.glow.radius*=size;if(c.width!==undefined&&c.type==='sprite')c.width*=size;if(c.height!==undefined&&c.type==='sprite')c.height*=size;
  if(c.animation){c.animation.rate=(c.animation.rate??1)*playback;c.animation.blendMs=(c.animation.blendMs??0)*duration;for(const f of c.animation.frames??[]){f.ms*=duration;if(f.width!==undefined)f.width*=size;if(f.height!==undefined)f.height*=size;if(f.offsetX!==undefined)f.offsetX*=size;if(f.offsetY!==undefined)f.offsetY*=size;}}
  if(c.projectile){if(c.projectile.travelMs!==undefined)c.projectile.travelMs*=duration;for(const k of ['startHeight','arcHeight','startX','startY','curve'])if(c.projectile[k]!==undefined)c.projectile[k]*=speed;}
  if(c.trail){for(const k of ['travelMs','tailMs','stepMs'])if(c.trail[k]!==undefined)c.trail[k]*=duration;if(c.trail.width!==undefined)c.trail.width*=size;}
  if(c.particles){const p=c.particles;for(const k of ['emitMs'])if(p[k]!==undefined)p[k]*=duration;for(const k of ['life'])if(p[k]!==undefined)p[k]=Array.isArray(p[k])?p[k].map(v=>v*duration):p[k]*duration;for(const k of ['speed','rise','windX','windY'])if(p[k]!==undefined)p[k]=Array.isArray(p[k])?p[k].map(v=>v*speed):p[k]*speed;if(p.gravity!==undefined)p.gravity*=speed*speed;for(const k of ['size','spread'])if(p[k]!==undefined)p[k]=Array.isArray(p[k])?p[k].map(v=>v*size):p[k]*size;if(p.burst!==undefined)p.burst=Math.min(2048,Math.round(p.burst*density));if(p.rate!==undefined)p.rate*=density/duration;if(p.seed!==undefined)p.seed=(p.seed+seedOffset)>>>0;if(p.colors&&palette)p.colors=[...palette];}
  if(c.lighting){for(const k of ['startRadius','endRadius','width'])if(c.lighting[k]!==undefined)c.lighting[k]*=size;if(c.lighting.color&&palette)c.lighting.color=palette[0];}
  if(c.glow&&palette)c.glow.color=palette[0];if(c.material&&palette)c.material.tint=palette[0];
  if(c.reaction){if(c.reaction.holdMs!==undefined)c.reaction.holdMs*=duration;if(c.reaction.amplitude!==undefined)c.reaction.amplitude*=size;}
 }
 for(const c of out.cues??[])c.at*=duration;return out;
}
function createRuntime({resolveImage=()=>null,targetAt,onCue,onError,maxActive=128,diagnostics=false,clock=null,particles={},trails={},projectiles={},lighting={},reactions={}}={}){
 const e=new C.Engine({maxActive,onCue,onError,diagnostics,clock});e.renderer('sprite',C.spriteRenderer(resolveImage));
 const p=P.install(e,{...particles,resolveImage}),t=T.install(e,{...trails,resolveImage}),j=J.install(e,{...projectiles,resolveImage,targetAt}),l=L.install(e,lighting),r=R.install(e,reactions);
 const qualityBase={particles:particles.quality??1,trails:trails.quality??1,projectiles:projectiles.quality??1,lighting:lighting.quality??1};let qualityScale=1,governor=null,slowFrames=0,fastFrames=0;
 function setQualityScale(value){if(!Number.isFinite(value)||value<0||value>1)throw new RangeError('quality scale');qualityScale=value;p.setQuality(qualityBase.particles*value);t.setQuality(qualityBase.trails*value);j.setQuality(qualityBase.projectiles*value);l.setQuality(qualityBase.lighting*value);slowFrames=fastFrames=0;return api;}
 function configureQualityGovernor(options=null){if(options===null||options===false){governor=null;slowFrames=fastFrames=0;return api;}if(!options||typeof options!=='object')throw new TypeError('quality governor');const g={enabled:options.enabled??true,targetFrameMs:options.targetFrameMs??16.7,minScale:options.minScale??.4,downStep:options.downStep??.1,upStep:options.upStep??.04,overloadFrames:options.overloadFrames??3,recoveryFrames:options.recoveryFrames??120,recoveryRatio:options.recoveryRatio??.75};if(typeof g.enabled!=='boolean'||!Number.isFinite(g.targetFrameMs)||g.targetFrameMs<4||g.targetFrameMs>100||!Number.isFinite(g.minScale)||g.minScale<.1||g.minScale>1||!Number.isFinite(g.downStep)||g.downStep<=0||g.downStep>.5||!Number.isFinite(g.upStep)||g.upStep<=0||g.upStep>.5||!Number.isInteger(g.overloadFrames)||g.overloadFrames<1||g.overloadFrames>120||!Number.isInteger(g.recoveryFrames)||g.recoveryFrames<1||g.recoveryFrames>3600||!Number.isFinite(g.recoveryRatio)||g.recoveryRatio<.1||g.recoveryRatio>=1)throw new RangeError('quality governor settings');governor=g;slowFrames=fastFrames=0;return api;}
 function reportFrameTime(frameMs){if(!Number.isFinite(frameMs)||frameMs<0)throw new RangeError('frame time');if(!governor?.enabled)return qualityScale;if(frameMs>governor.targetFrameMs){slowFrames++;fastFrames=0;if(slowFrames>=governor.overloadFrames){setQualityScale(Math.max(governor.minScale,qualityScale-governor.downStep));slowFrames=0;}}else if(frameMs<governor.targetFrameMs*governor.recoveryRatio){fastFrames++;slowFrames=0;if(fastFrames>=governor.recoveryFrames){setQualityScale(Math.min(1,qualityScale+governor.upStep));fastFrames=0;}}else{slowFrames=fastFrames=0;}return qualityScale;}
 const api={engine:e,reactions:r,registerRenderer(type,renderer,validate){e.renderer(type,renderer);if(validate!==undefined)e.validator(type,validate);return api;},setDiagnostics(enabled=true){e.setDiagnostics(enabled);return api;},resetDiagnostics(){e.resetDiagnostics();return api;},setQualityScale,configureQualityGovernor,reportFrameTime,register(id,def){for(const c of def.clips??[])if(c.type!=='sprite'&&!e.validators.has(c.type)&&!e.renderers.has(c.type))throw new RangeError('unknown clip type: '+c.type);e.register(id,def);return api;},definition(id){const d=e.defs.get(id);if(!d)throw Error('unknown effect: '+id);return structuredClone({clips:d.clips,cues:d.cues,duration:d.duration});},registerVariant(id,baseId,options){return api.register(id,variant(api.definition(baseId),options));},
 registerRecipe(id,recipe){return api.register(id,compose(recipe));},play(id,{targetId,...opts}={}){if(targetId!=null&&!((typeof targetId==='string'&&targetId)||(typeof targetId==='number'&&Number.isFinite(targetId))))throw new TypeError('targetId');const serial=e.serial,h=e.play(id,opts);if(h!=null&&h>serial&&targetId!=null)r.bind(h,targetId);return h;},
 update(now){e.update(now);r.stats();},cancel(h){const ok=e.cancel(h);r.stats();return ok;},clear(scope){e.clear(scope);r.stats();},samples(layer,view){return e.sample(layer,view);},draw(ctx,layer,view){return e.draw(ctx,layer,view);},drawFiltered(ctx,layer,view,typeFilter){return e.draw(ctx,layer,view,typeFilter);},drawWith(ctx,layer,view,renderers,typeFilter){return e.draw(ctx,layer,view,typeFilter,renderers);},camera(opts){return r.camera(opts);},hit(id,opts){return r.hit(id,opts);},visualTime(id,animationMs,opts){return r.visualTime(id,animationMs,opts);},configureReactions(opts){r.configure(opts);},stats(){return {...e.stats(),quality:{scale:qualityScale,governor:governor?{...governor,slowFrames,fastFrames}:null},particles:p.stats(),trails:t.stats(),projectileTrails:j.stats(),lighting:l.stats(),reactions:r.stats()};}};return api;
}
// Integration fixture only: timing and image identifiers are provisional, not final art.
function meteorRecipe({meteorImage='meteor',castImage='cast',emberImage=null,castMs=600,travelMs=800,flash=true}={}){
 time(castMs,'castMs');if(castMs===0||time(travelMs,'travelMs')===0)throw new RangeError('duration');const impact=castMs+travelMs;
 const cast={clips:[{type:'sprite',layer:'ground',from:'origin',duration:castMs,image:castImage,size:125,frames:1,cols:1,rows:1},{type:'glow',layer:'front',from:'origin',duration:castMs,lighting:{color:'#ffbd65',startRadius:90,endRadius:12,strength:.65}}]};
 const fall=J.definition({travelMs,from:'target',projectile:{mode:'fall',startHeight:420,startX:-190},sprite:{image:meteorImage,size:100,frames:1,cols:1,rows:1},trail:{tailMs:220,width:38,color:'#ff9739',mode:'ribbon'}});
 const burst={clips:[{type:'particles',layer:'front',duration:950,particles:{burst:80,shape:'spark',life:[300,900],speed:[45,220],rise:[50,230],gravity:360,floor:true,colors:['#ff8c38','#ffd17b','#fff1b2'],size:[3,12],seed:17}},{type:'particles',layer:'world',duration:1400,particles:{burst:25,shape:'smoke',life:[700,1400],speed:[15,65],size:[18,45],colors:['#8b6855','#a88a73'],seed:19}}]};
 const embers={clips:[{type:'particles',layer:'front',duration:2500,particles:{rate:20,emitMs:1700,life:[300,800],shape:'spark',speed:[5,25],rise:[20,60],size:[2,5],spread:[0,65],colors:['#ff9838','#ffc86d'],seed:23}},...(emberImage?[{type:'sprite',layer:'ground',duration:2500,image:emberImage,size:170,frames:1,cols:1,rows:1,alpha:[{t:0,v:1},{t:1,v:0}]}]:[])]};
 return {markers:{cast:0,launch:castMs,impact,embers:impact+150},parts:[{at:'cast',definition:cast},{at:'launch',definition:fall},{at:'impact',definition:L.impact({flash})},{at:'impact',definition:R.impact()},{at:'impact',definition:burst},{at:'embers',definition:embers}]};
}
const api=Object.freeze({compose,variant,createRuntime,meteorRecipe});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PopoFXCompose=api;
})(globalThis);

;
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.PopoFX3DMath=factory();})(typeof self!=='undefined'?self:this,function(){'use strict';
const v3=(x=0,y=0,z=0)=>[x,y,z],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{const l=Math.hypot(...a)||1;return scale(a,1/l)};
function identity(){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])}function multiply(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o}function perspective(fov,aspect,near=.1,far=2000){const f=1/Math.tan(fov/2),nf=1/(near-far),o=new Float32Array(16);o[0]=f/aspect;o[5]=f;o[10]=(far+near)*nf;o[11]=-1;o[14]=2*far*near*nf;return o}function lookAt(eye,target,up=[0,1,0]){const z=norm(sub(eye,target)),x=norm(cross(up,z)),y=cross(z,x),o=identity();o[0]=x[0];o[1]=y[0];o[2]=z[0];o[4]=x[1];o[5]=y[1];o[6]=z[1];o[8]=x[2];o[9]=y[2];o[10]=z[2];o[12]=-dot(x,eye);o[13]=-dot(y,eye);o[14]=-dot(z,eye);return o}function transform(m,p,w=1){const x=p[0],y=p[1],z=p[2];return[m[0]*x+m[4]*y+m[8]*z+m[12]*w,m[1]*x+m[5]*y+m[9]*z+m[13]*w,m[2]*x+m[6]*y+m[10]*z+m[14]*w,m[3]*x+m[7]*y+m[11]*z+m[15]*w]}
return{v3,add,sub,scale,dot,cross,norm,identity,multiply,perspective,lookAt,transform};});

;
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./popofx-3d-math.js'));else root.PopoFX3DCamera=factory(root.PopoFX3DMath);})(typeof self!=='undefined'?self:this,function(M){'use strict';function create({position=[0,180,300],target=[0,40,0],up=[0,1,0],fov=45,aspect=16/9,near=.1,far=2500}={}){let state={position:[...position],target:[...target],up:[...up],fov,aspect,near,far},view,projection,vp;function update(){projection=M.perspective(state.fov*Math.PI/180,state.aspect,state.near,state.far);view=M.lookAt(state.position,state.target,state.up);vp=M.multiply(projection,view)}update();function project(p,width=1,height=1){const q=M.transform(vp,p),w=q[3]||1,n=[q[0]/w,q[1]/w,q[2]/w];return{x:(n[0]*.5+.5)*width,y:(1-(n[1]*.5+.5))*height,depth:n[2],visible:w>0&&n[2]>=-1&&n[2]<=1}}return{get state(){return state},get view(){return view},get projection(){return projection},get viewProjection(){return vp},set(next={}){for(const k of Object.keys(state))if(next[k]!==undefined)state[k]=Array.isArray(next[k])?[...next[k]]:next[k];update();return this},resize(width,height){state.aspect=width/Math.max(1,height);update();return this},project,forward(){return M.norm(M.sub(state.target,state.position))},right(){return M.norm(M.cross(this.forward(),state.up))}}}return{create};});

;
/*
 * SpiritOrbVFX - Drop-in 3D Floating & Homing Spirit Orb VFX Controller
 * Powered by POPO FX + Motion Engine
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./popo-fx/popofx-compose.js'),
      require('./popo-fx/popofx-projectiles.js'),
      require('./popo-fx/popofx-lighting.js'),
      require('./popo-fx/popofx-reactions.js'),
      require('./popo-fx/popofx-3d-camera.js')
    );
  } else {
    root.SpiritOrbVFX = factory(
      root.PopoFXCompose,
      root.PopoFXProjectiles,
      root.PopoFXLighting,
      root.PopoFXReactions,
      root.PopoFX3DCamera
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Compose, Projectiles, Lighting, Reactions, Cam3D) {
  'use strict';

  function create(options = {}) {
    const flipbookImage = options.flipbookImage || null;
    const cellSize = options.cellSize || 512; // 2048x2048 4x4 => 512px per cell
    let orbSize = options.orbSize ?? 22;
    let trailWidth = options.trailWidth ?? 3.5;
    let curveAmount = options.curveAmount ?? 65;
    let travelMs = options.travelMs ?? 600;
    const onEnemyHit = typeof options.onEnemyHit === 'function' ? options.onEnemyHit : null;

    const cam3d = Cam3D.create({
      position: [0, 120, 260],
      target: [0, 0, 0],
      fov: 42,
      aspect: options.aspect || 0.41
    });

    const highQualityImpacts = [];
    let activeOrbs = [];
    let orbitTime = 0;
    let fxClock = 0;
    let ambientAcc = 0;
    let isOrbitVisible = true;

    const fx = Compose.createRuntime({
      resolveImage: (id) => (id === 'spirit_flipbook' ? flipbookImage : null),
      maxActive: 120,
      onCue: (cue) => {
        if (cue.name === 'hq_impact') {
          const d = cue.data || {};
          spawnHQImpact(d.x ?? 0, d.y ?? 0, !!d.isFinisher);
          if (onEnemyHit) onEnemyHit({ x: d.x, y: d.y, isFinisher: !!d.isFinisher });
        }
      },
      particles: { maxPerFrame: 800, quality: 1 },
      trails: { maxPerFrame: 600, quality: 1 },
      projectiles: { maxTrailSamples: 600, quality: 1 },
      lighting: { maxLights: 32, quality: 1, flashEnabled: true, flashStrength: 0.35 },
      reactions: { cameraStrength: 0.85, hitStrength: 1.0 }
    });

    function makeFlipbookFrames(frameMs) {
      const frames = [];
      for (let i = 0; i < 16; i++) {
        frames.push({
          image: 'spirit_flipbook',
          rect: [(i % 4) * cellSize, Math.floor(i / 4) * cellSize, cellSize, cellSize],
          ms: frameMs
        });
      }
      return frames;
    }

    function spawnOrbs(count) {
      const n = Number.isInteger(count) ? Math.max(1, Math.min(5, count)) : 1 + Math.floor(Math.random() * 5);
      activeOrbs = [];
      for (let i = 0; i < n; i++) {
        const spread = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
        activeOrbs.push({
          index: i,
          spread,
          phaseOffset: i * 1.35 + Math.random() * 0.4,
          bobOffset: Math.random() * Math.PI * 2,
          frameOffset: Math.floor(Math.random() * 16),
          sizeMul: 0.88 + Math.random() * 0.24,
          curveSign: i % 2 === 0 ? 1 : -1
        });
      }
      isOrbitVisible = true;
      return n;
    }

    function getOrbitPose(t, orb, playerPos) {
      const angle = t * 2.3 + orb.phaseOffset;
      const wx = orb.spread * 18 + Math.cos(angle) * 14;
      const wy = 18 + Math.sin(t * 3.6 + orb.bobOffset) * 4 + (1 - Math.abs(orb.spread)) * 6;
      const wz = Math.sin(angle) * 16 - 12;

      cam3d.project([wx, wy, wz], 120, 120);
      const depthScale = Math.max(0.76, Math.min(1.14, 1 + wz * 0.008));

      return {
        x: playerPos.x + wx * 0.9,
        y: playerPos.y - 24 - wy * 0.45 + wz * 0.18,
        z: wz,
        scale: depthScale,
        frame: (Math.floor(t * 16) + orb.frameOffset) % 16
      };
    }

    function registerProjectileEffect(id, delayMs, curveOffset, sizePx, seedBase, tgt, isFinisher) {
      const tMs = travelMs;
      const def = Compose.compose({
        markers: { launch: delayMs, impact: delayMs + tMs },
        parts: [
          {
            at: 'launch',
            definition: Projectiles.definition({
              travelMs: tMs,
              from: 'origin',
              to: 'target',
              projectile: {
                mode: 'arc',
                arcHeight: 28,
                curve: curveOffset,
                rotate: false,
                ease: 'inQuad',
                shadow: { radius: Math.max(5, sizePx * 0.35), ratio: 0.45, opacity: 0.28 }
              },
              sprite: {
                size: sizePx,
                blend: 'lighter',
                animation: {
                  frames: makeFlipbookFrames(Math.max(28, Math.round(tMs / 16))),
                  mode: 'loop',
                  holdLast: false
                },
                scale: [{ t: 0, v: 0.9 }, { t: 0.45, v: 1.08 }, { t: 1, v: 0.85 }]
              },
              trail: {
                tailMs: 185,
                width: trailWidth,
                color: '#1e8fff',
                coreColor: '#d9f6ff',
                glow: 0.35,
                opacity: 0.82,
                taper: 0.94,
                mode: 'ribbon',
                blend: 'lighter',
                stepMs: 7
              },
              shadow: true
            })
          },
          {
            at: 'launch',
            definition: {
              clips: [
                {
                  type: 'particles',
                  layer: 'front',
                  from: 'origin',
                  to: 'target',
                  moveEase: 'inQuad',
                  duration: tMs + 280,
                  particles: {
                    rate: 28,
                    emitMs: tMs,
                    life: [140, 260],
                    shape: 'spark',
                    blend: 'lighter',
                    speed: [8, 28],
                    rise: [6, 22],
                    spread: [1, 4],
                    size: [1.5, 3.5],
                    colors: ['#5ce6ff', '#b2f7ff', '#2888ff'],
                    seed: seedBase
                  }
                }
              ]
            }
          },
          {
            at: 'impact',
            definition: Lighting.impact({ radius: isFinisher ? 78 : 54, color: '#5be3ff', flash: isFinisher })
          },
          {
            at: 'impact',
            definition: Reactions.impact({ strength: isFinisher ? 'heavy' : 'medium', angle: -90 })
          },
          {
            at: 'impact',
            definition: {
              clips: [
                {
                  type: 'particles',
                  layer: 'front',
                  from: 'target',
                  duration: 560,
                  particles: {
                    burst: isFinisher ? 34 : 20,
                    life: [180, 480],
                    shape: 'spark',
                    blend: 'lighter',
                    speed: [55, 195],
                    rise: [25, 110],
                    gravity: 240,
                    floor: false,
                    size: [2, 5.5],
                    colors: ['#ffffff', '#94f4ff', '#2c9cff'],
                    seed: seedBase + 13
                  }
                },
                {
                  type: 'particles',
                  layer: 'front',
                  from: 'target',
                  duration: 650,
                  particles: {
                    burst: isFinisher ? 12 : 7,
                    life: [280, 620],
                    shape: 'smoke',
                    blend: 'lighter',
                    speed: [12, 48],
                    rise: [18, 60],
                    size: [12, 26],
                    colors: ['#2b92ff', '#72ebff'],
                    seed: seedBase + 31
                  }
                }
              ],
              cues: [{ at: 0, name: 'hq_impact', data: { x: tgt.x, y: tgt.y, isFinisher } }]
            }
          }
        ]
      });
      fx.register(id, def);
    }

    function launch(playerPos, targetPos) {
      if (!activeOrbs.length) spawnOrbs();
      isOrbitVisible = false;
      activeOrbs.forEach((orb, idx) => {
        const pose = getOrbitPose(orbitTime, orb, playerPos);
        const delayMs = idx * 65;
        const isFinisher = idx === activeOrbs.length - 1;
        const tgt = {
          x: targetPos.x + (Math.random() - 0.5) * 10,
          y: targetPos.y + (Math.random() - 0.5) * 10,
          z: 8
        };
        const cOffset = curveAmount * (0.55 + Math.abs(orb.spread) * 0.6) * orb.curveSign;
        const fxId = 'spirit_shot_' + idx;
        registerProjectileEffect(fxId, delayMs, cOffset, orbSize * orb.sizeMul, 1000 + idx * 97 + Math.floor(Math.random() * 500), tgt, isFinisher);
        fx.play(fxId, { origin: { x: pose.x, y: pose.y, z: 14 }, target: tgt });
      });
      return travelMs + (activeOrbs.length - 1) * 65 + 420;
    }

    function spawnHQImpact(x, y, isFinisher) {
      const scale = isFinisher ? 1.35 : 0.92;
      const rays = [];
      const rayCount = isFinisher ? 12 : 7;
      for (let i = 0; i < rayCount; i++) {
        const a = (Math.PI * 2 * i) / rayCount + (Math.random() - 0.5) * 0.4;
        rays.push({
          angle: a,
          len: (24 + Math.random() * 34) * scale,
          width: (1.5 + Math.random() * 2.5) * scale,
          speed: 0.6 + Math.random() * 0.5
        });
      }
      highQualityImpacts.push({
        x, y, age: 0, life: isFinisher ? 0.52 : 0.36, scale, isFinisher,
        tiltA: -0.45 + (Math.random() - 0.5) * 0.6,
        tiltB: 0.65 + (Math.random() - 0.5) * 0.6,
        rays
      });
    }

    function drawFlipbookOrb(ctx, pose, playerPos, sizePx, alpha = 1) {
      if (!flipbookImage || !(flipbookImage.naturalWidth || flipbookImage.width)) return;
      const col = pose.frame % 4;
      const row = Math.floor(pose.frame / 4);
      const drawSize = sizePx * pose.scale;

      ctx.save();
      ctx.globalAlpha = 0.22 * alpha;
      ctx.fillStyle = '#08182e';
      ctx.beginPath();
      ctx.ellipse(pose.x, playerPos.y + 10, drawSize * 0.26, drawSize * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.36 * alpha;
      const grad = ctx.createRadialGradient(pose.x, pose.y, 1, pose.x, pose.y, drawSize * 0.72);
      grad.addColorStop(0, '#72eeff');
      grad.addColorStop(0.5, 'rgba(30, 140, 255, 0.38)');
      grad.addColorStop(1, 'rgba(0, 80, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, drawSize * 0.72, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.drawImage(
        flipbookImage,
        col * cellSize, row * cellSize, cellSize, cellSize,
        pose.x - drawSize / 2, pose.y - drawSize / 2, drawSize, drawSize
      );
      ctx.restore();
    }

    function drawHQImpacts(ctx, dt) {
      for (let i = highQualityImpacts.length - 1; i >= 0; i--) {
        const imp = highQualityImpacts[i];
        imp.age += dt;
        if (imp.age >= imp.life) {
          highQualityImpacts.splice(i, 1);
          continue;
        }
        const u = imp.age / imp.life;
        const easeOut = 1 - Math.pow(1 - u, 3);
        const fade = Math.pow(1 - u, 1.8);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        const coreR = (14 + 34 * easeOut) * imp.scale;
        const bloom = ctx.createRadialGradient(imp.x, imp.y, 0, imp.x, imp.y, coreR * 1.9);
        bloom.addColorStop(0, `rgba(255, 255, 255, ${0.95 * fade})`);
        bloom.addColorStop(0.22, `rgba(145, 245, 255, ${0.85 * fade})`);
        bloom.addColorStop(0.55, `rgba(28, 138, 255, ${0.42 * fade})`);
        bloom.addColorStop(1, 'rgba(0, 70, 255, 0)');
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(imp.x, imp.y, coreR * 1.9, 0, Math.PI * 2);
        ctx.fill();

        if (u < 0.55) {
          const spikeFade = 1 - u / 0.55;
          const sw = (34 + 28 * easeOut) * imp.scale;
          const sh = (3.5 * spikeFade) * imp.scale;
          ctx.save();
          ctx.translate(imp.x, imp.y);
          for (const ang of [0, Math.PI / 2]) {
            ctx.save();
            ctx.rotate(ang);
            const g = ctx.createLinearGradient(-sw, 0, sw, 0);
            g.addColorStop(0, 'rgba(70, 210, 255, 0)');
            g.addColorStop(0.5, `rgba(255, 255, 255, ${0.95 * spikeFade})`);
            g.addColorStop(1, 'rgba(70, 210, 255, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(0, 0, sw, sh, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.restore();
        }

        for (const [tilt, ratio, speedMul] of [[imp.tiltA, 0.36, 1.0], [imp.tiltB, 0.28, 1.22]]) {
          const r = (10 + 48 * Math.min(1, easeOut * speedMul)) * imp.scale;
          ctx.save();
          ctx.translate(imp.x, imp.y);
          ctx.rotate(tilt);
          ctx.strokeStyle = `rgba(120, 235, 255, ${0.85 * fade})`;
          ctx.lineWidth = Math.max(0.8, 3.2 * (1 - u) * imp.scale);
          ctx.beginPath();
          ctx.ellipse(0, 0, r, r * ratio, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.75 * fade})`;
          ctx.lineWidth = Math.max(0.5, 1.2 * (1 - u) * imp.scale);
          ctx.stroke();
          ctx.restore();
        }

        for (const ray of imp.rays) {
          const dist = 6 + ray.len * easeOut * ray.speed;
          const tail = Math.max(4, ray.len * 0.45 * (1 - u));
          const x1 = imp.x + Math.cos(ray.angle) * dist;
          const y1 = imp.y + Math.sin(ray.angle) * dist;
          const x0 = imp.x + Math.cos(ray.angle) * Math.max(0, dist - tail);
          const y0 = imp.y + Math.sin(ray.angle) * Math.max(0, dist - tail);
          const rg = ctx.createLinearGradient(x0, y0, x1, y1);
          rg.addColorStop(0, 'rgba(40, 160, 255, 0)');
          rg.addColorStop(0.6, `rgba(110, 235, 255, ${0.85 * fade})`);
          rg.addColorStop(1, `rgba(255, 255, 255, ${0.95 * fade})`);
          ctx.strokeStyle = rg;
          ctx.lineWidth = ray.width * (1 - u * 0.6);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function update(dt) {
      fxClock += dt * 1000;
      orbitTime += dt;
      ambientAcc += dt;
      fx.update(fxClock);
    }

    // 캐릭터를 그리기 전에 호출 (캐릭터 뒤쪽 z < -4 혼령)
    function renderBehindCharacter(ctx, playerPos) {
      fx.draw(ctx, 'ground');
      fx.draw(ctx, 'behind');
      if (!isOrbitVisible) return;
      const poses = activeOrbs.map((orb) => ({ orb, pose: getOrbitPose(orbitTime, orb, playerPos) }));
      poses.sort((a, b) => a.pose.z - b.pose.z);
      for (const item of poses) {
        if (item.pose.z < -4) drawFlipbookOrb(ctx, item.pose, playerPos, orbSize * item.orb.sizeMul, 0.95);
      }
    }

    // 캐릭터를 그린 후에 호출 (캐릭터 앞쪽 z >= -4 혼령 + 궤적 + 타격 VFX)
    function renderFront(ctx, playerPos, dt) {
      if (isOrbitVisible) {
        const poses = activeOrbs.map((orb) => ({ orb, pose: getOrbitPose(orbitTime, orb, playerPos) }));
        poses.sort((a, b) => a.pose.z - b.pose.z);
        for (const item of poses) {
          if (item.pose.z >= -4) drawFlipbookOrb(ctx, item.pose, playerPos, orbSize * item.orb.sizeMul, 0.95);
        }
      }
      fx.draw(ctx, 'world');
      fx.draw(ctx, 'front');
      drawHQImpacts(ctx, dt);
      fx.draw(ctx, 'overlay');
    }

    function getShakeOffset() {
      return fx.camera({ timeMs: fxClock });
    }

    return {
      spawnOrbs,
      launch,
      update,
      renderBehindCharacter,
      renderFront,
      getShakeOffset,
      setConfig(cfg = {}) {
        if (cfg.orbSize !== undefined) orbSize = cfg.orbSize;
        if (cfg.trailWidth !== undefined) trailWidth = cfg.trailWidth;
        if (cfg.curveAmount !== undefined) curveAmount = cfg.curveAmount;
        if (cfg.travelMs !== undefined) travelMs = cfg.travelMs;
      }
    };
  }

  return { create };
});

