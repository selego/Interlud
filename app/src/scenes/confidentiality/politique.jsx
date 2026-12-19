import React from "react"
import LegalDocument from "@/components/LegalDocument"

// Texte fourni par ROZO (politique de confidentialité de la plateforme EVALUD, version de décembre 2026).
const BLOCKS = [
  "ROZO, société par actions simplifiée, dont le siège social est situé 23 rue Daviel, 75013 Paris, immatriculée au RCS de Paris sous le numéro 444 771 083, agissant en sa qualité de responsable du traitement, attache une grande importance à la protection et au respect de votre vie privée.",
  "ROZO s’engage à garantir les droits fondamentaux des personnes physiques à la confidentialité et à la protection de leurs données conformément à la loi « Informatique et Libertés » n°78-17 du 6 janvier 1978 et au « Règlement (UE) 2016/679 » (« RGPD ») du Parlement européen et du Conseil du 27 avril 2016 entré en vigueur le 25 mai 2018 relatif à la protection des droits et libertés des personnes physiques à l'égard des traitements de leurs données personnelles par les entreprises.",
  "Nous vous invitons à lire attentivement le présent document pour connaître et comprendre nos pratiques quant aux traitements de vos données personnelles que nous mettons en œuvre.",

  "## 1) Définitions",
  "Les termes suivants commençant par une majuscule, au singulier et au pluriel, ont le sens suivant dans le cadre de la Politique de confidentialité :",
  "**« Donnée Personnelle » ou « Données à caractère personnel »** désigne toute information se rapportant à une personne physique identifiée ou identifiable. Est réputée identifiable toute personne physique susceptible d’être identifiée, directement ou indirectement, notamment par référence à un identifiant, tel qu’un nom, un prénom, un numéro d’identification, des données de localisation, un identifiant en ligne ou à un ou plusieurs éléments spécifiques propres à son identité physique, physiologique, génétique, psychique, économique, culturelle ou sociale. Les données ayant fait l’objet d’une pseudonymisation demeurent des Données Personnelles lorsqu’elles peuvent être attribuées à une personne physique au moyen d’informations supplémentaires.",
  "**« Responsable du Traitement »** désigne la personne physique ou morale, l’autorité publique, le service ou tout autre organisme qui, seul ou conjointement avec d’autres, détermine les finalités et les moyens du Traitement de Données Personnelles.",
  "**« Sous-traitant »** désigne la personne physique ou morale, l’autorité publique, le service ou tout autre organisme qui traite des Données Personnelles pour le compte du Responsable du Traitement. À titre d’exemple, un prestataire chargé de l’hébergement ou du stockage de Données Personnelles pour le compte du Responsable du Traitement peut agir en qualité de Sous-traitant.",
  "**« Terminal »** désigne les différents moyens techniques permettant aux Utilisateurs d’accéder à la Plateforme, notamment des ordinateurs.",
  "**« Traitement »** désigne toute opération ou tout ensemble d’opérations, effectué ou non à l’aide de procédés automatisés, portant sur des Données Personnelles ou des ensembles de Données Personnelles, tel que la collecte, l’enregistrement, l’organisation, la structuration, la conservation, l’adaptation ou la modification, l’extraction, la consultation, l’utilisation, la communication par transmission, la diffusion ou toute autre forme de mise à disposition, le rapprochement ou l’interconnexion, la limitation, l’effacement ou la destruction.",
  "Il est précisé que tout autre terme commençant par une majuscule, apparaissant dans la Politique de confidentialité, non défini spécifiquement dans les présentes, a le sens qui est précisé dans les Conditions Générales d’Utilisation de la Plateforme.",

  "## 2) Objet de la présente politique de protection des données",
  "La présente politique de confidentialité (ci-après « la Politique de confidentialité ») présente la manière dont vos Données Personnelles sont collectées, traitées et pour quelles finalités déterminées, dans le cadre de nos activités en lien avec l’utilisation de l’outil EVALUD accessible à l’adresse suivante **app.evalud.green** (ci-après la « Plateforme » ou « EVALUD »).",
  "La présente Politique s’applique également aux traitements de Données Personnelles réalisés dans le cadre de l’authentification de l’Utilisateur au moyen du SSO InTerLUD+ ainsi qu’aux éventuels échanges de Données Personnelles entre EVALUD et les autres portails numériques du Programme InTerLUD+ lorsqu’une interconnexion est mise en œuvre.",

  "## 3) Responsable du traitement et contacts",
  "Le responsable des traitements de Données Personnelles mis en œuvre dans le cadre de la Plateforme EVALUD décrits dans la présente politique est ROZO, SAS immatriculée au RCS de Paris sous le numéro 444 771 083, dont le siège social est situé 23 rue Daviel, 75013 Paris.",
  "Pour toute question concernant la protection des données personnelles, vous pouvez contacter le délégué à la protection des données (DPO) de ROZO : protectiondesdonnees@inventage.fr",
  "ou : **ROZO, à l’attention du Délégué à la protection des données, 23 rue Daviel, 75013 Paris**.",

  "## 4) Quelles sont les données personnelles que nous collectons ?",
  "Dans le cadre de l’accès à la Plateforme et de l’utilisation d’EVALUD, les catégories de Données Personnelles collectées et traitées sont principalement :",
  "- **Les données d’identification et professionnelles** : nom, prénom, adresse électronique professionnelle, nom de l’Organisation de rattachement, fonction ou profil de l’Utilisateur le cas échéant, ainsi que les identifiants techniques associés à son Compte ;",
  "- **Les données relatives au Compte, au SSO InTerLUD+ et aux Autorisations** : les informations et identifiants techniques du Compte, informations relatives au rôle, aux Autorisations, aux droits d’accès de l’Utilisateur, ainsi que les identifiants transmis à EVALUD dans le cadre du SSO InTerLUD+ ;",
  "- **Les données de connexion et données techniques** : adresse IP, journaux techniques, date et heure de connexion, informations nécessaires à la sécurisation et au diagnostic des incidents de la Plateforme, les données relatives à l’utilisation des principales fonctionnalités ;",
  "- **Les données relatives aux questionnaires** : adresse électronique professionnelle utilisée pour l’envoi de messages transactionnels ou pour inviter une personne à une enquête, les informations contenues dans une demande adressée au support, et, selon le questionnaire, réponses, appréciations et commentaires volontairement communiqués par l’Utilisateur participant.",
  "Par ailleurs, la Plateforme permet le traitement d’informations relatives notamment aux territoires, caractéristiques logistiques, actions, paramètres, hypothèses, valeurs par défaut, résultats, indicateurs ainsi qu’aux fichiers importés ou produits. Ces informations n’ont pas, par nature, vocation à constituer des données à caractère personnel dès lors qu’elles concernent des territoires, collectivités, entreprises ou opérations et ne permettent pas d’identifier, directement ou indirectement, une personne physique.",
  "Toutefois, lorsque certaines de ces informations sont associées à un Utilisateur identifié ou identifiable, notamment aux fins de gestion du Compte, de suivi ou de traçabilité des opérations réalisées sur la Plateforme, les données permettant ce rattachement constituent des données à caractère personnel et sont traitées conformément à la présente Politique de confidentialité.",

  "## 5) À quel moment collectons-nous vos données personnelles ?",
  "ROZO peut collecter vos Données Personnelles selon différentes modalités :",
  "- **Directement auprès de l’Utilisateur**, notamment lors de la création ou de l’activation de son Compte, de l’utilisation de la Plateforme, de sa participation à un questionnaire ou de l’envoi d’une demande d’assistance ;",
  "- **Par l’intermédiaire du SSO InTerLUD+**, lorsque les informations nécessaires à l’identification, à l’authentification ou à la gestion des Autorisations de l’Utilisateur sont transmises à EVALUD au moyen du dispositif d’authentification partagé ;",
  "- **Auprès d’un Administrateur**, notamment lorsque celui-ci crée ou sollicite la création d’un Compte, invite un Utilisateur à accéder à la Plateforme, valide son accès ou lui attribue un rôle ou des Autorisations spécifiques ;",
  "- **À partir des bases de données internes du Programme InTerLUD+ ou d’un autre outil ou service relevant du Programme**, notamment dans le cas des enquêtes d’évaluation et de satisfaction de la Plateforme.",

  "## 6) Pourquoi vos données personnelles sont-elles traitées ?",
  "ROZO traite les Données Personnelles collectées dans le cadre de la Plateforme EVALUD pour tout ou partie des finalités suivantes :",
  "- **Permettre l’accès à la Plateforme EVALUD et son utilisation**, notamment assurer l’identification et l’authentification au moyen du SSO InTerLUD+, la création, l’activation et la gestion des Comptes, la validation des accès, l’authentification des Utilisateurs, la gestion des rôles et Autorisations, la révocation des accès ainsi que, le cas échéant, l’identification et l’authentification au moyen du dispositif de SSO InTerLUD+ ;",
  "- **Fournir et permettre l’utilisation des fonctionnalités de la Plateforme EVALUD**, notamment permettre aux Utilisateurs de paramétrer leurs analyses ; créer, renseigner et suivre des actions, saisir des hypothèses et des informations relatives à leur territoire, importer, produire ou consulter des fichiers, générer des résultats et indicateurs, et assurer le suivi des travaux réalisés au moyen de la Plateforme ;",
  "- **Permettre les interconnexions avec les autres outils du Programme InTerLUD+**, lorsque celles-ci sont nécessaires au fonctionnement de fonctionnalités communes ou complémentaires, et permettre à ce titre la transmission ou la réception des données strictement nécessaires à la finalité concernée ;",
  "- **Assurer l’administration, la maintenance et la sécurité de la Plateforme**, notamment garantir son bon fonctionnement, prévenir et détecter les accès ou usages non autorisés, diagnostiquer et résoudre les anomalies et incidents techniques, assurer la continuité du service et, lorsque cela est nécessaire, assurer la traçabilité des opérations réalisées sur la Plateforme ;",
  "- **Gestion des demandes et assistance aux Utilisateurs**, notamment répondre aux demandes d’assistance, d’information ou de support, traiter les difficultés rencontrées lors de l’utilisation de la Plateforme et assurer le suivi des échanges ;",
  "- **Gérer les demandes d’exercice des droits des personnes concernées**, notamment recevoir, instruire et répondre aux demandes formulées au titre de la réglementation applicable en matière de protection des Données Personnelles, et conserver les éléments nécessaires au suivi et à la preuve de leur traitement ;",
  "- **Réaliser des questionnaires, enquêtes ou évaluations dans le cadre du Programme InTerLUD+**, notamment inviter les personnes concernées à y participer, recueillir leurs réponses, analyser et exploiter les informations collectées conformément aux finalités portées à leur connaissance lors de la réalisation de l’enquête, du questionnaire ou de l’évaluation concerné ;",
  "- **Respecter les obligations légales et réglementaires applicables à ROZO**, notamment assurer le respect de ses obligations en matière de conservation, de sécurité ou de coopération avec les autorités compétentes et, le cas échéant, répondre aux demandes légalement fondées émanant des autorités administratives, judiciaires ou de contrôle.",

  "## 7) Sur quelles bases légales reposent ces traitements ?",
  "Conformément à la réglementation applicable en matière de protection des données, les Traitements de Données Personnelles mis en œuvre par ROZO reposent, selon leur finalité et leurs caractéristiques, sur l’une des bases légales suivantes :",
  "- **L’exécution d’un contrat ou de mesures précontractuelles**, lorsque le Traitement est nécessaire à l’exécution des CGU acceptées par l’Utilisateur, à la fourniture de la Plateforme EVALUD ou d’un service demandé par l’Utilisateur ;",
  "- **La poursuite des intérêts légitimes de ROZO**, notamment lorsque le Traitement est nécessaire à l’administration, au fonctionnement, à la maintenance ou à la sécurité de la Plateforme, à la prévention des usages frauduleux ou non autorisés, ainsi qu’à la gestion des échanges et des relations avec les Utilisateurs, sous réserve que ne prévalent pas les intérêts ou les libertés et droits fondamentaux des personnes concernées ;",
  "- **Le respect d’une obligation légale ou réglementaire**, lorsque le Traitement est nécessaire au respect d’une obligation à laquelle ROZO est soumise ou afin de répondre à une demande légalement fondée émanant d’une autorité administrative, judiciaire ou de contrôle compétente ;",
  "- **Le consentement de la personne concernée**, lorsque celui-ci constitue la base légale appropriée au Traitement concerné. Dans ce cas, le consentement est recueilli préalablement au Traitement et peut être retiré à tout moment, sans que ce retrait ne remette en cause la licéité des Traitements réalisés avant celui-ci.",
  "La base légale applicable à chaque Traitement est déterminée en fonction de sa finalité, de sa nature et des circonstances dans lesquelles les Données Personnelles sont collectées et utilisées.",

  "## 8) Avec qui partageons-nous vos données personnelles ?",
  "ROZO ne vend, ne loue ni ne communique les Données Personnelles des Utilisateurs à des tiers à des fins de prospection commerciale.",
  "Dans la stricte mesure nécessaire à la réalisation des finalités décrites dans la présente Politique de confidentialité, les Données Personnelles peuvent être communiquées ou rendues accessibles aux catégories de destinataires suivantes :",
  "- **Aux membres du personnel de ROZO dûment habilités**, dans la stricte limite de leurs fonctions et de leur besoin d’en connaître ;",
  "- **Aux prestataires et sous-traitants de ROZO**, intervenant notamment dans l’hébergement, l’exploitation, la maintenance, la sécurité, l’authentification via notamment le SSO InTerLUD+, l’assistance ou plus généralement le fonctionnement technique de la Plateforme, et uniquement dans la mesure nécessaire à l’exécution des missions qui leur sont confiées ;",
  "- **Aux Administrateurs EPCI ou d’Organisation**, dans la limite des Utilisateurs et des Données relevant de leur périmètre d’administration et des Autorisations qui leur ont été attribuées ;",
  "- **Aux conseils et prestataires professionnels de ROZO**, notamment ses conseils juridiques, techniques, auditeurs ou experts, lorsque leur intervention nécessite l’accès à certaines Données Personnelles et dans la limite de ce qui est nécessaire à l’accomplissement de leur mission ;",
  "- **Le cas échéant, aux organismes ou partenaires habilités intervenant dans le cadre du Programme InTerLUD+ et des autres outils du Programme**, uniquement lorsque cet accès est nécessaire à l’exercice de leurs missions et dans la limite du rôle qui leur est attribué au titre de la réglementation applicable en matière de protection des données ;",
  "- **Aux autorités administratives, judiciaires ou de contrôle compétentes**, lorsque la communication des Données Personnelles est requise en application d’une disposition légale ou réglementaire, d’une décision de justice ou d’une demande légalement fondée émanant d’une autorité habilitée.",
  "ROZO veille à ce que l’accès aux Données Personnelles soit limité aux seuls destinataires qui en ont besoin au regard de leurs fonctions, de leurs Autorisations ou des missions qui leur sont confiées, et à ce que ces derniers soient soumis, selon le cas, à des obligations appropriées de confidentialité et de protection des Données Personnelles.",

  "## 9) Combien de temps vos données personnelles sont-elles conservées ?",
  "ROZO conserve les Données Personnelles uniquement pendant la durée nécessaire à la réalisation des finalités pour lesquelles elles ont été collectées et traitées, sous réserve des durées de conservation plus longues qui pourraient être imposées ou autorisées par les dispositions légales et réglementaires applicables.",
  "À l’issue de la durée de conservation applicable, les Données Personnelles sont supprimées, anonymisées de manière irréversible ou, lorsque leur conservation demeure nécessaire pour satisfaire à une obligation légale ou pour permettre la constatation, l’exercice ou la défense de droits en justice, placées en archivage intermédiaire pour la durée strictement nécessaire à cette finalité.",
  "Les principales durées de conservation envisagées sont les suivantes :",
  {
    table: {
      head: ["Catégories de données", "Durée de conservation"],
      rows: [
        [
          "Données relatives à l’accès à EVALUD et aux Autorisations EVALUD",
          "Pendant toute la durée durant laquelle l’Utilisateur dispose d’un accès à EVALUD. Les Données Personnelles sont ensuite supprimées ou anonymisées en cas : (i) de suppression définitive de l’accès de l’Utilisateur à EVALUD ; (ii) de suppression du Compte InTerLUD+ à l’initiative de l’Utilisateur ; (iii) de suppression du Compte InTerLUD+ à la suite d’une période d’inactivité de 24 mois, l’Utilisateur étant préalablement informé par courriel de la suppression prochaine de son Compte et disposant d’un délai de trois semaines pour se reconnecter. Certaines Données Personnelles peuvent néanmoins être conservées en archivage intermédiaire lorsqu’une telle conservation est nécessaire à des fins de preuve, de sécurité ou de traçabilité, pendant la durée strictement nécessaire à ces finalités.",
        ],
        [
          "Données techniques liées à l’authentification via le Compte InTerLUD+ et le SSO InTerLUD+",
          "Pendant la durée strictement nécessaire à l’authentification et au maintien de la session ou de l’accès à EVALUD, selon la nature de la donnée concernée. Les jetons d’authentification sont conservés pendant leur durée de validité technique et supprimés ou révoqués lors de la déconnexion, dans les conditions précisées à l’article relatif aux Traceurs.",
        ],
        [
          "Données de connexion, traces techniques et journaux de sécurité",
          "Pendant une durée de **12 mois**, à préciser en fonction de l’architecture technique de la Plateforme et des besoins de sécurité, sauf conservation plus longue rendue nécessaire par un incident ou un contentieux.",
        ],
        ["Données relatives aux demandes de contact, d’assistance, de support ou de maintenance", "Pendant la durée nécessaire au traitement de la demande, puis pendant **24 mois à compter de sa clôture**."],
        [
          "Données utilisées pour une enquête ou un questionnaire ponctuel",
          "Jusqu’à l’exercice du droit d’opposition de la personne ou, à défaut, pendant une durée maximale de **36 mois à compter du dernier contact**. Les listes constituées pour une enquête ponctuelle peuvent être supprimées plus tôt à l’issue de la campagne lorsqu’elles ne sont plus nécessaires.",
        ],
        ["Coordonnées utilisées dans le cadre de questionnaires ou d’enquêtes inter-outils du Programme InTerLUD+", "Jusqu’à l’exercice du droit d’opposition ou, au plus tard, pendant **36 mois à compter du dernier contact**."],
        [
          "Réponses aux questionnaires et enquêtes",
          "Pendant la durée nécessaire à l’analyse de l’enquête puis pendant une durée maximale de **12 mois après la clôture de l’enquête**. Elles ont ensuite vocation à être supprimées, anonymisées ou agrégées.",
        ],
        [
          "Données nécessaires à l’évaluation quantitative du Programme InTerLUD+",
          "Pendant la durée nécessaire au suivi et à l’évaluation du Programme InTerLUD+, puis suppression ou anonymisation lorsque leur maintien sous forme identifiante n’est plus nécessaire.",
        ],
        [
          "Données relatives à l’exercice des droits des personnes concernées",
          "Pendant la durée nécessaire au traitement de la demande, puis pendant **5 ans à compter de sa clôture** à des fins de preuve. Les éventuels justificatifs d’identité sont supprimés dès qu’ils ne sont plus nécessaires à la vérification de l’identité.",
        ],
        [
          "Données relatives à l’utilisation de la Plateforme, aux résultats, analyses et calculs réalisés dans EVALUD",
          "Pendant la durée du projet ou d’utilisation du Compte concerné puis, lorsque cela est nécessaire à des fins de preuve, de contrôle ou de justification dans le cadre du dispositif des certificats d’économies d’énergie (CEE), pendant une durée maximale de **5 ans en archivage intermédiaire**, sous réserve des durées légales ou réglementaires applicables.",
        ],
      ],
    },
  },
  "Les données faisant l’objet d’un archivage intermédiaire sont conservées séparément, avec un accès limité aux seules personnes autorisées, pendant la durée nécessaire au respect d’une obligation légale ou réglementaire ou à la constatation, l’exercice ou la défense de droits en justice.",

  "## 10) Comment stockons-nous vos données personnelles ?",
  "L’application EVALUD est hébergée par Clever Cloud et sa base de données repose sur MongoDB Atlas. Les Données Personnelles traitées dans ce cadre sont hébergées sur des serveurs situés au sein de l’Union européenne.",
  "Les Données Personnelles collectées dans le cadre de l’utilisation de la Plateforme sont hébergées et traitées exclusivement au sein de l’Union européenne et ne font l’objet d’aucun transfert en dehors de celle-ci.",
  "ROZO met en œuvre les mesures techniques et organisationnelles appropriées, au regard de la nature des données et des risques que leur traitement comporte, pour préserver la sécurité et la confidentialité de vos Données personnelles et, notamment des mesures de sécurisation des mots de passe, d’anonymisation lorsque celle-ci est appropriée ainsi que des dispositifs de contrôle des accès notamment fondés sur les rôles et périmètres attribués aux Utilisateurs pour empêcher qu’elles soient déformées, endommagées, ou que des tiers non autorisés y aient accès.",
  "Les accès aux Données Personnelles sont notamment limités aux personnes dûment habilitées et soumis à des mesures d’authentification et de contrôle adaptées.",

  "## 11) Quels sont vos droits concernant vos données personnelles et comment nous contacter ?",
  "Conformément à la règlementation en vigueur et notamment de la loi n°78-17 modifiée du 6 janvier 1978 et le RGPD, l’Utilisateur dispose, à tout moment, sur ses Données personnelles collectées des droits suivants :",
  "- D’un droit d’accès à ses Données Personnelles (notamment pour savoir quelles Données sont traitées) ;",
  "- D’un droit de rectification (pour modifier une Donnée incorrecte, ou incomplète par exemple) ;",
  "- D’un droit à l’effacement ;",
  "- D’un droit à la limitation du traitement ;",
  "- D’un droit d’opposition aux traitements fondés sur l’intérêt légitime ;",
  "- Lorsqu’il est applicable, d’un droit à la portabilité des données ;",
  "- Lorsqu’un traitement repose sur le consentement, du droit de retirer celui-ci à tout moment, sans remettre en cause la licéité du traitement antérieur au retrait ;",
  "- Du droit de définir le sort de vos Données après votre mort.",
  "S’agissant des communications (type questionnaire), enquêtes et sollicitations, l’Utilisateur dispose à tout moment et sans justification, i) du droit de retirer tout consentement donné et ii) notamment de s’opposer au traitement de ses Données à des fins de nouvelles sollicitations en utilisant le mécanisme prévu dans le courriel reçu ou en contactant ROZO selon les modalités indiquées ci-dessous.",
  "Pour exercer ces droits, vous pouvez nous adresser une demande par voie électronique à l’adresse suivante : protectiondesdonnees@inventage.fr",
  "Ou par courrier à : **ROZO, à l’attention du Délégué à la Protection des données, 23 rue Daviel, 75013 Paris, France**",
  "Une preuve d’identité ne sera demandée que lorsque cela est nécessaire pour vérifier l’identité du demandeur.",
  "Par ailleurs, vous disposez également du droit d’introduire une réclamation auprès de la Commission nationale de l’informatique et des libertés (CNIL), 3 place de Fontenoy – TSA 80715 – 75334 Paris Cedex 07, ou sur www.cnil.fr.",
  "Pour vous aider dans votre démarche, vous trouverez ici https://www.cnil.fr/fr/modele/courrier/exercer-son-droit-dacces un modèle de courrier élaboré par la CNIL.",

  "## 12) Cookies et autres traceurs {#cookies}",
  "Lors de votre connexion à la Plateforme et durant votre navigation, des traceurs dits « cookies » sont susceptibles d’être stockés dans votre ordinateur et/ou tout autre équipement terminal que vous pourriez utiliser pour vous connecter à la Plateforme.",
  "La Plateforme EVALUD utilise des « cookies » et autres technologies similaires (ci-après les « **Cookies** » ou « **Traceurs** ») strictement nécessaires au fonctionnement de la Plateforme, notamment afin de permettre l’authentification des Utilisateurs et de sécuriser leur session.",
  "Le terme « cookies » désigne des petits fichiers textes contenant une petite portion de donnée qui peuvent être stockées et/ou lus par un site internet (ou une application mobile) lors de sa consultation, ou encore lors de l'installation ou de l'utilisation d'un logiciel et ce, quel que soit le type de terminal utilisé (ordinateur, smartphone, tablette numérique ou console de jeux vidéo) dès lors qu’il est connecté à Internet. Il permet à l’émetteur du cookie d’identifier le terminal dans lequel il a été enregistré et de garder en mémoire, pendant la durée de validité de ce cookie, certaines informations relatives à votre parcours afin, par exemple, de simplifier votre navigation sur un site internet, de sécuriser votre connexion ou d’adapter le contenu d’une page à vos centres d’intérêts. Seul l'émetteur d'un cookie est susceptible de lire les informations qui y sont contenues, pendant la durée de sa validité.",
  "La Plateforme utilise les traceurs suivants :",
  {
    table: {
      head: ["Traceur", "Finalité", "Durée de conservation"],
      rows: [
        ["JWT", "Jeton utilisé dans le cadre de l’authentification de l’Utilisateur, du maintien de son accès à la Plateforme et de la sécurisation de sa session.", "Durée de vie maximale de **douze (12) mois** ; supprimé lors de la déconnexion de l’Utilisateur."],
        [
          "Joptimiz_state",
          "Donnée technique temporaire utilisée dans le cadre du parcours d’authentification via le SSO InTerLUD+, afin d’assurer le bon déroulement et la sécurité de l’authentification.",
          "Durée de vie limitée au temps nécessaire au parcours d’authentification et, le cas échéant, suppression à l’issue de celui-ci.",
        ],
      ],
    },
  },
  "Ces Traceurs sont strictement nécessaires au fonctionnement de la Plateforme et ne requièrent pas à ce titre le consentement préalable de l’Utilisateur.",
  "EVALUD n’utilise aucun Traceur à des fins publicitaires ou de profilage et ne dépose aucun Traceur destiné au suivi de la navigation de l’Utilisateur sur des sites ou services tiers. Aucun outil de mesure d’audience n’est actuellement mis en œuvre sur la Plateforme. Ces traceurs ne sont pas utilisés à des fins de marketing ou pour permettre un recoupement des données avec d’autres traitements, sauf ceux précisés dans les Conditions Générales d’Utilisation de la Plateforme, ou à ce que les données soient transmises à des tiers et/ou un suivi global de votre navigation sur d’autres applications et/ou sites internet édités par des tiers.",
  "Nous n’utilisons aucun autre type de traceurs ou cookies tels que des cookies d’applications tierces, de partenaires publicitaires ou encore des cookies optionnels.",
  "Vous pouvez gérer et effacer des cookies comme vous le souhaitez et vous trouverez davantage d’informations à ce sujet en consultant le site www.allaboutcookies.org ou le site de la CNIL www.cnil.fr.",
  "ROZO pourra faire évoluer les Traceurs utilisés en fonction des évolutions techniques de la Plateforme. Si la Plateforme venait ultérieurement à utiliser des Traceurs nécessitant le consentement de l’Utilisateur, notamment à des fins publicitaires, de profilage ou par l’intermédiaire de nouveaux services tiers, ceux-ci ne seraient déposés ou lus qu’après recueil du consentement de l’Utilisateur, conformément à la réglementation applicable.",
  "### Paramétrage des cookies par le navigateur internet",
  "L’Utilisateur peut configurer son navigateur internet de manière à ce que des cookies soient enregistrés dans son Terminal ou, au contraire, qu'ils soient rejetés, soit systématiquement, soit selon leur émetteur.",
  "L’Utilisateur peut également configurer son navigateur internet de manière à ce que l'acceptation ou le refus des Cookies lui soient proposés ponctuellement, avant qu'un Cookie soit susceptible d'être enregistré dans son Terminal.",
  "Pour la gestion des Cookies et de vos choix, vous avez le contrôle : acceptez tous les cookies, configurez vos préférences, ou refusez-les. Vous pouvez, à tout moment, vous opposer au traitement des données personnelles fondé sur l'intérêt légitime ou les supprimer en retirant votre consentement en allant sur la Plateforme ou en consultant la Politique de Confidentialité.",
  "La configuration de chaque navigateur est différente. Elle est décrite dans le menu d'aide du navigateur de l’Utilisateur, qui lui permettra de savoir de quelle manière modifier ses souhaits en matière de cookies :",
  "- Pour Microsoft Edge : https://support.microsoft.com/fr-fr/edge/manage-cookies-in-microsoft-edge-view-allow-block-delete-and-use",
  "- Pour Google Chrome : https://support.google.com/chrome/answer/95647",
  "- Pour Safari : https://support.apple.com/fr-fr/guide/safari/sfri11471/mac",
  "- Pour Firefox : https://support.mozilla.org/fr/kb/protection-renforcee-contre-pistage-firefox-ordinateur",
  "- Pour Opera : https://help.opera.com/en/latest/",

  "## 13) Mise à jour de la politique de protection des données",
  "Nous pouvons être amenés à mettre à jour périodiquement la présente politique de confidentialité pour refléter les changements intervenus dans nos pratiques en matière de Traitement des Données personnelles. Lorsque cela est nécessaire, notamment si nous y apportons des changements significatifs, nous vous en informerons et/ou solliciterons votre accord. Nous vous conseillons néanmoins de consulter régulièrement cette page pour prendre connaissance des éventuelles modifications ou mises à jour apportées à notre politique de confidentialité.",

  "## 14) Nous contacter",
  "Pour toute information complémentaire sur la protection de vos Données à caractère personnel, vous pouvez nous contacter :",
  "- Par courriel : protectiondesdonnees@inventage.fr",
  "- Ou par courrier : **ROZO, à l’attention du Délégué à la Protection des données, 23 rue Daviel, 75013 Paris, France**",
]

export default function Politique() {
  return <LegalDocument title="Politique de confidentialité de la plateforme EVALUD" subtitle="Version applicable à compter de décembre 2026" blocks={BLOCKS} />
}
