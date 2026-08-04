# RAF Enterprise Management System — PRD

## Original Problem
Build a full PHP 8.2 + MySQL + HTML/CSS/JS enterprise management system for Hostinger deployment. Arabic-first RTL. RAF brand (Taupe Bronze #8F7961, Gold #A68C6D, Charcoal #1E1E1E). Modules: RBAC with 4 permission levels, sequential task workflows, HR (employees + documents + expiry counters), Excel import.

## User Choices
- Tech stack: **PHP + MySQL + HTML/CSS/JS** (downloadable for Hostinger)
- Auth: JWT custom
- File storage: Directly in DB (LONGBLOB)
- Language: Arabic only (RTL)
- MVP scope: All modules

## Architecture
- **Backend**: PHP 8.2 REST API (PDO/MySQL), custom HS256 JWT, no external deps
- **Frontend**: Vanilla JS ES modules, IBM Plex Sans Arabic font
- **DB**: MySQL utf8mb4, 11 tables with FK constraints

## Implemented (2026-08-03)
- JWT auth with bcrypt passwords, install.php seeder
- Users, Roles, Departments CRUD
- Permission matrix (4 levels × 8 modules)
- Employees full CRUD + expiry counters (ID/passport/insurance/contract/probation/notice)
- Document upload/download from DB (LONGBLOB)
- Tasks with sequential workflow (approve/reject/return-to-previous)
- Excel/CSV import with preview + column auto-mapping
- Dashboard with KPIs, activity feed, bar charts
- Full RTL Arabic UI with RAF brand colors
- Ships as `/app/raf-hostinger/` + zip

## Files
- Backend: `/app/raf-hostinger/backend/`
- Frontend: `/app/raf-hostinger/frontend/`
- DB Schema: `/app/raf-hostinger/database/schema.sql`
- Zip: `/app/raf-hostinger.zip`

## Backlog (P1)
- Password reset flow
- Notification system (in-app bell)
- Task attachments (files on tasks)
- Reports/export module (PDF)
- Multi-language (English toggle)

## Test Credentials
- admin@raf.local / Raf@12345 (site_creator)
- manager@raf.local / Manager@12345 (company_manager)

## Update (2026-08-04): Procurement Module Added
- 4 new tables: purchase_requests, purchase_workflow_steps, purchase_comments, purchase_attachments
- Endpoints: /api/purchases/{list,kpi,get,create,step_action,delete,download}
- Frontend module with KPI cards, vertical timeline (pulsing active step), dynamic step builder, action box (approve/return/reject) with multi-file upload
- Migration script: database/migration_procurement.sql (idempotent for existing installs)
- File storage: backend/uploads/purchases/<id>/ (protected via .htaccess, served through download endpoint)
- End-to-end tested: create → 4-step workflow → return-to-prev → re-approve → completion, with 6 comments and 2 uploaded attachments verified

## Update (2026-08-04): Procurement v2 Refactor
- New tables: `purchase_items`, `purchase_workflow_settings`
- Migration file: `database/migration_procurement_v2.sql` (idempotent)
- Create request: multipart with `items` JSON array + `files[]` for initial attachments; workflow assignees NO LONGER selectable by creator (auto-loaded from settings)
- Grand total auto-calculated (qty × unit_price → sum → stored in `estimated_cost`)
- New endpoints: `GET /purchases/settings`, `POST /purchases/save_settings` (admin/manager `edit` on purchases only)
- Frontend: dynamic multi-item table with live calc, initial file drop, workflow preview (read-only), settings modal for admins, itemized table + grand total banner in details view
- End-to-end tested: settings save, multi-item create with grand_total=33000, permission enforcement (employee can create but 403 on save_settings), attachments correctly tagged INITIAL vs step-specific
