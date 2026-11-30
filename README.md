# Mon mois

Application web de suivi du budget mensuel, des congés et des repas, conçue pour l'iPhone.

## Contenu

- `index.html` : l'application complète (HTML, CSS et JavaScript dans un seul fichier)
- `apple-touch-icon.png` : l'icône affichée sur l'écran d'accueil
- `sw.js` : désinstalle l'ancien service worker des appareils qui l'avaient ; peut être supprimé une fois l'application rouverte sur chacun d'eux

## Installation sur iPhone

1. Ouvrir l'adresse de l'application dans Safari.
2. Toucher Partager, puis « Sur l'écran d'accueil ».

## Données

Les données restent sur l'appareil (stockage du navigateur) et ne sont envoyées nulle part.

- Une copie automatique est faite chaque jour d'utilisation (14 jours conservés), dans Paramètres › Données › Historique automatique.
- « Sauvegarder » crée un fichier `.json` à enregistrer dans Fichiers ou iCloud Drive.
- « Restaurer » recharge un fichier de sauvegarde.

Les données dépendent de l'adresse de l'application : après un changement d'adresse, faites une sauvegarde depuis l'ancienne adresse, puis une restauration depuis la nouvelle.
