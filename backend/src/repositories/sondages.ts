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
  date_cloture AT TIME ZONE 'UTC' AS date_cloture
`;

export async function listerSondages() {
  const result = await pool.query<SondageLigne>(`
    SELECT ${colonnesSondage} FROM sondages ORDER BY date_ouverture DESC, id DESC
  `);
  return result.rows;
}

export async function chercherSondage(connexion: Connexion, id: number) {
  const result = await connexion.query<SondageLigne>(
    `SELECT ${colonnesSondage} FROM sondages WHERE id = $1`, [id],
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
    INSERT INTO sondages (nom, createur, est_anonyme) VALUES ($1, $2, $3)
    RETURNING ${colonnesSondage}
  `, [input.nom, input.createur, input.est_anonyme]);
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
  client: PoolClient, id: number, nom: string | null, date: Date, choix: Map<number, number>,
) {
  const { rows: [reponse] } = await client.query<{ id: number }>(`
    INSERT INTO reponses (id_1, nom_repondant, date_)
    VALUES ($1, $2, $3::timestamptz AT TIME ZONE 'UTC')
    RETURNING id
  `, [id, nom, date.toISOString()]);
  if (!reponse) {
    throw new Error("Échec de l’insertion de la réponse.");
  }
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
  return { id_sondage: id, total_reponses: premiere.total_reponses, questions: [...questions.values()] };
}
