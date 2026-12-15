import {randomBytes} from 'node:crypto';
import type {MongoDatabase,DocumentData} from '@/lib/db/mongo-types';
import {NativeDirectoryError} from './native-client-directory';
import {ADMIN_ACCESS_SECTIONS,ACCESS_ACTIONS,toClaimLetters,type AccessAction,type AccessClaim} from '@/lib/access/admin-access';

// Custom admin roles. An admin with no accessRoleId has full access, as before.
// Only a Super Admin can see Roles & Access and create, change, delete or assign roles.
// A Super Admin is an active admin with superAdmin: true, or whose email is in SUPER_ADMIN_EMAILS (server setting).

type RolePermissions=Record<string,Partial<Record<AccessAction,boolean>>>;
const ROLE_ID=/^[a-f0-9]{24}$/;
const sectionKeys=new Set(ADMIN_ACCESS_SECTIONS.filter(s=>!s.alwaysView).map(s=>s.key));
const fullName=(d:DocumentData|undefined)=>[d?.firstName,d?.lastName].map(v=>String(v||'').trim()).filter(Boolean).join(' ');

const envSuperEmails=()=>new Set(String(process.env.SUPER_ADMIN_EMAILS||'').split(',').map(e=>e.trim().toLowerCase()).filter(Boolean));
/** Super Admin set by the server setting SUPER_ADMIN_EMAILS (cannot be changed from the screen). */
const superByEnv=(d:DocumentData|undefined)=>Boolean(d?.email)&&envSuperEmails().has(String(d!.email).trim().toLowerCase());
export const isSuperAdminUser=(d:DocumentData|undefined)=>d?.role==='admin'&&d?.status==='active'&&(d?.superAdmin===true||superByEnv(d));

export async function requireSuperAdmin(db:MongoDatabase,actorId:string){
 const actor=await db.collection('users').doc(actorId).get();
 if(!actor.exists||!isSuperAdminUser(actor.data()))throw new NativeDirectoryError('Only a Super Admin can manage roles',403);
 return actor;
}

/** Validates the role form. Add, edit or delete on a section always includes view. */
export function cleanRoleInput(input:Record<string,unknown>){
 const name=String(input.name??'').replace(/\s+/g,' ').trim();
 if(name.length<2||name.length>60)throw new NativeDirectoryError('Role name must be 2 to 60 characters');
 const description=String(input.description??'').trim().slice(0,200);
 const raw=input.permissions;
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new NativeDirectoryError('Permissions are required');
 const permissions:RolePermissions={};
 for(const [key,value] of Object.entries(raw as Record<string,unknown>)){
  if(!sectionKeys.has(key))throw new NativeDirectoryError(`Unknown section: ${key}`);
  if(!value||typeof value!=='object')throw new NativeDirectoryError('Invalid permissions');
  const row:Partial<Record<AccessAction,boolean>>={};
  for(const action of ACCESS_ACTIONS){const v=(value as Record<string,unknown>)[action];if(v!==undefined&&typeof v!=='boolean')throw new NativeDirectoryError('Invalid permissions');if(v)row[action]=true;}
  if(row.add||row.edit||row.delete)row.view=true;
  if(Object.keys(row).length)permissions[key]=row;
 }
 return {name,description,permissions};
}

export async function listAccessRoles(db:MongoDatabase,actorId:string){
 await requireSuperAdmin(db,actorId);
 const [roles,admins]=await Promise.all([
  db.collection('accessRoles').get(),
  db.collection('users').where('role','==','admin').select('firstName','lastName','email','status','accessRoleId','superAdmin','role').get(),
 ]);
 const count=new Map<string,number>();
 for(const a of admins.docs){const r=a.get('accessRoleId');if(r)count.set(r,(count.get(r)||0)+1);}
 return {
  sections:ADMIN_ACCESS_SECTIONS.filter(s=>!s.alwaysView).map(s=>({key:s.key,label:s.label})),
  roles:roles.docs.map(d=>({_id:d.id,name:d.get('name'),description:d.get('description')||'',permissions:d.get('permissions')||{},members:count.get(d.id)||0,updatedAt:d.get('updatedAt')??null})).sort((a,b)=>String(a.name).localeCompare(String(b.name))),
  admins:admins.docs.map(d=>({_id:d.id,name:fullName(d.data())||String(d.get('email')||''),email:d.get('email')||'',status:d.get('status')||'',accessRoleId:d.get('accessRoleId')||null,superAdmin:d.get('superAdmin')===true||superByEnv(d.data()),lockedSuper:superByEnv(d.data()),isYou:d.id===actorId})).sort((a,b)=>a.name.localeCompare(b.name)),
 };
}

export async function createAccessRole(db:MongoDatabase,actorId:string,input:Record<string,unknown>){
 await requireSuperAdmin(db,actorId);
 const role=cleanRoleInput(input);
 const existing=await db.collection('accessRoles').get();
 if(existing.docs.some(d=>String(d.get('name')).toLowerCase()===role.name.toLowerCase()))throw new NativeDirectoryError('A role with this name already exists',409);
 const id=randomBytes(12).toString('hex'),now=new Date();
 await db.collection('accessRoles').doc(id).set({_id:id,...role,appliesTo:'admin',createdBy:actorId,updatedBy:actorId,createdAt:now,updatedAt:now});
 return {_id:id,...role};
}

