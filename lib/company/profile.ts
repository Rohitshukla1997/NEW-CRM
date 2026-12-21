import { z } from "zod";

export const GST_REGISTRATION_CATEGORIES = [
  { value: "REGISTERED_REGULAR", label: "Registered Regular", gstinRequired: true },
  { value: "REGISTERED_COMPOSITION", label: "Registered Composition", gstinRequired: true },
  { value: "UNREGISTERED", label: "Unregistered", gstinRequired: false },
  { value: "SEZ", label: "SEZ", gstinRequired: true },
  { value: "OVERSEAS", label: "Overseas", gstinRequired: false },
  { value: "DEEMED_EXPORT", label: "Deemed Export", gstinRequired: true },
  { value: "UIN_HOLDER", label: "UIN Holder", gstinRequired: true },
  { value: "TAX_DEDUCTOR", label: "Tax Deductor", gstinRequired: true },
  { value: "TAX_COLLECTOR", label: "Tax Collector", gstinRequired: true },
  { value: "INPUT_SERVICE_DISTRIBUTOR", label: "Input Service Distributor", gstinRequired: true },
] as const;

export type GstCategoryValue = (typeof GST_REGISTRATION_CATEGORIES)[number]["value"];

export const GST_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  GST_REGISTRATION_CATEGORIES.map((c) => [c.value, c.label])
);

export const GST_RATES = [0, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40] as const;

export const BANK_ACCOUNT_TYPES = [
  { value: "CURRENT", label: "Current" },
  { value: "SAVINGS", label: "Savings" },
  { value: "CASH_CREDIT", label: "Cash Credit" },
  { value: "OVERDRAFT", label: "Overdraft" },
] as const;

export type BankAccountTypeValue = (typeof BANK_ACCOUNT_TYPES)[number]["value"];

export const BANK_ACCOUNT_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  BANK_ACCOUNT_TYPES.map((t) => [t.value, t.label])
);

export const COUNTRIES = [
  "India",
  "United States",
  "United Kingdom",
  "United Arab Emirates",
  "Singapore",
  "Australia",
  "Canada",
  "Germany",
  "France",
  "Japan",
  "China",
  "Hong Kong",
  "Netherlands",
  "Switzerland",
  "Saudi Arabia",
  "Qatar",
  "Oman",
  "Bahrain",
  "Kuwait",
  "Nepal",
  "Bangladesh",
  "Sri Lanka",
  "Bhutan",
  "Malaysia",
  "Indonesia",
  "Thailand",
  "Vietnam",
  "Philippines",
  "South Korea",
  "New Zealand",
  "South Africa",
  "Ireland",
  "Italy",
  "Spain",
  "Sweden",
  "Norway",
  "Denmark",
  "Belgium",
  "Austria",
  "Poland",
  "Brazil",
  "Mexico",
  "Israel",
  "Turkey",
  "Egypt",
  "Nigeria",
  "Kenya",
] as const;

