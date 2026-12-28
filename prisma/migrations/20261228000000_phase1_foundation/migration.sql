-- Enable PostGIS and pgvector extensions early for GIS & RAG phases
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DELETED');
CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'ADMIN', 'REVIEWER', 'MEMBER', 'VIEWER');
CREATE TYPE "DocumentType" AS ENUM ('DEED', 'KHATIAN', 'PORCHA', 'MUTATION', 'TAX_RECEIPT', 'MOUZA_MAP', 'SUCCESSION_CERTIFICATE', 'COURT_ORDER', 'LEASE', 'ACQUISITION_NOTICE', 'OTHER', 'UNKNOWN');
CREATE TYPE "DocumentStatus" AS ENUM ('UPLOADED', 'SCANNING', 'QUARANTINED', 'QUEUED', 'PROCESSING', 'NEEDS_REVIEW', 'COMPLETED', 'FAILED');
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');
CREATE TYPE "FieldReviewStatus" AS ENUM ('UNREVIEWED', 'CONFIRMED', 'CORRECTED', 'REJECTED');
CREATE TYPE "Severity" AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "FindingStatus" AS ENUM ('OPEN', 'EXPLAINED', 'RESOLVED', 'DISMISSED');

-- Drop legacy RefreshSession table and migrate User -> user
DROP TABLE IF EXISTS "RefreshSession";

ALTER TABLE "User" RENAME TO "user";
ALTER TABLE "user" RENAME CONSTRAINT "User_pkey" TO "user_pkey";
ALTER INDEX "User_email_key" RENAME TO "user_email_key";

ALTER TABLE "user"
    ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
    ADD COLUMN "phone" TEXT,
    ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "user_phone_key" ON "user"("phone");

