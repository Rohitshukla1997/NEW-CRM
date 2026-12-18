# Product Billing (`/ProductDetails`) — Full Replica Working Documentation & Workflow Diagrams

> **Purpose**: Complete end-to-end working documentation for **Product Billing** (`src/views/base/Management/Meeting&Collaboration/components/ProductDetails.jsx` + `routes/productDeliveryRoutes.js`), covering every frontend modal, calculation, validation, backend controller, database schema, and workflow diagram so you can build an exact replica in another project.

---

## 1. End-to-End Architecture & Workflow Diagrams

### 1.1 System Workflow Diagram
```mermaid
flowchart TD
    A[User opens /ProductDetails] --> B[Load Table: GET /api/product-delivery]
    A --> C[Load Catalog: Inventory + Clients + Company Logo]

    B --> D{User Action}
    D -->|"+ Add Bill"| E[Create Bill Modal]
    E -->|Select Client| E1[Auto-fill Phone/Email/Address/GSTIN + Check Credit Limit]
    E -->|Add Products / Scan Barcode| E2[Check Stock, Min Qty, Duplicate, MAC IDs, CGST/SGST/IGST]
    E -->|Charges & Discount| E3[Compute totalBase + totalGST + Install + Delivery - Discount]
    E3 -->|Submit| F[POST /api/product-delivery]
    F --> F1[Atomic $expr Stock Deduction on InventoryItem]
    F1 --> F2[Log CUSTOMER_DELIVERY in StockMovement]
    F2 --> F3[Sync Stock to Shopify + Reactivate INACTIVE Client]

    D -->|"Add Payment"| G[PendingPaymentModal]
    G --> G1[POST /api/product-delivery/payment/:id -> Push payments, update Partial/Paid]

    D -->|"Return / Replace / Cancel"| H[UpdateBillStatusModal]
    H -->|Return| H1[POST /api/product-delivery/return -> RTN-* + Functional Restock or Defective Quarantine]
    H -->|Replace| H2[POST /api/product-delivery/replace -> REP-* + Swap Stock + Price Diff Settlement]
    H -->|Cancel| H3[PUT /api/product-delivery/cancel/:id -> Restore Stock + Delete StockMovements]

    D -->|"Invoice / Barcode / Label"| I[SendBill / BarcodeModal / PrintLabelModal]
```

### 1.2 Billing & Atomic Stock Sequence Diagram
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as ProductDetails.jsx
    participant API as productDeliveryController.js
    participant Inv as InventoryItem & StockMovement
    participant Ext as Shopify & ClientInformation

    User->>UI: Select Client, Products, GST %, Charges, Payment
    UI->>UI: Validate stock, minQty, creditLimit, discount <= 100%
    UI->>API: POST /api/product-delivery (JSON or multipart installationImage)
    API->>API: Check duplicate invoiceNumber (if not Cancelled)
    loop Each Product in products[]
        API->>Inv: findOneAndUpdate(_id, quantity >= productQuantity) -> $subtract
        alt Concurrent stock insufficient
            API-->>UI: 400 Stock update failed
        end
    end
    API->>API: Compute baseAmount, CGST/SGST/IGST, totalAmount, remainingAmount
    API->>Inv: Record StockMovement (type: Out, sourceType: CUSTOMER_DELIVERY)
    API->>Ext: Async sync Shopify stock + Reactivate INACTIVE Client
    API-->>UI: 201 Created { success: true, data: delivery }
    UI->>UI: Refresh table & show toast
