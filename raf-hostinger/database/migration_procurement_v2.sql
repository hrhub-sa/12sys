-- =====================================================================
-- RAF - Procurement Module v2 Migration
-- Adds: line items, pre-configured workflow settings.
-- Also seeds 4 default workflow stages assigned to admin user (id=1).
-- Idempotent: safe to run multiple times.
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- purchase_items (بنود الطلب)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `item_name` VARCHAR(300) NOT NULL,
  `quantity` DECIMAL(12,3) NOT NULL DEFAULT 1,
  `unit_price` DECIMAL(12,2) NOT NULL DEFAULT 0,
  `total_price` DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT 'quantity × unit_price',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_purchase` (`purchase_id`),
  CONSTRAINT `fk_pitem_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- purchase_workflow_settings (إعدادات مسار العمل الافتراضي)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_workflow_settings` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `step_number` INT UNSIGNED NOT NULL UNIQUE COMMENT '1..N (default 1..4)',
  `step_name` VARCHAR(160) NOT NULL,
  `default_assigned_user_id` INT UNSIGNED NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`default_assigned_user_id`),
  CONSTRAINT `fk_pws_user` FOREIGN KEY (`default_assigned_user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed 4 default stages (fallback to first admin user id=1)
INSERT IGNORE INTO `purchase_workflow_settings` (`step_number`,`step_name`,`default_assigned_user_id`) VALUES
(1, 'إنشاء طلب المشتريات', 1),
(2, 'اعتماد المدير', 1),
(3, 'التنفيذ والشراء الميداني', 1),
(4, 'الاستلام والتسليم النهائي', 1);
