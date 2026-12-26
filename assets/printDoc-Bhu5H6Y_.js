import{D as e,S as t,_ as n,w as r,y as i}from"./index-DmOLtJ48.js";var a=`
.ps2{font-family:Almarai,'Segoe UI',Arial,sans-serif;color:#0F5132;direction:rtl;background:#fff}
.ps2 *{box-sizing:border-box}
.ps2 .inv-top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:12px;border-bottom:2px solid #0F5132}
.ps2 .inv-brand{display:flex;gap:10px;align-items:center}
.ps2 .inv-logo{width:44px;height:44px;border-radius:12px;background:#0F5132;color:#fff;display:grid;place-items:center;font-weight:800;font-size:18px;overflow:hidden}
.ps2 .inv-logo img{width:44px;height:44px;object-fit:contain;display:block;background:#fff}
.ps2 .inv-brand b{display:block;font-size:15px;color:#0F5132}
.ps2 .inv-brand span{display:block;font-size:11px;color:#6b7f74;margin-top:1px}
.ps2 .inv-title{text-align:end}
.ps2 .inv-title h2{margin:0 0 6px;font-size:19px;color:#0F5132}
.ps2 .inv-code{display:inline-flex;align-items:center;gap:8px;background:#EAF3EE;border:1px solid #C9E0D3;border-radius:10px;padding:5px 10px;font-size:10.5px;font-weight:700;color:#0F5132}
.ps2 .inv-code b{font-size:13.5px;color:#0B3D25}
.ps2 .inv-blocks{display:grid;gap:7px;margin:13px 0}
.ps2 .inv-block{background:#F7F5EE;border:1px solid #E6E1D2;border-radius:12px;padding:8px 6px;text-align:center;min-width:0}
.ps2 .inv-block span{display:block;font-size:10px;font-weight:700;color:#6b7f74}
.ps2 .inv-block b{display:block;font-size:12px;color:#0F5132;margin-top:3px;white-space:normal;word-break:break-word;line-height:1.5}
.ps2 .inv-block.hl{background:#0F5132;border-color:#0F5132}
.ps2 .inv-block.hl span{color:rgba(255,255,255,.92)}
.ps2 .inv-block.hl b{color:#fff}
.ps2 .inv-table{width:100%;border-collapse:collapse;font-size:11px}
.ps2 .inv-table th{background:#EAF3EE;color:#0F5132;font-size:10.5px;font-weight:800;padding:8px 6px;border:1px solid #CFE3D7;text-align:start;white-space:nowrap}
.ps2 .inv-table td{padding:7px 6px;border:1px solid #E6E1D2;vertical-align:middle;color:#1d3a2c}
.ps2 .inv-table td.nm{white-space:normal;font-weight:800;color:#0F5132}
.ps2 .inv-table tbody tr:nth-child(even) td{background:#FAF9F4}
.ps2 .inv-table thead{display:table-header-group}
.ps2 .inv-table tr{break-inside:avoid;page-break-inside:avoid}
.ps2 .c{text-align:center}
.ps2 .n{font-variant-numeric:tabular-nums}
.ps2 .inv-total{display:flex;justify-content:space-between;align-items:center;background:#0F5132;color:#fff;border-radius:12px;padding:10px 14px;margin-top:12px;font-size:12.5px;font-weight:800}
.ps2 .inv-total b{font-size:15px;color:#fff}
.ps2 .inv-note{display:flex;gap:6px;margin:10px 0 0;font-size:11px;color:#6b7f74}
.ps2 .inv-note b{color:#0F5132}
.ps2 .inv-sign{display:flex;gap:34px;margin-top:26px;font-size:10.5px;color:#6b7f74}
.ps2 .inv-sign>div{flex:1;border-top:1px dashed #C9C2AE;padding-top:7px;text-align:center}
.ps2 .inv-foot{margin-top:14px;padding-top:10px;border-top:1px dashed #DCD6C6;font-size:10px;color:#6b7f74;text-align:center}
@media print{
  .ps2 .inv-block.hl{background:#fff!important;border:1px solid #0F5132!important}
  .ps2 .inv-block.hl span{color:#374151!important}
  .ps2 .inv-block.hl b{color:#000!important}
  .ps2 .inv-total{background:#fff!important;color:#000!important;border:2px solid #0F5132!important}
  .ps2 .inv-total b{color:#000!important}
  .ps2 .inv-table th{background:#fff!important;color:#000!important;border:1px solid #0F5132!important}
  .ps2 .inv-table td{color:#000!important}
  .ps2 .inv-block{background:#fff!important;border:1px solid #C9C2AE!important}
  .ps2 .inv-block span{color:#374151!important}
  .ps2 .inv-block b{color:#000!important}
}
`,o=e=>String(e??``).replace(/[&<>"]/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`})[e]);function s(s,c){let l=(s.document_lines||[]).slice().sort((e,t)=>(e.position||0)-(t.position||0)),u=l.reduce((t,n)=>t+e(n.qty),0),d=s.suppliers?.name||s.production_sections?.name||s.reason||`—`,f=s.doc_type===`in`?`المورد`:s.doc_type===`out`?`القسم / خط الإنتاج`:`الجهة`,p=l.map((e,t)=>{let n=e.items;return`<tr>
      <td class="c n">${t+1}</td>
      <td class="n">${o(n?.code||``)}</td>
      <td class="n">${o(n?.barcode||`—`)}</td>
      <td class="nm">${o(n?.name||``)}</td>
      <td class="c n">${r(e.qty)}</td>
      <td class="c">${o(n?.units?.name||`قطعة`)}</td>
      <td class="c n">${e.counted_qty==null?`—`:r(e.counted_qty)}</td>
    </tr>`}).join(``),m=[[`رقم المستند`,s.doc_no],[f,d],[`التاريخ`,t(s.doc_date)],[`الحالة`,i[s.status]],[`عدد الأصناف`,String(l.length),`hl`]],h=`
  <div class="ps2">
    <div class="inv-top">
      <div class="inv-brand">
        <div class="inv-logo">${c.logo?`<img src="${o(c.logo)}" alt="">`:o((c.company||`ج`).trim().slice(0,1))}</div>
        <div><b>${o(c.company||`جلاسبي فارما`)}</b><span>نظام مخزن المطبوعات</span></div>
      </div>
      <div class="inv-title">
        <h2>${o(n[s.doc_type])}</h2>
        <div class="inv-code"><span>كود</span><b>${o(s.doc_no)}</b></div>
      </div>
    </div>

    <div class="inv-blocks" style="grid-template-columns:repeat(${m.length},minmax(0,1fr))">
      ${m.map(([e,t,n])=>`<div class="inv-block${n?` hl`:``}"><span>${o(e)}</span><b>${o(t)}</b></div>`).join(``)}
    </div>

    ${s.notes?`<div class="inv-note"><span>تعليق على المستند:</span><b>${o(s.notes)}</b></div>`:``}

    <table class="inv-table">
      <thead><tr>
        <th class="c">م</th><th>الكود</th><th>الباركود</th><th>الصنف</th>
        <th class="c">الكمية</th><th class="c">الوحدة</th><th class="c">الجرد</th>
      </tr></thead>
      <tbody>${p||`<tr><td colspan="7" class="c">لا توجد أصناف</td></tr>`}</tbody>
    </table>

    <div class="inv-total"><span>الإجمالي</span><b>${r(u)}</b></div>

    <div class="inv-sign">
      <div>أمين المخزن</div>
      <div>مروان — مدير المخزن</div>
      <div>المستلم</div>
    </div>

    <div class="inv-foot">${o(c.company||`جلاسبي فارما`)} · نظام مخزن المطبوعات — ${o(c.user||``)} · طُبع في ${new Date().toLocaleString(`ar-EG-u-nu-latn`)}</div>
  </div>`,g=document.createElement(`div`);g.className=`print-overlay`;let _=document.createElement(`div`);_.className=`print-sheet`,_.innerHTML=`<style>${a}</style>`+h;let v=document.createElement(`div`);v.className=`print-actions`;let y=document.createElement(`button`);y.className=`pa-print`,y.textContent=`طباعة`;let b=document.createElement(`button`);b.className=`pa-cancel`,b.textContent=`رجوع`,v.append(y,b),g.append(_,v),document.body.appendChild(g),document.body.classList.add(`print-preview`);let x=()=>{document.body.classList.remove(`print-mode`,`print-preview`),g.remove()};b.onclick=x,g.onclick=e=>{e.target===g&&x()},y.onclick=()=>{document.body.classList.add(`print-mode`);let e=()=>{window.removeEventListener(`afterprint`,e),setTimeout(x,300)};window.addEventListener(`afterprint`,e),window.print(),setTimeout(()=>{document.body.classList.contains(`print-mode`)&&x()},6e4)},y.focus()}export{s as t};