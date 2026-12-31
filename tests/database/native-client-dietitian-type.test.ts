import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {listNativeAdminClients} from '@/lib/db/repository/native-client-directory';

// All Clients "Dietitian type" must count clients exactly like the Clients report:
// primary = assignedDietitian, secondary = in assignedDietitians but not primary, both = either.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('All Clients dietitian type filter',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 const id=()=>randomBytes(12).toString('hex');
 async function seed(data:Record<string,unknown>){const ref=db.collection('users').doc(id());refs.push(ref);await ref.set({role:'client',status:'active',createdAt:new Date(),...data});return ref.id;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('splits primary, secondary and both',async()=>{
  const dt=id(),other=id();
  const primaryOnly=await seed({firstName:'P',assignedDietitian:dt,assignedDietitians:[dt]});
  const secondary=await seed({firstName:'S',assignedDietitian:other,assignedDietitians:[other,dt]});
  const secondaryNoPrimary=await seed({firstName:'N',assignedDietitians:[dt]});
  await seed({firstName:'X',assignedDietitian:other,assignedDietitians:[other]});
  const ids=async(type?:string)=>(await listNativeAdminClients(db,new URLSearchParams({dietitianId:dt,limit:'100',...(type?{dietitianType:type}:{})}))).clients.map((c:any)=>c._id).sort();
  expect(await ids('primary')).toEqual([primaryOnly]);
  expect(await ids('secondary')).toEqual([secondary,secondaryNoPrimary].sort());
  expect(await ids('both')).toEqual([primaryOnly,secondary,secondaryNoPrimary].sort());
  expect(await ids()).toEqual([primaryOnly,secondary,secondaryNoPrimary].sort());
 });
});
