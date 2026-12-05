import { TransferTaxComputation } from "@/components/newTransfertax/TransferTaxComputation";
import { Suspense } from "react";
import { Calculator } from "lucide-react";

export default function ComputationPage() {
    return (
        <div className="w-full">
            <div className="space-y-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Transfer Tax Assessment</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Review the final computed tax details and save the transaction.</p>
                </div>
                
                <Suspense fallback={<div className="flex justify-center p-12"><div className="animate-pulse flex items-center gap-2"><Calculator className="w-5 h-5 text-muted-foreground" /> <span className="text-muted-foreground">Loading Assessment...</span></div></div>}>
                    <TransferTaxComputation />
                </Suspense>
            </div>
        </div>
    );
}