export const CURRENCIES = [
  { code: "INR", name: "Indian Rupee", symbol: "₹" },
  { code: "USD", name: "US Dollar", symbol: "$" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "AED", name: "UAE Dirham", symbol: "د.إ" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥" },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF" },
  { code: "SAR", name: "Saudi Riyal", symbol: "﷼" },
  { code: "QAR", name: "Qatari Riyal", symbol: "﷼" },
  { code: "OMR", name: "Omani Rial", symbol: "﷼" },
  { code: "BHD", name: "Bahraini Dinar", symbol: "BD" },
  { code: "KWD", name: "Kuwaiti Dinar", symbol: "KD" },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$" },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM" },
  { code: "THB", name: "Thai Baht", symbol: "฿" },
  { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp" },
  { code: "PHP", name: "Philippine Peso", symbol: "₱" },
  { code: "KRW", name: "South Korean Won", symbol: "₩" },
  { code: "ZAR", name: "South African Rand", symbol: "R" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$" },
  { code: "MXN", name: "Mexican Peso", symbol: "MX$" },
  { code: "SEK", name: "Swedish Krona", symbol: "kr" },
  { code: "NOK", name: "Norwegian Krone", symbol: "kr" },
  { code: "DKK", name: "Danish Krone", symbol: "kr" },
  { code: "PLN", name: "Polish Zloty", symbol: "zł" },
  { code: "NPR", name: "Nepalese Rupee", symbol: "रू" },
  { code: "BDT", name: "Bangladeshi Taka", symbol: "৳" },
  { code: "LKR", name: "Sri Lankan Rupee", symbol: "Rs" },
] as const;

export const INDIAN_STATES = [
  { name: "Andhra Pradesh", code: "37" },
  { name: "Arunachal Pradesh", code: "12" },
  { name: "Assam", code: "18" },
  { name: "Bihar", code: "10" },
  { name: "Chhattisgarh", code: "22" },
  { name: "Goa", code: "30" },
  { name: "Gujarat", code: "24" },
  { name: "Haryana", code: "06" },
  { name: "Himachal Pradesh", code: "02" },
  { name: "Jharkhand", code: "20" },
  { name: "Karnataka", code: "29" },
  { name: "Kerala", code: "32" },
  { name: "Madhya Pradesh", code: "23" },
  { name: "Maharashtra", code: "27" },
  { name: "Manipur", code: "14" },
  { name: "Meghalaya", code: "17" },
  { name: "Mizoram", code: "15" },
  { name: "Nagaland", code: "13" },
  { name: "Odisha", code: "21" },
  { name: "Punjab", code: "03" },
  { name: "Rajasthan", code: "08" },
  { name: "Sikkim", code: "11" },
  { name: "Tamil Nadu", code: "33" },
  { name: "Telangana", code: "36" },
  { name: "Tripura", code: "16" },
  { name: "Uttar Pradesh", code: "09" },
  { name: "Uttarakhand", code: "05" },
  { name: "West Bengal", code: "19" },
  { name: "Andaman and Nicobar Islands", code: "35" },
  { name: "Chandigarh", code: "04" },
  { name: "Dadra and Nagar Haveli and Daman and Diu", code: "26" },
  { name: "Delhi", code: "07" },
  { name: "Jammu and Kashmir", code: "01" },
  { name: "Ladakh", code: "38" },
  { name: "Lakshadweep", code: "31" },
  { name: "Puducherry", code: "34" },
] as const;

export function getCurrentFinancialYear(date = new Date()): string {
  const year = date.getFullYear();
  const startYear = date.getMonth() >= 3 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

export function suggestAbbreviation(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return "";
  if (cleaned.length === 1) {
    return cleaned[0].slice(0, 4).toUpperCase();
  }
  return cleaned
    .slice(0, 6)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function formatStructuredAddress(addr?: {
  line1?: string;
  line2?: string;
  city?: string;
  district?: string;
  state?: string;
  stateCode?: string;
  postalCode?: string;
  country?: string;
}): string {
  if (!addr) return "";
  const cityState = [addr.city, addr.district && addr.district !== addr.city ? addr.district : "", addr.state]
    .filter(Boolean)
    .join(", ");
  const withPin = [cityState, addr.postalCode].filter(Boolean).join(" - ");
  return [addr.line1, addr.line2, withPin, addr.country].filter(Boolean).join(", ");
}

export function maskAccountNumber(last4: string): string {
  const safe = (last4 || "").slice(-4);
  if (!safe) return "—";
  return `••••••••${safe}`;
}

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const UIN_REGEX = /^[0-9]{2}[0-9]{2}[A-Z]{3}[0-9]{5}[A-Z0-9]{3}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PHONE_REGEX = /^[+]?[0-9\s\-()]{7,20}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidGstinOrUin(value: string): boolean {
  const v = value.trim().toUpperCase();
  if (!v) return true;
  return v.length === 15 && (GSTIN_REGEX.test(v) || UIN_REGEX.test(v));
}

export function isValidPan(value: string): boolean {
  const v = value.trim().toUpperCase();
  if (!v) return true;
  return PAN_REGEX.test(v);
}

export function isValidIfsc(value: string): boolean {
  const v = value.trim().toUpperCase();
  return IFSC_REGEX.test(v);
}

export function isValidPhone(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  return PHONE_REGEX.test(v);
}

export function isValidEmail(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  return EMAIL_REGEX.test(v);
}

export function isValidWebsite(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  try {
    const url = new URL(v.startsWith("http://") || v.startsWith("https://") ? v : `https://${v}`);
    return Boolean(url.hostname && url.hostname.includes("."));
  } catch {
    return false;
  }
}

export function isGstCategoryRequiringGstin(category?: string): boolean {
  const found = GST_REGISTRATION_CATEGORIES.find((c) => c.value === category);
  return found ? found.gstinRequired : false;
}

export function isValidLogoDataUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith("https://") || value.startsWith("http://") || value.startsWith("/")) {
    return true;
  }
  const match = value.match(/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i);
  if (!match) return false;
  // ~1.5 MB raw image -> ~2 MB base64
  return value.length <= 2_100_000;
}

export const structuredAddressSchema = z.object({
  line1: z.string().trim().max(200).optional().default(""),
  line2: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().max(100).optional().default(""),
  district: z.string().trim().max(100).optional().default(""),
  state: z.string().trim().max(100).optional().default(""),
  stateCode: z.string().trim().max(10).optional().default(""),
  postalCode: z.string().trim().max(20).optional().default(""),
  country: z.string().trim().max(100).optional().default("India"),
});

export const bankAccountInputSchema = z.object({
  accountHolderName: z.string().trim().min(1, "Account holder name is required").max(150),
  bankName: z.string().trim().min(1, "Bank name is required").max(150),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{6,22}$/, "Account number must be 6 to 22 digits"),
  confirmAccountNumber: z.string().trim().optional(),
  ifscCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => IFSC_REGEX.test(v), "Enter a valid 11-character IFSC code (e.g., HDFC0001234)"),
  branchName: z.string().trim().max(150).optional().default(""),
  accountType: z.enum(["CURRENT", "SAVINGS", "CASH_CREDIT", "OVERDRAFT"]).default("CURRENT"),
  isDefault: z.boolean().optional().default(false),
});

