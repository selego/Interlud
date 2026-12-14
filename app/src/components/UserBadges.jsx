// Pastilles de rôle et de statut des utilisateurs, communes à « Membres de <collectivité> » et à l'administration
const ROLE_LABELS = {
  user: "Utilisateur",
  admin: "Administrateur",
  economic_actor: "Acteur économique"
}

const ROLE_COLORS = {
  user: "bg-gray-100 text-gray-800",
  admin: "bg-blue-100 text-blue-800",
  economic_actor: "bg-green-100 text-green-800"
}

// platform : rôle global du compte (« Super admin »), sinon rôle dans une collectivité (« Administrateur »)
export const RoleBadge = ({ role = "user", platform = false }) => (
  <span className={`px-2 py-1 rounded-full text-xs font-semibold ${ROLE_COLORS[role]}`}>{platform && role === "admin" ? "Super admin" : ROLE_LABELS[role]}</span>
)

// Tout statut autre que « approved » ou « pending » s'affiche « Rejeté »
export const StatusBadge = ({ status }) => (
  <span className={`px-2 py-1 rounded-full text-xs ${status === "approved" ? "bg-green-100 text-green-800" : status === "pending" ? "bg-yellow-100 text-yellow-800" : "bg-red-100 text-red-800"}`}>
    {status === "approved" ? "Approuvé" : status === "pending" ? "En attente" : "Rejeté"}
  </span>
)
