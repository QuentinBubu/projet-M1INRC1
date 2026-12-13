import { Router } from "express";
import { pool, transaction } from "../config/db.js";
import { Reponse } from "../models/Reponse.js";
import { Sondage } from "../models/Sondage.js";
import {
  ajouterReponse, ajouterSondage, chercherSondage, lireQuestions, lireResultats, listerSondages,
} from "../repositories/sondages.js";

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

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

function lireCreation(body: unknown) {
  const data = objet(body);
  const nom = texte(data.nom, "Le titre", 50);
  const createur = texte(data.createur, "Le nom du créateur", 50);
  const est_anonyme = data.est_anonyme ?? true;
  if (typeof est_anonyme !== "boolean") {
    throw new HttpError(400, "est_anonyme doit être un booléen.");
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
  return { nom, createur, est_anonyme, questions };
}

const router = Router();

router.get("/", async (_req, res) => {
  res.json(await listerSondages());
});

router.post("/", async (req, res) => {
  const input = lireCreation(req.body);
  const sondage = await transaction((client) => ajouterSondage(client, input));
  res.status(201).json(sondage);
});

router.get("/:id", async (req, res) => {
  const id = identifiant(req.params.id);
  const sondage = await chercherSondage(pool, id);
  if (!sondage) {
    throw new HttpError(404, "Sondage introuvable.");
  }
  res.json({ ...sondage, questions: await lireQuestions(pool, id) });
});

router.post("/:id/reponses", async (req, res) => {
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
    const ligne = await chercherSondage(client, id);
    if (!ligne) {
      throw new HttpError(404, "Sondage introuvable.");
    }
    const sondage = new Sondage(
      ligne.id, ligne.nom, ligne.date_ouverture, ligne.date_cloture,
      ligne.url ?? "", ligne.createur, ligne.est_anonyme,
    );
    const nom = sondage.est_anonyme ? null : texte(data.nom_repondant, "Le nom du répondant", 50);
    const date = new Date();
    if (!sondage.reponseValide(new Reponse(0, nom, date, sondage))) {
      throw new HttpError(409, "Ce sondage n’est pas ouvert au vote.");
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
    return ajouterReponse(client, id, nom, date, choix);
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
