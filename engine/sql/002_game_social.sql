-- =============================================================================
-- SweetForge — migrasi 002: komen & undian (like/dislike) untuk game
-- =============================================================================
-- Selamat dijalankan BANYAK KALI (semua IF NOT EXISTS / ON CONFLICT).
-- TIDAK memadam atau mengubah jadual sedia ada. Data lama dalam "Object" kekal.
--
-- Kenapa jadual baharu?
--   Sebelum ni komen & undian disimpan sebagai fail JSON (games/<id>.comments.json
--   dan games/<id>.reviews.json) dalam SATU bucket "default-user" yang dikongsi
--   semua pemain. Setiap undi = read-modify-write seluruh fail, jadi dua pemain
--   yang undi serentak akan saling menimpa. Relational table + UNIQUE (gameId,
--   voterId) menyelesaikan race itu dan membolehkan kiraan dibuat terus di SQL.
--
-- Bahagian 3 (IMPORT) cuba salin data lama dari "Object". Jalankan SELECT di
-- bahagian 3 dahulu (dikomen) untuk semak jumlah, kemudian buka komen.
-- =============================================================================

-- 1) Komen -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "GameComment" (
  "id"           TEXT PRIMARY KEY,
  "gameId"       TEXT NOT NULL,
  "voterId"      TEXT NOT NULL,
  "displayName"  TEXT NOT NULL DEFAULT 'Anonymous',
  "avatar"       TEXT NOT NULL DEFAULT '',
  "voteType"     TEXT NOT NULL CHECK ("voteType" IN ('like', 'unlike')),
  "text"         TEXT NOT NULL,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "GameComment_gameId_createdAt_idx"
  ON "GameComment" ("gameId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "GameComment_voterId_createdAt_idx"
  ON "GameComment" ("voterId", "createdAt");

-- 2) Undi (like / unlike) — satu undi setiap voter setiap game --------------
CREATE TABLE IF NOT EXISTS "GameVote" (
  "gameId"     TEXT NOT NULL,
  "voterId"    TEXT NOT NULL,
  "voteType"   TEXT NOT NULL CHECK ("voteType" IN ('like', 'unlike')),
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("gameId", "voterId")
);
CREATE INDEX IF NOT EXISTS "GameVote_gameId_voteType_idx"
  ON "GameVote" ("gameId", "voteType");

-- 3) IMPORT data lama (best-effort, selamat dijalankan berulang) -------------
-- Semak dahulu berapa banyak baris yang akan diimport:
--
--   SELECT count(*) FROM "Object" WHERE "key" LIKE 'games/%.comments.json';
--   SELECT count(*) FROM "Object" WHERE "key" LIKE 'games/%.reviews.json';
--
-- Kemudian jalankan dua INSERT di bawah.

-- SECURITY/ROBUSTNESS (laporan semakan: "Data tidak sah boleh menyebabkan
-- proses import gagal"): cast ::jsonb pada data rosak akan GAGALKAN seluruh
-- migrasi. Fungsi ini parse selamat — data tak sah → NULL → baris dilangkau.
CREATE OR REPLACE FUNCTION sf_safe_jsonb(raw TEXT) RETURNS jsonb AS $$
DECLARE
  result jsonb;
BEGIN
  BEGIN
    result := raw::jsonb;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
  RETURN result;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 3a) Komen lama
INSERT INTO "GameComment" ("id", "gameId", "voterId", "displayName", "avatar", "voteType", "text", "createdAt")
SELECT
  c->>'id',
  regexp_replace(src."key", '^games/(.+)\.comments\.json$', '\1'),
  COALESCE(NULLIF(c->>'voterId', ''), 'legacy-' || src."userId"),
  COALESCE(NULLIF(c->>'user', ''), 'Anonymous'),
  COALESCE(c->>'avatar', ''),
  CASE WHEN c->>'voteType' = 'unlike' THEN 'unlike' ELSE 'like' END,
  COALESCE(c->>'text', ''),
  CASE
    WHEN c->>'createdAt' ~ '^[0-9]+$'
      THEN to_timestamp((c->>'createdAt')::numeric / 1000)
    ELSE src."updatedAt"
  END
FROM (
  SELECT o."key", o."userId", o."updatedAt",
         sf_safe_jsonb(convert_from(o."data", 'UTF8')) AS j
  FROM "Object" o
  WHERE o."key" LIKE 'games/%.comments.json'
) AS src
CROSS JOIN LATERAL jsonb_array_elements(src.j) AS c
WHERE src.j IS NOT NULL
  AND jsonb_typeof(src.j) = 'array'
  AND c->>'id' IS NOT NULL AND COALESCE(c->>'text', '') <> ''
ON CONFLICT ("id") DO NOTHING;

-- 3b) Undi lama (dari "voters" dalam reviews.json)
INSERT INTO "GameVote" ("gameId", "voterId", "voteType", "updatedAt")
SELECT
  regexp_replace(src."key", '^games/(.+)\.reviews\.json$', '\1'),
  v.key,
  v.value,
  src."updatedAt"
FROM (
  SELECT o."key", o."updatedAt",
         sf_safe_jsonb(convert_from(o."data", 'UTF8')) -> 'voters' AS voters
  FROM "Object" o
  WHERE o."key" LIKE 'games/%.reviews.json'
) AS src
CROSS JOIN LATERAL jsonb_each_text(src.voters) AS v
WHERE src.voters IS NOT NULL AND jsonb_typeof(src.voters) = 'object'
  AND v.value IN ('like', 'unlike')
ON CONFLICT ("gameId", "voterId") DO NOTHING;
