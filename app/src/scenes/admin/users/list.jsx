import React, { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import Modal from "@/components/modal"
import api from "@/services/api"
import toast from "react-hot-toast"
import { SkeletonRows } from "@/components/Skeleton"
import { RoleBadge, StatusBadge } from "@/components/UserBadges"

export default function List() {
  const navigate = useNavigate()
  // null tant que la recherche n'a pas répondu : squelette de tableau plutôt qu'un tableau vide
  const [users, setUsers] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const fetchUsers = async () => {
    try {
      const { data, ok, code } = await api.post("/user/search", { sort: { createdAt: -1 } })
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setUsers(data)
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue")
    } finally {
      // Échec de la recherche : on sort du chargement (état vide après le toast d'erreur)
      setUsers((current) => current ?? [])
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Liste des Utilisateurs</h1>
        <button onClick={() => setIsModalOpen(true)} className="button-primary">
          Ajouter
        </button>
      </div>

      <table className="w-full overflow-hidden card-shadow">
        <thead className="bg-gray-100">
          <tr>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Nom</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Email</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Organisation</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Rôle</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Collectivités</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Statut</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Dernière connexion</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {!users && <SkeletonRows cols={7} />}
          {users?.map((user) => (
            <tr key={user._id} className="hover:bg-gray-50 cursor-pointer" onClick={() => navigate(`/admin/users/${user._id}`)}>
              <td className="px-6 py-4 text-sm font-medium text-gray-900">{user.name}</td>
              <td className="px-6 py-4 text-sm text-gray-600">{user.email}</td>
              <td className="px-6 py-4 text-sm text-gray-600">{user.economic_actor_name || "-"}</td>
              <td className="px-6 py-4 text-sm text-gray-600">
                <RoleBadge role={user.role} platform />
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                {user.collectivities?.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    {user.collectivities.map((c, i) => (
                      // Une seule ligne par nom, pour rester aligné avec la colonne Statut (nom complet au survol)
                      <span key={i} className="block max-w-xs truncate" title={c.name}>
                        {c.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-gray-400">Aucune</span>
                )}
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                {/* Un statut par collectivité, dans le même ordre que la colonne Collectivités */}
                {user.collectivities?.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    {user.collectivities.map((c, i) => (
                      <div key={i}>
                        <StatusBadge status={c.status} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="text-gray-400">-</span>
                )}
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                {user.last_login_at && !isNaN(new Date(user.last_login_at).getTime()) ? new Date(user.last_login_at).toLocaleDateString("fr-FR") : "Jamais"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <AddUserModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </div>
  )
}

const AddUserModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate()
  const [values, setValues] = useState({ name: "", email: "", entityName: "" })
  const [accountType, setAccountType] = useState("user")
  const [sendInvite, setSendInvite] = useState(true)
  // Pas de double création sur un double-clic : bouton désactivé pendant l'envoi (création puis invitation)
  const [isCreating, setIsCreating] = useState(false)

  const createUser = async () => {
    try {
      if (!values.name.trim()) return toast.error("Veuillez entrer un nom pour l'utilisateur")
      if (!values.email.trim()) return toast.error("Veuillez entrer un email pour l'utilisateur")
      if (accountType === "economic_actor" && !values.entityName.trim()) return toast.error("Veuillez entrer le nom de la société")

      setIsCreating(true)
      const payload = { ...values, password: "Password123!", role: accountType }

      if (accountType === "economic_actor") payload.economic_actor_name = values.entityName

      const { ok, data, code } = await api.post("/user/", payload)
      if (!ok) return toast.error(code || "Une erreur est survenue")

      if (!sendInvite) return navigate(`/admin/users/${data._id}`)
      await sendInvitationEmail(data)
    } catch (error) {
      return toast.error(error.code || "Une erreur est survenue")
    } finally {
      setIsCreating(false)
    }
  }

  const sendInvitationEmail = async (user) => {
    try {
      const { ok, code } = await api.post(`/user/send-invite/${user._id}`)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      navigate(`/admin/users/${user._id}`)
      toast.success("Invitation envoyée avec succès")
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-xl">
      <div className="p-8 gap-2">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-800">Ajouter un utilisateur</h2>
        </div>

        <div className="space-y-2 mb-6">
          <p className="text-sm font-semibold text-gray-700">Type de compte :</p>
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              className={`w-full px-4 py-2 text-sm font-medium border rounded-lg transition-colors ${
                accountType === "user" ? "bg-primary-green text-white border-primary-green" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
              }`}
              onClick={() => setAccountType("user")}
            >
              Acteur public
            </button>
            <button
              type="button"
              className={`w-full px-4 py-2 text-sm font-medium border rounded-lg transition-colors ${
                accountType === "admin" ? "bg-primary-green text-white border-primary-green" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
              }`}
              onClick={() => setAccountType("admin")}
            >
              Super admin
            </button>
            <button
              type="button"
              className={`w-full px-4 py-2 text-sm font-medium border rounded-lg transition-colors ${
                accountType === "economic_actor" ? "bg-primary-green text-white border-primary-green" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
              }`}
              onClick={() => setAccountType("economic_actor")}
            >
              Acteur économique
            </button>
          </div>
        </div>

        {accountType === "economic_actor" && (
          <div className="mb-6">
            <label className="block text-sm font-semibold text-gray-700 mb-2">Nom de la société</label>
            <input
              type="text"
              placeholder="Entrez le nom de la société"
              value={values.entityName}
              onChange={(e) => setValues({ ...values, entityName: e.target.value })}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all"
            />
          </div>
        )}

        <div className="mb-6">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Nom complet</label>
          <input
            type="text"
            placeholder="Entrez le nom"
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all"
          />
        </div>

        <div className="mb-6">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Email</label>
          <input
            type="text"
            placeholder="Entrez l'email"
            value={values.email}
            onChange={(e) => setValues({ ...values, email: e.target.value })}
            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all"
          />
        </div>

        <div className="mb-6">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={sendInvite}
              onChange={(e) => setSendInvite(e.target.checked)}
              className="w-5 h-5 text-primary-green border-gray-300 rounded focus:ring-primary-green"
            />
            <span className="text-sm font-medium text-gray-700">Envoyer une invitation par email</span>
          </label>
          <p className="text-xs text-gray-500 mt-1 ml-8">L'utilisateur recevra un email pour créer son mot de passe et se connecter</p>
        </div>

        <div className="flex justify-end gap-3">
          <button onClick={createUser} className="button-primary disabled:opacity-50" disabled={isCreating || !values.name || !values.email || (accountType === "economic_actor" && !values.entityName)}>
            {isCreating ? "Création..." : "Créer"}
          </button>
        </div>
      </div>
    </Modal>
  )
}
