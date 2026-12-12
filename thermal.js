// Termografía multipunto. Sin límites técnicos predeterminados.
const escapeText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function thermalState(p){
 if(p.temperature===null)return 'No medido';
 if(!p.criteria||!p.comparable)return 'Sin evaluar';
 const delta=p.temperature-p.criteria.base;
 return delta>=p.criteria.critical?'Crítica':delta>=p.criteria.alarm?'Alarma':delta>=p.criteria.watch?'Observación':'Normal';
}
export function bogotaMeasurementTime(now=new Date()){return new Intl.DateTimeFormat('en-GB',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);}
export function thermalDateLabel(data){return `${data.date} · ${data.measurementTime||'Hora no registrada'}`;}
export function compareThermalTime(a,b){return a.date.localeCompare(b.date)||(a.measurementTime||'').localeCompare(b.measurementTime||'');}
export function validateThermal(input){
 const fail=m=>{throw Object.assign(new Error(m),{status:400});};
 const text=(v,label,max=500)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Completa '+label);return v.trim();};
 const number=(v,label)=>{if(typeof v!=='number'||!Number.isFinite(v))fail('Valor inválido: '+label);return v;};
 if(!Array.isArray(input)||!input.length||input.length>100)fail('Registra entre 1 y 100 puntos');
 const ids=new Set(),names=new Set();
 return input.map(raw=>{
  const id=text(raw.id,'identificador del punto',100),name=text(raw.name,'nombre del punto',150);
  if(ids.has(id)||names.has(name.toUpperCase()))fail('No repitas identificadores ni nombres de puntos');ids.add(id);names.add(name.toUpperCase());
  const temperature=raw.temperature===null?null:number(raw.temperature,'temperatura');if(temperature!==null&&temperature< -273.15)fail('Temperatura imposible');
  const note=typeof raw.note==='string'?raw.note.trim():'';if(note.length>2000)fail('Observación demasiado larga');if(temperature===null&&!note)fail('Explica por qué no se midió el punto '+name);
  let criteria=null;
  if(raw.criteria){const c=raw.criteria;criteria={base:number(c.base,'base'),watch:number(c.watch,'observación'),alarm:number(c.alarm,'alarma'),critical:number(c.critical,'crítica'),reference:text(c.reference,'criterio y condiciones de referencia',2000)};if(criteria.base< -273.15||!(criteria.watch>0&&criteria.watch<criteria.alarm&&criteria.alarm<criteria.critical))fail('Los incrementos deben ser positivos: observación < alarma < crítica');}
  return {id,name,temperature,note,comparable:raw.comparable===true,criteria};
 });
}
function readings(records,equipmentId,pointId){return records.filter(r=>r.data.technique==='Termografía'&&r.data.equipmentId===equipmentId).flatMap(r=>(r.data.thermalPoints||[]).filter(p=>p.id===pointId).map(p=>({...p,date:r.data.date,measurementTime:r.data.measurementTime}))).sort(compareThermalTime);}
function trendHTML(rows){
 if(!rows.length)return '<p>Todavía no hay lecturas guardadas de este punto.</p>';
 const measured=rows.filter(p=>p.temperature!==null),vals=measured.map(p=>p.temperature);let graph='';
 if(vals.length){const lo=Math.min(...vals)-2,hi=Math.max(...vals)+2,x=i=>50+i*490/Math.max(1,vals.length-1),y=v=>150-(v-lo)/(hi-lo)*110;
 graph=`<svg viewBox="0 0 600 200" role="img" aria-label="Tendencia térmica del punto" style="width:100%;max-width:800px"><text x="0" y="35">${hi} °C</text><text x="0" y="155">${lo} °C</text><polyline fill="none" stroke="#2563eb" stroke-width="2" points="${vals.map((v,i)=>`${x(i)},${y(v)}`).join(' ')}"/>${measured.map((r,i)=>`<circle cx="${x(i)}" cy="${y(r.temperature)}" r="4" fill="#2563eb"><title>${escapeText(thermalDateLabel(r))}: ${r.temperature} °C</title></circle>`).join('')}<text x="50" y="185">${escapeText(thermalDateLabel(measured[0]))}</text><text x="590" text-anchor="end" y="185">${escapeText(thermalDateLabel(measured.at(-1)))}</text></svg>`;}
 return graph+'<p class="field-help">Muestras ordenadas por fecha y hora (Colombia); separación no proporcional al tiempo. Los estados usan el criterio guardado con cada inspección. No comparar condiciones incompatibles.</p><div class="table-wrap"><table><thead><tr><th>Fecha y hora (Colombia)</th><th>°C</th><th>Base °C</th><th>Δ °C</th><th>Criticidad térmica</th><th>Observación</th></tr></thead><tbody>'+rows.map(p=>`<tr><td>${escapeText(thermalDateLabel(p))}</td><td>${p.temperature??'No medido'}</td><td>${p.criteria?.base??'—'}</td><td>${p.temperature!==null&&p.criteria?(p.temperature-p.criteria.base).toFixed(1):'—'}</td><td>${thermalState(p)}</td><td>${escapeText(p.note)}</td></tr>`).join('')+'</tbody></table></div>';
}
export function thermalSummary(points){return points.map(p=>({name:p.name,value:`${p.temperature===null?'No medido':p.temperature+' °C'} | ${thermalState(p)} | Base: ${p.criteria?.base??'sin definir'} | Δ observación/alarma/crítica: ${p.criteria?[p.criteria.watch,p.criteria.alarm,p.criteria.critical].join('/'):'sin definir'} | Criterio: ${p.criteria?.reference||''} | ${p.note}`,unit:''}));}
export function thermalTrendGroups(records,catalog=[]){
 const groups=new Map(),normalized=name=>String(name||'Sin nombre').trim().toLocaleUpperCase('es');
 function equipment(key,code){if(!groups.has(key))groups.set(key,{key,code,points:new Map()});return groups.get(key);}
 function point(group,p,configured=false){
  // Un identificador reutilizado con otro nombre no debe mezclar las dos series.
  const key=JSON.stringify([p.id||null,normalized(p.name)]);
  if(!group.points.has(key))group.points.set(key,{key,id:p.id,name:p.name||'Sin nombre',configured:false,active:false,rows:[],recordIds:[]});
  const entry=group.points.get(key);if(configured){entry.configured=true;entry.active=p.active!==false;entry.name=p.name||entry.name;}return entry;
 }
 for(const e of catalog){const group=equipment('id:'+e.id,e.code||e.name||e.id);let config=[];
  try{config=typeof e.thermalConfig==='string'?JSON.parse(e.thermalConfig):e.thermalConfig||[];}catch{/* El histórico sigue disponible si un catálogo antiguo no es legible. */}
  if(Array.isArray(config))for(const p of config)point(group,p,true);
 }
 for(const r of records){const d=r.data;if(d?.technique!=='Termografía')continue;
  const matches=catalog.filter(e=>e.code===d.equipment),id=d.equipmentId||(matches.length===1?matches[0].id:null);
  const group=equipment(id?'id:'+id:'legacy:'+d.equipment,catalog.find(e=>e.id===id)?.code||d.equipment||'Equipo histórico');
  for(const p of d.thermalPoints||[]){const entry=point(group,p);entry.rows.push({...p,date:d.date,measurementTime:d.measurementTime});if(r.id&&!entry.recordIds.includes(r.id))entry.recordIds.push(r.id);}
  if(!d.thermalPoints?.length){const entry=point(group,{id:'legacy:'+normalized(d.point),name:d.point||'Registro anterior sin punto desglosado'});if(r.id)entry.recordIds.push(r.id);}
 }
 return [...groups.values()].map(g=>({...g,points:[...g.points.values()].map(p=>({...p,rows:p.rows.sort(compareThermalTime)})).sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true})||a.key.localeCompare(b.key))})).sort((a,b)=>a.code.localeCompare(b.code,'es',{numeric:true}));
}
export function thermalHistory(records,catalog){
 const section=document.createElement('section');section.className='panel';section.innerHTML='<h3>Tendencia y criticidad por punto</h3><p>Selecciona el equipo y después el punto. También puedes consultar puntos sin lecturas y el histórico de puntos retirados. Si un mismo identificador se guardó con nombres distintos, se muestran series separadas para no mezclar mediciones.</p>';
 const groups=thermalTrendGroups(records,catalog);
 if(!groups.length){section.insertAdjacentHTML('beforeend','<p>Aún no hay equipos ni puntos disponibles en esta planta.</p>');return section;}
 const controls=document.createElement('div');controls.className='grid';
 const equipment=document.createElement('select'),point=document.createElement('select'),body=document.createElement('div');
 // Reutilizar la tabla creada por app.js mantiene sus botones y permisos originales.
 // Solo se toma la tabla de esta vista cuando todas sus filas corresponden a estos registros.
 const candidate=document.querySelector('#content > .table-wrap');
 const candidateRows=candidate?[...candidate.querySelectorAll('tbody tr')]:[];
 const recordIds=new Set(records.map(r=>r.id));
 const recordTable=candidateRows.length&&candidateRows.every(row=>recordIds.has(row.querySelector('[data-edit]')?.dataset.edit))?candidate:null;
 const history=document.createElement('div');history.id='thermalAnalysisHistory';
 const historyTitle=document.createElement('h3'),historyNote=document.createElement('p'),empty=document.createElement('p');
 historyTitle.textContent='Análisis del equipo y punto seleccionados';
 historyNote.textContent='La condición, el diagnóstico, la acción y el seguimiento pertenecen al análisis completo. Ver / editar abre ese registro, incluidos sus otros puntos si los tiene.';
 historyNote.className='field-help';empty.setAttribute('role','status');history.append(historyTitle,historyNote);
 if(recordTable)history.append(recordTable);history.append(empty);
 equipment.setAttribute('aria-label','Equipo para tendencia térmica');point.setAttribute('aria-label','Punto de medición para tendencia térmica');
 for(const [title,select] of [['Equipo',equipment],['Punto de medición',point]]){const label=document.createElement('label');label.textContent=title;label.append(select);controls.append(label);}
 for(const g of groups){const option=document.createElement('option');option.value=g.key;option.textContent=g.code;equipment.append(option);}
 const remembered=new Map();
 function draw(){const g=groups.find(g=>g.key===equipment.value),p=g.points.find(p=>p.key===point.value);if(p)remembered.set(g.key,p.key);body.innerHTML=p?trendHTML(p.rows):'<p>Este equipo todavía no tiene puntos configurados. Puedes agregarlos al registrar un análisis de Termografía.</p>';
  const selectedIds=new Set(p?.recordIds||[]);let count=0;
  if(recordTable)for(const row of candidateRows){const visible=selectedIds.has(row.querySelector('[data-edit]').dataset.edit);row.hidden=!visible;if(visible){count++;if(row.cells[2])row.cells[2].textContent=p.name;}}
  historyTitle.textContent=p?`Análisis de ${g.code} · ${p.name}`:'Análisis del punto seleccionado';
  if(recordTable)recordTable.hidden=!count;historyNote.hidden=!count;empty.hidden=!!count;
  empty.textContent=p?'No hay análisis guardados para este equipo y punto.':'Selecciona un punto para consultar sus análisis.';
 }
 function choose(){const g=groups.find(g=>g.key===equipment.value);point.replaceChildren();point.disabled=!g.points.length;
  for(const p of g.points){const option=document.createElement('option');option.value=p.key;const sameName=g.points.filter(other=>other.name===p.name).length>1;
   option.textContent=p.name+(sameName?' · ID '+p.id:'')+(!p.active?' · Histórico':'')+(!p.rows.length?' · Sin lecturas':'');point.append(option);}
  if(remembered.has(g.key))point.value=remembered.get(g.key);draw();
 }
 equipment.onchange=choose;point.onchange=draw;section.append(controls,body,history);choose();return section;
}
export function thermalPointOptions(records,equipment,aliases=new Map()){
 if(!equipment)return [];
 const normalize=s=>String(s||'').trim().toLocaleUpperCase('es');
 const config=typeof equipment.thermalConfig==='string'?JSON.parse(equipment.thermalConfig):equipment.thermalConfig||[];
 const owners=new Map(config.map(p=>[p.id,normalize(p.name)])),byName=new Map();
 const add=(p,historical)=>{
  const name=String(p.name||'').trim(),key=normalize(name);if(!key||byName.has(key))return;
  let id=p.id;
  if(!id||(owners.has(id)&&owners.get(id)!==key)){
   const alias=JSON.stringify([equipment.id,p.id,key]);
   if(!aliases.has(alias))aliases.set(alias,crypto.randomUUID());id=aliases.get(alias);
  }
  owners.set(id,key);byName.set(key,{id,name,historical});
 };
 for(const p of config.filter(p=>p.active!==false))add(p,false);
 for(const p of config.filter(p=>p.active===false))add(p,true);
 const history=records.filter(r=>r.data?.technique==='Termografía'&&(r.data.equipmentId===equipment.id||(!r.data.equipmentId&&r.data.equipment===equipment.code))).slice().sort((a,b)=>(b.updated_at||b.data.date||'').localeCompare(a.updated_at||a.data.date||''));
 for(const r of history){for(const p of r.data.thermalPoints||[])add(p,true);if(!r.data.thermalPoints&&r.data.point)add({name:r.data.point},true);}
 return [...byName.values()];
}
export function mountThermal(root,{data,records,equipmentId,admin,writable,catalog=[],saveConfiguration}){
 if(data?.thermalPoints&&!admin)writable=false;
 let points=[],saving=false;
 const recoveredPointIds=new Map();
 const historicalIds=new Set((data?.thermalPoints||[]).map(p=>p.id));
 function choices(){
  const source=thermalPointOptions(records,catalog.find(e=>e.id===equipmentId),recoveredPointIds);
  const map=new Map(source.map(p=>[p.id,p]));for(const p of data?.thermalPoints||[])map.set(p.id,p);
  return [...map.values()];
 }
 function latestCriteria(id){return records.filter(r=>r.data.technique==='Termografía'&&r.data.equipmentId===equipmentId).sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||'')).flatMap(r=>r.data.thermalPoints||[]).find(p=>p.id===id)?.criteria||null;}
 async function persistPoints(){
  if(data?.thermalPoints)return;
  if(saving)throw new Error("Espera a que termine de guardar los puntos.");
  const equipment=catalog.find(e=>e.id===equipmentId);if(!equipment)throw new Error("Selecciona un equipo.");
  const values=capture(),names=new Set();
  const active=values.map(p=>{const name=p.name.trim();if(!name||names.has(name.toUpperCase()))throw new Error("Completa nombres únicos para los puntos.");names.add(name.toUpperCase());return {id:p.id,name,active:true};});
  const previous=equipment.thermalConfig?JSON.parse(equipment.thermalConfig):[];
  const configuration=[...previous.filter(p=>!active.some(n=>n.id===p.id)).map(p=>({...p,active:false})),...active];
  if(JSON.stringify(configuration)===equipment.thermalConfig)return;
  saving=true;const controls=[...root.querySelectorAll("input,select,button"),root.ownerDocument.querySelector("[name=equipmentId]"),root.ownerDocument.querySelector("#saveRecord")].filter(Boolean),disabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
  try{await saveConfiguration(equipment,configuration);equipment.thermalConfig=JSON.stringify(configuration);equipment.thermalRevision=equipment.thermalConfig;}finally{saving=false;controls.forEach((c,i)=>c.disabled=disabled[i]);}
 }

 const num=(v)=>v===''?null:Number(v);
 function capture(){return [...root.querySelectorAll('[data-tpoint]')].map(row=>{const get=n=>row.querySelector(`[data-field=${n}]`),original=points.find(p=>p.id===row.dataset.tpoint);return {missing:get('missing').checked,id:original.id,name:get('name').value,temperature:get('missing').checked?null:num(get('temperature').value),note:get('note').value,comparable:get('comparable').checked,criteria:admin?(get('approved').checked?{base:num(get('base').value),watch:num(get('watch').value),alarm:num(get('alarm').value),critical:num(get('critical').value),reference:get('reference').value}:null):original.criteria};});}
 function field(n,label,value='',type='text',disabled=false,pointId){
  const input=`<label>${label}<input data-field="${n}" type="${type}" ${type==='number'?'step="any"':''} value="${escapeText(value??'')}" ${disabled?'disabled':''}></label>`;
  if(n!=='name')return input;
  if(admin&&writable&&historicalIds.has(pointId))return '<div>'+input+'<small>Administrador: puedes corregir el nombre en este análisis.</small></div>';
  const p=points.find(p=>p.id===pointId),available=choices(),known=available.some(c=>c.id===p?.id),locked=historicalIds.has(p?.id);
  return `<div><label>Nombre / ubicación del punto<select data-point-choice ${disabled||locked?'disabled':''}><option value="" ${!known?'selected':''}>+ Crear un punto nuevo…</option>${available.map(c=>`<option value="${escapeText(c.id)}" ${c.id===p?.id?'selected':''} ${c.id!==p?.id&&points.some(x=>x.id===c.id)?'disabled':''}>${escapeText(c.name)}</option>`).join('')}</select></label><div ${known?'hidden':''}>${input}</div>${known&&admin&&writable?'<button type="button" data-rename-point>Corregir nombre</button>':''}${known?'<small>Nombre tomado del catálogo del equipo; no necesitas escribirlo.</small>':'<small>Escribe el nombre solo al crear un punto nuevo. Después estará disponible en la lista.</small>'}</div>`;
 }
 function bindPointChoices(){root.querySelectorAll('[data-point-choice]').forEach(select=>select.onchange=()=>{
  if(saving||!writable)return;
  const row=select.closest('[data-tpoint]'),oldId=row.dataset.tpoint;
  if(historicalIds.has(oldId))return;
  const values=capture(),current=values.find(p=>p.id===oldId),chosen=choices().find(p=>p.id===select.value);
  if(current.temperature!==null||current.note||current.missing||current.comparable||JSON.stringify(current.criteria)!==JSON.stringify(points.find(p=>p.id===oldId)?.criteria||null)){
   select.value=choices().some(p=>p.id===oldId)?oldId:'';root.querySelector('#thermalPointsMessage').textContent='Selecciona el punto antes de ingresar lecturas, observaciones o criterios. No se cambiaron tus datos.';return;
  }
  if(chosen&&values.some(p=>p.id===chosen.id&&p.id!==oldId)){select.value=oldId;return;}
  let name='Punto nuevo',i=1;while(values.some(p=>p.name===name))name='Punto nuevo '+(++i);
  points=values.map(p=>p.id!==oldId?p:{id:chosen?.id||crypto.randomUUID(),name:chosen?.name||name,temperature:null,note:'',comparable:false,criteria:chosen?latestCriteria(chosen.id):null,missing:false});draw();
 });}
 function draw(){root.innerHTML='<div class="full"><h3>Puntos de medición</h3><p class="field-help">Agrega o quita los puntos aquí. Guarda solo los puntos para preparar el equipo sin registrar lecturas. Al guardar el análisis también se guardan los puntos. Quitar un punto de una nueva inspección no borra su histórico.</p><button type="button" id="addThermalPoint" '+(!writable?'disabled':'')+'>+ Agregar punto</button>'+(!data?.thermalPoints?'<button type="button" id="saveThermalPoints" '+(!writable?'disabled':'')+'>Guardar solo puntos</button>':'')+'<p id="thermalPointsMessage" role="status"></p></div>'+points.map(p=>`<section class="panel full" data-tpoint="${escapeText(p.id)}"><button type="button" data-remove-point ${!writable||(!admin&&historicalIds.has(p.id))?'disabled':''}>Quitar punto</button>${historicalIds.has(p.id)?'<p class="field-help">Los cambios afectan solo este análisis, no el catálogo del equipo.</p>':''}<div class="grid">${field('name','Nombre / ubicación del punto',p.name,'text',!writable,p.id)}${field('temperature','Temperatura (°C)',p.temperature,'number',!writable||p.temperature===null&&p.missing)}<label class="check"><input data-field="missing" type="checkbox" ${p.missing?'checked':''} ${!writable?'disabled':''}>No medido</label>${field('note','Observación / motivo',p.note,'text',!writable)}<label class="check full"><input data-field="comparable" type="checkbox" ${p.comparable?'checked':''} ${!writable?'disabled':''}>Condiciones comparables con la referencia aprobada</label><p class="full" data-evaluation></p><details class="full"><summary>Línea base y criterios de este punto</summary><p class="field-help">Solo el administrador aprueba estos criterios con respaldo técnico. No hay límites predeterminados. Los valores de alerta son incrementos de temperatura respecto de la base, no temperaturas absolutas. No equivale a criticidad del activo.</p><div class="grid">${field('base','Base (°C)',p.criteria?.base,'number',!admin||!writable)}${field('watch','Incremento para observación (°C)',p.criteria?.watch,'number',!admin||!writable)}${field('alarm','Incremento para alarma (°C)',p.criteria?.alarm,'number',!admin||!writable)}${field('critical','Incremento para crítica (°C)',p.criteria?.critical,'number',!admin||!writable)}${field('reference','Criterio, condiciones y referencia técnica',p.criteria?.reference,'text',!admin||!writable)}<label class="check"><input data-field="approved" type="checkbox" ${p.criteria?'checked':''} ${!admin||!writable?'disabled':''}>Apruebo el criterio para este punto</label></div></details><details class="full"><summary>Ver tendencia de este punto</summary>${trendHTML(readings(records,equipmentId,p.id))}</details></div></section>`).join('');
 root.querySelectorAll('[data-tpoint]').forEach(row=>{row.querySelector('[data-remove-point]').onclick=()=>{if(saving||!writable)return;
 if(historicalIds.has(row.dataset.tpoint)&&(!admin||!confirm('¿Quitar este punto del análisis al guardar? Se conservará una copia de la lectura original. No se modificará el catálogo.')))return;
 if(points.length===1&&!data?.thermalPoints){root.querySelector('#thermalPointsMessage').textContent='Conserva al menos un punto.';return;}points=capture().filter(p=>p.id!==row.dataset.tpoint);draw();if(!points.length)root.querySelector('#thermalPointsMessage').textContent='Sin puntos. Al guardar quedará como análisis sin lecturas. Puedes agregar otro punto o cerrar sin guardar.';};const update=()=>{const missing=row.querySelector('[data-field=missing]').checked;row.querySelector('[data-field=temperature]').disabled=!writable||missing;const point=capture().find(p=>p.id===row.dataset.tpoint);let message='Sin evaluar';try{if(!missing&&point.temperature===null)message='Pendiente de lectura';else message=thermalState(validateThermal([point])[0]);}catch{message='Sin evaluar · revisa los campos del punto';}row.querySelector('[data-evaluation]').textContent='Criticidad térmica: '+message;};row.querySelectorAll('input').forEach(e=>e.addEventListener('input',update));update();});
 root.querySelectorAll('[data-rename-point]').forEach(button=>button.onclick=()=>{const row=button.closest('[data-tpoint]');const input=row.querySelector('[data-field=name]');input.parentElement.parentElement.hidden=false;input.focus();button.hidden=true;});
 bindPointChoices();
 const saveButton=root.querySelector('#saveThermalPoints');if(saveButton)saveButton.onclick=async()=>{try{await persistPoints();points=capture();draw();root.querySelector('#thermalPointsMessage').textContent='Puntos guardados. No se han creado lecturas.';}catch(e){root.querySelector('#thermalPointsMessage').textContent=e.message;}};
 root.querySelector('#addThermalPoint').onclick=()=>{points=capture();if(points.length>=100)return;points.push({id:crypto.randomUUID(),name:'Punto '+(points.length+1),temperature:null,note:'',criteria:null,comparable:false,missing:false});draw();};}
 function loadEquipment(id){equipmentId=id;const latest=records.filter(r=>r.data.technique==='Termografía'&&r.data.equipmentId===id&&r.data.thermalPoints).sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||''))[0];
 const config=catalog.find(e=>e.id===id)?.thermalConfig;
 if(!data?.thermalPoints&&config!==undefined){points=JSON.parse(config).filter(p=>p.active).map(p=>({id:p.id,name:p.name,temperature:null,note:'',criteria:latest?.data.thermalPoints.find(old=>old.id===p.id)?.criteria||null,comparable:false,missing:false}));if(!points.length)points=[{id:crypto.randomUUID(),name:'Punto 1',temperature:null,note:'',criteria:null,comparable:false,missing:false}];draw();return;}
 const source=data?.thermalPoints||latest?.data.thermalPoints;points=source?structuredClone(source).map(p=>({...p,temperature:data?.thermalPoints?p.temperature:null,note:data?.thermalPoints?p.note:'',comparable:data?.thermalPoints?p.comparable:false,missing:data?.thermalPoints?p.temperature===null:false})):['Punto 1'].map(name=>({id:crypto.randomUUID(),name,temperature:null,note:'',criteria:null,comparable:false,missing:false}));draw();}
 loadEquipment(equipmentId);return {read:async()=>{const values=capture();if(values.some(p=>!p.missing&&p.temperature===null))throw new Error('Ingresa la temperatura o marca No medido en cada punto');if(!values.length&&admin&&data?.thermalPoints)return [];const validated=validateThermal(values);await persistPoints();return validated;},loadEquipment};
}
