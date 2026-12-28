-- A backup of the customers could be taken, but not restored. The rule about
-- the documents calls the two functions below, which looked for
-- document_check_digit by its bare name, and pg_restore fills the tables with
-- no schema to look in.
--
-- The rules are the same as in V4. Written with RETURN, each function is tied
-- to document_check_digit itself when it is created: the backup writes the name
-- with its schema.
CREATE OR REPLACE FUNCTION cpf_is_valid(document text)
    RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN CASE
        WHEN document !~ '^[0-9]{11}$' OR document ~ '^([0-9])\1*$' THEN false
        ELSE document_check_digit(left(document, 9), ARRAY[10, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 10, 1)::integer
             AND document_check_digit(left(document, 10), ARRAY[11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 11, 1)::integer
    END;

CREATE OR REPLACE FUNCTION cnpj_is_valid(document text)
    RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN CASE
        WHEN document !~ '^[0-9A-Z]{12}[0-9]{2}$' OR document ~ '^([0-9])\1*$' THEN false
        ELSE document_check_digit(left(document, 12), ARRAY[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 13, 1)::integer
             AND document_check_digit(left(document, 13), ARRAY[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
                 = substr(document, 14, 1)::integer
    END;
