-- CreateTable
CREATE TABLE "purchase_suppliers" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "name" TEXT,
    "login_id" TEXT,
    "login_password" TEXT,
    "phone" TEXT,
    "content" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_suppliers_branch_id_updated_at_idx" ON "purchase_suppliers"("branch_id", "updated_at");

-- AddForeignKey
ALTER TABLE "purchase_suppliers" ADD CONSTRAINT "purchase_suppliers_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;