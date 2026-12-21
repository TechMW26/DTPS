import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {nativeTeamMe,nativeTeamOverview,writeNativeTeamPlacement} from '@/lib/db/repository/native-team';
import {nativeUserClientList} from '@/lib/db/repository/native-user-client-list';
import {nativeRmJourney} from '@/lib/db/repository/native-rm';

// DTPS hierarchy: a team lead sees and opens only their own team's clients; the manager above
// two team leads sees both teams; nobody can be placed under their own team member.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('team hierarchy access',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 async function seed(collection:string,data:Record<string,unknown>){const ref=db.collection(collection).doc(randomBytes(12).toString('hex'));refs.push(ref);await ref.set(data);return ref;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('shows each lead only their own team, the head both, and blocks loops',async()=>{
  const staff=(extra:Record<string,unknown>)=>seed('users',{role:'health_counselor',status:'active',firstName:'S',lastName:randomBytes(3).toString('hex'),...extra});
  const admin=await seed('users',{role:'admin',status:'active'});
  const head=await staff({position:'sales_head'});
  const tlA=await staff({position:'team_lead',reportsTo:head.id}),tlB=await staff({position:'team_lead',reportsTo:head.id});
  const hcA=await staff({reportsTo:tlA.id}),hcB=await staff({reportsTo:tlB.id});
  const cA=await seed('users',{role:'client',status:'active',firstName:'Client',lastName:'A',assignedHealthCounselor:hcA.id,createdAt:new Date()});
  await seed('unifiedpayments',{client:cA.id,status:'paid',expectedEndDate:new Date(Date.now()+20*86400000),createdAt:new Date()});
  const cB=await seed('users',{role:'client',status:'active',firstName:'Client',lastName:'B',assignedHealthCounselor:hcB.id,createdAt:new Date()});

  const a=await nativeTeamOverview(db,tlA.id);
  expect(a.members.map(m=>m.id)).toEqual([hcA.id]);
  expect(a.canEdit).toBe(true);
  expect(a.totals).toMatchObject({total:1,active:1,lead:0});
  expect((await nativeTeamOverview(db,tlB.id)).members.map(m=>m.id)).toEqual([hcB.id]);
  const h=await nativeTeamOverview(db,head.id);
  expect(h.members.map(m=>m.id).sort()).toEqual([tlA.id,tlB.id,hcA.id,hcB.id].sort());
  expect(h.canEdit).toBe(false);
  expect(h.totals).toMatchObject({total:2,active:1,lead:1});

  // Team member's client list = that member's My Clients; other teams are refused.
  expect((await nativeUserClientList(db,tlA.id,new URLSearchParams({viewAs:hcA.id}))).pagination.total).toBe(1);
  await expect(nativeUserClientList(db,tlA.id,new URLSearchParams({viewAs:hcB.id}))).rejects.toMatchObject({status:403});
  await expect(nativeUserClientList(db,hcA.id,new URLSearchParams({viewAs:hcB.id}))).rejects.toMatchObject({status:403});

  // Read-only journey: own team yes, other team no; head sees both.
  await expect(nativeRmJourney(db,tlA.id,cA.id)).resolves.toBeTruthy();
  await expect(nativeRmJourney(db,tlA.id,cB.id)).rejects.toMatchObject({status:403});
  await expect(nativeRmJourney(db,head.id,cB.id)).resolves.toBeTruthy();
  await expect(nativeRmJourney(db,hcA.id,cA.id)).rejects.toMatchObject({status:403});

  // Sidebar flag.
  expect((await nativeTeamMe(db,tlA.id)).hasTeam).toBe(true);
  expect((await nativeTeamMe(db,hcA.id)).hasTeam).toBe(false);

  // Placement: admin only, no loops, saved when valid.
  await expect(writeNativeTeamPlacement(db,head.id,{userId:hcA.id,position:null,reportsTo:tlB.id})).rejects.toMatchObject({status:403});
  await expect(writeNativeTeamPlacement(db,admin.id,{userId:head.id,position:'sales_head',reportsTo:hcA.id})).rejects.toThrow(/own team/);
  await writeNativeTeamPlacement(db,admin.id,{userId:hcA.id,position:null,reportsTo:tlB.id});
  expect((await nativeTeamOverview(db,tlB.id)).members.map(m=>m.id).sort()).toEqual([hcA.id,hcB.id].sort());
  expect((await nativeTeamOverview(db,tlA.id)).members).toHaveLength(0);
 });
});
