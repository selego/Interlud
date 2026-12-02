import React, { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import api from "@/services/api"
import toast from "react-hot-toast"
import { SkeletonRows } from "@/components/Skeleton"
import Modal from "@/components/modal"
export default function List() {
  const navigate = useNavigate()
  const [economicActors, setEconomicActors] = useState([])
  const [loading, setLoading] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const fetchEconomicActors = async () => {
    try {
      setLoading(true)
      const { data, ok, code } = await api.post("/economic_actor/search", {})
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setEconomicActors(data)
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEconomicActors()
  }, [])

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Liste des Acteurs Économiques</h1>

        <button className="button-primary" onClick={() => setIsModalOpen(true)}>
          Ajouter
        </button>
      </div>

        <table className="w-full overflow-hidden card-shadow">
          <thead className="bg-gray-100">
            <tr>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Nom</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Nombre de collectivités rejointes</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Date de création</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {/* Chargement : squelette sous les en-têtes ; liste vide : message, avec le bouton « Ajouter » toujours visible */}
            {loading ? (
              <SkeletonRows cols={3} />
            ) : economicActors.length === 0 ? (
              <tr>
                <td colSpan="3" className="px-6 py-8 text-center text-gray-500">
                  Aucun acteur économique trouvé
                </td>
              </tr>
            ) : (
              economicActors.map((actor) => (
                <tr key={actor._id} className="hover:bg-gray-50 cursor-pointer" onClick={() => navigate(`/admin/economic-actors/${actor._id}`)}>
                  <td className="px-6 py-4 text-sm font-medium text-gray-900">{actor.name}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{actor.collectivities?.length || 0} Collectivités</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{actor.createdAt ? new Date(actor.createdAt).toLocaleDateString("fr-FR") : "-"}</td>
                </tr>
              ))
            )}
        </tbody>
      </table>
      <AddEconomicActorModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </div>
  )
}


const AddEconomicActorModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate()
  const [name, setName] = useState("")

  // Pas de double création sur un double-clic : bouton désactivé pendant l'envoi
  const [isCreating, setIsCreating] = useState(false)
  const createEconomicActor = async () => {
    try {
      if (!name.trim()) return toast.error("Veuillez entrer un nom pour la société")
      setIsCreating(true)
      const { ok, data, code } = await api.post("/economic_actor", { name })
      if (!ok) return toast.error(code || "Une erreur est survenue")
      navigate(`/admin/economic-actors/${data._id}`)
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-md">
      <div className="p-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-800">Ajouter un acteur économique</h2>
        </div>

        <div className="mb-6">
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            Nom de la société
          </label>
          <input
            type="text"
            placeholder="Entrez le nom"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
          />
        </div>

        <div className="flex justify-end gap-3">
          <button onClick={createEconomicActor} disabled={isCreating} className="button-primary disabled:opacity-50">
            {isCreating ? "Création..." : "Créer"}
          </button>
        </div>
      </div>
    </Modal>
  )
}