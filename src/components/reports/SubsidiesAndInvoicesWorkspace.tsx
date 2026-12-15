"use client";

import { Landmark, Receipt } from "lucide-react";
import React, { useState } from "react";

import InvoicesWarehouseClient from "@/components/accounting/InvoicesWarehouseClient";
import SubsidiesReport from "@/components/reports/subsidies-report";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface SubsidiesAndInvoicesWorkspaceProps {
  siteId?: string;
  defaultTab?: "subsidies" | "invoices";
}

export function SubsidiesAndInvoicesWorkspace({
  siteId = "bkgalabovo",
  defaultTab = "subsidies",
}: SubsidiesAndInvoicesWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<"subsidies" | "invoices">(
    defaultTab
  );
  const [subsidiesRefreshKey, setSubsidiesRefreshKey] = useState(0);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => setActiveTab(v as "subsidies" | "invoices")}
      className="w-full space-y-5"
    >
      <TabsList className="h-10 rounded-xl border border-zinc-200/80 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900">
        <TabsTrigger
          value="subsidies"
          className="h-full gap-2 rounded-lg px-4 text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:shadow-2xs dark:data-[state=active]:bg-zinc-800 dark:data-[state=active]:text-indigo-300"
        >
          <Landmark className="size-3.5" />
          Конструктор за субсидии
        </TabsTrigger>
        <TabsTrigger
          value="invoices"
          className="h-full gap-2 rounded-lg px-4 text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:shadow-2xs dark:data-[state=active]:bg-zinc-800 dark:data-[state=active]:text-indigo-300"
        >
          <Receipt className="size-3.5" />
          Склад за фактури
        </TabsTrigger>
      </TabsList>

      <TabsContent value="subsidies" className="mt-0 outline-none">
        <SubsidiesReport key={subsidiesRefreshKey} siteId={siteId} />
      </TabsContent>

      <TabsContent value="invoices" className="mt-0 outline-none">
        <InvoicesWarehouseClient
          embedded
          onInvoicesChanged={() => setSubsidiesRefreshKey((k) => k + 1)}
        />
      </TabsContent>
    </Tabs>
  );
}
