UPDATE order_history history
SET occurred_at = moment.at
FROM customer_order, moment
WHERE history.order_id = customer_order.id AND moment.what = 'order'
    AND moment.id = customer_order.number::text AND moment.step = history.status;

-- The refund comes a little after the cancellation.
UPDATE customer_order
SET created_at = steps.first,
    updated_at = steps.last,
    refunded_at = CASE WHEN refunded_at IS NOT NULL THEN steps.last + interval '2 seconds' END
FROM (SELECT id, min(at) AS first, max(at) AS last FROM moment WHERE what = 'order' GROUP BY id) steps
WHERE steps.id = number::text;
