# Inventory & Commerce Suite — Full Working Documentation (L0–L7 Role Hierarchy Compatible)

> **Purpose**: Complete end-to-end technical specification, database schemas, backend API working code, and frontend React code for **all 13 Inventory & Commerce modules** from `_nav.js`, engineered to be **100% compatible with the L0–L7 Role Levels & Hierarchy (`hierarchyLevel` 0–7)**.

---

## 1. Role Level Mapping & L0–L7 Access Matrix

### 1.1 Legacy Role (1–5) → Enterprise Hierarchy (L0–L7) Mapping
To make RocketSales Inventory APIs and UI compatible with NovaCRM's `hierarchyLevel` (`0..7`), every user carries:
- `hierarchyLevel` (`0`..`7`, `8` for `EXTERNAL`)
- `hierarchyTier` (`SUPERADMIN`, `DIRECTOR`, `CEO`, `CSUITE`, `DEPARTMENT_HEAD`, `MANAGER`, `TEAM_LEAD`, `STAFF`)
- `orgUnitId` (Company/Branch/OrgUnit ID), `departmentId`, `managerId`, `createdById`

| Level | Tier | Legacy Equivalent | Inventory Scope & Authority |
| :---: | :--- | :--- | :--- |
| **L0** | `SUPERADMIN` | Role `1` (Superadmin) | Global platform root. Exclusive access to **Form Builder** & **Inventory Type**. Can view/manage all OrgUnits, policies, and audit logs. |
| **L1** | `DIRECTOR` | Role `1`/`2` (MD / Director) | Tenant-wide executive oversight across all OrgUnits/Branches. Full inventory, analytics, expenses, vendors, clients. |
| **L2** | `CEO` | Role `2` (Company Admin) | Company-wide scope across all OrgUnits/Branches under tenant. Full inventory, analytics, financial reports, vendors, billing, clients. |
| **L3** | `CSUITE` | Role `2`/`3` (COO/CFO/Branch Head) | OrgUnit / Branch-scoped (or multi-branch under their division). Can configure **Shopify Integration**, **Branch Expenses**, **Financial Reports**, **Product Sales Analytics**, Vendors, Billing. |
| **L4** | `DEPARTMENT_HEAD` | Role `3` (Branch/Dept Head) | OrgUnit / Department-scoped. Full **Product List**, **Product Billing**, **Defective Inventory**, **Product Type**, **Shopify Integration** (if branch head), **Vendor/Client** management. |
| **L5** | `MANAGER` | Role `4` (Supervisor/Manager) | Reporting-tree + Department scoped (`collectSubordinateIds`). Can manage **Product List**, **Product Billing**, **Defective Inventory**, **Product Type**, **Client Information**, **Vendor/Billing** (subject to policy). |
| **L6** | `TEAM_LEAD` | Role `4` (Team Lead) | Reporting-tree scoped (`subordinateUserIds`). Operational **Product Billing**, **Defective logging**, **Product List** view/stock updates, **Client Information** view/edit. |
| **L7** | `STAFF` | Role `5` (Salesman/Staff) | Self-service / assigned OrgUnit only. Can view **Product List**, **Product Type**, create **Product Billing** (sales orders/deliveries) and log **Defective** returns; cannot access Analytics, Expenses, Financial Reports, Vendors, or Form Builder. |

### 1.2 Module-by-Module L0–L7 Permission Matrix

| Module | Route | Permission Key (`permissions.inventory.*`) | Allowed `hierarchyLevel` | Maker-Checker / Policy Rules |
| :--- | :--- | :--- | :---: | :--- |
| **Form Builder** | `/CustomFormBuilder` | `formBuilder` | **L0** (optionally L1) | `L0` only by default |
| **Inventory Type** | `/InventoryType` | `inventoryType` | **L0** (optionally L1) | `L0` only by default |
| **Product List** | `/ProductList` | `productList` | **L0–L7** | L0–L2 all OrgUnits; L3–L6 OrgUnit/dept; L7 read + scan |
| **Product Billing** | `/ProductDetails` | `productDetails` | **L0–L7** | Maker-Checker on refunds/cancellations/installment approvals |
| **Defective Inventory** | `/defective-inventory` | `productList` (or `defectiveInventory`) | **L0–L7** | L7 can log; L0–L5 can resolve (`Repaired_Active`/`Scrapped`) with Maker-Checker |
| **Product Type** | `/ProductType` | `productTypes` | **L0–L7** | L0–L5 CRUD; L6–L7 read-only |
| **Shopify Integration** | `/shopify-integration` | `shopifyIntegration` | **L3–L4** (Branch/OrgUnit Head) | Scoped to actor's `orgUnitId` (`branchId`) |
| **Product Sales Analytics** | `/product-sales-analytics` | `productSalesAnalytics` | **L0–L4** | Scoped to tenant (`L0–L2`) or `orgUnitId` (`L3–L4`) |
| **Branch Expenses** | `/BranchExpenseManagement` | `branchExpenses` | **L0–L4** | Maker-Checker on expense payment approval |
| **Financial Reports** | `/FinancialReports` | `financialReports` | **L0–L4** | Read-only financial analytics |
| **Client Information** | `/client-information` | `clientInformation` | **L0–L6** | L0–L2 all; L3–L6 OrgUnit/subordinate tree |
| **Vendor Management** | `/vendor-management` | `vendorManagement` | **L0–L5** | Scoped to `orgUnitId` |
| **Purchase Orders / Billing** | `/vendor-billing` | `vendorBilling` | **L0–L5** | Maker-Checker on bill void & payment recording |

### 1.3 Core L0–L7 Guards (Backend Policy Engine)
1. **Explicit `DENY` Overrides `ALLOW`**: If a user or role has an explicit `DENY` policy for `inventory.<module>`, access is `403` even if `hierarchyLevel` would normally allow it.
2. **Scope Filter (`buildInventoryScope(user)`)**:
   - `L0–L2`: `{ companyId: user.companyId }` (or all if `L0` with optional query `companyId`/`orgUnitId`).
   - `L3–L4`: `{ companyId: user.companyId, branchId: user.orgUnitId }` (or `orgUnitId` in managed OrgUnits).
   - `L5–L6`: `{ companyId: user.companyId, branchId: user.orgUnitId, $or: [{ createdById: { $in: [user.id, ...subordinateIds] } }, { supervisorId: user.id }] }` (or branch-level read for catalog).
   - `L7`: `{ companyId: user.companyId, branchId: user.orgUnitId }` (read catalog; writes stamped with `createdById: user.id`).
3. **Maker-Checker Guard**: On sensitive financial actions (**Sales Return/Refund**, **Delivery Cancel**, **Defective Resolution with Repair Cost**, **Vendor Bill Void/Payment**, **Branch Expense Payment**):
   ```js
   if (String(record.createdById) === String(req.user.id)) {
     return res.status(403).json({
       success: false,
       message: "Maker-Checker violation: You cannot approve, void, refund, or pay a record you created.",
     });
   }
   ```

---

## 2. Frontend Navigation & Permission Gating (`_nav.js` — L0–L7 Compatible)

Drop-in replacement for the `INVENTORY ITEMS` block in `src/_nav.js` supporting **both** `hierarchyLevel` (`0..7`) and legacy `role` (`1..5`), plus `DENY` override handling:

