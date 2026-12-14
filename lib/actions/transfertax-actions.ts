"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { allocate, computePropertyShare, propertyInputError, type PropertyShare } from "@/lib/transfer-tax-compute";
import { loadHolidayRules, rebuildTransferTaxTotals } from "@/lib/transfer-tax-service";
import { toDateKey } from "@/lib/working-days";
import { ownerAfterTransfer, renameTransfereeInOwners } from "@/lib/owner-list";
import { revalidatePath } from "next/cache";
import { issueBill, paymentProvider, withdrawOrMessage } from "@/lib/payments/transfer-tax-bills";
import { MODE_CAPTURED } from "@/lib/transfer-tax-billing";

const parseOwners = (ownerStr: string) => {
    if (!ownerStr) return [];
    let s = ownerStr.toUpperCase();
    const delimiters = ["SPS.", "SPS", "M/T", "MARRIED TO", "MARRIED", " AND ", "&", ";", ","];

    delimiters.forEach(d => {
        s = s.split(d).join("|");
    });

    const parsed = s.split("|")
        .map(n => n.trim())
        .filter(n => n.length > 2 && n !== "ET AL" && n !== "ET AL." && n !== "AND");

    return parsed.length > 0 ? parsed : [ownerStr.trim()];
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function saveTransferTaxTransaction(data: any) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }
        
        let userId = session.user.id;
        
        // Verify user exists to prevent foreign key constraint errors
        const userExists = await prisma.user.findUnique({ where: { id: userId } });
        if (!userExists) {
            const fallbackUser = await prisma.user.findFirst();
            if (fallbackUser) {
                userId = fallbackUser.id;
                console.warn(`Session user ${session.user.id} not found in database. Falling back to user: ${userId}`);
            } else {
                return { error: "User session invalid or user deleted. Please log out and log in again." };
            }
        }
        // computationData from the browser is a preview only: the server recomputes every amount.
        const { documentData, transactionData, cart } = data;
        if (!Array.isArray(cart) || cart.length === 0) {
            return { error: "No properties selected." };
        }

        const transactionType: string = transactionData.transactionType;
        // Same checks as the transaction screen (exchanged/partitioned/sold area, sale scope, share sold).
        for (const property of cart) {
            const error = propertyInputError(transactionType, property, transactionData.propertyEjsData?.[property.id]);
            if (error) return { error };
        }
        const isEjsType = ["Extrajudicial Settlement", "Donation", "Waiver of Rights"].includes(transactionType);
        const transfereeCaps = transactionData.transferee ? transactionData.transferee.toUpperCase() : "";
        const transferorCaps = transactionData.transferor ? transactionData.transferor.toUpperCase() : "";

        // Transferred share of each property, computed with the same function as the preview.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const shares = cart.map((property: any) =>
            computePropertyShare(property, transactionType, transactionData.propertyEjsData?.[property.id])
        );
        // The deed's consideration is split across its properties by market value (equal parts if all are 0).
        const totalConsideration = transactionType === "Sale" ? Number(transactionData.considerationValue) || 0 : 0;
        const considerations = allocate(totalConsideration, shares.map((s: PropertyShare) => s.marketValue));

        const now = new Date();
        const holidays = await loadHolidayRules();

        const notarialId = await prisma.$transaction(async (db) => {
            // 1. Create NotarialDocument if it doesn't have an ID yet
            let notarialId = documentData.id;
            if (!notarialId) {
                const newDoc = await db.notarialDocument.create({
                    data: {
                        documentName: documentData.documentName,
                        documentType: documentData.documentType,
                        documentNumber: documentData.documentNumber,
                        notarialDate: new Date(documentData.notarialDate),
                        notarizedBy: documentData.notarizedBy,
                        document_url: documentData.documentUrl || "",
                        userId: userId
                    }
                });
                notarialId = newDoc.id;
            }

            // 2. Reuse the pending NewTransferTax for this NotarialDocument, or create one.
            //    Its totals are rebuilt from the detail rows at the end, never incremented.
            let newTransferTax = await db.newTransferTax.findFirst({
                where: {
                    t_NotarialId: notarialId,
                    t_status: { in: ["pending approval", "pending"] }
                }
            });

            if (!newTransferTax) {
                // Generate a series control number CTO-TAGB-000000
                const lastTx = await db.newTransferTax.findFirst({
                    where: { t_controlNumber: { startsWith: "CTO-TAGB-" } },
                    orderBy: { t_controlNumber: 'desc' }
                });

                let nextNumber = 1;
                if (lastTx && lastTx.t_controlNumber) {
                    const parts = lastTx.t_controlNumber.split('-');
                    if (parts.length === 3) {
                        nextNumber = parseInt(parts[2], 10) + 1;
                    }
                }

                const controlNumber = `CTO-TAGB-${String(nextNumber).padStart(6, '0')}`;

                newTransferTax = await db.newTransferTax.create({
                    data: {
                        t_controlNumber: controlNumber,
                        t_NotarialId: notarialId,
                        t_DateCompute: now,
                        t_validity: now, // set by rebuildTransferTaxTotals below
                        t_status: "pending approval",
                        t_paymentStatus: "unpaid",
                        t_paymentReference: `PR-${Date.now()}`, 
                        t_remarks: "Processed via portal",
                        t_userId: userId,
                    }
                });
            }

            // 3. Create Details and update real property
            for (let idx = 0; idx < cart.length; idx++) {
                const property = cart[idx];
                const pData = transactionData.propertyEjsData?.[property.id];
                const displayValue = shares[idx].marketValue;
                const finalLotNumber = shares[idx].lotNumber;
                // A partial Exchange splits the property record, like a Partition.
                const finalArea = shares[idx].area;

                await db.newTransferTaxDetails.create({
                    data: {
                        nt_transferee: transfereeCaps,
                        nt_transferror: transferorCaps,
                        nt_transactiontype: transactionType,
                        nt_taxdecnumber: property.taxdecnumber,
                        nt_lotnumber: finalLotNumber,
                        nt_area: finalArea,
                        nt_marketvalue: displayValue,
                        nt_considerationvalue: considerations[idx],
                        // tax amounts are written by rebuildTransferTaxTotals below
                        nt_transfertaxid: newTransferTax.id,
                        nt_userid: userId,
                        nt_realpropertyid: property.id
                    }
                });

                // An undivided share is co-ownership of the same lot: never split the record for it.
                const isPortionOnly = !shares[idx].undivided && finalArea < Number(property.area);

                // EJS and share sales name the co-owners whose share passes; see ownerAfterTransfer.
                const passesSelectedShares = (isEjsType || shares[idx].undivided) && pData?.selectedOwners?.length > 0;
                const updatedOwner = ownerAfterTransfer({
                    currentOwner: property.owner,
                    transferee: transactionData.transferee,
                    transferor: transactionData.transferor,
                    selectedOwners: passesSelectedShares ? pData.selectedOwners : undefined,
                    parsedOwners: passesSelectedShares ? pData.parsedOwners : undefined,
                    splitPortion: isPortionOnly,
                    // e.g. adjudication of a percent share: the heir joins, co-heirs keep the rest
                    addTransfereeOnly: shares[idx].undivided && !passesSelectedShares,
                });

                if (isPortionOnly) {
                    // Generate 3 random uppercase letters
                    const randomLetters = Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
                    const newPin = `${property.pin}-${randomLetters}`;
                    
                    // Ensure unique objid
                    const uniqueIdSegment = Math.random().toString(36).substring(2, 7).toUpperCase();

                    // Update original property (reduce area and market value, retain owner)
                    await db.realProperty.update({
                        where: { id: property.id },
                        data: {
                            area: Number(property.area) - finalArea,
                            marketValue: Number(property.marketValue) - displayValue,
                        }
                    });

                    // Create the new portion property
                    await db.realProperty.create({
                        data: {
                            objid: `${property.objid}-PORTION-${randomLetters}-${uniqueIdSegment}`,
                            pin: newPin,
                            taxdecnumber: property.taxdecnumber,
                            owner: updatedOwner,
                            rputype: property.rputype,
                            barangay: property.barangay,
                            classcode: property.classcode,
                            lotNumber: finalLotNumber,
                            blockNumber: property.blockNumber,
                            surveyno: property.surveyno,
                            tctOct: property.tctOct,
                            area: finalArea,
                            marketValue: displayValue,
                            userId: userId,
                        }
                    });
                } else {
                    // Update original property completely (full transfer). When the whole remaining
                    // area passes under a new lot number (e.g. 1427-C-2 → 1427-C-2-F), the record takes it.
                    const renamedLot = finalLotNumber && finalLotNumber !== (property.lotNumber || "") ? finalLotNumber : undefined;
                    await db.realProperty.update({
                        where: { id: property.id },
                        data: {
                            owner: updatedOwner,
                            ...(renamedLot ? { lotNumber: renamedLot } : {})
                        }
                    });
                }
            }

            // 4. One computation for the whole NewTransferTax: groups, ₱500 minimum once per group,
            //    penalties on group totals, header = sum of groups.
            await rebuildTransferTaxTotals(db, newTransferTax.id, now, holidays);

            return notarialId as string;
        }, { timeout: 60000, maxWait: 10000 });

        return { success: true, notarialDocumentId: notarialId };

    } catch (error) {
        console.error("Error saving transfer tax:", error);
        return { error: "Failed to save transaction" };
    }
}

