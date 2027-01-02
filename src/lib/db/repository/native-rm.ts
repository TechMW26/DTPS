import {randomBytes} from 'node:crypto';
import type {MongoDatabase,DocumentData,DocumentSnapshot} from '@/lib/db/mongo-types';
import {NativeDirectoryError} from './native-client-directory';
import {nativeDates} from './native-plan-editor';
import {hydrateNativeDocument} from '@/lib/storage/native-document';
import {nativeTeamCoversClient} from './native-team';
import {computeClientStatusFromDocs} from '@/lib/status/computeClientStatus';

// Relationship Manager (RM): a health counselor assigns one RM to a client. The RM gets a
// view-only panel with the full journey of their own clients. Nothing here changes the
// client's HC / DT records; the only write is the RM assignment itself (with an audit log).

const ID=/^[a-f0-9]{24}$/i;
const fullName=(row:DocumentData|undefined|null)=>[row?.firstName,row?.lastName].map(v=>String(v||'').trim()).filter(Boolean).join(' ');
const iso=(value:unknown)=>{if(!value)return null;const d=value instanceof Date?value:new Date(value as string);return Number.isNaN(d.getTime())?null:d.toISOString();};
const paidRow=(p:DocumentData)=>p.status==='paid'||p.status==='completed'||p.status==='active'||p.paymentStatus==='paid';
const ROLE_LABEL:Record<string,string>={admin:'Admin',dietitian:'Dietitian',health_counselor:'Health Counselor',rm:'RM',client:'Client'};

async function activeUser(db:MongoDatabase,id:string){
 const doc=await db.collection('users').doc(id).get();
 if(!doc.exists||doc.get('status')!=='active')throw new NativeDirectoryError('Access denied',403);
 return {id,role:String(doc.get('role')||''),name:fullName(doc.data())};
}
async function clientDoc(db:MongoDatabase,clientId:string){
 if(!ID.test(clientId))throw new NativeDirectoryError('Invalid client ID');
 const doc=await db.collection('users').doc(clientId).get();
 if(!doc.exists||doc.get('role')!=='client')throw new NativeDirectoryError('Client not found',404);
 return doc;
}
const isClientHc=(client:DocumentData,hcId:string)=>client.assignedHealthCounselor===hcId||(Array.isArray(client.assignedHealthCounselors)&&client.assignedHealthCounselors.includes(hcId));

/** Who may pick the RM of a client: an admin, or a health counselor of that client. */
async function rmEditor(db:MongoDatabase,actorId:string,clientId:string){
 const actor=await activeUser(db,actorId),client=await clientDoc(db,clientId),data=client.data()||{};
 if(actor.role==='admin'||actor.role==='health_counselor'&&isClientHc(data,actorId))return {actor,client:data};
 throw new NativeDirectoryError('Only the health counselor of this client can assign an RM',403);
}

/** Active RMs to pick from, and the client's current RM. */
export async function nativeRmOptions(db:MongoDatabase,actorId:string,clientId:string){
 const {client}=await rmEditor(db,actorId,clientId);
 const rows=await db.collection('users').where('role','==','rm').where('status','==','active').select('firstName','lastName','email').get();
 const rms=rows.docs.map(d=>({_id:d.id,name:fullName(d.data())||String(d.get('email')||'RM'),email:String(d.get('email')||'')})).sort((a,b)=>a.name.localeCompare(b.name));
 const currentId=typeof client.assignedRm==='string'?client.assignedRm:'';
 let current=rms.find(r=>r._id===currentId)||null;
 if(currentId&&!current){const doc=await db.collection('users').doc(currentId).get();current=doc.exists?{_id:currentId,name:fullName(doc.data())||'RM',email:String(doc.get('email')||'')}:null;}
 return {success:true,rms,current};
}

