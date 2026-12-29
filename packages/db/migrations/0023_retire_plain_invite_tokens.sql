-- H-11b. DML only. The second release of H-11 (0020): every invite made before H-11 has expired
-- (they lasted at most 7 days), so no invite may keep its link's token. Any value that is neither
-- a hash nor a placeholder becomes a placeholder, whatever the invite's state. From this release
-- a link is found only by its hash.
UPDATE invites
SET token = 'retired:' || CAST(id AS text)
WHERE token NOT LIKE 'sha256:%'
  AND token NOT LIKE 'retired:%';
