UPDATE notification
SET created_at = moment.at + interval '2 seconds', updated_at = moment.at + interval '2 seconds'
FROM moment
WHERE moment.what = 'order' AND moment.id = order_number::text AND 'ORDER_' || moment.step = kind;
