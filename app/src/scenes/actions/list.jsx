import React, { useState, useEffect, useRef } from "react"
import { useNavigate } from "react-router-dom"
import Modal from "@/components/modal"
import Select from "@/components/Select"
import Loader from "@/components/loader"
import api from "@/services/api"
import toast from "react-hot-toast"
import { FORBIDDEN_CHARACTERS_HINT, ACTION_NAME_ERRORS, ACTION_NAME_MAX_LENGTH, getActionNameError } from "@/utils/fileName"
import useStore from "@/services/store"
import { SkeletonList, SkeletonRows } from "@/components/Skeleton"
import { areActionResultsHidden, areResultsHidden } from "@/utils/results"
import { FiInfo } from "react-icons/fi"
import { PRIORITY_LABELS } from "@/utils/constants"
import { formatCalendarDateFr, formatNumberFr } from "@/utils"
import { FICHES, RESULTATS_EVALUD } from "./fiches"

const getStatusLabel = (status) => {
  if (status === "completed") return "Complétée"
  if (status === "upcoming") return "À venir"
  if (status === "in_progress") return "En cours"
  if (status === "blocked") return "À l'arrêt"
  return "Nouvelle"
}

const getPiloteLabel = (pilote) => {
  if (pilote === "epci") return "EPCI"
  if (pilote === "acteur_economique") return "Acteur économique"
  if (pilote === "autres") return "Autres"
  return "-"
}