```javascript
// Helper: normalize legacy role (1..5) or enterprise hierarchyLevel (0..7)
const getHierarchyLevel = (user) => {
  if (typeof user?.hierarchyLevel === 'number') return user.hierarchyLevel
  const legacyMap = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7 }
  return legacyMap[Number(user?.role)] ?? 7
}

// Helper: check explicit DENY > ALLOW
const isInvAllowed = (inv, key, fallback = true) => {
  if (!inv) return fallback
  if (inv[key] === false || inv?.deny?.[key] === true) return false
  return inv[key] === true
}

export const buildInventoryNavItems = (permissions, user, createNavItem) => {
  const level = getHierarchyLevel(user) // 0=SUPERADMIN .. 7=STAFF
  const inv = permissions?.inventory || null
  const hasPerms = Boolean(inv)
  const items = []

  const iconWrap = (IconComp) => (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <IconComp style={{ marginRight: '15px', fontSize: '25px' }} />
    </div>
  )

  // L0 (Superadmin) & L1 (Director): Schema & Type Configuration
  if (level <= 1) {
    items.push(
      createNavItem('Form Builder', '/CustomFormBuilder', iconWrap(CiViewList), isInvAllowed(inv, 'formBuilder', !hasPerms)),
      createNavItem('Inventory Type', '/InventoryType', iconWrap(MdOutlineInventory), isInvAllowed(inv, 'inventoryType', !hasPerms)),
    )
  }

  // L0–L7: Core Catalog, Billing, Defectives, Product Types
  items.push(
    createNavItem('Product List', '/ProductList', iconWrap(MdOutlineLocalMall), isInvAllowed(inv, 'productList', !hasPerms)),
    createNavItem('Product Billing', '/ProductDetails', iconWrap(TbCashRegister), isInvAllowed(inv, 'productDetails', !hasPerms)),
    createNavItem('Defective Inventory', '/defective-inventory', iconWrap(MdOutlineInventory), isInvAllowed(inv, 'productList', !hasPerms)),
    createNavItem('Product Type', '/ProductType', iconWrap(LucideLayoutList), isInvAllowed(inv, 'productTypes', !hasPerms)),
  )

  // L3–L4 (C-Suite / Branch-Dept Head): Shopify Integration
  if (level === 3 || level === 4) {
    items.push(
      createNavItem('Shopify Integration', '/shopify-integration', iconWrap(LuShoppingCart), isInvAllowed(inv, 'shopifyIntegration', !hasPerms)),
    )
  }

  // L0–L4 (Executive & Branch/Dept Head): Sales Analytics, Expenses, Financial Reports
  if (level <= 4) {
    items.push(
      createNavItem('Product Sales Analytics', '/product-sales-analytics', iconWrap(LuChartNoAxesCombined), isInvAllowed(inv, 'productSalesAnalytics', !hasPerms)),
      createNavItem('Branch Expenses', '/BranchExpenseManagement', iconWrap(PiWalletDuotone), isInvAllowed(inv, 'branchExpenses', !hasPerms)),
      createNavItem('Financial Reports', '/FinancialReports', iconWrap(LuChartNoAxesCombined), isInvAllowed(inv, 'financialReports', !hasPerms)),
    )
  }

  // L0–L6: Client Information; L0–L5: Vendors & Purchase Billing
  if (level <= 6) {
    items.push(
      createNavItem('Client Information', '/client-information', iconWrap(FaUsers), isInvAllowed(inv, 'clientInformation', !hasPerms)),
    )
  }
  if (level <= 5) {
    items.push(
      createNavItem('Vendor Management', '/vendor-management', iconWrap(FaUserTie), isInvAllowed(inv, 'vendorManagement', !hasPerms)),
      createNavItem('Purchase Orders / Billing', '/vendor-billing', iconWrap(FileText), isInvAllowed(inv, 'vendorBilling', !hasPerms)),
    )
  }

  return items
}
```

---

## 3. Shared Backend L0–L7 Middleware & Scope Helper Code

```javascript
// middleware/inventoryScope.js
const collectSubordinateIds = async (User, managerId) => {
  const visited = new Set();
  const queue = [String(managerId)];
  while (queue.length > 0) {
    const current = queue.shift();
    const directReports = await User.find({ managerId: current }).select("_id").lean();
    for (const u of directReports) {
      const uid = String(u._id);
      if (!visited.has(uid)) {
        visited.add(uid);
        queue.push(uid);
      }
    }
  }
  return Array.from(visited);
};

exports.requireLevel = (maxLevel) => (req, res, next) => {
  const level = req.user?.hierarchyLevel ?? 7;
  if (level > maxLevel) {
    return res.status(403).json({
      success: false,
      message: `Access denied. Requires hierarchy level <= L${maxLevel}.`,
    });
  }
  next();
};

exports.resolveOrgScope = (req) => {
  const level = req.user?.hierarchyLevel ?? 7;
  const companyId = level <= 1 && req.query.companyId ? req.query.companyId : req.user.companyId;
  const branchId = level <= 2 && req.query.branchId ? req.query.branchId : (req.user.orgUnitId || req.user.branchId);
  return { level, companyId, branchId };
};

exports.enforceMakerChecker = (record, actorId) => {
  if (record?.createdById && String(record.createdById) === String(actorId)) {
    const err = new Error("Maker-Checker violation: Creator cannot approve/void/refund/pay own record.");
    err.statusCode = 403;
    throw err;
  }
};
```

---

## 4. Module-by-Module Full Backend & Frontend Working Specifications

### 4.1 Form Builder (`/CustomFormBuilder`)
- **Models**:
  - `StandardField`: `{ key (unique), label, type (27 allowed types), default, isSystem }`
  - `InventoryTypeConfig`: `{ companyId, branchId, inventoryTypeName, standardFields: [{ fieldKey, required, default }], customFields: [{ key, label, type, required, default }] }` — Unique index `{ companyId: 1, branchId: 1, inventoryTypeName: 1 }`.
- **Backend Endpoints (`inventoryFieldsRoutes.js`, `standardField.Routes.js`)**:
  - `GET /api/form-config` (`L0–L1`, paginated/searchable) & `GET /api/form-config/id?branchId=...` (`L0–L7`).
  - `POST /api/standard/add` (`L0–L1`): Validates every `fieldKey` exists in `StandardField`, upserts into `InventoryTypeConfig.standardFields`.
  - `POST /api/custom/add` (`L0–L1`): Validates 26 field types (sets `maxSizeMB: 0.15`, `allowedFormats: ["jpg","jpeg","png","webp"]` for `image`), appends non-duplicate keys to `customFields`.
  - `PUT /api/custom/update` & `DELETE /api/custom/delete` (`L0–L1`): Updates/pulls field in `customFields`.
  - `POST/GET/PUT/DELETE /api/standardField/:id?`: `update` locks `key`/`type` if `isSystem === true`; `delete` blocks if referenced in `InventoryTypeConfig`.
- **Frontend (`CustomFormBuilder.jsx`, `DragDropForm.jsx`, `FieldConfigPanel.jsx`, `StandardForm.jsx`)**:
  - `CustomFormBuilder`: Loads `GET /api/form-config` & `GET /api/inventory-type`. "Add" opens `ReusableFrom` (Company → Branch → Inventory Type) → Type Selector (`Standard` vs `Custom`).
  - `StandardForm`: Fetches `GET /api/standardField`, `react-beautiful-dnd` reorder + required toggle → `POST /api/standard/add`.
  - `DragDropForm`: Pre-seeds 4 `DEFAULT_FIELDS` (`Product Name`, `Product Image`, `Quantity`, `Price`), 23 `FIELD_TYPES`, right-side `FieldConfigPanel` (regex, min/max, step, currency, options, file accept). Calls `POST /api/custom/add` or `PUT /api/custom/update` + `DELETE /api/custom/delete`.

### 4.2 Inventory Type (`/InventoryType`)
- **Model**: `InventoryType`: `{ inventoryTypeName (String, required, trim) }`.
- **Backend (`inventoryTypeRoutes.js`)**: `POST /api/inventory-type`, `GET /api/inventory-type` (paginated + regex search), `GET /api/inventory-type/filter`, `PUT /api/inventory-type/:id`, `DELETE /api/inventory-type/:id` (`L0–L1` for writes, `L0–L7` for read).
- **Frontend (`InventoryType.jsx`)**: CRUD table with Add/Edit modal and search filter.

### 4.3 Product Type (`/ProductType`)
- **Model**: `ProductType`: `{ companyId, branchId, displayName, name (lowercase), slug (auto pre-save), description }` — Unique index `{ companyId: 1, branchId: 1, slug: 1 }`.
- **Backend (`productTypeRoute.js`)**: `POST/GET /api/product-type`, `PUT/DELETE /api/product-type/:productTypeId` (`L0–L5` writes, `L0–L7` reads). Auto-generates `slug` and resolves collisions (`slug-1`, `slug-2`).
- **Frontend (`ProductType.jsx`)**: Company/Branch scoped CRUD table with search & pagination.

