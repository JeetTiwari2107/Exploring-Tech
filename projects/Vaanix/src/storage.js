const STORAGE_KEY="boliye-demo-records-v2";
const ROSTER=new Set(["Meena","Ravi","Sita","Arjun","Lakshmi","Kiran","Pooja","Imran","Anita","Gopal","Meenu","Deepak"]);
const VALID_KEYS=new Set(["centreOpen","attendance","mealServed","thrCount","activity","growthEntries"]); const ACTIVITIES=new Set(["Pre-school education","Personal hygiene session","No additional activity reported"]);
function validFields(fields){
  if(!fields||typeof fields!=="object"||Object.keys(fields).some(key=>!VALID_KEYS.has(key)))return false;
  if(fields.centreOpen!==null&&typeof fields.centreOpen!=="boolean")return false;
  if(fields.mealServed!==null&&typeof fields.mealServed!=="boolean")return false;
  for(const value of [fields.attendance,fields.thrCount])if(value!==null&&(!Number.isInteger(value)||value<0||value>500))return false;
  if(fields.activity!==null&&!ACTIVITIES.has(fields.activity))return false;
  if(!Array.isArray(fields.growthEntries)||fields.growthEntries.length>12)return false;
  return fields.growthEntries.every(entry=>entry&&ROSTER.has(entry.name)&&
    (entry.weightKg===null||(Number.isFinite(entry.weightKg)&&entry.weightKg>=0&&entry.weightKg<=500))&&
    (entry.heightCm===null||(Number.isFinite(entry.heightCm)&&entry.heightCm>=20&&entry.heightCm<=250)));
}
function validRecords(value){
  return Array.isArray(value)&&value.length<=10&&value.every(record=>record&&record.schemaVersion===2&&
    typeof record.id==="string"&&typeof record.createdAt==="string"&&validFields(record.fields)&&
    ["waiting in mock queue","saved locally in demo","marked synced in demo (no server)"].includes(record.syncStatus));
}
export function loadRecords(){
  try{
    const raw=localStorage.getItem(STORAGE_KEY);if(raw===null)return [];
    const parsed=JSON.parse(raw);if(validRecords(parsed))return parsed;
    localStorage.removeItem(STORAGE_KEY);return [];
  }catch{try{localStorage.removeItem(STORAGE_KEY);}catch{}return [];}
}
export function saveRecord(fields,offline){
  if(!validFields(fields))throw new TypeError("Invalid fictional mock fields.");
  const records=loadRecords(),record={schemaVersion:2,id:crypto.randomUUID(),createdAt:new Date().toISOString(),fields:structuredClone(fields),syncStatus:offline?"waiting in mock queue":"saved locally in demo"};
  records.unshift(record);
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(records.slice(0,10)));}
  catch(error){throw new Error("Browser local storage is unavailable.",{cause:error});}
  return record;
}
export function markMockQueueSynced(){
  const records=loadRecords().map(record=>record.syncStatus==="waiting in mock queue"?{...record,syncStatus:"marked synced in demo (no server)"}:record);
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(records));}catch{}
  return records;
}
export function clearRecords(){try{localStorage.removeItem(STORAGE_KEY);}catch{}}
