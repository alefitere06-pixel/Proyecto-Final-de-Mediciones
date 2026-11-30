ALTER TABLE `gateflow_operations` ADD `whatsapp_opt_in_at` text;
--> statement-breakpoint
CREATE TABLE `whatsapp_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`operation_id` text NOT NULL,
	`event_key` text NOT NULL,
	`recipient` text NOT NULL,
	`template_name` text NOT NULL,
	`meta_message_id` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`error_code` text DEFAULT '' NOT NULL,
	`error_message` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_whatsapp_operation_event` ON `whatsapp_notifications` (`operation_id`,`event_key`);
--> statement-breakpoint
CREATE INDEX `idx_whatsapp_meta_message` ON `whatsapp_notifications` (`meta_message_id`);
--> statement-breakpoint
PRAGMA optimize;
