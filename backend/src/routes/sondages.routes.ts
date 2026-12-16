import { Router } from "express";
import { pool, transaction } from "../config/db.js";
import { HttpError } from "../errors.js";
import { Reponse } from "../models/Reponse.js";
import { Sondage } from "../models/Sondage.js";
import { exigerAuthentification } from "./auth.routes.js";
import {
  ajouterReponse, ajouterSondage, chercherSondage, lireQuestions, lireResultats, listerSondages,
} from "../repositories/sondages.js";

function objet(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "Un objet JSON est attendu.");
  }
  return value as Record<string, unknown>;
}

function texte(value: unknown, champ: string, maximum: number): string {
  const nettoye = typeof value === "string" ? value.trim() : "";
  if (nettoye.length === 0 || [...nettoye].length > maximum || nettoye.includes("\0")) {
    throw new HttpError(400, `${champ} doit contenir de 1 à ${maximum} caractères.`);
  }
  return nettoye;
}

function identifiant(value: unknown): number {
  const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof id !== "number" || !Number.isInteger(id) || id < 1 || id > 2147483647) {
    throw new HttpError(400, "Identifiant invalide.");
  }
  return id;
}

const dureeMaximaleMinutes = 365 * 24 * 60;

function lireCreation(body: unknown) {
  const data = objet(body);
  const nom = texte(data.nom, "Le titre", 50);
  const est_anonyme = data.est_anonyme ?? true;
  if (typeof est_anonyme !== "boolean") {
    throw new HttpError(400, "est_anonyme doit être un booléen.");
  }
  const duree_minutes = data.duree_minutes ?? null;
  if (duree_minutes !== null && (
    typeof duree_minutes !== "number"
    || !Number.isInteger(duree_minutes)
    || duree_minutes < 1
    || duree_minutes > dureeMaximaleMinutes
  )) {
    throw new HttpError(400, `duree_minutes doit être un entier entre 1 et ${dureeMaximaleMinutes}.`);
  }
  const quota_reponses = data.quota_reponses ?? null;
  if (quota_reponses !== null && (
    typeof quota_reponses !== "number"
    || !Number.isInteger(quota_reponses)
    || quota_reponses < 1
    || quota_reponses > 2147483647
  )) {
    throw new HttpError(400, "quota_reponses doit être un entier positif.");
  }
  if (duree_minutes !== null && quota_reponses !== null) {
    throw new HttpError(400, "Choisissez une durée ou un quota, pas les deux.");
  }
  if (!Array.isArray(data.questions) || data.questions.length < 1 || data.questions.length > 20) {
    throw new HttpError(400, "Un sondage doit contenir de 1 à 20 questions.");
  }
  const questions = data.questions.map((input: unknown) => {
    const item = objet(input);
    const question = texte(item.question, "La question", 300);
    if (!Array.isArray(item.propositions) || item.propositions.length < 2 || item.propositions.length > 10) {
      throw new HttpError(400, "Une question doit contenir de 2 à 10 propositions.");
    }
    const propositions = item.propositions.map((input: unknown) => texte(input, "La proposition", 160));
    if (new Set(propositions.map((label) => label.toLocaleLowerCase("fr"))).size !== propositions.length) {
      throw new HttpError(400, "Les propositions d’une question doivent être différentes.");
    }
    return { question, propositions };
  });
  return { nom, est_anonyme, duree_minutes, quota_reponses, questions };
}

const router = Router();

router.get("/", async (_req, res) => {
  res.json(await listerSondages());
});

router.post("/", exigerAuthentification, async (req, res) => {
  const utilisateur = req.utilisateur;
  if (!utilisateur) {
    throw new HttpError(401, "Connectez-vous pour créer un sondage.");
  }
  const input = lireCreation(req.body);
  const sondage = await transaction((client) => ajouterSondage(client, {
    ...input,
    createur: utilisateur.nom_utilisateur,
    id_utilisateur: utilisateur.id,
  }));
  res.status(201).json({ ...sondage, peut_cloturer: true });
});

router.get("/:id", async (req, res) => {
  const id = identifiant(req.params.id);
  const sondage = await chercherSondage(pool, id);
  if (!sondage) {
    throw new HttpError(404, "Sondage introuvable.");
  }
  const { rows } = await pool.query<{ id_utilisateur: number | null }>(
    "SELECT id_utilisateur FROM sondages WHERE id = $1",
    [id],
  );
  let mes_reponses: { id_question: number; id_proposition: number }[] = [];
  let nom_repondant = "";
  if (req.utilisateur) {
    const vote = await pool.query<{
      nom_repondant: string | null;
      id_question: number | null;
      id_proposition: number | null;
    }>(`
      SELECT r.nom_repondant, v.id_question, v.id_proposition
      FROM reponses r
      LEFT JOIN valeurs_reponses v ON v.id_reponse = r.id
      WHERE r.id_1 = $1 AND r.id_utilisateur = $2
      ORDER BY v.id_question
    `, [id, req.utilisateur.id]);
    nom_repondant = vote.rows[0]?.nom_repondant ?? "";
    mes_reponses = vote.rows
      .filter((ligne): ligne is typeof ligne & { id_question: number; id_proposition: number } =>
        ligne.id_question !== null && ligne.id_proposition !== null)
      .map((ligne) => ({ id_question: ligne.id_question, id_proposition: ligne.id_proposition }));
  }
  res.json({
    ...sondage,
    peut_cloturer: req.utilisateur !== undefined && rows[0]?.id_utilisateur === req.utilisateur.id,
    questions: await lireQuestions(pool, id),
    mes_reponses,
    nom_repondant,
  });
});

