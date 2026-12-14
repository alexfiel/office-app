"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calculator, ArrowRight, ArrowLeft, Building2, UserCircle2, CheckSquare } from "lucide-react";
import { toast } from "sonner";
import { computePropertyShare, parseShare, propertyInputError } from "@/lib/transfer-tax-compute";
import { RealPropertyInfo } from "@/lib/types/property";
import { Checkbox } from "@/components/ui/checkbox";
import { transferTaxStorage } from "@/lib/transfertax-storage";

const parseOwners = (ownerStr: string) => {
    if (!ownerStr) return [];
    let s = ownerStr.toUpperCase();
    const delimiters = ["SPS.", "SPS", "SPOUSES", "M/T", "MARRIED TO", "MARRIED", " AND ", "&", ";", ","];

    delimiters.forEach(d => {
        s = s.split(d).join("|");
    });

    const parsed = s.split("|")
        .map(n => n.trim())
        .filter(n => n.length > 2 && n !== "ET AL" && n !== "ET AL." && n !== "AND");

    return parsed.length > 0 ? parsed : [ownerStr.trim()];
};

type EjsData = {
    parsedOwners: string[];
    selectedOwners: string[];
    adjustedMarketValue: number;
    suppliedArea?: number;
    newLotNumber?: string;
    adjudicationType?: "Whole" | "Portion" | "";
    portionType?: "Percent" | "Area" | "";
    percentShare?: number;
    saleScope?: "Whole" | "Portion" | "Share" | "";
    /** Share sold in a "Share" sale, as typed: "1/3", "50%" or "0.5". */
    shareFraction?: string;
};

