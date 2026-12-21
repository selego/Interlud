// Textes des fiches actions types des chartes LUD (programme InTerLUD), indexés par le code de fiche
// (champ excel_worksheetname des actions de type « global »).
// https://www.interlud.green/la-charte-dengagement/fiches-actions-types

export const FICHES = {
  B2: {
    title: "Améliorer l’efficacité des aires de livraison",
    concretement: "Beaucoup d’aires de livraison sont sous-dimensionnées, mal positionnées ou peu contrôlées. L’action consiste à diagnostiquer l’offre (dimensionnement, positionnement, usage), puis à réaménager les aires et à en contrôler l’usage, pour que les véhicules de livraison s’y arrêtent plutôt qu’en double file.",
    exemples: [
      "Un recensement et une cartographie des aires, pour préserver, réaménager ou supprimer",
      "Des aires réservées aux livraisons 24 h/24 ou à certaines heures seulement",
      "Un contrôle renforcé : disque de livraison, capteurs, formation des agents"
    ],
    demande: [
      "Le nombre d’aires de livraison dans le périmètre d’étude",
      "Le nombre d’aires de livraison dans l’échantillon représentatif",
      "Votre objectif d’évolution, par rapport à la situation de référence, du nombre de congestions causées par les véhicules de livraison stationnés en double file"
    ]
  },
  B3: {
    title: "Mettre en œuvre une zone à faibles émissions mobilité (ZFE-m)",
    concretement: "Interdire la circulation, dans un périmètre défini, aux véhicules les plus polluants, identifiés par leur vignette Crit’Air, afin de réduire les émissions de polluants et d’encourager le renouvellement du parc en circulation.",
    exemples: [
      "Une ZFE-m visant les poids lourds et les utilitaires légers, avec un calendrier de restrictions par vignette Crit’Air",
      "Des dérogations, et des mesures d’accompagnement comme des aides à l’acquisition de véhicules moins polluants",
      "Des contrôles pédagogiques avant la verbalisation"
    ],
    demande: [
      "La distance parcourue chaque année dans le périmètre de la ZFE-m par l’ensemble des utilitaires légers, en véhicules × kilomètres, pour chaque vignette Crit’Air (électrique, 1 à 5, non classés)",
      "La même distance pour l’ensemble des poids lourds"
    ]
  },
  B4: {
    title: "Améliorer la logistique des chantiers et la desserte des commerces environnants",
    concretement: "Pour les chantiers d’espace public menés par la collectivité, organiser les flux du chantier (matériaux, matériels et engins, déchets) et maintenir de bonnes conditions de desserte des commerces et des riverains pendant les travaux.",
    exemples: [
      "Une ou plusieurs plateformes de stockage des matériaux, des matériels et des véhicules",
      "Une planification des flux du chantier, éventuellement avec un lot logistique dans les marchés de travaux",
      "Le réemploi des matériaux issus du chantier, pour limiter le trafic de poids lourds",
      "Un point d’accueil des véhicules ou des marchandises pour desservir les commerces environnants"
    ],
    demande: [
      "Les catégories de véhicules concernées par le chantier",
      "Pour chacune, la distance moyenne parcourue",
      "Pour chacune, le volume total transporté, en tonnes",
      "En prévision et en ex post, les mêmes données pour l’approvisionnement de la plateforme logistique et pour le trajet de la plateforme au chantier"
    ]
  },
  C1: {
    title: "Avantager les véhicules à faibles émissions",
    concretement: "Mettre en place des mesures incitatives pour accélérer le passage des utilitaires et des poids lourds aux véhicules à faibles émissions (électricité, gaz naturel dont bioGNV, hydrogène…) : réglementation, marchés publics, aides à l’acquisition, points d’avitaillement.",
    exemples: [
      "Une plage horaire d’accès étendue ou un stationnement gratuit pour les véhicules à faibles émissions",
      "Des prescriptions sur les véhicules à faibles émissions dans les marchés publics",
      "Une aide à l’acquisition de véhicules à faibles et très faibles émissions",
      "Du foncier mobilisé pour des points d’avitaillement en carburants et énergies alternatifs"
    ],
    demande: [
      "Le nombre d’utilitaires et de poids lourds immatriculés sur le territoire en situation initiale, par motorisation, tonnage et vignette Crit’Air (ou un remplissage automatique à partir des données publiques de votre EPCI)",
      "Le modèle de renouvellement des véhicules émetteurs en véhicules à faibles émissions : automatique ou choisi parmi des scénarios",
      "Le cas échéant, la part de véhicules renouvelés chaque année grâce à l’action, et la part de ces renouvellements vers l’électrique plutôt que le gaz",
      "En ex post, le nombre de véhicules de chaque catégorie"
    ]
  },
  C2: {
    title: "Encourager et accompagner le transport multimodal de marchandises",
    concretement: "Développer le fret fluvial là où il est pertinent, en s’appuyant sur les quais existants, et le combiner avec la route pour les « derniers mètres » (vélo cargo, utilitaire à faibles émissions). La collectivité peut initier la démarche, l’accompagner ou contribuer à un projet porté par d’autres acteurs.",
    exemples: [
      "Une livraison de colis par bateau, poursuivie en vélo cargo pour les derniers mètres",
      "L’approvisionnement de magasins en bord de fleuve par barge",
      "Le transport de déchets par bateau vers un site de traitement",
      "L’évacuation des déblais d’un chantier par la voie d’eau"
    ],
    demande: [
      "Les véhicules routiers concernés (jusqu’à trois catégories)",
      "Pour chaque catégorie, les kilomètres parcourus et les tonnes transportées par an",
      "Si un report vers le fluvial ou la cyclologistique est prévu : les flux transportés par an, en tonnes-kilomètres (par catégorie de bateau pour le fluvial)",
      "En prévision, la part du tonnage de chaque catégorie reportée vers ces modes (%)"
    ]
  },
  C3: {
    title: "Créer des espaces logistiques urbains",
    concretement: "Créer des points de rupture de charge où les marchandises sont reçues, triées, stockées ou mutualisées avant d’être livrées en ville, de la consigne d’immeuble à la plateforme logistique d’agglomération. Le passage par l’espace n’a de sens que si le coût de la rupture de charge supplémentaire est compensé par une meilleure efficience.",
    exemples: [
      "Un centre de distribution urbaine qui mutualise les flux de plusieurs transporteurs",
      "Une zone logistique urbaine ou un hôtel logistique qui accueille plusieurs opérateurs",
      "Un espace logistique de proximité, sur voirie ou dans un parking, réservé aux véhicules de livraison",
      "Un point d’accueil des marchandises ou des consignes"
    ],
    demande: [
      "Le tonnage annuel qui pourrait passer par l’espace logistique, par type de véhicule",
      "La distance moyenne d’un trajet jusqu’à destination, par type de véhicule",
      "La part de ce tonnage qui passera par l’espace (en % ou en tonnes)",
      "Vos objectifs de taux de chargement, pour l’acheminement jusqu’à l’espace et pour les livraisons finales",
      "La part livrée depuis l’espace en cyclo-logistique, et en utilitaire électrique"
    ]
  },
  C4: {
    title: "Encourager les livraisons silencieuses en horaires décalés",
    concretement: "Permettre, notamment par la réglementation, des livraisons en dehors des créneaux les plus utilisés (la nuit, tôt le matin, tard le soir ou à des périodes moins chargées de la journée), à condition de maîtriser le bruit et que les destinataires puissent réceptionner les marchandises.",
    exemples: [
      "Un arrêté autorisant les livraisons en horaires décalés, éventuellement avec des véhicules plus gros",
      "Des véhicules et du matériel de manutention silencieux, des livreurs formés (label Certibruit)",
      "Des aménagements de voirie et des sas de livraison chez les destinataires"
    ],
    demande: [
      "Les catégories de véhicules qui assurent les livraisons visées",
      "Si des livraisons se font déjà en horaires décalés",
      "Pour chaque catégorie, la distance moyenne d’une tournée",
      "Pour chaque catégorie, l’ordre de grandeur du nombre de tournées par an",
      "Pour chaque catégorie, l’objectif de passage en horaires décalés (en %)"
    ]
  },
  C6: {
    title: "Développer l’utilisation des transports en commun pour le fret",
    concretement: "Utiliser les réseaux de transport public de voyageurs déjà en place (tramway, bus, car…) pour transporter des marchandises en complément des poids lourds et des utilitaires, le plus souvent en dehors des heures de pointe et sans perturber le service voyageurs.",
    exemples: [
      "Un tramfret qui livre des commerces avec des rames fret insérées entre les rames voyageurs",
      "Des marchandises ou des colis transportés par une ligne de bus ou dans les soutes des cars",
      "Un premier test, avant d’étendre le service à l’ensemble du réseau pertinent"
    ],
    demande: [
      "Les catégories de véhicules qui transportent le fret aujourd’hui et, si vous les avez, les tonnes-kilomètres transportées par chacune (sinon, des données nationales sont utilisées)",
      "Les modes de transport en commun envisagés : métro, tramway, bus ou car",
      "Pour chaque mode, le fret potentiel en tonnes-kilomètres, ou la charge utile moyenne, le nombre de trajets et leur distance moyenne",
      "L’objectif d’atteinte de ce potentiel, en % ou en tonnes-kilomètres"
    ]
  },
  C7: {
    title: "Penser la logistique d’un projet urbain immobilier",
    concretement: "Rationaliser et mutualiser les flux des chantiers de construction et de démolition (matériaux, déchets, matériels) d’une ou de plusieurs opérations immobilières, pour réduire les nuisances en ville. La collectivité incite les porteurs de projet à s’y engager en amont. Il s’agit de la logistique pendant les travaux, pas des livraisons du bâtiment une fois construit.",
    exemples: [
      "Un centre de consolidation des chantiers (CCC) qui regroupe les livraisons avant le dernier kilomètre",
      "Un transporteur qui rassemble toutes les livraisons du chantier en un seul trajet",
      "La réservation d’un créneau horaire pour chaque livraison, ou une zone de régulation des véhicules"
    ],
    demande: [
      "Les catégories de véhicules concernées par le projet",
      "Pour chacune, le volume transporté (en tonnes) et la distance moyenne parcourue pour approvisionner le chantier en direct",
      "En prévision et en ex post, les mêmes données pour le passage par une plateforme logistique : vers la plateforme, puis de la plateforme au chantier"
    ]
  },
  C9: {
    title: "Penser les flux de marchandises liés au e-commerce de manière soutenable",
    concretement: "Le e-commerce multiplie les livraisons de colis en ville. L’action consiste à mieux connaître ces flux et leurs acteurs, puis à structurer, avec eux, le maillage des points de livraison (points relais, consignes) et à accompagner commerçants et consommateurs, pour un dernier kilomètre plus optimal.",
    exemples: [
      "Une enquête sur les achats en ligne des ménages",
      "Un schéma directeur des points de livraison (points relais, consignes)",
      "Une sensibilisation des consommateurs à l’impact de leur mode de livraison"
    ],
    demande: [
      "Le nombre de colis livrés sur le territoire par an",
      "La part des colis livrés en point-retrait (consigne ou point relais), aujourd’hui et dans votre projet",
      "Les véhicules qui livrent à domicile et en point-retrait : catégories, nombre de tournées, colis par tournée, distances (ou des données par défaut)",
      "La distance et le mode de déplacement des usagers pour aller chercher leur colis en point-retrait"
    ]
  },
}

export const RESULTATS_EVALUD =
  "Résultats : émissions de gaz à effet de serre (tCO₂e) et de polluants atmosphériques en tonnes (particules PM, oxydes d’azote NOₓ, hydrocarbures HC, monoxyde de carbone CO), et énergie consommée (GWh), pour chaque situation (initiale, de référence, prévisionnelle, ex-post) et en écart entre ces situations."