router.post("/:id/cloture", exigerAuthentification, async (req, res) => {
  const utilisateur = req.utilisateur;
  if (!utilisateur) {
    throw new HttpError(401, "Connectez-vous pour clôturer un sondage.");
  }
  const id = identifiant(req.params.id);
  await transaction(async (client) => {
    const { rows } = await client.query<{ id_utilisateur: number | null }>(
      "SELECT id_utilisateur FROM sondages WHERE id = $1 FOR UPDATE",
      [id],
    );
    const sondage = rows[0];
    if (!sondage) {
      throw new HttpError(404, "Sondage introuvable.");
    }
    if (sondage.id_utilisateur !== utilisateur.id) {
      throw new HttpError(403, "Seul le créateur du sondage peut le clôturer.");
    }
    await client.query(`
      UPDATE sondages
      SET date_cloture = CASE
        WHEN date_cloture IS NULL OR date_cloture > clock_timestamp() THEN clock_timestamp()
        ELSE date_cloture
      END
      WHERE id = $1
    `, [id]);
  });
  const sondage = await chercherSondage(pool, id);
  if (!sondage) {
    throw new HttpError(404, "Sondage introuvable.");
  }
  res.json(sondage);
});

router.post("/:id/reponses", async (req, res) => {
  const utilisateur = req.utilisateur;
  const id = identifiant(req.params.id);
  const data = objet(req.body);
  if (!Array.isArray(data.reponses) || data.reponses.length > 20) {
    throw new HttpError(400, "Fournissez un tableau de 20 réponses au maximum.");
  }
  const choix = new Map<number, number>();
  for (const input of data.reponses) {
    const item = objet(input);
    const question = identifiant(item.id_question);
    if (choix.has(question)) {
      throw new HttpError(400, "Sélectionnez une seule proposition par question.");
    }
    choix.set(question, identifiant(item.id_proposition));
  }

  const reponse = await transaction(async (client) => {
    const ligne = await chercherSondage(client, id, true);
    if (!ligne) {
      throw new HttpError(404, "Sondage introuvable.");
    }
    const sondage = new Sondage(
      ligne.id, ligne.nom, ligne.date_ouverture, ligne.date_cloture,
      ligne.url ?? "", ligne.createur, ligne.est_anonyme, ligne.duree_minutes,
    );
    const nom = sondage.est_anonyme ? null : texte(data.nom_repondant, "Le nom du répondant", 50);
    const date = new Date();
    const { rows: reponseExistante } = utilisateur
      ? await client.query<{ id: number }>(
        "SELECT id FROM reponses WHERE id_1 = $1 AND id_utilisateur = $2",
        [id, utilisateur.id],
      )
      : { rows: [] };
    const peutModifierApresQuota = reponseExistante.length > 0 && ligne.quota_reponses !== null;
    if (
      !sondage.reponseValide(new Reponse(0, nom, date, sondage))
      && !peutModifierApresQuota
    ) {
      throw new HttpError(409, "Ce sondage n’est pas ouvert au vote.");
    }
    let totalReponses = 0;
    if (ligne.quota_reponses !== null) {
      const { rows } = await client.query<{ total: number; deja_vote: boolean }>(`
        SELECT
          (SELECT COUNT(*)::integer FROM reponses WHERE id_1 = $1) AS total,
          EXISTS (
            SELECT 1 FROM reponses
            WHERE id_1 = $1 AND id_utilisateur = $2
          ) AS deja_vote
      `,
        [id, utilisateur?.id ?? null],
      );
      const comptage = rows[0];
      if (!comptage) {
        throw new Error("Impossible de compter les réponses du sondage.");
      }
      totalReponses = comptage.total;
      if (totalReponses >= ligne.quota_reponses && !comptage.deja_vote) {
        throw new HttpError(409, "Le quota de réponses de ce sondage est atteint.");
      }
    }

    const questions = await lireQuestions(client, id);
    if (!questions.length || questions.some((question) => question.type !== "choix_unique")) {
      throw new HttpError(409, "Ce sondage utilise un format de question non pris en charge.");
    }
    for (const question of questions) {
      if (question.est_requis && !choix.has(question.id)) {
        throw new HttpError(400, "Répondez à toutes les questions obligatoires.");
      }
    }
    const parId = new Map(questions.map((question) => [question.id, question]));
    for (const [question, proposition] of choix) {
      if (!parId.get(question)?.propositions.some(({ id }) => id === proposition)) {
        throw new HttpError(400, "La proposition sélectionnée n’appartient pas à la question de ce sondage.");
      }
    }
    const reponse = await ajouterReponse(
      client, id, utilisateur?.id ?? null, nom, date, choix, peutModifierApresQuota,
    );
    if (!reponse) {
      throw new HttpError(409, "Ce sondage n’est pas ouvert au vote.");
    }
    if (ligne.quota_reponses !== null && reponseExistante.length === 0 && totalReponses + 1 >= ligne.quota_reponses) {
      await client.query(
        "UPDATE sondages SET date_cloture = clock_timestamp() WHERE id = $1",
        [id],
      );
    }
    return reponse;
  });

  res.status(201).json(reponse);
});

router.get("/:id/resultats", async (req, res) => {
  const resultats = await lireResultats(identifiant(req.params.id));
  if (!resultats) {
    throw new HttpError(404, "Sondage introuvable.");
  }
  res.json(resultats);
});

export default router;
