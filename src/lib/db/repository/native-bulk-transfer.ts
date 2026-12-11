import {z} from 'zod';
import type {MongoDatabase,DocumentData} from '@/lib/db/mongo-types';
import {assignNativeClient} from './native-client-assignment';
import {NativeDirectoryError} from './native-client-directory';

// Moves a leaving (or inactive) dietitian's / health counselor's clients to another one in bulk.
// Every client goes through the same assignment save as a single change: same checks,
// same payment update, same activity log. Only the per-client push is replaced by one summary push.
const id=z.string().regex(/^[a-f0-9]{24}$/i);
export const BULK_TRANSFER_BATCH=25;
const transferSchema=z.object({toId:id,clientIds:z.array(id).min(1).max(BULK_TRANSFER_BATCH)});
type StaffRole='dietitian'|'health_counselor';
const staffRole=(role:unknown):StaffRole|null=>role==='dietitian'?'dietitian':role==='health_counselor'||role==='health-counselor'?'health_counselor':null;
const fullName=(row:DocumentData|undefined)=>[row?.firstName,row?.lastName].map(v=>String(v||'').trim()).filter(Boolean).join(' ');

async function requireAdmin(db:MongoDatabase,actorId:string){
 const actor=await db.collection('users').doc(actorId).get();
 if(!actor.exists||actor.get('role')!=='admin'||actor.get('status')!=='active')throw new NativeDirectoryError('Admin access required',403);
}
async function readStaff(db:MongoDatabase,staffId:string){
 if(!id.safeParse(staffId).success)throw new NativeDirectoryError('Invalid staff ID');
 const staff=await db.collection('users').doc(staffId).get(),role=staffRole(staff.get('role'));
 if(!staff.exists||!role)throw new NativeDirectoryError('Dietitian or health counselor not found',404);
 return {staff:{_id:staffId,name:fullName(staff.data())||'Unnamed',role,status:String(staff.get('status')||'')},role};
}

/** The clients a staff member is assigned to (as primary or secondary), plus the active staff they can move to. */
export async function nativeStaffTransferOptions(db:MongoDatabase,actorId:string,staffId:string){
 await requireAdmin(db,actorId);
 const {staff,role}=await readStaff(db,staffId);
 const [single,many]=role==='dietitian'?['assignedDietitian','assignedDietitians']:['assignedHealthCounselor','assignedHealthCounselors'];
 const fields=['firstName','lastName','clientId','clientStatus','status',single];
 const [primaryRows,secondaryRows,staffRows]=await Promise.all([
  db.collection('users').where('role','==','client').where(single,'==',staffId).select(...fields).get(),
  db.collection('users').where('role','==','client').where(many,'array-contains',staffId).select(...fields).get(),
  db.collection('users').where('role','==',role).where('status','==','active').select('firstName','lastName','email').get(),
 ]);
 const clients=new Map<string,DocumentData>();
 for(const row of [...primaryRows.docs,...secondaryRows.docs])if(!clients.has(row.id))clients.set(row.id,{_id:row.id,name:fullName(row.data())||'Unnamed client',clientCode:row.get('clientId')||'',clientStatus:row.get('clientStatus')||row.get('status')||'',isPrimary:row.get(single)===staffId});
 return {
  staff,
  clients:[...clients.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name))),
  targets:staffRows.docs.filter(row=>row.id!==staffId).map(row=>({_id:row.id,name:fullName(row.data())||String(row.get('email')||'Unnamed'),email:row.get('email')||''})).sort((a,b)=>a.name.localeCompare(b.name)),
 };
}

/** Moves up to 25 clients per call; the page calls it batch by batch so no request runs long. */
export async function transferNativeStaffClients(db:MongoDatabase,actorId:string,staffId:string,input:unknown){
 await requireAdmin(db,actorId);
 const parsed=transferSchema.safeParse(input);if(!parsed.success)throw new NativeDirectoryError('Choose a professional and up to 25 clients');
 const {toId,clientIds}=parsed.data;
 if(toId===staffId)throw new NativeDirectoryError('Choose a different professional to transfer to');
 const {role}=await readStaff(db,staffId);
 const target=await db.collection('users').doc(toId).get();
 if(!target.exists||staffRole(target.get('role'))!==role||target.get('status')!=='active')throw new NativeDirectoryError(`Selected person is not an active ${role==='dietitian'?'dietitian':'health counselor'}`);
 const transferred:string[]=[],failed:Array<{clientId:string;error:string}>=[];
 for(const clientId of [...new Set(clientIds)]){
  try{await assignNativeClient(db,actorId,clientId,{action:'swap',swap:{from:staffId,to:toId,role}},false,{notify:false});transferred.push(clientId);}
  catch(error){
   if(!(error instanceof NativeDirectoryError))console.error('[bulk-transfer] client failed',{clientId,from:staffId,to:toId},error);
   failed.push({clientId,error:error instanceof NativeDirectoryError?error.message:'Could not transfer this client'});
  }
 }
 if(transferred.length){
  try{const {notifyBulkAssignment}=await import('@/lib/notifications/staffPushService');await notifyBulkAssignment({recipientUserId:toId,role,count:transferred.length,firstClientId:transferred[0]});}
  catch(error){console.error('[bulk-transfer] notification failed',error);}
 }
 return {success:true,transferred,failed};
}
