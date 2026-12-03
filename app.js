(() => {
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const DB_NAME='confere_substratos_db', DB_VERSION=1;
let db, currentRows=[], currentGroups=[], currentMachines=[], selectedGroup=null, deferredInstall=null;
const today=()=>new Date().toLocaleDateString('en-CA');
const brDate=d=>d?new Date(d+'T12:00:00').toLocaleDateString('pt-BR'):'—';
const num=v=>{if(typeof v==='number')return v;let s=String(v??'').trim().replace(/\s/g,'');if(!s)return 0;if(s.includes(',')&&s.includes('.'))s=s.replace(/\./g,'').replace(',','.');else s=s.replace(',','.');return Number(s)||0};
const fmt=v=>Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;['days','requests','checks','leftovers'].forEach(n=>{if(!d.objectStoreNames.contains(n))d.createObjectStore(n,{keyPath:'id'})})};req.onsuccess=()=>{db=req.result;resolve(db)};req.onerror=()=>reject(req.error)})}
function store(name,mode='readonly'){return db.transaction(name,mode).objectStore(name)}
function all(name){return new Promise((res,rej)=>{const r=store(name).getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error)})}
function put(name,obj){return new Promise((res,rej)=>{const r=store(name,'readwrite').put(obj);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function del(name,id){return new Promise((res,rej)=>{const r=store(name,'readwrite').delete(id);r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}
function norm(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim()}
function machineName(s){const m=String(s).match(/MAQUINA\s*:\s*0?(\d+)\s*(.*)/i);return m?`MÁQUINA ${String(m[1]).padStart(2,'0')} ${m[2].trim()}`:String(s||'MÁQUINA NÃO IDENTIFICADA')}
function splitOFs(value){
 const raw=String(value??'').trim();
 if(!raw)return [];
 return raw.split(/[\/;,]+/).map(x=>x.trim()).filter(Boolean);
}
function itemOFs(item){
 return Array.isArray(item?.ofList)&&item.ofList.length?item.ofList:splitOFs(item?.of);
}
function headerIndexes(row){
 const h=row.map(v=>norm(v).replace(/[^A-Z0-9]+/g,' ').trim());
 const find=(fn)=>h.findIndex((v,i)=>v && fn(v,i));
 const map={
  order:find(v=>v==='ORDEM'||v.startsWith('ORDEM ')),
  substrate:find(v=>v==='SUB'||v.startsWith('SUBSTRATO')),
  ink:find(v=>v==='TINTA'),
  width:find(v=>v==='LARG'||v.startsWith('LARGURA')),
  thickness:find(v=>v==='ESP'||v.startsWith('ESPESSURA')),
  of:find(v=>v==='OF'||v.startsWith('OF ')),
  product:find(v=>v==='PRODUTO'||v.startsWith('PRODUTO')),
  colors:find(v=>v==='CORES'),
  sleeve:find(v=>v==='CAMISA'),
  kg:find(v=>v.startsWith('QUANT')),
  meters:find(v=>v==='METROS'||v.startsWith('METROS ')),
  time:find(v=>v.includes('TEMPO'))
 };
 return map.order>=0&&map.substrate>=0&&map.width>=0&&map.thickness>=0&&map.of>=0&&map.product>=0&&map.kg>=0?map:null;
}
function parseMachineMarker(text){
 const normalized=norm(text);
 const m=normalized.match(/\bMAQUINA\s*:?\s*(\d{1,2})\s*:?\s*([^\r\n]*)/i);
 if(!m)return null;
 const number=String(Number(m[1])).padStart(2,'0');
 const label=(m[2]||'').replace(/\bDATA\b.*$/i,'').trim();
 return `MÁQUINA ${number}${label?' '+label:''}`;
}
function parseScheduleDate(text){
 const m=String(text??'').match(/DATA\s*:\s*(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/i);
 if(!m)return null;
 return `${m[3]}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;
}
function parseSheet(rows){
 let machine='MÁQUINA NÃO IDENTIFICADA', headers=null, found=[], machines=[], scheduleDate=null;
 for(let i=0;i<rows.length;i++){
  const r=rows[i]||[];
  const joined=r.map(x=>String(x??'')).join(' ');
  const marker=parseMachineMarker(joined);
  if(marker){machine=marker;if(!machines.includes(machine))machines.push(machine);headers=null;const detectedDate=parseScheduleDate(joined);if(detectedDate)scheduleDate=detectedDate;continue}
  const detectedHeaders=headerIndexes(r);
  if(detectedHeaders){headers=detectedHeaders;continue}
  if(!headers)continue;
  const val=key=>headers[key]>=0?(r[headers[key]]??''):'';
  const ofValue=val('of'), product=String(val('product')??'').trim(), width=val('width'), thickness=val('thickness');
  if(ofValue===null||ofValue===undefined||String(ofValue).trim()===''||!product||String(width).trim()===''||String(thickness).trim()==='')continue;
  const ofList=splitOFs(ofValue);
  if(!ofList.length||!ofList.some(x=>/\d/.test(x)))continue;
  const ofText=ofList.join(' / ');
  const order=val('order');
  if(norm(order).includes('TOTAL')||norm(product).includes('PARADA DE MAQUINA'))continue;
  const kgValue=val('kg');
  found.push({
   id:crypto.randomUUID(),machine,order:String(order??'').trim(),
   substrate:String(val('substrate')??'').trim(),ink:String(val('ink')??'').trim(),
   width:String(width).trim(),thickness:String(thickness).trim(),of:ofText,ofList,
   product,colors:String(val('colors')??'').trim(),sleeve:String(val('sleeve')??'').trim(),
   kg:num(kgValue),meters:String(val('meters')??'').trim(),time:String(val('time')??'').trim()
  });
 }
 return {rows:found,date:scheduleDate,machines};
}
function parseCSV(text){return text.split(/\r?\n/).map(line=>line.split(';').length>1?line.split(';'):line.split(','))}
function groupRows(rows){
 const map=new Map();
 rows.forEach(r=>{const key=[r.machine,norm(r.substrate),norm(r.width),norm(r.thickness)].join('|');if(!map.has(key))map.set(key,{key,machine:r.machine,substrate:r.substrate,width:r.width,thickness:r.thickness,items:[],kg:0});const g=map.get(key);g.items.push(r);g.kg+=r.kg});
 return [...map.values()];
}
function dateRows(){return currentRows}
async function loadDay(date){
 const days=await all('days');const day=days.find(d=>d.date===date);
 currentRows=day?.rows||[];currentGroups=groupRows(currentRows);currentMachines=day?.machines||[...new Set(currentRows.map(r=>r.machine))];
 $('#importStatus').textContent=day?`Programação carregada: ${day.rows.length} OFs · importada em ${new Date(day.updatedAt).toLocaleString('pt-BR')}`:'Nenhuma programação carregada nesta data.';
 await renderAll();
}
async function importFile(){
 const file=$('#scheduleFile').files[0];if(!file){toast('Selecione a planilha Excel.');return}
 try{
  let parsed;
  if(file.name.toLowerCase().endsWith('.csv'))parsed=parseSheet(parseCSV(await file.text()));
  else {
   if(!window.XLSX)throw new Error('A biblioteca de leitura Excel não carregou. Conecte à internet e atualize a página.');
   const data=await file.arrayBuffer();
   const wb=XLSX.read(data,{type:'array',cellDates:false});
    if(!wb.SheetNames.length)throw new Error('O arquivo não possui planilhas.');
    parsed={rows:[],date:null,machines:[]};
    for(const sheetName of wb.SheetNames){
     const sheet=wb.Sheets[sheetName];
     if(!sheet||sheet['!type']==='chart'||!sheet['!ref'])continue;
     const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:true,blankrows:true});
     const candidate=parseSheet(rows);
     if(candidate.rows.length){parsed=candidate;break}
    }
  }
   if(!parsed.rows.length)throw new Error('Não encontrei linhas de OF em nenhuma aba. Confira se alguma aba contém os cabeçalhos ORDEM, SUB., LARG., ESP., OF, PRODUTO e QUANT (KG).');
  const date=parsed.date||$('#programDate').value||today();
  $('#programDate').value=date;
  const previous=(await all('days')).find(d=>d.date===date);
  if(previous&&!confirm(`Já existe uma programação em ${brDate(date)}. Substituir somente a programação deste dia? As requisições, conferências e sobras serão preservadas.`))return;
  await put('days',{id:date,date,rows:parsed.rows,machines:parsed.machines,updatedAt:new Date().toISOString(),fileName:file.name});
  currentRows=parsed.rows;currentGroups=groupRows(parsed.rows);currentMachines=parsed.machines;
  $('#importStatus').textContent=`${parsed.rows.reduce((n,r)=>n+itemOFs(r).length,0)} OFs em ${parsed.rows.length} linhas importadas de ${file.name} · ${brDate(date)}.`;
  toast(`Programação de ${brDate(date)} importada nas três abas.`);await renderAll();
 }catch(e){console.error(e);toast(e.message||'Erro ao importar.');}
}
function alreadyRequestedOFs(requests,date){return new Set(requests.filter(r=>r.date===date).flatMap(r=>r.items.flatMap(itemOFs)))}
async function renderConference(){
 const checks=await all('checks'), dayChecks=checks.filter(c=>c.date===$('#programDate').value);
 $('#ordersCount').textContent=`${currentRows.reduce((n,r)=>n+itemOFs(r).length,0)} OFs`;$('#presentCount').textContent=`${dayChecks.filter(c=>c.status==='Entregue').reduce((n,c)=>n+splitOFs(c.of).length,0)} entregues`;
 const machines=currentMachines.length?currentMachines:[...new Set(currentRows.map(r=>r.machine))];
 $('#leftMachine').innerHTML='<option value="">Selecione</option>'+machines.map(m=>`<option>${esc(m)}</option>`).join('');
 $('#machineGroups').innerHTML=machines.length?machines.map(machine=>{
  const rows=currentRows.filter(r=>r.machine===machine);
  return `<article class="machine-card"><div class="machine-title"><strong>${esc(machine)}</strong><small>${rows.reduce((n,r)=>n+itemOFs(r).length,0)} OF(s) · ${rows.length} linha(s)</small></div><div class="table-wrap"><table><thead><tr><th>ORDEM</th><th>SUB.</th><th>LARG.</th><th>ESP.</th><th>OF</th><th>PRODUTO</th><th>QUANT. (KG)</th><th>CONFERÊNCIA</th><th>AÇÃO</th></tr></thead><tbody>${rows.length?rows.map(r=>{const c=dayChecks.find(x=>x.of===r.of&&x.machine===r.machine);return `<tr><td>${esc(r.order)}</td><td>${esc(r.substrate)}</td><td>${esc(r.width)}</td><td>${esc(r.thickness)}</td><td><strong>${esc(r.of)}</strong></td><td>${esc(r.product)}</td><td>${fmt(r.kg)}</td><td>${c?`<span class="tag ${c.status==='Entregue'?'ok':'pending'}">${c.status} · ${fmt(c.weight)} kg</span>`:'<span class="tag pending">Pendente</span>'}</td><td><div class="row-actions"><button class="mini-btn good" data-check="${esc(r.of)}" data-machine="${esc(machine)}">Registrar entrega</button></div></td></tr>`}).join(''):'<tr><td colspan=9 class=empty-cell>Sem itens programados para esta máquina.</td></tr>'}</tbody></table></div></article>`
 }).join(''):'<div class="empty-state">Importe uma programação para visualizar as máquinas.</div>';
 $('#machineGroups').querySelectorAll('[data-check]').forEach(b=>b.onclick=()=>registerCheck(b.dataset.of,b.dataset.machine));
 const leftovers=(await all('leftovers')).filter(l=>l.status==='Pendente');
 $('#leftoversList').innerHTML=leftovers.length?leftovers.map(l=>`<div class="leftover-row"><div><strong>${esc(l.substrate)} · ${esc(l.width)} mm · ${esc(l.thickness)}</strong><br><span>${esc(l.machine)} · ${fmt(l.weight)} kg · origem ${brDate(l.date)}${l.of?' · OF '+esc(l.of):''}</span></div><div class="row-actions"><button class="mini-btn good" data-use="${l.id}">Marcar utilizada</button><span class="tag pending">Pendente</span></div></div>`).join(''):'<div class="empty-state">Nenhuma sobra pendente.</div>';
 $('#leftoversList').querySelectorAll('[data-use]').forEach(b=>b.onclick=async()=>{const l=leftovers.find(x=>x.id===b.dataset.use);l.status='Utilizada';l.usedDate=$('#programDate').value;await put('leftovers',l);await renderConference();toast('Utilização registrada. O histórico original foi preservado.')});
}
async function registerCheck(of,machine){
 const row=currentRows.find(r=>r.of===of&&r.machine===machine);if(!row)return;
 const value=prompt(`Peso recebido para OF ${of} (kg):`,String(row.kg).replace('.',','));if(value===null)return;
 const weight=num(value);if(weight<=0){toast('Informe um peso válido.');return}
 const date=$('#programDate').value;await put('checks',{id:`${date}|${machine}|${of}`,date,machine,of,status:'Entregue',weight,updatedAt:new Date().toISOString()});await renderConference();toast('Entrega registrada.');
}
async function renderMaterials(){
 const requests=await all('requests'), date=$('#programDate').value, requested=alreadyRequestedOFs(requests,date);
 const eligible=currentGroups.filter(g=>g.items.some(i=>!itemOFs(i).some(of=>requested.has(of))));
 $('#groupsCount').textContent=`${eligible.length} pedidos disponíveis`;
 $('#materialGroups').innerHTML=eligible.length?eligible.map(g=>{const done=g.items.filter(i=>itemOFs(i).some(of=>requested.has(of)));const items=g.items.filter(i=>!itemOFs(i).some(of=>requested.has(of)));const kg=items.reduce((s,i)=>s+i.kg,0);return `<article class="group-card"><div class="group-top"><div><h3>${esc(g.machine)} · ${esc(g.substrate)} ${esc(g.width)} mm · ${esc(g.thickness)}</h3><div class="group-meta"><span>SUBSTRATO: ${esc(g.substrate)}</span><span>LARGURA: ${esc(g.width)} mm</span><span>ESPESSURA: ${esc(g.thickness)}</span><span>${items.reduce((n,i)=>n+itemOFs(i).length,0)} OF(s)</span></div></div><span class="tag ${done.length?'pending':'ok'}">${done.length?'Parcialmente solicitado':'Disponível'}</span></div><div class="group-ofs"><strong>OFs:</strong> ${items.flatMap(itemOFs).map(esc).join(' / ')}</div><div class="group-descriptions">${items.map(i=>`<div><strong>${esc(itemOFs(i).join(' / '))}:</strong> ${esc(i.product)}</div>`).join('')}</div><div class="group-bottom"><div><small class="muted">Peso total das OFs disponíveis</small><div class="weight">${fmt(kg)} kg</div></div><button class="btn btn-primary" data-request="${esc(g.key)}">Solicitar material</button></div></article>`}).join(''):'<div class="empty-state">Nenhum pedido disponível. Importe uma programação ou verifique se as OFs já foram solicitadas.</div>';
 $('#materialGroups').querySelectorAll('[data-request]').forEach(b=>b.onclick=()=>openRequest(currentGroups.find(g=>g.key===b.dataset.request)));
}
async function openRequest(g){
 const reqs=await all('requests'), date=$('#programDate').value, requested=alreadyRequestedOFs(reqs,date);
 const items=g.items.filter(i=>!itemOFs(i).some(of=>requested.has(of)));if(!items.length){toast('Todas as OFs deste grupo já foram solicitadas.');return}
 selectedGroup={...g,items,kg:items.reduce((s,i)=>s+i.kg,0)};
 $('#requestDetails').innerHTML=`<strong>${esc(g.machine)}</strong><br>Material: ${esc(g.substrate)} · ${esc(g.width)} mm · ${esc(g.thickness)}<br>OFs: ${items.flatMap(itemOFs).map(esc).join(' / ')}<br>${items.map(i=>`${esc(itemOFs(i).join(' / '))} — ${esc(i.product)}`).join('<br>')}`;
 $('#requestWeight').value=selectedGroup.kg.toFixed(2);$('#requestDialog').showModal();
}
async function confirmRequest(e){
 e.preventDefault();if(!selectedGroup)return;const weight=num($('#requestWeight').value);if(weight<=0){toast('Peso inválido.');return}
 const date=$('#programDate').value, existing=await all('requests'), requested=alreadyRequestedOFs(existing,date);
 if(selectedGroup.items.some(i=>itemOFs(i).some(of=>requested.has(of)))){toast('Uma ou mais OFs já foram solicitadas.');$('#requestDialog').close();return}
 const req={id:crypto.randomUUID(),date,machine:selectedGroup.machine,substrate:selectedGroup.substrate,width:selectedGroup.width,thickness:selectedGroup.thickness,items:selectedGroup.items.map(i=>({of:i.of,ofList:itemOFs(i),product:i.product,kg:i.kg})),weight,status:'Na requisição',createdAt:new Date().toISOString()};
 await put('requests',req);$('#requestDialog').close();selectedGroup=null;await renderAll();toast('Pedido adicionado à requisição e ao histórico de BOPP.');
}
async function renderRequisition(){
 const date=$('#programDate').value, requests=(await all('requests')).filter(r=>r.date===date);
 $('#docDate').textContent=brDate(date);$('#docProgram').textContent=brDate(date);
 const total=requests.reduce((s,r)=>s+r.weight,0);$('#docTotal').textContent=`${fmt(total)} kg`;
 $('#requisitionTable').innerHTML=requests.length?`<table class="doc-table"><thead><tr><th>OF</th><th>MQ</th><th>LARG.</th><th>MATERIAL</th><th>DESCRIÇÃO DO PRODUTO</th><th>QTD SOLICITADA</th><th>QTD BOP</th><th>QTD RESERVADA</th><th>LOTE</th><th>QTD BAIXADA</th><th>QTD DEVOLVIDA</th></tr></thead><tbody>${requests.map(r=>`<tr><td>${r.items.flatMap(itemOFs).map(esc).join(' / ')}</td><td>${esc(r.machine.replace('MÁQUINA ',''))}</td><td>${esc(r.width)}</td><td>${esc(r.substrate)}</td><td>${r.items.map(i=>`${esc(itemOFs(i).join(' / '))} — ${esc(i.product)}`).join('<br>')}<br><small>ESP.: ${esc(r.thickness)}</small></td><td style="text-align:right">${fmt(r.weight)}</td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}</tbody></table>`:'<div class="empty-state">Nenhum pedido confirmado para esta data.</div>';
 const allReq=(await all('requests')).sort((a,b)=>b.date.localeCompare(a.date));
 $('#boppHistory').innerHTML=allReq.length?allReq.map(r=>`<div class="history-card"><div><strong>${brDate(r.date)} · ${esc(r.machine)}</strong><small>OFs ${r.items.flatMap(itemOFs).map(esc).join(' / ')} · ${esc(r.substrate)} · ${esc(r.width)} mm · ${esc(r.thickness)} · ${fmt(r.weight)} kg</small></div><span class="tag sent">Guardada</span></div>`).join(''):'<div class="empty-state">O histórico de requisições aparecerá aqui.</div>';
}
async function renderHistory(){
 const days=(await all('days')).sort((a,b)=>b.date.localeCompare(a.date));
 const reqs=await all('requests'), checks=await all('checks'), leftovers=await all('leftovers');
 $('#dayHistory').innerHTML=days.length?days.map(d=>`<div class="history-card"><div><strong>${brDate(d.date)}</strong><small>${d.rows.reduce((n,r)=>n+itemOFs(r).length,0)} OFs · ${reqs.filter(r=>r.date===d.date).length} pedidos BOPP · ${checks.filter(c=>c.date===d.date).length} conferências · ${leftovers.filter(l=>l.date===d.date).length} sobras registradas</small></div><button class="mini-btn" data-open-day="${d.date}">Abrir dia</button></div>`).join(''):'<div class="empty-state">Ainda não há dias arquivados.</div>';
 $('#dayHistory').querySelectorAll('[data-open-day]').forEach(b=>b.onclick=()=>{$('#programDate').value=b.dataset.openDay;loadDay(b.dataset.openDay);$('.tab[data-tab="conferencia"]').click()});
}
async function renderAll(){await renderConference();await renderMaterials();await renderRequisition();await renderHistory()}
function switchTab(name){$$('.tab').forEach(t=>t.classList.toggle('active',t.dataset.tab===name));$$('.tab-panel').forEach(p=>p.classList.toggle('active',p.id===`tab-${name}`))}
$$('.tab').forEach(t=>t.addEventListener('click',()=>switchTab(t.dataset.tab)));
$('#importBtn').addEventListener('click',importFile);$('#programDate').addEventListener('change',()=>loadDay($('#programDate').value));
$('#requestForm').addEventListener('submit',confirmRequest);$('#printBtn').addEventListener('click',()=>window.print());
$('#leftoverForm').addEventListener('submit',async e=>{e.preventDefault();const date=$('#programDate').value;await put('leftovers',{id:crypto.randomUUID(),date,machine:$('#leftMachine').value,substrate:$('#leftSub').value.trim(),width:$('#leftWidth').value,thickness:$('#leftThickness').value.trim(),weight:num($('#leftWeight').value),of:$('#leftOF').value.trim(),status:'Pendente',createdAt:new Date().toISOString()});e.target.reset();await renderConference();await renderHistory();toast('Sobra registrada. Ela continuará pendente para o próximo dia.')});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('#installBtn').hidden=false});
$('#installBtn').addEventListener('click',async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$('#installBtn').hidden=true});
window.addEventListener('online',()=>$('#connection').textContent='● Online');window.addEventListener('offline',()=>$('#connection').textContent='● Offline');
(async()=>{await openDB();$('#programDate').value=today();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});await loadDay(today());})();
})();