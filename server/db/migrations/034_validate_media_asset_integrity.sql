-- migrate:up
ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_identity_present_check;

ALTER TABLE enterprise_media_assets
ADD CONSTRAINT enterprise_media_assets_identity_present_check
CHECK (
  btrim(storage_key) <> ''
  AND btrim(content_type) <> ''
) NOT VALID;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_byte_size_nonnegative_check;

ALTER TABLE enterprise_media_assets
ADD CONSTRAINT enterprise_media_assets_byte_size_nonnegative_check
CHECK (byte_size IS NULL OR byte_size >= 0) NOT VALID;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_checksum_sha256_check;

ALTER TABLE enterprise_media_assets
ADD CONSTRAINT enterprise_media_assets_checksum_sha256_check
CHECK (checksum IS NULL OR checksum ~ '^[a-f0-9]{64}$') NOT VALID;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_metadata_object_check;

ALTER TABLE enterprise_media_assets
ADD CONSTRAINT enterprise_media_assets_metadata_object_check
CHECK (jsonb_typeof(metadata) = 'object') NOT VALID;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_lifecycle_deleted_at_check;

ALTER TABLE enterprise_media_assets
ADD CONSTRAINT enterprise_media_assets_lifecycle_deleted_at_check
CHECK (
  (
    status = 'deleted'
    AND deleted_at IS NOT NULL
  )
  OR (
    status IN ('available', 'quarantined')
    AND deleted_at IS NULL
  )
) NOT VALID;

ALTER TABLE enterprise_media_assets
VALIDATE CONSTRAINT enterprise_media_assets_identity_present_check;

ALTER TABLE enterprise_media_assets
VALIDATE CONSTRAINT enterprise_media_assets_byte_size_nonnegative_check;

ALTER TABLE enterprise_media_assets
VALIDATE CONSTRAINT enterprise_media_assets_checksum_sha256_check;

ALTER TABLE enterprise_media_assets
VALIDATE CONSTRAINT enterprise_media_assets_metadata_object_check;

ALTER TABLE enterprise_media_assets
VALIDATE CONSTRAINT enterprise_media_assets_lifecycle_deleted_at_check;

-- migrate:down
ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_lifecycle_deleted_at_check;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_metadata_object_check;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_checksum_sha256_check;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_byte_size_nonnegative_check;

ALTER TABLE enterprise_media_assets
DROP CONSTRAINT IF EXISTS enterprise_media_assets_identity_present_check;
