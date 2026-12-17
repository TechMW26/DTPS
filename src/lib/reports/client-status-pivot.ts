// Turns the client report counts into the pivot table the MIS team builds by hand in Excel:
// rows = dietitian (and plan), columns = client status x plan duration, with totals.
export interface PivotSourceRow{dt:string;role?:'primary'|'secondary';plan:string;status:string;duration:string;count:number}
export interface PivotDietitian{id:string;name:string;status:'active'|'inactive'}
export type PivotView='dt'|'dt-plan'|'plan';
/** statuses: the client statuses to show as columns; empty means all of them. */
/** assignment: count clients under their primary dietitian, their secondary dietitians, or both (missing = primary). */
export type PivotAssignment='primary'|'secondary'|'both';
export interface PivotFilters{dtStatus:'all'|'active'|'inactive';dietitianId:string;plan:string;statuses:string[];view:PivotView;assignment?:PivotAssignment}
export interface PivotColumn{status:string;durations:string[]}
export interface PivotLine{kind:'row'|'sub'|'total';label:string;cells:Record<string,number>;statusTotals:Record<string,number>;total:number}
export interface PivotSection{title:string;lines:PivotLine[]}
export interface Pivot{columns:PivotColumn[];sections:PivotSection[];grand:PivotLine;showSectionTotals:boolean}

export const NO_PLAN_LABEL='No Plan Purchased, Only Registered.';
const STATUS_ORDER=['active','hold','inactive','lead'];
export const statusLabel=(status:string)=>status.replace(/_/g,' ').replace(/\b([a-z])/g,(m)=>m.toUpperCase());
export const cellKey=(status:string,duration:string)=>`${status}|${duration}`;

/** Days in a duration label, for ordering columns: 10 Days, 1 Month, 2 Months... "No plan" goes last. */
export function durationDays(label:string){
 const m=/^(\d+(?:\.\d+)?)\s*(day|week|month|year)s?$/i.exec(label.trim());
 if(!m)return Number.MAX_SAFE_INTEGER;
 const n=Number(m[1]),unit=m[2].toLowerCase();
 return n*(unit==='day'?1:unit==='week'?7:unit==='month'?30:365);
}
const statusRank=(s:string)=>{const i=STATUS_ORDER.indexOf(s);return i<0?STATUS_ORDER.length:i;};
const byPlanName=(a:string,b:string)=>(a===NO_PLAN_LABEL?1:0)-(b===NO_PLAN_LABEL?1:0)||a.localeCompare(b);

function emptyLine(kind:PivotLine['kind'],label:string):PivotLine{return {kind,label,cells:{},statusTotals:{},total:0};}
function add(line:PivotLine,row:PivotSourceRow){
 const key=cellKey(row.status,row.duration);
 line.cells[key]=(line.cells[key]||0)+row.count;
 line.statusTotals[row.status]=(line.statusTotals[row.status]||0)+row.count;
 line.total+=row.count;
}

