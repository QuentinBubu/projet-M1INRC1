CREATE TABLE IF NOT EXISTS utilisateurs(
   id SERIAL PRIMARY KEY,
   nom_utilisateur VARCHAR(32) NOT NULL,
   password_hash TEXT NOT NULL,
   date_creation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS utilisateurs_nom_utilisateur_lower_idx
   ON utilisateurs (LOWER(nom_utilisateur));

CREATE TABLE IF NOT EXISTS sessions(
   id SERIAL PRIMARY KEY,
   id_utilisateur INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
   token_hash CHAR(64) NOT NULL UNIQUE,
   date_expiration TIMESTAMPTZ NOT NULL,
   date_creation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS sessions_date_expiration_idx ON sessions (date_expiration);

CREATE TABLE IF NOT EXISTS sondages(
   id SERIAL,
   nom VARCHAR(50) NOT NULL,
   date_ouverture TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
   date_cloture TIMESTAMP,
   duree_minutes INTEGER,
   quota_reponses INTEGER CHECK (quota_reponses IS NULL OR quota_reponses > 0),
   url TEXT,
   createur VARCHAR(50) NOT NULL,
   est_anonyme BOOLEAN NOT NULL DEFAULT TRUE,
   id_utilisateur INTEGER REFERENCES utilisateurs(id),
   PRIMARY KEY(id),
   UNIQUE(url)
);

ALTER TABLE sondages ADD COLUMN IF NOT EXISTS duree_minutes INTEGER;
ALTER TABLE sondages ADD COLUMN IF NOT EXISTS quota_reponses INTEGER;
ALTER TABLE sondages ADD COLUMN IF NOT EXISTS id_utilisateur INTEGER REFERENCES utilisateurs(id);

CREATE TABLE IF NOT EXISTS question_type(
   type VARCHAR(50),
   PRIMARY KEY(type)
);

CREATE TABLE IF NOT EXISTS reponses(
   id SERIAL,
   nom_repondant VARCHAR(50),
   date_ TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
   id_1 INTEGER NOT NULL,
   id_utilisateur INTEGER REFERENCES utilisateurs(id) ON DELETE CASCADE,
   PRIMARY KEY(id),
   FOREIGN KEY(id_1) REFERENCES sondages(id)
);

ALTER TABLE reponses ADD COLUMN IF NOT EXISTS id_utilisateur INTEGER REFERENCES utilisateurs(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS reponses_sondage_utilisateur_uidx
   ON reponses(id_1, id_utilisateur)
   WHERE id_utilisateur IS NOT NULL;

CREATE TABLE IF NOT EXISTS questions(
   id SERIAL,
   question TEXT NOT NULL,
   est_requis BOOLEAN NOT NULL DEFAULT TRUE,
   ordre INTEGER,
   parametres TEXT,
   type VARCHAR(50) NOT NULL,
   id_sondage INTEGER NOT NULL,
   PRIMARY KEY(id),
   FOREIGN KEY(type) REFERENCES question_type(type),
   FOREIGN KEY(id_sondage) REFERENCES sondages(id)
);

CREATE TABLE IF NOT EXISTS propositions(
   id SERIAL,
   text TEXT,
   id_question INTEGER NOT NULL,
   PRIMARY KEY(id),
   FOREIGN KEY(id_question) REFERENCES questions(id)
);

CREATE TABLE IF NOT EXISTS valeurs_reponses(
   id SERIAL,
   text TEXT,
   chiffre INTEGER,
   id_question INTEGER NOT NULL,
   id_proposition INTEGER,
   id_reponse INTEGER NOT NULL,
   PRIMARY KEY(id),
   FOREIGN KEY(id_question) REFERENCES questions(id),
   FOREIGN KEY(id_proposition) REFERENCES propositions(id),
   FOREIGN KEY(id_reponse) REFERENCES reponses(id)
);