export async function getTransactionsByNotarialId(notarialId: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const document = await prisma.notarialDocument.findUnique({
            where: { id: notarialId },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        designation: true,
                    }
                },
                newTransferTaxes: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                designation: true,
                            }
                        },
                        t_transfertaxdetails: {
                            include: {
                                realProperty: true
                            }
                        },
                        capturedPayment: true,
                        // The latest ETRACS order of payment: its barcode goes on the computation sheet.
                        bills: { orderBy: { createdAt: 'desc' }, take: 1 }
                    },
                    orderBy: {
                        t_DateCompute: 'desc'
                    }
                }
            }
        });

        if (!document) {
            return { error: "Notarial Document not found." };
        }

        // Serialize the document to convert Prisma Decimal objects to plain strings
        const plainDocument = JSON.parse(JSON.stringify(document));

        return { success: true, document: plainDocument };
    } catch (error) {
        console.error("Error fetching transactions:", error);
        return { error: "Failed to fetch transactions." };
    }
}

// Removed getAllTransferTaxes to prevent heap space out of memory issues.

export async function getPaginatedTransferTaxes(
    page: number = 1, 
    limit: number = 10, 
    searchQuery: string = "",
    statusFilter: string = "all"
) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const skip = (page - 1) * limit;

        const conditions: any[] = [];
        if (statusFilter && statusFilter !== "all") {
            if (statusFilter === "pending approval") {
                conditions.push({ t_status: { in: ["pending approval", "pending"] } });
            } else {
                conditions.push({ t_status: { equals: statusFilter, mode: 'insensitive' } });
            }
        }
        if (searchQuery) {
            conditions.push({
                OR: [
                    { t_controlNumber: { contains: searchQuery, mode: 'insensitive' } },
                    {
                        t_transfertaxdetails: {
                            some: {
                                OR: [
                                    { nt_transferee: { contains: searchQuery, mode: 'insensitive' } },
                                    { nt_transferror: { contains: searchQuery, mode: 'insensitive' } },
                                ]
                            }
                        }
                    }
                ]
            });
        }

        const whereClause: any = conditions.length > 0 ? { AND: conditions } : {};

        const [taxes, total] = await Promise.all([
            prisma.newTransferTax.findMany({
                where: whereClause,
                skip,
                take: limit,
                include: {
                    notarialDocument: true,
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            designation: true
                        }
                    },
                    t_transfertaxdetails: {
                        include: {
                            realProperty: true
                        }
                    },
                    capturedPayment: true,
                    // The latest ETRACS order of payment (status line and actions).
                    bills: { orderBy: { createdAt: 'desc' }, take: 1 }
                },
                orderBy: {
                    t_DateCompute: 'desc'
                }
            }),
            prisma.newTransferTax.count({ where: whereClause })
        ]);

        const txIds = taxes.map(t => t.id);
        const overrides = await prisma.overrideRequest.findMany({
            where: {
                transactionId: { in: txIds },
                requestedBy: session.user.id,
                status: 'APPROVED'
            }
        });

        const overridesByTx: Record<string, any[]> = {};
        for (const req of overrides) {
            if (!overridesByTx[req.transactionId]) overridesByTx[req.transactionId] = [];
            overridesByTx[req.transactionId].push(req);
        }

        const taxesWithOverrides = taxes.map(tx => ({
            ...tx,
            approvedOverrides: overridesByTx[tx.id] || []
        }));

        const plainTaxes = JSON.parse(JSON.stringify(taxesWithOverrides));

        return { 
            success: true, 
            taxes: plainTaxes, 
            total, 
            totalPages: Math.ceil(total / limit) 
        };
    } catch (error) {
        console.error("Error fetching paginated transactions:", error);
        return { error: "Failed to fetch paginated transactions." };
    }
}

