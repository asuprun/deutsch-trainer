-- Fehlgeschlagene Login-Versuche fuer die Begrenzung in /api/auth/login
-- Применить: Supabase Dashboard → SQL Editor → Run
CREATE TABLE IF NOT EXISTS login_attempts (
  id         bigserial PRIMARY KEY,
  ip         text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_time ON login_attempts (ip, created_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_time ON login_attempts (created_at);

-- nur service_role (Server) greift zu, anon bleibt ausgesperrt
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
