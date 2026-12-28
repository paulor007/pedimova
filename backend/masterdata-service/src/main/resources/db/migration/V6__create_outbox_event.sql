-- The news about products, for the other services (RNF04). Each one is written
-- in the transaction that changes the product: there is never a change without
-- its news, nor news of a change that was undone. The service then sends them
-- to RabbitMQ, which may be down when the change is made.
CREATE TABLE outbox_event (
    -- The id of the event. Whoever receives it twice knows by this id.
    id           uuid        DEFAULT uuidv7(),
    -- The order they were written in. Two transactions at the same time may
    -- end in another order; the version of the product settles which is newer.
    position     bigint      GENERATED ALWAYS AS IDENTITY,
    type         text        NOT NULL,
    -- The whole state of the product, and not only what changed: who missed one
    -- event is up to date again with the next. No personal data goes here.
    product      jsonb       NOT NULL,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    -- When RabbitMQ confirmed that it keeps the event; empty while it waits.
    published_at timestamptz,

    CONSTRAINT outbox_event_pk PRIMARY KEY (id),
    CONSTRAINT outbox_event_type_valid
        CHECK (type IN ('product.created', 'product.updated', 'product.deleted'))
);

CREATE INDEX outbox_event_waiting ON outbox_event (position) WHERE published_at IS NULL;

-- What the other services know of a product. A field added here reaches them
-- with the next change of each product.
CREATE FUNCTION product_news(product product)
    RETURNS jsonb
    LANGUAGE sql
    STABLE
RETURN jsonb_build_object(
    'id', product.id,
    'sku', product.sku,
    'name', product.name,
    'active', product.active,
    'minimumStock', product.minimum_stock,
    'version', product.version
);

CREATE FUNCTION announce_product()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO outbox_event (type, product) VALUES ('product.deleted', product_news(OLD));
    ELSIF TG_OP = 'INSERT' THEN
        INSERT INTO outbox_event (type, product) VALUES ('product.created', product_news(NEW));
    ELSE
        INSERT INTO outbox_event (type, product) VALUES ('product.updated', product_news(NEW));
    END IF;
    RETURN NULL;
END
$$;

CREATE TRIGGER product_created_or_deleted_announced
    AFTER INSERT OR DELETE ON product FOR EACH ROW
    EXECUTE FUNCTION announce_product();

-- A new price or description is no news to anyone yet, and neither is the first
-- use of the product.
CREATE TRIGGER product_updated_announced
    AFTER UPDATE ON product FOR EACH ROW
    WHEN ((OLD.sku, OLD.name, OLD.active, OLD.minimum_stock)
        IS DISTINCT FROM (NEW.sku, NEW.name, NEW.active, NEW.minimum_stock))
    EXECUTE FUNCTION announce_product();

-- The products that were already here are news to whoever starts to listen now.
INSERT INTO outbox_event (type, product)
SELECT 'product.created', product_news(product)
FROM product
ORDER BY created_at, id;