/** Set (or clear, with null) the RM of a client. */
export async function nativeAssignRm(db:MongoDatabase,actorId:string,clientId:string,input:unknown){
 const rmId=(input as {rmId?:unknown}|null)?.rmId;
 if(!(rmId===null||rmId===''||typeof rmId==='string'&&ID.test(rmId)))throw new NativeDirectoryError('Invalid RM');
 const next=rmId?String(rmId):null;
 const {actor,client}=await rmEditor(db,actorId,clientId);
 if(next){const rm=await db.collection('users').doc(next).get();if(!rm.exists||rm.get('role')!=='rm'||rm.get('status')!=='active')throw new NativeDirectoryError('Selected person is not an active RM');}
 const before=typeof client.assignedRm==='string'?client.assignedRm:null;
 if(before===next)return {success:true,changed:false,rmId:next};
 const now=new Date(),eventId=randomBytes(12).toString('hex'),ref=db.collection('users').doc(clientId);
 await db.runTransaction(async tx=>{
  const fresh=await tx.get(ref);
  if(!fresh.exists||fresh.get('role')!=='client')throw new NativeDirectoryError('Client not found',404);
  tx.update(ref,{assignedRm:next,rmAssignedAt:next?now:null,rmAssignedBy:next?actorId:null,updatedAt:now});
  tx.create(db.collection('activitylogs').doc(eventId),{_id:eventId,userId:actorId,userRole:actor.role,action:next?'Assigned RM':'Removed RM',actionType:'assign',category:'rm_assignment',targetUserId:clientId,description:next?'RM assigned':'RM removed',before:{assignedRm:before},after:{assignedRm:next},createdAt:now,updatedAt:now});
 });
 return {success:true,changed:true,rmId:next};
}

async function rmViewer(db:MongoDatabase,actorId:string){
 const actor=await activeUser(db,actorId);
 if(actor.role!=='rm'&&actor.role!=='admin')throw new NativeDirectoryError('RM access required',403);
 return actor;
}

async function names(db:MongoDatabase,ids:Iterable<unknown>){
 const list=[...new Set([...ids].filter((v):v is string=>typeof v==='string'&&ID.test(v)))],map=new Map<string,{name:string;role:string}>();
 for(let i=0;i<list.length;i+=100){
  const docs=await db.getAll(...list.slice(i,i+100).map(id=>db.collection('users').doc(id)),{fieldMask:['firstName','lastName','role','email']});
  for(const d of docs)if(d.exists)map.set(d.id,{name:fullName(d.data())||String(d.get('email')||'Unknown'),role:String(d.get('role')||'')});
 }
 return map;
}

async function paymentsFor(db:MongoDatabase,ids:string[],fields:string[]){
 const out=new Map<string,DocumentData[]>();
 for(let i=0;i<ids.length;i+=200){
  if(!ids.slice(i,i+200).length)continue;
  const rows=await db.collection('unifiedpayments').where('client','in',ids.slice(i,i+200)).select(...fields).get();
  for(const doc of rows.docs){const row={...nativeDates(doc.data()||{}),_id:doc.id},client=String(row.client||'');const list=out.get(client)||[];list.push(row);out.set(client,list);}
 }
 return out;
}

const PAY_FIELDS=['client','planName','planCategory','durationLabel','durationDays','status','paymentStatus','paidAt','createdAt','expectedStartDate','expectedEndDate','startDate','endDate','finalAmount','amount'];
const CLIENT_FIELDS=['firstName','lastName','clientId','dtps_id','phone','createdAt','assignedDietitian','assignedDietitians','assignedHealthCounselor','assignedRm','rmAssignedAt','holdStatus'];

/** Current plan = the paid purchase with the latest end date (same rule as the client status). */
function currentPlan(payments:DocumentData[]){
 let best:DocumentData|null=null;
 for(const p of payments.filter(paidRow)){const end=iso(p.expectedEndDate??p.endDate)||'',bestEnd=best?iso(best.expectedEndDate??best.endDate)||'':'';if(!best||end>bestEnd)best=p;}
 return best?{name:String(best.planName||'Plan'),start:iso(best.expectedStartDate??best.startDate??best.paidAt),end:iso(best.expectedEndDate??best.endDate)}:null;
}