// Helper to cleanly revert RealProperty changes (owner, area, market value, portion properties)
async function revertRealPropertyChanges(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    txPrisma: any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    details: any[]
) {
    // 1. Group details by realProperty ID so multi-step transactions (e.g. EJS then Sale on the same parcel)
    // are processed holistically rather than clobbering each other
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const propertyGroups: Record<string, any[]> = {};
    for (const dt of details) {
        if (dt.realProperty?.id) {
            if (!propertyGroups[dt.realProperty.id]) {
                propertyGroups[dt.realProperty.id] = [];
            }
            propertyGroups[dt.realProperty.id].push(dt);
        }
    }

    for (const [propId, groupDetails] of Object.entries(propertyGroups)) {
        const parentProperty = await txPrisma.realProperty.findUnique({
            where: { id: propId }
        });

        if (!parentProperty) continue;

        // Earliest detail in the transaction sequence represents the starting state before this document
        const earliestDetail = groupDetails[0];
        const latestDetail = groupDetails[groupDetails.length - 1];

        // All transferees introduced by this transaction
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const transferees = groupDetails
            .map((d: any) => (d.nt_transferee || "").trim().toUpperCase())
            .filter(Boolean);

        const currentOwnerUpper = parentProperty.owner.toUpperCase().trim();
        const latestTransfereeUpper = (latestDetail.nt_transferee || "").toUpperCase().trim();
        const originalTransferor = (earliestDetail.nt_transferror || "").trim();

        let finalRevertedOwner = parentProperty.owner;

        // If the current property owner matches the latest transferee or one of the transferees from this transaction
        if (currentOwnerUpper === latestTransfereeUpper || transferees.some((t: string) => t === currentOwnerUpper || currentOwnerUpper.includes(t))) {
            // Revert directly to the initial transferor
            if (originalTransferor) {
                finalRevertedOwner = originalTransferor;
            }
        } else if (originalTransferor) {
            // Mixed or partial ownership: filter out the transferees from this transaction and restore the transferor(s)
            const currentOwnerList = parseOwners(parentProperty.owner);
            const filteredOwners = currentOwnerList.filter((o: string) => 
                !transferees.some((t: string) => o.includes(t) || t.includes(o))
            );

            const transferorsToAdd = parseOwners(originalTransferor);
            for (const t of transferorsToAdd) {
                if (t && !filteredOwners.includes(t)) {
                    filteredOwners.push(t);
                }
            }

            finalRevertedOwner = filteredOwners.length > 0 ? filteredOwners.join(", ") : originalTransferor;
        }

        // Check for any created portion properties referencing this parent property
        const portionProps = await txPrisma.realProperty.findMany({
            where: {
                objid: { startsWith: `${parentProperty.objid}-PORTION-` },
                taxdecnumber: parentProperty.taxdecnumber
            }
        });

        let restoredAreaIncrement = 0;
        let restoredMvIncrement = 0;

        for (const portion of portionProps) {
            // Match portion to any detail in this transaction (by area or owner)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const matchingDetail = groupDetails.find((d: any) => 
                Math.abs(Number(d.nt_area) - Number(portion.area)) < 0.01 ||
                transferees.some((t: string) => (portion.owner || "").toUpperCase().includes(t))
            );

            if (matchingDetail) {
                restoredAreaIncrement += Number(portion.area);
                restoredMvIncrement += Number(portion.marketValue);

                // Delete the created portion property
                await txPrisma.realProperty.delete({
                    where: { id: portion.id }
                });
            }
        }

        // Update the original parent property (restore owner, area, and market value)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const updateData: any = { owner: finalRevertedOwner };
        if (restoredAreaIncrement > 0) {
            updateData.area = { increment: restoredAreaIncrement };
        }
        if (restoredMvIncrement > 0) {
            updateData.marketValue = { increment: restoredMvIncrement };
        }

        await txPrisma.realProperty.update({
            where: { id: propId },
            data: updateData
        });
    }
}

