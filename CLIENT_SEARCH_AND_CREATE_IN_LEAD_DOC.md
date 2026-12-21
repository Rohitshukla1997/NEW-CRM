# Client Search Autocomplete & Auto-Create in Add Lead — Full Working Document (Frontend + Backend)

This document contains the **complete, ready-to-use frontend and backend implementation** for:
1. **Live Client Search & Autocomplete** inside the Add Lead form (`client_name` / `mapping === "client_name"` input box).
2. **Auto-Fill** of mapped client fields (`client_name`, `client_phone`, `client_email`, `client_address`) when an existing client is selected.
3. **Seamless Client Auto-Creation & Deduplication** on the backend when a new client is entered (or smart diff-update + lead sync when an existing client's details change).

---

## 1. End-to-End Working Flow

```text
User types in Client Name input (Add Lead Dialog)
   │
   ├──► useDebounce(clientSearchQuery, 300ms)
   │       │
   │       ▼
   │    GET /api/client/lookup?branchId=...&search=...&limit=8
   │       │
   │       ├── Match Found ──► User clicks client in dropdown
   │       │                      └──► Sets selectedClientId + selectedClientObj
   │       │                           Auto-fills phone, email, address fields
   │       │                           Shows green "Linked" badge
   │       │
   │       └── No Match ─────► User keeps typing phone/email/address in same form
   │                           (selectedClientId stays empty)
   │
   ▼
User clicks Submit ──► POST /api/lead { customData, clientId?, formId, ... }
   │
   ├──► Backend extracts name, phone, email, address from customData
   ├──► Check A: If clientId provided, verify Client exists in same branch
   ├──► Check B: Else search Client by phone or email in same branch
   │       ├── Found ──► Diff-update Client if fields changed + sync linked Leads
   │       └── Not Found ──► Client.create(...) automatically in same branch
   └──► Lead.create({ ..., clientId: resolvedClientId })
```

---

## 2. Backend Implementation (Express + TypeScript + Mongoose)

### 2.1 Route Registration (`src/modules/ClientsModule/client.route.ts`)
> **Important**: Register `/lookup` **before** `/:id` so Express does not treat `"lookup"` as an `:id` parameter.

```ts
import express from "express";
import {
  createClient,
  getClients,
  getClientById,
  updateClient,
  deleteClient,
  bulkDeleteClients,
  lookupClients,
} from "./client.controller";
import { authenticate } from "../../middlewares/auth.middleware";

const router = express.Router();

router.post("/", authenticate, createClient);
router.post("/bulk-delete", authenticate, bulkDeleteClients);
router.get("/", authenticate, getClients);
router.get("/lookup", authenticate, lookupClients); // Must be before /:id
router.get("/:id", authenticate, getClientById);
router.put("/:id", authenticate, updateClient);
router.delete("/:id", authenticate, deleteClient);

export default router;
```

### 2.2 Client Lookup Controller (`src/modules/ClientsModule/client.controller.ts`)
```ts
// 🔍 Lookup Clients for autocomplete & real-time deduplication (Strictly scoped to branch)
export const lookupClients = async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const branchId = (req.query.branchId as string) || user.branchId;

    if (!branchId || typeof branchId !== "string") {
      return res.status(400).json({
        success: false,
        message: "branchId is required for client lookup",
      });
    }

    const { search, phone, email } = req.query as {
      search?: string;
      phone?: string;
      email?: string;
    };

    const query: any = {
      branchId: new mongoose.Types.ObjectId(branchId),
    };

    if (phone && phone.trim()) {
      query.phone = phone.trim();
    } else if (email && email.trim()) {
      query.email = email.trim();
    } else if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { clientName: { $regex: s, $options: "i" } },
        { phone: { $regex: s, $options: "i" } },
        { email: { $regex: s, $options: "i" } },
      ];
    }

    const limit = parseInt(req.query.limit as string) || 10;

    const clients = await Client.find(query)
      .select("clientName phone email address companyId branchId")
      .limit(limit)
      .lean();

    return res.status(200).json({
      success: true,
      count: clients.length,
      data: clients,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: "Error looking up clients",
      error: error.message,
    });
  }
};
```

### 2.3 Lead Creation + Client Resolution & Auto-Create (`src/modules/lead/lead.controller.ts`)
```ts
export const createLead = async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const hierarchy = buildHierarchyData(user);
    const targetBranchId = hierarchy.branchId || req.body.branchId || user.branchId;

    let activeForm = null;
    if (targetBranchId) {
      activeForm = await CustomFormService.getActiveFormForBranch(targetBranchId.toString());
    }

    if (user.role !== "superadmin" && !activeForm) {
      return res.status(400).json({
        success: false,
        message: "Lead creation blocked: No lead form has been assigned to this branch yet.",
      });
    }

    const customData = req.body.customData || {};

    // 1. Validate required dynamic form fields
    if (activeForm) {
      const missingFields: string[] = [];
      for (const field of activeForm.fields) {
        if (field.required) {
          const value = customData[field.id];
          if (
            value === undefined ||
            value === null ||
            (typeof value === "string" && value.trim() === "")
          ) {
            missingFields.push(field.label);
          }
        }
      }
      if (missingFields.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Validation Error: The following required fields are missing: ${missingFields.join(", ")}`,
        });
      }
    }

    // 2. Extract Client Attributes from customData (semantic mapping + fallback keys)
    let extractedClientName = "";
    let extractedClientPhone = "";
    let extractedClientEmail = "";
    let extractedClientAddress = "";

    if (activeForm?.fields) {
      for (const field of activeForm.fields) {
        const val = customData[field.id];
        if (val !== undefined && val !== null && val !== "") {
          const strVal = String(val).trim();
          const fId = (field.id || "").toLowerCase();
          const fLabel = (field.label || "").toLowerCase();

          if (field.mapping === "client_name") extractedClientName = strVal;
          else if (!extractedClientName && (fId === "client_name" || fId === "name" || fLabel.includes("client name"))) {
            extractedClientName = strVal;
          }

          if (field.mapping === "client_phone") extractedClientPhone = strVal;
          else if (!extractedClientPhone && (field.type === "phone" || fId === "client_phone" || fId === "phone" || fLabel.includes("phone") || fLabel.includes("mobile"))) {
            extractedClientPhone = strVal;
          }

          if (field.mapping === "client_email") extractedClientEmail = strVal;
          else if (!extractedClientEmail && (field.type === "email" || fId === "client_email" || fId === "email" || fLabel.includes("email"))) {
            extractedClientEmail = strVal;
          }

          if (field.mapping === "client_address") extractedClientAddress = strVal;
          else if (!extractedClientAddress && (fId === "client_address" || fId === "address" || fId === "city" || fLabel.includes("address") || fLabel.includes("city"))) {
            extractedClientAddress = strVal;
          }
        }
      }
    }

    // Fallbacks from customData / root body
    if (!extractedClientName) {
      extractedClientName = String(customData.client_name || customData.name || req.body.name || "").trim();
    }
    if (!extractedClientPhone) {
      extractedClientPhone = String(customData.client_phone || customData.phone || req.body.phone || "").trim();
    }
    if (!extractedClientEmail) {
      extractedClientEmail = String(customData.client_email || customData.email || req.body.email || "").trim();
    }
    if (!extractedClientAddress) {
      extractedClientAddress = String(customData.client_address || customData.address || customData.city || req.body.city || req.body.address || "").trim();
    }

    // 3. Client Resolution, Deduplication & Auto-Creation (Scoped to Branch)
    let resolvedClientId = req.body.clientId;
    let clientDoc: any = null;

    if (targetBranchId) {
      const branchObjId = new mongoose.Types.ObjectId(targetBranchId.toString());

      // Check A: Explicit clientId passed from frontend dropdown selection
      if (resolvedClientId && mongoose.Types.ObjectId.isValid(resolvedClientId)) {
        clientDoc = await Client.findOne({
          _id: new mongoose.Types.ObjectId(resolvedClientId),
          branchId: branchObjId,
        });
      }

      // Check B: Deduplicate by phone or email in this branch if no clientId matched
      if (!clientDoc && (extractedClientPhone || extractedClientEmail)) {
        const dedupConditions: any[] = [];
        if (extractedClientPhone) dedupConditions.push({ phone: extractedClientPhone });
        if (extractedClientEmail) dedupConditions.push({ email: extractedClientEmail });

        clientDoc = await Client.findOne({
          branchId: branchObjId,
          $or: dedupConditions,
        });
      }

      if (clientDoc) {
        // Existing Client Found -> Diff-update & sync linked leads
        resolvedClientId = clientDoc._id;
        const diffUpdates: Record<string, any> = {};
        if (extractedClientName && extractedClientName !== clientDoc.clientName) diffUpdates.clientName = extractedClientName;
        if (extractedClientPhone && extractedClientPhone !== clientDoc.phone) diffUpdates.phone = extractedClientPhone;
        if (extractedClientEmail && extractedClientEmail !== clientDoc.email) diffUpdates.email = extractedClientEmail;
        if (extractedClientAddress && extractedClientAddress !== clientDoc.address) diffUpdates.address = extractedClientAddress;

        if (Object.keys(diffUpdates).length > 0) {
          clientDoc = await Client.findByIdAndUpdate(clientDoc._id, { $set: diffUpdates }, { new: true });
          if (clientDoc) {
            await Lead.updateMany(
              { clientId: clientDoc._id },
              {
                $set: {
                  name: clientDoc.clientName,
                  phone: clientDoc.phone,
                  email: clientDoc.email,
                  city: clientDoc.address,
                  "customData.client_name": clientDoc.clientName,
                  "customData.client_phone": clientDoc.phone,
                  "customData.client_email": clientDoc.email,
                  "customData.client_address": clientDoc.address,
                },
              }
            );
          }
        }
      } else if (extractedClientName || extractedClientPhone) {
        // No Client Found -> Auto-create new Client master record in this branch
        const targetCompanyId = hierarchy.companyId || req.body.companyId;
        clientDoc = await Client.create({
          clientName: extractedClientName || `Client ${extractedClientPhone}`,
          phone: extractedClientPhone || undefined,
          email: extractedClientEmail || undefined,
          address: extractedClientAddress || undefined,
          companyId: targetCompanyId ? new mongoose.Types.ObjectId(targetCompanyId.toString()) : undefined,
          branchId: branchObjId,
          supervisorId: hierarchy.supervisorId,
          salesmanId: hierarchy.salesmanId,
          createdById: user.id,
          createdByRole: user.role,
        });
        resolvedClientId = clientDoc._id;
      }
    }

    // 4. Create Lead linked to resolvedClientId
    const leadTitle =
      req.body.leadTitle ||
      customData.lead_title ||
      customData.title ||
      extractedClientName ||
      "New Lead";

    const lead = await Lead.create({
      ...hierarchy,
      branchId: targetBranchId ? new mongoose.Types.ObjectId(targetBranchId.toString()) : hierarchy.branchId,
      status: req.body.status || "new",
      clientId: resolvedClientId || undefined,
      leadTitle,
      name: extractedClientName || undefined,
      phone: extractedClientPhone || undefined,
      email: extractedClientEmail || undefined,
      city: extractedClientAddress || undefined,
      customData,
      formId: activeForm ? activeForm._id : undefined,
      formVersion: activeForm ? activeForm.version : 1,
      notes: req.body.notes,
      createdById: user.id,
      createdByRole: user.role,
    });

    return res.status(201).json({ success: true, data: lead });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
