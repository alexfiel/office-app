"use client"

import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Printer, Calendar, Search, Database, Eye, FileText, ChevronDown, ChevronRight, XIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getExternalLiquidations } from "@/lib/actions/external-fv-settlement";
import { ReportExternalLiquidation } from "./fvSettlementReport/reportExternalLiquidation";
import { ReportExternalLiquidationSummary } from "./fvSettlementReport/reportExternalLiquidationSummary";
import { ReportExternalLiquidationByVendor } from "./fvSettlementReport/reportExternalLiquidationByVendor";
import { toast } from "sonner";

export default function ExternalLiquidationHistory({ userName = "Unknown User" }: { userName?: string }) {
    const [liquidations, setLiquidations] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [viewLiquidation, setViewLiquidation] = useState<any>(null);
    const [viewListReport, setViewListReport] = useState(false);
    const [viewVendorReport, setViewVendorReport] = useState(false);
    const [vendorSearch, setVendorSearch] = useState('');

    const fetchLiquidations = async () => {
        setIsLoading(true);
        try {
            const data = await getExternalLiquidations(
                startDate ? new Date(startDate) : undefined,
                endDate ? new Date(endDate) : undefined
            );
            setLiquidations(data);
        } catch (e: any) {
            toast.error("Failed to load liquidations");
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchLiquidations();
    }, []);

    const handlePrint = () => {
        window.print();
    };

    const toggleExpand = (id: string) => {
        setExpandedId(expandedId === id ? null : id);
    };

    const filteredLiquidations = useMemo(() => {
        if (!vendorSearch.trim()) return liquidations;
        
        const searchLower = vendorSearch.toLowerCase();
        
        return liquidations.map(l => {
            // Filter settlements inside this liquidation
            const matchingSettlements = l.settlements.filter((s: any) => 
                s.vendorName?.toLowerCase().includes(searchLower)
            );
            
            // If no matching settlements, return null
            if (matchingSettlements.length === 0) return null;
            
            // Recalculate totalAmount for this filtered liquidation
            const newTotalAmount = matchingSettlements.reduce((sum: number, s: any) => sum + Number(s.totalAmount), 0);
            
            return {
                ...l,
                settlements: matchingSettlements,
                totalAmount: newTotalAmount
            };
        }).filter(Boolean); // Remove nulls
    }, [liquidations, vendorSearch]);

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-end gap-4 no-print">
                <div className="flex items-end gap-4">
                    <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Start Date</label>
                        <Input
                            type="date"
                            value={startDate}
                            onChange={e => setStartDate(e.target.value)}
                            className="w-40"
                        />
                    </div>
                    <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">End Date</label>
                        <Input
                            type="date"
                            value={endDate}
                            onChange={e => setEndDate(e.target.value)}
                            className="w-40"
                        />
                    </div>
                    <Button onClick={fetchLiquidations} variant="secondary">Filter</Button>
                </div>
                <div className="flex gap-2 w-full md:w-auto">
                    <div className="relative flex-grow md:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <Input
                            type="text"
                            placeholder="Filter by Vendor Name..."
                            value={vendorSearch}
                            onChange={e => setVendorSearch(e.target.value)}
                            className="pl-9"
                        />
                    </div>
                </div>
                <div className="flex gap-2">
                    <Button onClick={() => setViewVendorReport(true)} variant="outline" className="flex items-center gap-2 border-border">
                        <Printer className="w-4 h-4" />
                        Print Vendor Summary
                    </Button>
                    <Button onClick={() => setViewListReport(true)} variant="outline" className="flex items-center gap-2 border-border bg-muted text-primary hover:bg-muted">
                        <Printer className="w-4 h-4" />
                        Print List Summary
                    </Button>
                </div>
            </div>

            <Card className=" border-border">
                <CardHeader className="bg-muted/50 border-b">
                    <div className="flex justify-between items-center">
                        <div>
                            <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-1">Liquidation History</div>
                            <CardTitle className="text-xl font-bold flex items-center gap-2">
                                <FileText className="w-5 h-5 text-emerald-600" />
                                Liquidated Batches
                            </CardTitle>
                        </div>
                        <div className="text-right">
                            <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-1">Total Liquidated</div>
                            <div className="text-2xl font-semibold text-foreground">
                                ₱{filteredLiquidations.reduce((sum, l) => sum + l.totalAmount, 0).toLocaleString()}
                            </div>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead className="bg-muted/50 border-b text-xs uppercase font-bold text-muted-foreground">
                                <tr>
                                    <th className="px-6 py-4 w-10"></th>
                                    <th className="px-6 py-4">Control No.</th>
                                    <th className="px-6 py-4">Date Liquidated</th>
                                    <th className="px-6 py-4">Settlements</th>
                                    <th className="px-6 py-4">Liquidator</th>
                                    <th className="px-6 py-4 text-right">Grand Total</th>
                                    <th className="px-6 py-4 text-center no-print">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {isLoading ? (
                                    <tr>
                                        <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">Loading...</td>
                                    </tr>
                                ) : filteredLiquidations.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">No liquidation records found for the selected range/filter.</td>
                                    </tr>
                                ) : (
                                    filteredLiquidations.map((l: any) => (
                                        <React.Fragment key={l.id}>
                                            <tr className="hover:bg-muted/50 transition-colors">
                                                <td className="px-6 py-4">
                                                    <button onClick={() => toggleExpand(l.id)} className="text-muted-foreground hover:text-muted-foreground">
                                                        {expandedId === l.id ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </button>
                                                </td>
                                                <td className="px-6 py-4 font-mono font-semibold text-foreground">{l.liquidationNo}</td>
                                                <td className="px-6 py-4 text-muted-foreground">
                                                    {new Date(l.createdAt).toLocaleDateString()} {new Date(l.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </td>
                                                <td className="px-6 py-4">
                                                    <Badge variant="outline" className="bg-muted/50">{l.settlements.length} Settlements</Badge>
                                                </td>
                                                <td className="px-6 py-4 text-muted-foreground">{l.user?.name}</td>
                                                <td className="px-6 py-4 text-right font-semibold text-emerald-700">₱{l.totalAmount.toLocaleString()}</td>
                                                <td className="px-6 py-4 text-center no-print">
                                                    <Button variant="ghost" size="sm" onClick={() => setViewLiquidation(l)} className="h-8">
                                                        <Printer className="w-3.5 h-3.5 mr-1" />
                                                        Print
                                                    </Button>
                                                </td>
                                            </tr>
                                            {expandedId === l.id && (
                                                <tr className="bg-muted/50">
                                                    <td colSpan={7} className="px-12 py-4">
                                                        <div className="border rounded-lg bg-card overflow-hidden">
                                                            <table className="w-full text-xs">
                                                                <thead className="bg-muted/50 border-b font-bold text-muted-foreground">
                                                                    <tr>
                                                                        <th className="px-4 py-2">AR No.</th>
                                                                        <th className="px-4 py-2">Batch</th>
                                                                        <th className="px-4 py-2">Vendor</th>
                                                                        <th className="px-4 py-2">Date Paid</th>
                                                                        <th className="px-4 py-2">Market</th>
                                                                        <th className="px-4 py-2">Stall No.</th>
                                                                        <th className="px-4 py-2 text-right">Amount</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody className="divide-y divide-slate-100">
                                                                    {l.settlements.map((s: any) => (
                                                                        <tr key={s.id}>
                                                                            <td className="px-4 py-2 font-mono">{s.arNo}</td>
                                                                            <td className="px-4 py-2">{s.batchNo}</td>
                                                                            <td className="px-4 py-2">{s.vendorName}</td>
                                                                            <td className="px-4 py-2">{s.datePaid ? new Date(s.datePaid).toLocaleDateString() : '-'}</td>
                                                                            <td className="px-4 py-2">{s.market || '-'}</td>
                                                                            <td className="px-4 py-2">{s.stallNo || '-'}</td>
                                                                            <td className="px-4 py-2 text-right font-bold">₱{s.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                                                                        </tr>
                                                                    ))}
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>

            {/* View/Print Liquidation Dialog */}
            <Dialog open={!!viewLiquidation} onOpenChange={(o) => !o && setViewLiquidation(null)}>
                <DialogContent className="w-[90vw] sm:max-w-[90vw] md:max-w-[1200px] xl:max-w-[1400px] min-w-[50vw] max-h-[90vh] resize-x overflow-auto [&>button]:hidden">
                    <DialogHeader className="no-print border-b pb-4 mb-4">
                        <DialogTitle className="flex items-center justify-between">
                            <span className="text-xl font-bold">Liquidation No: {viewLiquidation?.liquidationNo}</span>
                            <div className="flex justify-end p-4 border-t no-print">
                                <Button variant="destructive" size="icon" onClick={() => setViewLiquidation(null)}><XIcon className="w-4 h-4" /></Button>
                            </div>

                        </DialogTitle>
                    </DialogHeader>

                    <div className="p-0">
                        {viewLiquidation && (
                            <ReportExternalLiquidation
                                liquidation={viewLiquidation}
                                userName={userName}
                            />
                        )}
                    </div>


                </DialogContent>
            </Dialog>

            {/* View/Print List Summary Dialog */}
            <Dialog open={viewListReport} onOpenChange={setViewListReport}>
                <DialogContent className="w-[90vw] sm:max-w-[90vw] md:max-w-[1200px] xl:max-w-[1400px] min-w-[50vw] max-h-[90vh] resize-x overflow-auto [&>button]:hidden">
                    <DialogHeader className="no-print border-b pb-4 mb-4">
                        <DialogTitle className="flex items-center justify-between">
                            <span className="text-xl font-bold">Consolidated Liquidation Summary</span>
                        </DialogTitle>
                        <div className="flex justify-end p-4 border-t no-print">
                            <Button variant="destructive" size="icon" onClick={() => setViewListReport(false)}><XIcon className="w-4 h-4" /></Button>
                        </div>

                    </DialogHeader>

                    <div className="p-0">
                        <ReportExternalLiquidationSummary
                            liquidations={filteredLiquidations}
                            userName={userName}
                            startDate={startDate}
                            endDate={endDate}
                        />
                    </div>


                </DialogContent>
            </Dialog>

            {/* View/Print Vendor Summary Dialog */}
            <Dialog open={viewVendorReport} onOpenChange={setViewVendorReport}>
                <DialogContent className="w-[90vw] sm:max-w-[90vw] md:max-w-[1200px] xl:max-w-[1400px] min-w-[50vw] max-h-[90vh] resize-x overflow-auto [&>button]:hidden">
                    <DialogHeader className="no-print border-b pb-4 mb-4">
                        <DialogTitle className="flex items-center justify-between">
                            <span className="text-xl font-bold">Liquidation Summary by Vendor</span>
                        </DialogTitle>
                        <div className="flex justify-end p-4 border-t no-print">
                            <Button variant="destructive" size="icon" onClick={() => setViewVendorReport(false)}><XIcon className="w-4 h-4" /></Button>
                        </div>
                    </DialogHeader>

                    <div className="p-0">
                        <ReportExternalLiquidationByVendor
                            liquidations={filteredLiquidations}
                            userName={userName}
                            startDate={startDate}
                            endDate={endDate}
                        />
                    </div>
                </DialogContent>
            </Dialog>

        </div>
    );
}
