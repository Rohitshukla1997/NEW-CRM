# Payroll System & Attendance Track Connection — Full Working & Code Guide

> **Scope**: Complete technical breakdown of how **Payroll** connects to **Attendance Track** across both **V1 (`PayrollTrack` ↔ `AttendanceTrack`)** and **HRMS V2 (`PayrollTrackV2` ↔ `MonthlyAttendanceTrackV2`)**, with exact formulas, status lifecycles, and working code.

---

## 1. High-Level Connection: How Payroll Depends on Attendance Track

In both V1 and V2, **Payroll never reads raw daily check-in/check-out punches directly**. Instead, daily attendance punches update a monthly summary document (**Attendance Track**), and the **Payroll Engine** reads that monthly summary to compute earnings, deductions, and net payout:

```text
Daily Attendance Punches / Leaves / Cron
   │
   ├── (V1) Attendence + LeaveRequest ──▶ AttendanceTrack (month, year)
   │                                         │
   │                                         ▼
   │                                      PayrollTrack (V1)
   │                                      - Reads totalPresentDays, totalWeekOffs,
   │                                        totalAbsentDays, totalHalfDays,
   │                                        totalLateIns, allowedLateInCount,
   │                                        leaveWithoutPay
   │
   └── (V2) DailyAttendanceV2 ──────────▶ MonthlyAttendanceTrackV2 (month, year)
                                             │  [DRAFT -> FINALIZED -> LOCKED]
                                             ▼
                                          PayrollTrackV2 (V2, stored in paise)
                                          - Reads payableDays, effectiveWorkingDays,
                                            penalizedLateDays, totalOvertimeMinutes,
                                            attendancePolicySnapshot
```

---

## 2. V1 Payroll ↔ `AttendanceTrack` Connection & Code

### 2.1 Files & Endpoints
- **Models**: `models/payrollTrack.js` (`PayrollTrack`), `models/SupervisorPayroll.js`, `models/AttendanceTrack.js` (`AttendanceTrack`), `models/SalaryStructurePolicy.js`.
- **Controllers / Helpers**:
  - `controllers/payrollTrackController.js` (`createPayrollTrack`, `recalculatePayrollTrack`, `updatePayrollTrackBySalesmanId`, `getSalesmenWithoutPayrollTrack`)
  - `utils/autoPayrollCreatorHelper.js` (`autoCreatePayrollTrack`)
- **Routes (`routes/payrollTrackRoutes.js`)**:
  - `GET /api/eligible` — Lists `Salesman` where `isPayrollTrackCreated: false`.
  - `POST /api/payrollTrack` — Initializes first manual payroll entry for an employee.
  - `POST /api/payrollTrackTillNow` — Recalculates live `salaryTillNow` & deductions from current `AttendanceTrack`.
  - `PUT /api/payrollTrack/:id` / `GET /api/with-payroll-track/` / `GET /api/payrollTrack/:salesmanId`.
- **Frontend (`src/views/base/PayrolePolicy/PayrollTracker/`)**:
  - `PayrollTrack.jsx` — Lists active payrolls (`GET /api/with-payroll-track`) and eligible employees (`GET /api/eligible`), creates/edits via `POST/PUT /api/payrollTrack`.
  - `SalesmanPayroll.jsx` — Calls `POST /api/payrollTrackTillNow` and renders `CurrentSalaryReciptPdf.js`.
  - `SalesmanMonth.jsx` — Calls `GET /api/payrollTrack/:salesmanId?monthYear=YYYY-MM` and exports `SalarySlipPDF.js`.

