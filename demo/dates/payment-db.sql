UPDATE payment
SET created_at = asked.at,
    updated_at = CASE WHEN refunded_at IS NOT NULL THEN cancelled.at + interval '1 second'
        ELSE greatest(paid.at, cancelled.at) END,
    expires_at = expires_at - created_at + asked.at,
    order_cancelled_at = CASE WHEN order_cancelled_at IS NOT NULL THEN cancelled.at END,
    refunded_at = CASE WHEN refunded_at IS NOT NULL THEN cancelled.at + interval '1 second' END
FROM moment asked
    LEFT JOIN moment paid ON paid.what = 'order' AND paid.id = asked.id AND paid.step = 'PAID'
    LEFT JOIN moment cancelled ON cancelled.what = 'order' AND cancelled.id = asked.id AND cancelled.step = 'CANCELLED'
WHERE asked.what = 'order' AND asked.step = 'AWAITING_PAYMENT' AND asked.id = order_number::text;

UPDATE payment_attempt attempt
SET attempted_at = payment.created_at + (attempt.line * interval '400 milliseconds')
FROM payment, moment
WHERE attempt.payment_id = payment.id AND moment.what = 'order' AND moment.step = 'PENDING'
    AND moment.id = payment.order_number::text;

UPDATE payment_confirmation confirmation
SET received_at = moment.at
FROM payment, moment
WHERE confirmation.payment_id = payment.id AND moment.what = 'order' AND moment.step = 'PAID'
    AND moment.id = payment.order_number::text;
