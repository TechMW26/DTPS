import {type Pivot,pivotToMatrix,matrixToCsv} from './client-status-pivot';

// Status colours, matching the sheets the MIS team already uses (Excel ARGB).
export const STATUS_FILL:Record<string,string>={active:'FFF8CBAD',hold:'FFD9C3F0',inactive:'FFBDD7EE',lead:'FFF4C7DD'};
const OTHER_FILL='FFE7E6E6',SECTION_FILL='FFFFF2CC',TOTAL_FILL='FFF2F2F2',HEAD_FILL='FFE2EFDA';

function download(blob:Blob,fileName:string){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** Excel file laid out like the hand-made MIS report: coloured status groups, durations under them, totals. */
export async function exportClientReportXlsx(pivot:Pivot,opts:{title:string;filtersLine:string;firstHeader:string;fileName:string}){
 const {head1,head2,body}=pivotToMatrix(pivot,opts.firstHeader);
 const ExcelJS=(await import('exceljs')).default??(await import('exceljs'));
 const wb=new (ExcelJS as any).Workbook();
 const ws=wb.addWorksheet('Client Report',{views:[{state:'frozen',xSplit:1,ySplit:4}]});
 const width=head1.length;
 const thin={style:'thin',color:{argb:'FFBFBFBF'}};
 const border={top:thin,left:thin,bottom:thin,right:thin};
 const fill=(argb:string)=>({type:'pattern',pattern:'solid',fgColor:{argb}});

 ws.addRow([opts.title]);ws.mergeCells(1,1,1,width);
 ws.getRow(1).font={bold:true,size:14};
 ws.addRow([opts.filtersLine]);ws.mergeCells(2,1,2,width);
 ws.getRow(2).font={italic:true,color:{argb:'FF595959'}};
 const r1=ws.addRow(head1),r2=ws.addRow(head2);

 // Status group headers: merge across that status's durations and colour them.
 let col=2;
 for(const c of pivot.columns){
  const span=c.durations.length,color=STATUS_FILL[c.status]||OTHER_FILL;
  if(span>1)ws.mergeCells(3,col,3,col+span-1);
  for(let i=col;i<col+span;i++){r1.getCell(i).fill=fill(color);r2.getCell(i).fill=fill(color);}
  col+=span;
 }
 for(const c of pivot.columns){ws.mergeCells(3,col,4,col);r1.getCell(col).fill=fill(STATUS_FILL[c.status]||OTHER_FILL);col++;}
 ws.mergeCells(3,col,4,col);ws.mergeCells(3,1,4,1);
 for(const r of [r1,r2]){r.font={bold:true};r.alignment={horizontal:'center',vertical:'middle',wrapText:true};}
 r1.getCell(1).fill=fill(HEAD_FILL);r1.getCell(width).fill=fill(HEAD_FILL);

 for(const line of body){
  const row=ws.addRow(line.values);
  if(line.kind==='section'){ws.mergeCells(row.number,1,row.number,width);row.getCell(1).fill=fill(SECTION_FILL);row.font={bold:true};continue;}
  if(line.kind==='total'){row.font={bold:true};for(let i=1;i<=width;i++)row.getCell(i).fill=fill(TOTAL_FILL);}
  if(line.kind==='row'&&pivot.columns.length&&body.some(b=>b.kind==='sub'))row.font={bold:true};
  for(let i=2;i<=width;i++)row.getCell(i).alignment={horizontal:'center'};
  row.getCell(width).font={bold:true};
 }
 for(let r=3;r<=ws.rowCount;r++)for(let i=1;i<=width;i++)ws.getRow(r).getCell(i).border=border;
 ws.getColumn(1).width=Math.min(48,Math.max(22,...body.map(b=>String(b.values[0]??'').length+2)));
 for(let i=2;i<=width;i++)ws.getColumn(i).width=12;

 const buffer=await wb.xlsx.writeBuffer();
 download(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`${opts.fileName}.xlsx`);
}

export function exportClientReportCsv(pivot:Pivot,opts:{title:string;filtersLine:string;firstHeader:string;fileName:string}){
 const {head1,head2,body}=pivotToMatrix(pivot,opts.firstHeader);
 const csv=matrixToCsv([[opts.title],[opts.filtersLine],head1,head2,...body.map(b=>b.values)]);
 download(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}),`${opts.fileName}.csv`);
}
