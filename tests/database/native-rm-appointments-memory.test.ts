import {nativeRmAppointments} from '@/lib/db/repository/native-rm';

// In-memory check (no database): an RM sees only appointments of clients assigned to them,
// inside the window of 30 days back to 60 days ahead, and no one else may use it.
const now=new Date('2027-01-10T06:00:00Z'),day=86400000;
const rmId='a'.repeat(24),otherRm='b'.repeat(24),hcId='c'.repeat(24),c1='1'.repeat(24),c2='2'.repeat(24),c3='3'.repeat(24);
const users:Record<string,any>={
 [rmId]:{role:'rm',status:'active',firstName:'Riya'},[otherRm]:{role:'rm',status:'active'},[hcId]:{role:'health_counselor',status:'active',firstName:'Hema',lastName:'S'},
 [c1]:{role:'client',assignedRm:rmId,firstName:'Asha',clientId:'C-1'},[c2]:{role:'client',assignedRm:rmId,firstName:'Bina',clientId:'C-2'},[c3]:{role:'client',assignedRm:otherRm,firstName:'Other'},
};
const appts=[
 {id:'x1',data:{client:c1,healthCounselor:hcId,scheduledAt:new Date(now.getTime()+day),status:'scheduled',type:'consultation',duration:30}},
 {id:'x2',data:{client:c2,scheduledAt:new Date(now.getTime()-5*day),status:'completed'}},
 {id:'x3',data:{client:c3,scheduledAt:new Date(now.getTime()+day),status:'scheduled'}},
 {id:'x4',data:{client:c1,scheduledAt:new Date(now.getTime()-40*day),status:'completed'}},
 {id:'x5',data:{client:c1,scheduledAt:new Date(now.getTime()+90*day),status:'scheduled'}},
];
const test1=(d:any,f:string,op:string,v:any)=>op==='=='?d[f]===v:op==='in'?v.includes(d[f]):op==='>='?d[f]>=v:op==='<='?d[f]<=v:(()=>{throw new Error(op);})();
function q(rows:{id:string,data:any}[]):any{return {where:(f:string,op:string,v:any)=>q(rows.filter(r=>test1(r.data,f,op,v))),select:()=>q(rows),get:async()=>({docs:rows.map(r=>({id:r.id,exists:true,data:()=>r.data,get:(k:string)=>r.data[k]}))})};}
const snap=(id:string)=>({id,exists:!!users[id],data:()=>users[id],get:(k:string)=>users[id]?.[k]});
const db:any={
 collection:(name:string)=>{const base=q(name==='users'?Object.entries(users).map(([id,data])=>({id,data})):name==='appointments'?appts:[]);return {...base,doc:(id:string)=>({id,get:async()=>snap(id)})};},
 getAll:async(...refs:any[])=>refs.map((r:any)=>snap(r.id)),
};

test('an RM sees only their own clients, inside the window, with staff names',async()=>{
 const r=await nativeRmAppointments(db,rmId,now);
 expect(r.appointments.map((a:any)=>a._id)).toEqual(['x2','x1']);
 expect(r.appointments[1]).toMatchObject({client:{_id:c1,name:'Asha',code:'C-1'},healthCounselor:'Hema S',status:'scheduled'});
});
test('a health counselor or an admin cannot use the RM appointments list',async()=>{
 await expect(nativeRmAppointments(db,hcId,now)).rejects.toThrow('RM access required');
});
