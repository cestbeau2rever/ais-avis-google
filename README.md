# AIS - Observatoire des avis (V5)

Site statique pour GitHub Pages, connecté au projet Firebase `ais-avis`. Trois pages d'agence, comparatif, historiques, graphiques et export/import JSON. Relevés et avis saisis manuellement : aucun accès à Google Maps API. L'offre Spark de Firebase reste gratuite dans ses quotas, sans compte de facturation. La consultation est publique et les modifications sont réservées aux deux comptes Google autorisés dans les règles Firestore.

## Mise en service

1. Le projet Firebase et l'application Web sont déjà configurés dans `firebase-config.js` (valeurs reprises de la capture d'écran ; comparer à la console en cas d'erreur). Ces identifiants Web sont publics par conception, pas des secrets d'administration. N'ajouter aucun mot de passe, compte de service ou clé privée dans le dépôt.
2. Dans Authentication > Méthode de connexion, activer Google. Désactiver l'e-mail/mot de passe s'il est inutile. Ne pas créer manuellement de compte : les comptes Google apparaîtront dans Utilisateurs lors de leur première connexion.
3. Dans Firestore > Règles, coller et publier **l'intégralité du fichier de règles personnalisé fourni séparément** (`ais-regles-firestore-v5.txt`). Ne jamais le publier dans un dépôt public, car il contient les adresses des responsables. Ne pas remplacer ses règles par des autorisations publiques d'écriture. La base doit être Standard, `(default)`, et rester vide avant initialisation. Le site utilise `/ais/dashboard` et vérifie les droits par une lecture serveur de `/ais/adminAccess` (ce dernier document n'a pas besoin d'exister). Les règles vérifient le fournisseur Google, l'e-mail vérifié, l'adresse autorisée, le chemin, la structure générale et la révision. Elles ne valident pas individuellement chaque élément des listes.
4. Si des données locales existent dans une version précédente, exporter d'abord la sauvegarde JSON depuis l'ancien site. Extraire cette archive et placer ses fichiers à la racine du dépôt GitHub. Remplacer les anciens fichiers du site et retirer l'ancien `firestore.rules` éventuellement présent. Inclure `.nojekyll`. Aucun fichier de règles personnalisé n'est inclus dans cette archive publique.
5. GitHub > Settings > Pages : Deploy from a branch, branche `main`, dossier `/ (root)`, Save. Ouvrir le site HTTPS quand le déploiement est terminé. Ne pas ouvrir les fichiers directement en `file://` pour Firebase.
6. Firebase > Authentication > Paramètres > Domaines autorisés : ajouter le domaine réel du site, par exemple `monpseudo.github.io` (sans `https://`, ni chemin). Si un domaine personnalisé est utilisé, ajouter son nom exact. Le domaine `ais-avis.firebaseapp.com` doit rester autorisé.
7. Ouvrir le site dans un navigateur normal (Edge/Chrome) et cliquer « Se connecter avec Google ». Sélectionner un des deux comptes autorisés. Autoriser les fenêtres contextuelles si nécessaire. L'interface attend une vérification serveur des droits ; un compte non autorisé ne peut pas modifier la base. Pour changer de compte, se déconnecter et sélectionner l'autre compte.
8. Lors de la première connexion autorisée, cliquer « Initialiser les trois agences » (chiffres indicatifs à vérifier) ou importer la sauvegarde JSON précédente. Confirmer l'action. Ne pas importer une sauvegarde par-dessus des données déjà enregistrées sans exporter celles-ci d'abord. Les relevés et graphiques sont alors partagés entre les utilisateurs.

## Test conseillé

- Ouvrir le site dans deux navigateurs. Connecter un responsable dans le premier, garder le second sans connexion. Vérifier qu'un relevé enregistré se propage à la seconde fenêtre. Vérifier la déconnexion, la navigation et l'export JSON. Tester les deux comptes autorisés et un compte non autorisé : seul un responsable doit pouvoir écrire.
- Si « compte non autorisé » apparaît avec le bon compte, vérifier la publication des règles et l'adresse exacte du compte Google. Si la connexion Google est refusée, vérifier le domaine, le fournisseur et la configuration Web. Si la vérification des droits est indisponible, vérifier le réseau et actualiser la page. Ne jamais ouvrir les écritures à tous pour résoudre un problème.

## Limites et sécurité

- Les avis Google et les chiffres ne sont pas récupérés automatiquement. Ils sont saisis manuellement et partagés. Privilégier les résumés anonymes d'avis et ne saisir aucune information confidentielle : le document des données est public, même pour les visiteurs sans compte.
- Les quotas Spark peuvent être épuisés, ce qui interrompt le service jusqu'à leur rétablissement. Ne pas passer à Blaze si l'objectif est de ne pas être facturé. Faire régulièrement un export JSON indépendant : les sauvegardes Firestore automatiques payantes ne sont pas nécessaires.
- Les trois agences sont stockées dans un seul document. L'application limite la sauvegarde à 650 ko (Firestore limite un document à 1 Mio), 3 000 relevés et 1 000 résumés par agence, dans la limite globale. Archiver les données anciennes avant de dépasser les limites. Les écritures sont transactionnelles avec contrôle de révision ; elles ne sont pas confirmées en mode hors ligne.
- Le nombre d'avis 5 étoiles est une estimation à partir d'une moyenne arrondie au dixième, avec une fourchette, pas une garantie Google. Les chiffres de départ sont indicatifs.
- Pour ajouter ou retirer un responsable, modifier la liste des e-mails dans les règles Firestore dans la console, puis publier. Il n'est pas nécessaire de modifier le site ; actualiser la page si les droits ont changé. Pour retirer immédiatement les droits, les règles serveur restent la référence.
- Le code a été contrôlé localement. La connexion réelle au projet, la publication des règles et les droits des comptes devront être vérifiés après le déploiement.

Documentation : https://firebase.google.com/docs/auth/web/google-signin ; https://firebase.google.com/docs/firestore/security/get-started ; https://firebase.google.com/docs/firestore/quotas
