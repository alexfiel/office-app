-- DropForeignKey
ALTER TABLE "capturedPayment" DROP CONSTRAINT "capturedPayment_cp_UserId_fkey";

-- AlterTable
ALTER TABLE "capturedPayment" ALTER COLUMN "cp_UserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "TransferTaxBill" (
    "id" TEXT NOT NULL,
    "transferTaxId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "breakdown" JSONB NOT NULL,
    "goodUntil" TIMESTAMP(3) NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'etracs',
    "externalRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "orNumber" TEXT,
    "paidAt" TIMESTAMP(3),
    "paidAmount" DECIMAL(14,2),
    "shortfall" DECIMAL(14,2),
    "cancelReason" TEXT,
    "cancelNote" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransferTaxBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GatewaySyncState" (
    "id" TEXT NOT NULL,
    "cursor" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GatewaySyncState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EtracsAccount" (
    "key" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "title" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EtracsAccount_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "PaymentEventLog" (
    "id" TEXT NOT NULL,
    "transferTaxId" TEXT,
    "billId" TEXT,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEventLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TransferTaxBill_transferTaxId_status_idx" ON "TransferTaxBill"("transferTaxId", "status");

-- CreateIndex
CREATE INDEX "TransferTaxBill_provider_status_idx" ON "TransferTaxBill"("provider", "status");

-- CreateIndex
CREATE INDEX "PaymentEventLog_transferTaxId_idx" ON "PaymentEventLog"("transferTaxId");

-- CreateIndex
CREATE INDEX "PaymentEventLog_createdAt_idx" ON "PaymentEventLog"("createdAt");

-- AddForeignKey
ALTER TABLE "capturedPayment" ADD CONSTRAINT "capturedPayment_cp_UserId_fkey" FOREIGN KEY ("cp_UserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferTaxBill" ADD CONSTRAINT "TransferTaxBill_transferTaxId_fkey" FOREIGN KEY ("transferTaxId") REFERENCES "NewTransferTax"("id") ON DELETE CASCADE ON UPDATE CASCADE;

