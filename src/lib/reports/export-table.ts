import {tableToCsv,type ReportTable} from './reporting';

function download(blob:Blob,fileName:string){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const safeName=(name:string)=>name.replace(/[^a-z0-9 _-]+/gi,'').trim().replace(/\s+/g,'-').toLowerCase()||'report';
const safeCell=(v:string|number)=>typeof v==='string'&&/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v)?`'${v}`:v;

/** CSV download of any report table. */
export function exportTableCsv(table:ReportTable,filtersLine:string){
 download(new Blob(['\uFEFF'+tableToCsv(table,filtersLine)],{type:'text/csv;charset=utf-8'}),`${safeName(table.title)}.csv`);
}

/** Excel download of any report table: title, filters, bold coloured header, totals row. */
export async function exportTableXlsx(table:ReportTable,filtersLine:string){
 const ExcelJS=(await import('exceljs')).default??(await import('exceljs'));
 const wb=new (ExcelJS as any).Workbook();
 const ws=wb.addWorksheet('Report',{views:[{state:'frozen',ySplit:3}]});
 const width=Math.max(1,table.columns.length);
 const fill=(argb:string)=>({type:'pattern',pattern:'solid',fgColor:{argb}});
 const thin={style:'thin',color:{argb:'FFD9D9D9'}},border={top:thin,left:thin,bottom:thin,right:thin};
 ws.addRow([table.title]);ws.mergeCells(1,1,1,width);ws.getRow(1).font={bold:true,size:14};
 ws.addRow([filtersLine]);ws.mergeCells(2,1,2,width);ws.getRow(2).font={italic:true,color:{argb:'FF595959'}};
 const head=ws.addRow(table.columns);head.font={bold:true,color:{argb:'FFFFFFFF'}};
 for(let i=1;i<=width;i++){head.getCell(i).fill=fill('FF2A9D8F');head.getCell(i).alignment={vertical:'middle',wrapText:true};}
 for(const row of table.rows)ws.addRow(row.map(safeCell));
 if(table.totals){const t=ws.addRow(table.totals.map(safeCell));t.font={bold:true};for(let i=1;i<=width;i++)t.getCell(i).fill=fill('FFF2F2F2');}
 for(let r=3;r<=ws.rowCount;r++)for(let i=1;i<=width;i++)ws.getRow(r).getCell(i).border=border;
 table.columns.forEach((c,i)=>{const longest=Math.max(c.length,...table.rows.slice(0,500).map(r=>String(r[i]??'').length));ws.getColumn(i+1).width=Math.min(40,Math.max(10,longest+2));});
 const buffer=await wb.xlsx.writeBuffer();
 download(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`${safeName(table.title)}.xlsx`);
}
