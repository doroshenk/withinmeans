-- H-11. DML only. From this release an invite stores its link's SHA-256 hash ("sha256:<hex>"), not
-- the link. Invites made before it still hold the link itself. Those that can no longer be used
-- (accepted or expired) get a placeholder instead, so the database keeps no link for them. Open
-- ones keep working until they expire; the next release retires them too.
UPDATE invites
SET token = 'retired:' || CAST(id AS text)
WHERE token NOT LIKE 'sha256:%'
  AND token NOT LIKE 'retired:%'
  AND (accepted_at IS NOT NULL OR expires_at < now());
