import { useNavigate } from "react-router-dom"

// Échec du chargement initial d'une page : message simple, « Réessayer » et, si fourni, retour à la liste
export default function LoadError({ message = "Le chargement a échoué.", onRetry, backTo, backLabel = "Retour à la liste" }) {
  const navigate = useNavigate()
  return (
    <div className="flex flex-col items-center justify-center min-h-[300px] text-center p-8">
      <p className="text-gray-700 mb-4">{message}</p>
      <div className="flex gap-3">
        {onRetry && (
          <button onClick={onRetry} className="button-primary">
            Réessayer
          </button>
        )}
        {backTo && (
          <button onClick={() => navigate(backTo)} className="px-4 py-2 rounded border border-gray-300 text-gray-700 hover:bg-gray-50">
            {backLabel}
          </button>
        )}
      </div>
    </div>
  )
}
