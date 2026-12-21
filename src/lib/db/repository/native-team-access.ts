import type {MongoDatabase} from '@/lib/db/mongo-types';
import {teamScopeOf,type StaffNode} from '@/lib/team/hierarchy';

// DTPS hierarchy, phase 2: a Team Lead may work on a client exactly as the team member who is
// assigned to that client could. Every access check first does its own assignment test; this is
// only asked when that test has already failed, so staff working on their own clients see no change.
// Heads (ASM, Sales Head, Service HOD, Training Head) stay view only and never pass here.

const ID=/^[a-f0-9]{24}$/;

export async function nativeActsFor(db:MongoDatabase,actorId:string,assigned:unknown[]):Promise<boolean>{
 if(actorId&&assigned.includes(actorId))return true; // the existing rule, unchanged
 const ids=assigned.filter((id):id is string=>typeof id==='string'&&ID.test(id));
 if(!actorId||!ID.test(actorId)||!ids.length)return false;
 const me=await db.collection('users').doc(actorId).get(),v=me.data()||{};
 if(!me.exists||v.position!=='team_lead'||v.status!=='active'||v.isActive===false)return false;
 const rows=await db.collection('users').where('role','in',['dietitian','health_counselor']).select('role','status','isActive','position','reportsTo').get();
 const staff:StaffNode[]=rows.docs.map(d=>{const s=d.data()||{};return {id:d.id,role:String(s.role||''),position:typeof s.position==='string'?s.position:null,reportsTo:typeof s.reportsTo==='string'&&ID.test(s.reportsTo)?s.reportsTo:null,active:s.status==='active'&&s.isActive!==false};});
 const self=staff.find(s=>s.id===actorId);if(!self)return false;
 const scope=teamScopeOf(staff,self);
 return scope.canEdit&&ids.some(id=>scope.memberIds.includes(id));
}
