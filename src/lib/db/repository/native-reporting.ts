import {type MongoDatabase,type DocumentData} from '@/lib/db/mongo-types';
import {NativeDirectoryError} from './native-client-directory';
import {nativeDates} from './native-plan-editor';
import {computeClientStatusFromDocs} from '@/lib/status/computeClientStatus';
import {durationLabelOf} from './native-client-report';
import type {ClientStatusKey,ReportClient,ReportDataset,ReportPurchase} from '@/lib/reports/reporting';

// Reporting dashboard data: one compact row per client with their successful purchases.
// Read-only. Status is worked out exactly like the All Clients page.
const CLIENT_FIELDS=['firstName','lastName','clientId','dtps_id','phone','createdAt','assignedDietitian','assignedDietitians','assignedHealthCounselor','holdStatus'] as const;
const PAYMENT_FIELDS=['client','planName','planCategory','durationLabel','durationDays','status','paymentStatus','paidAt','createdAt','expectedStartDate','expectedEndDate','startDate','endDate','finalAmount','amount'] as const;
const iso=(value:unknown)=>{if(!value)return null;const date=value instanceof Date?value:new Date(value as string);return Number.isNaN(date.getTime())?null:date.toISOString();};
const fullName=(row:DocumentData|undefined)=>[row?.firstName,row?.lastName].map(v=>String(v||'').trim()).filter(Boolean).join(' ');
const paid=(p:DocumentData)=>p.status==='paid'||p.status==='completed'||p.status==='active'||p.paymentStatus==='paid';

export function reportClientOf(id:string,row:DocumentData,payments:DocumentData[]):ReportClient{
 const purchases:ReportPurchase[]=payments.filter(paid).map(p=>({
  at:iso(p.paidAt)??iso(p.createdAt),
  start:iso(p.expectedStartDate)??iso(p.startDate),
  end:iso(p.expectedEndDate??p.endDate),
  amount:Number(p.finalAmount??p.amount??0)||0,
  plan:String(p.planName||'').replace(/\s+/g,' ').trim()||'Plan',
  category:String(p.planCategory||'').trim()||'Other',
  duration:p.durationLabel||p.durationDays?durationLabelOf(p.durationLabel,p.durationDays):'',
 })).sort((a,b)=>(a.at||'').localeCompare(b.at||''));
 return {
  id,name:fullName(row)||'Unnamed client',code:String(row.clientId||row.dtps_id||''),phone:String(row.phone||''),
  dt:String(row.assignedDietitian||''),dts:(Array.isArray(row.assignedDietitians)?row.assignedDietitians:[]).map(String),hc:String(row.assignedHealthCounselor||''),
  status:computeClientStatusFromDocs(payments,!!row.holdStatus?.isOnHold) as ClientStatusKey,
  enrolledAt:iso(row.createdAt),purchases,
 };
}

export async function nativeReportingDataset(db:MongoDatabase,actorId:string):Promise<ReportDataset>{
 const actor=await db.collection('users').doc(actorId).get();
 if(!actor.exists||actor.get('role')!=='admin'||actor.get('status')!=='active')throw new NativeDirectoryError('Admin access required',403);
 const [clients,staff,payments]=await Promise.all([
  db.collection('users').where('role','==','client').select(...CLIENT_FIELDS).get(),
  db.collection('users').where('role','in',['dietitian','health_counselor']).select('firstName','lastName','email','role').get(),
  db.collection('unifiedpayments').select(...PAYMENT_FIELDS).get(),
 ]);
 const byClient=new Map<string,DocumentData[]>();
 for(const doc of payments.docs){const row=nativeDates(doc.data()||{}),client=String(row.client||'');if(!client)continue;const list=byClient.get(client)||[];list.push(row);byClient.set(client,list);}
 const people=(role:string)=>staff.docs.filter(d=>d.get('role')===role).map(d=>({id:d.id,name:fullName(d.data())||String(d.get('email')||'Unnamed')})).sort((a,b)=>a.name.localeCompare(b.name));
 return {
  generatedAt:new Date().toISOString(),
  clients:clients.docs.map(doc=>reportClientOf(doc.id,nativeDates(doc.data()||{}),byClient.get(doc.id)||[])),
  dietitians:people('dietitian'),healthCounselors:people('health_counselor'),
 };
}
