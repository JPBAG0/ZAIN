// Navegador con API aislada: personalizador de la página dentro de Gestión (JP, 3-dic-2026). «+ Prenda con logo» abre la
// página en modo Gestión; se sube un logo, se ponen piezas y «Agregar a la cotización» crea una partida normal con el
// render como foto, la prenda ligada al catálogo y todo editable. «Diseñar con logo» en una partida abre su prenda y
// color (también las de solo cotizar, que no salen en la página) y reemplaza la foto de esa misma partida.
module.exports=async function verificarPersonalizadorGestion(page,{base,capturas}={}){
 const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
 const root=path.resolve(__dirname,'..');
 const {default:publico}=await import(pathToFileURL(path.join(root,'js/config.js')));
 const {inicial}=await import(pathToFileURL(path.join(root,'js/cotizacion-core.js')));
 const PLAYERA='ZN-PL-004',playera=publico.productos.find(p=>p.sku===PLAYERA);assert.ok(playera,'la playera de la portada existe');
 const oculta=(publico.productosHistoricos||[]).find(p=>p.soloCotizar&&p.zonas?.length&&p.colores?.length>1);assert.ok(oculta,'hay una prenda de solo cotizar');
 const config={...inicial(),activo:true,rangos:[{desde:1,hasta:null,margen:3000}],
  prendas:[{sku:PLAYERA,prenda:null,otros:0,bandas:[{tallas:[],colores:[],costo:10000,desdePiezas:1,hastaPiezas:null}]}],
  tecnicas:inicial().tecnicas.map(t=>t.tecnica==='Bordado'?{...t,porPieza:4000}:t)};
 const session={access_token:'acceso-sintetico',refresh_token:'renovacion-sintetica',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:{id:'12345678-1234-4123-8123-123456789abc',email:'equipo@example.test'}};
 await page.addInitScript(s=>sessionStorage.setItem('zain-equipo',JSON.stringify(s)),session);
 const errores=[],red=[];page.on('pageerror',e=>errores.push(e.message));
 const origen=new URL(base).origin;
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),op=u.searchParams.get('op'),json=d=>route.fulfill({json:d});
  if(op){
   if(op==='config')return json({activo:true,supabaseUrl:'https://auth.example.test',publishableKey:'sb_publishable_ficticia'});
   if(op==='lista')return json({pedidos:[],siguiente:false,equipo:{nombre:'Equipo de prueba'}});
   if(op==='resumen')return json({resumen:{activos:0}});
   if(op==='precios-config')return json({config:{version:1,datos:config}});
   if(op==='catalogo-lista')return json({productos:[{...playera,skuProveedor:'PL-5000',activo:true},{...oculta,skuProveedor:'OC-1',activo:false}]});
   if(op==='catalogo-publico')return json({catalogo:publico});
   if(op==='cm-lista')return json({cotizaciones:[]});
   return json({productos:[],cotizaciones:[],avisos:[],habilitado:false});
  }
  if(u.origin!==origen){red.push(u.hostname);return route.fulfill({status:200,body:''});}
  return route.continue();
 });
 const esperar=async(cond,que)=>{for(let i=0;i<200;i++){if(await cond())return;await page.waitForTimeout(100);}throw Error('No terminó: '+que+' · '+await page.locator('#cmEstado').textContent());};
 const fila=n=>page.locator('#crFilas .cr-fila').nth(n),campo=(n,k)=>fila(n).locator('[data-cr="'+k+'"]');
 const logo=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=240;c.height=120;const g=c.getContext('2d');g.fillStyle='#c00';g.fillRect(20,20,200,80);g.fillStyle='#fff';g.font='bold 48px Arial';g.fillText('ZN',80,80);return c.toDataURL('image/png').split(',')[1];}),'base64');
 const resultados=[];
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:844});await page.goto(base+'/gestion-zain.html');await page.locator('#trabajo').waitFor();
  await page.evaluate(()=>document.querySelector('#cotizarRapido').click());await esperar(async()=>await page.locator('#cmCampos:not([disabled])').count()===1,'cargar costos');
  await esperar(async()=>await page.locator('#cmRapida').isVisible(),'abrir la rápida');
  // 1) «+ Prenda con logo»: la página en modo Gestión, solo el personalizador.
  await page.locator('#crDisenar').click();
  assert.equal(await page.locator('#crPerso').isVisible(),true);
  assert.match(await page.locator('#crPerso iframe').getAttribute('src'),/^\/\?gestion=1#personaliza$/);
  const marco=page.frameLocator('#crPerso iframe');
  await marco.locator('#agregar',{hasText:'Agregar a la cotización'}).waitFor({timeout:20000});
  for(const sel of ['#catalogo','#barra','#inicio','#contacto','#flotante'])assert.equal(await marco.locator(sel).isHidden(),true,sel+' oculto en modo Gestión');
  assert.equal(await marco.locator('#lienzo').isVisible(),true);
  await marco.locator('#archivo').setInputFiles({name:'logo-prueba.png',mimeType:'image/png',buffer:logo});
  await marco.locator('#oTecnica [data-t="bordado"]').click();
  await marco.locator('#oTallas input').first().fill('12');await marco.locator('#oTallas input').nth(1).fill('8');
  await marco.locator('#notas').fill('Nombre en la manga');
  await page.waitForTimeout(600);
  if(capturas)await page.screenshot({path:capturas+'/perso-gestion-'+width+'.png'});
  await marco.locator('#agregar').click();
  // 2) La partida queda ligada al catálogo, con el render como foto y todo editable.
  await esperar(async()=>await page.locator('#crPerso').isHidden()&&await page.locator('#crFilas .cr-fila').count()===1,'recibir el diseño');
  await esperar(async()=>await fila(0).locator('[data-cr=quitar-foto]').isVisible(),'poner el render como foto');
  assert.equal(await page.locator('#crPerso iframe').getAttribute('src'),'about:blank','el personalizador se descarga al cerrar');
  assert.equal(await campo(0,'concepto').inputValue(),playera.nombre);
  assert.equal(await campo(0,'tecnica').inputValue(),'bordado');
  assert.equal(await campo(0,'cantidad').inputValue(),'20');
  const desc=await campo(0,'descripcion').inputValue();
  assert.match(desc,/Bordado en .+\(\d+(\.\d)? cm\)/);assert.match(desc,/Tallas: S 12 · M 8/);assert.match(desc,/Nombre en la manga/);
  assert.equal(await fila(0).locator('[data-escala] [data-e=costo]').first().inputValue(),'140.00','costo del catálogo con el bordado');
  assert.equal(await fila(0).locator('[data-escala] [data-e=precio]').first().inputValue(),'200.00','precio con el margen');
  assert.match(await fila(0).locator('[data-cr-importe]').textContent(),/Importe \$4,000\.00/);
  // Todo se cambia a mano como cualquier partida.
  await campo(0,'concepto').fill('Playera con logo del cliente');await campo(0,'cantidad').fill('35');
  await fila(0).locator('[data-escala] [data-e=precio]').first().fill('185.50');
  assert.match(await fila(0).locator('[data-cr-importe]').textContent(),/Importe \$6,492\.50 \(35 pzas × \$185\.50\)/);
  if(capturas)await page.locator('#cmRapida').screenshot({path:capturas+'/perso-partida-'+width+'.png'});
  // 3) «Diseñar con logo» en una partida ligada a una prenda de solo cotizar: abre esa prenda y su color.
  await page.locator('#crAgregar').click();
  const etiqueta=await page.evaluate(sku=>[...document.querySelectorAll('#crCatalogo option')].map(o=>o.value).find(v=>v.includes(sku)),oculta.sku);assert.ok(etiqueta,'la de solo cotizar está en el buscador');
  await fila(1).locator('[data-cr-buscar]').fill(etiqueta);await esperar(async()=>await fila(1).locator('[data-cr-cat]').isVisible(),'ligar la de solo cotizar');
  await campo(1,'color').selectOption(oculta.colores[1]);
  await campo(1,'descripcion').fill('Texto escrito a mano');
  await campo(1,'disenar').click();
  const src=await page.locator('#crPerso iframe').getAttribute('src');
  assert.equal(new URLSearchParams(src.split('?')[1].split('#')[0]).get('sku'),oculta.sku);assert.equal(new URLSearchParams(src.split('?')[1].split('#')[0]).get('color'),oculta.colores[1]);
  await marco.locator('#agregar',{hasText:'Agregar a la cotización'}).waitFor({timeout:20000});
  await esperar(async()=>(await marco.locator('#pieTxt').textContent()).includes(oculta.nombre)||(await marco.locator('#oPrenda .on').count())>0,'abrir la prenda pedida');
  assert.match(await marco.locator('#pieTxt').textContent(),new RegExp(oculta.nombre.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').split(' · ')[0]));
  await marco.locator('#agregar').click();
  await esperar(async()=>await page.locator('#crPerso').isHidden(),'recibir el segundo diseño');
  assert.equal(await page.locator('#crFilas .cr-fila').count(),2,'reemplaza la misma partida, no agrega otra');
  await esperar(async()=>await fila(1).locator('[data-cr=quitar-foto]').isVisible(),'foto de la segunda partida');
  assert.equal(await campo(1,'descripcion').inputValue(),'Texto escrito a mano','no pisa lo escrito');
  assert.equal(await campo(1,'color').inputValue(),oculta.colores[1]);
  // Cerrar sin agregar no cambia nada.
  await campo(0,'disenar').click();await page.locator('#crPerso [data-perso-cerrar]').click();
  assert.equal(await page.locator('#crPerso').isHidden(),true);assert.equal(await campo(0,'concepto').inputValue(),'Playera con logo del cliente');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'sin scroll horizontal');
  resultados.push({width,descripcion:desc});
 }
 assert.deepEqual(errores,[]);
 return {resultados,errores,red:[...new Set(red)],serviciosReales:0};
};
