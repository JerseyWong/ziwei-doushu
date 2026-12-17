CREATE TABLE "saved_chart" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"label" text NOT NULL,
	"is_self" boolean DEFAULT false NOT NULL,
	"birth" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "chartSaveConsentAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "saved_chart" ADD CONSTRAINT "saved_chart_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "saved_chart_user_idx" ON "saved_chart" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "saved_chart_one_self_idx" ON "saved_chart" USING btree ("user_id") WHERE "saved_chart"."is_self";