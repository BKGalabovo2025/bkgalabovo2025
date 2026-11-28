/**
 * Returns the normalized application base URL without trailing slash.
 */
export function getAppBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl) return envUrl.replace(/\/$/, "");

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/\/$/, "")}`;
  }

  return process.env.NODE_ENV === "development"
    ? "http://localhost:3000"
    : "https://bkgalabovo2025.vercel.app";
}
