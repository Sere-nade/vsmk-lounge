-- CreateTable
CREATE TABLE "AdminAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "usernameHash" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MOGI_UPDATER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminAccount_usernameHash_key" ON "AdminAccount"("usernameHash");

-- CreateIndex
CREATE INDEX "AdminAccount_role_idx" ON "AdminAccount"("role");

-- CreateIndex
CREATE INDEX "AdminAccount_isActive_idx" ON "AdminAccount"("isActive");

-- Seed owner account.
INSERT INTO "AdminAccount" (
    "id",
    "usernameHash",
    "passwordHash",
    "role",
    "isActive",
    "createdAt",
    "updatedAt"
) VALUES (
    'owner_misete',
    'f89282c6715c66de86df77a947f61137f6c7d462b98bf8817bacf2b712ac00b7',
    '$2b$12$926HLqHldLqzx1yF7cDuguMyOfWy3CWzW5XFeq.auudNZi9GypFIO',
    'OWNER',
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
);
