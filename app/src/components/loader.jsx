import React from "react"

// className : réserve la place du contenu attendu (ex. min-h-screen quand la page chargée est au moins aussi haute que l'écran),
// pour que le pied de page ne remonte pas pendant le chargement puis ne redescende à l'arrivée des données
const Loader = ({ size, className = "" }) => {
  if (size === "small") {
    return (
      <div className={`flex items-center justify-center space-x-2 ${className}`}>
        <div className="border-l-primary animate-spin text-primary inline-block h-4 w-4 border-2 rounded-full" role="status"></div>
      </div>
    )
  }
  // Marge intérieure (et non extérieure) : une marge traversait le conteneur parent et le décalait de 80 px à l'arrivée du contenu
  return (
    <div className={`flex items-start justify-center space-x-2 p-20 ${className}`}>
      <div className="border-l-primary animate-spin text-primary inline-block w-16 h-16 border-[6px] rounded-full" role="status"></div>
    </div>
  )
}

export default Loader
