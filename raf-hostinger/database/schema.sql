-- =====================================================================
-- RAF Enterprise Management System (نظام راف لإدارة الشركات)
-- MySQL Database Schema
-- Compatible with: MySQL 5.7+ / MariaDB 10.3+ (Hostinger)
-- Charset: utf8mb4 (Full Arabic + Emoji support)
-- =====================================================================

SET FOREIGN_KEY_CHECKS = 0;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- ---------------------------------------------------------------------
-- Table: roles (الأدوار الوظيفية)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name_ar` VARCHAR(120) NOT NULL,
  `name_en` VARCHAR(120) DEFAULT NULL,
  `slug` VARCHAR(80) NOT NULL UNIQUE,
  `is_system` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'دور نظامي غير قابل للحذف',
  `description` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: modules (وحدات النظام - للصلاحيات)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `modules`;
CREATE TABLE `modules` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(80) NOT NULL UNIQUE,
  `name_ar` VARCHAR(120) NOT NULL,
  `name_en` VARCHAR(120) DEFAULT NULL,
  `icon` VARCHAR(60) DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: permissions (صلاحيات الأدوار على الوحدات)
-- Levels: none | view | action | edit
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `permissions`;
CREATE TABLE `permissions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `role_id` INT UNSIGNED NOT NULL,
  `module_id` INT UNSIGNED NOT NULL,
  `level` ENUM('none','view','action','edit') NOT NULL DEFAULT 'none',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_role_module` (`role_id`,`module_id`),
  KEY `idx_role` (`role_id`),
  KEY `idx_module` (`module_id`),
  CONSTRAINT `fk_perm_role` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_perm_module` FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: departments (الأقسام)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `departments`;
CREATE TABLE `departments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name_ar` VARCHAR(160) NOT NULL,
  `name_en` VARCHAR(160) DEFAULT NULL,
  `manager_user_id` INT UNSIGNED DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: users (المستخدمون / حسابات النظام)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(200) NOT NULL,
  `email` VARCHAR(190) NOT NULL UNIQUE,
  `phone` VARCHAR(40) DEFAULT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role_id` INT UNSIGNED NOT NULL,
  `department_id` INT UNSIGNED DEFAULT NULL,
  `avatar` VARCHAR(255) DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_role` (`role_id`),
  KEY `idx_dept` (`department_id`),
  CONSTRAINT `fk_users_role` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`),
  CONSTRAINT `fk_users_dept` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `departments`
  ADD CONSTRAINT `fk_dept_manager` FOREIGN KEY (`manager_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- Table: employees (بطاقات الموظفين - سجل الموارد البشرية)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `employees`;
CREATE TABLE `employees` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `employee_code` VARCHAR(40) NOT NULL UNIQUE COMMENT 'الرقم الوظيفي',
  `user_id` INT UNSIGNED DEFAULT NULL COMMENT 'ربط بحساب مستخدم إن وُجد',
  `full_name` VARCHAR(200) NOT NULL,
  `national_id` VARCHAR(40) DEFAULT NULL COMMENT 'رقم الهوية',
  `passport_no` VARCHAR(40) DEFAULT NULL COMMENT 'رقم الجواز',
  `nationality` VARCHAR(80) DEFAULT NULL,
  `phone` VARCHAR(40) DEFAULT NULL,
  `email` VARCHAR(190) DEFAULT NULL,
  `job_title` VARCHAR(160) DEFAULT NULL,
  `department_id` INT UNSIGNED DEFAULT NULL,
  `hire_date` DATE DEFAULT NULL,
  `status` ENUM('active','on_leave','suspended','terminated') NOT NULL DEFAULT 'active',
  `id_expiry` DATE DEFAULT NULL COMMENT 'تاريخ انتهاء الهوية',
  `passport_expiry` DATE DEFAULT NULL COMMENT 'تاريخ انتهاء الجواز',
  `insurance_expiry` DATE DEFAULT NULL COMMENT 'تاريخ انتهاء التأمين',
  `contract_start` DATE DEFAULT NULL,
  `contract_end` DATE DEFAULT NULL COMMENT 'تاريخ انتهاء العقد',
  `probation_end` DATE DEFAULT NULL COMMENT 'نهاية فترة التجربة',
  `notice_end` DATE DEFAULT NULL COMMENT 'نهاية فترة الإشعار',
  `bank_name` VARCHAR(160) DEFAULT NULL,
  `bank_account` VARCHAR(80) DEFAULT NULL,
  `iban` VARCHAR(80) DEFAULT NULL,
  `national_address` TEXT DEFAULT NULL,
  `salary` DECIMAL(12,2) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_by` INT UNSIGNED DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`),
  KEY `idx_dept` (`department_id`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_emp_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_emp_dept` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_emp_creator` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: employee_documents (مرفقات الموظف - تخزين في DB)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `employee_documents`;
CREATE TABLE `employee_documents` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `employee_id` INT UNSIGNED NOT NULL,
  `doc_type` ENUM('id_copy','passport','national_address','contract','bank_details','other') NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) NOT NULL,
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
  `file_data` LONGBLOB NOT NULL COMMENT 'المحتوى الثنائي للملف',
  `uploaded_by` INT UNSIGNED DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_emp` (`employee_id`),
  KEY `idx_type` (`doc_type`),
  CONSTRAINT `fk_doc_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_doc_uploader` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: tasks (المهام)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `tasks`;
CREATE TABLE `tasks` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `priority` ENUM('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  `status` ENUM('pending','in_progress','completed','approved','rejected','returned') NOT NULL DEFAULT 'pending',
  `current_step` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_by` INT UNSIGNED NOT NULL,
  `due_date` DATETIME DEFAULT NULL,
  `completed_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`),
  KEY `idx_creator` (`created_by`),
  CONSTRAINT `fk_task_creator` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: task_workflow_steps (خطوات مسار المهمة الترتيبي)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `task_workflow_steps`;
