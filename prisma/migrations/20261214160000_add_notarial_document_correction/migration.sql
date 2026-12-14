-- CreateTable
CREATE TABLE "NotarialDocumentCorrection" (
    "id" TEXT NOT NULL,
    "notarialDocumentId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT NOT NULL,
    "newValue" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "correctedById" TEXT NOT NULL,
    "correctedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotarialDocumentCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotarialDocumentCorrection_notarialDocumentId_idx" ON "NotarialDocumentCorrection"("notarialDocumentId");

-- AddForeignKey
ALTER TABLE "NotarialDocumentCorrection" ADD CONSTRAINT "NotarialDocumentCorrection_notarialDocumentId_fkey" FOREIGN KEY ("notarialDocumentId") REFERENCES "NotarialDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
