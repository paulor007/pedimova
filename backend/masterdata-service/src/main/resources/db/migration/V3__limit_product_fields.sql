-- Limits that a person filling in a product never needs to pass. They keep
-- a mistake or a script from storing a page of text where a code should be;
-- the API checks the same limits first, with a message for each field.
ALTER TABLE product
    ADD CONSTRAINT product_sku_max_length CHECK (char_length(sku) <= 32),
    -- Capitals and digits in groups joined by single hyphens, as in COZ-001.
    ADD CONSTRAINT product_sku_pattern CHECK (sku ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'),
    ADD CONSTRAINT product_name_max_length CHECK (char_length(name) <= 120),
    ADD CONSTRAINT product_description_max_length CHECK (char_length(description) <= 2000);
