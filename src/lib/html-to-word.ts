/**
 * Shared helper to export any printable HTML element as an editable Microsoft Word (.doc) file.
 * Embeds local/relative images as base64 data URIs so logos and signatures open offline in Word.
 */

async function inlineImages(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img) => {
      const rawSrc = img.getAttribute("src") || "";
      if (!rawSrc || rawSrc.startsWith("data:")) return;

      const absoluteUrl = rawSrc.startsWith("/")
        ? `${window.location.origin}${rawSrc}`
        : rawSrc;

      try {
        const res = await fetch(absoluteUrl);
        if (!res.ok) {
          img.setAttribute("src", absoluteUrl);
          return;
        }
        const blob = await res.blob();
        const dataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () =>
            resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => reject(new Error("FileReader failed"));
          reader.readAsDataURL(blob);
        });
        if (dataUri) {
          img.setAttribute("src", dataUri);
        } else {
          img.setAttribute("src", absoluteUrl);
        }
      } catch {
        img.setAttribute("src", absoluteUrl);
      }
    })
  );
}

export async function generateWordFromElement(
  element: HTMLElement,
  filename: string,
  orientation: "portrait" | "landscape" = "portrait"
): Promise<void> {
  const cloned = element.cloneNode(true) as HTMLElement;
  cloned.style.display = "block";
  cloned.classList.remove("hidden");

  await inlineImages(cloned);

  const pageSize = orientation === "landscape" ? "297mm 210mm" : "210mm 297mm";
  const pageOrientation =
    orientation === "landscape" ? "landscape" : "portrait";

  const wordHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${filename}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page Section1 {
      size: ${pageSize};
      mso-page-orientation: ${pageOrientation};
      margin: 10mm 12mm 10mm 12mm;
    }
    div.Section1 {
      page: Section1;
    }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #000000;
      background-color: #ffffff;
      margin: 0;
      padding: 0;
    }
    table {
      border-collapse: collapse;
    }
    .pdf-page {
      width: auto !important;
      height: auto !important;
      min-height: 0 !important;
      max-height: none !important;
      padding: 0 !important;
      margin: 0 0 12pt 0 !important;
      box-shadow: none !important;
      page-break-after: always;
    }
    .pdf-page:last-child {
      page-break-after: auto;
    }
  </style>
</head>
<body>
  <div class="Section1">
    ${cloned.innerHTML}
  </div>
</body>
</html>`;

  const blob = new Blob(["\ufeff", wordHtml], {
    type: "application/msword;charset=utf-8",
  });

  const safeName = filename.replace(/[/\\?%*:|"<>]/g, "_");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName.endsWith(".doc") ? safeName : `${safeName}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