export const bankAccountUpdateSchema = z.object({
  accountId: z.string().trim().min(1, "Account ID is required"),
  accountHolderName: z.string().trim().min(1, "Account holder name is required").max(150).optional(),
  bankName: z.string().trim().min(1, "Bank name is required").max(150).optional(),
  accountNumber: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^[0-9]{6,22}$/.test(v), "Account number must be 6 to 22 digits"),
  confirmAccountNumber: z.string().trim().optional(),
  ifscCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => IFSC_REGEX.test(v), "Enter a valid 11-character IFSC code (e.g., HDFC0001234)")
    .optional(),
  branchName: z.string().trim().max(150).optional(),
  accountType: z.enum(["CURRENT", "SAVINGS", "CASH_CREDIT", "OVERDRAFT"]).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const companyProfileSchema = z
  .object({
    name: z.string().trim().min(1, "Company name is required").max(200),
    abbreviation: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => !v || /^[A-Z0-9_-]{1,20}$/.test(v), "Abbreviation must be 1–20 letters, numbers, - or _")
      .optional(),
    companyCode: z.string().trim().max(40).optional(),
    parentCompanyId: z.string().trim().nullable().optional(),
    country: z.string().trim().max(100).optional().default("India"),
    defaultCurrency: z.string().trim().max(10).optional().default("INR"),
    currency: z.string().trim().max(10).optional(),
    companyLogo: z
      .string()
      .optional()
      .default("")
      .refine((v) => isValidLogoDataUrl(v || ""), "Logo must be a PNG, JPEG, WEBP, or SVG image under 1.5 MB"),
    description: z.string().trim().max(2000).optional().default(""),
    gstCategory: z
      .enum([
        "REGISTERED_REGULAR",
        "REGISTERED_COMPOSITION",
        "UNREGISTERED",
        "SEZ",
        "OVERSEAS",
        "DEEMED_EXPORT",
        "UIN_HOLDER",
        "TAX_DEDUCTOR",
        "TAX_COLLECTOR",
        "INPUT_SERVICE_DISTRIBUTOR",
      ])
      .optional()
      .default("UNREGISTERED"),
    gstin: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .optional()
      .default(""),
    pan: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .optional()
      .default(""),
    defaultGstRate: z.coerce
      .number()
      .refine((v) => (GST_RATES as readonly number[]).includes(v), "Select a valid GST rate")
      .optional()
      .default(18),
    dateOfEstablishment: z.string().trim().nullable().optional(),
    dateOfIncorporation: z.string().trim().nullable().optional(),
    registrationDetails: z.string().trim().max(2000).optional().default(""),
    financialYear: z.string().trim().optional(),
    phone: z.string().trim().optional().default(""),
    email: z.string().trim().optional().default(""),
    fax: z.string().trim().max(40).optional().default(""),
    website: z.string().trim().max(300).optional().default(""),
    address: z.string().trim().max(1000).optional(),
    state: z.string().trim().max(100).optional(),
    structuredAddress: structuredAddressSchema.optional(),
    isDefault: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.gstin && !isValidGstinOrUin(data.gstin)) {
      ctx.addIssue({
        code: "custom",
        path: ["gstin"],
        message: "Enter a valid 15-character GSTIN / UIN",
      });
    }
    if (isGstCategoryRequiringGstin(data.gstCategory) && !data.gstin) {
      ctx.addIssue({
        code: "custom",
        path: ["gstin"],
        message: `GSTIN / UIN is required for ${GST_CATEGORY_LABELS[data.gstCategory] || data.gstCategory}`,
      });
    }
    if (data.pan && !isValidPan(data.pan)) {
      ctx.addIssue({
        code: "custom",
        path: ["pan"],
        message: "Enter a valid 10-character PAN (e.g., ABCDE1234F)",
      });
    }
    if (data.phone && !isValidPhone(data.phone)) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Enter a valid phone number",
      });
    }
    if (data.email && !isValidEmail(data.email)) {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: "Enter a valid email address",
      });
    }
    if (data.website && !isValidWebsite(data.website)) {
      ctx.addIssue({
        code: "custom",
        path: ["website"],
        message: "Enter a valid website URL (e.g., https://example.com)",
      });
    }
  });
