-- migrate:up
CREATE OR REPLACE FUNCTION public.digentra_jsonb_has_sensitive_key(payload JSONB)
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

      IF public.digentra_jsonb_has_sensitive_key(entry_value) THEN
        RETURN TRUE;
      END IF;
    END LOOP;

    RETURN FALSE;
  END IF;

  IF jsonb_typeof(payload) = 'array' THEN
    FOR entry_value IN SELECT value FROM jsonb_array_elements(payload) LOOP
      IF public.digentra_jsonb_has_sensitive_key(entry_value) THEN
        RETURN TRUE;
      END IF;
    END LOOP;
  END IF;

  RETURN FALSE;
END;
$$;

-- migrate:down
-- Keep the schema-qualified scanner body in place; older bodies can fail during
-- restore when PostgreSQL evaluates JSON CHECK constraints under a restricted
-- search_path.
