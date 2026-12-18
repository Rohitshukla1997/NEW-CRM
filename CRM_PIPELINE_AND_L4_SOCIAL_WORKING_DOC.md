# CRM Pipeline & Level-4 Isolated Social Media — Complete Working Documentation

This document provides the **full working architecture, database schemas, API routes, frontend flows, and implementation code** for the 5 core CRM modules in this project, adapted for **NovaCRM's L0–L7 Role Hierarchy**:

1. **Client Information** (`client-information`)
2. **Lead Generation** (`lead-generation`)
3. **Appointment Meeting** (`appointment-meeting`)
4. **Client Confirmation** (`client-confirmation`)
5. **Connect Social Media** (`connect-social-media`) — **Strictly isolated to Level 4 (`DEPARTMENT_HEAD`)**

---

## 1. End-to-End Business Flow

```text
  [Social Media / Webhooks / Excel / Manual]
                     │
                     ▼
          ┌─────────────────────┐
          │  Client Information │  (Unique master record by phone per scope)
          └──────────┬──────────┘
                     │ clientId
                     ▼
          ┌─────────────────────┐
          │   Lead Generation   │  (Dynamic form fields, status, source, 360° timeline)
          └──────────┬──────────┘
                     │ leadId
                     ▼
          ┌─────────────────────┐
          │ Appointment Meeting │  (In-Person/Virtual/Call, Google Calendar sync, Quote/Invoice)
          └──────────┬──────────┘
                     │ appointmentId + outcome (YES / NO / MAYBE)
                     ▼
          ┌─────────────────────┐
          │ Client Confirmation │  (Installation/Follow-up dates, Technician, Invoice/Quote sync)
          └─────────────────────┘
```

---

## 2. NovaCRM Role Hierarchy (L0–L7) & Strict Level-4 Social Media Isolation

### 2.1 Role Mapping (Current Project → NovaCRM)
| Current Project Role | NovaCRM Level (`hierarchyLevel`) | NovaCRM Tier | Access in New Project |
| :--- | :--- | :--- | :--- |
| `superadmin` (`1`) | **L0** (`0`) | `SUPERADMIN` | Platform root, Form Builder, global oversight (**NO** Social Media Config) |
| `company` (`2`) | **L1–L3** (`1..3`) | `DIRECTOR`, `CEO`, `CSUITE` | Tenant/Org oversight (**NO** Social Media Config) |
| `branch` (`3`) | **L4** (`4`) | `DEPARTMENT_HEAD` | **ONLY role allowed to configure & connect Social Media / Ads / Calendar / E-Commerce** |
| `supervisor` (`4`) | **L5–L6** (`5..6`) | `MANAGER`, `TEAM_LEAD` | Team/unit management under L4 (**NO** Social Media Config) |
| `salesman` (`5`) | **L7** (`7`) | `STAFF` | Assigned leads/appointments/self-service (**NO** Social Media Config) |

