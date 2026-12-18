# Déploiement SI Services — Hostinger / OVH

## Architecture retenue

- Le fichier autonome `public/assets/siservices/index.html` reste la source visuelle de référence.
- Express sert ce fichier directement à la racine du domaine et traite `POST /api/demandes`.
- Vite copie les fichiers du dossier `public/` vers `dist/`.
- MySQL stocke les demandes; SMTP Hostinger envoie les notifications.
- OVH reste le gestionnaire DNS. Aucun changement de nameservers ni de zone n'est requis pour préparer le code.

## Préserver le site

Les règles CSS, les couleurs, les polices, les logos et les images du HTML de référence sont conservés. Les seules adaptations frontend concernent le formulaire: ajout du téléphone, validation, champ anti-robot invisible et retour d'état à l'envoi. Le courriel public est aligné sur la boîte active `contact@siservices.sn`.

## Hostinger — application Node.js

Dans hPanel, vérifier le site existant `siservices.sn` avant toute modification :

- Runtime : Node.js 22.
- Fichier d'entrée : `server.js`.
- Commande de démarrage : `npm start`.
- Commande de build : `npm run build`.
- Répertoire de build : `dist`.

Ne pas créer un second site sur le domaine déjà affecté. Ne pas remplacer les variables existantes sans les avoir listées. Le déploiement Node.js remplace les fichiers du site ciblé : faire une sauvegarde complète avant publication.

## Base MySQL

La base existante est `u414721378_contacts`. Vérifier dans phpMyAdmin si la table `demandes` existe déjà. Si elle est absente, exécuter `database/schema.sql`. Ne pas recréer la base et ne pas supprimer d'autres tables.

## Variables d'environnement serveur

Configurer dans hPanel, jamais dans le code frontend :

- `SITE_ORIGIN=https://siservices.sn`
- `CONTACT_TO=contact@siservices.sn`
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
- `IP_HASH_SECRET` (secret aléatoire d'au moins 32 caractères)
- `PORT` (valeur fournie par Hostinger)
- `TRUST_PROXY_HOPS` (à confirmer avec la configuration du proxy Hostinger)

La valeur SMTP doit utiliser la boîte active de SI Services. Ne pas envoyer de mot de passe ou de secret dans GitHub ou dans la conversation.

## OVH / DNS

OVH reste autoritaire pour la zone DNS. Avant toute correction :

1. Exporter la zone et conserver un instantané des enregistrements.
2. Vérifier les enregistrements A/AAAA/CNAME de `@` et `www`.
3. Préserver les enregistrements de messagerie MX, SPF, DKIM, DMARC et les enregistrements de vérification.
4. N'appliquer que les cibles exactes affichées par Hostinger.
5. Vérifier ensuite le certificat SSL sur le domaine racine et `www`.

Aucune modification DNS n'est incluse dans cette branche.

## Contrôles avant production

1. `npm ci`
2. `npm run lint`
3. `npm run build`
4. Tester `/api/health`.
5. Tester une demande et vérifier son enregistrement MySQL.
6. Vérifier la réception SMTP.
7. Tester le site sur ordinateur, tablette et smartphone.
8. Basculer le trafic uniquement après validation et sauvegarde.
