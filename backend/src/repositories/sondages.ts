import type { Pool, PoolClient } from "pg";
import { pool } from "../config/db.js";

type Connexion = Pool | PoolClient;

interface SondageLigne {
  id: number;
  nom: string;
  createur: string;
  est_anonyme: boolean;
  date_ouverture: Date;
  date_cloture: Date | null;
  duree_minutes: number | null;
  quota_reponses: number | null;
  statut: "en_cours" | "termine";
  url: string | null;
}

interface QuestionLigne {
  id: number;
  question: string;
  est_requis: boolean;
  ordre: number | null;
  type: string;
  id_proposition: number | null;
  texte: string | null;
}

interface NouveauSondage {
  nom: string;
  createur: string;
  est_anonyme: boolean;
  duree_minutes: number | null;
  quota_reponses: number | null;
  id_utilisateur: number;
  questions: { question: string; propositions: string[] }[];
}

interface Question {
  id: number;
  question: string;
  est_requis: boolean;
  ordre: number | null;
  type: string;
  propositions: { id: number; texte: string | null }[];
}

const colonnesSondage = `
  id, nom, createur, est_anonyme, url,
  date_ouverture AT TIME ZONE 'UTC' AS date_ouverture,
  date_cloture AT TIME ZONE 'UTC' AS date_cloture,
  duree_minutes,
  quota_reponses,
  CASE WHEN date_cloture IS NULL OR date_cloture > CURRENT_TIMESTAMP
       THEN 'en_cours' ELSE 'termine' END AS statut
`;

export async function listerSondages() {
  const result = await pool.query<SondageLigne>(`
    SELECT ${colonnesSondage} FROM sondages ORDER BY date_ouverture DESC, id DESC
  `);
  return result.rows;
}

export async function chercherSondage(connexion: Connexion, id: number, verrouiller = false) {
  const result = await connexion.query<SondageLigne>(
    `SELECT ${colonnesSondage} FROM sondages WHERE id = $1${verrouiller ? " FOR UPDATE" : ""}`, [id],
  );
  return result.rows[0];
}

export async function lireQuestions(connexion: Connexion, id: number) {
  const { rows } = await connexion.query<QuestionLigne>(`
    SELECT q.id, q.question, q.est_requis, q.ordre, q.type, p.id AS id_proposition, p.text AS texte
    FROM questions q
    LEFT JOIN propositions p ON p.id_question = q.id
    WHERE q.id_sondage = $1
    ORDER BY q.ordre NULLS LAST, q.id, p.id
  `, [id]);
  const questions = new Map<number, Question>();
  for (const { id_proposition, texte, ...ligne } of rows) {
    let question = questions.get(ligne.id);
    if (!question) {
      question = { ...ligne, propositions: [] };
      questions.set(ligne.id, question);
    }
    if (id_proposition !== null) {
      question.propositions.push({ id: id_proposition, texte });
    }
  }
  return [...questions.values()];
}

export async function ajouterSondage(client: PoolClient, input: NouveauSondage) {
  const { rows: [sondage] } = await client.query<SondageLigne>(`
    INSERT INTO sondages (
      nom, createur, est_anonyme, duree_minutes, quota_reponses, id_utilisateur, date_ouverture, date_cloture
    )
    VALUES (
      $1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP,
      CASE WHEN $4::integer IS NULL THEN NULL
           ELSE CURRENT_TIMESTAMP + ($4::integer * INTERVAL '1 minute') END
    )
    RETURNING ${colonnesSondage}
  `, [
    input.nom, input.createur, input.est_anonyme, input.duree_minutes,
    input.quota_reponses, input.id_utilisateur,
  ]);
  if (!sondage) {
    throw new Error("Échec de l’insertion du sondage.");
  }

  // Compatible aussi avec les bases initialisées avant l'ajout de l'API.
  await client.query("INSERT INTO question_type (type) VALUES ('choix_unique') ON CONFLICT DO NOTHING");
  for (const [index, item] of input.questions.entries()) {
    const { rows: [question] } = await client.query<{ id: number }>(`
      INSERT INTO questions (question, ordre, type, id_sondage)
      VALUES ($1, $2, 'choix_unique', $3)
      RETURNING id
    `, [item.question, index + 1, sondage.id]);
    if (!question) {
      throw new Error("Échec de l’insertion de la question.");
    }
    await client.query(`
      INSERT INTO propositions (text, id_question)
      SELECT texte, $2 FROM unnest($1::text[]) WITH ORDINALITY AS choix(texte, ordre)
      ORDER BY ordre
    `, [item.propositions, question.id]);
  }
  return { ...sondage, questions: await lireQuestions(client, sondage.id) };
}

