# Manual Attendance & Attendance Section — Complete Working Plan & Code Guide

> **Purpose**: A concise, implementation-ready working plan with exact backend controller code, database schema, routes, and frontend React component logic for **Manual Attendance** and **Attendance Management**, designed for porting into another project.

---

## 1. End-to-End Architecture & Data Flow

```text
+-----------------------------------------------------------------------------+
|                         FRONTEND (React + CoreUI + MUI)                     |
|                                                                             |
|  1. Manual.js (/manual-attendance)                                          |
|     - GET /api/manualattendence -> Lists unmarked Salesmen & Supervisors    |
|     - Mark Absent  -> POST /api/attendence (status: "Absent")               |
|     - Mark Present -> SweetAlert2:                                          |
|         * Without Selfie -> POST /api/attendence (status: "Present")        |
|         * With Selfie    -> Opens PhotoAttendance.jsx (react-webcam + GPS)  |
|                             -> POST /api/attendance_by_admin                |
|                                                                             |
|  2. Attendance1.js (/Attendance1)                                           |
|     - GET /api/attendence -> Paginated, role & date-filtered attendance     |
|     - MapTiler Geocoding  -> Converts startLat/Long & endLat/Long           |
|     - Status Toggle       -> PUT /api/attendence/:id (Present <-> Absent)   |
+--------------------------------------+--------------------------------------+
                                       | Bearer JWT (req.user = { id, role })
                                       v
+-----------------------------------------------------------------------------+
|                      BACKEND (Node.js + Express + Mongoose)                 |
|                                                                             |
|  routes/attendenceRoute.js -> controllers/attendenceController.js           |
|   - IST ("Asia/Kolkata") day window: startOf("day") .. endOf("day")         |
|   - Validates duplicate attendance for today                                |
|   - Checks CompanyCalendar (working day vs holiday/week-off -> "Pending")   |
|   - Checks AttendancePolicy (late-in, half-day, absent thresholds)          |
|   - Updates/Creates AttendanceTrack (monthly counters)                      |
|   - Triggers FCM Push Notifications & autoCreatePayrollTrack                |
|   - Cron (59 23 * * * IST): markAbsentSalesmen()                            |
+-----------------------------------------------------------------------------+
```

---

## 2. Database Schema (`models/Attendence.js`)

```js
const mongoose = require("mongoose");
const { db1 } = require("../config/db");

const attendenceSchema = new mongoose.Schema({
  profileImgUrl: { type: String }, // Base64 or URL of selfie
  attendenceStatus: {
    type: String,
    enum: [
      "Absent", "Present", "Pending", "Rejected", "Week-Off",
      "Casual Leave", "Earned Leave", "Sick Leave",
      "Paternity Leave", "Maternity Leave", "Compensatory Off", "Leave without pay",
    ],
  },
  latitude: { type: Number },
  longitude: { type: Number },
  salesmanId: { type: mongoose.Schema.Types.ObjectId, ref: "Salesman" },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company" },
  branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch" },
  supervisorId: { type: mongoose.Schema.Types.ObjectId, ref: "Supervisor" },
  checkOutTime: { type: Date },
  startLat: { type: Number },
  startLong: { type: Number },
  endLat: { type: Number },
  endLong: { type: Number },
  isLateIn: { type: Boolean, default: false },
  isHalfDay: { type: Boolean, default: false },
  attendance_by_admin: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

module.exports = db1.model("Attendence", attendenceSchema);
```

---

## 3. Backend Routes & Cron (`routes/attendenceRoute.js`)

All routes are mounted under `/api` and protected by `authenticate` (sets `req.user = { id, role, companyId, branchId, supervisorId }`):

