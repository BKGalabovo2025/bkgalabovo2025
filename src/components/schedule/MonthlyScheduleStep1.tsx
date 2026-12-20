"use client";

import { MapPin, Tag, Type } from "lucide-react";
import { UseFormReturn } from "react-hook-form";

import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { MonthlyScheduleFormData } from "./monthly-schedule-types";

interface MonthlyScheduleStep1Props {
  form: UseFormReturn<MonthlyScheduleFormData>;
  isActive: boolean;
  onKeyDown: (e: React.KeyboardEvent) => void;
}

export function MonthlyScheduleStep1({
  form,
  isActive,
  onKeyDown,
}: MonthlyScheduleStep1Props) {
  return (
    <div
      className={cn(
        "space-y-6 transition-all duration-500",
        isActive ? "block opacity-100" : "hidden opacity-0"
      )}
    >
      <FormField
        control={form.control}
        name="type"
        render={({ field }) => (
          <FormItem>
            <FormLabel className="mb-2 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
              <Tag className="size-3" /> Тип събитие
            </FormLabel>
            <FormControl>
              <select
                id="monthly-schedule-type"
                name="type"
                className="h-12 w-full rounded-2xl border-border/70 bg-muted/40 px-4 text-sm font-light transition-all focus:border-zinc-200 focus:ring-0 dark:text-zinc-100"
                value={field.value || "training"}
                onChange={(e) => field.onChange(e.target.value)}
              >
                <option value="training">Тренировка</option>
                <option value="competition">Състезание</option>
                <option value="camp">Лагер</option>
                <option value="event">Събитие</option>
                <option value="other">Друго</option>
              </select>
            </FormControl>
            <FormMessage className="text-[10px] font-medium tracking-widest text-rose-500 uppercase" />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="title"
        render={({ field }) => (
          <FormItem>
            <FormLabel className="mb-2 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
              <Type className="size-3" /> Име на събитието / Група
            </FormLabel>
            <FormControl>
              <Input
                id="monthly-schedule-title"
                placeholder="напр. Тренировка - Група А"
                className="h-12 rounded-2xl border-border/70 bg-muted/40 text-sm font-light transition-all focus:border-zinc-200 focus:ring-0 dark:text-zinc-100"
                onKeyDown={onKeyDown}
                {...field}
              />
            </FormControl>
            <FormMessage className="text-[10px] font-medium tracking-widest text-rose-500 uppercase" />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="location"
        render={({ field }) => (
          <FormItem>
            <FormLabel className="mb-2 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
              <MapPin className="size-3" /> Място / Корт
            </FormLabel>
            <FormControl>
              <Input
                id="monthly-schedule-location"
                placeholder="напр. Зала Енергетик"
                className="h-12 rounded-2xl border-border/70 bg-muted/40 text-sm font-light transition-all focus:border-zinc-200 focus:ring-0 dark:text-zinc-100"
                onKeyDown={onKeyDown}
                {...field}
              />
            </FormControl>
            <FormMessage className="text-[10px] font-medium tracking-widest text-rose-500 uppercase" />
          </FormItem>
        )}
      />
    </div>
  );
}
