CREATE TABLE IF NOT EXISTS `cargo_documents` (
  `id` text PRIMARY KEY NOT NULL,
  `cargo_link_id` text NOT NULL,
  `customer_user_id` text NOT NULL,
  `document_type` text NOT NULL,
  `original_name` text NOT NULL,
  `content_type` text NOT NULL,
  `object_key` text NOT NULL,
  `size_bytes` integer NOT NULL,
  `status` text DEFAULT 'uploaded' NOT NULL,
  `review_note` text DEFAULT '' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_cargo_documents_type`
ON `cargo_documents` (`cargo_link_id`, `document_type`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cargo_documents_customer_updated`
ON `cargo_documents` (`customer_user_id`, `updated_at`);
--> statement-breakpoint
PRAGMA optimize;
