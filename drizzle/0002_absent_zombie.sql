CREATE TABLE "notebook_page_elements" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"kind" text NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"width" double precision NOT NULL,
	"height" double precision NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notebook_pages" (
	"id" text PRIMARY KEY NOT NULL,
	"notebook_id" integer NOT NULL,
	"position" integer NOT NULL,
	"template_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notebook_page_elements" ADD CONSTRAINT "notebook_page_elements_page_id_notebook_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."notebook_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notebook_pages" ADD CONSTRAINT "notebook_pages_notebook_id_notebooks_id_fk" FOREIGN KEY ("notebook_id") REFERENCES "public"."notebooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notebook_pages_notebook_position_idx" ON "notebook_pages" USING btree ("notebook_id","position");
--> statement-breakpoint
INSERT INTO "notebook_pages" ("id", "notebook_id", "position", "template_id")
SELECT gen_random_uuid()::text, "id", 0, "template_id" FROM "notebooks";