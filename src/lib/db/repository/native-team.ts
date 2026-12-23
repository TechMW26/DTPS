import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {Filter,type MongoDatabase,type DocumentData} from '@/lib/db/mongo-types';
import {NativeDirectoryError,nativeDirectoryStatuses} from './native-client-directory';
import {nativeDates} from './native-plan-editor';
import {readNativeProfessionalDetail} from './native-admin-professional-detail';
import {POSITION_LABEL,TEAM_POSITIONS,isTeamPosition,teamBelow,teamScopeOf,wouldCreateLoop,type StaffNode} from '@/lib/team/hierarchy';

// Team panel data: who is in my team, their client counts, and the admin setting of
// Position + Reports-to. Counts use the same rule as My Clients, dashboards and Reports:
// a staff member's clients are their primary + secondary assignments, status is live from payments.

const STAFF_ROLES=['dietitian','health_counselor'];
const ID=/^[a-f0-9]{24}$/i;
const CLIENT_FIELDS=['assignedDietitian','assignedDietitians','assignedHealthCounselor','assignedHealthCounselors','holdStatus'];
type Staff=StaffNode&{name:string;email:string};
type Counts={total:number;active:number;lead:number;inactive:number;hold:number};
const emptyCounts=():Counts=>({total:0,active:0,lead:0,inactive:0,hold:0});
const nameOf=(v:DocumentData)=>[v.firstName,v.lastName].filter(Boolean).join(' ').trim()||String(v.email||'Unnamed');
const positionOf=(v:unknown)=>isTeamPosition(v)?v:null;

function staffOf(id:string,v:DocumentData):Staff{
 return {id,role:String(v.role||''),position:positionOf(v.position),reportsTo:typeof v.reportsTo==='string'&&ID.test(v.reportsTo)?v.reportsTo:null,active:v.status==='active'&&v.isActive!==false,name:nameOf(v),email:String(v.email||'')};
}
async function loadStaff(db:MongoDatabase):Promise<Staff[]>{
 const rows=await db.collection('users').where('role','in',STAFF_ROLES).select('firstName','lastName','email','role','status','isActive','position','reportsTo').get();
 return rows.docs.map(d=>staffOf(d.id,d.data()||{}));
}
async function actorOf(db:MongoDatabase,actorId:string):Promise<Staff>{
 const doc=await db.collection('users').doc(actorId).get(),v=doc.data()||{};
 if(!doc.exists||v.status!=='active'||v.isActive===false||!['admin',...STAFF_ROLES].includes(v.role))throw new NativeDirectoryError('Staff access required',403);
 return staffOf(actorId,v);
}
async function requireAdmin(db:MongoDatabase,actorId:string){
 const actor=await actorOf(db,actorId);if(actor.role!=='admin')throw new NativeDirectoryError('Admin access required',403);return actor;
}

/** The people this staff member can see, and whether they may edit their team's clients. */
export async function nativeTeamScope(db:MongoDatabase,actorId:string){
 const [actor,staff]=await Promise.all([actorOf(db,actorId),loadStaff(db)]);
 return {actor,staff,...teamScopeOf(staff,actor)};
}

/** True when `memberId` is somewhere below this staff member (or they are admin / training). */
export async function nativeTeamHasMember(db:MongoDatabase,actorId:string,memberId:string){
 if(!ID.test(memberId))return false;
 return (await nativeTeamScope(db,actorId)).memberIds.includes(memberId);
}

const assignedTo=(client:DocumentData,s:StaffNode)=>s.role==='health_counselor'
 ?client.assignedHealthCounselor===s.id||(Array.isArray(client.assignedHealthCounselors)&&client.assignedHealthCounselors.includes(s.id))
 :client.assignedDietitian===s.id||(Array.isArray(client.assignedDietitians)&&client.assignedDietitians.includes(s.id));

/** Can this staff member see this client through their team? null when not. */
export async function nativeTeamCoversClient(db:MongoDatabase,actorId:string,client:DocumentData){
 const scope=await nativeTeamScope(db,actorId);if(!scope.memberIds.length)return null;
 const ids=new Set(scope.memberIds);
 return scope.staff.some(s=>ids.has(s.id)&&assignedTo(client,s))?{canEdit:scope.canEdit}:null;
}

async function teamClients(db:MongoDatabase,members:Staff[]){
 const byId=new Map<string,DocumentData>();
 const add=(docs:{id:string;data:()=>DocumentData|undefined}[])=>{for(const d of docs)byId.set(d.id,{_id:d.id,role:'client',...(d.data()||{})});};
 const clients=db.collection('users').where('role','==','client');
 if(members.length>20)add((await clients.select(...CLIENT_FIELDS).get()).docs);
 else await Promise.all(members.map(async s=>{
  const [one,many]=s.role==='health_counselor'?['assignedHealthCounselor','assignedHealthCounselors']:['assignedDietitian','assignedDietitians'];
  add((await clients.where(Filter.or(Filter.where(one,'==',s.id),Filter.where(many,'array-contains',s.id))).select(...CLIENT_FIELDS).get()).docs);
 }));
 const rows=[...byId.values()];
 // Big scopes read purchases in one pass (like Reports); small ones look up only their clients.
 const payments=rows.length>2000?(await db.collection('unifiedpayments').select('client','status','paymentStatus','expectedEndDate','endDate').get()).docs.map(d=>nativeDates(d.data()||{})):undefined;
 return nativeDirectoryStatuses(db,rows,payments);
}

