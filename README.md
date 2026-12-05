# 📊 Application de Sondage — Projet DevOps (M1)

Application web permettant de créer des sondages, de recueillir des votes et de consulter les résultats en temps réel, déployée selon une démarche **DevOps complète** (virtualisation, administration système, conteneurisation Docker et pipeline CI/CD).

- **Cours :** DevOps — Mise en production et Intégration continue (Université de Corse)
- **Date de rendu :** 17 décembre 2026
- **Équipe :** 4 membres

---

## 🏗️ Architecture Technique

```text
[Développeurs] ──(git push)──> [GitHub Repository]
                                      │
                        ┌─────────────┴─────────────┐
                        ▼                           ▼
                 [CI Workflows]              [CD Workflow]
             (Tests Front & Back)          (Déploiement SSH)
                                                    │
                                                    ▼
                                     ┌─────────────────────────────┐
                                     │   VM Linux (Debian/Ubuntu)  │
                                     │  ┌───────────────────────┐  │
                                     │  │   Nginx Reverse Proxy │  │
                                     │  └─────┬───────────┬─────┘  │
                                     │        │ /         │ /api   │
                                     │        ▼           ▼        │
                                     │  ┌──────────┐ ┌──────────┐  │
                                     │  │ Frontend │ │ Backend  │  │
                                     │  │ (Vue.js) │ │  (TS)    │  │
                                     │  └──────────┘ └────┬─────┘  │
                                     │                    ▼        │
                                     │              ┌──────────┐   │
                                     │              │   BDD    │   │
                                     │              └──────────┘   │
                                     └─────────────────────────────┘
```

### Stack & Outils
- **Frontend :** Vue.js 3, TypeScript, Vite
- **Backend :** Node.js, TypeScript
- **Base de données :** SQL (initialisation via `backend/sql/init.sql`)
- **Reverse Proxy :** Nginx
- **Conteneurisation :** Docker & Docker Compose (`dev` et `prod`)
- **Virtualisation & Admin Sys :** VM Linux (Debian/Ubuntu), SSH, UFW, Fail2ban, Cron, Systemd
- **CI/CD :** GitHub Actions (`ci-backend.yml`, `ci-frontend.yml`, `cd-deploy.yml`)

---

## 🚀 Lancer le projet en local

### 1. Prérequis
- Docker et Docker Compose installés
- Git

### 2. Configuration des variables d'environnement
Copier les fichiers d'exemple et renseigner les valeurs nécessaires :
```bash
cp .env.example .env
cp backend/.env.example backend/.env
```

### 3. Démarrage (Développement)
```bash
docker compose up -d --build
```
L'application est accessible via Nginx sur `http://localhost` (API sur `http://localhost/api`).

### 4. Démarrage (Production)
```bash
docker compose -f docker-compose.prod.yml up -d --build
```

---

## 👥 Répartition des rôles (Équipe de 4)

| Rôle | Responsabilités principales |
| :--- | :--- |
| **Membre 1 — Backend & BDD** | Modélisation SQL, routes API REST (création de sondages, vote, résultats), tests unitaires et d'intégration. |
| **Membre 2 — Frontend** | Développement des vues Vue.js (liste des sondages, formulaire de création, interface de vote, affichage des résultats) et connexion à l'API. |
| **Membre 3 — Docker & CI/CD** | Configuration des `Dockerfile`, `docker-compose.prod.yml`, reverse proxy Nginx, et automatisation des pipelines GitHub Actions (CI + CD via SSH). |
| **Membre 4 — VM, Admin Sys & Monitoring** | Provisionnement de la VM Linux, sécurisation (utilisateurs, clés SSH, UFW, Fail2ban), scripts Bash de sauvegarde + Cron, service Systemd et suivi serveur. |

---

## ✅ Feuille de route & Reste à faire

### 1. Développement Applicatif (Code & Tests)
- [x] Initialisation du dépôt, des modèles (`Sondage`, `Reponse`) et de la route `/health`
- [ ] Implémenter les routes API complètes (CRUD sondages + soumission de votes)
- [ ] Développer les composants et pages Vue.js dans `frontend/src/`
- [ ] Compléter et valider les tests automatisés backend et frontend

### 2. Conteneurisation & Environnements (Docker)
- [x] Création des `Dockerfile` (frontend & backend) et du `docker-compose.yml` de dev
- [ ] Compléter `docker-compose.prod.yml` (redémarrage automatique, réseaux, volumes persistants)
- [ ] Documenter toutes les variables dans `.env.example`
- [ ] Finaliser le routage Nginx (`nginx/default.conf`) entre `/` et `/api`

### 3. Virtualisation & Administration Système
- [ ] Déployer une VM serveur sous Debian/Ubuntu et réaliser un **snapshot** de référence
- [ ] Mettre à jour le système (`apt update && apt upgrade`) et installer Docker
- [ ] Créer un utilisateur dédié au déploiement (droits `sudo` + groupe `docker`)
- [ ] Configurer l'authentification SSH par clé publique
- [ ] Sécuriser le serveur : pare-feu **UFW** (ports 22, 80, 443) et **Fail2ban**

### 4. Automatisation & Sauvegardes
- [ ] Écrire un script Bash (`backup.sh`) pour sauvegarder la base de données et les fichiers critiques (`rsync` / dump SQL)
- [ ] Planifier les sauvegardes périodiques via **Cron** (`crontab -e`)
- [ ] *(Optionnel)* Créer une unité **Systemd** pour garantir le lancement de la stack au démarrage de la VM

### 5. Pipeline CI/CD & Supervision (Monitor)
- [x] Workflows CI (`ci-backend.yml`, `ci-frontend.yml`)
- [ ] Configurer les secrets GitHub (`VM_HOST`, `VM_USER`, `VM_SSH_KEY`) et finaliser `cd-deploy.yml` pour le déploiement automatique sur `main`
- [ ] Vérifier la supervision système (`htop`, `df -h`, `free -m`, `ss -tulnp`, `docker stats`) pour la recette finale