```

---

## 2. Database Schemas

### 2.1 `ProductDelivery` (`models/ProductDelivery.js`)
- **Org Context**: `companyId` (req), `branchId` (req), `supervisorId`, `salesmanId`, `clientConfirmationId`, `clientId` (->`Client`).
- **Client Snapshot**: `clientName` (req), `clientMobNumber`, `clientEmail`, `deliveryAddress`, `deliveryDate`, `deliveryStatus` (`Pending|Dispatched|Delivered|Installed|Cancelled`, default `Delivered`), `clientSource` (`In-Store|Online|Advertisement|Other`), `clientGSTIN`, `clientGSTName`.
- **Products Snapshot (`products[]`)**:
  - `inventoryId` (->`InventoryItem`, req), `productId`, `productName` (req), `productType`, `productQuantity` (min 1), `returnedQuantity` (default 0), `productPrice` (req), `costPrice`, `gst: { cgst, sgst, igst }`, `baseAmount`, `macIds: [String]`.
- **Financials**: `installationCharges`, `deliveryCharges`, `discount`, `totalBaseAmount`, `totalGSTAmount`, `totalAmount` (req), `orderPlatform` (`Online|Offline|Shopify`, default `Offline`).
- **Payment**: `paymentStatus` (`Pending|Partial|Paid|Refunded|Voided`), `modeOfPayment` (`Cash|UPI|Card|Bank Transfer|Cheque`), `paidAmount`, `remainingAmount`, `invoiceNumber`, `payments: [{ amount, mode, paidAt, note }]`.
- **Returns & Replacements**: `returnStatus` (`None|Partially Returned|Returned`), `returns: [ObjectId->SalesReturn]`, `replacementStatus` (`None|Partially Replaced|Replaced`), `replacements: [ObjectId->ProductReplacement]`, `cancellationReason`, `installationImage`.

### 2.2 `SalesReturn` (`models/SalesReturn.js`)
- `companyId`, `branchId`, `deliveryId` (->`ProductDelivery`), `clientId`, `returnNumber` (unique `RTN-YYYYMMDD-HHMMSS-XXX`), `returnedProducts: [{ inventoryId, productId, productName, quantity, condition ("Functional"|"Defective"), reason, amountRefunded }]`, `totalRefundAmount`, `actualCashRefunded`, `debtCancelled`, `returnDate`.

### 2.3 `ProductReplacement` (`models/ProductReplacement.js`)
- `companyId`, `branchId`, `deliveryId`, `clientId`, `replacementNumber` (unique `REP-YYYYMMDD-HHMMSS-XXX`), `returnedProduct: { inventoryId, productId, productName, quantity, condition, reason, unitPrice, totalCreditAmount }`, `replacementProduct: { inventoryId, productId, productName, quantity, unitPrice, totalDebitAmount }`, `priceDifference`, `amountCollected`, `amountRefunded`, `paymentMode`, `performedBy`, `replacementDate`.

---

## 3. Backend API Endpoints & Working Logic (`routes/productDeliveryRoutes.js`)

All routes are mounted under `/api` and protected by `authenticate`:

| Method & Path | Controller | Exact Backend Working & Side Effects |
| :--- | :--- | :--- |
| `POST /api/product-delivery/scan` | `scanProduct` | Looks up `InventoryItem` by `standardValues.BarcodeNumber` scoped to user's `companyId`/`branchId`. Returns `400 "Product out of stock"` if `quantity <= 0`. |
| `POST /api/product-delivery` | `createProductDelivery` | `upload.single("installationImage")`. Prevents duplicate `invoiceNumber` (non-cancelled). Atomically deducts `InventoryItem` stock via `$expr` (`quantity >= productQuantity`). Calculates per-item `baseAmount = price * qty`, `cgst`/`sgst`/`igst`, `totalAmount = totalBase + totalGST + installationCharges + deliveryCharges - discount`, `remainingAmount = max(totalAmount - paid, 0)`. Logs `StockMovement` (`Out`, `CUSTOMER_DELIVERY`), syncs Shopify stock, and reactivates `INACTIVE` client to `ACTIVE`. |
| `GET /api/product-delivery` | `getAllProductDeliveries` | Role-scoped list supporting `page`, `limit`, `search` (client/invoice/phone), `paymentStatus`, `status` (`deliveryStatus`), `fromDate`, `toDate`. |
| `GET /api/product-delivery/:id` | `getProductDeliveryById` | Returns single delivery with populated references. |
| `POST /api/product-delivery/payment/:id` | `addInstallmentPayment` | Rejects `amount <= 0`, `paymentStatus === "Paid"`, or `amount > remainingAmount`. Pushes `{ amount, mode, paidAt, note }` to `payments[]`, increments `paidAmount`, recomputes `remainingAmount`, sets `paymentStatus` to `"Paid"` (`0` remaining) or `"Partial"`. |
| `PUT /api/product-delivery/status/:id` | `updateProductDelivery` | `upload.single("installationImage")`. Updates `deliveryStatus`, `deliveryAddress`, client details, or installation photo. |
| `PUT /api/product-delivery/cancel/:id` | `deleteProductDelivery` | Rejects if already `Cancelled`. Atomically restores `productQuantity` back to `InventoryItem`, deletes `StockMovement.deleteMany({ deliveryId })`, sets `deliveryStatus = "Cancelled"` and `cancellationReason`. |
| `POST /api/product-delivery/return` | `createSalesReturn` | Rejects `Cancelled` delivery. Validates `qty <= (productQuantity - returnedQuantity)`. Functional returns atomically restore `InventoryItem` (`CUSTOMER_RETURN`); Defective returns create `DefectiveProduct` (`Quarantined`). Reduces `remainingAmount` first (`debtCancelled`), then `paidAmount` (`actualCashRefunded`). Updates `returnStatus` & `paymentStatus` (`Refunded` if `totalAmount === 0`). |
| `POST /api/product-delivery/replace` | `createProductReplacement` | Validates replacement stock `>= replaceQty`. Processes old item (`Functional` restock vs `DefectiveProduct` quarantine) and deducts replacement item (`PRODUCT_REPLACEMENT`). Computes `priceDifference = replacementDebit - returnedCredit`: collects cash if positive, or reduces debt / refunds cash if negative. |
| `GET /api/product-delivery/:id/replacements` | `getReplacementsByDelivery` | Lists all `ProductReplacement` records linked to `deliveryId`. |

---

## 4. Frontend Working Flow & Components (`ProductDetails.jsx` & Modals)

### 4.1 Main Workspace (`ProductDetails.jsx`)
1. **Initial Data Load**:
   - `GET /api/company/logo` → loads company name, phone, email, address, and logo for printable invoices.
   - `GET /api/product-delivery` → server-side paginated table (`page`, `limit`, `search`, `paymentStatus`, `status`, `fromDate`, `toDate`).
   - `GET /api/inventory` & `GET /api/clientInfo` → populates product and client dropdowns.
2. **Filter Bar**:
   - `SearchInput`, Client `SingleSelectDropdown`, Delivery Status `SingleSelectDropdown` (`Delivered`, `Pending`, `Replaced`, `Returned`, `Cancelled`, `Dispatched`, `Installed`), Payment Status filter, `DateRangeFilterCredence`, Clear Filters button, and `DownloadDropdown` (`useDownload` Excel/PDF).
3. **Create / Edit Bill Modal (`CustomResuable`)**:
   - **Client Auto-Fill & Credit Limit Check**: Selecting a client auto-fills `clientName`, `clientMobNumber`, `clientEmail`, `deliveryAddress`, `clientGSTIN`, `clientGSTName` and checks `if (clientCreditLimit > 0 && netTotal > (clientCreditLimit - clientOutstanding))` → blocks submission with warning.
   - **Multi-Product Rows**: Each row validates `requestedQuantity <= availableStock`, `requestedQuantity >= minOrderQuantity`, and no duplicate `inventoryId` across rows; supports `macIds[]` and per-row `CGST`/`SGST`/`IGST` %.
   - **Live Totals & Discount**: Supports `discountType: 'fixed' | 'percentage'` (rejects `> 100%`). When `paymentStatus === 'Paid'`, auto-populates `paidAmount = netTotal`.
   - **Submit (`handleFormSubmit`)**: Computes `totalBaseAmount`, `totalGSTAmount`, `discountAmount`, and calls `POST /api/product-delivery` (`postProductDetailsApi`).

### 4.2 Child Action Modals
1. **`PendingPaymentModal.jsx`**:
   - Shows Client, Total Amount, Paid Amount, Remaining Balance.
   - Submits `{ amount, mode, note }` to `POST /api/product-delivery/payment/:id` (`postProductPendingAmountApi`), then refreshes table.
2. **`UpdateBillStatusModal.jsx`** (3 Modes: `return` | `replace` | `cancel`):
   - **Return Tab**: Lists bill items with `maxQuantity = productQuantity - returnedQuantity`; user enters `quantity`, `condition` (`Functional`/`Defective`), `reason` → `POST /api/product-delivery/return`.
   - **Replace Tab**: Picks old item + replacement product from branch inventory (`react-select`), enters `replaceQty`, `replaceCondition`, `amountCollected`, `paymentMode` → `POST /api/product-delivery/replace`.
   - **Cancel Tab**: Enters `cancelReason` → `PUT /api/product-delivery/cancel/:id`.
3. **`SendBill.jsx`**:
   - Renders full GST Tax Invoice using `activeCompanyData` (logo, address, GSTIN) + `selectedInvoice` line items, tax breakdown, payment history, and print/download/share actions.
4. **`BarcodeModal.jsx` & `PrintLabelModal.jsx`**:
   - `BarcodeModal.jsx`: Renders `CODE128` barcode via `JsBarcode` for `invoiceNumber` / product metadata and provides one-click **Download Barcode PNG**.
   - `PrintLabelModal.jsx`: Formats printable shipping/product labels.
5. **`EditClientDetailsModal.jsx`**:
   - Updates delivery address / client snapshot / delivery status via `PUT /api/product-delivery/status/:id`.

---

## 5. Exact Replica Porting Checklist
1. **Dependencies**: `axios`, `react-bootstrap`, `react-select`, `lucide-react`, `react-hot-toast`, `jsbarcode`, `jspdf`, `jspdf-autotable`, `xlsx`.
2. **Backend Models Required**: `ProductDelivery`, `SalesReturn`, `ProductReplacement`, `InventoryItem`, `StockMovement`, `DefectiveProduct`, `Client` (`ClientInformation`), `Branch` (for optional Shopify sync).
3. **Concurrency Safety**: Keep the MongoDB aggregation-pipeline `findOneAndUpdate` with `$expr` on `InventoryItem.standardValues.quantity` so simultaneous bills never oversell stock.


---

## 6. Dedicated Frontend & Backend Workflow Diagrams

### 6.1 Frontend Component & State Flow Diagram (`ProductDetails.jsx`)
```mermaid
flowchart TD
    Mount["Mount ProductDetails.jsx"] --> InitFetch["Parallel Fetch: company/logo, product-delivery, inventory, clientInfo"]
    InitFetch --> Table["Render CustomTable + SmartPagination + Filters"]

    Table -->|"Search / Client / Status / Date"| Refetch["fetchProductDetails(page, limit)"]
    Refetch --> Table

    Table -->|"Export Excel / PDF"| Export["useDownload triggerDownload()"]

    Table -->|"+ Add Bill / Edit"| FormModal["Open CustomResuable Form Modal"]
    FormModal --> ClientPick["Select Client -> Auto-fill Contact + Check Credit Limit"]
    FormModal --> ProdPick["Add Products or Barcode Scan -> Check Stock, MinQty, Dupes, MAC IDs"]
    ProdPick --> Calc["Live Totals: Base + CGST/SGST/IGST + Install + Delivery - Discount"]
    Calc -->|"Paid status"| AutoPaid["Auto-fill paidAmount = grandTotal"]
    Calc --> Submit["handleFormSubmit -> POST /api/product-delivery"]
    Submit --> Refetch

    Table -->|"Add Payment"| PayModal["PendingPaymentModal -> POST /api/product-delivery/payment/:id"]
    PayModal --> Refetch

    Table -->|"Return / Replace / Cancel"| StatusModal["UpdateBillStatusModal"]
    StatusModal -->|"Return Tab"| RetAPI["POST /api/product-delivery/return"]
    StatusModal -->|"Replace Tab"| RepAPI["POST /api/product-delivery/replace"]
    StatusModal -->|"Cancel Tab"| CanAPI["PUT /api/product-delivery/cancel/:id"]
    RetAPI --> Refetch
    RepAPI --> Refetch
    CanAPI --> Refetch

    Table -->|"View / Share Bill"| BillModal["SendBill.jsx -> GST Invoice Print / PDF / Share"]
    Table -->|"Barcode"| BarModal["BarcodeModal.jsx -> JsBarcode CODE128 PNG"]
    Table -->|"Print Label"| LblModal["PrintLabelModal.jsx -> Shipping/Product Labels"]
    Table -->|"Edit Delivery"| EditModal["EditClientDetailsModal.jsx -> PUT /api/product-delivery/status/:id"]