-- CreateTable
CREATE TABLE "session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "familyId" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspace" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "workspace_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspace_member" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "WorkspaceRole" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_member_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "land_case" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "land_case_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "landCaseId" UUID,
    "uploadedById" UUID NOT NULL,
    "type" "DocumentType" NOT NULL DEFAULT 'UNKNOWN',
    "status" "DocumentStatus" NOT NULL DEFAULT 'UPLOADED',
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "document_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_page" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "pageNo" INTEGER NOT NULL,
    "imageKey" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_page_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "processing_job" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "processing_job_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ocr_result" (
    "id" UUID NOT NULL,
    "pageId" UUID NOT NULL,
    "engine" TEXT NOT NULL,
    "engineVersion" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "blocks" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ocr_result_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "extraction" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "schemaVersion" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "extraction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "extracted_field" (
    "id" UUID NOT NULL,
    "extractionId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "rawValue" TEXT,
    "normalizedValue" TEXT,
    "confidence" DOUBLE PRECISION,
    "sourcePage" INTEGER,
    "evidence" TEXT,
    "reviewStatus" "FieldReviewStatus" NOT NULL DEFAULT 'UNREVIEWED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "extracted_field_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_explanation" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "extractionVersion" INTEGER NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'bn',
    "summary" TEXT NOT NULL,
    "citations" JSONB NOT NULL,
    "missingFields" JSONB NOT NULL,
    "disclaimer" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_explanation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "field_correction" (
    "id" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "correctedById" UUID NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "field_correction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "comparison" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "landCaseId" UUID,
    "rulesVersion" TEXT NOT NULL,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comparison_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "comparison_document" (
    "id" UUID NOT NULL,
    "comparisonId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comparison_document_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "finding" (
    "id" UUID NOT NULL,
    "comparisonId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "severity" "Severity" NOT NULL,
    "status" "FindingStatus" NOT NULL DEFAULT 'OPEN',
    "description" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "finding_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "report" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "landCaseId" UUID,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "storageKey" TEXT,
    "inputSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "workspaceId" UUID,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID,
    "ip" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "session_refreshTokenHash_key" ON "session"("refreshTokenHash");
CREATE INDEX "session_userId_idx" ON "session"("userId");
CREATE INDEX "session_familyId_idx" ON "session"("familyId");
CREATE INDEX "session_expiresAt_idx" ON "session"("expiresAt");

CREATE UNIQUE INDEX "workspace_slug_key" ON "workspace"("slug");
CREATE INDEX "workspace_member_workspaceId_idx" ON "workspace_member"("workspaceId");
CREATE INDEX "workspace_member_userId_idx" ON "workspace_member"("userId");
CREATE UNIQUE INDEX "workspace_member_workspaceId_userId_key" ON "workspace_member"("workspaceId", "userId");

CREATE INDEX "land_case_workspaceId_idx" ON "land_case"("workspaceId");

CREATE UNIQUE INDEX "document_storageKey_key" ON "document"("storageKey");
CREATE INDEX "document_workspaceId_idx" ON "document"("workspaceId");
CREATE INDEX "document_landCaseId_idx" ON "document"("landCaseId");
CREATE INDEX "document_uploadedById_idx" ON "document"("uploadedById");
CREATE UNIQUE INDEX "document_workspaceId_sha256_key" ON "document"("workspaceId", "sha256");

CREATE UNIQUE INDEX "document_page_documentId_pageNo_key" ON "document_page"("documentId", "pageNo");

CREATE UNIQUE INDEX "processing_job_idempotencyKey_key" ON "processing_job"("idempotencyKey");
CREATE INDEX "processing_job_documentId_idx" ON "processing_job"("documentId");

CREATE INDEX "ocr_result_pageId_idx" ON "ocr_result"("pageId");

CREATE UNIQUE INDEX "extraction_documentId_version_key" ON "extraction"("documentId", "version");
CREATE INDEX "extracted_field_extractionId_idx" ON "extracted_field"("extractionId");
CREATE INDEX "document_explanation_documentId_idx" ON "document_explanation"("documentId");

CREATE INDEX "field_correction_fieldId_idx" ON "field_correction"("fieldId");
CREATE INDEX "field_correction_correctedById_idx" ON "field_correction"("correctedById");

CREATE INDEX "comparison_workspaceId_idx" ON "comparison"("workspaceId");
CREATE INDEX "comparison_landCaseId_idx" ON "comparison"("landCaseId");
CREATE INDEX "comparison_document_documentId_idx" ON "comparison_document"("documentId");
CREATE UNIQUE INDEX "comparison_document_comparisonId_documentId_key" ON "comparison_document"("comparisonId", "documentId");

CREATE INDEX "finding_comparisonId_idx" ON "finding"("comparisonId");

CREATE INDEX "report_workspaceId_idx" ON "report"("workspaceId");
CREATE INDEX "report_landCaseId_idx" ON "report"("landCaseId");
CREATE INDEX "report_createdById_idx" ON "report"("createdById");

CREATE INDEX "audit_log_workspaceId_idx" ON "audit_log"("workspaceId");
CREATE INDEX "audit_log_actorId_idx" ON "audit_log"("actorId");
CREATE INDEX "audit_log_entityType_entityId_idx" ON "audit_log"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "land_case" ADD CONSTRAINT "land_case_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document" ADD CONSTRAINT "document_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document" ADD CONSTRAINT "document_landCaseId_fkey" FOREIGN KEY ("landCaseId") REFERENCES "land_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "document" ADD CONSTRAINT "document_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_page" ADD CONSTRAINT "document_page_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "processing_job" ADD CONSTRAINT "processing_job_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ocr_result" ADD CONSTRAINT "ocr_result_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "document_page"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extraction" ADD CONSTRAINT "extraction_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extracted_field" ADD CONSTRAINT "extracted_field_extractionId_fkey" FOREIGN KEY ("extractionId") REFERENCES "extraction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_explanation" ADD CONSTRAINT "document_explanation_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "field_correction" ADD CONSTRAINT "field_correction_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "extracted_field"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "field_correction" ADD CONSTRAINT "field_correction_correctedById_fkey" FOREIGN KEY ("correctedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "comparison" ADD CONSTRAINT "comparison_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "comparison" ADD CONSTRAINT "comparison_landCaseId_fkey" FOREIGN KEY ("landCaseId") REFERENCES "land_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "comparison_document" ADD CONSTRAINT "comparison_document_comparisonId_fkey" FOREIGN KEY ("comparisonId") REFERENCES "comparison"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "comparison_document" ADD CONSTRAINT "comparison_document_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "finding" ADD CONSTRAINT "finding_comparisonId_fkey" FOREIGN KEY ("comparisonId") REFERENCES "comparison"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "report" ADD CONSTRAINT "report_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "report" ADD CONSTRAINT "report_landCaseId_fkey" FOREIGN KEY ("landCaseId") REFERENCES "land_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "report" ADD CONSTRAINT "report_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