export function buildPivot(rows:PivotSourceRow[],dietitians:PivotDietitian[],filters:PivotFilters):Pivot{
 const people=new Map(dietitians.map(d=>[d.id,d]));
 const dtStatusOf=(id:string)=>id?people.get(id)?.status??'inactive':'none';
 const kept=rows.filter(r=>
  (filters.assignment==='both'||(r.role||'primary')===(filters.assignment||'primary'))&&
  (filters.dtStatus==='all'||dtStatusOf(r.dt)===filters.dtStatus)&&
  (!filters.dietitianId||r.dt===filters.dietitianId)&&
  (!filters.plan||r.plan===filters.plan)&&
  (!filters.statuses.length||filters.statuses.includes(r.status)));

 const durations=new Map<string,Set<string>>();
 for(const r of kept){if(!durations.has(r.status))durations.set(r.status,new Set());durations.get(r.status)!.add(r.duration);}
 const columns=[...durations.entries()].sort((a,b)=>statusRank(a[0])-statusRank(b[0])||a[0].localeCompare(b[0]))
  .map(([status,set])=>({status,durations:[...set].sort((a,b)=>durationDays(a)-durationDays(b)||a.localeCompare(b))}));

 const grand=emptyLine('total','Grand Total');
 kept.forEach(r=>add(grand,r));

 if(filters.view==='plan'){
  const byPlan=new Map<string,PivotLine>();
  for(const r of kept){if(!byPlan.has(r.plan))byPlan.set(r.plan,emptyLine('row',r.plan));add(byPlan.get(r.plan)!,r);}
  const lines=[...byPlan.values()].sort((a,b)=>byPlanName(a.label,b.label));
  return {columns,sections:lines.length?[{title:'',lines}]:[],grand,showSectionTotals:false};
 }

 const groups:Array<{key:'active'|'inactive'|'none';title:string}>=[{key:'active',title:'Active DT'},{key:'inactive',title:'Inactive DT'},{key:'none',title:'No DT assigned'}];
 const sections:PivotSection[]=[];
 for(const group of groups){
  const inGroup=kept.filter(r=>dtStatusOf(r.dt)===group.key);
  if(!inGroup.length)continue;
  const byDt=new Map<string,PivotSourceRow[]>();
  for(const r of inGroup){if(!byDt.has(r.dt))byDt.set(r.dt,[]);byDt.get(r.dt)!.push(r);}
  const nameOf=(id:string)=>id?people.get(id)?.name||'Unknown dietitian':'Not assigned';
  const lines:PivotLine[]=[];
  for(const [dt,list] of [...byDt.entries()].sort((a,b)=>nameOf(a[0]).localeCompare(nameOf(b[0])))){
   const dtLine=emptyLine('row',nameOf(dt));
   list.forEach(r=>add(dtLine,r));
   if(filters.view==='dt-plan'){
    const byPlan=new Map<string,PivotLine>();
    for(const r of list){if(!byPlan.has(r.plan))byPlan.set(r.plan,emptyLine('sub',r.plan));add(byPlan.get(r.plan)!,r);}
    lines.push({...dtLine,kind:'row',label:dtLine.label});
    lines.push(...[...byPlan.values()].sort((a,b)=>byPlanName(a.label,b.label)));
   }else lines.push(dtLine);
  }
  const total=emptyLine('total',`${group.title} Total`);
  inGroup.forEach(r=>add(total,r));
  lines.push(total);
  sections.push({title:group.title,lines});
 }
 return {columns,sections,grand,showSectionTotals:true};
}

/** The same table as plain rows (two header rows, then the body), for CSV and Excel export. */
export function pivotToMatrix(pivot:Pivot,firstHeader:string){
 const head1:string[]=[firstHeader],head2:string[]=[''];
 for(const c of pivot.columns){c.durations.forEach((d,i)=>{head1.push(i===0?statusLabel(c.status):'');head2.push(d);});}
 for(const c of pivot.columns){head1.push(`${statusLabel(c.status)} Total`);head2.push('');}
 head1.push('Grand Total');head2.push('');
 const body:Array<{kind:PivotLine['kind']|'section';values:Array<string|number|null>}>=[];
 const valuesOf=(line:PivotLine,label:string)=>[label,
  ...pivot.columns.flatMap(c=>c.durations.map(d=>line.cells[cellKey(c.status,d)]||null)),
  ...pivot.columns.map(c=>line.statusTotals[c.status]||null),line.total||0];
 for(const s of pivot.sections){
  if(s.title)body.push({kind:'section',values:[s.title]});
  for(const l of s.lines)body.push({kind:l.kind,values:valuesOf(l,l.kind==='sub'?`   ${l.label}`:l.label)});
 }
 body.push({kind:'total',values:valuesOf(pivot.grand,'Grand Total')});
 return {head1,head2,body};
}

export function matrixToCsv(lines:Array<Array<string|number|null>>){
 const cell=(v:string|number|null)=>{let s=v===null||v===undefined?'':String(v);if(typeof v==='string'&&/^[=+\-@]/.test(s.trim()))s=`'${s}`;return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};
 return lines.map(l=>l.map(cell).join(',')).join('\r\n');
}
