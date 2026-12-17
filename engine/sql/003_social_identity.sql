-- =============================================================================
-- SweetForge — migrasi 003: pengikatan identiti pengundi (server-issued)
-- =============================================================================
-- Laporan keselamatan: X-Voter-Id dihantar oleh client dan BOLEH DITUKAR —
-- sesiapa boleh mengundi / berkomen menyamar sebagai pengguna lain.
-- Penyelesaian: server terbitkan kuki HttpOnly (sf_voter) dan setiap baris
-- diikat pada identityHash = HMAC-SHA256(secret, token). Client tidak boleh
-- memilih identityHash.
--
-- Selamat dijalankan BANYAK KALI (IF NOT EXISTS). Baris lama (identityHash
-- NULL) ialah data legacy — baris undi legacy akan "di-adopt" oleh pengundi
-- pertama selepas deploy; komen legacy kekal tak berubah (append-only).
-- =============================================================================

ALTER TABLE "GameVote"   ADD COLUMN IF NOT EXISTS "identityHash" TEXT;
ALTER TABLE "GameComment" ADD COLUMN IF NOT EXISTS "identityHash" TEXT;

CREATE INDEX IF NOT EXISTS "GameComment_identityHash_createdAt_idx"
  ON "GameComment" ("identityHash", "createdAt" DESC);