| Method | Path | Controller | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/attendence` | `postAttendance` | Mark attendance (mobile or admin without selfie) |
| `POST` | `/api/attendance_by_admin` | `PostByAdmin` | Admin manual attendance with webcam selfie |
| `GET` | `/api/attendence` | `getAttendance` | Paginated, filtered attendance list (IST) |
| `PUT` | `/api/attendence/:id` | `updateAttendance` | Toggle/update status & sync `AttendanceTrack` |
| `PUT` | `/api/updatecheckouttime/:id` | `updateCheckOutTime` | Record check-out time & end coordinates |
| `GET` | `/api/manualattendence` | `getForManualAttendance` | Get unmarked Salesmen + Supervisors for today |
| `GET` | `/api/manual/attendence` | `GetForManualAttendance` | Paginated/searchable unmarked Salesmen only |
| `GET` | `/api/attendence-by-id` | `getAttendanceMonthWiseBySalesmanId` | Monthly self-view percentages |

- **Auto-Absent Cron**: Runs at `59 23 * * *` (`Asia/Kolkata`) calling `markAbsentSalesmen()`.

---

## 4. Backend Controller Logic & Code (`controllers/attendenceController.js`)

### 4.1 Fetch Unmarked Employees for Manual Attendance (`getForManualAttendance`)
1. Computes today's IST window (`moment.tz("Asia/Kolkata").startOf("day")` to `endOf("day")`).
2. Loads `allSalesmen` and `allSupervisors` scoped by `req.user.role` (`superadmin`, `company`, `branch`, `supervisor`; `403` otherwise).
3. Queries today's `Attendence` records and collects `presentSalesmanIds` (`att.salesmanId`) and `presentSupervisorIds` (`att.supervisorId && !att.salesmanId`).
4. Filters out anyone already marked today and returns `{ absentSalesmen, absentSupervisors }`.

```js
const nowIST = moment.tz("Asia/Kolkata");
const startOfDayIST = nowIST.clone().startOf("day").toDate();
const endOfDayIST = nowIST.clone().endOf("day").toDate();

const todayAttendance = await Attendence.find({
  createdAt: { $gte: startOfDayIST, $lte: endOfDayIST },
});

const presentSalesmanIds = todayAttendance
  .filter((att) => att.salesmanId)
  .map((att) => att.salesmanId.toString());

const presentSupervisorIds = todayAttendance
  .filter((att) => att.supervisorId && !att.salesmanId)
  .map((att) => att.supervisorId.toString());