```

---

## 3. Frontend Implementation (Next.js + React Query + Tailwind)

### 3.1 Debounce Hook (`hooks/use-debounce.ts`)
```ts
import { useEffect, useState } from "react";

export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}
```

### 3.2 Client Lookup Service (`service/clientinfo-service.ts`)
```ts
lookup: async (params: {
  branchId: string;
  search?: string;
  phone?: string;
  email?: string;
  limit?: number;
}): Promise<{
  success: boolean;
  count: number;
  data: Array<{
    _id: string;
    clientName: string;
    phone?: string;
    email?: string;
    address?: string;
    companyId: string;
    branchId: string;
  }>;
}> => {
  return await leadApi.get<void, any>("/client/lookup", { params });
},
```

### 3.3 React Query Hook (`hooks/use-clientinfo.ts`)
```ts
export function useClientLookup(
  params: {
    branchId: string;
    search?: string;
    phone?: string;
    email?: string;
    limit?: number;
  },
  options?: { enabled?: boolean }
) {
  const isEnabled = options?.enabled !== undefined ? options.enabled : !!params.branchId;

  return useQuery({
    queryKey: ["clients", "lookup", params],
    queryFn: () => clientinfoService.lookup(params),
    enabled: isEnabled,
    staleTime: 1000 * 30, // 30s cache
  });
}
```

### 3.4 Searchable Client Input + Auto-Fill Inside Add Lead (`lead-form-dialog.tsx`)

```tsx
// 1. State & Debounced Lookup
const [selectedClientId, setSelectedClientId] = useState<string>("");
const [selectedClientObj, setSelectedClientObj] = useState<any>(null);
const [clientSearchQuery, setClientSearchQuery] = useState("");
const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
const searchDropdownRef = useRef<HTMLDivElement>(null);
const debouncedClientSearch = useDebounce(clientSearchQuery, 300);

