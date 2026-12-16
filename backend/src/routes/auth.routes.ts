import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { pool, transaction } from "../config/db.js";
import { HttpError } from "../errors.js";

export interface UtilisateurConnecte {
  id: number;
  nom_utilisateur: string;
}

declare global {
  namespace Express {
    interface Request {
      utilisateur?: UtilisateurConnecte;
      hashSession?: string;
    }
  }
}

const routeur = Router();
const nomCookie = "sondage_session";
const dureeSessionSecondes = 30 * 24 * 60 * 60;

function objet(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "Un objet JSON est attendu.");
  }
  return value as Record<string, unknown>;
}

function nomUtilisateur(value: unknown): string {
  if (typeof value !== "string") {
    throw new HttpError(400, "Le nom d’utilisateur doit contenir 3 à 32 lettres, chiffres ou caractères _.");
  }
  const nom = value.trim();
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(nom)) {
    throw new HttpError(400, "Le nom d’utilisateur doit contenir 3 à 32 lettres, chiffres ou caractères _.");
  }
  return nom;
}

function motDePasse(value: unknown): string {
  if (
    typeof value !== "string"
    || [...value].length < 12
    || [...value].length > 128
    || Buffer.byteLength(value, "utf8") > 512
  ) {
    throw new HttpError(400, "Le mot de passe doit contenir de 12 à 128 caractères.");
  }
  return value;
}

function deriveCle(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, 64, (error, cle) => {
      if (error) {
        reject(error);
      } else {
        resolve(cle);
      }
    });
  });
}

async function hacherMotDePasse(password: string): Promise<string> {
  const salt = randomBytes(16);
  const cle = await deriveCle(password, salt);
  return `scrypt$${salt.toString("hex")}$${cle.toString("hex")}`;
}

async function verifierMotDePasse(password: string, hash: string): Promise<boolean> {
  const [algorithme, selHex, cleHex, extra] = hash.split("$");
  const sel = selHex ?? "";
  const cle = cleHex ?? "";
  if (
    algorithme !== "scrypt"
    || extra !== undefined
    || !/^[a-f0-9]{32}$/i.test(sel)
    || !/^[a-f0-9]{128}$/i.test(cle)
  ) {
    return false;
  }
  const cleAttendue = Buffer.from(cle, "hex");
  const cleCalculee = await deriveCle(password, Buffer.from(sel, "hex"));
  return timingSafeEqual(cleCalculee, cleAttendue);
}

function hacherSession(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function tokenDepuisCookie(request: Request): string | undefined {
  const cookies = request.headers.cookie;
  if (!cookies) return undefined;
  const valeur = cookies
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${nomCookie}=`));
  return valeur?.slice(nomCookie.length + 1);
}

function definirCookie(response: Response, token: string): void {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${nomCookie}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${dureeSessionSecondes}${secure}`,
  );
}

function supprimerCookie(response: Response): void {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader("Set-Cookie", `${nomCookie}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

export async function authentifier(request: Request, _response: Response, next: (error?: unknown) => void) {
  const token = tokenDepuisCookie(request);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    next();
    return;
  }

  const hashSession = hacherSession(token);
  const { rows } = await pool.query<UtilisateurConnecte>(`
    SELECT u.id, u.nom_utilisateur
    FROM sessions s
    JOIN utilisateurs u ON u.id = s.id_utilisateur
    WHERE s.token_hash = $1 AND s.date_expiration > CURRENT_TIMESTAMP
  `, [hashSession]);
  const utilisateur = rows[0];
  if (utilisateur) {
    request.utilisateur = utilisateur;
    request.hashSession = hashSession;
  }
  next();
}

export function exigerAuthentification(request: Request, response: Response, next: (error?: unknown) => void): void {
  if (!request.utilisateur) {
    response.status(401).json({ erreur: "Connectez-vous pour effectuer cette action." });
    return;
  }
  next();
}

routeur.post("/register", async (request, response) => {
  const data = objet(request.body);
  const nom = nomUtilisateur(data.nom_utilisateur);
  const password = motDePasse(data.mot_de_passe);
  const passwordHash = await hacherMotDePasse(password);
  const token = randomBytes(32).toString("base64url");
  const hashSession = hacherSession(token);
  const expiration = new Date(Date.now() + dureeSessionSecondes * 1000);

  const resultat = await transaction(async (client) => {
    const { rows } = await client.query<UtilisateurConnecte>(`
      INSERT INTO utilisateurs (nom_utilisateur, password_hash)
      VALUES ($1, $2)
      ON CONFLICT DO NOTHING
      RETURNING id, nom_utilisateur
    `, [nom, passwordHash]);
    const utilisateur = rows[0];
    if (!utilisateur) {
      throw new HttpError(409, "Ce nom d’utilisateur est déjà utilisé.");
    }
    await client.query("DELETE FROM sessions WHERE date_expiration <= CURRENT_TIMESTAMP");
    await client.query(
      "INSERT INTO sessions (id_utilisateur, token_hash, date_expiration) VALUES ($1, $2, $3)",
      [utilisateur.id, hashSession, expiration],
    );
    return { utilisateur, token };
  });

  definirCookie(response, resultat.token);
  response.status(201).json({ utilisateur: resultat.utilisateur });
});

routeur.post("/login", async (request, response) => {
  const data = objet(request.body);
  const nom = nomUtilisateur(data.nom_utilisateur);
  if (
    typeof data.mot_de_passe !== "string"
    || [...data.mot_de_passe].length > 128
    || Buffer.byteLength(data.mot_de_passe, "utf8") > 512
  ) {
    throw new HttpError(400, "Identifiants invalides.");
  }
  const { rows } = await pool.query<UtilisateurConnecte & { password_hash: string }>(`
    SELECT id, nom_utilisateur, password_hash
    FROM utilisateurs
    WHERE LOWER(nom_utilisateur) = LOWER($1)
  `, [nom]);
  const compte = rows[0];
  if (!compte || !(await verifierMotDePasse(data.mot_de_passe, compte.password_hash))) {
    response.status(401).json({ erreur: "Nom d’utilisateur ou mot de passe incorrect." });
    return;
  }

  const token = randomBytes(32).toString("base64url");
  const hashSession = hacherSession(token);
  const expiration = new Date(Date.now() + dureeSessionSecondes * 1000);
  await pool.query("DELETE FROM sessions WHERE date_expiration <= CURRENT_TIMESTAMP");
  await pool.query(
    "INSERT INTO sessions (id_utilisateur, token_hash, date_expiration) VALUES ($1, $2, $3)",
    [compte.id, hashSession, expiration],
  );
  definirCookie(response, token);
  response.json({ utilisateur: { id: compte.id, nom_utilisateur: compte.nom_utilisateur } });
});

routeur.get("/me", (request, response) => {
  response.json({ utilisateur: request.utilisateur ?? null });
});

routeur.post("/logout", async (request, response) => {
  if (request.hashSession) {
    await pool.query("DELETE FROM sessions WHERE token_hash = $1", [request.hashSession]);
  }
  supprimerCookie(response);
  response.json({ ok: true });
});

export default routeur;
