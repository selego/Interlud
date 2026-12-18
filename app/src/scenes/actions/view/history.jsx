import { useState, useEffect } from "react"
import api from "@/services/api"
import toast from "react-hot-toast"
import { PRIORITY_LABELS } from "@/utils/constants"
import { formatCalendarDateFr, formatNumberFr } from "@/utils"
import Loader from "@/components/loader"
import LoadError from "@/components/LoadError"

export const formatDate = dateString => {
  if (!dateString) return "-"
  const date = new Date(dateString)
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  })
}

export const MODEL_LABELS = {
  action: "Action",
  indicator_value: "Indicateur",
  indicator: "Indicateur"
}

export const OPERATION_LABELS = {
  add: "Ajout",
  update: "Modification",
  delete: "Suppression",
  duplicate: "Duplication",
  add_previsionnel: "Ajout du fichier prévisionnel",
  add_expost: "Ajout du fichier ex-post",
  remove_previsionnel: "Suppression du fichier prévisionnel",
  remove_expost: "Suppression du fichier ex-post"
}

export const FIELD_LABELS = {
  value: "valeur",
  initially_filled: "indicateur renseigné",
  comment: "commentaire",
  name: "nom",
  description: "description",
  status: "statut",
  priority: "priorité",
  pilote: "pilote",
  pilote_description: "précision sur le pilote",
  partners: "partenaires",
  partners_description: "précision sur les partenaires",
  budget_costs: "budget",
  budget_description: "précision sur le budget",
  financial_aid: "aides financières",
  financial_aid_description: "précision sur les aides financières",
  is_subsidized_by_program: "subventionné par le programme",
  is_draft: "brouillon",
  date_start: "date de début",
  date_end: "date de fin",
  blocked_reason: "raison du blocage",
  step_description: "étape en cours",
  related_initiatives: "initiatives liées",
  exel_files_prev: "fichier prévisionnel",
  excel_files_expost: "fichier ex-post",
  visible_for_economic_actors: "visible pour les acteurs économiques"
}

// Libellés des valeurs codées, par champ (les valeurs stockées restent inchangées)
const VALUE_LABELS = {
  priority: PRIORITY_LABELS,
  status: { upcoming: "À venir", in_progress: "En cours", blocked: "À l'arrêt", completed: "Complétée", no_status: "Nouvelle" },
  pilote: { epci: "EPCI", acteur_economique: "Acteur économique", autres: "Autres" },
  partners: { epci: "EPCI", acteur_economique: "Acteur économique", autres: "Autres" }
}

const DATE_FIELDS = ["date_start", "date_end"]
const AMOUNT_FIELDS = ["budget_costs", "financial_aid"]

export const formatValue = (value, log) => {
  if (value === null || value === undefined || value === "") return "vide"
  if (typeof value === "boolean") return value ? "Oui" : "Non"
  // Première saisie d'une date ou d'un montant : le journal la stocke en texte
  if (log?.type_value === "date" || DATE_FIELDS.includes(log?.field)) return formatCalendarDateFr(value)
  if (AMOUNT_FIELDS.includes(log?.field) && !isNaN(Number(value))) return formatNumberFr(value)
  if (VALUE_LABELS[log?.field]?.[value]) return VALUE_LABELS[log.field][value]
  if (typeof value === "object") return JSON.stringify(value)
  if (typeof value === "number") return value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })
  return String(value)
}

export const formatSource = source => ({
  'manual': 'Manuel',
  'import_excel': 'Import Excel',
  'default_value': 'Valeur par défaut',
  'synchronization': 'Synchronisation',
  'restore': 'Restauration'
}[source] || source || '-')

