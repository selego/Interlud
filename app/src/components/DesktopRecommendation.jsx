import React from "react"
import Alert from "@codegouvfr/react-dsfr/Alert"

// Evalud n'est pas optimisé pour mobile (navigation dans les actions et graphiques) :
// message affiché sur petit écran uniquement (sous le breakpoint md), sans bloquer la connexion ni la création de compte.
export default function DesktopRecommendation() {
  return (
    <div className="md:hidden">
      <Alert severity="info" small description="Pour une meilleure expérience, utilisez Evalud sur ordinateur." />
    </div>
  )
}