const absentSalesmen = allSalesmen.filter(
  (s) => !presentSalesmanIds.includes(s._id.toString())
);
const absentSupervisors = allSupervisors.filter(
  (sup) => !presentSupervisorIds.includes(sup._id.toString())
);
```

### 4.2 Mark Attendance (`postAttendance` — `POST /api/attendence`)
1. **Validation & Admin Bypass**:
   - Requires `(salesmanId || supervisorId) && attendenceStatus` (`400`).
   - `attendance_by_admin = true` if `role` is `superadmin|company|branch` or (`supervisor && salesmanId`).
   - If `!attendance_by_admin && !profileImgUrl && attendenceStatus === "Present"` → `400` (selfie required).
2. **Duplicate Check (IST)**:
   - Rejects with `400` if an `Attendence` record with `attendenceStatus: { $in: ["Present", "Absent"] }` already exists today in IST.
3. **Working Day & Policy Thresholds**:
   - Checks `CompanyCalendar`: if non-working day and `"Present"`, sets `finalStatus = "Pending"`.
   - Fetches `AttendancePolicy.findOne({ companyId, branchId })` (`400` if missing).
   - Evaluates `checkInIST` against `attpolicy.checkInTime`, `maxLateInMinutes`, `halfDayFrom`, and `halfDayTill` to set `isLateIn` / `isHalfDay` / `Absent`.
4. **Side Effects**:
   - Saves `Attendence`.
   - Sends non-blocking Firebase push notifications (`sendFirebaseNotification`).
   - Finds or creates monthly `AttendanceTrack` (`getMonthWorkingDays`) and increments `totalPresentDays`, `totalAbsentDays`, `totalLateIns` / `totalHalfDays`, or leave counters.
   - Calls `autoCreatePayrollTrack({ companyId, branchId, employeeType, employeeId })`.

### 4.3 Admin Selfie Attendance (`PostByAdmin` — `POST /api/attendance_by_admin`)
- Used by `PhotoAttendance.jsx`.
- Distinguishes supervisor vs salesman (`isSupervisorMode = !salesmanId && !!supervisorId`).
- Checks duplicate attendance today in IST (`400` if exists).
- Saves `Attendence({ profileImgUrl, salesmanId: isSupervisorMode ? undefined : salesmanId, attendenceStatus, startLat, startLong, companyId, branchId, supervisorId })`.
- Triggers Firebase notifications, updates/creates `AttendanceTrack`, and calls `autoCreatePayrollTrack`.

### 4.4 List & Filter Attendance (`getAttendance` — `GET /api/attendence`)
- Resolves IST date range from `filter` (`today`, `yesterday`, `thisWeek`, `lastWeek`, `thisMonth`, `preMonth`) or `fromDate`/`toDate`.
- Applies role-based `$match` (`companyId`, `branchId`, `supervisorId`, `salesmanId`), optional `attendenceStatus`, and `$or` regex `search` across employee/company/branch/supervisor names.
- Runs MongoDB `$lookup` aggregation with `$facet` pagination (`page`, `limit`) and formats timestamps in `Asia/Kolkata`.

### 4.5 Update Status (`updateAttendance` — `PUT /api/attendence/:id`)
- Finds `Attendence` by `id` (`400` if missing).
- If `oldStatus !== newStatus`:
  - Finds `AttendanceTrack` for `{ salesmanId, month, year }`.
  - Reverses old status counters (`totalLateIn`, `totalHalfDays`, `totalAbsentDays`).
  - Applies new status counters (`totalPresentDays` or `totalAbsentDays`), resets `isLateIn = false; isHalfDay = false`, saves `track` and `existingAttendance`.

### 4.6 Auto-Absent Cron (`markAbsentSalesmen`)
- Runs daily at `23:59 IST`.
- Checks `CompanyCalendar`:
  - Non-working companies → marks unmarked salesmen as `"Week-Off"`.
  - Working companies → checks `LeaveRequest` for today; if `"Approved"` or `"Approved for paid leave"`, marks with `leaveType` and increments leave counters in `AttendanceTrack`; otherwise marks `"Absent"` and increments `totalAbsentDays`.

---

## 5. Frontend Working & Key Code

### 5.1 Manual Attendance Page (`views/base/ManageAttend/ManualAttendance/Manual.js`)
1. **Load Unmarked List (`fetchData`)**:
   - Calls `GET /api/manualattendence` with Bearer token.
   - Normalizes `absentSalesmen` (`role: 'Salesman'`) and `absentSupervisors` (`role: 'Supervisor'`).
   - If `currentRole === 4` (Supervisor), displays only `salesmen` in the table; also checks if the logged-in supervisor is in `rawSupervisors` (`isCurrentUserAbsent`) to show a self-attendance card/button.
2. **Mark Absent (`handleMarkAbsent`)**:
   ```js
   const absentData = {
     companyId: item.companyId !== 'N/A' ? item.companyId : null,
     branchId: item.branchId !== 'N/A' ? item.branchId : null,
     attendenceStatus: 'Absent',
     salesmanId: item._id,
     supervisorId: item.role === 'Supervisor' ? item._id : (item.supervisorId !== 'N/A' ? item.supervisorId : null),
   };
   await axios.post(`${VITE_SERVER_URL}/api/attendence`, absentData, { headers });
   ```
3. **Mark Present (`handleMarkPresent`)**:
   - Checks `isSelfAttendance = item._id === decodedToken.id`.
   - If self-attendance → opens `<PhotoAttendance />` directly (selfie mandatory).
   - Otherwise → prompts `Swal.fire` ("With Selfie" vs "Without Selfie"):
     - **With Selfie**: sets `presentData` and opens `<PhotoAttendance />`.
     - **Without Selfie**: confirms and posts `presentPayload` to `POST /api/attendence`.
4. **Search, Role Filter & Export**: Client-side search across all fields + role filter (`All | Salesman | Supervisor`) + `ExcelExporter` (`Manual_data.xlsx`) & `PDFExporter` (`Manual_data_report.pdf`).

### 5.2 Webcam Selfie Modal (`components/manual-attendance-feature-component/PhotoAttendance.jsx`)
1. Checks camera permission via `navigator.mediaDevices.getUserMedia({ video: true })` and renders `<Webcam width={1280} height={720} facingMode="user" />`.
2. On **Capture**, `webcamRef.current.getScreenshot()` stores base64 JPEG in `capturedImage`.
3. On **Submit (`markAttendance`)**:
   - Gets GPS via `navigator.geolocation.getCurrentPosition(..., { timeout: 15000, enableHighAccuracy: true })`.
   - Reverse-geocodes via OpenStreetMap Nominatim (`nominatim.openstreetmap.org/reverse`).
   - Sends `POST /api/attendance_by_admin`:
     ```js
     const payload = {
       ...presentData,
       salesmanId: isSupervisor ? undefined : presentData.salesmanId,
       supervisorId: presentData.supervisorId !== 'N/A' ? presentData.supervisorId : undefined,
       startLat: locationData.latitude,
       startLong: locationData.longitude,
       profileImgUrl: capturedImage.includes(',') ? capturedImage.split(',')[1] : capturedImage,
     };
     await axios.post(`${VITE_SERVER_URL}/api/attendance_by_admin`, payload, { headers });
     ```
   - Calls `fetchData()` to remove the marked employee from the unmarked list and closes the modal.

### 5.3 Attendance List & Status Toggle (`views/base/ManageAttend/Attendance1/Attendance1.js`)
1. **Fetch & Filter (`fetchData`)**:
   - Builds query params (`page: pg + 1`, `limit`, `search`, `filter` or `fromDate`/`toDate`, `companyId`, `branchId`, `supervisorId`, comma-joined `salesmanId`).
   - Calls `GET /api/attendence`.
2. **Coordinate Geocoding (`fetchAddressesForData`)**:
   - Resolves `startLat/startLong` and `endLat/endLong` via MapTiler (`api.maptiler.com/geocoding/${lng},${lat}.json`) and formats `createdAt` / `checkOutTime`.
3. **Inline Status Toggle (`handleStatusClick`)**:
   - Opens a `react-hot-toast` confirmation (`duration: Infinity`).
   - On Confirm, calls `PUT /api/attendence/${item._id}` with `{ attendenceStatus: item.attendenceStatus === 'Absent' ? 'Present' : 'Absent' }` and updates `data` & `filteredData` in place.
4. **Pagination, Debounced Search & Export**:
   - 500ms debounced server search (`debouncedFetch`), MUI `TablePagination` (default `25` rows/page), `ExcelExporter` (`Attendance_data.xlsx`), and `PDFExporter` (`Attendance_report.pdf`).

---

## 6. Porting Checklist for a New Project

1. **Dependencies**:
   - Backend: `express`, `mongoose`, `moment-timezone`, `node-cron`, `jsonwebtoken` (plus optional `firebase-admin`).
   - Frontend: `axios`, `js-cookie`, `jwt-decode`, `react-webcam`, `sweetalert2`, `react-hot-toast`, `lodash.debounce`, `@mui/material`, `@coreui/react`, `xlsx`, `jspdf`, `jspdf-autotable`.
2. **Required Supporting Models**: `Attendence`, `AttendancePolicy`, `AttendanceTrack`, `CompanyCalendar`, `LeaveRequest`, `Salesman`, `Supervisor`, `Branch`, `Company`.
3. **Timezone Consistency**: Always use `moment.tz("Asia/Kolkata")` (or your target tenant timezone) for day boundaries (`startOf("day")` / `endOf("day")`) on both `getForManualAttendance`, `postAttendance`, `getAttendance`, and the `59 23` cron.
4. **Selfie Payload Size**: Ensure `express.json({ limit: '10mb' })` (or Multer file upload) is configured if sending base64 webcam images in `profileImgUrl`.
5. **Known Bug to Fix When Porting**: In `updateAttendance` (`attendenceController.js` line 1019), `track.totalLateIn` is decremented instead of `track.totalLateIns` (the schema field name in `AttendanceTrack.js`)—use `track.totalLateIns` in your new project.
