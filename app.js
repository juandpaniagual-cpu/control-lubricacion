import {failureModes,diagnosticStates} from './vibration.js';
import {mountThermal,thermalHistory,thermalSummary,bogotaMeasurementTime,thermalDateLabel} from './thermal.js?v=acceso1212b';
let thermalEditor=null;
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const spec={
 'Vibraciones':[],
 'Termografía':[['Temperatura punto','°C'],['Temperatura referencia','°C'],['Temperatura ambiente','°C'],['Emisividad','0–1']],
 'Ultrasonido':[['Nivel medido','dB'],['Nivel referencia','dB'],['Frecuencia instrumento','kHz']],
 'Espesores':[['Espesor medido','mm'],['Espesor nominal','mm'],['Espesor mínimo de referencia','mm'],['Velocidad de sonido configurada','m/s']],
 'Análisis de aceite':[['Viscosidad a 40 °C','cSt'],['Agua','ppm'],['Hierro','ppm'],['TAN','mg KOH/g'],['Conteo de partículas','ISO 4406']]
};
const oilFields=[['oilBrand','Marca del aceite'],['oilProduct','Referencia del aceite'],['oilGrade','Grado de viscosidad'],['oilReference','Aceite nuevo de referencia / lote'],['oilSeries','Serie de referencia (misma carga y ajuste)'],['instrumentSerial','Serie del TMEH 1'],['referenceDate','Fecha de ajuste con aceite nuevo','date'],['equipmentHours','Horas del equipo','number'],['oilHours','Horas del aceite','number'],['sampleTemperature','Temperatura de muestra (°C)','number']];
function oilForm(d){return '<h3 class="full">SKF TMEH 1 · Registro manual</h3><p class="full">Lectura comparativa, no porcentaje de contaminación ni vida restante. No sustituye laboratorio. Muestra representativa a no más de 40 °C. Cree otra serie tras cambiar aceite o referencia.</p>'+oilFields.map(([n,l,t])=>input(n,l,d[n],t||'text',['oilBrand','oilProduct','oilGrade','oilReference','oilSeries','instrumentSerial','referenceDate','sampleTemperature'].includes(n))).join('')+input('oilReading','Lectura numérica del instrumento (sin unidad)',d.oilReading,'number',true)+select('oilVisual','Indicación visual observada',['Verde','Roja','No determinada'],d.oilVisual||'No determinada')+select('oilIntervention','Intervención desde la lectura anterior',['Ninguna','Cambio de aceite','Reposición','Filtración','Cambio de referencia'],d.oilIntervention||'Ninguna');}
function oilTrend(records){
 const groups=new Map();for(const i of records.filter(i=>i.data.oilMethod==='TMEH1')){const d=i.data,k=JSON.stringify([d.equipmentId||d.equipment,d.point,d.oilBrand,d.oilProduct,d.oilGrade,d.oilSeries,d.oilReference,d.referenceDate,d.instrumentSerial]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(d);}
 const box=document.createElement('section');box.className='panel';box.innerHTML='<h3>Tendencia SKF TMEH 1</h3><p>Series separadas por equipo, punto, aceite, referencia e instrumento. Sin límites automáticos de aceptación.</p>';
 if(!groups.size){box.insertAdjacentHTML('beforeend','<p>Aún no hay lecturas TMEH 1.</p>');return box;}
 const chooser=document.createElement('select');chooser.setAttribute('aria-label','Serie TMEH 1');let n=0;for(const rows of groups.values()){const d=rows[0],o=document.createElement('option');o.value=n++;o.textContent=`${d.equipment} · ${d.point} · ${d.oilProduct} · ${d.oilSeries}`;chooser.append(o);}const chart=document.createElement('div');
function draw(){const rows=[...groups.values()][Number(chooser.value)].slice().sort((a,b)=>a.date.localeCompare(b.date));const values=rows.map(d=>Number(d.oilReading)),lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;const points=values.map((v,i)=>[45+i*510/Math.max(1,values.length-1),145-(v-lo)*110/span]);chart.innerHTML=`<svg viewBox="0 0 600 190" role="img" aria-label="Tendencia de lecturas relativas TMEH 1" style="width:100%;max-width:800px"><text x="0" y="30">${hi}</text><text x="0" y="150">${lo}</text><polyline points="${points.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#2563eb" stroke-width="2"/>${points.map((p,i)=>`<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#2563eb"><title>${esc(rows[i].date)}: ${values[i]}</title></circle>`).join('')}<text x="45" y="180">${esc(rows[0].date)}</text><text x="470" y="180">${esc(rows.at(-1).date)}</text></svg><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Lectura</th><th>Muestra °C</th><th>Indicación</th><th>Intervención</th></tr></thead><tbody>${rows.map(d=>`<tr><td>${esc(d.date)}</td><td>${esc(d.oilReading)}</td><td>${esc(d.sampleTemperature)}</td><td>${esc(d.oilVisual)}</td><td>${esc(d.oilIntervention)}</td></tr>`).join('')}</tbody></table></div>`;}
 chooser.onchange=draw;box.append(chooser,chart);draw();return box;
}
let session=null,module='lubricacion',tab='plan',technique='Vibraciones',plant='',catalog=[],items=[],plans=[],executions=[],editing=null,loadGeneration=0;
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const notice=text=>{$('#notice').textContent=text;$('#notice').classList.toggle('success',/guardado/i.test(text));};
function clearSession(){session=null;items=[];plans=[];executions=[];plant='';$('#content').replaceChildren();$('#shell').hidden=true;$('#login').hidden=false;if($('#editor').open)$('#editor').close();}
async function api(path,method='GET',body){const response=await fetch('/api'+path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const result=await response.json();if(!response.ok){if(response.status===401&&path!='/login')clearSession();throw new Error(result.error||'No se pudo completar la operación');}return result;}
const techPermission=t=>session?.techGrants?.find(g=>g.plant_id===plant&&g.technique===t)?.permission;
const availableTechniques=()=>Object.keys(spec).filter(t=>session?.user.role==='admin'||techPermission(t)!=='ninguno');
const canWrite=()=>session?.grants.some(g=>g.plant_id===plant&&g.module===module&&g.permission==='edicion')&&(module!=='medicion'||session.user.role==='admin'||![ 'lectura','ninguno'].includes(techPermission(technique)));
const query=kind=>`/items?plant=${encodeURIComponent(plant)}&kind=${kind}`;
function getDevice(){
 let deviceId=localStorage.getItem('cmms_lubricacion_device_id_v1');
 if(!deviceId){deviceId=crypto.randomUUID();localStorage.setItem('cmms_lubricacion_device_id_v1',deviceId);}
 return {deviceId,deviceLabel:localStorage.getItem('cmms_lubricacion_device_label_v1')||navigator.platform||'Navegador'};
}
const loginName=$('#loginForm [name=username]'),remember=$('#rememberUser'),pin=$('#loginForm [name=password]');
const userKey='cmms.lastUsername',rememberKey='cmms.rememberUsername';
function restoreLogin(){
 remember.checked=localStorage.getItem(rememberKey)!=='off';
 loginName.value=remember.checked?localStorage.getItem(userKey)||'':'';
 pin.value='';$('#savePin').checked=false;$('#askAccess').hidden=true;$('#loginMessage').textContent='';
}
remember.onchange=()=>{
 localStorage.setItem(rememberKey,remember.checked?'on':'off');
 if(!remember.checked)localStorage.removeItem(userKey);
};
restoreLogin();
const supportsStore=!!(window.PasswordCredential&&navigator.credentials?.store);
$('#savePinLabel').hidden=!supportsStore;
if(supportsStore)$('#pinHelp').textContent='Opcional. Solo en equipos personales. El navegador gestiona el guardado.';
loginName.oninput=()=>{$('#askAccess').hidden=true;$('#loginMessage').textContent='';};
async function refreshSession(){session=await api('/me');if(remember.checked&&session.user.username)localStorage.setItem(userKey,session.user.username);restoreLogin();$('#login').hidden=true;$('#shell').hidden=false;$('#userLabel').textContent=session.user.name;$('#adminNav').hidden=session.user.role!=='admin';}
function choosePlants(){const allowed=session.plants.filter(p=>session.grants.some(g=>g.plant_id===p.id&&g.module===module));if(!allowed.some(p=>p.id===plant))plant=allowed[0]?.id||'';$('#plant').innerHTML=allowed.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');$('#plant').value=plant;}
function showPlants(){
 document.querySelectorAll('[data-module]').forEach(b=>b.classList.toggle('active',b.dataset.module==='plantas'));
 ++loadGeneration;module='plantas';notice('');$('#plantLabel').hidden=true;
 $('#pageTitle').textContent='Plantas';$('#subtitle').textContent='Selecciona la planta para acceder a su lubricación y técnicas de medición.';
 $('#content').innerHTML='<div class="plant-grid">'+session.plants.map(p=>`<button class="plant-card" data-plant="${esc(p.id)}"><span class="eyebrow">PLANTA</span><h2>${esc(p.name)}</h2><p>Lubricación · Condición de equipos</p><span>Ingresar →</span></button>`).join('')+'</div>'+(session.plants.length?'':'<p>No tienes plantas asignadas. Solicita acceso al administrador.</p>');
 document.querySelectorAll('[data-plant]').forEach(b=>b.onclick=()=>{plant=b.dataset.plant;showPlantModules();});
}
function showPlantModules(){
 ++loadGeneration;module='plantas';notice('');$('#plantLabel').hidden=true;
 const selected=session.plants.find(p=>p.id===plant);if(!selected)return showPlants();
 $('#pageTitle').textContent=selected.name;$('#subtitle').textContent='Datos independientes. Solo se muestran los módulos autorizados.';
 const allowed=n=>session.grants.some(g=>g.plant_id===plant&&g.module===n);
 $('#content').innerHTML='<button id="backPlants" class="secondary">← Todas las plantas</button><div class="plant-grid">'+
 (allowed('lubricacion')?'<button class="plant-card" id="openLubrication"><span class="eyebrow">MÓDULO</span><h2>Registro y seguimiento de lubricación</h2><p>Dashboard · Plan maestro · Ejecuciones · Histórico · Equipos · Rutinas · Excel</p><span>Abrir módulo →</span></button>':'')+
 (allowed('medicion')?'<button class="plant-card" id="openMeasurements"><span class="eyebrow">MÓDULO</span><h2>Técnicas de medición</h2><p>Vibraciones · Termografía · Ultrasonido · Espesores · Análisis de aceite</p><span>Abrir módulo →</span></button>':'')+'</div>';
 $('#backPlants').onclick=showPlants;$('#openLubrication')?.addEventListener('click',()=>openModule('lubricacion'));$('#openMeasurements')?.addEventListener('click',()=>openModule('medicion'));
}
async function openModule(name){
 if(name==='plantas')return showPlants();
 module=name;notice('');document.querySelectorAll('[data-module]').forEach(b=>b.classList.toggle('active',b.dataset.module===name));
 $('#plantLabel').hidden=name==='admin';$('#pageTitle').textContent={lubricacion:'Registro y seguimiento de lubricación',medicion:'Técnicas de medición',admin:'Administración'}[name];
 $('#subtitle').textContent=name==='admin'?'Solo el administrador asigna acceso por planta, módulo y acción.':'Información independiente de la planta seleccionada.';
 items=[];$('#content').replaceChildren();if(name==='admin')return renderAdmin();choosePlants();return load();
}
async function load(){const generation=++loadGeneration;items=[];plans=[];executions=[];$('#content').innerHTML='<p>Cargando datos autorizados…</p>';if(!plant){$('#content').innerHTML='<div class="empty">No tienes plantas autorizadas para este módulo. Solicita acceso al administrador.</div>';return;}
 if(module==='lubricacion'){$('#content').innerHTML=`<iframe id="lubricationFrame" title="Lubricación de la planta" src="/lubricacion/index.html?plant=${encodeURIComponent(plant)}"></iframe>`;return;}
 if(!availableTechniques().includes(technique))technique=availableTechniques()[0];
 if(!technique){$('#content').innerHTML='<p>No tienes técnicas autorizadas en esta planta.</p>';return;}
 try{if(module==='lubricacion'){const [a,b]=await Promise.all([api(query('plan')),api(query('ejecucion'))]);if(generation!==loadGeneration)return;plans=a.items;executions=b.items;items=tab==='plan'?plans:executions;}else{const [data,equipmentData]=await Promise.all([api(query('medicion')),api('/measurement-equipment?plant='+encodeURIComponent(plant))]);if(generation!==loadGeneration)return;items=data.items;catalog=equipmentData.equipment;}render();}catch(e){if(generation!==loadGeneration)return;$('#content').innerHTML='<div class="empty">No se pudieron cargar los datos.</div>';notice(e.message);}}
function nextDate(plan){const records=executions.filter(x=>x.data.planId===plan.id).sort((a,b)=>b.data.date.localeCompare(a.data.date));if(!records.length)return plan.data.baseDate;const last=records[0].data.date,d=new Date(last+'T12:00:00Z');if(plan.data.unit==='dias')d.setUTCDate(d.getUTCDate()+plan.data.frequency);else{const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+plan.data.frequency);const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,max));}return d.toISOString().slice(0,10);}
const conditionBadge=text=>`<span class="badge ${['Vencido','Crítica','Alarma'].includes(text)?'bad':text==='Normal'||text==='Vigente'?'':'warn'}">${esc(text)}</span>`;
function rowValues(item){const d=item.data;if(module==='medicion')return [d.technique==='Termografía'?thermalDateLabel(d):d.date,d.equipment,d.point,d.condition,d.diagnosis,d.action,d.nextDate||'',d.status];if(tab==='plan'){const next=nextDate(item);return [d.equipment,d.name,`${d.frequency} ${d.unit==='dias'?'días':'meses'}`,d.lubricant,d.responsible,next,next<today()?'Vencido':next===today()?'Vence hoy':'Vigente'];}return [d.date,d.equipment,plans.find(p=>p.id===d.planId)?.data.name||d.planId,d.technician,d.quantity,d.sap,d.findings];}
function render(){const measurement=module==='medicion',visible=measurement?items.filter(i=>i.data.technique===technique):items;const due=measurement?visible.filter(i=>i.data.status!=='Cerrado'&&i.data.nextDate&&i.data.nextDate<today()).length:plans.filter(p=>nextDate(p)<today()).length;
 const headers=measurement?[technique==='Termografía'?'Fecha y hora (Colombia)':'Fecha','Equipo','Punto / muestra','Condición','Diagnóstico','Acción','Próximo análisis','Seguimiento']:tab==='plan'?['Equipo','Rutina','Frecuencia','Lubricante','Responsable','Próxima fecha','Estado']:['Fecha','Equipo','Rutina','Técnico','Cantidad','SAP / OT','Hallazgos'];
 $('#content').innerHTML=`<div class="tabs">${(measurement?availableTechniques():['plan','historico']).map(t=>`<button data-tab="${esc(t)}" class="${(measurement?technique:tab)===t?'active':''}">${esc(measurement?t:t==='plan'?'Plan maestro':'Histórico de lubricación')}</button>`).join('')}</div>
 <div class="cards"><div class="card"><small>${measurement?'Análisis de esta técnica':'Rutinas del plan'}</small><strong>${measurement?visible.length:plans.length}</strong></div><div class="card"><small>${measurement?'Seguimientos vencidos':'Rutinas vencidas'}</small><strong>${due}</strong></div><div class="card"><small>Tu acceso en esta planta</small><strong style="font-size:22px">${canWrite()?'Registrar y editar':'Solo lectura'}</strong></div></div>
 <div class="toolbar"><h2>${measurement?esc(technique):tab==='plan'?'Plan maestro':'Histórico de ejecuciones'}</h2><div><button id="reload" class="secondary">Actualizar</button><button id="excel" class="secondary">Exportar Excel</button>${canWrite()?`<button id="newItem">${measurement?'Registrar análisis':tab==='plan'?'Agregar rutina':'Registrar ejecución'}</button>`:''}</div></div>
 ${measurement?'<p class="section-note">Registra la referencia y las condiciones de medición. El analista determina el diagnóstico; no se aplican umbrales automáticos.</p>':''}
 ${visible.length?`<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}<th>Detalle</th></tr></thead><tbody>${visible.map(i=>`<tr>${rowValues(i).map((v,n)=>`<td>${(measurement&&n===3)||(!measurement&&tab==='plan'&&n===6)?conditionBadge(v):esc(v)}</td>`).join('')}<td><button data-edit="${esc(i.id)}" class="secondary">${canWrite()&&!(i.data.technique==='Termografía'&&session.user.role!=='admin')?'Ver / editar':'Ver'}</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Aún no hay registros. Los datos pertenecen únicamente a esta planta.</div>'}`;
 if(measurement&&technique==='Análisis de aceite')$('#content').append(oilTrend(visible));
 if(measurement&&technique==='Termografía')$('#content').append(thermalHistory(visible,catalog));
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{if(measurement)technique=b.dataset.tab;else{tab=b.dataset.tab;items=tab==='plan'?plans:executions;}render();});$('#reload').onclick=()=>load();$('#newItem')?.addEventListener('click',()=>edit());document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(items.find(i=>i.id===b.dataset.edit)));
 $('#excel').onclick=async()=>{try{await load();if(!session)return;await api(query(measurement?'medicion':tab==='plan'?'plan':'ejecucion'));const filtered=measurement?items.filter(i=>i.data.technique===technique):items;if(!filtered.length){notice('No hay datos para exportar.');return;}const outputHeaders=[...headers,...(measurement?['Técnico','Referencia','Instrumento','Condiciones','SAP','Informe','Modo de falla','Estado del diagnóstico','Detalle de falla','Mediciones']:[])];const rows=filtered.map(i=>[...rowValues(i),...(measurement?[i.data.technician,i.data.reference,i.data.instrument,i.data.conditions,i.data.sap,i.data.evidence,i.data.failureMode||'',i.data.diagnosticState||'',i.data.failureDetail||'',(i.data.measurements||[]).map(m=>`${m.name}: ${m.value} ${m.unit}`).join('\n')]:[])]);window.exportWorkbook([outputHeaders,...rows],`${module}_${plant}_${today()}.xlsx`);}catch(e){notice(e.message);}};
}
const oilHelp={
 equipmentId:'Selecciona el equipo del catálogo de esta planta. No es necesario crearlo nuevamente para cada técnica.',
 area:'Ubicación del equipo dentro de la planta. Ejemplo: área de centrifugación.',
 date:'Día en que realizaste la medición de esta muestra.',
 technician:'Nombre de quien tomó y evaluó la lectura. Verifica el nombre antes de guardar.',
 point:'Componente y punto de muestreo. Ejemplo: reductor principal, tapón de muestreo. Mantén el mismo nombre en las mediciones siguientes.',
 instrument:'Instrumento utilizado: SKF TMEH 1. Su número de serie se registra más abajo.',
 conditions:'Describe el contexto: equipo funcionando o detenido, carga y tiempo desde la parada, si los conoces.',
 oilMethod:'Método disponible para registros nuevos: SKF TMEH 1. No se solicitan resultados de laboratorio.',
 oilBrand:'Fabricante del lubricante, según el envase o ficha técnica.',
 oilProduct:'Nombre comercial exacto del aceite. No escribas solamente “aceite hidráulico”.',
 oilGrade:'Grado indicado en el envase o ficha. Ejemplo: ISO VG 68. No es una viscosidad medida por el TMEH 1.',
 oilReference:'Identifica el aceite nuevo usado como referencia para ajustar el instrumento, incluido el lote si está disponible.',
 oilSeries:'Nombre para agrupar lecturas comparables. Ejemplo: REDUCTOR-01-CARGA-01. Crea otra serie al cambiar la carga de aceite o la referencia; no es la serie del instrumento.',
 instrumentSerial:'Número de serie o identificación única del TMEH 1 utilizado. Consúltalo en el instrumento o inventario.',
 referenceDate:'Fecha del ajuste con aceite nuevo de referencia. No es la fecha de un certificado de calibración ni puede ser posterior a la medición.',
 equipmentHours:'Horómetro acumulado del equipo, si está disponible. Si no lo conoces, deja vacío; no escribas cero.',
 oilHours:'Horas de servicio del aceite desde el último cambio. Si no las conoces, deja vacío; no escribas cero.',
 sampleTemperature:'Temperatura medida de la muestra en °C. No debe superar 40 °C; si la supera, acondiciona la muestra y repite la medición. No inventes la temperatura.',
 oilReading:'Copia el número mostrado por el TMEH 1 (-999 a 999), incluido el signo negativo. Cero es una lectura válida. No representa porcentaje de contaminación ni vida útil restante.',
 oilVisual:'Indicación observada en el instrumento: verde o roja. Si no pudiste identificarla, elige “No determinada”. No determina por sí sola la aceptación del aceite.',
 oilIntervention:'Indica si desde la lectura anterior hubo cambio, reposición, filtración o cambio de referencia. Selecciona “Ninguna” si no hubo intervención; detalla varias en condiciones operativas.',
 condition:'Evaluación del analista, no un resultado automático. Usa “Pendiente” si aún no existe criterio suficiente para concluir.',
 priority:'Urgencia para atender el hallazgo: baja, media, alta o urgente, según el criterio de mantenimiento de la planta.',
 diagnosis:'Describe qué observaste y tu interpretación respecto de lecturas anteriores. Si no puedes concluir, escribe que requiere evaluación; no deduzcas contaminantes específicos solo de esta lectura.',
 reference:'Procedimiento, tendencia previa o criterio técnico que respalda la evaluación. No inventes límites de aceptación.',
 action:'Próxima acción propuesta. Ejemplos: repetir muestra, inspeccionar equipo o solicitar análisis de laboratorio.',
 responsible:'Persona encargada de atender la recomendación y realizar el seguimiento.',
 nextDate:'Fecha programada para la próxima medición. Se utiliza en el seguimiento de vencimientos dentro de la app.',
 status:'Abierto: pendiente de atender. En seguimiento: acción en curso. Cerrado: seguimiento concluido y documentado.',
 evidence:'Opcional: enlace HTTPS al informe disponible. Este campo no adjunta archivos ni fotografías.',
 sap:'Opcional: número de aviso u orden de trabajo SAP relacionado. Si aún no existe, deja vacío.'
};
function addOilHelp(){
 for(const [name,text] of Object.entries(oilHelp)){
  const control=$(`#recordForm [name="${name}"]`);if(!control)continue;
  const hint=document.createElement('small');hint.className='field-help';hint.id='oil-help-'+name;hint.textContent=text;
  control.setAttribute('aria-describedby',hint.id);control.closest('label').append(hint);
 }
}
function input(name,label,value='',type='text',required=false){return `<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${type==='number'?'step="any"':''}></label>`;}
function select(name,label,options,value){return `<label>${esc(label)}<select name="${name}">${options.map(o=>{const [v,t]=Array.isArray(o)?o:[o,o];return `<option value="${esc(v)}" ${v===value?'selected':''}>${esc(t)}</option>`;}).join('')}</select></label>`;}
const textArea=(name,label,value='',required=false)=>`<label class="full">${esc(label)}<textarea name="${name}" ${required?'required':''}>${esc(value)}</textarea></label>`;
function edit(item){editing=item||null;const d=item?.data||{},measurement=module==='medicion',plan=tab==='plan';if(!measurement&&!plan&&!plans.length){notice('Primero crea una rutina en el plan maestro.');return;}
 const editable=canWrite()&&!(item&&measurement&&technique==='Termografía'&&session.user.role!=='admin');
 const multiThermal=measurement&&technique==='Termografía'&&(!item||!!d.thermalPoints);thermalEditor=null;
 if(!item&&measurement&&technique==='Análisis de aceite'){d.oilMethod='TMEH1';d.instrument='SKF TMEH 1';}
 $('#editorTitle').textContent=multiThermal&&item&&editable?'Termografía · Edición de administrador':measurement?technique:plan?'Rutina de lubricación':'Ejecución de lubricación';let fields='';
 if(!measurement&&!plan)fields+=select('planId','Rutina del plan',plans.map(p=>[p.id,`${p.data.equipment} · ${p.data.name}`]),d.planId||plans[0].id);
 fields+=(measurement?select('equipmentId','Equipo de esta planta',[[d.equipmentId||'',d.equipment?d.equipment+' · registro existente':'Selecciona un equipo'],...catalog.filter(e=>e.active&&e.id!==d.equipmentId).map(e=>[e.id,e.code+' · '+e.name])],d.equipmentId||'')+'<p class="full field-help">Selecciona del catálogo existente. Para agregar equipos, utiliza Equipos en Lubricación con el permiso correspondiente. Los registros anteriores conservan su identificación.</p>':input('equipment','Código del equipo',d.equipment||(!measurement&&!plan?plans[0].data.equipment:''),'text',true))+input('area','Área',d.area);
 if(!measurement&&plan){fields+=input('name','Nombre de la rutina',d.name,'text',true)+input('frequency','Frecuencia',d.frequency||1,'number',true)+select('unit','Unidad',[['dias','Días'],['meses','Meses']],d.unit||'dias')+input('baseDate','Primera fecha programada',d.baseDate||today(),'date',true)+input('lubricant','Lubricante',d.lubricant)+input('quantity','Cantidad / unidad',d.quantity)+input('responsible','Responsable',d.responsible)+textArea('procedure','Procedimiento / puntos',d.procedure);}
 else{fields+=input('date','Fecha',d.date||today(),'date',true)+((measurement&&technique==='Termografía')?input('measurementTime','Hora de medición (Colombia)',item?(d.measurementTime||''):bogotaMeasurementTime(),'time',!item):'')+input('technician','Técnico / analista',d.technician||session.user.name,'text',true);
  if(measurement){fields+=(multiThermal?'':input('point','Punto / componente / muestra',d.point,'text',true))+input('instrument','Instrumento / laboratorio',d.instrument)+input('conditions','Condiciones operativas',d.conditions);
   const definitions=d.measurements?.length?d.measurements:spec[technique].map(([name,unit])=>({name,unit,value:''}));
   if(technique==='Análisis de aceite')fields+=select('oilMethod','Método',d.oilMethod==='TMEH1'?[['TMEH1','SKF TMEH 1']]:[['Laboratorio','Laboratorio · registro anterior']],d.oilMethod||'Laboratorio');
   fields+='<div id="measurementFields" class="grid full">'+(multiThermal?'':technique==='Vibraciones'?select('failureMode','Modo de falla principal',failureModes,d.failureMode||'No determinado')+select('diagnosticState','Estado del diagnóstico',diagnosticStates,d.diagnosticState||'Por evaluar')+textArea('failureDetail','Detalle del modo de falla / otros hallazgos',d.failureDetail)+'<p class="full field-help">Selecciona el hallazgo del analista. “Sospechado” no equivale a confirmado. Si eliges Otro, descríbelo. Documenta fallas adicionales aquí y la evidencia en Diagnóstico. Catálogo operativo orientativo, no lista exhaustiva ni certificación normativa. Referencia general: ISO 13373-3; ISO 20816 evalúa vibración, no confirma por sí sola la causa.</p>'+(d.measurements?.length?'<p class="full">Las lecturas anteriores se conservan y siguen disponibles en la exportación; no se editan en este formulario.</p>':''):d.oilMethod==='TMEH1'?oilForm(d):`<h3 class="full">Mediciones · ${esc(technique)}</h3>`+definitions.map((m,i)=>input('m'+i,`${m.name} (${m.unit})`,m.value)).join(''))+'</div>';
   fields+=select('condition','Condición',['Pendiente','Normal','Observación','Alarma','Crítica'],d.condition||'Pendiente')+select('priority','Prioridad',['Baja','Media','Alta','Urgente'],d.priority||'Media')+textArea('diagnosis',technique==='Termografía'?'Diagnóstico (opcional)':'Diagnóstico',d.diagnosis,technique!=='Termografía')+textArea('reference','Referencia / criterio utilizado',d.reference)+textArea('action','Acción recomendada',d.action)+input('responsible','Responsable del seguimiento',d.responsible)+input('nextDate','Próximo análisis',d.nextDate,'date')+select('status','Seguimiento',['Abierto','En seguimiento','Cerrado'],d.status||'Abierto')+input('evidence','Enlace HTTPS al informe',d.evidence,'url');
  }else fields+=input('quantity','Cantidad aplicada / unidad',d.quantity)+input('lubricant','Lubricante utilizado',d.lubricant)+textArea('findings','Hallazgos / observaciones',d.findings)+textArea('action','Acción ejecutada',d.action);
 }
 fields+=input('sap','Aviso / OT SAP',d.sap);$('#fields').innerHTML=fields;$('#editorMessage').textContent='';$('#saveRecord').hidden=!editable;$('#fields').querySelectorAll('input,select,textarea').forEach(e=>e.disabled=!editable);if(!editable&&item&&technique==='Termografía')$('#editorMessage').textContent='Solo el administrador puede corregir este análisis guardado. Puedes registrar una nueva medición.';$('#editor').showModal();
 if(measurement&&technique==='Análisis de aceite'&&d.oilMethod==='TMEH1')addOilHelp();
 const equipmentSelect=$('#recordForm [name=equipmentId]');if(multiThermal)thermalEditor=mountThermal($('#measurementFields'),{data:d,records:items,equipmentId:d.equipmentId||'',admin:session.user.role==='admin',writable:editable,catalog,saveConfiguration:(equipment,points)=>api('/thermal-points','PUT',{plantId:plant,equipmentId:equipment.id,revision:equipment.thermalRevision??null,points})});if(equipmentSelect){if(!item)equipmentSelect.required=true;if(item&&d.thermalPoints)equipmentSelect.disabled=true;equipmentSelect.onchange=()=>{const e=catalog.find(e=>e.id===equipmentSelect.value);if(e)$('#recordForm [name=area]').value=e.area||'';if(thermalEditor)thermalEditor.loadEquipment(equipmentSelect.value);};}
 const planSelect=$('#recordForm [name="planId"]');if(planSelect)planSelect.onchange=()=>{$('#recordForm [name="equipment"]').value=plans.find(p=>p.id===planSelect.value).data.equipment;};
 const method=$('#recordForm [name=oilMethod]');if(method){if(item)method.disabled=true;method.onchange=()=>{const isSKF=method.value==='TMEH1';$('#measurementFields').innerHTML=isSKF?oilForm({}):spec[technique].map(([name,unit],i)=>input('m'+i,`${name} (${unit})`)).join('');$('#recordForm [name=instrument]').value=isSKF?'SKF TMEH 1':'';};}
}
$('#closeEditor').onclick=()=>$('#editor').close();
$('#recordForm').onsubmit=async event=>{event.preventDefault();const button=$('#saveRecord');button.disabled=true;try{const data=Object.fromEntries(new FormData(event.target));let kind=module==='medicion'?'medicion':tab==='plan'?'plan':'ejecucion';if(kind==='medicion'){data.technique=technique;if(thermalEditor){data.equipmentId=data.equipmentId||editing?.data.equipmentId;data.thermalPoints=await thermalEditor.read();data.point=data.thermalPoints.map(p=>p.name).join(' · ').slice(0,300)||'Sin lecturas';}const selected=catalog.find(e=>e.id===data.equipmentId);data.equipment=selected?.code||editing?.data.equipment||'';if(!editing&&!selected)throw new Error('Selecciona un equipo del catálogo de esta planta.');data.oilMethod=editing?.data.oilMethod||data.oilMethod;const definitions=editing?.data.measurements?.length?editing.data.measurements:spec[technique].map(([name,unit])=>({name,unit}));data.measurements=thermalEditor?thermalSummary(data.thermalPoints):technique==='Vibraciones'?(editing?.data.measurements||[]):data.oilMethod==='TMEH1'?[{name:'Lectura SKF TMEH 1',value:data.oilReading,unit:'sin unidad'},...oilFields.map(([n,l])=>({name:l,value:data[n]||'',unit:''})),{name:'Indicación visual',value:data.oilVisual,unit:''},{name:'Intervención',value:data.oilIntervention,unit:''}]:definitions.map((m,i)=>({name:m.name,unit:m.unit,value:data['m'+i]||''}));}await api(query(kind),'POST',{id:editing?.id,revision:editing?.revision,data});$('#editor').close();await load();notice('Registro guardado en la planta seleccionada.');}catch(e){$('#editorMessage').textContent=e.message;}finally{button.disabled=false;}};
async function renderAdmin(){++loadGeneration;try{const state=await api('/admin/state');const users=state.users.filter(u=>u.role!=='admin');$('#content').innerHTML=`<div class="admin-grid"><section class="panel"><h2>Crear planta</h2><p>La planta nueva tendrá todos los módulos con la misma estructura, sin datos ni permisos heredados.</p><form id="plantForm">${input('name','Nombre de la planta','','text',true)}<button>Crear planta</button></form></section><section class="panel"><h2>Crear usuario</h2><form id="userForm">${input('name','Nombre','','text',true)}${input('username','Usuario','','text',true)}${input('password','Contraseña inicial (12 caracteres mínimo)','','password',true)}${select('role','Rol',[['tecnico','Técnico'],['supervisor','Supervisor'],['consulta','Consulta']])}<button>Crear usuario sin accesos</button></form></section><section class="panel full"><h2>Asignar acceso</h2><p>Un usuario nuevo no ve ninguna planta. Asigna cada módulo de forma independiente.</p><form id="accessForm"><div class="grid">${select('userId','Usuario',users.map(u=>[u.id,`${u.name} (${u.username})`]))}${select('plantId','Planta',state.plants.map(p=>[p.id,p.name]))}${select('module','Módulo',[['lubricacion','Lubricación'],['medicion','Técnicas de medición']])}${select('permission','Acceso',[['ninguno','Sin acceso / revocar'],['lectura','Solo lectura'],['edicion','Registrar y editar']])}</div><button ${!users.length||!state.plants.length?'disabled':''}>Guardar permiso</button></form></section></div>
 <h2>Accesos actuales</h2><div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Planta</th><th>Módulo</th><th>Permiso</th></tr></thead><tbody>${state.grants.map(g=>`<tr><td>${esc(state.users.find(u=>u.id===g.user_id)?.name)}</td><td>${esc(state.plants.find(p=>p.id===g.plant_id)?.name)}</td><td>${g.module==='lubricacion'?'Lubricación':'Técnicas de medición'}</td><td>${g.permission==='edicion'?'Registrar y editar':'Solo lectura'}</td></tr>`).join('')||'<tr><td colspan="4">Todavía no hay accesos asignados.</td></tr>'}</tbody></table></div>
 <h2>Usuarios</h2><div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Dispositivo autorizado</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${users.map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.username)}</td><td>${esc(u.role)}</td><td>${esc(u.authorizedDeviceLabel||'Sin vincular')} <button data-release="${esc(u.id)}">Liberar dispositivo</button></td><td>${u.active?'Activo':'Inactivo'}</td><td><button data-status="${esc(u.id)}">${u.active?'Desactivar':'Activar'}</button></td></tr>`).join('')}</tbody></table></div>`;
 const bind=(selector,path,method)=>{$(selector).onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await api(path,method,Object.fromEntries(new FormData(e.target)));await refreshSession();await renderAdmin();notice('Cambio guardado.');}catch(err){notice(err.message);b.disabled=false;}};};bind('#plantForm','/admin/plants','POST');bind('#userForm','/admin/users','POST');bind('#accessForm','/admin/access','PUT');
 const requestPanel=document.createElement('section');requestPanel.className='panel';
 const profilePanel=document.createElement('section');profilePanel.className='panel';profilePanel.innerHTML=`<h2>Editar usuario existente</h2><p>Deja la contraseña vacía para conservar el acceso actual. Los permisos por planta se administran por separado.</p><form id="profileForm"><div class="grid">${select('userId','Usuario',state.users.map(u=>[u.id,u.name]))}${input('name','Nombre','','text',true)}${input('username','Usuario de ingreso','','text',true)}${select('role','Rol',[['admin','Administrador'],['supervisor','Supervisor'],['tecnico','Técnico'],['consulta','Consulta']])}${input('password','Nueva contraseña (opcional, mínimo 12 caracteres)','','password')}</div><button>Guardar usuario</button></form>`;$('#content').append(profilePanel);
 const pf=$('#profileForm'),loadProfile=()=>{const u=state.users.find(x=>x.id===pf.elements.userId.value);pf.elements.name.value=u.name;pf.elements.username.value=u.username;pf.elements.role.value=u.role;pf.elements.role.disabled=u.role==='admin';pf.elements.password.value='';};pf.elements.userId.onchange=loadProfile;loadProfile();bind('#profileForm','/admin/user-profile','PUT');
 requestPanel.innerHTML='<h2>Solicitudes de acceso y dispositivos</h2><p>Se conservan las solicitudes actuales. Aprobar cambia el dispositivo autorizado del usuario existente; un usuario nuevo aprobado obtiene solo lectura en HIPOCALCIO.</p><div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Equipo</th><th>Estado</th><th>Acción</th></tr></thead><tbody>'+state.requests.map(r=>`<tr><td>${esc(r.requested_name)}</td><td>${esc(r.device_label)}</td><td>${esc(r.status)}</td><td>${r.status==='pending'?`<button data-request="${esc(r.id)}" data-decision="approved">Aprobar</button> <button data-request="${esc(r.id)}" data-decision="denied">Negar</button>`:''}</td></tr>`).join('')+'</tbody></table></div>';$('#content').append(requestPanel);
 document.querySelectorAll('[data-request]').forEach(b=>b.onclick=async()=>{if(!confirm('¿Confirmar esta decisión sobre el acceso al dispositivo?'))return;try{await api('/admin/request','PUT',{requestId:b.dataset.request,decision:b.dataset.decision});await renderAdmin();notice('Solicitud actualizada.');}catch(e){notice(e.message);}});
 document.querySelectorAll('[data-release]').forEach(b=>b.onclick=async()=>{if(!confirm('¿Liberar el dispositivo y cerrar las sesiones de este usuario?'))return;try{await api('/admin/release-device','PUT',{userId:b.dataset.release});await renderAdmin();notice('Dispositivo liberado.');}catch(e){notice(e.message);}});
 const extra=document.createElement('section');extra.className='panel';extra.innerHTML=`
 <h2>Permisos específicos de lubricación</h2><p>Primero asigna acceso al módulo. Luego define qué acciones permite esta planta. “Solo lectura” nunca permite modificar aunque marques otras acciones.</p>
 <form id="lubActionsForm"><div class="grid">${select('userId','Usuario',users.map(u=>[u.id,u.name]))}${select('plantId','Planta',state.plants.map(p=>[p.id,p.name]))}</div>
 ${[['record','Registrar ejecuciones'],['editMaster','Crear y editar equipos, rutinas y asignaciones'],['delete','Eliminar registros'],['export','Exportar Excel / respaldo'],['config','Cambiar configuración']].map(([v,t])=>`<label class="check"><input type="checkbox" name="actions" value="${v}">${t}</label>`).join('')}
 <button ${users.length?'':'disabled'}>Guardar acciones</button></form>
 <h2>Permisos por técnica de medición</h2><p>El acceso general al módulo es obligatorio. Este ajuste puede restringir cada técnica.</p>
 <form id="techAccessForm"><div class="grid">${select('userId','Usuario',users.map(u=>[u.id,u.name]))}${select('plantId','Planta',state.plants.map(p=>[p.id,p.name]))}${select('technique','Técnica',Object.keys(spec))}${select('permission','Permiso',[['ninguno','Sin acceso'],['lectura','Solo lectura'],['edicion','Registrar y editar']])}</div><button ${users.length?'':'disabled'}>Guardar técnica</button></form>`;
 $('#content').append(extra);
 const lubForm=$('#lubActionsForm');
 const loadActions=()=>{const u=lubForm.elements.userId.value,p=lubForm.elements.plantId.value,custom=state.lubActions.find(x=>x.user_id===u&&x.plant_id===p),actions=custom?JSON.parse(custom.actions):['record','editMaster','export'];lubForm.querySelectorAll('[name=actions]').forEach(c=>c.checked=actions.includes(c.value));};
 lubForm.elements.userId.onchange=loadActions;lubForm.elements.plantId.onchange=loadActions;loadActions();
 lubForm.onsubmit=async e=>{e.preventDefault();try{const f=new FormData(lubForm);await api('/admin/lub-actions','PUT',{userId:f.get('userId'),plantId:f.get('plantId'),actions:f.getAll('actions')});await refreshSession();await renderAdmin();notice('Permisos de lubricación guardados.');}catch(e){notice(e.message);}};
 bind('#techAccessForm','/admin/tech-access','PUT');
 const techForm=$('#techAccessForm');const loadTech=()=>{const g=state.techGrants.find(x=>x.user_id===techForm.elements.userId.value&&x.plant_id===techForm.elements.plantId.value&&x.technique===techForm.elements.technique.value);techForm.elements.permission.value=g?.permission||state.grants.find(x=>x.user_id===techForm.elements.userId.value&&x.plant_id===techForm.elements.plantId.value&&x.module==='medicion')?.permission||'ninguno';};
 ['userId','plantId','technique'].forEach(n=>techForm.elements[n].onchange=loadTech);loadTech();
 document.querySelectorAll('[data-status]').forEach(b=>b.onclick=async()=>{try{const u=users.find(u=>u.id===b.dataset.status);await api('/admin/user-status','PUT',{userId:u.id,active:!u.active});await renderAdmin();}catch(e){notice(e.message);}});
 }catch(e){notice(e.message);}}
$('#plant').onchange=()=>{plant=$('#plant').value;load();};document.querySelectorAll('[data-module]').forEach(b=>b.onclick=()=>openModule(b.dataset.module).catch(e=>notice(e.message)));
$('#loginForm').onsubmit=async e=>{
 e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;$('#askAccess').hidden=true;
 const save=supportsStore&&$('#savePin').checked,username=loginName.value.trim(),password=pin.value;
 try{
  await api('/login','POST',{username,password,...getDevice()});
  await refreshSession();showPlants();
  if(save)try{await navigator.credentials.store(new PasswordCredential({id:session.user.username||username,password}));}
  catch{notice('Ingresaste correctamente. El navegador no pudo guardar la contraseña.');}
 }catch(err){$('#loginMessage').textContent=err.message;}finally{b.disabled=false;}
};
$('#logout').onclick=async()=>{try{await api('/logout','POST',{});}catch(e){notice(e.message);}finally{clearSession();}};
$('#setup').hidden=true;$('#setupForm').onsubmit=async e=>{e.preventDefault();try{await api('/setup','POST',Object.fromEntries(new FormData(e.target)));e.target.reset();$('#setup').hidden=true;$('#loginMessage').textContent='Administrador creado. Ya puedes iniciar sesión.';}catch(err){$('#loginMessage').textContent=err.message;}};
refreshSession().then(()=>new URLSearchParams(location.search).has('admin')&&session.user.role==='admin'?openModule('admin'):showPlants()).catch(()=>clearSession());

async function deviceAccess(confirmRequest){
 const username=$('#loginForm [name=username]').value.trim();
 if(!username){$('#loginMessage').textContent='Escribe tu usuario para entrar o solicitar acceso.';return;}
 const button=$('#deviceLogin'),ask=$('#askAccess');
 if(confirmRequest&&(ask.hidden||ask.dataset.username!==username||!confirm('¿Solicitar autorización para «'+username+'»? Revisa los espacios y el nombre antes de continuar.')))return;
 button.disabled=true;ask.hidden=true;
 try{const result=await api('/auth/request-access','POST',{username,confirmRequest,...getDevice()});
 if(result.status==='CONFIRM_REQUIRED'){
  $('#loginMessage').textContent='Revisa el usuario y sus espacios. No se envió ninguna solicitud. Si necesitas autorizar este dispositivo, pulsa Solicitar autorización.';
  ask.dataset.username=username;ask.hidden=loginName.value.trim()!==username;return;
 }
 if(result.status==='PENDING'){$('#loginMessage').textContent='Solicitud enviada. El administrador debe autorizar este dispositivo.';return;}
 await refreshSession();showPlants();
 }catch(e){$('#loginMessage').textContent=e.message;}finally{button.disabled=false;}
};
$('#deviceLogin').onclick=()=>deviceAccess(false);
$('#askAccess').onclick=()=>deviceAccess(true);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
let installPrompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('#installApp').hidden=false;});
$('#installApp').onclick=async()=>{if(!installPrompt)return;await installPrompt.prompt();installPrompt=null;$('#installApp').hidden=true;};
