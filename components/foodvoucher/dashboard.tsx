"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Ticket, Store, HandCoins, TrendingUp } from "lucide-react"

export default function FoodVoucherDashboard({ stats }: { stats: any }) {
    const utilizationRate = stats.totalIssued > 0 ? (stats.totalRedeemed / stats.totalIssued) * 100 : 0;

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-[13px] font-normal text-muted-foreground">Total Issued</CardTitle>
                        <Ticket className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight tabular-nums">₱{stats.totalIssued.toLocaleString()}</div>
                        <p className="mt-1 text-xs text-muted-foreground">Lifetime total vouchers</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-[13px] font-normal text-muted-foreground">Total Redeemed</CardTitle>
                        <HandCoins className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight tabular-nums">₱{stats.totalRedeemed.toLocaleString()}</div>
                        <p className="mt-1 text-xs text-muted-foreground">Claimed by vendors</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-[13px] font-normal text-muted-foreground">Vendors</CardTitle>
                        <Store className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight tabular-nums">{stats.vendorCount}</div>
                        <p className="mt-1 text-xs text-muted-foreground">Active partner stalls</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-[13px] font-normal text-muted-foreground">Utilization</CardTitle>
                        <TrendingUp className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight tabular-nums">{utilizationRate.toFixed(1)}%</div>
                        <p className="mt-1 text-xs text-muted-foreground">Redemption rate</p>
                    </CardContent>
                </Card>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card className="">
                    <CardHeader>
                        <CardTitle className="text-base font-bold">Recent Vouchers</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {stats.recentVouchers.map((v: any) => (
                                <div key={v.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg border border-border">
                                    <div>
                                        <div className="font-bold text-sm font-mono">{v.voucherCode}</div>
                                        <div className="text-[10px] text-muted-foreground uppercase">{new Date(v.date).toLocaleDateString()}</div>
                                    </div>
                                    <div className="font-semibold text-foreground">₱{v.amount.toLocaleString()}</div>
                                </div>
                            ))}
                            {stats.recentVouchers.length === 0 && (
                                <div className="text-center py-8 text-muted-foreground italic text-sm">No vouchers issued yet.</div>
                            )}
                        </div>
                    </CardContent>
                </Card>

                <Card className="">
                    <CardHeader>
                        <CardTitle className="text-base font-bold">Recent Claims</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {stats.recentClaims.map((c: any) => (
                                <div key={c.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg border border-border">
                                    <div>
                                        <div className="font-bold text-sm text-emerald-700">{c.vendor.vendorName}</div>
                                        <div className="text-[10px] text-muted-foreground uppercase">{c.redemptionCode} • {new Date(c.date).toLocaleDateString()}</div>
                                    </div>
                                    <div className="font-semibold text-foreground">₱{c.totalAmount.toLocaleString()}</div>
                                </div>
                            ))}
                            {stats.recentClaims.length === 0 && (
                                <div className="text-center py-8 text-muted-foreground italic text-sm">No claims processed yet.</div>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}
