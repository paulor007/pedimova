-- The identifiers of the traces stay: Jaeger has them with the hour in which
-- the data were created.
CREATE TEMP TABLE dated AS
SELECT event.id, moment.at + CASE event.type
        WHEN 'ORDER_CREATED' THEN interval '0'
        WHEN 'STOCK_RESERVED' THEN interval '-300 milliseconds'
        WHEN 'PAYMENT_REQUESTED' THEN interval '100 milliseconds'
        WHEN 'PAYMENT_APPROVED' THEN interval '-200 milliseconds'
        WHEN 'PAYMENT_DECLINED' THEN interval '-200 milliseconds'
        WHEN 'STOCK_REJECTED' THEN interval '-200 milliseconds'
        WHEN 'REFUND_COMPLETED' THEN interval '1 second'
        ELSE interval '100 milliseconds'
    END AS at
FROM event JOIN moment ON
    (moment.what = 'order' AND moment.id = event.order_number::text
        AND moment.step = CASE event.type
            WHEN 'ORDER_CREATED' THEN 'PENDING'
            WHEN 'STOCK_RESERVED' THEN 'AWAITING_PAYMENT'
            WHEN 'STOCK_REJECTED' THEN 'CANCELLED'
            WHEN 'PAYMENT_REQUESTED' THEN 'AWAITING_PAYMENT'
            WHEN 'PAYMENT_APPROVED' THEN 'PAID'
            WHEN 'PAYMENT_DECLINED' THEN 'CANCELLED'
            WHEN 'REFUND_COMPLETED' THEN 'CANCELLED'
            ELSE replace(event.type, 'ORDER_', '')
        END)
    OR (moment.what = 'record' AND event.order_number IS NULL
        AND moment.id = event.content -> 'product' ->> 'id'
        AND moment.step = CASE event.type WHEN 'PRODUCT_CREATED' THEN 'created' ELSE 'deactivated' END);

-- The content tells the hour too, and its fields stay in their order.
UPDATE event
SET occurred_at = dated.at,
    recorded_at = dated.at + interval '200 milliseconds',
    content = regexp_replace(content::text, '("occurredAt"\s*:\s*)"[^"]*"',
        '\1"' || to_char(dated.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '"')::json
FROM dated
WHERE dated.id = event.id;

UPDATE delivery
SET updated_at = dated.at + interval '400 milliseconds'
FROM dated
WHERE dated.id = event_id;
