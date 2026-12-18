# RocketSales HRMS V2 — Master Architectural, Attendance & Payroll Manual

> **Document Version:** 2.2.0  
> **Target Audience:** Management, Clients, HR Operations, Product Managers, and Software Engineers  
> **Scope:** Full End-to-End System Walkthrough — From Daily Mobile Punches to Bank Salary Disbursement.

---

## Executive Summary & Visual Table of Contents

1. [System Architectural Overview & Data Flow](#1-system-architectural-overview--data-flow)
2. [Role & Permission Scoping Matrix (Roles 1 to 5)](#2-role--permission-scoping-matrix-roles-1-to-5)
3. [Company Calendar, Holidays & Special Working Days](#3-company-calendar-holidays--special-working-days)
4. [Employee Sectors & Departmental Hierarchies](#4-employee-sectors--departmental-hierarchies)
5. [Employee Roster & Multi-Shift Scheduling](#5-employee-roster--multi-shift-scheduling)
6. [Attendance Policy Engine (`AttendancePolicyV2`)](#6-attendance-policy-engine-attendancepolicyv2)
7. [Daily Attendance Punch, Location Tracking & Legacy Bridge](#7-daily-attendance-punch-location-tracking--legacy-bridge)
8. [Buffer Time & Automatic Check-Out Engine](#8-buffer-time--automatic-check-out-engine)
9. [Daily Timesheet & Working Hours UI ("Daily Log")](#9-daily-timesheet--working-hours-ui-daily-log)
10. [Monthly Attendance Tracker Lifecycle & Action Buttons](#10-monthly-attendance-tracker-lifecycle--action-buttons)
11. [Salary Structure Policy Engine (`SalaryStructurePolicyV2`)](#11-salary-structure-policy-engine-salarystructurepolicyv2)
12. [Monthly Payroll Engine, Mathematical Formulas & Step-by-Step Example](#12-monthly-payroll-engine-mathematical-formulas--step-by-step-example)
13. [Payroll Approval, Overrides & Disbursement Workflow](#13-payroll-approval-overrides--disbursement-workflow)
14. [Complete Postman API Testing Guide](#14-complete-postman-api-testing-guide)
15. [Master End-to-End Mermaid Sequence Diagrams](#15-master-end-to-end-mermaid-sequence-diagrams)

---

## 1. System Architectural Overview & Data Flow

RocketSales HRMS V2 is built on a **strict, multi-layered deterministic pipeline**. Every calculation strictly derives its truth from upstream audit logs and policies:

```
┌────────────────────────────────────────────────────────────────────────┐
│                          1. UPSTREAM POLICIES                          │
├───────────────────────────────────┬────────────────────────────────────┤
│   Company Calendar & Holidays     │     Attendance & Shift Policy      │
│   (Working Days, Offs, Events)    │   (Start, End, Grace, Cutoffs)     │
└─────────────────┬─────────────────┴─────────────────┬──────────────────┘
                  │                                   │
                  ▼                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   2. EMPLOYEE ROSTER & DEPARTMENTS                     │
│      (Employee Sector, Department Assignment, Shift History Roster)    │
└─────────────────┬──────────────────────────────────────────────────────┘
                  │
                  ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   3. DAILY ATTENDANCE & PUNCH ENGINE                   │
│   Mobile Check-In / Check-Out ──▶ Real-Time Sync ──▶ DailyAttendanceV2 │
│   (In/Out Timestamps, GPS Location, Worked Minutes, Overtime Mins)     │
└─────────────────┬──────────────────────────────────────────────────────┘
                  │
                  ▼
┌────────────────────────────────────────────────────────────────────────┐
│                4. MONTHLY ATTENDANCE TRACKER LIFECYCLE                 │
│      Aggregated: Present, Late, Half-Days, Absent, LWP, Overtime       │
│      Status Lifecycle: DRAFT ──▶ [Finalize & Verify] ──▶ [Lock Month]  │
└─────────────────┬──────────────────────────────────────────────────────┘
                  │
                  ▼
┌────────────────────────────────────────────────────────────────────────┐
│                  5. SALARY & PAYROLL TRACKER ENGINE                    │
│      Base CTC ──▶ Gross Pay (Basic, HRA, Allowances, Overtime Pay)     │
│      Minus Deductions (PF, ESI, Late Penalties, Half-Day, Absent, LWP) │
│      Net Payout: DRAFT ──▶ [Submit Review] ──▶ [Approve] ──▶ [Disburse]│
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Role & Permission Scoping Matrix (Roles 1 to 5)

Every action in HRMS V2 is protected by role-based access control (RBAC):

| Role ID | Role Name | System Access Scope | Holiday & Calendar | Policies & Rosters | Sector Setup | Attendance Approval | Payroll Processing |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | **Superadmin** | Global (All Companies & Branches) | Full Access | Full Access | Full Access | Full Access | Full Access |
| **2** | **Company** | Company-wide (All Branches of Company) | Company & Branch | Company & Branch | Company & Branch | Full Access | Full Access |
| **3** | **Branch** | Branch-scoped (Assigned Branch only) | Branch-scoped | Branch-scoped | Branch-scoped | Branch-scoped | Generate & Review |
| **4** | **Supervisor** | Team-scoped (Assigned Salesmen) | Read-Only | Read-Only | Read-Only | Review Team Logs | Read-Only Reports |
| **5** | **Salesman** | Self-Service (Own profile & punches) | Read-Only | Read-Only | Read-Only | Self Timesheet | View Own Payslip |

> [!NOTE]
> Roles 4 and 5 cannot create or modify policies, sectors, rosters, or payroll. Any attempt triggers HTTP `403 Forbidden`.

---

## 3. Company Calendar, Holidays & Special Working Days

The **Company Calendar** (`models/CompanyCalendar.js` & `models/v2/CompanyHoliday.js`) defines the calendar math for working days, statutory holidays, and special working days.

### Calendar Priority Decision Tree
```
                         [ Target Date to Evaluate ]
                                      │
                    Is it in specialWorkingDates?
                                 ╱         ╲
                              YES           NO
                               │             │
                     [ WORKING DAY ]         Is it in statutory holidays?
                                            ╱         ╲
                                         YES           NO
                                          │             │
                                [ NON-WORKING DAY ]     Is it in workingWeekDays?
                                                       ╱         ╲
                                                    YES           NO
                                                     │             │
                                           [ WORKING DAY ]   [ NON-WORKING DAY ]
```

1. **Special Working Dates (Highest Priority):** Even if a date falls on a Sunday or statutory holiday, it is treated as a **Working Day** (e.g. Annual Inventory Audit, Festival Sale Day).
2. **Statutory Holidays (Second Priority):** Date is treated as **Non-Working / Paid Holiday**.
3. **Weekly Offs:** Regular non-working days (e.g. Sunday or Saturday+Sunday based on `workingWeekDays` or `weeklyOffDays`).
4. **Fallback:** If a branch does not configure a custom calendar, the system defaults to **Monday–Saturday as working days and Sunday as week-off**.

### How the Holiday Manager Interconnects with Attendance & Payroll

```
┌────────────────────────────────────────────────────────┐
│             HOLIDAY MANAGER (/v2/holiday-manager)      │
│   Creates & Manages: Holidays, Special Working Days,   │
│   and Weekly Off Days (Models: CompanyCalendar & V2)   │
└──────────────────────────┬─────────────────────────────┘
                           │
             ┌─────────────┴─────────────┐
             ▼                           ▼
┌──────────────────────────┐  ┌──────────────────────────┐
│   DAILY ATTENDANCE &     │  │    MONTHLY ATTENDANCE    │
│   COMP-OFF CREDITS       │  │    TRACKER ENGINE        │
│ • Check-in on a holiday  │  │ • Computes:              │
│   automatically awards   │  │   totalCalendarDays      │
│   a 90-day Comp-Off      │  │   totalHolidays          │
│ • Daily cron auto-marks  │  │   totalWeeklyOffs        │
│   HOLIDAY & WEEKLY_OFF   │  │   totalWorkingDays       │
└──────────────────────────┘  └─────────────┬────────────┘
                                            │
                                            ▼
                              ┌──────────────────────────┐
                              │    MONTHLY PAYROLL       │
                              │    CALCULATION ENGINE    │
                              │ • Accurate Daily Rate:   │
                              │   Daily = (Basic + HRA)  │
                              │           / workingDays  │
                              │ • Fair penalty & absence │
                              │   deductions without     │
                              │   penalizing holidays    │
                              └──────────────────────────┘
```

---

## 4. Employee Sectors & Departmental Hierarchies

Employee Sectors (`models/v2/EmployeeSector.js`) structure employees into departments (e.g., Marketing, Retail Sales, Field Maintenance, Logistics) within a branch.

### Creation Workflow by Role
* **Role 1 (Superadmin):** Select Company $\rightarrow$ Select Branch $\rightarrow$ Enter Sector Name $\rightarrow$ Assign Supervisor $\rightarrow$ Assign Salesmen.
* **Role 2 (Company Admin):** Select Branch $\rightarrow$ Enter Sector Name $\rightarrow$ Assign Supervisor $\rightarrow$ Assign Salesmen.
* **Role 3 (Branch Admin):** Branch is pre-locked $\rightarrow$ Enter Sector Name $\rightarrow$ Assign Supervisor $\rightarrow$ Assign Salesmen.

---

## 5. Employee Roster & Multi-Shift Scheduling

The Roster engine allows branches to schedule shifts across different sectors and handle multi-shift operations within the same department:

### Multi-Shift Scenario:
* In the **Field Sales Department**, 1 Supervisor and 5 Salesmen work the **Morning Shift (09:00 – 18:00)**, while 5 Salesmen work the **Evening Shift (14:00 – 23:00)**.
* In `EmployeeProfileV2`, each employee maintains an immutable `shiftHistory`:
  ```json
  {
    "attendancePolicyId": "673f1234567890abcdef1234",
    "effectiveFrom": "2026-10-01T00:00:00.000Z",
    "effectiveTo": null
  }
  ```
* When an employee clocks in or when payroll is generated, the system evaluates:
  $$\text{effectiveFrom} \le \text{Target Date} \le \text{effectiveTo}$$
  Past attendance records and past months' payrolls are never corrupted when an employee changes shifts mid-year.

---

## 6. Attendance Policy Engine (`AttendancePolicyV2`)

Each shift is governed by an `AttendancePolicyV2` record:

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `type` | String | `SHIFT_WISE` | `SHIFT_WISE` (fixed start/end hours) or `FLEXIBLE` (minimum daily hours). |
| `shiftStartTime` | String | `"09:00"` | Scheduled shift start time (`HH:mm`). |
| `shiftEndTime` | String | `"18:00"` | Scheduled shift end time (`HH:mm`). |
| `requiredDailyHours` | Number | `8` | Minimum total hours required for a full day. |
| `maxLateInMinutes` | Number | `15` | Grace period in minutes before being marked `LATE`. |
| `halfDayAfterMinutes` | Number | `120` | Arrival after this cutoff automatically degrades status to `HALF_DAY`. |
| `isOvertimeEnabled` | Boolean | `true` | Enables overtime computation. |
| `otThresholdMinutes` | Number | `60` | Overtime starts accumulating only after working 60 minutes past shift end. |
| `autoCheckoutBufferMinutes`| Number | `240` | Buffer period (4 hours) before auto-checkout triggers. |

---

## 7. Daily Attendance Punch, Location Tracking & Legacy Bridge

Employees can mark attendance using the **mobile app / legacy API** OR the **HRMS V2 API**. Both are connected through a real-time bridge:

```
┌────────────────────────────────────────────────────────┐
│           OLD ATTENDANCE (Mobile App / APIs)            │
│  - POST /api/attendence (Check-in)                     │
│  - PUT /api/updatecheckouttime/:id (Check-out)         │
│  - POST /api/attendance_by_admin (Admin Manual Mark)   │
│  - Auto-absent Cron Job (Midnight)                     │
└──────────────────────────┬─────────────────────────────┘
                           │ (Writes to Attendence collection)
                           ▼
┌────────────────────────────────────────────────────────┐
│     🔗 REAL-TIME SYNC BRIDGE (Auto-Synchronizer)       │
│  utils/v2/legacyAttendanceSyncHelper.js                │
│  - Maps: Present, Late, Half-Day, Absent, On-Leave     │
│  - Calculates: worked minutes, overtime, locations     │
└──────────────────────────┬─────────────────────────────┘
                           │ (Upserts into V2 collection)
                           ▼
┌────────────────────────────────────────────────────────┐
│         models/v2/DailyAttendanceV2.js                 │
│         (Every single day's attendance record)         │
└────────────────────────────────────────────────────────┘
```

### What is Recorded Every Day:
1. `clockInTime` & `clockOutTime`: Exact punch timestamps.
2. `clockInLocation` & `clockOutLocation`: GPS coordinates + human-readable address.
3. `totalWorkedMinutes`: Total duration between check-in and check-out.
4. `overtimeMinutes`: Calculated duration worked beyond policy threshold.
5. `status`: Evaluated automatically (`PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`, `ON_LEAVE`).

---

## 8. Buffer Time & Automatic Check-Out Engine

### What happens if an employee forgets to check out?

1. **Shift End Time:** The employee's shift ends at `06:00 PM` (18:00).
2. **Buffer Time (Grace Window):** The policy has `autoCheckoutBufferMinutes = 240` (4 hours). The system waits until `10:00 PM` in case the employee is working overtime.
3. **Auto-Checkout Trigger:** At `10:00 PM`, if the employee has not checked out, the automatic engine triggers.
4. **Shift Hours Capping:**
   * It **does NOT** count up to midnight or 10:00 PM (to avoid giving fake unearned overtime).
   * It sets `clockOutTime = 06:00 PM` (Shift End Time).
   * **Total Worked Time = 9 hours** (exact scheduled shift hours).
   * Stamps `checkoutType: 'AUTO_CHECKOUT'`.

---

## 9. Daily Timesheet & Working Hours UI ("Daily Log")

In the **Monthly Attendance Tracker**, clicking the **`[👁️ Daily Log]`** button opens the complete daily timesheet:

```
┌───────────────────────────────────────────────────────────────────────────────────────────┐
│ DAILY ATTENDANCE & WORKING HOURS LOG — Rajesh Kumar (Salesman) — October 2026            │
│ Policy: Morning Shift (09:00 - 18:00 | 9.0 hrs/day)                                       │
├─────────────────────┬──────────────────────┬──────────────────────┬───────────────────────┤
│ Present: 22 Days    │ Total Worked: 198h   │ Overtime: 14h 30m    │ Target: 9.0 hrs/day   │
└─────────────────────┴──────────────────────┴──────────────────────┴───────────────────────┘

┌─────────────┬──────────┬─────────────────────────┬─────────────────────────┬──────────────┬───────────────────┐
│ Date        │ Status   │ Check-In & Location     │ Check-Out & Location    │ Daily Worked │ Policy Comparison │
├─────────────┼──────────┼─────────────────────────┼─────────────────────────┼──────────────┼───────────────────┤
│ 01 Oct 2026 │ PRESENT  │ 09:15 AM (📍 Office)    │ 06:30 PM (📍 Office)    │ 9 hrs 15 min │ ▲ +15m OT         │
│ 02 Oct 2026 │ LATE     │ 09:35 AM (📍 Delhi)     │ 06:30 PM (📍 Delhi)     │ 8 hrs 55 min │ ▼ -5m Short       │
│ 03 Oct 2026 │ HALF_DAY │ 11:30 AM (📍 Sector 4)  │ 06:00 PM (📍 Sector 4)  │ 6 hrs 30 min │ ▼ -2h 30m Short   │
│ 07 Oct 2026 │ PRESENT  │ 09:00 AM (📍 HQ)        │ ⏳ In Progress          │ Live: 5h 12m │ In Progress       │
└─────────────┴──────────┴─────────────────────────┴─────────────────────────┴──────────────┴───────────────────┘
```

---

## 10. Monthly Attendance Tracker Lifecycle & Action Buttons

To avoid confusion with "Salary Advances", the Action buttons dynamically display clear actions:

$$\mathbf{DRAFT} \xrightarrow[\text{Click "[✓ Finalize & Verify]"}]{\text{Step 1: HR Verification}} \mathbf{FINALIZED} \xrightarrow[\text{Click "[🔒 Lock Month]"}]{\text{Step 2: Audit Freeze}} \mathbf{LOCKED}$$

1. **`DRAFT` Stage:**
   * Action Button: **`[✓ Finalize & Verify]`** (Green)
   * Dialog: *"Verify & Finalize Attendance? This confirms the working days, late days, and half-days for this employee, making them ready for monthly payroll calculation."*
2. **`FINALIZED` Stage:**
   * Action Button: **`[🔒 Lock Month]`** (Slate)
   * Dialog: *"Lock this month’s attendance record? Once locked, this month is officially closed and cannot be modified."*
   * **Unlocks Payroll:** The Monthly Payroll Tracker can now compute salaries for this employee.
3. **`LOCKED` Stage:**
   * Display: **`[🔒 Locked]`** (Red Muted Badge). Record is immutable.

---

## 11. Salary Structure Policy Engine (`SalaryStructurePolicyV2`)

Defines standard earnings, allowances, and statutory deduction percentages:

* **Basic Pay:** Default `50%` of CTC.
* **HRA (House Rent Allowance):** Default `20%` of Basic Pay.
* **Allowances:** Special Allowance, Conveyance, and Medical.
* **Statutory Deductions:**
  * **PF (Provident Fund):** Employee `12%` of Basic.
  * **ESI (State Insurance):** Employee `0.75%` of Gross Earnings.
  * **Professional Tax (PT):** Monthly state slab (e.g. ₹200).
* **Attendance Penalty Deductions:**
  * `lateArrivalDeductionPercentage`: e.g. `0%` or `10%` of daily rate per late arrival.
  * `halfDayDeductionPercentage`: `50%` of standard daily rate per half-day.
  * `absentDeductionPercentage`: `100%` of standard daily rate per absent day.
  * `lwpDeduction`: `100%` of standard daily rate per Leave Without Pay day.
* **Overtime Multiplier:** Default `1.5×` of regular hourly basic rate.

---

## 12. Monthly Payroll Engine, Mathematical Formulas & Step-by-Step Example

### Core Mathematical Formulas

$$\text{Standard Daily Rate} = \frac{\text{Monthly Basic} + \text{Monthly HRA}}{\text{Total Working Days (e.g. 26)}}$$

$$\text{Hourly Overtime Rate} = \frac{\text{Standard Daily Rate}}{8\text{ hours}} \times \text{Overtime Multiplier (1.5)}$$

$$\text{Late Penalty} = \text{Standard Daily Rate} \times \left(\frac{\text{Late Deduct \%}}{100}\right) \times \text{Total Late Days}$$

$$\text{Half-Day Deduction} = \text{Standard Daily Rate} \times \left(\frac{50}{100}\right) \times \text{Total Half-Days}$$

$$\text{Absent Deduction} = \text{Standard Daily Rate} \times \left(\frac{100}{100}\right) \times \text{Total Absent Days}$$

$$\text{Gross Earnings} = \text{Basic} + \text{HRA} + \text{Allowances} + \text{Overtime Pay}$$

$$\text{Total Deductions} = \text{PF} + \text{ESI} + \text{PT} + \text{Late Penalty} + \text{Half-Day} + \text{Absent} + \text{LWP}$$

$$\mathbf{Net\ Payout} = \mathbf{Gross\ Earnings} - \mathbf{Total\ Deductions}$$

---

### Step-by-Step Numerical Example (Monthly CTC = ₹6,00,000 / ₹50,000 per month)

Assume an employee with **₹50,000 Monthly CTC** in a month with **26 Working Days**:

#### Step 1: Earnings Components
* **Basic Pay (50%):** ₹25,000
* **HRA (20% of Basic):** ₹5,000
* **Special & Other Allowances:** ₹20,000
* **Total Fixed Monthly Gross:** **₹50,000**
* **Standard Daily Rate:** $\frac{₹25,000 + ₹5,000}{26} = \mathbf{₹1,153.85\text{ per day}}$
* **Hourly OT Rate (1.5×):** $\frac{₹1,153.85}{8} \times 1.5 = \mathbf{₹216.35\text{ per hour}}$

#### Step 2: Attendance Record for Month
* **Present:** 23 Days
* **Late Arrivals:** 2 Days (Policy deduction: 20%)
* **Half-Days:** 1 Day (Policy deduction: 50%)
* **Absent Days:** 1 Day (Policy deduction: 100%)
* **Overtime Worked:** 10 Hours

#### Step 3: Calculation of Earnings & Overtime
* **Regular Gross:** ₹50,000
* **Overtime Pay:** $10\text{ hrs} \times ₹216.35 = \mathbf{₹2,163.50}$
* **Total Gross Earnings:** $₹50,000 + ₹2,163.50 = \mathbf{₹52,163.50}$

#### Step 4: Calculation of Attendance Penalties
* **Late Penalty:** $₹1,153.85 \times 0.20 \times 2 = \mathbf{₹461.54}$
* **Half-Day Deduction:** $₹1,153.85 \times 0.50 \times 1 = \mathbf{₹576.92}$
* **Absent Day Deduction:** $₹1,153.85 \times 1.00 \times 1 = \mathbf{₹1,153.85}$
* **Total Attendance Penalties:** $\mathbf{₹2,192.31}$

#### Step 5: Statutory Deductions
* **PF (12% of Basic):** $12\% \times ₹25,000 = \mathbf{₹3,000.00}$
* **ESI (0.75% of Gross):** $0.75\% \times ₹52,163.50 = \mathbf{₹391.23}$
* **Professional Tax:** $\mathbf{₹200.00}$
* **Total Statutory Deductions:** $\mathbf{₹3,591.23}$

#### Step 6: Total Deductions & Net Payout
* **Total Deductions:** $₹2,192.31 + ₹3,591.23 = \mathbf{₹5,783.54}$
* **Final Net Payout:** $₹52,163.50 - ₹5,783.54 = \mathbf{₹46,379.96}$

---

## 13. Payroll Approval, Overrides & Disbursement Workflow

$$\mathbf{DRAFT} \xrightarrow[\text{Click "[Submit for Review ➔]"}]{\text{Step 1}} \mathbf{PENDING\_APPROVAL} \xrightarrow[\text{Click "[✓ Approve Payroll]"}]{\text{Step 2}} \mathbf{APPROVED} \xrightarrow[\text{Click "[✓ Mark Disbursed]"}]{\text{Step 3}} \mathbf{DISBURSED}$$

1. **Manual Override (Before Approval):**
   * Clicking **`[Override]`** allows HR to add a **Manual Bonus** or **Manual Deduction**.
   * Requires a **Mandatory Audit Reason** which is permanently recorded in `models/v2/AuditLog.js`.
2. **Approval by Management:**
   * Clicking **`[✓ Approve Payroll]`** stamps the manager's user ID and timestamp (`approvedBy`, `approvedAt`).
3. **Disbursement:**
   * Clicking **`[✓ Mark Disbursed]`** closes the payroll run and issues payment confirmation.

---

## 14. Complete Postman API Testing Guide

### 1. Check-In API (V2 Endpoint)
* **Method:** `POST`
* **URL:** `http://localhost:7000/api/v2/attendance/check-in`
* **Headers:**
  * `Authorization`: `Bearer <TOKEN>`
  * `Content-Type`: `application/json`
* **Body:**
  ```json
  {
    "latitude": 28.6139,
    "longitude": 77.2090,
    "address": "Connaught Place, New Delhi"
  }
  ```

### 2. Check-Out API (V2 Endpoint)
* **Method:** `POST`
* **URL:** `http://localhost:7000/api/v2/attendance/check-out`
* **Headers:**
  * `Authorization`: `Bearer <TOKEN>`
  * `Content-Type`: `application/json`
* **Body:**
  ```json
  {
    "latitude": 28.6145,
    "longitude": 77.2085,
    "address": "Barakhamba Road, New Delhi"
  }
  ```

### 3. Legacy Check-Out API (V1 Endpoint)
* **Method:** `PUT`
* **URL:** `http://localhost:7000/api/updatecheckouttime/:salesmanIdOrAttendanceId`
* **Headers:**
  * `Authorization`: `Bearer <TOKEN>`
  * `Content-Type`: `application/json`
* **Body:**
  ```json
  {
    "checkOutTime": "2026-10-07T18:30:00.000Z",
    "endLat": 28.6145,
    "endLong": 77.2085
  }
  ```

### 4. Daily Timesheet API (Get Employee Punches for Month)
* **Method:** `GET`
* **URL:** `http://localhost:7000/api/v2/attendance/:userId?month=10&year=2026`
* **Headers:** `Authorization: Bearer <TOKEN>`

### 5. Generate Monthly Attendance Tracker API
* **Method:** `POST`
* **URL:** `http://localhost:7000/api/v2/attendance-tracker/generate`
* **Headers:**
  * `Authorization`: `Bearer <TOKEN>`
  * `Content-Type`: `application/json`
* **Body:**
  ```json
  {
    "userIds": ["66f1234567890abcdef5678"],
    "month": 10,
    "year": 2026
  }
  ```

### 6. Generate Monthly Payroll API
* **Method:** `POST`
* **URL:** `http://localhost:7000/api/v2/payroll-tracker/generate`
* **Headers:**
  * `Authorization`: `Bearer <TOKEN>`
  * `Content-Type`: `application/json`
* **Body:**
  ```json
  {
    "userIds": ["66f1234567890abcdef5678"],
    "month": 10,
    "year": 2026
  }
  ```

---

## 15. Master End-to-End Mermaid Sequence Diagrams

### Daily Attendance Punch & Sync Flow
```mermaid
sequenceDiagram
    autonumber
    actor Employee as Salesman / Supervisor
    participant App as Mobile App / Frontend
    participant Server as Backend API
    participant Sync as LegacySyncHelper
    participant DB as MongoDB (DailyAttendanceV2)

    Employee->>App: Clock In (09:15 AM)
    App->>Server: POST /api/attendence
    Server->>Server: Validate GPS & selfie
    Server->>Server: Save Attendence (V1)
    Server->>Sync: syncSingleAttendanceToV2(record)
    Sync->>DB: Upsert DailyAttendanceV2 (status: PRESENT, inTime: 09:15 AM)
    Server-->>App: 201 Created

    Note over Employee, Server: Employee works shift...

    Employee->>App: Clock Out (06:30 PM)
    App->>Server: PUT /api/updatecheckouttime/:id
    Server->>Server: Update Attendence (V1)
    Server->>Sync: syncSingleAttendanceToV2(record)
    Sync->>DB: Update DailyAttendanceV2 (outTime: 06:30 PM, worked: 9h 15m, OT: 15m)
    Server-->>App: 200 OK
```

### Monthly Payroll Calculation & Payout Flow
```mermaid
sequenceDiagram
    autonumber
    actor HR as HR Admin / Manager
    participant UI as Attendance & Payroll Tracker
    participant AttEngine as AttendanceTrackerController
    participant PayEngine as PayrollTrackerController
    participant DB as MongoDB

    HR->>UI: Click "Generate Attendance Tracker" (Oct 2026)
    UI->>AttEngine: POST /api/v2/attendance-tracker/generate
    AttEngine->>DB: Query all DailyAttendanceV2 records
    AttEngine->>DB: Save MonthlyAttendanceTrackV2 (Present: 23, Late: 2, Half: 1, Absent: 1)
    AttEngine-->>UI: Attendance Tracker Generated (DRAFT)

    HR->>UI: Review Timesheet & Click [✓ Finalize & Verify]
    UI->>AttEngine: PUT /api/v2/attendance-tracker/:id/approve
    AttEngine->>DB: Status -> FINALIZED
    AttEngine-->>UI: Attendance Finalized

    HR->>UI: Click "Generate Payroll" (Oct 2026)
    UI->>PayEngine: POST /api/v2/payroll-tracker/generate
    PayEngine->>DB: Read MonthlyAttendanceTrackV2 & SalaryPolicy
    PayEngine->>PayEngine: Compute CTC, Daily Rate, Penalties, PF, ESI & Net Pay
    PayEngine->>DB: Save PayrollTrackV2 (Status: DRAFT)
    PayEngine-->>UI: Payroll Generated (Net Pay: ₹46,380)

    HR->>UI: Click [Submit for Review ➔]
    UI->>PayEngine: Status -> PENDING_APPROVAL
    HR->>UI: Management reviews & clicks [✓ Approve Payroll]
    UI->>PayEngine: Status -> APPROVED
    HR->>UI: Accounts disburses salary & clicks [✓ Mark Disbursed]
    UI->>PayEngine: Status -> DISBURSED
    UI-->>HR: Salary Paid & Month Complete
```

---

## 16. Complete HRMS V2 Source Code Reference (Backend & Frontend)

### 16.1 Backend Models (models/v2)

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/AttendancePolicyV2.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const attendancePolicyV2Schema = new Schema({
  name: { type: String, required: true },
  companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: false },
  isActive: { type: Boolean, default: true },

  type: { type: String, enum: ['FLEXIBLE', 'SHIFT_WISE'], required: true },
  requiredDailyHours: { type: Number },
  shiftStartTime: { type: String },
  shiftEndTime: { type: String },

  weeklyOffDays: [{ type: String, enum: ['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'] }],
  alternateOffPattern: {
    enabled: { type: Boolean, default: false },
    day: { type: String },
    weeksOfMonth: [{ type: Number }]
  },

  leaveTypes: [{
    type: { type: String },
    count: { type: Number },
    frequency: { type: String, enum: ['YEARLY', 'MONTHLY'] },
    carryForward: { type: Boolean, default: false },
    maxCarryForward: { type: Number, default: 0 }
  }],

  lateArrivalPolicy: {
    isEnabled: { type: Boolean, default: false },
    freeLateDaysPerMonth: { type: Number, default: 0 },
    penaltyType: { type: String, enum: ['PERCENTAGE_DEDUCTION', 'HALF_DAY_DEDUCTION', 'FULL_DAY_DEDUCTION'], default: 'HALF_DAY_DEDUCTION' },
    penaltyPercentage: { type: Number, default: 0 }
  },
  maxLateInMinutes: { type: Number, default: 15 },
  halfDayAfterMinutes: { type: Number, default: 120 },

  isOvertimeEnabled: { type: Boolean, default: false },
  otThresholdMinutes: { type: Number, default: 60 },

  autoCheckoutBufferMinutes: { type: Number, default: 240 },

  isGeofenceEnabled: { type: Boolean, default: false },
  allowedGeofences: [{
    latitude: Number,
    longitude: Number,
    radiusMeters: Number,
    label: String
  }]
}, {
  timestamps: true
});

attendancePolicyV2Schema.index({ name: 1, branchId: 1 }, { unique: true });

module.exports = mongoose.model('AttendancePolicyV2', attendancePolicyV2Schema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/AuditLog.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const auditLogSchema = new Schema({
  action: { type: String, required: true },
  performedBy: { type: Schema.Types.ObjectId, required: true },
  performedByRole: { type: String },
  targetCollection: { type: String },
  targetDocumentId: { type: Schema.Types.ObjectId },
  changes: {
    field: String,
    oldValue: { type: Schema.Types.Mixed },
    newValue: { type: Schema.Types.Mixed }
  },
  reason: { type: String, required: true },
  ipAddress: { type: String },
  timestamp: { type: Date, default: Date.now }
});

module.exports = mongoose.model('AuditLog', auditLogSchema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/CompanyHoliday.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const companyHolidaySchema = new Schema({
  companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
  date: { type: String, required: true },
  name: { type: String, required: true },
  isOptional: { type: Boolean, default: false }
}, {
  timestamps: true
});

companyHolidaySchema.index({ companyId: 1, branchId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('CompanyHoliday', companyHolidaySchema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/CompOffCredit.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const compOffCreditSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  userType: { type: String, enum: ['salesman', 'supervisor'] },
  earnedOn: { type: Date, required: true },
  expiresOn: { type: Date, required: true },
  used: { type: Boolean, default: false },
  usedOn: { type: Date }
}, {
  timestamps: true
});

module.exports = mongoose.model('CompOffCredit', compOffCreditSchema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/DailyAttendanceV2.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const dailyAttendanceV2Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  userType: { type: String, enum: ['salesman', 'supervisor'] },
  companyId: { type: Schema.Types.ObjectId },
  branchId: { type: Schema.Types.ObjectId },
  attendancePolicyId: { type: Schema.Types.ObjectId },

  logicalBusinessDate: { type: String, required: true },

  clockInTime: { type: Date },
  clockOutTime: { type: Date },
  clockInEpochMs: { type: Number },
  clockOutEpochMs: { type: Number },

  totalWorkedMinutes: { type: Number, default: 0 },
  overtimeMinutes: { type: Number, default: 0 },
  status: { type: String, enum: ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'ON_LEAVE', 'HOLIDAY', 'WEEKLY_OFF', 'COMP_OFF'], default: 'PRESENT' },
  checkoutType: { type: String, enum: ['MANUAL', 'AUTO_CHECKOUT'], default: 'MANUAL' },

  clockInLocation: { latitude: Number, longitude: Number, address: String },
  clockOutLocation: { latitude: Number, longitude: Number, address: String },
  isMockLocation: { type: Boolean, default: false },
  deviceId: { type: String },
  isSuspiciousDevice: { type: Boolean, default: false },

  leaveType: { type: String },
  leaveApprovalStatus: { type: String, enum: ['REQUESTED', 'APPROVED', 'REJECTED'], default: 'APPROVED' }
}, {
  timestamps: true
});

dailyAttendanceV2Schema.index({ userId: 1, logicalBusinessDate: 1 }, { unique: true });

module.exports = mongoose.model('DailyAttendanceV2', dailyAttendanceV2Schema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/EmployeeProfileV2.js`
```js
const mongoose = require("mongoose");
const { Schema } = mongoose;

const employeeProfileV2Schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    userType: {
      type: String,
      enum: ["salesman", "supervisor"],
      required: true,
    },
    companyId: { type: Schema.Types.ObjectId, ref: "Company" },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch" },
    supervisorId: { type: Schema.Types.ObjectId },
    employeeSectorId: {
      type: Schema.Types.ObjectId,
      ref: "EmployeeSector",
      default: null,
    },

    // Per-employee Geofence Override & Custom Zones
    isGeofenceEnforced: { type: Boolean, default: true },
    customGeofences: [
      {
        latitude: { type: Number, required: true },
        longitude: { type: Number, required: true },
        radiusMeters: { type: Number, default: 100 },
        label: { type: String, default: "" },
      },
    ],

    employmentStatus: {
      type: String,
      enum: ["ACTIVE", "TERMINATED", "ON_NOTICE"],
      default: "ACTIVE",
    },
    terminationDate: { type: Date, default: null },
    joiningDate: { type: Date },

    currentSalaryCTC: { type: Number },
    currentAttendancePolicyId: {
      type: Schema.Types.ObjectId,
      ref: "AttendancePolicyV2",
    },
    currentSalaryPolicyId: {
      type: Schema.Types.ObjectId,
      ref: "SalaryStructurePolicyV2",
    },

    salaryHistory: [
      {
        baseSalaryCTC: { type: Number },
        salaryPolicyId: {
          type: Schema.Types.ObjectId,
          ref: "SalaryStructurePolicyV2",
        },
        effectiveFrom: { type: Date, required: true },
        effectiveTo: { type: Date, default: null },
        changedBy: { type: Schema.Types.ObjectId },
        reason: { type: String },
      },
    ],

    shiftHistory: [
      {
        attendancePolicyId: {
          type: Schema.Types.ObjectId,
          ref: "AttendancePolicyV2",
        },
        effectiveFrom: { type: Date, required: true },
        effectiveTo: { type: Date, default: null },
        changedBy: { type: Schema.Types.ObjectId },
      },
    ],

    bankDetails: {
      accountHolderName: String,
      accountNumber: String,
      ifscCode: String,
      bankName: String,
    },
  },
  {
    timestamps: true,
  }
);

employeeProfileV2Schema.index({ userId: 1, userType: 1 }, { unique: true });

module.exports = mongoose.model("EmployeeProfileV2", employeeProfileV2Schema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/EmployeeSector.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const employeeSectorSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    color: {
      type: String,
      default: '#3182CE',
      trim: true,
    },
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    branchId: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index to ensure uniqueness per company
employeeSectorSchema.index({ slug: 1, companyId: 1 }, { unique: true });

module.exports =
  mongoose.models.EmployeeSector ||
  mongoose.model('EmployeeSector', employeeSectorSchema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/MonthlyAttendanceTrackV2.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const monthlyAttendanceTrackV2Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  userType: { type: String, enum: ['salesman', 'supervisor'] },
  companyId: { type: Schema.Types.ObjectId },
  branchId: { type: Schema.Types.ObjectId },
  month: { type: Number },
  year: { type: Number },

  totalCalendarDays: { type: Number },
  totalWorkingDays: { type: Number },
  totalPresentDays: { type: Number, default: 0 },
  totalAbsentDays: { type: Number, default: 0 },
  totalHalfDays: { type: Number, default: 0 },
  totalLateDays: { type: Number, default: 0 },
  penalizedLateDays: { type: Number, default: 0 },
  totalWeeklyOffs: { type: Number, default: 0 },
  totalHolidays: { type: Number, default: 0 },
  totalOvertimeMinutes: { type: Number, default: 0 },
  totalWorkedMinutes: { type: Number, default: 0 },

  leavesTaken: [{
    type: { type: String },
    count: { type: Number },
    withinQuota: { type: Boolean }
  }],
  totalLWPDays: { type: Number, default: 0 },

  attendancePolicySnapshot: { type: Object },

  attendancePercentage: { type: Number, default: 0 },
  status: { type: String, enum: ['DRAFT', 'FINALIZED', 'LOCKED'], default: 'DRAFT' }
}, {
  timestamps: true
});

monthlyAttendanceTrackV2Schema.index({ userId: 1, month: 1, year: 1 }, { unique: true });
monthlyAttendanceTrackV2Schema.index({ companyId: 1, branchId: 1, month: 1, year: 1 });

module.exports = mongoose.model('MonthlyAttendanceTrackV2', monthlyAttendanceTrackV2Schema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/PayrollTrackV2.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const payrollTrackV2Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  userType: { type: String, enum: ['salesman', 'supervisor'] },
  companyId: { type: Schema.Types.ObjectId },
  branchId: { type: Schema.Types.ObjectId },
  month: { type: Number },
  year: { type: Number },
  attendanceTrackId: { type: Schema.Types.ObjectId, ref: 'MonthlyAttendanceTrackV2' },

  baseSalaryCTC: { type: Number },

  basicPay: { type: Number },
  hra: { type: Number },
  specialAllowance: { type: Number },
  conveyanceAllowance: { type: Number },
  medicalAllowance: { type: Number },
  overtimePay: { type: Number, default: 0 },
  manualBonus: { type: Number, default: 0 },
  totalEarnings: { type: Number },
  presentDays: { type: Number, default: 0 },
  perDayIncome: { type: Number, default: 0 },
  currentEarnedSalary: { type: Number, default: 0 },

  pfEmployeeDeduction: { type: Number },
  esiEmployeeDeduction: { type: Number, default: 0 },
  professionalTax: { type: Number },
  tdsDeduction: { type: Number, default: 0 },
  lateArrivalDeduction: { type: Number, default: 0 },
  halfDayDeduction: { type: Number, default: 0 },
  absentDeduction: { type: Number, default: 0 },
  lwpDeduction: { type: Number, default: 0 },
  manualDeduction: { type: Number, default: 0 },
  previousArrears: { type: Number, default: 0 },
  totalDeductions: { type: Number },

  netPay: { type: Number },
  carryForwardDebt: { type: Number, default: 0 },

  prorationBreakdown: [{
    fromDate: Date,
    toDate: Date,
    daysCount: Number,
    ctcApplied: Number,
    salaryPolicyId: { type: Schema.Types.ObjectId }
  }],

  salaryPolicySnapshot: { type: Object },

  status: { type: String, enum: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'DISBURSED'], default: 'DRAFT' },
  approvedBy: { type: Schema.Types.ObjectId },
  approvedAt: { type: Date },

  version: { type: Number, default: 1 }
}, {
  timestamps: true
});

payrollTrackV2Schema.index({ userId: 1, month: 1, year: 1 }, { unique: true });
payrollTrackV2Schema.index({ companyId: 1, branchId: 1, month: 1, year: 1 });

module.exports = mongoose.model('PayrollTrackV2', payrollTrackV2Schema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/SalaryStructurePolicyV2.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const salaryStructurePolicyV2Schema = new Schema({
  policyName: { type: String, required: true },
  companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: false },
  isActive: { type: Boolean, default: true },
  structureType: { type: String, enum: ['FLAT_RATE', 'CTC_BREAKDOWN'], default: 'CTC_BREAKDOWN' },

  basicPercentageOfCTC: { type: Number, default: 50 },
  hraPercentageOfBasic: { type: Number, default: 20 },
  specialAllowanceAmount: { type: Number, default: 0 },
  conveyanceAllowance: { type: Number, default: 0 },
  medicalAllowance: { type: Number, default: 0 },

  pfEmployeePercentage: { type: Number, default: 12 },
  pfEmployerPercentage: { type: Number, default: 12 },
  esiEnabled: { type: Boolean, default: false },
  esiEmployeePercentage: { type: Number, default: 0.75 },
  esiEmployerPercentage: { type: Number, default: 3.25 },
  professionalTaxMonthly: { type: Number, default: 0 },

  lateArrivalDeductionPercentage: { type: Number, default: 0 },

  halfDayDeductionPercentage: { type: Number, default: 50 },
  absentDeductionPercentage: { type: Number, default: 100 },

  overtimeRateMultiplier: { type: Number, default: 1.5 },

  tdsEnabled: { type: Boolean, default: false },
  tdsAutoCalculate: { type: Boolean, default: false }
}, {
  timestamps: true
});

salaryStructurePolicyV2Schema.index({ policyName: 1, branchId: 1 }, { unique: true });

module.exports = mongoose.model('SalaryStructurePolicyV2', salaryStructurePolicyV2Schema);

```

#### `D:/RocketSales/RocketSales-Server-Backend/models/v2/TokenBlacklist.js`
```js
const mongoose = require('mongoose');
const { Schema } = mongoose;

const tokenBlacklistSchema = new Schema({
  token: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  blacklistedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('TokenBlacklist', tokenBlacklistSchema);

```

### 16.2 Backend Middlewares (middleware/v2)

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/authMiddleware.js`
```js
const jwt = require('jsonwebtoken');
const TokenBlacklist = require('../../models/v2/TokenBlacklist');
const EmployeeProfileV2 = require('../../models/v2/EmployeeProfileV2');

const ROLE_MAP = {
  1: 'superadmin',
  2: 'company',
  3: 'branch',
  4: 'supervisor',
  5: 'salesman',
  '1': 'superadmin',
  '2': 'company',
  '3': 'branch',
  '4': 'supervisor',
  '5': 'salesman',
  'superadmin': 'superadmin',
  'spradmin': 'superadmin',
  'admin': 'superadmin',
  'company': 'company',
  'branch': 'branch',
  'supervisor': 'supervisor',
  'salesman': 'salesman',
};

const ROLE_NUM_MAP = {
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  'superadmin': 1,
  'spradmin': 1,
  'admin': 1,
  'company': 2,
  'branch': 3,
  'supervisor': 4,
  'salesman': 5,
};

module.exports = async (req, res, next) => {
  try {
    const rawHeader = req.headers.authorization || req.headers.Authorization;
    let token = null;

    if (rawHeader) {
      token = rawHeader.replace(/^Bearer\s+/i, '').trim();
    } else if (req.query && req.query.token) {
      token = req.query.token;
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: No token provided in Authorization header' });
    }

    // Check blacklist
    try {
      const blacklisted = await TokenBlacklist.findOne({ token });
      if (blacklisted) {
        return res.status(401).json({ message: 'Unauthorized: Token blacklisted' });
      }
    } catch (e) {
      // Ignore if blacklist model table is not initialized yet
    }

    const secret = process.env.JWT_SECRET || 'anirudhhbehera';
    let decoded;

    try {
      decoded = jwt.verify(token, secret);
    } catch (err1) {
      // Fallback verification with hardcoded default if env was unset or mismatched
      try {
        decoded = jwt.verify(token, 'anirudhhbehera');
      } catch (err2) {
        return res.status(401).json({
          message: 'Unauthorized: Invalid or expired token',
          error: err1.message,
        });
      }
    }

    // Check termination status
    try {
      const profile = await EmployeeProfileV2.findOne({ userId: decoded.id });
      if (profile && profile.employmentStatus === 'TERMINATED') {
        return res.status(401).json({ message: 'Unauthorized: Terminated employee' });
      }
    } catch (e) {
      // Non-blocking
    }

    const roleName = ROLE_MAP[decoded.role] || decoded.role;
    const roleNum = ROLE_NUM_MAP[decoded.role] || (typeof decoded.role === 'number' ? decoded.role : 1);

    req.user = {
      ...decoded,
      id: decoded.id,
      role: roleName,
      roleNum: roleNum,
      companyId: decoded.companyId || (roleNum === 2 ? decoded.id : undefined),
      branchId: decoded.branchId || (roleNum === 3 ? decoded.id : undefined),
      supervisorId: decoded.supervisorId,
      username: decoded.username,
    };
    req.role = roleName;

    next();
  } catch (error) {
    return res.status(401).json({ message: 'Unauthorized', error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/cycleDetectionGuard.js`
```js
const EmployeeProfileV2 = require('../../models/v2/EmployeeProfileV2');

module.exports = async (req, res, next) => {
  try {
    const { supervisorId } = req.body;
    const targetUserIds = Array.isArray(req.body.userIds)
      ? req.body.userIds
      : (req.params.userId || req.body.userId ? [req.params.userId || req.body.userId] : []);

    if (!supervisorId || targetUserIds.length === 0) {
      return next();
    }

    for (const targetUserId of targetUserIds) {
      let currentSupervisorId = supervisorId;
      const visited = new Set();
      visited.add(targetUserId.toString());

      while (currentSupervisorId) {
        if (visited.has(currentSupervisorId.toString())) {
          return res.status(400).json({ message: 'Circular Hierarchy Detected' });
        }
        visited.add(currentSupervisorId.toString());

        const supervisorProfile = await EmployeeProfileV2.findOne({ userId: currentSupervisorId });
        if (!supervisorProfile || !supervisorProfile.supervisorId) break;

        currentSupervisorId = supervisorProfile.supervisorId;
      }
    }

    next();
  } catch (error) {
    return res.status(500).json({ message: 'Server Error in Cycle Detection Guard' });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/optimisticLockGuard.js`
```js
const PayrollTrackV2 = require('../../models/v2/PayrollTrackV2');

module.exports = async (req, res, next) => {
  try {
    if (!req.body.version) {
        return next();
    }
    
    const recordId = req.params.id;
    const document = await PayrollTrackV2.findById(recordId);
    
    if (document && document.version !== req.body.version) {
      return res.status(409).json({ message: 'Record was modified by another user. Please refresh.' });
    }
    next();
  } catch (error) {
    return res.status(500).json({ message: 'Server Error in Optimistic Lock Guard' });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/paginationMiddleware.js`
```js
module.exports = (req, res, next) => {
  let limit = parseInt(req.query.limit, 10);
  if (isNaN(limit) || limit <= 0) {
    limit = 25;
  } else if (limit > 100) {
    limit = 100;
  }
  req.query.limit = limit;
  next();
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/rateLimitMiddleware.js`
```js
const rateLimits = new Map();

module.exports = (req, res, next) => {
  const userId = req.user ? req.user.id : req.ip;
  const now = Date.now();
  const windowMs = 60 * 1000;
  
  if (!rateLimits.has(userId)) {
    rateLimits.set(userId, []);
  }
  
  const requests = rateLimits.get(userId);
  const requestsInWindow = requests.filter(time => now - time < windowMs);
  
  if (requestsInWindow.length >= 60) {
    return res.status(429).json({ message: 'Too Many Requests' });
  }
  
  requestsInWindow.push(now);
  rateLimits.set(userId, requestsInWindow);
  
  next();
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/rbacMiddleware.js`
```js
/**
 * RBAC Middleware for HRMS V2
 * 
 * Rules:
 * - Roles 1, 2, 3 (superadmin, company, branch): FULL CRUD access to all operations (GET, POST, PUT, DELETE, PATCH)
 * - Roles 4, 5 (supervisor, salesman): GET ONLY (read-only access)
 * - Other roles / unauthenticated: Access Denied (403 / 401)
 */

const ROLE_NUM_MAP = {
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  'superadmin': 1,
  'spradmin': 1,
  'admin': 1,
  'company': 2,
  'branch': 3,
  'supervisor': 4,
  'salesman': 5,
};

module.exports = (customAllowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized: User not authenticated' });
    }

    const rawRole = req.user.roleNum || req.user.role;
    const roleId = ROLE_NUM_MAP[rawRole] || (typeof rawRole === 'number' ? rawRole : parseInt(rawRole, 10));

    // Roles 1, 2, 3: Full CRUD access
    if ([1, 2, 3].includes(roleId)) {
      return next();
    }

    // Roles 4, 5: Read-Only (GET) access
    if ([4, 5].includes(roleId)) {
      if (req.method === 'GET') {
        return next();
      }
      return res.status(403).json({
        message: `Forbidden: Role ${roleId} (${roleId === 4 ? 'Supervisor' : 'Salesman'}) only has read (GET) access. CRUD operations (POST, PUT, DELETE) require role 1, 2, or 3.`,
      });
    }

    // If custom allowed roles were passed explicitly and match
    if (Array.isArray(customAllowedRoles) && customAllowedRoles.length > 0) {
      const roleName = req.user.role;
      if (customAllowedRoles.includes(roleName) || customAllowedRoles.includes(roleId)) {
        return next();
      }
    }

    return res.status(403).json({
      message: `Forbidden: Role ${rawRole} does not have access to this resource.`,
    });
  };
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/scopeMiddleware.js`
```js
const EmployeeProfileV2 = require('../../models/v2/EmployeeProfileV2');

module.exports = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const roleId = req.user.roleNum || (req.user.role === 'supervisor' ? 4 : req.user.role === 'salesman' ? 5 : req.user.role === 'branch' ? 3 : req.user.role === 'company' ? 2 : 1);

    // Superadmin (1) and Company (2) bypass scope limits
    if ([1, 2].includes(roleId)) {
      return next();
    }

    const resourceBranchId = req.params.branchId || req.body.branchId || req.query.branchId;

    if (roleId === 4 || req.user.role === 'supervisor') {
      const targetUserId = req.params.userId || req.body.userId;
      if (!targetUserId) return res.status(403).json({ message: 'Forbidden: Target User ID required' });

      const salesman = await EmployeeProfileV2.findOne({ userId: targetUserId, userType: 'salesman' });
      if (salesman && salesman.supervisorId && req.user.id && salesman.supervisorId.toString() !== req.user.id.toString()) {
        return res.status(403).json({ message: 'Forbidden - Supervisor Scope' });
      }
    } else if (resourceBranchId && req.user.branchId) {
      if (req.user.branchId.toString() !== resourceBranchId.toString()) {
        return res.status(403).json({ message: 'Forbidden - Branch Scope' });
      }
    }

    next();
  } catch (error) {
    return res.status(500).json({ message: 'Server Error in Scope Middleware', error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/middleware/v2/softDeleteGuard.js`
```js
const EmployeeProfileV2 = require('../../models/v2/EmployeeProfileV2');

module.exports = async (req, res, next) => {
  try {
    const policyId = req.params.id;
    const activeEmployees = await EmployeeProfileV2.countDocuments({
      employmentStatus: 'ACTIVE',
      $or: [
        { currentAttendancePolicyId: policyId },
        { currentSalaryPolicyId: policyId }
      ]
    });

    if (activeEmployees > 0) {
      return res.status(400).json({ message: `Cannot delete â€” policy is assigned to ${activeEmployees} active employees` });
    }
    next();
  } catch (error) {
    return res.status(500).json({ message: 'Server Error in Soft Delete Guard' });
  }
};

```

### 16.3 Backend Routes (routes/v2)

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/attendancePolicyRoutes.js`
```js
const express = require('express');
const router = express.Router();
const attendancePolicyController = require('../../controllers/v2/attendancePolicyController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const rbacMiddleware = require('../../middleware/v2/rbacMiddleware');
const paginationMiddleware = require('../../middleware/v2/paginationMiddleware');
const softDeleteGuard = require('../../middleware/v2/softDeleteGuard');

router.use(authMiddleware);
router.use(rbacMiddleware());

router.post('/', attendancePolicyController.createPolicy);
router.get('/', paginationMiddleware, attendancePolicyController.getPolicies);
router.get('/:id', attendancePolicyController.getPolicyById);
router.put('/:id', attendancePolicyController.updatePolicy);
router.delete('/:id', softDeleteGuard, attendancePolicyController.deletePolicy);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/attendanceRoutes.js`
```js
const express = require('express');
const router = express.Router();
const attendanceController = require('../../controllers/v2/attendanceController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const scopeMiddleware = require('../../middleware/v2/scopeMiddleware');

router.use(authMiddleware);

router.post('/check-in', attendanceController.checkIn);
router.post('/check-out', attendanceController.checkOut);
router.get('/:userId', scopeMiddleware, attendanceController.getUserAttendance);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/attendanceTrackerRoutes.js`
```js
const express = require('express');
const router = express.Router();
const attendanceTrackerController = require('../../controllers/v2/attendanceTrackerController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const scopeMiddleware = require('../../middleware/v2/scopeMiddleware');
const rbacMiddleware = require('../../middleware/v2/rbacMiddleware');

router.use(authMiddleware);
router.use(rbacMiddleware());

router.get('/', attendanceTrackerController.getAllTrackers);
router.get('/admin-fetch-all', attendanceTrackerController.getAllTrackers);
router.post('/generate', attendanceTrackerController.generateTracker);
router.get('/:userId', scopeMiddleware, attendanceTrackerController.getTracker);
router.put('/:id/approve', attendanceTrackerController.approveTracker);
router.put('/:id', attendanceTrackerController.updateTracker);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/compOffRoutes.js`
```js
const express = require('express');
const router = express.Router();
const compOffController = require('../../controllers/v2/compOffController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const scopeMiddleware = require('../../middleware/v2/scopeMiddleware');

router.use(authMiddleware);

router.get('/:userId', scopeMiddleware, compOffController.getUserCompOffs);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/employeeProfileRoutes.js`
```js
const express = require("express");
const router = express.Router();
const employeeProfileController = require("../../controllers/v2/employeeProfileController");
const authMiddleware = require("../../middleware/v2/authMiddleware");
const rbacMiddleware = require("../../middleware/v2/rbacMiddleware");
const paginationMiddleware = require("../../middleware/v2/paginationMiddleware");
const scopeMiddleware = require("../../middleware/v2/scopeMiddleware");
const cycleDetectionGuard = require("../../middleware/v2/cycleDetectionGuard");

router.use(authMiddleware);
router.use(rbacMiddleware());

// 1. Bulk routes MUST be declared before /:userId param routes
router.put("/bulk-shift", employeeProfileController.bulkShiftChange);
router.put("/bulk-salary", employeeProfileController.bulkSalaryChange);
router.put("/bulk-sector", employeeProfileController.bulkSectorChange);
router.put("/bulk-geofence", employeeProfileController.bulkGeofenceToggle);

// 2. Collection routes
router.get(
  "/",
  paginationMiddleware,
  employeeProfileController.getEmployeeProfiles
);
router.post(
  "/assign",
  cycleDetectionGuard,
  employeeProfileController.assignEmployee
);

// 3. Individual employee routes
router.get(
  "/:userId",
  scopeMiddleware,
  employeeProfileController.getEmployeeProfileById
);

router.put(
  "/:userId/salary",
  scopeMiddleware,
  employeeProfileController.updateSalary
);
router.put(
  "/:userId/shift",
  scopeMiddleware,
  employeeProfileController.updateShift
);
router.put(
  "/:userId/terminate",
  scopeMiddleware,
  employeeProfileController.terminateEmployee
);

// Sector and Geofence individual routes
router.put(
  "/:userId/sector",
  scopeMiddleware,
  employeeProfileController.updateSector
);
router.put(
  "/:userId/update-sector",
  scopeMiddleware,
  employeeProfileController.updateSector
);
router.put(
  "/:userId/geofence",
  scopeMiddleware,
  employeeProfileController.updateGeofenceToggle
);
router.put(
  "/:userId/custom-geofence",
  scopeMiddleware,
  employeeProfileController.updateCustomGeofences
);

router.delete(
  "/:userId",
  scopeMiddleware,
  employeeProfileController.deleteEmployeeProfile
);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/employeeSectorRoutes.js`
```js
const express = require('express');
const router = express.Router();
const employeeSectorController = require('../../controllers/v2/employeeSectorController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const rbacMiddleware = require('../../middleware/v2/rbacMiddleware');
const paginationMiddleware = require('../../middleware/v2/paginationMiddleware');

router.use(authMiddleware);

// 1. Department Hierarchy Tree (Supervisors and their nested Salesmen)
// Must be declared BEFORE /:id route parameter
router.get('/department-tree', employeeSectorController.getDepartmentTree);

// 2. Direct Member Assignment (Supports Roles 1, 2, 3, and 4)
router.put(
  '/:id/assign-members',
  rbacMiddleware([1, 2, 3, 4]),
  employeeSectorController.assignDepartmentMembers
);

// 3. Sector CRUD Endpoints
router.post('/', rbacMiddleware(), employeeSectorController.createSector);
router.get('/', paginationMiddleware, employeeSectorController.getSectors);
router.get('/:id', employeeSectorController.getSectorById);
router.put('/:id', rbacMiddleware([1, 2, 3, 4]), employeeSectorController.updateSector);
router.delete('/:id', rbacMiddleware(), employeeSectorController.deleteSector);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/holidayRoutes.js`
```js
const express = require('express');
const router = express.Router();
const holidayController = require('../../controllers/v2/holidayController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const rbacMiddleware = require('../../middleware/v2/rbacMiddleware');

router.use(authMiddleware);
router.use(rbacMiddleware());

router.get('/', holidayController.getHolidays);
router.post('/', holidayController.createHoliday);
router.delete('/:id', holidayController.deleteHoliday);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/payrollTrackerRoutes.js`
```js
const express = require('express');
const router = express.Router();
const payrollTrackerController = require('../../controllers/v2/payrollTrackerController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const scopeMiddleware = require('../../middleware/v2/scopeMiddleware');
const rbacMiddleware = require('../../middleware/v2/rbacMiddleware');
const optimisticLockGuard = require('../../middleware/v2/optimisticLockGuard');

router.use(authMiddleware);
router.use(rbacMiddleware());

router.get('/', payrollTrackerController.getAllPayrolls);
router.get('/admin-fetch-all', payrollTrackerController.getAllPayrolls);
router.post('/generate', payrollTrackerController.generatePayroll);
router.get('/:userId', scopeMiddleware, payrollTrackerController.getPayroll);
router.put('/:id', optimisticLockGuard, payrollTrackerController.updatePayroll);
router.put('/:id/approve', optimisticLockGuard, payrollTrackerController.approvePayroll);

module.exports = router;

```

#### `D:/RocketSales/RocketSales-Server-Backend/routes/v2/salaryPolicyRoutes.js`
```js
const express = require('express');
const router = express.Router();
const salaryPolicyController = require('../../controllers/v2/salaryPolicyController');
const authMiddleware = require('../../middleware/v2/authMiddleware');
const rbacMiddleware = require('../../middleware/v2/rbacMiddleware');
const paginationMiddleware = require('../../middleware/v2/paginationMiddleware');
const softDeleteGuard = require('../../middleware/v2/softDeleteGuard');

router.use(authMiddleware);
router.use(rbacMiddleware());

router.post('/', salaryPolicyController.createPolicy);
router.get('/', paginationMiddleware, salaryPolicyController.getPolicies);
router.get('/:id', salaryPolicyController.getPolicyById);
router.put('/:id', salaryPolicyController.updatePolicy);
router.delete('/:id', softDeleteGuard, salaryPolicyController.deletePolicy);

module.exports = router;

```

### 16.4 Backend Utilities (utils/v2)

#### `D:/RocketSales/RocketSales-Server-Backend/utils/v2/attendanceUtils.js`
```js
const CompanyHoliday = require('../../models/v2/CompanyHoliday');
const CompanyCalendar = require('../../models/CompanyCalendar');

exports.getWorkingDaysForMonth = async (branchId, month, year, attendancePolicy, companyId = null) => {
  const totalCalendarDays = new Date(year, month, 0).getDate();
  const yearNum = parseInt(year, 10);
  const monthNum = parseInt(month, 10);
  
  const startDate = `${yearNum}-${String(monthNum).padStart(2, '0')}-01`;
  const endDate = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(totalCalendarDays).padStart(2, '0')}`;
  
  // 1. Fetch holidays from CompanyHoliday collection (V2)
  const query = { date: { $gte: startDate, $lte: endDate } };
  if (branchId) {
    query.branchId = { $in: [branchId, null] };
  } else {
    query.branchId = null;
  }
  const v2Holidays = await CompanyHoliday.find(query);
  const holidayDateSet = new Set(v2Holidays.map((h) => h.date));

  // 2. Fetch calendar from CompanyCalendar collection (managed by Holiday Manager UI)
  let cal = null;
  if (branchId) {
    cal = await CompanyCalendar.findOne({ branchId, year: yearNum });
  }
  if (!cal && companyId) {
    cal = await CompanyCalendar.findOne({ companyId, branchId: null, year: yearNum });
  }
  if (!cal && branchId) {
    cal = await CompanyCalendar.findOne({ branchId: null, year: yearNum });
  }

  // Helper to test if dateStr is in specialWorkingDates
  const isSpecialWorkingDate = (dateStr) => {
    if (!cal || !Array.isArray(cal.specialWorkingDates)) return false;
    return cal.specialWorkingDates.some((item) => {
      if (!item) return false;
      if (typeof item === 'string') {
        return item === dateStr || item.startsWith(dateStr + '|') || item.startsWith(dateStr + '::');
      }
      if (typeof item === 'object') {
        return item.date === dateStr;
      }
      return false;
    });
  };

  // Helper to test if dateStr is in CompanyCalendar holidays
  const isCalendarHoliday = (dateStr) => {
    if (!cal || !Array.isArray(cal.holidays)) return false;
    return cal.holidays.some((item) => {
      if (!item) return false;
      if (typeof item === 'string') {
        return item === dateStr || item.startsWith(dateStr + '|') || item.startsWith(dateStr + '::');
      }
      if (typeof item === 'object') {
        return item.date === dateStr;
      }
      return false;
    });
  };

  let totalHolidays = 0;
  let totalWeeklyOffs = 0;
  const dayNames = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  
  for (let day = 1; day <= totalCalendarDays; day++) {
    const d = new Date(yearNum, monthNum - 1, day);
    const dayOfWeek = d.getDay(); // 0 = Sunday
    const dayName = dayNames[dayOfWeek];
    const dateStr = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    // Priority 1: Special working dates override weekends and holidays
    if (isSpecialWorkingDate(dateStr)) {
      continue;
    }

    // Priority 2: Statutory / Company Holidays
    const isHoliday = holidayDateSet.has(dateStr) || isCalendarHoliday(dateStr);
    if (isHoliday) {
      totalHolidays++;
      continue;
    }

    // Priority 3: Weekly Offs
    let isOff = false;
    if (attendancePolicy && attendancePolicy.weeklyOffDays && attendancePolicy.weeklyOffDays.length > 0) {
      if (attendancePolicy.weeklyOffDays.includes(dayName)) {
        isOff = true;
      }
    } else if (cal && Array.isArray(cal.workingWeekDays) && cal.workingWeekDays.length > 0) {
      const calDayNum = dayOfWeek === 0 ? 7 : dayOfWeek;
      if (!cal.workingWeekDays.includes(calDayNum) && !cal.workingWeekDays.includes(dayOfWeek)) {
        isOff = true;
      }
    } else if (dayOfWeek === 0) {
      isOff = true;
    }

    if (attendancePolicy && !isOff && attendancePolicy.alternateOffPattern && attendancePolicy.alternateOffPattern.enabled) {
      if (attendancePolicy.alternateOffPattern.day === dayName) {
        const occurrence = Math.ceil(day / 7);
        if (attendancePolicy.alternateOffPattern.weeksOfMonth.includes(occurrence)) {
          isOff = true;
        }
      }
    }

    if (isOff) {
      totalWeeklyOffs++;
    }
  }

  const totalWorkingDays = Math.max(0, totalCalendarDays - totalHolidays - totalWeeklyOffs);

  return {
    totalCalendarDays,
    totalHolidays,
    totalWeeklyOffs,
    totalWorkingDays
  };
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/utils/v2/legacyAttendanceSyncHelper.js`
```js
const DailyAttendanceV2 = require('../../models/v2/DailyAttendanceV2');
const EmployeeProfileV2 = require('../../models/v2/EmployeeProfileV2');
const AttendancePolicyV2 = require('../../models/v2/AttendancePolicyV2');
const Attendence = require('../../models/Attendence');
const moment = require('moment-timezone');

/**
 * Maps a legacy Attendence document status into DailyAttendanceV2 enum status
 */
function mapLegacyStatus(legacyDoc) {
  if (legacyDoc.isHalfDay) return 'HALF_DAY';
  if (legacyDoc.isLateIn) return 'LATE';

  const status = (legacyDoc.attendenceStatus || '').trim();
  if (/^present$/i.test(status)) return 'PRESENT';
  if (/^absent$/i.test(status)) return 'ABSENT';
  if (/^holiday$/i.test(status)) return 'HOLIDAY';
  if (/^weekly\s*off$/i.test(status)) return 'WEEKLY_OFF';
  if (/^compensatory\s*off$/i.test(status) || /^comp[-_\s]*off$/i.test(status)) return 'COMP_OFF';

  // Leaves
  const leaves = [
    'Earned Leave',
    'Sick Leave',
    'Paternity Leave',
    'Maternity Leave',
    'Compensatory Off',
    'Leave without pay',
    'Casual Leave',
  ];
  if (leaves.some((l) => l.toLowerCase() === status.toLowerCase()) || /leave/i.test(status)) {
    return 'ON_LEAVE';
  }

  return 'PRESENT';
}

/**
 * Synchronizes a single legacy Attendence record into DailyAttendanceV2
 */
async function syncSingleAttendanceToV2(legacyDoc) {
  if (!legacyDoc) return null;

  try {
    const userId = legacyDoc.salesmanId || legacyDoc.supervisorId;
    if (!userId) return null;

    const userType = legacyDoc.salesmanId ? 'salesman' : 'supervisor';
    const createdAtDate = legacyDoc.createdAt ? new Date(legacyDoc.createdAt) : new Date();
    const logicalBusinessDate = moment(createdAtDate).tz('Asia/Kolkata').format('YYYY-MM-DD');

    // Find EmployeeProfileV2 to link policy & branch/company
    const profile = await EmployeeProfileV2.findOne({ userId });
    const companyId = legacyDoc.companyId || profile?.companyId;
    const branchId = legacyDoc.branchId || profile?.branchId;
    const attendancePolicyId = profile?.currentAttendancePolicyId || null;

    const status = mapLegacyStatus(legacyDoc);

    let clockInTime = createdAtDate;
    let clockInEpochMs = clockInTime.getTime();

    let clockOutTime = legacyDoc.checkOutTime ? new Date(legacyDoc.checkOutTime) : null;
    let clockOutEpochMs = clockOutTime ? clockOutTime.getTime() : null;

    // For absent or leaves, close record to prevent open record blocker during tracker calculation
    if (status === 'ABSENT' || status === 'ON_LEAVE') {
      if (!clockOutTime) {
        clockOutTime = clockInTime;
        clockOutEpochMs = clockInEpochMs;
      }
    }

    // Auto-close past manually-edited "Present" records using policy times
    if (status === 'PRESENT' && !clockOutTime) {
      const todayStr = moment().tz('Asia/Kolkata').format('YYYY-MM-DD');
      if (logicalBusinessDate < todayStr) {
        let appliedPolicy = false;
        if (attendancePolicyId) {
          try {
            const policy = await AttendancePolicyV2.findById(attendancePolicyId);
            if (policy) {
              const dateObj = moment.tz(logicalBusinessDate, 'YYYY-MM-DD', 'Asia/Kolkata');
              
              if (policy.type === 'SHIFT_WISE' && policy.shiftStartTime && policy.shiftEndTime) {
                const [sH, sM] = policy.shiftStartTime.split(':').map(Number);
                const [eH, eM] = policy.shiftEndTime.split(':').map(Number);
                
                const newIn = dateObj.clone().hours(sH).minutes(sM).seconds(0);
                const newOut = dateObj.clone().hours(eH).minutes(eM).seconds(0);
                
                if (newOut.isBefore(newIn)) {
                  newOut.add(1, 'days');
                }
                
                clockInTime = newIn.toDate();
                clockInEpochMs = clockInTime.getTime();
                clockOutTime = newOut.toDate();
                clockOutEpochMs = clockOutTime.getTime();
                appliedPolicy = true;
              } else if (policy.type === 'FLEXIBLE' && policy.requiredDailyHours) {
                // Default start at 09:30 AM
                const newIn = dateObj.clone().hours(9).minutes(30).seconds(0);
                const requiredMins = policy.requiredDailyHours * 60;
                const newOut = newIn.clone().add(requiredMins, 'minutes');
                
                clockInTime = newIn.toDate();
                clockInEpochMs = clockInTime.getTime();
                clockOutTime = newOut.toDate();
                clockOutEpochMs = clockOutTime.getTime();
                appliedPolicy = true;
              }
            }
          } catch(e) {
            console.error("Policy fetch err for auto-close:", e.message);
          }
        }
        
        // Fallback: 9 hours starting at 09:30 AM
        if (!appliedPolicy) {
          const dateObj = moment.tz(logicalBusinessDate, 'YYYY-MM-DD', 'Asia/Kolkata');
          const newIn = dateObj.clone().hours(9).minutes(30).seconds(0);
          const newOut = newIn.clone().add(9, 'hours');
          
          clockInTime = newIn.toDate();
          clockInEpochMs = clockInTime.getTime();
          clockOutTime = newOut.toDate();
          clockOutEpochMs = clockOutTime.getTime();
        }
      }
    }

    let totalWorkedMinutes = 0;
    if (clockOutTime && clockInTime && clockOutEpochMs > clockInEpochMs && status !== 'ABSENT') {
      totalWorkedMinutes = Math.max(0, Math.round((clockOutEpochMs - clockInEpochMs) / 60000));
    }

    // Overtime calculation if policy available
    let overtimeMinutes = 0;
    if (attendancePolicyId && totalWorkedMinutes > 0) {
      try {
        const policy = await AttendancePolicyV2.findById(attendancePolicyId);
        if (policy && policy.isOvertimeEnabled) {
          let standardMins = 8 * 60;
          if (policy.type === 'FLEXIBLE' && policy.requiredDailyHours) {
            standardMins = policy.requiredDailyHours * 60;
          } else if (policy.type === 'SHIFT_WISE' && policy.shiftStartTime && policy.shiftEndTime) {
            const [sh, sm] = policy.shiftStartTime.split(':').map(Number);
            const [eh, em] = policy.shiftEndTime.split(':').map(Number);
            standardMins = (eh * 60 + em) - (sh * 60 + sm);
            if (standardMins < 0) standardMins += 24 * 60;
          }
          const threshold = standardMins + (policy.otThresholdMinutes || 0);
          if (totalWorkedMinutes > threshold) {
            overtimeMinutes = totalWorkedMinutes - threshold;
          }
        }
      } catch (polErr) {
        // Ignore policy calculation error
      }
    }

    const updateFields = {
      userId,
      userType,
      companyId,
      branchId,
      attendancePolicyId,
      logicalBusinessDate,
      clockInTime,
      clockInEpochMs,
      clockOutTime,
      clockOutEpochMs,
      totalWorkedMinutes,
      overtimeMinutes,
      status,
      checkoutType: 'MANUAL',
    };

    if (legacyDoc.startLat && legacyDoc.startLong) {
      updateFields.clockInLocation = {
        latitude: Number(legacyDoc.startLat),
        longitude: Number(legacyDoc.startLong),
      };
    }

    if (legacyDoc.endLat && legacyDoc.endLong) {
      updateFields.clockOutLocation = {
        latitude: Number(legacyDoc.endLat),
        longitude: Number(legacyDoc.endLong),
      };
    }

    if (status === 'ON_LEAVE') {
      updateFields.leaveType = legacyDoc.attendenceStatus || 'Casual Leave';
      updateFields.leaveApprovalStatus = 'APPROVED';
    }

    const v2Doc = await DailyAttendanceV2.findOneAndUpdate(
      { userId, logicalBusinessDate },
      { $set: updateFields },
      { upsert: true, new: true }
    );

    return v2Doc;
  } catch (err) {
    console.error('âŒ Error syncing legacy attendance to V2:', err.message);
    return null;
  }
}

/**
 * Synchronizes all legacy Attendence records for a given user within a date range
 */
async function syncLegacyAttendanceRangeForUser(userId, startDate, endDate) {
  try {
    const legacyRecords = await Attendence.find({
      $or: [
        { salesmanId: userId },
        { supervisorId: userId, salesmanId: { $in: [null, undefined] } }
      ],
      createdAt: { $gte: startDate, $lte: endDate },
    }).lean();

    if (!legacyRecords || legacyRecords.length === 0) return 0;

    let syncedCount = 0;
    for (const record of legacyRecords) {
      const res = await syncSingleAttendanceToV2(record);
      if (res) syncedCount++;
    }
    return syncedCount;
  } catch (err) {
    console.error('âŒ Error in syncLegacyAttendanceRangeForUser:', err.message);
    return 0;
  }
}

module.exports = {
  syncSingleAttendanceToV2,
  syncLegacyAttendanceRangeForUser,
};

```

### 16.5 Backend Controllers (controllers/v2)

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/attendanceController.js`
```js
const DailyAttendanceV2 = require("../../models/v2/DailyAttendanceV2");
const EmployeeProfileV2 = require("../../models/v2/EmployeeProfileV2");
const CompanyHoliday = require("../../models/v2/CompanyHoliday");
const CompanyCalendar = require("../../models/CompanyCalendar");
const CompOffCredit = require("../../models/v2/CompOffCredit");
const AttendancePolicyV2 = require("../../models/v2/AttendancePolicyV2");

// Haversine formula
function getDistanceFromLatLonInM(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getLogicalBusinessDate() {
  const now = new Date();
  if (now.getHours() < 6) {
    now.setDate(now.getDate() - 1);
  }
  return now.toISOString().split("T")[0];
}

exports.checkIn = async (req, res) => {
  try {
    const { isMockLocation, deviceId, latitude, longitude } = req.body;

    const profile = await EmployeeProfileV2.findOne({ userId: req.user.id });
    if (!profile) return res.status(404).json({ message: "Profile not found" });
    if (profile.employmentStatus === "TERMINATED") {
      return res.status(403).json({ message: "User is terminated" });
    }

    // Pre-flight: close open records
    const openRecords = await DailyAttendanceV2.find({
      userId: req.user.id,
      clockOutTime: null,
    });
    for (const record of openRecords) {
      record.clockOutTime = new Date();
      record.clockOutEpochMs = record.clockOutTime.getTime();
      record.checkoutType = "AUTO_CHECKOUT";
      // simplified calculation for pre-flight close
      const totalMins =
        (record.clockOutEpochMs - record.clockInEpochMs) / 60000;
      record.totalWorkedMinutes = totalMins;
      await record.save();
    }

    if (isMockLocation) {
      return res.status(403).json({ message: "Mock location detected" });
    }

    const activeShift = profile.shiftHistory.find(
      (s) => !s.effectiveTo || s.effectiveTo >= new Date()
    );
    if (!activeShift) {
      return res.status(400).json({ message: "No active shift found" });
    }

    const policy = await AttendancePolicyV2.findById(
      activeShift.attendancePolicyId
    );

    // Geofence verification: enforced if policy has geofence enabled, employee is not exempted, and user is not an admin/manager (roles 1,2,3)
    if (![1, 2, 3].includes(req.user.role) && policy.isGeofenceEnabled && profile.isGeofenceEnforced !== false) {
      if (!latitude || !longitude)
        return res.status(400).json({ message: "Location required" });

      // Use employee-specific zones if available, otherwise policy zones
      const geofences =
        profile.customGeofences && profile.customGeofences.length > 0
          ? profile.customGeofences
          : policy.allowedGeofences || [];

      let withinGeofence = false;
      for (const fence of geofences) {
        const dist = getDistanceFromLatLonInM(
          latitude,
          longitude,
          fence.latitude,
          fence.longitude
        );
        if (dist <= fence.radiusMeters) {
          withinGeofence = true;
          break;
        }
      }
      if (!withinGeofence) {
        return res.status(403).json({ message: "Outside geofence radius" });
      }
    }

    const logicalDate = getLogicalBusinessDate();

    // Check suspicious device
    let isSuspiciousDevice = false;
    const lastAttendance = await DailyAttendanceV2.findOne({
      userId: req.user.id,
    }).sort({ clockInTime: -1 });
    if (
      lastAttendance &&
      lastAttendance.deviceId &&
      lastAttendance.deviceId !== deviceId
    ) {
      isSuspiciousDevice = true;
    }

    const newAttendance = new DailyAttendanceV2({
      userId: req.user.id,
      userType: profile.userType,
      companyId: profile.companyId,
      branchId: profile.branchId,
      attendancePolicyId: policy._id,
      logicalBusinessDate: logicalDate,
      clockInTime: new Date(),
      clockInEpochMs: Date.now(),
      clockInLocation: (latitude || req.body.address) ? { latitude, longitude, address: req.body.address || '' } : undefined,
      deviceId,
      isSuspiciousDevice,
      status: "PRESENT",
    });

    await newAttendance.save();

    // Check Company Holiday for Comp Off (supports both CompanyHoliday and CompanyCalendar)
    let isHolidayToday = false;
    const holiday = await CompanyHoliday.findOne({
      date: logicalDate,
      companyId: profile.companyId,
    });
    if (holiday) {
      isHolidayToday = true;
    } else {
      const year = parseInt(logicalDate.split("-")[0], 10);
      const cal = await CompanyCalendar.findOne({
        $or: [{ branchId: profile.branchId }, { companyId: profile.companyId }],
        year,
      });
      if (cal && Array.isArray(cal.holidays)) {
        isHolidayToday = cal.holidays.some((h) => {
          const d = typeof h === "object" && h !== null ? h.date : String(h).split("|")[0];
          return d === logicalDate;
        });
      }
    }

    if (isHolidayToday) {
      const expires = new Date();
      expires.setDate(expires.getDate() + 90);
      await new CompOffCredit({
        userId: req.user.id,
        userType: profile.userType,
        earnedOn: new Date(),
        expiresOn: expires,
      }).save();
    }

    return res.status(201).json(newAttendance);
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ message: "Already checked in for this date" });
    }
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.checkOut = async (req, res) => {
  try {
    const record = await DailyAttendanceV2.findOne({
      userId: req.user.id,
      clockOutTime: null,
    });
    if (!record) {
      return res
        .status(404)
        .json({ message: "No open attendance record found" });
    }

    const now = new Date();
    record.clockOutTime = now;
    record.clockOutEpochMs = now.getTime();
    record.totalWorkedMinutes =
      (record.clockOutEpochMs - record.clockInEpochMs) / 60000;

    if (req.body.latitude || req.body.longitude || req.body.address) {
      record.clockOutLocation = {
        latitude: req.body.latitude,
        longitude: req.body.longitude,
        address: req.body.address || '',
      };
    }

    const policy = await AttendancePolicyV2.findById(record.attendancePolicyId);

    // Geofence verification on Check Out
    if (![1, 2, 3].includes(req.user.role) && policy.isGeofenceEnabled) {
      const profile = await EmployeeProfileV2.findOne({ userId: req.user.id });
      if (profile && profile.isGeofenceEnforced !== false) {
        if (!req.body.latitude || !req.body.longitude) {
          return res.status(400).json({ message: "Location required for checkout" });
        }

        const geofences =
          profile.customGeofences && profile.customGeofences.length > 0
            ? profile.customGeofences
            : policy.allowedGeofences || [];

        let withinGeofence = false;
        for (const fence of geofences) {
          const dist = getDistanceFromLatLonInM(
            req.body.latitude,
            req.body.longitude,
            fence.latitude,
            fence.longitude
          );
          if (dist <= fence.radiusMeters) {
            withinGeofence = true;
            break;
          }
        }
        if (!withinGeofence) {
          return res.status(403).json({ message: "Outside geofence radius for checkout" });
        }
      }
    }
    let requiredHours = 8 * 60; // default 8 hrs in mins if not set
    if (policy.type === "FLEXIBLE" && policy.requiredDailyHours) {
      requiredHours = policy.requiredDailyHours * 60;
    } else if (policy.type === "SHIFT_WISE") {
      const [startH, startM] = (policy.shiftStartTime || "09:00")
        .split(":")
        .map(Number);
      const [endH, endM] = (policy.shiftEndTime || "18:00")
        .split(":")
        .map(Number);
      requiredHours = endH * 60 + endM - (startH * 60 + startM);
      if (requiredHours < 0) requiredHours += 24 * 60; // night shift
    }

    // Determine Status
    if (record.totalWorkedMinutes >= requiredHours) {
      record.status = "PRESENT";
    } else {
      // Late calc simplified: assuming clockInTime is compared to shiftStartTime
      let lateMinutes = 0;
      if (policy.type === "SHIFT_WISE") {
        const shiftStart = new Date(record.clockInTime);
        const [startH, startM] = policy.shiftStartTime.split(":").map(Number);
        shiftStart.setHours(startH, startM, 0, 0);
        if (record.clockInTime > shiftStart) {
          lateMinutes = (record.clockInTime - shiftStart) / 60000;
        }
      }

      if (lateMinutes > policy.halfDayAfterMinutes) {
        record.status = "HALF_DAY";
      } else if (lateMinutes > policy.maxLateInMinutes) {
        record.status = "LATE";
      } else {
        // Did not work required hours and wasn't late -> HALF_DAY
        record.status = "HALF_DAY";
      }
    }

    // Overtime
    if (
      policy.isOvertimeEnabled &&
      record.totalWorkedMinutes > requiredHours + policy.otThresholdMinutes
    ) {
      record.overtimeMinutes =
        record.totalWorkedMinutes - requiredHours - policy.otThresholdMinutes;
    }

    await record.save();
    return res.status(200).json(record);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.getUserAttendance = async (req, res) => {
  try {
    const { month, year } = req.query;
    const { userId } = req.params;
    let query = { userId };

    if (month && year) {
      const parsedMonth = parseInt(month, 10);
      const parsedYear = parseInt(year, 10);
      const startDate = new Date(parsedYear, parsedMonth - 1, 1);
      const endDate = new Date(parsedYear, parsedMonth, 0, 23, 59, 59);

      // Auto-sync legacy records for this user and range so they show up immediately
      try {
        const { syncLegacyAttendanceRangeForUser } = require('../../utils/v2/legacyAttendanceSyncHelper');
        await syncLegacyAttendanceRangeForUser(userId, startDate, endDate);
      } catch (e) {
        // Continue even if legacy sync encounters an issue
      }

      const monthPrefix = `${parsedYear}-${String(parsedMonth).padStart(2, '0')}`;
      query = {
        userId,
        $or: [
          { clockInTime: { $gte: startDate, $lte: endDate } },
          { logicalBusinessDate: { $regex: `^${monthPrefix}` } },
        ],
      };
    }

    const records = await DailyAttendanceV2.find(query).sort({
      logicalBusinessDate: -1,
      clockInTime: -1,
    });
    return res.status(200).json(records);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/attendancePolicyController.js`
```js
const AttendancePolicyV2 = require('../../models/v2/AttendancePolicyV2');
const Company = require('../../models/Company');
const Branch = require('../../models/Branch');

exports.createPolicy = async (req, res) => {
  try {
    const { type, requiredDailyHours, shiftStartTime, shiftEndTime } = req.body;
    
    if (type === 'FLEXIBLE' && !requiredDailyHours) {
      return res.status(400).json({ message: 'requiredDailyHours is required for FLEXIBLE type' });
    }
    if (type === 'SHIFT_WISE' && (!shiftStartTime || !shiftEndTime)) {
      return res.status(400).json({ message: 'shiftStartTime and shiftEndTime are required for SHIFT_WISE type' });
    }
    
    const policyData = { ...req.body };
    if (!policyData.companyId && req.user) {
      policyData.companyId = req.user.companyId || (req.user.roleNum === 2 ? req.user.id : null);
    }
    if (!policyData.branchId && req.user && req.user.branchId) {
      policyData.branchId = req.user.branchId;
    }
    if (!policyData.companyId && policyData.branchId) {
      const branchDoc = await Branch.findById(policyData.branchId).select('companyId');
      if (branchDoc && branchDoc.companyId) policyData.companyId = branchDoc.companyId;
    }

    const policy = new AttendancePolicyV2(policyData);
    await policy.save();

    const populated = await AttendancePolicyV2.findById(policy._id)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName');

    return res.status(201).json(populated || policy);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Attendance Policy with this name already exists' });
    }
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getPolicies = async (req, res) => {
  try {
    const query = { isActive: { $ne: false } };
    const { companyId, branchId } = req.query;

    const role = req.user?.roleNum || req.user?.role;

    if (companyId && companyId !== 'All') {
      query.companyId = companyId;
    } else if ([2, '2', 'company'].includes(role)) {
      query.companyId = req.user.companyId || req.user.id;
    }

    if (branchId && branchId !== 'All') {
      query.branchId = branchId;
    } else if ([3, '3', 'branch'].includes(role)) {
      if (req.user.branchId) query.branchId = req.user.branchId;
    }

    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 100;
    const policies = await AttendancePolicyV2.find(query)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName')
      .limit(limit)
      .sort({ createdAt: -1 });

    return res.status(200).json(policies);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getPolicyById = async (req, res) => {
  try {
    const policy = await AttendancePolicyV2.findById(req.params.id)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName');
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    return res.status(200).json(policy);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updatePolicy = async (req, res) => {
  try {
    if (!req.body.companyId && req.body.branchId) {
      const branchDoc = await Branch.findById(req.body.branchId).select('companyId');
      if (branchDoc && branchDoc.companyId) req.body.companyId = branchDoc.companyId;
    }
    const policy = await AttendancePolicyV2.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true })
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName');
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    return res.status(200).json(policy);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Attendance Policy with this name and branch already exists' });
    }
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.deletePolicy = async (req, res) => {
  try {
    const policy = await AttendancePolicyV2.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    return res.status(200).json({ message: 'Policy soft-deleted successfully', policy });
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/attendanceTrackerController.js`
```js
const MonthlyAttendanceTrackV2 = require('../../models/v2/MonthlyAttendanceTrackV2');
const DailyAttendanceV2 = require('../../models/v2/DailyAttendanceV2');
const EmployeeProfileV2 = require('../../models/v2/EmployeeProfileV2');
const AttendancePolicyV2 = require('../../models/v2/AttendancePolicyV2');
const AuditLog = require('../../models/v2/AuditLog');
const Salesman = require('../../models/Salesman');
const Supervisor = require('../../models/Supervisor');
const { getWorkingDaysForMonth } = require('../../utils/v2/attendanceUtils');
const { syncLegacyAttendanceRangeForUser } = require('../../utils/v2/legacyAttendanceSyncHelper');
const moment = require('moment-timezone');

const calculateTrackerForUser = async ({ userId, month, year }) => {
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59);

  // ðŸ”— Sync any legacy attendance marks for this user & month into DailyAttendanceV2
  await syncLegacyAttendanceRangeForUser(userId, startDate, endDate);

  const openRecord = await DailyAttendanceV2.findOne({
    userId,
    clockInTime: { $gte: startDate, $lte: endDate },
    clockOutTime: null,
  });

  if (openRecord) {
    const todayStr = moment().tz('Asia/Kolkata').format('YYYY-MM-DD');
    if (openRecord.logicalBusinessDate && openRecord.logicalBusinessDate < todayStr) {
      // Auto-close past forgotten open record using their policy hours instead of hardcoded 8 hours
      let shiftMins = 8 * 60;
      try {
        const pol = await AttendancePolicyV2.findById(openRecord.attendancePolicyId);
        if (pol && pol.type === 'SHIFT_WISE' && pol.shiftStartTime && pol.shiftEndTime) {
           const [sH, sM] = pol.shiftStartTime.split(':').map(Number);
           const [eH, eM] = pol.shiftEndTime.split(':').map(Number);
           let diff = (eH * 60 + eM) - (sH * 60 + sM);
           if (diff < 0) diff += 24 * 60;
           shiftMins = diff;
        } else if (pol && pol.type === 'FLEXIBLE' && pol.requiredDailyHours) {
           shiftMins = pol.requiredDailyHours * 60;
        }
      } catch (e) {}

      openRecord.clockOutTime = new Date(openRecord.clockInEpochMs + shiftMins * 60000);
      openRecord.clockOutEpochMs = openRecord.clockOutTime.getTime();
      openRecord.totalWorkedMinutes = shiftMins;
      openRecord.checkoutType = 'AUTO_CHECKOUT';
      openRecord.status = 'HALF_DAY'; // Penalty for forgetting to checkout
      await openRecord.save();
    } else {
      throw new Error(`Cannot generate tracker: Employee is currently clocked in for ${openRecord.logicalBusinessDate || 'today'}. Please check out first.`);
    }
  }

  const profile = await EmployeeProfileV2.findOne({ userId });
  if (!profile) throw new Error('Employee profile not found in HRMS V2');

  let activePolicyId = null;
  if (profile.shiftHistory && profile.shiftHistory.length > 0) {
    const activeShift = profile.shiftHistory.find(
      (s) => s.effectiveFrom <= endDate && (!s.effectiveTo || s.effectiveTo >= startDate)
    );
    if (activeShift) activePolicyId = activeShift.attendancePolicyId;
  }
  if (!activePolicyId) {
    activePolicyId = profile.currentAttendancePolicyId;
  }
  if (!activePolicyId) {
    const defaultPol = await AttendancePolicyV2.findOne({
      $or: [{ branchId: profile.branchId }, { companyId: profile.companyId }],
    });
    if (defaultPol) activePolicyId = defaultPol._id;
  }
  if (!activePolicyId) throw new Error('No active attendance policy assigned for this month');

  const policy = await AttendancePolicyV2.findById(activePolicyId);
  if (!policy) throw new Error('Attendance policy not found');

  const calendarMath = await getWorkingDaysForMonth(profile.branchId, month, year, policy, profile.companyId);

  let totalWorkingDays = calendarMath.totalWorkingDays;
  let totalCalendarDays = calendarMath.totalCalendarDays;

  if (profile.employmentStatus === 'TERMINATED' && profile.terminationDate) {
    const termDate = new Date(profile.terminationDate);
    if (termDate.getMonth() + 1 === month && termDate.getFullYear() === year) {
      totalCalendarDays = termDate.getDate();
    }
  }

  const records = await DailyAttendanceV2.find({
    userId,
    clockInTime: { $gte: startDate, $lte: endDate },
  });

  let totalPresentDays = 0,
    totalAbsentDays = 0,
    totalHalfDays = 0,
    totalLateDays = 0;
  let totalOvertimeMinutes = 0,
    totalWorkedMinutes = 0;
  const leaveCounts = {};

  records.forEach((r) => {
    let currentStatus = r.status;
    
    // Dynamic Late Check based strictly on V2 Policy (ignores DB string bugs)
    if (currentStatus === 'PRESENT' && policy.lateArrivalPolicy?.isEnabled && policy.shiftStartTime && r.clockInTime) {
      const clockInIST = moment(r.clockInTime).tz('Asia/Kolkata');
      const shiftStartTimeIST = moment.tz(
        `${clockInIST.format('YYYY-MM-DD')} ${policy.shiftStartTime}`,
        'YYYY-MM-DD HH:mm',
        'Asia/Kolkata'
      );
      const maxLateMins = policy.maxLateInMinutes || 0;
      
      const lateMinutes = clockInIST.diff(shiftStartTimeIST, 'minutes');
      if (lateMinutes > maxLateMins) {
        currentStatus = 'LATE';
      }
    }

    if (currentStatus === 'PRESENT') totalPresentDays++;
    else if (currentStatus === 'ABSENT') totalAbsentDays++;
    else if (currentStatus === 'HALF_DAY') totalHalfDays++;
    else if (currentStatus === 'LATE') {
      totalLateDays++;
      totalPresentDays++;
    } else if (currentStatus === 'ON_LEAVE' && r.leaveApprovalStatus === 'APPROVED') {
      leaveCounts[r.leaveType] = (leaveCounts[r.leaveType] || 0) + 1;
    }

    totalWorkedMinutes += r.totalWorkedMinutes || 0;
    totalOvertimeMinutes += r.overtimeMinutes || 0;
  });

  const leavesTaken = [];
  let totalLWPDays = 0;

  for (const [lType, count] of Object.entries(leaveCounts)) {
    const policyLeave = policy.leaveTypes.find((lt) => lt.type === lType);
    const quota = policyLeave ? policyLeave.count : 0;

    if (count <= quota) {
      leavesTaken.push({ type: lType, count, withinQuota: true });
    } else {
      leavesTaken.push({ type: lType, count: quota, withinQuota: true });
      leavesTaken.push({ type: lType, count: count - quota, withinQuota: false });
      totalLWPDays += count - quota;
    }
  }

  const attendancePercentage =
    totalWorkingDays > 0 ? Math.round((totalPresentDays / totalWorkingDays) * 100) : 0;

  const maafDays = policy.lateArrivalPolicy?.freeLateDaysPerMonth || policy.monthlyLateMaafDays || 0;
  const penalizedLateDays = Math.max(0, totalLateDays - maafDays);

  let tracker = await MonthlyAttendanceTrackV2.findOne({ userId, month, year });
  if (tracker && tracker.status !== 'DRAFT') {
    throw new Error(`Cannot recalculate attendance. The tracker for ${month}/${year} is currently ${tracker.status}.`);
  }

  if (tracker) {
    tracker.totalCalendarDays = totalCalendarDays;
    tracker.totalWorkingDays = totalWorkingDays;
    tracker.totalPresentDays = totalPresentDays;
    tracker.totalAbsentDays = totalAbsentDays;
    tracker.totalHalfDays = totalHalfDays;
    tracker.totalLateDays = totalLateDays;
    tracker.penalizedLateDays = penalizedLateDays;
    tracker.totalWeeklyOffs = calendarMath.totalWeeklyOffs;
    tracker.totalHolidays = calendarMath.totalHolidays;
    tracker.totalOvertimeMinutes = totalOvertimeMinutes;
    tracker.totalWorkedMinutes = totalWorkedMinutes;
    tracker.leavesTaken = leavesTaken;
    tracker.totalLWPDays = totalLWPDays;
    tracker.attendancePolicySnapshot = policy.toObject();
    tracker.attendancePercentage = attendancePercentage;
    await tracker.save();
  } else {
    tracker = new MonthlyAttendanceTrackV2({
      userId,
      userType: profile.userType,
      companyId: profile.companyId,
      branchId: profile.branchId,
      month,
      year,
      totalCalendarDays,
      totalWorkingDays,
      totalPresentDays,
      totalAbsentDays,
      totalHalfDays,
      totalLateDays,
      penalizedLateDays,
      totalWeeklyOffs: calendarMath.totalWeeklyOffs,
      totalHolidays: calendarMath.totalHolidays,
      totalOvertimeMinutes,
      totalWorkedMinutes,
      leavesTaken,
      totalLWPDays,
      attendancePolicySnapshot: policy.toObject(),
      attendancePercentage,
      status: 'DRAFT',
    });
    await tracker.save();
  }

  return tracker;
};

exports.generateTracker = async (req, res) => {
  try {
    const { userId, userIds, month, year } = req.body;
    const targetUserIds =
      Array.isArray(userIds) && userIds.length > 0 ? userIds : userId ? [userId] : [];

    if (targetUserIds.length === 0) {
      return res.status(400).json({ message: 'Employee user ID(s) required' });
    }

    const results = [];
    const errors = [];

    for (const uId of targetUserIds) {
      try {
        const tr = await calculateTrackerForUser({
          userId: uId,
          month: parseInt(month, 10),
          year: parseInt(year, 10),
        });
        results.push(tr);
      } catch (err) {
        errors.push({ userId: uId, message: err.message });
      }
    }

    if (results.length === 0 && errors.length > 0) {
      return res.status(400).json({ message: errors[0].message, errors });
    }

    return res.status(201).json(
      results.length === 1 && !userIds
        ? results[0]
        : { success: true, count: results.length, data: results, errors }
    );
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getTracker = async (req, res) => {
  try {
    const { month, year } = req.query;
    const query = { userId: req.params.userId };
    if (month) query.month = parseInt(month, 10);
    if (year) query.year = parseInt(year, 10);

    const tracker = await MonthlyAttendanceTrackV2.findOne(query);
    if (!tracker) return res.status(404).json({ message: 'Tracker not found' });
    return res.status(200).json(tracker);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updateTracker = async (req, res) => {
  try {
    const { reason, ...updates } = req.body;
    if (!reason) return res.status(400).json({ message: 'Reason is required for auditing' });

    const tracker = await MonthlyAttendanceTrackV2.findById(req.params.id);
    if (!tracker) return res.status(404).json({ message: 'Tracker not found' });

    // Create Audit Log
    const auditLog = new AuditLog({
      action: 'ATTENDANCE_EDIT',
      performedBy: req.user.id,
      performedByRole: req.user.role,
      targetCollection: 'MonthlyAttendanceTrackV2',
      targetDocumentId: tracker._id,
      changes: {
        field: 'Multiple fields',
        oldValue: 'Previous tracker state',
        newValue: 'New updates applied',
      },
      reason,
      ipAddress: req.ip,
    });
    await auditLog.save();

    Object.assign(tracker, updates);

    if (tracker.attendancePolicySnapshot) {
      const maafDays = tracker.attendancePolicySnapshot.lateArrivalPolicy?.freeLateDaysPerMonth || tracker.attendancePolicySnapshot.monthlyLateMaafDays || 0;
      tracker.penalizedLateDays = Math.max(0, tracker.totalLateDays - maafDays);
    } else {
      tracker.penalizedLateDays = tracker.totalLateDays;
    }

    await tracker.save();

    return res.status(200).json(tracker);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.approveTracker = async (req, res) => {
  try {
    const tracker = await MonthlyAttendanceTrackV2.findById(req.params.id);
    if (!tracker) return res.status(404).json({ message: 'Tracker not found' });

    const transitions = {
      DRAFT: 'FINALIZED',
      FINALIZED: 'LOCKED',
    };

    const nextStatus = transitions[tracker.status];
    if (!nextStatus) {
      return res.status(400).json({ message: `Cannot transition from ${tracker.status}. Tracker is already ${tracker.status}.` });
    }

    tracker.status = nextStatus;
    await tracker.save();

    return res.status(200).json(tracker);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getAllTrackers = async (req, res) => {
  try {
    const { month, year, status, companyId, branchId, userId } = req.query;
    const query = {};
    if (month) query.month = parseInt(month, 10);
    if (year) query.year = parseInt(year, 10);
    if (userId) query.userId = userId;
    if (status && status !== 'ALL') query.status = status;

    const role = req.user?.role;
    if (companyId && companyId !== 'All') {
      query.companyId = companyId;
    } else if (['company', 2, '2'].includes(role)) {
      query.companyId = req.user.companyId || req.user.id;
    }

    if (branchId && branchId !== 'All') {
      query.branchId = branchId;
    } else if (['branch', 3, '3'].includes(role)) {
      query.branchId = req.user.branchId || req.user.id;
    }

    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 200;
    const rawTrackers = await MonthlyAttendanceTrackV2.find(query)
      .limit(limit)
      .sort({ createdAt: -1 })
      .lean();

    for (const tr of rawTrackers) {
      if (tr.userType === 'salesman') {
        const u = await Salesman.findById(tr.userId).select('salesmanName username');
        if (u) tr.employeeName = u.salesmanName || u.username;
      } else if (tr.userType === 'supervisor') {
        const u = await Supervisor.findById(tr.userId).select('supervisorName name username');
        if (u) tr.employeeName = u.supervisorName || u.name || u.username;
      }
    }

    return res.status(200).json(rawTrackers);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.calculateTrackerForUser = calculateTrackerForUser;

```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/compOffController.js`
```js
const CompOffCredit = require('../../models/v2/CompOffCredit');

exports.getUserCompOffs = async (req, res) => {
  try {
    const credits = await CompOffCredit.find({ 
        userId: req.params.userId, 
        used: false, 
        expiresOn: { $gte: new Date() } 
    });
    return res.status(200).json(credits);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/employeeProfileController.js`
```js
const EmployeeProfileV2 = require("../../models/v2/EmployeeProfileV2");
const AttendancePolicyV2 = require("../../models/v2/AttendancePolicyV2");
const SalaryStructurePolicyV2 = require("../../models/v2/SalaryStructurePolicyV2");
const EmployeeSector = require("../../models/v2/EmployeeSector");
const TokenBlacklist = require("../../models/v2/TokenBlacklist");
const Company = require("../../models/Company");
const Branch = require("../../models/Branch");
const Salesman = require("../../models/Salesman");
const Supervisor = require("../../models/Supervisor");

exports.getEmployeeProfiles = async (req, res) => {
  try {
    const rawRole = req.user.roleNum || req.user.role;
    const isSuperAdmin = ["spradmin", "admin", "superadmin", 1, "1"].includes(rawRole);
    const isCompany = ["company", 2, "2"].includes(rawRole);
    const isBranch = ["branch", 3, "3"].includes(rawRole);
    const isSupervisor = ["supervisor", 4, "4"].includes(rawRole);

    const query = {};

    // Scoping based on role & query params
    if (isSupervisor) {
      query.supervisorId = req.user.id;
    } else if (isBranch) {
      const bId = req.user.branchId || req.user.id;
      if (bId) query.branchId = bId;
    } else if (isCompany) {
      const cId = req.user.companyId || req.user.id;
      if (cId) query.companyId = cId;
    }

    if (isSuperAdmin && req.query.companyId && req.query.companyId !== 'ALL') {
      query.companyId = req.query.companyId;
    }

    if ((isSuperAdmin || isCompany) && req.query.branchId && req.query.branchId !== 'ALL') {
      query.branchId = req.query.branchId;
    }

    if (req.query.employeeSectorId && req.query.employeeSectorId !== 'ALL') {
      if (req.query.employeeSectorId === 'UNASSIGNED') {
        query.employeeSectorId = null;
      } else {
        query.employeeSectorId = req.query.employeeSectorId;
      }
    }

    if (req.query.attendancePolicyId && req.query.attendancePolicyId !== 'ALL') {
      query.currentAttendancePolicyId = req.query.attendancePolicyId;
    }

    const limit = req.query.limit !== undefined ? parseInt(req.query.limit, 10) : 1000;
    let queryExec = EmployeeProfileV2.find(query)
      .populate(
        "currentAttendancePolicyId",
        "name type requiredDailyHours shiftStartTime shiftEndTime isGeofenceEnabled allowedGeofences"
      )
      .populate(
        "currentSalaryPolicyId",
        "policyName basicPercentageOfCTC hraPercentageOfBasic"
      )
      .populate(
        "employeeSectorId",
        "name slug color description isActive branchId"
      )
      .populate("companyId", "companyName")
      .populate("branchId", "branchName");

    if (limit > 0) {
      queryExec = queryExec.limit(limit);
    }

    const profiles = await queryExec.lean();

    for (const p of profiles) {
      if (p.userType === "salesman") {
        const u = await Salesman.findById(p.userId)
          .select("salesmanName username salesmanEmail salesmanPhone branchId companyId supervisorId employeeSectorId")
          .populate("branchId", "branchName")
          .populate("supervisorId", "supervisorName name username");
        if (u) {
          p.userName = u.salesmanName || u.username;
          p.userEmail = u.salesmanEmail;
          p.userPhone = u.salesmanPhone;
          if (!p.branchId && u.branchId) p.branchId = u.branchId;
          p.branchName = p.branchId?.branchName || u.branchId?.branchName || "";
          p.supervisorName =
            u.supervisorId?.supervisorName ||
            u.supervisorId?.name ||
            (u.supervisorId?.username ? `@${u.supervisorId.username}` : "");
          p.supervisorId = u.supervisorId?._id || u.supervisorId || p.supervisorId;
        }
      } else if (p.userType === "supervisor") {
        const u = await Supervisor.findById(p.userId)
          .select("name username email phone supervisorName branchId companyId employeeSectorId")
          .populate("branchId", "branchName");
        if (u) {
          p.userName = u.supervisorName || u.name || u.username;
          p.userEmail = u.email;
          p.userPhone = u.phone;
          if (!p.branchId && u.branchId) p.branchId = u.branchId;
          p.branchName = p.branchId?.branchName || u.branchId?.branchName || "";
          p.supervisorName = "Self (Supervisor)";
        }
      }
    }

    return res.status(200).json(profiles);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.getEmployeeProfileById = async (req, res) => {
  try {
    const profile = await EmployeeProfileV2.findOne({
      userId: req.params.userId,
    })
      .populate("currentAttendancePolicyId")
      .populate("currentSalaryPolicyId")
      .populate("employeeSectorId", "name slug color description isActive");
    if (!profile) return res.status(404).json({ message: "Profile not found" });
    return res.status(200).json(profile);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.assignEmployee = async (req, res) => {
  try {
    const {
      userId,
      userIds,
      userType = "salesman",
      currentSalaryCTC,
      currentAttendancePolicyId,
      currentSalaryPolicyId,
      joiningDate,
    } = req.body;

    let companyId =
      req.body.companyId || (req.user && (req.user.companyId || req.user.id));
    let branchId = req.body.branchId || (req.user && req.user.branchId);
    let supervisorId =
      req.body.supervisorId || (req.user && req.user.supervisorId);

    const targetUserIds =
      Array.isArray(userIds) && userIds.length > 0
        ? userIds
        : userId
          ? [userId]
          : [];

    if (targetUserIds.length === 0) {
      return res.status(400).json({ message: "No employee(s) selected" });
    }

    const assignedProfiles = [];

    for (const uId of targetUserIds) {
      let profile = await EmployeeProfileV2.findOne({ userId: uId, userType });

      if (profile) {
        // Update active policies if changed
        if (
          currentSalaryPolicyId &&
          String(profile.currentSalaryPolicyId) !==
            String(currentSalaryPolicyId)
        ) {
          const activeSalaryIndex = profile.salaryHistory.findIndex(
            (s) => s.effectiveTo === null
          );
          if (activeSalaryIndex !== -1) {
            profile.salaryHistory[activeSalaryIndex].effectiveTo = new Date();
          }
          profile.currentSalaryCTC =
            currentSalaryCTC ?? profile.currentSalaryCTC;
          profile.currentSalaryPolicyId = currentSalaryPolicyId;
          profile.salaryHistory.push({
            baseSalaryCTC: currentSalaryCTC ?? profile.currentSalaryCTC,
            salaryPolicyId: currentSalaryPolicyId,
            effectiveFrom: new Date(),
            effectiveTo: null,
            changedBy: req.user.id,
            reason: "Policy assignment update",
          });
        } else if (currentSalaryCTC !== undefined) {
          profile.currentSalaryCTC = currentSalaryCTC;
        }

        if (
          currentAttendancePolicyId &&
          String(profile.currentAttendancePolicyId) !==
            String(currentAttendancePolicyId)
        ) {
          const activeShiftIndex = profile.shiftHistory.findIndex(
            (s) => s.effectiveTo === null
          );
          if (activeShiftIndex !== -1) {
            profile.shiftHistory[activeShiftIndex].effectiveTo = new Date();
          }
          profile.currentAttendancePolicyId = currentAttendancePolicyId;
          profile.shiftHistory.push({
            attendancePolicyId: currentAttendancePolicyId,
            effectiveFrom: new Date(),
            effectiveTo: null,
            changedBy: req.user.id,
          });
        }

        if (companyId) profile.companyId = companyId;
        if (branchId) profile.branchId = branchId;
        if (supervisorId) profile.supervisorId = supervisorId;
        if (joiningDate) profile.joiningDate = joiningDate;

        if (req.body.employeeSectorId !== undefined) {
          profile.employeeSectorId = req.body.employeeSectorId || null;
          if (userType === "salesman") {
            await Salesman.findByIdAndUpdate(uId, {
              employeeSectorId: profile.employeeSectorId,
            });
          } else if (userType === "supervisor") {
            await Supervisor.findByIdAndUpdate(uId, {
              employeeSectorId: profile.employeeSectorId,
            });
          }
        }
        if (req.body.isGeofenceEnforced !== undefined) {
          profile.isGeofenceEnforced = Boolean(req.body.isGeofenceEnforced);
        }
        if (req.body.customGeofences !== undefined) {
          profile.customGeofences = req.body.customGeofences;
        }

        await profile.save();
        assignedProfiles.push(profile);
      } else {
        const newProfile = new EmployeeProfileV2({
          userId: uId,
          userType,
          companyId,
          branchId,
          supervisorId,
          employeeSectorId: req.body.employeeSectorId || null,
          isGeofenceEnforced:
            req.body.isGeofenceEnforced !== undefined
              ? Boolean(req.body.isGeofenceEnforced)
              : true,
          customGeofences: req.body.customGeofences || [],
          currentSalaryCTC,
          currentAttendancePolicyId,
          currentSalaryPolicyId,
          joiningDate: joiningDate || new Date(),
          salaryHistory: [
            {
              baseSalaryCTC: currentSalaryCTC,
              salaryPolicyId: currentSalaryPolicyId,
              effectiveFrom: new Date(),
              changedBy: req.user.id,
              reason: "Initial assignment",
            },
          ],
          shiftHistory: [
            {
              attendancePolicyId: currentAttendancePolicyId,
              effectiveFrom: new Date(),
              changedBy: req.user.id,
            },
          ],
        });

        await newProfile.save();

        if (req.body.employeeSectorId) {
          if (userType === "salesman") {
            await Salesman.findByIdAndUpdate(uId, {
              employeeSectorId: req.body.employeeSectorId,
            });
          } else if (userType === "supervisor") {
            await Supervisor.findByIdAndUpdate(uId, {
              employeeSectorId: req.body.employeeSectorId,
            });
          }
        }

        assignedProfiles.push(newProfile);
      }
    }

    return res
      .status(201)
      .json(
        assignedProfiles.length === 1 ? assignedProfiles[0] : assignedProfiles
      );
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ message: "Profile for this user already exists" });
    }
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.updateSalary = async (req, res) => {
  try {
    const { newSalaryCTC, newSalaryPolicyId, reason } = req.body;
    const profile = await EmployeeProfileV2.findOne({
      userId: req.params.userId,
    });
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    const activeSalaryIndex = profile.salaryHistory.findIndex(
      (s) => s.effectiveTo === null
    );
    if (activeSalaryIndex !== -1) {
      profile.salaryHistory[activeSalaryIndex].effectiveTo = new Date();
    }

    profile.currentSalaryCTC = newSalaryCTC;
    profile.currentSalaryPolicyId = newSalaryPolicyId;
    profile.salaryHistory.push({
      baseSalaryCTC: newSalaryCTC,
      salaryPolicyId: newSalaryPolicyId,
      effectiveFrom: new Date(),
      effectiveTo: null,
      changedBy: req.user.id,
      reason,
    });

    await profile.save();
    return res.status(200).json(profile);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.updateShift = async (req, res) => {
  try {
    const { newAttendancePolicyId, effectiveFrom } = req.body;
    if (!newAttendancePolicyId) {
      return res.status(400).json({ message: "newAttendancePolicyId is required" });
    }

    const profile = await EmployeeProfileV2.findOne({
      userId: req.params.userId,
    });
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    const effDate = effectiveFrom ? new Date(effectiveFrom) : new Date();

    const activeShiftIndex = profile.shiftHistory.findIndex(
      (s) => s.effectiveTo === null
    );
    if (activeShiftIndex !== -1) {
      profile.shiftHistory[activeShiftIndex].effectiveTo = effDate;
    }

    profile.currentAttendancePolicyId = newAttendancePolicyId;
    profile.shiftHistory.push({
      attendancePolicyId: newAttendancePolicyId,
      effectiveFrom: effDate,
      effectiveTo: null,
      changedBy: req.user ? (req.user.id || req.user._id) : null,
    });

    await profile.save();

    const populated = await EmployeeProfileV2.findById(profile._id)
      .populate("currentAttendancePolicyId")
      .populate("currentSalaryPolicyId")
      .populate("employeeSectorId", "name slug color description isActive branchId")
      .lean();

    return res.status(200).json(populated || profile);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.terminateEmployee = async (req, res) => {
  try {
    const profile = await EmployeeProfileV2.findOne({
      userId: req.params.userId,
    });
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    profile.employmentStatus = "TERMINATED";
    profile.terminationDate = new Date();
    await profile.save();

    const token = req.body.tokenToBlacklist;
    if (token) {
      const blacklistEntry = new TokenBlacklist({
        token,
        userId: req.params.userId,
      });
      await blacklistEntry.save();
    }

    return res
      .status(200)
      .json({ message: "Employee terminated successfully", profile });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

// 1. Update single employee sector
exports.updateSector = async (req, res) => {
  try {
    const { employeeSectorId } = req.body;
    const profile = await EmployeeProfileV2.findOne({
      userId: req.params.userId,
    });
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    profile.employeeSectorId = employeeSectorId || null;
    await profile.save();

    if (profile.userType === "salesman") {
      await Salesman.findByIdAndUpdate(profile.userId, {
        employeeSectorId: profile.employeeSectorId,
      });
    } else if (profile.userType === "supervisor") {
      await Supervisor.findByIdAndUpdate(profile.userId, {
        employeeSectorId: profile.employeeSectorId,
      });
    }

    const populated = await EmployeeProfileV2.findById(profile._id)
      .populate("employeeSectorId", "name slug color description isActive")
      .populate("currentAttendancePolicyId")
      .populate("currentSalaryPolicyId");

    return res.status(200).json(populated || profile);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

// 2. Toggle per-employee geofence enforcement
exports.updateGeofenceToggle = async (req, res) => {
  try {
    const { isGeofenceEnforced } = req.body;
    const profile = await EmployeeProfileV2.findOne({
      userId: req.params.userId,
    });
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    profile.isGeofenceEnforced = Boolean(isGeofenceEnforced);
    await profile.save();

    return res.status(200).json({
      message: `Geofence enforcement ${
        profile.isGeofenceEnforced ? "enabled" : "disabled"
      } successfully`,
      isGeofenceEnforced: profile.isGeofenceEnforced,
      userId: profile.userId,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

// 3. Update employee custom geofence zones
exports.updateCustomGeofences = async (req, res) => {
  try {
    const { customGeofences, isGeofenceEnforced } = req.body;
    const profile = await EmployeeProfileV2.findOne({
      userId: req.params.userId,
    });
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    if (Array.isArray(customGeofences)) {
      profile.customGeofences = customGeofences;
    }
    if (isGeofenceEnforced !== undefined) {
      profile.isGeofenceEnforced = Boolean(isGeofenceEnforced);
    }

    await profile.save();
    return res.status(200).json({
      message: "Custom geofences updated successfully",
      customGeofences: profile.customGeofences,
      isGeofenceEnforced: profile.isGeofenceEnforced,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

// 4. Bulk shift / attendance policy change
exports.bulkShiftChange = async (req, res) => {
  try {
    const { userIds, newAttendancePolicyId, effectiveFrom } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: "No userIds provided" });
    }
    if (!newAttendancePolicyId) {
      return res
        .status(400)
        .json({ message: "newAttendancePolicyId is required" });
    }

    const policy = await AttendancePolicyV2.findById(newAttendancePolicyId);
    if (!policy) {
      return res.status(404).json({ message: "Attendance policy not found" });
    }

    let updated = 0;
    let failed = 0;
    const details = [];
    const effDate = effectiveFrom ? new Date(effectiveFrom) : new Date();

    for (const userId of userIds) {
      try {
        const profile = await EmployeeProfileV2.findOne({ userId });
        if (!profile) {
          failed++;
          details.push({
            userId,
            status: "failed",
            reason: "Profile not found",
          });
          continue;
        }

        const activeShiftIndex = profile.shiftHistory.findIndex(
          (s) => s.effectiveTo === null
        );
        if (activeShiftIndex !== -1) {
          profile.shiftHistory[activeShiftIndex].effectiveTo = effDate;
        }

        profile.currentAttendancePolicyId = newAttendancePolicyId;
        profile.shiftHistory.push({
          attendancePolicyId: newAttendancePolicyId,
          effectiveFrom: effDate,
          effectiveTo: null,
          changedBy: req.user ? req.user.id : null,
        });

        await profile.save();
        updated++;
        details.push({ userId, status: "success" });
      } catch (err) {
        failed++;
        details.push({ userId, status: "failed", reason: err.message });
      }
    }

    return res.status(200).json({
      message: `Shift changed for ${updated} employees (${failed} failed)`,
      updated,
      failed,
      details,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

// 5. Bulk salary policy / CTC change
exports.bulkSalaryChange = async (req, res) => {
  try {
    const { userIds, newSalaryPolicyId, newSalaryCTC, reason } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: "No userIds provided" });
    }
    if (!newSalaryPolicyId) {
      return res.status(400).json({ message: "newSalaryPolicyId is required" });
    }

    const policy = await SalaryStructurePolicyV2.findById(newSalaryPolicyId);
    if (!policy) {
      return res.status(404).json({ message: "Salary policy not found" });
    }

    let updated = 0;
    let failed = 0;
    const details = [];
    const now = new Date();

    for (const userId of userIds) {
      try {
        const profile = await EmployeeProfileV2.findOne({ userId });
        if (!profile) {
          failed++;
          details.push({
            userId,
            status: "failed",
            reason: "Profile not found",
          });
          continue;
        }

        const activeSalaryIndex = profile.salaryHistory.findIndex(
          (s) => s.effectiveTo === null
        );
        if (activeSalaryIndex !== -1) {
          profile.salaryHistory[activeSalaryIndex].effectiveTo = now;
        }

        const salaryCTC =
          newSalaryCTC !== undefined && newSalaryCTC !== null && newSalaryCTC !== ""
            ? parseFloat(newSalaryCTC)
            : profile.currentSalaryCTC;

        profile.currentSalaryCTC = salaryCTC;
        profile.currentSalaryPolicyId = newSalaryPolicyId;

        profile.salaryHistory.push({
          baseSalaryCTC: salaryCTC,
          salaryPolicyId: newSalaryPolicyId,
          effectiveFrom: now,
          effectiveTo: null,
          changedBy: req.user ? req.user.id : null,
          reason: reason || "Bulk salary revision",
        });

        await profile.save();
        updated++;
        details.push({ userId, status: "success" });
      } catch (err) {
        failed++;
        details.push({ userId, status: "failed", reason: err.message });
      }
    }

    return res.status(200).json({
      message: `Salary policy updated for ${updated} employees (${failed} failed)`,
      updated,
      failed,
      details,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

// 6. Bulk employee sector change
exports.bulkSectorChange = async (req, res) => {
  try {
    const { userIds, employeeSectorId } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: "No userIds provided" });
    }

    const sectorId = employeeSectorId || null;

    let updated = 0;
    let failed = 0;
    const details = [];

    for (const userId of userIds) {
      try {
        const profile = await EmployeeProfileV2.findOne({ userId });
        if (!profile) {
          failed++;
          details.push({
            userId,
            status: "failed",
            reason: "Profile not found",
          });
          continue;
        }

        profile.employeeSectorId = sectorId;
        await profile.save();

        if (profile.userType === "salesman") {
          await Salesman.findByIdAndUpdate(userId, {
            employeeSectorId: sectorId,
          });
        } else if (profile.userType === "supervisor") {
          await Supervisor.findByIdAndUpdate(userId, {
            employeeSectorId: sectorId,
          });
        }

        updated++;
        details.push({ userId, status: "success" });
      } catch (err) {
        failed++;
        details.push({ userId, status: "failed", reason: err.message });
      }
    }

    return res.status(200).json({
      message: `Sector updated for ${updated} employees (${failed} failed)`,
      updated,
      failed,
      details,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

// 7. Bulk geofence toggle & custom zones
exports.bulkGeofenceToggle = async (req, res) => {
  try {
    const { userIds, isGeofenceEnforced, customGeofences } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: "No userIds provided" });
    }

    let updated = 0;
    let failed = 0;
    const details = [];

    for (const userId of userIds) {
      try {
        const profile = await EmployeeProfileV2.findOne({ userId });
        if (!profile) {
          failed++;
          details.push({
            userId,
            status: "failed",
            reason: "Profile not found",
          });
          continue;
        }

        if (isGeofenceEnforced !== undefined) {
          profile.isGeofenceEnforced = Boolean(isGeofenceEnforced);
        }
        if (Array.isArray(customGeofences)) {
          profile.customGeofences = customGeofences;
        }

        await profile.save();
        updated++;
        details.push({ userId, status: "success" });
      } catch (err) {
        failed++;
        details.push({ userId, status: "failed", reason: err.message });
      }
    }

    return res.status(200).json({
      message: `Geofence updated for ${updated} employees (${failed} failed)`,
      updated,
      failed,
      details,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.deleteEmployeeProfile = async (req, res) => {
  try {
    const rawRole = req.user ? req.user.roleNum || req.user.role : 0;
    const isSuperAdmin = ["spradmin", "admin", "superadmin", 1, "1"].includes(rawRole);
    const isCompany = ["company", 2, "2"].includes(rawRole);

    if (!isSuperAdmin && !isCompany) {
      return res.status(403).json({
        message: "Forbidden: Only Role 1 (Superadmin) and Role 2 (Company Admin) can delete employee roster profiles.",
      });
    }

    const { userId } = req.params;
    const profile = await EmployeeProfileV2.findOne({ userId });
    if (!profile) {
      return res.status(404).json({ message: "Employee roster profile not found" });
    }

    if (isCompany) {
      const userCompanyId = req.user.companyId || req.user.id;
      if (
        profile.companyId &&
        String(profile.companyId) !== String(userCompanyId)
      ) {
        return res.status(403).json({
          message: "Forbidden: You can only delete employee profiles within your own company.",
        });
      }
    }

    await EmployeeProfileV2.findOneAndDelete({ userId });

    if (profile.userType === "salesman") {
      await Salesman.findByIdAndUpdate(userId, {
        $unset: { employeeSectorId: 1 },
      });
    } else if (profile.userType === "supervisor") {
      await Supervisor.findByIdAndUpdate(userId, {
        $unset: { employeeSectorId: 1 },
      });
    }

    return res.status(200).json({
      success: true,
      message: "Employee removed from HRMS roster successfully",
      deletedUserId: userId,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};



```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/employeeSectorController.js`
```js
const mongoose = require('mongoose');
const EmployeeSector = require('../../models/v2/EmployeeSector');
const EmployeeProfileV2 = require('../../models/v2/EmployeeProfileV2');
const Company = require('../../models/Company');
const Supervisor = require('../../models/Supervisor');
const Salesman = require('../../models/Salesman');
const Branch = require('../../models/Branch');

const ROLE_NUM_MAP = {
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  'superadmin': 1,
  'spradmin': 1,
  'admin': 1,
  'company': 2,
  'branch': 3,
  'supervisor': 4,
  'salesman': 5,
};

const generateSlug = (name) => {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
};

// Helper to synchronize supervisor and salesman sector assignments
async function syncSectorMembers({
  sectorId,
  companyId,
  assignedSupervisorIds = [],
  assignedSalesmanIds = [],
  scopeSupervisorIds = [],
  scopeSalesmanIds = [],
}) {
  const sectorObjectId = new mongoose.Types.ObjectId(sectorId);
  const compObjectId = companyId ? new mongoose.Types.ObjectId(companyId) : null;

  // 1. Assign selected Supervisors
  if (Array.isArray(assignedSupervisorIds) && assignedSupervisorIds.length > 0) {
    const validSupIds = assignedSupervisorIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (validSupIds.length > 0) {
      await Supervisor.updateMany(
        { _id: { $in: validSupIds } },
        { $set: { employeeSectorId: sectorObjectId } }
      );

      for (const supId of validSupIds) {
        await EmployeeProfileV2.findOneAndUpdate(
          { userId: supId, userType: 'supervisor' },
          {
            $set: {
              employeeSectorId: sectorObjectId,
              ...(compObjectId ? { companyId: compObjectId } : {}),
              employmentStatus: 'ACTIVE',
            },
          },
          { upsert: true, new: true }
        );
      }
    }
  }

  // 2. Unassign Supervisors within scope that were deselected
  if (Array.isArray(scopeSupervisorIds) && scopeSupervisorIds.length > 0) {
    const assignedSet = new Set((assignedSupervisorIds || []).map(String));
    const toUnassign = scopeSupervisorIds
      .filter((id) => !assignedSet.has(String(id)) && mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (toUnassign.length > 0) {
      await Supervisor.updateMany(
        { _id: { $in: toUnassign }, employeeSectorId: sectorObjectId },
        { $set: { employeeSectorId: null } }
      );
      await EmployeeProfileV2.updateMany(
        { userId: { $in: toUnassign }, userType: 'supervisor', employeeSectorId: sectorObjectId },
        { $set: { employeeSectorId: null } }
      );
    }
  }

  // 3. Assign selected Salesmen
  if (Array.isArray(assignedSalesmanIds) && assignedSalesmanIds.length > 0) {
    const validSalesIds = assignedSalesmanIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (validSalesIds.length > 0) {
      await Salesman.updateMany(
        { _id: { $in: validSalesIds } },
        { $set: { employeeSectorId: sectorObjectId } }
      );

      for (const salId of validSalesIds) {
        await EmployeeProfileV2.findOneAndUpdate(
          { userId: salId, userType: 'salesman' },
          {
            $set: {
              employeeSectorId: sectorObjectId,
              ...(compObjectId ? { companyId: compObjectId } : {}),
              employmentStatus: 'ACTIVE',
            },
          },
          { upsert: true, new: true }
        );
      }
    }
  }

  // 4. Unassign Salesmen within scope that were deselected
  if (Array.isArray(scopeSalesmanIds) && scopeSalesmanIds.length > 0) {
    const assignedSalesSet = new Set((assignedSalesmanIds || []).map(String));
    const toUnassignSales = scopeSalesmanIds
      .filter((id) => !assignedSalesSet.has(String(id)) && mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (toUnassignSales.length > 0) {
      await Salesman.updateMany(
        { _id: { $in: toUnassignSales }, employeeSectorId: sectorObjectId },
        { $set: { employeeSectorId: null } }
      );
      await EmployeeProfileV2.updateMany(
        { userId: { $in: toUnassignSales }, userType: 'salesman', employeeSectorId: sectorObjectId },
        { $set: { employeeSectorId: null } }
      );
    }
  }
}

// 1. Get Department Tree (Supervisors and their nested Salesmen by Role & Scope)
exports.getDepartmentTree = async (req, res) => {
  try {
    const rawRole = req.user ? req.user.roleNum || req.user.role : 0;
    const roleId =
      ROLE_NUM_MAP[rawRole] ||
      (typeof rawRole === 'number' ? rawRole : parseInt(rawRole, 10)) ||
      0;

    let { companyId, branchId, supervisorId, sectorId } = req.query;

    // Resolve Company ID based on role
    let targetCompanyId = null;
    if (roleId === 1) {
      targetCompanyId = companyId || null;
    } else if (roleId === 2) {
      targetCompanyId = req.user.companyId || req.user.id;
    } else if (roleId === 3 || roleId === 4 || roleId === 5) {
      targetCompanyId = req.user.companyId;
    }

    if (!targetCompanyId && roleId !== 1) {
      return res.status(400).json({ message: 'Company ID could not be determined' });
    }

    // Resolve Branch ID based on role
    let targetBranchId = null;
    if (roleId === 1 || roleId === 2) {
      targetBranchId =
        branchId && mongoose.Types.ObjectId.isValid(branchId) ? branchId : null;
    } else if (roleId === 3) {
      targetBranchId = req.user.branchId || req.user.id;
    } else if (roleId === 4 || roleId === 5) {
      targetBranchId = req.user.branchId;
    }

    // Resolve Supervisor ID based on role
    let targetSupervisorId = null;
    if (roleId === 4) {
      targetSupervisorId = req.user.id;
    } else if (supervisorId && mongoose.Types.ObjectId.isValid(supervisorId)) {
      targetSupervisorId = supervisorId;
    }

    // Build Supervisor query
    const supervisorQuery = {};
    if (targetCompanyId && mongoose.Types.ObjectId.isValid(targetCompanyId)) {
      supervisorQuery.companyId = targetCompanyId;
    }
    if (targetBranchId && mongoose.Types.ObjectId.isValid(targetBranchId)) {
      supervisorQuery.branchId = targetBranchId;
    }
    if (targetSupervisorId && mongoose.Types.ObjectId.isValid(targetSupervisorId)) {
      supervisorQuery._id = targetSupervisorId;
    }

    // Build Salesman query
    const salesmanQuery = {};
    if (targetCompanyId && mongoose.Types.ObjectId.isValid(targetCompanyId)) {
      salesmanQuery.companyId = targetCompanyId;
    }
    if (targetBranchId && mongoose.Types.ObjectId.isValid(targetBranchId)) {
      salesmanQuery.branchId = targetBranchId;
    }
    if (targetSupervisorId && mongoose.Types.ObjectId.isValid(targetSupervisorId)) {
      salesmanQuery.supervisorId = targetSupervisorId;
    }

    const [supervisors, salesmen, sectors] = await Promise.all([
      Supervisor.find(supervisorQuery)
        .select('_id supervisorName username employeeSectorId branchId companyId')
        .lean(),
      Salesman.find(salesmanQuery)
        .select('_id salesmanName username employeeSectorId supervisorId branchId companyId')
        .lean(),
      targetCompanyId
        ? EmployeeSector.find({ companyId: targetCompanyId }).select('_id name color slug').lean()
        : EmployeeSector.find({}).select('_id name color slug').lean(),
    ]);

    // Sector lookup map
    const sectorMap = {};
    for (const sec of sectors) {
      sectorMap[String(sec._id)] = {
        _id: sec._id,
        name: sec.name,
        color: sec.color,
        slug: sec.slug,
      };
    }

    // Group Salesmen by supervisorId
    const salesmenBySupervisor = {};
    const unassignedSalesmen = [];

    for (const s of salesmen) {
      const enrichedSalesman = {
        _id: s._id,
        name: s.salesmanName || s.username || 'Salesman',
        username: s.username,
        userType: 'salesman',
        employeeSectorId: s.employeeSectorId || null,
        currentSector: s.employeeSectorId ? sectorMap[String(s.employeeSectorId)] || null : null,
        supervisorId: s.supervisorId || null,
        branchId: s.branchId || null,
      };

      if (s.supervisorId && String(s.supervisorId) !== 'null') {
        const supKey = String(s.supervisorId);
        if (!salesmenBySupervisor[supKey]) {
          salesmenBySupervisor[supKey] = [];
        }
        salesmenBySupervisor[supKey].push(enrichedSalesman);
      } else {
        unassignedSalesmen.push(enrichedSalesman);
      }
    }

    // Enrich Supervisors with their nested salesmen
    const enrichedSupervisors = supervisors.map((sup) => {
      const supKey = String(sup._id);
      const team = salesmenBySupervisor[supKey] || [];
      return {
        _id: sup._id,
        name: sup.supervisorName || sup.username || 'Supervisor',
        username: sup.username,
        userType: 'supervisor',
        employeeSectorId: sup.employeeSectorId || null,
        currentSector: sup.employeeSectorId ? sectorMap[String(sup.employeeSectorId)] || null : null,
        branchId: sup.branchId || null,
        salesmen: team,
        salesmenCount: team.length,
      };
    });

    return res.status(200).json({
      success: true,
      supervisors: enrichedSupervisors,
      unassignedSalesmen,
      totalSupervisors: enrichedSupervisors.length,
      totalSalesmen: salesmen.length,
    });
  } catch (err) {
    console.error('getDepartmentTree error:', err);
    return res.status(500).json({
      message: 'Server error fetching department tree',
      error: err.message,
    });
  }
};

// 2. Create a new Employee Sector
exports.createSector = async (req, res) => {
  try {
    const {
      name,
      color,
      description,
      branchId,
      assignedSupervisorIds = [],
      assignedSalesmanIds = [],
    } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Sector name is required' });
    }

    let companyId =
      req.body.companyId ||
      (req.user &&
        (req.user.companyId || (req.user.roleNum === 2 ? req.user.id : req.user.id)));

    if (!companyId) {
      return res.status(400).json({ message: 'Company ID is required to create a sector' });
    }

    const slug = req.body.slug ? generateSlug(req.body.slug) : generateSlug(name);
    if (!slug) {
      return res.status(400).json({ message: 'Valid slug could not be generated from sector name' });
    }

    // Check if sector with same slug already exists for this company
    const existing = await EmployeeSector.findOne({ slug, companyId });
    if (existing) {
      if (!existing.isActive) {
        // Reactivate if it was previously soft-deleted
        existing.isActive = true;
        existing.name = name.trim();
        if (color) existing.color = color;
        if (description !== undefined) existing.description = description;
        if (branchId !== undefined) {
          existing.branchId =
            branchId && mongoose.Types.ObjectId.isValid(branchId) ? branchId : null;
        }
        await existing.save();

        // Sync assigned members
        if (assignedSupervisorIds.length > 0 || assignedSalesmanIds.length > 0) {
          await syncSectorMembers({
            sectorId: existing._id,
            companyId,
            assignedSupervisorIds,
            assignedSalesmanIds,
          });
        }

        return res.status(200).json(existing);
      }
      return res.status(400).json({ message: `Sector "${name}" already exists for this company` });
    }

    // Ensure branchId is resolved (from supervisor, salesman, or company branch)
    if (!branchId || !mongoose.Types.ObjectId.isValid(branchId)) {
      if (assignedSupervisorIds.length > 0 && mongoose.Types.ObjectId.isValid(assignedSupervisorIds[0])) {
        const sup = await Supervisor.findById(assignedSupervisorIds[0]);
        if (sup && sup.branchId) branchId = sup.branchId;
      }
      if (!branchId && assignedSalesmanIds.length > 0 && mongoose.Types.ObjectId.isValid(assignedSalesmanIds[0])) {
        const sal = await Salesman.findById(assignedSalesmanIds[0]);
        if (sal && sal.branchId) branchId = sal.branchId;
      }
      if (!branchId && companyId) {
        const firstBranch = await Branch.findOne({ companyId });
        if (firstBranch) branchId = firstBranch._id;
      }
    }

    const newSector = new EmployeeSector({
      name: name.trim(),
      slug,
      description: description || '',
      color: color || '#3182CE',
      companyId,
      branchId: branchId && mongoose.Types.ObjectId.isValid(branchId) ? branchId : null,
      createdBy: req.user ? req.user.id : null,
      isActive: true,
    });

    await newSector.save();

    // Synchronize assigned members if provided
    if (assignedSupervisorIds.length > 0 || assignedSalesmanIds.length > 0) {
      await syncSectorMembers({
        sectorId: newSector._id,
        companyId,
        assignedSupervisorIds,
        assignedSalesmanIds,
      });
    }

    return res.status(201).json(newSector);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Sector with this name or slug already exists' });
    }
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// 3. Get all Employee Sectors
exports.getSectors = async (req, res) => {
  try {
    const query = {};

    let companyId = req.query.companyId;
    if (!companyId && req.user) {
      if (req.user.companyId) {
        companyId = req.user.companyId;
      } else if (req.user.roleNum === 2 || req.user.role === 'company') {
        companyId = req.user.id;
      }
    }

    if (companyId) {
      query.companyId = companyId;
    }

    if (req.query.branchId && mongoose.Types.ObjectId.isValid(req.query.branchId)) {
      query.$or = [{ branchId: req.query.branchId }, { branchId: null }];
    }

    if (req.query.includeInactive !== 'true') {
      query.isActive = true;
    }

    const sectors = await EmployeeSector.find(query)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName')
      .sort({ name: 1 })
      .lean();

    // Aggregate counts across EmployeeProfileV2, Supervisor, and Salesman
    const sectorIds = sectors.map((s) => s._id);

    const [counts, supCounts, salCounts] = await Promise.all([
      EmployeeProfileV2.aggregate([
        { $match: { employeeSectorId: { $in: sectorIds }, employmentStatus: 'ACTIVE' } },
        { $group: { _id: '$employeeSectorId', count: { $sum: 1 } } },
      ]),
      Supervisor.aggregate([
        { $match: { employeeSectorId: { $in: sectorIds } } },
        { $group: { _id: '$employeeSectorId', count: { $sum: 1 } } },
      ]),
      Salesman.aggregate([
        { $match: { employeeSectorId: { $in: sectorIds } } },
        { $group: { _id: '$employeeSectorId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = {};
    for (const c of counts) countMap[String(c._id)] = c.count;

    const supCountMap = {};
    for (const c of supCounts) supCountMap[String(c._id)] = c.count;

    const salCountMap = {};
    for (const c of salCounts) salCountMap[String(c._id)] = c.count;

    const enrichedSectors = sectors.map((s) => {
      const sId = String(s._id);
      const supCount = supCountMap[sId] || 0;
      const salCount = salCountMap[sId] || 0;
      const totalEmp = countMap[sId] || supCount + salCount;
      return {
        ...s,
        employeeCount: totalEmp,
        supervisorCount: supCount,
        salesmanCount: salCount,
      };
    });

    return res.status(200).json(enrichedSectors);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// 4. Get single sector by ID
exports.getSectorById = async (req, res) => {
  try {
    const sector = await EmployeeSector.findById(req.params.id)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName');
    if (!sector) {
      return res.status(404).json({ message: 'Sector not found' });
    }

    const [assignedSupervisors, assignedSalesmen, profileCount] = await Promise.all([
      Supervisor.find({ employeeSectorId: sector._id })
        .select('_id supervisorName username branchId')
        .lean(),
      Salesman.find({ employeeSectorId: sector._id })
        .select('_id salesmanName username supervisorId branchId')
        .lean(),
      EmployeeProfileV2.countDocuments({
        employeeSectorId: sector._id,
        employmentStatus: 'ACTIVE',
      }),
    ]);

    return res.status(200).json({
      ...sector.toObject(),
      employeeCount: profileCount || assignedSupervisors.length + assignedSalesmen.length,
      supervisorCount: assignedSupervisors.length,
      salesmanCount: assignedSalesmen.length,
      assignedSupervisors,
      assignedSalesmen,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// 5. Update sector
exports.updateSector = async (req, res) => {
  try {
    const {
      name,
      color,
      description,
      branchId,
      isActive,
      assignedSupervisorIds,
      assignedSalesmanIds,
      scopeSupervisorIds,
      scopeSalesmanIds,
    } = req.body;

    const sector = await EmployeeSector.findById(req.params.id);
    if (!sector) {
      return res.status(404).json({ message: 'Sector not found' });
    }

    if (name && name.trim() && name.trim() !== sector.name) {
      const newSlug = generateSlug(name);
      // Ensure new slug is not taken in the same company
      const clash = await EmployeeSector.findOne({
        slug: newSlug,
        companyId: sector.companyId,
        _id: { $ne: sector._id },
      });
      if (clash) {
        return res.status(400).json({ message: `Another sector already uses the name "${name}"` });
      }
      sector.name = name.trim();
      sector.slug = newSlug;
    }

    if (color !== undefined) sector.color = color;
    if (description !== undefined) sector.description = description;
    if (branchId !== undefined) {
      sector.branchId =
        branchId && mongoose.Types.ObjectId.isValid(branchId) ? branchId : null;
    }
    if (isActive !== undefined) sector.isActive = Boolean(isActive);

    await sector.save();

    // Synchronize members if passed
    if (assignedSupervisorIds !== undefined || assignedSalesmanIds !== undefined) {
      await syncSectorMembers({
        sectorId: sector._id,
        companyId: sector.companyId,
        assignedSupervisorIds: assignedSupervisorIds || [],
        assignedSalesmanIds: assignedSalesmanIds || [],
        scopeSupervisorIds: scopeSupervisorIds || [],
        scopeSalesmanIds: scopeSalesmanIds || [],
      });
    }

    return res.status(200).json(sector);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Sector name/slug conflict' });
    }
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// 6. Direct Member Assignment Endpoint (Assign/Unassign Supervisors and Salesmen to Sector)
exports.assignDepartmentMembers = async (req, res) => {
  try {
    const sector = await EmployeeSector.findById(req.params.id);
    if (!sector) {
      return res.status(404).json({ message: 'Sector not found' });
    }

    const {
      assignedSupervisorIds = [],
      assignedSalesmanIds = [],
      scopeSupervisorIds = [],
      scopeSalesmanIds = [],
    } = req.body;

    await syncSectorMembers({
      sectorId: sector._id,
      companyId: sector.companyId,
      assignedSupervisorIds,
      assignedSalesmanIds,
      scopeSupervisorIds,
      scopeSalesmanIds,
    });

    const [supCount, salCount] = await Promise.all([
      Supervisor.countDocuments({ employeeSectorId: sector._id }),
      Salesman.countDocuments({ employeeSectorId: sector._id }),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Department members updated successfully',
      sectorId: sector._id,
      supervisorCount: supCount,
      salesmanCount: salCount,
      totalCount: supCount + salCount,
    });
  } catch (error) {
    console.error('assignDepartmentMembers error:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// 7. Delete sector (soft-delete)
exports.deleteSector = async (req, res) => {
  try {
    const sector = await EmployeeSector.findById(req.params.id);
    if (!sector) {
      return res.status(404).json({ message: 'Sector not found' });
    }

    // Soft delete
    sector.isActive = false;
    await sector.save();

    return res.status(200).json({
      message: 'Sector deactivated successfully',
      sectorId: sector._id,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/holidayController.js`
```js
const CompanyHoliday = require('../../models/v2/CompanyHoliday');
const Company = require('../../models/Company');
const Branch = require('../../models/Branch');

const getRoleNum = (user) => {
  if (!user) return 0;
  const rawRole = user.roleNum || user.role;
  if (rawRole === 1 || rawRole === '1' || ['superadmin', 'spradmin', 'admin'].includes(rawRole)) return 1;
  if (rawRole === 2 || rawRole === '2' || rawRole === 'company') return 2;
  if (rawRole === 3 || rawRole === '3' || rawRole === 'branch') return 3;
  if (rawRole === 4 || rawRole === '4' || rawRole === 'supervisor') return 4;
  if (rawRole === 5 || rawRole === '5' || rawRole === 'salesman') return 5;
  return typeof rawRole === 'number' ? rawRole : parseInt(rawRole, 10) || 0;
};

exports.getHolidays = async (req, res) => {
  try {
    const { year, companyId, branchId } = req.query;
    const query = {};
    if (year) {
      query.date = { $regex: `^${year}-` };
    }

    const role = getRoleNum(req.user);

    if (role === 1) {
      if (companyId && companyId !== 'All') query.companyId = companyId;
      if (branchId && branchId !== 'All') query.branchId = branchId;
    } else if (role === 2) {
      query.companyId = req.user.companyId || req.user.id;
      if (branchId && branchId !== 'All') query.branchId = branchId;
    } else if (role === 3) {
      query.branchId = req.user.branchId || req.user.id;
    } else if (role === 4 || role === 5) {
      if (req.user.branchId) query.branchId = req.user.branchId;
      else if (req.user.companyId) query.companyId = req.user.companyId;
    }

    const holidays = await CompanyHoliday.find(query)
      .sort({ date: 1 })
      .lean();

    // Populate branch and company names
    for (const h of holidays) {
      if (h.branchId) {
        const b = await Branch.findById(h.branchId).select('branchName');
        if (b) h.branchName = b.branchName;
      }
      if (h.companyId) {
        const c = await Company.findById(h.companyId).select('companyName name');
        if (c) h.companyName = c.companyName || c.name;
      }
    }

    return res.status(200).json(holidays);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.createHoliday = async (req, res) => {
  try {
    const role = getRoleNum(req.user);
    const { date, name, isOptional } = req.body;
    let { companyId, branchId } = req.body;

    if (!date || !name) {
      return res.status(400).json({ message: 'Holiday name and date are required' });
    }

    if (role === 1) {
      if (!companyId) return res.status(400).json({ message: 'Company is required for role 1' });
      if (!branchId) return res.status(400).json({ message: 'Branch is required. Holidays apply to a branch.' });
    } else if (role === 2) {
      companyId = req.user.companyId || req.user.id;
      if (!branchId) return res.status(400).json({ message: 'Branch is required. Holidays apply to a branch.' });
    } else if (role === 3) {
      branchId = req.user.branchId || req.user.id;
      if (!companyId) {
        companyId = req.user.companyId;
        if (!companyId) {
          const b = await Branch.findById(branchId).select('companyId');
          if (b && b.companyId) companyId = b.companyId;
        }
      }
      if (!companyId) return res.status(400).json({ message: 'Could not resolve company for branch' });
    } else {
      return res.status(403).json({ message: 'Only roles 1, 2, and 3 have permission to create holidays' });
    }

    const holiday = new CompanyHoliday({
      companyId,
      branchId,
      date,
      name,
      isOptional: Boolean(isOptional),
    });

    await holiday.save();

    const populated = holiday.toObject();
    const [b, c] = await Promise.all([
      Branch.findById(branchId).select('branchName'),
      Company.findById(companyId).select('companyName name'),
    ]);
    if (b) populated.branchName = b.branchName;
    if (c) populated.companyName = c.companyName || c.name;

    return res.status(201).json(populated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'A holiday for this branch and date already exists' });
    }
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.deleteHoliday = async (req, res) => {
  try {
    const role = getRoleNum(req.user);
    if (![1, 2, 3].includes(role)) {
      return res.status(403).json({ message: 'Only roles 1, 2, and 3 have permission to delete holidays' });
    }

    const holiday = await CompanyHoliday.findById(req.params.id);
    if (!holiday) return res.status(404).json({ message: 'Holiday not found' });

    if (role === 3) {
      const userBranchId = String(req.user.branchId || req.user.id);
      if (String(holiday.branchId) !== userBranchId) {
        return res.status(403).json({ message: 'You can only delete holidays for your branch' });
      }
    } else if (role === 2) {
      const userCompanyId = String(req.user.companyId || req.user.id);
      if (String(holiday.companyId) !== userCompanyId) {
        return res.status(403).json({ message: 'You can only delete holidays for your company' });
      }
    }

    await CompanyHoliday.findByIdAndDelete(req.params.id);
    return res.status(200).json({ message: 'Holiday deleted successfully' });
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/payrollTrackerController.js`
```js
const PayrollTrackV2 = require("../../models/v2/PayrollTrackV2");
const MonthlyAttendanceTrackV2 = require("../../models/v2/MonthlyAttendanceTrackV2");
const EmployeeProfileV2 = require("../../models/v2/EmployeeProfileV2");
const SalaryStructurePolicyV2 = require("../../models/v2/SalaryStructurePolicyV2");
const AuditLog = require("../../models/v2/AuditLog");
const Company = require("../../models/Company");
const Branch = require("../../models/Branch");
const Salesman = require("../../models/Salesman");
const Supervisor = require("../../models/Supervisor");

const calculatePayrollForUser = async ({ userId, month, year, req }) => {
  let attendanceTrack = await MonthlyAttendanceTrackV2.findOne({
    userId,
    month,
    year,
  });
  if (!attendanceTrack) {
    throw new Error(
      "Monthly attendance track not found. Please generate attendance tracker first."
    );
  }

  if (attendanceTrack.status === "DRAFT") {
    attendanceTrack.status = "FINALIZED";
    await attendanceTrack.save();
  }

  const profile = await EmployeeProfileV2.findOne({ userId });
  if (!profile) throw new Error("Employee profile not found in HRMS V2");

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59);

  let applicableSalaries = (profile.salaryHistory || []).filter(
    (s) =>
      s.effectiveFrom <= endDate &&
      (!s.effectiveTo || s.effectiveTo >= startDate)
  );

  if (applicableSalaries.length === 0) {
    let fallbackPolicyId = profile.currentSalaryPolicyId;
    if (!fallbackPolicyId) {
      const defaultPol = await SalaryStructurePolicyV2.findOne({
        $or: [{ branchId: profile.branchId }, { companyId: profile.companyId }],
      });
      if (defaultPol) fallbackPolicyId = defaultPol._id;
    }
    if (fallbackPolicyId) {
      applicableSalaries = [
        {
          baseSalaryCTC: profile.currentSalaryCTC || 0,
          salaryPolicyId: fallbackPolicyId,
          effectiveFrom: startDate,
          effectiveTo: endDate,
        },
      ];
    }
  }

  if (applicableSalaries.length === 0) {
    throw new Error("No salary policy assigned for this month");
  }

  let totalBasicPay = 0,
    totalHra = 0,
    totalSpecial = 0,
    totalConveyance = 0,
    totalMedical = 0;
  let totalGrossMonthly = 0,
    totalOvertimePay = 0;
  let pfDeduction = 0,
    esiDeduction = 0,
    pTax = 0,
    tds = 0;
  let lateDeduction = 0,
    halfDayDeduction = 0,
    absentDeduction = 0,
    lwpDeduction = 0;

  const prorationBreakdown = [];
  let latestPolicySnapshot = null;

  // Calculate payable days strictly excluding Weekly Offs and Holidays (Option 2)
  let paidLeaves = 0;
  if (attendanceTrack.leavesTaken && Array.isArray(attendanceTrack.leavesTaken)) {
      paidLeaves = attendanceTrack.leavesTaken.filter(l => l.withinQuota).reduce((sum, l) => sum + l.count, 0);
  }
  const presentDays = attendanceTrack.totalPresentDays || 0;
  const payableDays = presentDays 
                    + paidLeaves
                    + (attendanceTrack.totalHolidays || 0)
                    + ((attendanceTrack.totalHalfDays || 0) * 0.5);

  for (const seg of applicableSalaries) {
    const segStart =
      seg.effectiveFrom > startDate ? seg.effectiveFrom : startDate;
    const segEnd =
      seg.effectiveTo && seg.effectiveTo < endDate ? seg.effectiveTo : endDate;
    const daysCount =
      Math.round((segEnd - segStart) / (1000 * 60 * 60 * 24)) + 1;

    const policy = await SalaryStructurePolicyV2.findById(seg.salaryPolicyId);
    if (!policy) continue;
    latestPolicySnapshot = policy.toObject();

    prorationBreakdown.push({
      fromDate: segStart,
      toDate: segEnd,
      daysCount,
      ctcApplied: seg.baseSalaryCTC,
      salaryPolicyId: policy._id,
    });

    // Instead of using 'daysCount' based on policy assignment date, we scale all earnings 
    // exactly to what was earned this month based on payable days.
    const effectiveWorkingDays = Math.max(1, (attendanceTrack.totalCalendarDays || 30) - (attendanceTrack.totalWeeklyOffs || 0));
    const proportion = payableDays / effectiveWorkingDays;
    const segmentCTC = Math.round(seg.baseSalaryCTC * proportion);

    let basicPay = 0,
      hra = 0,
      special = 0,
      conveyance = 0,
      medical = 0;

    const computePenaltyMultiplier = (pol, track) => {
      let multiplier = 0;
      const attPol = track.attendancePolicySnapshot?.lateArrivalPolicy;
      if (attPol?.isEnabled && track.penalizedLateDays > 0) {
        if (attPol.penaltyType === "HALF_DAY_DEDUCTION")
          multiplier = 0.5 * track.penalizedLateDays;
        else if (attPol.penaltyType === "FULL_DAY_DEDUCTION")
          multiplier = 1.0 * track.penalizedLateDays;
        else if (attPol.penaltyType === "PERCENTAGE_DEDUCTION")
          multiplier =
            (attPol.penaltyPercentage / 100) * track.penalizedLateDays;
      } else {
        const applicableLateDays = track.penalizedLateDays !== undefined ? track.penalizedLateDays : track.totalLateDays;
        multiplier = (pol.lateArrivalDeductionPercentage / 100) * applicableLateDays;
      }
      return multiplier;
    };

    if (policy.structureType === "FLAT_RATE") {
      // In FLAT_RATE, the monthly gross is the annualized segmentCTC divided by 12.
      const monthlySegmentCTC = Math.round(segmentCTC / 12);
      totalGrossMonthly += monthlySegmentCTC;
      const standardDailyRate =
        monthlySegmentCTC / (attendanceTrack.totalWorkingDays || 26);

      lateDeduction += Math.round(
        standardDailyRate * computePenaltyMultiplier(policy, attendanceTrack)
      );
      halfDayDeduction += Math.round(
        standardDailyRate *
          (policy.halfDayDeductionPercentage / 100) *
          attendanceTrack.totalHalfDays
      );
      absentDeduction += Math.round(
        standardDailyRate *
          (policy.absentDeductionPercentage / 100) *
          attendanceTrack.totalAbsentDays
      );
      lwpDeduction += Math.round(
        standardDailyRate * attendanceTrack.totalLWPDays
      );

      if (attendanceTrack.totalOvertimeMinutes > 0) {
        const hourlyRate = standardDailyRate / 8;
        totalOvertimePay += Math.round(
          hourlyRate *
            policy.overtimeRateMultiplier *
            (attendanceTrack.totalOvertimeMinutes / 60)
        );
      }
    } else {
      basicPay = Math.round(
        (segmentCTC * (policy.basicPercentageOfCTC / 100)) / 12
      );
      hra = Math.round(basicPay * (policy.hraPercentageOfBasic / 100));
      special = Math.round(policy.specialAllowanceAmount * proportion);
      conveyance = Math.round(policy.conveyanceAllowance * proportion);
      medical = Math.round(policy.medicalAllowance * proportion);

      const expectedGross = Math.round(segmentCTC / 12);
      let currentGross = basicPay + hra + special + conveyance + medical;
      
      // Auto-allocate any unassigned CTC portion into Special Allowance
      if (currentGross < expectedGross) {
        special += (expectedGross - currentGross);
        currentGross = expectedGross;
      }

      totalBasicPay += basicPay;
      totalHra += hra;
      totalSpecial += special;
      totalConveyance += conveyance;
      totalMedical += medical;

      totalGrossMonthly += currentGross;

      pfDeduction += Math.round(basicPay * (policy.pfEmployeePercentage / 100));
      if (policy.esiEnabled) {
        esiDeduction += Math.round(
          totalGrossMonthly * (policy.esiEmployeePercentage / 100)
        );
      }
      pTax += policy.professionalTaxMonthly || 0;

      const standardDailyRate =
        (basicPay + hra) / (attendanceTrack.totalWorkingDays || 26);

      lateDeduction += Math.round(
        standardDailyRate * computePenaltyMultiplier(policy, attendanceTrack)
      );
      halfDayDeduction += Math.round(
        standardDailyRate *
          (policy.halfDayDeductionPercentage / 100) *
          attendanceTrack.totalHalfDays
      );
      absentDeduction += Math.round(
        standardDailyRate *
          (policy.absentDeductionPercentage / 100) *
          attendanceTrack.totalAbsentDays
      );
      lwpDeduction += Math.round(
        standardDailyRate * attendanceTrack.totalLWPDays
      );

      if (attendanceTrack.totalOvertimeMinutes > 0) {
        const hourlyRate =
          basicPay / (attendanceTrack.totalWorkingDays || 26) / 8;
        totalOvertimePay += Math.round(
          hourlyRate *
            policy.overtimeRateMultiplier *
            (attendanceTrack.totalOvertimeMinutes / 60)
        );
      }
    }
  }

  const totalEarnings = totalGrossMonthly + totalOvertimePay;

  // We do NOT subtract absentDeduction, lwpDeduction, or halfDayDeduction from Net Pay because 
  // 'proportion' was already based on payableDays, so totalEarnings already excludes unpaid days.
  const totalDeductions =
    pfDeduction +
    esiDeduction +
    pTax +
    tds +
    lateDeduction;
    
  const netPay = Math.max(0, totalEarnings - totalDeductions);
  const carryForwardDebt = Math.max(0, totalDeductions - totalEarnings);

  const fullMonthlyGross = (applicableSalaries[0]?.baseSalaryCTC || 0) / 12;
  // Per Day calculation changed to Calendar Days minus Weekly Offs (ignoring holidays)
  const effectiveWorkingDays = Math.max(1, (attendanceTrack.totalCalendarDays || 30) - (attendanceTrack.totalWeeklyOffs || 0));
  const perDayIncome = Math.round(fullMonthlyGross / effectiveWorkingDays) || 0;
  
  // Set the current earned salary for the UI to match totalEarnings
  const currentEarnedSalary = totalGrossMonthly;

  // Recalculate absentDeduction purely based on explicit absent days marked in the tracker
  absentDeduction = Math.round((attendanceTrack.totalAbsentDays || 0) * perDayIncome);

  // Upsert or update existing payroll track
  let payroll = await PayrollTrackV2.findOne({ userId, month, year });
  if (payroll && payroll.status !== "DRAFT") {
    throw new Error(
      `Cannot recalculate payroll. The payroll for ${month}/${year} is currently ${payroll.status}.`
    );
  }

  if (payroll) {
    payroll.baseSalaryCTC = profile.currentSalaryCTC;
    payroll.basicPay = totalBasicPay;
    payroll.hra = totalHra;
    payroll.specialAllowance = totalSpecial;
    payroll.conveyanceAllowance = totalConveyance;
    payroll.medicalAllowance = totalMedical;
    payroll.overtimePay = totalOvertimePay;
    payroll.totalEarnings = totalEarnings;
    payroll.presentDays = presentDays;
    payroll.perDayIncome = perDayIncome;
    payroll.currentEarnedSalary = currentEarnedSalary;
    payroll.pfEmployeeDeduction = pfDeduction;
    payroll.esiEmployeeDeduction = esiDeduction;
    payroll.professionalTax = pTax;
    payroll.lateArrivalDeduction = lateDeduction;
    payroll.halfDayDeduction = halfDayDeduction;
    payroll.absentDeduction = absentDeduction;
    payroll.lwpDeduction = lwpDeduction;
    payroll.totalDeductions = totalDeductions;
    payroll.netPay = netPay;
    payroll.carryForwardDebt = carryForwardDebt;
    payroll.prorationBreakdown = prorationBreakdown;
    payroll.salaryPolicySnapshot = latestPolicySnapshot;
    payroll.version = (payroll.version || 1) + 1;
    await payroll.save();
  } else {
    payroll = new PayrollTrackV2({
      userId,
      userType: profile.userType,
      companyId: profile.companyId,
      branchId: profile.branchId,
      month,
      year,
      attendanceTrackId: attendanceTrack._id,
      baseSalaryCTC: profile.currentSalaryCTC,
      basicPay: totalBasicPay,
      hra: totalHra,
      specialAllowance: totalSpecial,
      conveyanceAllowance: totalConveyance,
      medicalAllowance: totalMedical,
      overtimePay: totalOvertimePay,
      totalEarnings,
      presentDays,
      perDayIncome,
      currentEarnedSalary,
      pfEmployeeDeduction: pfDeduction,
      esiEmployeeDeduction: esiDeduction,
      professionalTax: pTax,
      tdsDeduction: tds,
      lateArrivalDeduction: lateDeduction,
      halfDayDeduction,
      absentDeduction,
      lwpDeduction,
      totalDeductions,
      netPay,
      carryForwardDebt,
      prorationBreakdown,
      salaryPolicySnapshot: latestPolicySnapshot,
      status: "DRAFT",
      version: 1,
    });
    await payroll.save();
  }

  return payroll;
};

exports.generatePayroll = async (req, res) => {
  try {
    const { userId, userIds, month, year } = req.body;
    const targetUserIds =
      Array.isArray(userIds) && userIds.length > 0
        ? userIds
        : userId
          ? [userId]
          : [];

    if (targetUserIds.length === 0) {
      return res.status(400).json({ message: "Employee user ID(s) required" });
    }

    const results = [];
    const errors = [];

    for (const uId of targetUserIds) {
      try {
        const pr = await calculatePayrollForUser({
          userId: uId,
          month: parseInt(month, 10),
          year: parseInt(year, 10),
          req,
        });
        results.push(pr);
      } catch (err) {
        errors.push({ userId: uId, message: err.message });
      }
    }

    if (results.length === 0 && errors.length > 0) {
      return res.status(400).json({ message: errors[0].message, errors });
    }

    // Remove salaryPolicySnapshot from the payload before sending to client
    const cleanResults = results.map(r => {
      const obj = typeof r.toObject === 'function' ? r.toObject() : r;
      delete obj.salaryPolicySnapshot;
      return obj;
    });

    return res
      .status(201)
      .json(
        cleanResults.length === 1 && !userIds
          ? cleanResults[0]
          : { success: true, count: cleanResults.length, data: cleanResults, errors }
      );
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.getPayroll = async (req, res) => {
  try {
    const { month, year } = req.query;
    const query = { userId: req.params.userId };
    if (month) query.month = month;
    if (year) query.year = year;

    const payroll = await PayrollTrackV2.findOne(query).select('-salaryPolicySnapshot');
    if (!payroll) return res.status(404).json({ message: "Payroll not found" });
    return res.status(200).json(payroll);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.updatePayroll = async (req, res) => {
  try {
    const { manualBonus, manualDeduction, reason, version } = req.body;
    if (!reason)
      return res
        .status(400)
        .json({ message: "Reason is required for overriding payroll" });
    if (!version)
      return res
        .status(400)
        .json({ message: "Version is required for optimistic locking" });

    const payroll = await PayrollTrackV2.findById(req.params.id);
    if (!payroll) return res.status(404).json({ message: "Payroll not found" });

    if (["APPROVED", "DISBURSED"].includes(payroll.status)) {
      return res
        .status(403)
        .json({ message: "Cannot edit an approved or disbursed payroll" });
    }

    if (manualBonus !== undefined) {
      payroll.totalEarnings =
        payroll.totalEarnings - payroll.manualBonus + manualBonus;
      payroll.manualBonus = manualBonus;
    }

    if (manualDeduction !== undefined) {
      payroll.totalDeductions =
        payroll.totalDeductions - payroll.manualDeduction + manualDeduction;
      payroll.manualDeduction = manualDeduction;
    }

    payroll.netPay = Math.max(
      0,
      payroll.totalEarnings - payroll.totalDeductions
    );
    payroll.carryForwardDebt = Math.max(
      0,
      payroll.totalDeductions - payroll.totalEarnings
    );
    payroll.version += 1;

    // Create Audit Log
    const auditLog = new AuditLog({
      action: "PAYROLL_OVERRIDE",
      performedBy: req.user.id,
      performedByRole: req.user.role,
      targetCollection: "PayrollTrackV2",
      targetDocumentId: payroll._id,
      changes: {
        field: "Manual adjustments",
        oldValue: "Previous amounts",
        newValue: `Bonus: ${manualBonus}, Deduction: ${manualDeduction}`,
      },
      reason,
      ipAddress: req.ip,
    });
    await auditLog.save();

    await payroll.save();
    return res.status(200).json(payroll);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.approvePayroll = async (req, res) => {
  try {
    const payroll = await PayrollTrackV2.findById(req.params.id);
    if (!payroll) return res.status(404).json({ message: "Payroll not found" });

    const transitions = {
      DRAFT: "PENDING_APPROVAL",
      PENDING_APPROVAL: "APPROVED",
      APPROVED: "DISBURSED",
    };

    const nextStatus = transitions[payroll.status];
    if (!nextStatus) {
      return res
        .status(400)
        .json({ message: `Cannot transition from ${payroll.status}` });
    }

    payroll.status = nextStatus;
    payroll.version += 1;

    if (nextStatus === "APPROVED") {
      payroll.approvedBy = req.user.id;
      payroll.approvedAt = new Date();
    }

    await payroll.save();
    return res.status(200).json(payroll);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

exports.getAllPayrolls = async (req, res) => {
  try {
    const { month, year, status, companyId, branchId } = req.query;
    const query = {};
    if (month) query.month = parseInt(month, 10);
    if (year) query.year = parseInt(year, 10);
    if (status && status !== "ALL") query.status = status;

    const role = req.user?.role;
    if (companyId && companyId !== "All") {
      query.companyId = companyId;
    } else if (["company", 2, "2"].includes(role)) {
      query.companyId = req.user.companyId || req.user.id;
    }

    if (branchId && branchId !== "All") {
      query.branchId = branchId;
    } else if (["branch", 3, "3"].includes(role)) {
      query.branchId = req.user.branchId || req.user.id;
    }

    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 100;
    const rawPayrolls = await PayrollTrackV2.find(query)
      .select('-salaryPolicySnapshot')
      .limit(limit)
      .sort({ createdAt: -1 })
      .lean();

    // Populate employee names and company/branch info
    for (const pr of rawPayrolls) {
      if (pr.userType === "salesman") {
        const u = await Salesman.findById(pr.userId).select(
          "salesmanName username"
        );
        if (u) pr.employeeName = u.salesmanName || u.username;
      } else if (pr.userType === "supervisor") {
        const u = await Supervisor.findById(pr.userId).select(
          "supervisorName name username"
        );
        if (u) pr.employeeName = u.supervisorName || u.name || u.username;
      }
    }

    return res.status(200).json(rawPayrolls);
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

```

#### `D:/RocketSales/RocketSales-Server-Backend/controllers/v2/salaryPolicyController.js`
```js
const SalaryStructurePolicyV2 = require('../../models/v2/SalaryStructurePolicyV2');
const Company = require('../../models/Company');
const Branch = require('../../models/Branch');

exports.createPolicy = async (req, res) => {
  try {
    const policyData = { ...req.body };
    if (policyData.structureType === 'FLAT_RATE') {
      policyData.basicPercentageOfCTC = 100;
      policyData.hraPercentageOfBasic = 0;
      policyData.specialAllowanceAmount = 0;
      policyData.conveyanceAllowance = 0;
      policyData.medicalAllowance = 0;
      policyData.pfEmployeePercentage = 0;
      policyData.pfEmployerPercentage = 0;
      policyData.esiEnabled = false;
      policyData.esiEmployeePercentage = 0;
      policyData.esiEmployerPercentage = 0;
      policyData.professionalTaxMonthly = 0;
      policyData.tdsEnabled = false;
    }

    if (!policyData.companyId && req.user) {
      policyData.companyId = req.user.companyId || (req.user.roleNum === 2 ? req.user.id : null);
    }
    if (!policyData.branchId && req.user && req.user.branchId) {
      policyData.branchId = req.user.branchId;
    }
    if (!policyData.companyId && policyData.branchId) {
      const branchDoc = await Branch.findById(policyData.branchId).select('companyId');
      if (branchDoc && branchDoc.companyId) policyData.companyId = branchDoc.companyId;
    }

    const policy = new SalaryStructurePolicyV2(policyData);
    await policy.save();

    const populated = await SalaryStructurePolicyV2.findById(policy._id)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName');

    return res.status(201).json(populated || policy);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Salary Policy with this name already exists' });
    }
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getPolicies = async (req, res) => {
  try {
    const query = { isActive: { $ne: false } };
    const { companyId, branchId } = req.query;

    const role = req.user?.roleNum || req.user?.role;

    if (companyId && companyId !== 'All') {
      query.companyId = companyId;
    } else if ([2, '2', 'company'].includes(role)) {
      query.companyId = req.user.companyId || req.user.id;
    }

    if (branchId && branchId !== 'All') {
      query.branchId = branchId;
    } else if ([3, '3', 'branch'].includes(role)) {
      if (req.user.branchId) query.branchId = req.user.branchId;
    }

    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 100;
    const policies = await SalaryStructurePolicyV2.find(query)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName')
      .limit(limit)
      .sort({ createdAt: -1 });

    return res.status(200).json(policies);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getPolicyById = async (req, res) => {
  try {
    const policy = await SalaryStructurePolicyV2.findById(req.params.id)
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName');
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    return res.status(200).json(policy);
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updatePolicy = async (req, res) => {
  try {
    if (req.body.structureType === 'FLAT_RATE') {
      req.body.basicPercentageOfCTC = 100;
      req.body.hraPercentageOfBasic = 0;
      req.body.specialAllowanceAmount = 0;
      req.body.conveyanceAllowance = 0;
      req.body.medicalAllowance = 0;
      req.body.pfEmployeePercentage = 0;
      req.body.pfEmployerPercentage = 0;
      req.body.esiEnabled = false;
      req.body.esiEmployeePercentage = 0;
      req.body.esiEmployerPercentage = 0;
      req.body.professionalTaxMonthly = 0;
      req.body.tdsEnabled = false;
    }
    
    if (!req.body.companyId && req.body.branchId) {
      const branchDoc = await Branch.findById(req.body.branchId).select('companyId');
      if (branchDoc && branchDoc.companyId) req.body.companyId = branchDoc.companyId;
    }
    const policy = await SalaryStructurePolicyV2.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true })
      .populate('companyId', 'companyName')
      .populate('branchId', 'branchName');
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    return res.status(200).json(policy);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Salary Policy with this name and branch already exists' });
    }
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.deletePolicy = async (req, res) => {
  try {
    const policy = await SalaryStructurePolicyV2.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    return res.status(200).json({ message: 'Policy soft-deleted successfully', policy });
  } catch (error) {
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

```

### 16.6 Frontend HRMS V2 (src/views/base/HRMS_V2)

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/api/v2Api.js`
```js
import axios from 'axios';
import Cookies from 'js-cookie';

const getBaseUrl = () => {
  const envUrl = import.meta.env.VITE_SERVER_URL;
  if (envUrl) {
    const cleanUrl = envUrl.endsWith('/') ? envUrl.slice(0, -1) : envUrl;
    // Always append /api/v2 to match live server requirements
    return `${cleanUrl}/api/v2`;
  }
  return 'http://localhost:7000/api/v2';
};

const api = axios.create({
  baseURL: getBaseUrl(),
});

api.interceptors.request.use(
  (config) => {
    const token = Cookies.get('token') || localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error('HRMS V2 API Error:', error?.response?.data || error.message);
    return Promise.reject(error);
  }
);

export default api;

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/AttendancePolicies/CreatePolicy.js`
```js
import React, { useState, useEffect, useCallback } from 'react'
import PropTypes from 'prop-types'
import api from '../api/v2Api'
import AsyncSelectDropdown from '../../../componet/AsyncSelectDropdown'
import { getUserRoleInfo, fetchCompaniesList, fetchBranchesDropdown } from '../utils/scopeHelper'
import {
  FaTimes,
  FaCheck,
  FaClock,
  FaCalendarWeek,
  FaMapMarkerAlt,
  FaSuitcaseRolling,
  FaPlus,
  FaTrash,
  FaBuilding,
  FaCodeBranch,
  FaCrosshairs,
  FaSearchLocation,
  FaEdit,
  FaEye,
} from 'react-icons/fa'
import { MapContainer, TileLayer, Marker, Circle, Popup, useMapEvents, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import locationPin from '../../../../assets/location.png'

const officeIcon = L.icon({
  iconUrl: locationPin,
  iconSize: [36, 36],
  iconAnchor: [18, 36],
  popupAnchor: [0, -32],
})

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click: (e) => {
      onMapClick(e.latlng)
    },
  })
  return null
}

function RecenterMap({ center }) {
  const map = useMap()
  useEffect(() => {
    if (center && center[0] && center[1] && !isNaN(center[0]) && !isNaN(center[1])) {
      map.setView(center, 16)
    }
  }, [center, map])
  return null
}

const WEEK_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']

export default function CreatePolicy({ onPolicyCreated, onCancel, policyToEdit = null }) {
  const [loading, setLoading] = useState(false)
  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null })
  const [companies, setCompanies] = useState([])
  const [selectedCompanyId, setSelectedCompanyId] = useState(
    policyToEdit?.companyId?._id || policyToEdit?.companyId || '',
  )
  const [selectedBranchId, setSelectedBranchId] = useState(
    policyToEdit?.branchId?._id || policyToEdit?.branchId || '',
  )
  const [selectedBranchOption, setSelectedBranchOption] = useState(
    policyToEdit?.branchId
      ? {
          value: String(policyToEdit.branchId?._id || policyToEdit.branchId),
          label: policyToEdit.branchId?.branchName || 'Selected Branch',
        }
      : null,
  )
  const [loadingCompanies, setLoadingCompanies] = useState(false)

  const [formData, setFormData] = useState({
    name: policyToEdit?.name || '',
    type: policyToEdit?.type || 'SHIFT_WISE',
    requiredDailyHours: policyToEdit?.requiredDailyHours ?? 8,
    shiftStartTime: policyToEdit?.shiftStartTime || '09:30',
    shiftEndTime: policyToEdit?.shiftEndTime || '18:30',
    lateArrivalPolicy: policyToEdit?.lateArrivalPolicy || {
      isEnabled: false,
      freeLateDaysPerMonth: 0,
      penaltyType: 'HALF_DAY_DEDUCTION',
      penaltyPercentage: 0
    },
    maxLateInMinutes: policyToEdit?.maxLateInMinutes ?? 15,
    halfDayAfterMinutes: policyToEdit?.halfDayAfterMinutes ?? 120,
    isOvertimeEnabled: policyToEdit?.isOvertimeEnabled ?? false,
    otThresholdMinutes: policyToEdit?.otThresholdMinutes ?? 60,
    autoCheckoutBufferMinutes: policyToEdit?.autoCheckoutBufferMinutes ?? 240,
    weeklyOffDays: policyToEdit?.weeklyOffDays || ['SUNDAY'],
    isGeofenceEnabled: policyToEdit?.isGeofenceEnabled ?? false,
    allowedGeofences: policyToEdit?.allowedGeofences || [],
    leaveTypes: policyToEdit?.leaveTypes || [
      { type: 'Casual Leave', count: 12, frequency: 'YEARLY' },
      { type: 'Sick Leave', count: 7, frequency: 'YEARLY' },
    ],
  })

  useEffect(() => {
    const info = getUserRoleInfo()
    setRoleInfo(info)

    if (info.role === 1) {
      setLoadingCompanies(true)
      fetchCompaniesList()
        .then((data) => {
          setCompanies(data)
          const compId = policyToEdit?.companyId?._id || policyToEdit?.companyId
          if (compId) {
            setSelectedCompanyId(compId)
          }
        })
        .finally(() => setLoadingCompanies(false))
    } else if (info.role === 2) {
      const compId = info.companyId
      setSelectedCompanyId(compId || '')
    } else if (info.role === 3) {
      setSelectedCompanyId(info.companyId || '')
      setSelectedBranchId(info.branchId || '')
    }
  }, [policyToEdit])

  const loadBranchOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? selectedCompanyId : roleInfo.companyId
      if (roleInfo.role === 1 && !compId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchBranchesDropdown({
        page,
        limit,
        search,
        companyId: compId,
      })
    },
    [roleInfo.role, roleInfo.companyId, selectedCompanyId],
  )

  const handleCompanyChange = (compId) => {
    setSelectedCompanyId(compId)
    setSelectedBranchId('')
    setSelectedBranchOption(null)
  }

  const handleBranchSelect = (option) => {
    setSelectedBranchOption(option)
    setSelectedBranchId(option ? option.value : '')
  }

  const initialMapCenter =
    policyToEdit?.allowedGeofences?.[0]?.latitude && policyToEdit?.allowedGeofences?.[0]?.longitude
      ? [
          parseFloat(policyToEdit.allowedGeofences[0].latitude),
          parseFloat(policyToEdit.allowedGeofences[0].longitude),
        ]
      : [21.1458, 79.0882]

  const [mapCenter, setMapCenter] = useState(initialMapCenter)
  const [gettingLocation, setGettingLocation] = useState(false)
  const [geofenceInput, setGeofenceInput] = useState({
    label: 'Main Office',
    latitude: '',
    longitude: '',
    radiusMeters: 100,
  })

  const toggleDay = (day) => {
    setFormData((prev) => {
      const exists = prev.weeklyOffDays.includes(day)
      return {
        ...prev,
        weeklyOffDays: exists
          ? prev.weeklyOffDays.filter((d) => d !== day)
          : [...prev.weeklyOffDays, day],
      }
    })
  }

  const addLeaveType = () => {
    setFormData((prev) => ({
      ...prev,
      leaveTypes: [...prev.leaveTypes, { type: 'Privilege Leave', count: 15, frequency: 'YEARLY' }],
    }))
  }

  const updateLeaveType = (index, field, value) => {
    setFormData((prev) => {
      const updated = [...prev.leaveTypes]
      updated[index][field] = value
      return { ...prev, leaveTypes: updated }
    })
  }

  const removeLeaveType = (index) => {
    setFormData((prev) => ({
      ...prev,
      leaveTypes: prev.leaveTypes.filter((_, i) => i !== index),
    }))
  }

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser')
      return
    }
    setGettingLocation(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGettingLocation(false)
        const lat = parseFloat(pos.coords.latitude.toFixed(6))
        const lng = parseFloat(pos.coords.longitude.toFixed(6))
        setGeofenceInput((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          label: prev.label || 'Office Location',
        }))
        setMapCenter([lat, lng])
      },
      (err) => {
        setGettingLocation(false)
        console.error('Geolocation error:', err)
        alert(`Unable to retrieve your location: ${err.message}`)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    )
  }

  const handleMapClick = (latlng) => {
    const lat = parseFloat(latlng.lat.toFixed(6))
    const lng = parseFloat(latlng.lng.toFixed(6))
    setGeofenceInput((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      label: prev.label || 'Selected Location',
    }))
    setMapCenter([lat, lng])
  }

  const addGeofence = () => {
    const lat = parseFloat(geofenceInput.latitude)
    const lng = parseFloat(geofenceInput.longitude)
    const radius = parseInt(geofenceInput.radiusMeters, 10) || 100

    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      alert(
        'Please enter or select valid latitude (-90 to 90) and longitude (-180 to 180) on the map.',
      )
      return
    }

    setFormData((prev) => ({
      ...prev,
      allowedGeofences: [
        ...prev.allowedGeofences,
        {
          label: geofenceInput.label?.trim() || `Geofence ${prev.allowedGeofences.length + 1}`,
          latitude: lat,
          longitude: lng,
          radiusMeters: radius,
        },
      ],
    }))
    setGeofenceInput({ label: '', latitude: '', longitude: '', radiusMeters: 100 })
  }

  const removeGeofence = (index) => {
    setFormData((prev) => ({
      ...prev,
      allowedGeofences: prev.allowedGeofences.filter((_, i) => i !== index),
    }))
  }

  const handleFocusGeofence = (gf) => {
    if (gf.latitude && gf.longitude) {
      setMapCenter([parseFloat(gf.latitude), parseFloat(gf.longitude)])
    }
  }

  const handleEditGeofence = (gf, index) => {
    setGeofenceInput({
      label: gf.label,
      latitude: gf.latitude,
      longitude: gf.longitude,
      radiusMeters: gf.radiusMeters || 100,
    })
    setMapCenter([parseFloat(gf.latitude), parseFloat(gf.longitude)])
    removeGeofence(index)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.name.trim()) {
      alert('Policy name is required')
      return
    }

    if (roleInfo.role === 1) {
      if (!selectedCompanyId) {
        alert('Please select a Company first')
        return
      }
      if (!selectedBranchId) {
        alert('Please select a Branch for this company')
        return
      }
    } else if (roleInfo.role === 2) {
      if (!selectedBranchId) {
        alert('Please select a Branch')
        return
      }
    }

    setLoading(true)
    try {
      const payload = {
        ...formData,
        companyId:
          roleInfo.role === 1 ? selectedCompanyId : roleInfo.companyId || selectedCompanyId,
        branchId: roleInfo.role === 3 ? roleInfo.branchId : selectedBranchId || undefined,
      }

      let res
      if (policyToEdit?._id) {
        res = await api.put(`/attendance-policy/${policyToEdit._id}`, payload)
        alert('Attendance Policy updated successfully!')
      } else {
        res = await api.post('/attendance-policy', payload)
        alert('Attendance Policy created successfully!')
      }

      if (onPolicyCreated) onPolicyCreated(res.data)
    } catch (error) {
      const msg = error.response?.data?.message || 'Error saving policy'
      alert('Failed: ' + msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '16px',
        border: '1px solid #e2e8f0',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05)',
        maxWidth: '750px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 120px)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid #edf2f7',
          padding: '24px 28px 16px 28px',
          flexShrink: 0,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '700', color: '#1a202c' }}>
            {policyToEdit ? 'Edit Attendance Policy' : 'Configure New Attendance Policy'}
          </h2>
          <p style={{ margin: '4px 0 0 0', color: '#718096', fontSize: '13px' }}>
            {policyToEdit
              ? 'Update branch policy parameters, shifts, grace limits and geo-tracking.'
              : 'Set work shifts, flexible hours, grace times, weekly offs and geofence restrictions.'}
          </p>
        </div>
        {onCancel && (
          <button
            onClick={onCancel}
            type="button"
            style={{
              background: '#f7fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '8px 12px',
              cursor: 'pointer',
              color: '#718096',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <FaTimes /> Close
          </button>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, overflow: 'hidden' }}
      >
        <div
          style={{
            padding: '20px 28px',
            overflowY: 'auto',
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: '22px',
          }}
        >
          {/* Scope / Branch Assignment Box */}
          {roleInfo.role === 1 && (
            <div
              style={{
                background: '#f8fafc',
                padding: '16px 18px',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '16px',
              }}
            >
              <div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#2d3748',
                    marginBottom: '6px',
                  }}
                >
                  <FaBuilding style={{ color: '#3182ce' }} /> Select Company *
                </label>
                <select
                  value={selectedCompanyId}
                  onChange={(e) => handleCompanyChange(e.target.value)}
                  required
                  disabled={loadingCompanies}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    background: '#ffffff',
                    cursor: 'pointer',
                  }}
                >
                  <option value="">
                    {loadingCompanies ? 'Loading companies...' : '-- Select Company --'}
                  </option>
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#2d3748',
                    marginBottom: '6px',
                  }}
                >
                  <FaCodeBranch style={{ color: '#805ad5' }} /> Select Branch *
                </label>
                <AsyncSelectDropdown
                  id="branch-select-role1"
                  isMulti={false}
                  value={selectedBranchOption}
                  onChange={handleBranchSelect}
                  loadOptions={loadBranchOptions}
                  dependencies={[selectedCompanyId, roleInfo.companyId]}
                  placeholder={
                    !selectedCompanyId ? 'First select a company' : 'Search or scroll branches...'
                  }
                  isDisabled={!selectedCompanyId}
                  isClearable={true}
                  limit={20}
                  noOptionsMessage={
                    !selectedCompanyId ? 'First select a company' : 'No branches found'
                  }
                />
              </div>
            </div>
          )}

          {roleInfo.role === 2 && (
            <div
              style={{
                background: '#f8fafc',
                padding: '16px 18px',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#2d3748',
                  marginBottom: '6px',
                }}
              >
                <FaCodeBranch style={{ color: '#805ad5' }} /> Select Branch *
              </label>
              <AsyncSelectDropdown
                id="branch-select-role2"
                isMulti={false}
                value={selectedBranchOption}
                onChange={handleBranchSelect}
                loadOptions={loadBranchOptions}
                dependencies={[roleInfo.companyId]}
                placeholder="Search or scroll branches..."
                isClearable={true}
                limit={20}
                noOptionsMessage="No branches found"
              />
              <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#718096' }}>
                This attendance policy will apply to staff belonging to the selected branch.
              </p>
            </div>
          )}

          {/* Name and Type */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#4a5568',
                  marginBottom: '6px',
                }}
              >
                Policy Name *
              </label>
              <input
                type="text"
                placeholder="e.g. General Corporate Shift"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e0',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                  outline: 'none',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#4a5568',
                  marginBottom: '6px',
                }}
              >
                Policy Shift Type *
              </label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e0',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                  background: '#fff',
                  cursor: 'pointer',
                }}
              >
                <option value="SHIFT_WISE">Shift-Wise (Fixed In/Out Times)</option>
                <option value="FLEXIBLE">Flexible (Daily Hour Requirement)</option>
              </select>
            </div>
          </div>

          {/* Shift Timings */}
          {formData.type === 'SHIFT_WISE' ? (
            <div
              style={{
                background: '#f8fafc',
                padding: '16px',
                borderRadius: '10px',
                border: '1px solid #e2e8f0',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '16px',
              }}
            >
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#4a5568',
                    marginBottom: '6px',
                  }}
                >
                  <FaClock style={{ marginRight: '6px', color: '#4299e1' }} /> Shift Start Time *
                </label>
                <input
                  type="time"
                  required
                  value={formData.shiftStartTime}
                  onChange={(e) => setFormData({ ...formData, shiftStartTime: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#4a5568',
                    marginBottom: '6px',
                  }}
                >
                  <FaClock style={{ marginRight: '6px', color: '#4299e1' }} /> Shift End Time *
                </label>
                <input
                  type="time"
                  required
                  value={formData.shiftEndTime}
                  onChange={(e) => setFormData({ ...formData, shiftEndTime: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          ) : (
            <div
              style={{
                background: '#f8fafc',
                padding: '16px',
                borderRadius: '10px',
                border: '1px solid #e2e8f0',
              }}
            >
              <label
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#4a5568',
                  marginBottom: '6px',
                }}
              >
                Required Daily Working Hours *
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="24"
                required
                value={formData.requiredDailyHours}
                onChange={(e) =>
                  setFormData({ ...formData, requiredDailyHours: parseFloat(e.target.value) })
                }
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e0',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          )}

          {/* Grace Times & Thresholds */}
          {/* Monthly Late Arrival Rules */}
          <div style={{ background: '#ebf4ff', padding: '16px', borderRadius: '10px', border: '1px solid #bee3f8' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div>
                <label style={{ fontSize: '14px', fontWeight: '700', color: '#2b6cb0' }}>Monthly Late Arrival Rules & Penalties</label>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#4a5568' }}>Automatically convert lates to half-days or full-days.</p>
              </div>
              <input
                type="checkbox"
                checked={formData.lateArrivalPolicy?.isEnabled || false}
                onChange={(e) => setFormData({ ...formData, lateArrivalPolicy: { ...formData.lateArrivalPolicy, isEnabled: e.target.checked } })}
                style={{ cursor: 'pointer', width: '18px', height: '18px' }}
              />
            </div>

            {formData.lateArrivalPolicy?.isEnabled && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#2c5282', marginBottom: '6px' }}>
                    Free Late Days/Month (Maaf)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.lateArrivalPolicy?.freeLateDaysPerMonth || 0}
                    onChange={(e) => setFormData({ ...formData, lateArrivalPolicy: { ...formData.lateArrivalPolicy, freeLateDaysPerMonth: parseInt(e.target.value, 10) } })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #bee3f8', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#2c5282', marginBottom: '6px' }}>
                    Penalty Type
                  </label>
                  <select
                    value={formData.lateArrivalPolicy?.penaltyType || 'HALF_DAY_DEDUCTION'}
                    onChange={(e) => setFormData({ ...formData, lateArrivalPolicy: { ...formData.lateArrivalPolicy, penaltyType: e.target.value } })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #bee3f8', fontSize: '14px', boxSizing: 'border-box', background: '#fff' }}
                  >
                    <option value="HALF_DAY_DEDUCTION">Convert to Half-Day</option>
                    <option value="FULL_DAY_DEDUCTION">Convert to Absent</option>
                    <option value="PERCENTAGE_DEDUCTION">Deduct % of Day</option>
                  </select>
                </div>
                {formData.lateArrivalPolicy?.penaltyType === 'PERCENTAGE_DEDUCTION' && (
                  <div style={{ gridColumn: 'span 2' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#2c5282', marginBottom: '6px' }}>
                      Penalty % Per Extra Late
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={formData.lateArrivalPolicy?.penaltyPercentage || 0}
                      onChange={(e) => setFormData({ ...formData, lateArrivalPolicy: { ...formData.lateArrivalPolicy, penaltyPercentage: parseFloat(e.target.value) } })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #bee3f8', fontSize: '14px', boxSizing: 'border-box' }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#4a5568',
                  marginBottom: '6px',
                }}
              >
                Late Arrival Grace Period (Minutes)
              </label>
              <input
                type="number"
                min="0"
                value={formData.maxLateInMinutes}
                onChange={(e) =>
                  setFormData({ ...formData, maxLateInMinutes: parseInt(e.target.value, 10) })
                }
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e0',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#4a5568',
                  marginBottom: '6px',
                }}
              >
                Half-Day Threshold (Minutes Late)
              </label>
              <input
                type="number"
                min="0"
                value={formData.halfDayAfterMinutes}
                onChange={(e) =>
                  setFormData({ ...formData, halfDayAfterMinutes: parseInt(e.target.value, 10) })
                }
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e0',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          {/* Overtime & Extended Hours Settings */}
          <div
            style={{
              background: '#f8fafc',
              padding: '18px 20px',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: formData.isOvertimeEnabled ? '16px' : '0',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '14px',
                    fontWeight: '700',
                    color: '#2d3748',
                  }}
                >
                  <FaClock style={{ color: '#d69e2e' }} /> Overtime (OT) & Auto-Checkout
                  Configuration
                </div>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#718096' }}>
                  Enable overtime calculations and auto-checkout buffer duration for staff.
                </p>
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: formData.isOvertimeEnabled ? '#2b6cb0' : '#718096',
                }}
              >
                <input
                  type="checkbox"
                  checked={formData.isOvertimeEnabled}
                  onChange={(e) =>
                    setFormData({ ...formData, isOvertimeEnabled: e.target.checked })
                  }
                  style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                />
                Enable Overtime (OT)
              </label>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '16px',
                paddingTop: '14px',
                borderTop: '1px solid #edf2f7',
              }}
            >
              {formData.isOvertimeEnabled && (
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '13px',
                      fontWeight: '600',
                      color: '#4a5568',
                      marginBottom: '6px',
                    }}
                  >
                    Minimum OT Threshold (Minutes) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="15"
                    placeholder="e.g. 60 (1 hour)"
                    value={formData.otThresholdMinutes}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        otThresholdMinutes: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '14px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <span
                    style={{
                      fontSize: '11px',
                      color: '#718096',
                      marginTop: '4px',
                      display: 'block',
                    }}
                  >
                    Extra minutes worked after shift before overtime starts counting.
                  </span>
                </div>
              )}

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#4a5568',
                    marginBottom: '6px',
                  }}
                >
                  Auto-Checkout Buffer (Minutes)
                </label>
                <input
                  type="number"
                  min="0"
                  step="30"
                  placeholder="e.g. 240 (4 hours)"
                  value={formData.autoCheckoutBufferMinutes}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      autoCheckoutBufferMinutes: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
                <span
                  style={{ fontSize: '11px', color: '#718096', marginTop: '4px', display: 'block' }}
                >
                  Buffer duration after shift end before automatic checkout is executed.
                </span>
              </div>
            </div>
          </div>

          {/* Weekly Off Days */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '13px',
                fontWeight: '600',
                color: '#4a5568',
                marginBottom: '8px',
              }}
            >
              <FaCalendarWeek style={{ marginRight: '6px', color: '#805ad5' }} /> Weekly Off Days
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {WEEK_DAYS.map((day) => {
                const isSelected = formData.weeklyOffDays.includes(day)
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '20px',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      border: isSelected ? '1px solid #805ad5' : '1px solid #e2e8f0',
                      background: isSelected ? '#805ad5' : '#f7fafc',
                      color: isSelected ? '#ffffff' : '#4a5568',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    {day}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Leave Allowances */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '8px',
              }}
            >
              <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>
                <FaSuitcaseRolling style={{ marginRight: '6px', color: '#38a169' }} /> Leave
                Allowances / Quotas
              </label>
              <button
                type="button"
                onClick={addLeaveType}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#3182ce',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <FaPlus /> Add Leave Type
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {formData.leaveTypes.map((lt, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    gap: '10px',
                    alignItems: 'center',
                    background: '#f8fafc',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #edf2f7',
                  }}
                >
                  <input
                    type="text"
                    placeholder="Leave Name"
                    value={lt.type}
                    onChange={(e) => updateLeaveType(idx, 'type', e.target.value)}
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e0',
                      fontSize: '13px',
                    }}
                  />
                  <input
                    type="number"
                    placeholder="Count"
                    value={lt.count}
                    onChange={(e) => updateLeaveType(idx, 'count', parseInt(e.target.value, 10))}
                    style={{
                      width: '80px',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e0',
                      fontSize: '13px',
                    }}
                  />
                  <select
                    value={lt.frequency}
                    onChange={(e) => updateLeaveType(idx, 'frequency', e.target.value)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e0',
                      fontSize: '13px',
                      background: '#fff',
                    }}
                  >
                    <option value="YEARLY">Yearly</option>
                    <option value="MONTHLY">Monthly</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeLeaveType(idx)}
                    style={{
                      background: '#fed7d7',
                      border: 'none',
                      color: '#c53030',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                    }}
                  >
                    <FaTrash />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Geofence Restrictions */}
          <div style={{ borderTop: '1px solid #edf2f7', paddingTop: '16px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '10px',
              }}
            >
              <label
                style={{
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#4a5568',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <FaMapMarkerAlt style={{ color: '#e53e3e' }} /> Geofence Verification
              </label>
              <input
                type="checkbox"
                id="geofence-toggle"
                checked={formData.isGeofenceEnabled}
                onChange={(e) => setFormData({ ...formData, isGeofenceEnabled: e.target.checked })}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
            </div>

            {formData.isGeofenceEnabled && (
              <div
                style={{
                  background: '#f8fafc',
                  padding: '16px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                {/* Header Bar with Info & Current Location Button */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <div>
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: '700',
                        color: '#2d3748',
                        display: 'block',
                      }}
                    >
                      Interactive Geofence Map
                    </span>
                    <span style={{ fontSize: '12px', color: '#718096' }}>
                      Click directly on the map or use GPS to set the center coordinates. Employees
                      must be inside one of these zones to mark attendance.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    disabled={gettingLocation}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      background: gettingLocation ? '#cbd5e0' : '#ebf8ff',
                      color: '#2b6cb0',
                      border: '1px solid #bee3f8',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: gettingLocation ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <FaCrosshairs
                      style={{ animation: gettingLocation ? 'spin 1s linear infinite' : 'none' }}
                    />
                    {gettingLocation ? 'Locating...' : 'Use My Current Location'}
                  </button>
                </div>

                {/* Leaflet Map with Google Tiles */}
                <div
                  style={{
                    height: '340px',
                    width: '100%',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    border: '1px solid #cbd5e0',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                    position: 'relative',
                  }}
                >
                  <MapContainer
                    center={mapCenter}
                    zoom={16}
                    scrollWheelZoom={true}
                    style={{ height: '100%', width: '100%' }}
                  >
                    <RecenterMap center={mapCenter} />
                    <MapClickHandler onMapClick={handleMapClick} />
                    <TileLayer
                      url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
                      attribution='&copy; <a href="https://www.google.com/maps">Google Maps</a>'
                    />

                    {/* Confirmed / Saved Geofences */}
                    {formData.allowedGeofences.map((gf, idx) => (
                      <React.Fragment key={idx}>
                        <Marker position={[gf.latitude, gf.longitude]} icon={officeIcon}>
                          <Popup>
                            <div style={{ fontSize: '12px', lineHeight: '1.4' }}>
                              <strong style={{ color: '#2b6cb0', fontSize: '13px' }}>
                                {gf.label}
                              </strong>
                              <br />
                              <strong>Lat:</strong> {gf.latitude}
                              <br />
                              <strong>Lng:</strong> {gf.longitude}
                              <br />
                              <strong>Radius:</strong> {gf.radiusMeters} meters
                            </div>
                          </Popup>
                        </Marker>
                        <Circle
                          center={[gf.latitude, gf.longitude]}
                          radius={gf.radiusMeters}
                          color="#2b6cb0"
                          fillColor="#3182ce"
                          fillOpacity={0.18}
                          weight={2}
                        />
                      </React.Fragment>
                    ))}

                    {/* Active / Draft Pin (Preview in dashed red circle) */}
                    {geofenceInput.latitude !== '' && geofenceInput.longitude !== '' && (
                      <React.Fragment>
                        <Marker
                          position={[
                            parseFloat(geofenceInput.latitude),
                            parseFloat(geofenceInput.longitude),
                          ]}
                          icon={officeIcon}
                        >
                          <Popup>
                            <div style={{ fontSize: '12px' }}>
                              <strong style={{ color: '#c53030' }}>
                                {geofenceInput.label || 'Selected Location'}
                              </strong>
                              <br />
                              Lat: {geofenceInput.latitude}, Lng: {geofenceInput.longitude}
                              <br />
                              Radius: {geofenceInput.radiusMeters}m
                            </div>
                          </Popup>
                        </Marker>
                        <Circle
                          center={[
                            parseFloat(geofenceInput.latitude),
                            parseFloat(geofenceInput.longitude),
                          ]}
                          radius={parseInt(geofenceInput.radiusMeters, 10) || 100}
                          color="#e53e3e"
                          fillColor="#f56565"
                          fillOpacity={0.25}
                          weight={2}
                          dashArray="6, 6"
                        />
                      </React.Fragment>
                    )}
                  </MapContainer>
                </div>

                {/* Geofence Coordinate Inputs */}
                <div
                  style={{
                    background: '#ffffff',
                    padding: '14px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: '12px',
                      alignItems: 'flex-end',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          fontSize: '11px',
                          fontWeight: '600',
                          color: '#4a5568',
                          display: 'block',
                          marginBottom: '4px',
                        }}
                      >
                        Location Label
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Head Office / Branch Gate"
                        value={geofenceInput.label}
                        onChange={(e) =>
                          setGeofenceInput({ ...geofenceInput, label: e.target.value })
                        }
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          fontSize: '11px',
                          fontWeight: '600',
                          color: '#4a5568',
                          display: 'block',
                          marginBottom: '4px',
                        }}
                      >
                        Latitude
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="Click on map or type"
                        value={geofenceInput.latitude}
                        onChange={(e) => {
                          const val = e.target.value
                          setGeofenceInput({ ...geofenceInput, latitude: val })
                          if (
                            val &&
                            !isNaN(val) &&
                            geofenceInput.longitude &&
                            !isNaN(geofenceInput.longitude)
                          ) {
                            setMapCenter([parseFloat(val), parseFloat(geofenceInput.longitude)])
                          }
                        }}
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          fontSize: '11px',
                          fontWeight: '600',
                          color: '#4a5568',
                          display: 'block',
                          marginBottom: '4px',
                        }}
                      >
                        Longitude
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="Click on map or type"
                        value={geofenceInput.longitude}
                        onChange={(e) => {
                          const val = e.target.value
                          setGeofenceInput({ ...geofenceInput, longitude: val })
                          if (
                            val &&
                            !isNaN(val) &&
                            geofenceInput.latitude &&
                            !isNaN(geofenceInput.latitude)
                          ) {
                            setMapCenter([parseFloat(geofenceInput.latitude), parseFloat(val)])
                          }
                        }}
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          fontSize: '11px',
                          fontWeight: '600',
                          color: '#4a5568',
                          display: 'block',
                          marginBottom: '4px',
                        }}
                      >
                        Radius (Meters)
                      </label>
                      <input
                        type="number"
                        min="10"
                        max="10000"
                        placeholder="100"
                        value={geofenceInput.radiusMeters}
                        onChange={(e) =>
                          setGeofenceInput({ ...geofenceInput, radiusMeters: e.target.value })
                        }
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>

                  {/* Radius Presets and Add Button */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      marginTop: '12px',
                      paddingTop: '10px',
                      borderTop: '1px solid #edf2f7',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: '11px', color: '#718096', fontWeight: '600' }}>
                        Quick Radius:
                      </span>
                      {[50, 100, 200, 500, 1000].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setGeofenceInput({ ...geofenceInput, radiusMeters: r })}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '12px',
                            border:
                              Number(geofenceInput.radiusMeters) === r
                                ? '1px solid #3182ce'
                                : '1px solid #e2e8f0',
                            background:
                              Number(geofenceInput.radiusMeters) === r ? '#ebf8ff' : '#f7fafc',
                            color: Number(geofenceInput.radiusMeters) === r ? '#2b6cb0' : '#4a5568',
                            fontSize: '11px',
                            fontWeight: '600',
                            cursor: 'pointer',
                          }}
                        >
                          {r}m
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={addGeofence}
                      style={{
                        background: '#3182ce',
                        color: 'white',
                        border: 'none',
                        padding: '9px 18px',
                        borderRadius: '8px',
                        fontSize: '13px',
                        fontWeight: '600',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 4px rgba(49, 130, 206, 0.3)',
                      }}
                    >
                      <FaPlus /> Add Geofence Zone
                    </button>
                  </div>
                </div>

                {/* Configured Geofences List */}
                <div>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: '700',
                      color: '#4a5568',
                      marginBottom: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <FaMapMarkerAlt style={{ color: '#3182ce' }} />
                    Configured Allowed Zones ({formData.allowedGeofences.length})
                  </div>

                  {formData.allowedGeofences.length === 0 ? (
                    <div
                      style={{
                        background: '#ffffff',
                        padding: '16px',
                        borderRadius: '8px',
                        border: '1px dashed #cbd5e0',
                        textAlign: 'center',
                        fontSize: '12px',
                        color: '#a0aec0',
                      }}
                    >
                      No geofences added yet. Click on the map above or enter coordinates, then
                      click &quot;Add Geofence Zone&quot;.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {formData.allowedGeofences.map((gf, idx) => (
                        <div
                          key={idx}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '8px',
                            background: '#ffffff',
                            padding: '10px 14px',
                            borderRadius: '8px',
                            border: '1px solid #edf2f7',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                background: '#ebf8ff',
                                color: '#3182ce',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '14px',
                                flexShrink: 0,
                              }}
                            >
                              <FaMapMarkerAlt />
                            </div>
                            <div>
                              <div
                                style={{ fontSize: '13px', fontWeight: '700', color: '#2d3748' }}
                              >
                                {gf.label}
                              </div>
                              <div style={{ fontSize: '11px', color: '#718096' }}>
                                Lat: {gf.latitude}, Lng: {gf.longitude}
                              </div>
                            </div>
                            <span
                              style={{
                                marginLeft: '8px',
                                fontSize: '11px',
                                fontWeight: '600',
                                background: '#e6fffa',
                                color: '#234e52',
                                padding: '2px 8px',
                                borderRadius: '12px',
                                border: '1px solid #b2f5ea',
                              }}
                            >
                              {gf.radiusMeters}m radius
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button
                              type="button"
                              onClick={() => handleFocusGeofence(gf)}
                              title="Focus on Map"
                              style={{
                                background: '#edf2f7',
                                border: 'none',
                                color: '#4a5568',
                                padding: '6px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <FaEye /> Focus
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditGeofence(gf, idx)}
                              title="Edit coordinates or radius"
                              style={{
                                background: '#feebc8',
                                border: 'none',
                                color: '#c05621',
                                padding: '6px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <FaEdit /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => removeGeofence(idx)}
                              title="Delete Zone"
                              style={{
                                background: '#fed7d7',
                                border: 'none',
                                color: '#c53030',
                                padding: '6px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <FaTrash />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '12px',
            padding: '16px 28px',
            borderTop: '1px solid #edf2f7',
            flexShrink: 0,
            background: '#f8fafc',
            borderRadius: '0 0 16px 16px',
          }}
        >
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              style={{
                padding: '12px 24px',
                background: '#edf2f7',
                color: '#4a5568',
                borderRadius: '8px',
                border: 'none',
                fontWeight: '600',
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '12px 28px',
              background: 'linear-gradient(135deg, #3182ce 0%, #2b6cb0 100%)',
              color: 'white',
              borderRadius: '8px',
              border: 'none',
              fontWeight: '600',
              fontSize: '14px',
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(49, 130, 206, 0.3)',
            }}
          >
            <FaCheck />{' '}
            {loading
              ? 'Saving Policy...'
              : policyToEdit
                ? 'Update Policy'
                : 'Save Attendance Policy'}
          </button>
        </div>
      </form>
    </div>
  )
}

CreatePolicy.propTypes = {
  onPolicyCreated: PropTypes.func,
  onCancel: PropTypes.func,
  policyToEdit: PropTypes.object,
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/AttendancePolicies/index.js`
```js
import React, { useState, useEffect } from 'react'
import api from '../api/v2Api'
import CreatePolicy from './CreatePolicy'
import { getUserRoleInfo, fetchCompaniesList, fetchBranchesList } from '../utils/scopeHelper'
import {
  FaPlus,
  FaSearch,
  FaClock,
  FaTrash,
  FaEye,
  FaEdit,
  FaShieldAlt,
  FaCalendarWeek,
  FaSuitcaseRolling,
  FaCheckCircle,
  FaTimes,
  FaSyncAlt,
  FaBuilding,
  FaCodeBranch,
  FaMapMarkerAlt,
} from 'react-icons/fa'

export default function AttendancePolicies() {
  const [policies, setPolicies] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('ALL')
  const [showCreate, setShowCreate] = useState(false)
  const [selectedPolicy, setSelectedPolicy] = useState(null)
  const [editingPolicy, setEditingPolicy] = useState(null)
  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null })

  const fetchPolicies = async () => {
    setLoading(true)
    try {
      const res = await api.get('/attendance-policy')
      const data = Array.isArray(res.data) ? res.data : res.data?.data || []
      setPolicies(data)
    } catch (err) {
      console.error('Failed to fetch attendance policies:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setRoleInfo(getUserRoleInfo())
    fetchPolicies()
  }, [])

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete policy "${name}"?`)) return
    try {
      await api.delete(`/attendance-policy/${id}`)
      setPolicies((prev) => prev.filter((p) => p._id !== id))
      alert('Policy deleted successfully')
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting policy')
    }
  }

  const filtered = policies.filter((p) => {
    const matchesSearch = p.name?.toLowerCase().includes(search.toLowerCase())
    const matchesType = filterType === 'ALL' || p.type === filterType
    return matchesSearch && matchesType
  })

  return (
    <div
      style={{
        fontFamily: 'Inter, -apple-system, sans-serif',
        maxWidth: '1400px',
        margin: '0 auto',
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c', margin: 0 }}>
            Attendance Policies
          </h1>
          <p style={{ margin: '4px 0 0 0', color: '#718096', fontSize: '14px' }}>
            Define working hours, flexible shifts, grace periods and geo-tracking rules for staff.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <button
            onClick={fetchPolicies}
            style={{
              padding: '10px 14px',
              background: '#f7fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              cursor: 'pointer',
              color: '#4a5568',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: '600',
            }}
            title="Refresh List"
          >
            <FaSyncAlt /> Refresh
          </button>
          <button
            onClick={() => {
              if (showCreate) {
                setShowCreate(false)
                setEditingPolicy(null)
              } else {
                setEditingPolicy(null)
                setShowCreate(true)
              }
            }}
            style={{
              padding: '10px 20px',
              background: showCreate
                ? '#e2e8f0'
                : 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
              color: showCreate ? '#2d3748' : '#ffffff',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: showCreate ? 'none' : '0 4px 12px rgba(49, 130, 206, 0.3)',
            }}
          >
            {showCreate ? <FaTimes /> : <FaPlus />}{' '}
            {showCreate ? 'Back to Policies' : 'Create Policy'}
          </button>
        </div>
      </div>

      {/* Create / Edit Modal Popup */}
      {showCreate && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <CreatePolicy
            policyToEdit={editingPolicy}
            onPolicyCreated={(savedPolicy) => {
              if (editingPolicy) {
                setPolicies((prev) => prev.map((p) => (p._id === savedPolicy._id ? savedPolicy : p)))
              } else {
                setPolicies((prev) => [savedPolicy, ...prev])
              }
              setEditingPolicy(null)
              setShowCreate(false)
            }}
            onCancel={() => {
              setEditingPolicy(null)
              setShowCreate(false)
            }}
          />
        </div>
      )}

      <>
          {/* Controls: Search and Filters */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
              marginBottom: '24px',
              background: '#ffffff',
              padding: '16px 20px',
              borderRadius: '12px',
              border: '1px solid #edf2f7',
              boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
            }}
          >
            {/* Search Box */}
            <div
              style={{
                position: 'relative',
                minWidth: '280px',
                flex: '1',
                maxWidth: '400px',
              }}
            >
              <FaSearch
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#a0aec0',
                }}
              />
              <input
                type="text"
                placeholder="Search policies by name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px 9px 36px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                  outline: 'none',
                }}
              />
            </div>

            {/* Filter Pills */}
            <div style={{ display: 'flex', gap: '8px' }}>
              {['ALL', 'SHIFT_WISE', 'FLEXIBLE'].map((type) => {
                const isActive = filterType === type
                return (
                  <button
                    key={type}
                    onClick={() => setFilterType(type)}
                    style={{
                      padding: '7px 16px',
                      borderRadius: '20px',
                      fontSize: '13px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      border: isActive ? '1px solid #3182ce' : '1px solid #e2e8f0',
                      background: isActive ? '#ebf8ff' : '#ffffff',
                      color: isActive ? '#2b6cb0' : '#4a5568',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {type === 'ALL'
                      ? 'All Policies'
                      : type === 'SHIFT_WISE'
                        ? 'Shift Wise'
                        : 'Flexible'}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Cards Grid */}
          {loading ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: '#718096' }}>
              <FaSyncAlt
                style={{
                  animation: 'spin 1s linear infinite',
                  fontSize: '24px',
                  marginBottom: '12px',
                }}
              />
              <p>Loading attendance policies...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '60px 20px',
                background: '#ffffff',
                borderRadius: '16px',
                border: '1px dashed #cbd5e0',
              }}
            >
              <FaClock style={{ fontSize: '48px', color: '#cbd5e0', marginBottom: '16px' }} />
              <h3
                style={{
                  fontSize: '18px',
                  fontWeight: '700',
                  color: '#2d3748',
                  margin: '0 0 8px 0',
                }}
              >
                No Attendance Policies Found
              </h3>
              <p style={{ color: '#718096', fontSize: '14px', margin: '0 0 20px 0' }}>
                {search
                  ? 'Try modifying your search or filters.'
                  : 'Get started by creating your first attendance policy.'}
              </p>
              <button
                onClick={() => setShowCreate(true)}
                style={{
                  padding: '10px 20px',
                  background: '#3182ce',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                + Create Policy
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
                gap: '20px',
              }}
            >
              {filtered.map((p) => {
                const isFlexible = p.type === 'FLEXIBLE'
                return (
                  <div
                    key={p._id}
                    style={{
                      background: '#ffffff',
                      borderRadius: '16px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.03)',
                      padding: '22px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    }}
                  >
                    <div>
                      {/* Card Header */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          marginBottom: '14px',
                        }}
                      >
                        <div>
                          <h3
                            style={{
                              margin: 0,
                              fontSize: '17px',
                              fontWeight: '700',
                              color: '#2d3748',
                            }}
                          >
                            {p.name}
                          </h3>
                          <div
                            style={{
                              display: 'flex',
                              gap: '6px',
                              flexWrap: 'wrap',
                              marginTop: '6px',
                            }}
                          >
                            {p.branchId && (
                              <span
                                style={{
                                  padding: '2px 8px',
                                  background: '#f3e8ff',
                                  color: '#6b46c1',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: '600',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <FaCodeBranch /> {p.branchId?.branchName || 'Branch Policy'}
                              </span>
                            )}
                            {p.companyId && roleInfo.role === 1 && (
                              <span
                                style={{
                                  padding: '2px 8px',
                                  background: '#ebf8ff',
                                  color: '#2b6cb0',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: '600',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <FaBuilding /> {p.companyId?.companyName || 'Company'}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          style={{
                            padding: '4px 10px',
                            background: isFlexible ? '#e6fffa' : '#ebf8ff',
                            color: isFlexible ? '#234e52' : '#2b6cb0',
                            borderRadius: '20px',
                            fontSize: '11px',
                            fontWeight: '700',
                            letterSpacing: '0.5px',
                            textTransform: 'uppercase',
                          }}
                        >
                          {p.type}
                        </span>
                      </div>

                      {/* Main Timing Highlight */}
                      <div
                        style={{
                          background: '#f8fafc',
                          padding: '12px 16px',
                          borderRadius: '10px',
                          border: '1px solid #edf2f7',
                          marginBottom: '16px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                        }}
                      >
                        <div
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '8px',
                            background: isFlexible ? '#e6fffa' : '#ebf8ff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: isFlexible ? '#319795' : '#3182ce',
                            fontSize: '18px',
                          }}
                        >
                          <FaClock />
                        </div>
                        <div>
                          <div style={{ fontSize: '12px', color: '#718096' }}>
                            Working Requirement
                          </div>
                          <div style={{ fontSize: '15px', fontWeight: '700', color: '#1a202c' }}>
                            {isFlexible
                              ? `${p.requiredDailyHours || 8} Hours / Day`
                              : `${p.shiftStartTime || '09:30'} - ${p.shiftEndTime || '18:30'}`}
                          </div>
                        </div>
                      </div>

                      {/* Policy Feature Badges */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: '8px',
                          marginBottom: '16px',
                        }}
                      >
                        <div style={{ fontSize: '12px', color: '#4a5568' }}>
                          <span style={{ color: '#718096' }}>Grace In:</span>{' '}
                          <strong>{p.maxLateInMinutes || 15}m</strong>
                        </div>
                        <div style={{ fontSize: '12px', color: '#4a5568' }}>
                          <span style={{ color: '#718096' }}>Monthly Maaf:</span>{' '}
                          <strong>{p.lateArrivalPolicy?.freeLateDaysPerMonth || p.monthlyLateMaafDays || 0} Days</strong>
                        </div>
                        <div style={{ fontSize: '12px', color: '#4a5568' }}>
                          <span style={{ color: '#718096' }}>Half Day:</span>{' '}
                          <strong>{p.halfDayAfterMinutes || 120}m</strong>
                        </div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: '#4a5568',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <FaShieldAlt
                            style={{ color: p.isGeofenceEnabled ? '#38a169' : '#a0aec0' }}
                          />
                          <span>{p.isGeofenceEnabled ? 'Geofence Active' : 'No Geofence'}</span>
                        </div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: '#4a5568',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <FaCalendarWeek style={{ color: '#805ad5' }} />
                          <span>{p.weeklyOffDays?.length || 1} Off Days</span>
                        </div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: '#4a5568',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <FaClock style={{ color: p.isOvertimeEnabled ? '#d69e2e' : '#a0aec0' }} />
                          <span>
                            {p.isOvertimeEnabled
                              ? `OT: ${p.otThresholdMinutes || 60}m`
                              : 'OT Disabled'}
                          </span>
                        </div>
                        <div style={{ fontSize: '12px', color: '#4a5568' }}>
                          <span style={{ color: '#718096' }}>Buffer:</span>{' '}
                          <strong>{p.autoCheckoutBufferMinutes || 240}m</strong>
                        </div>
                      </div>

                      {p.lateArrivalPolicy?.isEnabled && (
                        <div style={{ background: '#fffaf0', padding: '10px', borderRadius: '8px', border: '1px solid #feebc8', marginBottom: '16px' }}>
                          <div style={{ fontSize: '11px', color: '#dd6b20', fontWeight: '700', textTransform: 'uppercase', marginBottom: '4px' }}>
                            LATE ARRIVAL POLICY
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                            <span style={{ color: '#718096' }}>Free Lates (Maaf):</span>
                            <strong>{p.lateArrivalPolicy.freeLateDaysPerMonth} Days</strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginTop: '2px' }}>
                            <span style={{ color: '#718096' }}>Penalty Rule:</span>
                            <strong style={{ color: '#c53030' }}>
                              {p.lateArrivalPolicy.penaltyType === 'HALF_DAY_DEDUCTION' && 'Half-Day Deduction'}
                              {p.lateArrivalPolicy.penaltyType === 'FULL_DAY_DEDUCTION' && 'Full-Day Deduction'}
                              {p.lateArrivalPolicy.penaltyType === 'PERCENTAGE_DEDUCTION' && `Deduct ${p.lateArrivalPolicy.penaltyPercentage}%`}
                            </strong>
                          </div>
                        </div>
                      )}

                      {/* Weekly Off Days Pills */}
                      {p.weeklyOffDays && p.weeklyOffDays.length > 0 && (
                        <div style={{ marginBottom: '16px' }}>
                          <div
                            style={{
                              fontSize: '11px',
                              color: '#a0aec0',
                              marginBottom: '4px',
                              textTransform: 'uppercase',
                              fontWeight: '600',
                            }}
                          >
                            Weekly Offs
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {p.weeklyOffDays.map((d) => (
                              <span
                                key={d}
                                style={{
                                  padding: '2px 8px',
                                  background: '#edf2f7',
                                  color: '#4a5568',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: '600',
                                }}
                              >
                                {d.slice(0, 3)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Card Actions */}
                    <div
                      style={{
                        borderTop: '1px solid #edf2f7',
                        paddingTop: '14px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <button
                        onClick={() => setSelectedPolicy(p)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#3182ce',
                          fontSize: '13px',
                          fontWeight: '600',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FaEye /> View Config
                      </button>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          onClick={() => {
                            setEditingPolicy(p)
                            setShowCreate(true)
                          }}
                          style={{
                            background: '#edf2f7',
                            border: '1px solid #cbd5e0',
                            color: '#2b6cb0',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <FaEdit /> Edit
                        </button>
                        <button
                          onClick={() => handleDelete(p._id, p.name)}
                          style={{
                            background: '#fff5f5',
                            border: '1px solid #fed7d7',
                            color: '#e53e3e',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <FaTrash /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>

      {/* Details Modal */}
      {selectedPolicy && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '600px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>
                {selectedPolicy.name}
              </h3>
              <button
                onClick={() => setSelectedPolicy(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '18px',
                  cursor: 'pointer',
                  color: '#718096',
                }}
              >
                <FaTimes />
              </button>
            </div>

            <div
              style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '14px' }}
            >
              <div>
                <strong>Type:</strong> {selectedPolicy.type}
              </div>
              <div>
                <strong>Work Hours:</strong>{' '}
                {selectedPolicy.type === 'FLEXIBLE'
                  ? `${selectedPolicy.requiredDailyHours} hours/day`
                  : `${selectedPolicy.shiftStartTime} - ${selectedPolicy.shiftEndTime}`}
              </div>
              <div>
                <strong>Grace In:</strong> {selectedPolicy.maxLateInMinutes} minutes
              </div>
              <div>
                <strong>Half-Day After:</strong> {selectedPolicy.halfDayAfterMinutes} minutes
              </div>
              <div>
                <strong>Weekly Off Days:</strong>{' '}
                {selectedPolicy.weeklyOffDays?.join(', ') || 'None'}
              </div>
              <div>
                <strong>Overtime (OT):</strong>{' '}
                {selectedPolicy.isOvertimeEnabled
                  ? `Enabled (Threshold: ${selectedPolicy.otThresholdMinutes || 60} mins)`
                  : 'Disabled'}
              </div>
              <div>
                <strong>Auto Checkout Buffer:</strong>{' '}
                {selectedPolicy.autoCheckoutBufferMinutes || 240} minutes
              </div>

              {selectedPolicy.leaveTypes && selectedPolicy.leaveTypes.length > 0 && (
                <div>
                  <strong>Configured Leaves:</strong>
                  <ul style={{ margin: '6px 0 0 0', paddingLeft: '20px' }}>
                    {selectedPolicy.leaveTypes.map((l, i) => (
                      <li key={i}>
                        {l.type}: {l.count} days ({l.frequency})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedPolicy.isGeofenceEnabled && selectedPolicy.allowedGeofences?.length > 0 && (
                <div>
                  <strong
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginBottom: '8px',
                    }}
                  >
                    <FaMapMarkerAlt style={{ color: '#e53e3e' }} /> Allowed Geofence Zones (
                    {selectedPolicy.allowedGeofences.length}):
                  </strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {selectedPolicy.allowedGeofences.map((g, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          background: '#f7fafc',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          border: '1px solid #edf2f7',
                          fontSize: '13px',
                        }}
                      >
                        <div>
                          <strong>{g.label || `Zone ${i + 1}`}</strong>
                          <span style={{ color: '#718096', fontSize: '11px', marginLeft: '8px' }}>
                            ({g.latitude}, {g.longitude})
                          </span>
                        </div>
                        <span
                          style={{
                            background: '#e6fffa',
                            color: '#234e52',
                            fontSize: '11px',
                            fontWeight: '600',
                            padding: '2px 8px',
                            borderRadius: '10px',
                            border: '1px solid #b2f5ea',
                          }}
                        >
                          {g.radiusMeters}m radius
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginTop: '24px', textAlign: 'right' }}>
              <button
                onClick={() => setSelectedPolicy(null)}
                style={{
                  padding: '8px 18px',
                  background: '#3182ce',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/EmployeeRoster/GeofenceMapPicker.js`
```js
import React, { useState, useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Circle, Popup, useMapEvents, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { FaCrosshairs } from 'react-icons/fa'

import locationPin from '../../../../assets/location.png'

// Make sure you have a valid icon URL, or fallback to a standard Leaflet marker.
// We'll use a generic color marker since we don't know the exact path here, or use default.
const officeIcon = L.icon({
  iconUrl: locationPin,
  iconSize: [36, 36],
  iconAnchor: [18, 36],
  popupAnchor: [0, -32],
})

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click: (e) => {
      onMapClick(e.latlng)
    },
  })
  return null
}

function RecenterMap({ center }) {
  const map = useMap()
  useEffect(() => {
    if (center && center[0] && center[1] && !isNaN(center[0]) && !isNaN(center[1])) {
      map.setView(center, 16)
    }
  }, [center, map])
  return null
}

export default function GeofenceMapPicker({ customGeofences, onChange, disabled }) {
  // If we have an existing geofence, use it as center, else default to India center
  const initialMapCenter = customGeofences?.[0]?.latitude && customGeofences?.[0]?.longitude
      ? [parseFloat(customGeofences[0].latitude), parseFloat(customGeofences[0].longitude)]
      : [21.1458, 79.0882]

  const [mapCenter, setMapCenter] = useState(initialMapCenter)
  const [gettingLocation, setGettingLocation] = useState(false)
  const [geofenceInput, setGeofenceInput] = useState({
    label: 'Custom Site',
    latitude: '',
    longitude: '',
    radiusMeters: 100,
  })

  const handleUseCurrentLocation = (e) => {
    e.preventDefault();
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser')
      return
    }
    setGettingLocation(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGettingLocation(false)
        const lat = parseFloat(pos.coords.latitude.toFixed(6))
        const lng = parseFloat(pos.coords.longitude.toFixed(6))
        setGeofenceInput((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          label: prev.label || 'Current Location',
        }))
        setMapCenter([lat, lng])
      },
      (err) => {
        setGettingLocation(false)
        console.error('Geolocation error:', err)
        alert(`Unable to retrieve your location: ${err.message}`)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    )
  }

  const handleMapClick = (latlng) => {
    if (disabled) return;
    const lat = parseFloat(latlng.lat.toFixed(6))
    const lng = parseFloat(latlng.lng.toFixed(6))
    setGeofenceInput((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      label: prev.label || 'Selected Location',
    }))
    setMapCenter([lat, lng])
  }

  const addGeofence = (e) => {
    e.preventDefault();
    const lat = parseFloat(geofenceInput.latitude)
    const lng = parseFloat(geofenceInput.longitude)
    const radius = parseInt(geofenceInput.radiusMeters, 10) || 100

    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      alert('Please enter or select valid latitude and longitude on the map.')
      return
    }

    const newGf = { latitude: lat, longitude: lng, radiusMeters: radius, label: geofenceInput.label }
    onChange([...(customGeofences || []), newGf])
    setGeofenceInput({ label: 'Custom Site', latitude: '', longitude: '', radiusMeters: 100 })
  }

  const removeGeofence = (e, index) => {
    e.preventDefault();
    const updated = [...(customGeofences || [])]
    updated.splice(index, 1)
    onChange(updated)
  }

  return (
    <div style={{ marginTop: '16px', background: '#f7fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <label style={{ fontSize: '13px', fontWeight: '700', color: '#2d3748' }}>
          Custom Geofence (Employee Override)
        </label>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={gettingLocation || disabled}
          style={{
            background: '#ebf8ff',
            color: '#3182ce',
            border: '1px solid #bee3f8',
            padding: '6px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: '600',
            cursor: gettingLocation || disabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <FaCrosshairs />
          {gettingLocation ? 'Finding...' : 'Use Current Location'}
        </button>
      </div>

      <div style={{ height: '300px', width: '100%', borderRadius: '10px', overflow: 'hidden', border: '1px solid #cbd5e0', marginBottom: '16px' }}>
        <MapContainer center={mapCenter} zoom={16} scrollWheelZoom={true} style={{ height: '100%', width: '100%' }}>
          <RecenterMap center={mapCenter} />
          <MapClickHandler onMapClick={handleMapClick} />
          <TileLayer
            url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
            attribution='&copy; Google Maps'
          />

          {/* Confirmed / Saved Geofences */}
          {(customGeofences || []).map((gf, idx) => (
            <React.Fragment key={idx}>
              <Marker position={[gf.latitude, gf.longitude]} icon={officeIcon}>
                <Popup>
                  <div style={{ fontSize: '12px' }}>
                    <strong style={{ color: '#2b6cb0' }}>{gf.label}</strong>
                    <br />
                    Radius: {gf.radiusMeters} meters
                  </div>
                </Popup>
              </Marker>
              <Circle
                center={[gf.latitude, gf.longitude]}
                radius={gf.radiusMeters}
                color="#2b6cb0"
                fillColor="#3182ce"
                fillOpacity={0.18}
                weight={2}
              />
            </React.Fragment>
          ))}

          {/* Active / Draft Pin (Preview) */}
          {geofenceInput.latitude !== '' && geofenceInput.longitude !== '' && (
            <React.Fragment>
              <Marker position={[parseFloat(geofenceInput.latitude), parseFloat(geofenceInput.longitude)]} icon={officeIcon}>
                <Popup>
                  <div style={{ fontSize: '12px' }}>
                    <strong style={{ color: '#c53030' }}>{geofenceInput.label || 'Selected'}</strong>
                    <br />
                    Radius: {geofenceInput.radiusMeters}m
                  </div>
                </Popup>
              </Marker>
              <Circle
                center={[parseFloat(geofenceInput.latitude), parseFloat(geofenceInput.longitude)]}
                radius={parseInt(geofenceInput.radiusMeters, 10) || 100}
                color="#e53e3e"
                fillColor="#f56565"
                fillOpacity={0.25}
                weight={2}
                dashArray="6, 6"
              />
            </React.Fragment>
          )}
        </MapContainer>
      </div>

      {/* Geofence Coordinate Inputs */}
      {!disabled && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr auto', gap: '8px', alignItems: 'flex-end', marginBottom: '16px' }}>
          <div>
            <label style={{ fontSize: '11px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '4px' }}>Label</label>
            <input type="text" placeholder="e.g. Client Site" value={geofenceInput.label} onChange={e => setGeofenceInput({...geofenceInput, label: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '11px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '4px' }}>Lat</label>
            <input type="number" step="any" placeholder="Latitude" value={geofenceInput.latitude} onChange={e => setGeofenceInput({...geofenceInput, latitude: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '11px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '4px' }}>Lng</label>
            <input type="number" step="any" placeholder="Longitude" value={geofenceInput.longitude} onChange={e => setGeofenceInput({...geofenceInput, longitude: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '11px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '4px' }}>Radius (m)</label>
            <input type="number" min="10" placeholder="100" value={geofenceInput.radiusMeters} onChange={e => setGeofenceInput({...geofenceInput, radiusMeters: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }} />
          </div>
          <button type="button" onClick={addGeofence} style={{ background: '#3182ce', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: 'pointer', height: '35px' }}>
            Add
          </button>
        </div>
      )}

      {/* List Added Geofences */}
      {(customGeofences || []).length > 0 && (
        <div style={{ marginTop: '12px' }}>
          <label style={{ fontSize: '12px', fontWeight: '600', color: '#4a5568', marginBottom: '8px', display: 'block' }}>Assigned Custom Geofences:</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {customGeofences.map((gf, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff', padding: '8px 12px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '13px' }}>
                <div>
                  <strong style={{ color: '#2d3748' }}>{gf.label}</strong>
                  <span style={{ color: '#718096', marginLeft: '8px', fontSize: '12px' }}>
                    ({gf.latitude}, {gf.longitude}) â€¢ {gf.radiusMeters}m radius
                  </span>
                </div>
                {!disabled && (
                  <button type="button" onClick={(e) => removeGeofence(e, idx)} style={{ background: 'transparent', color: '#e53e3e', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: '600' }}>
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/EmployeeRoster/index.js`
```js
import React, { useState, useEffect, useCallback, useMemo } from 'react'
import api from '../api/v2Api'
import AsyncSelectDropdown from '../../../componet/AsyncSelectDropdown'
import {
  getUserRoleInfo,
  fetchCompaniesList,
  fetchBranchesList,
  fetchBranchesDropdown,
  fetchSupervisorsDropdown,
  fetchSalesmenDropdown,
} from '../utils/scopeHelper'
import {
  FaUserCheck,
  FaUserTimes,
  FaSearch,
  FaUserTie,
  FaBuilding,
  FaCodeBranch,
  FaEye,
  FaEdit,
  FaPlus,
  FaTimes,
  FaCheck,
  FaSyncAlt,
  FaFileInvoiceDollar,
  FaClock,
  FaUsers,
  FaUserShield,
  FaTags,
  FaMapMarkerAlt,
  FaLayerGroup,
  FaSun,
  FaMoon,
  FaExchangeAlt,
  FaInfoCircle,
  FaTrash,
} from 'react-icons/fa'
import GeofenceMapPicker from './GeofenceMapPicker'

export default function EmployeeRoster() {
  const [employees, setEmployees] = useState([])
  const [attendancePolicies, setAttendancePolicies] = useState([])
  const [salaryPolicies, setSalaryPolicies] = useState([])
  const [sectors, setSectors] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [sectorFilter, setSectorFilter] = useState('ALL')
  const [shiftFilter, setShiftFilter] = useState('ALL')

  // Main Roster View Cascading Scope (Role-based)
  const [rosterCompanyId, setRosterCompanyId] = useState('ALL')
  const [rosterBranchId, setRosterBranchId] = useState('ALL')
  const [rosterCompanies, setRosterCompanies] = useState([])
  const [rosterBranches, setRosterBranches] = useState([])
  const [loadingRosterBranches, setLoadingRosterBranches] = useState(false)

  // Multi-Selection State for Bulk Operations
  const [selectedUserIds, setSelectedUserIds] = useState([])
  const [showBulkShiftModal, setShowBulkShiftModal] = useState(false)
  const [showBulkSalaryModal, setShowBulkSalaryModal] = useState(false)
  const [showBulkSectorModal, setShowBulkSectorModal] = useState(false)
  const [showBulkGeofenceModal, setShowBulkGeofenceModal] = useState(false)

  // Bulk Forms
  const [bulkShiftForm, setBulkShiftForm] = useState({
    newAttendancePolicyId: '',
    effectiveFrom: new Date().toISOString().split('T')[0],
  })
  const [bulkSalaryForm, setBulkSalaryForm] = useState({
    newSalaryPolicyId: '',
    newSalaryCTC: '',
    reason: '',
  })
  const [bulkSectorForm, setBulkSectorForm] = useState({
    employeeSectorId: '',
  })
  const [bulkGeofenceForm, setBulkGeofenceForm] = useState({
    isGeofenceEnforced: true,
  })

  // Modals
  const [selectedProfile, setSelectedProfile] = useState(null)
  const [showAssignModal, setShowAssignModal] = useState(false)
  const [editProfile, setEditProfile] = useState(null)
  const [editType, setEditType] = useState('salary') // 'salary', 'shift', or 'sector'
  const [editForm, setEditForm] = useState({
    newCTC: '',
    newPolicyId: '',
    employeeSectorId: '',
    reason: '',
    effectiveFrom: new Date().toISOString().split('T')[0],
  })
  const [submitting, setSubmitting] = useState(false)

  // Scope & Role Information
  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null })
  const [companies, setCompanies] = useState([])
  const [loadingCompanies, setLoadingCompanies] = useState(false)

  // Scope selection for Assign Modal
  const [selectedCompanyId, setSelectedCompanyId] = useState('')
  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [selectedBranchOption, setSelectedBranchOption] = useState(null)

  // Employee type: 'supervisor' or 'salesman'
  const [employeeType, setEmployeeType] = useState('salesman')

  // Supervisor selection (for employeeType == 'supervisor' or as parent supervisor for salesmen)
  const [selectedSupervisorOption, setSelectedSupervisorOption] = useState(null)
  const [selectedSupervisorOptions, setSelectedSupervisorOptions] = useState([])

  // Salesmen selection (multiple select for salesman)
  const [selectedSalesmenOptions, setSelectedSalesmenOptions] = useState([])

  // New Assignment Form (CTC & Policies & Sector)
  const [newAssign, setNewAssign] = useState({
    currentSalaryCTC: 300000,
    currentAttendancePolicyId: '',
    currentSalaryPolicyId: '',
    employeeSectorId: '',
    isGeofenceEnforced: true,
    customGeofences: [],
    joiningDate: new Date().toISOString().split('T')[0],
  })

  const loadData = async (compId = rosterCompanyId, bId = rosterBranchId) => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (compId && compId !== 'ALL') params.append('companyId', compId)
      if (bId && bId !== 'ALL') params.append('branchId', bId)
      const queryStr = params.toString() ? `?${params.toString()}` : ''

      const [empRes, attRes, salRes, secRes] = await Promise.all([
        api.get(`/employee-roster${queryStr}`),
        api.get('/attendance-policy'),
        api.get('/salary-policy'),
        api.get('/employee-sector'),
      ])
      const emps = Array.isArray(empRes.data) ? empRes.data : empRes.data?.data || []
      const atts = Array.isArray(attRes.data) ? attRes.data : attRes.data?.data || []
      const sals = Array.isArray(salRes.data) ? salRes.data : salRes.data?.data || []
      const secs = Array.isArray(secRes.data) ? secRes.data : secRes.data?.data || []

      setEmployees(emps)
      setAttendancePolicies(atts)
      setSalaryPolicies(sals)
      setSectors(secs)

      if (atts.length > 0 && !newAssign.currentAttendancePolicyId) {
        setNewAssign((prev) => ({ ...prev, currentAttendancePolicyId: atts[0]._id }))
      }
      if (sals.length > 0 && !newAssign.currentSalaryPolicyId) {
        setNewAssign((prev) => ({ ...prev, currentSalaryPolicyId: sals[0]._id }))
      }
      if (atts.length > 0 && !bulkShiftForm.newAttendancePolicyId) {
        setBulkShiftForm((prev) => ({ ...prev, newAttendancePolicyId: atts[0]._id }))
      }
      if (sals.length > 0 && !bulkSalaryForm.newSalaryPolicyId) {
        setBulkSalaryForm((prev) => ({ ...prev, newSalaryPolicyId: sals[0]._id }))
      }
    } catch (err) {
      console.error('Failed loading roster:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const info = getUserRoleInfo()
    setRoleInfo(info)

    let initialCompId = 'ALL'
    let initialBranchId = 'ALL'

    if (info.role === 1) {
      fetchCompaniesList().then((comps) => {
        setRosterCompanies(comps)
      })
    } else if (info.role === 2) {
      initialCompId = info.companyId || 'ALL'
      setRosterCompanyId(initialCompId)
      if (initialCompId && initialCompId !== 'ALL') {
        setLoadingRosterBranches(true)
        fetchBranchesList(initialCompId)
          .then((brs) => setRosterBranches(brs))
          .finally(() => setLoadingRosterBranches(false))
      }
    } else if (info.role === 3 || info.role === 4) {
      initialCompId = info.companyId || 'ALL'
      initialBranchId = info.branchId || 'ALL'
      setRosterCompanyId(initialCompId)
      setRosterBranchId(initialBranchId)
      if (initialCompId && initialCompId !== 'ALL') {
        fetchBranchesList(initialCompId).then((brs) => setRosterBranches(brs))
      }
    }

    loadData(initialCompId, initialBranchId)
  }, [])

  const handleRosterCompanyChange = async (cId) => {
    setRosterCompanyId(cId)
    setRosterBranchId('ALL')
    setSectorFilter('ALL')
    setShiftFilter('ALL')
    setSelectedUserIds([])

    if (!cId || cId === 'ALL') {
      setRosterBranches([])
      loadData('ALL', 'ALL')
      return
    }

    setLoadingRosterBranches(true)
    try {
      const brs = await fetchBranchesList(cId)
      setRosterBranches(brs)
      loadData(cId, 'ALL')
    } catch (err) {
      console.error('Error fetching branches for company:', err)
      loadData(cId, 'ALL')
    } finally {
      setLoadingRosterBranches(false)
    }
  }

  const handleRosterBranchChange = (bId) => {
    setRosterBranchId(bId)
    setSectorFilter('ALL')
    setShiftFilter('ALL')
    setSelectedUserIds([])
    loadData(rosterCompanyId, bId)
  }

  // Sectors strictly scoped to selected branch (or company)
  const branchSectors = useMemo(() => {
    if (!rosterBranchId || rosterBranchId === 'ALL') {
      if (rosterCompanyId && rosterCompanyId !== 'ALL') {
        return sectors.filter((s) => {
          const sComp = s.companyId?._id || s.companyId
          return !sComp || String(sComp) === String(rosterCompanyId)
        })
      }
      return sectors
    }
    return sectors.filter((s) => {
      const sBranch = s.branchId?._id || s.branchId
      return String(sBranch) === String(rosterBranchId)
    })
  }, [sectors, rosterBranchId, rosterCompanyId])

  // Sectors available for the Assign Modal based on role & selected scope
  const modalAvailableSectors = useMemo(() => {
    const targetBranch =
      roleInfo.role === 3 || roleInfo.role === 4
        ? roleInfo.branchId
        : selectedBranchId
    const targetCompany =
      roleInfo.role === 1
        ? selectedCompanyId
        : roleInfo.companyId

    if (!targetBranch) {
      if (targetCompany) {
        return sectors.filter((s) => {
          const sComp = s.companyId?._id || s.companyId
          return !sComp || String(sComp) === String(targetCompany)
        })
      }
      return []
    }

    return sectors.filter((s) => {
      const sBranch = s.branchId?._id || s.branchId
      const sComp = s.companyId?._id || s.companyId
      if (sBranch) {
        return String(sBranch) === String(targetBranch)
      }
      if (targetCompany && sComp) {
        return String(sComp) === String(targetCompany)
      }
      return true
    })
  }, [
    sectors,
    roleInfo.role,
    roleInfo.branchId,
    roleInfo.companyId,
    selectedBranchId,
    selectedCompanyId,
  ])

  // Callbacks for infinite scroll dropdowns
  const loadBranchOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? selectedCompanyId : roleInfo.companyId
      if (roleInfo.role === 1 && !compId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchBranchesDropdown({
        page,
        limit,
        search,
        companyId: compId,
      })
    },
    [roleInfo.role, roleInfo.companyId, selectedCompanyId],
  )

  const loadSupervisorOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? selectedCompanyId : roleInfo.companyId
      const bId =
        roleInfo.role === 3 || roleInfo.role === 4 ? roleInfo.branchId : selectedBranchId
      if (roleInfo.role === 1 && (!compId || !bId)) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (roleInfo.role === 2 && !bId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchSupervisorsDropdown({
        page,
        limit,
        search,
        companyId: compId,
        branchId: bId,
        employeeSectorId: newAssign.employeeSectorId || undefined,
      })
    },
    [
      roleInfo.role,
      roleInfo.companyId,
      roleInfo.branchId,
      selectedCompanyId,
      selectedBranchId,
      newAssign.employeeSectorId,
    ],
  )

  const loadSalesmenOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? selectedCompanyId : roleInfo.companyId
      const bId =
        roleInfo.role === 3 || roleInfo.role === 4 ? roleInfo.branchId : selectedBranchId
      const supId = selectedSupervisorOption?.value

      if (roleInfo.role === 1 && (!compId || !bId)) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (roleInfo.role === 2 && !bId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (!supId) {
        return { data: [], total: 0, totalPages: 1 }
      }

      return await fetchSalesmenDropdown({
        page,
        limit,
        search,
        companyId: compId,
        branchId: bId,
        supervisorId: supId,
        employeeSectorId: newAssign.employeeSectorId || undefined,
      })
    },
    [
      roleInfo.role,
      roleInfo.companyId,
      roleInfo.branchId,
      selectedCompanyId,
      selectedBranchId,
      selectedSupervisorOption,
      newAssign.employeeSectorId,
    ],
  )

  const openAssignModal = async () => {
    const info = getUserRoleInfo()
    setRoleInfo(info)

    setSelectedCompanyId('')
    setSelectedBranchId('')
    setSelectedBranchOption(null)
    setEmployeeType('salesman')
    setSelectedSupervisorOption(null)
    setSelectedSupervisorOptions([])
    setSelectedSalesmenOptions([])

    setNewAssign({
      currentSalaryCTC: 300000,
      currentAttendancePolicyId: attendancePolicies[0]?._id || '',
      currentSalaryPolicyId: salaryPolicies[0]?._id || '',
      employeeSectorId: '',
      isGeofenceEnforced: true,
      joiningDate: new Date().toISOString().split('T')[0],
    })

    // Refresh sectors so latest created sectors are instantly visible
    api
      .get('/employee-sector?limit=100')
      .then((res) => {
        const secs = Array.isArray(res.data) ? res.data : res.data?.data || []
        setSectors(secs)
      })
      .catch((e) => console.error('Failed refreshing sectors for modal:', e))

    if (info.role === 1) {
      setLoadingCompanies(true)
      fetchCompaniesList()
        .then((data) => setCompanies(data))
        .finally(() => setLoadingCompanies(false))
    } else if (info.role === 2) {
      setSelectedCompanyId(info.companyId || '')
    } else if (info.role === 3 || info.role === 4) {
      setSelectedCompanyId(info.companyId || '')
      setSelectedBranchId(info.branchId || '')
    }

    setShowAssignModal(true)
  }

  const handleCompanyChange = (cId) => {
    setSelectedCompanyId(cId)
    setSelectedBranchId('')
    setSelectedBranchOption(null)
    setNewAssign((prev) => ({ ...prev, employeeSectorId: '' }))
    setSelectedSupervisorOption(null)
    setSelectedSupervisorOptions([])
    setSelectedSalesmenOptions([])
  }

  const handleBranchChange = (option) => {
    setSelectedBranchOption(option)
    setSelectedBranchId(option ? option.value : '')
    setNewAssign((prev) => ({ ...prev, employeeSectorId: '' }))
    setSelectedSupervisorOption(null)
    setSelectedSupervisorOptions([])
    setSelectedSalesmenOptions([])
  }

  const handleModalSectorChange = (secId) => {
    setNewAssign((prev) => ({ ...prev, employeeSectorId: secId }))
    setSelectedSupervisorOption(null)
    setSelectedSupervisorOptions([])
    setSelectedSalesmenOptions([])
  }

  const handleEmployeeTypeChange = (type) => {
    setEmployeeType(type)
    setSelectedSupervisorOption(null)
    setSelectedSupervisorOptions([])
    setSelectedSalesmenOptions([])
  }

  const handleCreateAssignment = async (e) => {
    e.preventDefault()

    if (roleInfo.role === 1) {
      if (!selectedCompanyId) {
        alert('Please select a Company first')
        return
      }
      if (!selectedBranchId) {
        alert('Please select a Branch for this company')
        return
      }
    } else if (roleInfo.role === 2) {
      if (!selectedBranchId) {
        alert('Please select a Branch')
        return
      }
    }

    let targetUserIds = []
    if (employeeType === 'supervisor') {
      targetUserIds = (selectedSupervisorOptions || [])
        .map((opt) => opt.value)
        .filter((id) => id && id !== '*select-all*')
      if (targetUserIds.length === 0) {
        alert('Please select at least one Supervisor')
        return
      }
    } else {
      if (!selectedSupervisorOption) {
        alert('Please select a Supervisor first')
        return
      }
      targetUserIds = (selectedSalesmenOptions || [])
        .map((opt) => opt.value)
        .filter((id) => id && id !== '*select-all*')
      if (targetUserIds.length === 0) {
        alert('Please select at least one Salesman')
        return
      }
    }

    if (!newAssign.currentAttendancePolicyId) {
      alert('Please select an Attendance Shift Policy')
      return
    }
    if (!newAssign.currentSalaryPolicyId) {
      alert('Please select a Salary Structure Policy')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        userIds: targetUserIds,
        userType: employeeType,
        companyId:
          roleInfo.role === 1 ? selectedCompanyId : roleInfo.companyId || selectedCompanyId,
        branchId: roleInfo.role === 3 ? roleInfo.branchId : selectedBranchId || undefined,
        supervisorId: selectedSupervisorOption ? selectedSupervisorOption.value : undefined,
        currentSalaryCTC: parseFloat(newAssign.currentSalaryCTC) || 0,
        currentAttendancePolicyId: newAssign.currentAttendancePolicyId,
        currentSalaryPolicyId: newAssign.currentSalaryPolicyId,
        employeeSectorId: newAssign.employeeSectorId || undefined,
        isGeofenceEnforced: newAssign.isGeofenceEnforced,
        customGeofences: newAssign.customGeofences,
        joiningDate: newAssign.joiningDate,
      }

      await api.post('/employee-roster/assign', payload)
      alert(`Successfully assigned ${targetUserIds.length} employee(s) to HRMS V2!`)
      setShowAssignModal(false)
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Error assigning employee(s)')
    } finally {
      setSubmitting(false)
    }
  }

  const openEditShiftModal = (emp) => {
    setEditProfile(emp)
    setEditType('shift')
    setEditForm({
      newCTC: emp.currentSalaryCTC || '',
      newPolicyId:
        emp.currentAttendancePolicyId?._id ||
        emp.currentAttendancePolicyId ||
        (attendancePolicies[0]?._id || ''),
      employeeSectorId: emp.employeeSectorId?._id || emp.employeeSectorId || '',
      reason: '',
      effectiveFrom: new Date().toISOString().split('T')[0],
      isGeofenceEnforced: emp.isGeofenceEnforced !== false,
      customGeofences: emp.customGeofences || [],
    })
  }

  const handleUpdateSalaryOrShift = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      if (editType === 'salary') {
        await api.put(`/employee-roster/${editProfile.userId}/salary`, {
          newSalaryCTC: parseFloat(editForm.newCTC),
          newSalaryPolicyId: editForm.newPolicyId,
          reason: editForm.reason || 'Annual review',
        })
        alert('Salary updated successfully')
      } else if (editType === 'shift') {
        const res = await api.put(`/employee-roster/${editProfile.userId}/shift`, {
          newAttendancePolicyId: editForm.newPolicyId,
          effectiveFrom: editForm.effectiveFrom || undefined,
          reason: editForm.reason || undefined,
        })
        
        if (editProfile.isGeofenceEnforced !== editForm.isGeofenceEnforced || editForm.customGeofences) {
          await api.put(`/employee-roster/${editProfile.userId}/geofence`, { 
            isGeofenceEnforced: editForm.isGeofenceEnforced,
            customGeofences: editForm.customGeofences
          })
        }

        const selectedPolicy = attendancePolicies.find((a) => a._id === editForm.newPolicyId)
        alert(`Attendance shift updated to "${selectedPolicy?.name || 'New Shift'}" successfully`)
        setEmployees((prev) =>
          prev.map((e) =>
            e.userId === editProfile.userId
              ? {
                  ...e,
                  currentAttendancePolicyId:
                    selectedPolicy || res.data?.currentAttendancePolicyId || e.currentAttendancePolicyId,
                  isGeofenceEnforced: editForm.isGeofenceEnforced,
                }
              : e,
          ),
        )
      } else if (editType === 'sector') {
        await api.put(`/employee-roster/${editProfile.userId}/sector`, {
          employeeSectorId: editForm.employeeSectorId || null,
        })
        alert('Employee sector updated successfully')
      }
      setEditProfile(null)
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Update failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleGeofence = async (emp) => {
    const currentVal = emp.isGeofenceEnforced !== false
    const newVal = !currentVal
    try {
      await api.put(`/employee-roster/${emp.userId}/geofence`, { isGeofenceEnforced: newVal })
      setEmployees((prev) =>
        prev.map((e) => (e.userId === emp.userId ? { ...e, isGeofenceEnforced: newVal } : e)),
      )
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to toggle geofence enforcement')
    }
  }

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      const allIds = filtered.map((emp) => emp.userId)
      setSelectedUserIds(allIds)
    } else {
      setSelectedUserIds([])
    }
  }

  const handleToggleSelect = (userId) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    )
  }

  const handleBulkShiftSubmit = async (e) => {
    e.preventDefault()
    if (!bulkShiftForm.newAttendancePolicyId) {
      alert('Please select an Attendance Shift Policy')
      return
    }
    setSubmitting(true)
    try {
      const res = await api.put('/employee-roster/bulk-shift', {
        userIds: selectedUserIds,
        newAttendancePolicyId: bulkShiftForm.newAttendancePolicyId,
        effectiveFrom: bulkShiftForm.effectiveFrom || undefined,
      })
      alert(res.data.message || `Updated shift for ${res.data.updated} employees`)
      setShowBulkShiftModal(false)
      setSelectedUserIds([])
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Bulk shift update failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleBulkSalarySubmit = async (e) => {
    e.preventDefault()
    if (!bulkSalaryForm.newSalaryPolicyId) {
      alert('Please select a Salary Structure Policy')
      return
    }
    setSubmitting(true)
    try {
      const res = await api.put('/employee-roster/bulk-salary', {
        userIds: selectedUserIds,
        newSalaryPolicyId: bulkSalaryForm.newSalaryPolicyId,
        newSalaryCTC:
          bulkSalaryForm.newSalaryCTC !== '' ? parseFloat(bulkSalaryForm.newSalaryCTC) : undefined,
        reason: bulkSalaryForm.reason || 'Bulk salary update',
      })
      alert(res.data.message || `Updated salary for ${res.data.updated} employees`)
      setShowBulkSalaryModal(false)
      setSelectedUserIds([])
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Bulk salary update failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleBulkSectorSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await api.put('/employee-roster/bulk-sector', {
        userIds: selectedUserIds,
        employeeSectorId: bulkSectorForm.employeeSectorId || null,
      })
      alert(res.data.message || `Updated sector for ${res.data.updated} employees`)
      setShowBulkSectorModal(false)
      setSelectedUserIds([])
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Bulk sector update failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleBulkGeofenceSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await api.put('/employee-roster/bulk-geofence', {
        userIds: selectedUserIds,
        isGeofenceEnforced: bulkGeofenceForm.isGeofenceEnforced,
      })
      alert(res.data.message || `Updated geofence for ${res.data.updated} employees`)
      setShowBulkGeofenceModal(false)
      setSelectedUserIds([])
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Bulk geofence update failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleTerminate = async (emp) => {
    const reason = window.prompt(
      `Are you sure you want to terminate ${emp.userName || emp.userId}? Enter reason:`,
    )
    if (!reason) return
    try {
      await api.put(`/employee-roster/${emp.userId}/terminate`, { reason })
      alert('Employee status set to TERMINATED')
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Termination failed')
    }
  }

  const handleDeleteFromRoster = async (emp) => {
    if (roleInfo.role !== 1 && roleInfo.role !== 2) {
      alert('Only Super Admin (Role 1) and Company Admin (Role 2) can delete employees from the roster.')
      return
    }

    const employeeName = emp.userName || emp.name || emp.userId || 'this employee'
    const confirmDelete = window.confirm(
      `Are you sure you want to permanently delete "${employeeName}" from the HRMS Roster? This will remove their assigned shift, salary structure, and sector profile from HRMS V2.`,
    )
    if (!confirmDelete) return

    try {
      await api.delete(`/employee-roster/${emp.userId}`)
      alert(`Employee "${employeeName}" removed from HRMS Roster successfully!`)
      loadData()
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete employee from roster')
    }
  }

  const departmentShiftOverview = useMemo(() => {
    const activeBranch = rosterBranches.find((b) => String(b._id) === String(rosterBranchId))
    const activeBranchName =
      activeBranch?.branchName ||
      (roleInfo.role === 3 ? 'Current Branch' : rosterBranchId !== 'ALL' ? 'Selected Branch' : 'All Branches')

    const activeSector = sectors.find((s) => String(s._id) === String(sectorFilter))

    // Base employees for this sector & branch (disregarding shiftFilter so distribution stays accurate)
    const baseList = employees.filter((emp) => {
      const matchesSearch =
        !search ||
        (emp.userName && emp.userName.toLowerCase().includes(search.toLowerCase())) ||
        (emp.userId && emp.userId.toString().toLowerCase().includes(search.toLowerCase())) ||
        (emp.userEmail && emp.userEmail.toLowerCase().includes(search.toLowerCase()))
      const matchesStatus = statusFilter === 'ALL' || emp.employmentStatus === statusFilter
      const matchesRole = roleFilter === 'ALL' || emp.userType === roleFilter
      const matchesSector =
        sectorFilter === 'ALL'
          ? true
          : sectorFilter === 'UNASSIGNED'
            ? !emp.employeeSectorId
            : String(emp.employeeSectorId?._id || emp.employeeSectorId) === String(sectorFilter)
      return matchesSearch && matchesStatus && matchesRole && matchesSector
    })

    const supervisors = baseList.filter((e) => e.userType === 'supervisor')
    const salesmen = baseList.filter((e) => e.userType === 'salesman')

    const policyMap = {}
    attendancePolicies.forEach((p) => {
      policyMap[p._id] = {
        policy: p,
        total: 0,
        supervisors: 0,
        salesmen: 0,
        salesmenList: [],
      }
    })

    const unassignedSalesmen = []
    const unassignedSupervisors = []

    baseList.forEach((e) => {
      const polId = e.currentAttendancePolicyId?._id || e.currentAttendancePolicyId
      if (polId && policyMap[polId]) {
        policyMap[polId].total += 1
        if (e.userType === 'supervisor') {
          policyMap[polId].supervisors += 1
        } else {
          policyMap[polId].salesmen += 1
          policyMap[polId].salesmenList.push(e)
        }
      } else {
        if (e.userType === 'supervisor') unassignedSupervisors.push(e)
        else unassignedSalesmen.push(e)
      }
    })

    return {
      activeBranchName,
      activeSector,
      totalEmployees: baseList.length,
      supervisors,
      salesmen,
      policyMap,
      unassignedSalesmen,
      unassignedSupervisors,
    }
  }, [
    employees,
    attendancePolicies,
    sectors,
    sectorFilter,
    roleFilter,
    statusFilter,
    search,
    rosterBranchId,
    rosterBranches,
    roleInfo,
  ])

  const filtered = employees.filter((emp) => {
    const matchesSearch =
      !search ||
      (emp.userName && emp.userName.toLowerCase().includes(search.toLowerCase())) ||
      (emp.userId && emp.userId.toString().toLowerCase().includes(search.toLowerCase())) ||
      (emp.userEmail && emp.userEmail.toLowerCase().includes(search.toLowerCase()))
    const matchesStatus = statusFilter === 'ALL' || emp.employmentStatus === statusFilter
    const matchesRole = roleFilter === 'ALL' || emp.userType === roleFilter
    const matchesSector =
      sectorFilter === 'ALL'
        ? true
        : sectorFilter === 'UNASSIGNED'
          ? !emp.employeeSectorId
          : String(emp.employeeSectorId?._id || emp.employeeSectorId) === String(sectorFilter)
    const matchesShift =
      shiftFilter === 'ALL'
        ? true
        : shiftFilter === 'UNASSIGNED'
          ? !emp.currentAttendancePolicyId
          : String(emp.currentAttendancePolicyId?._id || emp.currentAttendancePolicyId) === String(shiftFilter)
    return matchesSearch && matchesStatus && matchesRole && matchesSector && matchesShift
  })

  return (
    <div
      style={{
        padding: '24px',
        fontFamily: 'Inter, -apple-system, sans-serif',
        maxWidth: '1400px',
        margin: '0 auto',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c', margin: 0 }}>
            Employee HRMS Roster
          </h1>
          <p style={{ margin: '4px 0 0 0', color: '#718096', fontSize: '14px' }}>
            Manage staff profiles, active attendance policies, assigned compensation plans, and
            status.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            onClick={loadData}
            style={{
              padding: '10px 14px',
              background: '#f7fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              cursor: 'pointer',
              color: '#4a5568',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: '600',
            }}
          >
            <FaSyncAlt /> Refresh
          </button>
          <button
            onClick={openAssignModal}
            style={{
              padding: '10px 20px',
              background: 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
              color: 'white',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(43, 108, 176, 0.3)',
            }}
          >
            <FaPlus /> Enroll / Assign Employee
          </button>
        </div>
      </div>

      {/* Role-Based Cascading Scope Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          marginBottom: '16px',
          background: 'linear-gradient(135deg, #f8fafc 0%, #edf2f7 100%)',
          padding: '12px 18px',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: '700',
              color: '#2b6cb0',
            }}
          >
            <FaLayerGroup />
            <span>Scope & Organization:</span>
          </div>

          {/* Role 1: Super Admin can choose Company */}
          {roleInfo.role === 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FaBuilding style={{ color: '#4a5568', fontSize: '13px' }} />
              <select
                value={rosterCompanyId}
                onChange={(e) => handleRosterCompanyChange(e.target.value)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e0',
                  fontSize: '13px',
                  background: '#fff',
                  fontWeight: '600',
                  color: '#2d3748',
                  minWidth: '170px',
                }}
              >
                <option value="ALL">ðŸ¢ All Companies</option>
                {rosterCompanies.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Role 1 and Role 2 can choose Branch */}
          {(roleInfo.role === 1 || roleInfo.role === 2) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FaCodeBranch style={{ color: '#4a5568', fontSize: '13px' }} />
              <select
                value={rosterBranchId}
                onChange={(e) => handleRosterBranchChange(e.target.value)}
                disabled={loadingRosterBranches}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e0',
                  fontSize: '13px',
                  background: '#fff',
                  fontWeight: '600',
                  color: '#2d3748',
                  minWidth: '190px',
                }}
              >
                <option value="ALL">
                  {loadingRosterBranches ? 'Loading branches...' : 'ðŸŒ¿ All Branches'}
                </option>
                {rosterBranches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.branchName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Role 3: Branch Admin fixed indicators */}
          {roleInfo.role === 3 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  background: '#ebf8ff',
                  border: '1px solid #bee3f8',
                  color: '#2b6cb0',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: '700',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <FaCodeBranch /> Branch Scope (Auto-Locked)
              </span>
            </div>
          )}

          {/* Role 4: Supervisor fixed indicators */}
          {roleInfo.role === 4 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  background: '#faf5ff',
                  border: '1px solid #e9d8fd',
                  color: '#6b46c1',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: '700',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <FaUserShield /> Supervisor Team Scope (Auto-Locked)
              </span>
            </div>
          )}
        </div>

        <div style={{ fontSize: '12px', color: '#718096', fontWeight: '500' }}>
          {rosterBranchId !== 'ALL'
            ? `Showing Branch: ${
                rosterBranches.find((b) => String(b._id) === String(rosterBranchId))?.branchName ||
                (roleInfo.role === 3 ? 'Current Branch' : 'Selected Branch')
              }`
            : 'Viewing All Accessible Branches'}
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          marginBottom: '16px',
          background: '#fff',
          padding: '14px 20px',
          borderRadius: '12px',
          border: '1px solid #edf2f7',
        }}
      >
        <div style={{ position: 'relative', minWidth: '260px', flex: '1', maxWidth: '380px' }}>
          <FaSearch
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#a0aec0',
            }}
          />
          <input
            type="text"
            placeholder="Search by name, ID or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              fontSize: '14px',
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {/* Role Filter */}
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e0',
              fontSize: '13px',
              background: '#fff',
            }}
          >
            <option value="ALL">All Roles</option>
            <option value="salesman">Salesman</option>
            <option value="supervisor">Supervisor</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e0',
              fontSize: '13px',
              background: '#fff',
            }}
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active</option>
            <option value="TERMINATED">Terminated</option>
            <option value="ON_NOTICE">On Notice</option>
          </select>

          {/* Branch-Scoped Department / Sector Filter */}
          <select
            value={sectorFilter}
            onChange={(e) => {
              setSectorFilter(e.target.value)
              setShiftFilter('ALL')
            }}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e0',
              fontSize: '13px',
              background: '#fff',
              fontWeight: sectorFilter !== 'ALL' ? '700' : 'normal',
              color: sectorFilter !== 'ALL' ? '#2b6cb0' : '#4a5568',
            }}
          >
            <option value="ALL">All Departments</option>
            <option value="UNASSIGNED">Unassigned Department</option>
            {branchSectors.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </select>

          {/* Shift / Attendance Policy Filter */}
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e0',
              fontSize: '13px',
              background: '#fff',
              fontWeight: shiftFilter !== 'ALL' ? '700' : 'normal',
              color: shiftFilter !== 'ALL' ? '#805ad5' : '#4a5568',
            }}
          >
            <option value="ALL">All Shifts</option>
            <option value="UNASSIGNED">No Shift Assigned</option>
            {attendancePolicies.map((a) => (
              <option key={a._id} value={a._id}>
                ðŸ•’ {a.name} ({a.shiftStartTime || ''}-{a.shiftEndTime || ''})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Dynamic Sector / Department Quick Filter Chips */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          alignItems: 'center',
          flexWrap: 'wrap',
          marginBottom: '12px',
        }}
      >
        <span style={{ fontSize: '12px', fontWeight: '700', color: '#718096', marginRight: '4px' }}>
          Departments:
        </span>
        <button
          type="button"
          onClick={() => {
            setSectorFilter('ALL')
            setShiftFilter('ALL')
          }}
          style={{
            padding: '4px 12px',
            borderRadius: '16px',
            fontSize: '12px',
            fontWeight: '600',
            cursor: 'pointer',
            border: sectorFilter === 'ALL' ? '2px solid #2b6cb0' : '1px solid #e2e8f0',
            background: sectorFilter === 'ALL' ? '#ebf8ff' : '#fff',
            color: sectorFilter === 'ALL' ? '#2b6cb0' : '#4a5568',
            transition: 'all 0.15s ease',
          }}
        >
          All ({employees.length})
        </button>
        {branchSectors.map((sec) => {
          const isSelected = sectorFilter === sec._id
          const count = employees.filter(
            (e) => String(e.employeeSectorId?._id || e.employeeSectorId) === String(sec._id),
          ).length
          return (
            <button
              key={sec._id}
              type="button"
              onClick={() => {
                setSectorFilter(isSelected ? 'ALL' : sec._id)
                setShiftFilter('ALL')
              }}
              style={{
                padding: '4px 12px',
                borderRadius: '16px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                border: isSelected ? `2px solid ${sec.color || '#3182ce'}` : '1px solid #e2e8f0',
                background: isSelected ? `${sec.color || '#3182ce'}22` : '#fff',
                color: isSelected ? sec.color || '#3182ce' : '#4a5568',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: sec.color || '#3182ce',
                }}
              />
              {sec.name} ({count})
            </button>
          )
        })}
        {(() => {
          const unassignedCount = employees.filter((e) => !e.employeeSectorId).length
          if (unassignedCount === 0) return null
          const isSelected = sectorFilter === 'UNASSIGNED'
          return (
            <button
              type="button"
              onClick={() => {
                setSectorFilter(isSelected ? 'ALL' : 'UNASSIGNED')
                setShiftFilter('ALL')
              }}
              style={{
                padding: '4px 12px',
                borderRadius: '16px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                border: isSelected ? '2px solid #718096' : '1px solid #e2e8f0',
                background: isSelected ? '#edf2f7' : '#fff',
                color: isSelected ? '#2d3748' : '#718096',
                transition: 'all 0.15s ease',
              }}
            >
              Unassigned ({unassignedCount})
            </button>
          )
        })()}
        {branchSectors.length === 0 && rosterBranchId !== 'ALL' && (
          <span style={{ fontSize: '12px', color: '#a0aec0', fontStyle: 'italic' }}>
            (No departments found for this branch)
          </span>
        )}
      </div>

      {/* Shift Quick Filter Chips */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          alignItems: 'center',
          flexWrap: 'wrap',
          marginBottom: '18px',
        }}
      >
        <span style={{ fontSize: '12px', fontWeight: '700', color: '#718096', marginRight: '4px' }}>
          Shifts:
        </span>
        <button
          type="button"
          onClick={() => setShiftFilter('ALL')}
          style={{
            padding: '4px 12px',
            borderRadius: '16px',
            fontSize: '12px',
            fontWeight: '600',
            cursor: 'pointer',
            border: shiftFilter === 'ALL' ? '2px solid #805ad5' : '1px solid #e2e8f0',
            background: shiftFilter === 'ALL' ? '#faf5ff' : '#fff',
            color: shiftFilter === 'ALL' ? '#805ad5' : '#4a5568',
            transition: 'all 0.15s ease',
          }}
        >
          All Shifts ({employees.length})
        </button>
        {attendancePolicies.map((pol) => {
          const isSelected = shiftFilter === pol._id
          const count = employees.filter(
            (e) =>
              String(e.currentAttendancePolicyId?._id || e.currentAttendancePolicyId) ===
              String(pol._id),
          ).length
          return (
            <button
              key={pol._id}
              type="button"
              onClick={() => setShiftFilter(isSelected ? 'ALL' : pol._id)}
              style={{
                padding: '4px 12px',
                borderRadius: '16px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                border: isSelected ? '2px solid #805ad5' : '1px solid #e2e8f0',
                background: isSelected ? '#faf5ff' : '#fff',
                color: isSelected ? '#805ad5' : '#4a5568',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
            >
              <FaClock style={{ fontSize: '11px', color: '#805ad5' }} />
              {pol.name} {pol.shiftStartTime ? `(${pol.shiftStartTime}-${pol.shiftEndTime})` : ''} (
              {count})
            </button>
          )
        })}
        {(() => {
          const unassignedShiftCount = employees.filter((e) => !e.currentAttendancePolicyId).length
          if (unassignedShiftCount === 0) return null
          const isSelected = shiftFilter === 'UNASSIGNED'
          return (
            <button
              type="button"
              onClick={() => setShiftFilter(isSelected ? 'ALL' : 'UNASSIGNED')}
              style={{
                padding: '4px 12px',
                borderRadius: '16px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                border: isSelected ? '2px solid #e53e3e' : '1px solid #fed7d7',
                background: isSelected ? '#fff5f5' : '#fff',
                color: '#c53030',
                transition: 'all 0.15s ease',
              }}
            >
              âš ï¸ No Shift ({unassignedShiftCount})
            </button>
          )
        })()}
      </div>

      {/* Department Roster & Shift Breakdown Dashboard Card */}
      {sectorFilter !== 'ALL' && sectorFilter !== 'UNASSIGNED' && (
        <div
          style={{
            background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
            border: '1px solid #cbd5e0',
            borderRadius: '14px',
            padding: '18px 22px',
            marginBottom: '20px',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.04)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              borderBottom: '1px solid #edf2f7',
              paddingBottom: '12px',
              marginBottom: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span
                style={{
                  width: '14px',
                  height: '14px',
                  borderRadius: '50%',
                  background: departmentShiftOverview.activeSector?.color || '#3182ce',
                }}
              />
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#1a202c' }}>
                {departmentShiftOverview.activeSector?.name || 'Department'} Roster
              </h3>
              <span
                style={{
                  background: '#edf2f7',
                  color: '#4a5568',
                  fontSize: '12px',
                  fontWeight: '600',
                  padding: '3px 10px',
                  borderRadius: '12px',
                }}
              >
                {departmentShiftOverview.totalEmployees} Total Staff
              </span>
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {selectedUserIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowBulkShiftModal(true)}
                  style={{
                    padding: '7px 14px',
                    background: '#3182ce',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 6px rgba(49, 130, 206, 0.3)',
                  }}
                >
                  <FaClock /> Bulk Change Shift ({selectedUserIds.length} Selected)
                </button>
              )}
            </div>
          </div>

          {/* Supervisor Section */}
          <div
            style={{
              background: '#fff',
              border: '1px solid #edf2f7',
              borderRadius: '10px',
              padding: '12px 16px',
              marginBottom: '14px',
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: '800',
                color: '#718096',
                textTransform: 'uppercase',
                marginBottom: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FaUserShield style={{ color: '#553c9a' }} />
              Department Supervisor(s)
            </div>
            {departmentShiftOverview.supervisors.length === 0 ? (
              <span style={{ fontSize: '13px', color: '#a0aec0', fontStyle: 'italic' }}>
                No supervisor assigned to this department yet.
              </span>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                {departmentShiftOverview.supervisors.map((sup) => {
                  const att = sup.currentAttendancePolicyId
                  return (
                    <div
                      key={sup._id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        padding: '8px 14px',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: '700', color: '#1a202c', fontSize: '13px' }}>
                          {sup.userName}
                        </div>
                        <div style={{ fontSize: '11px', color: '#718096' }}>
                          {sup.userEmail || sup.userPhone || 'Supervisor'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: att ? '#ebf8ff' : '#fed7d7',
                            color: att ? '#2b6cb0' : '#c53030',
                            fontWeight: '700',
                            fontSize: '11px',
                          }}
                        >
                          {att
                            ? `ðŸ•’ ${att.name} (${att.shiftStartTime || ''}-${att.shiftEndTime || ''})`
                            : 'âš ï¸ No Shift'}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditShiftModal(sup)}
                          style={{
                            padding: '4px 8px',
                            background: '#fff',
                            border: '1px solid #cbd5e0',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            color: '#2b6cb0',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <FaEdit /> Change Shift
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Salesmen Shift Distribution Cards */}
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: '800',
                color: '#718096',
                textTransform: 'uppercase',
                marginBottom: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FaUsers style={{ color: '#2b6cb0' }} />
              Salesmen Shift Distribution ({departmentShiftOverview.salesmen.length} Total Salesmen)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShiftFilter('ALL')}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: shiftFilter === 'ALL' ? '2px solid #2b6cb0' : '1px solid #e2e8f0',
                  background: shiftFilter === 'ALL' ? '#ebf8ff' : '#fff',
                  color: shiftFilter === 'ALL' ? '#2b6cb0' : '#4a5568',
                  fontWeight: '700',
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                All Shifts
                <span
                  style={{
                    background: shiftFilter === 'ALL' ? '#2b6cb0' : '#edf2f7',
                    color: shiftFilter === 'ALL' ? '#fff' : '#4a5568',
                    padding: '2px 6px',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                >
                  {departmentShiftOverview.salesmen.length}
                </span>
              </button>

              {Object.values(departmentShiftOverview.policyMap).map(
                ({ policy, salesmen: sCount, salesmenList }) => {
                  const isSelected = shiftFilter === policy._id
                  return (
                    <div
                      key={policy._id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        borderRadius: '8px',
                        border: isSelected ? '2px solid #3182ce' : '1px solid #e2e8f0',
                        background: isSelected ? '#ebf8ff' : '#fff',
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setShiftFilter(isSelected ? 'ALL' : policy._id)}
                        style={{
                          padding: '8px 12px',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          fontWeight: '700',
                          fontSize: '12px',
                          color: isSelected ? '#2b6cb0' : '#2d3748',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <span>ðŸ•’ {policy.name}</span>
                        <span style={{ fontSize: '11px', fontWeight: '500', color: '#718096' }}>
                          ({policy.shiftStartTime || ''}-{policy.shiftEndTime || ''})
                        </span>
                        <span
                          style={{
                            background: isSelected ? '#3182ce' : '#edf2f7',
                            color: isSelected ? '#fff' : '#4a5568',
                            padding: '2px 7px',
                            borderRadius: '10px',
                            fontSize: '11px',
                            fontWeight: '700',
                          }}
                        >
                          {sCount} salesmen
                        </span>
                      </button>
                      {salesmenList.length > 0 && (
                        <button
                          type="button"
                          title={`Select all ${sCount} salesmen in ${policy.name}`}
                          onClick={() => {
                            const ids = salesmenList.map((e) => e.userId)
                            setSelectedUserIds((prev) => Array.from(new Set([...prev, ...ids])))
                          }}
                          style={{
                            padding: '8px 10px',
                            background: '#edf2f7',
                            border: 'none',
                            borderLeft: '1px solid #e2e8f0',
                            cursor: 'pointer',
                            fontSize: '11px',
                            color: '#4a5568',
                            fontWeight: '600',
                          }}
                        >
                          + Select All
                        </button>
                      )}
                    </div>
                  )
                },
              )}

              {departmentShiftOverview.unassignedSalesmen.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setShiftFilter(shiftFilter === 'UNASSIGNED' ? 'ALL' : 'UNASSIGNED')
                  }
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: shiftFilter === 'UNASSIGNED' ? '2px solid #e53e3e' : '1px solid #fed7d7',
                    background: shiftFilter === 'UNASSIGNED' ? '#fff5f5' : '#fff',
                    color: '#c53030',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  âš ï¸ Unassigned Shift
                  <span
                    style={{
                      background: '#fed7d7',
                      color: '#9b2c2c',
                      padding: '2px 6px',
                      borderRadius: '10px',
                      fontSize: '11px',
                    }}
                  >
                    {departmentShiftOverview.unassignedSalesmen.length}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Bulk Action Toolbar */}
      {selectedUserIds.length > 0 && (
        <div
          style={{
            position: 'sticky',
            top: '16px',
            zIndex: 100,
            background: 'rgba(26, 32, 44, 0.95)',
            backdropFilter: 'blur(8px)',
            color: '#fff',
            borderRadius: '12px',
            padding: '12px 20px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600' }}>
            <FaCheck style={{ color: '#48bb78' }} />
            <span>
              {selectedUserIds.length} of {filtered.length} employees selected
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setShowBulkShiftModal(true)}
              style={{
                padding: '8px 14px',
                background: '#3182ce',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FaClock /> Change Shift
            </button>
            <button
              type="button"
              onClick={() => setShowBulkSalaryModal(true)}
              style={{
                padding: '8px 14px',
                background: '#805ad5',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FaFileInvoiceDollar /> Change Salary
            </button>
            <button
              type="button"
              onClick={() => setShowBulkSectorModal(true)}
              style={{
                padding: '8px 14px',
                background: '#d69e2e',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FaTags /> Change Sector
            </button>
            <button
              type="button"
              onClick={() => setShowBulkGeofenceModal(true)}
              style={{
                padding: '8px 14px',
                background: '#dd6b20',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FaMapMarkerAlt /> Toggle Geofence
            </button>
            <button
              type="button"
              onClick={() => setSelectedUserIds([])}
              style={{
                padding: '8px 14px',
                background: 'rgba(255,255,255,0.15)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.25)',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: '600',
              }}
            >
              Clear Selection
            </button>
          </div>
        </div>
      )}

      {/* Roster Table */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#718096' }}>
            <FaSyncAlt
              style={{
                animation: 'spin 1s linear infinite',
                fontSize: '24px',
                marginBottom: '12px',
              }}
            />
            <p>Loading roster...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#718096' }}>
            <FaUserTie style={{ fontSize: '48px', color: '#cbd5e0', marginBottom: '16px' }} />
            <h3
              style={{ fontSize: '18px', fontWeight: '700', color: '#2d3748', margin: '0 0 8px 0' }}
            >
              No Staff Profiles Found
            </h3>
            <p style={{ fontSize: '14px', margin: '0 0 20px 0' }}>
              Click &quot;Enroll / Assign Employee&quot; to assign your first staff member to
              attendance and salary policies.
            </p>
            <button
              onClick={openAssignModal}
              style={{
                padding: '10px 20px',
                background: 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
                color: 'white',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: '600',
                fontSize: '13px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <FaPlus /> Enroll / Assign Employee
            </button>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                fontSize: '14px',
              }}
            >
              <thead>
                <tr
                  style={{
                    background: '#f8fafc',
                    borderBottom: '1px solid #edf2f7',
                    color: '#4a5568',
                    fontWeight: '600',
                  }}
                >
                  <th style={{ padding: '16px', width: '40px' }}>
                    <input
                      type="checkbox"
                      checked={
                        filtered.length > 0 && selectedUserIds.length === filtered.length
                      }
                      onChange={handleSelectAll}
                      style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                    />
                  </th>
                  <th style={{ padding: '16px' }}>Employee</th>
                  <th style={{ padding: '16px' }}>Role</th>
                  <th style={{ padding: '16px' }}>Branch</th>
                  <th style={{ padding: '16px' }}>Department</th>
                  <th style={{ padding: '16px' }}>Shift Policy</th>
                  <th style={{ padding: '16px' }}>Salary Structure</th>
                  <th style={{ padding: '16px' }}>Annual CTC</th>
                  <th style={{ padding: '16px' }}>Geofence</th>
                  <th style={{ padding: '16px' }}>Status</th>
                  <th style={{ padding: '16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((emp) => {
                  const att = emp.currentAttendancePolicyId
                  const sal = emp.currentSalaryPolicyId
                  const sec = emp.employeeSectorId
                  const isActive = emp.employmentStatus === 'ACTIVE'
                  const isSelected = selectedUserIds.includes(emp.userId)

                  return (
                    <tr
                      key={emp._id}
                      style={{
                        borderBottom: '1px solid #edf2f7',
                        background: isSelected ? '#f7fafc' : '#ffffff',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      {/* Checkbox */}
                      <td style={{ padding: '16px', width: '40px' }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(emp.userId)}
                          style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                        />
                      </td>

                      {/* Name / User */}
                      <td style={{ padding: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '50%',
                              background: '#edf2f7',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: '700',
                              color: '#4a5568',
                            }}
                          >
                            {(emp.userName || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: '700', color: '#1a202c' }}>
                              {emp.userName || 'User ' + emp.userId?.toString().slice(-6)}
                            </div>
                            <div style={{ fontSize: '12px', color: '#718096' }}>
                              {emp.userEmail || emp.userPhone || `ID: ${emp.userId}`}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td style={{ padding: '16px' }}>
                        <span
                          style={{
                            padding: '4px 10px',
                            background: emp.userType === 'supervisor' ? '#e9d8fd' : '#e2e8f0',
                            color: emp.userType === 'supervisor' ? '#553c9a' : '#2d3748',
                            borderRadius: '16px',
                            fontSize: '12px',
                            fontWeight: '600',
                            textTransform: 'capitalize',
                          }}
                        >
                          {emp.userType}
                        </span>
                      </td>

                      {/* Branch */}
                      <td style={{ padding: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <FaCodeBranch style={{ color: '#4a5568', fontSize: '11px' }} />
                          <span style={{ fontSize: '13px', fontWeight: '600', color: '#2d3748' }}>
                            {emp.branchName || emp.branchId?.branchName || 'Main Branch'}
                          </span>
                        </div>
                        {emp.supervisorName && emp.userType === 'salesman' && (
                          <div style={{ fontSize: '11px', color: '#718096', marginTop: '2px' }}>
                            Sup: {emp.supervisorName}
                          </div>
                        )}
                      </td>

                      {/* Department / Sector */}
                      <td style={{ padding: '16px' }}>
                        {sec ? (
                          <span
                            style={{
                              padding: '4px 10px',
                              borderRadius: '16px',
                              fontSize: '12px',
                              fontWeight: '700',
                              background: `${sec.color || '#3182ce'}22`,
                              color: sec.color || '#3182ce',
                              border: `1px solid ${sec.color || '#3182ce'}44`,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <span
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                background: sec.color || '#3182ce',
                              }}
                            />
                            {sec.name || 'Sector'}
                          </span>
                        ) : (
                          <span style={{ color: '#a0aec0', fontSize: '12px' }}>Unassigned</span>
                        )}
                      </td>

                      {/* Attendance Shift Policy */}
                      <td style={{ padding: '16px' }}>
                        {att ? (
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <FaClock style={{ color: '#3182ce', fontSize: '12px' }} />
                              <span
                                style={{
                                  fontWeight: '700',
                                  color: '#2b6cb0',
                                  background: '#ebf8ff',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  fontSize: '12px',
                                  border: '1px solid #bee3f8',
                                }}
                              >
                                {att.name}
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: '11px',
                                color: '#4a5568',
                                marginTop: '4px',
                                fontWeight: '500',
                              }}
                            >
                              ðŸ•’{' '}
                              {att.type === 'FLEXIBLE'
                                ? `${att.requiredDailyHours || 8}h/day`
                                : `${att.shiftStartTime || ''} - ${att.shiftEndTime || ''}`}
                              {att.requiredDailyHours ? ` (${att.requiredDailyHours}h)` : ''}
                            </div>
                            {isActive && (
                              <button
                                type="button"
                                onClick={() => openEditShiftModal(emp)}
                                style={{
                                  marginTop: '4px',
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  color: '#3182ce',
                                  fontSize: '11px',
                                  fontWeight: '600',
                                  cursor: 'pointer',
                                  textDecoration: 'underline',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                }}
                              >
                                <FaEdit style={{ fontSize: '10px' }} /> Change Shift
                              </button>
                            )}
                          </div>
                        ) : (
                          <div>
                            <span style={{ color: '#e53e3e', fontSize: '12px', fontWeight: '600' }}>
                              âš ï¸ Unassigned
                            </span>
                            {isActive && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => openEditShiftModal(emp)}
                                  style={{
                                    marginTop: '3px',
                                    background: 'none',
                                    border: 'none',
                                    padding: 0,
                                    color: '#3182ce',
                                    fontSize: '11px',
                                    fontWeight: '600',
                                    cursor: 'pointer',
                                    textDecoration: 'underline',
                                  }}
                                >
                                  + Assign Shift
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Salary Policy */}
                      <td style={{ padding: '16px' }}>
                        {sal ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FaFileInvoiceDollar style={{ color: '#805ad5' }} />
                            <div>
                              <div style={{ fontWeight: '600', color: '#6b46c1' }}>
                                {sal.policyName}
                              </div>
                              <div style={{ fontSize: '11px', color: '#718096' }}>
                                Basic: {sal.basicPercentageOfCTC}%
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#a0aec0' }}>Not assigned</span>
                        )}
                      </td>

                      {/* CTC */}
                      <td style={{ padding: '16px', fontWeight: '700', color: '#2d3748' }}>
                        â‚¹{((emp.currentSalaryCTC || 0) / 1).toLocaleString('en-IN')}
                      </td>

                      {/* Geofence Enforcement Toggle */}
                      <td style={{ padding: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleGeofence(emp)}
                            title={
                              emp.isGeofenceEnforced !== false
                                ? 'Click to exempt this employee from geofence checks'
                                : 'Click to enforce geofence checks for this employee'
                            }
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '4px 10px',
                              borderRadius: '16px',
                              border: 'none',
                              fontSize: '11px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              background:
                                emp.isGeofenceEnforced !== false ? '#c6f6d5' : '#fed7d7',
                              color:
                                emp.isGeofenceEnforced !== false ? '#22543d' : '#822727',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <FaMapMarkerAlt />
                            {emp.isGeofenceEnforced !== false ? 'Enforced' : 'Exempt'}
                          </button>
                          {emp.customGeofences && emp.customGeofences.length > 0 && (
                            <span
                              title={`${emp.customGeofences.length} custom zone(s) assigned`}
                              style={{
                                fontSize: '11px',
                                background: '#ebf8ff',
                                color: '#2b6cb0',
                                padding: '2px 6px',
                                borderRadius: '8px',
                                fontWeight: '600',
                              }}
                            >
                              {emp.customGeofences.length} zone(s)
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td style={{ padding: '16px' }}>
                        <span
                          style={{
                            padding: '4px 12px',
                            borderRadius: '20px',
                            fontSize: '12px',
                            fontWeight: '700',
                            background: isActive ? '#c6f6d5' : '#fed7d7',
                            color: isActive ? '#22543d' : '#822727',
                          }}
                        >
                          {emp.employmentStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '16px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => setSelectedProfile(emp)}
                            style={{
                              padding: '6px 10px',
                              background: '#edf2f7',
                              border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              color: '#4a5568',
                              fontSize: '12px',
                              fontWeight: '600',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <FaEye /> Profile
                          </button>
                          {isActive && (
                            <>
                              <button
                                onClick={() => openEditShiftModal(emp)}
                                style={{
                                  padding: '6px 10px',
                                  background: '#ebf8ff',
                                  border: '1px solid #bee3f8',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  color: '#2b6cb0',
                                  fontSize: '12px',
                                  fontWeight: '600',
                                }}
                              >
                                Edit Shift
                              </button>
                              <button
                                onClick={() => {
                                  setEditProfile(emp)
                                  setEditType('salary')
                                  setEditForm({
                                    newCTC: emp.currentSalaryCTC || '',
                                    newPolicyId: emp.currentSalaryPolicyId?._id || '',
                                    employeeSectorId:
                                      emp.employeeSectorId?._id || emp.employeeSectorId || '',
                                    reason: '',
                                  })
                                }}
                                style={{
                                  padding: '6px 10px',
                                  background: '#faf5ff',
                                  border: '1px solid #e9d8fd',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  color: '#6b46c1',
                                  fontSize: '12px',
                                  fontWeight: '600',
                                }}
                              >
                                Edit Salary
                              </button>
                              <button
                                onClick={() => {
                                  setEditProfile(emp)
                                  setEditType('sector')
                                  setEditForm({
                                    newCTC: emp.currentSalaryCTC || '',
                                    newPolicyId: '',
                                    employeeSectorId:
                                      emp.employeeSectorId?._id || emp.employeeSectorId || '',
                                    reason: '',
                                  })
                                }}
                                style={{
                                  padding: '6px 10px',
                                  background: '#fffaf0',
                                  border: '1px solid #feebc8',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  color: '#c05621',
                                  fontSize: '12px',
                                  fontWeight: '600',
                                }}
                              >
                                Edit Sector
                              </button>
                              <button
                                onClick={() => handleTerminate(emp)}
                                style={{
                                  padding: '6px 10px',
                                  background: '#fff5f5',
                                  border: '1px solid #fed7d7',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  color: '#e53e3e',
                                  fontSize: '12px',
                                  fontWeight: '600',
                                }}
                              >
                                Terminate
                              </button>
                            </>
                          )}
                          {(roleInfo.role === 1 || roleInfo.role === 2) && (
                            <button
                              type="button"
                              title="Delete employee from HRMS Roster (Role 1 & 2 only)"
                              onClick={() => handleDeleteFromRoster(emp)}
                              style={{
                                padding: '6px 10px',
                                background: '#fff5f5',
                                border: '1px solid #feb2b2',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                color: '#c53030',
                                fontSize: '12px',
                                fontWeight: '600',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                transition: 'all 0.15s ease',
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.background = '#fed7d7'
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.background = '#fff5f5'
                              }}
                            >
                              <FaTrash style={{ fontSize: '11px' }} /> Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Enroll / Assign Employees to Policies */}
      {showAssignModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '650px',
              width: '100%',
              padding: '26px',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 20px 40px rgba(0,0,0,0.15)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '18px',
                borderBottom: '1px solid #edf2f7',
                paddingBottom: '12px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                  Enroll Staff in HRMS V2
                </h3>
                <p style={{ margin: '3px 0 0 0', color: '#718096', fontSize: '12px' }}>
                  Assign branch staff or salesmen to Attendance & Salary structure policies.
                </p>
              </div>
              <button
                onClick={() => setShowAssignModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '18px',
                  cursor: 'pointer',
                  color: '#a0aec0',
                }}
              >
                <FaTimes />
              </button>
            </div>

            <form
              onSubmit={handleCreateAssignment}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              {/* Scope & Sector Selection Box - Role-Based Hierarchy */}
              {roleInfo.role === 1 && (
                <div
                  style={{
                    background: '#f8fafc',
                    padding: '16px',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #edf2f7',
                      paddingBottom: '8px',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: '700',
                        color: '#2d3748',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FaLayerGroup style={{ color: '#3182ce' }} /> 1. Select Scope & Department
                    </span>
                    <span style={{ fontSize: '11px', color: '#718096' }}>
                      Company &rarr; Branch &rarr; Sector / Type
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                      gap: '12px',
                    }}
                  >
                    {/* 1. Select Company */}
                    <div>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: '600',
                          color: '#2d3748',
                          marginBottom: '6px',
                        }}
                      >
                        <FaBuilding style={{ color: '#3182ce' }} /> 1. Select Company *
                      </label>
                      <select
                        value={selectedCompanyId}
                        onChange={(e) => handleCompanyChange(e.target.value)}
                        required
                        disabled={loadingCompanies}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          background: '#ffffff',
                          cursor: 'pointer',
                        }}
                      >
                        <option value="">
                          {loadingCompanies ? 'Loading companies...' : '-- Select Company --'}
                        </option>
                        {companies.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.companyName}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 2. Select Branch */}
                    <div>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: '600',
                          color: '#2d3748',
                          marginBottom: '6px',
                        }}
                      >
                        <FaCodeBranch style={{ color: '#805ad5' }} /> 2. Select Branch *
                      </label>
                      <AsyncSelectDropdown
                        id="roster-branch-select-role1"
                        isMulti={false}
                        value={selectedBranchOption}
                        onChange={handleBranchChange}
                        loadOptions={loadBranchOptions}
                        dependencies={[selectedCompanyId]}
                        placeholder={
                          !selectedCompanyId
                            ? 'Select company first'
                            : 'Search or scroll branches...'
                        }
                        isDisabled={!selectedCompanyId}
                        isClearable={true}
                        limit={20}
                        noOptionsMessage={
                          !selectedCompanyId ? 'Select company first' : 'No branches found'
                        }
                      />
                    </div>

                    {/* 3. Select Employee Sector / Type */}
                    <div>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: '600',
                          color: '#2d3748',
                          marginBottom: '6px',
                        }}
                      >
                        <FaLayerGroup style={{ color: '#dd6b20' }} /> 3. Employee Sector / Type
                      </label>
                      <select
                        value={newAssign.employeeSectorId}
                        onChange={(e) => handleModalSectorChange(e.target.value)}
                        disabled={!selectedBranchId}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          background: !selectedBranchId ? '#edf2f7' : '#ffffff',
                          cursor: !selectedBranchId ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <option value="">
                          {!selectedBranchId
                            ? 'Select branch first'
                            : modalAvailableSectors.length === 0
                              ? '-- No Sectors in Branch (All Staff) --'
                              : '-- All Sectors / Unassigned Staff --'}
                        </option>
                        {modalAvailableSectors.map((s) => (
                          <option key={s._id} value={s._id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {roleInfo.role === 2 && (
                <div
                  style={{
                    background: '#f8fafc',
                    padding: '16px',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #edf2f7',
                      paddingBottom: '8px',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: '700',
                        color: '#2d3748',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FaLayerGroup style={{ color: '#3182ce' }} /> 1. Select Branch & Department
                    </span>
                    <span
                      style={{
                        background: '#ebf8ff',
                        color: '#2b6cb0',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: '600',
                      }}
                    >
                      ðŸ¢ Company Scoped
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '12px',
                    }}
                  >
                    {/* 1. Select Branch */}
                    <div>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: '600',
                          color: '#2d3748',
                          marginBottom: '6px',
                        }}
                      >
                        <FaCodeBranch style={{ color: '#805ad5' }} /> 1. Select Branch *
                      </label>
                      <AsyncSelectDropdown
                        id="roster-branch-select-role2"
                        isMulti={false}
                        value={selectedBranchOption}
                        onChange={handleBranchChange}
                        loadOptions={loadBranchOptions}
                        dependencies={[roleInfo.companyId]}
                        placeholder="Search or scroll branches..."
                        isClearable={true}
                        limit={20}
                        noOptionsMessage="No branches found"
                      />
                    </div>

                    {/* 2. Select Employee Sector / Type */}
                    <div>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: '600',
                          color: '#2d3748',
                          marginBottom: '6px',
                        }}
                      >
                        <FaLayerGroup style={{ color: '#dd6b20' }} /> 2. Employee Sector / Type
                      </label>
                      <select
                        value={newAssign.employeeSectorId}
                        onChange={(e) => handleModalSectorChange(e.target.value)}
                        disabled={!selectedBranchId}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          background: !selectedBranchId ? '#edf2f7' : '#ffffff',
                          cursor: !selectedBranchId ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <option value="">
                          {!selectedBranchId
                            ? 'Select branch first'
                            : modalAvailableSectors.length === 0
                              ? '-- No Sectors in Branch (All Staff) --'
                              : '-- All Sectors / Unassigned Staff --'}
                        </option>
                        {modalAvailableSectors.map((s) => (
                          <option key={s._id} value={s._id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {(roleInfo.role === 3 || roleInfo.role === 4) && (
                <div
                  style={{
                    background: '#f8fafc',
                    padding: '16px',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #edf2f7',
                      paddingBottom: '8px',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: '700',
                        color: '#2d3748',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FaLayerGroup style={{ color: '#3182ce' }} /> 1. Select Department for this Branch
                    </span>
                    <span
                      style={{
                        background: '#f0fff4',
                        color: '#276749',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: '600',
                      }}
                    >
                      ðŸŒ¿ Branch Scoped
                    </span>
                  </div>

                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        fontWeight: '600',
                        color: '#2d3748',
                        marginBottom: '6px',
                      }}
                    >
                      <FaLayerGroup style={{ color: '#dd6b20' }} /> Employee Sector / Type
                    </label>
                    <select
                      value={newAssign.employeeSectorId}
                      onChange={(e) => handleModalSectorChange(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e0',
                        fontSize: '13px',
                        background: '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="">
                        {modalAvailableSectors.length === 0
                          ? '-- No Sectors in Branch (All Staff) --'
                          : '-- All Sectors / Unassigned Staff --'}
                      </option>
                      {modalAvailableSectors.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Informational Banner when Sector is selected */}
              {newAssign.employeeSectorId && (
                <div
                  style={{
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    borderRadius: '8px',
                    padding: '8px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12px',
                    color: '#1e40af',
                  }}
                >
                  <FaLayerGroup style={{ color: '#3b82f6', flexShrink: 0 }} />
                  <span>
                    Department Sector Selected:{' '}
                    <strong>
                      {sectors.find(
                        (s) => String(s._id) === String(newAssign.employeeSectorId),
                      )?.name || 'Selected Sector'}
                    </strong>
                    . Staff dropdowns below are filtered for this sector.
                  </span>
                </div>
              )}

              {/* Employee Type Selector: Supervisor vs Salesman */}
              <div>
                <label
                  style={{
                    fontSize: '12px',
                    fontWeight: '600',
                    color: '#4a5568',
                    marginBottom: '6px',
                    display: 'block',
                  }}
                >
                  Employee Type *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => handleEmployeeTypeChange('salesman')}
                    style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border:
                        employeeType === 'salesman' ? '2px solid #3182ce' : '1px solid #e2e8f0',
                      background: employeeType === 'salesman' ? '#ebf8ff' : '#f7fafc',
                      color: employeeType === 'salesman' ? '#2b6cb0' : '#4a5568',
                      fontWeight: employeeType === 'salesman' ? '700' : '500',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <FaUserTie /> Salesman (Multiple Selection)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEmployeeTypeChange('supervisor')}
                    style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border:
                        employeeType === 'supervisor' ? '2px solid #805ad5' : '1px solid #e2e8f0',
                      background: employeeType === 'supervisor' ? '#faf5ff' : '#f7fafc',
                      color: employeeType === 'supervisor' ? '#6b46c1' : '#4a5568',
                      fontWeight: employeeType === 'supervisor' ? '700' : '500',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <FaUserShield /> Supervisor
                  </button>
                </div>
              </div>

              {/* Conditional Employee Selection */}
              {employeeType === 'supervisor' ? (
                <div>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      fontWeight: '600',
                      color: '#2d3748',
                      marginBottom: '6px',
                    }}
                  >
                    <FaUserShield style={{ color: '#805ad5' }} /> Select Supervisor(s) to Assign *
                  </label>
                  <AsyncSelectDropdown
                    id="assign-supervisor-select"
                    isMulti={true}
                    hasSelectAll={true}
                    value={selectedSupervisorOptions}
                    onChange={(selected) => setSelectedSupervisorOptions(selected || [])}
                    loadOptions={loadSupervisorOptions}
                    dependencies={[
                      selectedCompanyId,
                      selectedBranchId,
                      roleInfo.companyId,
                      roleInfo.branchId,
                      employeeType,
                      newAssign.employeeSectorId,
                    ]}
                    placeholder={
                      roleInfo.role === 1 && (!selectedCompanyId || !selectedBranchId)
                        ? 'Select company & branch first'
                        : roleInfo.role === 2 && !selectedBranchId
                          ? 'Select branch first'
                          : newAssign.employeeSectorId
                            ? 'Search supervisors in this sector...'
                            : 'Search or scroll supervisors...'
                    }
                    isDisabled={
                      roleInfo.role === 1
                        ? !selectedCompanyId || !selectedBranchId
                        : roleInfo.role === 2
                          ? !selectedBranchId
                          : false
                    }
                    isClearable={true}
                    limit={20}
                    noOptionsMessage="No supervisors found for this selection"
                  />
                  {selectedSupervisorOptions?.length > 0 && (
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#6b46c1',
                        marginTop: '4px',
                        fontWeight: '500',
                      }}
                    >
                      Selected {selectedSupervisorOptions.length} supervisor(s) to enroll
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {/* Step 1 for salesman: Select Supervisor */}
                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        fontWeight: '600',
                        color: '#2d3748',
                        marginBottom: '6px',
                      }}
                    >
                      <FaUserShield style={{ color: '#3182ce' }} /> 1. Select Supervisor *
                    </label>
                    <AsyncSelectDropdown
                      id="assign-parent-supervisor-select"
                      isMulti={false}
                      value={selectedSupervisorOption}
                      onChange={(opt) => {
                        setSelectedSupervisorOption(opt)
                        setSelectedSalesmenOptions([])
                      }}
                      loadOptions={loadSupervisorOptions}
                      dependencies={[
                        selectedCompanyId,
                        selectedBranchId,
                        roleInfo.companyId,
                        roleInfo.branchId,
                        employeeType,
                        newAssign.employeeSectorId,
                      ]}
                      placeholder={
                        roleInfo.role === 1 && (!selectedCompanyId || !selectedBranchId)
                          ? 'Select company & branch first'
                          : roleInfo.role === 2 && !selectedBranchId
                            ? 'Select branch first'
                            : newAssign.employeeSectorId
                              ? 'Select supervisor in this sector...'
                              : 'Select supervisor...'
                      }
                      isDisabled={
                        roleInfo.role === 1
                          ? !selectedCompanyId || !selectedBranchId
                          : roleInfo.role === 2
                            ? !selectedBranchId
                            : false
                      }
                      isClearable={true}
                      limit={20}
                      noOptionsMessage="No supervisors found"
                    />
                  </div>

                  {/* Step 2 for salesman: Multi-Select Salesmen */}
                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        fontWeight: '600',
                        color: '#2d3748',
                        marginBottom: '6px',
                      }}
                    >
                      <FaUsers style={{ color: '#2b6cb0' }} /> 2. Select Salesmen (Multiple
                      Selection) *
                    </label>
                    <AsyncSelectDropdown
                      id="assign-salesman-multiselect"
                      isMulti={true}
                      hasSelectAll={true}
                      value={selectedSalesmenOptions}
                      onChange={(selected) => setSelectedSalesmenOptions(selected || [])}
                      loadOptions={loadSalesmenOptions}
                      dependencies={[
                        selectedCompanyId,
                        selectedBranchId,
                        roleInfo.branchId,
                        selectedSupervisorOption?.value,
                        newAssign.employeeSectorId,
                      ]}
                      placeholder={
                        !selectedSupervisorOption
                          ? 'Please select supervisor first'
                          : newAssign.employeeSectorId
                            ? 'Search salesmen in this sector...'
                            : 'Search or select multiple salesmen...'
                      }
                      isDisabled={!selectedSupervisorOption}
                      isClearable={true}
                      limit={20}
                      noOptionsMessage="No salesmen found for this supervisor"
                    />
                    {selectedSalesmenOptions?.length > 0 && (
                      <div
                        style={{
                          fontSize: '11px',
                          color: '#2b6cb0',
                          marginTop: '4px',
                          fontWeight: '500',
                        }}
                      >
                        Selected {selectedSalesmenOptions.length} salesman(men) for this policy
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Compensation & Joining Details */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label
                    style={{
                      fontSize: '12px',
                      fontWeight: '600',
                      color: '#4a5568',
                      marginBottom: '4px',
                      display: 'block',
                    }}
                  >
                    Annual CTC (â‚¹) *
                  </label>
                  <input
                    type="number"
                    required
                    value={newAssign.currentSalaryCTC}
                    onChange={(e) =>
                      setNewAssign({
                        ...newAssign,
                        currentSalaryCTC: parseFloat(e.target.value) || 0,
                      })
                    }
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '13px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div>
                  <label
                    style={{
                      fontSize: '12px',
                      fontWeight: '600',
                      color: '#4a5568',
                      marginBottom: '4px',
                      display: 'block',
                    }}
                  >
                    Monthly Gross (Calculated)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={`â‚¹${((newAssign.currentSalaryCTC || 0) / 12).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      background: '#edf2f7',
                      color: '#718096',
                      fontSize: '13px',
                      fontWeight: '600',
                      boxSizing: 'border-box',
                      cursor: 'not-allowed',
                    }}
                  />
                </div>
                <div>
                  <label
                    style={{
                      fontSize: '12px',
                      fontWeight: '600',
                      color: '#4a5568',
                      marginBottom: '4px',
                      display: 'block',
                    }}
                  >
                    Joining Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={newAssign.joiningDate}
                    onChange={(e) => setNewAssign({ ...newAssign, joiningDate: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '13px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              {/* Policies Assignment */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label
                    style={{
                      fontSize: '12px',
                      fontWeight: '600',
                      color: '#4a5568',
                      marginBottom: '4px',
                      display: 'block',
                    }}
                  >
                    Attendance Shift Policy *
                  </label>
                  <select
                    required
                    value={newAssign.currentAttendancePolicyId}
                    onChange={(e) =>
                      setNewAssign({ ...newAssign, currentAttendancePolicyId: e.target.value })
                    }
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '13px',
                      boxSizing: 'border-box',
                      background: '#fff',
                    }}
                  >
                    <option value="">Select Attendance Policy</option>
                    {attendancePolicies.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.name} ({a.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    style={{
                      fontSize: '12px',
                      fontWeight: '600',
                      color: '#4a5568',
                      marginBottom: '4px',
                      display: 'block',
                    }}
                  >
                    Salary Structure Policy *
                  </label>
                  <select
                    required
                    value={newAssign.currentSalaryPolicyId}
                    onChange={(e) =>
                      setNewAssign({ ...newAssign, currentSalaryPolicyId: e.target.value })
                    }
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '13px',
                      boxSizing: 'border-box',
                      background: '#fff',
                    }}
                  >
                    <option value="">Select Salary Policy</option>
                    {salaryPolicies.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.policyName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Geofence Enforcement */}
              <div
                style={{
                  background: '#f8fafc',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#2d3748',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={newAssign.isGeofenceEnforced}
                    onChange={(e) =>
                      setNewAssign({ ...newAssign, isGeofenceEnforced: e.target.checked })
                    }
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  Enforce Geofence on Check-in/out
                </label>
                <span
                  style={{
                    fontSize: '11px',
                    color: '#718096',
                    display: 'block',
                    marginLeft: '24px',
                    marginTop: '2px',
                    marginBottom: '8px',
                  }}
                >
                  Uncheck to exempt enrolled staff from attendance geofence boundaries
                </span>

                {newAssign.isGeofenceEnforced && (
                  <GeofenceMapPicker
                    customGeofences={newAssign.customGeofences}
                    onChange={(gfs) => setNewAssign({ ...newAssign, customGeofences: gfs })}
                  />
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '10px',
                  marginTop: '14px',
                  borderTop: '1px solid #edf2f7',
                  paddingTop: '14px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowAssignModal(false)}
                  style={{
                    padding: '8px 16px',
                    background: '#edf2f7',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#4a5568',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '8px 22px',
                    background: 'linear-gradient(135deg, #2b6cb0 0%, #2c5282 100%)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: '600',
                    fontSize: '13px',
                    boxShadow: '0 4px 12px rgba(43, 108, 176, 0.25)',
                  }}
                >
                  {submitting
                    ? 'Assigning...'
                    : employeeType === 'supervisor'
                      ? selectedSupervisorOptions.length > 1
                        ? `Assign ${selectedSupervisorOptions.length} Supervisors`
                        : 'Assign Supervisor'
                      : selectedSalesmenOptions.length > 1
                        ? `Assign ${selectedSalesmenOptions.length} Salesmen`
                        : 'Assign Salesman'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Shift / Salary */}
      {editProfile && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '450px',
              width: '100%',
              padding: '24px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>
                {editType === 'salary'
                  ? 'Update Salary & CTC'
                  : editType === 'shift'
                    ? 'Update Attendance Shift'
                    : 'Update Employee Sector'}
              </h3>
              <button
                onClick={() => setEditProfile(null)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <form
              onSubmit={handleUpdateSalaryOrShift}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              {editType === 'salary' ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>
                        New Annual CTC (â‚¹)
                      </label>
                      <input
                        type="number"
                        required
                        value={editForm.newCTC}
                        onChange={(e) => setEditForm({ ...editForm, newCTC: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '10px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e0',
                          fontSize: '14px',
                          boxSizing: 'border-box',
                          marginTop: '6px'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>
                        Monthly Gross
                      </label>
                      <input
                        type="text"
                        disabled
                        value={`â‚¹${((parseFloat(editForm.newCTC) || 0) / 12).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                        style={{
                          width: '100%',
                          padding: '10px',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          background: '#edf2f7',
                          color: '#718096',
                          fontSize: '14px',
                          fontWeight: '600',
                          boxSizing: 'border-box',
                          cursor: 'not-allowed',
                          marginTop: '6px'
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>
                      Salary Policy
                    </label>
                    <select
                      required
                      value={editForm.newPolicyId}
                      onChange={(e) => setEditForm({ ...editForm, newPolicyId: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '10px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e0',
                        fontSize: '14px',
                        boxSizing: 'border-box',
                      }}
                    >
                      <option value="">Select Policy</option>
                      {salaryPolicies.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.policyName}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : editType === 'shift' ? (
                <div>
                  {/* Current Assigned Shift Banner */}
                  <div
                    style={{
                      background: '#ebf8ff',
                      border: '1px solid #bee3f8',
                      borderRadius: '8px',
                      padding: '10px 14px',
                      marginBottom: '14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: '11px',
                          color: '#2b6cb0',
                          fontWeight: '700',
                          textTransform: 'uppercase',
                        }}
                      >
                        Current Assigned Shift
                      </span>
                      <div
                        style={{
                          fontWeight: '700',
                          color: '#2c5282',
                          fontSize: '14px',
                          marginTop: '2px',
                        }}
                      >
                        {editProfile?.currentAttendancePolicyId
                          ? `${editProfile.currentAttendancePolicyId.name} (${editProfile.currentAttendancePolicyId.shiftStartTime || ''} - ${editProfile.currentAttendancePolicyId.shiftEndTime || ''})`
                          : 'âš ï¸ No Shift Assigned'}
                      </div>
                    </div>
                    {editProfile?.userType && (
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: '700',
                          padding: '4px 8px',
                          borderRadius: '12px',
                          background: editProfile.userType === 'supervisor' ? '#e9d8fd' : '#e2e8f0',
                          color: editProfile.userType === 'supervisor' ? '#553c9a' : '#2d3748',
                          textTransform: 'capitalize',
                        }}
                      >
                        {editProfile.userType}
                      </span>
                    )}
                  </div>

                  <label
                    style={{
                      fontSize: '13px',
                      fontWeight: '700',
                      color: '#2d3748',
                      display: 'block',
                      marginBottom: '6px',
                    }}
                  >
                    Select New Shift / Attendance Policy *
                  </label>
                  <select
                    required
                    value={editForm.newPolicyId}
                    onChange={(e) => setEditForm({ ...editForm, newPolicyId: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '14px',
                      boxSizing: 'border-box',
                      marginBottom: '12px',
                      background: '#fff',
                    }}
                  >
                    <option value="">-- Choose Shift Policy --</option>
                    {attendancePolicies.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.name} ({a.shiftStartTime || 'Flexible'} - {a.shiftEndTime || ''}
                        {a.requiredDailyHours ? ` | ${a.requiredDailyHours}h/day` : ''})
                      </option>
                    ))}
                  </select>

                  {/* Selected Policy Live Preview Card */}
                  {(() => {
                    const sel = attendancePolicies.find((a) => a._id === editForm.newPolicyId)
                    if (!sel) return null
                    return (
                      <div
                        style={{
                          background: '#f7fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          padding: '10px 14px',
                          marginBottom: '14px',
                          fontSize: '12px',
                          color: '#4a5568',
                        }}
                      >
                        <div style={{ fontWeight: '700', color: '#2b6cb0', marginBottom: '4px' }}>
                          Shift Timing & Policy Details
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                          <div>
                            <strong>Type:</strong> {sel.type || 'SHIFT_WISE'}
                          </div>
                          <div>
                            <strong>Timing:</strong> {sel.shiftStartTime || 'N/A'} -{' '}
                            {sel.shiftEndTime || 'N/A'}
                          </div>
                          <div>
                            <strong>Daily Hours:</strong> {sel.requiredDailyHours || 8} hrs
                          </div>
                          <div>
                            <strong>Grace Period:</strong> {sel.gracePeriodMins || 15} mins
                          </div>
                        </div>
                      </div>
                    )
                  })()}

                  <div style={{ marginBottom: '12px' }}>
                    <label
                      style={{
                        fontSize: '13px',
                        fontWeight: '600',
                        color: '#4a5568',
                        display: 'block',
                        marginBottom: '6px',
                      }}
                    >
                      Effective From Date
                    </label>
                    <input
                      type="date"
                      value={editForm.effectiveFrom || ''}
                      onChange={(e) => setEditForm({ ...editForm, effectiveFrom: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e0',
                        fontSize: '14px',
                        boxSizing: 'border-box',
                        marginBottom: '14px',
                      }}
                    />
                  </div>

                  {/* Geofence Enforcement Edit */}
                  <div
                    style={{
                      background: '#f8fafc',
                      padding: '12px 16px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      marginBottom: '12px',
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '13px',
                        fontWeight: '600',
                        color: '#2d3748',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={editForm.isGeofenceEnforced}
                        onChange={(e) =>
                          setEditForm({ ...editForm, isGeofenceEnforced: e.target.checked })
                        }
                        style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                      />
                      Enforce Geofence on Check-in/out
                    </label>
                    <span
                      style={{
                        fontSize: '11px',
                        color: '#718096',
                        display: 'block',
                        marginLeft: '24px',
                        marginTop: '2px',
                        marginBottom: '8px',
                      }}
                    >
                      Uncheck to exempt this employee from attendance geofence boundaries
                    </span>

                    {editForm.isGeofenceEnforced && (
                      <GeofenceMapPicker
                        customGeofences={editForm.customGeofences}
                        onChange={(gfs) => setEditForm({ ...editForm, customGeofences: gfs })}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>
                    Employee Sector / Type
                  </label>
                  <select
                    value={editForm.employeeSectorId}
                    onChange={(e) => setEditForm({ ...editForm, employeeSectorId: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '14px',
                      boxSizing: 'border-box',
                    }}
                  >
                    <option value="">-- No Sector (Unassigned) --</option>
                    {sectors.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editType !== 'sector' && (
                <div>
                  <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>
                    Reason for Change
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Promotion, Policy Revision"
                    value={editForm.reason}
                    onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '14px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '10px',
                  marginTop: '10px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setEditProfile(null)}
                  style={{
                    padding: '8px 16px',
                    background: '#edf2f7',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '8px 20px',
                    background: '#2b6cb0',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: '600',
                  }}
                >
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bulk Shift Change */}
      {showBulkShiftModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
                borderBottom: '1px solid #edf2f7',
                paddingBottom: '12px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                  Bulk Change Shift
                </h3>
                <span style={{ fontSize: '12px', color: '#718096' }}>
                  Applying to {selectedUserIds.length} selected employees
                </span>
              </div>
              <button
                onClick={() => setShowBulkShiftModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleBulkShiftSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '13px', fontWeight: '700', color: '#2d3748', display: 'block', marginBottom: '6px' }}>
                  Target Attendance Shift Policy *
                </label>
                <select
                  required
                  value={bulkShiftForm.newAttendancePolicyId}
                  onChange={(e) => setBulkShiftForm({ ...bulkShiftForm, newAttendancePolicyId: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                    marginBottom: '10px',
                    background: '#fff',
                  }}
                >
                  <option value="">-- Choose Shift Policy --</option>
                  {attendancePolicies.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.name} ({a.shiftStartTime || 'Flexible'} - {a.shiftEndTime || ''}
                      {a.requiredDailyHours ? ` | ${a.requiredDailyHours}h/day` : ''})
                    </option>
                  ))}
                </select>

                {/* Selected Policy Live Preview Card */}
                {(() => {
                  const sel = attendancePolicies.find((a) => a._id === bulkShiftForm.newAttendancePolicyId)
                  if (!sel) return null
                  return (
                    <div
                      style={{
                        background: '#f7fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        padding: '10px 14px',
                        marginBottom: '12px',
                        fontSize: '12px',
                        color: '#4a5568',
                      }}
                    >
                      <div style={{ fontWeight: '700', color: '#2b6cb0', marginBottom: '4px' }}>
                        Selected Shift Timings
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                        <div><strong>Type:</strong> {sel.type || 'SHIFT_WISE'}</div>
                        <div><strong>Timing:</strong> {sel.shiftStartTime || 'N/A'} - {sel.shiftEndTime || 'N/A'}</div>
                        <div><strong>Daily Hours:</strong> {sel.requiredDailyHours || 8} hrs</div>
                        <div><strong>Grace Period:</strong> {sel.gracePeriodMins || 15} mins</div>
                      </div>
                    </div>
                  )
                })()}
              </div>

              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '6px' }}>
                  Effective From (Optional)
                </label>
                <input
                  type="date"
                  value={bulkShiftForm.effectiveFrom}
                  onChange={(e) => setBulkShiftForm({ ...bulkShiftForm, effectiveFrom: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowBulkShiftModal(false)}
                  style={{ padding: '8px 16px', background: '#edf2f7', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '8px 20px',
                    background: '#3182ce',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    fontWeight: '600',
                  }}
                >
                  {submitting ? 'Applying...' : `Apply Shift to ${selectedUserIds.length} Staff`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bulk Salary Change */}
      {showBulkSalaryModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
                borderBottom: '1px solid #edf2f7',
                paddingBottom: '12px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                  Bulk Change Salary Structure
                </h3>
                <span style={{ fontSize: '12px', color: '#718096' }}>
                  Applying to {selectedUserIds.length} selected employees
                </span>
              </div>
              <button
                onClick={() => setShowBulkSalaryModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleBulkSalarySubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '6px' }}>
                  Target Salary Structure Policy *
                </label>
                <select
                  required
                  value={bulkSalaryForm.newSalaryPolicyId}
                  onChange={(e) => setBulkSalaryForm({ ...bulkSalaryForm, newSalaryPolicyId: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                >
                  <option value="">Select Salary Policy</option>
                  {salaryPolicies.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.policyName}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '6px' }}>
                    New Annual CTC (â‚¹) (Optional)
                  </label>
                  <input
                    type="number"
                    placeholder="Leave empty to keep current CTC"
                    value={bulkSalaryForm.newSalaryCTC}
                    onChange={(e) => setBulkSalaryForm({ ...bulkSalaryForm, newSalaryCTC: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '14px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '6px' }}>
                    Monthly Gross
                  </label>
                  <input
                    type="text"
                    disabled
                    value={bulkSalaryForm.newSalaryCTC ? `â‚¹${((parseFloat(bulkSalaryForm.newSalaryCTC) || 0) / 12).toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '-'}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      background: '#edf2f7',
                      color: '#718096',
                      fontSize: '14px',
                      fontWeight: '600',
                      boxSizing: 'border-box',
                      cursor: 'not-allowed',
                    }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '6px' }}>
                  Reason for Revision
                </label>
                <input
                  type="text"
                  placeholder="e.g. Annual Revision, Group Appraisal"
                  value={bulkSalaryForm.reason}
                  onChange={(e) => setBulkSalaryForm({ ...bulkSalaryForm, reason: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowBulkSalaryModal(false)}
                  style={{ padding: '8px 16px', background: '#edf2f7', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '8px 20px',
                    background: '#805ad5',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    fontWeight: '600',
                  }}
                >
                  {submitting ? 'Applying...' : `Apply Salary to ${selectedUserIds.length} Staff`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bulk Sector Change */}
      {showBulkSectorModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
                borderBottom: '1px solid #edf2f7',
                paddingBottom: '12px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                  Bulk Change Sector / Type
                </h3>
                <span style={{ fontSize: '12px', color: '#718096' }}>
                  Applying to {selectedUserIds.length} selected employees
                </span>
              </div>
              <button
                onClick={() => setShowBulkSectorModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleBulkSectorSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '6px' }}>
                  Target Sector *
                </label>
                <select
                  value={bulkSectorForm.employeeSectorId}
                  onChange={(e) => setBulkSectorForm({ ...bulkSectorForm, employeeSectorId: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e0',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                >
                  <option value="">-- Remove Sector (Unassigned) --</option>
                  {sectors.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowBulkSectorModal(false)}
                  style={{ padding: '8px 16px', background: '#edf2f7', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '8px 20px',
                    background: '#d69e2e',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    fontWeight: '600',
                  }}
                >
                  {submitting ? 'Applying...' : `Apply Sector to ${selectedUserIds.length} Staff`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bulk Geofence Toggle */}
      {showBulkGeofenceModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
                borderBottom: '1px solid #edf2f7',
                paddingBottom: '12px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                  Bulk Toggle Geofence
                </h3>
                <span style={{ fontSize: '12px', color: '#718096' }}>
                  Configuring {selectedUserIds.length} selected employees
                </span>
              </div>
              <button
                onClick={() => setShowBulkGeofenceModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleBulkGeofenceSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'block', marginBottom: '8px' }}>
                  Select Enforcement Mode
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: bulkGeofenceForm.isGeofenceEnforced ? '2px solid #38a169' : '1px solid #e2e8f0',
                      background: bulkGeofenceForm.isGeofenceEnforced ? '#f0fff4' : '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      name="bulkGeofenceRadio"
                      checked={bulkGeofenceForm.isGeofenceEnforced === true}
                      onChange={() => setBulkGeofenceForm({ ...bulkGeofenceForm, isGeofenceEnforced: true })}
                    />
                    <div>
                      <div style={{ fontWeight: '700', color: '#22543d', fontSize: '13px' }}>
                        Enforce Geofence Verification (ON)
                      </div>
                      <div style={{ fontSize: '11px', color: '#718096' }}>
                        Employees must be inside designated geofence zones when marking attendance.
                      </div>
                    </div>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: !bulkGeofenceForm.isGeofenceEnforced ? '2px solid #e53e3e' : '1px solid #e2e8f0',
                      background: !bulkGeofenceForm.isGeofenceEnforced ? '#fff5f5' : '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      name="bulkGeofenceRadio"
                      checked={bulkGeofenceForm.isGeofenceEnforced === false}
                      onChange={() => setBulkGeofenceForm({ ...bulkGeofenceForm, isGeofenceEnforced: false })}
                    />
                    <div>
                      <div style={{ fontWeight: '700', color: '#822727', fontSize: '13px' }}>
                        Exempt from Geofence Verification (OFF)
                      </div>
                      <div style={{ fontSize: '11px', color: '#718096' }}>
                        Employees can check in from any location without location restriction.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowBulkGeofenceModal(false)}
                  style={{ padding: '8px 16px', background: '#edf2f7', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '8px 20px',
                    background: '#dd6b20',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    fontWeight: '600',
                  }}
                >
                  {submitting ? 'Applying...' : `Update Geofence for ${selectedUserIds.length} Staff`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: View Full Profile */}
      {selectedProfile && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '600px',
              width: '100%',
              padding: '24px',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>
                {selectedProfile.userName || 'Employee Profile'}
              </h3>
              <button
                onClick={() => setSelectedProfile(null)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <div
              style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '14px' }}
            >
              <div>
                <strong>User ID:</strong> {selectedProfile.userId}
              </div>
              <div>
                <strong>Role:</strong> {selectedProfile.userType}
              </div>
              <div>
                <strong>Sector / Type:</strong>{' '}
                {selectedProfile.employeeSectorId ? (
                  <span
                    style={{
                      padding: '3px 10px',
                      borderRadius: '12px',
                      fontSize: '12px',
                      fontWeight: '700',
                      background: `${selectedProfile.employeeSectorId.color || '#3182ce'}22`,
                      color: selectedProfile.employeeSectorId.color || '#3182ce',
                      marginLeft: '6px',
                    }}
                  >
                    {selectedProfile.employeeSectorId.name || 'Sector'}
                  </span>
                ) : (
                  <span style={{ color: '#a0aec0', marginLeft: '6px' }}>Unassigned</span>
                )}
              </div>
              <div>
                <strong>Geofence Enforcement:</strong>{' '}
                <span
                  style={{
                    padding: '3px 10px',
                    borderRadius: '12px',
                    fontSize: '12px',
                    fontWeight: '700',
                    background:
                      selectedProfile.isGeofenceEnforced !== false ? '#c6f6d5' : '#fed7d7',
                    color:
                      selectedProfile.isGeofenceEnforced !== false ? '#22543d' : '#822727',
                    marginLeft: '6px',
                  }}
                >
                  {selectedProfile.isGeofenceEnforced !== false
                    ? 'Enforced (Inside Geofence Only)'
                    : 'Exempted (Can Check In From Anywhere)'}
                </span>
              </div>
              {selectedProfile.customGeofences && selectedProfile.customGeofences.length > 0 && (
                <div>
                  <strong>Custom Geofence Zones ({selectedProfile.customGeofences.length}):</strong>
                  <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {selectedProfile.customGeofences.map((gf, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: '#f8fafc',
                          padding: '6px 10px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          border: '1px solid #edf2f7',
                        }}
                      >
                        ðŸ“ <strong>{gf.label || `Zone ${idx + 1}`}</strong> â€” Lat: {gf.latitude}, Lng: {gf.longitude} (Radius: {gf.radiusMeters}m)
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <strong>Status:</strong> {selectedProfile.employmentStatus}
              </div>
              <div>
                <strong>Current CTC:</strong> â‚¹
                {(selectedProfile.currentSalaryCTC || 0).toLocaleString('en-IN')}
              </div>
              <div>
                <strong>Joining Date:</strong>{' '}
                {selectedProfile.joiningDate
                  ? new Date(selectedProfile.joiningDate).toLocaleDateString()
                  : 'N/A'}
              </div>

              {selectedProfile.salaryHistory && selectedProfile.salaryHistory.length > 0 && (
                <div style={{ marginTop: '10px' }}>
                  <h4 style={{ margin: '0 0 6px 0', fontSize: '14px', color: '#2d3748' }}>
                    Salary History
                  </h4>
                  <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px' }}>
                    {selectedProfile.salaryHistory.map((s, idx) => (
                      <div
                        key={idx}
                        style={{
                          fontSize: '12px',
                          padding: '4px 0',
                          borderBottom: '1px solid #edf2f7',
                        }}
                      >
                        â‚¹{(s.baseSalaryCTC || 0).toLocaleString()} (Effective:{' '}
                        {new Date(s.effectiveFrom).toLocaleDateString()}) - {s.reason || 'N/A'}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedProfile.shiftHistory && selectedProfile.shiftHistory.length > 0 && (
                <div style={{ marginTop: '10px' }}>
                  <h4 style={{ margin: '0 0 6px 0', fontSize: '14px', color: '#2d3748' }}>
                    Shift History
                  </h4>
                  <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px' }}>
                    {selectedProfile.shiftHistory.map((s, idx) => (
                      <div
                        key={idx}
                        style={{
                          fontSize: '12px',
                          padding: '4px 0',
                          borderBottom: '1px solid #edf2f7',
                        }}
                      >
                        Policy ID: {s.attendancePolicyId} (From:{' '}
                        {new Date(s.effectiveFrom).toLocaleDateString()})
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginTop: '20px', textAlign: 'right' }}>
              <button
                onClick={() => setSelectedProfile(null)}
                style={{
                  padding: '8px 18px',
                  background: '#2b6cb0',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/EmployeeSectors/index.js`
```js
import React, { useState, useEffect, useCallback } from 'react'
import api from '../api/v2Api'
import {
  getUserRoleInfo,
  fetchCompaniesList,
  fetchBranchesList,
} from '../utils/scopeHelper'
import {
  FaPlus,
  FaSearch,
  FaEdit,
  FaTimes,
  FaCheck,
  FaBuilding,
  FaUsers,
  FaUserTie,
  FaChevronDown,
  FaChevronRight,
  FaSitemap,
  FaCodeBranch,
} from 'react-icons/fa'

const PRESET_COLORS = [
  { label: 'Royal Blue', hex: '#3182CE' },
  { label: 'Indigo Purple', hex: '#6B46C1' },
  { label: 'Teal Cyan', hex: '#319795' },
  { label: 'Emerald Green', hex: '#38A169' },
  { label: 'Amber Orange', hex: '#DD6B20' },
  { label: 'Crimson Red', hex: '#E53E3E' },
  { label: 'Deep Pink', hex: '#D53F8C' },
  { label: 'Slate Gray', hex: '#4A5568' },
]

export default function EmployeeSectors() {
  const [sectors, setSectors] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null, id: null, username: '' })
  const [companies, setCompanies] = useState([])
  const [branches, setBranches] = useState([])
  const [selectedCompanyId, setSelectedCompanyId] = useState('')
  const [selectedBranchId, setSelectedBranchId] = useState('')

  // Modal State
  const [showModal, setShowModal] = useState(false)
  const [editingSector, setEditingSector] = useState(null)
  const [formData, setFormData] = useState({
    name: '',
    color: '#3182CE',
    description: '',
    companyId: '',
    branchId: '',
  })
  const [submitting, setSubmitting] = useState(false)

  // Department Tree / Members Assignment State
  const [treeLoading, setTreeLoading] = useState(false)
  const [treeData, setTreeData] = useState({ supervisors: [], unassignedSalesmen: [] })
  const [memberSearch, setMemberSearch] = useState('')
  const [assignedSupervisorIds, setAssignedSupervisorIds] = useState(new Set())
  const [assignedSalesmanIds, setAssignedSalesmanIds] = useState(new Set())
  const [expandedSupervisors, setExpandedSupervisors] = useState(new Set())
  const [modalBranches, setModalBranches] = useState([])

  const isSuperAdmin = roleInfo.role === 1
  const isCompanyAdmin = roleInfo.role === 2
  const isBranchAdmin = roleInfo.role === 3
  const isSupervisor = roleInfo.role === 4
  const canManage = isSuperAdmin || isCompanyAdmin || isBranchAdmin || isSupervisor

  // Load Sectors list
  const loadSectors = useCallback(async () => {
    setLoading(true)
    try {
      const params = {}
      const targetComp = isSuperAdmin ? selectedCompanyId : roleInfo.companyId || selectedCompanyId
      if (targetComp) params.companyId = targetComp
      if (selectedBranchId) params.branchId = selectedBranchId

      const res = await api.get('/employee-sector', { params })
      const data = Array.isArray(res.data) ? res.data : res.data?.data || []
      setSectors(data)
    } catch (err) {
      console.error('Failed to load sectors:', err)
    } finally {
      setLoading(false)
    }
  }, [isSuperAdmin, roleInfo.companyId, selectedCompanyId, selectedBranchId])

  // Initialize Role and Companies
  useEffect(() => {
    const info = getUserRoleInfo()
    setRoleInfo(info)

    if (info.role === 1) {
      fetchCompaniesList().then((data) => {
        setCompanies(data)
        if (data.length > 0) {
          setSelectedCompanyId(data[0]._id)
          fetchBranchesList(data[0]._id).then(setBranches)
        }
      })
    } else if (info.role === 2) {
      setSelectedCompanyId(info.companyId || '')
      fetchBranchesList(info.companyId).then(setBranches)
    } else {
      setSelectedCompanyId(info.companyId || '')
      setSelectedBranchId(info.branchId || '')
    }
  }, [])

  // When selected company changes in header filter (Role 1)
  const handleCompanyFilterChange = (compId) => {
    setSelectedCompanyId(compId)
    setSelectedBranchId('')
    if (compId) {
      fetchBranchesList(compId).then(setBranches)
    } else {
      setBranches([])
    }
  }

  useEffect(() => {
    if (!isSuperAdmin || selectedCompanyId) {
      loadSectors()
    }
  }, [loadSectors, isSuperAdmin, selectedCompanyId, selectedBranchId])

  // Fetch Department Tree for Modal
  const loadDepartmentTree = useCallback(
    async (compId, bId, currentSectorId = null) => {
      setTreeLoading(true)
      try {
        const params = {}
        if (compId) params.companyId = compId
        if (bId) params.branchId = bId

        const res = await api.get('/employee-sector/department-tree', { params })
        const { supervisors = [], unassignedSalesmen = [] } = res.data || {}

        setTreeData({ supervisors, unassignedSalesmen })

        // Auto-expand all supervisors by default
        const allSupIds = new Set(supervisors.map((s) => String(s._id)))
        setExpandedSupervisors(allSupIds)

        // If editing a sector, pre-select current members
        if (currentSectorId) {
          const preSelectedSups = new Set()
          const preSelectedSales = new Set()

          supervisors.forEach((sup) => {
            if (String(sup.employeeSectorId) === String(currentSectorId)) {
              preSelectedSups.add(String(sup._id))
            }
            (sup.salesmen || []).forEach((sal) => {
              if (String(sal.employeeSectorId) === String(currentSectorId)) {
                preSelectedSales.add(String(sal._id))
              }
            })
          })

          unassignedSalesmen.forEach((sal) => {
            if (String(sal.employeeSectorId) === String(currentSectorId)) {
              preSelectedSales.add(String(sal._id))
            }
          })

          setAssignedSupervisorIds(preSelectedSups)
          setAssignedSalesmanIds(preSelectedSales)
        }
      } catch (err) {
        console.error('Failed to load department tree:', err)
      } finally {
        setTreeLoading(false)
      }
    },
    []
  )

  // Open Create Modal
  const openCreateModal = () => {
    setEditingSector(null)
    const compId = isSuperAdmin ? selectedCompanyId : roleInfo.companyId || selectedCompanyId || ''
    let bId = isBranchAdmin || isSupervisor ? roleInfo.branchId || '' : selectedBranchId || ''

    if (compId) {
      fetchBranchesList(compId).then((brs) => {
        setModalBranches(brs)
        if (!bId && brs.length > 0) {
          bId = brs[0]._id
          setFormData((prev) => ({ ...prev, branchId: bId }))
          loadDepartmentTree(compId, bId, null)
        }
      })
    }

    setFormData({
      name: '',
      color: '#3182CE',
      description: '',
      companyId: compId,
      branchId: bId,
    })

    setAssignedSupervisorIds(new Set())
    setAssignedSalesmanIds(new Set())
    setMemberSearch('')

    loadDepartmentTree(compId, bId, null)
    setShowModal(true)
  }

  // Open Edit Modal
  const openEditModal = (sec) => {
    setEditingSector(sec)
    const compId = sec.companyId?._id || sec.companyId || selectedCompanyId || roleInfo.companyId || ''
    const bId = sec.branchId?._id || sec.branchId || ''

    setFormData({
      name: sec.name || '',
      color: sec.color || '#3182CE',
      description: sec.description || '',
      companyId: compId,
      branchId: bId,
    })

    setAssignedSupervisorIds(new Set())
    setAssignedSalesmanIds(new Set())
    setMemberSearch('')

    if (compId) {
      fetchBranchesList(compId).then(setModalBranches)
    }

    loadDepartmentTree(compId, bId, sec._id)
    setShowModal(true)
  }

  // Handle modal branch change
  const handleModalBranchChange = (newBranchId) => {
    setFormData((prev) => ({ ...prev, branchId: newBranchId }))
    loadDepartmentTree(formData.companyId, newBranchId, editingSector?._id)
  }

  // Handle modal company change (Role 1)
  const handleModalCompanyChange = (newCompanyId) => {
    let firstBranchId = ''
    if (newCompanyId) {
      fetchBranchesList(newCompanyId).then((brs) => {
        setModalBranches(brs)
        if (brs.length > 0) {
          firstBranchId = brs[0]._id
          setFormData((prev) => ({ ...prev, branchId: firstBranchId }))
          loadDepartmentTree(newCompanyId, firstBranchId, editingSector?._id)
        }
      })
    } else {
      setModalBranches([])
    }
    setFormData((prev) => ({ ...prev, companyId: newCompanyId, branchId: firstBranchId }))
    loadDepartmentTree(newCompanyId, firstBranchId, editingSector?._id)
  }

  // Toggle individual supervisor
  const toggleSupervisor = (supId) => {
    setAssignedSupervisorIds((prev) => {
      const next = new Set(prev)
      if (next.has(supId)) next.delete(supId)
      else next.add(supId)
      return next
    })
  }

  // Toggle individual salesman
  const toggleSalesman = (salId) => {
    setAssignedSalesmanIds((prev) => {
      const next = new Set(prev)
      if (next.has(salId)) next.delete(salId)
      else next.add(salId)
      return next
    })
  }

  // Toggle all salesmen under a supervisor
  const toggleSupervisorTeam = (sup) => {
    const teamSalIds = (sup.salesmen || []).map((s) => String(s._id))
    const allSelected = teamSalIds.every((id) => assignedSalesmanIds.has(id))

    setAssignedSalesmanIds((prev) => {
      const next = new Set(prev)
      if (allSelected) {
        teamSalIds.forEach((id) => next.delete(id))
      } else {
        teamSalIds.forEach((id) => next.add(id))
      }
      return next
    })
  }

  // Select all / Deselect all in Department Tree
  const toggleSelectAllMembers = () => {
    const allSupIds = treeData.supervisors.map((s) => String(s._id))
    const allSalIds = [
      ...treeData.supervisors.flatMap((s) => (s.salesmen || []).map((m) => String(m._id))),
      ...treeData.unassignedSalesmen.map((m) => String(m._id)),
    ]

    const allSelected =
      allSupIds.every((id) => assignedSupervisorIds.has(id)) &&
      allSalIds.every((id) => assignedSalesmanIds.has(id))

    if (allSelected) {
      setAssignedSupervisorIds(new Set())
      setAssignedSalesmanIds(new Set())
    } else {
      setAssignedSupervisorIds(new Set(allSupIds))
      setAssignedSalesmanIds(new Set(allSalIds))
    }
  }

  // Toggle expand/collapse supervisor team in accordion
  const toggleExpandSupervisor = (supId) => {
    setExpandedSupervisors((prev) => {
      const next = new Set(prev)
      if (next.has(supId)) next.delete(supId)
      else next.add(supId)
      return next
    })
  }

  // Save Sector & Synchronize Department Members
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.name.trim()) {
      alert('Please enter a sector name')
      return
    }

    const compId = formData.companyId || (isSuperAdmin ? selectedCompanyId : roleInfo.companyId)
    if (!compId) {
      alert('Please select a company first')
      return
    }

    if (!formData.branchId && (isSuperAdmin || isCompanyAdmin)) {
      alert('Please select a branch for this department')
      return
    }

    // Collect all visible supervisors and salesmen in this tree scope
    const scopeSupervisorIds = treeData.supervisors.map((s) => String(s._id))
    const scopeSalesmanIds = [
      ...treeData.supervisors.flatMap((s) => (s.salesmen || []).map((m) => String(m._id))),
      ...treeData.unassignedSalesmen.map((m) => String(m._id)),
    ]

    setSubmitting(true)
    try {
      const payload = {
        name: formData.name.trim(),
        color: formData.color,
        description: formData.description,
        companyId: compId,
        branchId: formData.branchId || null,
        assignedSupervisorIds: Array.from(assignedSupervisorIds),
        assignedSalesmanIds: Array.from(assignedSalesmanIds),
        scopeSupervisorIds,
        scopeSalesmanIds,
      }

      if (editingSector) {
        await api.put(`/employee-sector/${editingSector._id}`, payload)
        alert('Department sector and members updated successfully!')
      } else {
        await api.post('/employee-sector', payload)
        alert('Department sector created and members assigned successfully!')
      }
      setShowModal(false)
      loadSectors()
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving sector')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleActive = async (sec) => {
    const action = sec.isActive ? 'deactivate' : 'reactivate'
    if (!window.confirm(`Are you sure you want to ${action} the sector "${sec.name}"?`)) return

    try {
      if (sec.isActive) {
        await api.delete(`/employee-sector/${sec._id}`)
      } else {
        await api.put(`/employee-sector/${sec._id}`, { isActive: true })
      }
      loadSectors()
    } catch (err) {
      alert(err.response?.data?.message || `Failed to ${action} sector`)
    }
  }

  // Filtered sectors for table
  const filtered = sectors.filter((s) => {
    const q = search.toLowerCase()
    return (
      s.name?.toLowerCase().includes(q) ||
      s.slug?.toLowerCase().includes(q) ||
      s.description?.toLowerCase().includes(q) ||
      s.companyId?.companyName?.toLowerCase().includes(q) ||
      s.branchId?.branchName?.toLowerCase().includes(q)
    )
  })

  // Filtered members in Department Tree Modal
  const qMember = memberSearch.toLowerCase().trim()
  const filteredSupervisors = treeData.supervisors.filter((sup) => {
    if (!qMember) return true
    const supMatch =
      sup.name?.toLowerCase().includes(qMember) || sup.username?.toLowerCase().includes(qMember)
    const teamMatch = (sup.salesmen || []).some(
      (sal) =>
        sal.name?.toLowerCase().includes(qMember) || sal.username?.toLowerCase().includes(qMember)
    )
    return supMatch || teamMatch
  })

  const filteredUnassignedSalesmen = treeData.unassignedSalesmen.filter((sal) => {
    if (!qMember) return true
    return (
      sal.name?.toLowerCase().includes(qMember) || sal.username?.toLowerCase().includes(qMember)
    )
  })

  const totalEmployees = sectors.reduce((acc, s) => acc + (s.employeeCount || 0), 0)
  const totalSupervisors = sectors.reduce((acc, s) => acc + (s.supervisorCount || 0), 0)
  const totalSalesmen = sectors.reduce((acc, s) => acc + (s.salesmanCount || 0), 0)

  return (
    <div
      style={{
        padding: '24px',
        fontFamily: 'Inter, -apple-system, sans-serif',
        maxWidth: '1350px',
        margin: '0 auto',
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #3182CE 0%, #63B3ED 100%)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '18px',
              }}
            >
              <FaSitemap />
            </div>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: '22px',
                  fontWeight: '800',
                  color: '#1a202c',
                  letterSpacing: '-0.5px',
                }}
              >
                Department & Sector Management
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: '13px', color: '#718096' }}>
                Organize company departments, assign supervisors and sales teams, and enforce selective geofences.
              </p>
            </div>
          </div>
        </div>

        {canManage && (
          <button
            onClick={openCreateModal}
            style={{
              padding: '10px 18px',
              background: 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              cursor: 'pointer',
              fontWeight: '700',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(49, 130, 206, 0.3)',
              transition: 'all 0.2s ease',
            }}
          >
            <FaPlus /> Create Department / Sector
          </button>
        )}
      </div>

      {/* Stats Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div
          style={{
            background: '#fff',
            padding: '18px 20px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '10px',
              background: '#ebf8ff',
              color: '#3182ce',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px',
            }}
          >
            <FaSitemap />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
              Total Sectors
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c' }}>
              {sectors.length}
            </div>
          </div>
        </div>

        <div
          style={{
            background: '#fff',
            padding: '18px 20px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '10px',
              background: '#f0fff4',
              color: '#38a169',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px',
            }}
          >
            <FaCheck />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
              Active Sectors
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c' }}>
              {sectors.filter((s) => s.isActive).length}
            </div>
          </div>
        </div>

        <div
          style={{
            background: '#fff',
            padding: '18px 20px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '10px',
              background: '#faf5ff',
              color: '#805ad5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px',
            }}
          >
            <FaUserTie />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
              Supervisors Assigned
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c' }}>
              {totalSupervisors}
            </div>
          </div>
        </div>

        <div
          style={{
            background: '#fff',
            padding: '18px 20px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '10px',
              background: '#fffaf0',
              color: '#dd6b20',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px',
            }}
          >
            <FaUsers />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
              Salesmen Assigned
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c' }}>
              {totalSalesmen || totalEmployees}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar (Role 1 & 2 Cascading Selectors + Search) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '20px',
          background: '#fff',
          padding: '14px 20px',
          borderRadius: '12px',
          border: '1px solid #edf2f7',
        }}
      >
        <div style={{ position: 'relative', minWidth: '280px', flex: '1', maxWidth: '380px' }}>
          <FaSearch
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#a0aec0',
            }}
          />
          <input
            type="text"
            placeholder="Search sectors, slugs, branches..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              fontSize: '13px',
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {isSuperAdmin && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FaBuilding style={{ color: '#718096', fontSize: '14px' }} />
              <select
                value={selectedCompanyId}
                onChange={(e) => handleCompanyFilterChange(e.target.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e0',
                  fontSize: '13px',
                  background: '#fff',
                  fontWeight: '600',
                  color: '#2d3748',
                }}
              >
                <option value="">-- All Companies --</option>
                {companies.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(isSuperAdmin || isCompanyAdmin) && branches.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FaCodeBranch style={{ color: '#718096', fontSize: '14px' }} />
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e0',
                  fontSize: '13px',
                  background: '#fff',
                  fontWeight: '600',
                  color: '#2d3748',
                }}
              >
                <option value="">-- All Branches --</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.branchName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Main Sectors Table */}
      <div
        style={{
          background: '#fff',
          borderRadius: '14px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ padding: '60px', textAlign: 'center', color: '#718096' }}>
            <div style={{ fontSize: '14px', fontWeight: '600' }}>Loading departments and sectors...</div>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center' }}>
            <FaSitemap style={{ fontSize: '42px', color: '#cbd5e0', marginBottom: '12px' }} />
            <div style={{ fontSize: '16px', fontWeight: '700', color: '#2d3748' }}>
              No sectors or departments found
            </div>
            <p style={{ color: '#718096', fontSize: '13px', marginTop: '6px' }}>
              Create your first department sector to categorize employees and manage geofences.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
                    Department / Sector
                  </th>
                  <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
                    Company Name
                  </th>
                  <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
                    Branch Name
                  </th>
                  <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
                    Supervisors
                  </th>
                  <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
                    Salesmen
                  </th>
                  <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
                    Total Staff
                  </th>
                  <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase' }}>
                    Status
                  </th>
                  {canManage && (
                    <th style={{ padding: '14px 18px', fontSize: '11px', fontWeight: '700', color: '#718096', textTransform: 'uppercase', textAlign: 'right' }}>
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((sec) => (
                  <tr
                    key={sec._id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background 0.15s ease',
                      opacity: sec.isActive ? 1 : 0.6,
                    }}
                  >
                    {/* Sector Name & Color */}
                    <td style={{ padding: '16px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div
                          style={{
                            width: '12px',
                            height: '12px',
                            borderRadius: '50%',
                            background: sec.color || '#3182ce',
                            boxShadow: `0 0 6px ${sec.color || '#3182ce'}66`,
                            flexShrink: 0,
                          }}
                        />
                        <div>
                          <div style={{ fontWeight: '700', fontSize: '14px', color: '#1a202c' }}>
                            {sec.name}
                          </div>
                          {sec.description && (
                            <div style={{ fontSize: '12px', color: '#718096', marginTop: '2px' }}>
                              {sec.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Company Name */}
                    <td style={{ padding: '16px 18px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: '600',
                          background: '#f8fafc',
                          color: '#2d3748',
                          border: '1px solid #e2e8f0',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FaBuilding style={{ color: '#718096', fontSize: '11px' }} />
                        {sec.companyId?.companyName ||
                          sec.companyId?.name ||
                          companies.find((c) => String(c._id) === String(sec.companyId?._id || sec.companyId))?.companyName ||
                          'Company'}
                      </span>
                    </td>

                    {/* Branch Name */}
                    <td style={{ padding: '16px 18px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: '600',
                          background: '#ebf8ff',
                          color: '#2b6cb0',
                          border: '1px solid #bee3f8',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FaCodeBranch style={{ fontSize: '11px' }} />
                        {sec.branchId?.branchName ||
                          branches.find(
                            (b) => String(b._id) === String(sec.branchId?._id || sec.branchId)
                          )?.branchName ||
                          sec.branchName ||
                          'Branch'}
                      </span>
                    </td>

                    {/* Supervisors count */}
                    <td style={{ padding: '16px 18px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          background: '#faf5ff',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: '700',
                          color: '#6b46c1',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FaUserTie /> {sec.supervisorCount || 0}
                      </span>
                    </td>

                    {/* Salesmen count */}
                    <td style={{ padding: '16px 18px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          background: '#fffaf0',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: '700',
                          color: '#c05621',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FaUsers /> {sec.salesmanCount || 0}
                      </span>
                    </td>

                    {/* Total Staff */}
                    <td style={{ padding: '16px 18px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          background: '#edf2f7',
                          borderRadius: '12px',
                          fontSize: '12px',
                          fontWeight: '800',
                          color: '#2d3748',
                        }}
                      >
                        {sec.employeeCount || 0} staff
                      </span>
                    </td>

                    {/* Status */}
                    <td style={{ padding: '16px 18px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '16px',
                          fontSize: '11px',
                          fontWeight: '700',
                          background: sec.isActive ? '#c6f6d5' : '#fed7d7',
                          color: sec.isActive ? '#22543d' : '#822727',
                        }}
                      >
                        {sec.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    {/* Actions */}
                    {canManage && (
                      <td style={{ padding: '16px 18px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => openEditModal(sec)}
                            title="Edit sector and manage assigned supervisors & salesmen"
                            style={{
                              padding: '6px 12px',
                              background: '#ebf8ff',
                              border: '1px solid #bee3f8',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              color: '#2b6cb0',
                              fontSize: '12px',
                              fontWeight: '700',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <FaSitemap /> Department Members
                          </button>
                          <button
                            onClick={() => openEditModal(sec)}
                            title="Edit details"
                            style={{
                              padding: '6px 10px',
                              background: '#f7fafc',
                              border: '1px solid #cbd5e0',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              color: '#4a5568',
                              fontSize: '12px',
                              fontWeight: '600',
                            }}
                          >
                            <FaEdit />
                          </button>
                          <button
                            onClick={() => handleToggleActive(sec)}
                            style={{
                              padding: '6px 10px',
                              background: sec.isActive ? '#fff5f5' : '#f0fff4',
                              border: `1px solid ${sec.isActive ? '#fed7d7' : '#c6f6d5'}`,
                              borderRadius: '8px',
                              cursor: 'pointer',
                              color: sec.isActive ? '#e53e3e' : '#2f855a',
                              fontSize: '12px',
                              fontWeight: '600',
                            }}
                          >
                            {sec.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL: Create / Edit Sector with Hierarchical Department Assignment */}
      {showModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.55)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '18px',
              maxWidth: '860px',
              width: '100%',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '20px 24px',
                borderBottom: '1px solid #edf2f7',
                background: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    background: formData.color,
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '16px',
                  }}
                >
                  <FaSitemap />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#1a202c' }}>
                    {editingSector ? `Edit Department: ${editingSector.name}` : 'Create Department / Sector'}
                  </h3>
                  <p style={{ margin: '2px 0 0 0', color: '#718096', fontSize: '12px' }}>
                    Define department properties and assign supervisors and their reporting sales team.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '18px',
                  cursor: 'pointer',
                  color: '#a0aec0',
                  padding: '4px',
                }}
              >
                <FaTimes />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div style={{ padding: '24px', overflowY: 'auto', flex: '1', display: 'flex', flexDirection: 'column', gap: '22px' }}>
              {/* 1. Basic Details Card */}
              <div
                style={{
                  background: '#f8fafc',
                  padding: '18px 20px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: '700', color: '#2d3748', marginBottom: '14px' }}>
                  1. Department & Sector Details
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                  {/* Name */}
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#4a5568', marginBottom: '6px' }}>
                      Sector / Department Name *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Marketing, Sales, Tech Support, Operations"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e0',
                        fontSize: '13px',
                        boxSizing: 'border-box',
                        background: '#fff',
                      }}
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#4a5568', marginBottom: '6px' }}>
                      Description (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="Brief description of department responsibility..."
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e0',
                        fontSize: '13px',
                        boxSizing: 'border-box',
                        background: '#fff',
                      }}
                    />
                  </div>
                </div>

                {/* Color Palette */}
                <div style={{ marginTop: '16px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#4a5568', marginBottom: '8px' }}>
                    Department Badge Color
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {PRESET_COLORS.map((p) => {
                      const isSelected = formData.color.toLowerCase() === p.hex.toLowerCase()
                      return (
                        <button
                          key={p.hex}
                          type="button"
                          onClick={() => setFormData({ ...formData, color: p.hex })}
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            background: p.hex,
                            border: isSelected ? '3px solid #1a202c' : '2px solid transparent',
                            cursor: 'pointer',
                            outline: 'none',
                            boxShadow: isSelected ? '0 0 0 2px #fff inset' : 'none',
                            transition: 'transform 0.15s ease',
                          }}
                          title={p.label}
                        />
                      )
                    })}
                    <input
                      type="color"
                      value={formData.color}
                      onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                      style={{
                        width: '32px',
                        height: '32px',
                        border: 'none',
                        background: 'none',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                      title="Custom HEX color"
                    />
                    <span style={{ fontSize: '12px', fontWeight: '700', color: formData.color, marginLeft: '6px' }}>
                      {formData.color}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Role-Based Scoping (Company & Branch Selectors) */}
              <div
                style={{
                  background: '#f8fafc',
                  padding: '18px 20px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: '700', color: '#2d3748', marginBottom: '14px' }}>
                  2. Organization Hierarchy & Branch Scoping
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                  {/* Role 1: Select Company */}
                  {isSuperAdmin && (
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#4a5568', marginBottom: '6px' }}>
                        Company *
                      </label>
                      <select
                        value={formData.companyId || selectedCompanyId}
                        onChange={(e) => handleModalCompanyChange(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          background: '#fff',
                          fontWeight: '600',
                        }}
                      >
                        {companies.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.companyName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Role 1 & 2: Select Branch */}
                  {(isSuperAdmin || isCompanyAdmin) && (
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#4a5568', marginBottom: '6px' }}>
                        Branch Name *
                      </label>
                      <select
                        value={formData.branchId}
                        onChange={(e) => handleModalBranchChange(e.target.value)}
                        required
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e0',
                          fontSize: '13px',
                          background: '#fff',
                          fontWeight: '600',
                        }}
                      >
                        <option value="">-- Select Branch * --</option>
                        {modalBranches.map((b) => (
                          <option key={b._id} value={b._id}>
                            {b.branchName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Role 3 or 4: Fixed Branch Badge */}
                  {(isBranchAdmin || isSupervisor) && (
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#4a5568', marginBottom: '6px' }}>
                        Scope
                      </label>
                      <div
                        style={{
                          padding: '10px 14px',
                          background: '#edf2f7',
                          borderRadius: '8px',
                          fontSize: '13px',
                          fontWeight: '600',
                          color: '#2d3748',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FaCodeBranch style={{ color: '#4a5568' }} />
                        {isSupervisor
                          ? `Supervisor: @${roleInfo.username} (Branch Team)`
                          : 'Your Assigned Branch'}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Department Members Hierarchy Tree (Supervisors and their Salesmen) */}
              <div
                style={{
                  background: '#fff',
                  padding: '20px',
                  borderRadius: '12px',
                  border: '1px solid #cbd5e0',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                    marginBottom: '16px',
                    paddingBottom: '12px',
                    borderBottom: '1px solid #edf2f7',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: '800', color: '#1a202c', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <FaUsers style={{ color: '#3182ce' }} />
                      3. Department Members Assignment
                    </div>
                    <div style={{ fontSize: '12px', color: '#718096', marginTop: '2px' }}>
                      Select which supervisors and salesmen belong to this department sector.
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ fontSize: '12px', fontWeight: '700', color: '#4a5568' }}>
                      Selected:{' '}
                      <span style={{ color: '#3182ce' }}>{assignedSupervisorIds.size} Supervisors</span> â€¢{' '}
                      <span style={{ color: '#dd6b20' }}>{assignedSalesmanIds.size} Salesmen</span>
                    </div>

                    <button
                      type="button"
                      onClick={toggleSelectAllMembers}
                      style={{
                        padding: '6px 12px',
                        background: '#edf2f7',
                        border: '1px solid #cbd5e0',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: '700',
                        cursor: 'pointer',
                        color: '#2d3748',
                      }}
                    >
                      Toggle Select All
                    </button>
                  </div>
                </div>

                {/* Member Search filter */}
                <div style={{ marginBottom: '14px', position: 'relative' }}>
                  <FaSearch
                    style={{
                      position: 'absolute',
                      left: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#a0aec0',
                      fontSize: '12px',
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search supervisors or salesmen in this branch..."
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px 7px 30px',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {/* Tree Content */}
                {treeLoading ? (
                  <div style={{ padding: '30px', textAlign: 'center', color: '#718096', fontSize: '13px' }}>
                    Loading team members for selected scope...
                  </div>
                ) : filteredSupervisors.length === 0 && filteredUnassignedSalesmen.length === 0 ? (
                  <div style={{ padding: '30px', textAlign: 'center', color: '#a0aec0', fontSize: '13px' }}>
                    No supervisors or salesmen found for this company/branch selection.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '350px', overflowY: 'auto' }}>
                    {/* Supervisors Accordion List */}
                    {filteredSupervisors.map((sup) => {
                      const supId = String(sup._id)
                      const isSupChecked = assignedSupervisorIds.has(supId)
                      const isExpanded = expandedSupervisors.has(supId)
                      const teamSalesmen = sup.salesmen || []
                      const teamSelectedCount = teamSalesmen.filter((m) =>
                        assignedSalesmanIds.has(String(m._id))
                      ).length

                      return (
                        <div
                          key={supId}
                          style={{
                            border: '1px solid #e2e8f0',
                            borderRadius: '10px',
                            background: isSupChecked ? '#f0f9ff' : '#fafafa',
                            overflow: 'hidden',
                          }}
                        >
                          {/* Supervisor Row Header */}
                          <div
                            style={{
                              padding: '10px 14px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              background: isSupChecked ? '#e0f2fe' : '#f1f5f9',
                              borderBottom: isExpanded && teamSalesmen.length > 0 ? '1px solid #e2e8f0' : 'none',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <input
                                type="checkbox"
                                checked={isSupChecked}
                                onChange={() => toggleSupervisor(supId)}
                                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                              />
                              <div
                                style={{
                                  width: '26px',
                                  height: '26px',
                                  borderRadius: '6px',
                                  background: '#6b46c1',
                                  color: '#fff',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '12px',
                                }}
                              >
                                <FaUserTie />
                              </div>
                              <div>
                                <span style={{ fontWeight: '700', fontSize: '13px', color: '#1a202c' }}>
                                  {sup.name}
                                </span>
                                <span style={{ fontSize: '11px', color: '#718096', marginLeft: '6px' }}>
                                  (@{sup.username})
                                </span>
                                {sup.currentSector && (
                                  <span
                                    style={{
                                      marginLeft: '8px',
                                      padding: '2px 8px',
                                      borderRadius: '10px',
                                      fontSize: '10px',
                                      fontWeight: '700',
                                      background: `${sup.currentSector.color}22`,
                                      color: sup.currentSector.color,
                                      border: `1px solid ${sup.currentSector.color}44`,
                                    }}
                                  >
                                    Currently: {sup.currentSector.name}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              {teamSalesmen.length > 0 && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => toggleSupervisorTeam(sup)}
                                    style={{
                                      padding: '3px 8px',
                                      fontSize: '10px',
                                      fontWeight: '700',
                                      background: '#fff',
                                      border: '1px solid #cbd5e0',
                                      borderRadius: '4px',
                                      cursor: 'pointer',
                                      color: '#4a5568',
                                    }}
                                  >
                                    {teamSelectedCount === teamSalesmen.length ? 'Deselect Team' : 'Select Team'}
                                  </button>

                                  <div
                                    onClick={() => toggleExpandSupervisor(supId)}
                                    style={{
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      fontSize: '11px',
                                      color: '#718096',
                                      fontWeight: '600',
                                    }}
                                  >
                                    <span>
                                      {teamSelectedCount}/{teamSalesmen.length} Salesmen
                                    </span>
                                    {isExpanded ? <FaChevronDown size={10} /> : <FaChevronRight size={10} />}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Nested Salesmen under this Supervisor */}
                          {isExpanded && teamSalesmen.length > 0 && (
                            <div
                              style={{
                                padding: '10px 14px 10px 42px',
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                                gap: '8px',
                                background: '#fff',
                              }}
                            >
                              {teamSalesmen.map((sal) => {
                                const salId = String(sal._id)
                                const isSalChecked = assignedSalesmanIds.has(salId)
                                return (
                                  <label
                                    key={salId}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                      padding: '6px 10px',
                                      borderRadius: '6px',
                                      background: isSalChecked ? '#fef3c7' : '#f8fafc',
                                      border: `1px solid ${isSalChecked ? '#fde68a' : '#edf2f7'}`,
                                      cursor: 'pointer',
                                      fontSize: '12px',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isSalChecked}
                                      onChange={() => toggleSalesman(salId)}
                                      style={{ width: '14px', height: '14px', cursor: 'pointer' }}
                                    />
                                    <span style={{ fontWeight: '600', color: '#1a202c' }}>{sal.name}</span>
                                    <span style={{ fontSize: '10px', color: '#a0aec0' }}>@{sal.username}</span>
                                    {sal.currentSector && (
                                      <span
                                        style={{
                                          marginLeft: 'auto',
                                          fontSize: '9px',
                                          fontWeight: '700',
                                          padding: '1px 6px',
                                          borderRadius: '8px',
                                          background: `${sal.currentSector.color}22`,
                                          color: sal.currentSector.color,
                                        }}
                                      >
                                        {sal.currentSector.name}
                                      </span>
                                    )}
                                  </label>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {/* Unassigned Salesmen (No Supervisor) */}
                    {filteredUnassignedSalesmen.length > 0 && (
                      <div
                        style={{
                          border: '1px solid #e2e8f0',
                          borderRadius: '10px',
                          background: '#fff',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            padding: '10px 14px',
                            background: '#f8fafc',
                            fontWeight: '700',
                            fontSize: '12px',
                            color: '#4a5568',
                            borderBottom: '1px solid #edf2f7',
                          }}
                        >
                          Salesmen Without Supervisor ({filteredUnassignedSalesmen.length})
                        </div>
                        <div
                          style={{
                            padding: '10px 14px',
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                            gap: '8px',
                          }}
                        >
                          {filteredUnassignedSalesmen.map((sal) => {
                            const salId = String(sal._id)
                            const isSalChecked = assignedSalesmanIds.has(salId)
                            return (
                              <label
                                key={salId}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  background: isSalChecked ? '#fef3c7' : '#f8fafc',
                                  border: `1px solid ${isSalChecked ? '#fde68a' : '#edf2f7'}`,
                                  cursor: 'pointer',
                                  fontSize: '12px',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSalChecked}
                                  onChange={() => toggleSalesman(salId)}
                                  style={{ width: '14px', height: '14px', cursor: 'pointer' }}
                                />
                                <span style={{ fontWeight: '600', color: '#1a202c' }}>{sal.name}</span>
                                <span style={{ fontSize: '10px', color: '#a0aec0' }}>@{sal.username}</span>
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: '12px',
                padding: '16px 24px',
                borderTop: '1px solid #edf2f7',
                background: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => setShowModal(false)}
                disabled={submitting}
                style={{
                  padding: '9px 18px',
                  background: '#edf2f7',
                  border: '1px solid #cbd5e0',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#4a5568',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                style={{
                  padding: '9px 24px',
                  background: 'linear-gradient(135deg, #3182CE 0%, #2B6CB0 100%)',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '700',
                  color: '#fff',
                  cursor: 'pointer',
                  boxShadow: '0 4px 10px rgba(49, 130, 206, 0.3)',
                }}
              >
                {submitting ? 'Saving Changes...' : editingSector ? 'Save Department Changes' : 'Create Department'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/Holidays/HolidayManager.js`
```js
import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { toast } from 'react-toastify'
import { Toaster } from 'react-hot-toast'
import { Modal, Button, Form, Badge, Card, Row, Col } from 'react-bootstrap'
import Select from 'react-select'
import {
  CalendarCheck,
  CalendarX,
  CalendarDays,
  Plus,
  Edit,
  Trash2,
  Calendar,
  Building,
  MapPin,
  Clock,
  RefreshCw,
  Layers,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

import { useDataContext } from '../../../../context/DataProvider'
import { getUserRoleInfo, fetchCompaniesList, fetchBranchesList } from '../utils/scopeHelper'
import {
  getWorkingDaysApi,
  getHoildayDataApi,
  postHoildayList,
  updateHoildayList,
  deleteHoildayList,
} from '../../ManageAttend/NewHoliday/data'

import CalendarHeader from '../../ManageAttend/NewHoliday/componets/CalendarHeader'
import CalendarGrid from '../../ManageAttend/NewHoliday/componets/CalendarGrid'
import HolidayLegend from '../../ManageAttend/NewHoliday/componets/HolidayLegend'
import HolidayStats from '../../ManageAttend/NewHoliday/componets/HolidayTable'
import AdvanceCardHoliday from '../../ManageAttend/NewHoliday/componets/AdvanceCardHoliday'

import DateRangePicker from '../../../componet/DateRangePicker'
import SingleSelectDropdown from '../../../componet/SingleSelectDropdown'

const WEEKDAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
]

const weekdayMap = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
}

const selectStyles = {
  control: (base, state) => ({
    ...base,
    minHeight: '40px',
    borderRadius: '6px',
    borderColor: state.isFocused ? '#0d6efd' : '#ced4da',
    boxShadow: state.isFocused ? '0 0 0 0.15rem rgba(13,110,253,.25)' : 'none',
    fontSize: '14px',
  }),
  menu: (base) => ({
    ...base,
    borderRadius: '6px',
    marginTop: '4px',
    zIndex: 9999,
  }),
  option: (base, state) => ({
    ...base,
    padding: '8px 12px',
    fontSize: '14px',
    backgroundColor: state.isSelected ? '#0d6efd' : state.isFocused ? '#e9f2ff' : '#fff',
    color: state.isSelected ? '#fff' : '#212529',
    cursor: 'pointer',
  }),
}

export default function HolidayManager() {
  const currentMonthStr = new Date().toISOString().slice(0, 7) // 'YYYY-MM'
  const [month, setMonth] = useState(currentMonthStr)
  const [calendarDays, setCalendarDays] = useState([])
  const [selectedDate, setSelectedDate] = useState(null)
  const [loading, setLoading] = useState(false)

  // Roles & Scoping
  const { companyData = [], branchData = [], role: dataRole } = useDataContext() || {}
  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null })

  // Filters
  const [companies, setCompanies] = useState([])
  const [selectedCompany, setSelectedCompany] = useState(null)
  const [branches, setBranches] = useState([])
  const [selectedBranch, setSelectedBranch] = useState(null)

  // Active view: 'calendar' or 'policies'
  const [activeTab, setActiveTab] = useState('calendar')

  // Policies Data
  const [allPolicies, setAllPolicies] = useState([])
  const [fetchingPolicies, setFetchingPolicies] = useState(false)

  // Create / Edit Modal State
  const [showModal, setShowModal] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [editingPolicyId, setEditingPolicyId] = useState(null)
  const [originalServerObj, setOriginalServerObj] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Modal Form Inputs
  const [modalCompany, setModalCompany] = useState(null)
  const [modalBranch, setModalBranch] = useState(null)
  const [modalBranchOptions, setModalBranchOptions] = useState([])
  const [modalWorkingDays, setModalWorkingDays] = useState([
    { value: 1, label: 'Monday' },
    { value: 2, label: 'Tuesday' },
    { value: 3, label: 'Wednesday' },
    { value: 4, label: 'Thursday' },
    { value: 5, label: 'Friday' },
  ])

  // Holidays with Date and Title
  const [modalHolidays, setModalHolidays] = useState([])
  const [tempHolidayDate, setTempHolidayDate] = useState('')
  const [tempHolidayTitle, setTempHolidayTitle] = useState('')

  // Special Working Dates with Date and Title
  const [modalSpecialDates, setModalSpecialDates] = useState([])
  const [tempSpecialDate, setTempSpecialDate] = useState('')
  const [tempSpecialTitle, setTempSpecialTitle] = useState('')

  // Determine effective role: 1 = Superadmin, 2 = Company, 3 = Branch, 4 = Supervisor, 5 = Salesman
  const effectiveRole = useMemo(() => {
    return Number(roleInfo.role || dataRole || 0)
  }, [roleInfo.role, dataRole])

  // Permissions: ONLY roles 1, 2, and 3 can Create, Edit, or Delete
  const canManage = useMemo(() => {
    return [1, 2, 3].includes(effectiveRole)
  }, [effectiveRole])

  // Initialize Role Info
  useEffect(() => {
    const info = getUserRoleInfo()
    setRoleInfo(info)

    if (info.role === 1) {
      fetchCompaniesList().then((data) => {
        setCompanies(data || [])
      })
    } else if (info.role === 2) {
      fetchBranchesList(info.companyId).then((data) => {
        setBranches(data || [])
      })
    }
  }, [])

  // Sync companies from DataProvider if available
  useEffect(() => {
    if (companyData && companyData.length > 0 && effectiveRole === 1) {
      setCompanies((prev) => (prev.length > 0 ? prev : companyData))
    }
  }, [companyData, effectiveRole])

  // Company Options for Dropdown
  const companyOptions = useMemo(() => {
    const list = companies.length > 0 ? companies : companyData
    return (list || []).map((c) => ({
      value: String(c._id),
      label: c.companyName || c.name || 'Unnamed Company',
    }))
  }, [companies, companyData])

  // Load branches when company changes (for Role 1)
  useEffect(() => {
    if (effectiveRole === 1) {
      if (selectedCompany?.value) {
        fetchBranchesList(selectedCompany.value).then((bList) => {
          setBranches(bList || [])
        })
      } else {
        setBranches([])
        setSelectedBranch(null)
      }
    }
  }, [selectedCompany, effectiveRole])

  // Branch Options for Filter Bar
  const branchOptions = useMemo(() => {
    const sourceBranches = branches.length > 0 ? branches : branchData
    if (effectiveRole === 1 && selectedCompany?.value) {
      return sourceBranches
        .filter((b) => {
          const compId = b.companyId?._id || b.companyId
          return String(compId) === String(selectedCompany.value)
        })
        .map((b) => ({
          value: String(b._id),
          label: b.branchName || b.name || 'Unnamed Branch',
        }))
    }
    return (sourceBranches || []).map((b) => ({
      value: String(b._id),
      label: b.branchName || b.name || 'Unnamed Branch',
    }))
  }, [branches, branchData, effectiveRole, selectedCompany])

  // Update modal branch options when modalCompany changes (in role 1)
  useEffect(() => {
    if (effectiveRole === 1) {
      if (modalCompany?.value) {
        fetchBranchesList(modalCompany.value).then((bList) => {
          setModalBranchOptions(
            (bList || []).map((b) => ({
              value: String(b._id),
              label: b.branchName || b.name || 'Unnamed Branch',
            }))
          )
        })
      } else {
        setModalBranchOptions([])
        setModalBranch(null)
      }
    } else {
      setModalBranchOptions(branchOptions)
    }
  }, [modalCompany, effectiveRole, branchOptions])

  // Convert date string YYYY-MM-DD to local Date object
  const toLocalDate = (dateStr) => {
    const [y, m, d] = dateStr.split('-').map(Number)
    return new Date(y, m - 1, d)
  }

  // Fetch Policies list
  const fetchPolicies = useCallback(async () => {
    try {
      setFetchingPolicies(true)
      const res = await getHoildayDataApi()
      if (res.success && Array.isArray(res.data)) {
        const formatted = res.data.map((item) => {
          const rawHolidays = Array.isArray(item.holidays)
            ? item.holidays.map((h) => {
                if (typeof h === 'object' && h !== null) {
                  return { date: h.date, title: h.title || h.name || 'Holiday' }
                }
                const str = String(h)
                if (str.includes('|')) {
                  const [d, ...t] = str.split('|')
                  return { date: d.trim(), title: t.join('|').trim() || 'Holiday' }
                }
                return { date: str, title: 'Holiday' }
              })
            : []

          const rawSpecialDates = Array.isArray(item.specialWorkingDates)
            ? item.specialWorkingDates.map((h) => {
                if (typeof h === 'object' && h !== null) {
                  return { date: h.date, title: h.title || h.name || 'Special Working Day' }
                }
                const str = String(h)
                if (str.includes('|')) {
                  const [d, ...t] = str.split('|')
                  return { date: d.trim(), title: t.join('|').trim() || 'Special Working Day' }
                }
                return { date: str, title: 'Special Working Day' }
              })
            : []

          return {
            id: item.id,
            createdAt: item.createdAt || '--',
            updatedAt: item.updatedAt || item.updateAt || '--',
            companyId: item.companyId,
            branchId: item.branchId,
            companyName: item.companyName || '-',
            branchName: item.branchName || '-',
            workingWeekDays: item.workingWeekDays
              .map((num) => weekdayMap[num] || num)
              .join(', '),
            holidays: rawHolidays.map((h) => `${h.date} (${h.title})`).join(', '),
            specialWorkingDates: rawSpecialDates.map((h) => `${h.date} (${h.title})`).join(', '),

            rawWorkingWeekDays: item.workingWeekDays,
            rawHolidays,
            rawSpecialWorkingDates: rawSpecialDates,
            __originalServerObject: item,
          }
        })
        setAllPolicies(formatted)
      }
    } catch (err) {
      console.error('Error fetching policies:', err)
    } finally {
      setFetchingPolicies(false)
    }
  }, [])

  // Build calendar day cards with titles
  const buildCalendar = useCallback(
    (workingDays, mon, year, holidayItems = [], specialItems = []) => {
      const totalDays = new Date(year, mon, 0).getDate()
      const workingSet = new Set(workingDays || [])

      // Map holiday dates to their titles
      const holidayMap = new Map()
      ;(holidayItems || []).forEach((item) => {
        if (typeof item === 'string') {
          if (item.includes('|')) {
            const [d, ...t] = item.split('|')
            holidayMap.set(d.trim(), t.join('|').trim() || 'Holiday')
          } else {
            holidayMap.set(item.trim(), 'Holiday')
          }
        } else if (item && typeof item === 'object') {
          holidayMap.set(item.date, item.title || item.name || 'Holiday')
        }
      })

      // Map special working dates to their titles
      const specialMap = new Map()
      ;(specialItems || []).forEach((item) => {
        if (typeof item === 'string') {
          if (item.includes('|')) {
            const [d, ...t] = item.split('|')
            specialMap.set(d.trim(), t.join('|').trim() || 'Special Working')
          } else {
            specialMap.set(item.trim(), 'Special Working')
          }
        } else if (item && typeof item === 'object') {
          specialMap.set(item.date, item.title || item.name || 'Special Working')
        }
      })

      const days = []
      for (let d = 1; d <= totalDays; d++) {
        const dateStr = `${year}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        const date = toLocalDate(dateStr)
        const isSunday = date.getDay() === 0

        const holidayTitle = holidayMap.get(dateStr)
        const specialTitle = specialMap.get(dateStr)
        const isWorking = workingSet.has(dateStr)

        if (holidayTitle) {
          days.push({ date, type: 'NonWorking', name: holidayTitle, dateStr })
        } else if (isSunday) {
          days.push({ date, type: 'NonWorking', name: 'Sunday', dateStr })
        } else if (specialTitle) {
          days.push({ date, type: 'Working', name: specialTitle, dateStr })
        } else if (isWorking) {
          days.push({
            date,
            type: 'Working',
            name: 'Working Day',
            dateStr,
          })
        } else {
          days.push({ date, type: 'NonWorking', name: 'Off Day', dateStr })
        }
      }
      setCalendarDays(days)
    },
    []
  )

  // Fetch working days & populate calendar
  const fetchWorkingDays = useCallback(
    async (mon, year) => {
      try {
        setLoading(true)
        const params = { month: mon, year }

        if (effectiveRole === 1) {
          if (selectedCompany?.value) params.companyId = selectedCompany.value
          if (selectedBranch?.value) params.branchId = selectedBranch.value
        } else if (effectiveRole === 2) {
          if (roleInfo.companyId) params.companyId = roleInfo.companyId
          if (selectedBranch?.value) params.branchId = selectedBranch.value
        } else if (effectiveRole === 3) {
          if (roleInfo.companyId) params.companyId = roleInfo.companyId
          if (roleInfo.branchId) params.branchId = roleInfo.branchId
        } else if (effectiveRole === 4 || effectiveRole === 5) {
          if (roleInfo.companyId) params.companyId = roleInfo.companyId
          if (roleInfo.branchId) params.branchId = roleInfo.branchId
        }

        const workingDays = await getWorkingDaysApi(mon, year, params)

        // Find relevant policy to highlight holidays & special working dates
        let relevantPolicy = null
        const targetBranchId =
          effectiveRole === 3
            ? roleInfo.branchId
            : selectedBranch?.value
            ? selectedBranch.value
            : null

        if (targetBranchId) {
          relevantPolicy = allPolicies.find(
            (p) => String(p.branchId) === String(targetBranchId)
          )
        }
        if (!relevantPolicy && selectedCompany?.value) {
          relevantPolicy = allPolicies.find(
            (p) => String(p.companyId) === String(selectedCompany.value) && !p.branchId
          )
        }

        const holidayDates = relevantPolicy?.rawHolidays || []
        const specialDates = relevantPolicy?.rawSpecialWorkingDates || []

        buildCalendar(workingDays, mon, year, holidayDates, specialDates)
      } catch (err) {
        console.error('Error fetching calendar:', err)
        toast.error('Failed to load calendar days')
      } finally {
        setLoading(false)
      }
    },
    [
      effectiveRole,
      selectedCompany,
      selectedBranch,
      roleInfo.companyId,
      roleInfo.branchId,
      allPolicies,
      buildCalendar,
    ]
  )

  // Load calendar & policies on mount and when filters change
  useEffect(() => {
    fetchPolicies()
  }, [fetchPolicies])

  useEffect(() => {
    const [year, mon] = month.split('-').map(Number)
    fetchWorkingDays(mon, year)
  }, [month, selectedCompany, selectedBranch, fetchWorkingDays])

  // Filter Bar Handlers
  const handleCompanyChange = (opt) => {
    setSelectedCompany(opt)
    setSelectedBranch(null)
  }

  const handleBranchChange = (opt) => {
    setSelectedBranch(opt)
  }

  const handleMonthChange = (newMonth) => {
    if (newMonth) setMonth(newMonth)
  }

  // Open modal for Creating new holiday
  const handleOpenCreateModal = () => {
    if (!canManage) {
      toast.error('You do not have permission to create holiday policies.')
      return
    }

    setEditMode(false)
    setEditingPolicyId(null)
    setOriginalServerObj(null)

    // Pre-fill company & branch based on role
    if (effectiveRole === 1) {
      setModalCompany(selectedCompany || null)
      setModalBranch(selectedBranch || null)
    } else if (effectiveRole === 2) {
      setModalCompany({ value: roleInfo.companyId, label: 'Current Company' })
      setModalBranch(selectedBranch || null)
    } else if (effectiveRole === 3) {
      setModalCompany({ value: roleInfo.companyId, label: 'Current Company' })
      setModalBranch({ value: roleInfo.branchId, label: 'Current Branch' })
    }

    setModalWorkingDays([
      { value: 1, label: 'Monday' },
      { value: 2, label: 'Tuesday' },
      { value: 3, label: 'Wednesday' },
      { value: 4, label: 'Thursday' },
      { value: 5, label: 'Friday' },
    ])
    setModalHolidays([])
    setModalSpecialDates([])
    setTempHolidayDate('')
    setTempHolidayTitle('')
    setTempSpecialDate('')
    setTempSpecialTitle('')
    setShowModal(true)
  }

  // Open modal for Editing an existing policy
  const handleEditPolicy = (id) => {
    if (!canManage) {
      toast.error('You do not have permission to edit holiday policies.')
      return
    }

    const item = allPolicies.find((p) => p.id === id)
    if (!item) return

    setEditMode(true)
    setEditingPolicyId(id)
    setOriginalServerObj(item.__originalServerObject || null)

    // Company pre-fill
    if (item.companyId) {
      setModalCompany({
        value: String(item.companyId),
        label: item.companyName || 'Company',
      })
    } else {
      setModalCompany(null)
    }

    // Branch pre-fill
    if (item.branchId) {
      setModalBranch({
        value: String(item.branchId),
        label: item.branchName || 'Branch',
      })
    } else {
      setModalBranch(null)
    }

    // Working Week Days pre-fill
    const mappedWeekDays = (item.rawWorkingWeekDays || []).map((num) => ({
      value: num,
      label: weekdayMap[num] || `Day ${num}`,
    }))
    setModalWorkingDays(mappedWeekDays)

    // Dates pre-fill with date + title
    setModalHolidays(item.rawHolidays || [])
    setModalSpecialDates(item.rawSpecialWorkingDates || [])
    setTempHolidayDate('')
    setTempHolidayTitle('')
    setTempSpecialDate('')
    setTempSpecialTitle('')

    setShowModal(true)
  }

  // Handle Delete policy
  const handleDeletePolicy = async (id) => {
    if (!canManage) {
      toast.error('You do not have permission to delete holiday policies.')
      return
    }

    if (!window.confirm('Are you sure you want to delete this holiday calendar policy?')) {
      return
    }

    try {
      await deleteHoildayList(id)
      await fetchPolicies()
      const [year, mon] = month.split('-').map(Number)
      await fetchWorkingDays(mon, year)
    } catch (err) {
      console.error('Delete holiday failed:', err)
    }
  }

  // Add a Holiday (Date + Title)
  const handleAddHoliday = () => {
    if (!tempHolidayDate) {
      toast.warning('Please select a date for the holiday.')
      return
    }
    if (!tempHolidayTitle.trim()) {
      toast.warning('Please enter a title for the holiday.')
      return
    }

    const exists = modalHolidays.some((h) => h.date === tempHolidayDate)
    if (exists) {
      setModalHolidays((prev) =>
        prev.map((h) =>
          h.date === tempHolidayDate ? { date: tempHolidayDate, title: tempHolidayTitle.trim() } : h
        )
      )
    } else {
      setModalHolidays((prev) =>
        [...prev, { date: tempHolidayDate, title: tempHolidayTitle.trim() }].sort((a, b) =>
          a.date.localeCompare(b.date)
        )
      )
    }
    setTempHolidayDate('')
    setTempHolidayTitle('')
  }

  // Remove a Holiday
  const handleRemoveHolidayDate = (dateToRemove) => {
    setModalHolidays((prev) => prev.filter((d) => d.date !== dateToRemove))
  }

  // Add a Special Working Date (Date + Title)
  const handleAddSpecialDate = () => {
    if (!tempSpecialDate) {
      toast.warning('Please select a date for the special working day.')
      return
    }
    if (!tempSpecialTitle.trim()) {
      toast.warning('Please enter a title for the special working day.')
      return
    }

    const exists = modalSpecialDates.some((s) => s.date === tempSpecialDate)
    if (exists) {
      setModalSpecialDates((prev) =>
        prev.map((s) =>
          s.date === tempSpecialDate
            ? { date: tempSpecialDate, title: tempSpecialTitle.trim() }
            : s
        )
      )
    } else {
      setModalSpecialDates((prev) =>
        [...prev, { date: tempSpecialDate, title: tempSpecialTitle.trim() }].sort((a, b) =>
          a.date.localeCompare(b.date)
        )
      )
    }
    setTempSpecialDate('')
    setTempSpecialTitle('')
  }

  // Remove a Special Working Date
  const handleRemoveSpecialDate = (dateToRemove) => {
    setModalSpecialDates((prev) => prev.filter((d) => d.date !== dateToRemove))
  }

  // Submit Create or Edit Form
  const handleFormSubmit = async (e) => {
    e.preventDefault()

    if (!canManage) {
      toast.error('Unauthorized: Only roles 1, 2, and 3 can save holiday policies.')
      return
    }

    if (effectiveRole === 1 && !modalCompany?.value) {
      toast.error('Please select a company.')
      return
    }

    if (!modalBranch?.value && effectiveRole !== 1) {
      toast.error('Branch Name is required.')
      return
    }

    if (!modalWorkingDays || modalWorkingDays.length === 0) {
      toast.error('Please select at least one Working Week Day.')
      return
    }

    // Auto-include pending inputs if filled
    const finalHolidays = [...modalHolidays]
    if (tempHolidayDate && tempHolidayTitle.trim()) {
      if (!finalHolidays.some((h) => h.date === tempHolidayDate)) {
        finalHolidays.push({ date: tempHolidayDate, title: tempHolidayTitle.trim() })
      }
    }

    const finalSpecialDates = [...modalSpecialDates]
    if (tempSpecialDate && tempSpecialTitle.trim()) {
      if (!finalSpecialDates.some((s) => s.date === tempSpecialDate)) {
        finalSpecialDates.push({ date: tempSpecialDate, title: tempSpecialTitle.trim() })
      }
    }

    try {
      setIsSubmitting(true)

      const targetCompanyId =
        effectiveRole === 1
          ? modalCompany?.value
          : roleInfo.companyId

      const targetBranchId =
        effectiveRole === 3
          ? roleInfo.branchId
          : modalBranch?.value || null

      const normalizedWorkingDays = modalWorkingDays.map((d) =>
        typeof d === 'object' ? d.value : Number(d)
      )

      const [currentYearVal] = month.split('-').map(Number)

      if (editMode && editingPolicyId) {
        const payload = {
          ...(originalServerObj || {}),
          companyId: targetCompanyId,
          branchId: targetBranchId,
          workingWeekDays: normalizedWorkingDays,
          holidays: finalHolidays,
          specialWorkingDates: finalSpecialDates,
        }

        delete payload.id
        delete payload._id
        delete payload.__v
        delete payload.createdAt
        delete payload.updatedAt

        await updateHoildayList(editingPolicyId, payload)
      } else {
        const payload = {
          companyId: targetCompanyId,
          branchId: targetBranchId,
          workingWeekDays: normalizedWorkingDays,
          holidays: finalHolidays,
          specialWorkingDates: finalSpecialDates,
          year: currentYearVal,
        }

        await postHoildayList(payload)
      }

      setShowModal(false)
      setEditMode(false)
      setEditingPolicyId(null)

      // Refresh data
      await fetchPolicies()
      const [year, mon] = month.split('-').map(Number)
      await fetchWorkingDays(mon, year)
    } catch (err) {
      console.error('Save holiday error:', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <Toaster position="top-center" reverseOrder={false} />

      <div className="p-4 bg-white rounded shadow-sm" style={{ minHeight: '80vh' }}>
        {/* Header & Role-Based Filtration Row */}
        <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
          <div className="d-flex align-items-center gap-3">
            <h4 className="fw-bold text-black mb-0">Company Calendar</h4>

            {/* View Switch: Calendar View vs Policy Management (visible ONLY to roles 1, 2, 3) */}
            {canManage && (
              <div className="btn-group btn-group-sm ms-2" role="group">
                <button
                  type="button"
                  className={`btn ${
                    activeTab === 'calendar' ? 'btn-primary' : 'btn-outline-secondary'
                  }`}
                  onClick={() => setActiveTab('calendar')}
                >
                  <Calendar size={14} className="me-1" /> Calendar
                </button>
                <button
                  type="button"
                  className={`btn ${
                    activeTab === 'policies' ? 'btn-primary' : 'btn-outline-secondary'
                  }`}
                  onClick={() => setActiveTab('policies')}
                >
                  <Layers size={14} className="me-1" /> Policies ({allPolicies.length})
                </button>
              </div>
            )}
          </div>

          <div className="d-flex flex-wrap gap-3 align-items-center">
            {/* Company Dropdown - Role 1 (Superadmin) */}
            {effectiveRole === 1 && (
              <SingleSelectDropdown
                label="Company Name"
                options={companyOptions}
                value={selectedCompany}
                onChange={handleCompanyChange}
                placeholder="Select company..."
                width="190px"
                isClearable={true}
              />
            )}

            {/* Branch Dropdown - Roles 1 and 2 */}
            {[1, 2].includes(effectiveRole) && (
              <SingleSelectDropdown
                label="Branch Name"
                options={branchOptions}
                value={selectedBranch}
                onChange={handleBranchChange}
                placeholder="Select branch..."
                width="190px"
                isClearable={true}
              />
            )}

            {/* Select Month Picker */}
            <div style={{ width: '210px' }}>
              <DateRangePicker
                onMonthChange={handleMonthChange}
                value={month}
                label="Select Month:"
                width="100%"
              />
            </div>
          </div>
        </div>

        {/* Tab 1: Company Calendar Dashboard (Image 2) */}
        {activeTab === 'calendar' && (
          <div className="row">
            {/* Left Column - Calendar Section */}
            <div className="col-lg-8 col-md-12">
              <div className="calendar-section pe-lg-4">
                <CalendarHeader
                  month={month}
                  onChange={(dir) => {
                    const [year, mon] = month.split('-').map(Number)
                    const newDate = new Date(year, mon - 1 + (dir === 'next' ? 1 : -1))
                    const newMonthStr = `${newDate.getFullYear()}-${String(
                      newDate.getMonth() + 1
                    ).padStart(2, '0')}`
                    setMonth(newMonthStr)
                  }}
                />

                <CalendarGrid
                  month={month}
                  holidays={calendarDays}
                  selectedDate={selectedDate}
                  onDateSelect={setSelectedDate}
                  loading={loading}
                />

                <HolidayLegend />
              </div>
            </div>

            {/* Right Column - Summary & Action Box */}
            <div className="col-lg-4 col-md-12 mt-4 mt-lg-0">
              <div style={{ position: 'sticky', top: '20px' }}>
                {/* Add and Edit Calendar Holiday Card - ONLY for Roles 1, 2, 3 */}
                {canManage && (
                  <div className="bg-light p-3 rounded mb-4 border">
                    <h6 className="fw-semibold mb-2 text-dark">Add and Edit Calendar Holiday.</h6>
                    <button
                      className="btn btn-sm btn-outline-secondary w-100"
                      style={{ color: 'black', borderColor: '#6c757d', fontWeight: '500' }}
                      onMouseOver={(e) => {
                        e.currentTarget.style.color = 'white'
                        e.currentTarget.style.backgroundColor = '#6c757d'
                      }}
                      onMouseOut={(e) => {
                        e.currentTarget.style.color = 'black'
                        e.currentTarget.style.backgroundColor = 'transparent'
                      }}
                      onClick={handleOpenCreateModal}
                    >
                      Create & Edit Holiday
                    </button>
                  </div>
                )}

                {/* Monthly Summary Stats Card (Image 2) */}
                <HolidayStats
                  workingDays={calendarDays.filter((d) => d.type === 'Working')}
                  month={month}
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Configured Holiday Policies (With Edit & Delete for Roles 1, 2, 3) */}
        {activeTab === 'policies' && canManage && (
          <div>
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold text-dark mb-0">Configured Holiday Policies</h5>
              <button
                className="btn btn-sm d-flex align-items-center gap-2 text-white"
                style={{ background: 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)', border: 'none' }}
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} /> Create Holiday Policy
              </button>
            </div>

            <AdvanceCardHoliday
              data={allPolicies}
              isFetching={fetchingPolicies}
              handleEdit={handleEditPolicy}
              handleDelete={handleDeletePolicy}
              canManage={canManage}
            />
          </div>
        )}
      </div>

      {/* CREATE & EDIT HOLIDAY MODAL (Matching Image 1 Form with Title Fields) */}
      <Modal show={showModal} onHide={() => setShowModal(false)} size="lg" centered>
        <Modal.Header closeButton>
          <Modal.Title className="fs-5 fw-bold text-dark">
            {editMode ? 'Edit Holiday Policy' : 'Create Holiday Policy'}
          </Modal.Title>
        </Modal.Header>

        <Form onSubmit={handleFormSubmit}>
          <Modal.Body style={{ maxHeight: '75vh', overflowY: 'auto' }}>
            {/* Role 1: Company Selection */}
            {effectiveRole === 1 && (
              <Form.Group className="mb-3">
                <Form.Label className="fw-medium text-dark">
                  Company Name <span className="text-danger">*</span>
                </Form.Label>
                <Select
                  options={companyOptions}
                  value={modalCompany}
                  onChange={(opt) => {
                    setModalCompany(opt)
                    setModalBranch(null)
                  }}
                  placeholder="Select company..."
                  styles={selectStyles}
                  isClearable={false}
                />
              </Form.Group>
            )}

            {/* Branch Name * (Image 1 Field 1) */}
            <Form.Group className="mb-3">
              <Form.Label className="fw-medium text-dark">
                Branch Name <span className="text-danger">*</span>
              </Form.Label>
              <Select
                options={modalBranchOptions}
                value={modalBranch}
                onChange={(opt) => setModalBranch(opt)}
                placeholder="Select..."
                styles={selectStyles}
                isDisabled={effectiveRole === 3}
                isClearable={effectiveRole !== 3}
              />
              {effectiveRole === 3 && (
                <Form.Text className="text-muted">
                  Branch is automatically set to your assigned branch.
                </Form.Text>
              )}
            </Form.Group>

            {/* Working Week Days * (Image 1 Field 2) */}
            <Form.Group className="mb-3">
              <Form.Label className="fw-medium text-dark">
                Working Week Days <span className="text-danger">*</span>
              </Form.Label>
              <Select
                isMulti
                options={WEEKDAYS}
                value={modalWorkingDays}
                onChange={(selected) => setModalWorkingDays(selected || [])}
                placeholder="Select options..."
                styles={selectStyles}
                closeMenuOnSelect={false}
              />
            </Form.Group>

            {/* Holidays (Date & Title) */}
            <Form.Group className="mb-4 p-3 bg-light rounded border">
              <Form.Label className="fw-bold text-dark d-flex align-items-center justify-content-between mb-2">
                <span>Holidays (Date & Title)</span>
                <span className="badge bg-secondary">{modalHolidays.length} added</span>
              </Form.Label>
              <Row className="g-2 align-items-end mb-2">
                <Col md={5} sm={12}>
                  <Form.Label className="small text-secondary mb-1">Date</Form.Label>
                  <Form.Control
                    type="date"
                    value={tempHolidayDate}
                    onChange={(e) => setTempHolidayDate(e.target.value)}
                    style={{ borderRadius: '6px', fontSize: '14px', minHeight: '38px' }}
                  />
                </Col>
                <Col md={5} sm={12}>
                  <Form.Label className="small text-secondary mb-1">Holiday Title / Name *</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="e.g. Gandhi Jayanti, Diwali"
                    value={tempHolidayTitle}
                    onChange={(e) => setTempHolidayTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddHoliday()
                      }
                    }}
                    style={{ borderRadius: '6px', fontSize: '14px', minHeight: '38px' }}
                  />
                </Col>
                <Col md={2} sm={12}>
                  <Button
                    type="button"
                    variant="outline-danger"
                    className="w-100 d-flex align-items-center justify-content-center gap-1"
                    style={{ minHeight: '38px', borderRadius: '6px' }}
                    onClick={handleAddHoliday}
                  >
                    <Plus size={16} /> Add
                  </Button>
                </Col>
              </Row>

              {/* Added Holidays List */}
              {modalHolidays.length > 0 ? (
                <div className="d-flex flex-wrap gap-2 mt-2">
                  {modalHolidays.map((item, idx) => (
                    <span
                      key={idx}
                      className="badge bg-white text-danger border shadow-sm d-inline-flex align-items-center gap-2 px-2 py-2"
                      style={{ fontSize: '13px', borderRadius: '6px' }}
                    >
                      <Calendar size={13} />
                      <span className="fw-semibold">{item.date}</span>: {item.title}
                      <span
                        className="ms-1 fw-bold text-muted"
                        style={{ cursor: 'pointer', padding: '0 3px' }}
                        onClick={() => handleRemoveHolidayDate(item.date)}
                        title="Remove"
                      >
                        âœ•
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <small className="text-muted d-block mt-1">
                  Pick date and enter title, then click Add.
                </small>
              )}
            </Form.Group>

            {/* Special Working Dates (Date & Title) */}
            <Form.Group className="mb-4 p-3 bg-light rounded border">
              <Form.Label className="fw-bold text-dark d-flex align-items-center justify-content-between mb-2">
                <span>Special Working Dates (Date & Title)</span>
                <span className="badge bg-secondary">{modalSpecialDates.length} added</span>
              </Form.Label>
              <Row className="g-2 align-items-end mb-2">
                <Col md={5} sm={12}>
                  <Form.Label className="small text-secondary mb-1">Date</Form.Label>
                  <Form.Control
                    type="date"
                    value={tempSpecialDate}
                    onChange={(e) => setTempSpecialDate(e.target.value)}
                    style={{ borderRadius: '6px', fontSize: '14px', minHeight: '38px' }}
                  />
                </Col>
                <Col md={5} sm={12}>
                  <Form.Label className="small text-secondary mb-1">Special Date Title / Reason *</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="e.g. Month End Audit, Inventory Day"
                    value={tempSpecialTitle}
                    onChange={(e) => setTempSpecialTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddSpecialDate()
                      }
                    }}
                    style={{ borderRadius: '6px', fontSize: '14px', minHeight: '38px' }}
                  />
                </Col>
                <Col md={2} sm={12}>
                  <Button
                    type="button"
                    variant="outline-success"
                    className="w-100 d-flex align-items-center justify-content-center gap-1"
                    style={{ minHeight: '38px', borderRadius: '6px' }}
                    onClick={handleAddSpecialDate}
                  >
                    <Plus size={16} /> Add
                  </Button>
                </Col>
              </Row>

              {/* Added Special Dates List */}
              {modalSpecialDates.length > 0 ? (
                <div className="d-flex flex-wrap gap-2 mt-2">
                  {modalSpecialDates.map((item, idx) => (
                    <span
                      key={idx}
                      className="badge bg-white text-success border shadow-sm d-inline-flex align-items-center gap-2 px-2 py-2"
                      style={{ fontSize: '13px', borderRadius: '6px' }}
                    >
                      <Calendar size={13} />
                      <span className="fw-semibold">{item.date}</span>: {item.title}
                      <span
                        className="ms-1 fw-bold text-muted"
                        style={{ cursor: 'pointer', padding: '0 3px' }}
                        onClick={() => handleRemoveSpecialDate(item.date)}
                        title="Remove"
                      >
                        âœ•
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <small className="text-muted d-block mt-1">
                  Pick date and enter title, then click Add.
                </small>
              )}
            </Form.Group>
          </Modal.Body>

          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowModal(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : editMode
                ? 'Update Holiday Policy'
                : 'Create Holiday Policy'}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <style jsx>{`
        .calendar-section {
          border-right: 1px solid #e0e0e0;
        }
        @media (max-width: 991px) {
          .calendar-section {
            border-right: none;
            border-bottom: 1px solid #e0e0e0;
            padding-bottom: 2rem;
            margin-bottom: 2rem;
          }
        }
      `}</style>
    </>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/SalaryPolicies/index.js`
```js
import React, { useState, useEffect, useCallback } from 'react'
import api from '../api/v2Api'
import AsyncSelectDropdown from '../../../componet/AsyncSelectDropdown'
import {
  getUserRoleInfo,
  fetchCompaniesList,
  fetchBranchesDropdown,
} from '../utils/scopeHelper'
import {
  FaPlus,
  FaSearch,
  FaTrash,
  FaEye,
  FaEdit,
  FaPercent,
  FaMoneyBillWave,
  FaTimes,
  FaCheck,
  FaSyncAlt,
  FaCalculator,
  FaBuilding,
  FaCodeBranch,
} from 'react-icons/fa'

const DEFAULT_FORM = {
  policyName: '',
  structureType: 'CTC_BREAKDOWN',
  basicPercentageOfCTC: 50,
  hraPercentageOfBasic: 40,
  specialAllowanceAmount: 0,
  conveyanceAllowance: 1600,
  medicalAllowance: 1250,
  pfEmployeePercentage: 12,
  pfEmployerPercentage: 12,
  esiEnabled: false,
  esiEmployeePercentage: 0.75,
  esiEmployerPercentage: 3.25,
  professionalTaxMonthly: 200,
  lateArrivalDeductionPercentage: 10,
  lateArrivalPolicy: {
    isEnabled: false,
    freeLateDaysPerMonth: 0,
    penaltyType: 'HALF_DAY_DEDUCTION',
    penaltyPercentage: 0,
  },
  halfDayDeductionPercentage: 50,
  absentDeductionPercentage: 100,
  overtimeRateMultiplier: 1.5,
  tdsEnabled: false,
  tdsAutoCalculate: false,
}

export default function SalaryPolicies() {
  const [policies, setPolicies] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [selectedPolicy, setSelectedPolicy] = useState(null)
  const [editingPolicy, setEditingPolicy] = useState(null)
  const [saving, setSaving] = useState(false)

  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null })
  const [companies, setCompanies] = useState([])
  const [selectedCompanyId, setSelectedCompanyId] = useState('')
  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [selectedBranchOption, setSelectedBranchOption] = useState(null)
  const [loadingCompanies, setLoadingCompanies] = useState(false)

  const [form, setForm] = useState(DEFAULT_FORM)

  const fetchPolicies = async () => {
    setLoading(true)
    try {
      const res = await api.get('/salary-policy')
      const data = Array.isArray(res.data) ? res.data : res.data?.data || []
      setPolicies(data)
    } catch (err) {
      console.error('Failed to fetch salary policies:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const info = getUserRoleInfo()
    setRoleInfo(info)
    fetchPolicies()
  }, [])

  const loadBranchOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? selectedCompanyId : roleInfo.companyId
      if (roleInfo.role === 1 && !compId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchBranchesDropdown({
        page,
        limit,
        search,
        companyId: compId,
      })
    },
    [roleInfo.role, roleInfo.companyId, selectedCompanyId]
  )

  const openCreateModal = async () => {
    setEditingPolicy(null)
    setForm(DEFAULT_FORM)
    setSelectedCompanyId('')
    setSelectedBranchId('')
    setSelectedBranchOption(null)

    const info = getUserRoleInfo()
    setRoleInfo(info)

    if (info.role === 1) {
      setLoadingCompanies(true)
      fetchCompaniesList()
        .then((data) => setCompanies(data))
        .finally(() => setLoadingCompanies(false))
    } else if (info.role === 2) {
      setSelectedCompanyId(info.companyId || '')
    } else if (info.role === 3) {
      setSelectedCompanyId(info.companyId || '')
      setSelectedBranchId(info.branchId || '')
    }

    setShowModal(true)
  }

  const openEditModal = async (p) => {
    setEditingPolicy(p)
    setForm({
      policyName: p.policyName || '',
      structureType: p.structureType || 'CTC_BREAKDOWN',
      basicPercentageOfCTC: p.basicPercentageOfCTC ?? 50,
      hraPercentageOfBasic: p.hraPercentageOfBasic ?? 40,
      specialAllowanceAmount: p.specialAllowanceAmount ?? 0,
      conveyanceAllowance: p.conveyanceAllowance ?? 1600,
      medicalAllowance: p.medicalAllowance ?? 1250,
      pfEmployeePercentage: p.pfEmployeePercentage ?? 12,
      pfEmployerPercentage: p.pfEmployerPercentage ?? 12,
      esiEnabled: p.esiEnabled ?? false,
      esiEmployeePercentage: p.esiEmployeePercentage ?? 0.75,
      esiEmployerPercentage: p.esiEmployerPercentage ?? 3.25,
      professionalTaxMonthly: p.professionalTaxMonthly ?? 200,
      lateArrivalDeductionPercentage: p.lateArrivalDeductionPercentage ?? 10,
      lateArrivalPolicy: p.lateArrivalPolicy || {
        isEnabled: false,
        freeLateDaysPerMonth: 0,
        penaltyType: 'HALF_DAY_DEDUCTION',
        penaltyPercentage: 0,
      },
      halfDayDeductionPercentage: p.halfDayDeductionPercentage ?? 50,
      absentDeductionPercentage: p.absentDeductionPercentage ?? 100,
      overtimeRateMultiplier: p.overtimeRateMultiplier ?? 1.5,
      tdsEnabled: p.tdsEnabled ?? false,
      tdsAutoCalculate: p.tdsAutoCalculate ?? false,
    })

    const compId = p.companyId?._id || p.companyId || ''
    const bId = p.branchId?._id || p.branchId || ''
    setSelectedCompanyId(compId)
    setSelectedBranchId(bId)
    setSelectedBranchOption(
      p.branchId
        ? {
            value: String(bId),
            label: p.branchId?.branchName || 'Selected Branch',
          }
        : null
    )

    const info = getUserRoleInfo()
    setRoleInfo(info)

    if (info.role === 1) {
      setLoadingCompanies(true)
      fetchCompaniesList()
        .then((data) => setCompanies(data))
        .finally(() => setLoadingCompanies(false))
    } else if (info.role === 2) {
      setSelectedCompanyId(info.companyId || '')
    }

    setShowModal(true)
  }

  const handleCompanyChange = (compId) => {
    setSelectedCompanyId(compId)
    setSelectedBranchId('')
    setSelectedBranchOption(null)
  }

  const handleBranchSelect = (option) => {
    setSelectedBranchOption(option)
    setSelectedBranchId(option ? option.value : '')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.policyName.trim()) {
      alert('Policy name is required')
      return
    }

    if (roleInfo.role === 1) {
      if (!selectedCompanyId) {
        alert('Please select a Company first')
        return
      }
      if (!selectedBranchId) {
        alert('Please select a Branch for this company')
        return
      }
    } else if (roleInfo.role === 2) {
      if (!selectedBranchId) {
        alert('Please select a Branch')
        return
      }
    }

    setSaving(true)
    try {
      const payload = {
        ...form,
        companyId:
          roleInfo.role === 1
            ? selectedCompanyId
            : roleInfo.companyId || selectedCompanyId,
        branchId:
          roleInfo.role === 3
            ? roleInfo.branchId
            : selectedBranchId || undefined,
      }

      if (editingPolicy?._id) {
        const res = await api.put(`/salary-policy/${editingPolicy._id}`, payload)
        setPolicies(policies.map((p) => (p._id === res.data._id ? res.data : p)))
        setShowModal(false)
        setEditingPolicy(null)
        alert('Salary policy updated successfully!')
      } else {
        const res = await api.post('/salary-policy', payload)
        setPolicies([res.data, ...policies])
        setShowModal(false)
        setEditingPolicy(null)
        alert('Salary policy created successfully!')
      }
      setForm(DEFAULT_FORM)
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving salary policy')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete salary structure policy "${name}"?`)) return
    try {
      await api.delete(`/salary-policy/${id}`)
      setPolicies(policies.filter((p) => p._id !== id))
      alert('Policy deleted')
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting policy')
    }
  }

  const filtered = policies.filter((p) =>
    p.policyName?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div style={{ padding: '24px', fontFamily: 'Inter, -apple-system, sans-serif', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c', margin: 0 }}>
            Salary Structure Policies
          </h1>
          <p style={{ margin: '4px 0 0 0', color: '#718096', fontSize: '14px' }}>
            Configure CTC splits, statutory deductions (PF, ESI, PT), and loss-of-pay calculation rules.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            onClick={fetchPolicies}
            style={{
              padding: '10px 14px',
              background: '#f7fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              cursor: 'pointer',
              color: '#4a5568',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: '600',
            }}
          >
            <FaSyncAlt /> Refresh
          </button>
          <button
            onClick={openCreateModal}
            style={{
              padding: '10px 20px',
              background: 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
              color: 'white',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(128, 90, 213, 0.3)',
            }}
          >
            <FaPlus /> Create Salary Policy
          </button>
        </div>
      </div>

      {/* Search */}
      <div
        style={{
          marginBottom: '24px',
          background: '#fff',
          padding: '14px 20px',
          borderRadius: '12px',
          border: '1px solid #edf2f7',
        }}
      >
        <div style={{ position: 'relative', maxWidth: '400px' }}>
          <FaSearch
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#a0aec0',
            }}
          />
          <input
            type="text"
            placeholder="Search salary policies..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              fontSize: '14px',
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#718096' }}>
          <FaSyncAlt style={{ animation: 'spin 1s linear infinite', fontSize: '24px', marginBottom: '12px' }} />
          <p>Loading salary structure policies...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '60px 20px',
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px dashed #cbd5e0',
          }}
        >
          <FaMoneyBillWave style={{ fontSize: '48px', color: '#cbd5e0', marginBottom: '16px' }} />
          <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#2d3748', margin: '0 0 8px 0' }}>
            No Salary Policies Found
          </h3>
          <p style={{ color: '#718096', fontSize: '14px', margin: '0 0 20px 0' }}>
            {search ? 'Try adjusting your search criteria.' : 'Create salary rules to assign to your workforce.'}
          </p>
          <button
            onClick={openCreateModal}
            style={{
              padding: '10px 20px',
              background: '#805ad5',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            + Create Salary Policy
          </button>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
            gap: '20px',
          }}
        >
          {filtered.map((p) => (
            <div
              key={p._id}
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 4px 12px rgba(0,0,0,0.03)',
                padding: '22px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: '#2d3748' }}>
                      {p.policyName}
                    </h3>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                      {p.branchId && (
                        <span
                          style={{
                            padding: '2px 8px',
                            background: '#f3e8ff',
                            color: '#6b46c1',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: '600',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <FaCodeBranch /> {p.branchId?.branchName || 'Branch Policy'}
                        </span>
                      )}
                      {p.companyId && roleInfo.role === 1 && (
                        <span
                          style={{
                            padding: '2px 8px',
                            background: '#ebf8ff',
                            color: '#2b6cb0',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: '600',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <FaBuilding /> {p.companyId?.companyName || 'Company'}
                        </span>
                      )}
                    </div>
                  </div>
                    <span
                      style={{
                        padding: '4px 10px',
                        background: '#faf5ff',
                        color: '#6b46c1',
                        borderRadius: '20px',
                        fontSize: '11px',
                        fontWeight: '700',
                        marginRight: '6px'
                      }}
                    >
                      {p.structureType === 'FLAT_RATE' ? 'FLAT RATE' : 'CTC BREAKDOWN'}
                    </span>
                    <span
                      style={{
                        padding: '4px 10px',
                        background: '#e6fffa',
                        color: '#234e52',
                        borderRadius: '20px',
                        fontSize: '11px',
                        fontWeight: '700',
                      }}
                    >
                      OT {p.overtimeRateMultiplier ?? 1.5}x
                    </span>
                  </div>

                {/* Earnings Structure Pill */}
                {p.structureType !== 'FLAT_RATE' && (
                  <div
                    style={{
                      background: '#f8fafc',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #edf2f7',
                      marginBottom: '14px',
                    }}
                  >
                    <div style={{ fontSize: '11px', color: '#718096', fontWeight: '600', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Earnings Formula
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                      <span>Basic of CTC:</span>
                      <strong>{p.basicPercentageOfCTC}%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginTop: '4px' }}>
                      <span>HRA of Basic:</span>
                      <strong>{p.hraPercentageOfBasic}%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginTop: '4px' }}>
                      <span>Allowances:</span>
                      <span style={{ color: '#4a5568' }}>
                        â‚¹{(p.conveyanceAllowance || 0) + (p.medicalAllowance || 0) + (p.specialAllowanceAmount || 0)} / mo
                      </span>
                    </div>
                  </div>
                )}

                {/* Statutory Deductions */}
                <div
                  style={{
                    background: '#fffaf0',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid #feebc8',
                    marginBottom: '14px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#c05621', fontWeight: '600', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Statutory & Penalties
                  </div>
                  {p.structureType !== 'FLAT_RATE' && (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                        <span>PF (Employee):</span>
                        <strong>{p.pfEmployeePercentage}%</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginTop: '4px' }}>
                        <span>ESI:</span>
                        <strong>{p.esiEnabled ? `${p.esiEmployeePercentage}%` : 'Disabled'}</strong>
                      </div>
                    </>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginTop: p.structureType !== 'FLAT_RATE' ? '4px' : '0', color: '#c53030' }}>
                    <span>Absent Deduction:</span>
                    <strong>{p.absentDeductionPercentage}%</strong>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div
                style={{
                  borderTop: '1px solid #edf2f7',
                  paddingTop: '14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <button
                  onClick={() => setSelectedPolicy(p)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#805ad5',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <FaEye /> Full Rules
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => openEditModal(p)}
                    style={{
                      background: '#f7fafc',
                      border: '1px solid #e2e8f0',
                      color: '#6b46c1',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <FaEdit /> Edit
                  </button>
                  <button
                    onClick={() => handleDelete(p._id, p.policyName)}
                    style={{
                      background: '#fff5f5',
                      border: '1px solid #fed7d7',
                      color: '#e53e3e',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <FaTrash /> Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Create / Edit Salary Policy */}
      {showModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '650px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                {editingPolicy ? 'Edit Salary Structure Policy' : 'New Salary Structure Policy'}
              </h3>
              <button
                onClick={() => {
                  setShowModal(false)
                  setEditingPolicy(null)
                }}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#718096' }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Scope / Branch Assignment Box */}
              {roleInfo.role === 1 && (
                <div
                  style={{
                    background: '#f8fafc',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '14px',
                  }}
                >
                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '13px',
                        fontWeight: '600',
                        color: '#2d3748',
                        marginBottom: '6px',
                      }}
                    >
                      <FaBuilding style={{ color: '#3182ce' }} /> Select Company *
                    </label>
                    <select
                      value={selectedCompanyId}
                      onChange={(e) => handleCompanyChange(e.target.value)}
                      required
                      disabled={loadingCompanies}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e0',
                        fontSize: '13px',
                        background: '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="">{loadingCompanies ? 'Loading companies...' : '-- Select Company --'}</option>
                      {companies.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.companyName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '13px',
                        fontWeight: '600',
                        color: '#2d3748',
                        marginBottom: '6px',
                      }}
                    >
                      <FaCodeBranch style={{ color: '#805ad5' }} /> Select Branch *
                    </label>
                    <AsyncSelectDropdown
                      id="salary-branch-select-role1"
                      isMulti={false}
                      value={selectedBranchOption}
                      onChange={handleBranchSelect}
                      loadOptions={loadBranchOptions}
                      dependencies={[selectedCompanyId, roleInfo.companyId]}
                      placeholder={
                        !selectedCompanyId
                          ? 'First select a company'
                          : 'Search or scroll branches...'
                      }
                      isDisabled={!selectedCompanyId}
                      isClearable={true}
                      limit={20}
                      noOptionsMessage={
                        !selectedCompanyId
                          ? 'First select a company'
                          : 'No branches found'
                      }
                    />
                  </div>
                </div>
              )}

              {roleInfo.role === 2 && (
                <div
                  style={{
                    background: '#f8fafc',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '13px',
                      fontWeight: '600',
                      color: '#2d3748',
                      marginBottom: '6px',
                    }}
                  >
                    <FaCodeBranch style={{ color: '#805ad5' }} /> Select Branch *
                  </label>
                  <AsyncSelectDropdown
                    id="salary-branch-select-role2"
                    isMulti={false}
                    value={selectedBranchOption}
                    onChange={handleBranchSelect}
                    loadOptions={loadBranchOptions}
                    dependencies={[roleInfo.companyId]}
                    placeholder="Search or scroll branches..."
                    isClearable={true}
                    limit={20}
                    noOptionsMessage="No branches found"
                  />
                  <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#718096' }}>
                    This salary policy will apply to staff belonging to the selected branch.
                  </p>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#4a5568', marginBottom: '6px' }}>
                    Policy Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Standard Executive 2026"
                    value={form.policyName}
                    onChange={(e) => setForm({ ...form, policyName: e.target.value })}
                    style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e0', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#4a5568', marginBottom: '6px' }}>
                    Payroll Model *
                  </label>
                  <select
                    value={form.structureType}
                    onChange={(e) => setForm({ ...form, structureType: e.target.value })}
                    style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e0', fontSize: '14px', boxSizing: 'border-box', background: '#fff' }}
                  >
                    <option value="CTC_BREAKDOWN">CTC Breakdown (Corporate)</option>
                    <option value="FLAT_RATE">Flat Rate (In-Hand)</option>
                  </select>
                </div>
              </div>

              {/* Earnings Split */}
              {form.structureType === 'CTC_BREAKDOWN' && (
                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', marginTop: '14px' }}>
                  <h4 style={{ margin: '0 0 10px 0', fontSize: '13px', color: '#2d3748' }}>CTC Earnings Split (%)</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', color: '#718096' }}>Basic (% of Annual CTC)</label>
                    <input
                      type="number"
                      min="10"
                      max="100"
                      value={form.basicPercentageOfCTC}
                      onChange={(e) => setForm({ ...form, basicPercentageOfCTC: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', color: '#718096' }}>HRA (% of Basic Pay)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={form.hraPercentageOfBasic}
                      onChange={(e) => setForm({ ...form, hraPercentageOfBasic: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: '#718096' }}>Conveyance (â‚¹/mo)</label>
                    <input
                      type="number"
                      value={form.conveyanceAllowance}
                      onChange={(e) => setForm({ ...form, conveyanceAllowance: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '12px', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: '#718096' }}>Medical (â‚¹/mo)</label>
                    <input
                      type="number"
                      value={form.medicalAllowance}
                      onChange={(e) => setForm({ ...form, medicalAllowance: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '12px', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: '#718096' }}>Special (â‚¹/mo)</label>
                    <input
                      type="number"
                      value={form.specialAllowanceAmount}
                      onChange={(e) => setForm({ ...form, specialAllowanceAmount: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '12px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
                </div>
              )}

              {/* Deductions and Penalties */}
              <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', marginTop: '14px' }}>
                
                {form.structureType === 'CTC_BREAKDOWN' && (
                  <>
                    <h4 style={{ margin: '0 0 10px 0', fontSize: '13px', color: '#2d3748' }}>Statutory & Deductions</h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', color: '#718096' }}>PF Employee (%)</label>
                    <input
                      type="number"
                      value={form.pfEmployeePercentage}
                      onChange={(e) => setForm({ ...form, pfEmployeePercentage: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', color: '#718096' }}>Prof. Tax Monthly (â‚¹)</label>
                    <input
                      type="number"
                      value={form.professionalTaxMonthly}
                      onChange={(e) => setForm({ ...form, professionalTaxMonthly: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                    </div>
                    </div>
                  </>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: form.structureType === 'CTC_BREAKDOWN' ? '10px' : '0' }}>

                  <div>
                    <label style={{ fontSize: '12px', color: '#718096' }}>Absent Day Deduct (%)</label>
                    <input
                      type="number"
                      value={form.absentDeductionPercentage}
                      onChange={(e) => setForm({ ...form, absentDeductionPercentage: parseFloat(e.target.value) })}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ marginTop: '10px' }}>
                  <label style={{ fontSize: '12px', color: '#718096' }}>Overtime Multiplier</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.overtimeRateMultiplier}
                    onChange={(e) => setForm({ ...form, overtimeRateMultiplier: parseFloat(e.target.value) })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{
                    padding: '10px 20px',
                    background: '#edf2f7',
                    color: '#4a5568',
                    borderRadius: '8px',
                    border: 'none',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    padding: '10px 24px',
                    background: '#805ad5',
                    color: '#fff',
                    borderRadius: '8px',
                    border: 'none',
                    fontWeight: '600',
                    cursor: saving ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <FaCheck /> {saving ? 'Saving...' : editingPolicy ? 'Update Salary Policy' : 'Save Salary Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {selectedPolicy && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '500px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>{selectedPolicy.policyName}</h3>
              <button
                onClick={() => setSelectedPolicy(null)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#718096' }}
              >
                <FaTimes />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '14px' }}>
              <div><strong>Basic % of CTC:</strong> {selectedPolicy.basicPercentageOfCTC}%</div>
              <div><strong>HRA % of Basic:</strong> {selectedPolicy.hraPercentageOfBasic}%</div>
              <div><strong>Conveyance Allowance:</strong> â‚¹{selectedPolicy.conveyanceAllowance || 0}/mo</div>
              <div><strong>Medical Allowance:</strong> â‚¹{selectedPolicy.medicalAllowance || 0}/mo</div>
              <div><strong>Special Allowance:</strong> â‚¹{selectedPolicy.specialAllowanceAmount || 0}/mo</div>
              <div><strong>PF Employee Contribution:</strong> {selectedPolicy.pfEmployeePercentage}%</div>
              <div><strong>PF Employer Contribution:</strong> {selectedPolicy.pfEmployerPercentage}%</div>
              <div><strong>Professional Tax:</strong> â‚¹{selectedPolicy.professionalTaxMonthly || 0}/mo</div>
              <div><strong>Late Arrival Penalty:</strong> {selectedPolicy.lateArrivalDeductionPercentage}% per occurrence</div>
              <div><strong>Half-Day Penalty:</strong> {selectedPolicy.halfDayDeductionPercentage}%</div>
              <div><strong>Absent Day Penalty:</strong> {selectedPolicy.absentDeductionPercentage}%</div>
              <div><strong>Overtime Multiplier:</strong> {selectedPolicy.overtimeRateMultiplier}x normal rate</div>
            </div>

            <div style={{ marginTop: '20px', textAlign: 'right' }}>
              <button
                onClick={() => setSelectedPolicy(null)}
                style={{
                  padding: '8px 18px',
                  background: '#805ad5',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/Trackers/AttendanceTracker.js`
```js
import React, { useState, useEffect, useCallback } from 'react'
import api from '../api/v2Api'
import AsyncSelectDropdown from '../../../componet/AsyncSelectDropdown'
import {
  getUserRoleInfo,
  fetchCompaniesList,
  fetchBranchesDropdown,
  fetchSupervisorsDropdown,
  fetchSalesmenDropdown,
} from '../utils/scopeHelper'
import {
  FaCalendarCheck,
  FaSearch,
  FaPlus,
  FaEdit,
  FaSyncAlt,
  FaTimes,
  FaCheck,
  FaUser,
  FaExclamationTriangle,
  FaBuilding,
  FaCodeBranch,
  FaUserTie,
  FaUsers,
  FaArrowRight,
  FaCheckCircle,
  FaLock,
  FaEye,
  FaMapMarkerAlt,
  FaClock,
} from 'react-icons/fa'

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

export default function AttendanceTracker() {
  const currentDate = new Date()
  const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1)
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear())
  const [trackers, setTrackers] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  // Role info & scope
  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null })
  const [companies, setCompanies] = useState([])

  // Top Bar Filter State
  const [filterCompanyId, setFilterCompanyId] = useState('')
  const [filterBranchId, setFilterBranchId] = useState('')
  const [filterBranchOption, setFilterBranchOption] = useState(null)

  // Generation Modal State
  const [showGenerateModal, setShowGenerateModal] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [modalCompanyId, setModalCompanyId] = useState('')
  const [modalBranchId, setModalBranchId] = useState('')
  const [modalBranchOption, setModalBranchOption] = useState(null)
  const [employeeType, setEmployeeType] = useState('salesman') // 'salesman' | 'supervisor'
  const [selectedSupervisorOption, setSelectedSupervisorOption] = useState(null)
  const [selectedSupervisorOptions, setSelectedSupervisorOptions] = useState([])
  const [selectedSalesmenOptions, setSelectedSalesmenOptions] = useState([])

  // Edit Modal State
  const [editTracker, setEditTracker] = useState(null)
  const [editForm, setEditForm] = useState({
    totalPresentDays: 0,
    totalAbsentDays: 0,
    totalLWPDays: 0,
    reason: '',
  })
  const [savingEdit, setSavingEdit] = useState(false)

  // Daily Timesheet Modal State
  const [selectedTimesheetEmployee, setSelectedTimesheetEmployee] = useState(null)
  const [dailyRecords, setDailyRecords] = useState([])
  const [loadingTimesheet, setLoadingTimesheet] = useState(false)

  useEffect(() => {
    const info = getUserRoleInfo()
    setRoleInfo(info)

    if (info.role === 1) {
      fetchCompaniesList().then((data) => setCompanies(data || []))
    } else if (info.role === 2) {
      setFilterCompanyId(info.companyId || '')
    } else if (info.role === 3) {
      setFilterCompanyId(info.companyId || '')
      setFilterBranchId(info.branchId || '')
    }
  }, [])

  const fetchTrackers = async () => {
    setLoading(true)
    try {
      const params = {
        month: selectedMonth,
        year: selectedYear,
      }
      if (statusFilter && statusFilter !== 'ALL') params.status = statusFilter
      if (filterCompanyId && filterCompanyId !== 'All') params.companyId = filterCompanyId
      if (filterBranchId && filterBranchId !== 'All') params.branchId = filterBranchId

      const res = await api.get('/attendance-tracker', { params })
      const data = Array.isArray(res.data) ? res.data : res.data?.data || []
      setTrackers(data)
    } catch (err) {
      console.error('Failed to fetch attendance trackers:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchTrackers()
  }, [selectedMonth, selectedYear, statusFilter, filterCompanyId, filterBranchId])

  // Dropdown option loaders
  const loadFilterBranchOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? filterCompanyId : roleInfo.companyId
      return await fetchBranchesDropdown({
        page,
        limit,
        search,
        companyId: compId || undefined,
      })
    },
    [roleInfo.role, roleInfo.companyId, filterCompanyId]
  )

  const loadModalBranchOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId
      if (roleInfo.role === 1 && !compId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchBranchesDropdown({
        page,
        limit,
        search,
        companyId: compId,
      })
    },
    [roleInfo.role, roleInfo.companyId, modalCompanyId]
  )

  const loadModalSupervisorOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId
      const bId = roleInfo.role === 3 ? roleInfo.branchId : modalBranchId
      if (roleInfo.role === 1 && (!compId || !bId)) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (roleInfo.role === 2 && !bId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchSupervisorsDropdown({
        page,
        limit,
        search,
        companyId: compId,
        branchId: bId,
      })
    },
    [roleInfo.role, roleInfo.companyId, roleInfo.branchId, modalCompanyId, modalBranchId]
  )

  const loadModalSalesmenOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId
      const bId = roleInfo.role === 3 ? roleInfo.branchId : modalBranchId
      const supId = selectedSupervisorOption?.value

      if (roleInfo.role === 1 && (!compId || !bId)) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (roleInfo.role === 2 && !bId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (!supId) {
        return { data: [], total: 0, totalPages: 1 }
      }

      return await fetchSalesmenDropdown({
        page,
        limit,
        search,
        companyId: compId,
        branchId: bId,
        supervisorId: supId,
      })
    },
    [
      roleInfo.role,
      roleInfo.companyId,
      roleInfo.branchId,
      modalCompanyId,
      modalBranchId,
      selectedSupervisorOption,
    ]
  )

  const openGenerateModal = () => {
    setModalCompanyId(roleInfo.role === 1 ? '' : roleInfo.companyId || '')
    setModalBranchId(roleInfo.role === 3 ? roleInfo.branchId || '' : '')
    setModalBranchOption(null)
    setEmployeeType('salesman')
    setSelectedSupervisorOption(null)
    setSelectedSupervisorOptions([])
    setSelectedSalesmenOptions([])
    setShowGenerateModal(true)
  }

  const handleGenerate = async (e) => {
    e.preventDefault()

    if (roleInfo.role === 1 && !modalCompanyId) {
      alert('Please select a company')
      return
    }
    if ((roleInfo.role === 1 || roleInfo.role === 2) && !modalBranchId) {
      alert('Please select a branch')
      return
    }

    let targetIds = []
    if (employeeType === 'supervisor') {
      targetIds = selectedSupervisorOptions.map((o) => o.value)
    } else {
      targetIds = selectedSalesmenOptions.map((o) => o.value)
    }

    if (targetIds.length === 0) {
      alert(
        employeeType === 'supervisor'
          ? 'Please select at least one supervisor'
          : 'Please select at least one salesman'
      )
      return
    }

    setGenerating(true)
    try {
      const res = await api.post('/attendance-tracker/generate', {
        userIds: targetIds,
        month: selectedMonth,
        year: selectedYear,
      })
      const count = res.data?.count || targetIds.length
      alert(`Attendance tracker calculated and generated successfully for ${count} employee(s)!`)
      setShowGenerateModal(false)
      fetchTrackers()
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to generate tracker'
      alert(msg)
    } finally {
      setGenerating(false)
    }
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!editForm.reason.trim()) {
      alert('Audit reason is mandatory for modifying attendance records')
      return
    }
    setSavingEdit(true)
    try {
      await api.put(`/attendance-tracker/${editTracker._id}`, editForm)
      alert('Attendance record updated successfully')
      setEditTracker(null)
      fetchTrackers()
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update record')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleApprove = async (id, currentStatus) => {
    let confirmMsg = ''
    if (currentStatus === 'DRAFT') {
      confirmMsg =
        'Verify & Finalize Attendance?\n\nThis confirms the attendance numbers (working days, late days, half days) for this employee, making them ready for monthly payroll calculation.'
    } else if (currentStatus === 'FINALIZED') {
      confirmMsg =
        'Lock this monthâ€™s attendance record?\n\nOnce locked, this month is officially closed and cannot be modified.'
    } else {
      return
    }

    if (!window.confirm(confirmMsg)) return
    try {
      await api.put(`/attendance-tracker/${id}/approve`)
      fetchTrackers()
    } catch (err) {
      alert(err.response?.data?.message || 'Action failed')
    }
  }

  const handleOpenTimesheet = async (tracker) => {
    setSelectedTimesheetEmployee(tracker)
    setLoadingTimesheet(true)
    setDailyRecords([])
    try {
      const res = await api.get(`/attendance/${tracker.userId}`, {
        params: {
          month: selectedMonth,
          year: selectedYear,
        },
      })
      const data = Array.isArray(res.data) ? res.data : res.data?.data || []
      setDailyRecords(data)
    } catch (err) {
      console.error('Failed to load daily attendance timesheet:', err)
      alert(err.response?.data?.message || 'Could not fetch daily timesheet')
    } finally {
      setLoadingTimesheet(false)
    }
  }

  const formatPunchTime = (dt) => {
    if (!dt) return 'â€”'
    try {
      const d = new Date(dt)
      if (isNaN(d.getTime())) return 'â€”'
      return d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    } catch (e) {
      return 'â€”'
    }
  }

  const formatWorkedDuration = (totalMinutes) => {
    if (!totalMinutes || totalMinutes <= 0) return '0 hrs'
    const h = Math.floor(totalMinutes / 60)
    const m = Math.round(totalMinutes % 60)
    return `${h}h ${m > 0 ? `${m}m` : ''}`.trim()
  }

  const filtered = trackers.filter((tr) => {
    const term = search.toLowerCase()
    return (
      tr.userId?.toString().toLowerCase().includes(term) ||
      tr.employeeName?.toString().toLowerCase().includes(term)
    )
  })

  return (
    <div style={{ padding: '24px', fontFamily: 'Inter, -apple-system, sans-serif', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '20px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#1a202c', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <FaCalendarCheck style={{ color: '#3182ce' }} /> Monthly Attendance Tracker
          </h1>
          <p style={{ margin: '4px 0 0 0', color: '#718096', fontSize: '14px' }}>
            Consolidated monthly timesheets with working days, leaves, overtime, and attendance scorecards.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Month selector */}
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
            style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e0', fontSize: '14px', background: '#fff' }}
          >
            {MONTH_NAMES.map((name, i) => (
              <option key={i + 1} value={i + 1}>{name}</option>
            ))}
          </select>

          {/* Year selector */}
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
            style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e0', fontSize: '14px', background: '#fff' }}
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>

          {/* Status selector */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e0', fontSize: '14px', background: '#fff' }}
          >
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="FINALIZED">Finalized</option>
            <option value="LOCKED">Locked</option>
          </select>

          <button
            onClick={fetchTrackers}
            style={{
              padding: '9px 14px',
              background: '#f7fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              cursor: 'pointer',
              color: '#4a5568',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: '600',
            }}
          >
            <FaSyncAlt /> Refresh
          </button>

          <button
            onClick={openGenerateModal}
            style={{
              padding: '10px 18px',
              background: 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
            }}
          >
            <FaPlus /> Generate Tracker
          </button>
        </div>
      </div>

      {/* Role-based Scoping Filter Bar */}
      <div
        style={{
          background: '#fff',
          padding: '14px 18px',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        {/* Search Input */}
        <div style={{ position: 'relative', width: '280px' }}>
          <FaSearch style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#a0aec0' }} />
          <input
            type="text"
            placeholder="Search employee or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', padding: '8px 12px 8px 36px', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '13px', boxSizing: 'border-box' }}
          />
        </div>

        {/* Role == 1: Company Filter */}
        {roleInfo.role === 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <FaBuilding style={{ color: '#4a5568' }} /> Company:
            </span>
            <select
              value={filterCompanyId}
              onChange={(e) => {
                setFilterCompanyId(e.target.value)
                setFilterBranchId('')
                setFilterBranchOption(null)
              }}
              style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #cbd5e0', fontSize: '13px', background: '#fff' }}
            >
              <option value="">All Companies</option>
              {companies.map((c) => (
                <option key={c._id} value={c._id}>{c.companyName || c.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Role == 1 or Role == 2: Branch Filter */}
        {(roleInfo.role === 1 || roleInfo.role === 2) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '240px' }}>
            <span style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <FaCodeBranch style={{ color: '#4a5568' }} /> Branch:
            </span>
            <div style={{ flex: 1, minWidth: '180px' }}>
              <AsyncSelectDropdown
                placeholder="All Branches"
                value={filterBranchOption}
                onChange={(opt) => {
                  setFilterBranchOption(opt)
                  setFilterBranchId(opt ? opt.value : '')
                }}
                loadOptions={loadFilterBranchOptions}
                dependencies={[roleInfo.role === 1 ? filterCompanyId : roleInfo.companyId]}
                isClearable={true}
              />
            </div>
          </div>
        )}

        {/* Active scope indicator */}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px' }}>
          <span style={{ fontSize: '12px', background: '#ebf8ff', color: '#2b6cb0', padding: '4px 10px', borderRadius: '12px', fontWeight: '600' }}>
            Scope: {roleInfo.role === 1 ? 'Superadmin' : roleInfo.role === 2 ? 'Company' : roleInfo.role === 3 ? 'Branch' : 'Staff'}
          </span>
        </div>
      </div>

      {/* Main Table */}
      <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 4px 12px rgba(0,0,0,0.02)' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#718096' }}>
            <FaSyncAlt style={{ animation: 'spin 1s linear infinite', fontSize: '24px', marginBottom: '10px' }} />
            <p>Loading monthly attendance data...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#718096' }}>
            <FaCalendarCheck style={{ fontSize: '48px', color: '#cbd5e0', marginBottom: '16px' }} />
            <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#2d3748', margin: '0 0 8px 0' }}>
              No Records for {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
            </h3>
            <p style={{ fontSize: '14px', margin: '0 0 16px 0' }}>
              Click &quot;Generate Tracker&quot; to calculate monthly metrics for employees.
            </p>
            <button
              onClick={openGenerateModal}
              style={{ padding: '8px 18px', background: '#3182ce', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: '600' }}
            >
              Generate Tracker Now
            </button>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #edf2f7', color: '#4a5568', fontWeight: '600' }}>
                  <th style={{ padding: '16px' }}>Employee</th>
                  <th style={{ padding: '16px' }}>Role</th>
                  <th style={{ padding: '16px' }}>Working Days</th>
                  <th style={{ padding: '16px' }}>Present</th>
                  <th style={{ padding: '16px' }}>Late</th>
                  <th style={{ padding: '16px' }}>Half Day</th>
                  <th style={{ padding: '16px' }}>Absent</th>
                  <th style={{ padding: '16px' }}>LWP</th>
                  <th style={{ padding: '16px' }}>Leaves</th>
                  <th style={{ padding: '16px' }}>Overtime</th>
                  <th style={{ padding: '16px' }}>Attendance Score</th>
                  <th style={{ padding: '16px' }}>Status</th>
                  <th style={{ padding: '16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((tr) => (
                  <tr key={tr._id} style={{ borderBottom: '1px solid #edf2f7' }}>
                    <td style={{ padding: '16px', fontWeight: '700', color: '#1a202c' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FaUser style={{ color: '#718096' }} />
                        <div>
                          <div>{tr.employeeName || tr.userId}</div>
                          {tr.employeeName && (
                            <div style={{ fontSize: '11px', color: '#a0aec0', fontWeight: '400' }}>
                              ID: {tr.userId}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '16px' }}>
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: '12px',
                          fontSize: '11px',
                          fontWeight: '600',
                          background: tr.userType === 'supervisor' ? '#e9d8fd' : '#e2e8f0',
                          color: tr.userType === 'supervisor' ? '#553c9a' : '#4a5568',
                          textTransform: 'capitalize',
                        }}
                      >
                        {tr.userType || 'Salesman'}
                      </span>
                    </td>
                    <td style={{ padding: '16px', color: '#4a5568' }}>
                      {tr.totalWorkingDays} days
                    </td>
                    <td style={{ padding: '16px', color: '#38a169', fontWeight: '700' }}>
                      {tr.totalPresentDays}
                    </td>
                    <td style={{ padding: '16px', color: '#d69e2e', fontWeight: '700' }}>
                      {tr.totalLateDays || 0}
                    </td>
                    <td style={{ padding: '16px', color: '#9f7aea', fontWeight: '700' }}>
                      {tr.totalHalfDays || 0}
                    </td>
                    <td style={{ padding: '16px', color: '#e53e3e', fontWeight: '700' }}>
                      {tr.totalAbsentDays}
                    </td>
                    <td style={{ padding: '16px', color: '#dd6b20', fontWeight: '700' }}>
                      {tr.totalLWPDays}
                    </td>
                    <td style={{ padding: '16px', color: '#3182ce', fontWeight: '700' }}>
                      {(tr.leavesTaken || []).reduce((acc, curr) => acc + curr.count, 0)}
                    </td>
                    <td style={{ padding: '16px', color: '#4a5568' }}>
                      {Math.round((tr.totalOvertimeMinutes || 0) / 60)} hrs
                    </td>
                    <td style={{ padding: '16px', width: '180px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ flex: 1, background: '#e2e8f0', borderRadius: '99px', height: '8px', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${Math.min(100, tr.attendancePercentage || 0)}%`,
                              background: tr.attendancePercentage >= 85 ? '#38a169' : tr.attendancePercentage >= 65 ? '#dd6b20' : '#e53e3e',
                              height: '100%',
                              borderRadius: '99px',
                            }}
                          />
                        </div>
                        <span style={{ fontSize: '13px', fontWeight: '700', minWidth: '40px' }}>
                          {tr.attendancePercentage}%
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '16px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '16px',
                          fontSize: '11px',
                          fontWeight: '700',
                          background:
                            tr.status === 'LOCKED'
                              ? '#fed7d7'
                              : tr.status === 'FINALIZED'
                              ? '#c6f6d5'
                              : '#feebc8',
                          color:
                            tr.status === 'LOCKED'
                              ? '#9b2c2c'
                              : tr.status === 'FINALIZED'
                              ? '#22543d'
                              : '#9c4221',
                        }}
                      >
                        {tr.status}
                      </span>
                    </td>
                    <td style={{ padding: '16px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => handleOpenTimesheet(tr)}
                          style={{
                            padding: '6px 12px',
                            background: '#ebf8ff',
                            border: '1px solid #bee3f8',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            color: '#2b6cb0',
                            fontSize: '12px',
                            fontWeight: '600',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                          title="View daily check-in, check-out, location address, and working hours comparison"
                        >
                          <FaEye /> Daily Log
                        </button>
                        <button
                          onClick={() => {
                            setEditTracker(tr)
                            setEditForm({
                              totalPresentDays: tr.totalPresentDays,
                              totalLateDays: tr.totalLateDays || 0,
                              totalHalfDays: tr.totalHalfDays || 0,
                              totalAbsentDays: tr.totalAbsentDays,
                              totalLWPDays: tr.totalLWPDays,
                              reason: '',
                            })
                          }}
                          style={{
                            padding: '6px 12px',
                            background: '#edf2f7',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            color: '#4a5568',
                            fontSize: '12px',
                            fontWeight: '600',
                          }}
                        >
                          <FaEdit /> Edit (Audit)
                        </button>
                        {tr.status === 'DRAFT' && (
                          <button
                            onClick={() => handleApprove(tr._id, tr.status)}
                            style={{
                              padding: '6px 12px',
                              background: '#2f855a',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontSize: '12px',
                              fontWeight: '600',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                            title="Verify and finalize this employee's attendance numbers for payroll"
                          >
                            <FaCheckCircle /> Finalize & Verify
                          </button>
                        )}
                        {tr.status === 'FINALIZED' && (
                          <button
                            onClick={() => handleApprove(tr._id, tr.status)}
                            style={{
                              padding: '6px 12px',
                              background: '#4a5568',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontSize: '12px',
                              fontWeight: '600',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                            title="Lock this month's attendance to freeze records and prevent changes"
                          >
                            <FaLock /> Lock Month
                          </button>
                        )}
                        {tr.status === 'LOCKED' && (
                          <span
                            style={{
                              padding: '6px 10px',
                              background: '#fed7d7',
                              color: '#9b2c2c',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: '700',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                            title="Month is officially locked and archived"
                          >
                            <FaLock /> Locked
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role-Based Generate Modal */}
      {showGenerateModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '560px',
              width: '100%',
              padding: '24px',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                  Generate Monthly Tracker
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#718096' }}>
                  Target Month: <strong>{MONTH_NAMES[selectedMonth - 1]} {selectedYear}</strong>
                </p>
              </div>
              <button
                onClick={() => setShowGenerateModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#a0aec0' }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleGenerate} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Step 1: Company selection (Role == 1 only) */}
              {roleInfo.role === 1 && (
                <div>
                  <label style={{ fontSize: '13px', fontWeight: '600', color: '#2d3748', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                    <FaBuilding style={{ color: '#3182ce' }} /> Select Company *
                  </label>
                  <select
                    required
                    value={modalCompanyId}
                    onChange={(e) => {
                      setModalCompanyId(e.target.value)
                      setModalBranchId('')
                      setModalBranchOption(null)
                      setSelectedSupervisorOption(null)
                      setSelectedSupervisorOptions([])
                      setSelectedSalesmenOptions([])
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '14px',
                      background: '#fff',
                    }}
                  >
                    <option value="">-- Choose Company --</option>
                    {companies.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.companyName || c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Step 2: Branch Selection (Role == 1 & Role == 2) */}
              {(roleInfo.role === 1 || roleInfo.role === 2) && (
                <div>
                  <label style={{ fontSize: '13px', fontWeight: '600', color: '#2d3748', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                    <FaCodeBranch style={{ color: '#3182ce' }} /> Select Branch *
                  </label>
                  <AsyncSelectDropdown
                    placeholder={
                      roleInfo.role === 1 && !modalCompanyId
                        ? 'Select company first...'
                        : 'Search and select branch...'
                    }
                    value={modalBranchOption}
                    onChange={(opt) => {
                      setModalBranchOption(opt)
                      setModalBranchId(opt ? opt.value : '')
                      setSelectedSupervisorOption(null)
                      setSelectedSupervisorOptions([])
                      setSelectedSalesmenOptions([])
                    }}
                    loadOptions={loadModalBranchOptions}
                    dependencies={[roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId]}
                    isDisabled={roleInfo.role === 1 && !modalCompanyId}
                  />
                </div>
              )}

              {/* Step 3: Employee Type Selection */}
              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#2d3748', marginBottom: '8px', display: 'block' }}>
                  Employee Type *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setEmployeeType('salesman')
                      setSelectedSupervisorOptions([])
                      setSelectedSalesmenOptions([])
                    }}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: employeeType === 'salesman' ? '2px solid #3182ce' : '1px solid #e2e8f0',
                      background: employeeType === 'salesman' ? '#ebf8ff' : '#fff',
                      color: employeeType === 'salesman' ? '#3182ce' : '#4a5568',
                      fontWeight: '600',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <FaUsers /> Salesman
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmployeeType('supervisor')
                      setSelectedSupervisorOption(null)
                      setSelectedSalesmenOptions([])
                    }}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: employeeType === 'supervisor' ? '2px solid #3182ce' : '1px solid #e2e8f0',
                      background: employeeType === 'supervisor' ? '#ebf8ff' : '#fff',
                      color: employeeType === 'supervisor' ? '#3182ce' : '#4a5568',
                      fontWeight: '600',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <FaUserTie /> Supervisor
                  </button>
                </div>
              </div>

              {/* Step 4A: If Supervisor -> Multi-select Supervisors */}
              {employeeType === 'supervisor' && (
                <div>
                  <label style={{ fontSize: '13px', fontWeight: '600', color: '#2d3748', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                    <FaUserTie style={{ color: '#3182ce' }} /> Select Supervisor(s) (Multi-Select) *
                  </label>
                  <AsyncSelectDropdown
                    isMulti={true}
                    hasSelectAll={true}
                    placeholder="Search & select supervisors..."
                    value={selectedSupervisorOptions}
                    onChange={(opts) => setSelectedSupervisorOptions(opts || [])}
                    loadOptions={loadModalSupervisorOptions}
                    dependencies={[
                      roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId,
                      roleInfo.role === 3 ? roleInfo.branchId : modalBranchId,
                    ]}
                    isDisabled={
                      (roleInfo.role === 1 && (!modalCompanyId || !modalBranchId)) ||
                      (roleInfo.role === 2 && !modalBranchId)
                    }
                  />
                  <div style={{ marginTop: '4px', fontSize: '12px', color: '#718096' }}>
                    {selectedSupervisorOptions.length} supervisor(s) selected
                  </div>
                </div>
              )}

              {/* Step 4B: If Salesman -> Step 1 Select Supervisor, Step 2 Multi-select Salesmen */}
              {employeeType === 'salesman' && (
                <>
                  <div>
                    <label style={{ fontSize: '13px', fontWeight: '600', color: '#2d3748', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                      <FaUserTie style={{ color: '#3182ce' }} /> 1. Select Supervisor *
                    </label>
                    <AsyncSelectDropdown
                      placeholder="Select a supervisor first..."
                      value={selectedSupervisorOption}
                      onChange={(opt) => {
                        setSelectedSupervisorOption(opt)
                        setSelectedSalesmenOptions([])
                      }}
                      loadOptions={loadModalSupervisorOptions}
                      dependencies={[
                        roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId,
                        roleInfo.role === 3 ? roleInfo.branchId : modalBranchId,
                      ]}
                      isDisabled={
                        (roleInfo.role === 1 && (!modalCompanyId || !modalBranchId)) ||
                        (roleInfo.role === 2 && !modalBranchId)
                      }
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '13px', fontWeight: '600', color: '#2d3748', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                      <FaUsers style={{ color: '#3182ce' }} /> 2. Select Salesman / Salesmen (Multi-Select) *
                    </label>
                    <AsyncSelectDropdown
                      isMulti={true}
                      hasSelectAll={true}
                      placeholder={
                        !selectedSupervisorOption
                          ? 'Select supervisor above to load salesmen...'
                          : 'Search and select salesmen...'
                      }
                      value={selectedSalesmenOptions}
                      onChange={(opts) => setSelectedSalesmenOptions(opts || [])}
                      loadOptions={loadModalSalesmenOptions}
                      dependencies={[selectedSupervisorOption?.value]}
                      isDisabled={!selectedSupervisorOption}
                    />
                    <div style={{ marginTop: '4px', fontSize: '12px', color: '#718096' }}>
                      {selectedSalesmenOptions.length} salesman / salesmen selected
                    </div>
                  </div>
                </>
              )}

              <div style={{ background: '#f7fafc', padding: '12px', borderRadius: '8px', border: '1px solid #edf2f7', fontSize: '12px', color: '#4a5568' }}>
                <strong>Note:</strong> Attendance tracker calculates working days, presents, absents, overtime, and leave quotas for the target month based on policy assignments.
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(false)}
                  style={{
                    padding: '8px 16px',
                    background: '#edf2f7',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: '600',
                    color: '#4a5568',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  style={{
                    padding: '8px 22px',
                    background: generating ? '#a0aec0' : 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: generating ? 'not-allowed' : 'pointer',
                    fontWeight: '600',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {generating ? (
                    <>
                      <FaSyncAlt style={{ animation: 'spin 1s linear infinite' }} /> Calculating...
                    </>
                  ) : (
                    'Generate Tracker'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editTracker && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px' }}>
          <div style={{ background: '#fff', borderRadius: '16px', maxWidth: '440px', width: '100%', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>Edit Monthly Attendance</h3>
                <span style={{ fontSize: '12px', color: '#718096' }}>Employee: {editTracker.employeeName || editTracker.userId}</span>
              </div>
              <button onClick={() => setEditTracker(null)} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}>
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>Total Present Days</label>
                <input
                  type="number"
                  min="0"
                  max="31"
                  value={editForm.totalPresentDays}
                  onChange={(e) => setEditForm({ ...editForm, totalPresentDays: parseInt(e.target.value, 10) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '14px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>Total Absent Days</label>
                <input
                  type="number"
                  min="0"
                  max="31"
                  value={editForm.totalAbsentDays}
                  onChange={(e) => setEditForm({ ...editForm, totalAbsentDays: parseInt(e.target.value, 10) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '14px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>Total Late Days</label>
                <input
                  type="number"
                  min="0"
                  max="31"
                  value={editForm.totalLateDays}
                  onChange={(e) => setEditForm({ ...editForm, totalLateDays: parseInt(e.target.value, 10) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '14px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>Total Half Days</label>
                <input
                  type="number"
                  min="0"
                  max="31"
                  value={editForm.totalHalfDays}
                  onChange={(e) => setEditForm({ ...editForm, totalHalfDays: parseInt(e.target.value, 10) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '14px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#4a5568' }}>Total LWP Days</label>
                <input
                  type="number"
                  min="0"
                  max="31"
                  value={editForm.totalLWPDays}
                  onChange={(e) => setEditForm({ ...editForm, totalLWPDays: parseInt(e.target.value, 10) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '14px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '13px', fontWeight: '600', color: '#c53030' }}>
                  Mandatory Audit Reason *
                </label>
                <textarea
                  required
                  placeholder="Provide justification for compliance auditing..."
                  value={editForm.reason}
                  onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e0', fontSize: '13px', boxSizing: 'border-box', height: '70px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" onClick={() => setEditTracker(null)} style={{ padding: '8px 16px', background: '#edf2f7', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
                  Cancel
                </button>
                <button type="submit" disabled={savingEdit} style={{ padding: '8px 20px', background: '#3182ce', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: '600' }}>
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Daily Timesheet & Working Hours Modal */}
      {selectedTimesheetEmployee && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '1100px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '20px 24px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#f8fafc',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#1a202c' }}>
                    Daily Attendance & Working Hours Log
                  </h3>
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: '700',
                      background:
                        selectedTimesheetEmployee.userType === 'supervisor'
                          ? '#e9d8fd'
                          : '#e2e8f0',
                      color:
                        selectedTimesheetEmployee.userType === 'supervisor'
                          ? '#553c9a'
                          : '#4a5568',
                      textTransform: 'capitalize',
                    }}
                  >
                    {selectedTimesheetEmployee.userType || 'Salesman'}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: '13px',
                    color: '#718096',
                    marginTop: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>
                    <strong>Employee:</strong>{' '}
                    {selectedTimesheetEmployee.employeeName ||
                      selectedTimesheetEmployee.userId}
                  </span>
                  <span>
                    <strong>Period:</strong> {MONTH_NAMES[selectedMonth - 1]}{' '}
                    {selectedYear}
                  </span>
                  <span>
                    <strong>Assigned Policy:</strong>{' '}
                    {(() => {
                      const pol =
                        selectedTimesheetEmployee.attendancePolicySnapshot || {}
                      if (
                        pol.type === 'SHIFT_WISE' &&
                        pol.shiftStartTime &&
                        pol.shiftEndTime
                      ) {
                        return `${pol.name || 'Shift'} (${pol.shiftStartTime} - ${pol.shiftEndTime})`
                      }
                      if (pol.type === 'FLEXIBLE' && pol.requiredDailyHours) {
                        return `${pol.name || 'Flexible'} (${pol.requiredDailyHours} hrs/day)`
                      }
                      return pol.name || 'Standard 8.0 hrs/day'
                    })()}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedTimesheetEmployee(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '20px',
                  color: '#a0aec0',
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                <FaTimes />
              </button>
            </div>

            {/* KPI Summary Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
                padding: '16px 24px',
                background: '#edf2f7',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div
                style={{
                  background: '#fff',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: '600',
                    color: '#718096',
                    textTransform: 'uppercase',
                  }}
                >
                  Present Days
                </span>
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: '800',
                    color: '#2f855a',
                    marginTop: '2px',
                  }}
                >
                  {selectedTimesheetEmployee.totalPresentDays || 0} Days
                </div>
              </div>
              <div
                style={{
                  background: '#fff',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: '600',
                    color: '#718096',
                    textTransform: 'uppercase',
                  }}
                >
                  Total Hours Worked
                </span>
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: '800',
                    color: '#2b6cb0',
                    marginTop: '2px',
                  }}
                >
                  {formatWorkedDuration(
                    selectedTimesheetEmployee.totalWorkedMinutes || 0
                  )}
                </div>
              </div>
              <div
                style={{
                  background: '#fff',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: '600',
                    color: '#718096',
                    textTransform: 'uppercase',
                  }}
                >
                  Overtime Generated
                </span>
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: '800',
                    color: '#d69e2e',
                    marginTop: '2px',
                  }}
                >
                  {formatWorkedDuration(
                    selectedTimesheetEmployee.totalOvertimeMinutes || 0
                  )}
                </div>
              </div>
              <div
                style={{
                  background: '#fff',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: '600',
                    color: '#718096',
                    textTransform: 'uppercase',
                  }}
                >
                  Policy Target / Day
                </span>
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: '800',
                    color: '#4a5568',
                    marginTop: '2px',
                  }}
                >
                  {(() => {
                    const pol =
                      selectedTimesheetEmployee.attendancePolicySnapshot || {}
                    if (pol.type === 'FLEXIBLE' && pol.requiredDailyHours) {
                      return `${pol.requiredDailyHours} hrs`
                    }
                    if (
                      pol.type === 'SHIFT_WISE' &&
                      pol.shiftStartTime &&
                      pol.shiftEndTime
                    ) {
                      const [sh, sm] = pol.shiftStartTime.split(':').map(Number)
                      const [eh, em] = pol.shiftEndTime.split(':').map(Number)
                      let diff = eh * 60 + em - (sh * 60 + sm)
                      if (diff < 0) diff += 24 * 60
                      return `${(diff / 60).toFixed(1)} hrs`
                    }
                    return '8.0 hrs'
                  })()}
                </div>
              </div>
            </div>

            {/* Modal Body: Timesheet Table */}
            <div style={{ padding: '16px 24px', overflowY: 'auto', flex: 1 }}>
              {loadingTimesheet ? (
                <div
                  style={{
                    padding: '40px',
                    textAlign: 'center',
                    color: '#718096',
                  }}
                >
                  <FaSyncAlt
                    style={{
                      animation: 'spin 1s linear infinite',
                      fontSize: '24px',
                      marginBottom: '8px',
                      color: '#2b6cb0',
                    }}
                  />
                  <div>Loading daily punch logs & location data...</div>
                </div>
              ) : dailyRecords.length === 0 ? (
                <div
                  style={{
                    padding: '40px',
                    textAlign: 'center',
                    color: '#718096',
                  }}
                >
                  <FaCalendarCheck
                    style={{
                      fontSize: '40px',
                      color: '#cbd5e0',
                      marginBottom: '12px',
                    }}
                  />
                  <div
                    style={{
                      fontSize: '15px',
                      fontWeight: '600',
                      color: '#4a5568',
                    }}
                  >
                    No daily attendance logs recorded yet
                  </div>
                  <div style={{ fontSize: '13px', marginTop: '4px' }}>
                    Daily check-in / check-out records will appear here as soon
                    as attendance is punched.
                  </div>
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      textAlign: 'left',
                      fontSize: '13px',
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          background: '#f8fafc',
                          borderBottom: '2px solid #edf2f7',
                          color: '#4a5568',
                          fontWeight: '700',
                        }}
                      >
                        <th style={{ padding: '12px 10px' }}>Date</th>
                        <th style={{ padding: '12px 10px' }}>Status</th>
                        <th style={{ padding: '12px 10px' }}>
                          Check-In & Location
                        </th>
                        <th style={{ padding: '12px 10px' }}>
                          Check-Out & Location
                        </th>
                        <th style={{ padding: '12px 10px' }}>Daily Worked</th>
                        <th style={{ padding: '12px 10px' }}>
                          Policy Comparison
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyRecords.map((rec) => {
                        const pol =
                          selectedTimesheetEmployee.attendancePolicySnapshot || {}
                        let targetMins = 8 * 60
                        if (pol.type === 'FLEXIBLE' && pol.requiredDailyHours) {
                          targetMins = pol.requiredDailyHours * 60
                        } else if (
                          pol.type === 'SHIFT_WISE' &&
                          pol.shiftStartTime &&
                          pol.shiftEndTime
                        ) {
                          const [sh, sm] = pol.shiftStartTime
                            .split(':')
                            .map(Number)
                          const [eh, em] = pol.shiftEndTime
                            .split(':')
                            .map(Number)
                          let diff = eh * 60 + em - (sh * 60 + sm)
                          if (diff < 0) diff += 24 * 60
                          targetMins = diff
                        }

                        const isOpen =
                          rec.clockInTime &&
                          !rec.clockOutTime &&
                          rec.status !== 'ABSENT'
                        const effectiveWorkedMins = isOpen
                          ? Math.max(
                              0,
                              Math.round(
                                (Date.now() -
                                  new Date(rec.clockInTime).getTime()) /
                                  60000
                              )
                            )
                          : rec.totalWorkedMinutes || 0

                        const diffMins = effectiveWorkedMins - targetMins

                        return (
                          <tr
                            key={rec._id || rec.logicalBusinessDate}
                            style={{ borderBottom: '1px solid #edf2f7' }}
                          >
                            {/* Date */}
                            <td
                              style={{
                                padding: '12px 10px',
                                fontWeight: '600',
                                color: '#1a202c',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {(() => {
                                try {
                                  const dt = new Date(
                                    rec.logicalBusinessDate || rec.clockInTime
                                  )
                                  return dt.toLocaleDateString('en-IN', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                    weekday: 'short',
                                  })
                                } catch (e) {
                                  return rec.logicalBusinessDate
                                }
                              })()}
                            </td>

                            {/* Status */}
                            <td style={{ padding: '12px 10px' }}>
                              <span
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '12px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  background:
                                    rec.status === 'PRESENT'
                                      ? '#c6f6d5'
                                      : rec.status === 'LATE'
                                      ? '#feebc8'
                                      : rec.status === 'HALF_DAY'
                                      ? '#e9d8fd'
                                      : rec.status === 'ABSENT'
                                      ? '#fed7d7'
                                      : '#edf2f7',
                                  color:
                                    rec.status === 'PRESENT'
                                      ? '#22543d'
                                      : rec.status === 'LATE'
                                      ? '#9c4221'
                                      : rec.status === 'HALF_DAY'
                                      ? '#553c9a'
                                      : rec.status === 'ABSENT'
                                      ? '#9b2c2c'
                                      : '#4a5568',
                                }}
                              >
                                {rec.status}
                              </span>
                            </td>

                            {/* Check-In */}
                            <td style={{ padding: '12px 10px' }}>
                              <div
                                style={{
                                  fontWeight: '600',
                                  color: '#2d3748',
                                }}
                              >
                                {formatPunchTime(rec.clockInTime)}
                              </div>
                              <div
                                style={{
                                  fontSize: '11px',
                                  color: '#718096',
                                  marginTop: '2px',
                                  maxWidth: '220px',
                                }}
                              >
                                {rec.clockInLocation?.address ? (
                                  <span>
                                    ðŸ“ {rec.clockInLocation.address}
                                  </span>
                                ) : rec.clockInLocation?.latitude ? (
                                  <a
                                    href={`https://maps.google.com/?q=${rec.clockInLocation.latitude},${rec.clockInLocation.longitude}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{
                                      color: '#2b6cb0',
                                      textDecoration: 'none',
                                    }}
                                  >
                                    ðŸ“ {rec.clockInLocation.latitude.toFixed(4)}
                                    , {rec.clockInLocation.longitude.toFixed(4)}
                                  </a>
                                ) : (
                                  'â€”'
                                )}
                              </div>
                            </td>

                            {/* Check-Out */}
                            <td style={{ padding: '12px 10px' }}>
                              {isOpen ? (
                                <span
                                  style={{
                                    color: '#2b6cb0',
                                    fontWeight: '700',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                  }}
                                >
                                  <FaClock /> In Progress
                                </span>
                              ) : (
                                <>
                                  <div
                                    style={{
                                      fontWeight: '600',
                                      color: '#2d3748',
                                    }}
                                  >
                                    {formatPunchTime(rec.clockOutTime)}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: '11px',
                                      color: '#718096',
                                      marginTop: '2px',
                                      maxWidth: '220px',
                                    }}
                                  >
                                    {rec.clockOutLocation?.address ? (
                                      <span>
                                        ðŸ“ {rec.clockOutLocation.address}
                                      </span>
                                    ) : rec.clockOutLocation?.latitude ? (
                                      <a
                                        href={`https://maps.google.com/?q=${rec.clockOutLocation.latitude},${rec.clockOutLocation.longitude}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                          color: '#2b6cb0',
                                          textDecoration: 'none',
                                        }}
                                      >
                                        ðŸ“{' '}
                                        {rec.clockOutLocation.latitude.toFixed(
                                          4
                                        )}
                                        ,{' '}
                                        {rec.clockOutLocation.longitude.toFixed(
                                          4
                                        )}
                                      </a>
                                    ) : (
                                      'â€”'
                                    )}
                                  </div>
                                </>
                              )}
                            </td>

                            {/* Daily Worked Hours */}
                            <td style={{ padding: '12px 10px' }}>
                              <div
                                style={{
                                  fontWeight: '800',
                                  color: '#2b6cb0',
                                  fontSize: '14px',
                                }}
                              >
                                {formatWorkedDuration(effectiveWorkedMins)}
                              </div>
                              {isOpen && (
                                <span
                                  style={{
                                    fontSize: '11px',
                                    color: '#718096',
                                  }}
                                >
                                  (Live elapsed)
                                </span>
                              )}
                            </td>

                            {/* Policy Comparison */}
                            <td style={{ padding: '12px 10px' }}>
                              {rec.status === 'ABSENT' ? (
                                <span
                                  style={{
                                    color: '#e53e3e',
                                    fontWeight: '600',
                                  }}
                                >
                                  0 hrs (Absent)
                                </span>
                              ) : (
                                <div>
                                  <div
                                    style={{
                                      fontSize: '12px',
                                      color: '#4a5568',
                                    }}
                                  >
                                    Target:{' '}
                                    <strong>
                                      {(targetMins / 60).toFixed(1)}h
                                    </strong>
                                  </div>
                                  <div
                                    style={{
                                      fontSize: '12px',
                                      marginTop: '2px',
                                    }}
                                  >
                                    {diffMins >= 0 ? (
                                      <span
                                        style={{
                                          color: '#2f855a',
                                          fontWeight: '700',
                                        }}
                                      >
                                        â–² +{Math.floor(diffMins / 60)}h{' '}
                                        {diffMins % 60}m{' '}
                                        {diffMins > 0 ? 'OT' : 'Met'}
                                      </span>
                                    ) : (
                                      <span
                                        style={{
                                          color: '#c53030',
                                          fontWeight: '700',
                                        }}
                                      >
                                        â–¼ -{Math.floor(Math.abs(diffMins) / 60)}h{' '}
                                        {Math.abs(diffMins) % 60}m Short
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '14px 24px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                background: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => setSelectedTimesheetEmployee(null)}
                style={{
                  padding: '8px 20px',
                  background: '#2b6cb0',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Close Timesheet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/Trackers/PayrollTracker.js`
```js
import React, { useState, useEffect, useCallback } from 'react'
import api from '../api/v2Api'
import AsyncSelectDropdown from '../../../componet/AsyncSelectDropdown'
import {
  getUserRoleInfo,
  fetchCompaniesList,
  fetchBranchesDropdown,
  fetchSupervisorsDropdown,
  fetchSalesmenDropdown,
} from '../utils/scopeHelper'
import {
  FaMoneyCheckAlt,
  FaSearch,
  FaPlus,
  FaCheckCircle,
  FaTimes,
  FaSyncAlt,
  FaArrowRight,
  FaSlidersH,
  FaEye,
  FaFileInvoiceDollar,
  FaBuilding,
  FaCodeBranch,
  FaUserTie,
  FaUsers,
  FaUser,
} from 'react-icons/fa'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export default function PayrollTracker() {
  const currentDate = new Date()
  const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1)
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear())
  const [payrolls, setPayrolls] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  // Role info & scope
  const [roleInfo, setRoleInfo] = useState({ role: 0, companyId: null, branchId: null })
  const [companies, setCompanies] = useState([])

  // Top Bar Filter State
  const [filterCompanyId, setFilterCompanyId] = useState('')
  const [filterBranchId, setFilterBranchId] = useState('')
  const [filterBranchOption, setFilterBranchOption] = useState(null)

  // Generate Modal State
  const [showGenerateModal, setShowGenerateModal] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [modalCompanyId, setModalCompanyId] = useState('')
  const [modalBranchId, setModalBranchId] = useState('')
  const [modalBranchOption, setModalBranchOption] = useState(null)
  const [employeeType, setEmployeeType] = useState('salesman') // 'salesman' | 'supervisor'
  const [selectedSupervisorOption, setSelectedSupervisorOption] = useState(null)
  const [selectedSupervisorOptions, setSelectedSupervisorOptions] = useState([])
  const [selectedSalesmenOptions, setSelectedSalesmenOptions] = useState([])

  // Override Modal State
  const [overrideModal, setOverrideModal] = useState(false)
  const [selectedPayroll, setSelectedPayroll] = useState(null)
  const [overrideData, setOverrideData] = useState({
    manualBonus: 0,
    manualDeduction: 0,
    reason: '',
    version: 1,
  })
  const [savingOverride, setSavingOverride] = useState(false)

  // Details Modal State
  const [viewDetails, setViewDetails] = useState(null)

  useEffect(() => {
    const info = getUserRoleInfo()
    setRoleInfo(info)

    if (info.role === 1) {
      fetchCompaniesList().then((data) => setCompanies(data || []))
    } else if (info.role === 2) {
      setFilterCompanyId(info.companyId || '')
    } else if (info.role === 3) {
      setFilterCompanyId(info.companyId || '')
      setFilterBranchId(info.branchId || '')
    }
  }, [])

  const fetchPayrolls = async () => {
    setLoading(true)
    try {
      const params = {
        month: selectedMonth,
        year: selectedYear,
      }
      if (statusFilter && statusFilter !== 'ALL') params.status = statusFilter
      if (filterCompanyId && filterCompanyId !== 'All') params.companyId = filterCompanyId
      if (filterBranchId && filterBranchId !== 'All') params.branchId = filterBranchId

      const res = await api.get('/payroll-tracker', { params })
      const data = Array.isArray(res.data) ? res.data : res.data?.data || []
      setPayrolls(data)
    } catch (err) {
      console.error('Failed to fetch payroll trackers:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchPayrolls()
  }, [selectedMonth, selectedYear, statusFilter, filterCompanyId, filterBranchId])

  // Dropdown option loaders
  const loadFilterBranchOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? filterCompanyId : roleInfo.companyId
      return await fetchBranchesDropdown({
        page,
        limit,
        search,
        companyId: compId || undefined,
      })
    },
    [roleInfo.role, roleInfo.companyId, filterCompanyId],
  )

  const loadModalBranchOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId
      if (roleInfo.role === 1 && !compId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchBranchesDropdown({
        page,
        limit,
        search,
        companyId: compId,
      })
    },
    [roleInfo.role, roleInfo.companyId, modalCompanyId],
  )

  const loadModalSupervisorOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId
      const bId = roleInfo.role === 3 ? roleInfo.branchId : modalBranchId
      if (roleInfo.role === 1 && (!compId || !bId)) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (roleInfo.role === 2 && !bId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      return await fetchSupervisorsDropdown({
        page,
        limit,
        search,
        companyId: compId,
        branchId: bId,
      })
    },
    [roleInfo.role, roleInfo.companyId, roleInfo.branchId, modalCompanyId, modalBranchId],
  )

  const loadModalSalesmenOptions = useCallback(
    async ({ search, page, limit }) => {
      const compId = roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId
      const bId = roleInfo.role === 3 ? roleInfo.branchId : modalBranchId
      const supId = selectedSupervisorOption?.value

      if (roleInfo.role === 1 && (!compId || !bId)) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (roleInfo.role === 2 && !bId) {
        return { data: [], total: 0, totalPages: 1 }
      }
      if (!supId) {
        return { data: [], total: 0, totalPages: 1 }
      }

      return await fetchSalesmenDropdown({
        page,
        limit,
        search,
        companyId: compId,
        branchId: bId,
        supervisorId: supId,
      })
    },
    [
      roleInfo.role,
      roleInfo.companyId,
      roleInfo.branchId,
      modalCompanyId,
      modalBranchId,
      selectedSupervisorOption,
    ],
  )

  const openGenerateModal = () => {
    setModalCompanyId(roleInfo.role === 1 ? '' : roleInfo.companyId || '')
    setModalBranchId(roleInfo.role === 3 ? roleInfo.branchId || '' : '')
    setModalBranchOption(null)
    setEmployeeType('salesman')
    setSelectedSupervisorOption(null)
    setSelectedSupervisorOptions([])
    setSelectedSalesmenOptions([])
    setShowGenerateModal(true)
  }

  const handleGenerate = async (e) => {
    e.preventDefault()

    if (roleInfo.role === 1 && !modalCompanyId) {
      alert('Please select a company')
      return
    }
    if ((roleInfo.role === 1 || roleInfo.role === 2) && !modalBranchId) {
      alert('Please select a branch')
      return
    }

    let targetIds = []
    if (employeeType === 'supervisor') {
      targetIds = selectedSupervisorOptions.map((o) => o.value)
    } else {
      targetIds = selectedSalesmenOptions.map((o) => o.value)
    }

    if (targetIds.length === 0) {
      alert(
        employeeType === 'supervisor'
          ? 'Please select at least one supervisor'
          : 'Please select at least one salesman',
      )
      return
    }

    setGenerating(true)
    try {
      const res = await api.post('/payroll-tracker/generate', {
        userIds: targetIds,
        month: selectedMonth,
        year: selectedYear,
      })
      const count = res.data?.count || targetIds.length
      alert(`Payroll generated successfully for ${count} employee(s)!`)
      setShowGenerateModal(false)
      fetchPayrolls()
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to generate payroll'
      alert(msg)
    } finally {
      setGenerating(false)
    }
  }

  const handleApprove = async (id, currentStatus) => {
    let confirmMsg = ''
    if (currentStatus === 'DRAFT') {
      confirmMsg = 'Submit this payroll calculation for management review & approval?'
    } else if (currentStatus === 'PENDING_APPROVAL') {
      confirmMsg =
        'Approve this employeeâ€™s payroll?\n\nOnce approved, the net pay and deduction breakdown will be finalized for salary disbursement.'
    } else if (currentStatus === 'APPROVED') {
      confirmMsg = 'Mark this salary as Disbursed (Paid to employee)?'
    } else {
      return
    }

    if (!window.confirm(confirmMsg)) return
    try {
      await api.put(`/payroll-tracker/${id}/approve`)
      fetchPayrolls()
    } catch (err) {
      alert(err.response?.data?.message || 'Approval transition failed')
    }
  }

  const handleSaveOverride = async (e) => {
    e.preventDefault()
    if (!overrideData.reason.trim()) {
      alert('Audit reason is required for manual overrides')
      return
    }
    setSavingOverride(true)
    try {
      await api.put(`/payroll-tracker/${selectedPayroll._id}`, {
        manualBonus: parseFloat(overrideData.manualBonus || 0) * 100,
        manualDeduction: parseFloat(overrideData.manualDeduction || 0) * 100,
        reason: overrideData.reason,
        version: overrideData.version,
      })
      alert('Payroll override saved successfully')
      setOverrideModal(false)
      fetchPayrolls()
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save override')
    } finally {
      setSavingOverride(false)
    }
  }

  const filtered = payrolls.filter((pr) => {
    const term = search.toLowerCase()
    const matchesSearch =
      pr.userId?.toString().toLowerCase().includes(term) ||
      pr.employeeName?.toString().toLowerCase().includes(term)
    return matchesSearch
  })

  const formatINR = (amount) => {
    return 'â‚¹' + Math.round(amount || 0).toLocaleString('en-IN')
  }

  const totalNetPay = filtered.reduce((acc, p) => acc + (p.netPay || 0), 0)
  const pendingApprovalCount = filtered.filter((p) => p.status === 'PENDING_APPROVAL').length
  const totalDeductions = filtered.reduce((acc, p) => acc + (p.totalDeductions || 0), 0)

  return (
    <div
      style={{
        padding: '24px',
        fontFamily: 'Inter, -apple-system, sans-serif',
        maxWidth: '1440px',
        margin: '0 auto',
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '20px',
        }}
      >
        <div>
          <h1
            style={{
              fontSize: '24px',
              fontWeight: '800',
              color: '#1a202c',
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <FaMoneyCheckAlt style={{ color: '#2b6cb0' }} /> Monthly Payroll Tracker
          </h1>
          <p style={{ margin: '4px 0 0 0', color: '#718096', fontSize: '14px' }}>
            Multi-tier gross-to-net computation, statutory proration, and compliance disbursements.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Month selector */}
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
            style={{
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e0',
              fontSize: '14px',
              background: '#fff',
            }}
          >
            {MONTH_NAMES.map((name, i) => (
              <option key={i + 1} value={i + 1}>
                {name}
              </option>
            ))}
          </select>

          {/* Year selector */}
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
            style={{
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e0',
              fontSize: '14px',
              background: '#fff',
            }}
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          {/* Status selector */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e0',
              fontSize: '14px',
              background: '#fff',
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PENDING_APPROVAL">Pending Approval</option>
            <option value="APPROVED">Approved</option>
            <option value="DISBURSED">Disbursed</option>
          </select>

          <button
            onClick={fetchPayrolls}
            style={{
              padding: '9px 14px',
              background: '#f7fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              cursor: 'pointer',
              color: '#4a5568',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: '600',
            }}
          >
            <FaSyncAlt /> Refresh
          </button>

          <button
            onClick={openGenerateModal}
            style={{
              padding: '10px 18px',
              background: 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
            }}
          >
            <FaPlus /> Generate Payroll
          </button>
        </div>
      </div>

      {/* Role-based Scoping Filter Bar */}
      <div
        style={{
          background: '#fff',
          padding: '14px 18px',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        {/* Search Input */}
        <div style={{ position: 'relative', width: '280px' }}>
          <FaSearch
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#a0aec0',
            }}
          />
          <input
            type="text"
            placeholder="Search employee or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px 8px 36px',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              fontSize: '13px',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {/* Role == 1: Company Filter */}
        {roleInfo.role === 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                fontSize: '13px',
                fontWeight: '600',
                color: '#4a5568',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <FaBuilding style={{ color: '#4a5568' }} /> Company:
            </span>
            <select
              value={filterCompanyId}
              onChange={(e) => {
                setFilterCompanyId(e.target.value)
                setFilterBranchId('')
                setFilterBranchOption(null)
              }}
              style={{
                padding: '7px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e0',
                fontSize: '13px',
                background: '#fff',
              }}
            >
              <option value="">All Companies</option>
              {companies.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.companyName || c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Role == 1 or Role == 2: Branch Filter */}
        {(roleInfo.role === 1 || roleInfo.role === 2) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '240px' }}>
            <span
              style={{
                fontSize: '13px',
                fontWeight: '600',
                color: '#4a5568',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <FaCodeBranch style={{ color: '#4a5568' }} /> Branch:
            </span>
            <div style={{ flex: 1, minWidth: '180px' }}>
              <AsyncSelectDropdown
                placeholder="All Branches"
                value={filterBranchOption}
                onChange={(opt) => {
                  setFilterBranchOption(opt)
                  setFilterBranchId(opt ? opt.value : '')
                }}
                loadOptions={loadFilterBranchOptions}
                dependencies={[roleInfo.role === 1 ? filterCompanyId : roleInfo.companyId]}
                isClearable={true}
              />
            </div>
          </div>
        )}

        {/* Active scope indicator */}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px' }}>
          <span
            style={{
              fontSize: '12px',
              background: '#ebf8ff',
              color: '#2b6cb0',
              padding: '4px 10px',
              borderRadius: '12px',
              fontWeight: '600',
            }}
          >
            Scope:{' '}
            {roleInfo.role === 1
              ? 'Superadmin'
              : roleInfo.role === 2
                ? 'Company'
                : roleInfo.role === 3
                  ? 'Branch'
                  : 'Staff'}
          </span>
        </div>
      </div>

      {/* Metric Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div
          style={{
            background: '#fff',
            padding: '18px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
          }}
        >
          <div style={{ color: '#718096', fontSize: '13px', fontWeight: '600' }}>
            TOTAL NET DISBURSABLE
          </div>
          <div style={{ fontSize: '24px', fontWeight: '800', color: '#2b6cb0', marginTop: '6px' }}>
            {formatINR(totalNetPay)}
          </div>
          <div style={{ fontSize: '12px', color: '#a0aec0', marginTop: '4px' }}>
            Across {filtered.length} employees
          </div>
        </div>

        <div
          style={{
            background: '#fff',
            padding: '18px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
          }}
        >
          <div style={{ color: '#718096', fontSize: '13px', fontWeight: '600' }}>
            TOTAL STATUTORY DEDUCTIONS
          </div>
          <div style={{ fontSize: '24px', fontWeight: '800', color: '#e53e3e', marginTop: '6px' }}>
            {formatINR(totalDeductions)}
          </div>
          <div style={{ fontSize: '12px', color: '#a0aec0', marginTop: '4px' }}>
            PF, ESI, P-Tax & Penalties
          </div>
        </div>

        <div
          style={{
            background: '#fff',
            padding: '18px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
          }}
        >
          <div style={{ color: '#718096', fontSize: '13px', fontWeight: '600' }}>
            PENDING ADVANCEMENT
          </div>
          <div style={{ fontSize: '24px', fontWeight: '800', color: '#dd6b20', marginTop: '6px' }}>
            {pendingApprovalCount}
          </div>
          <div style={{ fontSize: '12px', color: '#a0aec0', marginTop: '4px' }}>
            Awaiting executive approval
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div
        style={{
          background: '#fff',
          borderRadius: '16px',
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          boxShadow: '0 4px 12px rgba(0,0,0,0.02)',
        }}
      >
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#718096' }}>
            <FaSyncAlt
              style={{
                animation: 'spin 1s linear infinite',
                fontSize: '24px',
                marginBottom: '10px',
              }}
            />
            <p>Loading payroll records...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#718096' }}>
            <FaFileInvoiceDollar
              style={{ fontSize: '48px', color: '#cbd5e0', marginBottom: '16px' }}
            />
            <h3
              style={{ fontSize: '18px', fontWeight: '700', color: '#2d3748', margin: '0 0 8px 0' }}
            >
              No Payroll Records for {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
            </h3>
            <p style={{ fontSize: '14px', margin: '0 0 16px 0' }}>
              Use the &quot;Generate Payroll&quot; button to run payroll calculations for employees.
            </p>
            <button
              onClick={openGenerateModal}
              style={{
                padding: '8px 18px',
                background: '#2b6cb0',
                color: '#fff',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              Generate Payroll Now
            </button>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                fontSize: '14px',
              }}
            >
              <thead style={{ whiteSpace: 'nowrap' }}>
                <tr
                  style={{
                    background: '#f8fafc',
                    borderBottom: '1px solid #edf2f7',
                    color: '#4a5568',
                    fontWeight: '600',
                  }}
                >
                  <th style={{ padding: '16px' }}>Employee</th>
                  <th style={{ padding: '16px' }}>Role</th>
                  <th style={{ padding: '16px' }}>Annual CTC</th>
                  <th style={{ padding: '16px' }}>Present Days</th>
                  <th style={{ padding: '16px' }}>Per Day</th>
                  <th style={{ padding: '16px' }}>Earned So Far</th>
                  <th style={{ padding: '16px' }}>Deductions</th>
                  <th style={{ padding: '16px' }}>Net Pay</th>
                  <th style={{ padding: '16px' }}>Status</th>
                  <th style={{ padding: '16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody style={{ whiteSpace: 'nowrap' }}>
                {filtered.map((pr) => {
                  const isApproved = pr.status === 'APPROVED' || pr.status === 'DISBURSED'
                  return (
                    <tr key={pr._id} style={{ borderBottom: '1px solid #edf2f7' }}>
                      <td style={{ padding: '16px', fontWeight: '700', color: '#1a202c' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <FaUser style={{ color: '#718096' }} />
                          <div>
                            <div>{pr.employeeName}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '16px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: '12px',
                            fontSize: '11px',
                            fontWeight: '600',
                            background: pr.userType === 'supervisor' ? '#e9d8fd' : '#e2e8f0',
                            color: pr.userType === 'supervisor' ? '#553c9a' : '#4a5568',
                            textTransform: 'capitalize',
                          }}
                        >
                          {pr.userType || 'Salesman'}
                        </span>
                      </td>
                      <td style={{ padding: '16px', color: '#4a5568' }}>
                        â‚¹{(pr.baseSalaryCTC || 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ padding: '16px', color: '#2b6cb0', fontWeight: '600' }}>
                        {pr.presentDays || 0} Days
                      </td>
                      <td style={{ padding: '16px', color: '#718096' }}>
                        {formatINR(pr.perDayIncome || 0)}
                      </td>
                      <td style={{ padding: '16px', color: '#38a169', fontWeight: '700' }}>
                        <div style={{ fontSize: '14px' }}>
                          {formatINR(pr.currentEarnedSalary || 0)}
                        </div>
                        <div style={{ fontSize: '11px', color: '#a0aec0', fontWeight: '400' }}>
                          Gross: {formatINR(pr.totalEarnings || 0)}
                        </div>
                      </td>
                      <td style={{ padding: '16px', color: '#e53e3e', fontWeight: '700' }}>
                        {formatINR(pr.totalDeductions)}
                      </td>
                      <td style={{ padding: '16px', color: '#2b6cb0', fontWeight: '800' }}>
                        {formatINR(pr.netPay)}
                      </td>
                      <td style={{ padding: '16px' }}>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: '16px',
                            fontSize: '11px',
                            fontWeight: '700',
                            background:
                              pr.status === 'APPROVED' || pr.status === 'DISBURSED'
                                ? '#c6f6d5'
                                : pr.status === 'PENDING_APPROVAL'
                                  ? '#feebc8'
                                  : '#edf2f7',
                            color:
                              pr.status === 'APPROVED' || pr.status === 'DISBURSED'
                                ? '#22543d'
                                : pr.status === 'PENDING_APPROVAL'
                                  ? '#9c4221'
                                  : '#4a5568',
                          }}
                        >
                          {pr.status}
                        </span>
                      </td>
                      <td style={{ padding: '16px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => setViewDetails(pr)}
                            style={{
                              padding: '6px 10px',
                              background: '#edf2f7',
                              border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontSize: '12px',
                            }}
                          >
                            <FaEye /> Breakdown
                          </button>
                          {/* Manual Override is allowed before approval */}
                          {['DRAFT', 'PENDING_APPROVAL'].includes(pr.status) && (
                            <button
                              onClick={() => {
                                setSelectedPayroll(pr)
                                setOverrideData({
                                  manualBonus: (pr.manualBonus || 0) / 100,
                                  manualDeduction: (pr.manualDeduction || 0) / 100,
                                  reason: '',
                                  version: pr.version,
                                })
                                setOverrideModal(true)
                              }}
                              style={{
                                padding: '6px 10px',
                                background: '#ebf8ff',
                                border: '1px solid #bee3f8',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                color: '#2b6cb0',
                                fontSize: '12px',
                              }}
                              title="Add manual bonuses or deductions with audit trail"
                            >
                              <FaSlidersH /> Override
                            </button>
                          )}

                          {/* Lifecycle Approval Actions */}
                          {pr.status === 'DRAFT' && (
                            <button
                              onClick={() => handleApprove(pr._id, pr.status)}
                              style={{
                                padding: '6px 12px',
                                background: '#2b6cb0',
                                color: '#fff',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: '600',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Submit this payroll draft for approval"
                            >
                              Submit for Review <FaArrowRight />
                            </button>
                          )}

                          {pr.status === 'PENDING_APPROVAL' && (
                            <button
                              onClick={() => handleApprove(pr._id, pr.status)}
                              style={{
                                padding: '6px 12px',
                                background: '#2f855a',
                                color: '#fff',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: '600',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Approve this payroll calculation for payout"
                            >
                              <FaCheckCircle /> Approve Payroll
                            </button>
                          )}

                          {pr.status === 'APPROVED' && (
                            <button
                              onClick={() => handleApprove(pr._id, pr.status)}
                              style={{
                                padding: '6px 12px',
                                background: '#6b46c1',
                                color: '#fff',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: '600',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Confirm and mark salary as disbursed"
                            >
                              <FaCheckCircle /> Mark Disbursed
                            </button>
                          )}

                          {pr.status === 'DISBURSED' && (
                            <span
                              style={{
                                padding: '6px 10px',
                                background: '#c6f6d5',
                                color: '#22543d',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: '700',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Salary has been disbursed to the employee"
                            >
                              <FaCheckCircle /> Paid / Disbursed
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role-Based Generate Modal */}
      {showGenerateModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '560px',
              width: '100%',
              padding: '24px',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '18px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#1a202c' }}>
                  Generate Employee Payroll
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#718096' }}>
                  Target Month:{' '}
                  <strong>
                    {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
                  </strong>
                </p>
              </div>
              <button
                onClick={() => setShowGenerateModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '18px',
                  cursor: 'pointer',
                  color: '#a0aec0',
                }}
              >
                <FaTimes />
              </button>
            </div>

            <form
              onSubmit={handleGenerate}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              {/* Step 1: Company selection (Role == 1 only) */}
              {roleInfo.role === 1 && (
                <div>
                  <label
                    style={{
                      fontSize: '13px',
                      fontWeight: '600',
                      color: '#2d3748',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginBottom: '6px',
                    }}
                  >
                    <FaBuilding style={{ color: '#2b6cb0' }} /> Select Company *
                  </label>
                  <select
                    required
                    value={modalCompanyId}
                    onChange={(e) => {
                      setModalCompanyId(e.target.value)
                      setModalBranchId('')
                      setModalBranchOption(null)
                      setSelectedSupervisorOption(null)
                      setSelectedSupervisorOptions([])
                      setSelectedSalesmenOptions([])
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e0',
                      fontSize: '14px',
                      background: '#fff',
                    }}
                  >
                    <option value="">-- Choose Company --</option>
                    {companies.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.companyName || c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Step 2: Branch Selection (Role == 1 & Role == 2) */}
              {(roleInfo.role === 1 || roleInfo.role === 2) && (
                <div>
                  <label
                    style={{
                      fontSize: '13px',
                      fontWeight: '600',
                      color: '#2d3748',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginBottom: '6px',
                    }}
                  >
                    <FaCodeBranch style={{ color: '#2b6cb0' }} /> Select Branch *
                  </label>
                  <AsyncSelectDropdown
                    placeholder={
                      roleInfo.role === 1 && !modalCompanyId
                        ? 'Select company first...'
                        : 'Search and select branch...'
                    }
                    value={modalBranchOption}
                    onChange={(opt) => {
                      setModalBranchOption(opt)
                      setModalBranchId(opt ? opt.value : '')
                      setSelectedSupervisorOption(null)
                      setSelectedSupervisorOptions([])
                      setSelectedSalesmenOptions([])
                    }}
                    loadOptions={loadModalBranchOptions}
                    dependencies={[roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId]}
                    isDisabled={roleInfo.role === 1 && !modalCompanyId}
                  />
                </div>
              )}

              {/* Step 3: Employee Type Selection */}
              <div>
                <label
                  style={{
                    fontSize: '13px',
                    fontWeight: '600',
                    color: '#2d3748',
                    marginBottom: '8px',
                    display: 'block',
                  }}
                >
                  Employee Type *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setEmployeeType('salesman')
                      setSelectedSupervisorOptions([])
                      setSelectedSalesmenOptions([])
                    }}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border:
                        employeeType === 'salesman' ? '2px solid #2b6cb0' : '1px solid #e2e8f0',
                      background: employeeType === 'salesman' ? '#ebf8ff' : '#fff',
                      color: employeeType === 'salesman' ? '#2b6cb0' : '#4a5568',
                      fontWeight: '600',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <FaUsers /> Salesman
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmployeeType('supervisor')
                      setSelectedSupervisorOption(null)
                      setSelectedSalesmenOptions([])
                    }}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border:
                        employeeType === 'supervisor' ? '2px solid #2b6cb0' : '1px solid #e2e8f0',
                      background: employeeType === 'supervisor' ? '#ebf8ff' : '#fff',
                      color: employeeType === 'supervisor' ? '#2b6cb0' : '#4a5568',
                      fontWeight: '600',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <FaUserTie /> Supervisor
                  </button>
                </div>
              </div>

              {/* Step 4A: If Supervisor -> Multi-select Supervisors */}
              {employeeType === 'supervisor' && (
                <div>
                  <label
                    style={{
                      fontSize: '13px',
                      fontWeight: '600',
                      color: '#2d3748',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginBottom: '6px',
                    }}
                  >
                    <FaUserTie style={{ color: '#2b6cb0' }} /> Select Supervisor(s) (Multi-Select) *
                  </label>
                  <AsyncSelectDropdown
                    isMulti={true}
                    hasSelectAll={true}
                    placeholder="Search & select supervisors..."
                    value={selectedSupervisorOptions}
                    onChange={(opts) => setSelectedSupervisorOptions(opts || [])}
                    loadOptions={loadModalSupervisorOptions}
                    dependencies={[
                      roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId,
                      roleInfo.role === 3 ? roleInfo.branchId : modalBranchId,
                    ]}
                    isDisabled={
                      (roleInfo.role === 1 && (!modalCompanyId || !modalBranchId)) ||
                      (roleInfo.role === 2 && !modalBranchId)
                    }
                  />
                  <div style={{ marginTop: '4px', fontSize: '12px', color: '#718096' }}>
                    {selectedSupervisorOptions.length} supervisor(s) selected
                  </div>
                </div>
              )}

              {/* Step 4B: If Salesman -> Step 1 Select Supervisor, Step 2 Multi-select Salesmen */}
              {employeeType === 'salesman' && (
                <>
                  <div>
                    <label
                      style={{
                        fontSize: '13px',
                        fontWeight: '600',
                        color: '#2d3748',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        marginBottom: '6px',
                      }}
                    >
                      <FaUserTie style={{ color: '#2b6cb0' }} /> 1. Select Supervisor *
                    </label>
                    <AsyncSelectDropdown
                      placeholder="Select a supervisor first..."
                      value={selectedSupervisorOption}
                      onChange={(opt) => {
                        setSelectedSupervisorOption(opt)
                        setSelectedSalesmenOptions([])
                      }}
                      loadOptions={loadModalSupervisorOptions}
                      dependencies={[
                        roleInfo.role === 1 ? modalCompanyId : roleInfo.companyId,
                        roleInfo.role === 3 ? roleInfo.branchId : modalBranchId,
                      ]}
                      isDisabled={
                        (roleInfo.role === 1 && (!modalCompanyId || !modalBranchId)) ||
                        (roleInfo.role === 2 && !modalBranchId)
                      }
                    />
                  </div>

                  <div>
                    <label
                      style={{
                        fontSize: '13px',
                        fontWeight: '600',
                        color: '#2d3748',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        marginBottom: '6px',
                      }}
                    >
                      <FaUsers style={{ color: '#2b6cb0' }} /> 2. Select Salesman / Salesmen
                      (Multi-Select) *
                    </label>
                    <AsyncSelectDropdown
                      isMulti={true}
                      hasSelectAll={true}
                      placeholder={
                        !selectedSupervisorOption
                          ? 'Select supervisor above to load salesmen...'
                          : 'Search and select salesmen...'
                      }
                      value={selectedSalesmenOptions}
                      onChange={(opts) => setSelectedSalesmenOptions(opts || [])}
                      loadOptions={loadModalSalesmenOptions}
                      dependencies={[selectedSupervisorOption?.value]}
                      isDisabled={!selectedSupervisorOption}
                    />
                    <div style={{ marginTop: '4px', fontSize: '12px', color: '#718096' }}>
                      {selectedSalesmenOptions.length} salesman / salesmen selected
                    </div>
                  </div>
                </>
              )}

              <div
                style={{
                  background: '#f7fafc',
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid #edf2f7',
                  fontSize: '12px',
                  color: '#4a5568',
                }}
              >
                <strong>Note:</strong> Attendance tracks for the selected employee(s) must be
                calculated first (DRAFT attendance records will be automatically finalized during
                payroll run).
              </div>

              {/* Action Buttons */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '10px',
                  marginTop: '8px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(false)}
                  style={{
                    padding: '8px 16px',
                    background: '#edf2f7',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: '600',
                    color: '#4a5568',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  style={{
                    padding: '8px 22px',
                    background: generating
                      ? '#a0aec0'
                      : 'linear-gradient(to right, rgb(216, 116, 22) 40%, rgb(50, 42, 111) 60%)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: generating ? 'not-allowed' : 'pointer',
                    fontWeight: '600',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {generating ? (
                    <>
                      <FaSyncAlt style={{ animation: 'spin 1s linear infinite' }} /> Processing...
                    </>
                  ) : (
                    'Generate Payroll'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Override Modal */}
      {overrideModal && selectedPayroll && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '440px',
              width: '100%',
              padding: '24px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>
                Manual Payroll Override
              </h3>
              <button
                onClick={() => setOverrideModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <form
              onSubmit={handleSaveOverride}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div>
                <label style={{ fontSize: '12px', fontWeight: '600', color: '#4a5568' }}>
                  Manual Bonus (â‚¹)
                </label>
                <input
                  type="number"
                  step="any"
                  value={overrideData.manualBonus}
                  onChange={(e) =>
                    setOverrideData({ ...overrideData, manualBonus: e.target.value })
                  }
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e0',
                    fontSize: '13px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: '600', color: '#4a5568' }}>
                  Manual Deduction (â‚¹)
                </label>
                <input
                  type="number"
                  step="any"
                  value={overrideData.manualDeduction}
                  onChange={(e) =>
                    setOverrideData({ ...overrideData, manualDeduction: e.target.value })
                  }
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e0',
                    fontSize: '13px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: '600', color: '#c53030' }}>
                  Mandatory Audit Reason *
                </label>
                <textarea
                  required
                  placeholder="Provide detailed justification..."
                  value={overrideData.reason}
                  onChange={(e) => setOverrideData({ ...overrideData, reason: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e0',
                    fontSize: '13px',
                    boxSizing: 'border-box',
                    height: '70px',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setOverrideModal(false)}
                  style={{
                    padding: '8px 16px',
                    background: '#edf2f7',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOverride}
                  style={{
                    padding: '8px 20px',
                    background: '#3182ce',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: '600',
                  }}
                >
                  {savingOverride ? 'Saving...' : 'Save Override'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {viewDetails && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '550px',
              width: '100%',
              padding: '24px',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>
                Payroll Calculation Breakdown
              </h3>
              <button
                onClick={() => setViewDetails(null)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}
              >
                <FaTimes />
              </button>
            </div>

            <div
              style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '14px' }}
            >
              <div>
                <strong>Employee:</strong> {viewDetails.employeeName || viewDetails.userId}
              </div>
              <div>
                <strong>Month:</strong> {MONTH_NAMES[viewDetails.month - 1]} {viewDetails.year}
              </div>
              <div>
                <strong>Base CTC Applied:</strong> {formatINR(viewDetails.baseSalaryCTC)}
              </div>
              <div>
                <strong>Monthly Salary:</strong> {formatINR((viewDetails.baseSalaryCTC || 0) / 12)}
              </div>
              <div>
                <strong>Per Day Income:</strong> {formatINR(viewDetails.perDayIncome)}
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid #edf2f7',
                }}
              >
                <h4 style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#2d3748' }}>
                  Earnings
                </h4>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Basic Pay:</span> <strong>{formatINR(viewDetails.basicPay)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>HRA:</span> <strong>{formatINR(viewDetails.hra)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Special Allowance:</span>{' '}
                  <strong>{formatINR(viewDetails.specialAllowance)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Conveyance & Medical:</span>{' '}
                  <strong>
                    {formatINR(
                      (viewDetails.conveyanceAllowance || 0) + (viewDetails.medicalAllowance || 0),
                    )}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Overtime Pay:</span> <strong>{formatINR(viewDetails.overtimePay)}</strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: '6px',
                    borderTop: '1px solid #e2e8f0',
                    paddingTop: '6px',
                    color: '#2f855a',
                  }}
                >
                  <span>Total Earnings:</span>{' '}
                  <strong>{formatINR(viewDetails.totalEarnings)}</strong>
                </div>
              </div>

              <div
                style={{
                  background: '#fffaf0',
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid #feebc8',
                }}
              >
                <h4 style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#c05621' }}>
                  Deductions & Penalties
                </h4>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>PF Employee:</span>{' '}
                  <strong>{formatINR(viewDetails.pfEmployeeDeduction)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>ESI Employee:</span>{' '}
                  <strong>{formatINR(viewDetails.esiEmployeeDeduction || 0)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Late Arrival Penalty:</span>{' '}
                  <strong>{formatINR(viewDetails.lateArrivalDeduction || 0)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Half Day Penalty:</span>{' '}
                  <strong>{formatINR(viewDetails.halfDayDeduction || 0)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Absent Day Deductions:</span>{' '}
                  <strong>{formatINR(viewDetails.absentDeduction || 0)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>LWP Deductions:</span>{' '}
                  <strong>{formatINR(viewDetails.lwpDeduction || 0)}</strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: '6px',
                    borderTop: '1px solid #feebc8',
                    paddingTop: '6px',
                    color: '#c53030',
                  }}
                >
                  <span>Total Deductions:</span>{' '}
                  <strong>{formatINR(viewDetails.totalDeductions)}</strong>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '16px',
                  fontWeight: '800',
                  padding: '10px 0',
                }}
              >
                <span>Net Pay:</span>{' '}
                <span style={{ color: '#2b6cb0' }}>{formatINR(viewDetails.netPay)}</span>
              </div>
            </div>

            <div style={{ marginTop: '20px', textAlign: 'right' }}>
              <button
                onClick={() => setViewDetails(null)}
                style={{
                  padding: '8px 18px',
                  background: '#3182ce',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

```

#### `D:/RocketSales/Rocketsales-Tracker-TESTING Server BRANCH/src/views/base/HRMS_V2/utils/scopeHelper.js`
```js
import Cookies from 'js-cookie'
import jwt_decode from 'jwt-decode'
import axios from 'axios'

export const getUserRoleInfo = () => {
  const token = Cookies.get('token') || localStorage.getItem('token')
  if (!token) {
    return { role: 0, companyId: null, branchId: null, token: null }
  }

  try {
    const decoded = jwt_decode(token)
    let roleNum = 0
    const rawRole = decoded.role

    if (
      rawRole === 1 ||
      rawRole === '1' ||
      rawRole === 'superadmin' ||
      rawRole === 'spradmin' ||
      rawRole === 'admin'
    ) {
      roleNum = 1
    } else if (rawRole === 2 || rawRole === '2' || rawRole === 'company') {
      roleNum = 2
    } else if (rawRole === 3 || rawRole === '3' || rawRole === 'branch') {
      roleNum = 3
    } else if (rawRole === 4 || rawRole === '4' || rawRole === 'supervisor') {
      roleNum = 4
    } else if (rawRole === 5 || rawRole === '5' || rawRole === 'salesman') {
      roleNum = 5
    }

    const companyId =
      decoded.companyId?._id ||
      decoded.companyId ||
      (roleNum === 2 ? decoded.id : null)

    const branchId =
      decoded.branchId?._id ||
      decoded.branchId ||
      (roleNum === 3 ? decoded.id : null)

    return {
      role: roleNum,
      rawRole,
      companyId: companyId ? String(companyId) : null,
      branchId: branchId ? String(branchId) : null,
      id: decoded.id ? String(decoded.id) : null,
      username: decoded.username || '',
      token,
    }
  } catch (err) {
    console.error('Failed to parse token in getUserRoleInfo:', err)
    return { role: 0, companyId: null, branchId: null, token }
  }
}

const getBaseServerUrl = () => {
  const envUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:7000'
  return envUrl.endsWith('/') ? envUrl.slice(0, -1) : envUrl
}

export const fetchCompaniesList = async () => {
  const { token } = getUserRoleInfo()
  const serverUrl = getBaseServerUrl()

  try {
    const res = await axios.get(`${serverUrl}/api/company`, {
      headers: { Authorization: `Bearer ${token}` },
    })

    const raw = Array.isArray(res.data) ? res.data : (res.data?.data || res.data?.companies || [])
    return raw.map((c) => ({
      _id: String(c._id),
      companyName: c.companyName || c.name || 'Unnamed Company',
    }))
  } catch (err) {
    console.error('fetchCompaniesList error:', err)
    return []
  }
}

export const fetchBranchesList = async (companyId = null) => {
  const { token, role, companyId: userCompanyId } = getUserRoleInfo()
  const serverUrl = getBaseServerUrl()
  const targetCompanyId = companyId || (role === 2 ? userCompanyId : null)

  try {
    const dropdownUrl = targetCompanyId
      ? `${serverUrl}/api/branch/dropdown?limit=1000&companyId=${targetCompanyId}`
      : `${serverUrl}/api/branch/dropdown?limit=1000`

    const res = await axios.get(dropdownUrl, {
      headers: { Authorization: `Bearer ${token}` },
    })

    let branches = Array.isArray(res.data)
      ? res.data
      : (res.data?.data || res.data?.Branches || [])

    if (branches.length === 0 && targetCompanyId) {
      // Fallback: query /api/branch
      try {
        const fallbackRes = await axios.get(`${serverUrl}/api/branch`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        const allBranches = fallbackRes.data?.Branches || fallbackRes.data?.data || []
        branches = allBranches.filter((b) => {
          const bComp = b.companyId?._id || b.companyId
          return String(bComp) === String(targetCompanyId)
        })
      } catch (fbErr) {
        console.warn('Fallback branch query failed:', fbErr)
      }
    }

    return branches.map((b) => ({
      _id: String(b._id),
      branchName: b.branchName || b.name || 'Unnamed Branch',
      companyId: b.companyId?._id || b.companyId,
    }))
  } catch (err) {
    console.error('fetchBranchesList error:', err)
    return []
  }
}

export const fetchBranchesDropdown = async ({
  page = 1,
  limit = 20,
  search = '',
  companyId = null,
} = {}) => {
  const { token, role, companyId: userCompanyId } = getUserRoleInfo()
  const serverUrl = getBaseServerUrl()
  const targetCompanyId = companyId || (role === 2 ? userCompanyId : null)

  try {
    const params = new URLSearchParams()
    params.append('page', String(page))
    params.append('limit', String(limit))
    if (search && search.trim()) params.append('search', search.trim())
    if (targetCompanyId) params.append('companyId', String(targetCompanyId))

    const res = await axios.get(`${serverUrl}/api/branch/dropdown?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    })

    const rawList = res.data?.data || []
    const total = res.data?.total ?? res.data?.pagination?.total ?? rawList.length
    const totalPages =
      res.data?.totalPages ??
      res.data?.pagination?.totalPages ??
      Math.max(1, Math.ceil(total / limit))

    return {
      data: rawList.map((b) => ({
        _id: String(b._id),
        value: String(b._id),
        branchName: b.branchName || b.name || 'Unnamed Branch',
        label: b.branchName || b.name || 'Unnamed Branch',
      })),
      total,
      totalPages,
      page,
      limit,
    }
  } catch (err) {
    console.error('fetchBranchesDropdown error:', err)
    return { data: [], total: 0, totalPages: 1, page: 1, limit }
  }
}

export const fetchSupervisorsDropdown = async ({
  page = 1,
  limit = 20,
  search = '',
  companyId = null,
  branchId = null,
  employeeSectorId = null,
} = {}) => {
  const { token, role, companyId: userCompanyId, branchId: userBranchId } = getUserRoleInfo()
  const serverUrl = getBaseServerUrl()
  const targetCompanyId = companyId || (role === 2 ? userCompanyId : null)
  const targetBranchId = branchId || (role === 3 ? userBranchId : null)

  try {
    const params = new URLSearchParams()
    params.append('page', String(page))
    params.append('limit', String(limit))
    if (search && search.trim()) params.append('search', search.trim())
    if (targetCompanyId) params.append('companyId', String(targetCompanyId))
    if (targetBranchId) params.append('branchId', String(targetBranchId))
    if (employeeSectorId && employeeSectorId !== 'ALL') {
      params.append('employeeSectorId', String(employeeSectorId))
    }

    const res = await axios.get(`${serverUrl}/api/supervisor/dropdown?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    })

    const rawList = res.data?.data || []
    const total = res.data?.total ?? res.data?.pagination?.total ?? rawList.length
    const totalPages =
      res.data?.totalPages ??
      res.data?.pagination?.totalPages ??
      Math.max(1, Math.ceil(total / limit))

    return {
      data: rawList.map((s) => ({
        _id: String(s._id),
        value: String(s._id),
        supervisorName: s.supervisorName || s.name || s.username || 'Unnamed Supervisor',
        label: s.supervisorName || s.name || s.username || 'Unnamed Supervisor',
      })),
      total,
      totalPages,
      page,
      limit,
    }
  } catch (err) {
    console.error('fetchSupervisorsDropdown error:', err)
    return { data: [], total: 0, totalPages: 1, page: 1, limit }
  }
}

export const fetchSalesmenDropdown = async ({
  page = 1,
  limit = 20,
  search = '',
  companyId = null,
  branchId = null,
  supervisorId = null,
  employeeSectorId = null,
} = {}) => {
  const { token, role, companyId: userCompanyId, branchId: userBranchId } = getUserRoleInfo()
  const serverUrl = getBaseServerUrl()
  const targetCompanyId = companyId || (role === 2 ? userCompanyId : null)
  const targetBranchId = branchId || (role === 3 ? userBranchId : null)

  try {
    const params = new URLSearchParams()
    params.append('page', String(page))
    params.append('limit', String(limit))
    if (search && search.trim()) params.append('search', search.trim())
    if (targetCompanyId) params.append('companyId', String(targetCompanyId))
    if (targetBranchId) params.append('branchId', String(targetBranchId))
    if (supervisorId) params.append('supervisorId', String(supervisorId))
    if (employeeSectorId && employeeSectorId !== 'ALL') {
      params.append('employeeSectorId', String(employeeSectorId))
    }

    const res = await axios.get(`${serverUrl}/api/salesman/dropdown?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    })

    const rawList = res.data?.data || []
    const total = res.data?.total ?? res.data?.pagination?.total ?? rawList.length
    const totalPages =
      res.data?.totalPages ??
      res.data?.pagination?.totalPages ??
      Math.max(1, Math.ceil(total / limit))

    return {
      data: rawList.map((m) => ({
        _id: String(m._id),
        value: String(m._id),
        salesmanName: m.salesmanName || m.name || m.username || 'Unnamed Salesman',
        label: `${m.salesmanName || m.name || m.username || 'Salesman'}${m.username ? ` (@${m.username})` : ''}`,
      })),
      total,
      totalPages,
      page,
      limit,
    }
  } catch (err) {
    console.error('fetchSalesmenDropdown error:', err)
    return { data: [], total: 0, totalPages: 1, page: 1, limit }
  }
}


```


