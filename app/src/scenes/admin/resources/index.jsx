import React, { useState, useEffect } from "react"
import { FiArrowUp, FiArrowDown } from "react-icons/fi"
import Modal from "@/components/modal"
import Loader from "@/components/loader"
import api from "@/services/api"
import toast from "react-hot-toast"

const EMPTY_FORM = { title: "", url: "", description: "", category: "" }

const isHttpUrl = (value) => {
  if (!/^https?:\/\//i.test(value)) return false
  try {
    return ["http:", "https:"].includes(new URL(value).protocol)
  } catch (error) {
    return false
  }
}

export default function AdminResources() {
  const [resources, setResources] = useState(null)
  // null : modale fermée ; objet sans _id : ajout ; objet avec _id : modification
  const [editing, setEditing] = useState(null)
  const [moving, setMoving] = useState(false)

  const fetchResources = async () => {
    try {
      const { ok, data, code } = await api.post("/resource/search", {})
      if (!ok) {
        setResources((prev) => prev || [])
        return toast.error(code || "Une erreur est survenue")
      }
      setResources(data)
    } catch (error) {
      setResources((prev) => prev || [])
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  useEffect(() => {
    fetchResources()
  }, [])

  // Échange la ressource avec sa voisine et envoie la liste complète en une seule requête
  const move = async (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= resources.length) return
    const list = [...resources]
    ;[list[index], list[target]] = [list[target], list[index]]
    try {
      setMoving(true)
      const { ok, data, code } = await api.put("/resource/reorder", { ids: list.map((resource) => resource._id) })
      if (!ok) {
        toast.error(code || "Une erreur est survenue")
        return await fetchResources()
      }
      setResources(data)
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
      await fetchResources()
    } finally {
      setMoving(false)
    }
  }

  const handleDelete = async (resource) => {
    try {
      if (!confirm(`Supprimer la ressource « ${resource.title} » ? Le lien ne sera plus affiché sur la page Ressources.`)) return
      const { ok, code } = await api.delete(`/resource/${resource._id}`)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      toast.success("Ressource supprimée")
      fetchResources()
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Ressources</h1>
        <button onClick={() => setEditing(EMPTY_FORM)} className="button-primary">
          Ajouter une ressource
        </button>
      </div>
      <p className="text-sm text-gray-600 mb-6 max-w-3xl">
        Les liens sont affichés à tous les utilisateurs connectés sur la page « Ressources », dans l'ordre indiqué. Les fichiers restent hébergés ailleurs (lien de partage SharePoint
        ou autre) : seul le lien est enregistré sur la plateforme.
      </p>

      {!resources ? (
        <Loader />
      ) : resources.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <div className="text-center text-gray-600">
            <p className="text-lg">Aucune ressource pour le moment</p>
            <p className="text-sm mt-1">Cliquez sur « Ajouter une ressource » pour créer la première.</p>
          </div>
        </div>
      ) : (
        <table className="w-full overflow-hidden card-shadow">
          <thead className="bg-gray-100">
            <tr>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Ordre</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Titre</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Type</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Lien</th>
              <th className="px-6 py-3 text-right text-sm font-semibold text-gray-700">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {resources.map((resource, index) => (
              <tr key={resource._id} className="hover:bg-gray-50">
                <td className="px-6 py-4 text-sm text-gray-600">
                  <div className="flex gap-1">
                    <button
                      onClick={() => move(index, -1)}
                      disabled={moving || index === 0}
                      aria-label={`Monter « ${resource.title} »`}
                      className="p-1 rounded hover:bg-gray-200 disabled:opacity-30"
                    >
                      <FiArrowUp />
                    </button>
                    <button
                      onClick={() => move(index, 1)}
                      disabled={moving || index === resources.length - 1}
                      aria-label={`Descendre « ${resource.title} »`}
                      className="p-1 rounded hover:bg-gray-200 disabled:opacity-30"
                    >
                      <FiArrowDown />
                    </button>
                  </div>
                </td>
                <td className="px-6 py-4 text-sm font-medium text-gray-900">
                  {resource.title}
                  {resource.description && <p className="text-xs text-gray-600 font-normal mt-1">{resource.description}</p>}
                </td>
                <td className="px-6 py-4 text-sm text-gray-600">{resource.category || "-"}</td>
                <td className="px-6 py-4 text-sm text-gray-600 max-w-xs truncate">
                  <a href={resource.url} target="_blank" rel="noopener noreferrer" className="text-primary-green hover:underline">
                    {resource.url}
                  </a>
                </td>
                <td className="px-6 py-4 text-sm text-right whitespace-nowrap">
                  <button onClick={() => setEditing(resource)} className="text-primary-green hover:underline mr-4">
                    Modifier
                  </button>
                  <button onClick={() => handleDelete(resource)} className="text-red-600 hover:underline">
                    Supprimer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && (
        <ResourceModal
          resource={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            fetchResources()
          }}
        />
      )}
    </div>
  )
}

const ResourceModal = ({ resource, onClose, onSaved }) => {
  // Seuls les champs du formulaire sont envoyés : l'ordre se change uniquement avec les flèches
  const [form, setForm] = useState({
    title: resource.title || "",
    url: resource.url || "",
    description: resource.description || "",
    category: resource.category || ""
  })
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    try {
      if (!form.title.trim()) return toast.error("Veuillez entrer le titre de la ressource")
      if (!isHttpUrl(form.url.trim())) return toast.error("Lien invalide : l'adresse doit commencer par http:// ou https://")
      setSaving(true)
      const { ok, code } = resource._id ? await api.put(`/resource/${resource._id}`, form) : await api.post("/resource", form)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      toast.success(resource._id ? "Ressource modifiée" : "Ressource ajoutée")
      onSaved()
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen={true} onClose={onClose} className="max-w-lg">
      <div className="p-8">
        <h2 className="text-2xl font-bold text-gray-800 mb-6">{resource._id ? "Modifier la ressource" : "Ajouter une ressource"}</h2>

        <div className="space-y-4 mb-6">
          <div>
            <label htmlFor="resource-title" className="block text-sm font-semibold text-gray-700 mb-2">
              Titre
            </label>
            <input id="resource-title" type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full input-primary" />
          </div>
          <div>
            <label htmlFor="resource-url" className="block text-sm font-semibold text-gray-700 mb-2">
              Lien (https://…)
            </label>
            <input
              id="resource-url"
              type="url"
              placeholder="https://"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              className="w-full input-primary"
            />
          </div>
          <div>
            <label htmlFor="resource-category" className="block text-sm font-semibold text-gray-700 mb-2">
              Type (facultatif, ex. : Replay, Support de formation, Guide)
            </label>
            <input id="resource-category" type="text" value={form.category || ""} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full input-primary" />
          </div>
          <div>
            <label htmlFor="resource-description" className="block text-sm font-semibold text-gray-700 mb-2">
              Description courte (facultatif)
            </label>
            <textarea
              id="resource-description"
              rows="3"
              value={form.description || ""}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full input-primary rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button onClick={handleSave} disabled={saving} className="button-primary disabled:opacity-60">
            {saving ? "Enregistrement..." : "Enregistrer"}
          </button>
        </div>
      </div>
    </Modal>
  )
}
