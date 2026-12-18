import { Image as ImageIcon, Palette } from "lucide-react";
import Image from "next/image";

import { BentoCard } from "@/components/ui/bento-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSettingsStore } from "@/store/use-settings-store";

const inputClass =
  "h-11 rounded-xl border-border/80 bg-zinc-50/50 dark:bg-zinc-900/50 text-sm font-light shadow-none focus-visible:ring-primary";
const labelClass =
  "text-[11px] font-medium uppercase tracking-widest text-zinc-400";

export function BrandingTab() {
  const { formData, handleInputChange } = useSettingsStore();
  const bkgData = formData["bkgalabovo"] || {};
  const rzData = formData["recoveryzone"] || {};

  return (
    <div className="grid grid-cols-1 gap-4">
      <BentoCard className="space-y-5 border-zinc-200/80 bg-white p-4.5 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center gap-3">
          <Palette className="size-5 text-primary" strokeWidth={1.5} />
          <h3 className="text-xl font-light text-zinc-900 sm:text-2xl dark:text-white">
            Брандиране и Цветове
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="brand-logo-light" className={labelClass}>
              Лого на клуба (Светла тема)
            </Label>
            <div className="flex gap-3">
              <Input
                id="brand-logo-light"
                value={bkgData.logo || ""}
                onChange={(e) =>
                  handleInputChange("bkgalabovo", "logo", e.target.value)
                }
                placeholder="/icons/LOGO.jpg"
                className={inputClass}
              />
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-zinc-100 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
                {bkgData.logo ? (
                  <div className="relative size-7">
                    <Image
                      src={bkgData.logo}
                      alt="Logo"
                      fill
                      sizes="28px"
                      className="object-contain"
                      unoptimized
                    />
                  </div>
                ) : (
                  <ImageIcon className="size-4 text-zinc-400" />
                )}
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-logo-dark" className={labelClass}>
              Лого на клуба (Тъмна тема)
            </Label>
            <div className="flex gap-3">
              <Input
                id="brand-logo-dark"
                value={bkgData.logo || ""}
                onChange={(e) =>
                  handleInputChange("bkgalabovo", "logo", e.target.value)
                }
                placeholder="/icons/LOGO.jpg"
                className={inputClass}
              />
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-zinc-100 bg-zinc-900 dark:border-zinc-800">
                {bkgData.logo ? (
                  <div className="relative size-7">
                    <Image
                      src={bkgData.logo}
                      alt="Logo Dark"
                      fill
                      sizes="28px"
                      className="object-contain"
                      unoptimized
                    />
                  </div>
                ) : (
                  <ImageIcon className="size-4 text-zinc-600" />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="brand-rz-logo" className={labelClass}>
              Лого Recovery Zone
            </Label>
            <div className="flex gap-3">
              <Input
                id="brand-rz-logo"
                value={rzData.logo || ""}
                onChange={(e) =>
                  handleInputChange("recoveryzone", "logo", e.target.value)
                }
                placeholder="/recovery-logo.png"
                className={inputClass}
              />
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-zinc-100 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
                {rzData.logo ? (
                  <div className="relative size-7">
                    <Image
                      src={rzData.logo}
                      alt="Recovery Logo"
                      fill
                      sizes="28px"
                      className="object-contain"
                      unoptimized
                    />
                  </div>
                ) : (
                  <ImageIcon className="size-4 text-zinc-400" />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="brand-primary-color" className={labelClass}>
              Основен Цвят (Primary)
            </Label>
            <div className="flex gap-3">
              <Input
                id="brand-primary-color"
                type="color"
                value={bkgData.primaryColor || "#0ea5e9"}
                onChange={(e) =>
                  handleInputChange(
                    "bkgalabovo",
                    "primaryColor",
                    e.target.value
                  )
                }
                className="size-11 shrink-0 cursor-pointer p-1"
              />
              <Input
                value={bkgData.primaryColor || "#0ea5e9"}
                onChange={(e) =>
                  handleInputChange(
                    "bkgalabovo",
                    "primaryColor",
                    e.target.value
                  )
                }
                className={inputClass}
              />
            </div>
          </div>
        </div>
      </BentoCard>
    </div>
  );
}
