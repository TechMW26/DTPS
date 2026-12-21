import type * as MongoTypes from '@/lib/db/mongo-types';
import {randomBytes} from 'node:crypto';
import {getNativeDatabase} from '@/lib/db/database';
import {nativeStaffStats} from '@/lib/db/repository/native-staff-dashboard';
import {nativeUserClientList} from '@/lib/db/repository/native-user-client-list';
import {listNativeAdminClients} from '@/lib/db/repository/native-client-directory';
import {nativeAdminStats} from '@/lib/db/repository/native-admin-stats';
import {nativeReportingDataset} from '@/lib/db/repository/native-reporting';
import {filterClients} from '@/lib/reports/reporting';

// Every screen that counts a staff member's clients must agree:
// DT/HC dashboard = My Clients = admin All Clients (filtered by that DT) = Reports (filtered by that DT).
const suite=process.env.DTPS_MONGODB_LOCAL_TEST?describe:describe.skip;
suite('client counts match on every screen',()=>{
 let db:ReturnType<typeof getNativeDatabase>;const refs:MongoTypes.DocumentReference[]=[];
 async function seed(collection:string,data:Record<string,unknown>){const ref=db.collection(collection).doc(randomBytes(12).toString('hex'));refs.push(ref);await ref.set(data);return ref;}
 beforeAll(()=>{db=getNativeDatabase();});afterAll(async()=>{for(const ref of refs)await ref.delete();await db.terminate();});
 it('uses one client scope and one live status everywhere',async()=>{
  const day=86400000,now=Date.now();
  const admin=await seed('users',{role:'admin',status:'active'}),dt=await seed('users',{role:'dietitian',status:'active'}),other=await seed('users',{role:'dietitian',status:'active'}),hc=await seed('users',{role:'health_counselor',status:'active'});
  // Saved status says active, but the client never paid: live status is lead.
  await seed('users',{role:'client',status:'active',clientStatus:'active',assignedDietitian:dt.id,assignedHealthCounselor:hc.id,createdAt:new Date()});
  // Paid and running: active (saved status is stale "lead").
  const running=await seed('users',{role:'client',status:'active',clientStatus:'lead',assignedDietitian:dt.id,createdAt:new Date()});
  await seed('unifiedpayments',{client:running.id,status:'paid',expectedEndDate:new Date(now+30*day),createdAt:new Date()});
  // Secondary assignment, plan ended: inactive (saved status is stale "active").
  const ended=await seed('users',{role:'client',status:'active',clientStatus:'active',assignedDietitian:other.id,assignedDietitians:[dt.id],assignedHealthCounselors:[hc.id],createdAt:new Date()});
  await seed('unifiedpayments',{client:ended.id,status:'paid',expectedEndDate:new Date(now-10*day),createdAt:new Date()});
  // Created by the DT but assigned to someone else: not the DT's client anywhere.
  await seed('users',{role:'client',status:'active',clientStatus:'lead',createdBy:{userId:dt.id},assignedDietitian:other.id,createdAt:new Date()});

  const stats:any=await nativeStaffStats(db,dt.id,'dietitian');
  const mine=(status?:string)=>nativeUserClientList(db,dt.id,new URLSearchParams(status?{status}:{})).then(r=>r.pagination.total);
  const allClients=(status?:string)=>listNativeAdminClients(db,new URLSearchParams({dietitianId:dt.id,...(status?{status}:{})})).then(r=>r.pagination.total);
  const report=filterClients(await nativeReportingDataset(db,admin.id),{dietitianId:dt.id} as any);
  const reportCount=(status?:string)=>report.filter(c=>!status||c.status===status).length;

  expect(stats.totalClients).toBe(3);
  for(const [key,status] of [['leadClients','lead'],['activeClients','active'],['inactiveClients','inactive']] as const){
   expect(stats[key]).toBe(1);
   expect(await mine(status)).toBe(stats[key]);
   expect(await allClients(status)).toBe(stats[key]);
   expect(reportCount(status)).toBe(stats[key]);
  }
  expect(await mine()).toBe(stats.totalClients);
  expect(await allClients()).toBe(stats.totalClients);
  expect(reportCount()).toBe(stats.totalClients);

  // Health counselor: dashboard = My Clients = All Clients filtered by HC (primary + secondary).
  const hcStats:any=await nativeStaffStats(db,hc.id,'health_counselor');
  const hcMine=(await nativeUserClientList(db,hc.id,new URLSearchParams())).pagination.total;
  const hcAll=(await listNativeAdminClients(db,new URLSearchParams({healthCounselorId:hc.id}))).pagination.total;
  expect(hcMine).toBe(2);expect(hcAll).toBe(hcMine);
  if(typeof hcStats.totalClients==='number')expect(hcStats.totalClients).toBe(hcMine);

  // Admin dashboard "active" = All Clients "Active" filter.
  const adminStats:any=await nativeAdminStats(db);
  expect(adminStats.activeClients).toBe((await listNativeAdminClients(db,new URLSearchParams({status:'active'}))).pagination.total);
 });
});
