import React from "react"

// Bloc gris animé affiché à la place d'un contenu en cours de chargement (même emprise que le contenu final)
// <span> en bloc : utilisable aussi dans un texte (<p>) sans imbrication invalide
const Skeleton = ({ className = "" }) => <span aria-hidden="true" className={`block animate-pulse rounded-md bg-gray-200 ${className}`} />

// Lignes d'un tableau en cours de chargement : à placer dans le <tbody>, sous les vrais en-têtes
export const SkeletonRows = ({ rows = 5, cols = 4 }) =>
  Array.from({ length: rows }, (_, i) => (
    <tr key={i}>
      {Array.from({ length: cols }, (_, j) => (
        <td key={j} className="px-6 py-4">
          {i === 0 && j === 0 && <span className="sr-only">Chargement…</span>}
          <Skeleton className={`h-4 ${j === 0 ? "w-3/4" : "w-1/2"}`} />
        </td>
      ))}
    </tr>
  ))

// Liste ou tableau en cours de chargement, hors <table> (cartes, listes simples)
export const SkeletonList = ({ rows = 5, className = "" }) => (
  <div role="status" aria-live="polite" className={`space-y-3 ${className}`}>
    <span className="sr-only">Chargement…</span>
    {Array.from({ length: rows }, (_, i) => (
      <Skeleton key={i} className="h-12 w-full" />
    ))}
  </div>
)

export default Skeleton
