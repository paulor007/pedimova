-- The sessions of the lab (RN26 to RN31, ADR 0035). One belongs to a browser, and not to
-- an account: everyone who visits the demonstration enters with the same ones. Nothing
-- closes a session or turns a fault off when its time comes: whoever reads compares the
-- moments with the clock, so there is no job that could be late.
CREATE TABLE lab_session (
    -- What everybody may see, as in lab-7f3kq2m5xw4tb6ha. It comes from the key of the
    -- session, which only its browser has and which is not kept here.
    code         text        NOT NULL,
    started_at   timestamptz NOT NULL,
    started_by   text        NOT NULL,
    -- Half an hour after this, it is over.
    last_used_at timestamptz NOT NULL,
    -- Only of one that somebody ended.
    ended_at     timestamptz,

    CONSTRAINT lab_session_pk PRIMARY KEY (code),
    CONSTRAINT lab_session_code_valid CHECK (code ~ '^lab-[a-z2-7]{16}$'),
    CONSTRAINT lab_session_used_after_started CHECK (last_used_at >= started_at),
    CONSTRAINT lab_session_ended_after_started CHECK (ended_at >= started_at)
);

CREATE INDEX lab_session_open_ix ON lab_session (last_used_at) WHERE ended_at IS NULL;

-- The faults each session turned on, and until when each one lasts (RN29).
CREATE TABLE lab_fault (
    session text        NOT NULL,
    fault   text        NOT NULL,
    until   timestamptz NOT NULL,

    CONSTRAINT lab_fault_pk PRIMARY KEY (session, fault),
    CONSTRAINT lab_fault_session_fk FOREIGN KEY (session) REFERENCES lab_session (code),
    CONSTRAINT lab_fault_valid CHECK (fault IN ('PROVIDER_SLOW', 'PROVIDER_DOWN', 'CARDS_REFUSED', 'MAIL_FAILING'))
);
