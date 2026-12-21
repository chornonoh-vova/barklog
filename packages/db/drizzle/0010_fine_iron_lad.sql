CREATE TABLE "game_release_dates" (
	"game_id" integer NOT NULL,
	"platform_id" integer NOT NULL,
	"release_date" timestamp with time zone,
	"precision" date_precision NOT NULL,
	CONSTRAINT "game_release_dates_game_id_platform_id_pk" PRIMARY KEY("game_id","platform_id")
);
--> statement-breakpoint
ALTER TABLE "game_release_dates" ADD CONSTRAINT "game_release_dates_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_release_dates" ADD CONSTRAINT "game_release_dates_platform_id_platforms_id_fk" FOREIGN KEY ("platform_id") REFERENCES "public"."platforms"("id") ON DELETE no action ON UPDATE no action;