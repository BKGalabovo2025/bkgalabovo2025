import { CertificateType } from "@/types/certificates";

export interface CachedVoucherTemplate {
  filePreviewUrl?: string | null;
  remoteFileUrl?: string | null;
  fileName?: string;
  fileType?: "pdf" | "image";
  docType?: CertificateType;
  purpose?: string;
  totalSessions?: number;
  validityMode?: "30" | "60" | "custom_date";
  customExpiryDate?: string;
  recipientInstitution?: string;
  clubLogoUrl?: string;
  selectedSponsorIds?: string[];
  additionalPartnerLogos?: Array<{ name: string; logoUrl: string }>;
}

export function readTemplateCache(
  siteId: string
): CachedVoucherTemplate | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`bkg_cached_voucher_template_${siteId}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function writeTemplateCache(
  siteId: string,
  data: Partial<CachedVoucherTemplate>
): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readTemplateCache(siteId) || {};
    const updated = { ...existing, ...data };
    localStorage.setItem(
      `bkg_cached_voucher_template_${siteId}`,
      JSON.stringify(updated)
    );
  } catch {
    // ignore quota
  }
}
