import { isConfirmation, isCorrectionIntent, parseDailyEntry, LIMITS } from "./parser.js";
import { clearRecords, loadRecords, markMockQueueSynced, saveRecord } from "./storage.js";
import { detectTranscriptLanguage, preferredSpeechLanguage, speak } from "./speech.js";
import { backendEnabled, backendUser, listCloudRecords, saveCloudRecord, signIn, signOut, signUp } from "./backend.js";
import { setLanguage, t } from "./i18n.js";
import { toEnglishFieldSummary } from "./translation.js";
import { decodeToMono16k, hasSpeechEnergy, MAX_RECORDING_SECONDS, microphoneConstraints, microphoneErrorMessage, recorderMimeType, transcriberLanguage } from "./audio-capture.js";
import { transcribeOnDevice } from "./asr-client.js";

const SAMPLE = "Aaj kendra khula tha, 24 bachche aaye, garam khana mila, 3 garbhvati mahilaon ko THR diya, bachchon ne haath dhona seekha.";
const META = [
  ["centreOpen","centreOpen"],["attendance","attendance"],["mealServed","meal"],
  ["thrCount","ration"],["activity","activity"],
];
const LABELS = { centreOpen:"centreOpen",attendance:"attendance",mealServed:"meal",thrCount:"ration",activity:"activity" };
const PROMPTS = {
  "hi-IN": { centreOpen:"क्या केंद्र खुला था?",attendance:"कितने बच्चे आए?",mealServed:"क्या गर्म खाना मिला?",thrCount:"कितनी महिलाओं को टीएचआर मिला?",activity:"आज की गतिविधि क्या रही?" },
  default: { centreOpen:"Was the centre open?",attendance:"How many children attended?",mealServed:"Was a hot meal served?",thrCount:"How many women received THR?",activity:"What was today’s activity?" },
};
const HI_ACTIVITIES = { "Pre-school education":"पूर्व-प्राथमिक शिक्षा","Personal hygiene session":"व्यक्तिगत स्वच्छता सत्र","No additional activity reported":"कोई अतिरिक्त गतिविधि नहीं" };
const $ = id => document.getElementById(id);
const ui = {
  date:$("todayLabel"),language:$("languageSelect"),network:$("networkButton"),networkLabel:$("networkLabel"),
  mic:$("micButton"),micCaption:$("micCaption"),statusTitle:$("statusTitle"),statusMessage:$("statusMessage"),
  readBack:$("readBackText"),bars:$("listeningBars"),typed:$("typedInput"),reviewTyped:$("reviewTypedButton"),
  transcriptBox:$("transcriptBox"),transcript:$("transcriptText"),translationBox:$("translationBox"),translation:$("translationText"),fields:$("fieldsGrid"),tiles:$("statusTiles"),
  warnings:$("warningsList"),recordState:$("recordState"),actions:$("actionsRow"),correct:$("correctButton"),
  confirm:$("confirmButton"),saved:$("savedMessage"),queueTitle:$("queueTitle"),queueDescription:$("queueDescription"),
  reset:$("resetButton"),sample:$("sampleButton"),toast:$("toast"),fallback:$("manualFallback"),
  accountForm:$("accountForm"),email:$("accountEmail"),password:$("accountPassword"),cloudStatus:$("cloudStatus"),signIn:$("signInButton"),
  signUp:$("signUpButton"),signOut:$("signOutButton"),
};
let state={phase:"idle",transcript:"",fields:null,offline:false,correctionArmed:false,mediaRecorder:null,mediaStream:null,audioChunks:[],recordingTimer:0,isListening:false,isTranscribing:false,failures:0,correctionFailures:0,warnings:[]};
let autoLanguageMode=true;
let activeSpeechLanguage=preferredSpeechLanguage();
let toastTimer=0;
let microphoneOperation=0;

