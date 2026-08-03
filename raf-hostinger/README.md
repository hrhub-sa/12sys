# نظام راف لإدارة الشركات (RAF Enterprise Management System)

نظام متكامل لإدارة الشركات مبني بـ **PHP 8.2 + MySQL + HTML/CSS/Vanilla JS**، مصمم للعمل بسلاسة على استضافة **Hostinger** المشتركة (بدون Node.js أو Composer).

---

## ✨ المميزات

- 🔐 **صلاحيات دقيقة (RBAC)** — 4 مستويات لكل وحدة (لا يوجد / عرض / إجراء / تحرير كامل)
- 📋 **مهام متسلسلة** — مسار اعتماد يمر بعدة أشخاص بالترتيب (User A → B → C)
- 👥 **موارد بشرية شاملة** — بطاقات موظفين، مرفقات (هوية، جواز، عقد ...)، عدّاد أيام الانتهاء
- 📊 **لوحة تحكم KPI** — إحصائيات فورية + نشاطات + رسوم بيانية
- 📥 **استيراد Excel/CSV** — مع معاينة قبل التأكيد
- 🎨 **تصميم فاخر RTL** — لوحة ألوان راف (Taupe Bronze + Gold) والخط IBM Plex Sans Arabic
- 🚀 **يعمل على Hostinger مباشرة** — بدون تركيبات معقدة

---

## 🗂️ بنية المشروع

```
raf-hostinger/
├── backend/                  # PHP REST API
│   ├── api/                  # endpoints
│   │   ├── auth/             # login, logout, me
│   │   ├── users/            # CRUD المستخدمين
│   │   ├── roles/            # الأدوار + الصلاحيات
│   │   ├── employees/        # HR + الوثائق
│   │   ├── departments/
│   │   ├── tasks/            # مهام + workflow
│   │   ├── dashboard/
│   │   ├── import/           # Excel/CSV
│   │   └── activities/
│   ├── config/               # database.php, config.php
│   ├── includes/             # auth.php (JWT), permissions.php
│   ├── install.php           # سكربت إعداد أولي
│   └── .htaccess
├── frontend/                 # SPA (Vanilla JS Modules)
│   ├── index.html
│   └── assets/
│       ├── css/style.css     # تصميم راف
│       └── js/               # api, router, modules
└── database/
    └── schema.sql            # مخطط MySQL كامل
```

---

## 🚀 نشر على Hostinger — خطوة بخطوة

### 1) إنشاء قاعدة البيانات
- ادخل **hPanel** → **قواعد البيانات** → **قواعد بيانات MySQL**.
- أنشئ قاعدة بيانات جديدة (مثلاً `u123_raf`) ومستخدماً مع كلمة مرور قوية.
- في **phpMyAdmin**، افتح القاعدة الجديدة → **Import** → اختر `database/schema.sql` → **Go**.

### 2) رفع الملفات
- عبر **File Manager** أو FTP، ارفع محتوى `backend/` و `frontend/` إلى `public_html/` بحيث يصبح:
  ```
  public_html/
  ├── index.html                  ← من مجلد frontend
  ├── assets/                     ← من مجلد frontend/assets
  └── backend/                    ← مجلد backend كاملاً
  ```

### 3) تحرير الاتصال بقاعدة البيانات
- افتح `backend/config/config.php` وعدّل بيانات قاعدة البيانات:
  ```php
  'host' => 'localhost',
  'name' => 'u123_raf',
  'user' => 'u123_raf_admin',
  'pass' => 'YOUR_PASSWORD',
  ```
- **مهم**: غيّر قيمة `jwt_secret` إلى نص عشوائي طويل خاص بك.

### 4) تشغيل الإعداد الأولي
- من المتصفح، افتح: `https://yourdomain.com/backend/install.php`
- ستُنشأ حسابات المسؤول تلقائياً.
- **احذف** الملف `install.php` من الخادم بعد ذلك.

### 5) الدخول
- افتح `https://yourdomain.com/` وسجّل الدخول:
  - **المسؤول:** `admin@raf.local` / `Raf@12345`
  - **مدير الشركة:** `manager@raf.local` / `Manager@12345`
- غيّر كلمات المرور فوراً من صفحة المستخدمين.

---

## 🔧 إعدادات متقدمة

### تغيير عنوان الـ API إن لم يكن على نفس النطاق
- افتح `frontend/index.html` وحدّث:
  ```html
  <script>window.RAF_API_BASE = 'https://api.yourdomain.com/backend';</script>
  ```

### زيادة حجم الرفع
- ملف `backend/.htaccess` يضبط الحد إلى **20MB**. يمكن تعديله عبر hPanel → PHP Config.

### دعم PHP 8.2
- المشروع متوافق مع PHP 7.4 → 8.3. اختر PHP 8.2 من hPanel للأداء الأمثل.

---

## 🔐 نظام الصلاحيات

| الدور | الوصف | الصلاحيات الافتراضية |
|---|---|---|
| **منشئ الموقع** | God Mode | كل شيء (تجاوز) |
| **مدير الشركة** | إدارة كاملة | تحرير كل الوحدات |
| **مدير قسم** | نطاق القسم | تحرير المهام والموظفين |
| **موظف** | مستخدم عادي | مهامه فقط |

يمكنك إنشاء أدوار مخصصة جديدة وتحديد الصلاحية لكل وحدة من قائمة الأدوار.

---

## 📥 صيغة ملف Excel للاستيراد

الأعمدة المدعومة (بأي ترتيب):

| العمود | مطلوب | مثال |
|---|---|---|
| الرقم الوظيفي | ✅ | E001 |
| الاسم | ✅ | محمد أحمد |
| رقم الهوية | | 1012345678 |
| رقم الجواز | | A1234567 |
| الجنسية | | سعودي |
| الجوال | | +966500000000 |
| البريد | | m@example.com |
| المسمى الوظيفي | | مطور |
| القسم | | تقنية المعلومات |
| الحالة | | active / on_leave |
| تاريخ التعيين | | 2024-01-15 |
| انتهاء الهوية | | 2027-05-01 |
| انتهاء الجواز | | 2028-08-15 |
| انتهاء التأمين | | 2026-12-31 |
| انتهاء العقد | | 2027-01-14 |
| الراتب | | 8500 |
| الآيبان | | SA00... |

راجع `database/sample_employees.csv` لملف نموذجي.

---

## 🎨 هوية العلامة

- Taupe Bronze: `#8F7961`
- Gold: `#A68C6D`
- Charcoal: `#1E1E1E`
- Off-White: `#F8F6F2`

الخط: **IBM Plex Sans Arabic**.

---

## 🛠️ استكشاف الأخطاء

- **500 عند login**: تحقق من بيانات قاعدة البيانات في `config.php` ومن رفع `schema.sql`.
- **Auth header مفقود**: تأكد أن الـ `.htaccess` مرفوع وأن mod_rewrite مفعّل (مفعّل افتراضياً على Hostinger).
- **الملفات المرفقة كبيرة جداً**: راجع `upload_max_filesize` و `post_max_size` في `.htaccess`.

---

## 📄 الترخيص

نظام مطوّر خصيصاً لعلامة راف · جميع الحقوق محفوظة © 2026.
