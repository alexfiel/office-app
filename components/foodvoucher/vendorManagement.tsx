"use client"

import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { addVendor, bulkAddVendors } from "@/lib/actions/foodvoucher";
import { Store, Plus, Upload } from "lucide-react";
import Papa from "papaparse";
import { useRouter } from "next/navigation";

export default function VendorManagement({ vendors: initialVendors, userId }: { vendors: any[], userId: string }) {
    const [vendors, setVendors] = useState(initialVendors);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const router = useRouter();
    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const [form, setForm] = useState({
        vendorName: '',
        market: '',
        stallNo: ''
    });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.vendorName || !form.market) return toast.error("Please fill in required fields");

        setIsSubmitting(true);
        try {
            const newVendor = await addVendor({ ...form, userId });
            setVendors([newVendor, ...vendors]);
            setForm({ vendorName: '', market: '', stallNo: '' });
            toast.success("Vendor added successfully");
        } catch (error) {
            toast.error("Failed to add vendor");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsSubmitting(true);
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                try {
                    const validData = results.data
                        .filter((row: any) => row.vendorName && row.market)
                        .map((row: any) => ({
                            vendorName: row.vendorName,
                            market: row.market,
                            stallNo: row.stallNo || '',
                            userId
                        }));
                    
                    if (validData.length === 0) {
                        toast.error("No valid vendor data found in CSV. Ensure 'vendorName' and 'market' columns exist.");
                        return;
                    }

                    const count = await bulkAddVendors(validData);
                    toast.success(`Successfully added ${count} vendors`);
                    router.refresh();
                    if (fileInputRef.current) fileInputRef.current.value = "";
                } catch (error) {
                    toast.error("Failed to upload vendors");
                } finally {
                    setIsSubmitting(false);
                }
            },
            error: (error) => {
                toast.error("Error parsing CSV file");
                setIsSubmitting(false);
            }
        });
    };

    return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-1">
                <div className="border rounded-xl p-6 bg-card sticky top-24">
                    <div className="flex items-center gap-2 mb-4 text-emerald-600">
                        <Plus className="w-5 h-5" />
                        <h2 className="text-lg font-bold">Register New Vendor</h2>
                    </div>
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label>Vendor Name / Business Name</Label>
                            <Input 
                                placeholder="e.g. John's Fruit Stand" 
                                value={form.vendorName}
                                onChange={(e) => setForm({...form, vendorName: e.target.value})}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Market Location</Label>
                            <Input 
                                placeholder="e.g. Tagbilaran Central Market" 
                                value={form.market}
                                onChange={(e) => setForm({...form, market: e.target.value})}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Stall Number</Label>
                            <Input 
                                placeholder="e.g. A-12" 
                                value={form.stallNo}
                                onChange={(e) => setForm({...form, stallNo: e.target.value})}
                            />
                        </div>
                        <Button className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={isSubmitting}>
                            {isSubmitting ? "Adding..." : "Add Vendor"}
                        </Button>
                    </form>

                    <div className="mt-6 border-t pt-6">
                        <div className="flex items-center gap-2 mb-4 text-emerald-600">
                            <Upload className="w-5 h-5" />
                            <h2 className="text-sm font-bold uppercase tracking-wider">Bulk Upload CSV</h2>
                        </div>
                        <input 
                            type="file" 
                            accept=".csv" 
                            className="hidden" 
                            ref={fileInputRef} 
                            onChange={handleFileUpload} 
                        />
                        <Button 
                            variant="outline" 
                            className="w-full" 
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? "Uploading..." : "Upload CSV File"}
                        </Button>
                        <p className="text-[10px] text-muted-foreground mt-2 text-center">Required columns: vendorName, market. Optional: stallNo.</p>
                    </div>
                </div>
            </div>

            <div className="md:col-span-2">
                <div className="border rounded-xl bg-card overflow-hidden">
                    <div className="p-4 border-b bg-muted/50 flex items-center gap-2">
                        <Store className="w-4 h-4 text-muted-foreground" />
                        <span className="font-bold text-muted-foreground uppercase tracking-wider text-xs">Partner Vendors List</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead>
                                <tr className="border-b bg-muted/50">
                                    <th className="p-4 font-bold text-muted-foreground text-[10px] uppercase tracking-widest">Vendor Name</th>
                                    <th className="p-4 font-bold text-muted-foreground text-[10px] uppercase tracking-widest">Market</th>
                                    <th className="p-4 font-bold text-muted-foreground text-[10px] uppercase tracking-widest">Stall No.</th>
                                    <th className="p-4 font-bold text-muted-foreground text-[10px] uppercase tracking-widest">Registered</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {vendors.map((vendor) => (
                                    <tr key={vendor.id} className="hover:bg-muted/50 transition-colors">
                                        <td className="p-4 font-bold text-foreground">{vendor.vendorName}</td>
                                        <td className="p-4 text-muted-foreground">{vendor.market}</td>
                                        <td className="p-4 text-muted-foreground font-mono text-xs">{vendor.stallNo || 'N/A'}</td>
                                        <td className="p-4 text-muted-foreground text-xs">{new Date(vendor.createdAt).toLocaleDateString()}</td>
                                    </tr>
                                ))}
                                {vendors.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="p-12 text-center text-muted-foreground italic">No vendors registered yet.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}