```

### 6.2 Backend Request, Stock & Financial Flow Diagram (`productDeliveryRoutes.js`)
```mermaid
flowchart TD
    Req["Authenticated Request (authenticate JWT)"] --> Route{"Endpoint"}

    Route -->|"POST /product-delivery/scan"| Scan["Find InventoryItem by BarcodeNumber + Branch"]
    Scan -->|"qty <= 0"| ErrStock["400 Product out of stock"]
    Scan -->|"qty > 0"| OkScan["200 Return item details"]

    Route -->|"POST /product-delivery"| DupCheck{"Duplicate non-cancelled invoiceNumber?"}
    DupCheck -->|Yes| ReturnDup["200 Return existing delivery"]
    DupCheck -->|No| AtomicDeduct["Atomic findOneAndUpdate $expr: qty >= productQuantity -> $subtract"]
    AtomicDeduct -->|Fail| ErrConc["400 Concurrent stock failure"]
    AtomicDeduct -->|Success| CalcFin["Compute baseAmount, CGST/SGST/IGST, totalAmount, remainingAmount"]
    CalcFin --> SaveDel["Save ProductDelivery + Log StockMovement (Out, CUSTOMER_DELIVERY)"]
    SaveDel --> AsyncSide["Async: Sync Shopify Inventory + Reactivate INACTIVE Client"]

    Route -->|"POST /product-delivery/payment/:id"| PayVal{"0 < amount <= remaining & not Paid?"}
    PayVal -->|No| ErrPay["400 Invalid payment"]
    PayVal -->|Yes| PushPay["Push payments[], update paidAmount, remainingAmount, Partial/Paid"]

    Route -->|"PUT /product-delivery/cancel/:id"| CanCheck{"Not already Cancelled?"}
    CanCheck -->|Yes| Restore["Atomic $add stock back + Delete StockMovements + Set Cancelled"]

    Route -->|"POST /product-delivery/return"| RetLoop["For each returned item (qty <= purchased - returned)"]
    RetLoop -->|"Functional"| Restock["Atomic $add to InventoryItem + StockMovement (In, CUSTOMER_RETURN)"]
    RetLoop -->|"Defective"| Quar["Create DefectiveProduct (Quarantined)"]
    Restock --> RetFin["Reduce remainingAmount (debtCancelled), then paidAmount (actualCashRefunded)"]
    Quar --> RetFin
    RetFin --> SaveRet["Save SalesReturn (RTN-*) + Update returnStatus & paymentStatus"]

    Route -->|"POST /product-delivery/replace"| RepVal["Verify replacement stock >= replaceQty"]
    RepVal -->|"Old Functional"| RepIn1["Restock old item (CUSTOMER_RETURN)"]
    RepVal -->|"Old Defective"| RepIn2["Create DefectiveProduct (Quarantined)"]
    RepIn1 --> RepOut["Atomic $subtract replacement item (PRODUCT_REPLACEMENT)"]
    RepIn2 --> RepOut
    RepOut --> RepFin["Compute priceDifference = replacementDebit - returnedCredit -> Collect or Refund"]
    RepFin --> SaveRep["Save ProductReplacement (REP-*) + Update replacementStatus"]
```
