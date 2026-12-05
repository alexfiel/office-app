const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2 })
const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 })

/** ₱ 48,250.00 */
export const formatPeso = (n: number) => peso.format(Number.isFinite(n) ? n : 0)
/** ₱184.2M */
export const formatPesoCompact = (n: number) => `₱${compact.format(Number.isFinite(n) ? n : 0)}`
