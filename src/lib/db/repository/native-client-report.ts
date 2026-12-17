import {Filter,type MongoDatabase,type DocumentData} from '@/lib/db/mongo-types';
import {NativeDirectoryError} from './native-client-directory';
import {nativeDates} from './native-plan-editor';
import {computeClientStatusFromDocs} from '@/lib/status/computeClientStatus';

// Admin "Client Status Report": how many clients each dietitian has, split by client status,
// plan and plan duration. Read-only: it never writes to the database.
export const NO_PLAN='No Plan Purchased, Only Registered.';
export const NO_DURATION='No plan';
export type ReportBasis='joined'|'plan';
/** role: whether the client is counted under this dietitian as their primary or a secondary dietitian. */
export interface ClientReportRow{dt:string;role:'primary'|'secondary';plan:string;status:string;duration:string;count:number}
export interface ClientReportDietitian{id:string;name:string;status:'active'|'inactive'}

const DAY=/^\d{4}-\d{2}-\d{2}$/;
const asDate=(value:unknown):Date|null=>{
 if(!value)return null;
 const date=value instanceof Date?value:typeof (value as {toDate?:()=>Date}).toDate==='function'?(value as {toDate:()=>Date}).toDate():new Date(value as string);
 return Number.isNaN(date.getTime())?null:date;
};
const fullName=(row:DocumentData|undefined)=>[row?.firstName,row?.lastName].map(v=>String(v||'').trim()).filter(Boolean).join(' ');
/** Same rule the client status uses for a purchase that went through. */
const isPurchased=(row:DocumentData)=>['paid','completed','active'].includes(String(row.status||''))||row.paymentStatus==='paid';
const isDead=(row:DocumentData)=>['cancelled','canceled','failed','refunded','expired'].includes(String(row.status||'').toLowerCase());
const titleCase=(value:string)=>value.replace(/\s+/g,' ').trim().replace(/\b([a-z])/g,(m)=>m.toUpperCase());

/** "1 Month", "10 Days"... from the saved label, or from the number of days when no label was saved.
 * Labels are tidied so "1 Months" and "1 month" both become "1 Month", and "9 Month" becomes "9 Months". */
export function durationLabelOf(label:unknown,days:unknown){
 const text=String(label||'').trim();
 const m=/^(\d+)\s*(day|week|month|year)s?$/i.exec(text);
 if(m){const n=Number(m[1]),unit=m[2].toLowerCase();return `${n} ${unit[0].toUpperCase()}${unit.slice(1)}${n===1?'':'s'}`;}
 if(text)return titleCase(text.toLowerCase());
 const n=Number(days);
 if(!Number.isFinite(n)||n<=0)return 'Unknown duration';
 if(n%30===0)return `${n/30} Month${n===30?'':'s'}`;
 return `${n} Day${n===1?'':'s'}`;
}
/** IST day bounds, so "1 Sep to 30 Nov" means the whole of those days in India. */
export function istRange(from?:string|null,to?:string|null){
 if(from&&!DAY.test(from))throw new NativeDirectoryError('Invalid from date');
 if(to&&!DAY.test(to))throw new NativeDirectoryError('Invalid to date');
 const start=from?new Date(`${from}T00:00:00+05:30`):null,end=to?new Date(`${to}T23:59:59.999+05:30`):null;
 if(start&&end&&start>end)throw new NativeDirectoryError('From date must be before To date');
 return {start,end};
}

async function requireAdmin(db:MongoDatabase,actorId:string){
 const actor=await db.collection('users').doc(actorId).get();
 if(!actor.exists||actor.get('role')!=='admin'||actor.get('status')!=='active')throw new NativeDirectoryError('Admin access required',403);
}

const CLIENT_FIELDS=['assignedDietitian','assignedDietitians','clientStatus','holdStatus','createdAt'] as const;
const PAYMENT_FIELDS=['client','planName','durationLabel','durationDays','status','paymentStatus','paidAt','createdAt','expectedEndDate','endDate'] as const;
type Doc={id:string;data():DocumentData|undefined};

/** Shared counting rule for every report: each client once under their primary dietitian, and once under
 * each secondary dietitian (marked as secondary), with their latest purchased plan (or their latest pending
 * plan link when nothing is purchased yet). onlyDt limits the rows to one dietitian. */
