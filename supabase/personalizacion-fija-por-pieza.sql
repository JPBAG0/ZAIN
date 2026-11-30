-- 30-nov-2026 (JP): «ya no lo cobramos así [por área del logo], ya siempre es fijo por pieza».
-- Bordado ($40) y Serigrafía ($40) ya eran fijos (tarifa por cm² en 0). DTF era aplicado $15 + película $0.025862/cm²;
-- queda fijo en $17.59 por pieza (lo que costaba con el logo de 10 × 10 cm que el cotizador usaba de base) y tarifa en 0.
-- Se puede cambiar en Gestión › Cotizaciones › Costos › Tarifas. Solo aplica si nadie guardó costos después de la v36.
-- Antes (v36): [{"tecnica":"Bordado","porPieza":4000,"tarifaCm2":0,"preparacion":0},{"tecnica":"Serigrafía","porPieza":4000,
--  "tarifaCm2":0,"preparacion":0},{"tecnica":"DTF","porPieza":1500,"tarifaCm2":25862,"preparacion":0}]
update public.zain_precios_config
   set datos=jsonb_set(datos,'{tecnicas}',(
        select jsonb_agg(case when t->>'tecnica'='DTF' then t||'{"porPieza":1759,"tarifaCm2":0}'::jsonb else t end order by n)
          from jsonb_array_elements(datos->'tecnicas') with ordinality as x(t,n))),
       version=version+1,updated_at=now()
 where id=1 and version=36
returning version, datos->'tecnicas' as tecnicas;
