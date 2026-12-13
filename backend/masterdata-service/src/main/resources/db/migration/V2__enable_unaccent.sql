-- unaccent takes the accents off a text ("pressão" becomes "pressao"), so
-- that the product search finds a name however it is typed. It comes with
-- PostgreSQL; this makes it available in this database.
CREATE EXTENSION IF NOT EXISTS unaccent;
