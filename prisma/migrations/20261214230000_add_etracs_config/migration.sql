-- CreateTable
CREATE TABLE "EtracsConfig" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "title" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EtracsConfig_pkey" PRIMARY KEY ("key")
);
