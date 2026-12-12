-- Retire hourly buckets that stored a raw IPv4 address or IPv6 prefix.
DELETE FROM "RateLimitBucket"
WHERE "key" LIKE 'analyze:ip:%'
  AND "key" !~ '^analyze:ip:[A-Za-z0-9_-]{43}$';
