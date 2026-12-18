# Déploiement du formulaire de contact SI Services

## 1. Dépendances et lockfile

Après l'ajout de `mysql2` et `nodemailer`, exécuter dans Codespaces :

```bash
npm install
npm run build
```

Cela synchronise `package-lock.json` avec `package.json`. Committer ensuite le lockfile mis à jour avant la publication. Ne pas utiliser `npm ci` tant que le lockfile n'a pas été synchronisé.

## 2. Créer la table MySQL

Dans phpMyAdmin, sélectionner la base `u414721378_contacts`, ouvrir l'onglet SQL et exécuter le contenu de `database/schema.sql`. La table `demandes` sera créée sans toucher aux autres tables.

## 3. Variables d'environnement Hostinger

Configurer ces variables dans les paramètres de l'application Node.js Hostinger. Ne jamais les placer dans le code frontend, dans Git ou dans une variable `VITE_*`.

- `SITE_ORIGIN` : origine publique exacte, par exemple `https://siservices.sn`.
- `CONTACT_TO` : `contact@siservices.siservices.sn`.
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` : paramètres MySQL affichés dans hPanel. `DB_NAME` doit être `u414721378_contacts`.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` : paramètres SMTP du compte expéditeur.
- `SMTP_FROM` : adresse expéditrice autorisée par le serveur SMTP. L'adresse de réception reste `CONTACT_TO`.
- `IP_HASH_SECRET` : secret aléatoire d'au moins 32 caractères. Exemple de génération : `openssl rand -hex 32`.
- `PORT` : port fourni par Hostinger si la plateforme le définit.
- `TRUST_PROXY_HOPS` : nombre de proxys de confiance devant Node.js, à confirmer selon la configuration Hostinger.

Ne pas transmettre les mots de passe dans un ticket, un commit ou une conversation.

## 4. Configuration de l'application Node.js

- Version Node.js : 22 ou supérieure.
- Fichier d'entrée serveur : `server.js`.
- Commande de démarrage : `npm start`.
- Commande de build : `npm run build`.
- Le serveur Express sert le contenu compilé de `dist/` et traite `POST /api/demandes`.

La republication doit utiliser le runtime Node.js (pas seulement l'hébergement statique du dossier `dist`). Le formulaire et l'API doivent être servis sur la même origine.

## 5. Vérifications après publication

1. Ouvrir `/api/health` : la réponse attendue est `{"status":"ok"}`.
2. Envoyer une demande de test avec un numéro valide.
3. Vérifier la présence de la ligne dans `demandes`.
4. Vérifier la réception du courriel à `contact@siservices.siservices.sn`.
5. Tester une soumission trop fréquente et vérifier le blocage temporaire.

Une demande enregistrée en base reste conservée même si le serveur SMTP est momentanément indisponible ; l'interface affiche alors que la notification est retardée.

## Protections mises en place

- Validation serveur des cinq champs et limites de longueur.
- Requête SQL préparée.
- Contrôle de l'origine et rejet des formats non JSON.
- Champ piège anti-robot et limite de trois demandes par empreinte IP sur 15 minutes (mémoire du processus).
- Empreinte HMAC de l'adresse IP ; aucune IP brute n'est stockée.
- Échappement HTML du contenu envoyé par e-mail.
- Aucun secret de base de données ou SMTP dans le navigateur.
