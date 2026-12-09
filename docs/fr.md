# MOBOTIX

Les caméras et portiers MOBOTIX dans Gladys, sur votre réseau local, par l'API
HTTP des caméras : l'image de la caméra, le mouvement vidéo, le détecteur PIR, la
luminosité, les températures et l'entrée de chaque caméra, les événements
qu'elle enregistre, et des actions de scène pour jouer un son, envoyer un message
à la caméra ou déclencher une sortie. Rien ne passe par un cloud.

> **Développée sans le matériel : vos retours sont bienvenus** (« Developed without the hardware: feedback welcome »). L'intégration suit la documentation
> de l'API HTTP MOBOTIX et a été testée contre une caméra simulée, pas une vraie.
> Dites-nous ce qui marche et ce qui ne marche pas sur
> [GitHub](https://github.com/guim31/gladys-mobotix/issues).

## Ce qu'il faut

- Une caméra ou un portier MOBOTIX avec le firmware MOBOTIX classique (caméras
  MX comme M16, S16, D16, Q26, T26, M26, S26, c26, p26, v26), joignable par
  Gladys sur votre réseau.
- Un compte de la caméra dont le groupe d'utilisateurs a le droit **API HTTP**
  (menu Admin → Sécurité → listes de contrôle d'accès des groupes). Le compte
  `admin` convient ; un compte dédié est préférable.
- Gladys 5.1 ou plus récent.

## Mise en place

### Réglages

- **Adresses des caméras** : les adresses IP ou noms de vos caméras, séparés
  par des virgules. Ajoutez `:port` si le serveur web de la caméra n'écoute pas
  sur 80, et `https://` devant pour HTTPS (un certificat auto-signé est
  accepté).
- **Nom d'utilisateur** et **Mot de passe** : le compte des caméras (le même sur
  chaque caméra). Au premier refus, l'intégration cesse d'interroger la caméra,
  pour ne pas insister avec un mauvais mot de passe : corrigez-le et
  enregistrez, ou utilisez **Tester la connexion**.
- **Lecture des capteurs** : fréquence de lecture du mouvement, des capteurs et
  des nouveaux événements (toutes les 5 secondes par défaut, de 2 secondes à une
  minute).
- **Images des caméras** : fréquence de rafraîchissement de l'image des caméras
  ajoutées à Gladys (toutes les 5 minutes par défaut). Un nouvel événement en
  envoie toujours une neuve.
- **Seuil du détecteur PIR (%)** : le niveau PIR à partir duquel le détecteur
  PIR signale un mouvement (50 par défaut). Reprenez le seuil de l'événement PIR
  de votre caméra.
- **Autoriser les sorties** : permet aux scènes de déclencher les profils de
  sortie des caméras. Désactivé par défaut : sur un portier, une sortie ouvre la
  porte.
- **Langue des noms** : la langue des noms de fonctionnalités (fixés à l'ajout
  d'une caméra) et des messages des actions.

### Actions de configuration

- **Tester la connexion** : lit chaque caméra une fois et indique, pour
  chacune, son firmware et les capteurs trouvés, ou pourquoi elle ne répond pas.

## Les appareils

Chaque caméra apparaît dans l'onglet **Découverte** dès qu'elle a répondu, sous
son nom de caméra. Ses fonctionnalités, chacune seulement si la caméra a le
capteur :

- **Image** : l'image de la caméra (640×480, plus petite si besoin pour rester
  sous les 150 Ko acceptés par Gladys).
- **Mouvement vidéo** : actif tant qu'une fenêtre de détection de mouvement
  vidéo de la caméra voit du mouvement (les fenêtres VM réglées sur la caméra).
- **Détecteur PIR** : actif tant que le niveau PIR atteint le **Seuil du
  détecteur PIR (%)**.
- **Luminosité** : en lux, de l'objectif droit, sinon du gauche.
- **Température interne** : à l'intérieur de la caméra.
- **Température extérieure** : le capteur ambiant des modèles qui en ont un.
- **Entrée** : l'état de la première entrée de signal (sur la caméra, ou sur un
  ExtIO ou un MX-232-IO-Box).

