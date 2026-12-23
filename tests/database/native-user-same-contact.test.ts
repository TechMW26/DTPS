import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {updateNativeUser} from '@/lib/db/repository/native-user-admin';

// Admin > Users > Edit re-sends the stored phone and email with every save. When they are the same
// number/address (only written differently), saving must not fail with "already registered".
// A real change to someone else's number must still be refused.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('user edit with unchanged contact',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 async function seed(data:Record<string,unknown>){const ref=db.collection('users').doc(randomBytes(12).toString('hex'));refs.push(ref);await ref.set(data);return ref;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('saves when phone/email are unchanged, still blocks a real duplicate',async()=>{
  const digits=String(6000000000+Math.floor(Math.random()*999999999)).slice(0,10),other=String(Number(digits)+1);
  const admin=await seed({role:'admin',status:'active',email:`a${digits}@example.com`});
  const dt=await seed({role:'dietitian',status:'active',firstName:'Jyoti',lastName:'S',email:`Jyoti.${digits}@Example.com`,phone:digits});
  await seed({role:'client',status:'active',firstName:'Twin',lastName:'C',phone:`+91${digits}`});
  await seed({role:'client',status:'active',firstName:'Other',lastName:'C',phone:`+91${other}`});

  await updateNativeUser(db,admin.id,dt.id,{firstName:'Jyoti R',phone:`+91${digits}`,email:`jyoti.${digits}@example.com`});
  const saved=(await dt.get()).data()!;
  expect(saved.firstName).toBe('Jyoti R');
  expect(saved.phone).toBe(digits);
  expect(saved.email).toBe(`Jyoti.${digits}@Example.com`);

  await expect(updateNativeUser(db,admin.id,dt.id,{phone:`+91${other}`})).rejects.toMatchObject({status:409});
 });
});
