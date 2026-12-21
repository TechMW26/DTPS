import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {nativeActsFor} from '@/lib/db/repository/native-team-access';
import {readNativeUser} from '@/lib/db/repository/native-user-admin';
import {taskClientAccess} from '@/lib/db/repository/native-staff-tasks';
import {nativeFinanceClient} from '@/lib/db/repository/native-finance-access';
import {NativePlanEditor} from '@/lib/db/repository/native-plan-editor';
import {nativeClientAccess} from '@/lib/db/repository/native-admin-client-profile';

// DTPS hierarchy phase 2: a team lead works on their team's clients like the assigned member does.
// Other teams, heads (view only), money writes and client transfer stay closed.
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('team lead edit access',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 async function seed(collection:string,data:Record<string,unknown>){const ref=db.collection(collection).doc(randomBytes(12).toString('hex'));refs.push(ref);await ref.set(data);return ref;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('opens own team clients only, keeps heads and money writes closed',async()=>{
  const hc=(extra:Record<string,unknown>)=>seed('users',{role:'health_counselor',status:'active',firstName:'S',lastName:randomBytes(3).toString('hex'),...extra});
  const head=await hc({position:'sales_head'});
  const tlA=await hc({position:'team_lead',reportsTo:head.id}),tlB=await hc({position:'team_lead',reportsTo:head.id});
  const hcA=await hc({reportsTo:tlA.id}),hcB=await hc({reportsTo:tlB.id}),loner=await hc({});
  const cA=await seed('users',{role:'client',status:'active',firstName:'Client',lastName:'A',assignedHealthCounselor:hcA.id,createdAt:new Date()});
  const cB=await seed('users',{role:'client',status:'active',firstName:'Client',lastName:'B',assignedHealthCounselors:[hcB.id],createdAt:new Date()});

  // The helper: direct assignment as before; a team lead for their members; nobody else.
  await expect(nativeActsFor(db,hcA.id,[hcA.id])).resolves.toBe(true);
  await expect(nativeActsFor(db,tlA.id,[hcA.id])).resolves.toBe(true);
  await expect(nativeActsFor(db,tlA.id,[hcB.id])).resolves.toBe(false);
  await expect(nativeActsFor(db,head.id,[hcA.id])).resolves.toBe(false);
  await expect(nativeActsFor(db,loner.id,[hcA.id])).resolves.toBe(false);

  // Client profile read: own team yes, other team no, head no, normal staff unchanged.
  await expect(readNativeUser(db,tlA.id,cA.id)).resolves.toBeTruthy();
  await expect(readNativeUser(db,tlA.id,cB.id)).rejects.toMatchObject({status:403});
  await expect(readNativeUser(db,head.id,cA.id)).rejects.toMatchObject({status:403});
  await expect(readNativeUser(db,hcA.id,cA.id)).resolves.toBeTruthy();
  await expect(readNativeUser(db,hcA.id,cB.id)).rejects.toMatchObject({status:403});

  // Tasks: team lead may work on team clients (secondary assignment counts too).
  await expect(taskClientAccess(db,tlA.id,cA.id)).resolves.toBeTruthy();
  await expect(taskClientAccess(db,tlB.id,cB.id)).resolves.toBeTruthy();
  await expect(taskClientAccess(db,tlB.id,cA.id)).rejects.toMatchObject({status:403});

  // Money: a team lead can see payments but not create or change them.
  await expect(nativeFinanceClient(db,{id:tlA.id,role:'health_counselor'},cA.id,false)).resolves.toBeTruthy();
  await expect(nativeFinanceClient(db,{id:tlA.id,role:'health_counselor'},cA.id,true)).rejects.toMatchObject({status:403});

  // Client transfer stays admin only: the assignment path never lets a team lead in.
  await expect(nativeClientAccess(new NativePlanEditor(db),tlA.id,cA.id,false,false)).rejects.toMatchObject({status:403});
  await expect(nativeClientAccess(new NativePlanEditor(db),tlA.id,cA.id)).resolves.toBeTruthy();

  // Moving the member to another team moves the access with them.
  await hcA.update({reportsTo:tlB.id});
  await expect(readNativeUser(db,tlA.id,cA.id)).rejects.toMatchObject({status:403});
  await expect(readNativeUser(db,tlB.id,cA.id)).resolves.toBeTruthy();
 });
});
