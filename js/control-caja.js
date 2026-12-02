import {pesos,decimal} from './cotizacion-core.js?v=20';
import {esc} from './cotizacion-vista.js?v=16';
// Caja ZAIN y oficinas tipo Tricount con libro flexible: registrar, corregir, mover de pedido y borrar cualquier movimiento.
// Los saldos y las reglas viven en la base (zain_caja_resumen y zain_libro_operar); aquí solo se captura.
const $=s=>document.querySelector(s),api=(op,b,q)=>window.ZAINEquipo.call(op,b,q);
const personas={juan_pablo:'Juan Pablo',garcia:'García',zain:'Caja ZAIN',oficina_jp:'Oficina JP',oficina_garcia:'Oficina García'},CAJAS=['zain','oficina_jp','oficina_garcia'];
const hoy=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'});
// Los repartos de utilidad van aparte: «Todo» y los totales de cada cuenta no los cuentan (27-oct-2026, JP).
const FILTROS=[['','Todo sin repartos'],['todo','Todo con repartos'],['cobro','Cobros'],['gasto','Gastos'],['caja','Transferencias'],['reparto','Repartos']];
const TIPOS=[['cobro','Cobro de pedido'],['gasto','Gasto'],['ingreso','Ingreso'],['reembolso','Reembolso'],['transferencia','Transferencia'],['reparto','Reparto']];
let avisoHasta=0,datos=null,detalle=null,verTarjeta=null,categorias={gasto:[],ingreso:[]},epoca=0,filtro='',cuenta='',visibles=30,ocupado=false,editando=null,ultima=null,porBorrar=null;
// Casillas del libro para sumar varios movimientos (27-oct-2026, JP).
const marcados=new Set();
// Finanzas de cada pedido (partidas cotizadas y partida de cada gasto) para elegir la partida al registrar un gasto.
const gastosPedido=new Map();

