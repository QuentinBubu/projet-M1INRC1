# Sondages en ligne

Projet DevOps de Master 1 Informatique, Université de Corse. Équipe de quatre personnes. Soutenance le jeudi 17 décembre 2026.

L’application permet de créer des sondages à choix unique, de recueillir des votes anonymes ou nominatifs et de consulter les résultats par question. Vue 3 et Vite fournissent l’interface, Express et TypeScript exposent l’API, et PostgreSQL 16 stocke les données. Nginx sert le frontend dans Compose et transmet `/api/…` au backend en retirant le préfixe `/api`.

## Pipeline CI/CD

```text
Push ou PR vers dev/main
        |
        +-- CI - Backend  : npm ci -> npm test (PostgreSQL 16) -> npm run build
        |
        +-- CI - Frontend : npm ci -> npm run build
                    |
          Docker build sur les deux CI
                    |
          Push sur main -> GHCR : v1.0-<SHA sur 12 caractères>
                    |                 + latest sur main
                    |
          workflow_run sur main -> les deux CI ont réussi pour ce SHA ?
                                    |                            |
                                    non                         oui
                                    |                            |
                                aucun appel           POST des deux hooks Render
                                                                 |
                                                                 v
                                                        Render backend + frontend
```

Sur les pushes et les PR vers `dev` ou `main`, la CI lance les tests backend, compile les deux services et vérifie que leurs images Docker se construisent. Seuls les pushes sur `main` publient les images `ghcr.io/quentinbubu/m1inrc1-backend` et `ghcr.io/quentinbubu/m1inrc1-frontend`. Après un push sur `main`, le CD vérifie les deux exécutions associées au SHA ainsi que la tête actuelle de `main`. Les statuts GitHub `Render / backend` et `Render / frontend` indiquent que les demandes ont été acceptées. L’état **Live** de chaque service se vérifie dans Render. [Événement workflow_run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run)

Travail d’équipe recommandé pour le projet. Branche de fonctionnalité → PR vers `dev` → PR de `dev` vers `main`. Les contrôles à rendre obligatoires dans les règles GitHub sont `Backend - build and test` et `Frontend - build`. En cas de redéploiement du même SHA, les statuts Render permettent d’éviter les doublons et de reprendre le second appel si le premier a déjà été accepté.

## Lancement local

Prérequis. Git, Docker et Docker Compose. Les commandes ci-dessous utilisent Bash.

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
curl -f http://localhost:8080/api/ready
```

Ouvrir http://localhost:8080. Les conteneurs utilisent PostgreSQL sur le réseau Compose. Depuis l’hôte, PostgreSQL est accessible sur `127.0.0.1:5432` et le backend sur `127.0.0.1:3000`. Les ports hôte peuvent être changés dans `.env`.

La base de développement PostgreSQL 16 utilise le volume `pgdata_dev16`. Si une ancienne stack de développement utilisait `pgdata_dev`, exporter ses données depuis son instance d’origine puis les importer dans PostgreSQL 16 si elles sont nécessaires. PostgreSQL exécute `backend/sql/init.sql` lors de la première initialisation d’un volume vide.

Pour lancer les tests depuis le dossier `backend`, utiliser Node.js 24 et `npm ci`, puis `npm test` et `npm run build`. Avec la stack locale démarrée et les identifiants de `.env.example`, la commande suivante active aussi le test d’intégration de l’API dans un schéma temporaire.

```bash
cd backend
TEST_DATABASE_URL=postgresql://sondage_user:sondage_pass@127.0.0.1:5432/sondage_db npm test
```

## Production sur Render

Pour les services reliés à Git, sélectionner la branche `main` et régler **Auto-Deploy** sur **Off** dans Render pour que GitHub Actions contrôle le déclenchement. Les secrets `RENDER_BACKEND_DEPLOY_HOOK` et `RENDER_FRONTEND_DEPLOY_HOOK` doivent contenir les URL complètes. Chaque hook déploie la source configurée dans Render. [Déploiements Render](https://render.com/docs/deploys) · [Deploy hooks Render](https://render.com/docs/deploy-hooks)

| Service | Réglages |
| --- | --- |
| Backend | Dossier racine `backend`, Dockerfile du dossier, `DATABASE_URL` vers PostgreSQL, `CORS_ORIGIN` égal à l’origine HTTPS du frontend, contrôle de santé `/ready`. |
| Frontend | Dossier racine `frontend`, Dockerfile du dossier, `PORT=80` pour Nginx et variable d’environnement `BACKEND_URL=https://m1inrc1-backend-latest.onrender.com` avec l’origine HTTPS du backend. Si `VITE_API_URL` est définie, utiliser `/api`. |
| PostgreSQL | Le backend exécute automatiquement `backend/sql/init.sql` via `DATABASE_URL` avant d’écouter sur le port HTTP. Le rôle PostgreSQL doit pouvoir créer les tables dans le schéma utilisé. |