export async function deleteTransferTax(id: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const dbUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { role: true }
        });

        let overrideId: string | null = null;
        if (dbUser?.role !== 'ADMIN') {
            const override = await prisma.overrideRequest.findFirst({
                where: { 
                    transactionId: id, 
                    requestedBy: session.user.id, 
                    actionType: "DELETE", 
                    status: "APPROVED",
                    OR: [
                        { actionupdate: null },
                        { actionupdate: { not: "done" } }
                    ]
                }
            });
            if (!override) {
                return { error: "Unauthorized. You need an approved override request to delete this transaction." };
            }
            overrideId = override.id;
        }

        const tax = await prisma.newTransferTax.findUnique({
            where: { id },
            include: {
                t_transfertaxdetails: {
                    include: { realProperty: true }
                },
                capturedPayment: true
            }
        });

        if (!tax) {
            return { error: "Transfer tax transaction not found." };
        }

        // Cancel any ETRACS order of payment first, so it cannot be collected after the delete.
        const withdrawError = await withdrawOrMessage(id, session.user.id, { note: "Transaction deleted" });
        if (withdrawError) return { error: withdrawError };

        await prisma.$transaction(async (txPrisma) => {
            // 1. Revert RealProperty updates and delete any spawned portion properties
            await revertRealPropertyChanges(txPrisma, tax.t_transfertaxdetails);

            // 2. Delete captured payment if present to avoid foreign key violation
            if (tax.capturedPayment) {
                await txPrisma.capturedPayment.delete({
                    where: { id: tax.capturedPayment.id }
                });
            }

            // 3. Delete Details
            await txPrisma.newTransferTaxDetails.deleteMany({
                where: { nt_transfertaxid: id }
            });

            // 4. Delete Master
            await txPrisma.newTransferTax.delete({
                where: { id }
            });

            // 5. Update override request if present
            if (overrideId) {
                await txPrisma.overrideRequest.update({
                    where: { id: overrideId },
                    data: { actionupdate: "done" }
                });
            }
        });

        revalidatePath('/newTransferTax');
        revalidatePath('/transfertax');

        return { success: true };
    } catch (error) {
        console.error("Error deleting transaction:", error);
        return { error: "Failed to delete transaction." };
    }
}

