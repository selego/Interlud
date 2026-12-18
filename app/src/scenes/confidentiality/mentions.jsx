import React from "react"
import LegalDocument from "@/components/LegalDocument"

const BLOCKS = [
  "## 1. Éditeur de la plateforme EVALUD",
  "La plateforme numérique EVALUD (ci-après la « Plateforme » ou « EVALUD »), accessible à l’adresse app.evalud.green, est éditée par la société ROZO, société par actions simplifiée au capital de 631 560 €, immatriculée au Registre du commerce et des sociétés de Paris sous le numéro 444 771 083, dont le siège social est situé 23 rue Daviel, 75013 Paris.",
  "Pour toute question relative au fonctionnement d’EVALUD, l’Utilisateur peut contacter : Ha-Nhi DANG-HAINAUT, Cheffe de projets CEE. Courriel : **hn.danghainaut@rozo.fr**",
  "**Directrice de la publication** : Céline KALAIDJIAN",
  "## 2. Hébergement et stockage des données",
  "La Plateforme EVALUD est :",
  "- hébergée par **Clever Cloud SAS**, immatriculée au RNE de Nantes sous le numéro 524 172 699, dont le siège social est situé 4 rue Voltaire, 44000 Nantes. Téléphone : 02 85 52 07 69. Courriel : contact@clever-cloud.com",
  "- sur la plateforme de **MongoDB Atlas** : MONGODB, SARL immatriculée au RNE de Paris sous le numéro 794 107 326, dont le siège social est situé 20 rue Quentin-Bauchart, 75008 Paris. Téléphone : 01 77 51 32 08. Courriel : info@mongodb.com",
]

export default function Mentions() {
  return <LegalDocument title="Mentions légales – EVALUD" blocks={BLOCKS} />
}
