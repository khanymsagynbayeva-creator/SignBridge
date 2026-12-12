/* SignBridge v0.3 — experimental static gesture communication prototype.
 * Security: no app server, camera frames processed in browser; model files loaded
 * from official Google Cloud Storage and the runtime from jsDelivr.
 * Browser speech recognition may transmit audio to a provider (see README).
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const DB_KEY='signbridge-gesture-prototypes-v1';
  const MOTION_KEY='signbridge-motion-v1';
  const motion=SignBridgeMotion;
  let motionClasses=[], motionCapture=null, motionBusy=false, motionResult=null, trials=[], cameraEpoch=0;
  try{motionClasses=motion.parse(JSON.parse(localStorage.getItem(MOTION_KEY)||'[]'));}catch{}
  const EDGES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
  const state={camera:false,stream:null,landmarker:null,lastVideoTime:-1,lastPoints:null,lastVector:null,lastVectorAt:0,training:false,gestures:[],prediction:null,predHistory:[],messages:[],mic:null,micActive:false,micWanted:false};
  function msg(id,text,error=false){$(id).textContent=text;$(id).classList.toggle('error',error);}
  function setCameraStatus(text,active){$('cameraStatus').textContent=text;$('cameraStatus').classList.toggle('muted',!active);}
  function showPanel(name){
    document.querySelectorAll('.tab').forEach(tab=>{const active=tab.dataset.tab===name;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active));});
    document.querySelectorAll('.tabpane').forEach(p=>{const active=p.id===name;p.classList.toggle('active',active);p.hidden=!active;});
  }
  document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>showPanel(tab.dataset.tab)));
  function safeLoad(){try{const raw=JSON.parse(localStorage.getItem(DB_KEY)||'[]');return parseDataset(raw);}catch{return [];}}
  function parseDataset(raw){
    if(!Array.isArray(raw))throw new Error('Training file must contain an array.');
    if(raw.length>50)throw new Error('Too many gestures (maximum 50).');
    const validated=[];
    for(const item of raw){
      if(!item || typeof item.label!=='string' || typeof item.phrase!=='string' || !Array.isArray(item.samples))throw new Error('Invalid training record.');
      const label=item.label.trim().slice(0,38),phrase=item.phrase.trim().slice(0,180);
      if(!label||!phrase||item.samples.length>200)throw new Error('Invalid label, phrase or sample count.');
      const samples=item.samples.filter(v=>SignBridgeCore.validVector(v)&&v.every(x=>Math.abs(x)<100));
      if(samples.length!==item.samples.length || samples.length<1 || !samples.every(v=>v.length===samples[0].length))throw new Error('Invalid hand landmark samples.');
      if(validated.some(g=>g.label.toLowerCase()===label.toLowerCase()))throw new Error('Duplicate label.');
      validated.push({label,phrase,samples});
    }
    return validated;
  }
  function persist(){try{localStorage.setItem(DB_KEY,JSON.stringify(state.gestures));}catch{msg('gestureMessage','Local storage unavailable. Export your dataset to keep it.',true);}}
  function renderGestures(){
    const parent=$('gestureList');parent.replaceChildren();
    if(!state.gestures.length){const node=document.createElement('span');node.className='empty';node.textContent='No gestures trained. Add two different poses to compare.';parent.appendChild(node);return;}
    for(const g of state.gestures){
      const row=document.createElement('div');row.className='gest-row';
      const item=document.createElement('div');const title=document.createElement('b');title.textContent=g.label;
      const info=document.createElement('span');info.textContent=`${g.samples.length} samples · ${g.samples[0].length===132?"2 hands":"1 hand"} · “${g.phrase}”`;
      item.append(title,info);
      const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.setAttribute('aria-label',`Remove ${g.label}`);
      remove.addEventListener('click',()=>{state.gestures=state.gestures.filter(x=>x!==g);persist();renderGestures();state.prediction=null;$('sendPrediction').disabled=true;});
      row.append(item,remove);parent.appendChild(row);
    }
  }
  state.gestures=safeLoad();renderGestures();
  function stopCamera(){
    cameraEpoch++;motionCapture=null;motionResult=null;state.camera=false;state.training=false;motionControls();$('sendMotion').disabled=true;$('motionPrediction').textContent='—';state.stream?.getTracks().forEach(track=>track.stop());state.stream=null;
    if(state.landmarker){try{state.landmarker.close();}catch{}state.landmarker=null;}
    $('video').srcObject=null;
    const ctx=$('overlay').getContext('2d');ctx.clearRect(0,0,$('overlay').width,$('overlay').height);
    $('cameraPlaceholder').hidden=false;$('startCamera').disabled=false;$('stopCamera').disabled=true;$('collectGesture').disabled=true;
    $('handDetected').textContent='No';$('prediction').textContent='—';$('sendPrediction').disabled=true;state.lastVector=null;state.prediction=null;state.predHistory=[];
    setCameraStatus('Camera off',false);
  }
  async function startCamera(){
    if(state.camera)return;
    $('startCamera').disabled=true;setCameraStatus('Loading model…',false);
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera access requires localhost or HTTPS and a compatible browser.');
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}});
      state.stream=stream;
      $('video').srcObject=stream;await $('video').play();
      const {FilesetResolver,HandLandmarker}=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/vision_bundle.mjs');
      const vision=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm');
      const options={baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',delegate:'GPU'},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:0.6,minHandPresenceConfidence:0.55,minTrackingConfidence:0.55};
      try{state.landmarker=await HandLandmarker.createFromOptions(vision,options);}
      catch{options.baseOptions.delegate='CPU';state.landmarker=await HandLandmarker.createFromOptions(vision,options);}
      state.camera=true;state.lastVideoTime=-1;$('cameraPlaceholder').hidden=true;$('stopCamera').disabled=false;$('collectGesture').disabled=false;
      motionControls();setCameraStatus('Camera live',true);msg('gestureMessage','Hand tracking is ready. Hold a pose, then record it.');
      requestAnimationFrame(loop);
    }catch(err){stopCamera();msg('gestureMessage',`Camera/model error: ${err?.message||err}. Confirm internet access and camera permission.`,true);}
  }
  function drawSkeleton(points,ctx,w,h){
    ctx.strokeStyle='#7bebdf';ctx.fillStyle='#b9fcff';ctx.lineWidth=3;ctx.lineCap='round';
    for(const [i,j] of EDGES){ctx.beginPath();ctx.moveTo(points[i].x*w,points[i].y*h);ctx.lineTo(points[j].x*w,points[j].y*h);ctx.stroke();}
    for(const p of points){ctx.beginPath();ctx.arc(p.x*w,p.y*h,3,0,2*Math.PI);ctx.fill();}
  }
  function loop(){
    if(!state.camera || !state.landmarker)return;
    const video=$('video'),canvas=$('overlay');
    if(video.readyState>=2 && video.currentTime!==state.lastVideoTime){
      state.lastVideoTime=video.currentTime;canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);
      try{
        const r=state.landmarker.detectForVideo(video,performance.now());
        const hands=r.landmarks||[];
        for(const hand of hands) drawSkeleton(hand,ctx,canvas.width,canvas.height);
        const vector=SignBridgeCore.normalizePose(hands,r.handedness || r.handednesses);
        if(motionCapture){const now=performance.now();if(now-motionCapture.last>=65){motionCapture.last=now;const f=vector?motion.frame(hands,r.handedness || r.handednesses,SignBridgeCore):null;if(f){f.time=now;motionCapture.frames.push(f);} }}
        $('handDetected').textContent=hands.length===0?'No':`${hands.length} / 2`;
        if(vector){
          if(state.lastVector?.length!==vector.length)state.predHistory=[];
          state.lastVector=vector;state.lastVectorAt=Date.now();
          const result=SignBridgeCore.predict(state.lastVector,state.gestures);
          // Smooth short detection fluctuations before enabling message action.
          state.predHistory.push(result?.label||'');if(state.predHistory.length>8)state.predHistory.shift();
          const agrees=result && state.predHistory.filter(l=>l===result.label).length>=Math.min(5,state.predHistory.length);
          state.prediction=agrees?result:null;
          $('prediction').textContent=state.prediction?`${result.label} · ${result.similarity}% match`:'—';
          $('sendPrediction').disabled=!state.prediction;
        }else{
          state.lastVector=null;state.prediction=null;state.predHistory=[];
          $('prediction').textContent=hands.length===2?'Adjust hands':'—';$('sendPrediction').disabled=true;
        }
      }catch(err){state.lastVector=null;state.prediction=null;state.predHistory=[];$('prediction').textContent='—';$('sendPrediction').disabled=true;msg('gestureMessage','A hand tracking frame failed. Try restarting the camera.',true);}
    }
    requestAnimationFrame(loop);
  }
  function setProgress(n){$('trainProgress').textContent=n?`${n} / 24 samples`:'No samples collected';$('trainBar').style.width=`${Math.round(n/24*100)}%`;}
  async function collect(){
    if(!state.camera||state.training||motionBusy)return;
    const label=$('gestureLabel').value.trim(),phrase=$('gesturePhrase').value.trim();
    if(!label||!phrase){msg('gestureMessage','Enter a label and spoken phrase first.',true);return;}
    if(state.gestures.length>=50 && !state.gestures.some(g=>g.label.toLowerCase()===label.toLowerCase())){msg('gestureMessage','Maximum 50 unique gestures.',true);return;}
    if(!state.lastVector || Date.now()-state.lastVectorAt>400){msg('gestureMessage','Place one or two clearly visible hands in the camera frame before recording.',true);return;}
    const dimension=state.lastVector.length;
    const existing=state.gestures.find(g=>g.label.toLowerCase()===label.toLowerCase());
    if(existing && existing.samples[0].length!==dimension){msg('gestureMessage','Use a different label for a different number of hands.',true);return;}
    state.training=true;motionControls();$('collectGesture').disabled=true;msg('gestureMessage',`Recording ${dimension===132?'two hands':'one hand'}… hold the pose steadily.`);
    const samples=[];let lastSampleAt=-1;setProgress(0);
    for(let tries=0;tries<48 && samples.length<24 && state.camera;tries++){
      await new Promise(resolve=>setTimeout(resolve,140));
      if(state.lastVector?.length===dimension && Date.now()-state.lastVectorAt<350 && state.lastVectorAt!==lastSampleAt){samples.push([...state.lastVector]);lastSampleAt=state.lastVectorAt;setProgress(samples.length);}
    }
    state.training=false;motionControls();$('collectGesture').disabled=!state.camera;
    if(!state.camera || !samples.length || samples.length<12){msg('gestureMessage','Not enough frames. Keep the same number of hands in view and retry.',true);return;}
    if(existing){existing.phrase=phrase;existing.samples.push(...samples);existing.samples=existing.samples.slice(-160);}
    else state.gestures.push({label,phrase,samples});
    persist();renderGestures();msg('gestureMessage',`Saved “${label}” with ${samples.length} new samples. Try a different pose next.`);
  }
  function addMessage(source,text){
    const clean=(text||'').trim().slice(0,1000);if(!clean)return;
    state.messages.push({source,text:clean,time:new Date().toLocaleTimeString()});
    if(state.messages.length>50)state.messages.shift();renderTimeline();
  }
  function renderTimeline(){
    const list=$('messages');list.replaceChildren();
    if(!state.messages.length){const e=document.createElement('div');e.className='no-messages';e.textContent='Messages from your gesture experiments, captions, and typed input appear here.';list.appendChild(e);return;}
    for(const m of state.messages){const div=document.createElement('div');div.className='message';const meta=document.createElement('div');meta.className='msg-top';const a=document.createElement('span');a.textContent=m.source;const b=document.createElement('span');b.textContent=m.time;meta.append(a,b);const text=document.createElement('p');text.textContent=m.text;div.append(meta,text);list.appendChild(div);}list.scrollTop=list.scrollHeight;
  }
  $('startCamera').addEventListener('click',startCamera);$('stopCamera').addEventListener('click',stopCamera);
  $('collectGesture').addEventListener('click',collect);
  $('sendPrediction').addEventListener('click',()=>{if(state.prediction){addMessage(`Trained gesture: ${state.prediction.label}`,state.prediction.phrase);msg('gestureMessage','Recognized phrase added to conversation.');}});
  $('clearTraining').addEventListener('click',()=>{if(!state.gestures.length)return;if(confirm('Delete all locally saved gesture training samples?')){state.gestures=[];persist();renderGestures();msg('gestureMessage','All training samples cleared.');}});
  $('exportTraining').addEventListener('click',()=>downloadBlob(JSON.stringify({version:3,static:state.gestures,motion:motionClasses},null,2),'signbridge-training-v3.json','application/json'));
  $('importTraining').addEventListener('change',async ev=>{const file=ev.target.files?.[0];if(!file)return;
    try{if(file.size>20*1024*1024)throw new Error('Training file is larger than 20 MB.');if(state.training||motionBusy)throw Error('Wait until recording finishes.');const raw=JSON.parse(await file.text());const stat=parseDataset(Array.isArray(raw)?raw:raw.static);const dyn=Array.isArray(raw)?motionClasses:motion.parse(raw.motion);state.gestures=stat;motionClasses=dyn;persist();persistMotion();renderGestures();renderMotion();state.prediction=null;state.predHistory=[];$('sendPrediction').disabled=true;motionResult=null;$('sendMotion').disabled=true;msg('gestureMessage',`Imported ${state.gestures.length} static and ${motionClasses.length} movement classes.`);}catch(err){msg('gestureMessage',`Import failed: ${err.message}`,true);}ev.target.value='';});
  // Manually segmented temporal recognition. Static and motion datasets remain separate.
  function motionControls(){ $('recordMotion').disabled=!state.camera||motionBusy||state.training; $('recognizeMotion').disabled=!state.camera||motionBusy||state.training; }
  function persistMotion(){try{localStorage.setItem(MOTION_KEY,JSON.stringify(motionClasses));}catch{msg('motionMessage','Storage full or unavailable. Export JSON to keep samples.',true);}}
  function renderMotion(){const parent=$('motionList');parent.replaceChildren();if(!motionClasses.length){const e=document.createElement('span');e.className='empty';e.textContent='No movement classes yet.';parent.append(e);}for(const g of motionClasses){const row=document.createElement('div');row.className='gest-row';const info=document.createElement('div');const title=document.createElement('b');title.textContent=g.label;const detail=document.createElement('span');detail.textContent=`${g.clips.length} recordings · ${g.clips[0][0].length===140?'2 hands':'1 hand'} · ${g.phrase}`;info.append(title,detail);const del=document.createElement('button');del.type='button';del.textContent='Remove';del.addEventListener('click',()=>{if(motionBusy)return;motionClasses=motionClasses.filter(x=>x!==g);persistMotion();renderMotion();motionResult=null;$('sendMotion').disabled=true;});row.append(info,del);parent.append(row);}}
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function captureMotion(training){
    if(!state.camera||motionBusy||state.training)return;
    const label=$('motionLabel').value.trim(),phrase=$('motionPhrase').value.trim(),expected=$('expectedLabel').value.trim();
    if(training&&label.toLowerCase()==='unknown'){msg('motionMessage','UNKNOWN is reserved for rejected predictions.',true);return;}
    if(training&&(!label||!phrase)){msg('motionMessage','Enter movement label and phrase.',true);return;}
    if(!training&&!motionClasses.length){msg('motionMessage','Train at least two distinct movements first.',true);return;}
    if(training&&motionClasses.length>=30&&!motionClasses.some(g=>g.label.toLowerCase()===label.toLowerCase())){msg('motionMessage','Maximum 30 movement classes.',true);return;}
    motionBusy=true;motionControls();$('collectGesture').disabled=true;motionResult=null;$('sendMotion').disabled=true;$('motionPrediction').textContent='—';$('motionLatency').textContent='—';const epoch=cameraEpoch;
    try{
      msg('motionMessage','Get ready… 2');await sleep(1000);if(!state.camera||epoch!==cameraEpoch)return;
      msg('motionMessage','Get ready… 1');await sleep(1000);if(!state.camera||epoch!==cameraEpoch)return;
      const capture={frames:[],last:-Infinity};motionCapture=capture;msg('motionMessage','GO — perform the movement now!');await sleep(2200);
      if(!state.camera||epoch!==cameraEpoch)return;motionCapture=null;
      const clip=motion.makeClip(capture.frames);
      if(!clip){msg('motionMessage','Recording invalid. Keep the same number of hands visible for the whole movement; retry.',true);return;}
      if(training){if(motion.motionAmount(clip)<.12){msg('motionMessage','Too little movement. Try a larger, distinct motion.',true);return;}let g=motionClasses.find(x=>x.label.toLowerCase()===label.toLowerCase());if(g&&g.clips[0][0].length!==clip[0].length){msg('motionMessage','Use a different label for a different number of hands.',true);return;}if(g){g.phrase=phrase;g.clips=[...g.clips,clip].slice(-10);}else{g={label,phrase,clips:[clip]};motionClasses.push(g);}persistMotion();renderMotion();msg('motionMessage',`Saved ${g.label}: ${g.clips.length} recording(s). Repeat with natural variation.`);}
      else{const start=performance.now();motionResult=motion.predict(clip,motionClasses);const ms=performance.now()-start;$('motionPrediction').textContent=motionResult?`${motionResult.label} · ${motionResult.similarity}% match`:'Unknown / no reliable match';$('motionLatency').textContent=`${ms.toFixed(1)} ms`;$('sendMotion').disabled=!motionResult;msg('motionMessage','Recognition finished.');if(expected){const predicted=motionResult?.label||'UNKNOWN';trials.push({expected,predicted,correct:expected.toLowerCase()===predicted.toLowerCase(),ms});renderEval();}}
    }catch(e){msg('motionMessage',`Motion error: ${e.message}`,true);}finally{motionCapture=null;motionBusy=false;motionControls();$('collectGesture').disabled=!state.camera||state.training;}
  }
  function renderEval(){const n=trials.length,c=trials.filter(t=>t.correct).length;$('evalScore').textContent=`${c} / ${n}`;$('evalAccuracy').textContent=n?`${(100*c/n).toFixed(1)}%`:'—';}
  $('recordMotion').addEventListener('click',()=>captureMotion(true));$('recognizeMotion').addEventListener('click',()=>captureMotion(false));
  $('sendMotion').addEventListener('click',()=>{if(motionResult){addMessage(`Trained movement: ${motionResult.label}`,motionResult.phrase);$('sendMotion').disabled=true;}});
  $('clearMotion').addEventListener('click',()=>{if(!motionBusy&&confirm('Delete all movement training?')){motionClasses=[];persistMotion();renderMotion();motionResult=null;$('sendMotion').disabled=true;}});
  $('resetEval').addEventListener('click',()=>{trials=[];renderEval();});
  $('exportEval').addEventListener('click',()=>{const cell=x=>'"'+String(x).replace(/^[=+@\-]/,m=>"'"+m).replace(/"/g,'""')+'"';downloadBlob(['expected,predicted,correct,dtw_ms',...trials.map(t=>[t.expected,t.predicted,t.correct,t.ms.toFixed(2)].map(cell).join(','))].join('\n'),'signbridge-motion-evaluation.csv','text/csv;charset=utf-8');});
  renderMotion();renderEval();motionControls();
  // Speech recognition is browser-dependent; check support before attempting.
  function setMicState(active){state.micActive=active;$('startMic').disabled=active;$('stopMic').disabled=!active;$('micStatus').textContent=active?'Listening…':'Microphone off';$('micStatus').classList.toggle('muted',!active);}
  $('startMic').addEventListener('click',()=>{
    const API=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!API){msg('micMessage','SpeechRecognition is not supported here. Use the typed-caption alternative.',true);return;}
    if(state.micWanted)return;
    const recognition=new API();state.mic=recognition;state.micWanted=true;
    recognition.lang=$('speechLang').value;recognition.continuous=true;recognition.interimResults=true;recognition.maxAlternatives=1;
    recognition.onstart=()=>{setMicState(true);msg('micMessage','Listening. Stop when you are done. Speech recognition may use an external service.');};
    recognition.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){
      const result=e.results[i];const text=result[0]?.transcript||'';
      if(result.isFinal)addMessage('Microphone caption',text);else interim+=text+' ';
    }$('liveCaption').textContent=interim.trim()||'Listening for speech…';};
    recognition.onerror=e=>{state.micWanted=false;setMicState(false);msg('micMessage',`Microphone unavailable (${e.error}). Try again or use typed captions.`,true);};
    recognition.onend=()=>{setMicState(false);state.micWanted=false;};
    try{recognition.start();msg('micMessage','Waiting for microphone permission…');}catch(err){state.micWanted=false;setMicState(false);msg('micMessage',`Cannot start recognition: ${err.message}`,true);}
  });
  $('stopMic').addEventListener('click',()=>{state.micWanted=false;try{state.mic?.stop();}catch{}setMicState(false);msg('micMessage','Caption capture stopped.');});
  $('addManual').addEventListener('click',()=>{const text=$('manualCaption').value.trim();if(text){addMessage('Typed caption',text);$('manualCaption').value='';}});
  document.querySelectorAll('[data-phrase]').forEach(button=>button.addEventListener('click',()=>{$('voiceText').value=button.dataset.phrase;$('voiceText').focus();}));
  $('speak').addEventListener('click',()=>{
    if(!('speechSynthesis'in window)){msg('voiceStatus','Speech synthesis is unsupported in this browser.',true);return;}
    const text=$('voiceText').value.trim();if(!text){msg('voiceStatus','Type a message to read aloud.',true);return;}
    try{speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang=$('voiceLang').value;utterance.rate=0.95;
      const voice=speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith(utterance.lang.split('-')[0].toLowerCase()));
      if(voice)utterance.voice=voice;
      utterance.onerror=()=>msg('voiceStatus','Speech playback failed. Try another language or check system voices.',true);
      utterance.onend=()=>msg('voiceStatus','Voice playback completed.');
      speechSynthesis.speak(utterance);addMessage('Typed speech output',text);msg('voiceStatus','Reading aloud…');
    }catch(err){msg('voiceStatus',`Voice playback error: ${err.message}`,true);}
  });
  $('stopVoice').addEventListener('click',()=>{if('speechSynthesis' in window)window.speechSynthesis.cancel();msg('voiceStatus','Playback stopped.');});
  function timelineText(){return state.messages.map(m=>`[${m.time}] ${m.source}: ${m.text}`).join('\n');}
  function downloadBlob(text,filename,mime){const blob=new Blob([text],{type:mime});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  $('copyTimeline').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(timelineText());$('copyTimeline').textContent='Copied!';setTimeout(()=>$('copyTimeline').textContent='Copy',1200);}catch{alert('Clipboard permission denied. Use Export .txt instead.');}});
  $('downloadTimeline').addEventListener('click',()=>downloadBlob(timelineText(),'signbridge-conversation.txt','text/plain;charset=utf-8'));
  $('clearTimeline').addEventListener('click',()=>{state.messages=[];renderTimeline();});
  window.addEventListener('pagehide',()=>{stopCamera();try{state.mic?.stop();if('speechSynthesis' in window)window.speechSynthesis.cancel();}catch{}});
  setProgress(0);renderTimeline();
})();
