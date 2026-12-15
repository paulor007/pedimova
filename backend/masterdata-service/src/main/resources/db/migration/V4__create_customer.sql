-- The customers of the company (RF04, RF05). As with products, the rules
-- below hold for every row, whoever writes it; the API checks the same rules
-- first, with a message for each field.

-- The check digit of a CPF or CNPJ (RN17): the sum of the characters before
-- it, each times its weight, modulo 11; a remainder below 2 gives 0. Each
-- character is worth its code minus that of '0', so the digits are worth 0
-- to 9 and the letters of an alphanumeric CNPJ, 17 to 42.
CREATE FUNCTION document_check_digit(base text, weights integer[])
    RETURNS integer
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT (CASE WHEN total % 11 < 2 THEN 0 ELSE 11 - total % 11 END)::integer
    FROM (
        SELECT sum((ascii(substr(base, i, 1)) - 48) * weights[i]) AS total
        FROM generate_subscripts(weights, 1) AS i
    ) AS sums
$$;

-- Eleven digits, not all the same, and two check digits that add up. CASE
-- keeps the order: the digits are only read once the format is right.
CREATE FUNCTION cpf_is_valid(document text)
    RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT CASE
        WHEN document !~ '^[0-9]{11}$' OR document ~ '^([0-9])\1*$' THEN false
        ELSE document_check_digit(left(document, 9), ARRAY[10, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 10, 1)::integer
             AND document_check_digit(left(document, 10), ARRAY[11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 11, 1)::integer
    END
$$;

-- Twelve capital letters or digits, then two check digits: the alphanumeric
-- CNPJ, which also takes the numbers issued before it.
CREATE FUNCTION cnpj_is_valid(document text)
    RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT CASE
        WHEN document !~ '^[0-9A-Z]{12}[0-9]{2}$' OR document ~ '^([0-9])\1*$' THEN false
        ELSE document_check_digit(left(document, 12), ARRAY[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 13, 1)::integer
             AND document_check_digit(left(document, 13), ARRAY[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 14, 1)::integer
    END
$$;

CREATE TABLE customer (
    -- Time-ordered UUID (version 7), as in the product table.
    id          uuid        DEFAULT uuidv7(),
    -- PERSON (pessoa física, with a CPF) or COMPANY (pessoa jurídica, with
    -- a CNPJ).
    kind        text        NOT NULL,
    -- The full name of a person or the corporate name of a company.
    name        text        NOT NULL,
    -- The CPF or CNPJ without punctuation, as in 52998224725.
    document    text        NOT NULL,
    -- Required, because it receives the notifications (RN17).
    email       text        NOT NULL,
    -- Digits only, with the area code.
    phone       text        NOT NULL,
    -- The delivery address, one per customer (T08). The number is text:
    -- addresses have numbers such as S/N or 120-A.
    postal_code text        NOT NULL,
    street      text        NOT NULL,
    number      text        NOT NULL,
    complement  text,
    district    text        NOT NULL,
    city        text        NOT NULL,
    state       text        NOT NULL,
    -- Customers are deactivated, never deleted: their orders still point to
    -- them (RN17).
    active      boolean     NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    version     bigint      NOT NULL DEFAULT 0,

    CONSTRAINT customer_pk PRIMARY KEY (id),
    CONSTRAINT customer_kind_valid CHECK (kind IN ('PERSON', 'COMPANY')),
    -- A document once: two customers never share a CPF or a CNPJ (RN17).
    CONSTRAINT customer_document_unique UNIQUE (document),
    -- The document of the kind, with check digits that add up (RN17).
    CONSTRAINT customer_document_valid CHECK (
        CASE kind
            WHEN 'PERSON' THEN cpf_is_valid(document)
            WHEN 'COMPANY' THEN cnpj_is_valid(document)
        END
    ),
    CONSTRAINT customer_name_not_blank CHECK (btrim(name) <> ''),
    CONSTRAINT customer_name_max_length CHECK (char_length(name) <= 150),
    -- Something before and after a single @, without spaces. The API also
    -- checks the rest of the format.
    CONSTRAINT customer_email_valid CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
    CONSTRAINT customer_email_max_length CHECK (char_length(email) <= 254),
    -- Ten digits for a landline, eleven for a mobile, area code included.
    CONSTRAINT customer_phone_pattern CHECK (phone ~ '^[0-9]{10,11}$'),
    -- CEP: eight digits.
    CONSTRAINT customer_postal_code_pattern CHECK (postal_code ~ '^[0-9]{8}$'),
    CONSTRAINT customer_street_not_blank CHECK (btrim(street) <> ''),
    CONSTRAINT customer_street_max_length CHECK (char_length(street) <= 120),
    CONSTRAINT customer_number_not_blank CHECK (btrim(number) <> ''),
    CONSTRAINT customer_number_max_length CHECK (char_length(number) <= 20),
    -- Optional; when there is one, it has something written.
    CONSTRAINT customer_complement_not_blank CHECK (btrim(complement) <> ''),
    CONSTRAINT customer_complement_max_length CHECK (char_length(complement) <= 60),
    CONSTRAINT customer_district_not_blank CHECK (btrim(district) <> ''),
    CONSTRAINT customer_district_max_length CHECK (char_length(district) <= 80),
    CONSTRAINT customer_city_not_blank CHECK (btrim(city) <> ''),
    CONSTRAINT customer_city_max_length CHECK (char_length(city) <= 80),
    -- The 27 federative units, by code.
    CONSTRAINT customer_state_valid CHECK (state IN ('AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO',
        'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE',
        'SP', 'TO')),
    CONSTRAINT customer_updated_after_created CHECK (updated_at >= created_at)
);