### 2.2 Critical Rule: Separate Per-L4 Social Media Isolation (No Data Collapse)
In NovaCRM, **each Level 4 (`DEPARTMENT_HEAD`) user has their own completely isolated social media configuration, OAuth tokens, webhook URLs, and synced leads/orders**:
- **Never** share or fall back to `companyId` or a global integration row.
- Every integration collection (`MetaIntegration`, `GoogleAdsIntegration`, `LinkedInIntegration`, `GoogleCalendarIntegration`, `FlipkartIntegration`, `AmazonIntegration`) **must** be uniquely indexed on `{ ownerId: 1 }` (where `ownerId` is the L4 user's `_id`, optionally paired with `orgUnitId` / `department`).
- **Webhook URLs** must embed the L4 user ID: `/api/meta/webhook/:deptHeadId`, `/api/google/webhook/:deptHeadId`, `/api/linkedin/webhook/:deptHeadId`.
- **OAuth `state`** must encode `{ deptHeadId, nonce }` so callbacks write tokens **only** to that specific L4 user's integration document.
- **Incoming leads from an L4's integration** are stamped with `departmentHeadId: l4User._id`, `orgUnitId: l4User.orgUnitId`, `department: l4User.department`. They are visible only to that L4 and their downward reporting tree (`collectSubordinateIds(l4User._id)` for L5–L7) and upper oversight (`L0–L3` filtered by department), **never** collapsing into another L4's data.

### 2.3 Ready-to-Use L4 Isolation Guards (Copy Into NovaCRM)

#### Backend Middleware & Scope Resolver (`lib/auth/social-scope.ts`)
```ts
import { NextFunction, Response } from "express";
import mongoose from "mongoose";

/**
 * Strictly allow ONLY Level 4 (DEPARTMENT_HEAD) to access Social Media configuration endpoints.
 */
export function requireLevel4DepartmentHead(req: any, res: Response, next: NextFunction) {
  const user = req.user;
  if (!user) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }
  if (Number(user.hierarchyLevel) !== 4) {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Only Level 4 (Department Head) can configure Social Media connections.",
    });
  }
  return next();
}

/**
 * Resolve strict isolated scope for the authenticated L4 user.
 * Never allows overriding ownerId from req.body/req.query to prevent cross-L4 data collapse.
 */
export function resolveL4Scope(user: any) {
  const ownerId = new mongoose.Types.ObjectId(String(user.id || user._id));
  return {
    ownerId, // Unique key per L4 user
    orgUnitId: user.orgUnitId ? new mongoose.Types.ObjectId(String(user.orgUnitId)) : undefined,
    department: user.department || undefined,
    tenantId: user.tenantId ? new mongoose.Types.ObjectId(String(user.tenantId)) : undefined,
  };
}
```

#### Frontend Route Guard (`app/dashboard/connect-social-media/page.tsx`)
```tsx
const { hierarchyLevel, id: userId } = useAuthStore();

useEffect(() => {
  if (mounted && hierarchyLevel !== null && Number(hierarchyLevel) !== 4) {
    router.replace("/dashboard");
  }
}, [mounted, hierarchyLevel, router]);

// Sidebar visibility:
// Show "Connect Social Media" ONLY when Number(user.hierarchyLevel) === 4
```

---

## 3. Module 1: Client Information (`ClientsModule` + `client-information`)

### 3.1 Schema (`Client.model.ts`)
```ts
{
  clientName: { type: String, required: true },
  email: String,
  phone: String,
  address: String,
  companyId: ObjectId,   // In NovaCRM: tenantId / orgUnitId
  branchId: ObjectId,    // In NovaCRM: departmentHeadId (L4 scope)
  supervisorId: ObjectId,
  salesmanId: ObjectId,
  timestamps: true
}
```

### 3.2 Backend APIs (`/api/client`)
| Method | Route | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/client` | Create client (scoped by `hierarchy.util.ts`) |
| `GET` | `/api/client` | Paginated + searchable list (`clientName`, `email`, `phone`, `address`) + role-scoped visibility (includes clients linked via leads/appointments) |
| `GET` | `/api/client/lookup` | Fast autocomplete & deduplication (`branchId` + `search`/`phone`/`email`) |
| `GET` | `/api/client/:id` | Single client details |
| `PUT` | `/api/client/:id` | Update client & sync changes to linked leads |
| `DELETE` | `/api/client/:id` | Delete single client |
| `POST` | `/api/client/bulk-delete` | Bulk delete `{ ids: string[] }` via `Client.deleteMany({ _id: { $in: validIds } })` |

### 3.3 Frontend Features (`app/dashboard/client-information/`)
- `clientinfo-table.tsx`:
  - `DataTable` with server-side pagination, sorting, debounced search (`useDataTable`), and `Checkbox` multi-select (`onSelectionChange` + `clearSelectionKey`).
  - **Quick Outreach**: 1-click WhatsApp (`https://wa.me/{phone}?text=...`), Gmail (`mail.google.com`), `tel:` call link, clipboard copy, and `ClientQuickMessageDialog`.
  - **View Linked Leads**: Opens `ClientLeadinfo.tsx` modal showing all leads belonging to `client._id`.
  - **Export**: CSV, Excel (`xlsx`), and PDF (`jspdf` + `jspdf-autotable`).
  - **Multi-Delete**: Shows `Delete Selected (N)` button when rows are checked, opening `ClientInfoDeleteDialogProps` in bulk mode.

---

## 4. Module 2: Lead Generation (`lead` + `lead-generation`)

### 4.1 Schema (`lead.model.ts`)
- **Contact & Display**: `leadTitle`, `shopName`, `name`, `phone`, `email`, `city`, `state`, `notes`
- **Master Link**: `clientId` (`ref: "Client"`)
- **Source & Ads Metadata**: `source` (`manual`, `meta_ads`, `google_ads`, `linkedin_ads`, `bulk_import`), `leadFrom`, `googleLeadId`, `metaLeadId`, `linkedInLeadId`, `campaignId`, `adGroupId`, `creativeId`, `gclId`, `isTestLead`
- **Status Machine**: `"new" | "in-progress" | "interested" | "completed" | "rejected"`
- **Dynamic Form**: `formId`, `formVersion`, `customData: Record<string, any>`
- **Hierarchy**: `companyId`, `branchId` (L4 scope in NovaCRM), `supervisorId`, `salesmanId`, `createdById`, `createdByRole`

### 4.2 Backend APIs (`/api/lead`)
| Method | Route | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/lead` | Create lead (auto-finds/creates `Client` by phone, enforces active form for non-root roles) |
| `POST` | `/api/lead/bulk` | Bulk Excel import with smart deduplication (see 4.3) |
| `POST` | `/api/lead/bulk-delete` | Bulk delete `{ ids: string[] }` |
| `GET` | `/api/lead` | Paginated + filtered list (`status`, `source`, `leadFrom`, `startDate`, `endDate`, `search`) + `statusCounts` |
| `GET` | `/api/lead/dropdown` | Infinite-scroll dropdown for `status: "new"` leads |
| `GET` | `/api/lead/client/:clientId` | All leads for a specific client |
| `GET` | `/api/lead/:id` | Single lead |
| `PUT` | `/api/lead/:id` | Update lead / assign supervisor or salesman |
| `DELETE` | `/api/lead/:id` | Delete single lead |

### 4.3 Key Working Flows
1. **Dynamic Form Rule & Import Guard**:
   - Branch/L4 fetches its active form via `useActiveBranchForm(effectiveBranchId)`.
   - If no form is assigned (`role !== root && !activeForm`), both **Add Lead** (shows warning banner) and **Import Excel** button (`disabled` + tooltip) are blocked.
2. **Smart Excel Bulk Import (`lead-import-dialog.tsx` + `bulkImportLeads`)**:
   - `exportLeadTemplateExcel(customFields)` generates `.xlsx` columns matching the branch's active dynamic form.
   - `parseLeadRow` extracts `leadTitle`, `name`, `phone` (strips `.0`, spaces, `-`, `()`), `email`, `city`, `shopName`, `notes`, and `customData`.
   - **In-Sheet Deduplication**: Rows with the exact same `(phone + leadTitle)` are flagged in `duplicateLeads`; clicking the **`X Duplicates Skipped`** badge switches the preview table to show those duplicate rows with Excel Row # and reason.
   - **Backend Client Deduplication**: `bulkImportLeads` looks up `Client` **by `phone` first** (then `email` fallback) within the branch/L4 scope. If **Piyush** has 2 leads with the same phone and *different* `leadTitle`s, **only 1 Client** is stored in Client Information and **2 Leads** are created in Lead Generation. If `(phone + leadTitle)` already exists in DB, the duplicate lead is skipped.
3. **Table Column Visibility & Bulk Delete (`lead-table.tsx`)**:
   - Every column includes `meta: { label }` so `DataTableViewOptions` ("Columns" button) displays all standard and dynamic `custom_${field.id}` columns.
   - Checkbox column (`id: "select"`) enables multi-row selection + **Delete Selected (N)** button.

---

## 5. Module 3: Appointment Meeting (`AppointmentModule` + `appointment-meeting`)

### 5.1 Schema (`Appointment.model.ts`)
- **Links**: `leadId`, `clientId`, `confirmationId`, `quotationId`
- **Meeting Details**: `meetingType` (`"In-Person" | "Virtual" | "Call"`), `meetingDate`, `appointmentDateTime`, `appointmentTime`, `agenda`, `meetingLocation`, `meetingLink`, `Notes`
- **Status & Outcome**: `status` (`"Scheduled" | "Rescheduled" | "Cancelled" | "Completed"`), `outcome` (`"YES" | "NO" | "MAYBE"`), `nextFollowUpDate`
- **Multi-Meeting Chain**: `meetingSequence`, `previousAppointmentId`, `nextAppointmentId`
- **Google Calendar Tracking**: `googleCalendarEventId`, `googleCalendarLink`
- **Invoice**: `invoiceUrl`, `invoiceName`, `invoiceUploadedAt`

### 5.2 Backend APIs (`/api/appointment`)
| Method | Route | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/appointment/stats` | KPI counts (total, scheduled, completed, cancelled, outcome breakdown) |
| `GET` | `/api/appointment/pending-leads` | Leads awaiting appointment |
| `GET` | `/api/appointment` | Paginated + filtered appointments |
| `GET` | `/api/appointment/timeline/:leadId` | Lead 360° chronological timeline (Lead → Appointments → Confirmations → Quotations) |
| `POST` | `/api/appointment` | Create appointment + **auto-create Google Calendar event** (if branch/L4 connected) |
| `PUT` | `/api/appointment/:id` | Update/reschedule appointment + **sync Google Calendar event** |
| `DELETE` | `/api/appointment/:id` | Delete appointment + **remove Google Calendar event** |
| `POST` | `/api/appointment/bulk-delete` | Bulk delete + **cleanup Google Calendar events** for all deleted items |
| `POST/DELETE` | `/api/appointment/:id/invoice` | Upload/delete invoice PDF/image (bi-directionally synced with paired `ClientConfermation`) |
| `PUT` | `/api/appointment/:id/quotation` | Link/update `quotationId` (bi-directionally synced) |

### 5.3 Frontend Features (`app/dashboard/appointment-meeting/`)
- `appointment-kpi-cards.tsx`: Summary KPI cards above the table.
- `appointment-meeting-table.tsx`: Checkbox multi-delete, status/mode/date filters, CSV/Excel/PDF export, searchable `InfiniteScrollSelect` for Lead/Salesman/Supervisor in `lead-appointmenAdd-dialog.tsx`, `AppointmentEditDialog`, `ClientConfirmAddDialog` (converts appointment outcome to Client Confirmation), and `ClientConfirmDialog` (360° timeline).

---

## 6. Module 4: Client Confirmation (`clientConfermationTrack` + `client-confirmation`)

### 6.1 Schema (`clientConfermation.model.ts`)
- **Outcome & Dates**: `clientConfirmation` (`"YES" | "NO" | "MAYBE"`), `installationDate`, `followUpDate`, `deliveryAddress`, `clientFeedback`
- **Links**: `appointmentId` (required), `leadId` (required), `technicianId` (`ref: "Technician"`), `quotationId` (`ref: "Quotation"`)
- **Google Calendar Tracking**: `googleCalendarEventId` (installation event), `followUpCalendarEventId` (follow-up reminder event)
- **Invoice**: `invoiceUrl`, `invoiceName`, `invoiceUploadedAt`

### 6.2 Backend APIs (`/api/client-confirmation`)
| Method | Route | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/client-confirmation` | Create confirmation from appointment, update `Appointment.outcome` & `Lead.status`, sync installation/follow-up to Google Calendar |
| `GET` | `/api/client-confirmation` | Paginated + filtered by `clientConfirmation` (`YES`/`NO`/`MAYBE`), `installationDateFrom/To`, search |
| `GET` | `/api/client-confirmation/lead/confirmations/:leadId` | All confirmations for a lead |
| `PUT` | `/api/client-confirmation/:id` | Update outcome, technician, dates (re-syncs Google Calendar) |
| `DELETE` | `/api/client-confirmation/:id` | Role-checked delete (`company`/`branch`/`supervisor` → in NovaCRM: `L1–L6` per scope) |
| `POST` | `/api/client-confirmation/bulk-delete` | Role-scoped bulk delete `{ ids: string[] }` |
| `POST/DELETE` | `/api/client-confirmation/:id/invoice` | Upload/delete invoice (synced with paired `Appointment`) |
| `PUT` | `/api/client-confirmation/:id/quotation` | Link/update quotation (synced with paired `Appointment`) |

### 6.3 Frontend Features (`app/dashboard/client-confirmation/`)
- `client-confirmation-table.tsx`: Outcome filter (`ALL`, `YES`, `NO`, `MAYBE`), date range filter, checkbox multi-delete, technician assignment, quotation preview modal, invoice management dialog, and CSV/Excel/PDF export.

---

## 7. Module 5: Connect Social Media (`connect-social-media`) — L4 Isolated

In NovaCRM, **only Level 4 (`DEPARTMENT_HEAD`)** sees and uses this page. Every platform's credentials, webhook URL, and OAuth state are stored per `ownerId` (`L4 user._id`).

### 7.1 Platform Endpoints & Working Flows

1. **Google Calendar & Reminders (`/api/google-calendar`)**
   - `POST /save-credentials`: Encrypt & save `clientId`, `clientSecret` for this L4 user.
   - `POST /auth-url`: Generate Google OAuth2 consent URL with `state` containing `{ ownerId }` (L4 user ID).
   - `GET /oauth2callback`: Public Google redirect; exchanges `code` for `refreshToken` & stores it on that L4's document.
   - `GET /status`, `PUT /disconnect`, `POST /test-event`.
   - **Auto-Trigger**: When this L4's team creates/updates/deletes an Appointment or Client Confirmation, the backend looks up the calendar config by `departmentHeadId` (`ownerId`) and dispatches the event.

2. **Google Ads Lead Form Webhook (`/api/google`)**
   - `GET /config`: Returns L4-specific webhook URL (`.../api/google/webhook/${l4UserId}`) and `google_key` (secret key).
   - `POST /webhook/:branchId` (in NovaCRM: `/webhook/:deptHeadId`): Public endpoint hit by Google Ads; validates `google_key` against that L4's config, creates/deduplicates `Client` by phone, and inserts `Lead` stamped with `departmentHeadId` + `source: "google_ads"`.
   - `POST /test-lead`, `PUT /disconnect`.

3. **Meta — Facebook & Instagram Instant Forms (`/api/meta`)**
   - `POST /page-token`: Saves `pageAccessToken`, `pageId`, `pageName` for this L4 user.
   - `GET /webhook`: Public Meta verification challenge (`hub.verify_token`, `hub.challenge`).
   - `POST /webhook/:branchId` (in NovaCRM: `/webhook/:deptHeadId`): Public Meta `leadgen` webhook; fetches full lead fields from Graph API using that L4's `pageAccessToken` and inserts `Lead` (`source: "meta_ads"`) under that L4's scope.
   - `POST /sync` (manual pull), `GET /config`, `PUT /disconnect`.

4. **LinkedIn Ads (`/api/linkedin`)**
   - `POST /auth`: Generates LinkedIn OAuth URL with `state` encoding `{ ownerId }`.
   - `GET /auth/callback`: Exchanges code for tokens and saves under that L4's integration record.
   - `GET /config`, `GET /accounts`, `PUT /disconnect`, `POST /webhook`.

5. **Flipkart Seller API & Amazon SP-API (`/api/orders/flipkart`, `/api/orders/amazon`)**
   - Stores AES-256-CBC encrypted `clientSecret` (and Amazon `refreshToken`) per `ownerId` (`L4`).
   - `GET /config`, `POST /connect`, `PUT /disconnect`, `POST /sync`, `GET /stats`, `GET /analytics/revenue`.
   - *(Full details already documented in [AMAZON_FLIPKART_INTEGRATION_WORKING_DOC.md](file:///d:/Lead_Management/AMAZON_FLIPKART_INTEGRATION_WORKING_DOC.md)).*

---

## 8. NovaCRM Implementation Checklist

1. **Database Isolation**:
   - Add `departmentHeadId: ObjectId` (L4 owner) and `orgUnitId: ObjectId` on `Client`, `Lead`, `Appointment`, `ClientConfirmation`, and all 6 Integration models.
   - Create unique sparse index `{ departmentHeadId: 1 }` on each integration model so **two L4 heads can never overwrite or read each other's tokens/webhooks**.
2. **Backend Middleware**:
   - Apply `requireLevel4DepartmentHead` to all `/api/google*`, `/api/meta*`, `/api/linkedin*`, `/api/google-calendar*`, and `/api/orders/*` config/connect/sync/disconnect routes (keep `/webhook/:deptHeadId` and `/callback` public, resolving scope from `:deptHeadId` / signed `state`).
3. **Downward Lead Visibility**:
   - When an L4's webhook/import creates a `Lead`, stamp `departmentHeadId: l4._id`, `orgUnitId: l4.orgUnitId`, `department: l4.department`.
   - L5–L7 users under that L4 see leads assigned to them or within their reporting tree (`collectSubordinateIds`); L0–L3 see tenant/department rollups; **other L4s see zero data from this L4**.
4. **Frontend Sidebar & Page Guard**:
   - Render `Connect Social Media` in the sidebar **only** when `user.hierarchyLevel === 4`.
   - Redirect non-L4 users out of `/dashboard/connect-social-media`.
