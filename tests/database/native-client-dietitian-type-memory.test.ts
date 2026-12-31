import {listNativeAdminClients} from '@/lib/db/repository/native-client-directory';

// In-memory check of the All Clients "Dietitian type" filter (no database needed).
// Same rule as the Clients report: primary = assignedDietitian, secondary = in assignedDietitians but not primary.
const dt='d'.repeat(24),other='e'.repeat(24);
const people:Record<string,any>={
 p:{firstName:'Primary',assignedDietitian:dt,assignedDietitians:[dt]},
 s:{firstName:'Secondary',assignedDietitian:other,assignedDietitians:[other,dt]},
 n:{firstName:'NoPrimary',assignedDietitians:[dt]},
 x:{firstName:'Other',assignedDietitian:other,assignedDietitians:[other]},
};
const ids=Object.keys(people).map((k,i)=>[k,String(i+1).repeat(24).slice(0,24)] as const);
const rows=ids.map(([k,id],i)=>({id,data:{role:'client',status:'active',createdAt:new Date(2026,0,i+1),...people[k]}}));
const idOf=Object.fromEntries(ids);
function test1(r:any,f:any):boolean{
 if(f.filters)return f.operator==='OR'?f.filters.some((c:any)=>test1(r,c)):f.filters.every((c:any)=>test1(r,c));
 const v=r.data[f.field];
 if(f.operator==='==')return v===f.value;
 if(f.operator==='array-contains')return Array.isArray(v)&&v.includes(f.value);
 if(f.operator==='>='||f.operator==='<=')return true;
 throw new Error('unexpected '+f.operator);
}
function query(list:any[]):any{
 const snap=(l:any[])=>({docs:l.map(r=>({id:r.id,exists:true,data:()=>r.data,get:(k:string)=>r.data[k]})),size:l.length});
 const q:any={
  where:(f:any,op?:any,v?:any)=>query(list.filter(r=>test1(r,op===undefined?f:{field:f,operator:op,value:v}))),
  orderBy:()=>q,offset:(n:number)=>query(list.slice(n)),limit:(n:number)=>query(list.slice(0,n)),select:()=>q,
  get:async()=>snap(list),count:()=>({get:async()=>({data:()=>({count:list.length})})}),
 };
 return q;
}
const db:any={
 collection:(name:string)=>name==='users'?query(rows):{...query([]),doc:()=>({get:async()=>({exists:false,get:()=>undefined})})},
 getAll:async(...refs:any[])=>refs.map((ref:any)=>{const r=rows.find(x=>x.id===ref.id);return {id:ref.id,exists:!!r,data:()=>r?.data};}),
};
db.collection=((orig)=>(name:string)=>{const c=orig(name);c.doc=(id:string)=>({id,get:async()=>({exists:false,get:()=>undefined})});return c;})(db.collection);
const list=async(extra:Record<string,string>)=>(await listNativeAdminClients(db,new URLSearchParams({dietitianId:dt,limit:'100',...extra}))).clients.map((c:any)=>c._id).sort();

test.each([
 ['primary',['p']],
 ['secondary',['s','n']],
 ['both',['p','s','n']],
])('dietitian type %s',async(type,keys)=>{
 expect(await list({dietitianType:type})).toEqual(keys.map(k=>idOf[k]).sort());
});
test('no dietitian type keeps the old meaning (primary or secondary)',async()=>{
 expect(await list({})).toEqual(['p','s','n'].map(k=>idOf[k]).sort());
});
test('secondary still works with search and gives the right total',async()=>{
 const r=await listNativeAdminClients(db,new URLSearchParams({dietitianId:dt,dietitianType:'secondary',search:'no',limit:'100'}));
 expect(r.clients.map((c:any)=>c._id)).toEqual([idOf.n]);expect(r.pagination.total).toBe(1);
});
