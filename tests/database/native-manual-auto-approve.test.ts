import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {createNativeOtherPayment} from '@/lib/db/repository/native-other-payments';

const files=new Map<string,Buffer>();
jest.mock('@/lib/storage/migration-blob-storage',()=>({storeNativeFile:async(bytes:Buffer,contentType:string)=>{const sha256=require('node:crypto').createHash('sha256').update(bytes).digest('hex');files.set(sha256,Buffer.from(bytes));return {provider:'vercel-blob',sha256,size:bytes.length,contentType,storeId:'test',pathname:sha256,url:'https://test.private.blob.vercel-storage.com/'+sha256};},readNativeFile:async(ref:{sha256:string})=>Buffer.from(files.get(ref.sha256)!)}));

// Manual (offline) payments: up to Rs 999 with full proof are Paid at once; anything else waits for admin.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('manual payment auto-approval',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];const id=()=>randomBytes(12).toString('hex');
 const add=async(collection:string,key:string,data:any)=>{const ref=db.collection(collection).doc(key);refs.push(ref);await ref.set(data);return ref;};
 const today=()=>new Date().toISOString().slice(0,10);
 const receipt=()=>new File([randomBytes(64)],'receipt.png',{type:'image/png'});
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 async function setup(){const dt=id(),client=id();await add('users',dt,{role:'dietitian',status:'active',firstName:'Jyoti'});await add('users',client,{role:'client',status:'active',assignedDietitian:dt});return {dt,client};}
 async function granted(paymentId:string){const rows=await db.collection('unifiedpayments').where('otherPlatformPayment','==',paymentId).get();rows.docs.forEach(r=>refs.push(r.ref,db.collection('_nativeOutbox').doc('payment-paid-'+r.id)));return rows;}

 it('marks Rs 999 with full proof Paid without an admin',async()=>{
  const {dt,client}=await setup();
  const p=await createNativeOtherPayment(db,dt,{clientId:client,platform:'upi',transactionId:'UTR'+id().slice(0,10),amount:999,paymentDate:today(),planName:'PCOS',durationDays:10,durationLabel:'10 Days'},receipt());
  refs.push(db.collection('otherplatformpayments').doc(p._id));
  expect(p).toMatchObject({status:'approved',autoApproved:true,reviewedBy:'system'});
  const rows=await granted(p._id);expect(rows.size).toBe(1);expect(rows.docs[0].data()).toMatchObject({paymentStatus:'paid',dietitian:dt,durationDays:10});
 });

 it('keeps it pending for admin when the amount is above Rs 999 or proof is missing',async()=>{
  const {dt,client}=await setup();
  const base={clientId:client,platform:'upi',amount:999,paymentDate:today(),planName:'PCOS',durationDays:10};
  const cases=[
   await createNativeOtherPayment(db,dt,{...base,transactionId:'UTR'+id().slice(0,10),amount:1000},receipt()),
   await createNativeOtherPayment(db,dt,{...base,transactionId:'UTR'+id().slice(0,10)}),
   await createNativeOtherPayment(db,dt,{...base,transactionId:'UTR'+id().slice(0,10),platform:'cash'},receipt()),
   await createNativeOtherPayment(db,dt,{...base,transactionId:'UTR'+id().slice(0,10),paymentDate:undefined},receipt()),
   await createNativeOtherPayment(db,dt,{...base,transactionId:'UTR'+id().slice(0,10),paymentDate:new Date(Date.now()-10*86400000).toISOString().slice(0,10)},receipt()),
  ];
  for(const p of cases){refs.push(db.collection('otherplatformpayments').doc(p._id));expect(p.status).toBe('pending');expect((await granted(p._id)).size).toBe(0);}
 });
});
