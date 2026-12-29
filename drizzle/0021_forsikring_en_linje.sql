-- Trafikkforsikringsavgiften var en egen fast kostnad ved siden av forsikringen. Nå er de ett beløp. Summene endres ikke.
-- Avgiftstrekk med vedlegg, eller uten et forsikringstrekk for samme periode, blir stående som egne oppføringer.
WITH par AS (
  SELECT f."id" AS forsikring_id, t."id" AS avgift_id, t."belop"
  FROM "gjentakende_post" pa
  JOIN "gjentakende_post" pf ON pf."forsikringsavtale_id" = pa."forsikringsavtale_id" AND pf."kategori" = 'forsikring'
  JOIN "entry" t ON t."gjentakende_post_id" = pa."id"
  JOIN "entry" f ON f."gjentakende_post_id" = pf."id" AND f."gjentakende_periode" = t."gjentakende_periode"
  WHERE pa."kategori" = 'aarsavgift' AND NOT EXISTS (SELECT 1 FROM "attachment" v WHERE v."entry_id" = t."id")
), lagt_til AS (
  UPDATE "entry" e SET "belop" = e."belop" + par."belop" FROM par WHERE e."id" = par.forsikring_id
)
DELETE FROM "entry" e USING par WHERE e."id" = par.avgift_id;--> statement-breakpoint
UPDATE "gjentakende_post" pf SET "belop" = pf."belop" + pa."belop"
FROM "gjentakende_post" pa
WHERE pa."forsikringsavtale_id" = pf."forsikringsavtale_id" AND pf."kategori" = 'forsikring' AND pa."kategori" = 'aarsavgift' AND (pa."aktiv" OR NOT pf."aktiv");--> statement-breakpoint
DELETE FROM "gjentakende_post" pa
WHERE pa."kategori" = 'aarsavgift'
  AND EXISTS (SELECT 1 FROM "gjentakende_post" pf WHERE pf."forsikringsavtale_id" = pa."forsikringsavtale_id" AND pf."kategori" = 'forsikring');