export async function recomputeTransferTax(id: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const tax = await prisma.newTransferTax.findUnique({
            where: { id },
            include: { notarialDocument: true }
        });

        if (!tax || !tax.notarialDocument) {
            return { error: "Transaction or Notarial Document not found." };
        }

        // The amount changes: cancel the ETRACS order of payment first.
        const withdrawError = await withdrawOrMessage(id, session.user.id, { note: "Recomputed" });
        if (withdrawError) return { error: withdrawError };

        // Same grouped computation as the save, as of today (holiday-aware due date).
        await prisma.$transaction((db) => rebuildTransferTaxTotals(db, id, new Date()), { timeout: 60000, maxWait: 10000 });

        // Still approved: issue the order again at the new amount.
        let warning: string | undefined;
        if ((tax.t_status || "").toLowerCase() === "approved" && paymentProvider() === "etracs") {
            try {
                await issueBill(id, session.user.id);
            } catch (e) {
                warning = `Recomputed, but the ETRACS order of payment was not issued: ${e instanceof Error ? e.message : e}`;
            }
        }

        return { success: true, warning };
    } catch (error) {
        console.error("Error recomputing transaction:", error);
        return { error: "Failed to recompute transaction." };
    }
}

export async function updateBasicTransferTax(transactionId: string, detailsPayload: any[]) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const dbUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { role: true }
        });

        let overrideId: string | null = null;
        if (dbUser?.role !== 'ADMIN') {
            const override = await prisma.overrideRequest.findFirst({
                where: { 
                    transactionId, 
                    requestedBy: session.user.id, 
                    actionType: "EDIT", 
                    status: "APPROVED",
                    OR: [
                        { actionupdate: null },
                        { actionupdate: { not: "done" } }
                    ]
                }
            });
            if (!override) {
                return { error: "Unauthorized. You need an approved override request to edit this transaction." };
            }
            overrideId = override.id;
        }

        // Fetch transaction and notarial doc to get dates
        const tx = await prisma.newTransferTax.findUnique({
            where: { id: transactionId },
            include: { notarialDocument: true, t_transfertaxdetails: true }
        });

        if (!tx) return { error: "Transaction not found." };

        // The assessment changes and goes back for approval: cancel the ETRACS order of payment first.
        const withdrawError = await withdrawOrMessage(transactionId, session.user.id, { note: "Assessment edited" });
        if (withdrawError) return { error: withdrawError };

        const holidays = await loadHolidayRules();

        await prisma.$transaction(async (prisma) => {
            // Save the edited names and considerations. A row's consideration is its part of the
            // deed's consideration: the group's consideration is the sum of its rows.
            for (const payload of detailsPayload) {
                const detail = tx.t_transfertaxdetails.find((d: any) => d.id === payload.id);
                if (!detail) continue;

                await prisma.newTransferTaxDetails.update({
                    where: { id: payload.id },
                    data: {
                        nt_transferee: payload.transferee,
                        nt_transferror: payload.transferror,
                        nt_considerationvalue: Number(payload.considerationValue) || 0,
                    }
                });

                // Correct the transferee's name on the property without touching the other
                // co-owners (share sales, EJS). Skipped when the transferee is unchanged or is not
                // an owner of this record (e.g. the seller's remaining land after a portion sale).
                const property = await prisma.realProperty.findUnique({
                    where: { id: detail.nt_realpropertyid },
                    select: { owner: true }
                });
                const newOwnerList = renameTransfereeInOwners(property?.owner, detail.nt_transferee, payload.transferee);
                if (newOwnerList !== null) {
                    await prisma.realProperty.update({
                        where: { id: detail.nt_realpropertyid },
                        data: { owner: newOwnerList }
                    });
                }
            }

            // Recompute every group as of the original computation date, then the header.
            await rebuildTransferTaxTotals(prisma, transactionId, tx.t_DateCompute, holidays);

            await prisma.newTransferTax.update({
                where: { id: transactionId },
                data: {
                    t_status: "pending approval",
                    t_approvedDate: null,
                    t_approvedBy: null,
                    t_approvalRemarks: "Assessment updated - requires re-approval"
                }
            });
        }, { timeout: 60000, maxWait: 10000 });

        if (overrideId) {
            await prisma.overrideRequest.update({
                where: { id: overrideId },
                data: { actionupdate: "done" }
            });
        }

        return { success: true };
    } catch (error) {
        console.error("Error in updateBasicTransferTax:", error);
        return { error: "Failed to update transaction." };
    }
}