function countClients(clientDocs:Doc[],paymentDocs:Doc[],params:URLSearchParams,onlyDt?:string){
 const basis:ReportBasis=params.get('basis')==='plan'?'plan':'joined';
 const {start,end}=istRange(params.get('from'),params.get('to'));
 // Latest purchased plan per client, and latest still-open plan link as a fallback.
 const bought=new Map<string,{row:DocumentData;at:number}>(),pending=new Map<string,{row:DocumentData;at:number}>();
 const paymentsOf=new Map<string,DocumentData[]>();
 for(const doc of paymentDocs){
  const row=doc.data()||{},client=String(row.client||'');
  if(client){const list=paymentsOf.get(client)||[];list.push(nativeDates(row));paymentsOf.set(client,list);}
  if(!client||!String(row.planName||'').trim())continue;
  const at=(asDate(row.paidAt)??asDate(row.createdAt))?.getTime()??0;
  const target=isPurchased(row)?bought:isDead(row)?null:pending;
  if(!target)continue;
  const seen=target.get(client);
  if(!seen||at>seen.at)target.set(client,{row,at});
 }
 const counts=new Map<string,ClientReportRow>();
 let total=0;
 for(const doc of clientDocs){
  const row=doc.data()||{},plan=bought.get(doc.id)??pending.get(doc.id);
  const when=basis==='plan'&&plan&&plan.at?new Date(plan.at):asDate(row.createdAt);
  if((start||end)&&!when)continue;
  if(start&&when!<start)continue;
  if(end&&when!>end)continue;
  const base={
   plan:plan?String(plan.row.planName).replace(/\s+/g,' ').trim():NO_PLAN,
   // Same live status as the All Clients page and client profiles: from payments, end dates and hold.
   status:computeClientStatusFromDocs(paymentsOf.get(doc.id)||[],!!row.holdStatus?.isOnHold) as string,
   duration:plan?durationLabelOf(plan.row.durationLabel,plan.row.durationDays):NO_DURATION,
  };
  const primary=String(row.assignedDietitian||'');
  const secondary=[...new Set((Array.isArray(row.assignedDietitians)?row.assignedDietitians:[]).map(String))].filter(id=>id&&id!==primary);
  const places:Array<{dt:string;role:'primary'|'secondary'}>=[{dt:primary,role:'primary'},...secondary.map(dt=>({dt,role:'secondary' as const}))];
  for(const place of places){
   if(onlyDt&&place.dt!==onlyDt)continue;
   const key=`${place.dt}\u0000${place.role}\u0000${base.plan}\u0000${base.status}\u0000${base.duration}`;
   const hit=counts.get(key);
   if(hit)hit.count++;else counts.set(key,{...place,...base,count:1});
  }
  total++;
 }
 return {generatedAt:new Date().toISOString(),basis,from:params.get('from')||null,to:params.get('to')||null,totalClients:total,rows:[...counts.values()]};
}

/** Admin: counts per dietitian x plan x client status x duration, for every client. */
export async function nativeClientReport(db:MongoDatabase,actorId:string,params:URLSearchParams){
 await requireAdmin(db,actorId);
 istRange(params.get('from'),params.get('to'));
 const [clientRows,dietitianRows,paymentRows]=await Promise.all([
  db.collection('users').where('role','==','client').select(...CLIENT_FIELDS).get(),
  db.collection('users').where('role','==','dietitian').select('firstName','lastName','email','status').get(),
  db.collection('unifiedpayments').select(...PAYMENT_FIELDS).get(),
 ]);
 const dietitians:ClientReportDietitian[]=dietitianRows.docs.map(doc=>({id:doc.id,name:fullName(doc.data())||String(doc.get('email')||'Unnamed'),status:doc.get('status')==='active'?'active' as const:'inactive' as const})).sort((a,b)=>a.name.localeCompare(b.name));
 const out=countClients(clientRows.docs,paymentRows.docs,params);
 return {generatedAt:out.generatedAt,basis:out.basis,from:out.from,to:out.to,totalClients:out.totalClients,dietitians,rows:out.rows};
}

/** Dietitian: the same report, limited to the clients where they are the primary or a secondary dietitian. */
export async function nativeDietitianClientReport(db:MongoDatabase,actorId:string,params:URLSearchParams){
 const actor=await db.collection('users').doc(actorId).get();
 if(!actor.exists||actor.get('role')!=='dietitian'||actor.get('status')!=='active')throw new NativeDirectoryError('Dietitian access required',403);
 istRange(params.get('from'),params.get('to'));
 const clientRows=await db.collection('users').where('role','==','client').where(Filter.or(Filter.where('assignedDietitian','==',actorId),Filter.where('assignedDietitians','array-contains',actorId))).select(...CLIENT_FIELDS).get();
 const ids=clientRows.docs.map(doc=>doc.id),paymentDocs:Doc[]=[];
 for(let i=0;i<ids.length;i+=200){
  const rows=await db.collection('unifiedpayments').where('client','in',ids.slice(i,i+200)).select(...PAYMENT_FIELDS).get();
  paymentDocs.push(...rows.docs);
 }
 const me:ClientReportDietitian={id:actorId,name:fullName(actor.data())||String(actor.get('email')||'You'),status:'active'};
 const out=countClients(clientRows.docs,paymentDocs,params,actorId);
 return {generatedAt:out.generatedAt,basis:out.basis,from:out.from,to:out.to,totalClients:out.totalClients,dietitians:[me],rows:out.rows};
}