export function TransferTaxTransaction() {
    const router = useRouter();
    const [cart, setCart] = useState<RealPropertyInfo[]>([]);

    const [transferee, setTransferee] = useState("");
    const [transferor, setTransferor] = useState("");
    const [transactionType, setTransactionType] = useState("");
    const [considerationValue, setConsiderationValue] = useState("");
    const [propertyEjsData, setPropertyEjsData] = useState<Record<string, EjsData>>({});

    const EJS_TYPES = ["Extrajudicial Settlement", "Donation", "Waiver of Rights"];
    const isEjsType = EJS_TYPES.includes(transactionType);
    const isPartitionOrExchangeType = transactionType === "Partition" || transactionType === "Exchange";
    const isAdjudicationType = transactionType === "Adjudication";
    const isSaleType = transactionType === "Sale";

    // Load data from storage
    useEffect(() => {
        const storedCart = transferTaxStorage.getCart();
        if (storedCart && storedCart.length > 0) {
            // eslint-disable-next-line
            setCart(storedCart);
        } else {
            toast.error("No properties selected. Redirecting to search.");
            router.push("/newTransferTax/search-property");
            return;
        }

        // Load saved transaction data if coming back from step 4
        const txData = transferTaxStorage.getTransaction();
        if (txData) {
            if (txData.transferee) setTransferee(txData.transferee);
            if (txData.transferor) setTransferor(txData.transferor);
            if (txData.transactionType) setTransactionType(txData.transactionType);
            if (txData.considerationValue) setConsiderationValue(txData.considerationValue.toString());
            if (txData.propertyEjsData) setPropertyEjsData(txData.propertyEjsData);
        }
    }, [router]);

    // Initialize EJS Data when transaction type changes
    useEffect(() => {
        if ((isEjsType || isPartitionOrExchangeType || isAdjudicationType || isSaleType) && cart.length > 0) {
            // eslint-disable-next-line
            setPropertyEjsData(prev => {
                const newData = { ...prev };
                let changed = false;
                cart.forEach(p => {
                    if (!newData[p.id]) {
                        newData[p.id] = {
                            parsedOwners: parseOwners(p.owner),
                            selectedOwners: [],
                            adjustedMarketValue: 0,
                            suppliedArea: 0,
                            newLotNumber: "",
                            adjudicationType: "",
                            portionType: "",
                            percentShare: 0,
                            saleScope: ""
                        };
                        changed = true;
                    }
                });
                return changed ? newData : prev;
            });
        }
    }, [isEjsType, isPartitionOrExchangeType, isAdjudicationType, isSaleType, cart]);

    // Auto-populate Transferor based on selected distinct owners
    useEffect(() => {
        if (isEjsType) {
            const allSelected = new Set<string>();
            Object.values(propertyEjsData).forEach(pData => {
                pData.selectedOwners.forEach(o => allSelected.add(o));
            });
            const distinctSelected = Array.from(allSelected);
            // eslint-disable-next-line
            setTransferor(distinctSelected.join(", "));
        } else if (cart.length > 0) {
            const allOwners = new Set<string>();
            cart.forEach(p => {
                const pData = propertyEjsData[p.id];
                // In a share sale only the selected co-owners are vendors.
                const owners = isSaleType && pData?.saleScope === "Share" ? pData.selectedOwners : parseOwners(p.owner);
                owners.forEach(o => allOwners.add(o));
            });
            const distinctOwners = Array.from(allOwners);
            // Only auto-populate if we haven't typed anything yet, or if we want to force it
            // Let's force it to ensure consistency with distinct owners of the cart
            // eslint-disable-next-line
            setTransferor(distinctOwners.join(", "));
        }
    }, [propertyEjsData, isEjsType, isSaleType, cart]);

    const handleNext = () => {
        if (!transferee || !transferor || !transactionType || (transactionType === "Sale" && !considerationValue)) {
            toast.error("Please fill in all transaction details.");
            return;
        }

        // Same checks as the server: exchanged/partitioned/sold area, sale scope and share sold.
        for (const property of cart) {
            const error = propertyInputError(transactionType, property, propertyEjsData[property.id]);
            if (error) {
                toast.error(error);
                return;
            }
        }

        const transactionData = {
            transferee: transferee.toUpperCase(),
            transferor: transferor.toUpperCase(),
            transactionType,
            considerationValue: parseFloat(considerationValue) || 0,
            propertyEjsData: (isEjsType || isPartitionOrExchangeType || isAdjudicationType || isSaleType) ? propertyEjsData : undefined
        };

        // Save data to storage
        transferTaxStorage.setTransaction(transactionData);

        console.log("Transaction details saved:", transactionData);
        // Navigate to Step 4 (Computation / Review)
        router.push("/newTransferTax/computation");
    };

    const handleBack = () => {
        router.push("/newTransferTax/search-property");
    };

    // Same share rules as the computation and the server.
    const shareValue = (property: RealPropertyInfo) =>
        computePropertyShare(property, transactionType, propertyEjsData[property.id]).marketValue;
    const totalMarketValue = cart.reduce((acc, property) => acc + shareValue(property), 0);

    return (
        <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6">
            <Card className="border-2 rounded-2xl overflow-hidden bg-card mb-8">
                <div className=" pt-8 pb-6 px-6 border-b">
                    <CardHeader className="text-center space-y-4 p-0">
                        <div className="mx-auto bg-card w-16 h-16 rounded-full flex items-center justify-center border border-emerald-100">
                            <UserCircle2 className="w-8 h-8 text-emerald-600" />
                        </div>
                        <div className="space-y-1.5">
                            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">
                                Transaction Details
                            </CardTitle>
                            <CardDescription className="text-base text-muted-foreground max-w-md mx-auto">
                                Enter the transaction details for the selected properties to compute the transfer tax.
                            </CardDescription>
                        </div>
                    </CardHeader>
                </div>

                <CardContent className="p-6 sm:p-10 space-y-8">
                    {/* Selected Properties Summary */}
                    <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-2 gap-2">
                            <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Properties Subject to Transfer ({cart.length})</h3>
                            <div className="text-left sm:text-right bg-emerald-50 px-3 py-1 rounded border border-emerald-100">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mr-2">Total Market Value:</span>
                                <span className="font-bold text-emerald-700 text-sm">₱{totalMarketValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </div>
                        </div>
                        <div className="grid gap-3">
                            {cart.map((property) => {
                                const pData = propertyEjsData[property.id];
                                const displayValue = shareValue(property);

                                return (
                                    <div key={property.id} className="flex flex-col gap-4 p-4 border border-border rounded-xl bg-muted/50">
                                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                            <div className="flex items-start gap-3">
                                                <div className="p-2.5 rounded-lg bg-gray-200/50 text-muted-foreground shrink-0">
                                                    <Building2 className="w-5 h-5" />
                                                </div>
                                                <div>
                                                    <h4 className="font-bold text-foreground">{property.owner}</h4>
                                                    <p className="text-sm text-muted-foreground mt-0.5">
                                                        Tax Dec: <span className="font-medium text-foreground">{property.taxdecnumber}</span>
                                                        <span className="mx-2">•</span>
                                                        Lot No: <span className="font-medium text-foreground">{property.lotNumber || "N/A"}</span>
                                                        <span className="mx-2">•</span>
                                                        Area: <span className="font-medium text-foreground">{property.area} sq.m.</span>
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="text-right w-full sm:w-auto mt-2 sm:mt-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                                                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                                    {isEjsType || isPartitionOrExchangeType || isAdjudicationType || isSaleType ? "Adjusted Market Value" : "Market Value"}
                                                </p>
                                                <p className="font-bold text-foreground">₱{displayValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                            </div>
                                        </div>

                                        {isEjsType && pData && pData.parsedOwners.length > 0 && (
                                            <div className="mt-2 pt-4 border-t border-border/60 animate-in fade-in duration-300">
                                                <div className="flex items-center gap-2 mb-3">
                                                    <CheckSquare className="w-4 h-4 text-emerald-600" />
                                                    <p className="text-sm font-semibold text-foreground">
                                                        Select owner(s) {transactionType === "Extrajudicial Settlement" ? "who are deceased:" : "waiving / donating their share:"}
                                                    </p>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                    {pData.parsedOwners.map((ownerName, idx) => (
                                                        <div key={idx} className="flex items-center space-x-2 bg-card p-2 rounded-md border border-border">
                                                            <Checkbox
                                                                id={`${property.id}-owner-${idx}`}
                                                                checked={pData.selectedOwners.includes(ownerName)}
                                                                onCheckedChange={(checked) => {
                                                                    setPropertyEjsData(prev => {
                                                                        const curr = prev[property.id];
                                                                        const nextSelected = checked
                                                                            ? [...curr.selectedOwners, ownerName]
                                                                            : curr.selectedOwners.filter(n => n !== ownerName);

                                                                        // Precompute adjusted market value
                                                                        const tOwners = curr.parsedOwners.length;
                                                                        const sCount = nextSelected.length;
                                                                        const adjustedValue = (tOwners > 0 && sCount > 0)
                                                                            ? (Number(property.marketValue) / tOwners) * sCount
                                                                            : 0;

                                                                        return { ...prev, [property.id]: { ...curr, selectedOwners: nextSelected, adjustedMarketValue: adjustedValue } };
                                                                    });
                                                                }}
                                                            />
                                                            <label
                                                                htmlFor={`${property.id}-owner-${idx}`}
                                                                className="text-sm font-medium leading-tight cursor-pointer peer-disabled:cursor-not-allowed peer-disabled:opacity-70 flex-1"
                                                            >
                                                                {ownerName}
                                                            </label>
                                                        </div>
                                                    ))}
                                                </div>
                                                {pData.selectedOwners.length > 0 && (
                                                    <div className="mt-4 inline-flex items-center text-xs font-medium bg-emerald-50 text-emerald-700 px-3 py-1.5 rounded-full border border-emerald-100">
                                                        Fractional Share Applied: {pData.selectedOwners.length} of {pData.parsedOwners.length}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {isPartitionOrExchangeType && pData && (
                                            <div className="mt-2 pt-4 border-t border-border/60 animate-in fade-in duration-300 grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label htmlFor={`area-${property.id}`} className="text-sm font-medium text-muted-foreground">
                                                        {transactionType === "Exchange" ? "Exchanged Area (sq.m.) *" : "Partitioned Area (sq.m.) *"}
                                                    </Label>
                                                    <Input
                                                        id={`area-${property.id}`}
                                                        type="number"
                                                        min="0"
                                                        max={Number(property.area) || undefined}
                                                        required
                                                        step="0.01"
                                                        placeholder={`Max: ${property.area}`}
                                                        value={pData.suppliedArea || ""}
                                                        onChange={(e) => {
                                                            const val = Number(e.target.value);
                                                            setPropertyEjsData(prev => ({
                                                                ...prev,
                                                                [property.id]: {
                                                                    ...prev[property.id],
                                                                    suppliedArea: val
                                                                }
                                                            }));
                                                        }}
                                                        className="bg-muted/50 focus:bg-card h-11"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor={`lot-${property.id}`} className="text-sm font-medium text-muted-foreground">New Lot Number</Label>
                                                    <Input
                                                        id={`lot-${property.id}`}
                                                        type="text"
                                                        placeholder="e.g. 123-A"
                                                        value={pData.newLotNumber || ""}
                                                        onChange={(e) => {
                                                            setPropertyEjsData(prev => ({
                                                                ...prev,
                                                                [property.id]: {
                                                                    ...prev[property.id],
                                                                    newLotNumber: e.target.value
                                                                }
                                                            }));
                                                        }}
                                                        className="bg-muted/50 focus:bg-card h-11 uppercase"
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        {isAdjudicationType && pData && (
                                            <div className="mt-2 pt-4 border-t border-border/60 animate-in fade-in duration-300 space-y-4">
                                                <div className="flex gap-4">
                                                    <div className="flex-1 space-y-2">
                                                        <Label className="text-sm font-medium text-muted-foreground">Adjudication Scope</Label>
                                                        <Select
                                                            value={pData.adjudicationType || ""}
                                                            onValueChange={(val: "Whole" | "Portion") => {
                                                                setPropertyEjsData(prev => ({
                                                                    ...prev,
                                                                    [property.id]: {
                                                                        ...prev[property.id],
                                                                        adjudicationType: val,
                                                                        portionType: "",
                                                                        suppliedArea: 0,
                                                                        percentShare: 0
                                                                    }
                                                                }));
                                                            }}
                                                        >
                                                            <SelectTrigger className="bg-card">
                                                                <SelectValue placeholder="Select Scope" />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="Whole">Whole</SelectItem>
                                                                <SelectItem value="Portion">Portion</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                </div>

                                                {pData.adjudicationType === "Portion" && (
                                                    <div className="flex flex-col sm:flex-row gap-4 p-4 border border-emerald-100 bg-emerald-50/30 rounded-lg">
                                                        <div className="flex-1 space-y-2">
                                                            <Label className="text-sm font-medium text-muted-foreground">Compute By</Label>
                                                            <Select
                                                                value={pData.portionType || ""}
                                                                onValueChange={(val: "Percent" | "Area") => {
                                                                    setPropertyEjsData(prev => ({
                                                                        ...prev,
                                                                        [property.id]: {
                                                                            ...prev[property.id],
                                                                            portionType: val,
                                                                            suppliedArea: 0,
                                                                            percentShare: 0,
                                                                            newLotNumber: ""
                                                                        }
                                                                    }));
                                                                }}
                                                            >
                                                                <SelectTrigger className="bg-card">
                                                                    <SelectValue placeholder="Select Type" />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    <SelectItem value="Percent">Percent Share (undivided)</SelectItem>
                                                                    <SelectItem value="Area">Area</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </div>

                                                        {pData.portionType === "Percent" && (
                                                            <div className="flex-1 space-y-2">
                                                                <Label className="text-sm font-medium text-muted-foreground">Percent Share (%) *</Label>
                                                                <Input
                                                                    type="number"
                                                                    min="0"
                                                                    max="100"
                                                                    step="0.1"
                                                                    placeholder="e.g. 50"
                                                                    value={pData.percentShare || ""}
                                                                    onChange={(e) => {
                                                                        const val = Number(e.target.value);
                                                                        setPropertyEjsData(prev => ({
                                                                            ...prev,
                                                                            [property.id]: {
                                                                                ...prev[property.id],
                                                                                percentShare: val
                                                                            }
                                                                        }));
                                                                    }}
                                                                    className="bg-card"
                                                                />
                                                                <p className="text-xs text-muted-foreground">
                                                                    An undivided share: the lot is not subdivided. The heir is added as a co-owner.
                                                                </p>
                                                            </div>
                                                        )}

                                                        {pData.portionType === "Area" && (
                                                            <>
                                                                <div className="flex-1 space-y-2">
                                                                    <Label className="text-sm font-medium text-muted-foreground">Supplied Area (sq.m.)</Label>
                                                                    <Input
                                                                        type="number"
                                                                        min="0"
                                                                        step="0.01"
                                                                        placeholder={`Max: ${property.area}`}
                                                                        value={pData.suppliedArea || ""}
                                                                        onChange={(e) => {
                                                                            const val = Number(e.target.value);
                                                                            setPropertyEjsData(prev => ({
                                                                                ...prev,
                                                                                [property.id]: {
                                                                                    ...prev[property.id],
                                                                                    suppliedArea: val
                                                                                }
                                                                            }));
                                                                        }}
                                                                        className="bg-card"
                                                                    />
                                                                </div>
                                                                <div className="flex-1 space-y-2">
                                                                    <Label className="text-sm font-medium text-muted-foreground">New Lot Number</Label>
                                                                    <Input
                                                                        type="text"
                                                                        placeholder="e.g. 123-A"
                                                                        value={pData.newLotNumber || ""}
                                                                        onChange={(e) => {
                                                                            setPropertyEjsData(prev => ({
                                                                                ...prev,
                                                                                [property.id]: {
                                                                                    ...prev[property.id],
                                                                                    newLotNumber: e.target.value
                                                                                }
                                                                            }));
                                                                        }}
                                                                        className="bg-card"
                                                                    />
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {isSaleType && pData && (
                                            <div className="mt-2 pt-4 border-t border-border/60 animate-in fade-in duration-300 space-y-4">
                                                <div className="flex gap-4">
                                                    <div className="flex-1 space-y-2">
                                                        <Label className="text-sm font-medium text-muted-foreground">Sale Scope</Label>
                                                        <Select
                                                            value={pData.saleScope || ""}
                                                            onValueChange={(val: "Whole" | "Portion" | "Share") => {
                                                                setPropertyEjsData(prev => ({
                                                                    ...prev,
                                                                    [property.id]: {
                                                                        ...prev[property.id],
                                                                        saleScope: val,
                                                                        suppliedArea: 0,
                                                                        newLotNumber: "",
                                                                        selectedOwners: [],
                                                                        shareFraction: ""
                                                                    }
                                                                }));
                                                            }}
                                                        >
                                                            <SelectTrigger className="bg-card">
                                                                <SelectValue placeholder="Select Scope" />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="Whole">Whole</SelectItem>
                                                                <SelectItem value="Portion">Portion (part of the area)</SelectItem>
                                                                <SelectItem value="Share">Share (a co-owner&apos;s undivided share)</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                </div>

                                                {pData.saleScope === "Portion" && (
                                                    <div className="flex flex-col sm:flex-row gap-4 p-4 border border-emerald-100 bg-emerald-50/30 rounded-lg">
                                                        <div className="flex-1 space-y-2">
                                                            <Label className="text-sm font-medium text-muted-foreground">Sale Area (sq.m.) *</Label>
                                                            <Input
                                                                type="number"
                                                                min="0"
                                                                step="0.01"
                                                                placeholder={`Max: ${property.area}`}
                                                                value={pData.suppliedArea || ""}
                                                                onChange={(e) => {
                                                                    const val = Number(e.target.value);
                                                                    setPropertyEjsData(prev => ({
                                                                        ...prev,
                                                                        [property.id]: {
                                                                            ...prev[property.id],
                                                                            suppliedArea: val
                                                                        }
                                                                    }));
                                                                }}
                                                                className="bg-card"
                                                            />
                                                        </div>
                                                        <div className="flex-1 space-y-2">
                                                            <Label className="text-sm font-medium text-muted-foreground">New Lot Number</Label>
                                                            <Input
                                                                type="text"
                                                                placeholder="e.g. 123-A"
                                                                value={pData.newLotNumber || ""}
                                                                onChange={(e) => {
                                                                    setPropertyEjsData(prev => ({
                                                                        ...prev,
                                                                        [property.id]: {
                                                                            ...prev[property.id],
                                                                            newLotNumber: e.target.value
                                                                        }
                                                                    }));
                                                                }}
                                                                className="bg-card"
                                                            />
                                                        </div>
                                                    </div>
                                                )}

                                                {pData.saleScope === "Share" && (
                                                    <div className="space-y-4 p-4 border border-emerald-100 bg-emerald-50/30 rounded-lg">
                                                        <div>
                                                            <p className="text-sm font-semibold text-foreground">Co-owner(s) selling their share (vendors) *</p>
                                                            <p className="text-xs text-muted-foreground mt-0.5">
                                                                They are removed from the owner list and the vendee is added. The lot is not subdivided.
                                                            </p>
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                            {pData.parsedOwners.map((ownerName, idx) => (
                                                                <div key={idx} className="flex items-center space-x-2 bg-card p-2 rounded-md border border-border">
                                                                    <Checkbox
                                                                        id={`${property.id}-vendor-${idx}`}
                                                                        checked={pData.selectedOwners.includes(ownerName)}
                                                                        onCheckedChange={(checked) => {
                                                                            setPropertyEjsData(prev => {
                                                                                const curr = prev[property.id];
                                                                                const nextSelected = checked
                                                                                    ? [...curr.selectedOwners, ownerName]
                                                                                    : curr.selectedOwners.filter(n => n !== ownerName);
                                                                                // Default to equal shares per owner; staff change it when the deed says otherwise.
                                                                                const shareFraction = nextSelected.length > 0 ? `${nextSelected.length}/${curr.parsedOwners.length}` : "";
                                                                                return { ...prev, [property.id]: { ...curr, selectedOwners: nextSelected, shareFraction } };
                                                                            });
                                                                        }}
                                                                    />
                                                                    <label htmlFor={`${property.id}-vendor-${idx}`} className="text-sm font-medium leading-tight cursor-pointer flex-1">
                                                                        {ownerName}
                                                                    </label>
                                                                </div>
                                                            ))}
                                                        </div>
                                                        <div className="flex flex-col sm:flex-row gap-4 sm:items-end">
                                                            <div className="flex-1 space-y-2">
                                                                <Label htmlFor={`share-${property.id}`} className="text-sm font-medium text-muted-foreground">Share sold *</Label>
                                                                <Input
                                                                    id={`share-${property.id}`}
                                                                    type="text"
                                                                    inputMode="decimal"
                                                                    placeholder="e.g. 1/3, 50% or 0.5"
                                                                    value={pData.shareFraction || ""}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value;
                                                                        setPropertyEjsData(prev => ({
                                                                            ...prev,
                                                                            [property.id]: { ...prev[property.id], shareFraction: val }
                                                                        }));
                                                                    }}
                                                                    className="bg-card"
                                                                />
                                                            </div>
                                                            <p className="flex-1 text-xs text-muted-foreground pb-2">
                                                                {parseShare(pData.shareFraction) > 0
                                                                    ? `${(Math.min(parseShare(pData.shareFraction), 1) * 100).toLocaleString(undefined, { maximumFractionDigits: 4 })}% of the property, about ${(Number(property.area) * Math.min(parseShare(pData.shareFraction), 1)).toLocaleString(undefined, { maximumFractionDigits: 2 })} sq.m. Defaults to an equal share per owner.`
                                                                    : "Defaults to an equal share per owner; change it if the deed states a different share."}
                                                            </p>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Form Section */}
                    <div className="mt-8 space-y-5">
                        <div className="flex items-center gap-2 border-b pb-2 border-border/60">
                            <h3 className="text-lg font-semibold text-foreground">Transfer Information</h3>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <div className="space-y-2">
                                <Label htmlFor="transferor" className="text-sm font-medium text-muted-foreground">Transferor (Seller / Donor)</Label>
                                <Input
                                    id="transferor"
                                    placeholder="e.g. Juan Dela Cruz"
                                    value={transferor}
                                    onChange={(e) => setTransferor(e.target.value)}
                                    className="bg-muted/50 focus:bg-card h-11 uppercase"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="transferee" className="text-sm font-medium text-muted-foreground">Transferee (Buyer / Donee)</Label>
                                <Input
                                    id="transferee"
                                    placeholder="e.g. Maria Clara"
                                    value={transferee}
                                    onChange={(e) => setTransferee(e.target.value)}
                                    className="bg-muted/50 focus:bg-card h-11 uppercase"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="transactionType" className="text-sm font-medium text-muted-foreground">Transaction Type</Label>
                                <Select value={transactionType} onValueChange={setTransactionType}>
                                    <SelectTrigger id="transactionType" className="bg-muted/50 focus:bg-card h-11 w-full">
                                        <SelectValue placeholder="Select Type of Transfer" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Sale">Sale</SelectItem>
                                        <SelectItem value="Donation">Donation</SelectItem>
                                        <SelectItem value="Extrajudicial Settlement">Extrajudicial Settlement</SelectItem>
                                        <SelectItem value="Partition">Partition</SelectItem>
                                        <SelectItem value="Adjudication">Adjudication</SelectItem>
                                        <SelectItem value="Exchange">Exchange</SelectItem>
                                        <SelectItem value="Waiver of Rights">Waiver of Rights</SelectItem>
                                        <SelectItem value="Assignment">Assignment</SelectItem>

                                    </SelectContent>
                                </Select>
                            </div>

                            {transactionType === "Sale" && (
                                <div className="space-y-2 animate-in fade-in zoom-in-95 duration-200">
                                    <Label htmlFor="considerationValue" className="text-sm font-medium text-muted-foreground">Consideration Value (₱)</Label>
                                    <Input
                                        id="considerationValue"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        placeholder="e.g. 1500000.00"
                                        value={considerationValue}
                                        onChange={(e) => setConsiderationValue(e.target.value)}
                                        className="bg-muted/50 focus:bg-card h-11 font-mono text-lg"
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </CardContent>

                <CardFooter className="px-6 py-5 border-t bg-muted/50 flex flex-col sm:flex-row justify-between items-center gap-4">
                    <Button variant="ghost" onClick={handleBack} className="w-full sm:w-auto text-muted-foreground hover:text-foreground font-medium">
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        Previous Step
                    </Button>
                    <p className="text-xs text-muted-foreground font-bold hidden sm:block">
                        Step 3 of 4 • Transaction Details
                    </p>
                    <Button
                        size="lg"
                        onClick={handleNext}
                        disabled={!transferee || !transferor || !transactionType || (transactionType === "Sale" && !considerationValue)}
                        className="w-full sm:w-auto font-bold transition-all bg-emerald-600 hover:bg-emerald-700"
                    >
                        <Calculator className="w-4 h-4 mr-2" />
                        Proceed to Computation
                        <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                </CardFooter>
            </Card>
        </div>
    );
}