export async function updateNotarialDocumentAttachment(notarialId: string, documentUrl: string) {
    try {
        await prisma.notarialDocument.update({
            where: { id: notarialId },
            data: { document_url: documentUrl }
        });
        revalidatePath('/newTransferTax');
        return { success: true };
    } catch (error) {
        console.error("Failed to update attachment", error);
        return { success: false, error: "Failed to update attachment" };
    }
}

/** Staff record the OR from the cashier. Mode is always "Captured Payment" (ETRACS receipts are "Online"). */
export async function captureTransferTaxPayment(
    transactionId: string,
    receiptNumber: string,
    amount: number,
    paymentDate: string
) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }
        
        let userId = session.user.id;
        const userExists = await prisma.user.findUnique({ where: { id: userId } });
        if (!userExists) {
            const fallbackUser = await prisma.user.findFirst();
            if (fallbackUser) {
                userId = fallbackUser.id;
            } else {
                return { error: "User session invalid or user deleted." };
            }
        }
        
        const tx = await prisma.newTransferTax.findUnique({
            where: { id: transactionId },
            include: { notarialDocument: true, t_transfertaxdetails: true }
        });
        
        if (!tx || !tx.notarialDocument) {
            return { error: "Transaction not found." };
        }

        if (tx.t_status?.toLowerCase() === "voided") {
            return { error: "Cannot capture payment for a voided transaction." };
        }

        if (tx.t_status?.toLowerCase() !== "approved") {
            return { error: `Transaction must be approved by an authorized Approver before payment can be accepted. Current status: ${tx.t_status}` };
        }

        // With ETRACS, receipts come from the cashier's system; manual capture is the administrator's fallback.
        if (paymentProvider() === "etracs" && userExists?.role !== "ADMIN") {
            return { error: "Payments are recorded from ETRACS. Use \"Check ETRACS\", or ask an administrator to capture it manually." };
        }
        
        // An ETRACS order of payment is open: cancel it, so the same tax cannot be collected twice.
        // If the cashier already collected it there, its receipt has just been recorded instead.
        const withdrawError = await withdrawOrMessage(transactionId, userId, { note: `Payment captured manually, OR ${receiptNumber}` });
        if (withdrawError) return { error: withdrawError };

        const pDate = new Date(paymentDate);
        let isRecomputed = false;
        let finalAmountToCapture = amount;
        
        // Recompute when paid after the validity date (compared by calendar day; the validity
        // date is already moved past weekends and holidays, so paying on it is on time).
        if (toDateKey(pDate) > toDateKey(tx.t_validity)) {
            const result = await prisma.$transaction(
                (db) => rebuildTransferTaxTotals(db, transactionId, pDate),
                { timeout: 60000, maxWait: 10000 }
            );
            isRecomputed = true;
            finalAmountToCapture = result.totalAmountDue;
        }
        
        // Upsert the payment
        await prisma.capturedPayment.upsert({
            where: { cp_NewTransferTaxId: transactionId },
            create: {
                cp_receiptnumber: receiptNumber,
                cp_amount: finalAmountToCapture,
                cp_paymentDate: pDate,
                cp_remarks: "Captured by staff",
                cp_modeOfPayment: MODE_CAPTURED,
                cp_NewTransferTaxId: transactionId,
                cp_UserId: userId
            },
            update: {
                cp_receiptnumber: receiptNumber,
                cp_amount: finalAmountToCapture,
                cp_paymentDate: pDate,
                cp_remarks: "Captured by staff",
                cp_modeOfPayment: MODE_CAPTURED,
                cp_UserId: userId
            }
        });
        
        // Update the NewTransferTax
        await prisma.newTransferTax.update({
            where: { id: transactionId },
            data: {
                t_status: "paid",
                t_paymentStatus: "paid"
            }
        });
        
        return { success: true, isRecomputed };
    } catch (error: any) {
        console.error("Error capturing payment:", error);
        if (error.code === 'P2002') {
             return { error: "Receipt number already exists." };
        }
        return { error: "Failed to capture payment." };
    }
}

