import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {nativeRmAppointments} from '@/lib/db/repository/native-rm';
import {listAdminClientChat} from '@/lib/db/repository/native-messages';

// RM view-only pages on a real database: appointments and chats only for clients assigned to the RM.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('RM view-only panel',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 const id=()=>randomBytes(12).toString('hex');
 async function seed(coll:string,data:Record<string,unknown>){const ref=db.collection(coll).doc(id());refs.push(ref);await ref.set(data);return ref.id;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('shows only own clients and blocks other clients',async()=>{
  const rm=await seed('users',{role:'rm',status:'active',firstName:'Riya'}),other=await seed('users',{role:'rm',status:'active'});
  const mine=await seed('users',{role:'client',status:'active',assignedRm:rm,firstName:'Asha'}),theirs=await seed('users',{role:'client',status:'active',assignedRm:other,firstName:'Bina'});
  const a=await seed('appointments',{client:mine,scheduledAt:new Date(Date.now()+86400000),status:'scheduled'});
  await seed('appointments',{client:theirs,scheduledAt:new Date(Date.now()+86400000),status:'scheduled'});
  const list=await nativeRmAppointments(db,rm);
  expect(list.appointments.map((x:any)=>x._id)).toEqual([a]);
  await expect(listAdminClientChat(db,rm,mine,'dietitian',1,20)).resolves.toMatchObject({client:{_id:mine}});
  await expect(listAdminClientChat(db,rm,theirs,'dietitian',1,20)).rejects.toThrow('This client is not assigned to you');
  const hc=await seed('users',{role:'health_counselor',status:'active'});
  await expect(listAdminClientChat(db,hc,mine,'dietitian',1,20)).rejects.toThrow('Admin access required');
 });
});
