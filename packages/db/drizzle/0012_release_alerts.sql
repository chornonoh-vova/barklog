CREATE TABLE "release_alerts" (
	"user_id" text NOT NULL,
	"game_id" integer NOT NULL,
	"platforms" integer[],
	"told_release_date" date,
	"told_precision" date_precision,
	"completed_at" timestamp with time zone,
	"release_notified_at" timestamp with time zone,
	"notified_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_alerts_user_id_game_id_pk" PRIMARY KEY("user_id","game_id")
);
--> statement-breakpoint
ALTER TABLE "release_alerts" ADD CONSTRAINT "release_alerts_user_id_game_id_backlog_entries_user_id_game_id_fk" FOREIGN KEY ("user_id","game_id") REFERENCES "public"."backlog_entries"("user_id","game_id") ON DELETE cascade ON UPDATE no action;