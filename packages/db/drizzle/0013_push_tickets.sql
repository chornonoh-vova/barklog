CREATE TABLE "push_tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "push_tickets" ADD CONSTRAINT "push_tickets_token_push_devices_token_fk" FOREIGN KEY ("token") REFERENCES "public"."push_devices"("token") ON DELETE cascade ON UPDATE no action;