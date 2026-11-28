-- account-kit 0.7.1 -> 0.8.0 (PostgreSQL). Idempotent: safe to run repeatedly.
-- Adds auth.users.password_must_change. Existing accounts get false until a
-- password login with plaintext that fails the current policy.

ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS password_must_change BOOLEAN NOT NULL DEFAULT false;