### 2.2 The 3 Connection Points Between V1 Attendance & V1 Payroll
1. **Daily Punch Auto-Creation (`attendenceController.js` → `autoCreatePayrollTrack`)**:
   - Whenever attendance is marked (`postAttendance` or `PostByAdmin`), `attendenceController.js` updates `AttendanceTrack` for `(employeeId, month, year)`, then calls `autoCreatePayrollTrack({ companyId, branchId, employeeType, employeeId })`.
   - `autoCreatePayrollTrack` checks if the employee had a prior manual `PayrollTrack` (if yes, clones `bankDetails` and `grossSalary` into a new `PayrollTrack` for the new month using the current month's `AttendanceTrack` and active `SalaryStructurePolicy`).
2. **Manual Payroll Initialization (`POST /api/payrollTrack`)**:
   - Reads `AttendanceTrack` for `(employeeId, month, year)` and active `SalaryStructurePolicy`, computes statutory + attendance deductions, saves `PayrollTrack`, and sets `isPayrollTrackCreated = true`.
3. **Live Till-Now Recalculation (`POST /api/payrollTrackTillNow`)**:
   - Re-reads `AttendanceTrack` for `(employeeId, month, year)` and recomputes `salaryTillNow` and `salaryYouWillRecive` on demand when opening `SalesmanPayroll.jsx`.

### 2.3 Exact V1 Calculation Code (`payrollTrackController.js` & `autoPayrollCreatorHelper.js`)

```js
// 1. Working Days & Base Daily Rate
const totalWorkingDays = 30;
const perDaySalary = grossSalary / totalWorkingDays;
const allowance =
  (salaryPolicy?.specialAllowance || 0) +
  (salaryPolicy?.medicalAllowance || 0) +
  (salaryPolicy?.conveyanceAllowance || 0);

// 2. Statutory Deductions (PF, ESI, TDS, PT, Other)
const pfEmployeeContribution = finalPfApplicable
  ? ((salaryPolicy?.pfEmployeePercentage || 0) / 100) * grossSalary // (basicPay in autoPayrollCreatorHelper)
  : 0;

const esiEmployeeContribution =
  salaryPolicy?.esiEnabled && salaryPolicy?.esiEmployeePercentage
    ? (salaryPolicy.esiEmployeePercentage / 100) * grossSalary
    : 0;

// Progressive TDS on annualized grossSalary * 12 using incomeTaxSlabs (old/new regime) / 12
const professionalTax = salaryPolicy?.professionalTaxMonthly || 0;
const otherDeductions = (salaryPolicy?.otherDeductions || []).reduce((acc, d) => {
  if (d.type === "fixed") return acc + (d.value || 0);
  if (d.type === "percentage") return acc + (grossSalary * (d.value || 0)) / 100;
  return acc;
}, 0);

const StatutoryDeductions =
  pfEmployeeContribution +
  esiEmployeeContribution +
  tdsDeduction +
  professionalTax +
  otherDeductions;

const netSalary = grossSalary - StatutoryDeductions;
const netPayPerDay = netSalary / totalWorkingDays;

// 3. AttendanceTrack-Driven Deductions
const extraLateIns = Math.max(
  (attendanceTrack.totalLateIns || 0) - (attendanceTrack.allowedLateInCount || 0),
  0
);
const lateArrivalDeductionAmount =
  extraLateIns * (((salaryPolicy?.lateArrivalDeductionAmount || 0) / 100) * netPayPerDay);

const halfDayDeductionAmount =
  (attendanceTrack.totalHalfDays || 0) *
  (((salaryPolicy?.halfDayDeductionAmount || 0) / 100) * netPayPerDay);

const absentDeduction = (attendanceTrack.totalAbsentDays || 0) * netPayPerDay;
const leaveWithoutPayDeduction = (attendanceTrack.leaveWithoutPay || 0) * netPayPerDay;

// 4. Final Totals
const totalEarnings = grossSalary + bonusAmount + incentiveAmount;
const totalDeductions =
  lateArrivalDeductionAmount +
  halfDayDeductionAmount +
  absentDeduction +
  leaveWithoutPayDeduction +
  StatutoryDeductions;

const salaryYouWillRecive = totalEarnings - totalDeductions;
const salaryTillNow =
  ((attendanceTrack.totalPresentDays || 0) + (attendanceTrack.totalWeekOffs || 0)) * netPayPerDay -
  (halfDayDeductionAmount + lateArrivalDeductionAmount);
```

---

## 3. HRMS V2 Payroll ↔ `MonthlyAttendanceTrackV2` Connection & Code

### 3.1 Files & Endpoints
- **Models**: `models/v2/PayrollTrackV2.js`, `models/v2/MonthlyAttendanceTrackV2.js`, `models/v2/EmployeeProfileV2.js`, `models/v2/SalaryStructurePolicyV2.js`, `models/v2/AuditLog.js`.
- **Controllers**: `controllers/v2/attendanceTrackerController.js`, `controllers/v2/payrollTrackerController.js`.
- **Routes**:
  - `POST /api/v2/attendance-tracker/generate`, `PUT /api/v2/attendance-tracker/:id/approve`
  - `POST /api/v2/payroll-tracker/generate`, `GET /api/v2/payroll-tracker`, `PUT /api/v2/payroll-tracker/:id` (`optimisticLockGuard`), `PUT /api/v2/payroll-tracker/:id/approve` (`optimisticLockGuard`).
- **Frontend**: `src/views/base/HRMS_V2/Trackers/AttendanceTracker.js` & `PayrollTracker.js`.

### 3.2 How V2 Connects `MonthlyAttendanceTrackV2` to `PayrollTrackV2`
1. **Hard Prerequisite**: `calculatePayrollForUser` (`controllers/v2/payrollTrackerController.js`) queries `MonthlyAttendanceTrackV2.findOne({ userId, month, year })`. If missing, it throws `"Monthly attendance track not found. Please generate attendance tracker first."`
2. **Auto-Finalization**: If `attendanceTrack.status === "DRAFT"`, generating payroll automatically promotes `attendanceTrack.status` to `"FINALIZED"` and saves it.
3. **Pro-Rata Payable Days Scaling (Prevents Double Deduction)**:
   - Computes `payableDays = totalPresentDays + paidLeaves (withinQuota) + totalHolidays + (totalHalfDays * 0.5)`.
   - Computes `effectiveWorkingDays = Math.max(1, totalCalendarDays - totalWeeklyOffs)`.
   - Scales `segmentCTC = Math.round(seg.baseSalaryCTC * (payableDays / effectiveWorkingDays))` across each `EmployeeProfileV2.salaryHistory[]` segment overlapping `(month, year)`.
   - Because `totalEarnings` is already scaled by `payableDays / effectiveWorkingDays`, `absentDeduction`, `lwpDeduction`, and `halfDayDeduction` are **not** subtracted a second time from `netPay` (they are stored for display/audit only); only `pfDeduction + esiDeduction + pTax + tds + lateDeduction` are subtracted in `totalDeductions`.
4. **Late Penalty Resolution**:
   - Reads `attendanceTrack.attendancePolicySnapshot?.lateArrivalPolicy` first (`HALF_DAY_DEDUCTION` = `0.5`, `FULL_DAY_DEDUCTION` = `1.0`, `PERCENTAGE_DEDUCTION` = `penaltyPercentage / 100`) × `penalizedLateDays`; falls back to `SalaryStructurePolicyV2.lateArrivalDeductionPercentage`.
5. **Overtime Pay**:
   - `hourlyRate = (basicPay / totalWorkingDays) / 8` (or `standardDailyRate / 8` for `FLAT_RATE`).
   - `overtimePay = hourlyRate * policy.overtimeRateMultiplier * (attendanceTrack.totalOvertimeMinutes / 60)`.
6. **Approval, Optimistic Locking & Overrides**:
   - Recalculation is blocked if `payroll.status !== "DRAFT"`.
   - Status state machine: `DRAFT` → `PENDING_APPROVAL` → `APPROVED` → `DISBURSED`.
   - Manual overrides (bonuses/deductions) require `version` (checked by `optimisticLockGuard`, returning `409` on conflict) and a mandatory `reason` logged to `AuditLog`.

### 3.3 Exact V2 Calculation Code (`controllers/v2/payrollTrackerController.js`)

```js
// 1. Prerequisite & Auto-Finalize Attendance Track
let attendanceTrack = await MonthlyAttendanceTrackV2.findOne({ userId, month, year });
if (!attendanceTrack) {
  throw new Error("Monthly attendance track not found. Please generate attendance tracker first.");
}
if (attendanceTrack.status === "DRAFT") {
  attendanceTrack.status = "FINALIZED";
  await attendanceTrack.save();
}

// 2. Payable Days & Proportion Scaling
let paidLeaves = 0;
if (Array.isArray(attendanceTrack.leavesTaken)) {
  paidLeaves = attendanceTrack.leavesTaken
    .filter((l) => l.withinQuota)
    .reduce((sum, l) => sum + l.count, 0);
}
const presentDays = attendanceTrack.totalPresentDays || 0;
const payableDays =
  presentDays +
  paidLeaves +
  (attendanceTrack.totalHolidays || 0) +
  (attendanceTrack.totalHalfDays || 0) * 0.5;

const effectiveWorkingDays = Math.max(
  1,
  (attendanceTrack.totalCalendarDays || 30) - (attendanceTrack.totalWeeklyOffs || 0)
);
const proportion = payableDays / effectiveWorkingDays;
const segmentCTC = Math.round(seg.baseSalaryCTC * proportion);

// 3. Earnings Breakdown (CTC_BREAKDOWN)
basicPay = Math.round((segmentCTC * (policy.basicPercentageOfCTC / 100)) / 12);
hra = Math.round(basicPay * (policy.hraPercentageOfBasic / 100));
special = Math.round(policy.specialAllowanceAmount * proportion);
conveyance = Math.round(policy.conveyanceAllowance * proportion);
medical = Math.round(policy.medicalAllowance * proportion);

const expectedGross = Math.round(segmentCTC / 12);
let currentGross = basicPay + hra + special + conveyance + medical;
if (currentGross < expectedGross) {
  special += expectedGross - currentGross;
  currentGross = expectedGross;
}

// 4. Statutory & Late Deductions
pfDeduction += Math.round(basicPay * (policy.pfEmployeePercentage / 100));
if (policy.esiEnabled) {
  esiDeduction += Math.round(totalGrossMonthly * (policy.esiEmployeePercentage / 100));
}
pTax += policy.professionalTaxMonthly || 0;

const standardDailyRate = (basicPay + hra) / (attendanceTrack.totalWorkingDays || 26);
lateDeduction += Math.round(
  standardDailyRate * computePenaltyMultiplier(policy, attendanceTrack)
);

// 5. Overtime & Final Net Pay (in Paise)
if (attendanceTrack.totalOvertimeMinutes > 0) {
  const hourlyRate = basicPay / (attendanceTrack.totalWorkingDays || 26) / 8;
  totalOvertimePay += Math.round(
    hourlyRate * policy.overtimeRateMultiplier * (attendanceTrack.totalOvertimeMinutes / 60)
  );
}

const totalEarnings = totalGrossMonthly + totalOvertimePay;
const totalDeductions = pfDeduction + esiDeduction + pTax + tds + lateDeduction;
const netPay = Math.max(0, totalEarnings - totalDeductions);
```

---

## 4. V1 vs V2 Quick Comparison

| Aspect | V1 (`PayrollTrack`) | HRMS V2 (`PayrollTrackV2`) |
| :--- | :--- | :--- |
| **Attendance Source** | `AttendanceTrack` | `MonthlyAttendanceTrackV2` |
| **Working Days Basis** | Fixed `30` days (`grossSalary / 30`) | Dynamic `totalCalendarDays - totalWeeklyOffs` & `totalWorkingDays` |
| **Monetary Units** | Rupees (floating point) | **Paise** (integers) |
| **Unpaid Days Handling** | Subtracts `absentDeduction`, `halfDayDeduction`, `LWP` from full gross | Pro-rates earnings by `payableDays / effectiveWorkingDays` (no double deduction) |
| **Mid-Month Salary/Shift Change** | Single active `SalaryStructurePolicy` | Iterates `EmployeeProfileV2.salaryHistory[]` segments |
| **Overtime** | Not supported | Supported (`overtimeRateMultiplier` × `totalOvertimeMinutes`) |
| **Approval & Audit** | Direct CRUD + `payrollTrackTillNow` | `DRAFT → PENDING_APPROVAL → APPROVED → DISBURSED` + `AuditLog` + `version` lock |