CREATE TABLE `task_workflow_steps` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` INT UNSIGNED NOT NULL,
  `step_order` INT UNSIGNED NOT NULL,
  `assignee_user_id` INT UNSIGNED NOT NULL,
  `action` ENUM('review','approve','execute','notify') NOT NULL DEFAULT 'review',
  `status` ENUM('waiting','active','completed','rejected','returned') NOT NULL DEFAULT 'waiting',
  `note` TEXT DEFAULT NULL,
  `acted_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_task_step` (`task_id`,`step_order`),
  KEY `idx_assignee` (`assignee_user_id`),
  CONSTRAINT `fk_step_task` FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_step_user` FOREIGN KEY (`assignee_user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: task_logs (سجل تحركات المهمة)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `task_logs`;
CREATE TABLE `task_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `action` VARCHAR(80) NOT NULL,
  `from_status` VARCHAR(40) DEFAULT NULL,
  `to_status` VARCHAR(40) DEFAULT NULL,
  `note` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task` (`task_id`),
  CONSTRAINT `fk_log_task` FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_log_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: activities (سجل نشاط عام)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `activities`;
CREATE TABLE `activities` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `entity` VARCHAR(60) NOT NULL,
  `entity_id` INT UNSIGNED DEFAULT NULL,
  `action` VARCHAR(80) NOT NULL,
  `description` VARCHAR(500) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_created` (`created_at`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_act_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- SEED DATA (البيانات الأولية)
-- =====================================================================

-- Modules (وحدات النظام)
INSERT INTO `modules` (`slug`,`name_ar`,`name_en`,`icon`,`sort_order`) VALUES
('dashboard','الرئيسية','Dashboard','layout-dashboard',1),
('tasks','المهام والمسارات','Tasks','list-checks',2),
('purchases','المشتريات','Procurement','shopping-cart',3),
('employees','الموارد البشرية','Employees','users',4),
('departments','الأقسام','Departments','building-2',5),
('roles','الأدوار والصلاحيات','Roles & Permissions','shield-check',6),
('users','المستخدمون','Users',' user-cog',7),
('import','استيراد Excel','Excel Import','file-spreadsheet',8),
('reports','التقارير','Reports','file-bar-chart',9);

-- Roles (الأدوار)
INSERT INTO `roles` (`name_ar`,`name_en`,`slug`,`is_system`,`description`) VALUES
('منشئ الموقع','Site Creator','site_creator',1,'صلاحيات كاملة على النظام - وضع المطور'),
('مدير الشركة','Company Manager','company_manager',1,'إدارة كاملة لعمليات الشركة'),
('مدير قسم','Department Manager','dept_manager',1,'إدارة نطاق القسم فقط'),
('موظف','Employee','employee',1,'صلاحية مستخدم تشغيلي');

-- Permissions: Site Creator = edit on all
INSERT INTO `permissions` (`role_id`,`module_id`,`level`)
SELECT 1, id, 'edit' FROM `modules`;

-- Permissions: Company Manager = edit on all except roles = view
INSERT INTO `permissions` (`role_id`,`module_id`,`level`)
SELECT 2, id, CASE WHEN slug='roles' THEN 'view' ELSE 'edit' END FROM `modules`;

-- Permissions: Department Manager = edit tasks/employees, action purchases, view others, no roles
INSERT INTO `permissions` (`role_id`,`module_id`,`level`)
SELECT 3, id,
  CASE
    WHEN slug IN ('tasks','employees') THEN 'edit'
    WHEN slug = 'purchases' THEN 'action'
    WHEN slug IN ('dashboard','departments','reports','import') THEN 'view'
    ELSE 'none'
  END
FROM `modules`;

-- Permissions: Employee = view dashboard, action tasks/purchases (own only, enforced in code), view employees
INSERT INTO `permissions` (`role_id`,`module_id`,`level`)
SELECT 4, id,
  CASE
    WHEN slug IN ('dashboard','tasks','purchases') THEN 'action'
    WHEN slug='employees' THEN 'view'
    ELSE 'none'
  END
FROM `modules`;

-- Default departments
INSERT INTO `departments` (`name_ar`,`name_en`) VALUES
('الإدارة العامة','General Management'),
('الموارد البشرية','Human Resources'),
('المالية','Finance'),
('تقنية المعلومات','IT'),
('المبيعات','Sales');

-- Default admin user (Site Creator)
-- Email: admin@raf.local | Password: Raf@12345
-- (Hash below is bcrypt of 'Raf@12345')
INSERT INTO `users` (`full_name`,`email`,`phone`,`password_hash`,`role_id`,`department_id`,`is_active`) VALUES
('مدير النظام','admin@raf.local','+966500000000','$2y$10$3H1oQ2i7BpPqJ7C0G8P4nOoXH7CkP2mZq3RfNqLzC5vBQZlqZ2q7C',1,1,1);

-- Sample company manager
INSERT INTO `users` (`full_name`,`email`,`phone`,`password_hash`,`role_id`,`department_id`,`is_active`) VALUES
('أحمد الغامدي','manager@raf.local','+966500000001','$2y$10$3H1oQ2i7BpPqJ7C0G8P4nOoXH7CkP2mZq3RfNqLzC5vBQZlqZ2q7C',2,1,1);

-- =====================================================================
-- Procurement Module Tables
-- =====================================================================
CREATE TABLE IF NOT EXISTS `purchase_requests` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `request_code` VARCHAR(40) NOT NULL UNIQUE,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `estimated_cost` DECIMAL(12,2) DEFAULT NULL,
  `created_by` INT UNSIGNED NOT NULL,
  `current_step_index` INT UNSIGNED NOT NULL DEFAULT 1,
  `status` ENUM('draft','in_progress','completed','rejected','returned') NOT NULL DEFAULT 'in_progress',
  `completed_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`),
  KEY `idx_creator` (`created_by`),
  CONSTRAINT `fk_purchase_creator` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_workflow_steps` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `step_order` INT UNSIGNED NOT NULL,
  `step_name` VARCHAR(160) NOT NULL,
  `assigned_to_user_id` INT UNSIGNED NOT NULL,
  `status` ENUM('pending','active','approved','rejected','returned') NOT NULL DEFAULT 'pending',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `acted_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_purchase_step` (`purchase_id`,`step_order`),
  KEY `idx_assignee` (`assigned_to_user_id`),
  CONSTRAINT `fk_pstep_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pstep_user` FOREIGN KEY (`assigned_to_user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_comments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `step_id` INT UNSIGNED DEFAULT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `comment_text` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_purchase` (`purchase_id`),
  CONSTRAINT `fk_pcom_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pcom_step` FOREIGN KEY (`step_id`) REFERENCES `purchase_workflow_steps`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pcom_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_attachments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `step_id` INT UNSIGNED DEFAULT NULL,
  `uploaded_by_user_id` INT UNSIGNED NOT NULL,
  `file_path` VARCHAR(500) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) DEFAULT NULL,
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_purchase` (`purchase_id`),
  CONSTRAINT `fk_patt_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_patt_step` FOREIGN KEY (`step_id`) REFERENCES `purchase_workflow_steps`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_patt_user` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- Procurement v2 additions: line items + workflow settings
-- =====================================================================
CREATE TABLE IF NOT EXISTS `purchase_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `item_name` VARCHAR(300) NOT NULL,
  `quantity` DECIMAL(12,3) NOT NULL DEFAULT 1,
  `unit_price` DECIMAL(12,2) NOT NULL DEFAULT 0,
  `total_price` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_purchase` (`purchase_id`),
  CONSTRAINT `fk_pitem_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_workflow_settings` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `step_number` INT UNSIGNED NOT NULL UNIQUE,
  `step_name` VARCHAR(160) NOT NULL,
  `default_assigned_user_id` INT UNSIGNED NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_pws_user` FOREIGN KEY (`default_assigned_user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `purchase_workflow_settings` (`step_number`,`step_name`,`default_assigned_user_id`) VALUES
(1, 'إنشاء طلب المشتريات', 1),
(2, 'اعتماد المدير', 1),
(3, 'التنفيذ والشراء الميداني', 1),
(4, 'الاستلام والتسليم النهائي', 1);