Un capteur trouvé une fois reste : la fonctionnalité ne disparaît pas quand une
lecture échoue. Les sorties ne sont jamais un interrupteur d'appareil : ce sont
seulement des actions de scène.

## Tableau de bord

Le widget **MOBOTIX** montre les caméras en ligne, les événements enregistrés
sur 24 heures, les derniers événements avec leur heure, et l'état de chaque
caméra (avec sa température quand elle a un capteur). Ses réglages choisissent
une caméra ou toutes, et masquent les derniers événements ou l'état des caméras.

## Scènes

### Déclencheurs

- **Événement enregistré par une caméra MOBOTIX** : la caméra a enregistré un
  nouvel événement, quel que soit ce qui le déclenche selon ses réglages
  (mouvement, PIR, entrée, son…). L'image de la caméra est à jour : une action
  « envoyer l'image de la caméra » qui suit l'envoie. Les variables donnent le
  nom de la caméra et la date de l'événement (horloge de la caméra).
- **Caméra MOBOTIX hors ligne** : une caméra qui répondait ne répond plus (deux
  lectures de suite) ou refuse le mot de passe.

### Actions

- **Rafraîchir l'image d'une caméra** : prend une image neuve, à envoyer
  ensuite dans un message.
- **Jouer un son sur une caméra** : joue un fichier son de la caméra (caméras à
  haut-parleur), par son nom dans les profils sonores de la caméra, par exemple
  `Alarm`.
- **Envoyer un MxMessage à une caméra** : envoie un message MxMessageSystem (par
  exemple `gladys_alarme`) : les groupes d'actions de la caméra qui attendent ce
  message réagissent (enregistrer, allumer une lumière, jouer un son, envoyer un
  e-mail…).
- **Déclencher une sortie** : déclenche un profil de sortie de la caméra, par
  son nom dans les profils de sortie. Seulement si **Autoriser les sorties** est
  activé ; la commande est envoyée une fois, jamais répétée.

Un échec (caméra qui ne répond pas, fichier ou profil inconnu, champ vide)
s'affiche en rouge dans les journaux de la scène.

## Rafraîchissement et limites

- Une requête par caméra à chaque lecture : l'action `gettext` de l'API HTTP,
  qui imprime les variables de la caméra (`$(SEN.PIR)`, `$(SEN.TIN.CELSIUS)`,
  `$(LEV.DATE)`…). Seuls les changements sont envoyés à Gladys.
- Le mouvement est lu, pas poussé : un mouvement plus court que l'intervalle de
  lecture peut échapper à la fonctionnalité de mouvement, mais pas l'événement
  qu'il déclenche sur la caméra (la date d'événement change).
- Images : au plus une toutes les 10 secondes par caméra, 5 secondes sur un
  événement ou une action de scène (une image récente est reprise).

## Dépannage

- **Nom d'utilisateur ou mot de passe refusé** : vérifiez le compte, et que son
  groupe a le droit API HTTP. Puis enregistrez, ou **Tester la connexion**.
- **La caméra ne répond pas** : vérifiez l'adresse, le port, et que Gladys
  atteint le réseau de la caméra.
- **Un capteur manque** : la caméra n'a pas donné de nombre pour lui. Vérifiez
  que le capteur existe sur le modèle et qu'il est activé.
- Journaux détaillés : réglez `LOG_LEVEL=debug` sur l'intégration.

## Limites

- Firmware MOBOTIX classique (caméras MX). La plateforme MOBOTIX 7 (M73, S74,
  c71, p71…) n'est pas vérifiée.
- Pas de vidéo en direct dans Gladys : l'image est un instantané.
- Seule la première entrée est lue ; l'état des sorties ne l'est pas.
- Développée sans le matériel : vos retours sont bienvenus.

Cette intégration n'est pas affiliée à MOBOTIX AG. Signalez les problèmes sur
[GitHub](https://github.com/guim31/gladys-mobotix/issues).