export async function ajouterReponse(
  client: PoolClient,
  id: number,
  idUtilisateur: number | null,
  nom: string | null,
  date: Date,
  choix: Map<number, number>,
  autoriserModification: boolean,
) {
  if (idUtilisateur === null) {
    const { rows: [reponse] } = await client.query<{ id: number }>(`
      INSERT INTO reponses (id_1, id_utilisateur, nom_repondant, date_)
      SELECT $1, NULL, $2, $3::timestamptz AT TIME ZONE 'UTC'
      FROM sondages
      WHERE id = $1
        AND date_ouverture <= clock_timestamp()
        AND (date_cloture IS NULL OR date_cloture > clock_timestamp())
      RETURNING id
    `, [id, nom, date.toISOString()]);
    if (!reponse) return undefined;
    await client.query(`
      INSERT INTO valeurs_reponses (id_reponse, id_question, id_proposition)
      SELECT $1, id_question, id_proposition
      FROM unnest($2::integer[], $3::integer[]) AS choix(id_question, id_proposition)
    `, [reponse.id, [...choix.keys()], [...choix.values()]]);
    return reponse;
  }

  const { rows: [reponse] } = await client.query<{ id: number }>(`
    INSERT INTO reponses (id_1, id_utilisateur, nom_repondant, date_)
    SELECT $1, $2, $3, $4::timestamptz AT TIME ZONE 'UTC'
    FROM sondages
    WHERE id = $1
      AND (
        $5::boolean
        OR (
          date_ouverture <= clock_timestamp()
          AND (date_cloture IS NULL OR date_cloture > clock_timestamp())
        )
      )
    ON CONFLICT (id_1, id_utilisateur) WHERE id_utilisateur IS NOT NULL
    DO UPDATE SET
      nom_repondant = EXCLUDED.nom_repondant,
      date_ = EXCLUDED.date_
    RETURNING id
  `, [id, idUtilisateur, nom, date.toISOString(), autoriserModification]);
  if (!reponse) {
    return undefined;
  }
  await client.query("DELETE FROM valeurs_reponses WHERE id_reponse = $1", [reponse.id]);
  await client.query(`
    INSERT INTO valeurs_reponses (id_reponse, id_question, id_proposition)
    SELECT $1, id_question, id_proposition
    FROM unnest($2::integer[], $3::integer[]) AS choix(id_question, id_proposition)
  `, [reponse.id, [...choix.keys()], [...choix.values()]]);
  return reponse;
}

interface ResultatQuestion {
  id: number;
  question: string;
  total_votes: number;
  propositions: { id: number; texte: string | null; votes: number; pourcentage: number }[];
}

export async function lireResultats(id: number) {
  const { rows } = await pool.query<{
    total_reponses: number;
    date_ouverture: Date;
    date_cloture: Date | null;
    duree_minutes: number | null;
    quota_reponses: number | null;
    statut: "en_cours" | "termine";
    id_question: number | null;
    question: string;
    id_proposition: number | null;
    texte: string | null;
    votes: number;
  }>(`
    WITH reponses_sondage AS (
      SELECT id FROM reponses WHERE id_1 = $1
    ), votes AS (
      SELECT v.id_question, v.id_proposition, COUNT(DISTINCT r.id)::integer AS nombre
      FROM valeurs_reponses v
      JOIN reponses_sondage r ON r.id = v.id_reponse
      GROUP BY v.id_question, v.id_proposition
    )
    SELECT (SELECT COUNT(*)::integer FROM reponses_sondage) AS total_reponses,
           s.date_ouverture AT TIME ZONE 'UTC' AS date_ouverture,
           s.date_cloture AT TIME ZONE 'UTC' AS date_cloture,
           s.duree_minutes,
           s.quota_reponses,
           CASE WHEN s.date_cloture IS NULL OR s.date_cloture > CURRENT_TIMESTAMP
                THEN 'en_cours' ELSE 'termine' END AS statut,
           q.id AS id_question, q.question, p.id AS id_proposition, p.text AS texte,
           COALESCE(v.nombre, 0) AS votes
    FROM sondages s
    LEFT JOIN questions q ON q.id_sondage = s.id
    LEFT JOIN propositions p ON p.id_question = q.id
    LEFT JOIN votes v ON v.id_question = q.id AND v.id_proposition = p.id
    WHERE s.id = $1
    ORDER BY q.ordre NULLS LAST, q.id, p.id
  `, [id]);

  const premiere = rows[0];
  if (!premiere) {
    return undefined;
  }
  const questions = new Map<number, ResultatQuestion>();
  for (const ligne of rows) {
    if (ligne.id_question === null) {
      continue;
    }
    let question = questions.get(ligne.id_question);
    if (!question) {
      question = { id: ligne.id_question, question: ligne.question, total_votes: 0, propositions: [] };
      questions.set(question.id, question);
    }
    if (ligne.id_proposition !== null) {
      question.total_votes += ligne.votes;
      question.propositions.push({ id: ligne.id_proposition, texte: ligne.texte, votes: ligne.votes, pourcentage: 0 });
    }
  }
  for (const question of questions.values()) {
    if (question.total_votes > 0) {
      for (const proposition of question.propositions) {
        proposition.pourcentage = Math.round(1000 * proposition.votes / question.total_votes) / 10;
      }
    }
  }
  const questionsResultat = [...questions.values()];
  return {
    id_sondage: id,
    total_reponses: premiere.total_reponses,
    date_ouverture: premiere.date_ouverture,
    date_cloture: premiere.date_cloture,
    duree_minutes: premiere.duree_minutes,
    quota_reponses: premiere.quota_reponses,
    statut: premiere.statut,
    nombre_questions: questionsResultat.length,
    total_votes: questionsResultat.reduce((total, question) => total + question.total_votes, 0),
    questions: questionsResultat,
  };
}