export async function voidTransferTaxTransaction(id: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const dbUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { role: true }
        });

        let overrideId: string | null = null;
        if (dbUser?.role !== 'ADMIN') {
            const override = await prisma.overrideRequest.findFirst({
                where: { 
                    transactionId: id, 
                    requestedBy: session.user.id, 
                    actionType: "VOID", 
                    status: "APPROVED",
                    OR: [
                        { actionupdate: null },
                        { actionupdate: { not: "done" } }
                    ]
                }
            });
            if (!override) {
                return { error: "Unauthorized. You need an approved override request to void this transaction." };
            }
            overrideId = override.id;
        }

        const tax = await prisma.newTransferTax.findUnique({
            where: { id },
            include: {
                t_transfertaxdetails: {
                    include: { realProperty: true }
                },
                capturedPayment: true
            }
        });

        if (!tax) {
            return { error: "Transfer tax transaction not found." };
        }

        // Cancel any ETRACS order of payment first, so it cannot be collected after the void.
        const withdrawError = await withdrawOrMessage(id, session.user.id, { note: "Transaction voided" });
        if (withdrawError) return { error: withdrawError };

        await prisma.$transaction(async (txPrisma) => {
            // 1. Revert RealProperty updates and delete any spawned portion properties
            await revertRealPropertyChanges(txPrisma, tax.t_transfertaxdetails);

            // 2. Update captured payment to voided if it exists
            if (tax.capturedPayment) {
                await txPrisma.capturedPayment.update({
                    where: { id: tax.capturedPayment.id },
                    data: {
                        cp_receiptnumber: `VOIDED-${tax.capturedPayment.cp_receiptnumber}-${Date.now()}`
                    }
                });
            }

            // 3. Update transaction status to voided
            await txPrisma.newTransferTax.update({
                where: { id },
                data: {
                    t_status: "voided",
                    t_paymentStatus: "voided",
                    t_voidedDate: new Date(),
                    t_voidedBy: session?.user?.name || "System"
                }
            });

            // 4. Update override request if present
            if (overrideId) {
                await txPrisma.overrideRequest.update({
                    where: { id: overrideId },
                    data: { actionupdate: "done" }
                });
            }
        });

        revalidatePath('/newTransferTax');
        revalidatePath('/transfertax');

        return { success: true };
    } catch (error) {
        console.error("Error voiding transaction:", error);
        return { error: "Failed to void transaction." };
    }
}

export async function requestTransactionOverride(transactionId: string, transactionType: string, actionType: string, reason: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const newRequest = await prisma.overrideRequest.create({
            data: {
                transactionId,
                transactionType,
                actionType,
                reason,
                requestedBy: session.user.id
            }
        });

        // Here we could add a notification or email hook to notify the admin user
        return { success: true, request: newRequest };
    } catch (error) {
        console.error("Error creating override request:", error);
        return { error: "Failed to create override request." };
    }
}

export async function getPendingOverrides() {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized" };
        }

        const dbUser = await prisma.user.findUnique({ where: { id: session.user.id } });
        if (dbUser?.role !== "ADMIN") {
            return { error: "Only admins can view pending overrides" };
        }
        
        const overrides = await prisma.overrideRequest.findMany({
            where: { status: "PENDING" },
            include: { user: true },
            orderBy: { createdAt: 'desc' }
        });
        
        return { success: true, overrides };
    } catch (error) {
        console.error("Error fetching overrides:", error);
        return { error: "Failed to fetch overrides" };
    }
}

export async function processOverrideRequest(requestId: string, approve: boolean) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized" };
        }

        const dbUser = await prisma.user.findUnique({ where: { id: session.user.id } });
        if (dbUser?.role !== "ADMIN") {
            return { error: "Only admins can process overrides" };
        }

        const request = await prisma.overrideRequest.update({
            where: { id: requestId },
            data: {
                status: approve ? "APPROVED" : "REJECTED",
                approvedBy: session.user.id
            }
        });
        
        revalidatePath('/newTransferTax');

        return { success: true, request };
    } catch (error) {
        console.error("Error processing override:", error);
        return { error: "Failed to process override" };
    }
}

export async function updateOverrideAction(requestId: string, actionupdate: "done" | "cancel") {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized" };
        }

        const request = await prisma.overrideRequest.update({
            where: { id: requestId },
            data: {
                actionupdate
            }
        });
        
        revalidatePath('/newTransferTax');

        return { success: true, request };
    } catch (error) {
        console.error("Error updating override action:", error);
        return { error: "Failed to update override action" };
    }
}

