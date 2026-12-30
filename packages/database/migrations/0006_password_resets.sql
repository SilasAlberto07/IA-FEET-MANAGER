-- Recuperação de senha por e-mail. Código e token ficam só como hash.
CREATE TABLE password_resets (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash  text NOT NULL,
  attempts   int  NOT NULL DEFAULT 0,
  token_hash text UNIQUE,                 -- existe depois que o código foi conferido
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_user ON password_resets (user_id, created_at DESC);
