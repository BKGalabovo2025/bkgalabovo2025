import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: vi.fn(),
}));

import { validateMedicalCertificateDataUrl } from "@/lib/medical-upload";

describe("Medical Certificate Upload Security (A4-SEC-004)", () => {
  it("rejects SVG and HTML data URLs (Stored XSS protection)", () => {
    const svgData = `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`;
    const htmlData = `data:text/html;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`;

    expect(() => validateMedicalCertificateDataUrl(svgData)).toThrow(
      "Неразрешен тип файл"
    );
    expect(() => validateMedicalCertificateDataUrl(htmlData)).toThrow(
      "Неразрешен тип файл"
    );
  });

  it("accepts valid JPEG and PDF data URLs", () => {
    const jpegData = `data:image/jpeg;base64,${Buffer.from("fake-jpeg").toString("base64")}`;
    const pdfData = `data:application/pdf;base64,${Buffer.from("%PDF-1.4").toString("base64")}`;

    expect(validateMedicalCertificateDataUrl(jpegData)).toMatchObject({
      mimeType: "image/jpeg",
      ext: "jpg",
    });
    expect(validateMedicalCertificateDataUrl(pdfData)).toMatchObject({
      mimeType: "application/pdf",
      ext: "pdf",
    });
  });
});