export async function approveTransferTaxTransaction(id: string, remarks?: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const userRole = (session.user as any).role;
        if (userRole !== "APPROVER" && userRole !== "ADMIN") {
            return { error: "Unauthorized. Approving rights require an APPROVER role." };
        }

        const dbUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { name: true, designation: true }
        });

        const approverName = dbUser?.name || session.user.name || "Authorized Approver";

        const existingTax = await prisma.newTransferTax.findUnique({
            where: { id }
        });

        if (!existingTax) {
            return { error: "Transaction not found." };
        }

        if (existingTax.t_status === "voided") {
            return { error: "Cannot approve a voided transaction." };
        }

        if (existingTax.t_status === "paid") {
            return { error: "Transaction is already paid and completed." };
        }

        const updated = await prisma.newTransferTax.update({
            where: { id },
            data: {
                t_status: "approved",
                t_approvedDate: new Date(),
                t_approvedBy: approverName,
                t_approvalRemarks: remarks?.trim() || "Approved computation assessment"
            }
        });

        // ETRACS: issue the order of payment. A failure does not undo the approval; staff retry
        // with "Issue order of payment".
        let message = `Control No. ${existingTax.t_controlNumber} approved successfully. Ready for payment capture.`;
        let warning: string | undefined;
        if (paymentProvider() === "etracs") {
            try {
                const bill = await issueBill(id, session.user.id);
                if (bill.issued) message = `Control No. ${existingTax.t_controlNumber} approved. ETRACS order of payment issued (${bill.barcode}).`;
            } catch (e) {
                warning = `Approved, but the ETRACS order of payment was not issued: ${e instanceof Error ? e.message : e}`;
            }
        }

        revalidatePath("/viewTransferTaxList");
        revalidatePath("/newTransferTax");
        revalidatePath(`/newTransferTax/summary/${existingTax.t_NotarialId}`);

        return { 
            success: true, 
            warning,
            message,
            tax: JSON.parse(JSON.stringify(updated)) 
        };
    } catch (error) {
        console.error("Error approving transaction:", error);
        return { error: "Failed to approve transfer tax transaction." };
    }
}

export async function rejectTransferTaxTransaction(id: string, reason: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const userRole = (session.user as any).role;
        if (userRole !== "APPROVER" && userRole !== "ADMIN") {
            return { error: "Unauthorized. Approving rights require an APPROVER role." };
        }

        const dbUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { name: true, designation: true }
        });

        const approverName = dbUser?.name || session.user.name || "Authorized Approver";

        const existingTax = await prisma.newTransferTax.findUnique({
            where: { id }
        });

        if (!existingTax) {
            return { error: "Transaction not found." };
        }

        if (existingTax.t_status === "voided" || existingTax.t_status === "paid") {
            return { error: `Cannot reject a ${existingTax.t_status} transaction.` };
        }

        const withdrawError = await withdrawOrMessage(id, session.user.id, { note: "Returned for revision" });
        if (withdrawError) return { error: withdrawError };

        const updated = await prisma.newTransferTax.update({
            where: { id },
            data: {
                t_status: "pending approval",
                t_approvedDate: null,
                t_approvedBy: null,
                t_approvalRemarks: `Returned for revision by ${approverName}: ${reason}`
            }
        });

        revalidatePath("/viewTransferTaxList");
        revalidatePath("/newTransferTax");
        revalidatePath(`/newTransferTax/summary/${existingTax.t_NotarialId}`);

        return { 
            success: true, 
            message: `Control No. ${existingTax.t_controlNumber} returned for revision.`,
            tax: JSON.parse(JSON.stringify(updated)) 
        };
    } catch (error) {
        console.error("Error rejecting transaction:", error);
        return { error: "Failed to return transaction for revision." };
    }
}

export async function getTransferTaxById(id: string) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { error: "Unauthorized. Please log in." };
        }

        const tax = await prisma.newTransferTax.findUnique({
            where: { id },
            include: {
                notarialDocument: {
                    include: {
                        user: {
                            select: { name: true, designation: true, email: true }
                        }
                    }
                },
                user: {
                    select: { name: true, designation: true, email: true }
                },
                t_transfertaxdetails: {
                    include: {
                        realProperty: true
                    }
                },
                capturedPayment: true
            }
        });

        if (!tax) {
            return { error: "Transfer tax record not found." };
        }

        return { success: true, tax: JSON.parse(JSON.stringify(tax)) };
    } catch (error) {
        console.error("Error fetching transfer tax by ID:", error);
        return { error: "Failed to fetch transfer tax record." };
    }
}

