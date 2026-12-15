import {randomBytes} from 'node:crypto';
import type {MongoDatabase,DocumentData} from '@/lib/db/mongo-types';
import {NativeDirectoryError} from './native-client-directory';
import {ADMIN_ACCESS_SECTIONS,ACCESS_ACTIONS,toClaimLetters,type AccessAction,type AccessClaim} from '@/lib/access/admin-access';

// Custom admin roles. An admin with no accessRoleId is a Super Admin (full access, as before).
// Only Super Admins can create, change, delete or assign roles.

type RolePermissions=Record<string,Partial<Record<AccessAction,boolean>>>;
const ROLE_ID=/^[a-f0-9]{24}$/;
const sectionKeys=new Set(ADMIN_ACCESS_SECTIONS.filter(s=>!s.alwaysView).map(s=>s.key));
const fullName=(d:DocumentData|undefined)=>[d?.firstName,d?.lastName].map(v=>String(v||'').trim()).filter(Boolean).join(' ');

export async function requireSuperAdmin(db:MongoDatabase,actorId:string){
 const actor=await db.collection('users').doc(actorId).get();
 if(!actor.exists||actor.get('role')!=='admin'||actor.get('status')!=='active'||actor.get('accessRoleId'))throw new NativeDirectoryError('Only a Super Admin can manage roles',403);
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
  db.collection('users').where('role','==','admin').select('firstName','lastName','email','status','accessRoleId').get(),
 ]);
 const count=new Map<string,number>();
 for(const a of admins.docs){const r=a.get('accessRoleId');if(r)count.set(r,(count.get(r)||0)+1);}
 return {
  sections:ADMIN_ACCESS_SECTIONS.filter(s=>!s.alwaysView).map(s=>({key:s.key,label:s.label})),
  roles:roles.docs.map(d=>({_id:d.id,name:d.get('name'),description:d.get('description')||'',permissions:d.get('permissions')||{},members:count.get(d.id)||0,updatedAt:d.get('updatedAt')??null})).sort((a,b)=>String(a.name).localeCompare(String(b.name))),
  admins:admins.docs.map(d=>({_id:d.id,name:fullName(d.data())||String(d.get('email')||''),email:d.get('email')||'',status:d.get('status')||'',accessRoleId:d.get('accessRoleId')||null,isYou:d.id===actorId})).sort((a,b)=>a.name.localeCompare(b.name)),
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

/** Gives an admin a custom role (roleId) or makes them a Super Admin again (roleId null). */
export async function assignAccessRole(db:MongoDatabase,actorId:string,input:Record<string,unknown>){
 await requireSuperAdmin(db,actorId);
 const userId=String(input.userId??''),roleId=input.roleId===null||input.roleId===''?null:String(input.roleId??'');
 if(!ROLE_ID.test(userId))throw new NativeDirectoryError('Invalid admin');
 if(userId===actorId)throw new NativeDirectoryError('You cannot change your own access. Ask another Super Admin.',409);
 const user=await db.collection('users').doc(userId).get();
 if(!user.exists||user.get('role')!=='admin')throw new NativeDirectoryError('Only admins can be given an admin role',404);
 if(roleId!==null){
  if(!ROLE_ID.test(roleId)||!(await db.collection('accessRoles').doc(roleId).get()).exists)throw new NativeDirectoryError('Role not found',404);
  const admins=await db.collection('users').where('role','==','admin').select('status','accessRoleId').get();
  const supers=admins.docs.filter(d=>d.id!==userId&&d.get('status')==='active'&&!d.get('accessRoleId'));
  if(!supers.length)throw new NativeDirectoryError('At least one active Super Admin must remain',409);
 }
 await db.collection('users').doc(userId).update({accessRoleId:roleId,updatedAt:new Date()});
 clearAccessClaimCache();
 return {userId,roleId};
}

/** What goes in a staff login token: null = full access (Super Admin or no admin role). */
export async function loadAccessClaim(db:MongoDatabase,userId:string):Promise<AccessClaim|null>{
 const user=await db.collection('users').doc(userId).get();
 if(!user.exists||user.get('role')!=='admin')return null;
 const roleId=user.get('accessRoleId');
 if(!roleId)return null;
 const role=await db.collection('accessRoles').doc(String(roleId)).get();
 // A missing role must never widen access: keep the admin restricted to the dashboard.
 if(!role.exists)return {id:String(roleId),name:'Removed role',p:{}};
 const p:Record<string,string>={};
 for(const [key,perm] of Object.entries((role.get('permissions')||{}) as RolePermissions)){const letters=toClaimLetters(perm);if(letters)p[key]=letters;}
 return {id:role.id,name:String(role.get('name')||'Custom role'),p};
}

// Admin API calls re-check access often; keep each answer for 30 seconds per server instance.
const claimCache=new Map<string,{at:number;claim:AccessClaim|null}>();
export async function loadAccessClaimCached(db:MongoDatabase,userId:string):Promise<AccessClaim|null>{
 const hit=claimCache.get(userId);
 if(hit&&Date.now()-hit.at<30_000)return hit.claim;
 const claim=await loadAccessClaim(db,userId);
 if(claimCache.size>500)claimCache.clear();
 claimCache.set(userId,{at:Date.now(),claim});
 return claim;
}
/** Role changes made on this server apply at once here; other servers pick them up within 30 seconds. */
export function clearAccessClaimCache(){claimCache.clear();}