/** The RM's own clients (an admin sees every client that has an RM, or one RM's clients with ?rmId=). */
export async function nativeRmClients(db:MongoDatabase,actorId:string,params:URLSearchParams){
 const actor=await rmViewer(db,actorId);
 let docs:DocumentSnapshot[];
 if(actor.role==='rm')docs=(await db.collection('users').where('role','==','client').where('assignedRm','==',actorId).select(...CLIENT_FIELDS).get()).docs;
 else{
  const rmId=params.get('rmId');
  if(rmId&&!ID.test(rmId))throw new NativeDirectoryError('Invalid RM');
  const rows=await db.collection('users').where('role','==','client').select(...CLIENT_FIELDS).get();
  docs=rows.docs.filter(d=>rmId?d.get('assignedRm')===rmId:typeof d.get('assignedRm')==='string'&&d.get('assignedRm'));
 }
 const ids=docs.map(d=>d.id),payments=await paymentsFor(db,ids,PAY_FIELDS);
 const people=await names(db,docs.flatMap(d=>[d.get('assignedDietitian'),d.get('assignedHealthCounselor'),d.get('assignedRm')]));
 const clients=docs.map(doc=>{
  const row=nativeDates(doc.data()||{}),pays=payments.get(doc.id)||[],plan=currentPlan(pays);
  return {
   _id:doc.id,name:fullName(row)||'Unnamed client',code:String(row.clientId||row.dtps_id||''),phone:String(row.phone||''),
   status:computeClientStatusFromDocs(pays,!!row.holdStatus?.isOnHold) as string,
   plan,enrolledAt:iso(row.createdAt),rmAssignedAt:iso(row.rmAssignedAt),
   dietitian:people.get(row.assignedDietitian)?.name||null,healthCounselor:people.get(row.assignedHealthCounselor)?.name||null,
   rm:people.get(row.assignedRm)?.name||null,
  };
 }).sort((a,b)=>a.name.localeCompare(b.name));
 return {success:true,clients};
}

export type JourneyKind='enrolled'|'assignment'|'rm'|'plan'|'payment'|'hold'|'status'|'note'|'followup'|'activity';
export interface JourneyEvent{at:string;kind:JourneyKind;title:string;detail?:string;by?:{name:string;role:string}|null}

const diffPeople=(label:string,before:unknown,after:unknown,name:(id:unknown)=>string)=>{
 const b=typeof before==='string'&&before?before:'',a=typeof after==='string'&&after?after:'';
 if(b===a)return null;
 if(!b)return `${label}: ${name(a)}`;
 if(!a)return `${label} removed (was ${name(b)})`;
 return `${label}: ${name(b)} -> ${name(a)}`;
};
const diffList=(label:string,before:unknown,after:unknown,name:(id:unknown)=>string)=>{
 const b=new Set(Array.isArray(before)?before.filter((v):v is string=>typeof v==='string'):[]),a=new Set(Array.isArray(after)?after.filter((v):v is string=>typeof v==='string'):[]);
 const added=[...a].filter(v=>!b.has(v)),removed=[...b].filter(v=>!a.has(v)),parts:string[]=[];
 if(added.length)parts.push(`${label} added: ${added.map(name).join(', ')}`);
 if(removed.length)parts.push(`${label} removed: ${removed.map(name).join(', ')}`);
 return parts.length?parts.join('; '):null;
};

// Older records keep some lists as a map ({0:..,1:..}) or a single id instead of an array.
const list=(v:unknown):any[]=>Array.isArray(v)?v:typeof v==='string'?[v]:v&&typeof v==='object'&&!(v instanceof Date)?Object.values(v):[];

