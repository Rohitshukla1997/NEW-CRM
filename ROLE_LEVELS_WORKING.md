# Role Levels & Hierarchy Working Documentation (L0 – L7)

This document explains how organizational role levels (`hierarchyLevel` `0` through `7`) work across **User Provisioning**, **Task Management System**, **HRMS**, and **Policy/Audit Scope** in NovaCRM (`types/auth.types.ts`, `lib/auth/policy.ts`, `lib/hrms/scope.ts`, `lib/tasks/hierarchy.ts`).

---

## 1. Role Hierarchy Table

| Level | Tier (`HierarchyTier`) | Role Title Examples | Scope & Authority |
|---|---|---|---|
| **L0** | `SUPERADMIN` | SuperAdmin | Platform root across all organizations, departments, and users. Can provision L1–L7 and view all records/logs. |
| **L1** | `DIRECTOR` | Director / MD | Executive oversight across the tenant. Can provision L2–L7, view all organizations/departments, and manage lower levels. |
| **L2** | `CEO` | Chief Executive Officer | Company-wide executive leadership. Can provision L3–L7, assign tasks to L3–L7, and filter/view L3→L7 reporting chains. |
| **L3** | `CSUITE` | CTO, CFO, COO, CMO | Organization/function leadership. Can provision L4–L7 and manage/assign within their organization or reporting tree. |
| **L4** | `DEPARTMENT_HEAD` | Dept Head (Sales, Engineering, HR, Ops) | Department-level head. Can provision L5 (Managers) and manage L5–L7 within their department / OrgUnit. |
| **L5** | `MANAGER` | Manager | Team/unit manager. Can provision L6 (Team Leads) and manage L6–L7 within their reporting tree / department. |
| **L6** | `TEAM_LEAD` | Team Lead / Supervisor | Operational lead. Can manage/assign tasks to L7 (Staff) in their reporting tree / department. Cannot create higher roles. |
| **L7** | `STAFF` | Staff (Developer, BDE, Support, Accountant) | Individual contributor. Self-service access, own To-Do list, Self Task Assign, and status updates on assigned tasks. Cannot provision users or assign tasks to others. |

*(External users use `EXTERNAL` at level 8 with restricted external access.)*

---

## 2. Core Rules Across Modules

### A. User Provisioning Cascade (`lib/auth/policy.ts`)
- **Strictly Downward Rule**: A user at level `L(k)` can only create users strictly below them (`targetHierarchyLevel > user.hierarchyLevel`).
- **Scope Boundary**:
  - `L0` (`SUPERADMIN`), `L1` (`DIRECTOR`), `L2` (`CEO`): Can provision across departments/organizations below them.
  - `L3` (`CSUITE`), `L4` (`DEPARTMENT_HEAD`), `L5` (`MANAGER`): Scoped to their own department / organization unit.
- **Reporting Edge (`managerId`)**: Every lower user links upward via `User.managerId`, forming the reporting tree (`collectSubordinateIds` in `lib/hrms/scope.ts`).

### B. Task Management System (`lib/tasks/hierarchy.ts`, `app/api/v1/tasks/*`)
1. **Self Task Assign (`/dashboard/tasks/self`)**:
   - Available to **all roles (L2–L7, plus L0/L1)**.
   - Creates tasks assigned directly to the logged-in user (`taskMode: "SELF"`).
2. **Project Sections (`/dashboard/tasks/projects`)**:
   - **L2–L6 (and L0/L1)** can create project-wise sections scoped to an **Organization Group** & **Department**.
   - Upper roles assign tasks inside a project section to strictly lower roles (`targetLevel > actorLevel`) matching that project's Organization/Department (or eligible subordinates).
3. **GitHub Push/Pull Logs (`/dashboard/tasks/github`)**:
   - Tracks IT/Development team `PUSH`, `PULL`, `PR_OPENED`, and `PR_MERGED` events (manual log, local `git log` sync, or live GitHub webhook at `/api/v1/webhooks/github`), optionally linked to tasks.
4. **Role To-Do List (`/dashboard/tasks/todos`)**:
   - Personal checklist strictly scoped to `userId` for every role **L2–L7**, tagged with `roleCode`, `roleTitle`, `hierarchyLevel`, and `department`.

### C. HRMS & Policy Engine (`lib/hrms/scope.ts`, `lib/auth/policy.ts`)
- **Hierarchical Visibility**:
  - `L0–L2`: Unrestricted visibility across tenant employees/records (subject to explicit `DENY` policies).
  - `L3–L6`: Visibility over `subordinateUserIds` + permitted department/OrgUnit records.
  - `L7`: Self-service visibility (`self` scope only).
- **Maker-Checker Guard**: No user (regardless of level) can approve, refund, or pay their own created record (`createdById === user.id` is blocked).
- **Explicit Policy Precedence**: `DENY` always overrides `ALLOW`.
