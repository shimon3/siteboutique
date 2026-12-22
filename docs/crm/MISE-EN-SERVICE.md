# Mise en service du CRM ShmuelDigital

**État :** le CRM est testé sur la branche de prévisualisation. La base Cloudflare vide de destination existe et possède le schéma vérifié, mais n’est reliée à aucun site. Ne pas fusionner, ajouter de liaison en production ni lancer de déploiement sans décision explicite de mise en service.

## Répéter sans accès à Cloudflare

```sh
node --test tests/crm-release-rehearsal.test.mjs
node --test tests/*.test.mjs
```

La répétition applique les quatre migrations à deux bases SQLite jetables, teste les accès et le parcours de création, puis retire et remet la liaison. Elle n’utilise aucun compte ni secret réel. La suppression de la liaison doit masquer le CRM et conserver les enregistrements, sans modifier la page publique.

## Après validation de la mise en service

1. Relever les identifiants du déploiement public en cours et du commit à livrer. Vérifier que la PR est toujours à jour et que les tests passent sur son commit exact. Préserver les réglages existants du site.
2. Confirmer que les bases de prévisualisation et de production sont distinctes et que les trois tables de destination contiennent zéro ligne. Ne pas copier les enregistrements fictifs. S’assurer que les sessions de test ne donnent pas accès à la production et que le propriétaire peut recevoir son code MFA sur le canal prévu. Ne jamais partager les secrets ou le lien de connexion privé.
3. Relier uniquement la base vide au nom `CRM_DB` de l’environnement de production. Ne modifier ni la prévisualisation ni la base de trafic. Ne déployer que le commit approuvé.
4. Vérifier l’accueil public. Sans session, les chemins CRM doivent être refusés ou servir uniquement la page publique prévue, sans HTML privé ni données. Après MFA avec le propriétaire, vérifier que les trois listes démarrent vides. Ne pas saisir de données clients tant que les accès ne sont pas confirmés.
5. Définir une routine sauvegarde et restauration, contrôler les accès aux sauvegardes, puis faire un pilote limité.

## En cas de problème

- Ne pas supprimer ni restaurer la base en place. Suspendre la saisie et conserver les données existantes.
- Revenir au dernier déploiement public vérifié. Si nécessaire, retirer la liaison `CRM_DB` de production et redéployer une configuration qui masque le CRM ; ne pas toucher aux liaisons de la prévisualisation ni aux autres bases.
- Recontrôler l’accueil et les trois routes API sans connexion. Vérifier séparément que la base existe toujours avec ses enregistrements. Conserver le journal du test.
