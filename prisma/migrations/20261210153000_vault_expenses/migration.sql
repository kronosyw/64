-- CreateTable
CREATE TABLE "vault_expenses" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "registered_date" DATE NOT NULL,
    "usage_date" DATE NOT NULL,
    "item" TEXT,
    "detail" TEXT,
    "amount" INTEGER NOT NULL,
    "memo" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vault_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vault_expenses_branch_id_usage_date_idx" ON "vault_expenses"("branch_id", "usage_date");

-- AddForeignKey
ALTER TABLE "vault_expenses" ADD CONSTRAINT "vault_expenses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;