### 4.4 Product List, Barcodes, Excel Import & Stock Ledger (`/ProductList`)
- **Models**:
  - `InventoryItem`: `{ companyId, branchId, supervisorId, createdById, inventoryTypeConfigId, productTypeId, standardValues: Map, customValues: Map }` — Unique sparse index `{ companyId: 1, branchId: 1, "standardValues.uniqueId": 1 }`.
  - `StockMovement`: `{ inventoryItemId, type ("In"|"Out"|"Transfer"), sourceType ("VENDOR_BILL"|"CUSTOMER_DELIVERY"|"MANUAL_ADJUSTMENT"|"INITIAL_STOCK"|"MANUAL_ADD"|"SALES_RETURN"|"CUSTOMER_RETURN"|"CANCELLED_DELIVERY"|"PRODUCT_REPLACEMENT"), quantity, previousQuantity, newQuantity, vendorId, vendorBillId, deliveryId, reason, performedBy, companyId, branchId }`.
- **Backend (`inventoryRoutes.js`, `InventoryXLRoutes.js`, `stockMovementService.js`)**:
  - `POST /api/createInventory` (`L0–L5`, `upload.single("image")`): Splits keys into `standardValues` / `customValues` using `InventoryTypeConfig`. Uppercases `uniqueId` (`400` if missing). Generates 6-digit `BarcodeNumber` via `BigInt("0x" + uuidv4().replace(/-/g, "")).toString().padStart(6, "0").slice(0, 6)`. Computes `initialQty = initialStockIn - initialStockOut` (or `quantity`), logs `INITIAL_STOCK` / `MANUAL_ADJUSTMENT` in `StockMovement`, and async-creates product in Shopify.
  - `GET /api/inventory` (`L0–L7`): Scope-filtered (`resolveOrgScope`), regex search on `productName`, `productType`, `uniqueId`, paginated.
  - `PUT /api/inventory/update/:itemId` (`L0–L5`): Passing `quantity`/`addQuantity` **adds** to existing stock (`currentQty + addQty`) and logs `MANUAL_ADD`. Changing `uniqueId` regenerates `BarcodeNumber`. Diffs `name`, `type`, `quantity`, `price` and syncs to Shopify.
  - `DELETE /api/inventory/:itemId` (`L0–L4`): Deletes item, local image, and deletes product in Shopify by SKU.
  - `POST /api/import-products` (`L0–L5`, memory Excel): Deduplicates by `uniqueId` within `(companyId, branchId)`—increments existing stock or bulk-inserts new items.
  - `GET /api/inventory/stock-summary`: Auto-reconciles missing `VENDOR_BILL` (`In`) & `CUSTOMER_DELIVERY` (`Out`) movements, removes `Cancelled` delivery movements, aggregates `totalStockIn`/`totalStockOut`.
  - `GET /api/inventory/:id/stock-movements`, `POST /api/inventory/:id/add-stock`, `PUT /api/inventory/stock-movement/:movementId`: Paginated movement ledger + atomic MongoDB aggregation pipeline updates on `InventoryItem.standardValues.quantity` (clamped `>= 0`).
- **Frontend (`ProductList.jsx`, `CustomTable.jsx`, `FromModal.jsx`, `BarcodeModal.jsx`, `StockHistoryModal.jsx`, `ExcelImportModal.jsx`)**:
  - Dynamic table with "Manage Columns" modal, image lightbox, Edit (`FromModal` switches `quantity` to **"Add Quantity"**), Barcode label generator (`JsBarcode` 3-column 90mm print/PNG), Stock History ledger (Relative `In`/`Out` & Physical Reconcile tabs), and 3-step Excel import wizard.

