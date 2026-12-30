UPDATE product
SET created_at = steps.first,
    updated_at = steps.last,
    in_use_since = CASE WHEN in_use_since IS NOT NULL THEN steps.first + interval '10 days' END
FROM (SELECT id, min(at) AS first, max(at) AS last FROM moment WHERE what = 'record' GROUP BY id) steps
WHERE steps.id = product.id::text;

UPDATE customer
SET created_at = steps.first,
    updated_at = steps.last,
    in_use_since = CASE WHEN in_use_since IS NOT NULL THEN steps.first + interval '13 days' END
FROM (SELECT id, min(at) AS first, max(at) AS last FROM moment WHERE what = 'record' GROUP BY id) steps
WHERE steps.id = customer.id::text;