Le navigateur appelle `/api/…` sur l’origine du frontend. Au démarrage, l’image Nginx génère la configuration du proxy à partir de `BACKEND_URL`, qui vaut `http://backend:3000` par défaut dans Compose. Pour un service Render basé sur une image, utiliser une image frontend qui contient ce template et renseigner l’origine HTTPS du backend dans `BACKEND_URL`. [Image officielle Nginx](https://hub.docker.com/_/nginx) · [Docker sur Render](https://render.com/docs/docker)

## Production Compose sur la VM

Copier `.env.example` dans `.env`, définir un mot de passe PostgreSQL propre à la VM et renseigner `IMAGE_TAG` avec le tag d’une version validée de `main`, au format `v1.0-<12 caractères du SHA>`. Si les packages GHCR sont privés, connecter la VM à `ghcr.io` avec un compte autorisé à lire ces packages. Lors d’une reprise d’une installation existante, conserver les identifiants de sa base et le même projet Compose pour retrouver son volume.

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d --wait
docker compose -f docker-compose.prod.yml ps
curl -f http://localhost/api/ready
```

Le frontend expose le port `NGINX_PORT`, 80 par défaut. Le backend et la base communiquent sur le réseau privé Docker. L’utilisateur `deploy`, SSH, UFW et Fail2ban sont gérés sur la VM. Pendant la démo, présenter `docker stats --no-stream`, `df -h`, `ss -tuln` et `htop`.

## API REST

Les chemins ci-dessous sont publics derrière Nginx. Pour joindre directement Express, utiliser la même route sans `/api`. Les requêtes d’écriture utilisent `Content-Type: application/json`.

| Méthode et chemin | Réponse |
| --- | --- |
| `GET /api/health` | `200` et `{"status":"ok"}`. Vérifie que le processus HTTP répond. |
| `GET /api/ready` | `200` si PostgreSQL répond, `503` sinon. |
| `POST /api/auth/register` | `201`, crée un compte et ouvre une session. |
| `POST /api/auth/login` | `200`, ouvre une session. |
| `GET /api/auth/me` | `200`, utilisateur connecté ou `null`. |
| `POST /api/auth/logout` | `200`, ferme la session. |
| `GET /api/sondages` | `200`, liste des sondages, les plus récents d’abord. |
| `POST /api/sondages` | `201`, sondage créé avec ses dates, sa durée ou son quota, son statut et ses questions; connexion requise. |
| `GET /api/sondages/:id` | `200`, détail du sondage avec ses questions et les propositions. |
| `POST /api/sondages/:id/cloture` | `200`, ferme le sondage; réservé à son créateur connecté. |
| `POST /api/sondages/:id/reponses` | `201`, identifiant de la réponse enregistrée. |
| `GET /api/sondages/:id/resultats` | `200`, dates, durée ou quota, statut, indicateurs, nombre et pourcentage de votes par proposition. |

L’inscription et la connexion utilisent `{"nom_utilisateur":"Alice","mot_de_passe":"au-moins-12-caracteres"}`. Le nom comporte 3 à 32 lettres ASCII, chiffres ou `_`; le mot de passe comporte 12 à 128 caractères. La session est un cookie `HttpOnly`, valable 30 jours; elle est envoyée automatiquement par le navigateur. Les votes restent publics. La création et la fermeture d’un sondage exigent une connexion; le nom du créateur vient du compte connecté et seul son compte peut fermer le sondage.

Exemple de création (requête authentifiée).

```json
{
  "nom": "Choix de la démo",
  "est_anonyme": true,
  "duree_minutes": 1440,
  "questions": [
    { "question": "Quel outil présenter ?", "propositions": ["Docker", "GitHub Actions"] }
  ]
}
```

Le titre est limité à 50 caractères. `duree_minutes` est un entier compris entre 1 et 525 600; les presets proposés par l’interface correspondent à 60, 240, 1 440, 2 880 et 10 080 minutes. Pour un sondage continu, envoyer `duree_minutes: null` et `quota_reponses: null` : il reste ouvert sans limite de durée et son créateur peut le fermer manuellement. Pour une clôture par quota, envoyer `duree_minutes: null` et un entier positif `quota_reponses`; le vote est fermé automatiquement à l’atteinte du quota, même en cas de votes simultanés. Choisir une durée ou un quota exclut l’autre. Le serveur fixe l’ouverture et calcule la clôture pour une durée. Un sondage contient de 1 à 20 questions obligatoires avec un choix unique parmi 2 à 10 propositions distinctes. Le champ `est_anonyme` vaut `true` par défaut. Les sondages terminés sont accessibles dans l’onglet « Terminés »; les votes y sont refusés avec `409`. Les visiteurs peuvent voter sans compte. Reprendre les identifiants renvoyés dans le détail du sondage. Pour un compte connecté, une seule réponse est conservée par sondage : voter à nouveau remplace automatiquement le vote précédent. Pour un sondage nominatif, ajouter `"nom_repondant": "Alice"` au corps.

Les ajouts et les choix d’implémentation sont détaillés dans [fonctionnalites-ajoutees.md](./fonctionnalites-ajoutees.md).

```json
{
  "reponses": [{ "id_question": 1, "id_proposition": 2 }]
}
```

Les résultats calculent les pourcentages par question à partir des votes exprimés pour cette question, avec une décimale et 0 % quand aucun vote n’a été exprimé. Ils comprennent aussi les dates d’ouverture/clôture, la durée prévue, le statut, le nombre de questions et le total des votes. L’API renvoie `{"erreur":"…"}` et un code `400` pour des entrées invalides, `404` pour un sondage absent et `409` lorsque le sondage ne permet pas de voter.

## Sauvegarde et restauration sur la VM

Le script `/usr/local/bin/backup-sondage.sh` produit un dump SQL compressé, le copie avec `rsync` et conserve sept jours de sauvegardes. Dans le compte qui exécute la sauvegarde, `crontab -l` permet de vérifier la planification à 03 h 00 (`0 3 * * *`). Pour créer un dump manuel depuis le dossier Compose de production.

```bash
set -o pipefail
umask 077
docker compose -f docker-compose.prod.yml exec -T db sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl' \
  | gzip > "sondages-$(date +%F-%H%M%S).sql.gz"
```

Restaurer d’abord le fichier choisi dans une base vide de vérification. La création de la base doit réussir pour lancer l’import.

```bash
set -o pipefail
archive=./sondages-AAAA-MM-JJ-HHMMSS.sql.gz
gzip -t "$archive" &&
docker compose -f docker-compose.prod.yml exec -T db sh -c \
  'createdb -U "$POSTGRES_USER" sondage_restore' &&
gzip -dc "$archive" | docker compose -f docker-compose.prod.yml exec -T db sh -c \
  'psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d sondage_restore'
```

Vérifier le nombre de sondages et de réponses dans `sondage_restore`. Pour basculer le backend Compose vers cette base après validation, mettre le frontend et le backend à l’arrêt, modifier `DB_NAME` dans `.env`, puis relancer la stack. Le volume conserve aussi la base d’origine. Pour Render, utiliser les sauvegardes de l’instance PostgreSQL associée au service.

## Retour arrière

- **GitHub Actions.** Ouvrir **Actions → Rollback Render → Run workflow**, sélectionner la branche `main` et entrer le tag `v1.0-<12 caractères du SHA>` d’une version saine. Le workflow vérifie les deux CI sur `main`, récupère les deux digests GHCR et demande leur redéploiement via les hooks Render existants. Chaque service Render doit utiliser l’image GHCR correspondante comme source. Une fois les deux services **Live**, vérifier l’image dans leur historique et consulter un sondage. En cas d’échec sur un service, consulter l’état des deux déploiements sur Render avant de relancer. [Exécuter un workflow manuel](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) · [Déployer une image précise sur Render](https://render.com/docs/deploy-hooks#deploying-from-an-image-registry)
- **Git.** Si le dernier commit de `main` est un commit simple, `git revert HEAD && git push` crée et publie le correctif. Sur une branche protégée, pousser le revert sur une branche dédiée et ouvrir une PR. Pour un commit de fusion, utiliser le bouton **Revert** de la PR ou `git revert -m 1 <SHA-du-merge>`. Après les deux CI, le pipeline appelle les hooks Render.
- **Render.** Dans l’historique de déploiement des deux services, sélectionner le dernier déploiement sain du même commit et choisir **Rollback**. Vérifier les deux services et leur parcours utilisateur. [Rollbacks Render](https://render.com/docs/rollbacks)
- **VM et GHCR.** Renseigner dans `.env` le tag `IMAGE_TAG=v1.0-…` commun aux deux images de la dernière version saine. Relancer `docker compose -f docker-compose.prod.yml pull backend frontend` puis `docker compose -f docker-compose.prod.yml up -d --wait`. Vérifier `/api/ready`, les résultats d’un sondage et les images avec `docker compose -f docker-compose.prod.yml images`.

Pour revenir à une image frontend antérieure au template Nginx, reprendre le `docker-compose.prod.yml` et le fichier `nginx/default.conf` du commit correspondant au tag, avec le même nom de projet Compose pour retrouver la base.

## Soutenance du 17 décembre

| Durée | Intervenant | Démonstration |
| --- | --- | --- |
| 6 min | Membre 1 | Architecture, schéma SQL et tests du backend. |
| 5 min | Membre 2 | Créer un sondage, voter, afficher les résultats. |
| 12 min | Membre 3 | Déclencher l’échec, montrer le contrôle du CD, corriger, suivre les images GHCR et les demandes Render. |
| 7 min | Membre 4 | Supervision de la VM, Cron, restauration de vérification et rollback par tag. |
| 10 min | Équipe | Questions du jury. |

Dans `backend/src/tests/sondage.test.ts`, prendre le premier test **« 1. Vérifie qu’un sondage est ouvert à une date donnée »**. Remplacer `assert.equal(estOuvert, true)` par `assert.equal(estOuvert, false)`. Le jeu de données fixe l’heure du vote à 10 h entre l’ouverture à 9 h et la clôture à 17 h. Le test échoue à chaque exécution.

1. Pour montrer le contrôle de fusion, pousser ce changement sur une branche de démo et ouvrir une PR vers `dev` ou `main`. Montrer le test rouge et le contrôle de fusion si les règles sont actives.
2. Pour démontrer le blocage **du CD**, préparer une version saine déjà déployée sur des services Render de démonstration. Répéter l’essai sur le `main` du dépôt de démonstration configuré pour accepter le push d’essai. Montrer `CI - Frontend` verte, `CI - Backend` rouge et l’absence de nouvelle demande dans l’historique Render pour ce SHA.
3. Rétablir `true`, publier la correction, puis montrer les deux CI vertes, les deux images versionnées, les statuts Render et, une fois les services en ligne, le sondage de démo.
