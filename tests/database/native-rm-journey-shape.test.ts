import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {nativeRmJourney} from '@/lib/db/repository/native-rm';

// Client journey: older client records keep some history lists as a map ({0:..,1:..}) or a single id
// instead of an array. The journey must still open for them instead of failing with a server error.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('client journey with older record shapes',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 async function seed(data:Record<string,unknown>){const ref=db.collection('users').doc(randomBytes(12).toString('hex'));refs.push(ref);await ref.set(data);return ref;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('opens when history lists are stored as maps or single ids',async()=>{
  const admin=await seed({role:'admin',status:'active',firstName:'A',lastName:'Admin'});
  const dt=await seed({role:'dietitian',status:'active',firstName:'D',lastName:'Diet'});
  const at=new Date('2026-01-05T10:00:00Z');
  const client=await seed({role:'client',status:'active',firstName:'Old',lastName:'Shape',createdAt:at,
   assignedDietitian:dt.id,assignedDietitians:dt.id,assignedHealthCounselors:{0:dt.id},
   holdStatusHistory:{0:{action:'hold',timestamp:at,performedBy:dt.id,reason:'Travel'}},
   clientStatusHistory:{0:{previousStatus:'lead',newStatus:'active',timestamp:at}}});

  const j=await nativeRmJourney(db,admin.id,client.id);
  expect(j.client.name).toBe('Old Shape');
  expect(j.events.map(e=>e.title)).toEqual(expect.arrayContaining(['Plan put on hold','Status: lead -> active']));
  expect(j.team.secondaryHealthCounselors).toEqual(['D Diet']);
  expect(j.team.secondaryDietitians).toEqual([]);
 });
});
