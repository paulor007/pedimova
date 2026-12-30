UPDATE stock_movement movement
SET occurred_at = moment.at
FROM moment
WHERE (moment.what = 'movement' AND moment.id = movement.id::text)
    OR (moment.what = 'order' AND moment.id = movement.order_number::text
        AND moment.step = CASE movement.kind
            WHEN 'RESERVATION' THEN 'AWAITING_PAYMENT'
            WHEN 'DEDUCTION' THEN 'SHIPPED'
            WHEN 'RELEASE' THEN 'CANCELLED'
        END);

UPDATE stock_reservation
SET created_at = steps.first, updated_at = steps.last
FROM (SELECT id, min(at) AS first, max(at) AS last FROM moment
    WHERE what = 'order' AND step IN ('AWAITING_PAYMENT', 'SHIPPED', 'CANCELLED') GROUP BY id) steps
WHERE steps.id = order_number::text;
