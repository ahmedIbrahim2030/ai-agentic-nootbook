ALTER TABLE "notebook_page_elements" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE "notebook_page_elements" AS elements
SET "position" = ordered.position
FROM (
	SELECT "id", (ROW_NUMBER() OVER (PARTITION BY "page_id" ORDER BY "created_at", "id") - 1)::integer AS position
	FROM "notebook_page_elements"
) AS ordered
WHERE elements."id" = ordered."id";
--> statement-breakpoint
ALTER TABLE "notebook_page_elements" ALTER COLUMN "position" DROP DEFAULT;
--> statement-breakpoint
CREATE UNIQUE INDEX "notebook_page_elements_page_position_idx" ON "notebook_page_elements" USING btree ("page_id","position");