export function montarCaja(){
 $('#finTablero').insertAdjacentHTML('beforebegin',`<section id="finCaja" class="cot-panel fin-caja" aria-labelledby="finCajaTitulo">
 <div class="fin-caja-cab"><div><h2 id="finCajaTitulo">Caja y cuentas</h2><p class="cot-ayuda">Saldos al momento. Todo se puede corregir, mover de pedido o borrar desde el libro de movimientos, al final de la página.</p></div>
 <div class="fin-caja-acciones"><button type="button" class="btn btn--azul" data-nuevo="cobro">+ Registrar movimiento</button><button type="button" class="btn btn--linea" data-nuevo="reparto">Repartir utilidad</button></div></div>
 <p id="cajaEstado" class="control__estado" role="status"></p><div id="cajaSaldos"></div>
 <form id="cajaForm" class="fin-form fin-caja-form" hidden novalidate>
  <h3 class="fin-ancho" id="cajaFormTitulo">Registrar movimiento</h3>
  <fieldset class="fin-tipo fin-ancho"><legend class="sr-only">Tipo</legend>${TIPOS.map(([v,t])=>`<label class="cot-chip"><input type="radio" name="tipo" value="${v}"><span>${t}</span></label>`).join('')}</fieldset>
  <label class="fin-ancho" data-campo="pedido">Pedido<select name="pedido"></select><small data-saldo-pedido></small></label>
  <label class="fin-ancho" data-campo="partida">Partida<select name="partida"></select><small>Para comparar lo pagado contra lo cotizado de cada partida.</small></label>
  <label data-campo="ruta">De<select name="de">${Object.entries(personas).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select></label>
  <label data-campo="para">Para<select name="para">${Object.entries(personas).map(([k,t])=>`<option value="${k}"${k==='zain'?' selected':''}>${t}</option>`).join('')}</select></label>
  <label data-campo="persona"><span data-persona-label>Quién pagó</span><select name="persona"></select></label>
  <label>Importe (MXN)<input name="importe" type="number" inputmode="decimal" min="0.01" step="0.01" required></label>
  <label>Fecha<input name="fecha" type="date" required></label>
  <label data-campo="categoria">Categoría<select name="categoria"></select></label>
  <fieldset data-campo="grupo" class="fin-tipo"><legend>¿Qué tipo de gasto?</legend><label class="cot-chip"><input type="radio" name="grupo" value="base"><span>Material del pedido</span></label><label class="cot-chip"><input type="radio" name="grupo" value="extra"><span>Gasto extra</span></label></fieldset>
  <label class="fin-ancho"><span data-concepto-label>Concepto</span><input name="concepto" maxlength="180"></label>
  <label data-campo="iva">IVA recuperable (MXN)<input name="iva" type="number" inputmode="decimal" min="0" step="0.01" value="0.00"></label>
  <label class="fin-ancho" data-campo="comprobante">Comprobante (opcional)<input name="archivo" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"><small data-comprobante-actual>JPG, PNG, WEBP o PDF · hasta 4 MB</small></label>
  <p class="cot-ayuda fin-ancho" data-ayuda></p>
  <div class="fin-ancho fin-caja-botones"><button class="btn btn--azul" type="submit">Guardar</button><button type="button" class="btn-texto" data-cancelar>Cancelar</button><button type="button" class="btn-texto fin-borrar" data-borrar-form hidden>Borrar este movimiento</button></div>
  <p id="cajaMensaje" class="fin-ancho" role="status"></p></form></section>`);
 // El libro va al final, después del tablero, para no tener que bajar más conforme crece.
 $('#finTablero').insertAdjacentHTML('afterend',`<section id="finLibro" class="cot-panel fin-caja" aria-labelledby="finLibroTitulo">
 <div class="fin-movscab fin-libro-cab"><h2 id="finLibroTitulo">Libro de movimientos</h2><div class="bandeja-chips" id="cajaFiltro">${FILTROS.map(([v,t])=>`<button type="button" data-filtro="${v}">${t}</button>`).join('')}</div></div>
 <div class="fin-cuentas" id="cajaCuentas" role="group" aria-label="Movimientos de una cuenta"></div>
 <ol id="cajaLibro" class="fin-libro"></ol>
 <div id="cajaTotales" class="fin-libro-totales" role="status"></div></section>`);
 for(const id of ['#finCaja','#finLibro'])$(id).addEventListener('click',clic);
 $('#finLibro').addEventListener('change',e=>{if(e.target.matches('[data-marcar-todos]')){for(const m of filtrados())e.target.checked?marcados.add(m.id):marcados.delete(m.id);libro();return;}const c=e.target.closest('[data-marcar]');if(!c)return;c.checked?marcados.add(c.dataset.marcar):marcados.delete(c.dataset.marcar);c.closest('li')?.classList.toggle('fin-libro-fila--marcada',c.checked);totales();});
 $('#cajaForm').addEventListener('change',e=>{if(['tipo','pedido','persona'].includes(e.target.name))formulario(false,e.target.name);});
 $('#cajaForm').addEventListener('input',e=>{if(['importe','partida'].includes(e.target.name))e.target.dataset.tocado='1';});
 $('#cajaForm').addEventListener('submit',guardar);
}
export async function cargarCaja(){
 const turn=++epoca,conAviso=Date.now()<avisoHasta;if(!conAviso)$('#cajaEstado').textContent='Calculando saldos…';
 try{const r=await api('caja');if(turn!==epoca)return;datos=r.caja;detalle=r.detalle||null;categorias=r.categorias||categorias;pintar();if(Date.now()>=avisoHasta)$('#cajaEstado').textContent='';}
 catch(e){if(turn!==epoca)return;$('#cajaEstado').textContent=/no encontrada|404|zain_caja/i.test(e.message)?'Falta aplicar la actualización de la caja en el servidor.':e.message;}
}
export function limpiarCaja(){epoca++;datos=null;detalle=null;verTarjeta=null;editando=null;gastosPedido.clear();marcados.clear();for(const id of ['cajaSaldos','cajaLibro'])$('#'+id)?.replaceChildren();}
const firmado=n=>(n>0?'+':n<0?'−':'')+pesos(Math.abs(n));
// ===== Desglose de cada tarjeta de saldo: solo lo pendiente (JP, 27-nov y 2-dic-2026) =====
// JP, 2-dic: «que los más viejos se vayan matando con los más viejos y ya me quede el saldo de los últimos más nuevos».
// Los pagos y abonos cubren primero lo más antiguo (PEPS), así que lo pendiente son los movimientos más recientes del mismo
// signo que el saldo. El que quedó cubierto a medias sale con su importe completo, lo abonado y lo que falta. Suma exacta a
// la tarjeta; lo anterior ya está conciliado y se ve en el libro.
const SOCIOS=['juan_pablo','garcia'];
const tarjetaAttrs=(k,clase)=>`class="fin-kpi-clic ${clase}${verTarjeta===k?' on':''}" data-tarjeta="${k}" aria-expanded="${verTarjeta===k}" aria-controls="cajaDesglose"`;
const pista=k=>`<em>${verTarjeta===k?'Ocultar desglose ▴':'Ver lo pendiente ▾'}</em>`;
const saldoDe=k=>SOCIOS.includes(k)?Number(datos.socios[k]):Number((datos.cajas||{zain:datos.caja})[k]||0);
// Transferencia directa entre socios (27-nov-2026): quien entrega tiene menos dinero del negocio (+), quien recibe −.
const entreSocios=m=>m.origen==='caja'&&m.tipo==='transferencia'&&SOCIOS.includes(m.origen_persona)&&SOCIOS.includes(m.destino);
const efectoTarjeta=(m,k)=>SOCIOS.includes(k)?(entreSocios(m)?(m.origen_persona===k?Number(m.importe):m.destino===k?-Number(m.importe):0):m.persona===k?Number(m.efecto_socio)||0:0):efectoEn(m,k);
// Etiqueta de cada movimiento en el desglose.
function etiqueta(m){
 const quien=personas[m.persona]||'';
 return m.origen==='pago'?'Cobro':m.origen==='caja'?(m.tipo==='reparto'?'Reparto a '+personas[m.destino]:(personas[m.origen_persona]||'')+' → '+(personas[m.destino]||'')):m.tipo==='reembolso'?'Reembolso a '+quien:m.tipo==='ingreso'?'Ingreso':'Gasto';
}
// Recorre el libro (viene del más nuevo al más viejo) tomando los movimientos del signo del saldo hasta completarlo.
function abiertos(k){
 const saldo=saldoDe(k),signo=Math.sign(saldo),filas=[];let falta=Math.abs(saldo),conciliados=0;
 for(const m of datos.libro){
  const v=efectoTarjeta(m,k)*signo;if(!v||!signo)continue;
  if(v<0||falta<=0){conciliados++;continue;}
  const toma=Math.min(v,falta);falta-=toma;filas.push({m,total:v,falta:toma});
 }
 return {saldo,signo,filas,resto:falta,conciliados};
}
// Qué es lo pendiente según la tarjeta y el signo del saldo.
function textosPendiente(k,signo){
 if(SOCIOS.includes(k))return signo>0?{titulo:'Lo que ZAIN le debe',ayuda:'Gastos que pagó de su bolsa (o dinero que metió) y que todavía no se le reponen. Lo que ya recibió cubre primero lo más antiguo.',abono:'ya se le pagó'}
  :{titulo:'Dinero del negocio que tiene',ayuda:'Cobros que recibió y todavía no pasa a una caja. Lo que ya entregó o pagó cubre primero lo más antiguo.',abono:'ya lo entregó'};
 return signo<0?{titulo:'Lo que se le debe a '+personas[k],ayuda:'Facturas y gastos que pagó y todavía no se le reponen. Cada abono cubre primero la factura más antigua.',abono:'abonado'}
  :{titulo:'De dónde sale el saldo',ayuda:'Entradas más recientes que todavía no se gastan. Lo que ya salió se descuenta primero de lo más antiguo.',abono:'ya se usó'};
}
function desgloseCuenta(k){
 const {saldo,signo,filas,resto,conciliados}=abiertos(k),socioK=SOCIOS.includes(k),tx=textosPendiente(k,signo);
 const renglon=({m,total,falta})=>{const parcial=falta!==total,quien=personas[m.persona]||'';
  const extra=[m.folio?m.folio:m.origen==='general'?'General':'',!socioK&&m.origen!=='caja'&&quien&&m.persona!==k&&m.tipo!=='reembolso'?quien:''].filter(Boolean).join(' · ');
  return `<li class="fin-util-fila fin-cuenta-fila"><div><b>${esc(etiqueta(m))}</b> <span class="fin-util-cliente">${esc(m.concepto)}</span><p>${esc(fechaLarga(m.fecha))}${extra?' · '+esc(extra):''}</p>${parcial?`<p class="fin-cuenta-parcial">De ${esc(pesos(total))} ${tx.abono} ${esc(pesos(total-falta))} · <b>falta ${esc(pesos(falta))}</b></p>`:''}</div><b class="num">${esc(pesos(falta))}</b></li>`;};
 const saldoTxt=socioK?(signo>0?'ZAIN le debe':signo<0?'Tiene dinero del negocio':'Sin saldo'):(signo<0?'Se le debe':'Saldo');
 return `<section id="cajaDesglose" class="fin-util" aria-label="Lo pendiente de ${esc(personas[k])}">
 <div class="fin-util-cab"><h3>${signo?esc(tx.titulo):'Sin saldo'} · ${esc(personas[k])}</h3><button type="button" class="btn-texto" data-tarjeta="${k}">Cerrar</button></div>
 ${signo?`<p class="cot-ayuda">${tx.ayuda}</p>`:''}
 <div class="fin-cuenta-resumen"><div><small>${saldoTxt}</small><b class="num">${esc(pesos(Math.abs(saldo)))}</b></div><div><small>Pendientes</small><b class="num">${filas.length}</b></div><div><small>Ya conciliados</small><b class="num">${conciliados}</b></div></div>
 ${resto>0?`<p class="cot-alerta">Faltan ${esc(pesos(resto))} que vienen de movimientos anteriores a los que trae el libro.</p>`:''}
 ${signo?`<ol class="fin-util-lista">${filas.map(renglon).join('')}<li class="fin-util-fila fin-util-total"><div><b>Total pendiente</b><p>Igual a la tarjeta.</p></div><b class="num">${esc(pesos(Math.abs(saldo)))}</b></li></ol>`:'<p class="cot-ayuda">Todo está conciliado: no hay nada pendiente en esta cuenta.</p>'}
 <div class="fin-cuenta-pie"><button type="button" class="btn btn--linea" data-ver-libro="${k}">Ver todo en el libro de movimientos</button></div></section>`;
}
function socio(k){
 const v=Number(datos.socios[k]);
 return `<button type="button" ${tarjetaAttrs(k,v<0?'fin-debe':'')}><small>${personas[k]}</small><strong>${esc(pesos(Math.abs(v)))}</strong><span>${v>0?'ZAIN le debe':v<0?'Tiene dinero del negocio':'Sin saldo'}</span>${pista(k)}</button>`;
}
function pintar(){
 const u=datos.utilidad,n=k=>Number(u.por_repartir[k]),caja=Number(datos.caja),cerrados=Number(u.pedidos_cerrados);
 const cajas=datos.cajas||{zain:caja},cajaHTML=(k,nota)=>{const v=Number(cajas[k]||0);return `<button type="button" ${tarjetaAttrs(k,(k==='zain'?'fin-kpi-neta ':'')+(v<0?'fin-negativa':''))}><small>${personas[k]}</small><strong>${esc(firmado(v).replace(/^\+/,''))}</strong><span>${nota}</span>${pista(k)}</button>`;};
 $('#cajaSaldos').innerHTML=`<div class="fin-kpis fin-saldos">${cajaHTML('zain','Dinero del negocio · con IVA')}${cajaHTML('oficina_jp','Caja aparte')}${cajaHTML('oficina_garcia','Caja aparte')}${socio('juan_pablo')}${socio('garcia')}
 <button type="button" class="fin-kpi-clic${verTarjeta==='utilidad'?' on':''}" data-tarjeta="utilidad" aria-expanded="${verTarjeta==='utilidad'}" aria-controls="cajaDesglose"><small>Por repartir · utilidad cerrada</small><strong>${esc(pesos(Math.max(0,n('juan_pablo'))+Math.max(0,n('garcia'))))}</strong><span>JP ${esc(pesos(n('juan_pablo')))} · García ${esc(pesos(n('garcia')))}</span><span>${cerrados} ${cerrados===1?'pedido cerrado':'pedidos cerrados'} · repartido ${esc(pesos(Number(u.repartido.juan_pablo)+Number(u.repartido.garcia)))}</span><em>${verTarjeta==='utilidad'?'Ocultar desglose ▴':'Ver lo pendiente ▾'}</em></button></div>
 ${verTarjeta==='utilidad'?desglose():verTarjeta?desgloseCuenta(verTarjeta):''}
 ${Number(datos.iva_cobrado)?`<p class="cot-ayuda">IVA incluido en las ventas: ${esc(pesos(Number(datos.iva_cobrado)))}. Todo se cuenta con IVA; si un cliente pide factura, ese IVA se paga.</p>`:''}
 ${porCerrarAviso(u)}
 ${Number(datos.papelera)?`<p class="cot-alerta">El libro incluye cobros o gastos de ${datos.papelera} ${datos.papelera==1?'pedido':'pedidos'} en papelera. Es dinero real: restaura el pedido o corrige sus movimientos.</p>`:''}`;
 libro();
}
// ===== Desglose de «Por repartir» (JP, 27-nov-2026) =====
// Qué le toca a cada socio de cada pedido cerrado, los generales 50/50 y lo ya repartido; abajo, lo que llevan los pedidos
// aprobados que faltan por cerrar. Los números salen de zain_caja_utilidad_detalle con las mismas reglas que la tarjeta.
const ESTADOS={aceptado:'Aceptado',confirmado:'Confirmado',produccion:'En producción',entregado:'Entregado'};
const N=v=>Number(v)||0,suma=(l,k)=>l.reduce((a,x)=>a+N(x[k]),0);
const repartoTexto=bp=>{const j=N(bp)/100;return j===50?'50/50':'JP '+j+'% · García '+(100-j)+'%';};
const fechaLarga=f=>f?new Date(f+'T12:00:00').toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric'}):'';
const monto=v=>`<b class="num${N(v)<0?' fin-egreso':''}">${esc(firmado(N(v)).replace(/^\+/,''))}</b>`;
const folioBoton=x=>`<button type="button" class="fin-util-folio" data-util-pedido="${esc(x.id)}" title="Abrir el pedido">${esc(x.folio||'Pedido')}</button>`;
function porCerrarAviso(u){
 const l=detalle?.por_cerrar;
 if(!l)return Number(u.provisional)?`<p class="cot-ayuda">Utilidad provisional de pedidos vendidos sin cerrar: ${esc(pesos(Number(u.provisional)))}. Se puede repartir al cerrarlos.</p>`:'';
 const con=l.filter(x=>x.utilidad!=null);if(!l.length||verTarjeta==='utilidad')return '';
 return `<p class="cot-ayuda">Próximo a repartir: <b>${esc(firmado(suma(con,'utilidad')).replace(/^\+/,''))}</b> en ${l.length} ${l.length===1?'pedido aprobado':'pedidos aprobados'} sin cerrar. <button type="button" class="btn-texto" data-tarjeta="utilidad">Ver desglose</button></p>`;
}
// Solo lo pendiente (JP, 27-nov-2026: «solamente lo que falta por repartir y lo que está próximo a repartir»). Los repartos
// no van ligados a un pedido: lo pagado (y los generales) cubre primero los pedidos cerrados más antiguos, así que lo que
// falta son los cerrados más recientes; el que quedó cubierto a medias muestra solo lo que falta. Suma exacta a la tarjeta.
function pendientes(c){
 const filas=new Map(),orden=[...c].sort((a,b)=>String(b.cerrado).localeCompare(String(a.cerrado))),ajuste={juan_pablo:0,garcia:0};
 for(const k of SOCIOS){
  let falta=N(datos.utilidad.por_repartir[k]);
  if(falta<0){ajuste[k]=falta;continue;}
  for(const x of orden){
   if(falta<=0)break;
   const parte=N(x[k]),toma=parte>0?Math.min(parte,falta):parte;if(!toma)continue;
   falta-=toma;if(!filas.has(x.id))filas.set(x.id,{x,juan_pablo:0,garcia:0,parcial:false});
   const f=filas.get(x.id);f[k]=toma;if(toma!==parte)f.parcial=true;
  }
  ajuste[k]+=falta;
 }
 return {filas:orden.filter(x=>filas.has(x.id)).map(x=>filas.get(x.id)),ajuste};
}
function desglose(){
 if(!detalle)return `<section id="cajaDesglose" class="fin-util"><p class="cot-ayuda">El desglose todavía no está disponible. Actualiza la página en un momento.</p></section>`;
 const u=datos.utilidad,pc=detalle.por_cerrar||[],{filas,ajuste}=pendientes(detalle.cerrados||[]);
 const cab=`<li class="fin-util-fila fin-util-titulos" aria-hidden="true"><span></span><small>JP</small><small>García</small></li>`;
 const celda=v=>v?monto(v):'<b class="num">—</b>';
 const filaPendiente=f=>`<li class="fin-util-fila"><div>${folioBoton(f.x)}${f.x.cliente?` <span class="fin-util-cliente">${esc(f.x.cliente)}</span>`:''}<p>Cerrado ${esc(fechaLarga(f.x.cerrado))} · utilidad ${esc(firmado(N(f.x.utilidad)).replace(/^\+/,''))} · ${esc(repartoTexto(f.x.reparto_bp))}</p>${f.parcial?`<p class="fin-cuenta-parcial">Utilidad de este pedido: JP ${esc(pesos(N(f.x.juan_pablo)))} · García ${esc(pesos(N(f.x.garcia)))}; ya se repartió una parte · <b>falta lo de las columnas</b></p>`:''}</div>${celda(f.juan_pablo)}${celda(f.garcia)}</li>`;
 const filaAjuste=ajuste.juan_pablo||ajuste.garcia?`<li class="fin-util-fila"><div><b>${ajuste.juan_pablo<0||ajuste.garcia<0?'Repartido de más':'Gastos e ingresos generales'}</b><p>${ajuste.juan_pablo<0||ajuste.garcia<0?'Se repartió más que la utilidad cerrada; se descuenta de lo próximo.':'Neto de generales que todavía no se ha repartido.'}</p></div>${celda(ajuste.juan_pablo)}${celda(ajuste.garcia)}</li>`:'';
 const total=`<li class="fin-util-fila fin-util-total"><div><b>Falta repartir</b><p>Ya descontados los repartos pagados y los gastos generales.</p></div>${monto(u.por_repartir.juan_pablo)}${monto(u.por_repartir.garcia)}</li>`;
 const con=pc.filter(x=>x.utilidad!=null),sin=pc.length-con.length;
 const filaAbierto=x=>`<li class="fin-util-fila"><div>${folioBoton(x)}${x.cliente?` <span class="fin-util-cliente">${esc(x.cliente)}</span>`:''} <span class="fin-util-estado">${esc(ESTADOS[x.estado]||x.estado)}</span>
  <p>Venta ${esc(pesos(N(x.venta)))} · cobrado ${esc(pesos(N(x.cobrado)))}${N(x.por_cobrar)?` · <b>falta cobrar ${esc(pesos(N(x.por_cobrar)))}</b>`:' · cobrado completo'}</p>
  <p>Gastos registrados ${esc(pesos(N(x.gastos)))}${x.costo_cotizado!=null?` · costo cotizado ${esc(pesos(N(x.costo_cotizado)))}`:''}${x.utilidad!=null?` · utilidad hasta hoy <b>${esc(firmado(N(x.utilidad)).replace(/^\+/,''))}</b> · ${esc(repartoTexto(x.reparto_bp))}`:' · <b>sin costo cotizado ni gastos: no se cuenta</b>'}</p></div>
  ${x.utilidad!=null?monto(x.juan_pablo)+monto(x.garcia):'<b class="num">—</b><b class="num">—</b>'}</li>`;
 const futuro=k=>N(u.por_repartir[k])+suma(con,k);
 return `<section id="cajaDesglose" class="fin-util" aria-label="Lo que falta por repartir">
 <div class="fin-util-cab"><h3>Lo que falta por repartir</h3><button type="button" class="btn-texto" data-tarjeta="utilidad">Cerrar</button></div>
 <h4>Pedidos cerrados sin repartir · ${filas.length}</h4>
 <ol class="fin-util-lista">${filas.length||filaAjuste?cab+filas.map(filaPendiente).join('')+filaAjuste+total:'<li class="cot-ayuda">Todo lo cerrado ya se repartió.</li>'}</ol>
 <h3 class="fin-util-sub">Próximo a repartir · ${pc.length} ${pc.length===1?'pedido aprobado':'pedidos aprobados'} sin cerrar</h3>
 <p class="cot-ayuda">Utilidad hasta hoy: venta menos el costo cotizado del material (o lo ya gastado, si es más) y los gastos extra registrados. Se reparte al cerrar el pedido.</p>
 <ol class="fin-util-lista">${pc.length?cab+pc.map(filaAbierto).join('')+`<li class="fin-util-fila fin-util-total"><div><b>Próximo a repartir</b><p>${esc(pesos(suma(con,'utilidad')))} en total · falta cobrar ${esc(pesos(suma(pc,'por_cobrar')))}${sin?` · ${sin} sin costo no se cuenta${sin===1?'':'n'}`:''}</p></div>${monto(suma(con,'juan_pablo'))}${monto(suma(con,'garcia'))}</li>
  <li class="fin-util-fila fin-util-futuro"><div><b>Les tocaría en total</b><p>Lo que falta repartir más lo próximo</p></div>${monto(futuro('juan_pablo'))}${monto(futuro('garcia'))}</li>`:'<li class="cot-ayuda">No hay pedidos aprobados pendientes de cerrar.</li>'}</ol></section>`;
}
const tipoDe=m=>m.origen==='pago'?'cobro':m.origen==='caja'?(m.tipo==='reparto'?'reparto':'caja'):m.tipo==='ingreso'?'cobro':'gasto';
// Dinero que entra (+) o sale (−) de una cuenta con cada movimiento. Los reembolsos salen de la Caja ZAIN.
function efectoEn(m,k){
 const n=Number(m.importe);
 if(m.origen==='pago')return m.persona===k?n:0;
 if(m.origen==='caja')return (m.destino===k?n:0)-(m.origen_persona===k?n:0);
 if(m.tipo==='reembolso')return m.persona===k?n:k==='zain'?-n:0;
 if(m.tipo==='ingreso')return m.persona===k?n:0;
 return m.persona===k?-n:0;
}
// Lo que muestra cada renglón: con una cuenta elegida, su entrada o salida. En «Todas» (JP, 21-nov-2026), lo que suma o
// resta al negocio: un cobro suma y un gasto resta aunque lo haya recibido o pagado un socio de su bolsa (antes salían en
// gris porque no tocaban ninguna caja). Transferencias y reembolsos solo mueven dinero entre cuentas: no suman ni restan.
// Es el efecto en las cajas menos lo que el negocio le debe a los socios (efecto_socio > 0 = ZAIN le debe).
const montoDe=m=>cuenta?efectoEn(m,cuenta):filtro==='reparto'?Number(m.importe):(Number(m.efecto_caja)||0)-(Number(m.efecto_socio)||0);
const soloMueve=m=>m.tipo==='reembolso'||m.origen==='caja'&&m.tipo!=='reparto';
const enFiltro=m=>filtro==='todo'?true:filtro?tipoDe(m)===filtro||(filtro==='gasto'&&m.tipo==='reembolso'):tipoDe(m)!=='reparto';
const filtrados=()=>datos.libro.filter(m=>enFiltro(m)&&(!cuenta||efectoEn(m,cuenta)!==0));
function totales(){
 const lista=filtrados(),suma=l=>l.reduce((a,m)=>a+montoDe(m),0),entra=lista.reduce((a,m)=>a+Math.max(0,montoDe(m)),0),sale=lista.reduce((a,m)=>a+Math.min(0,montoDe(m)),0);
 const sel=lista.filter(m=>marcados.has(m.id)),todos=lista.length>0&&sel.length===lista.length;
 $('#cajaTotales').innerHTML=lista.length?`<label class="fin-libro-todos"><input type="checkbox" data-marcar-todos${todos?' checked':''}> Seleccionar todos</label>`+
  `<div><small>${filtro==='reparto'?'Repartos':cuenta?'Total · '+esc(personas[cuenta]):'Resultado del negocio (cobros menos gastos)'}${filtro==='todo'?' · con repartos':filtro?'':' · sin repartos'} · ${lista.length} ${lista.length===1?'movimiento':'movimientos'}</small><strong class="num">${esc(firmado(suma(lista)))}</strong><span>Entradas ${esc(pesos(entra))} · Salidas ${esc(pesos(-sale))}</span></div>`+
  `<div class="${sel.length?'':'fin-libro-sinsel'}"><small>Seleccionados · ${sel.length}</small><strong class="num">${esc(firmado(suma(sel)))}</strong>${sel.length?'<button type="button" class="btn-texto" data-quitar-marcas>Quitar selección</button>':'<span>Marca la casilla de cada movimiento</span>'}</div>`:'';
}
const claseDe=m=>m.origen==='pago'?'cobro':m.tipo;
function libro(){
 for(const b of $('#cajaFiltro').children){const on=b.dataset.filtro===filtro;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));}
 $('#cajaCuentas').innerHTML=[['','Todas'],...Object.entries(personas)].map(([k,t])=>{const n=datos.libro.filter(m=>enFiltro(m)&&(!k||efectoEn(m,k)!==0)).length;return `<button type="button" class="fin-cuenta${k===cuenta?' on':''}" data-cuenta="${k}" aria-pressed="${k===cuenta}"><b>${esc(t)}</b><span>${n} ${n===1?'movimiento':'movimientos'}</span></button>`;}).join('');
 const lista=filtrados(),parte=lista.slice(0,visibles);
 $('#cajaLibro').innerHTML=parte.length?parte.map(fila).join('')+(lista.length>visibles?`<li class="fin-libro-mas"><button type="button" class="btn btn--linea" data-mas>Ver más (${lista.length-visibles})</button></li>`:''):'<li class="cot-ayuda">Sin movimientos con este filtro.</li>';
 totales();
}
function fila(m){
 const ec=Number(m.efecto_caja),es=Number(m.efecto_socio),quien=personas[m.persona]||'',monto=montoDe(m);
 const titulo=m.origen==='pago'?'Cobro':m.origen==='caja'?(m.tipo==='reparto'?'Reparto a '+personas[m.destino]:(personas[m.origen_persona]||'')+' → '+(personas[m.destino]||'')):m.tipo==='reembolso'?'Reembolso a '+quien:m.tipo==='ingreso'?'Ingreso':'Gasto';
 const detalle=[m.folio?esc(m.folio)+(m.en_papelera?' (papelera)':''):m.origen==='general'?'General':'',m.origen==='pago'?'Recibió '+quien:m.origen==='pedido'||m.origen==='general'?(m.tipo==='gasto'?'Pagó ':m.tipo==='ingreso'?'Recibió ':'')+(m.tipo==='reembolso'?'':quien):'',m.origen!=='caja'&&!ec&&es?(es>0?'ZAIN le debe a '+quien+' '+pesos(es):quien+' tiene '+pesos(-es)+' del negocio'):'',!cuenta&&filtro!=='reparto'&&!monto&&soloMueve(m)?'Solo mueve dinero entre cuentas: no suma ni resta':''].filter(Boolean).join(' · ');
 const acciones=porBorrar===m.id?`<span class="fin-confirmar">¿Borrar? <button type="button" class="btn-texto fin-borrar" data-borrar-si="${esc(m.id)}">Sí, borrar</button><button type="button" class="btn-texto" data-borrar-no>No</button></span>`:`${m.comprobante?`<button type="button" class="btn-texto" data-ver-comprobante="${esc(m.id)}">Ver comprobante</button>`:''}<button type="button" class="btn-texto" data-editar="${esc(m.id)}">Editar</button><button type="button" class="btn-texto fin-borrar" data-borrar="${esc(m.id)}">Borrar</button>`;
 const marca=marcados.has(m.id);
 return `<li class="fin-libro-fila${editando?.id===m.id?' fin-libro-fila--editando':''}${marca?' fin-libro-fila--marcada':''}"><input type="checkbox" class="fin-libro-marca" data-marcar="${esc(m.id)}"${marca?' checked':''} aria-label="Seleccionar ${esc(titulo)} del ${esc(fechaCorta(m.fecha))}"><span class="fin-libro-fecha">${esc(fechaCorta(m.fecha))}</span><div><b>${esc(titulo)}</b><p>${esc(m.concepto)}</p>${detalle?`<p class="fin-libro-meta">${detalle}</p>`:''}<div class="gastos-acciones">${acciones}</div></div><strong class="${monto>0?'fin-ingreso':monto<0?'fin-egreso':'fin-neutro'}" title="${cuenta?'Entrada o salida de '+esc(personas[cuenta]):'Lo que suma o resta al negocio'}">${monto?esc(firmado(monto)):esc(pesos(Number(m.importe)))}</strong></li>`;
}
const fechaCorta=f=>new Date(f+'T12:00:00').toLocaleDateString('es-MX',{day:'numeric',month:'short'});
const opciones=(lista,v)=>lista.map(([k,t])=>`<option value="${esc(k)}"${k===v?' selected':''}>${esc(t)}</option>`).join('');
// Partida de un gasto de pedido: se muestra si la cotización publicada tiene partidas; al corregir parte de la ya guardada.
function partidas(f,id){
 const campo=f.querySelector('[data-campo="partida"]'),sel=f.elements.partida;
 if(!id){campo.hidden=true;return;}
 const fin=gastosPedido.get(id);
 if(fin===undefined){
  campo.hidden=true;gastosPedido.set(id,null);
  api('gastos',null,{id}).then(r=>{gastosPedido.set(id,r.finanzas);if(!f.hidden&&f.elements.pedido.value===id)partidas(f,id);}).catch(()=>gastosPedido.delete(id));return;
 }
 const lista=fin?.cotizado?.partidas||[];campo.hidden=!lista.length;if(!lista.length)return;
 const actual=sel.dataset.tocado?sel.value:editando?.origen==='pedido'?String(fin.movimientos.find(x=>x.id===editando.id)?.partida??''):sel.value;
 sel.innerHTML='<option value="">General del pedido · sin partida</option>'+lista.map((p,i)=>`<option value="${i}">${esc((i+1)+' · '+(p.nombre||'Partida')+(p.color?' · '+p.color:'')+(p.piezas?' · '+p.piezas+' pzs':''))}</option>`).join('');
 sel.value=lista[actual]?actual:'';
}
// Ajusta los campos visibles al tipo: el pedido se elige por folio; sin pedido, un gasto o reembolso es general.
function formulario(reiniciar,cambio){
 const f=$('#cajaForm'),tipo=f.elements.tipo.value||'cobro',pedido=f.elements.pedido.value,mostrar=(campo,si)=>{f.querySelector(`[data-campo="${campo}"]`).hidden=!si;};
 const pedidos=datos?.pedidos||[];
 f.elements.pedido.innerHTML=(tipo==='cobro'?'<option value="">Elige el folio…</option>':'<option value="">General · sin pedido</option>')+pedidos.map(p=>`<option value="${esc(p.id)}"${p.id===pedido?' selected':''}>${esc(p.folio)}${p.cliente?' · '+esc(p.cliente):''}${p.publicada?' · '+esc(pesos(Number(p.cobrado)))+' de '+esc(pesos(Number(p.total))):' · sin cotización publicada'}</option>`).join('');
 if(pedido&&!pedidos.some(p=>p.id===pedido))f.elements.pedido.insertAdjacentHTML('beforeend',`<option value="${esc(pedido)}" selected>Pedido actual (fuera de la lista)</option>`);
 const conPedido=!!f.elements.pedido.value;
 mostrar('pedido',['cobro','gasto','reembolso'].includes(tipo));mostrar('ruta',tipo==='transferencia');mostrar('para',tipo==='transferencia');
 partidas(f,tipo==='gasto'&&conPedido?f.elements.pedido.value:null);mostrar('persona',tipo!=='transferencia');
 mostrar('categoria',(tipo==='gasto'&&!conPedido)||tipo==='ingreso');mostrar('grupo',tipo==='gasto'&&conPedido);mostrar('iva',tipo==='gasto');mostrar('comprobante',tipo==='gasto');
 const quien=tipo==='reembolso'||tipo==='reparto'?[['juan_pablo','Juan Pablo'],['garcia','García']]:Object.entries(personas);
 const actual=cambio==='tipo'?'':f.elements.persona.value,omision=quien.some(([k])=>k==='zain')?'zain':quien[0][0];f.elements.persona.innerHTML=opciones(quien,quien.some(([k])=>k===actual)?actual:omision);
 f.querySelector('[data-persona-label]').textContent=tipo==='gasto'?'¿Quién pagó?':tipo==='reembolso'||tipo==='reparto'?'¿Para quién?':'¿Quién lo recibió?';
 const cats=categorias[tipo==='ingreso'?'ingreso':'gasto']||[],cat=f.elements.categoria.value;f.elements.categoria.innerHTML=cats.map(c=>`<option${c===cat?' selected':''}>${esc(c)}</option>`).join('');
 if(!f.querySelector('[name=grupo]:checked'))f.querySelector('[name=grupo][value=base]').checked=true;
 f.querySelector('[data-concepto-label]').textContent=tipo==='cobro'?'Referencia (opcional)':'Concepto';
 f.elements.concepto.placeholder={cobro:'Transferencia del anticipo',gasto:'Playeras Player y Tees',ingreso:'Venta de mostrador',reembolso:'Reembolso del material',transferencia:'Depósito del cobro que recibí',reparto:'Reparto de utilidades de octubre'}[tipo];
 f.elements.fecha.max=hoy();if(!f.elements.fecha.value)f.elements.fecha.value=hoy();
 const sel=pedidos.find(p=>p.id===f.elements.pedido.value),saldo=f.querySelector('[data-saldo-pedido]');
 saldo.textContent=sel?(sel.publicada?'Total '+pesos(Number(sel.total))+' · cobrado '+pesos(Number(sel.cobrado))+' · falta '+pesos(Math.max(0,Number(sel.total)-Number(sel.cobrado))):'Este pedido no tiene cotización publicada: publícala antes de registrar el cobro.'):'';
 const sugerido=tipo==='reparto'&&datos?Number(datos.utilidad.por_repartir[f.elements.persona.value]):0;
 if(reiniciar!==true&&tipo==='reparto'&&sugerido>0&&!f.elements.importe.dataset.tocado)f.elements.importe.value=(sugerido/100).toFixed(2);
 if(tipo==='cobro'&&sel?.publicada&&!f.elements.importe.dataset.tocado&&!editando)f.elements.importe.value=(Math.max(0,Number(sel.total)-Number(sel.cobrado))/100).toFixed(2);
 f.querySelector('[data-ayuda]').textContent={cobro:'Se suma al saldo del pedido y a lo que el cliente ve en su enlace. Si el cliente no aceptó en su enlace, queda aceptada por el equipo.',gasto:conPedido?'Cuenta como costo real del pedido.':'Gasto general del negocio (publicidad, software, flete…).',ingreso:'Dinero que entra sin ser cobro de un pedido.',reembolso:'Devolución a un socio de lo que pagó de su bolsa.',transferencia:'Mover dinero entre cajas (Caja ZAIN, Oficina JP, Oficina García), entre un socio y una caja, o de un socio al otro (quien entrega queda con menos dinero del negocio y a quien recibe ZAIN le debe menos).',reparto:'Sale de la Caja ZAIN y cuenta como utilidad repartida. Pendiente para esta persona: '+pesos(Math.max(0,sugerido))+'.'}[tipo];
}
function abrir(tipo,m=null){
 const f=$('#cajaForm');f.hidden=false;f.reset();delete f.elements.importe.dataset.tocado;delete f.elements.partida.dataset.tocado;editando=m;porBorrar=null;
 // Un registro nuevo empieza sin folio ni persona heredados del anterior.
 f.elements.pedido.innerHTML='';f.elements.persona.innerHTML='';f.elements.categoria.innerHTML='';
 const borrar=f.querySelector('[data-borrar-form]');delete borrar.dataset.seguro;borrar.textContent='Borrar este movimiento';borrar.hidden=!m;
 f.querySelector(`[name=tipo][value="${m?claseDe(m):tipo}"]`).checked=true;
 if(m){
  f.elements.pedido.innerHTML=`<option value="${esc(m.pedido_id||'')}"></option>`;f.elements.pedido.value=m.pedido_id||'';
  f.elements.importe.value=(Number(m.importe)/100).toFixed(2);f.elements.importe.dataset.tocado='1';f.elements.fecha.value=m.fecha;
  f.elements.concepto.value=m.origen==='pago'&&m.concepto==='Pago del cliente'?'':m.concepto;f.elements.iva.value=(Number(m.iva_recuperable||0)/100).toFixed(2);
  f.elements.persona.innerHTML=`<option value="${esc(m.persona)}"></option>`;f.elements.persona.value=m.persona;
  if(m.categoria)f.elements.categoria.innerHTML=`<option>${esc(m.categoria)}</option>`;
  if(m.grupo)f.querySelector(`[name=grupo][value="${m.grupo}"]`).checked=true;
  if(m.origen==='caja'&&m.tipo==='transferencia'){f.elements.de.value=m.origen_persona;f.elements.para.value=m.destino;}
 }
 f.querySelector('[data-comprobante-actual]').textContent=m?.comprobante?'Ya tiene comprobante; sube otro solo si quieres reemplazarlo.':'JPG, PNG, WEBP o PDF · hasta 4 MB';
 formulario(true);
 $('#cajaFormTitulo').textContent=m?'Editar movimiento':'Registrar movimiento';$('#cajaMensaje').textContent='';
 if(datos)libro();
 f.scrollIntoView({behavior:'smooth',block:'start'});f.elements.importe.focus({preventScroll:true});
}
function cerrar(){$('#cajaForm').hidden=true;editando=null;ultima=null;if(datos)libro();}
async function enviar(cuerpo,aviso){
 ocupado=true;const f=$('#cajaForm');for(const el of f.elements)el.disabled=true;$('#cajaMensaje').textContent='Guardando…';
 try{const r=await api('libro-operar',cuerpo);gastosPedido.clear();datos=r.caja;if('detalle' in r)detalle=r.detalle||null;categorias=r.categorias||categorias;porBorrar=null;cerrar();pintar();$('#cajaEstado').textContent=aviso;avisoHasta=Date.now()+6000;
  // Pedidos, cobro y gastos abiertos se actualizan con los mismos datos.
  for(const ev of ['zain:pago-registrado','zain:gastos-guardados','zain:libro-cambio'])dispatchEvent(new CustomEvent(ev));
 }catch(er){$('#cajaMensaje').textContent=er.message;if(f.hidden)$('#cajaEstado').textContent=er.message;porBorrar=null;if(datos)libro();}
 finally{ocupado=false;for(const el of f.elements)el.disabled=false;}
}
async function verComprobante(b){
 const m=datos.libro.find(x=>x.id===b.dataset.verComprobante);if(!m)return;b.disabled=true;
 try{const r=m.origen==='general'?await api('generales-archivo',{id:m.id}):await api('gastos-archivo',{id:m.pedido_id,movimiento:m.id});const a=document.createElement('a');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';a.click();}
 catch(er){$('#cajaEstado').textContent=er.message;}finally{b.disabled=false;}
}
async function guardar(e){
 e.preventDefault();if(ocupado)return;const f=e.currentTarget,fd=new FormData(f),tipo=fd.get('tipo');
 try{
  const origen_persona=fd.get('de'),destino_persona=fd.get('para');
  const conPedido=['cobro','gasto','reembolso'].includes(tipo)&&fd.get('pedido');
  if(tipo==='cobro'&&!conPedido)throw Error('Elige el folio del pedido que pagó.');
  const importe=decimal(fd.get('importe'));if(!importe)throw Error('Escribe el importe.');
  const archivo=tipo==='gasto'?fd.get('archivo'):null;if(archivo?.size>4194304)throw Error('El comprobante puede pesar hasta 4 MB.');
  const datosMov={tipo,importe,fecha:fd.get('fecha'),concepto:String(fd.get('concepto')||''),persona:fd.get('persona')||'zain',
   ...(conPedido?{pedido_id:fd.get('pedido')}:{}),...(tipo==='gasto'?{iva_recuperable:decimal(fd.get('iva')||'0'),grupo:fd.get('grupo')||'base'}:{}),
   ...((tipo==='gasto'&&!conPedido)||tipo==='ingreso'?{categoria:fd.get('categoria')}:{}),...(tipo==='transferencia'?{origen_persona,destino_persona}:{})};
  // La partida solo viaja si se ve el selector; al corregir, solo si la cambiaste (si no, la base la conserva).
  const sp=f.elements.partida;if(tipo==='gasto'&&conPedido&&!sp.closest('[data-campo]').hidden&&(!editando||sp.dataset.tocado))datosMov.partida=sp.value===''?null:Number(sp.value);
  const firma=JSON.stringify({datosMov,editando:editando?.id,archivo:archivo?.size?[archivo.name,archivo.size,archivo.lastModified]:null});if(!ultima||ultima.firma!==firma)ultima={firma,request:crypto.randomUUID(),archivo:crypto.randomUUID(),comprobante:null};
  if(archivo?.size&&!ultima.comprobante){
   $('#cajaMensaje').textContent='Subiendo comprobante…';
   const r=conPedido?await window.ZAINEquipo.uploadGasto(datosMov.pedido_id,ultima.archivo,archivo):await window.ZAINEquipo.uploadGeneral(ultima.archivo,archivo);ultima.comprobante=r.comprobante;
  }
  if(ultima.comprobante)datosMov.comprobante=ultima.comprobante;
  if(editando)return enviar({modo:'guardar',origen:editando.origen,id:editando.id,datos:datosMov},'Movimiento corregido.');
  await enviar({modo:'guardar',datos:{...datosMov,request:ultima.request}},'Movimiento registrado.');
 }catch(er){$('#cajaMensaje').textContent=er.message;}
}
function clic(e){
 const b=e.target.closest('button');if(!b||ocupado)return;
 if(b.dataset.nuevo){abrir(b.dataset.nuevo);return;}
 if(b.dataset.tarjeta&&datos){const k=b.dataset.tarjeta;verTarjeta=verTarjeta===k?null:k;pintar();if(verTarjeta)$('#cajaDesglose')?.scrollIntoView({behavior:'smooth',block:'nearest'});else $('#cajaSaldos .fin-kpis [data-tarjeta="'+k+'"]')?.focus();return;}
 if(b.dataset.verLibro&&datos){cuenta=b.dataset.verLibro;filtro='';visibles=30;libro();$('#finLibro').scrollIntoView({behavior:'smooth',block:'start'});return;}
 if(b.dataset.utilPedido){$('#verPedidos').click();dispatchEvent(new CustomEvent('zain:abrir-pedido',{detail:{id:b.dataset.utilPedido}}));return;}
 if(b.hasAttribute('data-cancelar')){cerrar();return;}
 if(b.dataset.verComprobante){verComprobante(b);return;}
 if(b.dataset.editar){const m=datos.libro.find(x=>x.id===b.dataset.editar);if(m)abrir(null,m);return;}
 if(b.dataset.borrar){porBorrar=b.dataset.borrar;libro();return;}
 if(b.hasAttribute('data-borrar-no')){porBorrar=null;libro();return;}
 if(b.dataset.borrarSi){const m=datos.libro.find(x=>x.id===b.dataset.borrarSi);if(m)enviar({modo:'borrar',origen:m.origen,id:m.id},'Movimiento borrado. Queda una copia en el historial.');return;}
 if(b.hasAttribute('data-borrar-form')&&editando){if(b.dataset.seguro)enviar({modo:'borrar',origen:editando.origen,id:editando.id},'Movimiento borrado. Queda una copia en el historial.');else{b.dataset.seguro='1';b.textContent='Toca otra vez para borrar';}return;}
 if(b.closest('#cajaFiltro')&&datos){filtro=b.dataset.filtro;visibles=30;libro();return;}
 if(b.closest('#cajaCuentas')&&datos){cuenta=b.dataset.cuenta;visibles=30;libro();return;}
 if(b.hasAttribute('data-quitar-marcas')){marcados.clear();libro();return;}
 if(b.hasAttribute('data-mas')){visibles+=30;libro();}
}