/** Team panel: my team members with their client counts, and the team totals. */
export async function nativeTeamOverview(db:MongoDatabase,actorId:string){
 const scope=await nativeTeamScope(db,actorId),{actor}=scope;
 const memberSet=new Set(scope.memberIds),members=scope.staff.filter(s=>memberSet.has(s.id));
 const names=new Map(scope.staff.map(s=>[s.id,s.name]));
 const clients=members.length?await teamClients(db,members):[];
 const totals=emptyCounts();
 const count=(c:Counts,status:unknown)=>{c.total++;if(status==='active'||status==='lead'||status==='inactive'||status==='hold')c[status]++;};
 const seen=new Set<string>();
 const rows=members.map(s=>{
  const counts=emptyCounts();
  for(const client of clients)if(assignedTo(client,s)){count(counts,client.clientStatus);if(!seen.has(client._id)){seen.add(client._id);count(totals,client.clientStatus);}}
  return {id:s.id,name:s.name,email:s.email,role:s.role,position:s.position||null,positionLabel:s.position?POSITION_LABEL[s.position as keyof typeof POSITION_LABEL]:'Member',reportsTo:s.reportsTo||null,reportsToName:s.reportsTo?names.get(s.reportsTo)||null:null,counts};
 }).sort((a,b)=>(a.position?0:1)-(b.position?0:1)||a.name.localeCompare(b.name));
 return {
  me:{id:actor.id,name:actor.name,role:actor.role,position:actor.position||null,positionLabel:actor.role==='admin'?'Admin':actor.position?POSITION_LABEL[actor.position as keyof typeof POSITION_LABEL]:'Member'},
  canEdit:scope.canEdit,everyone:scope.everyone,members:rows,totals,
 };
}

/** Lightweight: does this person have a team panel? Used by the sidebar. */
export async function nativeTeamMe(db:MongoDatabase,actorId:string){
 const actor=await actorOf(db,actorId);
 return {position:actor.position||null,hasTeam:actor.role==='admin'||!!actor.position};
}

/** Admin: current Position + Reports-to of a staff member, and who they may report to. */
export async function readNativeTeamPlacement(db:MongoDatabase,adminId:string,userId:string){
 await requireAdmin(db,adminId);if(!ID.test(userId))throw new NativeDirectoryError('Invalid user ID');
 const staff=await loadStaff(db),user=staff.find(s=>s.id===userId);
 const below=new Set(user?teamBelow(staff,userId):[]);
 return {
  position:user?.position||null,reportsTo:user?.reportsTo||null,
  positions:TEAM_POSITIONS.map(value=>({value,label:POSITION_LABEL[value]})),
  options:staff.filter(s=>s.active&&s.id!==userId&&!below.has(s.id)).map(s=>({id:s.id,name:s.name,role:s.role,positionLabel:s.position?POSITION_LABEL[s.position as keyof typeof POSITION_LABEL]:'Member'})).sort((a,b)=>a.name.localeCompare(b.name)),
 };
}

const placementSchema=z.object({
 userId:z.string().regex(ID),
 position:z.enum(TEAM_POSITIONS).nullable(),
 reportsTo:z.string().regex(ID).nullable(),
});

/** Admin: set Position + Reports-to. Rejects loops (nobody can report to someone in their own team). */
export async function writeNativeTeamPlacement(db:MongoDatabase,adminId:string,input:unknown){
 const parsed=placementSchema.safeParse(input);if(!parsed.success)throw new NativeDirectoryError('Invalid position details');
 const {userId,position,reportsTo}=parsed.data;
 const admin=await requireAdmin(db,adminId),staff=await loadStaff(db);
 if(wouldCreateLoop(staff,userId,reportsTo))throw new NativeDirectoryError('This person cannot report to someone in their own team');
 return db.runTransaction(async tx=>{
  const userRef=db.collection('users').doc(userId),user=await tx.get(userRef);
  if(!user.exists||!STAFF_ROLES.includes(user.get('role')))throw new NativeDirectoryError('Only dietitians and health counselors can have a team position',400);
  if(reportsTo){const manager=await tx.get(db.collection('users').doc(reportsTo));if(!manager.exists||!STAFF_ROLES.includes(manager.get('role'))||manager.get('status')!=='active')throw new NativeDirectoryError('Reports-to must be an active dietitian or health counselor');}
  const before={position:positionOf(user.get('position')),reportsTo:user.get('reportsTo')||null},now=new Date(),eventId=randomBytes(12).toString('hex');
  tx.update(userRef,{position,reportsTo,updatedAt:now});
  tx.create(db.collection('activitylogs').doc(eventId),{_id:eventId,userId:adminId,userRole:admin.role,action:'Updated team position',actionType:'update',category:'team_hierarchy',targetUserId:userId,description:'Team position or reports-to changed',before,after:{position,reportsTo},createdAt:now});
  return {position,reportsTo};
 });
}

/** A team member's profile page, the same data the admin sees on the Dietitian / Health Counselor page. Read only. */
export async function nativeTeamMemberProfile(db:MongoDatabase,actorId:string,memberId:string){
 const scope=await nativeTeamScope(db,actorId),member=scope.staff.find(s=>s.id===memberId);
 if(!ID.test(memberId)||!member||!scope.memberIds.includes(memberId))throw new NativeDirectoryError('This person is not in your team',403);
 const detail=await readNativeProfessionalDetail(db,actorId,memberId,member.role==='health_counselor',true);
 const clientBase=scope.canEdit?(scope.actor.role==='dietitian'?'/dietician/clients':'/health-counselor/clients'):'/team/clients';
 return {...detail,clientBase};
}