export async function updateAccessRole(db:MongoDatabase,actorId:string,roleId:string,input:Record<string,unknown>){
 await requireSuperAdmin(db,actorId);
 if(!ROLE_ID.test(roleId))throw new NativeDirectoryError('Invalid role');
 const ref=db.collection('accessRoles').doc(roleId);
 if(!(await ref.get()).exists)throw new NativeDirectoryError('Role not found',404);
 const role=cleanRoleInput(input);
 const existing=await db.collection('accessRoles').get();
 if(existing.docs.some(d=>d.id!==roleId&&String(d.get('name')).toLowerCase()===role.name.toLowerCase()))throw new NativeDirectoryError('A role with this name already exists',409);
 await ref.update({...role,updatedBy:actorId,updatedAt:new Date()});
 clearAccessClaimCache();
 return {_id:roleId,...role};
}

export async function deleteAccessRole(db:MongoDatabase,actorId:string,roleId:string){
 await requireSuperAdmin(db,actorId);
 if(!ROLE_ID.test(roleId))throw new NativeDirectoryError('Invalid role');
 const ref=db.collection('accessRoles').doc(roleId);
 if(!(await ref.get()).exists)throw new NativeDirectoryError('Role not found',404);
 const members=await db.collection('users').where('accessRoleId','==',roleId).limit(1).get();
 if(!members.empty)throw new NativeDirectoryError('Move the admins on this role to another role before deleting it',409);
 await ref.delete();
 clearAccessClaimCache();
 return {deleted:true};
}

/** Sets an admin's access: 'super' (Super Admin), 'full' (full access, no role) or a role id. */
export async function assignAccessRole(db:MongoDatabase,actorId:string,input:Record<string,unknown>){
 await requireSuperAdmin(db,actorId);
 const userId=String(input.userId??''),access=String(input.access??'');
 if(!ROLE_ID.test(userId))throw new NativeDirectoryError('Invalid admin');
 if(access!=='super'&&access!=='full'&&!ROLE_ID.test(access))throw new NativeDirectoryError('Invalid access');
 if(userId===actorId)throw new NativeDirectoryError('You cannot change your own access. Ask another Super Admin.',409);
 const user=await db.collection('users').doc(userId).get();
 if(!user.exists||user.get('role')!=='admin')throw new NativeDirectoryError('Only admins can be given admin access',404);
 if(superByEnv(user.data()))throw new NativeDirectoryError('This Super Admin is set in the server settings and cannot be changed here',409);
 if(ROLE_ID.test(access)&&!(await db.collection('accessRoles').doc(access).get()).exists)throw new NativeDirectoryError('Role not found',404);
 const patch=access==='super'?{superAdmin:true,accessRoleId:null}:access==='full'?{superAdmin:false,accessRoleId:null}:{superAdmin:false,accessRoleId:access};
 await db.collection('users').doc(userId).update({...patch,updatedAt:new Date()});
 clearAccessClaimCache();
 return {userId,access};
}

export interface AdminAccess{superAdmin:boolean;claim:AccessClaim|null}
/** What goes in a staff login token. claim null = full access (no custom role, a Super Admin, or not an admin). */
export async function loadAdminAccess(db:MongoDatabase,userId:string):Promise<AdminAccess>{
 const user=await db.collection('users').doc(userId).get();
 if(!user.exists||user.get('role')!=='admin')return {superAdmin:false,claim:null};
 if(isSuperAdminUser(user.data()))return {superAdmin:true,claim:null};
 const roleId=user.get('accessRoleId');
 if(!roleId)return {superAdmin:false,claim:null};
 const role=await db.collection('accessRoles').doc(String(roleId)).get();
 // A missing role must never widen access: keep the admin restricted to the dashboard.
 if(!role.exists)return {superAdmin:false,claim:{id:String(roleId),name:'Removed role',p:{}}};
 const p:Record<string,string>={};
 for(const [key,perm] of Object.entries((role.get('permissions')||{}) as RolePermissions)){const letters=toClaimLetters(perm);if(letters)p[key]=letters;}
 return {superAdmin:false,claim:{id:role.id,name:String(role.get('name')||'Custom role'),p}};
}
export const loadAccessClaim=async(db:MongoDatabase,userId:string)=>(await loadAdminAccess(db,userId)).claim;

// Admin API calls re-check access often; keep each answer for 30 seconds per server instance.
const claimCache=new Map<string,{at:number;value:AdminAccess}>();
export async function loadAdminAccessCached(db:MongoDatabase,userId:string):Promise<AdminAccess>{
 const hit=claimCache.get(userId);
 if(hit&&Date.now()-hit.at<30_000)return hit.value;
 const value=await loadAdminAccess(db,userId);
 if(claimCache.size>500)claimCache.clear();
 claimCache.set(userId,{at:Date.now(),value});
 return value;
}
/** Role changes made on this server apply at once here; other servers pick them up within 30 seconds. */
export function clearAccessClaimCache(){claimCache.clear();}
