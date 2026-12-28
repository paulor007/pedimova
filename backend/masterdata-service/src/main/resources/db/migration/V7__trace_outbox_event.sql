-- The trace the change belongs to, in the format of W3C Trace Context, for the
-- event to follow it (ADR 0024). Empty when there is none, as in the events that
-- were already here.
ALTER TABLE outbox_event ADD COLUMN trace_parent text;

-- The same as before, and the trace: the service leaves it in this setting when
-- the transaction starts.
CREATE OR REPLACE FUNCTION announce_product()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE
    trace constant text := nullif(current_setting('pedimova.trace_parent', true), '');
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO outbox_event (type, product, trace_parent)
        VALUES ('product.deleted', product_news(OLD), trace);
    ELSIF TG_OP = 'INSERT' THEN
        INSERT INTO outbox_event (type, product, trace_parent)
        VALUES ('product.created', product_news(NEW), trace);
    ELSE
        INSERT INTO outbox_event (type, product, trace_parent)
        VALUES ('product.updated', product_news(NEW), trace);
    END IF;
    RETURN NULL;
END
$$;