function toast(message){ui.toast.textContent=message;ui.toast.classList.remove("hidden");clearTimeout(toastTimer);toastTimer=setTimeout(()=>ui.toast.classList.add("hidden"),3200);}
function setStatus(title,message,listening=false){
  ui.statusTitle.textContent=title;ui.statusMessage.textContent=message;
  ui.bars.classList.toggle("active",listening);ui.mic.classList.toggle("is-listening",listening);
  ui.micCaption.textContent=listening?"Listening…":t("mic");ui.mic.setAttribute("aria-label",listening?"Stop listening":t("mic"));
}
function normalizedFields(fields){
  return {
    centreOpen:fields?.centreOpen??null,attendance:fields?.attendance??null,mealServed:fields?.mealServed??null,
    thrCount:fields?.thrCount??null,activity:fields?.activity??null,
    growthEntries:[],
  };
}
function speechLanguage(){return activeSpeechLanguage;}
function applyTranscriptLanguage(transcript){
  if(!autoLanguageMode&&ui.language.value!=="auto")return;
  const detected=detectTranscriptLanguage(transcript);
  if(!detected)return;
  autoLanguageMode=true;activeSpeechLanguage=detected;ui.language.value=detected;setLanguage(detected);
  ui.mic.setAttribute("aria-label",t("mic"));
}
function fieldValues(){
  return {
    centreOpen:state.fields?.centreOpen===true?"Yes":state.fields?.centreOpen===false?"No":"",
    attendance:state.fields?.attendance??"",mealServed:state.fields?.mealServed===true?"Yes":state.fields?.mealServed===false?"No":"",
    thrCount:state.fields?.thrCount??"",activity:state.fields?.activity??"",
  };
}
function updateQueue(){
  const records=loadRecords(),waiting=records.filter(r=>r.syncStatus==="waiting in mock queue").length;
  ui.queueTitle.textContent=waiting?`${waiting} ${waiting===1?"entry":"entries"} waiting`:t("queueTitle");
  ui.queueDescription.textContent=waiting?"Local demo queue only · nothing is sent":t("queueDescription");
}
function deriveMissing(fields){
  return [
    ["centreOpen",fields.centreOpen],["attendance",fields.attendance],["mealServed",fields.mealServed],
    ["thrCount",fields.thrCount],["activity",fields.activity],
  ].filter(([,v])=>v==null).map(([k])=>k);
}
function renderTiles(){
  ui.tiles.replaceChildren();
  const fields=state.fields??normalizedFields(null),missing=deriveMissing(fields);
  ["centreOpen","attendance","mealServed","thrCount","activity"].forEach(key=>{
    const tile=document.createElement("div");tile.className="status-tile "+(missing.includes(key)?"is-missing":"is-captured");
    const title=document.createElement("strong");title.textContent=t(LABELS[key]);
    const status=document.createElement("span");status.textContent=missing.includes(key)?t("missingStatus"):t("capturedStatus");
    tile.append(title,status);ui.tiles.append(tile);
  });
  ui.recordState.textContent=state.phase==="saved"?"MOCK / DEMO":"Review required";
  ui.recordState.classList.add("ready");
}
function validationWarnings(fields){const warnings=[];if(fields.attendance>LIMITS.maxAttendance)warnings.push({type:"outlier",field:"attendance",message:"Attendance is above 40. Confirm this value."});return warnings;}function renderWarnings(){ui.warnings.replaceChildren();for(const item of state.warnings){const row=document.createElement("p");row.className="warning-row";row.textContent=item.message+" Please check it before saving.";ui.warnings.append(row);}}
function renderFields({speakSummary=true}={}){if(state.fields)state.warnings=[...state.warnings.filter(w=>w.type==="unknown-name"),...validationWarnings(state.fields)];
  ui.fields.replaceChildren();const values=fieldValues();
  for(const [key,label] of META){
    const card=document.createElement("label");card.className="field-card";
    const caption=document.createElement("span");caption.className="field-label";caption.textContent=t(label);
    let input;if(key==="activity"){input=document.createElement("select");for(const [value,text] of [["",t("choose")],["Pre-school education",t("preschool")],["Personal hygiene session",t("hygiene")],["No additional activity reported",t("noActivity")]]){const option=document.createElement("option");option.value=value;option.textContent=text;input.append(option);}input.value=values[key]||"";}else{input=document.createElement("input");input.type=["attendance","thrCount","weightKg","heightCm"].includes(key)?"number":"text";input.value=String(values[key]);if(input.type==="number"){input.min="0";input.max=key==="attendance"?"500":key==="thrCount"?"100":key==="heightCm"?"250":"30";input.step=key==="weightKg"?"0.1":"1";}}input.className="field-value";input.dataset.field=key;input.setAttribute("aria-label",t(label));
    input.addEventListener("input",()=>{state.fields=readFields();state.warnings=[...state.warnings.filter(w=>w.type==="unknown-name"),...validationWarnings(state.fields)];renderTiles();renderWarnings();updateConfirm();ui.readBack.textContent=readBack();});input.addEventListener("change",()=>{state.fields=readFields();state.warnings=[...state.warnings.filter(w=>w.type==="unknown-name"),...validationWarnings(state.fields)];renderTiles();renderWarnings();updateConfirm();ui.readBack.textContent=readBack();});
    card.append(caption,input);ui.fields.append(card);
  }
  ui.transcript.textContent=state.transcript;ui.transcriptBox.classList.remove("hidden");
  const englishSummary=toEnglishFieldSummary(state.fields);
  ui.translation.textContent=englishSummary;
  ui.translationBox.classList.toggle("hidden",!englishSummary||speechLanguage()==="en-IN");
  ui.actions.classList.remove("hidden");ui.saved.classList.add("hidden");
  renderWarnings();
  renderTiles();updateConfirm();
  const summary=readBack();ui.readBack.textContent=summary;
  if(speakSummary&&summary&&!speak(summary,speechLanguage()))ui.statusMessage.textContent=t("readBackTextOnly");
}
function safeNumber(value){
  const text=String(value).trim();
  if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(text))return null;
  const n=Number(text);return Number.isFinite(n)&&n>=0&&n<=500?n:null;
}
function readFields(){
  const values={};ui.fields.querySelectorAll("[data-field]").forEach(input=>values[input.dataset.field]=input.value.trim());
  const parseBool=v=>/^(?:yes|served|open|khula)$/i.test(v)?true:/^(?:no|closed|band)$/i.test(v)?false:null;
  const attendance=safeNumber(values.attendance),thrCount=safeNumber(values.thrCount);
  return {
    centreOpen:parseBool(values.centreOpen),attendance:Number.isInteger(attendance)?attendance:null,mealServed:parseBool(values.mealServed),
    thrCount:Number.isInteger(thrCount)?thrCount:null,activity:values.activity||null,growthEntries:[],
  };
}
function updateConfirm(){
  if(!state.fields||state.phase==="saved")return;
  const missing=deriveMissing(state.fields);
  ui.confirm.disabled=missing.length>0;
  ui.confirm.title=missing.length?"Complete the missing fields before saving.":"Save this local mock record";
}
function readBack(){
  const f=state.fields;if(!f)return "";
  const isHindi=speechLanguage()==="hi-IN";
  const items=[];
  if(isHindi){
    if(f.centreOpen!==null)items.push(f.centreOpen?"केंद्र खुला था":"केंद्र बंद था");
    if(f.attendance!==null)items.push(f.attendance+" बच्चे आए");
    if(f.mealServed!==null)items.push(f.mealServed?"गर्म खाना मिला":"गर्म खाना नहीं मिला");
    if(f.thrCount!==null)items.push(f.thrCount+" महिलाओं को टीएचआर मिला");
    if(f.activity)items.push("गतिविधि: "+(HI_ACTIVITIES[f.activity]||f.activity));
    return items.length?"मैंने सुना: "+items.join(", ")+". क्या यह सही है?":"";
  }
  if(f.centreOpen!==null)items.push(f.centreOpen?"centre was open":"centre was closed");
  if(f.attendance!==null)items.push(f.attendance+" children present");
  if(f.mealServed!==null)items.push(f.mealServed?"hot meal served":"no hot meal served");
  if(f.thrCount!==null)items.push(f.thrCount+" women received THR");
  if(f.activity)items.push("activity: "+f.activity);
  return items.length?"I heard: "+items.join(", ")+". Is this right?":"";
}
function promptMissing(){
  const missing=deriveMissing(state.fields);
  if(!missing.length)return false;
  const key=missing[0],langPrompts=PROMPTS[speechLanguage()]||PROMPTS.default;
  const message=langPrompts[key]||"Please complete the missing field.";
  setStatus("One detail is still missing",message);speak(message,speechLanguage());
  const focus=ui.fields.querySelector('[data-field="'+key+'"]');
  focus?.focus();return true;
}
function mergeFields(current,parsed){
  const next=normalizedFields(current),incoming=parsed.fields;
  for(const key of ["centreOpen","attendance","mealServed","thrCount","activity"])if(incoming[key]!==null)next[key]=incoming[key];
  return next;
}
function beginReview(transcript,alternatives=[]){
  const parsed=parseDailyEntry(transcript,alternatives);
  if(!transcript.trim()){
    failedSpeech();return;
  }
  state.phase="review";state.transcript=transcript;state.fields=normalizedFields(parsed.fields);
  state.warnings=parsed.warnings.filter(w=>!['growthEntries','weightKg','heightCm'].includes(w.field));state.correctionArmed=false;state.correctionFailures=0;
  const hasMissing=deriveMissing(state.fields).length>0;
  const recognizedFields=["centreOpen","attendance","mealServed","thrCount","activity"].some(key=>state.fields[key]!==null);
  if(!recognizedFields){
    setStatus("Speech captured, fields need review","Check the transcript above, then fill in the fields below. The speech was captured, but it did not match a supported field yet.");
    renderFields({speakSummary:false});
    ui.fields.querySelector("input,select")?.focus();
    return;
  }
  setStatus("Review the captured fields","Check each value. Missing fields stay unconfirmed until you provide them.");
  renderFields({speakSummary:!hasMissing});
  if(hasMissing)promptMissing();
}
function failedSpeech(){
  state.failures+=1;
  const isHindi=speechLanguage()==="hi-IN";
  const msg=isHindi?"आवाज़ साफ़ नहीं आई, फ़ोन पास रखकर फिर बोलिए।":"Could not hear clearly. Hold the device closer and try again, or type below.";
  setStatus("Could not hear clearly",msg);
  speak(msg,speechLanguage());
  if(state.failures>=2){ui.fallback.open=true;ui.typed.focus();}
}
function handleFinalTranscript(transcript,alternatives=[],confidence=null){
  if(!transcript.trim()){failedSpeech();return;}
  applyTranscriptLanguage(transcript);
  if(Number.isFinite(confidence)&&confidence<0.6){failedSpeech();return;}
  state.failures=0;
  if(state.phase==="review"&&state.correctionArmed){
    const parsed=parseDailyEntry(transcript,alternatives),hasCorrection=["centreOpen","attendance","mealServed","thrCount","activity"].some(key=>parsed.fields[key]!==null);
    if(hasCorrection){state.fields=mergeFields(state.fields,parsed);state.correctionArmed=false;state.transcript+=" · "+transcript;state.warnings=[...state.warnings,...parsed.warnings.filter(w=>!['growthEntries','weightKg','heightCm'].includes(w.field))];setStatus("Correction updated","Review the updated details, then confirm when they are right.");renderFields();return;}
    state.correctionFailures+=1;setStatus("Correction was unclear","Say the corrected detail naturally, for example “Actually, 25 children attended.”");
    if(state.correctionFailures>=3)ui.fallback.open=true;return;
  }
  if(state.phase==="review"){
    if(isConfirmation(transcript)){
      if(promptMissing())return;saveCurrentRecord();return;
    }
    if(isCorrectionIntent(transcript)){
      state.correctionArmed=true;setStatus("What would you like to change?","Say the corrected detail in your own words.");
      speak(speechLanguage()==="hi-IN"?"क्या बदलना है?":"What would you like to change?",speechLanguage());return;
    }
    const parsed=parseDailyEntry(transcript,alternatives);
    state.fields=mergeFields(state.fields,parsed);state.transcript+=" · "+transcript;
    state.warnings=[...state.warnings,...parsed.warnings.filter(w=>!['growthEntries','weightKg','heightCm'].includes(w.field))];
    const hasMissing=deriveMissing(state.fields).length>0;
    renderFields({speakSummary:!hasMissing});
    if(!promptMissing())setStatus("Updated fields · review again","Say “haan” to confirm or “nahi” and then the correction.");
    return;
  }
  beginReview(transcript,alternatives);
}
async function saveCurrentRecord(){
  state.fields=readFields();
  if(promptMissing())return;
  ui.confirm.disabled=true;
  try{
    const cloudEntry=backendUser()&&!state.offline?await saveCloudRecord(state.fields):null;
    const record=cloudEntry?{syncStatus:"saved in signed-in cloud account"}:saveRecord(state.fields,state.offline);
    state.phase="saved";ui.actions.classList.add("hidden");
    ui.saved.textContent=cloudEntry?"Fictional demo entry saved to your signed-in cloud account.":state.offline?"MOCK / DEMO saved on this device in the local queue. Nothing was sent.":"MOCK / DEMO saved in this browser only. Nothing was sent to Poshan Tracker.";
    ui.saved.classList.remove("hidden");ui.recordState.textContent="MOCK / DEMO · SAVED";
    setStatus("Entry saved","Review complete. This demo does not connect to Poshan Tracker.");
    updateQueue();speak(speechLanguage()==="hi-IN"?"दर्ज हो गया। और कुछ?":"Entry saved. Anything else?",speechLanguage());toast(cloudEntry?"Fictional entry saved to your cloud account.":record.syncStatus==="waiting in mock queue"?"Mock record queued on this device.":"Mock record saved on this device.");
    if(cloudEntry)await refreshCloudCount().catch(()=>{ui.cloudStatus.textContent="Entry saved to cloud. The count could not be refreshed.";});
  }catch(error){setStatus("Could not save the entry",error.message||"Check the connection or use local demo mode.");ui.confirm.disabled=false;}
}
async function startRecognition(){
  if(state.isListening||state.isTranscribing)return;
  if(typeof window!=="undefined"&&!window.isSecureContext){
    setStatus("Microphone needs a secure page","Open this app at localhost or its HTTPS address. Browsers block microphone access from file:// pages.");
    ui.fallback.open=true;return;
  }
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){
    setStatus("Microphone recording is unavailable","Open this app in a recent browser on localhost or HTTPS, or use the typed form.");ui.fallback.open=true;return;
  }
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia(microphoneConstraints());}
  catch(error){
    if(error?.name==="OverconstrainedError"){
      try{stream=await navigator.mediaDevices.getUserMedia({audio:true});}
      catch(retryError){const message=microphoneErrorMessage(retryError);setStatus("Microphone could not start",message);ui.fallback.open=true;toast(message);return;}
    }else{
      const message=microphoneErrorMessage(error);setStatus("Microphone could not start",message);ui.fallback.open=true;toast(message);return;
    }
  }
  const operation=++microphoneOperation;
  if("speechSynthesis" in window)window.speechSynthesis.cancel();
  const mimeType=recorderMimeType();
  let recorder;
  try{recorder=mimeType?new MediaRecorder(stream,{mimeType}):new MediaRecorder(stream);}
  catch(error){stream.getTracks().forEach(track=>track.stop());setStatus("Audio recording is unavailable",error.message||"Try a different browser or use the typed form.");ui.fallback.open=true;return;}
  state.mediaStream=stream;state.mediaRecorder=recorder;state.audioChunks=[];state.isListening=true;ui.language.disabled=true;
  recorder.addEventListener("dataavailable",event=>{if(event.data?.size)state.audioChunks.push(event.data);});
  recorder.addEventListener("error",event=>{
    if(state.mediaRecorder!==recorder)return;
    state.isListening=false;state.mediaRecorder=null;state.mediaStream=null;clearTimeout(state.recordingTimer);
    stream.getTracks().forEach(track=>track.stop());ui.language.disabled=false;setStatus("Microphone recording stopped",event.error?.message||"Try again or use the typed form.");ui.fallback.open=true;
  },{once:true});
  recorder.addEventListener("stop",async()=>{
    if(state.mediaRecorder!==recorder){stream.getTracks().forEach(track=>track.stop());return;}
    clearTimeout(state.recordingTimer);stream.getTracks().forEach(track=>track.stop());
    state.isListening=false;state.mediaRecorder=null;state.mediaStream=null;
    const blob=new Blob(state.audioChunks,{type:recorder.mimeType||mimeType||"application/octet-stream"});state.audioChunks=[];
    if(blob.size<1500){ui.language.disabled=false;setStatus("No speech captured","Tap the microphone, speak, then tap it again to transcribe.");return;}
    state.isTranscribing=true;ui.mic.disabled=true;setStatus("Preparing on-device transcription","The first transcription downloads the speech model once. Audio stays on this device.");
    try{
      const audio=await decodeToMono16k(blob);
      if(operation!==microphoneOperation)return;
      if(!hasSpeechEnergy(audio)){setStatus("No speech heard","Speak a little closer to the microphone, then record again.");return;}
      const locale=autoLanguageMode?null:transcriberLanguage(ui.language.value);
      const transcript=await transcribeOnDevice(audio,locale,progress=>{
        if(operation!==microphoneOperation)return;
        if(progress?.status==="progress"&&Number.isFinite(progress.progress))
          ui.statusMessage.textContent="Preparing the speech model: "+Math.round(progress.progress)+"%. This is only needed on first use.";
      });
      if(operation!==microphoneOperation)return;
      if(!transcript){setStatus("No speech heard","Try speaking a little closer to the microphone, then record again.");return;}
      handleFinalTranscript(transcript,[],null);
    }catch(error){
      if(operation!==microphoneOperation)return;
      const message=String(error?.message||"Could not load the on-device speech model.").replace(/https?:\/\/\S+/g,"").slice(0,200);
      setStatus("Could not transcribe this recording",(message||"Check your connection, then try again.")+" Your audio was not sent.");ui.fallback.open=true;toast("On-device transcription could not start.");
    }finally{if(operation===microphoneOperation){state.isTranscribing=false;ui.mic.disabled=false;ui.language.disabled=false;}}
  },{once:true});
  try{
    recorder.start(250);setStatus("Listening…","Speak naturally. Tap the microphone again to stop and transcribe.",true);
    state.recordingTimer=setTimeout(()=>stopMicrophone(true),MAX_RECORDING_SECONDS*1000);
  }catch(error){
    stream.getTracks().forEach(track=>track.stop());state.isListening=false;state.mediaRecorder=null;state.mediaStream=null;
    ui.language.disabled=false;setStatus("Microphone recording could not start",error.message||"Try again or use the typed form.");ui.fallback.open=true;
  }
}
function stopMicrophone(automatic=false){
  clearTimeout(state.recordingTimer);
  if(state.mediaRecorder?.state==="recording"){
    if(automatic)toast("Recording stopped at the 2-minute limit.");
    state.mediaRecorder.stop();
  }
}
function setNetwork(){
  state.offline=!state.offline;ui.network.setAttribute("aria-pressed",String(state.offline));
  ui.network.dataset.offline=String(state.offline);ui.networkLabel.textContent=state.offline?t("offline"):t("online");
  if(!state.offline){markMockQueueSynced();toast("Queue marked synced in this demo; no server was contacted.");}updateQueue();
}
function reset(){
  microphoneOperation++;ui.language.disabled=false;ui.mic.disabled=false;
  if(state.mediaRecorder?.state==="recording")state.mediaRecorder.stop();
  state.mediaStream?.getTracks().forEach(track=>track.stop());clearTimeout(state.recordingTimer);
  clearRecords();state={phase:"idle",transcript:"",fields:null,offline:state.offline,correctionArmed:false,mediaRecorder:null,mediaStream:null,audioChunks:[],recordingTimer:0,isListening:false,isTranscribing:false,failures:0,correctionFailures:0,warnings:[]};
  ui.typed.value="";ui.fields.replaceChildren();ui.transcriptBox.classList.add("hidden");ui.actions.classList.add("hidden");
  ui.saved.classList.add("hidden");ui.warnings.replaceChildren();ui.tiles.replaceChildren();ui.recordState.textContent="Not started";ui.recordState.classList.remove("ready");
  ui.readBack.textContent="";setStatus("Ready when you are","Try the sample sentence below or type a fictional summary.");updateQueue();
}
async function refreshCloudCount(){
  const records=await listCloudRecords();
  ui.cloudStatus.textContent=`Signed in · ${backendUser().email} · ${records.length} cloud demo ${records.length===1?"entry":"entries"}`;
}
async function accountAction(action){
  if(!backendEnabled){ui.cloudStatus.textContent=t("cloudStatus");return;}
  if(!ui.accountForm.reportValidity())return;
  const email=ui.email.value,password=ui.password.value;
  ui.signIn.disabled=true;ui.signUp.disabled=true;
  try{
    const user=action==="signin"?await signIn(email,password):await signUp(email,password);
    if(!user){ui.cloudStatus.textContent="Check your email to finish creating the account, then sign in.";return;}
    ui.password.value="";ui.signIn.classList.add("hidden");ui.signUp.classList.add("hidden");ui.signOut.classList.remove("hidden");
    await refreshCloudCount();
  }catch(error){ui.cloudStatus.textContent=error.message;}
  finally{ui.signIn.disabled=false;ui.signUp.disabled=false;}
}
ui.date.textContent=new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",year:"numeric"}).format(new Date());
ui.mic.addEventListener("click",()=>{if(state.isListening)stopMicrophone();else startRecognition();});
ui.reviewTyped.addEventListener("click",()=>handleFinalTranscript(ui.typed.value));
ui.sample.addEventListener("click",()=>{ui.typed.value=SAMPLE;handleFinalTranscript(SAMPLE);});
ui.confirm.addEventListener("click",saveCurrentRecord);
ui.correct.addEventListener("click",()=>{state.correctionArmed=true;setStatus("What would you like to change?","Say the corrected detail in your own words.");speak(speechLanguage()==="hi-IN"?"क्या बदलना है?":"What would you like to change?",speechLanguage());});
ui.network.addEventListener("click",setNetwork);ui.reset.addEventListener("click",reset);
ui.language.addEventListener("change",()=>{autoLanguageMode=ui.language.value==="auto";activeSpeechLanguage=autoLanguageMode?preferredSpeechLanguage():ui.language.value;setLanguage(activeSpeechLanguage);ui.mic.setAttribute("aria-label",t("mic"));renderFieldsIfReviewing();});
function renderFieldsIfReviewing(){if(state.fields)renderFields();}
ui.signIn.addEventListener("click",()=>accountAction("signin"));ui.signUp.addEventListener("click",()=>accountAction("signup"));
ui.signOut.addEventListener("click",async()=>{await signOut().catch(()=>{});ui.signIn.classList.remove("hidden");ui.signUp.classList.remove("hidden");ui.signOut.classList.add("hidden");ui.cloudStatus.textContent="Signed out. Local demo mode remains available.";});
setLanguage(activeSpeechLanguage);
ui.mic.setAttribute("aria-label",t("mic"));
ui.cloudStatus.textContent=backendEnabled?"Cloud is configured. Sign in to save fictional entries to your account.":t("cloudStatus");
updateQueue();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {}), { once: true });
}
