-- Products and customers that were never used can be deleted for good (RN17).
-- As with the other tables, the rules below hold whoever writes: the API, a
-- script or a person at the console.

-- When an order or a stock movement first used the record; empty means never.
-- Orders and stock live in databases of their own, which a foreign key does
-- not reach, so each of them registers the use here before it writes.
ALTER TABLE product ADD COLUMN in_use_since timestamptz;
ALTER TABLE customer ADD COLUMN in_use_since timestamptz;

-- What was deleted, when and by whom. A trigger writes each row in the very
-- statement that deletes the record: there is never one without the other.
CREATE TABLE deletion_record (
    id            uuid        DEFAULT uuidv7(),
    kind          text        NOT NULL,
    -- The id the record had. Ids are never used again.
    record_id     uuid        NOT NULL,
    -- The SKU of a product. A customer leaves nothing else: a name or a
    -- document kept here would be the very data that was deleted.
    sku           text,
    -- The account that asked for it: the subject of the access token, which
    -- never changes, and the user name it had then. Both are empty when the
    -- deletion did not come from the API.
    account_id    text,
    account_name  text,
    database_user text        NOT NULL DEFAULT session_user,
    deleted_at    timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT deletion_record_pk PRIMARY KEY (id),
    CONSTRAINT deletion_record_kind_valid CHECK (kind IN ('PRODUCT', 'CUSTOMER')),
    CONSTRAINT deletion_record_sku_of_product CHECK ((kind = 'PRODUCT') = (sku IS NOT NULL))
);

-- A record in use stays, and its use is never undone. The error carries a
-- constraint name, as those of the CHECK rules do.
CREATE FUNCTION protect_record_in_use()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'a % in use cannot be deleted', TG_TABLE_NAME
            USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_in_use_not_deleted';
    END IF;
    RAISE EXCEPTION 'the use of a % cannot be undone', TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_use_not_undone';
END
$$;

-- The service names the account in two settings that last until the end of
-- its transaction, so the next user of the same connection never inherits it.
CREATE FUNCTION record_deletion()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE
    deleted_sku text;
BEGIN
    IF TG_TABLE_NAME = 'product' THEN
        deleted_sku := OLD.sku;
    END IF;
    INSERT INTO deletion_record (kind, record_id, sku, account_id, account_name)
    VALUES (upper(TG_TABLE_NAME), OLD.id, deleted_sku,
            nullif(current_setting('pedimova.account_id', true), ''),
            nullif(current_setting('pedimova.account_name', true), ''));
    RETURN NULL;
END
$$;

-- The history of deletions only grows, and only a deletion makes it grow.
CREATE FUNCTION refuse_change()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION '% on % is not allowed', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_protected';
END
$$;

CREATE TRIGGER product_in_use_not_deleted
    BEFORE DELETE ON product FOR EACH ROW
    WHEN (OLD.in_use_since IS NOT NULL)
    EXECUTE FUNCTION protect_record_in_use();

CREATE TRIGGER product_use_not_undone
    BEFORE UPDATE ON product FOR EACH ROW
    WHEN (OLD.in_use_since IS NOT NULL AND NEW.in_use_since IS DISTINCT FROM OLD.in_use_since)
    EXECUTE FUNCTION protect_record_in_use();

CREATE TRIGGER product_deletion_recorded
    AFTER DELETE ON product FOR EACH ROW
    EXECUTE FUNCTION record_deletion();

CREATE TRIGGER customer_in_use_not_deleted
    BEFORE DELETE ON customer FOR EACH ROW
    WHEN (OLD.in_use_since IS NOT NULL)
    EXECUTE FUNCTION protect_record_in_use();

CREATE TRIGGER customer_use_not_undone
    BEFORE UPDATE ON customer FOR EACH ROW
    WHEN (OLD.in_use_since IS NOT NULL AND NEW.in_use_since IS DISTINCT FROM OLD.in_use_since)
    EXECUTE FUNCTION protect_record_in_use();

CREATE TRIGGER customer_deletion_recorded
    AFTER DELETE ON customer FOR EACH ROW
    EXECUTE FUNCTION record_deletion();

-- TRUNCATE empties a table without running the triggers of its rows.
CREATE TRIGGER product_not_truncated
    BEFORE TRUNCATE ON product
    EXECUTE FUNCTION refuse_change();

CREATE TRIGGER customer_not_truncated
    BEFORE TRUNCATE ON customer
    EXECUTE FUNCTION refuse_change();

CREATE TRIGGER deletion_record_not_truncated
    BEFORE TRUNCATE ON deletion_record
    EXECUTE FUNCTION refuse_change();

CREATE TRIGGER deletion_record_not_changed
    BEFORE UPDATE OR DELETE ON deletion_record FOR EACH ROW
    EXECUTE FUNCTION refuse_change();

-- An insert made by the trigger above is at depth 1; one typed by hand, at 0.
CREATE TRIGGER deletion_record_written_by_deletion
    BEFORE INSERT ON deletion_record FOR EACH ROW
    WHEN (pg_trigger_depth() = 0)
    EXECUTE FUNCTION refuse_change();
