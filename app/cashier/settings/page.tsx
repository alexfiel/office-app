import { FundCategoryManager } from "@/components/cashier/fund-category-manager";
import { Metadata } from "next";

import { auth } from "@/auth";

export const metadata: Metadata = {
  title: "Cashier Settings | Office App",
  description: "Manage fund types and collection categories for the cashier division.",
};

export default async function CashierSettingsPage() {
  const session = await auth();
  const isAdmin = (session?.user as any)?.role === "ADMIN";

  return (
    <div className="flex flex-col gap-6">
      
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Cashier Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage system lookup data such as fund types and collection categories.
        </p>
      </div>
      <FundCategoryManager isAdmin={isAdmin} />
    </div>
  );
}
