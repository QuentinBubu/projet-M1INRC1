import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import pg from "pg";

const testUrl = process.env.TEST_DATABASE_URL;

describe("API sondages avec PostgreSQL", { skip: !testUrl && "TEST_DATABASE_URL est absent" }, () => {
  const schema = `sondages_test_${randomUUID().replaceAll("-", "")}`;
  let admin: pg.Pool | undefined;
  let pool: pg.Pool | undefined;
  let server: Server | undefined;
  let baseUrl: string;
  let schemaCree = false;
  let sessionCookie: string | null = null;

  before(async () => {
    const url = new URL(testUrl!);
    admin = new pg.Pool({ connectionString: url.toString() });
    await admin.query(`CREATE SCHEMA "${schema}"`);
    schemaCree = true;
    url.searchParams.set("options", `-c search_path=${schema} -c timezone=UTC`);
    process.env.DATABASE_URL = url.toString();

    const db = await import("../config/db.js");
    pool = db.pool;
    await Promise.all([db.initializeDatabase(), db.initializeDatabase()]);

    const { createApp } = await import("../app.js");
    server = await new Promise<Server>((resolve, reject) => {
      const http = createApp().listen(0, "127.0.0.1", () => resolve(http));
      http.on("error", reject);
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    try {
      if (server) {
        const http = server;
        await new Promise<void>((resolve, reject) => http.close((error) => error ? reject(error) : resolve()));
      }
      await pool?.end();
      if (schemaCree) {
        await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
    } finally {
      await admin?.end();
    }
  });

  function post(path: string, body: unknown, cookie: string | null = sessionCookie) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cookie) headers.Cookie = cookie;
    return fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }

  function extraireCookie(response: Response) {
    const cookie = response.headers.get("set-cookie");
    assert.ok(cookie);
    const valeur = cookie.split(";", 1)[0];
    if (!valeur) throw new Error("Le cookie de session est absent.");
    return valeur;
  }

  it("crée, liste et agrège les votes en rejetant une proposition d’une autre question", async () => {
    const nonAutorise = await post("/sondages", {});
    assert.equal(nonAutorise.status, 401);

    const inscription = await post("/auth/register", {
      nom_utilisateur: "Alice",
      mot_de_passe: "mot-de-passe-solide-123",
    }, null);
    assert.equal(inscription.status, 201);
    const cookieAlice = extraireCookie(inscription);
    sessionCookie = cookieAlice;
    const profil = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: cookieAlice } });
    assert.equal(profil.status, 200);
    assert.equal((await profil.json()).utilisateur.nom_utilisateur, "Alice");
    assert.equal((await post("/auth/login", {
      nom_utilisateur: "Alice",
      mot_de_passe: "mot-de-passe-incorrect",
    }, null)).status, 401);
    const connexion = await post("/auth/login", {
      nom_utilisateur: "alice",
      mot_de_passe: "mot-de-passe-solide-123",
    }, null);
    assert.equal(connexion.status, 200);
    sessionCookie = extraireCookie(connexion);

    const created = await post("/sondages", {
      nom: "Choix de la démo",
      duree_minutes: 60,
      questions: [
        { question: "Quel jour ?", propositions: ["Jeudi", "Vendredi"] },
        { question: "Quelle heure ?", propositions: ["Matin", "Après-midi"] },
      ],
    });
    assert.equal(created.status, 201);
    const sondage = await created.json();
    assert.equal(sondage.duree_minutes, 60);
    assert.equal(sondage.statut, "en_cours");
    assert.ok(Math.abs(
      Date.parse(sondage.date_cloture) - Date.parse(sondage.date_ouverture) - 60 * 60_000,
    ) < 1000);
    const chemin = `/sondages/${sondage.id}`;
    const [jour, heure] = sondage.questions;

    const liste = await fetch(`${baseUrl}/sondages`);
    assert.equal(liste.status, 200);
    assert.deepEqual((await liste.json()).map(({ id }: { id: number }) => id), [sondage.id]);
    const detail = await fetch(`${baseUrl}${chemin}`, { headers: { Cookie: cookieAlice } });
    assert.equal(detail.status, 200);
    assert.deepEqual(await detail.json(), {
      ...sondage,
      mes_reponses: [],
      nom_repondant: "",
    });

    const lireResultats = async () => {
      const response = await fetch(`${baseUrl}${chemin}/resultats`);
      assert.equal(response.status, 200);
      return response.json();
    };
    const voter = (idJour: number) => post(`${chemin}/reponses`, {
      reponses: [
        { id_question: jour.id, id_proposition: idJour },
        { id_question: heure.id, id_proposition: heure.propositions[0].id },
      ],
    });

    assert.equal((await voter(heure.propositions[0].id)).status, 400);
    assert.equal((await lireResultats()).total_reponses, 0);
    assert.equal((await voter(jour.propositions[0].id)).status, 201);
    assert.equal((await voter(jour.propositions[1].id)).status, 201);
    const resultats = await lireResultats();
    assert.equal(resultats.total_reponses, 1);
    assert.equal(resultats.date_ouverture, sondage.date_ouverture);
    assert.equal(resultats.date_cloture, sondage.date_cloture);
    assert.equal(resultats.duree_minutes, 60);
    assert.equal(resultats.statut, "en_cours");
    assert.equal(resultats.nombre_questions, 2);
    assert.equal(resultats.total_votes, 2);
    assert.deepEqual(resultats.questions.map(({ total_votes }: { total_votes: number }) => total_votes), [1, 1]);
    assert.deepEqual(resultats.questions[0].propositions.map(({ pourcentage }: { pourcentage: number }) => pourcentage), [0, 100]);
    assert.deepEqual(resultats.questions[1].propositions.map(({ votes }: { votes: number }) => votes), [1, 0]);
  });

  it("termine un sondage à sa clôture et refuse les votes hors délai", async () => {
    const invalide = await post("/sondages", {
      nom: "Durée invalide",
      createur: "Alice",
      duree_minutes: 0,
      questions: [{ question: "Choix ?", propositions: ["A", "B"] }],
    });
    assert.equal(invalide.status, 400);

    const created = await post("/sondages", {
      nom: "Sondage expiré",
      createur: "Alice",
      duree_minutes: 60,
      questions: [{ question: "Choix ?", propositions: ["A", "B"] }],
    });
    assert.equal(created.status, 201);
    const sondage = await created.json();

    await pool!.query(
      "UPDATE sondages SET date_cloture = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE id = $1",
      [sondage.id],
    );
    const liste = await fetch(`${baseUrl}/sondages`);
    const ligne = (await liste.json()).find(({ id }: { id: number }) => id === sondage.id);
    assert.equal(ligne.statut, "termine");

    const vote = await post(`/sondages/${sondage.id}/reponses`, { reponses: [] });
    assert.equal(vote.status, 409);

    const resultats = await fetch(`${baseUrl}/sondages/${sondage.id}/resultats`);
    assert.equal(resultats.status, 200);
    const statistiques = await resultats.json();
    assert.equal(statistiques.statut, "termine");
    assert.equal(statistiques.total_reponses, 0);
    assert.equal(statistiques.nombre_questions, 1);
    assert.ok(statistiques.date_cloture);
  });

  it("garde un sondage sans limite ouvert et ferme un sondage au quota sans le dépasser", async () => {
    const sansLimite = await post("/sondages", {
      nom: "Sondage continu",
      createur: "Alice",
      duree_minutes: null,
      quota_reponses: null,
      questions: [{ question: "Choix ?", propositions: ["A", "B"] }],
    });
    assert.equal(sansLimite.status, 201);
    const sondageContinu = await sansLimite.json();
    assert.equal(sondageContinu.date_cloture, null);
    assert.equal(sondageContinu.duree_minutes, null);
    assert.equal(sondageContinu.quota_reponses, null);
    const propositionContinue = sondageContinu.questions[0].propositions[0].id;

    const voter = (
      idSondage: number,
      idQuestion: number,
      proposition: number,
      cookie: string | null = sessionCookie,
    ) => post(`/sondages/${idSondage}/reponses`, {
      reponses: [{ id_question: idQuestion, id_proposition: proposition }],
    }, cookie);
    assert.equal((await voter(
      sondageContinu.id,
      sondageContinu.questions[0].id,
      propositionContinue,
      null,
    )).status, 201);
    const detailContinu = await fetch(`${baseUrl}/sondages/${sondageContinu.id}`);
    assert.equal((await detailContinu.json()).statut, "en_cours");

    const avecQuota = await post("/sondages", {
      nom: "Sondage avec quota",
      createur: "Alice",
      duree_minutes: null,
      quota_reponses: 1,
      questions: [{ question: "Choix ?", propositions: ["A", "B"] }],
    });
    assert.equal(avecQuota.status, 201);
    const sondageQuota = await avecQuota.json();
    const propositionQuota = sondageQuota.questions[0].propositions[0].id;
    const votes = await Promise.all([
      voter(sondageQuota.id, sondageQuota.questions[0].id, propositionQuota),
      voter(sondageQuota.id, sondageQuota.questions[0].id, propositionQuota),
    ]);
    assert.deepEqual(votes.map(({ status }) => status).sort(), [201, 201]);

    const resultats = await fetch(`${baseUrl}/sondages/${sondageQuota.id}/resultats`);
    const statistiques = await resultats.json();
    assert.equal(statistiques.total_reponses, 1);
    assert.equal(statistiques.quota_reponses, 1);
    assert.equal(statistiques.statut, "termine");
    assert.ok(statistiques.date_cloture);
  });

  it("réserve la fermeture manuelle au créateur et permet au créateur connecté de se déconnecter", async () => {
    const created = await post("/sondages", {
      nom: "Sondage à clôturer",
      duree_minutes: null,
      quota_reponses: null,
      questions: [{ question: "Choix ?", propositions: ["A", "B"] }],
    });
    assert.equal(created.status, 201);
    const sondage = await created.json();

    const inscriptionAutre = await post("/auth/register", {
      nom_utilisateur: "Bob",
      mot_de_passe: "autre-mot-de-passe-123",
    }, null);
    assert.equal(inscriptionAutre.status, 201);
    const cookieAutre = extraireCookie(inscriptionAutre);
    assert.equal((await post(`/sondages/${sondage.id}/cloture`, {}, cookieAutre)).status, 403);

    const fermeture = await post(`/sondages/${sondage.id}/cloture`, {});
    assert.equal(fermeture.status, 200);
    assert.equal((await fermeture.json()).statut, "termine");

    const deconnexion = await post("/auth/logout", {});
    assert.equal(deconnexion.status, 200);
    sessionCookie = null;
    assert.equal((await post("/sondages", {})).status, 401);
  });
});
