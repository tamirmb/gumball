ALTER TABLE `org_members` ADD `nickname` text;--> statement-breakpoint
ALTER TABLE `orgs` ADD `timezone` text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE `orgs` ADD `shows_individuals` integer DEFAULT true NOT NULL;