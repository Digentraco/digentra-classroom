-- migrate:up
CREATE OR REPLACE FUNCTION digentra_jsonb_has_sensitive_key(payload JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  entry_key TEXT;
  entry_value JSONB;
  normalized_key TEXT;
BEGIN
  IF payload IS NULL THEN
    RETURN FALSE;
  END IF;

  IF jsonb_typeof(payload) = 'object' THEN
    FOR entry_key, entry_value IN SELECT key, value FROM jsonb_each(payload) LOOP
      normalized_key := lower(regexp_replace(entry_key, '[^a-zA-Z0-9]', '', 'g'));

      IF normalized_key IN ('rawclaims', 'normalizedclaims') THEN
        IF jsonb_typeof(entry_value) = 'object' AND entry_value = '{}'::JSONB THEN
          CONTINUE;
        END IF;

        RETURN TRUE;
      END IF;

      IF normalized_key IN (
        'apikeyconfigured',
        'credentialconfigured',
        'credentialexpiresat',
        'credentiallastrotatedat',
        'credentialrotationstatus',
        'credentialstatus',
        'credentialtype',
        'secretconfigured',
        'secretexpiresat',
        'secretlastrotatedat',
        'secretrotationstatus',
        'secretstatus',
        'tokenconfigured',
        'tokenexpiresat',
        'tokenlastrotatedat',
        'tokenstatus',
        'webhooksecretconfigured'
      ) THEN
        CONTINUE;
      END IF;

      IF normalized_key ~ '(secret|token|credential|apikey)(configured|enabled|required|status|type|expiresat|lastrotatedat|rotationstatus)$' THEN
        CONTINUE;
      END IF;

      IF normalized_key IN (
        'accesstoken',
        'apikey',
        'authorization',
        'authorizationcode',
        'authorizationheader',
        'bearer',
        'bearertoken',
        'clientsecret',
        'cookie',
        'cookieheader',
        'credential',
        'credentialhash',
        'credentialref',
        'credentials',
        'csrf',
        'csrftoken',
        'idcookie',
        'idtoken',
        'jwt',
        'jwtassertion',
        'oauthcode',
        'password',
        'privatekey',
        'providercredentials',
        'rawsecret',
        'refreshtoken',
        'samlassertion',
        'samlresponse',
        'secret',
        'secretarn',
        'secrethash',
        'secretpreview',
        'secretref',
        'secretsource',
        'sessioncookie',
        'sessionid',
        'sessiontoken',
        'setcookie',
        'token',
        'tokenhash',
        'tokenpreview',
        'tokenref',
        'webhooksecret',
        'webhooksecrethash',
        'webhooksecretpreview',
        'xsrf',
        'xsrftoken'
      )
      OR normalized_key LIKE '%providercredentials'
      OR normalized_key ~ '(secret|token|password|privatekey|apikey|credential)(hash|ref|source|preview|value|material)?$'
      OR normalized_key ~ '(authorization|cookie|jwt|saml|oauthcode|authorizationcode|csrf|xsrf)(header|assertion|response|token|cookie|value|material|secret|code)?$' THEN
        RETURN TRUE;
      END IF;

      IF digentra_jsonb_has_sensitive_key(entry_value) THEN
        RETURN TRUE;
      END IF;
    END LOOP;

    RETURN FALSE;
  END IF;

  IF jsonb_typeof(payload) = 'array' THEN
    FOR entry_value IN SELECT value FROM jsonb_array_elements(payload) LOOP
      IF digentra_jsonb_has_sensitive_key(entry_value) THEN
        RETURN TRUE;
      END IF;
    END LOOP;
  END IF;

  RETURN FALSE;
END;
$$;

ALTER TABLE enterprise_resource_templates
DROP CONSTRAINT IF EXISTS enterprise_resource_templates_secret_boundary_check;

ALTER TABLE enterprise_resource_templates
ADD CONSTRAINT enterprise_resource_templates_secret_boundary_check
CHECK (
  NOT digentra_jsonb_has_sensitive_key(template)
  AND NOT digentra_jsonb_has_sensitive_key(governance)
) NOT VALID;

ALTER TABLE enterprise_resources
DROP CONSTRAINT IF EXISTS enterprise_resources_secret_boundary_check;

ALTER TABLE enterprise_resources
ADD CONSTRAINT enterprise_resources_secret_boundary_check
CHECK (
  NOT digentra_jsonb_has_sensitive_key(input)
  AND NOT digentra_jsonb_has_sensitive_key(content)
  AND NOT digentra_jsonb_has_sensitive_key(governance)
) NOT VALID;

ALTER TABLE enterprise_assignments
DROP CONSTRAINT IF EXISTS enterprise_assignments_secret_boundary_check;

ALTER TABLE enterprise_assignments
ADD CONSTRAINT enterprise_assignments_secret_boundary_check
CHECK (NOT digentra_jsonb_has_sensitive_key(settings)) NOT VALID;

ALTER TABLE enterprise_student_submissions
DROP CONSTRAINT IF EXISTS enterprise_student_submissions_secret_boundary_check;

ALTER TABLE enterprise_student_submissions
ADD CONSTRAINT enterprise_student_submissions_secret_boundary_check
CHECK (
  NOT digentra_jsonb_has_sensitive_key(response)
  AND NOT digentra_jsonb_has_sensitive_key(feedback)
) NOT VALID;

ALTER TABLE enterprise_resource_templates
VALIDATE CONSTRAINT enterprise_resource_templates_secret_boundary_check;

ALTER TABLE enterprise_resources
VALIDATE CONSTRAINT enterprise_resources_secret_boundary_check;

ALTER TABLE enterprise_assignments
VALIDATE CONSTRAINT enterprise_assignments_secret_boundary_check;

ALTER TABLE enterprise_student_submissions
VALIDATE CONSTRAINT enterprise_student_submissions_secret_boundary_check;

-- migrate:down
ALTER TABLE enterprise_student_submissions
DROP CONSTRAINT IF EXISTS enterprise_student_submissions_secret_boundary_check;

ALTER TABLE enterprise_assignments
DROP CONSTRAINT IF EXISTS enterprise_assignments_secret_boundary_check;

ALTER TABLE enterprise_resources
DROP CONSTRAINT IF EXISTS enterprise_resources_secret_boundary_check;

ALTER TABLE enterprise_resource_templates
DROP CONSTRAINT IF EXISTS enterprise_resource_templates_secret_boundary_check;

DROP FUNCTION IF EXISTS digentra_jsonb_has_sensitive_key(JSONB);
