import {createHash} from 'node:crypto';
import {type MongoDatabase} from '@/lib/db/mongo-types';
import {Filter} from '@/lib/db/mongo-types';
import {canSendNativeMessage,isOnClientTeam,TEAM_ROLES,type TeamRole} from './native-messages';
import {nativeDates} from './native-plan-editor';
export const nativeConversationKey=(a:string,b:string)=>createHash('sha256').update([a,b].sort().join('\0')).digest('hex');
export async function listNativeConversations(db:MongoDatabase,userId:string){
 const ready=await db.collection('_nativeMigrationState').doc('conversations').get();
 if(!ready.get('complete'))throw new Error('Conversation index is not ready');
 const [actor,indexes,unread]=await Promise.all([
  db.collection('users').doc(userId).get(),
  db.collection('_nativeConversations').where('userIds','array-contains',userId).get(),
  db.collection('messages').where('receiver','==',userId).where('isRead','==',false).select('sender','receiver','createdAt','deletedAt').get(),
 ]);
 if(!actor.exists)throw new Error('User not found');
 const counts=new Map<string,number>();for(const row of unread.docs)if(!row.get('deletedAt'))counts.set(row.get('sender'),(counts.get(row.get('sender'))||0)+1);
 // Reconcile older meal-photo writes that omitted the conversation index.
 // Reuse the unread query already required for badges; no collection scan.
 const byPeer=new Map(indexes.docs.map(doc=>{const row=doc.data();return [row.userIds.find((id:string)=>id!==userId)||userId,row];}));
 for(const doc of unread.docs){
  if(doc.get('deletedAt'))continue;
  const row=doc.data(),previous=byPeer.get(row.sender);
  if(!previous||new Date(nativeDates(row.createdAt)).getTime()>new Date(nativeDates(previous.updatedAt)).getTime())byPeer.set(row.sender,{userIds:[row.sender,userId],lastMessageId:doc.id,updatedAt:row.createdAt});
 }
 // Persist only repaired entries so opening (and marking read) cannot make
 // a recovered conversation disappear again. Preserve concurrent newer sends.
 const original=new Map(indexes.docs.map(doc=>[doc.id,doc.get('lastMessageId')]));
 const repairs=[...byPeer.values()].filter(row=>original.get(nativeConversationKey(row.userIds[0],row.userIds[1]))!==row.lastMessageId);
 for(let offset=0;offset<repairs.length;offset+=100){
  const batch=repairs.slice(offset,offset+100);
  await db.runTransaction(async tx=>{
   const refs=batch.map(row=>db.collection('_nativeConversations').doc(nativeConversationKey(row.userIds[0],row.userIds[1])));
   const fresh=await tx.getAll(...refs);
   batch.forEach((row,i)=>{if(!fresh[i].exists||new Date(nativeDates(row.updatedAt)).getTime()>new Date(nativeDates(fresh[i].get('updatedAt'))).getTime())tx.set(refs[i],row);});
  });
 }
 // Team history: assigned clients this staff member has not chatted with yet still show up when the client
 // has chats with an earlier (or another) dietitian / health counselor, so the new one can read and continue them.
 const role=actor.get('role');
 if(TEAM_ROLES.includes(role))await addTeamConversations(db,userId,role,byPeer);
 const allRecords:any[]=[...byPeer.entries()].map(([peer,row])=>({...(row as any),peer}));
 const result:any[]=[];
 for(let offset=0;offset<allRecords.length;offset+=100){
  const records=allRecords.slice(offset,offset+100);
  const peers=await db.getAll(...records.map(item=>db.collection('users').doc(item.peer)),{fieldMask:['firstName','lastName','email','avatar','role','status','assignedDietitian','assignedDietitians','assignedHealthCounselor','assignedHealthCounselors']});
  const messages=await db.getAll(...records.map(item=>db.collection('messages').doc(item.lastMessageId)),{fieldMask:['content','type','sender','receiver','createdAt','isRead','deletedAt','_nativeExternalFields']});
  for(let i=0;i<records.length;i++){
   const peer=peers[i],message=messages[i];
   if(!peer.exists||!canSendNativeMessage(actor.data()!,peer.data()!,userId,peer.id))continue;
   let latest=message;
   if(!latest.exists||latest.get('deletedAt')){
    // Deleting the latest message exposes the previous message, never an empty or stale preview.
    const {Filter}=await import('@/lib/db/mongo-types');
    const candidates=await db.collection('messages').where(Filter.or(Filter.and(Filter.where('sender','==',userId),Filter.where('receiver','==',peer.id)),Filter.and(Filter.where('sender','==',peer.id),Filter.where('receiver','==',userId)))).orderBy('createdAt','desc').select('content','type','sender','receiver','createdAt','isRead','deletedAt','_nativeExternalFields').get();
    latest=candidates.docs.find(row=>!row.get('deletedAt'))!;
   }
   if(!latest)continue;
   const raw=nativeDates(latest.data());
   // Conversation previews do not contain attachment payloads or private profile fields.
   const lastMessage={_id:latest.id,content:raw.content||'',type:raw.type,sender:raw.sender,receiver:raw.receiver,createdAt:raw.createdAt,isRead:raw.isRead};
   result.push({user:{_id:peer.id,...Object.fromEntries(['firstName','lastName','email','avatar','role'].filter(key=>peer.get(key)!==undefined).map(key=>[key,peer.get(key)]))},lastMessage,unreadCount:counts.get(peer.id)||0});
  }
 }
 return result.sort((a,b)=>new Date(b.lastMessage.createdAt).getTime()-new Date(a.lastMessage.createdAt).getTime());
}

async function addTeamConversations(db:MongoDatabase,userId:string,role:TeamRole,byPeer:Map<string,any>){
 const [single,many]=role==='dietitian'?['assignedDietitian','assignedDietitians']:['assignedHealthCounselor','assignedHealthCounselors'];
 const mine=await db.collection('users').where('role','==','client').where(Filter.or(Filter.where(single,'==',userId),Filter.where(many,'array-contains',userId))).select(single,many).get();
 const clients=mine.docs.filter(doc=>!byPeer.has(doc.id)&&isOnClientTeam(doc.data(),userId,role)).map(doc=>doc.id);
 const found:Array<{client:string;other:string;row:any}>=[];
 for(let i=0;i<clients.length;i+=30){
  const batch=new Set(clients.slice(i,i+30));
  const rows=await db.collection('_nativeConversations').where('userIds','array-contains-any',[...batch]).get();
  for(const doc of rows.docs){
   const row=doc.data(),ids:string[]=Array.isArray(row.userIds)?row.userIds:[];
   const client=ids.find(id=>batch.has(id)),other=ids.find(id=>id!==client);
   if(client&&other&&row.lastMessageId)found.push({client,other,row});
  }
 }
 const others=[...new Set(found.map(item=>item.other))],roleOf=new Map<string,string>();
 for(let i=0;i<others.length;i+=100){
  const people=await db.getAll(...others.slice(i,i+100).map(id=>db.collection('users').doc(id)),{fieldMask:['role']});
  people.forEach(person=>{if(person.exists)roleOf.set(person.id,String(person.get('role')||''));});
 }
 const time=(value:any)=>new Date(nativeDates(value)).getTime()||0;
 for(const item of found){
  if(roleOf.get(item.other)!==role)continue;
  const seen=byPeer.get(item.client);
  if(!seen||time(item.row.updatedAt)>time(seen.updatedAt))byPeer.set(item.client,{userIds:item.row.userIds,lastMessageId:item.row.lastMessageId,updatedAt:item.row.updatedAt});
 }
}
