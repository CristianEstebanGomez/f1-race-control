CREATE TABLE saved_strategies (
    id BIGSERIAL PRIMARY KEY,
    owner_username VARCHAR(80) NOT NULL,
    session_key INTEGER NOT NULL,
    driver_number INTEGER NOT NULL,
    title VARCHAR(140) NOT NULL,
    stint_plan_json TEXT NOT NULL,
    total_race_time_sec DOUBLE PRECISION NOT NULL,
    undercut_delta_sec DOUBLE PRECISION NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_saved_strategies_session ON saved_strategies (session_key, created_at DESC);

CREATE TABLE steward_notes (
    id BIGSERIAL PRIMARY KEY,
    author_username VARCHAR(80) NOT NULL,
    session_key INTEGER NOT NULL,
    lap_number INTEGER NOT NULL,
    category VARCHAR(40) NOT NULL,
    summary VARCHAR(280) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE sync_audit_log (
    id BIGSERIAL PRIMARY KEY,
    session_key INTEGER NOT NULL,
    status VARCHAR(40) NOT NULL,
    drivers INTEGER NOT NULL,
    laps INTEGER NOT NULL,
    stints INTEGER NOT NULL,
    duration_ms DOUBLE PRECISION NOT NULL,
    synced_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

INSERT INTO saved_strategies (owner_username, session_key, driver_number, title, stint_plan_json, total_race_time_sec, undercut_delta_sec, notes)
VALUES
(
    'race-engineer',
    9472,
    1,
    'Bahrain GP — Aggressive 2-Stop (S-H-S)',
    '[{"compound":"SOFT","laps":17},{"compound":"HARD","laps":20},{"compound":"SOFT","laps":20}]',
    5431.42,
    6.85,
    'Canonical Sakhir undercut protection stint profile matching Red Bull Pit-Wall target.'
),
(
    'race-engineer',
    9558,
    44,
    'Silverstone GP — Crossover 1-Stop Extension (M-I-S)',
    '[{"compound":"MEDIUM","laps":26},{"compound":"INTERMEDIATE","laps":14},{"compound":"SOFT","laps":12}]',
    4948.10,
    4.12,
    'Staggered stop timing aligned to Track Temp drop under shower squall.'
);