/** Full journey of one client for their RM (or an admin). View only. */
export async function nativeRmJourney(db:MongoDatabase,actorId:string,clientId:string){
 const actor=await activeUser(db,actorId);
 const doc=await clientDoc(db,clientId),client=nativeDates(await hydrateNativeDocument(doc.data()||{}));
 if(actor.role==='rm'){if(client.assignedRm!==actorId)throw new NativeDirectoryError('This client is not assigned to you',403);}
 // Team leaders, heads and training see the journey of their team's clients (view only).
 else if(actor.role!=='admin'&&!(await nativeTeamCoversClient(db,actorId,client)))throw new NativeDirectoryError('RM access required',403);

 const [outbox,logs,plans,histories,notes,tasks,payments]=await Promise.all([
  db.collection('_nativeOutbox').where('clientId','==',clientId).where('type','==','assignment-changed').get(),
  db.collection('activitylogs').where('targetUserId','==',clientId).get(),
  db.collection('clientmealplans').where('clientId','==',clientId).select('name','status','startDate','endDate','createdAt','updatedAt','dietitianId','firstPublishedAt','lastPublishedAt','republishCount','isDeleted','deletedAt','deletedBy','deletionReason','isExtendedPlan','freezedDays','totalFreezeCount','lifecycleAudit','phaseNumber','duration').get(),
  db.collection('histories').where('userId','==',clientId).get(),
  db.collection('clientnotes').where('client','==',clientId).get(),
  db.collection('tasks').where('client','==',clientId).get(),
  paymentsFor(db,[clientId],[...PAY_FIELDS,'dietitian']),
 ]);
 const rows=(snap:{docs:DocumentSnapshot[]})=>snap.docs.map(d=>({...nativeDates(d.data()||{}),_id:d.id}) as DocumentData);
 const changes=rows(outbox),activity=rows(logs),planRows=rows(plans),historyRows=rows(histories),noteRows=await Promise.all(rows(notes).map(n=>hydrateNativeDocument(n))),taskRows=rows(tasks),payRows=(payments.get(clientId)||[]);
 const ids=new Set<unknown>([client.assignedDietitian,...list(client.assignedDietitians),client.assignedHealthCounselor,...list(client.assignedHealthCounselors),client.assignedRm,client.rmAssignedBy,client.createdBy?.userId]);
 for(const c of changes){ids.add(c.actorId);for(const side of [c.before,c.after])for(const k of ['assignedDietitian','assignedHealthCounselor'])ids.add(side?.[k]);for(const side of [c.before,c.after])for(const k of ['assignedDietitians','assignedHealthCounselors'])for(const v of list(side?.[k]))ids.add(v);}
 for(const a of activity){ids.add(a.userId);ids.add(a.before?.assignedRm);ids.add(a.after?.assignedRm);}
 for(const p of planRows){ids.add(p.dietitianId);ids.add(p.deletedBy);for(const e of list(p.lifecycleAudit))ids.add(e?.by);}
 for(const n of noteRows)ids.add(n.createdBy);
 for(const t of taskRows){ids.add(t.createdBy);ids.add(t.dietitian);ids.add(t.assignedBy);}
 for(const e of nativeDates(list(client.holdStatusHistory)))ids.add(e?.performedBy);
 const people=await names(db,ids);
 const name=(id:unknown)=>people.get(String(id||''))?.name||'Unknown';
 const by=(id:unknown,fallbackName?:unknown,fallbackRole?:unknown)=>{const p=people.get(String(id||''));if(p)return {name:p.name,role:ROLE_LABEL[p.role]||p.role};return fallbackName?{name:String(fallbackName),role:ROLE_LABEL[String(fallbackRole||'')]||String(fallbackRole||'')}:null;};
 const events:JourneyEvent[]=[];
 const push=(at:unknown,kind:JourneyKind,title:string,detail?:string|null,who?:JourneyEvent['by'])=>{const when=iso(at);if(when)events.push({at:when,kind,title,...(detail?{detail}:{}),by:who||null});};

 // Enrolment.
 const source=[client.source,client.referralSource].map(v=>String(v||'').trim()).filter(Boolean).join(' / ');
 push(client.createdAt,'enrolled','Client enrolled',source?`Source: ${source}`:'Source not recorded',by(client.createdBy?.userId));

 // HC / DT assignment and transfers (every change, with who did it).
 const transfers:Array<{at:string;by:string;change:string}>=[];
 for(const c of changes){
  const b=c.before||{},a=c.after||{},parts=[
   Object.hasOwn(a,'assignedHealthCounselor')?diffPeople('Health counselor',b.assignedHealthCounselor,a.assignedHealthCounselor,name):null,
   Object.hasOwn(a,'assignedHealthCounselors')?diffList('Secondary health counselor',b.assignedHealthCounselors,a.assignedHealthCounselors,name):null,
   Object.hasOwn(a,'assignedDietitian')?diffPeople('Primary dietitian',b.assignedDietitian,a.assignedDietitian,name):null,
   Object.hasOwn(a,'assignedDietitians')?diffList('Secondary dietitian',b.assignedDietitians,a.assignedDietitians,name):null,
  ].filter(Boolean) as string[];
  if(!parts.length)continue;
  const who=by(c.actorId);
  // Someone replaced or removed = a transfer; only new people added = a first assignment.
  push(c.createdAt,'assignment',parts.some(p=>p.includes(' -> ')||p.includes('removed'))?'Client transferred / team changed':'Team assigned',parts.join('\n'),who);
  const at=iso(c.createdAt);if(at)transfers.push({at,by:who?`${who.name} (${who.role})`:'Unknown',change:parts.join('; ')});
 }
 for(const a of activity){
  if(a.category==='rm_assignment')push(a.createdAt,'rm',a.after?.assignedRm?'RM assigned':'RM removed',diffPeople('RM',a.before?.assignedRm,a.after?.assignedRm,name),by(a.userId));
 }

 // Plans: created, published, modified, deleted, extended, frozen.
 const planList=planRows.sort((x,y)=>(iso(x.createdAt)||'').localeCompare(iso(y.createdAt)||'')).map(p=>{
  const label=String(p.name||'Diet plan');
  push(p.createdAt,'plan',`Diet plan created: ${label}`,[p.isExtendedPlan?'Extension plan':'',p.startDate?`${iso(p.startDate)?.slice(0,10)} to ${iso(p.endDate)?.slice(0,10)}`:''].filter(Boolean).join(' \u00b7 '),by(p.dietitianId));
  for(const e of list(p.lifecycleAudit)){
   const action=String(e?.action||'');
   if(action==='publish'||action==='republish')push(e.at,'plan',`${action==='publish'?'Plan published':'Plan republished'}: ${label}`,null,by(e.by));
   else if(action==='status_change')push(e.at,'plan',`Plan status changed: ${label}`,`${e.fromStatus||'?'} -> ${e.toStatus||'?'}${e.reason?` (${e.reason})`:''}`,by(e.by));
   else if(action==='soft_delete')push(e.at,'plan',`Plan deleted: ${label}`,e.reason||null,by(e.by));
  }
  if(!list(p.lifecycleAudit).some((e:DocumentData)=>e?.action==='publish')&&p.firstPublishedAt)push(p.firstPublishedAt,'plan',`Plan published: ${label}`,null,by(p.dietitianId));
  if(p.isDeleted&&!list(p.lifecycleAudit).some((e:DocumentData)=>e?.action==='soft_delete'))push(p.deletedAt||p.updatedAt,'plan',`Plan deleted: ${label}`,p.deletionReason||null,by(p.deletedBy));
  return {_id:p._id,name:label,status:p.isDeleted?'deleted':String(p.status||''),phase:p.phaseNumber||null,start:iso(p.startDate),end:iso(p.endDate),createdAt:iso(p.createdAt),firstPublishedAt:iso(p.firstPublishedAt),lastPublishedAt:iso(p.lastPublishedAt),republishCount:Number(p.republishCount||0),updatedAt:iso(p.updatedAt),isExtendedPlan:!!p.isExtendedPlan,frozenDays:Number(p.freezedDays||0),freezeCount:Number(p.totalFreezeCount||0),deletedAt:iso(p.deletedAt),deletionReason:p.deletionReason||null,dietitian:p.dietitianId?name(p.dietitianId):null};
 });
 for(const h of historyRows){
  if(!['plan','diet','assignment','payment'].includes(String(h.category))||['view','download'].includes(String(h.action)))continue;
  push(h.createdAt,h.category==='payment'?'payment':h.category==='assignment'?'assignment':'plan',String(h.description||'Update'),null,by(h.performedBy?.userId,h.performedBy?.name,h.performedBy?.role));
 }

 // Payments (paid purchases only).
 const purchases=payRows.filter(paidRow).sort((x,y)=>(iso(x.paidAt??x.createdAt)||'').localeCompare(iso(y.paidAt??y.createdAt)||'')).map((p,i)=>{
  push(p.paidAt??p.createdAt,'payment',`${i===0?'Plan purchased':'Plan renewed'}: ${p.planName||'Plan'}`,[p.durationLabel,p.expectedEndDate??p.endDate?`till ${iso(p.expectedEndDate??p.endDate)?.slice(0,10)}`:''].filter(Boolean).join(' \u00b7 '),null);
  return {_id:p._id,plan:String(p.planName||'Plan'),category:String(p.planCategory||''),duration:String(p.durationLabel||''),paidAt:iso(p.paidAt??p.createdAt),start:iso(p.expectedStartDate??p.startDate),end:iso(p.expectedEndDate??p.endDate),amount:Number(p.finalAmount??p.amount??0)||0,renewal:i>0};
 });

 // Hold / freeze and status changes.
 for(const e of nativeDates(list(client.holdStatusHistory)))push(e?.timestamp,'hold',e?.action==='hold'?'Plan put on hold':'Plan resumed',[e?.reason?`Reason: ${e.reason}`:'',e?.holdDurationMs?`Held for ${Math.round(Number(e.holdDurationMs)/86400000)} day(s)`:''].filter(Boolean).join(' \u00b7 ')||null,by(e?.performedBy,e?.performedByName,e?.performedByRole));
 for(const e of nativeDates(list(client.clientStatusHistory)))if(e?.newStatus&&e?.previousStatus!==e?.newStatus)push(e.timestamp,'status',`Status: ${e.previousStatus||'new'} -> ${e.newStatus}`,e.trigger&&e.trigger!=='auto'?String(e.trigger):null,null);

 // Notes and follow-ups.
 const noteList=noteRows.map(n=>{push(n.createdAt,'note',`Note added${n.topicType?` (${n.topicType})`:''}`,String(n.content||'').slice(0,280),by(n.createdBy));return {_id:n._id,topic:String(n.topicType||'General'),content:String(n.content||''),createdAt:iso(n.createdAt),by:by(n.createdBy)};}).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
 const followUps=taskRows.map(t=>{const who=by(t.createdBy||t.assignedBy||t.dietitian);push(t.createdAt||t.startDate,'followup',`Follow-up: ${t.title||t.taskType||'Task'}`,[t.taskType,t.status?`Status: ${t.status}`:''].filter(Boolean).join(' \u00b7 '),who);return {_id:t._id,title:String(t.title||t.taskType||'Task'),type:String(t.taskType||''),status:String(t.status||''),date:iso(t.startDate),createdAt:iso(t.createdAt),by:who};}).sort((a,b)=>(b.date||'').localeCompare(a.date||''));

 events.sort((a,b)=>b.at.localeCompare(a.at));
 const firstHc=changes.sort((x,y)=>(iso(x.createdAt)||'').localeCompare(iso(y.createdAt)||'')).map(c=>c.before?.assignedHealthCounselor||c.after?.assignedHealthCounselor).find(Boolean)||client.assignedHealthCounselor||null;
 const firstDt=changes.find(c=>c.after?.assignedDietitian&&!c.before?.assignedDietitian);
 const status=computeClientStatusFromDocs(payRows,!!client.holdStatus?.isOnHold) as string;
 return {
  success:true,
  client:{
   _id:clientId,name:fullName(client)||'Unnamed client',code:String(client.clientId||client.dtps_id||''),phone:String(client.phone||''),email:String(client.email||''),
   status,enrolledAt:iso(client.createdAt),source:source||null,onHold:!!client.holdStatus?.isOnHold,currentPlan:currentPlan(payRows),
  },
  team:{
   originalHealthCounselor:firstHc?name(firstHc):null,
   healthCounselor:client.assignedHealthCounselor?name(client.assignedHealthCounselor):null,
   secondaryHealthCounselors:list(client.assignedHealthCounselors).map(name),
   dietitian:client.assignedDietitian?name(client.assignedDietitian):null,
   secondaryDietitians:list(client.assignedDietitians).filter((v:unknown)=>v!==client.assignedDietitian).map(name),
   dietitianAssignedAt:firstDt?iso(firstDt.createdAt):null,
   rm:client.assignedRm?name(client.assignedRm):null,rmAssignedAt:iso(client.rmAssignedAt),
  },
  events,plans:planList.reverse(),purchases:purchases.reverse(),notes:noteList,followUps,transfers:transfers.sort((a,b)=>b.at.localeCompare(a.at)),
 };
}

