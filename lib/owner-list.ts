// lib/owner-list.ts
//
// Owner names on a property are stored as one string ("JUAN DELA CRUZ, MARIA SANTOS").
// These helpers read and adjust that list without losing the other co-owners.

const DELIMITERS = ["SPS.", "SPS", "SPOUSES", "M/T", "MARRIED TO", "MARRIED", " AND ", "&", ";", ","];

/** Split an owner string into individual names (upper case, trimmed). */
export function parseOwners(ownerStr: string | null | undefined): string[] {
    if (!ownerStr || !ownerStr.trim()) return [];
    let s = ownerStr.toUpperCase();
    for (const d of DELIMITERS) s = s.split(d).join("|");
    const parsed = s
        .split("|")
        .map((n) => n.trim())
        .filter((n) => n.length > 2 && n !== "ET AL" && n !== "ET AL." && n !== "AND");
    return parsed.length > 0 ? parsed : [ownerStr.trim().toUpperCase()];
}

const sameNames = (a: string[], b: string[]) =>
    a.length === b.length && [...a].sort().every((n, i) => n === [...b].sort()[i]);

/**
 * After the transferee of a saved transaction is corrected, update a property's owner list:
 * the old transferee name(s) are replaced by the new one(s) and every other co-owner stays.
 *
 * Returns null when the property should not change: the transferee is unchanged, or none of
 * the old transferee names is on this property (for example the seller's remaining land after
 * a portion sale, or a property that has since passed to someone else).
 */
export function renameTransfereeInOwners(
    currentOwners: string | null | undefined,
    oldTransferee: string | null | undefined,
    newTransferee: string | null | undefined
): string | null {
    const oldNames = parseOwners(oldTransferee);
    const newNames = parseOwners(newTransferee);
    if (newNames.length === 0 || sameNames(oldNames, newNames)) return null;

    const owners = parseOwners(currentOwners);
    const kept = owners.filter((o) => !oldNames.includes(o));
    if (kept.length === owners.length) return null; // the transferee is not an owner of this property

    for (const n of newNames) if (!kept.includes(n)) kept.push(n);
    return kept.join(", ");
}

export interface OwnerAfterTransferInput {
    /** Owner string of the property record before the transfer. */
    currentOwner: string;
    transferee: string;
    transferor: string;
    /** EJS or share sale: the co-owners whose share passes (they leave the list). */
    selectedOwners?: string[];
    /** Names parsed from the owner string on the transaction screen (EJS / share sale). */
    parsedOwners?: string[];
    /** True when the transfer is a portion that becomes its own property record. */
    splitPortion: boolean;
    /**
     * An undivided share received without naming who gives it up (adjudication by percent):
     * the transferee joins the owner list and every current co-owner stays.
     */
    addTransfereeOnly?: boolean;
}

/** Owner string for the record that receives the transfer. */
export function ownerAfterTransfer(input: OwnerAfterTransferInput): string {
    const transfereeCaps = (input.transferee || "").toUpperCase().trim();

    // A split-off portion is a new lot that belongs to its transferee alone, even when the
    // transferee was already a co-owner of the mother lot. (Removing the transferors here used
    // to leave the new lot with no owner at all.)
    if (input.splitPortion) return transfereeCaps || input.currentOwner;

    const isTransfereeAlreadyOwner = input.currentOwner.toUpperCase().includes(transfereeCaps);
    const transfereeNames = parseOwners(transfereeCaps);

    if (input.addTransfereeOnly) {
        const owners = parseOwners(input.currentOwner);
        for (const n of transfereeNames) if (!owners.includes(n)) owners.push(n);
        return owners.join(", ");
    }

    if (input.selectedOwners && input.selectedOwners.length > 0) {
        // EJS / share sale: the selected co-owners leave, the transferee joins, everyone else stays.
        const newOwnerList = (input.parsedOwners ?? parseOwners(input.currentOwner)).filter(
            (o) => !input.selectedOwners!.includes(o)
        );
        if (!isTransfereeAlreadyOwner) newOwnerList.push(transfereeCaps);
        return newOwnerList.join(", ");
    }

    if (isTransfereeAlreadyOwner) {
        // A co-owner acquires the others' interest: remove the transferors from the list.
        // The transferee is often listed among the transferors (all heirs adjudicate to one of
        // them): never remove the transferee, or the property is left with no owner.
        const transferorsToRemove = input.transferor.toUpperCase().split(",").map((t) => t.trim()).filter(Boolean);
        const remaining = parseOwners(input.currentOwner).filter(
            (o) => transfereeNames.includes(o) || !transferorsToRemove.some((t) => o.includes(t) || t.includes(o))
        );
        return remaining.length > 0 ? remaining.join(", ") : transfereeCaps;
    }

    // A new buyer of the whole property becomes its sole owner.
    return transfereeCaps;
}