export default function History({ action, onSave }) {
  // null : pas encore chargé
  const [logs, setLogs] = useState(null)
  const [restoringId, setRestoringId] = useState(null)
  // Échec du chargement : la liste déjà affichée reste en place, « Réessayer » seulement si rien n'a pu être chargé
  const [loadFailed, setLoadFailed] = useState(false)
  const fetchLogs = async () => {
    setLoadFailed(false)
    try {
      const { ok, data, code } = await api.post(`/log/search`, { action_id: action._id })
      if (!ok) {
        setLoadFailed(true)
        return toast.error(code || "Une erreur est survenue")
      }
      setLogs(data)
    } catch (error) {
      setLoadFailed(true)
      toast.error("Une erreur est survenue lors du chargement des logs")
    }
  }

  const handleRestore = async (log) => {
    if (!window.confirm("Êtes-vous sûr de vouloir restaurer l'ancienne valeur ?")) return
    setRestoringId(log._id)
    try {
      if (log.model_name === "indicator_value" && log.indicator_value_id) {
        const { ok, code } = await api.put(`/indicator_value/${log.indicator_value_id}`, { value: { [log.type_value]: log.previous_value?.[log.type_value] }, source: 'restore' })
        if (!ok) return toast.error(code || "Une erreur est survenue")
      }
      if (log.model_name === "action" && log.action_id) {
        const { ok, code } = await api.put(`/action/${log.action_id}`, { [log.field]: log.previous_value?.[log.type_value], source: 'restore' })
        if (!ok) return toast.error(code || "Une erreur est survenue")
      }
      toast.success("Valeur restaurée")
      await fetchLogs()
      if (onSave) onSave()
    } catch (error) {
      toast.error("Une erreur est survenue lors de la restauration")
    } finally {
      setRestoringId(null)
    }
  }

  useEffect(() => {
    fetchLogs()
  }, [action._id])

  if (!logs && loadFailed) return <LoadError message="Le chargement de l'historique a échoué." onRetry={fetchLogs} />
  if (!logs) return <Loader />
  if (!logs.length) return <p className="text-sm text-gray-500">Aucun historique pour cette action.</p>

  return (
    <div className="space-y-4">
          {logs.map((log, index) => (
            <div key={log._id || index} className="border rounded-lg p-4 bg-gray-50">
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <span className={`px-2 py-1 text-xs font-medium rounded bg-gray-100 text-gray-800`}>
                      {MODEL_LABELS[log.model_name] || log.model_name}
                    </span>
                    <span className="font-semibold text-gray-900">{log.name || "Entité inconnue"}</span>
                  </div>
                  <div className="text-sm text-gray-600">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="font-medium text-gray-700">{OPERATION_LABELS[log.operation] || log.operation}{log.field ? ` – ${FIELD_LABELS[log.field] || log.field}` : ""} :</span>
                      {log.operation === "update" && (
                        <>
                          <span className="text-red-600 line-through">{formatValue(log.previous_value?.[log.type_value], log)}</span>
                          <span className="text-gray-400">→</span>
                          <span className="text-green-600 font-medium">{formatValue(log.new_value?.[log.type_value], log)}</span>
                        </>
                      )}
                      {log.operation === "add" && (
                        <span className="text-green-600 font-medium">{formatValue(log.new_value?.[log.type_value], log)} (ajouté)</span>
                      )}
                      {log.operation === "delete" && (
                        <span className="text-red-600 font-medium">{formatValue(log.previous_value?.[log.type_value], log)} (supprimé)</span>
                      )}
                    </div>
                    {log.source && (
                      <div className="text-xs text-gray-500 mt-1">
                        Source : <span className="font-medium text-gray-700">{formatSource(log.source)}</span>
                      </div>
                    )}
                    {log.master_version && (
                      <div className="text-xs text-gray-500 mt-1">
                        Version du master : <span className="font-medium text-gray-700">{log.master_version}</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right ml-4">
                  <div className="text-sm font-medium text-gray-900">{formatDate(log.date)}</div>
                  {log.user_name && (
                    <div className="text-xs text-gray-500 mt-1">{log.user_name}</div>
                  )}
                  {log.operation === "update" && (
                    <button
                      onClick={() => handleRestore(log)}
                      disabled={!!restoringId}
                      className="mt-2 text-xs text-blue-600 hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                    >
                      {restoringId === log._id ? "Restauration…" : "Restaurer"}
                    </button>
                  )}
                </div>
              </div>
        </div>
      ))}
    </div>
  )
}