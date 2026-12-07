import { useCallback, useEffect, useRef, useState } from 'react';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { addCapture, clearCaptures, listCaptures, pruneCaptures, removeCapture, type CaptureRecord } from '../services/history';
import { useGrabStore } from '../stores/grabStore';

type VideoState = {
  index:number; elementId:string; frameId:number; frameUrl:string; label:string;
  currentTime:number; duration:number|null; paused:boolean; playbackRate:number;
  videoWidth:number; videoHeight:number; readyState:number; poster:string|null;
  currentSrc:string|null; pageTitle:string; pageUrl:string;
};
type CaptureFallback = { dataUrl:string; rect:{x:number;y:number;width:number;height:number}; viewport:{width:number;height:number} };
type PlayerResponse = {
  ok:boolean; video?:VideoState|null; videos?:VideoState[]; captureStart?:number|null; captureEnd?:number|null;
  dataUrl?:string; fallback?:CaptureFallback; frames?:string[]; width?:number;height?:number;fps?:number;
  filename?:string; warning?:string; error?:string;
};
type MainTab = 'grab'|'history'|'settings';
type Preferences = {
  theme:'dark'|'light'|'system'; duration:10|30|'custom'; customDuration:number;
  gifFps:number; gifWidth:number; stepFps:number; retention:7|30|'forever';
};
const DEFAULTS:Preferences={theme:'dark',duration:10,customDuration:10,gifFps:12,gifWidth:640,stepFps:30,retention:30};
const send=(type:string,data:Record<string,unknown>={})=>chrome.runtime.sendMessage({type,...data}) as Promise<PlayerResponse>;
const timeLabel=(value:number|null|undefined)=>{
  if(value==null||!Number.isFinite(value))return '--:--';
  const m=Math.floor(value/60),s=Math.floor(value%60),cs=Math.floor((value%1)*100);
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(2,'0')}`;
};
const parseTime=(value:string)=>{
  const match=value.trim().match(/^(\d+):([0-5]\d)(?:\.(\d{1,2}))?$/);
  return match?Number(match[1])*60+Number(match[2])+(match[3]?Number(`0.${match[3]}`):0):null;
};
const safeName=(value:string)=>value.replace(/[<>:"/\\|?*\u0000-\u001F]/g,'-').replace(/\s+/g,'-').slice(0,80)||'GrabInspo';
const timestampUrl=(raw:string,time:number)=>{
  try{
    const url=new URL(raw),seconds=`${Math.floor(time)}s`;
    if(url.hostname==='youtu.be'||url.hostname.endsWith('youtube.com'))url.searchParams.set('t',seconds);
    else if(url.hostname.endsWith('vimeo.com'))url.hash=`t=${seconds}`;
    return url.toString();
  }catch{return raw;}
};
const toBlob=async(dataUrl:string)=>(await fetch(dataUrl)).blob();
const blobUrl=(blob:Blob)=>URL.createObjectURL(blob);
const downloadBlob=(blob:Blob,name:string)=>{
  const url=blobUrl(blob),anchor=document.createElement('a');
  anchor.href=url;anchor.download=name;anchor.style.display='none';
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
};
const blobToPng=async(blob:Blob)=>{
  const bitmap=await createImageBitmap(blob);
  try{
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const context=canvas.getContext('2d');if(!context)throw new Error('Could not prepare the image for Figma.');
    context.drawImage(bitmap,0,0);
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(new Error('Could not convert the frame to PNG.')),'image/png'));
  }finally{bitmap.close();}
};
const cropVisibleFrame=async(fallback:CaptureFallback)=>{
  const bitmap=await createImageBitmap(await toBlob(fallback.dataUrl));
  try{
    const sx=bitmap.width/fallback.viewport.width,sy=bitmap.height/fallback.viewport.height;
    const x=Math.max(0,Math.round(fallback.rect.x*sx)),y=Math.max(0,Math.round(fallback.rect.y*sy));
    const width=Math.max(1,Math.min(bitmap.width-x,Math.round(fallback.rect.width*sx)));
    const height=Math.max(1,Math.min(bitmap.height-y,Math.round(fallback.rect.height*sy)));
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d');if(!context)throw new Error('Could not crop the visible video frame.');
    context.drawImage(bitmap,x,y,width,height,0,0,width,height);
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not finish cropping the video frame.')),'image/png'));
  }finally{bitmap.close();}
};

function countGifFrames(bytes:Uint8Array){
  if(bytes.length<13||String.fromCharCode(...bytes.slice(0,6))!=='GIF89a'&&String.fromCharCode(...bytes.slice(0,6))!=='GIF87a')return 0;
  let offset=13;
  const packed=bytes[10] ?? 0;
  if(packed&0x80)offset+=3*(1<<((packed&0x07)+1));
  let frames=0;
  const skipSubBlocks=()=>{
    while(offset<bytes.length){
      const size=bytes[offset++] ?? 0;
      if(size===0)return;
      offset+=size;
    }
  };
  while(offset<bytes.length){
    const marker=bytes[offset++];
    if(marker===0x3b)break;
    if(marker===0x21){
      if(offset>=bytes.length)break;
      const label=bytes[offset++];
      if(label===0xf9){
        const size=bytes[offset++]??0;
        offset+=size;
        if(bytes[offset]===0)offset++;
      }else{
        const size=bytes[offset++]??0;
        offset+=size;
        skipSubBlocks();
      }
    }else if(marker===0x2c){
      if(offset+9>bytes.length)break;
      offset+=8;
      const imagePacked=bytes[offset++] ?? 0;
      if(imagePacked&0x80)offset+=3*(1<<((imagePacked&0x07)+1));
      offset++; // LZW minimum code size
      skipSubBlocks();
      frames++;
    }else{
      break;
    }
  }
  return frames;
}

function HistoryPanel({refreshKey,onMessage}:{refreshKey:number;onMessage:(message:string,isError?:boolean)=>void}){
  const [items,setItems]=useState<CaptureRecord[]>([]);
  const [urls,setUrls]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const refresh=useCallback(async()=>{
    setLoading(true);
    try{
      const stored=await chrome.storage.local.get('grabinspoPreferences');
      const retention=(stored.grabinspoPreferences?.retention??DEFAULTS.retention) as Preferences['retention'];
      await pruneCaptures(retention);
      const records=await listCaptures();
      const next=Object.fromEntries(records.map(item=>[item.id,blobUrl(item.blob)]));
      setUrls(previous=>{Object.values(previous).forEach(URL.revokeObjectURL);return next;});
      setItems(records);
    }catch(error){onMessage(error instanceof Error?error.message:'Could not load local History.',true);}
    finally{setLoading(false);}
  },[onMessage]);
  useEffect(()=>{void refresh();},[refresh,refreshKey]);
  useEffect(()=>()=>Object.values(urls).forEach(URL.revokeObjectURL),[urls]);
  const remove=async(id:string)=>{try{await removeCapture(id);await refresh();onMessage('Capture removed.');}catch(e){onMessage(e instanceof Error?e.message:'Could not remove capture.',true);}};
  const clear=async()=>{if(!window.confirm('Clear all GrabInspo captures stored on this device?'))return;try{await clearCaptures();await refresh();onMessage('History cleared.');}catch(e){onMessage(e instanceof Error?e.message:'Could not clear History.',true);}};
  return <div className="tab-content">
    <div className="page-heading"><div><span className="eyebrow">LOCAL LIBRARY</span><h2>History</h2><p>Your recent captures, stored on this device.</p></div><button className="subtle-button" onClick={()=>void refresh()}>Refresh</button></div>
    {loading?<div className="empty-state">Loading captures…</div>:items.length===0?<div className="empty-state"><b>No captures yet</b><span>Still frames and GIFs you save will appear here.</span></div>:<>
      <div className="history-count">{items.length} captures</div>
      <div className="history-list">{items.map(item=><article className="history-item" key={item.id}>
        <div className="history-thumb">{urls[item.id]?<img src={urls[item.id]} alt="Capture preview"/>:'▧'}</div>
        <div className="history-info"><div className="history-kind">{item.kind==='gif'?'ANIMATED GIF':'STILL FRAME'}</div>
          <b title={item.title}>{item.title}</b><small>{new Date(item.capturedAt).toLocaleString()} · {timeLabel(item.startTime)}</small>
          <a href={item.sourceUrl} target="_blank" rel="noreferrer">Open source ↗</a>
          <div className="history-actions">
            <button onClick={async()=>{try{await navigator.clipboard.write([new ClipboardItem({[item.blob.type||'image/png']:item.blob})]);onMessage('Capture copied.');}catch(e){onMessage(e instanceof Error?e.message:'Clipboard copy is not supported for this capture.',true);}}}>Copy</button>
            <button onClick={()=>downloadBlob(item.blob,`${safeName(item.title)}.${item.kind==='gif'?'gif':'png'}`)}>Download</button>
            <button className="danger-link" onClick={()=>void remove(item.id)}>Remove</button>
          </div>
        </div>
      </article>)}</div>
      <button className="danger-outline" onClick={()=>void clear()}>Clear all History</button>
    </>}
  </div>;
}

function SettingsPanel({preferences,setPreferences,onMessage}:{preferences:Preferences;setPreferences:(value:Preferences)=>void;onMessage:(message:string,isError?:boolean)=>void}){
  const update=<K extends keyof Preferences>(key:K,value:Preferences[K])=>setPreferences({...preferences,[key]:value});
  return <div className="tab-content settings-view">
    <div className="page-heading"><div><span className="eyebrow">PREFERENCES</span><h2>Settings</h2><p>Set your default capture behavior.</p></div></div>
    <section className="settings-group"><h3>Appearance</h3><label className="setting-row"><span><b>Theme</b><small>Choose how GrabInspo looks.</small></span><select value={preferences.theme} onChange={e=>update('theme',e.target.value as Preferences['theme'])}><option value="system">System</option><option value="dark">Dark</option><option value="light">Light</option></select></label></section>
    <section className="settings-group"><h3>GIF defaults</h3>
      <label className="setting-row"><span><b>Default duration</b><small>Used when you set Start without End.</small></span><select value={preferences.duration} onChange={e=>update('duration',e.target.value==='custom'?'custom':Number(e.target.value) as 10|30)}><option value={10}>10 seconds</option><option value={30}>30 seconds</option><option value="custom">Custom</option></select></label>
      {preferences.duration==='custom'&&<label className="setting-row"><span><b>Custom duration</b><small>Between 1 and 30 seconds.</small></span><input className="number-setting" type="number" min={1} max={30} value={preferences.customDuration} onChange={e=>update('customDuration',Math.max(1,Math.min(30,Number(e.target.value)||1)))}/></label>}
      <label className="setting-row"><span><b>Frame rate</b><small>Frames sampled per second.</small></span><select value={preferences.gifFps} onChange={e=>update('gifFps',Number(e.target.value))}>{[8,10,12,15,20].map(value=><option key={value} value={value}>{value} FPS</option>)}</select></label>
      <label className="setting-row"><span><b>Output width</b><small>Maximum width. Aspect ratio is preserved.</small></span><select value={preferences.gifWidth} onChange={e=>update('gifWidth',Number(e.target.value))}>{[480,640,720].map(value=><option key={value} value={value}>{value}px</option>)}</select></label>
    </section>
    <section className="settings-group"><h3>Playback</h3><label className="setting-row"><span><b>Frame-step rate</b><small>Used when the source FPS is unknown.</small></span><select value={preferences.stepFps} onChange={e=>update('stepFps',Number(e.target.value))}>{[24,25,30,50,60].map(value=><option key={value} value={value}>{value} FPS</option>)}</select></label></section>
    <section className="settings-group"><h3>History</h3><label className="setting-row"><span><b>Keep captures for</b><small>Older captures are removed when History opens.</small></span><select value={preferences.retention} onChange={e=>update('retention',e.target.value==='forever'?'forever':Number(e.target.value) as 7|30)}><option value={7}>7 days</option><option value={30}>30 days</option><option value="forever">Until I clear it</option></select></label><button className="danger-outline" onClick={async()=>{if(!window.confirm('Delete all local captures?'))return;try{await clearCaptures();onMessage('History cleared.');}catch(e){onMessage(e instanceof Error?e.message:'Could not clear History.',true);}}}>Clear History</button></section>
    <section className="settings-group"><h3>Keyboard shortcuts</h3><div className="shortcut-row"><span>Play / Pause</span><kbd>Space</kbd></div><div className="shortcut-row"><span>Step one frame</span><kbd>←</kbd><kbd>→</kbd></div><div className="shortcut-row"><span>Set Start / End</span><kbd>I</kbd><kbd>O</kbd></div></section>
    <p className="settings-footer">Your preferences and captures stay in this browser. No cloud account is used.</p>
  </div>;
}

export function FloatingApp(){
  const [video,setVideo]=useState<VideoState|null>(null),[videos,setVideos]=useState<VideoState[]>([]);
  const [start,setStart]=useState<number|null>(null),[end,setEnd]=useState<number|null>(null);
  const [startText,setStartText]=useState(''),[endText,setEndText]=useState('');
  const [tab,setTab]=useState<MainTab>('grab'),[collapsed,setCollapsed]=useState(false),[expanded,setExpanded]=useState(false);
  const [preferences,setPreferences]=useState<Preferences>(DEFAULTS),[preferencesReady,setPreferencesReady]=useState(false);
  const [systemLight,setSystemLight]=useState(false),[historyKey,setHistoryKey]=useState(0);
  const [status,setStatus]=useState(''),[statusError,setStatusError]=useState(false);
  const [gifBlob,setGifBlob]=useState<Blob|null>(null),[previewUrl,setPreviewUrl]=useState('');
  const [gifBusy,setGifBusy]=useState(false),[copying,setCopying]=useState(false),[segmentBusy,setSegmentBusy]=useState(false);
  const [progress,setProgress]=useState(''),[downloadMode,setDownloadMode]=useState<'full'|'segment'>('full');
  const [seekDraft,setSeekDraft]=useState<number|null>(null);
  const cancelRef=useRef(false),dragPointer=useRef<number|null>(null);
  const mode=useGrabStore(state=>state.mode),setMode=useGrabStore(state=>state.setMode);
  const message=useCallback((text:string,isError=false)=>{setStatus(text);setStatusError(isError);},[]);
  const theme=preferences.theme==='system'?(systemLight?'light':'dark'):preferences.theme;

  useEffect(()=>{
    chrome.storage.local.get('grabinspoPreferences').then(data=>{
      const stored=(data.grabinspoPreferences??{}) as Partial<Preferences>;
      setPreferences({...DEFAULTS,...stored,customDuration:Math.max(1,Math.min(30,Number(stored.customDuration)||10))});
      setPreferencesReady(true);
    }).catch(()=>setPreferencesReady(true));
  },[]);
  useEffect(()=>{if(!preferencesReady)return;const id=window.setTimeout(()=>{void chrome.storage.local.set({grabinspoPreferences:preferences});},120);return()=>window.clearTimeout(id);},[preferences,preferencesReady]);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-color-scheme: light)'),update=()=>setSystemLight(media.matches);
    update();media.addEventListener?.('change',update);return()=>media.removeEventListener?.('change',update);
  },[]);
  useEffect(()=>{setStartText(start==null?'':timeLabel(start));},[start]);
  useEffect(()=>{setEndText(end==null?'':timeLabel(end));},[end]);
  useEffect(()=>()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);},[previewUrl]);

  const refresh=useCallback(async()=>{
    try{
      const response=await send('GRABINSPO_GET_STATE');
      if(response.ok){setVideo(response.video??null);setVideos(response.videos??[]);setStart(response.captureStart??null);setEnd(response.captureEnd??null);}
      else if(response.error)setVideo(null);
    }catch{setVideo(null);}
  },[]);
  useEffect(()=>{
    if(tab!=='grab')return;
    void refresh();const timer=window.setInterval(()=>void refresh(),650);
    return()=>window.clearInterval(timer);
  },[refresh,tab]);

  useEffect(()=>{window.parent.postMessage({type:'GRABINSPO_PANEL_MODE',mode,tab},'*');},[mode,tab]);

  const perform=async(type:string,data:Record<string,unknown>={})=>{
    try{
      const response=await send(type,data);
      if(!response.ok){message(response.error??'GrabInspo could not complete that action.',true);return response;}
      if(response.video!==undefined)setVideo(response.video??null);
      if(response.videos)setVideos(response.videos);
      if(response.captureStart!==undefined)setStart(response.captureStart);
      if(response.captureEnd!==undefined)setEnd(response.captureEnd);
      return response;
    }catch(error){message(error instanceof Error?error.message:'The page did not respond. Reopen GrabInspo from the toolbar.',true);return null;}
  };

  const dragStart=(event:React.PointerEvent<HTMLElement>)=>{
    if((event.target as HTMLElement).closest('button,select,input,a'))return;
    dragPointer.current=event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    window.parent.postMessage({type:'GRABINSPO_DRAG_START',x:event.screenX,y:event.screenY},'*');
  };
  const dragMove=(event:React.PointerEvent<HTMLElement>)=>{
    if(dragPointer.current===event.pointerId)window.parent.postMessage({type:'GRABINSPO_DRAG_MOVE',x:event.screenX,y:event.screenY},'*');
  };
  const dragEnd=(event:React.PointerEvent<HTMLElement>)=>{
    if(dragPointer.current===event.pointerId){dragPointer.current=null;window.parent.postMessage({type:'GRABINSPO_DRAG_END'},'*');}
  };

  const invalidateGif=()=>{
    setGifBlob(null);
    setPreviewUrl(previous=>{if(previous)URL.revokeObjectURL(previous);return '';});
  };
  const recordHistory=async(kind:'still'|'gif',blob:Blob,time:number,endTime?:number)=>{
    if(!video)return;
    try{await addCapture({kind,blob,title:video.pageTitle,sourceUrl:timestampUrl(video.pageUrl,time),startTime:time,endTime});setHistoryKey(value=>value+1);}
    catch(error){message(error instanceof Error?error.message:'Could not save to local History.',true);}
  };
  const getStillBlob=async():Promise<{blob:Blob;screenFallback:boolean}>=>{
    if(!video)throw new Error('Connect GrabInspo to a video first.');
    const response=await perform('GRABINSPO_COPY_STILL');
    if(!response?.ok)throw new Error(response?.error??'Could not capture a still frame.');
    if(response.dataUrl)return {blob:await toBlob(response.dataUrl),screenFallback:false};
    if(response.fallback)return {blob:await cropVisibleFrame(response.fallback),screenFallback:true};
    throw new Error('The player did not return a frame.');
  };
  const copyStill=async()=>{
    setCopying(true);
    try{const capture=await getStillBlob();await navigator.clipboard.write([new ClipboardItem({'image/png':capture.blob})]);await recordHistory('still',capture.blob,video?.currentTime??0);message(capture.screenFallback?'Visible video frame copied. Its resolution is limited to the on-screen video.':'Still frame copied.');}
    catch(error){message(error instanceof Error?error.message:'Still-frame capture failed.',true);}
    finally{setCopying(false);}
  };

  const effectiveEnd=()=>{
    if(!video?.duration||start==null)return null;
    const duration=preferences.duration==='custom'?preferences.customDuration:preferences.duration;
    return end!=null&&end>start?end:Math.min(video.duration,start+duration);
  };
  const makeGif=async()=>{
    if(!video)throw new Error('Connect GrabInspo to a video first.');
    if(start==null)throw new Error('Set a Start point before making a GIF.');
    const stop=effectiveEnd();
    if(stop==null||stop<=start)throw new Error('There is no video time left after Start.');
    if(stop-start>30.05)throw new Error('GIF clips are limited to 30 seconds. Shorten the selected range.');
    setGifBusy(true);cancelRef.current=false;setProgress('Sampling video frames…');
    try{
      const response=await perform('GRABINSPO_CAPTURE_GIF',{start,end:stop,fps:preferences.gifFps,maxWidth:preferences.gifWidth});
      if(cancelRef.current)throw new Error('GIF creation cancelled.');
      if(!response?.ok||!response.frames?.length)throw new Error(response?.error??'Could not capture GIF frames.');
      const fps=response.fps??preferences.gifFps;
      const frameDelay=Math.max(20,Math.round(1000/fps));

      // Build one representative palette from small samples across all frames.
      // This follows gifenc's global-palette animation path and avoids a new
      // colour table/loop extension being written on every frame.
      const paletteSamples:Uint8Array[]=[];
      for(let index=0;index<response.frames.length;index++){
        if(cancelRef.current)throw new Error('GIF creation cancelled.');
        const frameData=response.frames[index];
        if(!frameData)throw new Error('A captured GIF frame was missing.');
        const bitmap=await createImageBitmap(await toBlob(frameData));
        try{
          const sampleCanvas=document.createElement('canvas');
          const sampleScale=Math.min(1,96/bitmap.width,96/bitmap.height);
          sampleCanvas.width=Math.max(1,Math.round(bitmap.width*sampleScale));
          sampleCanvas.height=Math.max(1,Math.round(bitmap.height*sampleScale));
          const sampleContext=sampleCanvas.getContext('2d',{willReadFrequently:true});
          if(!sampleContext)throw new Error('Could not prepare the GIF colour sample.');
          sampleContext.drawImage(bitmap,0,0,sampleCanvas.width,sampleCanvas.height);
          paletteSamples.push(new Uint8Array(sampleContext.getImageData(0,0,sampleCanvas.width,sampleCanvas.height).data));
        }finally{bitmap.close();}
      }
      const sampleBytes=paletteSamples.reduce((sum,item)=>sum+item.length,0);
      const allSamples=new Uint8Array(sampleBytes);
      let sampleOffset=0;
      for(const sample of paletteSamples){allSamples.set(sample,sampleOffset);sampleOffset+=sample.length;}
      const globalPalette=quantize(allSamples,256);
      const encoder=GIFEncoder();
      for(let index=0;index<response.frames.length;index++){
        if(cancelRef.current)throw new Error('GIF creation cancelled.');
        setProgress(`Encoding frame ${index+1} of ${response.frames.length}…`);
        const frameData=response.frames[index];
        if(!frameData)throw new Error('A captured GIF frame was missing.');
        const bitmap=await createImageBitmap(await toBlob(frameData));
        try{
          const canvas=document.createElement('canvas');canvas.width=response.width??bitmap.width;canvas.height=response.height??bitmap.height;
          const context=canvas.getContext('2d',{willReadFrequently:true});
          if(!context)throw new Error('Could not prepare the GIF encoder canvas.');
          context.drawImage(bitmap,0,0,canvas.width,canvas.height);
          const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
          const indexed=applyPalette(pixels,globalPalette);
          if(index===0){
            encoder.writeFrame(indexed,canvas.width,canvas.height,{palette:globalPalette,delay:frameDelay,repeat:0});
          }else{
            encoder.writeFrame(indexed,canvas.width,canvas.height,{delay:frameDelay});
          }
        }finally{bitmap.close();}
      }
      encoder.finish();
      const bytes=encoder.bytes();
      const blob=new Blob([new Uint8Array(bytes).buffer as ArrayBuffer],{type:'image/gif'});
      const encodedFrameCount=countGifFrames(bytes);
      if(encodedFrameCount!==response.frames.length)throw new Error(`GIF verification failed: sampled ${response.frames.length} frames, but the encoded file contains ${encodedFrameCount}.`);
      const url=blobUrl(blob);
      setPreviewUrl(previous=>{if(previous)URL.revokeObjectURL(previous);return url;});
      setGifBlob(blob);
      await recordHistory('gif',blob,start,stop);
      message(`Animated GIF verified · ${encodedFrameCount} frames · ${fps.toFixed(1)} FPS · ${Math.round(blob.size/1024)} KB`);
      return blob;
    }finally{setGifBusy(false);setProgress('');}
  };
  const cancelGif=async()=>{cancelRef.current=true;setProgress('Cancelling…');try{await send('GRABINSPO_CANCEL_GIF');}catch{}};
  const copyGif=async()=>{
    try{
      const blob=gifBlob??await makeGif();
      const firstFrame=await blobToPng(blob);
      const customGifType='web image/gif';
      const canWriteCustomGif=typeof ClipboardItem.supports==='function'&&ClipboardItem.supports(customGifType);
      const formats:Record<string,Blob>={'image/png':firstFrame};
      if(canWriteCustomGif)formats[customGifType]=blob;
      await navigator.clipboard.write([new ClipboardItem(formats)]);
      message(canWriteCustomGif
        ? 'GIF data copied with a PNG fallback. Figma may paste a still frame; use Download GIF to keep the animation.'
        : 'Copied the first GIF frame as PNG. Download GIF to preserve the animation.');
    }catch(error){
      message(error instanceof Error?error.message:'Could not copy the GIF preview. Use Download GIF instead.',true);
    }
  };
  const downloadGif=async()=>{
    try{const blob=gifBlob??await makeGif();downloadBlob(blob,`${safeName(video?.pageTitle??'GrabInspo')}-${Math.floor(start??0)}s.gif`);message('GIF download started.');}
    catch(error){message(error instanceof Error?error.message:'GIF download failed.',true);}
  };

  const downloadVideo=async()=>{
    if(downloadMode==='segment'){
      if(start==null||end==null||end<=start){message('Set both Start and End before downloading a selected segment.',true);return;}
      setSegmentBusy(true);message('Recording selected segment. Keep this tab open.');
      try{const response=await perform('GRABINSPO_DOWNLOAD_SEGMENT',{start,end});if(response?.ok)message(`Segment saved as ${response.filename??'WebM video'}.`);}
      finally{setSegmentBusy(false);}
      return;
    }
    const response=await perform('GRABINSPO_DOWNLOAD_VIDEO');
    if(response?.ok)message(`Download started: ${response.filename??'video'}`);
  };

  const setRangeFromText=async(which:'start'|'end',value:string)=>{
    const time=parseTime(value);
    if(time==null){message('Enter time as MM:SS or MM:SS.cc.',true);return;}
    const response=await perform('GRABINSPO_SET_RANGE_TIME',{endpoint:which,time});
    if(!response?.ok){if(which==='start')setStartText(start==null?'':timeLabel(start));else setEndText(end==null?'':timeLabel(end));}
    else invalidateGif();
  };
  const copyToFigma=async()=>{
    setCopying(true);
    try{
      const capture=await getStillBlob();
      const blob=capture.blob;
      const png=await blobToPng(blob);
      const at=video?.currentTime??0;
      const source=timestampUrl(video?.pageUrl??'',at);
      const safeSource=source.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
      const data=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('Could not prepare the Figma image.'));
        reader.onerror=()=>reject(new Error('Could not prepare the Figma image.'));reader.readAsDataURL(png);
      });
      const html=`<html><body><img src="${data}"/><p><a href="${safeSource}">${safeSource}</a></p></body></html>`;
      const reference=new Blob([JSON.stringify({app:'GrabInspo',version:1,sourceUrl:source,capturedAt:at})],{type:'application/x-grabinspo-capture+json'});
      const formats:Record<string,Blob>={
        'image/png':png,
        'text/html':new Blob([html],{type:'text/html'}),
        'text/plain':new Blob([source],{type:'text/plain'}),
      };
      const customType='web application/x-grabinspo-capture+json';
      if(typeof ClipboardItem.supports==='function'&&ClipboardItem.supports(customType))formats[customType]=reference;
      await navigator.clipboard.write([new ClipboardItem(formats)]);
      await recordHistory('still',blob,at);
      message(capture.screenFallback
        ? 'Frame copied. In Figma, run the GrabInspo Importer and choose Import clipboard. This frame uses visible-screen resolution.'
        : 'Frame copied. In Figma, run the GrabInspo Importer and choose Import clipboard to add the image and clickable source link.');
    }catch(error){message(error instanceof Error?error.message:'Copy to Figma failed.',true);}
    finally{setCopying(false);}
  };

  useEffect(()=>{
    const handler=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement|null;
      if(tab!=='grab'||(target&&(['INPUT','TEXTAREA','SELECT','BUTTON','A'].includes(target.tagName)||target.isContentEditable)))return;
      if(event.code==='Space'){event.preventDefault();void perform('GRABINSPO_TOGGLE_PLAYBACK');}
      else if(event.key==='ArrowLeft'){event.preventDefault();void perform('GRABINSPO_STEP_FRAME',{seconds:-1/preferences.stepFps});}
      else if(event.key==='ArrowRight'){event.preventDefault();void perform('GRABINSPO_STEP_FRAME',{seconds:1/preferences.stepFps});}
      else if(event.key.toLowerCase()==='i'){event.preventDefault();void perform('GRABINSPO_SET_START');}
      else if(event.key.toLowerCase()==='o'){event.preventDefault();void perform('GRABINSPO_SET_END');}
    };
    window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);
  },[tab,preferences.stepFps,video]);

  const changeTab=(value:MainTab)=>{setTab(value);message('');};
  const currentTime=seekDraft??video?.currentTime??0;
  const duration=video?.duration??0;

  return <main className={`shell theme-${theme} ${collapsed?'collapsed':''}`}>
    <header className="topbar" onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}>
      <div className="brand"><img src="/branding/GrabInspo-Icon.svg" alt=""/><div className="brand-copy"><b>GrabInspo</b><small>{video?'Connected to video':'Video reference capture'}</small></div></div>
      <div className="window-actions">
        {collapsed?<button aria-label="Restore panel" onClick={()=>{setCollapsed(false);window.parent.postMessage({type:'GRABINSPO_RESTORE'},'*');}}>□</button>:<>
          {tab==='grab'&&<div className="switch"><button className={mode==='simple'?'selected':''} onClick={()=>setMode('simple')}>Simple</button><button className={mode==='full'?'selected':''} onClick={()=>setMode('full')}>Full</button></div>}
          <button className="expand-button" aria-label={expanded?'Restore panel size':'Expand panel'} title={expanded?'Restore panel size':'Expand panel'} onClick={()=>{setExpanded(value=>!value);window.parent.postMessage({type:'GRABINSPO_TOGGLE_EXPAND'},'*');}}>{expanded?'⤡':'⤢'}</button>
          <button aria-label="Minimize panel" onClick={()=>{setCollapsed(true);window.parent.postMessage({type:'GRABINSPO_MINIMIZE'},'*');}}>−</button>
          <button aria-label="Close panel" onClick={()=>window.parent.postMessage({type:'GRABINSPO_CLOSE'},'*')}>×</button>
        </>}
      </div>
    </header>
    {!collapsed&&<>
      <nav className="main-tabs"><button className={tab==='grab'?'active':''} onClick={()=>changeTab('grab')}>Grab</button><button className={tab==='history'?'active':''} onClick={()=>changeTab('history')}>History</button><button className={tab==='settings'?'active':''} onClick={()=>changeTab('settings')}>Settings</button></nav>
      {tab==='grab'&&<div className="content grab-content">
        <section className="source-card">
          <div className="source-title"><div><span className="eyebrow">CURRENT VIDEO</span><h1 title={video?.pageTitle}>{video?.pageTitle??'No video connected'}</h1></div><span className={`status ${video&&!video.paused?'playing':''}`}>{video?(video.paused?'Paused':'Playing'):'Not connected'}</span></div>
          {videos.length>1&&<select className="media-select" aria-label="Select video" value={video?.index??0} onChange={event=>{invalidateGif();void perform('GRABINSPO_SELECT_VIDEO',{index:Number(event.target.value)});}}>{videos.map(item=><option key={`${item.frameId}-${item.elementId}`} value={item.index}>{item.label||`Video ${item.index+1}`}</option>)}</select>}
          {!video&&<p className="helper-text">No accessible HTML video was found. Start the video or open it directly in this tab. Custom players and some embedded or protected videos need a separate adapter.</p>}
          {mode==='full'&&video&&<div className="video-meta">{video.videoWidth||'—'} × {video.videoHeight||'—'} · {timeLabel(video.duration)}</div>}
        </section>
        <section className="card controls-card">
          <div className="section-head"><span className="eyebrow">PLAYBACK</span><span className="duration-label">{timeLabel(video?.currentTime)} / {timeLabel(video?.duration)}</span></div>
          {mode==='full'&&<div className="advanced-row"><button disabled={!video} onClick={()=>void perform('GRABINSPO_STEP_FRAME',{seconds:-1/preferences.stepFps})}>−1 frame</button><button disabled={!video} onClick={()=>void perform('GRABINSPO_STEP_FRAME',{seconds:1/preferences.stepFps})}>+1 frame</button><label>Speed<select value={video?.playbackRate??1} disabled={!video} onChange={event=>void perform('GRABINSPO_SET_SPEED',{speed:Number(event.target.value)})}>{[0.25,0.5,0.75,1,1.25,1.5,2].map(rate=><option key={rate} value={rate}>{rate}×</option>)}</select></label></div>}
          <div className="transport"><button disabled={!video} onClick={()=>void perform('GRABINSPO_SEEK',{seconds:-5})}>−5s</button><button className="play-button" disabled={!video} onClick={()=>void perform('GRABINSPO_TOGGLE_PLAYBACK')}>{video&&!video.paused?'Ⅱ':'▶'}</button><button disabled={!video} onClick={()=>void perform('GRABINSPO_SEEK',{seconds:5})}>+5s</button></div>
          <input className="seek" aria-label="Seek video" type="range" min="0" max={duration||1} step="0.01" value={Math.min(currentTime,duration||currentTime)} disabled={!video||!duration} onChange={event=>setSeekDraft(Number(event.target.value))} onPointerUp={()=>{if(seekDraft!=null)void perform('GRABINSPO_SEEK',{seconds:seekDraft-(video?.currentTime??0)});setSeekDraft(null);}} onKeyUp={()=>{if(seekDraft!=null)void perform('GRABINSPO_SEEK',{seconds:seekDraft-(video?.currentTime??0)});setSeekDraft(null);}}/>
          <div className="range-actions"><button disabled={!video} onClick={()=>{invalidateGif();void perform('GRABINSPO_SET_START');}}>Set Start</button><button disabled={!video} onClick={()=>{invalidateGif();void perform('GRABINSPO_SET_END');}}>Set End</button><button className="reset-range" disabled={start==null&&end==null} onClick={()=>{invalidateGif();void perform('GRABINSPO_RESET_RANGE');}}>Reset</button></div>
          <div className="markers"><span>Start <b>{timeLabel(start)}</b></span><span>End <b>{timeLabel(end)}</b></span></div>
          {mode==='full'&&<div className="timecode-row"><label>Start time<input value={startText} placeholder="MM:SS.cc" onChange={event=>setStartText(event.target.value)} onBlur={()=>{if(startText)void setRangeFromText('start',startText);}}/></label><label>End time<input value={endText} placeholder="MM:SS.cc" onChange={event=>setEndText(event.target.value)} onBlur={()=>{if(endText)void setRangeFromText('end',endText);}}/></label></div>}
        </section>
        <section className="card capture-card">
          <div className="section-head"><span className="eyebrow">CAPTURE</span>{previewUrl&&<button className="text-button" onClick={invalidateGif}>Clear preview</button>}</div>
          {previewUrl&&<div className="capture-preview"><img src={previewUrl} alt="Generated GIF preview"/><span>GIF preview</span></div>}
          <div className="action-grid"><button className="action-button" disabled={!video||copying} onClick={()=>void copyStill()}>{copying?'Copying…':'Copy Still Frame'}</button><button className="action-button" disabled={!video||gifBusy} onClick={()=>void copyGif()}>{gifBusy?'Creating GIF…':'Copy GIF'}</button></div>
          <button className="primary-action" disabled={!video||copying||gifBusy||segmentBusy} onClick={()=>void copyToFigma()}>Copy to Figma</button>
          <div className="capture-divider"/>
          <div className="capture-download-heading">DOWNLOAD</div>
          <div className="download-row"><button disabled={!video||gifBusy||segmentBusy} onClick={()=>void downloadGif()}>Download GIF</button><button disabled={!video||gifBusy||segmentBusy} onClick={()=>void downloadVideo()}>{segmentBusy?'Recording…':'Download Video'}</button></div>
          {mode==='full'&&<div className="segment-row"><label>Video download<select value={downloadMode} onChange={event=>setDownloadMode(event.target.value as 'full'|'segment')}><option value="full">Entire source file</option><option value="segment">Selected segment</option></select></label><p>Entire source needs a direct media file. Segment recording saves accessible playback as WebM.</p></div>}
          <p className="helper-text">Copy to Figma prepares the frame and source link. Use the GrabInspo Figma Importer to add them as separate objects.</p>
        </section>
        {mode==='full'&&<section className="card advanced-settings-card"><span className="eyebrow">ADVANCED CAPTURE</span><label className="setting-row compact"><span><b>Frame-step rate</b><small>Estimate used when the source FPS is unknown.</small></span><select value={preferences.stepFps} onChange={event=>setPreferences(value=>({...value,stepFps:Number(event.target.value)}))}>{[24,25,30,50,60].map(rate=><option key={rate} value={rate}>{rate} FPS</option>)}</select></label><p className="helper-text">GIF duration, FPS and output size are in Settings.</p></section>}
        {gifBusy&&<div className="progress-line"><span className="spinner"/><span>{progress||'Working…'}</span><button className="cancel-button" onClick={()=>void cancelGif()}>Cancel</button></div>}
        {status&&<p className={`status-message ${statusError?'is-error':''}`} role="status">{status}</p>}
      </div>}
      {tab==='history'&&<HistoryPanel refreshKey={historyKey} onMessage={message}/>}
      {tab==='settings'&&<SettingsPanel preferences={preferences} setPreferences={setPreferences} onMessage={message}/>}
    </>}
  </main>;
}