const { data: clientLookupRes, isLoading: isSearchingClients } = useClientLookup(
  {
    branchId: effectiveBranchId || "",
    search: debouncedClientSearch,
    limit: 8,
  },
  {
    enabled:
      open &&
      step === 2 &&
      !!effectiveBranchId &&
      debouncedClientSearch.trim().length >= 1 &&
      !selectedClientObj,
  }
);

const clientResults = clientLookupRes?.data || [];

// 2. Close dropdown on outside click
useEffect(() => {
  const handleClickOutside = (e: MouseEvent) => {
    if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
      setIsSearchDropdownOpen(false);
    }
  };
  document.addEventListener("mousedown", handleClickOutside);
  return () => document.removeEventListener("mousedown", handleClickOutside);
}, []);

// 3. Select existing client & auto-fill mapped fields
const handleSelectClient = (client: any) => {
  setSelectedClientId(client._id);
  setSelectedClientObj(client);
  setIsSearchDropdownOpen(false);
  setClientSearchQuery("");

  if (activeForm?.fields) {
    setFormData((prev) => {
      const next = { ...prev };
      for (const field of activeForm.fields) {
        if ((field.mapping === "client_name" || field.id === "client_name") && client.clientName) {
          next[field.id] = client.clientName;
        } else if ((field.mapping === "client_phone" || field.id === "client_phone") && client.phone) {
          next[field.id] = client.phone;
        } else if ((field.mapping === "client_email" || field.id === "client_email") && client.email) {
          next[field.id] = client.email;
        } else if ((field.mapping === "client_address" || field.id === "client_address") && client.address) {
          next[field.id] = client.address;
        }
      }
      return next;
    });
    toast.success(`Client "${client.clientName}" selected and details auto-filled.`);
  }
};