export default function List() {
  const navigate = useNavigate()
  // null tant que la première recherche n'a pas répondu : on distingue « en cours de chargement » de « aucune action »
  const [actions, setActions] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [filters, setFilters] = useState({ pilote: "", budget_min: "", budget_max: "" })
  // Recherche en cours après un changement de filtre : indicateur discret, la liste affichée reste en place pendant la saisie
  const [searching, setSearching] = useState(false)
  const { collectivity, user, isCollectivityLoading } = useStore()
  // Filtres de la recherche dont le résultat est affiché : l'écran « Créez votre première action » ne dépend pas
  // des filtres en cours de saisie (pas de bascule ni de perte des filtres pendant la nouvelle recherche)
  const resultFilters = useRef(filters)
  // Numéro de la dernière recherche : une réponse plus ancienne (autre collectivité, filtre précédent) est ignorée
  const lastRequest = useRef(0)

  const fetchActions = async () => {
    if (!collectivity?._id) return;
    const requestFilters = filters
    const request = ++lastRequest.current
    setSearching(true)
    try {
      const { ok, data, code} = await api.post("/action/search", { collectivity_id: collectivity._id, ...filters })
      if (request !== lastRequest.current) return
      if (!ok) return toast.error(code || "Une erreur est survenue")
      resultFilters.current = requestFilters
      setActions(data)
    } catch (error) {
      if (request !== lastRequest.current) return
      toast.error(error.message || "Une erreur est survenue")
    } finally {
      // Seule la dernière recherche met fin au chargement ; en cas d'échec, état vide après le toast d'erreur
      if (request === lastRequest.current) {
        setActions((current) => current ?? [])
        setSearching(false)
      }
    }
  };

  // Changement de collectivité : les actions de la précédente ne doivent pas rester affichées → squelette
  useEffect(() => {
    setActions(null)
  }, [collectivity?._id])

  useEffect(() => {
    fetchActions()
  }, [collectivity, filters])

  // Rechargement direct de /actions : UserLayout charge la collectivité après le user, elle est encore null au premier rendu.
  // On attend qu'elle arrive (l'effet ci-dessus relance alors la recherche) au lieu de lire collectivity._id.
  if (!collectivity)
    return (
      <div className="p-8">
        <h1 className="text-3xl font-bold mb-6">Liste des Actions</h1>
        {/* Squelette seulement tant que UserLayout charge la collectivité ; ensuite (supprimée, aucune) : message explicite */}
        {isCollectivityLoading ? <SkeletonList rows={6} /> : <p className="text-gray-600">Aucune collectivité sélectionnée.</p>}
      </div>
    )

  const isAdmin = user.role === "admin" || user.collectivities.some((c) => c.id === collectivity._id && c.role === "admin")

  // Liste vide (sans filtre) : état « Créez votre première action », seulement une fois le chargement terminé.
  // Le bloc de la charte garde la même place dans les deux états (pas de nouveau chargement au passage de l'un à l'autre).
  const isEmpty = actions?.length === 0 && !resultFilters.current.pilote && !resultFilters.current.budget_min && !resultFilters.current.budget_max && !filters.pilote && !filters.budget_min && !filters.budget_max

  return (
    <div className="p-8">
      {isEmpty && <h1 className="text-3xl font-bold mb-8">Liste des Actions</h1>}
      {!isEmpty && (
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold">Liste des Actions</h1>
          <div className="flex gap-3">
            {/* La comparaison affiche des résultats : masquée pour les acteurs économiques */}
            {!areResultsHidden(user, collectivity) && (
              <button
                onClick={() => navigate("/actions/compare")}
                className="px-4 py-2 rounded-lg border-2 border-primary-green text-primary-green text-sm font-semibold hover:bg-green-50 transition-colors"
              >
                Comparer
              </button>
            )}
            { (isAdmin || user.role === 'economic_actor') && (
              <button
                onClick={() => setIsModalOpen(true)}
                className="button-primary"
              >
                Ajouter
              </button>
            )}
          </div>
        </div>
      )}

      <CharterActions collectivity={collectivity} user={user} />

      {isEmpty && (
        <div className="flex flex-col items-center justify-center text-center bg-gradient-to-b from-green-50 to-white border border-gray-100 rounded-2xl py-20 px-6 card-shadow">
          <div className="w-20 h-20 bg-primary-green rounded-2xl flex items-center justify-center mb-6 shadow-lg shadow-green-200">
            <svg className="w-10 h-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-800 mb-3">Créez votre première action</h2>
          <p className="text-base text-gray-500 mb-8 max-w-md">
            Vous n'avez pas encore d'action dans cette collectivité. Lancez-vous et commencez à suivre vos mesures environnementales.
          </p>
          {(isAdmin || user.role === "economic_actor") && (
            <button onClick={() => setIsModalOpen(true)} className="button-primary text-base px-6 py-3">
              Créer ma première action
            </button>
          )}
        </div>
      )}

      {!isEmpty && (
        <>
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="w-48">
          <Select
            value={filters.pilote}
            onChange={(value) => setFilters((prev) => ({ ...prev, pilote: value }))}
            placeholder="Pilote"
            constrained={true}
            options={[
              { value: "", label: "Tous les pilotes" },
              { value: "epci", label: "EPCI" },
              { value: "acteur_economique", label: "Acteur économique" },
              { value: "autres", label: "Autres" },
            ]}
          />
        </div>
        <div className="flex gap-2 items-center">
          <input
            type="number"
            value={filters.budget_min}
            onChange={(e) => setFilters((prev) => ({ ...prev, budget_min: e.target.value }))}
            placeholder="Budget min"
            className="input-primary w-32"
          />
          <span className="text-gray-400">—</span>
          <input
            type="number"
            value={filters.budget_max}
            onChange={(e) => setFilters((prev) => ({ ...prev, budget_max: e.target.value }))}
            placeholder="Budget max"
            className="input-primary w-32"
          />
        </div>
        {searching && actions && <Loader size="small" />}
      </div>

      <table className="w-full overflow-hidden card-shadow">
        <thead className="bg-gray-100">
          <tr>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Nom</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Priorité</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Statut</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Pilote</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Budget</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Subventionné</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Date de début</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Date de fin</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {!actions && <SkeletonRows rows={6} cols={8} />}
          {actions?.length === 0 && (
            <tr>
              <td colSpan={8} className="px-6 py-8 text-center text-sm text-gray-500">Aucune action ne correspond aux filtres</td>
            </tr>
          )}
          {Object.entries(
            (actions || []).reduce((groups, action) => {
              const parent = action.action_parent_name || "Autre";
              if (!groups[parent]) groups[parent] = [];
              groups[parent].push(action);
              return groups;
            }, {})
          ).flatMap(([parentName, children]) => [
            <tr
              key={parentName}
              // Le tableau de bord de l'action parente (fiche du catalogue) affiche des résultats : ligne cliquable pour un
              // acteur économique seulement s'il y voit ses propres remplissages
              {...(areActionResultsHidden(user, { type: "global" }, collectivity)
                ? { className: "bg-gray-50" }
                : {
                    role: "button",
                    tabIndex: 0,
                    className: "bg-gray-50 hover:bg-gray-100 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-green",
                    onClick: () => navigate(`/actions/${children[0].action_parent_id}/parent-dashboard`),
                    onKeyDown: (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        navigate(`/actions/${children[0].action_parent_id}/parent-dashboard`)
                      }
                    }
                  })}
            >
              <td colSpan={8} className="px-6 py-3 text-sm font-bold text-gray-800">{parentName}</td>
            </tr>,
            ...children.map((action) => (
              <tr
                key={action._id}
                role="button"
                tabIndex={0}
                className="hover:bg-gray-50 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-green"
                onClick={() => navigate(`/actions/${action._id}/dashboard`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    navigate(`/actions/${action._id}/dashboard`)
                  }
                }}
              >
                <td className="pl-12 pr-6 py-4 text-sm font-medium text-gray-900">
                  {action.name}{action.instance_number > 1 ? ` (${action.instance_number})` : ''}
                  {action.is_draft ? <span className="ml-2 px-2 py-0.5 text-xs font-semibold rounded-full bg-amber-100 text-amber-800">Brouillon</span> : null}
                </td>
                <td className="px-6 py-4 text-sm text-gray-600">{PRIORITY_LABELS[action.priority] || action.priority || "-"}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{getStatusLabel(action.status)}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{getPiloteLabel(action.pilote)}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{action.budget_costs != null ? `${formatNumberFr(action.budget_costs)} €` : "-"}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{action.is_subsidized_by_program ? "Oui" : "Non"}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{formatCalendarDateFr(action.date_start)}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{formatCalendarDateFr(action.date_end)}</td>
              </tr>
            )),
          ])}
        </tbody>
      </table>
        </>
      )}
      <AddActionModal key="add-action-modal" isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} collectivity={collectivity} />
    </div>
  )
}


