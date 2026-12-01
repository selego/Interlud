// Données de la maquette « fiches d'action » : toutes locales et fictives (aucun appel à l'API).

export const FICHES = [
  {
    code: "B2",
    icon: "fr-icon-map-pin-2-line",
    title: "Améliorer l’usage des aires de livraison",
    official: "Améliorez l'efficacité de vos aires de livraisons",
    concretement:
      "Créer ou réaménager des aires de livraison, ou mieux y faire respecter les règles de stationnement, pour que les livreurs trouvent plus facilement où s’arrêter.",
    exemples: ["De nouvelles aires en centre-ville", "Des places réservées aux livraisons à certaines heures", "Des contrôles du stationnement sur les aires"],
    terrain: ["Moins d’arrêts en double file et de ralentissements", "Des livraisons plus rapides", "Plus de sécurité pour les piétons et les cyclistes"],
    demande: ["Le nombre d’aires de livraison dans la zone étudiée", "Un échantillon d’aires observées", "L’objectif de réduction des stationnements gênants"]
  },
  {
    code: "B3",
    icon: "fr-icon-leaf-line",
    title: "Créer une zone à faibles émissions (ZFE-m)",
    official: "Mettre en œuvre une Zone à Faibles Émissions mobilité",
    concretement: "Restreindre l’accès à une zone selon la vignette Crit’Air des véhicules pour y limiter la circulation des plus polluants.",
    exemples: [
      "Une ZFE-m à l’échelle de l’agglomération",
      "Un calendrier de restrictions progressives par catégorie Crit’Air",
      "Des dérogations et des aides au renouvellement"
    ],
    terrain: ["Une meilleure qualité de l’air dans la zone", "Un renouvellement plus rapide des véhicules de livraison"],
    demande: ["Les kilomètres parcourus chaque année dans la ZFE-m par les utilitaires et les poids lourds, par motorisation et vignette Crit’Air"]
  },
  {
    code: "B4",
    icon: "fr-icon-hammer-line",
    title: "Organiser les livraisons des chantiers",
    official: "Améliorez la logistique de vos chantiers et la desserte des commerces environnants",
    concretement: "Regrouper et planifier les livraisons d’un chantier pour limiter la gêne pour les riverains et les commerces voisins.",
    exemples: [
      "Une base logistique de chantier",
      "Des créneaux réservés aux livraisons",
      "Une charte de chantier propre qui maintient l’accès aux commerces voisins"
    ],
    terrain: ["Moins de passages de camions", "Un accès facilité aux commerces voisins"],
    demande: ["Les véhicules qui approvisionnent le chantier", "Pour chacun, la distance moyenne parcourue", "Pour chacun, le volume transporté"]
  },
  {
    code: "C1",
    icon: "fr-icon-charging-pile-2-line",
    title: "Favoriser les véhicules de livraison moins polluants",
    official: "Avantagez les véhicules à faibles émissions",
    concretement: "Aider les professionnels à utiliser des utilitaires et des poids lourds électriques, au gaz ou à l’hydrogène.",
    exemples: [
      "Des bornes de recharge pour les professionnels",
      "Des aides à l’achat",
      "Un accès facilité ou des créneaux prioritaires pour les véhicules à faibles émissions"
    ],
    terrain: ["Moins de bruit et de pollution lors des livraisons, selon les véhicules utilisés"],
    demande: ["Le nombre d’utilitaires et de poids lourds immatriculés sur le territoire, par motorisation et vignette Crit’Air"]
  },
  {
    code: "C2",
    icon: "fr-icon-ship-2-line",
    title: "Transporter par bateau, train ou vélo cargo",
    official: "Encourager et accompagner le développement de services de transport multimodaux",
    concretement: "Acheminer par bateau, par train ou à vélo cargo une partie des marchandises transportées par camion ou par utilitaire.",
    exemples: [
      "Une navette fluviale de livraison ou de collecte",
      "Des marchandises acheminées par train vers une zone logistique",
      "Des livraisons qui se poursuivent à vélo cargo"
    ],
    terrain: ["Moins de camions sur les routes d’accès à la ville"],
    demande: [
      "Les distances parcourues aujourd’hui par la route",
      "Les tonnages transportés aujourd’hui par la route",
      "Ce qui serait transféré vers le bateau, le train ou la cyclologistique"
    ]
  },
  {
    code: "C3",
    icon: "fr-icon-store-line",
    title: "Créer un espace logistique urbain",
    official: "Créez des Espaces Logistiques Urbains",
    concretement:
      "Regrouper les marchandises près du centre-ville, puis les acheminer jusqu’aux destinataires en véhicules à faibles émissions ou à vélo cargo.",
    exemples: ["Un hôtel logistique", "Une petite plateforme sur l’espace public", "Un point de regroupement à l’entrée de la ville"],
    terrain: ["Des véhicules mieux remplis", "Moins de passages de camions en centre-ville", "Des livraisons à vélo facilitées"],
    demande: ["Le tonnage annuel qui pourrait passer par l’espace logistique, par type de véhicule", "La distance moyenne jusqu’aux destinataires"]
  },
  {
    code: "C4",
    icon: "fr-icon-moon-line",
    title: "Décaler les livraisons en limitant le bruit",
    official: "Encouragez les livraisons silencieuses en horaire décalé",
    concretement:
      "Effectuer certaines livraisons tôt le matin ou le soir pour éviter les heures de pointe, avec des véhicules et du matériel conçus pour limiter le bruit.",
    exemples: ["Des livraisons de nuit aux grandes surfaces", "Du matériel de manutention silencieux", "Une démarche « Certibruit »"],
    terrain: ["Moins de camions aux heures de pointe", "Des tournées plus courtes", "Moins de gêne sonore pour les riverains grâce au matériel adapté"],
    demande: ["Les véhicules concernés", "Pour chacun, la distance moyenne d’une tournée", "Pour chacun, le nombre de tournées par an"]
  },
  {
    code: "C6",
    icon: "fr-icon-bus-line",
    title: "Acheminer des marchandises en transports en commun",
    official: "Développer l'utilisation des transports en commun pour le fret",
    concretement:
      "Utiliser un tramway, un métro ou un bus pour transporter des marchandises en ville, avec les voyageurs ou lors de trajets réservés aux marchandises.",
    exemples: ["Des marchandises acheminées par tramway", "Des colis transportés par une ligne de bus", "Des dépôts du réseau utilisés pour les marchandises"],
    terrain: ["Moins de véhicules de livraison en centre-ville"],
    demande: ["Le transport actuel de marchandises, en tonnes-kilomètres par type de véhicule"]
  },
  {
    code: "C7",
    icon: "fr-icon-building-line",
    title: "Prévoir les livraisons dès la conception d’un projet immobilier",
    official: "Pensez la logistique d'un projet urbain immobilier",
    concretement: "Prévoir, dès la conception d’un quartier ou d’un bâtiment, où et comment se feront les livraisons et la collecte des déchets.",
    exemples: [
      "Une aire de livraison intégrée au bâtiment",
      "Un espace de retrait des colis (local ou consigne)",
      "Un plan pour organiser les livraisons et la collecte dans une zone d’aménagement"
    ],
    terrain: ["Moins de gêne dans la rue", "Des livraisons à vélo cargo facilitées"],
    demande: ["Les véhicules qui approvisionnent le projet", "Pour chacun, le volume transporté"]
  },
  {
    code: "C9",
    icon: "fr-icon-shopping-cart-2-line",
    title: "Réduire l’impact environnemental des livraisons de colis",
    official: "E-commerce",
    concretement: "Regrouper les livraisons de colis aux particuliers et développer les points relais et les consignes.",
    exemples: ["Un réseau de consignes automatiques", "Des points relais de proximité", "Des livraisons groupées par quartier"],
    terrain: [
      "Moins de passages de camionnettes dans les rues résidentielles",
      "Moins d’échecs de livraison grâce aux points relais et aux consignes"
    ],
    demande: ["Le nombre de colis livrés par an (ou par habitant)", "La part livrée en point relais ou en consigne", "Les véhicules de livraison utilisés"]
  }
]