const APPT_FIELDS=['client','dietitian','healthCounselor','scheduledAt','duration','status','type','createdAt'];
/** RM, view only: appointments of the clients assigned to this RM, from 30 days ago to 60 days ahead.
 * Read only: nothing is booked, changed or marked. */
export async function nativeRmAppointments(db:MongoDatabase,actorId:string,now=new Date()){
 const actor=await activeUser(db,actorId);
 if(actor.role!=='rm')throw new NativeDirectoryError('RM access required',403);
 const clients=(await db.collection('users').where('role','==','client').where('assignedRm','==',actorId).select('firstName','lastName','clientId','dtps_id').get()).docs;
 const start=new Date(now.getTime()-30*86400000),end=new Date(now.getTime()+60*86400000);
 const rows:DocumentData[]=[];
 const ids=clients.map(d=>d.id);
 for(let i=0;i<ids.length;i+=30){
  const page=await db.collection('appointments').where('client','in',ids.slice(i,i+30)).where('scheduledAt','>=',start).where('scheduledAt','<=',end).select(...APPT_FIELDS).get();
  for(const doc of page.docs)rows.push({_id:doc.id,...nativeDates(doc.data()||{})});
 }
 const people=await names(db,rows.flatMap(r=>[r.dietitian,r.healthCounselor]));
 const clientOf=new Map(clients.map(d=>[d.id,{name:fullName(d.data())||'Unnamed client',code:String(d.get('clientId')||d.get('dtps_id')||'')}]));
 const appointments=rows.map(r=>({
  _id:String(r._id),scheduledAt:iso(r.scheduledAt),duration:Number(r.duration)||null,status:String(r.status||''),type:String(r.type||''),
  client:{_id:String(r.client),...(clientOf.get(String(r.client))||{name:'Client',code:''})},
  dietitian:people.get(r.dietitian)?.name||null,healthCounselor:people.get(r.healthCounselor)?.name||null,
 })).filter(a=>a.scheduledAt).sort((a,b)=>String(a.scheduledAt).localeCompare(String(b.scheduledAt)));
 return {success:true,from:start.toISOString(),to:end.toISOString(),appointments};
}
