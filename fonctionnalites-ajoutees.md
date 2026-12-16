# Fonctionnalités ajoutées

Ce document récapitule les corrections et fonctionnalités ajoutées pendant cette intervention.

## Correction de la création de sondage

La création échouait dans PostgreSQL avec une erreur de types incompatibles pour le paramètre de durée. Le même paramètre servait à insérer un entier dans `duree_minutes` et à multiplier un intervalle. La requête explicite maintenant son type (`$4::integer`), ce qui permet de créer le sondage et ses propositions.

## Liste des sondages

La liste propose deux onglets : **En cours** et **Terminés**, avec le nombre de sondages dans chaque catégorie. Un sondage apparaît parmi les terminés lorsqu’il atteint sa date de clôture, son quota de réponses ou lorsqu’il est fermé manuellement par son créateur.

## Modes de clôture

À la création, le créateur connecté choisit l’un des modes suivants :

- **Durée** : clôture calculée par le serveur à partir de la date d’ouverture.
- **Sans date de fin** : le sondage reste ouvert jusqu’à sa fermeture manuelle par son créateur.
- **Quota** : le créateur fixe le nombre maximum de réponses; le vote est fermé à l’enregistrement de la réponse qui atteint ce quota.

Une durée et un quota ne peuvent pas être définis simultanément. Pour un quota, le serveur verrouille la ligne du sondage dans la transaction de vote, compte les réponses existantes et ferme le sondage au quota. Des votes concurrents ne peuvent donc pas faire dépasser la limite.

La fermeture manuelle est exposée par `POST /api/sondages/:id/cloture`. L’API vérifie la session et le propriétaire du sondage; la fermeture est confirmée dans l’interface avant l’envoi. Les anciennes lignes de sondage sont migrées avec un propriétaire nul : elles restent consultables et votables selon leur statut actuel, mais ne peuvent pas être fermées manuellement par un compte.

## Comptes et authentification

L’application utilise des comptes avec nom d’utilisateur et mot de passe :

- L’inscription est ouverte; les noms d’utilisateur (3 à 32 caractères alphanumériques ou `_`) sont uniques sans distinction de casse.
- Les mots de passe doivent contenir de 12 à 128 caractères et sont stockés sous forme de hachage scrypt salé, jamais en clair.
- La session dure 30 jours. Le navigateur conserve un cookie `HttpOnly`, `SameSite=Lax`; le cookie est aussi `Secure` lorsque `NODE_ENV=production`. La base ne conserve que le hachage SHA-256 du jeton de session.
- Les visiteurs peuvent consulter et voter sans compte. Une session est nécessaire pour créer un sondage ou le fermer; le créateur est déterminé par le compte authentifié, et non par une valeur envoyée par le navigateur.

Routes d’authentification :

| Route | Résultat |
| --- | --- |
| `POST /api/auth/register` | Crée un compte et ouvre une session. |
| `POST /api/auth/login` | Vérifie les identifiants et ouvre une session. |
| `GET /api/auth/me` | Renvoie l’utilisateur courant ou `null`. |
| `POST /api/auth/logout` | Révoque la session courante et supprime le cookie. |

Il n’y a pas de récupération de mot de passe, car aucun service d’e-mail n’est configuré.

## Base de données et déploiement

`backend/sql/init.sql` crée les tables `utilisateurs` et `sessions`, ajoute le quota et le lien optionnel entre un sondage et son créateur. L’initialisation est idempotente et s’exécute au démarrage du backend; elle ne supprime pas les sondages existants.

Le proxy `/api` permet au cookie de rester sur l’origine du frontend en développement comme en production. Pour un appel direct du navigateur au backend sur une origine différente, il faut configurer `CORS_ORIGIN` avec l’origine exacte et adapter la stratégie de cookie à ce déploiement.

## Vérification

La compilation du backend et du frontend ainsi que les tests d’intégration PostgreSQL couvrent notamment :

- création et consultation de sondages avec durée, sans limite et par quota;
- fermeture du sondage au quota lors de votes simultanés, sans dépasser la limite;
- inscription, connexion, session, déconnexion et accès non authentifié à la création;
- fermeture manuelle autorisée au créateur et refusée à un autre compte.

L’ensemble n’a pas été commité.
