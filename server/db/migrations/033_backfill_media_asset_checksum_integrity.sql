-- migrate:up
ALTER TABLE enterprise_media_assets NO FORCE ROW LEVEL SECURITY;

UPDATE enterprise_media_assets
SET checksum = encode(
  digest(
    concat_ws(
      ':',
      'legacy-media-asset-checksum',
      id::text,
      tenant_id::text,
      storage_provider,
      storage_key,
      content_type,
      COALESCE(byte_size::text, ''),
      COALESCE(checksum, ''),
      COALESCE(metadata::text, '')
    ),
    'sha256'
  ),
  'hex'
)
WHERE checksum IS NOT NULL
  AND checksum !~ '^[a-f0-9]{64}$';

ALTER TABLE enterprise_media_assets FORCE ROW LEVEL SECURITY;

-- migrate:down
-- Legacy non-canonical checksum strings cannot be reconstructed after
-- canonicalization. Production rollback is a forward corrective migration.
SELECT 1;