// 4. JSX inside the dynamic form field loop for client_name
const isClientNameField = field.id === "client_name" || field.mapping === "client_name";

<div className="relative" ref={isClientNameField ? searchDropdownRef : undefined}>
  <Input
    type="text"
    value={formData[field.id] || ""}
    onChange={(e) => {
      handleFieldChange(field.id, e.target.value);
      if (isClientNameField) {
        setClientSearchQuery(e.target.value);
        setIsSearchDropdownOpen(true);
        if (selectedClientObj) {
          setSelectedClientId("");
          setSelectedClientObj(null);
        }
      }
    }}
    onFocus={() => {
      if (isClientNameField) setIsSearchDropdownOpen(true);
    }}
    placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}...`}
    className={`bg-white border-slate-300 text-slate-900 h-9 text-xs rounded-lg ${
      isClientNameField && isSearchingClients ? "pr-9" : ""
    }`}
  />
  {isClientNameField && isSearchingClients && (
    <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 size-3.5 animate-spin text-slate-400" />
  )}

  {isClientNameField && isSearchDropdownOpen && debouncedClientSearch.trim().length >= 1 && (
    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-50 max-h-56 overflow-y-auto divide-y divide-slate-100">
      {clientResults.length > 0 ? (
        clientResults.map((c) => (
          <div
            key={c._id}
            onClick={() => handleSelectClient(c)}
            className="p-2.5 hover:bg-slate-50 cursor-pointer flex items-center justify-between transition-colors gap-2"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">{c.clientName}</div>
              <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap">
                {c.phone && <span>📞 {c.phone}</span>}
                {c.email && <span>✉️ {c.email}</span>}
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" className="text-[11px] h-7 px-2.5">
              Select
            </Button>
          </div>
        ))
      ) : !isSearchingClients ? (
        <div className="p-3 text-center text-xs text-slate-500">
          No existing client found matching "{debouncedClientSearch}".
        </div>
      ) : null}
    </div>
  )}
</div>
```

### 3.5 Form Submit Payload (`handleSubmit`)
When submitting the form, send `clientId: selectedClientId || undefined` along with `customData: formData`. If `selectedClientId` is empty, the backend automatically creates (or deduplicates by phone/email) the `Client` record and links it to the new `Lead`.