// Actions de la charte de logistique urbaine de la collectivité (importées du fichier des chartes), regroupées par
// catégorie de charte : lien vers l'action déjà créée, sinon création via la fenêtre « Ajouter » (nom pré-rempli).
// Sans bouton : ligne non quantifiable (grisée, sans statut), ou comprise dans l'action d'une autre ligne (covered_by, calculé par l'API).
// Lignes de cyclologistique rattachées à Report modal (in_report_modal) : mention permanente sous le nom, créées ou non.
// Aucune action de charte : bloc masqué.
// Mêmes droits que l'API : lecture pour l'admin plateforme ou un membre approuvé (hors acteur économique),
// création et lien pour l'admin plateforme ou un administrateur approuvé de la collectivité.
const canReadCharter = (user, collectivity) =>
  user.role === "admin" || (user.role !== "economic_actor" && (user.collectivities || []).some((c) => c.id === collectivity._id && c.status === "approved" && c.role !== "economic_actor"))
const canCreateCharterAction = (user, collectivity) =>
  user.role === "admin" || (user.role !== "economic_actor" && (user.collectivities || []).some((c) => c.id === collectivity._id && c.status === "approved" && c.role === "admin"))

const CharterActions = ({ collectivity, user }) => {
  const navigate = useNavigate()
  const [charterActions, setCharterActions] = useState([])
  const [selected, setSelected] = useState(null)

  // isCurrent : faux si la collectivité a changé avant la réponse (réponse ignorée)
  const fetchCharterActions = async (isCurrent) => {
    try {
      const { ok, data, code } = await api.post("/charter_action/search", { collectivity_id: collectivity._id, limit: 500 })
      if (!isCurrent()) return
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setCharterActions(data)
    } catch (error) {
      if (isCurrent()) toast.error(error.code || "Une erreur est survenue")
    }
  }

  const canRead = canReadCharter(user, collectivity)

  useEffect(() => {
    let cancelled = false
    setCharterActions([])
    setSelected(null)
    if (canRead) fetchCharterActions(() => !cancelled)
    return () => {
      cancelled = true
    }
  }, [collectivity._id, canRead])

  if (!charterActions.length) return null

  return (
    <section className="card-shadow !p-6 my-8" aria-labelledby="charter-actions-title">
      <h2 id="charter-actions-title" className="text-xl font-bold text-gray-800 mb-2">Actions de votre charte</h2>
      <p className="text-sm text-gray-500 mb-5 leading-snug">Actions de la charte de logistique urbaine de votre territoire. Créez-les dans Evalud pour les évaluer.</p>
      <table className="w-full">
        <thead className="bg-gray-100">
          <tr>
            <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Action de votre charte</th>
            <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700 w-32">Statut</th>
            <th className="px-4 py-3 w-64"><span className="sr-only">Action Evalud</span></th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(
            charterActions.reduce((groups, charterAction) => {
              const category = charterAction.charter_category || "Sans catégorie"
              if (!groups[category]) groups[category] = []
              groups[category].push(charterAction)
              return groups
            }, {})
          ).flatMap(([category, items]) => [
            <tr key={category} className="bg-gray-50 border-t border-gray-200">
              <td colSpan={3} className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{category}</td>
            </tr>,
            ...items.map((charterAction) => (
              <tr key={charterAction._id} className={`border-t ${charterAction.is_quantifiable ? "border-gray-100 text-gray-800" : "border-gray-200 bg-gray-100 text-gray-600 italic"}`}>
                <td className="px-4 py-3 text-sm leading-snug">
                  {charterAction.name}
                  {charterAction.in_report_modal && (
                    <div className="mt-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-secondary-green bg-[#F2FAF5] py-0.5 pl-0.5 pr-2.5 text-xs not-italic text-[#1A6E5A]">
                        <span className="rounded-full bg-secondary-green px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#1A6E5A]">C2</span>
                        Incluse dans la fiche Report modal
                      </span>
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">{charterAction.is_quantifiable && (charterAction.status ? getStatusLabel(charterAction.status) : "-")}</td>
                <td className="px-4 py-3 text-right">
                  {!charterAction.is_quantifiable && <span className="text-sm">Action non quantifiable</span>}
                  {charterAction.covered_by && <p className="text-sm text-gray-600 leading-snug">Comprise dans l'action «&nbsp;{charterAction.covered_by.name}&nbsp;»</p>}
                  {charterAction.is_quantifiable && (charterAction.created_action_id || charterAction.covered_by?.created_action_id) && (
                    <button type="button" onClick={() => navigate(`/actions/${charterAction.created_action_id || charterAction.covered_by.created_action_id}/dashboard`)} className="text-sm font-semibold text-primary-green underline hover:no-underline">
                      Voir l'action
                    </button>
                  )}
                  {charterAction.is_quantifiable && !charterAction.created_action_id && !charterAction.covered_by && canCreateCharterAction(user, collectivity) && (
                    <button
                      type="button"
                      onClick={() => setSelected(charterAction)}
                      className="px-4 py-2 rounded-lg border-2 border-primary-green text-primary-green text-sm font-semibold hover:bg-green-50 transition-colors"
                    >
                      Créer l'action
                    </button>
                  )}
                </td>
              </tr>
            )),
          ])}
        </tbody>
      </table>
      {selected && <AddActionModal key={selected._id} isOpen={true} onClose={() => setSelected(null)} collectivity={collectivity} charterAction={selected} />}
    </section>
  )
}

const FicheCode = ({ action }) => (
  <span className="inline-block min-w-[30px] text-center mr-1 px-1.5 py-1 rounded-md bg-secondary-green text-primary-green text-xs font-bold leading-none align-middle">{action.excel_worksheetname}</span>
)

const FicheSectionLabel = ({ children }) => <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{children}</p>

// Description du type d'action choisi : textes des fiches actions types, indexés par excel_worksheetname
const FicheDescription = ({ action }) => (
  <div className="mb-6">
    <p className="text-lg font-bold text-gray-800 leading-tight mb-2">
      {FICHES[action.excel_worksheetname] ? <><FicheCode action={action} /> {FICHES[action.excel_worksheetname].title}</> : action.name}
    </p>
    {FICHES[action.excel_worksheetname] && (
      <>
        <p className="text-xs text-gray-500 leading-snug mb-4">Intitulé dans Evalud : {action.name}</p>
        <div className="space-y-4">
          <div>
            <FicheSectionLabel>Concrètement</FicheSectionLabel>
            <p className="text-sm text-gray-800 leading-relaxed">{FICHES[action.excel_worksheetname].concretement}</p>
          </div>
          <div>
            <FicheSectionLabel>Exemples</FicheSectionLabel>
            <ul className="list-disc pl-5 space-y-1 text-sm text-gray-800 leading-snug">
              {FICHES[action.excel_worksheetname].exemples.map((e) => <li key={e}>{e}</li>)}
            </ul>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
            <p className="text-[13px] text-gray-700 leading-relaxed">{RESULTATS_EVALUD}</p>
          </div>
          <div>
            <FicheSectionLabel>Ce qu’on vous demandera</FicheSectionLabel>
            <ul className="list-disc pl-5 space-y-1 text-sm text-gray-800 leading-snug">
              {FICHES[action.excel_worksheetname].demande.map((e) => <li key={e}>{e}</li>)}
            </ul>
          </div>
        </div>
      </>
    )}
    <hr className="mt-6 border-gray-200" />
  </div>
)

const AddActionModal = ({ isOpen, onClose, collectivity, charterAction }) => {
    const navigate = useNavigate()
    const { user } = useStore()
    // Depuis une ligne de charte quantifiable, sa fiche est présélectionnée
    const [selectedActionId, setSelectedActionId] = useState(charterAction?.global_action_id || "")
    const [customName, setCustomName] = useState(charterAction?.name || "")
    const [nameError, setNameError] = useState("")
    // null tant que les types d'action n'ont pas répondu : squelette au lieu d'une grille vide
    const [actions, setActions] = useState(null)
    // Depuis une ligne de charte : action accompagnée par InTerLUD+ → « Non », non accompagnée → « Oui », non renseigné → à compléter
    const [startedBeforeInterlud, setStartedBeforeInterlud] = useState(typeof charterAction?.is_lud_plus === "boolean" ? !charterAction.is_lud_plus : null)
    const [isDraft, setIsDraft] = useState(false)
    const [year,setYear] = useState( { init: null, prev: null })
    const [isLoading, setIsLoading] = useState(false)
    const [loadingSeconds, setLoadingSeconds] = useState(0)
    const [createdActionId, setCreatedActionId] = useState(null)
    const detailRef = useRef(null)
    const fetchActions = async () => {
      try {
        const { ok, data , code} = await api.post("/action/search", { type: "global" })
        if (!ok) return toast.error(code || "Une erreur est survenue")
        setActions(data)
      } catch (error) {
        toast.error(error.message || "Une erreur est survenue")
      } finally {
        // Échec : on sort du chargement (message « Aucun type d'action » après le toast d'erreur)
        setActions((current) => current ?? [])
      }
    }

    useEffect(() => {
        fetchActions()
    }, [isOpen])

    useEffect(() => {
      if (!isLoading) { setLoadingSeconds(0); return }
      const interval = setInterval(() => setLoadingSeconds((s) => s + 1), 1000)
      return () => clearInterval(interval)
    }, [isLoading])

    const createAction = async () => {
      try {
        setIsLoading(true)
        setLoadingSeconds(0)
        if (!collectivity?._id) return toast.error("Collectivité non trouvée")
        if (!selectedActionId) return toast.error("Veuillez sélectionner une action")
        if (!year.init) return toast.error("Veuillez sélectionner une année initiale")
        if (!year.prev) return toast.error("Veuillez sélectionner une année prévisionnelle")
        if (startedBeforeInterlud === null) return toast.error("Veuillez indiquer si la mise en œuvre avait commencé avant InTerLUD+")

        const selectedAction = actions?.find(a => a._id === selectedActionId)
        // Sans nom personnalisé, l'action prend le nom de la fiche : c'est lui qui est contrôlé
        const toNameError = (error) => customName.trim() ? error : `Le nom de la fiche « ${selectedAction.name} » ne peut pas servir de nom d'action : saisissez un nom personnalisé. ${error}`
        const localNameError = getActionNameError(customName.trim() || selectedAction.name)
        if (localNameError) return setNameError(toNameError(localNameError))
        const payload = {
          action_parent_id: selectedActionId,
          action_parent_name: selectedAction.name,
          name: customName.trim() ? customName.trim() : selectedAction.name,
          type: customName.trim() ? "custom" : "reference",
          collectivity_id: collectivity._id,
          collectivity_name: collectivity.name,
          year_init: parseInt(year.init),
          year_prev: parseInt(year.prev),
          started_before_interlud: startedBeforeInterlud,
          is_draft: isDraft,
          ...(user.role === 'economic_actor' ? {owner: 'economic_actor', economic_actor_id: user.economic_actor_id, economic_actor_name: user.economic_actor_name} : {}),
        }

        const { ok, data , code} = await api.post("/action/", payload)
        if (ACTION_NAME_ERRORS.includes(code)) return setNameError(toNameError(code))
        if (!ok) return toast.error(code || "Une erreur est survenue")
        // Action créée depuis une action de charte : lien enregistré avant l'écran de succès (l'action reste créée si le lien échoue)
        if (charterAction) {
          const link = await api.put(`/charter_action/${charterAction._id}`, { created_action_id: data._id }).catch(() => ({ ok: false }))
          if (!link.ok) toast.error("L'action a été créée, mais n'a pas pu être rattachée à l'action de votre charte")
        }
        setCreatedActionId(data._id)
      } catch (error) {
        toast.error(error.code || "Une erreur est survenue")
      } finally {
        setIsLoading(false)
      }
    }   

  return (
    <Modal isOpen={isOpen} onClose={() => { if (!createdActionId) onClose(); }} className={createdActionId ? "max-w-lg" : "max-w-6xl"}>
      <div className="p-5 sm:p-8 max-h-[calc(100vh-2rem)] overflow-y-auto">
        {createdActionId ? (
          <div className="text-center">
            <div className="flex justify-center mb-4">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
                <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
            </div>
            <h2 className="text-2xl font-bold text-gray-800 mb-4">Action créée avec succès !</h2>
            <p className="text-sm text-gray-600 mb-8">
              Les données de parc types dans votre action ont été remplies par des valeurs par défaut.
            </p>
            <div className="flex flex-col gap-3">
              <button
                onClick={() => navigate("/general-data?tab=parc")}
                className="w-full px-4 py-2 rounded-lg border-2 border-primary-green text-primary-green text-sm font-semibold hover:bg-green-50 transition-colors"
              >
                Voir mes données parc type
              </button>
              <button
                onClick={() => navigate(`/actions/${createdActionId}/completion`)}
                className="button-primary w-full"
              >
                Remplir mon action
              </button>
            </div>
          </div>
        ) : (
          <>
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-800">Ajouter une action</h2>
        </div>

        {isLoading && (
          <div className="flex flex-col items-center justify-center py-10 gap-5">
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
              <div className="absolute inset-0 rounded-full border-4 border-primary-green border-t-transparent animate-spin"></div>
            </div>
            <div className="text-center">
              <p className="text-lg font-semibold text-gray-800 mb-1">Création en cours...</p>
              <p className="text-sm text-gray-500 mb-3">
                {loadingSeconds < 10
                  ? "Préparation des fichiers des indicateurs"
                  : loadingSeconds < 25
                  ? "Préparation des moteurs de calcul"
                  : loadingSeconds < 40
                  ? "Génerations des valeurs par défaut"
                  : loadingSeconds < 60
                  ? "Application des valeurs par défaut"
                  : loadingSeconds < 80
                  ? "Création du dashboard"
                  : loadingSeconds < 100
                  ? "Finalisation de la création"
                  : loadingSeconds < 120
                  ? "Finalisation et vérification des résultats"
                  : "Finalisation de la création"}
              </p>
              <p className="text-xs text-gray-400">
                Cette opération peut prendre plusieurs minutes
              </p>
            </div>
          </div>
        )}
        {!isLoading && (
          <>
        <p className="text-sm text-gray-500 mb-6 leading-snug">
          Quel type d’action menez-vous ? Chaque type d’action correspond à une méthode de calcul : choisissez celui qui décrit le mieux votre projet. <span className="text-red-500">*</span>
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-6 lg:h-[calc(100vh-14rem)] lg:max-h-[760px]">
          <div className="lg:overflow-y-auto pr-1 -mr-1" role="radiogroup" aria-label="Type d’action">
            {!actions && <SkeletonList rows={6} className="p-1" />}
            {actions?.length === 0 && <p className="p-1 text-sm text-gray-500">Aucun type d’action disponible.</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-1">
              {(actions || []).map((action) => (
                <button
                  key={action._id}
                  type="button"
                  role="radio"
                  aria-checked={selectedActionId === action._id}
                  onClick={() => {
                    setSelectedActionId(action._id)
                    // Écran étroit : la fiche s'affiche sous la grille, on la fait défiler jusqu'à elle
                    if (window.innerWidth < 1024) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0)
                  }}
                  className={`flex flex-col justify-start text-left rounded-xl border p-4 transition-colors duration-150 ${
                    selectedActionId === action._id ? "border-primary-green bg-green-50 ring-1 ring-primary-green" : "border-gray-200 bg-white hover:border-primary-green/60 hover:bg-gray-50"
                  }`}
                >
                  <p className="text-sm font-bold text-gray-800 leading-snug">
                    {FICHES[action.excel_worksheetname] ? <><FicheCode action={action} /> {FICHES[action.excel_worksheetname].title}</> : action.name}
                  </p>
                  {FICHES[action.excel_worksheetname] && (
                    <p className="text-[13px] text-gray-600 leading-snug mt-1.5 line-clamp-3">{FICHES[action.excel_worksheetname].concretement}</p>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div ref={detailRef} className="lg:overflow-y-auto scroll-mt-4 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        {!selectedActionId && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10 lg:py-0">
            <p className="text-sm font-semibold text-gray-700 mb-1">Choisissez un type d’action</p>
            <p className="text-sm text-gray-500 leading-snug">Sa fiche s’affichera ici, avec les informations à saisir pour créer l’action.</p>
          </div>
        )}

        {actions?.some((a) => a._id === selectedActionId) && <FicheDescription action={actions.find((a) => a._id === selectedActionId)} />}



        {selectedActionId && (
          <div className="mb-6">
            <div className="grid grid-cols-2 gap-4 mb-6">
              <div>
                <label className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 mb-2">
                  Année initiale <span className="text-red-500">*</span>
                  <span className="group/tip relative inline-flex items-center">
                    <FiInfo className="w-3.5 h-3.5 text-gray-400 hover:text-primary-green" />
                    <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 rounded-lg bg-gray-900 px-3 py-2 text-xs font-normal leading-snug text-white text-left opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100">
                      Année de référence à partir de laquelle l'action est suivie (état des lieux de départ).
                    </span>
                  </span>
                </label>
                <input
                  type="number"
                  value={year.init}
                  onChange={(e) => setYear({ ...year, init: e.target.value })}
                  className="input-primary"
                  placeholder="Année"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 mb-2">
                  Année prévisionnelle <span className="text-red-500">*</span>
                  <span className="group/tip relative inline-flex items-center">
                    <FiInfo className="w-3.5 h-3.5 text-gray-400 hover:text-primary-green" />
                    <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 rounded-lg bg-gray-900 px-3 py-2 text-xs font-normal leading-snug text-white text-left opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100">
                      Année cible visée pour la mise en œuvre de l'action et l'atteinte des objectifs prévus.
                    </span>
                  </span>
                </label>
                <input
                  type="number"
                  value={year.prev}
                  onChange={(e) => setYear({ ...year, prev: e.target.value })}
                  className="input-primary"
                  placeholder="Année"
                />
              </div>
            </div>

            <div className="mb-6">
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                La mise en œuvre avait-elle commencé en amont de l'engagement de votre territoire dans la démarche InTerLUD+ ? <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-6">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="startedBeforeInterlud"
                    checked={startedBeforeInterlud === true}
                    onChange={() => setStartedBeforeInterlud(true)}
                    className="w-4 h-4 text-[#2DAC6A] border-gray-300 focus:ring-[#2DAC6A]"
                  />
                  <span className="text-sm text-gray-700">Oui</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="startedBeforeInterlud"
                    checked={startedBeforeInterlud === false}
                    onChange={() => setStartedBeforeInterlud(false)}
                    className="w-4 h-4 text-[#2DAC6A] border-gray-300 focus:ring-[#2DAC6A]"
                  />
                  <span className="text-sm text-gray-700">Non</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Nom personnalisé (optionnel)
              </label>
              <input
                type="text"
                placeholder="Entrez un nom personnalisé"
                value={customName}
                onChange={(e) => { setCustomName(e.target.value); setNameError("") }}
                maxLength={ACTION_NAME_MAX_LENGTH}
                aria-invalid={!!nameError}
                aria-describedby={nameError ? "custom-name-hint custom-name-error" : "custom-name-hint"}
                className={`w-full px-4 py-3 border ${nameError ? "border-red-500" : "border-gray-300"} rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all`}
              />
              <p id="custom-name-hint" className="mt-1 text-xs text-gray-500">{FORBIDDEN_CHARACTERS_HINT}</p>
              {nameError && <p id="custom-name-error" role="alert" className="mt-1 text-xs text-red-600">{nameError}</p>}
            </div>

            <div className="mt-6">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDraft}
                  onChange={(e) => setIsDraft(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-gray-300 text-primary-green focus:ring-primary-green cursor-pointer"
                />
                <span className="text-sm text-gray-700">
                  <span className="font-semibold">Fiche brouillon / test</span>
                  <span className="block text-xs text-gray-500">Exclue des calculs globaux de la collectivité. Modifiable ensuite dans les réglages de l'action.</span>
                </span>
              </label>
            </div>
          </div>
        )}

        {selectedActionId && (
          <div className="flex justify-end gap-3">
            <button onClick={createAction} className="button-primary">
              Créer
            </button>
          </div>
        )}
          </div>
        </div>
        </>
        )}
        </>
        )}
      </div>
    </Modal>
  )
}