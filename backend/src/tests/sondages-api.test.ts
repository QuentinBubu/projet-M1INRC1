import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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

  before(async () => {
    const url = new URL(testUrl!);
    admin = new pg.Pool({ connectionString: url.toString() });
    await admin.query(`CREATE SCHEMA "${schema}"`);
    schemaCree = true;
    url.searchParams.set("options", `-c search_path=${schema} -c timezone=UTC`);
    process.env.DATABASE_URL = url.toString();

    const db = await import("../config/db.js");
    pool = db.pool;
    await pool.query(await readFile(new URL("../../sql/init.sql", import.meta.url), "utf8"));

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

  function post(path: string, body: unknown) {
    return fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("crée, liste et agrège les votes en rejetant une proposition d’une autre question", async () => {
    const created = await post("/sondages", {
      nom: "Choix de la démo",
      createur: "Alice",
      questions: [
        { question: "Quel jour ?", propositions: ["Jeudi", "Vendredi"] },
        { question: "Quelle heure ?", propositions: ["Matin", "Après-midi"] },
      ],
    });
    assert.equal(created.status, 201);
    const sondage = await created.json();
    const chemin = `/sondages/${sondage.id}`;
    const [jour, heure] = sondage.questions;

    const liste = await fetch(`${baseUrl}/sondages`);
    assert.equal(liste.status, 200);
    assert.deepEqual((await liste.json()).map(({ id }: { id: number }) => id), [sondage.id]);
    const detail = await fetch(`${baseUrl}${chemin}`);
    assert.equal(detail.status, 200);
    assert.deepEqual(await detail.json(), sondage);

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
    assert.equal(resultats.total_reponses, 2);
    assert.deepEqual(resultats.questions.map(({ total_votes }: { total_votes: number }) => total_votes), [2, 2]);
    assert.deepEqual(resultats.questions[0].propositions.map(({ pourcentage }: { pourcentage: number }) => pourcentage), [50, 50]);
    assert.deepEqual(resultats.questions[1].propositions.map(({ votes }: { votes: number }) => votes), [2, 0]);
  });
});
