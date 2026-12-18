import { Building2, Globe, Mail, MapPin, Phone } from "lucide-react";

import { InstagramIcon } from "@/components/icons/social-icons";
import { BentoCard } from "@/components/ui/bento-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSettingsStore } from "@/store/use-settings-store";

const inputClass =
  "h-11 rounded-xl border-border/80 bg-zinc-50/50 dark:bg-zinc-900/50 text-sm font-light shadow-none focus-visible:ring-primary";
const labelClass =
  "text-[11px] font-medium uppercase tracking-widest text-zinc-400";

export function GeneralTab() {
  const { formData, handleInputChange } = useSettingsStore();
  const bkgData = formData["bkgalabovo"] || {};

  return (
    <div className="grid grid-cols-1 gap-4">
      <BentoCard className="space-y-5 border-zinc-200/80 bg-white p-4.5 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center gap-3">
          <Building2 className="size-5 text-primary" strokeWidth={1.5} />
          <h3 className="text-xl font-light text-zinc-900 sm:text-2xl dark:text-white">
            Информация за Клуба
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="club-name" className={labelClass}>
              Име на клуба
            </Label>
            <Input
              id="club-name"
              value={bkgData.name || ""}
              onChange={(e) =>
                handleInputChange("bkgalabovo", "name", e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="club-email" className={labelClass}>
              <Mail className="mr-1 inline size-3" />
              Официален Имейл
            </Label>
            <Input
              id="club-email"
              value={bkgData.email || ""}
              onChange={(e) =>
                handleInputChange("bkgalabovo", "email", e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="club-phone" className={labelClass}>
              <Phone className="mr-1 inline size-3" />
              Телефон за връзка
            </Label>
            <Input
              id="club-phone"
              value={bkgData.phone || ""}
              onChange={(e) =>
                handleInputChange("bkgalabovo", "phone", e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="club-website" className={labelClass}>
              <Globe className="mr-1 inline size-3" />
              Уебсайт
            </Label>
            <Input
              id="club-website"
              value={bkgData.website || ""}
              onChange={(e) =>
                handleInputChange("bkgalabovo", "website", e.target.value)
              }
              placeholder="https://bkgalabovo.alle.bg/"
              className={inputClass}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="club-hall-name" className={labelClass}>
              <Building2 className="mr-1 inline size-3" />
              Спортна зала / Комплекс (Пълно наименование)
            </Label>
            <Input
              id="club-hall-name"
              value={bkgData.hallName || ""}
              onChange={(e) =>
                handleInputChange("bkgalabovo", "hallName", e.target.value)
              }
              placeholder="напр. Спортен комплекс „Енергетик“ град Гълъбово"
              className={inputClass}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="club-address" className={labelClass}>
              <MapPin className="mr-1 inline size-3" />
              Адрес
            </Label>
            <Input
              id="club-address"
              value={bkgData.address || ""}
              onChange={(e) =>
                handleInputChange("bkgalabovo", "address", e.target.value)
              }
              placeholder="ул. Александър Стамболийски 41, 6280 Гълъбово, България"
              className={inputClass}
            />
          </div>
        </div>
        <div className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <p className="mb-4 text-[11px] font-medium tracking-widest text-zinc-400 uppercase">
            Социални мрежи
          </p>
          <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="club-instagram" className={labelClass}>
                <InstagramIcon className="mr-1 inline size-3 text-pink-500" />
                Instagram
              </Label>
              <Input
                id="club-instagram"
                value={bkgData.instagram || ""}
                onChange={(e) =>
                  handleInputChange("bkgalabovo", "instagram", e.target.value)
                }
                placeholder="https://www.instagram.com/badminton.galabovo/"
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="club-facebook" className={labelClass}>
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="mr-1 inline size-3 text-blue-600"
                >
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path>
                </svg>
                Facebook Група
              </Label>
              <Input
                id="club-facebook"
                value={bkgData.facebookGroup || ""}
                onChange={(e) =>
                  handleInputChange(
                    "bkgalabovo",
                    "facebookGroup",
                    e.target.value
                  )
                }
                placeholder="https://www.facebook.com/groups/..."
                className={inputClass}
              />
            </div>
          </div>
        </div>
      </BentoCard>
    </div>
  );
}
