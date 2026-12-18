-- SI Services: table de réception des demandes du formulaire public.
-- À exécuter une seule fois dans la base MySQL u414721378_contacts.

CREATE TABLE IF NOT EXISTS demandes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nom_complet VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL,
  telephone VARCHAR(24) NOT NULL,
  besoin VARCHAR(100) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip_hash CHAR(64) NOT NULL,
  user_agent VARCHAR(512) NULL,
  PRIMARY KEY (id),
  KEY idx_demandes_created_at (created_at),
  KEY idx_demandes_email (email)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