export const FICHE_BY_CODE = Object.fromEntries(FICHES.map((f) => [f.code, f]))
export const ficheByOfficialName = (name) => FICHES.find((f) => f.official === name)

export const OBJECTIFS = [
  { id: "vehicules", icon: "fr-icon-charging-pile-2-line", title: "Des véhicules plus propres", codes: ["C1", "B3"] },
  { id: "livraisons", icon: "fr-icon-map-pin-2-line", title: "Des livraisons mieux organisées en ville", codes: ["B2", "C4", "C9"] },
  { id: "camions", icon: "fr-icon-ship-2-line", title: "Moins de camions sur les routes", codes: ["C3", "C2", "C6"] },
  { id: "chantiers", icon: "fr-icon-building-line", title: "Des chantiers et des quartiers mieux desservis", codes: ["C7", "B4"] }
]

// Territoire fictif « Métropole de Valrive » : charte inventée (18 actions). fiche = null : action non quantifiable dans Evalud.
// lud = true / false : accompagnement LUD+ déjà connu ; null : à compléter.
export const COLLECTIVITY = { _id: "maquette-valrive", name: "Métropole de Valrive" }

export const CHARTE = [
  { name: "1.1 Élaborer un plan d'itinéraires poids lourds à l'échelle de la métropole", cat: "Améliorer les réglementations marchandises", fiche: null, status: "in_progress", lud: true },
  { name: "1.2 Harmoniser les horaires de livraison dans le centre ancien", cat: "Améliorer les réglementations marchandises", fiche: null, status: "in_progress", lud: null },
  { name: "1.3 Expérimenter des micro-plateformes de livraison sur l'espace public", cat: "Créer des espaces logistiques urbains", fiche: "C3", status: "in_progress", lud: null },
  { name: "1.4 Étudier le stationnement des poids lourds en entrée d'agglomération", cat: "Établir un plan de jalonnement marchandises", fiche: null, status: "upcoming", lud: false },
  { name: "1.5 Réaménager les aires de livraison de l'hypercentre", cat: "Améliorer l'efficacité des aires de livraison", fiche: "B2", status: "in_progress", lud: true },
  { name: "2.1 Lancer une navette fluviale de livraison sur la Valre", cat: "Accompagner le développement d’opportunités multimodales (fluvial, ferroviaire)", fiche: "C2", status: "in_progress", lud: null },
  { name: "2.2 Soutenir le déploiement de la cyclologistique auprès des commerçants", cat: "Accompagner le développement de la cyclologistique", fiche: null, status: "in_progress", lud: null },
  { name: "2.3 Mobiliser des locaux vacants pour les acteurs de la cyclologistique", cat: "Accompagner le développement de la cyclologistique", fiche: null, status: "upcoming", lud: null },
  { name: "2.4 Étudier une aide à l'achat de vélos cargos pour les artisans", cat: "Accompagner le développement de la cyclologistique", fiche: null, status: "upcoming", lud: false },
  { name: "2.5 Accompagner les acteurs de l'économie sociale et solidaire dans la logistique", cat: "Favoriser l’innovation dans les activités logistiques", fiche: null, status: "in_progress", lud: null },
  { name: "2.6 Proposer un conseil logistique aux entreprises donneuses d'ordre", cat: "Sensibiliser les acteurs à la LUD", fiche: null, status: "blocked", lud: null },
  { name: "2.7 Étudier une desserte ferroviaire de la zone d'activités nord", cat: "Accompagner le développement d’opportunités multimodales (fluvial, ferroviaire)", fiche: "C2", status: "upcoming", lud: false },
  { name: "3.1 Établir un schéma directeur du foncier logistique", cat: "Réserver du foncier pour la logistique", fiche: null, status: "in_progress", lud: true },
  { name: "3.2 Réserver un site pour un pôle de logistique urbaine en bord de Valre", cat: "Réserver du foncier pour la logistique", fiche: null, status: "upcoming", lud: null },
  { name: "3.3 Créer un hôtel logistique sur une friche du quartier de la Gare", cat: "Créer des espaces logistiques urbains", fiche: "C3", status: "in_progress", lud: null },
  { name: "3.4 Intégrer la logistique dans le plan local d'urbanisme", cat: "Articuler les politiques LU de planification et opérationnelles", fiche: null, status: "upcoming", lud: null },
  { name: "3.5 Structurer les flux logistiques des circuits courts alimentaires", cat: "Agir pour les solutions logistiques des circuits courts alimentaires de proximité", fiche: null, status: "in_progress", lud: null },
  { name: "4. Animer un comité local de la logistique urbaine", cat: "Pérenniser la gouvernance entre partenaires de la charte", fiche: null, status: "completed", lud: true }
]

// Action déjà créée dans la liste « Vos actions »
export const ACTIONS = [
  {
    _id: "maquette-action-1",
    name: "Aires de livraison du quartier de la Gare",
    action_parent_name: "Améliorez l'efficacité de vos aires de livraisons",
    status: "in_progress",
    pilote: "epci",
    priority: "high",
    budget_costs: 120000,
    is_subsidized_by_program: true,
    date_start: "2025-03-01",
    date_end: "2027-06-30"
  }
]
