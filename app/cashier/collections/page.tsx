import { Metadata } from "next";

import { auth } from "@/auth";
import { CollectionEntryForm } from "@/components/cashier/collection-entry-form";
import { CollectionFilter } from "@/components/cashier/collection-filter";
import { DailyCollectionsTable } from "@/components/cashier/daily-collections-table";
import { UnconsolidatedCollectionsTable } from "@/components/cashier/unconsolidated-collections-table";
import { PageHeader } from "@/components/page-shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getRecentCollections } from "@/lib/actions/collections";
import { getDailyCollections } from "@/lib/actions/daily-collections";
import { getActiveHeadOfOfficeSignatory } from "@/lib/actions/signatory-actions";
import { filtersFromParams, reportPeriodLabel, shortPeriod } from "@/lib/collections-view";
import { DEFAULT_HEAD_OF_OFFICE } from "@/lib/signatories";

export const metadata: Metadata = {
  title: "Collections | Office App",
  description: "Record daily collections and consolidate them into daily reports.",
};

export default async function CollectionsPage(props: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const filters = filtersFromParams(await props.searchParams);

  const session = await auth();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isAdmin = (session?.user as any)?.role === "ADMIN";
  const userName = session?.user?.name || "Unknown User";

  const [recentRes, dailyRes, approverRes] = await Promise.all([
    getRecentCollections({ ...filters, unconsolidatedOnly: true }),
    getDailyCollections(filters),
    getActiveHeadOfOfficeSignatory(),
  ]);

  // "Approved by" on the reports: the active approver set in Settings → Signatories.
  const approverData = approverRes.data ?? DEFAULT_HEAD_OF_OFFICE;
  const approver = { name: approverData.name, designation: approverData.designation };

  const unconsolidated = recentRes.success ? recentRes.data || [] : [];
  const daily = dailyRes.success ? dailyRes.data || [] : [];
  const reportPeriod = reportPeriodLabel(filters);
  const period = reportPeriod ? shortPeriod(reportPeriod) : "";

  return (
    <>
      <PageHeader
        title="Collections"
        description="Record collections, then consolidate them into a daily report."
      />

      <div className="mb-6">
        <CollectionFilter />
      </div>

      <Tabs defaultValue="entry" className="gap-6">
        <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto">
          <TabsTrigger value="entry" className="gap-2">
            Entries
            <Count n={unconsolidated.length} />
          </TabsTrigger>
          <TabsTrigger value="reports" className="gap-2">
            Daily reports
            <Count n={daily.length} />
          </TabsTrigger>
        </TabsList>

        <TabsContent value="entry">
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <CollectionEntryForm />
            <section className="min-w-0 space-y-3">
              <div>
                <h2 className="font-medium">To consolidate{period && <span className="text-muted-foreground"> · {period}</span>}</h2>
                <p className="text-sm text-muted-foreground">Select entries to combine into one daily report.</p>
              </div>
              <UnconsolidatedCollectionsTable collections={unconsolidated} isAdmin={isAdmin} />
            </section>
          </div>
        </TabsContent>

        <TabsContent value="reports">
          <section className="min-w-0 space-y-3">
            <div>
              <h2 className="font-medium">Daily reports{period && <span className="text-muted-foreground"> · {period}</span>}</h2>
              <p className="text-sm text-muted-foreground">Preview and print consolidated reports.</p>
            </div>
            <DailyCollectionsTable
              reports={daily}
              userName={userName}
              approver={approver}
              isAdmin={isAdmin}
              filterType={filters.filterType || ""}
              reportPeriod={reportPeriod}
            />
          </section>
        </TabsContent>
      </Tabs>
    </>
  );
}

function Count({ n }: { n: number }) {
  return <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{n}</span>;
}
