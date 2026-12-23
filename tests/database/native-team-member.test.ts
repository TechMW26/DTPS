import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {nativeTeamMemberProfile} from '@/lib/db/repository/native-team';
import {readNativeProfessionalDetail} from '@/lib/db/repository/native-admin-professional-detail';

// My Team "View": a team lead sees a team member's profile page (same data as the admin page),
// only for people in their own team. The admin page itself stays admin only.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('team member profile page',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 async function seed(data:Record<string,unknown>){const ref=db.collection('users').doc(randomBytes(12).toString('hex'));refs.push(ref);await ref.set(data);return ref;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('opens own team member, refuses others',async()=>{
  const hc=(extra:Record<string,unknown>)=>seed({role:'health_counselor',status:'active',firstName:'S',lastName:randomBytes(3).toString('hex'),...extra});
  const head=await hc({position:'sales_head'});
  const tlA=await hc({position:'team_lead',reportsTo:head.id}),tlB=await hc({position:'team_lead'});
  const member=await hc({reportsTo:tlA.id,email:'ravi@example.com'}),other=await hc({reportsTo:tlB.id});
  await seed({role:'client',status:'active',firstName:'C',lastName:'A',assignedHealthCounselor:member.id,createdAt:new Date()});

  const page=await nativeTeamMemberProfile(db,tlA.id,member.id);
  expect(page.counselor).toMatchObject({_id:member.id,email:'ravi@example.com'});
  expect(page.clients).toHaveLength(1);
  expect(page.clientBase).toBe('/health-counselor/clients');
  expect((await nativeTeamMemberProfile(db,head.id,member.id)).clientBase).toBe('/team/clients');

  await expect(nativeTeamMemberProfile(db,tlA.id,other.id)).rejects.toMatchObject({status:403});
  await expect(nativeTeamMemberProfile(db,member.id,tlA.id)).rejects.toMatchObject({status:403});
  await expect(readNativeProfessionalDetail(db,tlA.id,member.id,true)).rejects.toMatchObject({status:403});
 });
});