### 4.5 Product Billing, Returns & Replacements (`/ProductDetails`)
- **Models**: `ProductDelivery`, `SalesReturn`, `ProductReplacement`.
- **Backend (`productDeliveryRoutes.js`)**:
  - `POST /api/product-delivery` (`L0–L7`, `upload.single("installationImage")`): Duplicate `invoiceNumber` guard. Atomically deducts stock (`$expr: { $gte: [{ $toDouble: "$standardValues.quantity" }, qty] }`). Computes `baseAmount`, `cgst`/`sgst`/`igst`, `totalAmount = totalBase + totalGST + installationCharges + deliveryCharges - discount`, `remainingAmount = max(totalAmount - paidAmount, 0)`. Logs `CUSTOMER_DELIVERY` in `StockMovement`, syncs Shopify, reactivates `INACTIVE` client.
  - `POST /api/product-delivery/payment/:id` (`L0–L6`, **Maker-Checker** if approving/recording on another's bill or per policy): Appends to `payments[]`, updates `paidAmount`, `remainingAmount`, `paymentStatus` (`Paid`/`Partial`).
  - `PUT /api/product-delivery/cancel/:id` (`L0–L5`, **Maker-Checker**): Atomically restores stock, deletes `StockMovement`s for `deliveryId`, sets `deliveryStatus = "Cancelled"`.
  - `POST /api/product-delivery/return` (`L0–L5`, **Maker-Checker**): Generates `RTN-YYYYMMDD-HHMMSS-XXX`. Functional returns restore `InventoryItem` (`CUSTOMER_RETURN`); defective returns create `DefectiveProduct` (`Quarantined`). Reduces `remainingAmount` first, then `paidAmount` (`actualCashRefunded`).
  - `POST /api/product-delivery/replace` (`L0–L5`, **Maker-Checker**): Generates `REP-YYYYMMDD-HHMMSS-XXX`. Handles inbound old item + outbound replacement item (`PRODUCT_REPLACEMENT`) + `priceDifference` collection/refund math.
  - `POST /api/product-delivery/scan` (`L0–L7`): Looks up `InventoryItem` by `BarcodeNumber`; rejects `quantity <= 0`.
- **Frontend (`ProductDetails.jsx`)**: Client lookup/creation, barcode scan or product picker, GST % & discount live calculation, partial/full payment, return/replacement/cancel modals, and printable GST invoice.

### 4.6 Defective Inventory (`/defective-inventory`)
- **Model**: `DefectiveProduct`: `{ companyId, branchId, inventoryId, productName, quantity, symptom, repairCost, status ("Quarantined"|"Repaired_Active"|"Scrapped"), source ("Customer Return"|"In-Store Damage"|"Vendor Return"|"Other"), sourceBillId, sourceReference, createdById }`.
- **Backend (`inventoryRoutes.js` → `defectiveProductController.js`)**:
  - `POST /api/defective/log` (`L0–L7`): If `source === "In-Store Damage"`, deducts `InventoryItem` stock (`MANUAL_ADJUSTMENT`). Creates `DefectiveProduct` (`Quarantined`).
  - `GET /api/defective/list/:branchId?` (`L0–L7`): Filters by `branchId`/`companyId`, date range, `source`, `status`, and `billNo` cross-lookup.
  - `POST /api/defective/resolve/:id` (`L0–L5`, **Maker-Checker**): Accepts `Repaired_Active` (restores `quantity` to `InventoryItem`) or `Scrapped`. If `repairCost > 0`, auto-finds/creates `ExpenceType` `"Repair Defect Piece"` and creates a `BranchExpense` with `paymentHistory`.
- **Frontend (`DefectiveInventory.jsx`, `ResolveDefectiveModal.jsx`)**: Status/source filters, resolve modal with `Repaired_Active`/`Scrapped` radio, `repairCost`, and `Pending`/`Partial`/`Paid` payment capture.

### 4.7 Shopify Integration (`/shopify-integration`)
- **Backend (`shopifyService.js`, `shopifyWebhookController.js`, `branchRoutes.js`)**:
  - `PUT /api/branch/updateShopifySecret` (`L3–L4` matching `orgUnitId`): Encrypts `shopifySecret`, `shopifyClientId`, `shopifyClientSecret` via `cryptoUtils` (AES-256-CBC).
  - `POST /api/inventory/webhooks/shopify?company=...&branch=...` (Public, `req.rawBody` HMAC-SHA256 verified): Validates `X-Shopify-Hmac-Sha256` against `branch.shopifySecret`, decrements `InventoryItem` stock by SKU, upserts `ClientInformation`, creates `Paid` `ProductDelivery` (`SHP-${Date.now()}`).
  - Outbound sync (`API v2026-04` OAuth `client_credentials` + REST + GraphQL): Syncs product create/update/delete and stock levels on inventory & offline delivery changes.
- **Frontend (`ShopifyIntegration.jsx`)**: Loads `GET /api/branch/profile`, displays multi-tenant webhook URL, and saves/clears encrypted credentials.

### 4.8 Product Sales Analytics (`/product-sales-analytics`)
- **Backend (`salesAnalysisController.js`)**:
  - `GET /api/dashboard/product-sales/analytics`, `/top-clients`, `/top-debtors` (`L0–L4`, `branchId` required).
  - Triggers non-blocking `healLegacyDataBackground(branchId)` (guarded by `activeHealingWorkers` Set) to backfill missing `ProductDelivery.products.costPrice` from `InventoryItem`.
  - `$facet` aggregation returns `kpiSummary` (totalSales, totalOrders, collectionReceived, pendingPayments, totalProfit, profitMargin, period-over-period growth %), `productAnalytics` (merged with zero-sales inventory items), `categoryAnalytics`, `topClients` (top 5), `topDebtors` (top 5), and `salesTrend` (daily `sales` vs `collection`).
- **Frontend (`ProductSalesAnalytics.jsx`)**: 6 KPI cards with `GrowthBadge`, Recharts `LineChart` & `PieChart`, Best/Least Sellers, Top Clients, Top Debtors, and Excel/PDF exports (`₹` → `Rs.`).

### 4.9 Branch / OrgUnit Expenses (`/BranchExpenseManagement`)
- **Model**: `BranchExpense`: `{ expenceType (->ExpenceType), totalAmount, paymentStatus ("Pending"|"Partial"|"Paid"), paymentHistory: [{ date, amountPaid, paymentMode, notes }], description, date, companyId, branchId, billDoc, purchaseBillId, isPurchaseExpense, createdById }`.
- **Backend (`branchExpenseRoute.js`)**:
  - `POST /api/branch-expense` (`L0–L4`, `upload.single("billDoc")` 15MB): Auto-computes `paymentStatus` from `paymentHistory`.
  - `GET /api/branch-expense` (`L0–L4`): Filters by `expenceType`, date range, `paymentStatus`, `search`; returns totals (`totalExpenseAmount`, `totalPaidAmount`, `totalPendingAmount`).
  - `POST /api/branch-expense/:id/payment` (`L0–L4`, **Maker-Checker**): Appends payment and recalculates `paymentStatus`.
  - `DELETE /api/branch-expense/:id` (`L0–L4`): If `isPurchaseExpense`, resets `VendorBilling.purchaseExpense = false, branchExpenseId = null`.
- **Frontend (`BranchExpenseManagement.jsx`)**: KPI summary cards, filters, add/edit modal with bill upload, inline expense type creation (`POST /api/expencetype`), and payment history modal.

### 4.10 Financial Reports (`/FinancialReports`)
- **Backend**: Aggregates revenue, collections, pending receivables, branch expenses, vendor payables, and profit margins scoped by `L0–L4` (`companyId` / `orgUnitId`). (In RocketSales V1, `FinancialReports.jsx` also queries `${VITE_REPAIRJOB_URL}/dashboard/financial-analytics` alongside `/api/company` & `/api/branch`).
- **Frontend (`FinancialReports.jsx`)**: Company/Branch & date-range filters, summary cards/tables, and Excel/PDF export via `useDownload` (`DownloadDropdown`).

### 4.11 Client Information (`/client-information`)
- **Model**: `ClientInformation` (model `"Client"`): `{ companyId, branchId, supervisorId, salesmanId, createdById, clientName, contact: { phone, email }, billingAddress, clientGSTIN, clientGSTName, clientStatus ("ACTIVE"|"INACTIVE"|"BLACKLISTED"), statusHistory, nextFollowUpDate }`.
- **Backend (`clientInformationRoutes.js`)**:
  - `GET/POST/PUT/DELETE /api/clientInfo/:id?` (`L0–L6`; `L0` read-only on `PUT` or full per policy; `L0–L5` delete).
  - `GET /api/clientInfo/:clientId/profile`: Aggregates `ProductDelivery` for `totalRevenue`, `pendingDues`, `totalOrders`, and paginated order history.
  - Nightly Cron (`0 2 * * *`): Marks `ACTIVE` clients as `INACTIVE` if days since last `ProductDelivery` exceed `branch.inactivityThresholdDays` (default 180).
- **Frontend (`ClientInformation.jsx`, `ClientDetails.jsx`, `ClientModals.jsx`)**: Status pills (`ALL`/`ACTIVE`/`INACTIVE`/`BLACKLISTED`), 15-char GSTIN validation, soft-blacklist delete, inactivity threshold modal (`PUT /api/branch/threshold`), and `ClientDetails` order/dues ledger.

### 4.12 Vendor Management (`/vendor-management`)
- **Model**: `Vendor`: `{ companyId, branchId, createdById, vendorName, vendorGSTIN, contact: { phone, email, address }, status ("ACTIVE"|"INACTIVE"|"BLACKLISTED") }` — Unique `{ branchId: 1, "contact.phone": 1 }`.
- **Backend (`vendorRoutes.js` at `/api/vendors`)**: `POST/GET/PUT /api/vendors/:id?`, `PUT|PATCH /api/vendors/:id/status` (`L0–L5`, scoped to `orgUnitId`).
- **Frontend (`VendorManagement.jsx`)**: CRUD modals, status filter pills, Blacklist action, and navigation to `VendorDetails`.

### 4.13 Purchase Orders / Vendor Billing (`/vendor-billing`)
- **Model**: `VendorBilling`: `{ companyId, branchId, vendorId, createdById, billNumber, billDate, productsPurchased: [{ inventoryId, productName, productType, quantityPurchased, costPrice, baseAmount, gst, defectivePieces }], financials: { totalBaseAmount, totalGSTAmount, freightCharges, otherCharges, discount, totalAmount, paidAmount, remainingAmount, paymentStatus, nextPaymentDate }, payments[], billDocument, billStatus ("ACTIVE"|"VOIDED"), purchaseExpense, branchExpenseId }`.
- **Backend (`vendorBillingRoutes.js` at `/api/vendor-billing`)**:
  - `POST /api/vendor-billing/` (`L0–L5`, `upload.single("billDocument")` 10MB): Duplicate `(vendorId, billNumber)` guard; audits `defectivePieces <= quantityPurchased`, `baseAmount`, and `totalAmount` (`<= 0.01` tolerance). Bulk-restocks `netQty = quantityPurchased - defectivePieces` (`VENDOR_BILL` in `StockMovement`). Creates `CalanderReminder` if partial/pending with `nextPaymentDate`. If `purchaseExpense === true`, auto-creates linked `BranchExpense`.
  - `POST /api/vendor-billing/:id/payments` (`L0–L5`, **Maker-Checker**): Records payment and two-way syncs to `BranchExpense.paymentHistory`.
  - `PUT /api/vendor-billing/:id/void` & `DELETE /api/vendor-billing/:id` (`L0–L4`, **Maker-Checker**): Reverses `netQty` from `InventoryItem` via `bulkWrite`.
  - `PUT /api/vendor-billing/:id/defective-pieces` (`L0–L5`): Adjusts stock by `-(newDefectives - oldDefectives)` and syncs `DefectiveProduct` (`Vendor Return`).
  - `POST /api/vendor-billing/:id/create-branch-expense` (`L0–L4`): Converts existing bill into `BranchExpense`.
  - `PUT /api/vendor-billing/:id/upload-bill` & `DELETE /api/vendor-billing/:id/document`: Manages bill document in `/uploads/vendorBills/`.
- **Frontend (`VendorBillingForm.jsx`, `VendorDetails.jsx`, `ManageBillDocumentModal.jsx`)**: Multi-row product bill builder with live CGST/SGST/IGST math, inline vendor creation, `purchaseExpense` toggle, payment/defective/document modals, and printable purchase bill.


---

## 5. Exhaustive Functionality-by-Functionality Breakdown (Every UI Action, Field, Modal & API Flow)

> This section breaks down **every single user-facing and backend functionality** inside each of the 13 Inventory modules so nothing is left out.

### 5.1 Form Builder (`/CustomFormBuilder`)
1. **List Form Configurations (`CustomFormBuilder.jsx` → `GET /api/form-config`)**:
   - Transforms each `InventoryTypeConfig` into `{ _id, companyId, branchId, inventoryTypeName, customFields, standardFields, formType: "Standard" | "Custom" | "Both", totalFields }`.
   - Displays table with Company, Branch, Inventory Type, Form Type badge, Field Count, and Actions (Edit, Delete).
2. **Create New Form Wizard (`ReusableFrom.jsx` → Type Selector Modal)**:
   - Step 1: Select **Company** → **Branch** → **Inventory Type** (from `GET /api/inventory-type`).
   - Step 2: Choose **Standard Form** (`StandardForm.jsx`) or **Custom Form** (`DragDropForm.jsx`).
3. **Standard Form Builder (`StandardForm.jsx` → `GET /api/standardField`, `POST /api/standard/add`)**:
   - Loads global `StandardField` catalog (e.g., `productName`, `productType`, `uniqueId`, `costPrice`, `sellingPrice`, `quantity`, `minStockLevel`, `productImage`, `BarcodeNumber`).
   - Supports drag-and-drop field reordering via `react-beautiful-dnd`, toggling `required`, and setting `default` values.
   - Backend validates every `fieldKey` exists in `StandardField` and upserts into `InventoryTypeConfig.standardFields`.
4. **Custom Drag-Drop Form Builder (`DragDropForm.jsx` + `FieldConfigPanel.jsx`)**:
   - Pre-seeds 4 `DEFAULT_FIELDS`: `Product Name`, `Product Image`, `Quantity`, `Price`.
   - Palette of 23 `FIELD_TYPES` (`text`, `number`, `currency`, `percentage`, `select`, `multi-select`, `radio`, `checkbox`, `checkbox-group`, `textarea`, `date`, `datetime-local`, `time`, `email`, `tel`, `url`, `password`, `file`, `image`, `range`, `rating`, `switch`, etc.).
   - Right-side `FieldConfigPanel`: configures `label`, `key`, `required`, `placeholder`, `pattern` (regex), `minValue`, `maxValue`, `step`, `currency`, `options[]`, `rows`, `maxLength`, `accept`, `multiple`, `defaultValue`, `helpText`, `visible`.
   - **Save (Create)**: `POST /api/custom/add`.
   - **Save (Edit)**: Loops modified fields calling `PUT /api/custom/update` (`{ companyId, branchId, inventoryTypeConfigId, key, newLabel, newType, required }`), and calls `DELETE /api/custom/delete` for any removed field.
   - **Delete Form**: `DELETE /api/inventory/delete/:id` deletes the `InventoryTypeConfig`.

### 5.2 Inventory Type (`/InventoryType`) & Product Type (`/ProductType`)
1. **Inventory Type (`InventoryType.jsx`)**:
   - Searchable, paginated table (`GET /api/inventory-type?page&limit&search`).
   - Add/Edit modal (`POST /api/inventory-type`, `PUT /api/inventory-type/:id`) with `inventoryTypeName`.
   - Delete confirmation (`DELETE /api/inventory-type/:id`).
2. **Product Type (`ProductType.jsx`)**:
   - Role-scoped (`companyId`, `branchId`).
   - Add/Edit modal (`POST /api/product-type`, `PUT /api/product-type/:productTypeId`) with `displayName`, `description`. Backend auto-generates `name` (lowercase) and unique `slug` (appending `-1`, `-2` on collision within `{ companyId, branchId }`).
   - Delete (`DELETE /api/product-type/:productTypeId`).

### 5.3 Product List, Stock Ledger, Barcodes & Excel Import (`/ProductList`)
1. **Hierarchy & Type Filtering (`ProductList.jsx`)**:
   - `L0–L2`: Company & Branch dropdowns + Apply button.
   - `L3–L7`: Auto-locks `companyId` & `branchId` from JWT.
   - Fetches `GET /api/inventory`, `GET /api/form-config/id?branchId=...`, `GET /api/product-type`, and `GET /api/inventory/stock-summary`.
2. **Dynamic Add Product (`FromModal.jsx` → `POST /api/createInventory`)**:
   - If multiple `InventoryTypeConfig`s exist, `InventoryTypeSelectModal` prompts user to pick the template first.
   - Renders 2-column dynamic form from `standardFields` + `customFields`.
   - Supports **Opening Stock** (`initialStockIn`, `initialStockOut`, `initialInReason`, `initialOutReason`) or `quantity`.
   - Multipart upload (`image`) compresses/stores in `public/uploads/InventoryFormImages/`.
   - Backend enforces unique `uniqueId` (SKU) per `(companyId, branchId)`, auto-generates 6-digit numeric `BarcodeNumber`, logs `StockMovement` (`INITIAL_STOCK` / `MANUAL_ADJUSTMENT`), and background-syncs to Shopify.
3. **Dynamic Edit Product (`FromModal.jsx` → `PUT /api/inventory/update/:itemId`)**:
   - Replaces `quantity`/`qty`/`stock` input with **"Add Quantity"** (default `0`) so edits **add** to current stock (`currentQty + addQty`, logging `MANUAL_ADD`) instead of accidentally overwriting.
   - Changing `uniqueId` automatically regenerates a new 6-digit `BarcodeNumber`.
   - Diffs `productName`, `productType`, `sellingPrice`, and `quantity` and syncs changes to Shopify.
4. **Manage Columns & Image Lightbox (`CustomTable.jsx`)**:
   - "Manage Columns" modal toggles visibility of dynamic custom/standard columns.
   - Clicking product thumbnail opens full-size image lightbox.
5. **Barcode Label Printing & PNG Download (`BarcodeModal.jsx`)**:
   - Uses `JsBarcode` (`CODE128` or `CODE39`) for `standardValues.BarcodeNumber`.
   - Configurable 3-column thermal label sheet (`90mm` total width, adjustable `col1Mm`, `col2Mm`, `col3Mm`, `labelHeightMm`), supports direct browser print (`window.print()`) or PNG export via `html2canvas`.
6. **Stock History Ledger & Manual Reconciliation (`StockHistoryModal.jsx`)**:
   - Displays lifetime `Total Stock In` and `Total Stock Out` + paginated `StockMovement` ledger (`GET /api/inventory/:id/stock-movements`) with type/source/date/search filters (including vendor/client name lookup).
   - **Tab 1 — Relative Adjustment**: Add (`In`) or Remove (`Out`) stock with reason (`POST /api/inventory/:id/add-stock`).
   - **Tab 2 — Physical Reconcile**: Enter actual physical count; computes delta and posts `In`/`Out` adjustment.
   - **Inline Movement Edit**: Edit any movement's quantity (`PUT /api/inventory/stock-movement/:movementId`) which atomically adjusts `InventoryItem.standardValues.quantity` (clamped `>= 0`).
   - **Export**: Exports movement history to `.xlsx` or `.csv`.
7. **Bulk Excel Import & Export (`ExcelImportModal.jsx`, `ExcelExport.jsx`)**:
   - 3-step wizard: (1) Download `.xlsx` template matching `InventoryTypeConfig` + upload file → (2) 5-row preview & header validation → (3) `POST /api/import-products` (deduplicates by `uniqueId` per branch: increments stock on match, bulk-inserts new items, returns skipped/duplicate report).

### 5.4 Product Billing, Payments, Returns & Replacements (`/ProductDetails`)
1. **Create Sale / Delivery (`POST /api/product-delivery`)**:
   - Select or inline-create `ClientInformation` (auto-populates `clientName`, `clientMobNumber`, `clientEmail`, `deliveryAddress`, `clientGSTIN`, `clientGSTName`).
   - Add products by **Barcode Scan** (`POST /api/product-delivery/scan`) or catalog dropdown; validates `availableQty >= productQuantity`.
   - Live calculation: per-item `baseAmount = price * qty`, `cgst`/`sgst`/`igst` %, `installationCharges`, `deliveryCharges`, `discount`, `totalAmount`, `paidAmount`, `remainingAmount`.
   - Backend atomically decrements `InventoryItem` stock (`$expr` guard against concurrent overselling), logs `CUSTOMER_DELIVERY` in `StockMovement`, syncs Shopify stock, and reactivates `INACTIVE` client to `ACTIVE`.
2. **Record Installment Payment (`POST /api/product-delivery/payment/:id`)**:
   - Validates `0 < amount <= remainingAmount` and `paymentStatus !== "Paid"` (+ **Maker-Checker**).
   - Appends `{ amount, mode, paidAt, note }` to `payments[]`, updates `paidAmount`, `remainingAmount`, and flips `paymentStatus` to `Partial` or `Paid`.
3. **Cancel Delivery (`PUT /api/product-delivery/cancel/:id`)**:
   - **Maker-Checker** enforced; atomically restores all `products[].productQuantity` back to `InventoryItem`, deletes `StockMovement`s for `deliveryId`, sets `deliveryStatus = "Cancelled"`.
4. **Sales Return (`POST /api/product-delivery/return`)**:
   - Select items & quantities to return (`<= productQuantity - returnedQuantity`), choose condition (`Functional` vs `Defective`) and `reason`.
   - `Functional` → restores `InventoryItem` stock (`CUSTOMER_RETURN`).
   - `Defective` → creates `DefectiveProduct` (`Quarantined`).
   - Adjusts `remainingAmount` first (`debtCancelled`), then refunds excess from `paidAmount` (`actualCashRefunded`), sets `returnStatus` (`Partially Returned` / `Returned`) and `paymentStatus` (`Refunded` if `totalAmount === 0`).
5. **Product Replacement (`POST /api/product-delivery/replace`)**:
   - Swaps returned item (`Functional`/`Defective`) for replacement item (`PRODUCT_REPLACEMENT` stock deduction).
   - Computes `priceDifference = replacementDebit - returnedCredit`: collects additional payment if positive, or reduces debt / refunds cash if negative.
   - Generates `REP-YYYYMMDD-HHMMSS-XXX` and updates `delivery.replacementStatus`.
6. **Status & Installation Photo (`PUT /api/product-delivery/status/:id`)**:
   - Updates `deliveryStatus` (`Pending` → `Dispatched` → `Delivered` → `Installed`) with optional `installationImage` upload.

### 5.5 Defective Inventory (`/defective-inventory`)
1. **Log Defective Stock (`POST /api/defective/log`)**:
   - Sources: `In-Store Damage` (immediately deducts `InventoryItem` stock via `MANUAL_ADJUSTMENT`), `Customer Return`, `Vendor Return`, `Other`.
   - Stores `symptom`, `quantity`, `status: "Quarantined"`.
2. **List & Filter (`DefectiveInventory.jsx` → `GET /api/defective/list/:branchId?`)**:
   - Filter by `status` (`Quarantined` / `Repaired_Active` / `Scrapped`), `source`, date range, and `billNo` / `productName` search.
3. **Resolve Defective Item (`ResolveDefectiveModal.jsx` → `POST /api/defective/resolve/:id`)**:
   - **Maker-Checker** enforced on `Quarantined` items.
   - Option A — **Repaired & Return to Active Stock (`Repaired_Active`)**: Restores `quantity` to `InventoryItem` (`MANUAL_ADJUSTMENT`). Optional `repairCost > 0` with `paymentStatus` (`Pending`/`Partial`/`Paid`), `paidAmount`, `paymentMode` automatically creates a `BranchExpense` under `"Repair Defect Piece"`.
   - Option B — **Scrap (`Scrapped`)**: Marks item permanently written off without restoring stock.

### 5.6 Shopify Integration (`/shopify-integration`)
1. **View Webhook URL & Credentials (`ShopifyIntegration.jsx` → `GET /api/branch/profile`)**:
   - Displays tenant-specific webhook endpoint: `${VITE_SERVER_URL}/api/inventory/webhooks/shopify?company=${companyUsername}&branch=${branchUsername}`.
2. **Save / Clear Credentials (`PUT /api/branch/updateShopifySecret`)**:
   - Saves `shopifyStoreUrl`, `shopifySecret`, `shopifyClientId`, `shopifyClientSecret` (AES-256-CBC encrypted in DB).
3. **Inbound Order Webhook (`POST /api/inventory/webhooks/shopify`)**:
   - Verifies `X-Shopify-Hmac-Sha256` against `req.rawBody` + `branch.shopifySecret`, deducts `InventoryItem` by SKU, upserts `Client`, creates `Paid` `ProductDelivery` (`SHP-*`).
4. **Outbound Sync (`shopifyService.js`)**:
   - Automatically pushes product create, price/title/type/quantity updates, deletes, and offline delivery stock deductions to Shopify REST + GraphQL APIs.

### 5.7 Product Sales Analytics (`/product-sales-analytics`) & Inventory Dashboard (`InventoryDashboard.jsx`)
1. **Timeframe & Branch Controls**: Filter by `This Month`, `Quarter`, `6 Months`, `1 Year`, `All Time`, or custom `startDate`/`endDate`.
2. **KPI Summary Cards (`GET /api/dashboard/product-sales/analytics`)**:
   - `Total Sales`, `Total Orders`, `Avg Order Value`, `Collection Received`, `Pending Payments` (inverse growth badge), `Net Profit` & `Profit Margin %`, each with period-over-period growth %.
   - Auto-triggers `healLegacyDataBackground` to backfill missing `costPrice` on legacy deliveries.
3. **Charts & Rankings**:
   - `recharts` `LineChart`: Daily `Sales` vs `Collection` trend.
   - `recharts` `PieChart`: Revenue & units by `ProductType` category.
   - Tables: **Best Sellers**, **Least Sellers** (includes 0-sale inventory items), **Top Products by Revenue**, **Top Clients** (`/top-clients`), **Top Debtors** (`/top-debtors`), each with Excel & PDF export.

### 5.8 Branch Expenses (`/BranchExpenseManagement`) & Financial Reports (`/FinancialReports`)
1. **Branch Expenses (`BranchExpenseManagement.jsx`)**:
   - KPI cards: `Total Branch Expense`, `Total Paid`, `Total Pending`, `Total Bills`.
   - Create/Edit (`POST`/`PUT /api/branch-expense` with 15MB `billDoc` upload) + inline Expense Type creation (`POST /api/expencetype`).
   - Add Installment Payment (`POST /api/branch-expense/:id/payment`, **Maker-Checker**): appends to `paymentHistory[]` and auto-updates `paymentStatus` (`Pending`/`Partial`/`Paid`).
   - Delete (`DELETE /api/branch-expense/:id`): unlinks `VendorBilling.purchaseExpense` if bill-originated.
2. **Financial Reports (`FinancialReports.jsx`)**:
   - Company/Branch & `DateRangeFilterCredence` filters, tabbed breakdown tables, search, smart pagination, and `DownloadDropdown` (Excel/PDF via `useDownload`).

### 5.9 Client Information (`/client-information` & `/client-details`)
1. **Client Directory (`ClientInformation.jsx`)**:
   - Status filter pills (`ALL`, `ACTIVE`, `INACTIVE`, `BLACKLISTED`), debounced search, `DownloadDropdown` (PDF/Excel).
   - `AddClientModal` / `EditClientModal` (`POST`/`PUT /api/clientInfo`) with 15-character GSTIN regex validation.
   - Soft-delete sets `clientStatus = "BLACKLISTED"`.
   - `ThresholdModal` (`GET`/`PUT /api/branch/threshold`) configures `inactivityThresholdDays` (default 180) used by the nightly `0 2 * * *` cron.
2. **Client Profile & Dues (`ClientDetails.jsx` → `GET /api/clientInfo/:id/profile`)**:
   - Displays `totalRevenue`, `pendingDues`, `totalOrders`, expandable order history table, and `PendingPaymentModal` (`POST /api/product-delivery/payment/:id`).

### 5.10 Vendor Management (`/vendor-management`) & Purchase Orders / Billing (`/vendor-billing`)
1. **Vendor Management (`VendorManagement.jsx`, `VendorDetails.jsx`)**:
   - CRUD (`POST/GET/PUT /api/vendors`), status filter (`ALL`/`ACTIVE`/`INACTIVE`/`BLACKLISTED`), Blacklist toggle (`PUT /api/vendors/:id/status`). Duplicate phone per branch blocked.
   - `VendorDetails`: Shows vendor's bills, expandable purchased items, and `Record Payment` modal.
2. **Purchase Orders / Vendor Billing (`VendorBillingForm.jsx`, `ManageBillDocumentModal.jsx`)**:
   - Multi-row purchase bill builder with live `costPrice * qty`, `cgst`/`sgst`/`igst` %, `freightCharges`, `otherCharges`, `discount`, `defectivePieces`, `paidAmount`, `nextPaymentDate`, and `purchaseExpense` toggle.
   - `POST /api/vendor-billing`: Audits `baseAmount` & `totalAmount` (`<= 0.01` tolerance), prevents duplicate `(vendorId, billNumber)`, bulk-restocks `netQty = quantityPurchased - defectivePieces` (`VENDOR_BILL`), creates `CalanderReminder` if partial/pending, and optionally creates `BranchExpense`.
   - `POST /api/vendor-billing/:id/payments` (**Maker-Checker**): Records payment and two-way syncs to linked `BranchExpense`.
   - `PUT /api/vendor-billing/:id/defective-pieces`: Adjusts `InventoryItem` stock and syncs `DefectiveProduct` (`Vendor Return`).
   - `POST /api/vendor-billing/:id/create-branch-expense`: Converts bill into `BranchExpense`.
   - `PUT /api/vendor-billing/:id/void` & `DELETE /api/vendor-billing/:id` (**Maker-Checker**): Reverses `netQty` from `InventoryItem`.
   - `ManageBillDocumentModal`: Uploads/replaces (`PUT .../upload-bill`, 10MB) or removes (`DELETE .../document`) scanned bill PDFs/images, plus printable HTML purchase invoice.


---

## 6. Working Backend & Frontend Function Implementations

### 6.1 Backend Core Functions

#### A. Create Inventory Item + Barcode + Opening Stock (`controllers/inventoryController.js`)
```javascript
const generateNumericBarcode = () => {
  const uuid = uuidv4().replace(/-/g, "");
  let num = BigInt("0x" + uuid).toString();
  if (num.length < 6) num = num.padStart(6, "0");
  return num.slice(0, 6);
};

exports.createInventory = async (req, res) => {
  try {
    let { inventoryTypeConfigId, productTypeId, data } = req.body;
    const { companyId, branchId } = resolveOrgScope(req); // L0-L7 scope helper
    if (typeof data === "string") data = JSON.parse(data);

    const config = await InventoryTypeConfig.findById(inventoryTypeConfigId);
    if (!config) return res.status(404).json({ success: false, message: "Inventory type not found" });

    const standardKeys = config.standardFields.map((f) => f.fieldKey);
    const standardValues = {};
    const customValues = {};

    for (const key in data || {}) {
      if (standardKeys.includes(key)) standardValues[key] = data[key];
      else customValues[key] = data[key];
    }

    const uniqueId = standardValues.uniqueId ? String(standardValues.uniqueId).trim().toUpperCase() : null;
    if (!uniqueId) return res.status(400).json({ success: false, message: "uniqueId is required" });

    const initialStockIn = Number(data?.initialStockIn || 0);
    const initialStockOut = Number(data?.initialStockOut || 0);
    const initialQty =
      initialStockIn > 0 || initialStockOut > 0
        ? Math.max(0, initialStockIn - initialStockOut)
        : Number(standardValues.quantity || data?.quantity || 0);

    standardValues.uniqueId = uniqueId;
    standardValues.BarcodeNumber = generateNumericBarcode();
    standardValues.quantity = String(initialQty);
    if (req.file) standardValues.productImage = req.file.filename;

    const item = await InventoryItem.create({
      companyId,
      branchId,
      createdById: req.user.id,
      inventoryTypeConfigId,
      productTypeId,
      standardValues,
      customValues,
    });

    // Log Opening Stock Movements
    if (initialStockIn > 0) {
      await stockMovementService.recordStockMovement({
        inventoryItemId: item._id, companyId, branchId, type: "In", sourceType: "INITIAL_STOCK",
        quantity: initialStockIn, previousQuantity: 0, newQuantity: initialStockIn,
        performedBy: req.user.id, reason: data.initialInReason || "Opening Stock Intake",
      });
    }
    if (initialStockOut > 0) {
      await stockMovementService.recordStockMovement({
        inventoryItemId: item._id, companyId, branchId, type: "Out", sourceType: "MANUAL_ADJUSTMENT",
        quantity: initialStockOut, previousQuantity: initialStockIn, newQuantity: initialQty,
        performedBy: req.user.id, reason: data.initialOutReason || "Historical sales prior to RocketSales",
      });
    } else if (initialQty > 0) {
      await stockMovementService.recordStockMovement({
        inventoryItemId: item._id, companyId, branchId, type: "In", sourceType: "INITIAL_STOCK",
        quantity: initialQty, previousQuantity: 0, newQuantity: initialQty,
        performedBy: req.user.id, reason: "Initial Stock on Product Creation",
      });
    }

    return res.status(201).json({ success: true, data: item });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
```

#### B. Atomic Stock Adjustment (`services/stockMovementService.js`)
```javascript
exports.addManualStockEntry = async ({ inventoryItemId, type, quantity, reason, performedBy, companyId, branchId }) => {
  const qtyNum = Number(quantity);
  if (qtyNum <= 0) throw new Error("Quantity must be greater than 0");

  const item = await InventoryItem.findById(inventoryItemId).lean();
  if (!item) throw new Error("Inventory item not found");

  const currentQty = Number(item.standardValues?.quantity || 0);
  const delta = type === "In" ? qtyNum : -qtyNum;
  const newQty = Math.max(0, currentQty + delta);

  // Atomic pipeline update prevents race conditions
  await InventoryItem.updateOne({ _id: inventoryItemId }, [
    {
      $set: {
        "standardValues.quantity": {
          $toString: {
            $max: [0, { $add: [{ $toDouble: { $ifNull: ["$standardValues.quantity", "0"] } }, delta] }],
          },
        },
      },
    },
  ]);

  return await exports.recordStockMovement({
    inventoryItemId, companyId, branchId, type, sourceType: "MANUAL_ADD",
    quantity: qtyNum, previousQuantity: currentQty, newQuantity: newQty, reason, performedBy,
  });
};
```

#### C. Atomic Delivery & Billing Deduction (`controllers/productDeliveryController.js`)
```javascript
// Atomic concurrency-safe stock deduction inside createProductDelivery
const updatedItem = await InventoryItem.findOneAndUpdate(
  {
    _id: prod.inventoryId,
    $expr: { $gte: [{ $toDouble: "$standardValues.quantity" }, Number(prod.productQuantity)] },
  },
  [
    {
      $set: {
        "standardValues.quantity": {
          $toString: { $subtract: [{ $toDouble: "$standardValues.quantity" }, Number(prod.productQuantity)] },
        },
      },
    },
  ],
  { new: false }
);
if (!updatedItem) {
  return res.status(400).json({ success: false, message: "Stock update failed due to concurrent request or insufficient stock" });
}
```

#### D. Defective Resolution with Maker-Checker & Expense Creation (`controllers/defectiveProductController.js`)
```javascript
exports.resolveDefectiveProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, repairCost = 0, paymentStatus = "Pending", paidAmount = 0, paymentMode = "Cash" } = req.body;

    const defect = await DefectiveProduct.findById(id);
    if (!defect || defect.status !== "Quarantined") {
      return res.status(400).json({ success: false, message: "Quarantined defective item not found" });
    }

    enforceMakerChecker(defect, req.user.id); // Blocks creator from resolving own log

    if (action === "Repaired_Active") {
      await stockMovementService.addManualStockEntry({
        inventoryItemId: defect.inventoryId,
        type: "In",
        quantity: defect.quantity,
        reason: `Repaired from defective (${defect.symptom || "N/A"})`,
        performedBy: req.user.id,
        companyId: defect.companyId,
        branchId: defect.branchId,
      });
    }

    defect.status = action; // "Repaired_Active" | "Scrapped"
    defect.repairCost = Number(repairCost) || 0;
    await defect.save();

    if (defect.repairCost > 0) {
      let expType = await ExpenceType.findOne({ expenceType: "Repair Defect Piece", branchId: defect.branchId });
      if (!expType) {
        expType = await ExpenceType.create({ expenceType: "Repair Defect Piece", companyId: defect.companyId, branchId: defect.branchId });
      }
      const paid = paymentStatus === "Paid" ? defect.repairCost : Number(paidAmount) || 0;
      await BranchExpense.create({
        expenceType: expType._id,
        totalAmount: defect.repairCost,
        paymentStatus,
        paymentHistory: paid > 0 ? [{ date: new Date(), amountPaid: paid, paymentMode, notes: "Defective repair" }] : [],
        description: `Repair cost for ${defect.productName}`,
        date: new Date(),
        companyId: defect.companyId,
        branchId: defect.branchId,
        createdById: req.user.id,
      });
    }

    return res.status(200).json({ success: true, data: defect });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};
```

#### E. Shopify HMAC Webhook (`controllers/shopifyWebhookController.js`)
```javascript
exports.handleShopifyOrderWebhook = async (req, res) => {
  const { company, branch: branchUsername } = req.query;
  const hmacHeader = req.get("X-Shopify-Hmac-Sha256");
  if (!hmacHeader || !req.rawBody) return res.status(401).send("Missing signature or rawBody");

  const branch = await Branch.findOne({ username: branchUsername }).populate("companyId");
  if (!branch || branch.companyId?.username !== company || !branch.shopifySecret) {
    return res.status(404).send("Invalid client gateway");
  }

  const generatedHash = crypto
    .createHmac("sha256", branch.shopifySecret)
    .update(req.rawBody, "utf8")
    .digest("base64");

  if (generatedHash !== hmacHeader) return res.status(401).send("Unauthorized payload origin");

  // Deduct stock per line_item SKU & create Paid ProductDelivery ("SHP-" + Date.now())
  for (const line of req.body.line_items || []) {
    if (!line.sku) continue;
    const item = await InventoryItem.findOne({
      companyId: branch.companyId._id,
      branchId: branch._id,
      "standardValues.uniqueId": line.sku.trim().toUpperCase(),
    });
    if (item) {
      const nextQty = Math.max(0, Number(item.standardValues.get("quantity") || 0) - Number(line.quantity || 0));
      item.standardValues.set("quantity", String(nextQty));
      await item.save();
    }
  }
  return res.status(200).send("OK");
};
```

---

### 6.2 Frontend Core Functions (`src/views/base/InventoryManagement/*`)

#### A. Fetch & Create/Update Inventory (`InventoryManagement/data.js` & `ProductList.jsx`)
```javascript
// Fetch inventory list scoped by org & pagination
export const getInventoryTable = async ({ companyId, branchId, productTypeId, page = 1, limit = 10, search = '' }) => {
  const token = Cookies.get('token')
  const { data } = await axios.get(`${import.meta.env.VITE_SERVER_URL}/api/inventory`, {
    headers: { Authorization: `Bearer ${token}` },
    params: { companyId, branchId, productTypeId, page, limit, search },
  })
  return data
}

// Create or Edit dynamic product (FormData supports image + JSON payload)
export const saveInventoryProduct = async ({ isEdit, itemId, inventoryTypeConfigId, productTypeId, branchId, values, imageFile }) => {
  const token = Cookies.get('token')
  const formData = new FormData()
  if (!isEdit) formData.append('inventoryTypeConfigId', inventoryTypeConfigId)
  if (productTypeId) formData.append('productTypeId', productTypeId)
  if (branchId) formData.append('branchId', branchId)
  formData.append('data', JSON.stringify(values))
  if (imageFile) formData.append('image', imageFile)

  const url = isEdit
    ? `${import.meta.env.VITE_SERVER_URL}/api/inventory/update/${itemId}`
    : `${import.meta.env.VITE_SERVER_URL}/api/createInventory`
  const method = isEdit ? 'put' : 'post'

  const { data } = await axios[method](url, formData, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' },
  })
  return data
}
```

#### B. Stock Adjustment & Physical Reconcile (`StockHistoryModal.jsx`)
```javascript
const handleAdjustStock = async ({ inventoryId, mode, type, quantity, physicalCount, currentStock, reason }) => {
  const token = Cookies.get('token')
  // In Physical Reconcile mode, compute delta against currentStock
  const finalType = mode === 'reconcile' ? (physicalCount >= currentStock ? 'In' : 'Out') : type
  const finalQty = mode === 'reconcile' ? Math.abs(physicalCount - currentStock) : Number(quantity)
  if (finalQty <= 0) return toast.error('No stock change detected')

  await axios.post(
    `${import.meta.env.VITE_SERVER_URL}/api/inventory/${inventoryId}/add-stock`,
    { type: finalType, quantity: finalQty, reason },
    { headers: { Authorization: `Bearer ${token}` } },
  )
  toast.success('Stock updated successfully')
}
```

#### C. Product Billing & Sales Return (`ProductDetails.jsx`)
```javascript
const handleCreateDelivery = async (billingForm, selectedProducts) => {
  const token = Cookies.get('token')
  const payload = {
    ...billingForm,
    products: selectedProducts.map((p) => ({
      inventoryId: p._id,
      productName: p.standardValues.productName,
      productType: p.standardValues.productType,
      productQuantity: Number(p.qty),
      productPrice: Number(p.sellingPrice),
      costPrice: Number(p.costPrice || 0),
      gst: { cgst: Number(p.cgst || 0), sgst: Number(p.sgst || 0), igst: Number(p.igst || 0) },
    })),
  }
  const { data } = await axios.post(`${import.meta.env.VITE_SERVER_URL}/api/product-delivery`, payload, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return data
}
```

#### D. Defective Resolution (`ResolveDefectiveModal.jsx`)
```javascript
const handleResolveDefect = async (defectId, { action, repairCost, paymentStatus, paidAmount, paymentMode }) => {
  const token = Cookies.get('token')
  if (action === 'Repaired_Active' && paymentStatus === 'Partial') {
    if (Number(paidAmount) <= 0 || Number(paidAmount) >= Number(repairCost)) {
      return toast.error('Partial paid amount must be between 0 and repair cost')
    }
  }
  await axios.post(
    `${import.meta.env.VITE_SERVER_URL}/api/defective/resolve/${defectId}`,
    { action, repairCost: Number(repairCost || 0), paymentStatus, paidAmount: Number(paidAmount || 0), paymentMode },
    { headers: { Authorization: `Bearer ${token}` } },
  )
  toast.success('Defective item resolved')
}
```

#### E. Vendor Billing & Partial Payment (`VendorBillingForm.jsx` / `VendorDetails.jsx`)
```javascript
const handleRecordVendorPayment = async (billId, { amount, mode, note, nextPaymentDate }) => {
  const token = Cookies.get('token')
  await axios.post(
    `${import.meta.env.VITE_SERVER_URL}/api/vendor-billing/${billId}/payments`,
    { amount: Number(amount), mode, note, nextPaymentDate },
    { headers: { Authorization: `Bearer ${token}` } },
  )
  toast.success('Vendor payment recorded & synced with Branch Expenses')
}
```

#### F. Shopify Credentials Update (`ShopifyIntegration.jsx`)
```javascript
const handleSaveShopifyConfig = async ({ shopifyStoreUrl, shopifySecret, shopifyClientId, shopifyClientSecret }) => {
  const token = Cookies.get('token')
  await axios.put(
    `${import.meta.env.VITE_SERVER_URL}/api/branch/updateShopifySecret`,
    { shopifyStoreUrl, shopifySecret, shopifyClientId, shopifyClientSecret },
    { headers: { Authorization: `Bearer ${token}` } },
  )
  toast.success('Shopify integration updated')
}
```
