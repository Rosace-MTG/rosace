# Collection Magic

Application Windows et macOS pour ranger, retrouver et analyser une collection Magic exportée depuis ManaBox : cartes en images, emplacements, decks et statistiques.

## Installer

Télécharge l'installeur dans la dernière [release](../../releases/latest) : `.exe` pour Windows, `.dmg` pour macOS (Intel et Apple Silicon).

L'application n'est pas signée par un certificat payant, le système demande donc une confirmation à la première ouverture :

- **Windows** : « Informations complémentaires », puis « Exécuter quand même ».
- **macOS** : ouvre-la une fois, puis Réglages Système > Confidentialité et sécurité > « Ouvrir quand même ».

Les mises à jour suivantes se font depuis l'application, sans repasser par là.

## Données

| Système | Dossier |
| --- | --- |
| Windows | `%APPDATA%\Collection Magic\donnees` |
| macOS | `~/Library/Application Support/Collection Magic/donnees` |

`collection.db` est une base SQLite. `sauvegardes/` garde une copie par jour de modification, les 14 dernières. Désinstaller l'application n'efface pas ce dossier.

## Développer

Node 22.13 ou plus récent.

    npm ci
    npm run app       # l'application de bureau
    npm start         # dans le navigateur, sans Electron : http://localhost:4321
    npm test

| Dossier | Rôle |
| --- | --- |
| `app/` | L'application : serveur HTTP + SQLite et interface. C'est ce que remplace une mise à jour. |
| `bureau/` | Le socle Electron : fenêtre, choix de la version, mise à jour. |
| `outils/` | Clés, empaquetage et signature. |

## Mettre en place le dépôt (une seule fois)

Le dépôt doit être **public** : l'application lit les releases sans compte GitHub.

1. `npm run cles` crée `bureau/cle-publique.pem` (à committer) et `cle-privee.pem` (ignorée par git).
2. Ajoute le contenu de `cle-privee.pem` aux secrets du dépôt (Settings > Secrets and variables > Actions) sous le nom `SIGNATURE_MAJ`.
3. Range `cle-privee.pem` en lieu sûr et supprime le fichier. Si elle est perdue, les applications installées ne pourront plus se mettre à jour seules.

## Publier une version

    npm version minor          # ou patch, ou major : crée le commit et le tag
    git push --follow-tags

GitHub Actions lance les tests, construit les installeurs, signe la mise à jour et publie la release. Les applications installées la voient au démarrage, puis toutes les six heures.

## Comment marche la mise à jour

Une release contient `application.json` (le dossier `app/` et son numéro de version) et `application.sig`, sa signature Ed25519. L'application vérifie la signature avec la clé publique qu'elle embarque avant d'écrire quoi que ce soit. Elle refuse un numéro de version inférieur, ou différent de celui de la release. Si la nouvelle version ne démarre pas, elle revient seule à la précédente.

Un changement dans `bureau/` ou de version d'Electron ne peut pas passer par ce chemin. L'application le détecte et propose alors de télécharger l'installeur.

---

Images, textes et prix : [Scryfall](https://scryfall.com). Projet de fan, non affilié à Wizards of the Coast.
