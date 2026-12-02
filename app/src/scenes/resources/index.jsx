import React, { useState, useEffect } from "react"
import api from "@/services/api"
import toast from "react-hot-toast"
import Loader from "@/components/loader"

// Liens vers des documents hébergés ailleurs (replays, supports de formation, guides), gérés depuis l'administration
export default function Resources() {
  const [resources, setResources] = useState(null)

  const fetchResources = async () => {
    try {
      const { ok, data, code } = await api.post("/resource/search", {})
      if (!ok) {
        setResources([])
        return toast.error(code || "Une erreur est survenue")
      }
      setResources(data)
    } catch (error) {
      setResources([])
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  useEffect(() => {
    fetchResources()
  }, [])

  return (
    <div className="w-full max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-2">Ressources</h1>
      <p className="text-sm text-gray-600 mb-6">Replays de webinaires, supports de formation et guides à consulter ou télécharger. Chaque lien s'ouvre dans un nouvel onglet.</p>

      {!resources ? (
        <Loader />
      ) : resources.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <p className="text-lg text-gray-600">Aucune ressource pour le moment</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {resources.map((resource) => (
            <li key={resource._id}>
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start justify-between gap-4 bg-white rounded-xl border border-gray-100 hover:border-primary-green px-5 py-4 transition-colors !bg-none"
              >
                <div>
                  {resource.category && (
                    <span className="inline-block mb-1 px-2 py-0.5 bg-secondary-green text-primary-green text-xs font-semibold rounded-full">{resource.category}</span>
                  )}
                  <p className="text-base font-semibold text-primary-slate">{resource.title}</p>
                  {resource.description && <p className="text-sm text-gray-600 mt-1">{resource.description}</p>}
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
